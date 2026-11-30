/**
 * Taux de consommation d'un seuil (AGENTS.md §12) : floor(valeur × 100 / seuil), en BigInt,
 * sans flottant (133,33 → 133). La violation se teste à part, sur les valeurs exactes.
 */
export function taux(valeur: bigint, seuil: bigint): number {
  if (seuil <= 0n) throw new RangeError('seuil doit être strictement positif');
  if (valeur < 0n) throw new RangeError('valeur doit être positive ou nulle');
  return versNombre((valeur * 100n) / seuil);
}

/** Conversion BigInt → number pour les réponses JSON ; refuse toute perte de précision. */
export function versNombre(valeur: bigint): number {
  if (valeur > BigInt(Number.MAX_SAFE_INTEGER) || valeur < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError('valeur hors de la plage entière sûre de JavaScript');
  }
  return Number(valeur);
}
