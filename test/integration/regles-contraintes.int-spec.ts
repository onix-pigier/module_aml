// Évolution du 04/12/2026 (étape 1) : contraintes SQL de REGLE_AML. Le refus « à la création »
// d'une règle incohérente est porté par la base (aucune route de création : 14 opérations).
// Chaque insertion fautive est refusée avec le code 23514 (violation de CHECK), sous le nom de sa contrainte.
import pg from 'pg';
import { URL_BASE_TEST } from '../../vitest.config.e2e.js';

const base = new pg.Client({ connectionString: URL_BASE_TEST });
const PREFIXE = 'R_TEST_CHECK_';

interface Colonnes {
  moment?: 'AVANT' | 'APRES';
  conseq?: 'BLOQUER' | 'BANNIR' | 'ALERTER';
  periode?: string | null;
  cible?: string | null;
  nbMax?: number | null;
  cumMax?: number | null;
  montMax?: number | null;
  serie?: number | null;
  delai?: number | null;
  seuilSig?: number | null;
  facteur?: number | null;
  fenetre?: number | null;
  histMin?: number | null;
}

/** Insère une règle CI (plafond de cumul AVANT par défaut) ; le code est unique par appel. */
let n = 0;
function inserer(c: Colonnes) {
  const v = {
    moment: 'AVANT', conseq: 'BLOQUER', periode: 'JOUR', cible: 'TELEPHONE', nbMax: null, cumMax: 500_000, montMax: null,
    serie: null, delai: null, seuilSig: null, facteur: null, fenetre: null, histMin: null, ...c,
  };
  return base.query(
    `INSERT INTO regle_aml ("code_Reg", "fam_Reg", "int_Reg", "perim_Reg", "moment_Reg", "period_Reg", "nbMax_Reg", "cumMax_Reg",
       "montMax_Reg", "serie_Reg", "delai_Reg", "cible_Reg", "conseq_Reg", "seuilSig_Reg", "stat_Reg", "code_Pays",
       "facteur_Reg", "fenetre_Reg", "histMin_Reg")
     VALUES ($1, 'INTERNE', 'Règle de test', 'TOUS', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'INACTIF', 'CI-TOUCH', $12, $13, $14)`,
    [`${PREFIXE}${++n}`, v.moment, v.periode, v.nbMax, v.cumMax, v.montMax, v.serie, v.delai, v.cible, v.conseq, v.seuilSig, v.facteur, v.fenetre, v.histMin],
  );
}

async function refusee(c: Colonnes, contrainte: string): Promise<void> {
  await expect(inserer(c)).rejects.toMatchObject({ code: '23514', constraint: contrainte });
}

const ECART: Colonnes = { conseq: 'ALERTER', periode: null, cumMax: null, facteur: 300, fenetre: 30, histMin: 3 };
const APRES: Colonnes = { moment: 'APRES', conseq: 'ALERTER' };

