import type { Periode, Perimetre } from './api';

const nombre = new Intl.NumberFormat('fr-FR');

export const PERIODES: Periode[] = ['HEURE', 'JOUR', 'SEMAINE', 'MOIS'];
export const PERIMETRES: Perimetre[] = ['PAYIN', 'PAYOUT', 'TOUS'];

export const LIBELLE_PERIODE: Record<Periode, string> = { HEURE: 'Heure', JOUR: 'Jour', SEMAINE: 'Semaine', MOIS: 'Mois' };
export const LIBELLE_PERIMETRE: Record<Perimetre, string> = { PAYIN: 'PAYIN', PAYOUT: 'PAYOUT', TOUS: 'Tous services' };

export const formatNombre = (n: number) => nombre.format(n);
export const formatMontant = (n: number, devise: string) => `${nombre.format(n)} ${devise}`;

/** Tranche lisible : 2026113016 → 30/11/2026 16 h ; 2026-W49 → semaine 49 ; 202611 → 11/2026. */
export function formatTranche(periode: Periode, tranche: string): string {
  const t = tranche;
  switch (periode) {
    case 'HEURE':
      return t.length === 10 ? `${t.slice(6, 8)}/${t.slice(4, 6)}/${t.slice(0, 4)} ${t.slice(8, 10)} h` : t;
    case 'JOUR':
      return t.length === 8 ? `${t.slice(6, 8)}/${t.slice(4, 6)}/${t.slice(0, 4)}` : t;
    case 'SEMAINE': {
      const m = /^(\d{4})-W(\d{2})$/.exec(t);
      return m ? `Semaine ${Number(m[2])} · ${m[1]}` : t;
    }
    case 'MOIS':
      return t.length === 6 ? `${t.slice(4, 6)}/${t.slice(0, 4)}` : t;
  }
}

/**
 * Valeur d'un plafond de règle (cumul, maximum ou reste) selon sa nature, donnée par l'API (`mesure`) :
 * un plafond de nombre (nbMax) se compte en transactions, un plafond de cumul (cumMax) en montant.
 */
export const formatPlafond = (valeur: number, mesure: 'NOMBRE' | 'CUMUL', devise: string) =>
  mesure === 'CUMUL' ? formatMontant(valeur, devise) : formatNombre(valeur);
