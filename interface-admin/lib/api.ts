/**
 * Appels à l'API AML (mêmes routes que les plateformes, docs/api.md chap. V), uniquement des routes existantes :
 *   GET  /aml/v1/pays, /aml/v1/services, /aml/v1/partenaires (listes « code (libellé) » des filtres)
 *   GET  /aml/v1/accumulations/cumuls
 *   POST /aml/v1/accumulations/reinitialisation
 *   GET  /aml/v1/alertes
 *   GET  /aml/v1/transactions-signalees
 *   GET  /aml/v1/liste-noire
 *   POST /aml/v1/liste-noire/{numero}/levee/demande
 *   POST /aml/v1/liste-noire/{numero}/levee/validation
 * avec la clé d'API (x-api-key) et le nom de l'utilisateur (x-utilisateur), enregistré comme auteur.
 * Rien n'est conservé par le navigateur : les identifiants vivent dans l'état de la page.
 */

export type TypeCible = 'TELEPHONE' | 'AGENCE' | 'PARTENAIRE';
export type Periode = 'HEURE' | 'JOUR' | 'SEMAINE' | 'MOIS';
export type Perimetre = 'PAYIN' | 'PAYOUT' | 'TOUS';

export interface Identifiants {
  cle: string;
  utilisateur: string;
}

export interface Pays {
  code: string;
  libelle: string;
  devise: string;
}

export interface ServiceRef {
  code: string;
  libelle: string;
  type: 'PAYIN' | 'PAYOUT';
}

export interface PartenaireRef {
  code: string;
  libelle: string;
}

/** Référentiel chargé à la connexion : pays, services et partenaires réseau actifs. */
export interface Referentiel {
  pays: Pays[];
  services: ServiceRef[];
  partenaires: PartenaireRef[];
}

export interface CumulsCible {
  pays: string;
  devise: string;
  cible: string;
  periodes: { periode: Periode; tranche: string; perimetre: Perimetre; nbTransactions: number; montantCumule: number }[];
  regles: { regle: string; periode: Periode; mesure: 'NOMBRE' | 'CUMUL'; cumul: number; maximum: number; reste: number; taux: number }[];
}

export interface Portee {
  paysCode: string;
  typeCible: TypeCible;
  valeurCible: string;
  periode?: Periode;
}

export interface Grandeurs {
  nbTransactions: number;
  montantCumule: number;
}

export interface ResultatReinitialisation {
  apercu: boolean;
  compteurs: { cible: string; perimetre: Perimetre; periode: Periode; tranche: string; avant: Grandeurs; apres: Grandeurs }[];
}

export type StatutAlerte = 'NOUVELLE' | 'EN_COURS' | 'TRAITEE' | 'CLASSEE';
export type StatutOperationnel = 'EN_ATTENTE' | 'REUSSIE' | 'ECHOUEE' | 'ANNULEE';

/** Données de la transaction reprises dans les listes de suivi (colonnes du back-office). */
export interface DonneesTransaction {
  pays: string;
  libellePays: string;
  service: string;
  libelleService: string;
  montant: number;
  numeroOrigine: string | null;
  numeroDestination: string | null;
  agence: string | null;
  nomAgence: string | null;
  partenaire: string | null;
  libellePartenaire: string | null;
  statutOperationnel: StatutOperationnel;
  verdict: 'AUTORISEE' | 'BLOQUEE';
  score: number;
}

/** Filtres de la transaction : date de transaction (jours UTC, bornes incluses), état, pays, agence, service, réseau, destinataire. */
export interface FiltreTransaction {
  dateDebut?: string;
  dateFin?: string;
  etat?: StatutOperationnel;
  paysCode?: string;
  agence?: string;
  serviceCode?: string;
  partenaireCode?: string;
  /** Numéro de destination, sinon d'origine. */
  destinataire?: string;
}

export interface Alerte extends DonneesTransaction {
  numero: string;
  dateHeure: string;
  consequence: 'ALERTE' | 'BLOCAGE' | 'BANNISSEMENT';
  statut: StatutAlerte;
  motif: string;
  regle: string;
  transaction: string;
  listeNoire: string | null;
}

export interface TransactionSignalee extends DonneesTransaction {
  reference: string;
  dateEvaluation: string;
}

export type StatutInscription = 'ACTIVE' | 'LEVEE_DEMANDEE' | 'LEVEE';
export type TypeCibleInscription = 'TELEPHONE' | 'IDENTITE' | 'AGENCE';

