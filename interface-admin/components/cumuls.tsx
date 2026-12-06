'use client';

import { useState } from 'react';
import type { CumulsCible, Periode } from '@/lib/api';
import { LIBELLE_PERIMETRE, LIBELLE_PERIODE, PERIMETRES, formatCible, formatMontant, formatPlafond, formatTranche, formatTransactions, periodesEnAvant } from '@/lib/format';
import { Carte, Jauge, Tableau } from './ui';

/**
 * Tableau « Par règle » vide : pour un partenaire, rappelle pourquoi ses cumuls peuvent rester à zéro.
 * Le tableau ne liste que les plafonds contrôlés avant l'exécution et applicables à cette cible (une règle
 * APRÈS ou restreinte à d'autres partenaires n'y figure pas) : le message ne dit rien de plus.
 */
const aucunPlafond = (cible: string) =>
  cible.startsWith('PARTENAIRE ')
    ? 'Aucun plafond ne vise ce réseau (cumuls tenus seulement si une règle du pays cible les réseaux).'
    : 'Aucun plafond ne vise cette cible.';

/** Ligne d'une période : tranche en cours et cumul par périmètre ; `plafond` = un plafond vise cette période. */
function LignePeriode({ cumuls, periode, plafond }: { cumuls: CumulsCible; periode: Periode; plafond: boolean }) {
  const lignes = cumuls.periodes.filter((p) => p.periode === periode);
  if (lignes.length === 0) return null;
  return (
    <tr className="hover:bg-perle/70">
      <td className="py-3">
        <span className="font-semibold">{LIBELLE_PERIODE[periode]}</span>
        {plafond && <span className="ml-2 rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700">Plafond</span>}
      </td>
      <td className="py-3 text-encre-doux">{formatTranche(periode, lignes[0].tranche)}</td>
      {PERIMETRES.map((perimetre) => {
        const p = lignes.find((l) => l.perimetre === perimetre);
        const zero = !p || (p.montantCumule === 0 && p.nbTransactions === 0);
        return (
          <td key={perimetre} className={`whitespace-nowrap py-3 text-right tabular-nums ${zero ? 'text-encre-pale' : ''}`}>
            <span className={zero ? '' : 'font-semibold text-encre'}>{p ? formatMontant(p.montantCumule, cumuls.devise) : '—'}</span>
            <span className="block text-xs text-encre-doux">{p ? formatTransactions(p.nbTransactions) : ''}</span>
          </td>
        );
      })}
    </tr>
  );
}

/**
 * Figure 16 : cumuls de l'heure, du jour, de la semaine et du mois en cours, puis plafonds par règle.
 * Les périodes visées par un plafond sont en tête ; les autres restent accessibles, repliées.
 */
export function Cumuls({ cumuls }: { cumuls: CumulsCible }) {
  const [deplie, setDeplie] = useState(false);
  const { enAvant, repliees } = periodesEnAvant(cumuls.regles);
  const avecPlafond = repliees.length > 0;
  return (
    <Carte
      titre="Cumuls en cours"
      sousTitre={
        <>
          <span className="font-semibold text-encre">{formatCible(cumuls.cible)}</span> · {cumuls.pays} ({cumuls.devise}) · UTC
        </>
      }
    >
      <h3 className="mb-3 text-sm font-semibold text-encre">Par période</h3>
      <Tableau entetes={[{ libelle: 'Période' }, { libelle: 'Tranche' }, ...PERIMETRES.map((p) => ({ libelle: LIBELLE_PERIMETRE[p], nombre: true }))]}>
        {enAvant.map((periode) => (
          <LignePeriode key={periode} cumuls={cumuls} periode={periode} plafond={avecPlafond} />
        ))}
        {repliees.length > 0 && (
          <tr>
            <td colSpan={2 + PERIMETRES.length} className="py-2">
              <button
                type="button"
                aria-expanded={deplie}
                onClick={() => setDeplie((d) => !d)}
                className="flex items-center gap-2 rounded-full px-2 py-1 text-sm font-medium text-violet-700 transition hover:bg-violet-50"
              >
                <svg viewBox="0 0 16 16" className={`size-4 transition-transform ${deplie ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
                  <path d="M6 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {deplie ? 'Masquer' : 'Afficher'} les périodes sans plafond
                <span className="text-encre-pale">({repliees.map((p) => LIBELLE_PERIODE[p]).join(', ')})</span>
              </button>
            </td>
          </tr>
        )}
        {deplie && repliees.map((periode) => <LignePeriode key={periode} cumuls={cumuls} periode={periode} plafond={false} />)}
      </Tableau>

      <h3 className="mb-3 mt-8 text-sm font-semibold text-encre">Par règle</h3>
      <Tableau
        largeurMin={720}
        entetes={[{ libelle: 'Règle' }, { libelle: 'Cumul', nombre: true }, { libelle: 'Maximum', nombre: true }, { libelle: 'Reste', nombre: true }, { libelle: 'Consommation', nombre: true }]}
        vide={cumuls.regles.length === 0 ? aucunPlafond(cumuls.cible) : undefined}
      >
        {cumuls.regles.map((r, i) => {
          const valeur = (n: number) => formatPlafond(n, r.mesure, cumuls.devise);
          return (
            <tr key={`${r.regle}-${i}`} className="hover:bg-perle/70">
              <td className="min-w-52 py-3">
                <span className="block whitespace-nowrap font-mono text-xs font-semibold text-encre">{r.regle}</span>
                <span className="block text-xs text-encre-doux">
                  {LIBELLE_PERIODE[r.periode] ?? r.periode} · {r.mesure === 'CUMUL' ? 'montant cumulé' : 'nombre de transactions'}
                </span>
              </td>
              <td className="whitespace-nowrap py-3 text-right tabular-nums">{valeur(r.cumul)}</td>
              <td className="whitespace-nowrap py-3 text-right tabular-nums">{valeur(r.maximum)}</td>
              <td className="whitespace-nowrap py-3 text-right font-semibold tabular-nums">{valeur(r.reste)}</td>
              <td className="py-3">
                <Jauge taux={r.taux} libelle={`Consommation du plafond ${r.regle}`} />
              </td>
            </tr>
          );
        })}
      </Tableau>
    </Carte>
  );
}
