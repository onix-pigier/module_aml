import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { CLE_API_TEST } from '../vitest.config.e2e.js';

describe('Socle : clé d’API et référentiel pays (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('401 sans en-tête x-api-key', async () => {
    const res = await request(app.getHttpServer()).get('/aml/v1/pays').expect(401);
    expect(res.body.message).toBe("Clé d'API absente ou invalide");
  });

  it('401 avec une clé inconnue', async () => {
    await request(app.getHttpServer())
      .get('/aml/v1/pays')
      .set('x-api-key', 'mauvaise-cle-0000000000')
      .expect(401);
  });

  it('GET /aml/v1/pays : pays actifs et devise', async () => {
    const res = await request(app.getHttpServer())
      .get('/aml/v1/pays')
      .set('x-api-key', CLE_API_TEST)
      .expect(200);
    expect(res.body).toEqual([
      { code: 'CI-TOUCH', libelle: "Côte d'Ivoire", devise: 'XOF' },
      { code: 'GN-TOUCH', libelle: 'Guinée', devise: 'GNF' },
    ]);
  });
});
