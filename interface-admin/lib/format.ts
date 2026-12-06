import type { Inscription, Periode, Perimetre, ResultatReinitialisation } from './api';

const nombre = new Intl.NumberFormat('fr-FR');
/** Heure du serveur en UTC, comme les tranches des compteurs (la Côte d'Ivoire et la Guinée sont en UTC+0). */
const dateHeure = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC' });

export const PERIODES: Periode[] = ['HEURE', 'JOUR', 'SEMAINE', 'MOIS'];
export const PERIMETRES: Perimetre[] = ['PAYIN', 'PAYOUT', 'TOUS'];

export const LIBELLE_PERIODE: Record<Periode, string> = { HEURE: 'Heure', JOUR: 'Jour', SEMAINE: 'Semaine', MOIS: 'Mois' };
export const LIBELLE_PERIMETRE: Record<Perimetre, string> = { PAYIN: 'PAYIN', PAYOUT: 'PAYOUT', TOUS: 'Tous services' };

/** Un seul libellé par type de cible, partout dans l'interface (sélecteur, sous-titres, dialogue, liste noire). */
export const LIBELLE_TYPE_CIBLE = { TELEPHONE: 'Téléphone', AGENCE: 'Agence', PARTENAIRE: 'Réseau', IDENTITE: 'Identité' } as const;

export const LIBELLE_CONSEQUENCE = { ALERTE: 'Alerte', BLOCAGE: 'Blocage', BANNISSEMENT: 'Bannissement' } as const;
export const LIBELLE_STATUT_ALERTE = { NOUVELLE: 'Nouvelle', EN_COURS: 'En cours', TRAITEE: 'Traitée', CLASSEE: 'Classée' } as const;
export const LIBELLE_STATUT_INSCRIPTION = { ACTIVE: 'Active', LEVEE_DEMANDEE: 'Levée demandée', LEVEE: 'Levée' } as const;
export const LIBELLE_ORIGINE = { MANUELLE: 'Manuelle', AUTOMATIQUE: 'Automatique' } as const;
export const LIBELLE_STATUT_OPERATIONNEL = { EN_ATTENTE: 'En attente', REUSSIE: 'Réussie', ECHOUEE: 'Échouée', ANNULEE: 'Annulée' } as const;
export const LIBELLE_VERDICT = { AUTORISEE: 'Autorisée', BLOQUEE: 'Bloquée' } as const;

/** Entrée de liste au format du back-office : « code (libellé) ». */
export const codeLibelle = (code: string, libelle: string) => `${code} (${libelle})`;

/**
 * Périodes du tableau « Par période » : celles qu'un plafond vise sont mises en avant, les autres repliées.
 * Sans aucun plafond, rien n'est mis en avant : les quatre périodes restent affichées.
 */
export function periodesEnAvant(regles: { periode: Periode }[]): { enAvant: Periode[]; repliees: Periode[] } {
  const visees = new Set(regles.map((r) => r.periode));
  if (visees.size === 0) return { enAvant: PERIODES, repliees: [] };
  return { enAvant: PERIODES.filter((p) => visees.has(p)), repliees: PERIODES.filter((p) => !visees.has(p)) };
}

/** Tronque au milieu (début…fin) : les identifiants se distinguent souvent par leur fin. Court : inchangé. */
export const tronquerMilieu = (s: string, debut = 8, fin = 6) => (s.length <= debut + fin + 1 ? s : `${s.slice(0, debut)}…${s.slice(-fin)}`);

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

// --- Motifs d'alerte et causes d'inscription ---------------------------------------------------

/** Motif d'alerte découpé pour l'affichage. */
export interface MotifLu {
  regle: string;
  intitule: string;
  /** Cible avec son libellé (« Téléphone +225… »). */
  cible: string;
  /** Ce qui a été constaté (« Nombre de transactions : 3 pour 2 au plus »). */
  constat: string;
  /** Complément : profil habituel d'un écart, ou numéro de l'inscription d'une partie listée. */
  precision: string | null;
}

