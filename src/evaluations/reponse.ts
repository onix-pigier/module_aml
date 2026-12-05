import type { ConsequenceAlerte } from '../generated/prisma/enums.js';
import type { Niveau, Verdict } from './niveaux/decision.js';

/** Réponse 200 d'une évaluation : format exact des annexes 2 et 3 (docs/api.md, AGENTS.md §7). */

export interface ControleReponse {
  regle: string;
  famille: string;
  intitule: string;
  resultat: 'CONFORME' | 'VIOLEE' | 'NON_APPLICABLE';
  valeurMesuree: number | null;
  seuil: number | null;
  taux: number | null;
}

export interface AlerteReponse {
  numero: string;
  consequence: ConsequenceAlerte;
  motif: string;
  listeNoire: string | null;
}

export interface CumulReponse {
  cible: string;
  perimetre: string;
  tranche: string;
  reservation: 'PROVISOIRE';
  nbTransactions: number;
  montantCumule: number;
  soldeCalcule: number;
}

export interface ReponseEvaluation {
  reference: string;
  pays: string;
  montant: number;
  devise: string;
  verdict: Verdict;
  score: number;
  niveau: Niveau;
  signalee: boolean;
  statutOperationnel: 'EN_ATTENTE';
  motifs: ControleReponse[];
  controles: ControleReponse[];
  alertes: AlerteReponse[];
  cumuls: CumulReponse[];
}
