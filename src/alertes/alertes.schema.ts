import { z } from 'zod';

/** Date calendaire AAAA-MM-JJ (jour UTC de l'évaluation, heure du serveur). */
const jour = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'date au format AAAA-MM-JJ')
  .refine((d) => {
    const date = new Date(`${d}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(d);
  }, 'date inexistante');

/**
 * Filtres communs sur la transaction (vocabulaire du back-office : date de transaction, état, pays, agence,
 * service, réseau = partenaire, destinataire). Existence des codes vérifiée par le service (422).
 * Destinataire = numéro de destination, sinon numéro d'origine (comme la colonne Destinataire de /admin).
 */
const filtreTransaction = {
  dateDebut: jour.optional(),
  dateFin: jour.optional(),
  etat: z.enum(['EN_ATTENTE', 'REUSSIE', 'ECHOUEE', 'ANNULEE']).optional(),
  paysCode: z.string().trim().min(1).max(30).optional(),
  agence: z.string().trim().min(1).max(15).optional(),
  serviceCode: z.string().trim().min(1).max(30).optional(),
  partenaireCode: z.string().trim().min(1).max(15).optional(),
  destinataire: z.string().trim().min(1).max(30).optional(),
};

const periodeOrdonnee = (f: { dateDebut?: string; dateFin?: string }) => !f.dateDebut || !f.dateFin || f.dateDebut <= f.dateFin;
const messagePeriode = { message: 'dateDebut postérieure à dateFin', path: ['dateFin'] };

export const filtreAlertesSchema = z
  .object({
    statut: z.enum(['NOUVELLE', 'EN_COURS', 'TRAITEE', 'CLASSEE']).optional(),
    ...filtreTransaction,
  })
  .refine(periodeOrdonnee, messagePeriode);
export type FiltreAlertes = z.infer<typeof filtreAlertesSchema>;

export const filtreSignaleesSchema = z.object(filtreTransaction).refine(periodeOrdonnee, messagePeriode);
export type FiltreSignalees = z.infer<typeof filtreSignaleesSchema>;
