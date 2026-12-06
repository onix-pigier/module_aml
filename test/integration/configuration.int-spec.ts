// Écart assumé (alerte rattachée à une règle au niveau physique) : toute alerte porte une règle, donc un pays actif sans
// règle technique de liste noire est signalé en erreur au démarrage,
// sans empêcher les autres pays de fonctionner ; une partie listée de ce pays reçoit un 500 sans
// verdict (jamais d'autorisation).
import { Logger, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import pg from 'pg';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { CLE_API_TEST, URL_BASE_TEST } from '../../vitest.config.e2e.js';

const base = new pg.Client({ connectionString: URL_BASE_TEST });

/** Purge idempotente du pays de test (règles d'abord : clé étrangère). */
async function purger(): Promise<void> {
  await base.query(`TRUNCATE TABLE alerte, evaluer, alimenter, impliquer, accumulation, liste_noire, "transaction"`);
  await base.query(`DELETE FROM regle_aml WHERE "code_Pays" = 'ZZ-TOUCH'`);
  await base.query(`DELETE FROM pays WHERE "code_Pays" = 'ZZ-TOUCH'`);
}

async function demarrer(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  return app;
}

describe('Configuration : règle technique de liste noire par pays', () => {
  beforeAll(async () => {
    await base.connect();
    await purger();
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await purger();
  });
  afterAll(async () => {
    try {
      await purger();
    } finally {
      await base.end();
    }
  });

  it('pays actif sans règle R_LISTE_NOIRE : erreur au démarrage nommant le pays ; partie listée = 500 ; les autres pays fonctionnent', async () => {
    const journal = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await base.query(`INSERT INTO pays ("code_Pays", "lib_Pays", "dev_Pays", "stat_Pays") VALUES ('ZZ-TOUCH', 'Pays de test', 'USD', 'ACTIF')`);
    await base.query(`INSERT INTO liste_noire ("num_LN", "typeCib_LN", "tel_LN", "cause_LN", "orig_LN") VALUES ('LN-ZZ', 'TELEPHONE', '+12025550126', 'test', 'MANUELLE')`);
    const app = await demarrer();
    try {
      expect(journal.mock.calls.map((c) => String(c[0]))).toContainEqual(
        expect.stringContaining('Pays actifs sans règle technique de liste noire (alerte rattachée à une règle au niveau physique) : ZZ-TOUCH.'),
      );
      const corps = (reference: string, paysCode: string, numeroOrigine: string) => ({
        reference, cleIdempotence: reference, serviceCode: 'MTN_CASHOUT', paysCode, natureOperation: 'CASHOUT',
        montant: 1000, dateHeure: '2026-11-30T10:15:00Z', numeroOrigine,
      });
      const http = app.getHttpServer();
      const zz = await request(http).post('/aml/v1/evaluations').set('x-api-key', CLE_API_TEST).send(corps('CONF-ZZ', 'ZZ-TOUCH', '+12025550126')).expect(500);
      expect(zz.body).not.toHaveProperty('verdict');
      const ci = await request(http).post('/aml/v1/evaluations').set('x-api-key', CLE_API_TEST).send(corps('CONF-CI', 'CI-TOUCH', '0505000999')).expect(200);
      expect(ci.body.verdict).toBe('AUTORISEE');
    } finally {
      await app.close();
    }
  });

  it('avec la règle technique, aucune erreur de configuration au démarrage', async () => {
    const journal = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await base.query(`INSERT INTO pays ("code_Pays", "lib_Pays", "dev_Pays", "stat_Pays") VALUES ('ZZ-TOUCH', 'Pays de test', 'USD', 'ACTIF')`);
    await base.query(
      `INSERT INTO regle_aml ("code_Reg", "fam_Reg", "int_Reg", "perim_Reg", "moment_Reg", "conseq_Reg", "stat_Reg", "code_Pays")
       VALUES ('R_LISTE_NOIRE_ZZ', 'INTERNE', 'Partie en liste noire', 'TOUS', 'AVANT', 'BLOQUER', 'ACTIF', 'ZZ-TOUCH')`,
    );
    const app = await demarrer();
    try {
      expect(journal.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('sans règle technique de liste noire'))).toEqual([]);
      // Règles du seed cohérentes (règles APRÈS et d'écart) : aucune règle mal configurée.
      expect(journal.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('Règle mal configurée'))).toEqual([]);
    } finally {
      await app.close();
    }
  });
});
