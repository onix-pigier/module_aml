#!/usr/bin/env python3
"""Analyse d'un dossier produit par bench/diagnostic.sh.

Pour chaque exécution : latences par phase (k6, requête par requête), puis les « gels » = requêtes lentes
(> SEUIL ms) regroupées dans le temps, et pour chaque gel, sur sa fenêtre élargie de 2 s :
fréquence des cœurs, température, compteurs de bridage, pression (PSI), swap, vmstat, journal de
PostgreSQL (checkpoint, autovacuum, attentes de verrous, requêtes lentes), journal de l'application,
processus les plus actifs (top).
Usage : python3 bench/analyse-diagnostic.py bench/resultats/diagnostic-<horodatage> [seuil_ms]
"""
import csv
import re
import statistics
import sys
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

DOSSIER = Path(sys.argv[1])
SEUIL = float(sys.argv[2]) if len(sys.argv) > 2 else 500.0
MARGE = timedelta(seconds=2)
UTC = timezone.utc


def iso(t: str) -> datetime:
    t = t.strip().replace('Z', '+00:00')
    m = re.match(r'(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(\.\d+)?(\+00:00)', t)
    frac = (m.group(2) or '.0')[:7]
    return datetime.fromisoformat(m.group(1) + frac + '+00:00')


def hms(d: datetime) -> str:
    return d.strftime('%H:%M:%S.%f')[:-3]


def centile(v, p):
    if not v:
        return float('nan')
    v = sorted(v)
    k = (len(v) - 1) * p
    i = int(k)
    return v[i] if i + 1 >= len(v) else v[i] + (v[i + 1] - v[i]) * (k - i)


# ---------------------------------------------------------------- journaux communs
EVENEMENTS_PG = []  # (instant, texte)
pg = DOSSIER / 'postgresql.log'
if pg.exists():
    for ligne in pg.read_text(errors='replace').splitlines():
        m = re.match(r'(\S+Z) (.*)', ligne)
        if not m:
            continue
        texte = m.group(2)
        if re.search(r'checkpoint|automatic (vacuum|analyze)|lock|deadlock|duration:|ERROR|FATAL|WARNING|terminat', texte):
            EVENEMENTS_PG.append((iso(m.group(1)), texte[:400]))


def lire_cpu(f: Path):
    lignes = []
    with f.open() as h:
        for r in csv.DictReader(h):
            try:
                r['t'] = iso(r['instant'])
                lignes.append(r)
            except Exception:
                pass
    return lignes


def lire_vmstat(f: Path):
    lignes, entetes = [], None
    for ligne in f.read_text().splitlines():
        champs = ligne.split()
        if not champs:
            continue
        if champs[0] == 'r':
            entetes = champs  # ... UTC ou date heure en fin
            continue
        if entetes and champs[0].isdigit():
            n = len(entetes) - 1  # dernier en-tête = fuseau ou « timestamp »
            valeurs = dict(zip(entetes[:n], map(int, champs[:n])))
            try:
                valeurs['t'] = datetime.fromisoformat(f'{champs[n]}T{champs[n + 1]}').replace(tzinfo=UTC)
            except Exception:
                continue
            lignes.append(valeurs)
    return lignes


def lire_top(f: Path):
    trames, courante = [], None
    jour = None
    for ligne in f.read_text(errors='replace').splitlines():
        m = re.match(r'top - (\d\d:\d\d:\d\d)', ligne)
        if m:
            courante = {'heure': m.group(1), 'proc': []}
            trames.append(courante)
        elif courante is not None:
            c = ligne.split()
            if len(c) >= 12:
                try:
                    courante['proc'].append((float(c[8].replace(',', '.')), c[11]))
                except ValueError:
                    pass
    return trames