export interface Inscription {
  numero: string;
  typeCible: TypeCibleInscription;
  telephone: string | null;
  agence: string | null;
  nom: string | null;
  prenoms: string | null;
  dateLieuNaissance: string | null;
  numeroPiece: string | null;
  cause: string;
  description: string | null;
  origine: 'MANUELLE' | 'AUTOMATIQUE';
  dateInscription: string;
  statut: StatutInscription;
  /** Demandeur (levée demandée), puis « demandeur / validateur » (levée validée). */
  validationLevee: string | null;
  dateLevee: string | null;
}

export class ErreurApi extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function appeler<T>(ids: Identifiants, methode: 'GET' | 'POST', route: string, corps?: object): Promise<T> {
  const entetes: Record<string, string> = { 'x-api-key': ids.cle };
  if (ids.utilisateur) entetes['x-utilisateur'] = ids.utilisateur;
  if (corps) entetes['content-type'] = 'application/json';
  let reponse: Response;
  try {
    reponse = await fetch(route, { method: methode, headers: entetes, body: corps ? JSON.stringify(corps) : undefined, cache: 'no-store' });
  } catch {
    throw new ErreurApi(0, 'API injoignable : vérifiez que le module AML est démarré.');
  }
  const donnees: unknown = await reponse.json().catch(() => null);
  if (!reponse.ok) throw new ErreurApi(reponse.status, messageErreur(reponse.status, donnees));
  return donnees as T;
}

function messageErreur(status: number, donnees: unknown): string {
  if (status === 401) return "Clé d'API absente ou invalide.";
  const message = (donnees as { message?: unknown } | null)?.message;
  const details = ([] as unknown[])
    .concat(message ?? [])
    .map((m) =>
      typeof m === 'string'
        ? m
        : (m as { message?: string; path?: string[] })?.message
          ? `${((m as { path?: string[] }).path ?? []).join('.')} : ${(m as { message: string }).message}`
          : JSON.stringify(m),
    );
  return details.length > 0 ? details.join(' ; ') : `Erreur ${status}`;
}

export const listerPays = (ids: Identifiants) => appeler<Pays[]>({ cle: ids.cle, utilisateur: '' }, 'GET', '/aml/v1/pays');

export const chargerReferentiel = async (ids: Identifiants): Promise<Referentiel> => {
  const sans = { cle: ids.cle, utilisateur: '' };
  const [pays, services, partenaires] = await Promise.all([
    listerPays(ids),
    appeler<ServiceRef[]>(sans, 'GET', '/aml/v1/services'),
    appeler<PartenaireRef[]>(sans, 'GET', '/aml/v1/partenaires'),
  ]);
  return { pays, services, partenaires };
};

export const consulterCumuls = (ids: Identifiants, cible: Omit<Portee, 'periode'>) =>
  appeler<CumulsCible>(
    ids,
    'GET',
    `/aml/v1/accumulations/cumuls?${new URLSearchParams({ paysCode: cible.paysCode, typeCible: cible.typeCible, valeurCible: cible.valeurCible })}`,
  );

export const reinitialiser = (ids: Identifiants, portee: Portee, motif: string, confirmer: boolean) =>
  appeler<ResultatReinitialisation>(ids, 'POST', '/aml/v1/accumulations/reinitialisation', {
    portee,
    motif,
    ...(confirmer ? { confirmer: true } : {}),
  });

/** Filtres facultatifs : seuls les filtres renseignés sont envoyés. */
const requete = (filtres: object) => {
  const p = new URLSearchParams(Object.entries(filtres).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1] !== ''));
  return p.size > 0 ? `?${p}` : '';
};

export const listerAlertes = (ids: Identifiants, filtre: FiltreTransaction & { statut?: StatutAlerte }) =>
  appeler<Alerte[]>(ids, 'GET', `/aml/v1/alertes${requete(filtre)}`);

export const listerSignalees = (ids: Identifiants, filtre: FiltreTransaction) =>
  appeler<TransactionSignalee[]>(ids, 'GET', `/aml/v1/transactions-signalees${requete(filtre)}`);

export const listerListeNoire = (ids: Identifiants, filtre: { statut?: StatutInscription; typeCible?: TypeCibleInscription }) =>
  appeler<Inscription[]>(ids, 'GET', `/aml/v1/liste-noire${requete(filtre)}`);

/** Levée en double validation : étape 1 (demande), puis étape 2 (validation par un second utilisateur). */
export const leverInscription = (ids: Identifiants, numero: string, etape: 'demande' | 'validation') =>
  appeler<Inscription>(ids, 'POST', `/aml/v1/liste-noire/${encodeURIComponent(numero)}/levee/${etape}`);
