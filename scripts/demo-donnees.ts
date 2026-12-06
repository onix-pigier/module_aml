/**
 * Données de démonstration (`npm run demo:donnees`) : rejoue par l'API, comme une plateforme de
 * paiement, quelques évaluations et confirmations sur la base de l'API lancée (base de développement
 * `aml`), pour que l'interface /admin et les figures du mémoire montrent de vraies données :
 *   - des cumuls non nuls, dont un numéro à 93 % de son plafond journalier (scénario 2) ;
 *   - une transaction signalée par la règle d'écart au profil habituel (scénario 17) ;
 *   - une alerte après exécution sur le cumul confirmé (scénario 18) ;
 *   - un numéro et une identité bannis par une règle APRÈS, puis une opération bloquée (scénario 19).
 * Aucune donnée n'est écrite à la main : tout passe par les routes de la plateforme. Numéros,
 * références et identité sont neufs à chaque passage (le script peut être relancé).
 * Le délai minimal entre deux opérations d'un même numéro (R_DELAI_NUMERO, 10 s) impose des pauses :
 * le script dure environ 45 s.
 *
 * Prérequis : API démarrée en local (`npm run dev` ou `npm start`) sur la base `aml`, seed appliqué.
 * Variables : API_KEYS (première clé), AML_API_URL (défaut http://localhost:$PORT, sinon 3000), lues dans `.env`.
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface OptionsDemo {
  url: string;
  cle: string;
  /** Pause entre deux opérations d'un même numéro (secondes) : vraie attente, ou horloge simulée en test. */
  attendre: (secondes: number) => Promise<void> | void;
  journal?: (ligne: string) => void;
}

export interface BilanDemo {
  procheDuPlafond: { numero: string; references: string[] };
  ecartProfil: { numero: string; reference: string; score: number };
  alerteApres: { numero: string; reference: string; alerte: string };
  bannissement: { numero: string; identite: string; inscription: string; referenceBloquee: string };
}

type Corps = Record<string, unknown>;
interface Evaluation {
  reference: string;
  verdict: 'AUTORISEE' | 'BLOQUEE';
  score: number;
  signalee: boolean;
  alertes: { numero: string; consequence: string; listeNoire: string | null }[];
}
interface Confirmation {
  alertes: { numero: string; consequence: string; listeNoire: string | null }[];
}

/** Pause minimale entre deux opérations d'un même numéro : R_DELAI_NUMERO (10 s), avec une marge. */
const PAUSE = 11;
const PRENOMS = ['Awa', 'Aya', 'Mariam', 'Fatou', 'Adjoua', 'Affoué'];

const hasard = (n: number) => Math.floor(Math.random() * n);
/** Numéro ivoirien mobile neuf (07 + 8 chiffres) et sa forme E.164. */
function numeroCI(): { national: string; e164: string } {
  const national = `07${String(hasard(100_000_000)).padStart(8, '0')}`;
  return { national, e164: `+225${national}` };
}

/** L'API doit être locale : ce script écrit des transactions et des inscriptions en liste noire. */
export function verifierUrlLocale(url: string): void {
  const hote = new URL(url).hostname;
  if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(hote)) {
    throw new Error(`Données de démonstration : API locale seulement (reçu ${hote}).`);
  }
}

