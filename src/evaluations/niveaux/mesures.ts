import type { ConsequenceRegle, FamilleRegle, Perimetre, Periode, TypeCible } from '../../generated/prisma/enums.js';
import { taux } from '../../common/taux.js';

/** Niveau 3 — mesures d'une règle pour une cible (AGENTS.md §6 niveau 3, §7, §12). Fonctions pures. */

export type TypeMesure = 'MONTANT' | 'NOMBRE' | 'CUMUL' | 'SERIE' | 'DELAI' | 'ECART';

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
  /** Règle d'écart : pourcentage entier du montant moyen (300 = ×3) ; null : règle sans écart. */
  facteurProfil?: number | null;
  /** Règle d'écart : fenêtre glissante du profil, en jours. */
  fenetreJours?: number | null;
  /** Règle d'écart : transactions réussies minimales ; en dessous, contrôle NON_APPLICABLE. */
  historiqueMin?: number | null;
}

/** Profil habituel d'un numéro : transactions REUSSIE de la fenêtre, transaction courante exclue. */
export interface Profil {
  nb: number;
  somme: bigint;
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
  /** Profil habituel de la cible (règle d'écart) ; null si la règle n'en a pas besoin. */
  profil?: Profil | null;
}

export interface Mesure {
  regle: RegleMesurable;
  cible: CibleMesuree;
  type: TypeMesure;
  valeurMesuree: bigint | null;
  seuil: bigint | null;
  /** floor(valeur × 100 / seuil) ; null pour le délai minimal et pour un contrôle non applicable. */
  taux: number | null;
  violee: boolean;
  /** Contrôle sans objet (règle d'écart sous l'historique minimal) : ni blocage, ni alerte. */
  nonApplicable?: boolean;
  /** Profil utilisé par une mesure d'écart (motif explicable). */
  profil?: Profil;
}

/**
 * Mesures d'une règle pour une cible, dans l'ordre : montant, nombre, cumul, série, délai, écart.
 * Valeur mesurée = transaction courante incluse. Violation sur les valeurs exactes : valeur > seuil
 * (5/5 autorisé). Délai : violation si écart < délai (écart égal autorisé ; écart négatif = violation).
 * Écart au profil (évolution du 04/12/2026) : sous `historiqueMin` transactions réussies, contrôle
 * NON_APPLICABLE (valeur = taille de l'historique, seuil = historique minimal, taux null) ; sinon
 * seuil = floor(facteur × somme / (100 × nb)), violation si montant > seuil (calcul entier : exact,
 * le montant étant entier), taux = floor(montant × 100 / seuil).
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
  if (regle.facteurProfil != null) {
    if (regle.historiqueMin == null || regle.fenetreJours == null) throw new Error(`${regle.code} : règle d'écart incomplète`);
    const profil = ctx.profil;
    if (profil == null) throw new Error(`${regle.code} : profil non mesuré`);
    if (profil.nb < regle.historiqueMin) {
      mesures.push({
        regle, cible, type: 'ECART', valeurMesuree: BigInt(profil.nb), seuil: BigInt(regle.historiqueMin), taux: null,
        violee: false, nonApplicable: true, profil,
      });
    } else {
      const seuil = (BigInt(regle.facteurProfil) * profil.somme) / (100n * BigInt(profil.nb));
      mesures.push({ regle, cible, type: 'ECART', valeurMesuree: ctx.montant, seuil, taux: taux(ctx.montant, seuil), violee: ctx.montant > seuil, profil });
    }
  }
  return mesures;
}

function compteurRequis(regle: RegleMesurable, ctx: ContexteMesure) {
  if (ctx.compteur === null) throw new Error(`${regle.code} : compteur non fourni`);
  return ctx.compteur;
}
