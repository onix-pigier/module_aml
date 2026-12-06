'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Bouton, Carte, Champ, Message, Pastille, Tableau, classeSaisie, type Ton } from './ui';
import { ErreurApi, listerAlertes, listerSignalees, type Alerte, type Identifiants, type Pays, type StatutAlerte, type TransactionSignalee } from '@/lib/api';
import { LIBELLE_CONSEQUENCE, LIBELLE_STATUT_ALERTE, LIBELLE_STATUT_OPERATIONNEL, formatDateHeure, formatMontant, lireMotif } from '@/lib/format';

const texteErreur = (e: unknown) => (e instanceof ErreurApi ? e.message : 'Erreur inattendue.');
const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;

/** Chargement d'une liste filtrée : première lecture à l'ouverture de l'écran, puis à chaque « Afficher ». */
function useListe<T, F>(lire: (filtre: F) => Promise<T[]>, initial: F) {
  const [etat, setEtat] = useState<{ lignes: T[] | null; enCours: boolean; erreur: string | null }>({ lignes: null, enCours: true, erreur: null });
  const charger = async (filtre: F) => {
    setEtat((e) => ({ ...e, enCours: true, erreur: null }));
    try {
      setEtat({ lignes: await lire(filtre), enCours: false, erreur: null });
    } catch (err) {
      setEtat((e) => ({ ...e, enCours: false, erreur: texteErreur(err) }));
    }
  };
  useEffect(() => {
    void charger(initial);
    // Première lecture seulement : les suivantes partent du formulaire.
  }, []);
  return { ...etat, charger };
}

const TON_CONSEQUENCE: Record<Alerte['consequence'], Ton> = { ALERTE: 'avertissement', BLOCAGE: 'danger', BANNISSEMENT: 'danger' };

/** Cible affichée comme dans la liste noire : type au-dessus, valeur en gras (« Téléphone +225… »). */
function CelluleCible({ cible }: { cible: string }) {
  const espace = cible.indexOf(' ');
  return (
    <>
      <span className="block text-xs text-slate-600">{espace < 0 ? '' : cible.slice(0, espace)}</span>
      <span className="block break-words font-semibold">{espace < 0 ? cible : cible.slice(espace + 1)}</span>
    </>
  );
}

/**
 * Ligne d'alerte : le motif du serveur est découpé en règle, cible et constat. Un motif hors format
 * (tronqué à 255 caractères) est affiché tel quel sur les trois colonnes, sous le code de sa règle.
 */
function LigneAlerte({ a }: { a: Alerte }) {
  const lu = lireMotif(a.motif);
  return (
    <tr className="align-top hover:bg-marque-50/50">
      <td className="whitespace-nowrap py-3 tabular-nums">{formatDateHeure(a.dateHeure)}</td>
      <td className="py-3">
        <Pastille ton={TON_CONSEQUENCE[a.consequence]}>{LIBELLE_CONSEQUENCE[a.consequence]}</Pastille>
      </td>
      {lu ? (
        <>
          <td className="min-w-48 py-3">
            <span className="block break-all font-mono text-xs font-semibold text-encre">{lu.regle}</span>
            <span className="block text-xs text-slate-600">{lu.intitule}</span>
          </td>
          <td className="py-3">
            <CelluleCible cible={lu.cible} />
          </td>
          <td className="min-w-56 py-3">
            <span className="block">{lu.constat}</span>
            {lu.precision && <span className="block text-xs text-slate-600">{lu.precision}</span>}
          </td>
        </>
      ) : (
        <td colSpan={3} className="py-3">
          <span className="block break-all font-mono text-xs font-semibold text-encre">{a.regle}</span>
          <span className="block leading-relaxed">{a.motif}</span>
        </td>
      )}
      <td className="py-3">
        {/* Référence de 30 caractères au plus : sur une ligne. */}
        <span className="block whitespace-nowrap font-mono text-xs">{a.transaction}</span>
        {/* Inscription créée par un bannissement ; celle d'une partie déjà listée est dans le constat. */}
        {a.listeNoire && (a.consequence === 'BANNISSEMENT' || !lu) && (
          <span className="mt-1 block text-xs text-slate-600">
            Inscription n° <span className="whitespace-nowrap font-mono">{a.listeNoire}</span>
          </span>
        )}
      </td>
      <td className="py-3">
        <Pastille ton="neutre">{LIBELLE_STATUT_ALERTE[a.statut]}</Pastille>
      </td>
    </tr>
  );
}

