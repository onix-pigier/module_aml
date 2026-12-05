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

/**
 * Normalisation d'un numéro de pièce [validé — 05/12/2026] : NFKD, majuscules, lettres et chiffres uniquement
 * (espaces, tirets et points retirés). Ex. « ci 0012-345 » → CI0012345.
 */
export function normaliserPiece(valeur: string): string {
  return valeur
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/** AAAA-MM-JJ → JJ/MM/AAAA (format de dateLieuN_LN). */
export function dateFrancaise(dateIso: string): string {
  const [a, m, j] = dateIso.split('-');
  return `${j}/${m}/${a}`;
}
