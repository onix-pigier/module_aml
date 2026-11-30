'use client';

import { useEffect, useRef } from 'react';
import type { Portee } from '@/lib/api';
import { LIBELLE_PERIODE } from '@/lib/format';
import { Bouton } from './ui';

/** Figure 17 : confirmation explicite d'une réinitialisation (portée, motif, auteur). */
export function DialogueConfirmation({
  ouvert,
  portee,
  motif,
  auteur,
  nbCompteurs,
  chargement,
  onConfirmer,
  onAnnuler,
}: {
  ouvert: boolean;
  portee: Portee;
  motif: string;
  auteur: string;
  nbCompteurs: number;
  chargement: boolean;
  onConfirmer: () => void;
  onAnnuler: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (ouvert && !d.open) d.showModal();
    if (!ouvert && d.open) d.close();
  }, [ouvert]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!chargement) onAnnuler();
      }}
      aria-labelledby="titre-confirmation"
      className="m-auto w-[min(92vw,520px)] rounded-2xl border border-danger/30 bg-white p-0 text-encre shadow-2xl backdrop:bg-encre/50 backdrop:backdrop-blur-sm"
    >
      <div className="border-b border-marque-100 px-6 py-4">
        <h2 id="titre-confirmation" className="text-lg font-bold">
          Confirmer la réinitialisation
        </h2>
        <p className="mt-1 text-sm text-slate-500">La réinitialisation lève un plafond : elle est réservée aux erreurs avérées.</p>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2.5 px-6 py-5 text-sm">
        <dt className="text-slate-500">Cible</dt>
        <dd className="font-semibold">
          {portee.typeCible} {portee.valeurCible} · {portee.paysCode}
        </dd>
        <dt className="text-slate-500">Périodes</dt>
        <dd className="font-semibold">{portee.periode ? `${LIBELLE_PERIODE[portee.periode]} en cours` : 'Heure, jour, semaine et mois en cours'}</dd>
        <dt className="text-slate-500">Compteurs</dt>
        <dd className="font-semibold">{nbCompteurs}</dd>
        <dt className="text-slate-500">Motif</dt>
        <dd className="whitespace-pre-wrap break-words font-semibold">{motif}</dd>
        <dt className="text-slate-500">Auteur</dt>
        <dd className="font-semibold">{auteur}</dd>
      </dl>
      <p className="mx-6 rounded-xl bg-marque-50 px-4 py-3 text-xs text-marque-900">
        Le confirmé est remis à zéro ; les transactions encore en réservation provisoire restent comptées. La date, l'auteur et le motif sont enregistrés sur chaque compteur.
      </p>
      <div className="flex justify-end gap-3 px-6 py-5">
        <Bouton variante="secondaire" onClick={onAnnuler} disabled={chargement}>
          Annuler
        </Bouton>
        <Bouton variante="danger" onClick={onConfirmer} chargement={chargement}>
          Réinitialiser
        </Bouton>
      </div>
    </dialog>
  );
}
