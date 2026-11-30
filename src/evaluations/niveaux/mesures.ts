import type { ConsequenceRegle, FamilleRegle, Perimetre, Periode, TypeCible } from '../../generated/prisma/enums.js';
import { taux } from '../../common/taux.js';

/** Niveau 3 — mesures d'une règle pour une cible (AGENTS.md §6 niveau 3, §7, §12). Fonctions pures. */

export type TypeMesure = 'MONTANT' | 'NOMBRE' | 'CUMUL' | 'SERIE' | 'DELAI';

export interface RegleMesurable {
  code: string;
  famille: FamilleRegle;
  intitule: string;
  perimetre: Perimetre;
  periode: Periode | null;
  nbMax: number | null;
  cumulMax: bigint | null;
  montantMax: bigint | null;
  serieMax: number | null;
  delaiSecondes: number | null;
  cible: TypeCible | null;
  consequence: ConsequenceRegle;
  seuilSignalement: number | null;
}

export interface CibleMesuree {
  typeCible: TypeCible;
  valeur: string;
}

/** Données lues sous le verrou des compteurs, AVANT la prise en compte de la transaction courante. */
export interface ContexteMesure {
  montant: bigint;
  /** Heure du module pour cette évaluation (capturée avant l'attente du verrou). */
  instant: Date;
  /** Compteur (cible, périmètre de la règle, période de la règle, tranche courante) ; null si la règle n'en a pas besoin. */
  compteur: { nbTransactions: number; cumul: bigint } | null;
  /** Transactions non libérées de même montant sur ce compteur, transaction courante exclue ; null si sans objet. */
  serie: number | null;
  /** Heure de la dernière transaction autorisée et non libérée du numéro dans le pays ; null si aucune. */
  derniereOperation: Date | null;
}

export interface Mesure {
  regle: RegleMesurable;
  cible: CibleMesuree;
  type: TypeMesure;
  valeurMesuree: bigint | null;
  seuil: bigint | null;
  /** floor(valeur × 100 / seuil) ; null pour le délai minimal. */
  taux: number | null;
  violee: boolean;
}

/**
 * Mesures d'une règle pour une cible, dans l'ordre : montant, nombre, cumul, série, délai.
 * Valeur mesurée = transaction courante incluse. Violation sur les valeurs exactes : valeur > seuil
 * (5/5 autorisé). Délai : violation si écart < délai (écart égal autorisé ; écart négatif = violation).
 * Lève une erreur si une donnée nécessaire manque (configuration incohérente → refus, jamais d'autorisation).
 */
export function mesurer(regle: RegleMesurable, cible: CibleMesuree, ctx: ContexteMesure): Mesure[] {
  const mesures: Mesure[] = [];
  const plafond = (type: TypeMesure, valeur: bigint, seuil: bigint) =>
    mesures.push({ regle, cible, type, valeurMesuree: valeur, seuil, taux: taux(valeur, seuil), violee: valeur > seuil });

  if (regle.montantMax !== null) plafond('MONTANT', ctx.montant, regle.montantMax);
  if (regle.nbMax !== null) plafond('NOMBRE', BigInt(compteurRequis(regle, ctx).nbTransactions) + 1n, BigInt(regle.nbMax));
  if (regle.cumulMax !== null) plafond('CUMUL', compteurRequis(regle, ctx).cumul + ctx.montant, regle.cumulMax);
  if (regle.serieMax !== null) {
    if (ctx.serie === null) throw new Error(`${regle.code} : série non mesurée`);
    plafond('SERIE', BigInt(ctx.serie) + 1n, BigInt(regle.serieMax));
  }
  if (regle.delaiSecondes !== null) {
    if (ctx.derniereOperation === null) {
      // Annexe 3 : sans transaction précédente, ni valeur, ni seuil, ni taux.
      mesures.push({ regle, cible, type: 'DELAI', valeurMesuree: null, seuil: null, taux: null, violee: false });
    } else {
      const ecartMs = ctx.instant.getTime() - ctx.derniereOperation.getTime();
      mesures.push({
        regle,
        cible,
        type: 'DELAI',
        // Écart négatif (instant capturé avant l'attente du verrou) : violation, affiché 0 (revue M4, L9).
        valeurMesuree: BigInt(Math.max(0, Math.floor(ecartMs / 1000))),
        seuil: BigInt(regle.delaiSecondes),
        taux: null,
        violee: ecartMs < regle.delaiSecondes * 1000,
      });
    }
  }
  return mesures;
}

function compteurRequis(regle: RegleMesurable, ctx: ContexteMesure) {
  if (ctx.compteur === null) throw new Error(`${regle.code} : compteur non fourni`);
  return ctx.compteur;
}