export async function rejouerDemo(o: OptionsDemo): Promise<BilanDemo> {
  verifierUrlLocale(o.url);
  const journal = o.journal ?? (() => {});
  const lot = Date.now().toString(36).toUpperCase();
  let n = 0;
  const reference = (scenario: string) => `DEMO-${lot}-${scenario}-${++n}`;

  async function appeler<T>(chemin: string, corps: Corps): Promise<T> {
    const reponse = await fetch(new URL(chemin, o.url), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': o.cle },
      body: JSON.stringify(corps),
    });
    const texte = await reponse.text();
    if (reponse.status !== 200) throw new Error(`${chemin} : ${reponse.status} ${texte}`);
    return JSON.parse(texte) as T;
  }

  /** Évaluation d'un retrait ou d'un dépôt (annexe 1) ; le verdict attendu est vérifié. */
  async function evaluer(scenario: string, champs: Corps, attendu: Evaluation['verdict']): Promise<Evaluation> {
    const ref = reference(scenario);
    const service = String(champs.serviceCode);
    const corps = {
      reference: ref,
      cleIdempotence: ref,
      paysCode: 'CI-TOUCH',
      natureOperation: service.endsWith('CASHIN') ? 'CASHIN' : 'CASHOUT',
      dateHeure: new Date().toISOString(),
      ...champs,
    };
    const r = await appeler<Evaluation>('/aml/v1/evaluations', corps);
    if (r.verdict !== attendu) {
      throw new Error(`${ref} : verdict ${r.verdict} au lieu de ${attendu} (seed absent ou modifié ?) ${JSON.stringify(r)}`);
    }
    journal(`  ${ref} ${service} ${String(champs.montant)} F : ${r.verdict}, score ${r.score}${r.signalee ? ', signalée' : ''}`);
    return r;
  }

  const confirmer = (ref: string) => appeler<Confirmation>(`/aml/v1/evaluations/${encodeURIComponent(ref)}/confirm`, { statut: 'REUSSIE' });

  /** Scénario 2 (cumuls) : 450 000 F de retrait puis 15 000 F de dépôt → 465 000 / 500 000 F par jour, signalée. */
  async function procheDuPlafond(): Promise<BilanDemo['procheDuPlafond']> {
    const num = numeroCI();
    journal(`Cumuls proches du plafond : ${num.e164}`);
    const retrait = await evaluer('S02', { serviceCode: 'MTN_CASHOUT', montant: 450_000, numeroOrigine: num.national }, 'AUTORISEE');
    await confirmer(retrait.reference);
    await o.attendre(PAUSE);
    const depot = await evaluer('S02', { serviceCode: 'MTN_CASHIN', montant: 15_000, numeroOrigine: num.national }, 'AUTORISEE');
    await confirmer(depot.reference);
    return { numero: num.e164, references: [retrait.reference, depot.reference] };
  }

  /** Scénario 17 : trois retraits réussis (profil, moyenne 20 000 F), puis 61 000 F > 300 % → signalée, alerte. */
  async function ecartProfil(): Promise<BilanDemo['ecartProfil']> {
    const num = numeroCI();
    journal(`Écart au profil habituel (AG_TOTAL_04) : ${num.e164}`);
    const retrait = (montant: number) => ({ serviceCode: 'MTN_CASHOUT', montant, numeroOrigine: num.national, agenceOrigine: 'AG_TOTAL_04' });
    for (const montant of [20_000, 22_000, 18_000]) {
      const r = await evaluer('S17', retrait(montant), 'AUTORISEE');
      await confirmer(r.reference);
      await o.attendre(PAUSE);
    }
    const r = await evaluer('S17', retrait(61_000), 'AUTORISEE');
    if (!r.signalee || r.alertes.length === 0) throw new Error(`${r.reference} : ni signalée ni alertée (règle R_ECART_PROFIL_DEMO absente ?)`);
    await confirmer(r.reference);
    return { numero: num.e164, reference: r.reference, score: r.score };
  }

  /** Scénario 18 : 120 000 + 70 000 + 50 000 F confirmés → 240 000 > 200 000 F, alerte à la 3e confirmation. */
  async function alerteApres(): Promise<BilanDemo['alerteApres']> {
    const num = numeroCI();
    journal(`Alerte après exécution (AG_TOTAL_05) : ${num.e164}`);
    let derniere: { reference: string; confirmation: Confirmation } | null = null;
    for (const [i, montant] of [120_000, 70_000, 50_000].entries()) {
      if (i > 0) await o.attendre(PAUSE);
      const r = await evaluer('S18', { serviceCode: 'MTN_CASHOUT', montant, numeroOrigine: num.national, agenceOrigine: 'AG_TOTAL_05' }, 'AUTORISEE');
      derniere = { reference: r.reference, confirmation: await confirmer(r.reference) };
    }
    const alerte = derniere!.confirmation.alertes.find((a) => a.consequence === 'ALERTE');
    if (!alerte) throw new Error(`${derniere!.reference} : aucune alerte à la confirmation (règle R_CUMUL_CONFIRME_DEMO absente ?)`);
    journal(`  ${derniere!.reference} confirmée : alerte n° ${alerte.numero}`);
    return { numero: num.e164, reference: derniere!.reference, alerte: alerte.numero };
  }

  /** Scénario 19 : trois retraits réussis dans l'heure → bannissement à la 3e confirmation ; l'opération suivante est bloquée. */
  async function bannissement(): Promise<BilanDemo['bannissement']> {
    const num = numeroCI();
    const identite = {
      nom: 'Koné',
      prenom: PRENOMS[hasard(PRENOMS.length)],
      dateNaissance: `${1970 + hasard(30)}-${String(1 + hasard(12)).padStart(2, '0')}-${String(1 + hasard(28)).padStart(2, '0')}`,
      lieuNaissance: 'Bouaké',
      numeroPiece: `CI${String(hasard(100_000_000)).padStart(8, '0')}`,
    };
    journal(`Bannissement après exécution (AG_TOTAL_06) : ${num.e164}, ${identite.prenom} ${identite.nom}`);
    const retrait = (montant: number) => ({ serviceCode: 'MTN_CASHOUT', montant, numeroOrigine: num.national, agenceOrigine: 'AG_TOTAL_06', identiteDeclaree: identite });
    let inscription: string | null = null;
    for (const [i, montant] of [10_000, 11_000, 12_000].entries()) {
      if (i > 0) await o.attendre(PAUSE);
      const r = await evaluer('S19', retrait(montant), 'AUTORISEE');
      const c = await confirmer(r.reference);
      inscription = c.alertes.find((a) => a.consequence === 'BANNISSEMENT')?.listeNoire ?? inscription;
    }
    if (!inscription) throw new Error('Aucun bannissement à la 3e confirmation (règle R_NB_CONFIRME_DEMO absente ?)');
    journal(`  numéro et identité inscrits en liste noire (inscription n° ${inscription})`);
    await o.attendre(PAUSE);
    const bloquee = await evaluer('S19', retrait(13_000), 'BLOQUEE');
    return { numero: num.e164, identite: `${identite.prenom} ${identite.nom}`, inscription, referenceBloquee: bloquee.reference };
  }

  // Quatre numéros distincts : les scénarios sont indépendants et tournent en parallèle.
  const [a, b, c, d] = await Promise.all([procheDuPlafond(), ecartProfil(), alerteApres(), bannissement()]);
  return { procheDuPlafond: a, ecartProfil: b, alerteApres: c, bannissement: d };
}

