#!/usr/bin/env bash
# Diagnostic des queues de latence (docs/performance.md, série « machine au repos ») : 3 exécutions de
# bench/lancer.sh en mode DIAG=1, 2 minutes de pause entre elles, avec des sondes système chaque seconde.
#  - PostgreSQL, le temps de la mesure : log_lock_waits = on, log_autovacuum_min_duration = 0,
#    log_min_duration_statement = 250 (ALTER SYSTEM + rechargement, sans redémarrage), puis RESET vérifié ;
#    log_checkpoints est déjà actif. Réglages du serveur : touchent aussi aml et aml_test.
#  - indexeur GNOME (localsearch-3) arrêté pendant la mesure, relancé à la fin ;
#  - par exécution : profil d'énergie, secteur, compteurs de bridage thermique (début et fin), puis chaque
#    seconde : fréquence des cœurs, température, compteurs de bridage, pression (PSI cumulée), pages
#    échangées avec le swap, vmstat, top.
# Sorties (non versionnées) : bench/resultats/diagnostic-<horodatage>/ ; analyse : bench/analyse-diagnostic.py.
# Usage : docker compose up -d && bench/diagnostic.sh   (environ 15 minutes ; machine au repos, secteur branché)
set -euo pipefail
cd "$(dirname "$0")/.."

PG=aml-pg16
EXECUTIONS=${EXECUTIONS:-3}
PAUSE=${PAUSE:-120}
RESULTATS="$PWD/bench/resultats"
DOSSIER="$RESULTATS/diagnostic-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$DOSSIER"
export LC_ALL=C
psql_admin() { docker exec -i "$PG" psql -U aml -d aml -X -qtA "$@"; }
SONDES=()

coretemp() { for h in /sys/class/hwmon/hwmon*; do [ "$(cat "$h/name")" = coretemp ] && echo "$h" && return; done; }
HWMON=$(coretemp)

etat_machine() { # $1 = étiquette
  {
    echo "== $1 $(date -u +%FT%T.%3NZ)"
    echo "uptime : $(uptime)"
    echo "profil d'énergie (powerprofilesctl absent, même service D-Bus) : $(busctl get-property net.hadess.PowerProfiles /net/hadess/PowerProfiles net.hadess.PowerProfiles ActiveProfile 2>&1)"
    echo "tuned : $(tuned-adm active 2>&1)"
    echo "gouverneur : $(cat /sys/devices/system/cpu/cpu0/cpufreq/scaling_governor) · EPP : $(cat /sys/devices/system/cpu/cpu0/cpufreq/energy_performance_preference 2>/dev/null)"
    for ac in /sys/class/power_supply/AC*/online; do echo "secteur ($ac) : $(cat "$ac")"; done
    echo "localsearch-3 : $(systemctl --user is-active localsearch-3.service 2>&1)"
    for c in /sys/devices/system/cpu/cpu[0-9]*/thermal_throttle; do
      n=$(basename "$(dirname "$c")")
      echo "bridage $n : coeur $(cat "$c/core_throttle_count") ($(cat "$c/core_throttle_total_time_ms") ms) · puce $(cat "$c/package_throttle_count") ($(cat "$c/package_throttle_total_time_ms") ms)"
    done
    sensors 2>/dev/null | grep -E 'Package|Core' || true
    free -m
  } >>"$DOSSIER/machine.txt"
}

echantillonner() { # une ligne par seconde
  echo "instant,mhz_moy,mhz_min,mhz_max,temp_puce_c,bridage_coeurs,bridage_puce,psi_cpu_some_us,psi_mem_some_us,psi_mem_full_us,psi_io_some_us,psi_io_full_us,swap_in,swap_out"
  while :; do
    t=$(date -u +%FT%T.%3NZ)
    mhz=$(awk -F: '/cpu MHz/ {s+=$2; n++; if (min=="" || $2<min) min=$2; if ($2>max) max=$2} END {printf "%.0f,%.0f,%.0f", s/n, min, max}' /proc/cpuinfo)
    temp=$(( $(cat "$HWMON/temp1_input") / 1000 ))
    coeurs=$(cat /sys/devices/system/cpu/cpu[0-9]*/thermal_throttle/core_throttle_count | awk "{s+=\$1} END {print s}")
    puce=$(cat /sys/devices/system/cpu/cpu0/thermal_throttle/package_throttle_count)
    psi() { awk -v k="$2" '$1==k {split($5,a,"="); print a[2]}' "/proc/pressure/$1"; } # total cumulé (µs)
    swap=$(awk '$1=="pswpin" {i=$2} $1=="pswpout" {o=$2} END {print i "," o}' /proc/vmstat)
    echo "$t,$mhz,$temp,$coeurs,$puce,$(psi cpu some),$(psi memory some),$(psi memory full),$(psi io some),$(psi io full),$swap"
    sleep 1
  done
}

