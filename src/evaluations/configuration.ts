import type { ConsequenceRegle, MomentControle, Periode, TypeCible } from '../generated/prisma/enums.js';

/**
 * Vérification de configuration des règles au démarrage (évolution du 04/12/2026). Mêmes règles que
 * les contraintes SQL de REGLE_AML (migrations 20261204100100_regles_apres_ecart,
 * 20261205080000_regle_apres_periode, 20261205082000_bannir_sans_partenaire et
 * 20261205130000_regle_mesure_avec_cible) : tant qu'elles
 * existent, aucune règle ne peut être signalée ici. La vérification protège une base restaurée ou
 * migrée sans ces contraintes. Exception : une règle APRÈS sans nombre ni cumul maximal, acceptée par
 * la base mais jamais appliquée, est signalée ici seulement. Fonction pure.
 */
export interface RegleAVerifier {
  code: string;
  moment: MomentControle;
  consequence: ConsequenceRegle;
  periode: Periode | null;
  cible: TypeCible | null;
  nbMax: number | null;
  cumulMax: bigint | null;
  montantMax: bigint | null;
  serieMax: number | null;
  delaiSecondes: number | null;
  seuilSignalement: number | null;
  facteurProfil: number | null;
  fenetreJours: number | null;
  historiqueMin: number | null;
}

/** Anomalies de configuration, une par règle fautive : « CODE : raison ; raison ». Vide si tout est cohérent. */
export function anomaliesDeRegles(regles: readonly RegleAVerifier[]): string[] {
  const anomalies: string[] = [];
  for (const r of regles) {
    const raisons: string[] = [];
    const mesure = [r.nbMax, r.cumulMax, r.montantMax, r.serieMax, r.delaiSecondes, r.facteurProfil].some((v) => v !== null);
    if (r.moment === 'APRES') {
      if (r.consequence === 'BLOQUER') raisons.push('une règle APRES ne peut pas avoir la conséquence BLOQUER');
      if (r.montantMax !== null || r.serieMax !== null || r.delaiSecondes !== null || r.facteurProfil !== null) {
        raisons.push('une règle APRES ne mesure que le nombre et le cumul confirmés');
      }
      if (r.seuilSignalement !== null) raisons.push('une règle APRES n’a pas de seuil de signalement');
      // Sans période, la règle ferait échouer toutes les confirmations REUSSIE où elle s'applique (tout ou rien).
      if ((r.nbMax !== null || r.cumulMax !== null) && r.periode === null) raisons.push('une règle APRES mesure sur une période');
      if (!mesure) raisons.push('une règle APRES sans nombre ni cumul maximal n’est jamais appliquée');
    }
    // Un partenaire réseau ne peut pas être inscrit en liste noire.
    if (r.consequence === 'BANNIR' && r.cible === 'PARTENAIRE') raisons.push('une règle BANNIR ne cible jamais un partenaire réseau');
    // Sans cible, une règle à mesure ferait échouer chaque évaluation (ou confirmation) où elle s'applique.
    if (mesure && r.cible === null) raisons.push('une règle à mesure a une cible');
    const ecart = [r.facteurProfil, r.fenetreJours, r.historiqueMin];
    if (ecart.some((v) => v !== null)) {
      if (ecart.some((v) => v === null)) {
        raisons.push('facteur, fenêtre et historique minimal se renseignent ensemble');
      } else {
        if (r.facteurProfil! < 101 || r.facteurProfil! > 9999) raisons.push('facteur hors de 101 à 9999 (pourcentage entier)');
        if (r.fenetreJours! < 1 || r.fenetreJours! > 366) raisons.push('fenêtre hors de 1 à 366 jours');
        if (r.historiqueMin! < 1 || r.historiqueMin! > 9999) raisons.push('historique minimal hors de 1 à 9999');
      }
      if (r.moment !== 'AVANT') raisons.push('une règle d’écart est contrôlée avant l’exécution');
      if (r.cible !== 'TELEPHONE') raisons.push('une règle d’écart cible un téléphone');
      if (r.nbMax !== null || r.cumulMax !== null || r.montantMax !== null || r.serieMax !== null || r.delaiSecondes !== null || r.periode !== null) {
        raisons.push('une règle d’écart n’a ni autre mesure ni période');
      }
    }
    if (raisons.length > 0) anomalies.push(`${r.code} : ${[...new Set(raisons)].join(' ; ')}`);
  }
  return anomalies;
}