// Formats fixés par le serveur (src/evaluations/alertes-regles.ts, motifAlerte ; evaluations.service.ts, partie listée) :
// « [CODE] intitulé — CIBLE valeur — mesure : valeur pour un maximum (ou minimum) de seuil[ (profil)] »
// « [CODE] intitulé — CIBLE valeur — inscription numéro : cause ».
// L'intitulé est libre et peut contenir « — » : chaque format est une seule expression ancrée, la cible
// a la forme stricte de ses valeurs (E.164 ou code sans espace ; identité = nom et prénoms normalisés,
// lettres seules) et la mesure est l'un des libellés du serveur (LIBELLE_MESURE), pour que la seule
// découpe possible soit la bonne. Sinon, le motif est affiché tel quel.
const CIBLE = '(?:TELEPHONE|AGENCE|PARTENAIRE) \\S+|IDENTITE \\S+ \\S+';
const LIBELLES_MESURE = [
  'Montant par transaction',
  'Nombre de transactions',
  'Montant cumulé',
  'Série de montants identiques',
  'Délai depuis la transaction précédente \\(s\\)',
  'Montant comparé au profil habituel',
].join('|');
const MOTIF_MESURE = new RegExp(
  `^\\[([^\\]]+)\\] (.+?) — (${CIBLE}) — (${LIBELLES_MESURE}) : (\\d+) pour un (maximum|minimum) de (\\d+)(?: \\((.+)\\))?$`,
  's',
);
const MOTIF_INSCRIPTION = new RegExp(`^\\[([^\\]]+)\\] (.+?) — (${CIBLE}) — inscription (\\S+) : (.+)$`, 's');
const BANNISSEMENT = /^Règle (\S+) : bannissement automatique$/;
const MANUELLE = /^Inscription manuelle par (.+?)(?: — (.+))?$/s;

/** Nombres de 4 chiffres ou plus d'un texte du serveur, groupés à la française (20000 → 20 000). */
const grouperNombres = (texte: string) => texte.replace(/\d{4,}/g, (n) => formatNombre(Number(n)));

/**
 * Motif d'alerte découpé (règle, cible, constat) ; null si le texte ne suit pas le format du serveur
 * (motif tronqué à 255 caractères, ancien format) : l'écran affiche alors le motif tel quel.
 */
export function lireMotif(motif: string): MotifLu | null {
  const inscription = MOTIF_INSCRIPTION.exec(motif);
  if (inscription) {
    const [, regle, intitule, cible, numero, cause] = inscription;
    // Partie déjà listée : la raison de l'inscription compte plus que son numéro.
    return { regle, intitule, cible: formatCible(cible), constat: formatCause(cause), precision: `Inscription n° ${numero}` };
  }
  const mesure = MOTIF_MESURE.exec(motif);
  if (!mesure) return null;
  const [, regle, intitule, cible, libelle, valeur, borne, seuil, profil] = mesure;
  // Le délai est en secondes : l'unité suit les valeurs plutôt que le libellé.
  const unite = libelle.endsWith(' (s)') ? ' s' : '';
  const constat =
    `${libelle.replace(/ \(s\)$/, '')} : ${formatNombre(Number(valeur))}${unite} pour ` +
    `${formatNombre(Number(seuil))}${unite} ${borne === 'maximum' ? 'au plus' : 'au moins'}`;
  return { regle, intitule, cible: formatCible(cible), constat, precision: profil ? grouperNombres(profil) : null };
}

/** Cause d'inscription en une ligne : « Règle X : bannissement automatique » → « Bannissement automatique par la règle X ». */
export function formatCause(cause: string): string {
  const b = BANNISSEMENT.exec(cause);
  return b ? `Bannissement automatique par la règle ${b[1]}` : cause;
}

/** Cause d'une inscription en liste noire, détaillée pour le tableau. */
export interface CauseLue {
  titre: string;
  /** Règle qui a banni la cible (inscription automatique), avec son intitulé quand le motif est lisible. */
  regle: { code: string; intitule: string | null } | null;
  /** Constat qui a déclenché le bannissement, ou auteur et complément d'une inscription manuelle. */
  details: string[];
}

/**
 * Cause d'une inscription : une inscription automatique garde dans sa description le motif de l'alerte
 * de bannissement, découpé ici ; une inscription manuelle porte son auteur. Sinon, cause et description telles quelles.
 */
export function lireCause(i: Inscription): CauseLue {
  // Seule une inscription automatique est un bannissement : une cause manuelle peut reprendre ce texte.
  const banni = i.origine === 'AUTOMATIQUE' ? BANNISSEMENT.exec(i.cause) : null;
  const motif = i.origine === 'AUTOMATIQUE' && i.description ? lireMotif(i.description) : null;
  if (banni && motif) {
    // L'identité déclarée est bannie avec la cible qui a violé la règle : le motif nomme cette cible.
    const details = [motif.constat];
    if (i.typeCible === 'IDENTITE') details.push(`Identité déclarée dans l'opération (${motif.cible})`);
    return { titre: 'Bannissement automatique', regle: { code: motif.regle, intitule: motif.intitule }, details };
  }
  if (banni) return { titre: 'Bannissement automatique', regle: { code: banni[1], intitule: null }, details: i.description ? [i.description] : [] };
  const manuelle = i.origine === 'MANUELLE' && i.description ? MANUELLE.exec(i.description) : null;
  if (manuelle) return { titre: i.cause, regle: null, details: [`Inscription manuelle par ${manuelle[1]}`, ...(manuelle[2] ? [manuelle[2]] : [])] };
  return { titre: i.cause, regle: null, details: [LIBELLE_ORIGINE[i.origine], ...(i.description ? [i.description] : [])] };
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