def lire_k6(f: Path):
    requetes = []
    with f.open() as h:
        for r in csv.DictReader(h):
            if r['metric_name'] != 'http_req_duration':
                continue
            fin = datetime.fromtimestamp(int(r['timestamp']) / 1000, UTC)
            d = float(r['metric_value'])
            url = r['url'] or r['name']
            requetes.append({'fin': fin, 'debut': fin - timedelta(milliseconds=d), 'ms': d, 'statut': r['status'],
                             'route': 'confirmation' if '/confirm' in url else 'évaluation'})
    return requetes


def fenetre(lignes, debut, fin, cle='t'):
    return [x for x in lignes if debut - MARGE <= x[cle] <= fin + MARGE]


def delta(lignes, champ):
    if len(lignes) < 2:
        return 0
    return int(lignes[-1][champ]) - int(lignes[0][champ])


def resume_systeme(cpu, vm, debut, fin, titre):
    c = fenetre(cpu, debut, fin)
    v = fenetre(vm, debut, fin)
    if not c:
        return f'    {titre} : aucune mesure'
    mhz = [int(x['mhz_moy']) for x in c]
    mhzmin = [int(x['mhz_min']) for x in c]
    temp = [int(x['temp_puce_c']) for x in c]
    s = (f'    {titre} : fréquence moy {statistics.mean(mhz):.0f} MHz (min d’un cœur {min(mhzmin)}), '
         f'température max {max(temp)} °C, bridage +{delta(c, "bridage_coeurs")} cœurs / +{delta(c, "bridage_puce")} puce, '
         f'PSI cpu {delta(c, "psi_cpu_some_us") / 1000:.0f} ms, mémoire {delta(c, "psi_mem_some_us") / 1000:.0f} ms '
         f'(full {delta(c, "psi_mem_full_us") / 1000:.0f}), E/S {delta(c, "psi_io_some_us") / 1000:.0f} ms '
         f'(full {delta(c, "psi_io_full_us") / 1000:.0f}), swap +{delta(c, "swap_in")} pages lues / +{delta(c, "swap_out")} écrites')
    if v:
        s += (f'\n      vmstat : r max {max(x["r"] for x in v)}, b max {max(x["b"] for x in v)}, '
              f'si max {max(x["si"] for x in v)}, so max {max(x["so"] for x in v)}, wa max {max(x["wa"] for x in v)} %, '
              f'id min {min(x["id"] for x in v)} %, st max {max(x.get("st", 0) for x in v)} %')
    return s


def processus(trames, debut, fin):
    cpt = Counter()
    for tr in trames:
        h = datetime.combine(debut.date(), datetime.strptime(tr['heure'], '%H:%M:%S').time(), UTC)
        if debut - MARGE <= h <= fin + MARGE:
            for pc, nom in tr['proc']:
                if pc >= 10:
                    cpt[nom] += pc
    return ', '.join(f'{n} ({v:.0f} %·s)' for n, v in cpt.most_common(6)) or '—'


def grouper(lentes):
    gels = []
    for r in sorted(lentes, key=lambda x: x['debut']):
        if gels and r['debut'] <= gels[-1]['fin'] + timedelta(seconds=1):
            g = gels[-1]
            g['req'].append(r)
            g['fin'] = max(g['fin'], r['fin'])
        else:
            gels.append({'debut': r['debut'], 'fin': r['fin'], 'req': [r]})
    return gels


