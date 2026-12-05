import type { MomentControle, TypeCible, TypeService } from '../../generated/prisma/enums.js';
import { ordreRegles } from './decision.js';
import type { CibleMesuree, RegleMesurable } from './mesures.js';

/**
 * Applicabilité des règles (BF4, annexe A : jamais hors contexte), commune à l'évaluation (règles
 * AVANT) et à la confirmation REUSSIE (règles APRÈS, évolution du 04/12/2026). Fonctions pures.
 */

/** Règle active du pays, avec ses associations (CONCERNER, VISER, ENCADRER). */
export type RegleChargee = RegleMesurable & {
  facteurProfil: number | null;
  fenetreJours: number | null;
  historiqueMin: number | null;
  moment: MomentControle;
  viser: { agenceCode: string }[];
  encadrer: { partenaireCode: string }[];
  concerner: { serviceCode: string }[];
};

/** Ce qu'il faut savoir d'une transaction pour choisir ses règles et leurs cibles. */
export interface ContexteApplicabilite {
  serviceCode: string;
  typeService: TypeService;
  numeroOrigine: string | null;
  numeroDestination: string | null;
  agences: { origine: AgenceImpliquee | null; destination: AgenceImpliquee | null };
  partenaireCode: string | null;
}

export interface AgenceImpliquee {
  code: string;
  partenaireCode: string;
}

/** Une règle à mesure (plafond, série, délai ou écart) ; les règles techniques sans mesure (liste noire) n'en ont pas. */
export function aUneMesure(r: RegleChargee): boolean {
  return r.nbMax !== null || r.cumulMax !== null || r.montantMax !== null || r.serieMax !== null || r.delaiSecondes !== null || r.facteurProfil !== null;
}

/**
 * Règles applicables d'un moment : service concerné (CONCERNER), périmètre compatible, agence visée
 * (VISER : aucune ligne = toutes), partenaire encadré (ENCADRER : aucune ligne = tous). Les règles
 * techniques sans mesure (liste noire) sont exclues. Ordre : réglementaires puis internes, puis par code.
 */
export function reglesApplicables(ctx: ContexteApplicabilite, regles: readonly RegleChargee[], moment: MomentControle): RegleChargee[] {
  const agences = uniques([ctx.agences.origine?.code ?? null, ctx.agences.destination?.code ?? null]);
  return regles
    .filter((r) => r.moment === moment)
    .filter(aUneMesure)
    .filter((r) => r.concerner.some((c) => c.serviceCode === ctx.serviceCode))
    .filter((r) => r.perimetre === 'TOUS' || r.perimetre === ctx.typeService)
    .filter((r) => r.viser.length === 0 || r.viser.some((v) => agences.includes(v.agenceCode)))
    .filter((r) => r.encadrer.length === 0 || (ctx.partenaireCode !== null && r.encadrer.some((e) => e.partenaireCode === ctx.partenaireCode)))
    .map((r) => {
      if (r.cible === null) throw new Error(`${r.code} : règle à mesure sans cible`);
      return r;
    })
    .sort(ordreRegles);
}

/** Cibles mesurées par une règle dans la transaction. */
export function ciblesDe(regle: RegleChargee, ctx: ContexteApplicabilite): CibleMesuree[] {
  const avec = (typeCible: TypeCible, valeurs: (string | null)[]) => uniques(valeurs).map((valeur) => ({ typeCible, valeur }));
  switch (regle.cible) {
    case 'TELEPHONE':
      return avec('TELEPHONE', [ctx.numeroOrigine, ctx.numeroDestination]);
    case 'AGENCE': {
      // Seules les agences visées (VISER) et rattachées à un partenaire encadré (ENCADRER) sont
      // mesurées : une agence non visée présente dans la même transaction ne l'est pas (revue M1).
      const agences = [ctx.agences.origine, ctx.agences.destination]
        .filter((a): a is AgenceImpliquee => a !== null)
        .filter((a) => regle.viser.length === 0 || regle.viser.some((v) => v.agenceCode === a.code))
        .filter((a) => regle.encadrer.length === 0 || regle.encadrer.some((e) => e.partenaireCode === a.partenaireCode));
      return avec('AGENCE', agences.map((a) => a.code));
    }
    case 'PARTENAIRE':
      return avec('PARTENAIRE', [ctx.partenaireCode]);
    default:
      return [];
  }
}

export function uniques(valeurs: readonly (string | null | undefined)[]): string[] {
  return [...new Set(valeurs.filter((v): v is string => typeof v === 'string'))];
}
