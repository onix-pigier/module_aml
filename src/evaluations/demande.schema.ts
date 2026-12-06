import { z } from 'zod';

/**
 * Requête d'évaluation : annexe 1 complétée (AGENTS.md §9, [validé]).
 * Ce schéma ne contrôle que la forme (champ manquant ou de mauvais type → 400). Les contrôles
 * métier (pays actif, devise, cohérence nature / service, agence, partenaire, numéro valide,
 * au moins une partie) relèvent du niveau 1 du service et donnent 422.
 */
const dateCalendaire = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'date au format AAAA-MM-JJ')
  .refine((d) => {
    const date = new Date(`${d}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(d);
  }, 'date inexistante');

/** Identité d'une personne (client déclaré, inscription en liste noire). */
export const identiteSchema = z.object({
  nom: z.string().trim().min(1).max(50),
  prenom: z.string().trim().min(1).max(50),
  dateNaissance: dateCalendaire,
  lieuNaissance: z.string().trim().min(1).max(46).optional(), // « JJ/MM/AAAA, » + lieu ≤ 60 (dateLieuN_LN)
  numeroPiece: z.string().trim().min(1).max(20).optional(),
});

export const demandeEvaluationSchema = z.object({
  reference: z.string().trim().min(1).max(30),
  cleIdempotence: z.string().trim().min(1).max(64),
  serviceCode: z.string().trim().min(1).max(30),
  paysCode: z.string().min(1).max(30), // code ISO du pays : existence et statut vérifiés au niveau 1 (422)
  natureOperation: z.enum(['CASHIN', 'CASHOUT', 'PAIEMENT_MARCHAND']),
  // Montant entier strictement positif : XOF et GNF n'ont pas de subdivision.
  montant: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  dateHeure: z.iso.datetime({ offset: true }),
  devise: z.string().regex(/^[A-Z]{3}$/, 'code devise ISO à 3 lettres majuscules').optional(),
  numeroOrigine: z.string().trim().min(1).max(20).optional(),
  numeroDestination: z.string().trim().min(1).max(20).optional(),
  agenceOrigine: z.string().trim().min(1).max(15).optional(),
  agenceDestination: z.string().trim().min(1).max(15).optional(),
  partenaireCode: z.string().trim().min(1).max(15).optional(),
  identiteDeclaree: identiteSchema.optional(),
}).meta({
  // Exemple de la documentation (/docs) : scénario 1, paiement marchand de 15 000 F.
  examples: [
    {
      reference: 'TRX-2026-000001',
      cleIdempotence: 'TRX-2026-000001',
      serviceCode: 'WAVE_PAIEMENT',
      paysCode: 'CI',
      natureOperation: 'PAIEMENT_MARCHAND',
      montant: 15000,
      dateHeure: '2026-11-30T10:15:00Z',
      numeroOrigine: '0505998877',
    },
  ],
});

export type DemandeEvaluation = z.infer<typeof demandeEvaluationSchema>;
