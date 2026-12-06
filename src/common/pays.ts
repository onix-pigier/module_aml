import { UnprocessableEntityException } from '@nestjs/common';

/** Code pays (code_Pays, 8 caractères) : code ISO à 2 lettres suivi de « -TOUCH », ex. CI-TOUCH, GN-TOUCH. */
export const FORMAT_CODE_PAYS = /^[A-Z]{2}-TOUCH$/;

/** Un code pays hors format est une donnée métier invalide (422), comme un pays inconnu. */
export function verifierCodePays(code: string): void {
  if (!FORMAT_CODE_PAYS.test(code)) {
    throw new UnprocessableEntityException('paysCode : code ISO à 2 lettres suivi de « -TOUCH » attendu (ex. CI-TOUCH)');
  }
}
