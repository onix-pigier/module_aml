'use client';

import type { Portee, ResultatReinitialisation } from '@/lib/api';
import { LIBELLE_PERIODE, formatCible, formatMontant, formatTransactions, resumeReinitialisation } from '@/lib/format';
import { Bouton, Dialogue } from './ui';

/**
 * Figure 17 : confirmation explicite d'une réinitialisation. La cible est celle que l'API a normalisée
 * (celle des cumuls affichés), et l'effet est chiffré : on confirme en voyant ce qui va changer.
 */
export function DialogueConfirmation({
  ouvert,
  cible,
  pays,
  devise,
  portee,
  motif,
  auteur,
  apercu,
  chargement,
  onConfirmer,
  onAnnuler,
}: {
  ouvert: boolean;
  /** Cible renvoyée par l'API (« TELEPHONE +225… »). */
  cible: string;
  pays: string;
  devise: string;
  portee: Portee;
  motif: string;
  auteur: string;
  apercu: ResultatReinitialisation;
  chargement: boolean;
  onConfirmer: () => void;
  onAnnuler: () => void;
}) {
  const resume = resumeReinitialisation(apercu);
  return (
    <Dialogue ouvert={ouvert} titre="Confirmer la réinitialisation" chargement={chargement} onFermer={onAnnuler}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2.5 px-6 pt-5 text-sm">
        <dt className="text-encre-doux">Cible</dt>
        <dd className="font-semibold">
          {formatCible(cible)} · {pays}
        </dd>
        <dt className="text-encre-doux">Périodes</dt>
        <dd className="font-semibold">{portee.periode ? `${LIBELLE_PERIODE[portee.periode]} en cours` : 'Heure, jour, semaine et mois en cours'}</dd>
        <dt className="text-encre-doux">Motif</dt>
        <dd className="whitespace-pre-wrap break-words font-semibold">{motif}</dd>
        <dt className="text-encre-doux">Auteur</dt>
        <dd className="font-semibold">{auteur}</dd>
      </dl>

      <div className="px-6 pt-5">
        <p className="mb-2 text-sm font-semibold">
          Effet (tous services)
        </p>
        <ul className="divide-y divide-filet rounded-[12px] border border-bord text-sm">
          {resume.map((r) => (
            <li key={r.periode} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2.5">
              <span className="font-semibold">{LIBELLE_PERIODE[r.periode]}</span>
              <span className="tabular-nums">
                <span className="text-encre-doux">{formatMontant(r.avant.montantCumule, devise)}</span>
                <span aria-hidden className="px-1.5 text-encre-pale">→</span>
                <span className="sr-only"> devient </span>
                <span className="font-semibold text-violet-700">{formatMontant(r.apres.montantCumule, devise)}</span>
                <span className="ml-2 text-xs text-encre-doux">({formatTransactions(r.apres.nbTransactions)})</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-encre-doux">
          Les réservations provisoires restent comptées.
        </p>
      </div>

      <div className="flex justify-end gap-3 px-6 py-5">
        <Bouton variante="secondaire" onClick={onAnnuler} disabled={chargement}>
          Annuler
        </Bouton>
        <Bouton variante="danger" onClick={onConfirmer} chargement={chargement}>
          Réinitialiser
        </Bouton>
      </div>
    </Dialogue>
  );
}