print(f'Dossier : {DOSSIER}  ·  seuil de lenteur : {SEUIL:.0f} ms\n')
for e in sorted(DOSSIER.glob('execution-*')):
    print(f'=================== {e.name}')
    cpu = lire_cpu(e / 'cpu.csv') if (e / 'cpu.csv').exists() else []
    vm = lire_vmstat(e / 'vmstat.txt') if (e / 'vmstat.txt').exists() else []
    top = lire_top(e / 'top.txt') if (e / 'top.txt').exists() else []
    phases = {}
    if (e / 'diag-phases.txt').exists():
        for ligne in (e / 'diag-phases.txt').read_text().splitlines():
            quoi, suffixe, script, t = ligne.split()
            phases.setdefault((suffixe, script), {})[quoi] = iso(t)
    for (suffixe, script), p in phases.items():
        if 'debut' in p and 'fin' in p:
            print(f'  phase {script} ({suffixe}) : {hms(p["debut"])} → {hms(p["fin"])}')
    if cpu:
        print(resume_systeme(cpu, vm, cpu[0]['t'], cpu[-1]['t'], 'exécution entière'))
    app = []
    if (e / 'diag-aml-bench.log').exists():
        for ligne in (e / 'diag-aml-bench.log').read_text(errors='replace').splitlines():
            m = re.match(r'(\S+Z) (.*)', ligne)
            if m and not re.search(r'Mapped \{|RoutesResolver|RouterExplorer|InstanceLoader', m.group(2)):
                app.append((iso(m.group(1)), m.group(2)[:300]))
    for f in sorted(e.glob('diag-*.csv')):
        if '-e.csv' in f.name:
            continue  # échauffement
        req = lire_k6(f)
        if not req:
            continue
        print(f'\n  --- {f.name} : {len(req)} requêtes, hors 200 : {sum(1 for r in req if r["statut"] != "200")}')
        for route in sorted({r['route'] for r in req}):
            v = [r['ms'] for r in req if r['route'] == route]
            print(f'    {route} : p50 {centile(v, .5):.1f} · p95 {centile(v, .95):.1f} · p99 {centile(v, .99):.1f} · max {max(v):.1f} ms ({len(v)})')
        if 's12' in f.name:
            print('    (scénario 12 : lenteur voulue, sérialisation des 25 retraits — non analysée en gels)')
            continue
        gels = grouper([r for r in req if r['ms'] > SEUIL])
        print(f'    requêtes > {SEUIL:.0f} ms : {sum(len(g["req"]) for g in gels)} en {len(gels)} groupe(s)')
        for g in gels:
            n = len(g['req'])
            print(f'\n    GEL {hms(g["debut"])} → {hms(g["fin"])} ({(g["fin"] - g["debut"]).total_seconds():.1f} s) : '
                  f'{n} requête(s) lente(s), max {max(r["ms"] for r in g["req"]):.0f} ms, '
                  f'routes {dict(Counter(r["route"] for r in g["req"]))}')
            print(resume_systeme(cpu, vm, g['debut'], g['fin'], 'pendant le gel'))
            print(f'      processus (top, ≥ 10 %) : {processus(top, g["debut"], g["fin"])}')
            ev = [x for x in EVENEMENTS_PG if g['debut'] - MARGE <= x[0] <= g['fin'] + MARGE]
            print(f'      PostgreSQL : {len(ev)} évènement(s)')
            for t, txt in ev[:12]:
                print(f'        {hms(t)} {txt}')
            ap = [x for x in app if g['debut'] - MARGE <= x[0] <= g['fin'] + MARGE]
            for t, txt in ap[:5]:
                print(f'      application {hms(t)} {txt}')
        # référence : secondes de la phase sans requête lente
        lentes_s = {int(r['debut'].timestamp()) for g in gels for r in g['req']}
        calmes = [x for x in cpu if int(x['t'].timestamp()) not in lentes_s
                  and req[0]['debut'] <= x['t'] <= req[-1]['fin']]
        if calmes:
            print(f'\n    référence (secondes sans lenteur de la phase) : fréquence moy '
                  f'{statistics.mean(int(x["mhz_moy"]) for x in calmes):.0f} MHz, température max '
                  f'{max(int(x["temp_puce_c"]) for x in calmes)} °C')
    print()

print('=================== PostgreSQL sur toute la mesure (hors requêtes lentes)')
for t, txt in EVENEMENTS_PG:
    if 'duration:' not in txt:
        print(f'  {hms(t)} {txt[:200]}')
print(f'  requêtes > 250 ms journalisées : {sum(1 for _, x in EVENEMENTS_PG if "duration:" in x)}')
