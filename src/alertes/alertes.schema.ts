import { z } from 'zod';

export const filtreAlertesSchema = z.object({
  statut: z.enum(['NOUVELLE', 'EN_COURS', 'TRAITEE', 'CLASSEE']).optional(),
  agence: z.string().trim().min(1).max(15).optional(),
});
export type FiltreAlertes = z.infer<typeof filtreAlertesSchema>;

export const filtreSignaleesSchema = z.object({
  paysCode: z.string().regex(/^[A-Z]{2}$/).optional(),
});
export type FiltreSignalees = z.infer<typeof filtreSignaleesSchema>;
