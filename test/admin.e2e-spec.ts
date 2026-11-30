import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { CLE_API_TEST } from '../vitest.config.e2e.js';

const SCRIPT = fileURLToPath(new URL('../src/admin/public/admin.js', import.meta.url));

/**
 * Interface /admin (docs/api.md chap. V) : fichiers statiques servis sans clé d'API, script valide,
 * et uniquement des appels à des routes existantes de l'API (qui, elles, exigent la clé).
 */
describe('Interface /admin (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /admin : page HTML servie sans clé, avec une politique de sécurité du contenu', async () => {
    const res = await request(app.getHttpServer()).get('/admin').expect(200);
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(res.headers['content-security-policy']).toContain("script-src 'self'");
    expect(res.text).toContain('<script type="module" src="/admin/admin.js">');
  });

  it.each([
    ['admin.js', /^text\/javascript/],
    ['admin.css', /^text\/css/],
  ])('GET /admin/%s : 200', async (fichier, type) => {
    const res = await request(app.getHttpServer()).get(`/admin/${fichier}`).expect(200);
    expect(res.headers['content-type']).toMatch(type);
  });

  it.each(['inconnu.js', 'index.html', '..%2Fadmin.controller.ts'])('GET /admin/%s : 404', async (fichier) => {
    await request(app.getHttpServer()).get(`/admin/${fichier}`).expect(404);
  });

  it('admin.js est un module JavaScript valide', () => {
    expect(() => execFileSync(process.execPath, ['--check', SCRIPT], { stdio: 'pipe' })).not.toThrow();
  });

  it("n'appelle que des routes existantes de l'API, qui exigent la clé d'API", async () => {
    const routes = [...readFileSync(SCRIPT, 'utf8').matchAll(/['`](\/aml\/v1\/[a-z/-]+)/g)].map((m) => m[1]);
    expect(new Set(routes)).toEqual(new Set(['/aml/v1/pays', '/aml/v1/accumulations/cumuls', '/aml/v1/accumulations/reinitialisation']));

    const http = app.getHttpServer();
    await request(http).get('/aml/v1/pays').expect(401);
    await request(http).get('/aml/v1/pays').set('x-api-key', CLE_API_TEST).expect(200);
    await request(http)
      .get('/aml/v1/accumulations/cumuls?paysCode=CI&typeCible=AGENCE&valeurCible=AG_TOTAL_01')
      .set('x-api-key', CLE_API_TEST)
      .set('x-utilisateur', 'recette-admin')
      .expect(200);
    // Aperçu sans motif : la route existe et refuse (422), rien n'est écrit.
    await request(http)
      .post('/aml/v1/accumulations/reinitialisation')
      .set('x-api-key', CLE_API_TEST)
      .set('x-utilisateur', 'recette-admin')
      .send({ portee: { paysCode: 'CI', typeCible: 'AGENCE', valeurCible: 'AG_TOTAL_01' } })
      .expect(422);
  });
});
