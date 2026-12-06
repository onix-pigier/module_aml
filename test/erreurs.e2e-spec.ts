import { Logger, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { CumulsService } from '../src/accumulations/cumuls.service.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { PaysService } from '../src/referentiel/pays.service.js';
import { CLE_API_TEST } from '../vitest.config.e2e.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Erreur réelle relevée quand un compteur reste verrouillé au-delà de lock_timeout. */
const verrouIndisponible = () =>
  Object.assign(new Error('Raw query failed. Code: `55P03`. Message: `canceling statement due to lock timeout`'), {
    name: 'PrismaClientKnownRequestError',
    code: 'P2010',
    meta: { driverAdapterError: { cause: { kind: 'postgres', originalCode: '55P03' } } },
  });

/**
 * Erreurs inattendues (AGENTS.md §10) : 500 ou 503 sans verdict, identifiant d'erreur dans la
 * réponse et dans le journal, avec la route ; jamais de donnée de la requête dans le journal.
 */
describe('Erreurs inattendues : réponse et journal (e2e)', () => {
  let app: INestApplication;
  let journal: { mock: { calls: unknown[][] } };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });
  beforeEach(() => {
    journal = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined) as unknown as typeof journal;
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(() => app.close());

  const lignesJournal = () => journal.mock.calls.map((appel) => String(appel[0]));

  it('erreur de programmation : 500, identifiant renvoyé et journalisé avec la route et la pile', async () => {
    vi.spyOn(app.get(PaysService), 'listerActifs').mockRejectedValue(new TypeError('x is undefined'));
    const res = await request(app.getHttpServer()).get('/aml/v1/pays').set('x-api-key', CLE_API_TEST).expect(500);
    expect(res.body).toEqual({ statusCode: 500, message: 'Erreur interne : aucun verdict rendu', erreur: expect.stringMatching(UUID) });

    const ligne = lignesJournal().find((l) => l.includes(res.body.erreur));
    expect(ligne).toContain('GET /aml/v1/pays → 500 : TypeError — x is undefined');
    const pile = journal.mock.calls.find((appel) => String(appel[0]).includes(res.body.erreur))?.[1];
    expect(String(pile)).toContain('TypeError: x is undefined');
  });

  it('évaluation et verrou indisponible : 503 sans verdict (fail-closed), cause journalisée', async () => {
    vi.spyOn(app.get(PrismaService), 'enTransaction').mockRejectedValue(verrouIndisponible());
    const res = await request(app.getHttpServer())
      .post('/aml/v1/evaluations')
      .set('x-api-key', CLE_API_TEST)
      .send({
        reference: 'ERR-503',
        cleIdempotence: 'ERR-503',
        serviceCode: 'MTN_CASHOUT',
        paysCode: 'CI-TOUCH',
        natureOperation: 'CASHOUT',
        montant: 1000,
        dateHeure: '2026-11-30T10:15:00Z',
        numeroOrigine: '0505998877',
      })
      .expect(503);
    expect(res.body).toEqual({
      statusCode: 503,
      message: 'Service momentanément indisponible : aucun verdict rendu, réessayer',
      erreur: expect.stringMatching(UUID),
    });
    expect(res.body).not.toHaveProperty('verdict');
    expect(lignesJournal().find((l) => l.includes(res.body.erreur))).toContain('POST /aml/v1/evaluations → 503 : PrismaClientKnownRequestError (P2010, postgres, 55P03)');
  });

  it('le journal ne contient ni paramètres de requête, ni clé d’API, ni numéro de téléphone', async () => {
    vi.spyOn(app.get(CumulsService), 'consulter').mockRejectedValue(new Error('panne'));
    await request(app.getHttpServer())
      .get('/aml/v1/accumulations/cumuls?paysCode=CI-TOUCH&typeCible=TELEPHONE&valeurCible=0505998877')
      .set('x-api-key', CLE_API_TEST)
      .set('x-utilisateur', 'agent.alice')
      .expect(500);
    const tout = journal.mock.calls.flat().map(String).join('\n');
    expect(tout).toContain('GET /aml/v1/accumulations/cumuls → 500');
    expect(tout).not.toContain('0505998877');
    expect(tout).not.toContain(CLE_API_TEST);
  });

  it('erreurs prévues (400, 401, 404) : réponse standard, rien au journal des erreurs', async () => {
    const http = app.getHttpServer();
    await request(http).get('/aml/v1/pays').expect(401, { statusCode: 401, message: "Clé d'API absente ou invalide", error: 'Unauthorized' });
    await request(http).get('/aml/v1/transactions/INCONNUE').set('x-api-key', CLE_API_TEST).expect(404);
    const res = await request(http).post('/aml/v1/evaluations').set('x-api-key', CLE_API_TEST).send({}).expect(400);
    expect(res.body).not.toHaveProperty('erreur');
    expect(journal.mock.calls).toHaveLength(0);
  });
});
