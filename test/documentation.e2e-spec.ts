import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { publierDocumentation } from '../src/documentation/openapi.js';
import { CLE_API_TEST } from '../vitest.config.e2e.js';

/** Documentation OpenAPI sur /docs (AGENTS.md §3, docs/api.md figure 12) : toutes les routes de §9. */
describe('Documentation OpenAPI /docs (e2e)', () => {
  let app: INestApplication;
  let doc: Record<string, any>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    publierDocumentation(app);
    await app.init();
    doc = (await request(app.getHttpServer()).get('/docs-json').expect(200)).body;
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /docs : interface Swagger servie sans clé', async () => {
    const res = await request(app.getHttpServer()).get('/docs').expect(200);
    expect(res.text).toContain('swagger-ui');
  });

  it('documente exactement les routes de AGENTS.md §9, et pas /admin', () => {
    const routes = Object.entries(doc.paths).flatMap(([chemin, ops]) =>
      Object.keys(ops as object).map((m) => `${m.toUpperCase()} ${chemin}`),
    );
    expect(routes.sort()).toEqual(
      [
        'POST /aml/v1/evaluations',
        'POST /aml/v1/evaluations/simulation',
        'POST /aml/v1/evaluations/{reference}/confirm',
        'GET /aml/v1/transactions/{reference}',
        'POST /aml/v1/reservations/expirer',
        'GET /aml/v1/liste-noire',
        'POST /aml/v1/liste-noire',
        'POST /aml/v1/liste-noire/{numero}/levee/demande',
        'POST /aml/v1/liste-noire/{numero}/levee/validation',
        'GET /aml/v1/alertes',
        'GET /aml/v1/accumulations/cumuls',
        'POST /aml/v1/accumulations/reinitialisation',
        'GET /aml/v1/pays',
        'GET /aml/v1/services',
        'GET /aml/v1/partenaires',
        'GET /aml/v1/transactions-signalees',
      ].sort(),
    );
  });

  it("sécurité par clé d'API x-api-key sur toutes les routes", () => {
    expect(doc.components.securitySchemes['cle-api']).toEqual({ type: 'apiKey', in: 'header', name: 'x-api-key' });
    expect(doc.security).toEqual([{ 'cle-api': [] }]);
  });

  it('corps de la demande d’évaluation issu du schéma Zod (annexe 1)', () => {
    const op = doc.paths['/aml/v1/evaluations'].post;
    const schema = op.requestBody.content['application/json'].schema;
    const resolu = schema.$ref ? doc.components.schemas[schema.$ref.split('/').pop()] : schema;
    expect(resolu.required).toEqual(
      expect.arrayContaining(['reference', 'cleIdempotence', 'serviceCode', 'paysCode', 'natureOperation', 'montant', 'dateHeure']),
    );
    expect(Object.keys(op.responses)).toEqual(expect.arrayContaining(['200', '400', '401', '409', '422', '500', '503']));
  });

  it("routes d'exploitation : en-tête x-utilisateur obligatoire, avec un nom d'exemple", () => {
    for (const [chemin, m] of [
      ['/aml/v1/accumulations/cumuls', 'get'],
      ['/aml/v1/accumulations/reinitialisation', 'post'],
      ['/aml/v1/liste-noire', 'post'],
      ['/aml/v1/alertes', 'get'],
    ]) {
      const entete = doc.paths[chemin][m].parameters.find((p: any) => p.name === 'x-utilisateur');
      expect(entete, chemin).toMatchObject({ in: 'header', required: true });
      // Prérempli par Swagger, Postman et Insomnia : sans exemple, l'auteur enregistré était « string ».
      // 23 caractères au plus, pour qu'une levée (« demandeur / validateur ») tienne dans valLev_LN.
      expect(entete.schema.example, chemin).toMatch(/^[a-z.]{1,23}$/);
    }
  });
});

describe('Exemples de la documentation (import Postman / Insomnia)', () => {
  let app: INestApplication;
  let doc: Record<string, any>;
  const exemple = (chemin: string) => doc.paths[chemin].post.requestBody.content['application/json'].schema.example;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    publierDocumentation(app);
    await app.init();
    doc = (await request(app.getHttpServer()).get('/docs-json').expect(200)).body;
  });
  afterAll(() => app.close());

  it('chaque corps de requête documenté a un exemple', () => {
    for (const chemin of [
      '/aml/v1/evaluations',
      '/aml/v1/evaluations/simulation',
      '/aml/v1/evaluations/{reference}/confirm',
      '/aml/v1/accumulations/reinitialisation',
      '/aml/v1/liste-noire',
    ]) {
      expect(exemple(chemin), chemin).toBeDefined();
    }
  });

  it("l'exemple d'évaluation est accepté tel quel (simulation : verdict rendu, rien n'est enregistré)", async () => {
    const res = await request(app.getHttpServer())
      .post('/aml/v1/evaluations/simulation')
      .set('x-api-key', CLE_API_TEST)
      .send(exemple('/aml/v1/evaluations'))
      .expect(200);
    expect(['AUTORISEE', 'BLOQUEE']).toContain(res.body.verdict);
  });

  it("l'exemple de réinitialisation est accepté tel quel (aperçu seulement)", async () => {
    const res = await request(app.getHttpServer())
      .post('/aml/v1/accumulations/reinitialisation')
      .set('x-api-key', CLE_API_TEST)
      .set('x-utilisateur', 'agent.doc')
      .send(exemple('/aml/v1/accumulations/reinitialisation'))
      .expect(200);
    expect(res.body.apercu).toBe(true);
  });
});
