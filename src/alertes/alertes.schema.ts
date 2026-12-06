import { z } from 'zod';

export const filtreAlertesSchema = z.object({
  statut: z.enum(['NOUVELLE', 'EN_COURS', 'TRAITEE', 'CLASSEE']).optional(),
  agence: z.string().trim().min(1).max(15).optional(),
});
export type FiltreAlertes = z.infer<typeof filtreAlertesSchema>;

export const filtreSignaleesSchema = z.object({
  paysCode: z.string().min(1).max(30).optional(), // existence et statut vérifiés par le service (422)
});
export type FiltreSignalees = z.infer<typeof filtreSignaleesSchema>;
