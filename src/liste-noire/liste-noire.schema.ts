import { z } from 'zod';
import { identiteSchema } from '../evaluations/demande.schema.js';

const commun = {
  cause: z.string().trim().min(1).max(100), // cause_LN
  description: z.string().trim().min(1).max(200).optional(),
  serviceCode: z.string().trim().min(1).max(15).optional(), // absent : tous services (RG 33)
};

/** Inscription manuelle (POST /aml/v1/liste-noire) : une cible par inscription, selon son type. */
export const inscriptionSchema = z.discriminatedUnion('typeCible', [
  z.object({
    typeCible: z.literal('TELEPHONE'),
    telephone: z.string().trim().min(1).max(20),
    paysCode: z.string().regex(/^[A-Z]{2}$/).optional(), // pour lire un numéro national
    ...commun,
  }),
  z.object({ typeCible: z.literal('AGENCE'), agenceCode: z.string().trim().min(1).max(15), ...commun }),
  z.object({ typeCible: z.literal('IDENTITE'), ...identiteSchema.shape, ...commun }),
]).meta({ examples: [{ typeCible: 'TELEPHONE', telephone: '0707123456', paysCode: 'CI', cause: 'Fraude avérée signalée par le partenaire' }] });
export type Inscription = z.infer<typeof inscriptionSchema>;

/** Numéro d'inscription (num_LN, 30 caractères au plus). */
export const numeroSchema = z.string().trim().min(1).max(30);

export const filtreListeNoireSchema = z.object({
  statut: z.enum(['ACTIVE', 'LEVEE_DEMANDEE', 'LEVEE']).optional(),
  typeCible: z.enum(['TELEPHONE', 'IDENTITE', 'AGENCE']).optional(),
});
export type FiltreListeNoire = z.infer<typeof filtreListeNoireSchema>;
