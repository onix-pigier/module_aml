import type { CumulsCible } from '@/lib/api';
import { LIBELLE_PERIODE, PERIMETRES, PERIODES, estMontant, formatMontant, formatNombre, formatTranche } from '@/lib/format';
import { Carte, Jauge, Tableau } from './ui';

/** Figure 16 : cumuls de l'heure, du jour, de la semaine et du mois en cours, puis plafonds par règle. */
export function Cumuls({ cumuls }: { cumuls: CumulsCible }) {
  const valeur = (n: number, m: boolean) => (m ? formatMontant(n, cumuls.devise) : formatNombre(n));
  return (
    <Carte
      titre="Cumuls en cours"
      sousTitre={
        <>
          <span className="font-semibold text-marque-700">{cumuls.cible}</span> · {cumuls.pays} ({cumuls.devise}) · réservations provisoires comprises
        </>
      }
    >
      <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">Par période</h3>
      <Tableau entetes={[{ libelle: 'Période' }, { libelle: 'Tranche' }, ...PERIMETRES.map((p) => ({ libelle: p === 'TOUS' ? 'Tous services' : p, nombre: true }))]}>
        {PERIODES.map((periode) => {
          const lignes = cumuls.periodes.filter((p) => p.periode === periode);
          if (lignes.length === 0) return null;
          return (
            <tr key={periode} className="hover:bg-marque-50/50">
              <td className="px-6 py-3 font-semibold">{LIBELLE_PERIODE[periode]}</td>
              <td className="px-6 py-3 text-slate-500">{formatTranche(periode, lignes[0].tranche)}</td>
              {PERIMETRES.map((perimetre) => {
                const p = lignes.find((l) => l.perimetre === perimetre);
                return (
                  <td key={perimetre} className="whitespace-nowrap px-6 py-3 text-right tabular-nums">
                    <span className="font-semibold">{p ? formatMontant(p.montantCumule, cumuls.devise) : '—'}</span>
                    <span className="block text-xs text-slate-500">{p ? `${p.nbTransactions} transaction${p.nbTransactions > 1 ? 's' : ''}` : ''}</span>
                  </td>
                );
              })}
            </tr>
          );
        })}
      </Tableau>

      <h3 className="mb-3 mt-7 text-sm font-bold uppercase tracking-wide text-slate-500">Par règle</h3>
      <Tableau
        entetes={[{ libelle: 'Règle' }, { libelle: 'Période' }, { libelle: 'Cumul', nombre: true }, { libelle: 'Maximum', nombre: true }, { libelle: 'Reste', nombre: true }, { libelle: 'Consommation' }]}
        vide={cumuls.regles.length === 0 ? 'Aucune règle de cumul ou de nombre ne vise cette cible.' : undefined}
      >
        {cumuls.regles.map((r, i) => {
          const m = estMontant(r.maximum);
          return (
            <tr key={`${r.regle}-${i}`} className="hover:bg-marque-50/50">
              <td className="px-6 py-3 font-mono text-xs font-semibold text-marque-800">{r.regle}</td>
              <td className="px-6 py-3">{LIBELLE_PERIODE[r.periode] ?? r.periode}</td>
              <td className="whitespace-nowrap px-6 py-3 text-right tabular-nums">{valeur(r.cumul, m)}</td>
              <td className="whitespace-nowrap px-6 py-3 text-right tabular-nums">{valeur(r.maximum, m)}</td>
              <td className="whitespace-nowrap px-6 py-3 text-right font-semibold tabular-nums">{valeur(r.reste, m)}</td>
              <td className="px-6 py-3">
                <Jauge taux={r.taux} />
              </td>
            </tr>
          );
        })}
      </Tableau>
    </Carte>
  );
}