// ---------------------------------------------------------------------------------------------------

async function principal(): Promise<void> {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const cle = (process.env.API_KEYS ?? '').split(',')[0]?.trim();
  if (!cle) throw new Error('API_KEYS absente (fichier .env)');
  const url = process.env.AML_API_URL ?? `http://localhost:${process.env.PORT ?? 3000}`;
  console.log(`Données de démonstration sur ${url} (environ 45 s)…`);
  const bilan = await rejouerDemo({
    url,
    cle,
    attendre: (s) => new Promise((fin) => setTimeout(fin, s * 1000)),
    journal: (l) => console.log(l),
  });
  console.log(`
À consulter dans /admin (pays : Côte d'Ivoire) :
  Cumuls          téléphone ${bilan.procheDuPlafond.numero} (93 % du plafond journalier), agences AG_TOTAL_04, AG_TOTAL_05, AG_TOTAL_06
  Signalées       ${bilan.ecartProfil.reference} (score ${bilan.ecartProfil.score}, écart au profil de ${bilan.ecartProfil.numero})
  Alertes         n° ${bilan.alerteApres.alerte} (cumul confirmé de ${bilan.alerteApres.numero}), filtre agence AG_TOTAL_05
  Liste noire     n° ${bilan.bannissement.inscription} (${bilan.bannissement.numero}) et l'identité ${bilan.bannissement.identite} ; ${bilan.bannissement.referenceBloquee} bloquée`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  principal().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
