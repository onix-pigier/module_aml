// Fabriques de données de recette. Numéros valides en E.164 (docs/recette.md) :
// CI : 10 chiffres nationaux (+225…), GN : 9 chiffres (+224…).

let compteur = 0;

/** Numéro ivoirien national distinct à chaque appel (préfixe 07), et sa forme E.164. */
export function numeroCI(): { national: string; e164: string } {
  compteur += 1;
  const national = `07${String(compteur).padStart(8, '0')}`;
  return { national, e164: `+225${national}` };
}

/** Numéro guinéen national distinct à chaque appel (préfixe 62), et sa forme E.164. */
export function numeroGN(): { national: string; e164: string } {
  compteur += 1;
  const national = `62${String(compteur).padStart(7, '0')}`;
  return { national, e164: `+224${national}` };
}

/** Référence (= clé d'idempotence par défaut) unique dans la recette. */
export function reference(prefixe: string): string {
  compteur += 1;
  return `${prefixe}-${String(compteur).padStart(4, '0')}`;
}

export interface DemandeEvaluation {
  reference: string;
  cleIdempotence: string;
  serviceCode: string;
  paysCode: string;
  natureOperation: 'CASHIN' | 'CASHOUT' | 'PAIEMENT_MARCHAND';
  montant: number;
  dateHeure: string;
  devise?: string;
  numeroOrigine?: string;
  numeroDestination?: string;
  agenceOrigine?: string;
  agenceDestination?: string;
  partenaireCode?: string;
  identiteDeclaree?: {
    nom: string;
    prenom: string;
    dateNaissance: string;
    lieuNaissance?: string;
    numeroPiece?: string;
  };
}

const NATURE_PAR_SERVICE: Record<string, DemandeEvaluation['natureOperation']> = {
  MTN_CASHIN: 'CASHIN',
  ORANGE_CASHIN: 'CASHIN',
  MTN_CASHOUT: 'CASHOUT',
  ORANGE_CASHOUT: 'CASHOUT',
  WAVE_PAIEMENT: 'PAIEMENT_MARCHAND',
};

/** Demande d'évaluation conforme à l'annexe 1 complétée ; `dateHeure` = instant fourni. */
export function demande(
  champs: Partial<DemandeEvaluation> & Pick<DemandeEvaluation, 'serviceCode' | 'montant'>,
  instant: Date,
): DemandeEvaluation {
  const ref = champs.reference ?? reference('REC');
  return {
    reference: ref,
    cleIdempotence: ref,
    paysCode: 'CI-TOUCH',
    natureOperation: NATURE_PAR_SERVICE[champs.serviceCode],
    dateHeure: instant.toISOString(),
    ...champs,
  };
}
