/**
 * Appels à l'API AML (mêmes routes que les plateformes, docs/api.md chap. V) : uniquement
 *   GET  /aml/v1/pays
 *   GET  /aml/v1/accumulations/cumuls
 *   POST /aml/v1/accumulations/reinitialisation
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
    throw new ErreurApi(0, "API injoignable : vérifiez que le module AML est démarré.");
  }
  const donnees: unknown = await reponse.json().catch(() => null);
  if (!reponse.ok) throw new ErreurApi(reponse.status, messageErreur(reponse.status, donnees));
  return donnees as T;
}

function messageErreur(status: number, donnees: unknown): string {
  if (status === 401) return "Clé d'API absente ou invalide.";
  const message = (donnees as { message?: unknown } | null)?.message;
  const details = ([] as unknown[]).concat(message ?? []).map((m) =>
    typeof m === 'string' ? m : (m as { message?: string; path?: string[] })?.message
      ? `${((m as { path?: string[] }).path ?? []).join('.')} : ${(m as { message: string }).message}`
      : JSON.stringify(m),
  );
  return details.length > 0 ? details.join(' ; ') : `Erreur ${status}`;
}

export const listerPays = (ids: Identifiants) => appeler<Pays[]>({ cle: ids.cle, utilisateur: '' }, 'GET', '/aml/v1/pays');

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
