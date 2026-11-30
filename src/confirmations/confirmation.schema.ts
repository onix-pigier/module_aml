import { z } from 'zod';

/** Annexe 4 : compte rendu d'exécution transmis par la plateforme. */
export const confirmationSchema = z.object({
  statut: z.enum(['REUSSIE', 'ECHOUEE', 'ANNULEE']),
}).meta({ examples: [{ statut: 'REUSSIE' }] });
export type Confirmation = z.infer<typeof confirmationSchema>;

/** Référence d'une transaction (ref_Trans, 30 caractères au plus). */
export const referenceSchema = z.string().trim().min(1).max(30);
