import type { Grandeurs, ResultatReinitialisation } from '@/lib/api';
import { LIBELLE_PERIMETRE, LIBELLE_PERIODE, PERIMETRES, formatMontant, formatTranche, formatTransactions, matriceCompteurs } from '@/lib/format';
import { Pastille, Tableau } from './ui';

const egal = (a: Grandeurs, b: Grandeurs) => a.nbTransactions === b.nbTransactions && a.montantCumule === b.montantCumule;

/**
 * Figure 18 : compteurs avant et après (aperçu ou réinitialisation effectuée), rangés comme le tableau
 * des cumuls (période × périmètre) pour que les deux se lisent ensemble.
 */
export function ResultatReinitialisation({ resultat, devise }: { resultat: ResultatReinitialisation; devise: string }) {
  const lignes = matriceCompteurs(resultat);
  return (
    <div className="mt-6">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Pastille ton={resultat.apercu ? 'info' : 'succes'}>{resultat.apercu ? 'Aperçu' : 'Effectuée'}</Pastille>
        <h3 className="text-sm font-bold text-encre">{resultat.apercu ? "Rien n'a encore été modifié" : 'Réinitialisation enregistrée et tracée'}</h3>
      </div>
      <Tableau
        entetes={[{ libelle: 'Période' }, { libelle: 'Tranche' }, ...PERIMETRES.map((p) => ({ libelle: LIBELLE_PERIMETRE[p], nombre: true }))]}
        vide={lignes.length === 0 ? 'Aucun compteur en cours pour cette cible : rien à réinitialiser.' : undefined}
        largeurMin={640}
      >
        {lignes.map(({ periode, tranche, cellules }) => (
          <tr key={periode}>
            <td className="py-3 font-semibold">{LIBELLE_PERIODE[periode]}</td>
            <td className="py-3 text-slate-600">{formatTranche(periode, tranche)}</td>
            {cellules.map((c, i) => (
              <td key={PERIMETRES[i]} className="whitespace-nowrap py-3 text-right tabular-nums">
                {c === null ? (
                  <span className="text-slate-500">—</span>
                ) : (
                  <>
                    <span className="text-slate-600">{formatMontant(c.avant.montantCumule, devise)}</span>
                    <span aria-hidden className="px-1.5 text-slate-500">→</span>
                    <span className="sr-only"> devient </span>
                    <span className={egal(c.avant, c.apres) ? '' : 'font-bold text-marque-800'}>{formatMontant(c.apres.montantCumule, devise)}</span>
                    <span className="block text-xs text-slate-600">
                      {c.avant.nbTransactions} → {formatTransactions(c.apres.nbTransactions)}
                    </span>
                  </>
                )}
              </td>
            ))}
          </tr>
        ))}
      </Tableau>
      {lignes.length > 0 && (
        <p className="mt-3 text-xs text-slate-600">
          « Après » garde les transactions encore en réservation provisoire : seul le confirmé est remis à zéro.
        </p>
      )}
    </div>
  );
}
