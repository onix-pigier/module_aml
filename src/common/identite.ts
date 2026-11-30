/**
 * Normalisation d'un nom ou d'un prénom (AGENTS.md §12, [validé]) : NFKD, diacritiques retirés,
 * majuscules, lettres A-Z uniquement (ni espace ni ponctuation).
 * Ex. « N’Guessan » → NGUESSAN, « Aya-Élise » → AYAELISE.
 */
export function normaliserNom(valeur: string): string {
  return valeur
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
}

/** AAAA-MM-JJ → JJ/MM/AAAA (format de dateLieuN_LN). */
export function dateFrancaise(dateIso: string): string {
  const [a, m, j] = dateIso.split('-');
  return `${j}/${m}/${a}`;
}