demarrer_sondes() { # $1 = dossier de l'exécution
  SONDES=()
  vmstat -t -w 1 >"$1/vmstat.txt" & SONDES+=($!)
  echantillonner >"$1/cpu.csv" & SONDES+=($!)
  top -b -d 1 -w 200 -o %CPU | awk '/^top -/ {print; n=0; next} /^ *PID/ {n=1; next} n>0 && n<=6 {print; n++}' >"$1/top.txt" & SONDES+=($!)
}
arreter_sondes() { for p in "${SONDES[@]}"; do kill "$p" 2>/dev/null || true; done; wait 2>/dev/null || true; SONDES=(); }

LOCALSEARCH_ACTIF=0
restaurer() {
  arreter_sondes
  echo "• Restauration de la journalisation de PostgreSQL"
  psql_admin <<'SQL' || true
ALTER SYSTEM RESET log_lock_waits;
ALTER SYSTEM RESET log_autovacuum_min_duration;
ALTER SYSTEM RESET log_min_duration_statement;
SELECT pg_reload_conf();
SQL
  sleep 1
  psql_admin -c "SELECT name || ' = ' || setting || ' (' || source || ')' FROM pg_settings WHERE name IN ('log_lock_waits','log_autovacuum_min_duration','log_min_duration_statement','log_checkpoints') ORDER BY name" | tee "$DOSSIER/pg-reglages-apres.txt"
  docker exec "$PG" cat /var/lib/postgresql/data/postgresql.auto.conf >>"$DOSSIER/pg-reglages-apres.txt"
  if [ "$LOCALSEARCH_ACTIF" = 1 ]; then
    systemctl --user start localsearch-3.service && echo "• localsearch-3 relancé : $(systemctl --user is-active localsearch-3.service)"
  fi
}
trap restaurer EXIT

echo "• Dossier : $DOSSIER"
DEBUT_PG=$(date -u +%FT%TZ)
echo "• Journalisation temporaire de PostgreSQL"
psql_admin <<'SQL'
ALTER SYSTEM SET log_lock_waits = on;
ALTER SYSTEM SET log_autovacuum_min_duration = 0;
ALTER SYSTEM SET log_min_duration_statement = 250;
SELECT pg_reload_conf();
SQL
sleep 1
psql_admin -c "SELECT name || ' = ' || setting FROM pg_settings WHERE name IN ('log_lock_waits','log_autovacuum_min_duration','log_min_duration_statement','log_checkpoints') ORDER BY name" | tee "$DOSSIER/pg-reglages-pendant.txt"

if [ "$(systemctl --user is-active localsearch-3.service 2>/dev/null)" = active ]; then
  LOCALSEARCH_ACTIF=1
  systemctl --user stop localsearch-3.service
  echo "• localsearch-3 arrêté : $(systemctl --user is-active localsearch-3.service)"
fi

for i in $(seq 1 "$EXECUTIONS"); do
  E="$DOSSIER/execution-$i"
  mkdir -p "$E"
  rm -f "$RESULTATS"/diag-*
  # l'indexeur peut être réactivé par D-Bus : on le coupe de nouveau si besoin, et on le note
  if [ "$(systemctl --user is-active localsearch-3.service 2>/dev/null)" = active ]; then
    echo "  (localsearch-3 réactivé, arrêté de nouveau)" | tee -a "$DOSSIER/machine.txt"
    systemctl --user stop localsearch-3.service
  fi
  etat_machine "début exécution $i"
  demarrer_sondes "$E"
  echo "=== Exécution $i ($(date -u +%T) UTC)"
  DIAG=1 bench/lancer.sh 2>&1 | tee "$E/lancer.txt"
  arreter_sondes
  etat_machine "fin exécution $i"
  mv "$RESULTATS"/diag-* "$E"/
  cp "$RESULTATS"/charge.json "$RESULTATS"/s12.json "$RESULTATS"/confirmation.json "$E"/
  if [ "$i" -lt "$EXECUTIONS" ]; then
    echo "• Pause de $PAUSE s"
    sleep "$PAUSE"
  fi
done

docker logs -t --since "$DEBUT_PG" "$PG" >"$DOSSIER/postgresql.log" 2>&1
journalctl --since "$(date -d "$DEBUT_PG" '+%F %T')" -k -p warning --no-pager >"$DOSSIER/noyau.txt" 2>&1 || true
echo "• Fin : $(date -u +%T) UTC — analyse : python3 bench/analyse-diagnostic.py $DOSSIER"
