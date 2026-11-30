import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { publierDocumentation } from '../src/documentation/openapi.js';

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

  it('documente exactement les 13 routes de AGENTS.md §9, et pas /admin', () => {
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

  it('routes du service conformité : en-tête x-utilisateur obligatoire', () => {
    for (const [chemin, m] of [
      ['/aml/v1/accumulations/cumuls', 'get'],
      ['/aml/v1/accumulations/reinitialisation', 'post'],
      ['/aml/v1/liste-noire', 'post'],
      ['/aml/v1/alertes', 'get'],
    ]) {
      const entete = doc.paths[chemin][m].parameters.find((p: any) => p.name === 'x-utilisateur');
      expect(entete, chemin).toMatchObject({ in: 'header', required: true });
    }
  });
});
