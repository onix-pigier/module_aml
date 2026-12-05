import type { Inscription, Periode, Perimetre, ResultatReinitialisation } from './api';

const nombre = new Intl.NumberFormat('fr-FR');
/** Heure du serveur en UTC, comme les tranches des compteurs (la Côte d'Ivoire et la Guinée sont en UTC+0). */
const dateHeure = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC' });

export const PERIODES: Periode[] = ['HEURE', 'JOUR', 'SEMAINE', 'MOIS'];
export const PERIMETRES: Perimetre[] = ['PAYIN', 'PAYOUT', 'TOUS'];

export const LIBELLE_PERIODE: Record<Periode, string> = { HEURE: 'Heure', JOUR: 'Jour', SEMAINE: 'Semaine', MOIS: 'Mois' };
export const LIBELLE_PERIMETRE: Record<Perimetre, string> = { PAYIN: 'PAYIN', PAYOUT: 'PAYOUT', TOUS: 'Tous services' };

/** Un seul libellé par type de cible, partout dans l'interface (sélecteur, sous-titres, dialogue, liste noire). */
export const LIBELLE_TYPE_CIBLE = { TELEPHONE: 'Téléphone', AGENCE: 'Agence', PARTENAIRE: 'Partenaire', IDENTITE: 'Identité' } as const;

export const LIBELLE_CONSEQUENCE = { ALERTE: 'Alerte', BLOCAGE: 'Blocage', BANNISSEMENT: 'Bannissement' } as const;
export const LIBELLE_STATUT_ALERTE = { NOUVELLE: 'Nouvelle', EN_COURS: 'En cours', TRAITEE: 'Traitée', CLASSEE: 'Classée' } as const;
export const LIBELLE_STATUT_INSCRIPTION = { ACTIVE: 'Active', LEVEE_DEMANDEE: 'Levée demandée', LEVEE: 'Levée' } as const;
export const LIBELLE_ORIGINE = { MANUELLE: 'Manuelle', AUTOMATIQUE: 'Automatique' } as const;
export const LIBELLE_STATUT_OPERATIONNEL = { EN_ATTENTE: 'En attente', REUSSIE: 'Réussie', ECHOUEE: 'Échouée', ANNULEE: 'Annulée' } as const;

export const formatNombre = (n: number) => nombre.format(n);
export const formatMontant = (n: number, devise: string) => `${nombre.format(n)} ${devise}`;
export const formatTransactions = (n: number) => `${nombre.format(n)} transaction${n > 1 ? 's' : ''}`;
/** Date ISO → « 05/12/2026 21:46 » (UTC). */
export const formatDateHeure = (iso: string) => dateHeure.format(new Date(iso));

/** Tranche lisible : 2026113016 → 30/11/2026 16 h ; 2026-W49 → semaine 49 ; 202611 → 11/2026. */
export function formatTranche(periode: Periode, tranche: string): string {
  const t = tranche;
  switch (periode) {
    case 'HEURE':
      return t.length === 10 ? `${t.slice(6, 8)}/${t.slice(4, 6)}/${t.slice(0, 4)} ${t.slice(8, 10)} h` : t;
    case 'JOUR':
      return t.length === 8 ? `${t.slice(6, 8)}/${t.slice(4, 6)}/${t.slice(0, 4)}` : t;
    case 'SEMAINE': {
      const m = /^(\d{4})-W(\d{2})$/.exec(t);
      return m ? `Semaine ${Number(m[2])} · ${m[1]}` : t;
    }
    case 'MOIS':
      return t.length === 6 ? `${t.slice(4, 6)}/${t.slice(0, 4)}` : t;
  }
}

/**
 * Valeur d'un plafond de règle (cumul, maximum ou reste) selon sa nature, donnée par l'API (`mesure`) :
 * un plafond de nombre (nbMax) se compte en transactions, un plafond de cumul (cumMax) en montant.
 */
export const formatPlafond = (valeur: number, mesure: 'NOMBRE' | 'CUMUL', devise: string) =>
  mesure === 'CUMUL' ? formatMontant(valeur, devise) : formatNombre(valeur);

/** Cible renvoyée par l'API (« TELEPHONE +2250505998877 ») → « Téléphone +2250505998877 ». */
export function formatCible(cible: string): string {
  const espace = cible.indexOf(' ');
  const type = espace < 0 ? cible : cible.slice(0, espace);
  const libelle = LIBELLE_TYPE_CIBLE[type as keyof typeof LIBELLE_TYPE_CIBLE];
  return libelle ? `${libelle}${espace < 0 ? '' : cible.slice(espace)}` : cible;
}

/** Valeur seule de la cible renvoyée par l'API (« TELEPHONE +225… » → « +225… »). */
export const valeurCible = (cible: string) => (cible.includes(' ') ? cible.slice(cible.indexOf(' ') + 1) : cible);

// --- Réinitialisation -------------------------------------------------------------------------

type Compteur = ResultatReinitialisation['compteurs'][number];

/** Compteurs de la réinitialisation rangés comme le tableau des cumuls : période × périmètre. */
export function matriceCompteurs(resultat: ResultatReinitialisation): { periode: Periode; tranche: string; cellules: (Compteur | null)[] }[] {
  return PERIODES.flatMap((periode) => {
    const lignes = resultat.compteurs.filter((c) => c.periode === periode);
    if (lignes.length === 0) return [];
    return [{ periode, tranche: lignes[0].tranche, cellules: PERIMETRES.map((p) => lignes.find((c) => c.perimetre === p) ?? null) }];
  });
}

/**
 * Résumé chiffré d'une réinitialisation pour la confirmation : par période, le compteur « Tous services »
 * (qui comprend PAYIN et PAYOUT), à défaut le premier périmètre présent.
 */
export function resumeReinitialisation(resultat: ResultatReinitialisation): { periode: Periode; avant: Compteur['avant']; apres: Compteur['apres'] }[] {
  return matriceCompteurs(resultat).map(({ periode, cellules }) => {
    const c = cellules[PERIMETRES.indexOf('TOUS')] ?? cellules.find((x) => x !== null)!;
    return { periode, avant: c.avant, apres: c.apres };
  });
}

// --- Liste noire ------------------------------------------------------------------------------

/** Cible d'une inscription, telle qu'elle est enregistrée (numéro E.164, code d'agence, identité normalisée). */
export function cibleInscription(i: Inscription): string {
  switch (i.typeCible) {
    case 'TELEPHONE':
      return i.telephone ?? '—';
    case 'AGENCE':
      return i.agence ?? '—';
    case 'IDENTITE':
      return [`${i.nom ?? ''} ${i.prenoms ?? ''}`.trim(), i.dateLieuNaissance ? `né(e) le ${i.dateLieuNaissance}` : null, i.numeroPiece ? `pièce ${i.numeroPiece}` : null]
        .filter(Boolean)
        .join(' · ');
  }
}

/** Même comparaison que l'API : le validateur d'une levée doit être distinct du demandeur, sans tenir compte de la casse. */
export const memeUtilisateur = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Étape de levée possible pour l'utilisateur courant : demander (inscription active), valider (levée
 * demandée par un autre utilisateur), attendre un second utilisateur (levée qu'il a lui-même demandée), ou rien.
 */
export function etapeLevee(i: Inscription, utilisateur: string): 'demander' | 'valider' | 'attendre' | null {
  if (i.statut === 'ACTIVE') return 'demander';
  if (i.statut !== 'LEVEE_DEMANDEE') return null;
  return i.validationLevee !== null && memeUtilisateur(i.validationLevee, utilisateur) ? 'attendre' : 'valider';
}
