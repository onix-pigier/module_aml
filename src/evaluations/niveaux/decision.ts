import type { Mesure } from './mesures.js';

/** Niveau 4 — décision (AGENTS.md §6 niveau 4, §7, §12 « arbitrages du 30/11/2026 »). Fonctions pures. */

export type Verdict = 'AUTORISEE' | 'BLOQUEE';
export type Niveau = 'FAIBLE' | 'ELEVE' | 'DEPASSE';

export interface Decision {
  verdict: Verdict;
  score: number;
  niveau: Niveau;
  signalee: boolean;
}

/**
 * Décision (règle de décision modifiée le 04/12/2026, conséquence ALERTER) :
 * - BLOQUEE dès qu'une mesure d'une règle BLOQUER ou BANNIR est violée, ou qu'une partie est en
 *   liste noire (niveau 2). Une mesure violée d'une règle ALERTER ne bloque pas : elle produit une
 *   alerte (conséquence ALERTE) et rend la transaction signalée.
 * - Score = taux le plus élevé parmi toutes les mesures, règles ALERTER comprises (0 sans mesure
 *   chiffrée) ; bloquée = max(taux le plus élevé, 100). Une transaction autorisée peut donc dépasser
 *   100 (règle ALERTER violée).
 * - niveau : DEPASSE ⇔ BLOQUEE ; sinon FAIBLE (< 50) ou ELEVE (≥ 50, sans borne haute).
 * - signalée : autorisée et (une mesure chiffrée atteint le seuil de signalement de sa règle, ou
 *   une mesure d'une règle ALERTER est violée).
 */
export function decider(mesures: readonly Mesure[], partieListee: boolean): Decision {
  const tauxMax = mesures.reduce((max, m) => (m.taux !== null && m.taux > max ? m.taux : max), 0);
  if (partieListee || mesures.some(estBloquante)) {
    return { verdict: 'BLOQUEE', score: Math.max(tauxMax, 100), niveau: 'DEPASSE', signalee: false };
  }
  return {
    verdict: 'AUTORISEE',
    score: tauxMax,
    niveau: tauxMax < 50 ? 'FAIBLE' : 'ELEVE',
    signalee: mesures.some(
      (m) => (m.violee && m.regle.consequence === 'ALERTER') || (m.taux !== null && m.regle.seuilSignalement !== null && m.taux >= m.regle.seuilSignalement),
    ),
  };
}

/** Mesure violée d'une règle qui bloque (BLOQUER ou BANNIR) ; une règle ALERTER ne bloque jamais. */
export function estBloquante(m: Mesure): boolean {
  return m.violee && m.regle.consequence !== 'ALERTER';
}

/**
 * Mesure retenue pour une règle dans EVALUER (une ligne par règle, AGENTS.md §5) : une mesure violée
 * d'abord, puis le taux le plus élevé (un taux null passe après tout taux chiffré) ; à égalité, la première.
 */
export function laPlusConsommee(mesures: readonly Mesure[]): Mesure {
  if (mesures.length === 0) throw new Error('aucune mesure');
  return mesures.reduce((retenue, m) => (rang(m) > rang(retenue) ? m : retenue));
}

function rang(m: Mesure): number {
  return (m.violee ? 1_000_000 : 0) + (m.taux === null ? -1 : m.taux);
}

/** Ordre d'application et d'affichage : règles communautaires (RÉGLEMENTAIRE) puis internes, puis par code. */
export function ordreRegles(a: { famille: string; code: string }, b: { famille: string; code: string }): number {
  const fa = a.famille === 'REGLEMENTAIRE' ? 0 : 1;
  const fb = b.famille === 'REGLEMENTAIRE' ? 0 : 1;
  return fa - fb || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0);
}