/** Écran « Alertes » (BF11) : alertes, plus récentes d'abord, filtrées par statut de traitement et par agence impliquée. */
export function EcranAlertes({ ids }: { ids: Identifiants }) {
  const [statut, setStatut] = useState<StatutAlerte | ''>('');
  const [agence, setAgence] = useState('');
  const liste = useListe((f: { statut?: StatutAlerte; agence?: string }) => listerAlertes(ids, f), {});

  const afficher = (e: FormEvent) => {
    e.preventDefault();
    void liste.charger({ statut: statut || undefined, agence: agence.trim() || undefined });
  };

  return (
    <Carte>
      <form onSubmit={afficher} className="grid gap-4 sm:grid-cols-[200px_220px_auto] sm:items-end sm:justify-start" autoComplete="off">
        <Champ libelle="Statut">
          <select value={statut} onChange={(e) => setStatut(e.target.value as StatutAlerte | '')} className={classeSaisie}>
            <option value="">Tous</option>
            {Object.entries(LIBELLE_STATUT_ALERTE).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Agence impliquée">
          <input type="text" maxLength={15} spellCheck={false} placeholder="Ex. AG_TOTAL_05" value={agence} onChange={(e) => setAgence(e.target.value)} className={classeSaisie} />
        </Champ>
        <Bouton type="submit" chargement={liste.enCours}>
          Afficher les alertes
        </Bouton>
      </form>
      {liste.erreur && (
        <div className="mt-4">
          <Message genre="erreur">{liste.erreur}</Message>
        </div>
      )}
      {liste.lignes && (
        <>
          <p className="mb-3 mt-6 text-sm text-slate-600" role="status">
            {pluriel(liste.lignes.length, 'alerte')}
          </p>
          <Tableau
            entetes={[
              { libelle: 'Date (UTC)' },
              { libelle: 'Conséquence' },
              { libelle: 'Règle' },
              { libelle: 'Cible' },
              { libelle: 'Constat' },
              { libelle: 'Transaction' },
              { libelle: 'Statut' },
            ]}
            vide={liste.lignes.length === 0 ? 'Aucune alerte pour ces filtres.' : undefined}
            largeurMin={1100}
          >
            {liste.lignes.map((a) => (
              <LigneAlerte key={a.numero} a={a} />
            ))}
          </Tableau>
        </>
      )}
    </Carte>
  );
}

/** Écran « Transactions signalées » : autorisées mais proches d'un plafond, ou ayant violé une règle ALERTER. */
export function EcranSignalees({ ids, pays }: { ids: Identifiants; pays: Pays[] }) {
  const [paysCode, setPaysCode] = useState('');
  const liste = useListe((f: { paysCode?: string }) => listerSignalees(ids, f), {});
  const devise = (code: string) => pays.find((p) => p.code === code)?.devise ?? '';

  const afficher = (e: FormEvent) => {
    e.preventDefault();
    void liste.charger({ paysCode: paysCode || undefined });
  };

  return (
    <Carte>
      <form onSubmit={afficher} className="grid gap-4 sm:grid-cols-[240px_auto] sm:items-end sm:justify-start" autoComplete="off">
        <Champ libelle="Pays">
          <select value={paysCode} onChange={(e) => setPaysCode(e.target.value)} className={classeSaisie}>
            <option value="">Tous</option>
            {pays.map((p) => (
              <option key={p.code} value={p.code}>
                {p.libelle}
              </option>
            ))}
          </select>
        </Champ>
        <Bouton type="submit" chargement={liste.enCours}>
          Afficher les transactions
        </Bouton>
      </form>
      {liste.erreur && (
        <div className="mt-4">
          <Message genre="erreur">{liste.erreur}</Message>
        </div>
      )}
      {liste.lignes && (
        <>
          <p className="mb-3 mt-6 text-sm text-slate-600" role="status">
            {liste.lignes.length} transaction{liste.lignes.length > 1 ? 's signalées' : ' signalée'}
          </p>
          <Tableau
            entetes={[
              { libelle: 'Évaluée le (UTC)' },
              { libelle: 'Référence' },
              { libelle: 'Service' },
              { libelle: 'Montant', nombre: true },
              { libelle: 'Score', nombre: true },
              { libelle: 'Exécution' },
            ]}
            vide={liste.lignes.length === 0 ? 'Aucune transaction signalée pour ce filtre.' : undefined}
            largeurMin={760}
          >
            {liste.lignes.map((t: TransactionSignalee) => (
              <tr key={t.reference} className="hover:bg-marque-50/50">
                <td className="whitespace-nowrap py-3 tabular-nums">{formatDateHeure(t.dateEvaluation)}</td>
                <td className="py-3">
                  <span className="block break-all font-mono text-xs">{t.reference}</span>
                  <span className="block text-xs text-slate-600">{pays.find((p) => p.code === t.pays)?.libelle ?? t.pays}</span>
                </td>
                <td className="whitespace-nowrap py-3">{t.service}</td>
                <td className="whitespace-nowrap py-3 text-right tabular-nums">{formatMontant(t.montant, devise(t.pays))}</td>
                <td className="py-3 text-right font-semibold tabular-nums">{t.score}</td>
                <td className="py-3">
                  <Pastille ton={t.statutOperationnel === 'REUSSIE' ? 'succes' : t.statutOperationnel === 'EN_ATTENTE' ? 'info' : 'neutre'}>
                    {LIBELLE_STATUT_OPERATIONNEL[t.statutOperationnel]}
                  </Pastille>
                </td>
              </tr>
            ))}
          </Tableau>
        </>
      )}
    </Carte>
  );
}
