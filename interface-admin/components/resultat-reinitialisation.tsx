import type { ResultatReinitialisation } from '@/lib/api';
import { LIBELLE_PERIMETRE, LIBELLE_PERIODE, PERIMETRES, PERIODES, formatMontant, formatTranche } from '@/lib/format';
import { Tableau } from './ui';

/** Figure 18 : compteurs avant et après (aperçu ou réinitialisation effectuée). */
export function ResultatReinitialisation({ resultat, devise }: { resultat: ResultatReinitialisation; devise: string }) {
  const compteurs = [...resultat.compteurs].sort(
    (a, b) => PERIMETRES.indexOf(a.perimetre) - PERIMETRES.indexOf(b.perimetre) || PERIODES.indexOf(a.periode) - PERIODES.indexOf(b.periode),
  );
  const g = (x: { nbTransactions: number; montantCumule: number }) => (
    <>
      <span className="font-semibold">{formatMontant(x.montantCumule, devise)}</span>
      <span className="block text-xs text-slate-500">
        {x.nbTransactions} transaction{x.nbTransactions > 1 ? 's' : ''}
      </span>
    </>
  );
  return (
    <div className="mt-6">
      <div className="mb-3 flex items-center gap-2">
        <span
          className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide ${
            resultat.apercu ? 'bg-marque-100 text-marque-800' : 'bg-emerald-100 text-emerald-800'
          }`}
        >
          {resultat.apercu ? 'Aperçu' : 'Effectuée'}
        </span>
        <h3 className="text-sm font-bold text-encre">
          {resultat.apercu ? "Rien n'a encore été modifié" : 'Réinitialisation enregistrée et tracée'}
        </h3>
      </div>
      <Tableau
        entetes={[{ libelle: 'Périmètre' }, { libelle: 'Période' }, { libelle: 'Tranche' }, { libelle: 'Avant', nombre: true }, { libelle: 'Après', nombre: true }]}
        vide={compteurs.length === 0 ? 'Aucun compteur en cours pour cette cible : rien à réinitialiser.' : undefined}
      >
        {compteurs.map((c) => {
          const change = c.avant.nbTransactions !== c.apres.nbTransactions || c.avant.montantCumule !== c.apres.montantCumule;
          return (
            <tr key={`${c.perimetre}-${c.periode}`}>
              <td className="px-6 py-3">{LIBELLE_PERIMETRE[c.perimetre]}</td>
              <td className="px-6 py-3 font-semibold">{LIBELLE_PERIODE[c.periode]}</td>
              <td className="px-6 py-3 text-slate-500">{formatTranche(c.periode, c.tranche)}</td>
              <td className="px-6 py-3 text-right tabular-nums">{g(c.avant)}</td>
              <td className={`px-6 py-3 text-right tabular-nums ${change ? 'text-marque-700' : ''}`}>{g(c.apres)}</td>
            </tr>
          );
        })}
      </Tableau>
    </div>
  );
}
