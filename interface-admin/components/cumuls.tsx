import type { CumulsCible } from '@/lib/api';
import { LIBELLE_PERIMETRE, LIBELLE_PERIODE, PERIMETRES, PERIODES, formatCible, formatMontant, formatPlafond, formatTranche, formatTransactions } from '@/lib/format';
import { Carte, Jauge, Tableau } from './ui';

/**
 * Tableau « Par règle » vide : pour un partenaire, rappelle pourquoi ses cumuls peuvent rester à zéro.
 * Le tableau ne liste que les plafonds contrôlés avant l'exécution et applicables à cette cible (une règle
 * APRÈS ou restreinte à d'autres partenaires n'y figure pas) : le message ne dit rien de plus.
 */
const aucunPlafond = (cible: string) =>
  cible.startsWith('PARTENAIRE ')
    ? "Aucun plafond contrôlé avant l'exécution ne vise ce partenaire. Les cumuls d'un partenaire ne sont tenus que si une règle active du pays cible les partenaires."
    : 'Aucune règle de cumul ou de nombre ne vise cette cible.';

/** Figure 16 : cumuls de l'heure, du jour, de la semaine et du mois en cours, puis plafonds par règle. */
export function Cumuls({ cumuls }: { cumuls: CumulsCible }) {
  return (
    <Carte
      titre="Cumuls en cours"
      sousTitre={
        <>
          <span className="font-semibold text-encre">{formatCible(cumuls.cible)}</span> · {cumuls.pays} ({cumuls.devise}) · heure du serveur (UTC)
        </>
      }
    >
      <h3 className="mb-3 text-base font-bold text-encre">Par période</h3>
      <Tableau entetes={[{ libelle: 'Période' }, { libelle: 'Tranche' }, ...PERIMETRES.map((p) => ({ libelle: LIBELLE_PERIMETRE[p], nombre: true }))]}>
        {PERIODES.map((periode) => {
          const lignes = cumuls.periodes.filter((p) => p.periode === periode);
          if (lignes.length === 0) return null;
          return (
            <tr key={periode} className="hover:bg-marque-50/50">
              <td className="py-3 font-semibold">{LIBELLE_PERIODE[periode]}</td>
              <td className="py-3 text-slate-600">{formatTranche(periode, lignes[0].tranche)}</td>
              {PERIMETRES.map((perimetre) => {
                const p = lignes.find((l) => l.perimetre === perimetre);
                const zero = !p || (p.montantCumule === 0 && p.nbTransactions === 0);
                return (
                  <td key={perimetre} className={`whitespace-nowrap py-3 text-right tabular-nums ${zero ? 'text-slate-500' : ''}`}>
                    <span className={zero ? '' : 'font-semibold'}>{p ? formatMontant(p.montantCumule, cumuls.devise) : '—'}</span>
                    <span className="block text-xs text-slate-600">{p ? formatTransactions(p.nbTransactions) : ''}</span>
                  </td>
                );
              })}
            </tr>
          );
        })}
      </Tableau>

      <h3 className="mb-3 mt-8 text-base font-bold text-encre">Par règle</h3>
      <Tableau
        entetes={[{ libelle: 'Règle' }, { libelle: 'Cumul', nombre: true }, { libelle: 'Maximum', nombre: true }, { libelle: 'Reste', nombre: true }, { libelle: 'Consommation', nombre: true }]}
        vide={cumuls.regles.length === 0 ? aucunPlafond(cumuls.cible) : undefined}
      >
        {cumuls.regles.map((r, i) => {
          const valeur = (n: number) => formatPlafond(n, r.mesure, cumuls.devise);
          return (
            <tr key={`${r.regle}-${i}`} className="hover:bg-marque-50/50">
              <td className="py-3">
                <span className="block break-all font-mono text-xs font-semibold text-encre">{r.regle}</span>
                <span className="block text-xs text-slate-600">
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
