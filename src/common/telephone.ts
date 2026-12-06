import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

/**
 * Normalise un numéro de téléphone au format E.164 (ex. « 05 05 99 88 77 » en CI → « +2250505998877 »,
 * annexes 2 et 3). Un numéro national est interprété dans le pays de la transaction ;
 * un numéro au format international (+…, 00…) garde son propre pays.
 * Retourne `null` si le numéro n'est pas valide : à l'appelant de rejeter la demande (422).
 */
export function normaliserTelephone(brut: string, paysCode: string): string | null {
  // Code pays « CI-TOUCH » : les 2 premières lettres sont le code ISO du pays.
  const numero = parsePhoneNumberFromString(brut, paysCode.slice(0, 2).toUpperCase() as CountryCode);
  return numero?.isValid() ? numero.number : null;
}