describe('REGLE_AML : contraintes des règles APRÈS et des règles d’écart', () => {
  beforeAll(async () => {
    await base.connect();
  });
  afterEach(async () => {
    await base.query(`DELETE FROM regle_aml WHERE "code_Reg" LIKE '${PREFIXE}%'`);
  });
  afterAll(async () => {
    try {
      await base.query(`DELETE FROM regle_aml WHERE "code_Reg" LIKE '${PREFIXE}%'`);
    } finally {
      await base.end();
    }
  });

  it('acceptées : ALERTER avant exécution, APRÈS ALERTER (cumul), APRÈS BANNIR (nombre), règle d’écart', async () => {
    await inserer({ conseq: 'ALERTER' });
    await inserer(APRES);
    await inserer({ ...APRES, conseq: 'BANNIR', cumMax: null, nbMax: 2, periode: 'HEURE' });
    await inserer(ECART);
    await inserer({ ...ECART, conseq: 'BLOQUER', seuilSig: 80 }); // l'écart peut bloquer et signaler
  });

  it('APRÈS avec BLOQUER → refusée (regle_apres_sans_blocage)', async () => {
    await refusee({ ...APRES, conseq: 'BLOQUER' }, 'regle_apres_sans_blocage');
  });

  it.each<[string, Colonnes]>([
    ['montant maximal', { montMax: 100_000 }],
    ['série', { serie: 3 }],
    ['délai', { delai: 10 }],
    ['seuil de signalement', { seuilSig: 80 }],
  ])('APRÈS avec %s → refusée (regle_apres_mesures)', async (_nom, c) => {
    await refusee({ ...APRES, ...c }, 'regle_apres_mesures');
  });

  it.each<[string, Colonnes]>([
    ['AVANT', { conseq: 'BANNIR', cible: 'PARTENAIRE' }],
    ['APRÈS', { ...APRES, conseq: 'BANNIR', cible: 'PARTENAIRE' }],
  ])('règle %s BANNIR ciblant un partenaire → refusée (regle_bannir_sans_partenaire)', async (_moment, c) => {
    await refusee(c, 'regle_bannir_sans_partenaire');
  });

  it('BLOQUER ou ALERTER ciblant un partenaire : acceptées', async () => {
    await inserer({ cible: 'PARTENAIRE' });
    await inserer({ ...APRES, cible: 'PARTENAIRE' });
  });

  it('APRÈS qui mesure un cumul sans période → refusée (regle_apres_periode)', async () => {
    await refusee({ ...APRES, periode: null }, 'regle_apres_periode');
    await refusee({ ...APRES, periode: null, cumMax: null, nbMax: 2 }, 'regle_apres_periode');
  });

  it.each<[string, Colonnes]>([
    ['incomplète (sans historique minimal)', { histMin: null }],
    ['incomplète (facteur seul)', { fenetre: null, histMin: null }],
    ['facteur 100 (pas un écart)', { facteur: 100 }],
    ['facteur 10 000', { facteur: 10_000 }],
    ['fenêtre 0', { fenetre: 0 }],
    ['fenêtre 367', { fenetre: 367 }],
    ['historique minimal 0', { histMin: 0 }],
    ['historique minimal 10 000 (au-delà de N 4)', { histMin: 10_000 }],
    ['cible AGENCE', { cible: 'AGENCE' }],
    ['sans cible', { cible: null }],
    ['avec période', { periode: 'JOUR' }],
    ['avec cumul maximal', { cumMax: 500_000 }],
    ['avec nombre maximal', { nbMax: 5 }],
  ])('règle d’écart %s → refusée (regle_ecart_coherente)', async (_nom, c) => {
    await refusee({ ...ECART, ...c }, 'regle_ecart_coherente');
  });

  it('règle d’écart avec un historique minimal de 9999 : acceptée', async () => {
    await inserer({ ...ECART, histMin: 9999 });
  });

  it.each<[string, Colonnes]>([
    ['AVANT, cumul par période', { cible: null }],
    ['AVANT, montant maximal', { cible: null, periode: null, cumMax: null, montMax: 100_000 }],
    ['AVANT, délai', { cible: null, periode: null, cumMax: null, delai: 10 }],
    ['APRÈS, cumul confirmé', { ...APRES, cible: null }],
    ['APRÈS, nombre confirmé', { ...APRES, cible: null, cumMax: null, nbMax: 2 }],
  ])('règle à mesure sans cible (%s) → refusée (regle_mesure_avec_cible)', async (_nom, c) => {
    await refusee(c, 'regle_mesure_avec_cible');
  });

  it('règle technique sans cible ni mesure (comme R_LISTE_NOIRE_<pays>) : acceptée', async () => {
    await inserer({ cible: null, periode: null, cumMax: null });
  });

  it('règle d’écart APRÈS → refusée', async () => {
    await expect(inserer({ ...ECART, moment: 'APRES' })).rejects.toMatchObject({ code: '23514' });
  });

  it('modification d’une règle existante : passer une règle BLOQUER en APRÈS → refusée', async () => {
    await inserer({});
    await expect(base.query(`UPDATE regle_aml SET "moment_Reg" = 'APRES' WHERE "code_Reg" = '${PREFIXE}${n}'`)).rejects.toMatchObject({
      code: '23514',
      constraint: 'regle_apres_sans_blocage',
    });
  });
});
