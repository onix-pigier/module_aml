import { z } from 'zod';

/**
 * Corps de POST /aml/v1/accumulations/reinitialisation ([validé] AGENTS.md §12, scénario 16).
 * Le motif est facultatif dans la forme : son absence ou un motif vide est une donnée métier
 * invalide (422), pas une requête mal formée.
 */
export const reinitialisationSchema = z.object({
  portee: z.object({
    paysCode: z.string().min(1).max(30), // existence et statut vérifiés par le service (422)
    typeCible: z.enum(['TELEPHONE', 'AGENCE', 'PARTENAIRE']),
    valeurCible: z.string().trim().min(1).max(30),
    periode: z.enum(['HEURE', 'JOUR', 'SEMAINE', 'MOIS']).optional(),
  }),
  motif: z.string().max(255).optional(), // motifReinit_Acc : 255 caractères
  confirmer: z.boolean().optional(),
}).meta({
  // Sans confirmer: true, la route rend seulement l'aperçu avant / après.
  examples: [{ portee: { paysCode: 'CI', typeCible: 'TELEPHONE', valeurCible: '0505998877', periode: 'JOUR' }, motif: 'Erreur de saisie avérée' }],
});
export type Reinitialisation = z.infer<typeof reinitialisationSchema>;
