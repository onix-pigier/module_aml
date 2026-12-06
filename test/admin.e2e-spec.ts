import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { DOSSIER_INTERFACE } from '../src/admin/admin.controller.js';
import { AppModule } from '../src/app.module.js';
import { CLE_API_TEST } from '../vitest.config.e2e.js';

const CLIENT_API = fileURLToPath(new URL('../interface-admin/lib/api.ts', import.meta.url));

/**
 * Interface /admin (docs/api.md chap. V) : export statique Next.js servi par Nest sans clé d'API,
 * avec une CSP stricte, et qui n'appelle que des routes existantes de l'API (qui, elles, exigent la clé).
 * Prérequis : `npm run build:admin` (fait par la CI avant la recette).
 */
describe('Interface /admin (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    if (!existsSync(`${DOSSIER_INTERFACE}/index.html`)) {
      throw new Error(`Interface non construite (${DOSSIER_INTERFACE}) : lancer « npm run build:admin » avant la recette`);
    }
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /admin : page servie sans clé, CSP sans script en ligne non autorisé', async () => {
    const res = await request(app.getHttpServer()).get('/admin').expect(200);
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(res.text).toContain('Module AML — Exploitation');
    const csp = res.headers['content-security-policy'] as string;
    const scriptSrc = csp.split('; ').find((d) => d.startsWith('script-src'))!;
    expect(scriptSrc).toMatch(/^script-src 'self'( 'sha256-[A-Za-z0-9+/=]+')+$/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("connect-src 'self'");
  });

  it('tous les scripts et feuilles de style référencés par la page sont servis', async () => {
    const page = (await request(app.getHttpServer()).get('/admin').expect(200)).text;
    const ressources = [...page.matchAll(/(?:src|href)="(\/admin\/_next\/[^"]+)"/g)].map((m) => m[1]);
    expect(ressources.some((r) => r.endsWith('.js'))).toBe(true);
    expect(ressources.some((r) => r.endsWith('.css'))).toBe(true);
    for (const r of new Set(ressources)) {
      const res = await request(app.getHttpServer()).get(r).expect(200);
      expect(res.headers['cache-control']).toContain('immutable');
    }
  });

  it.each(['/admin/inconnu.js', '/admin/_next/static/inconnu.js', '/admin/..%2Fpackage.json', '/admin/%2e%2e/%2e%2e/package.json'])('GET %s : 404', async (url) => {
    await request(app.getHttpServer()).get(url).expect(404);
  });

  it('URL mal encodée (%E0) : 400 par Express, jamais 500', async () => {
    await request(app.getHttpServer()).get('/admin/%E0').expect(400);
  });

  it("n'appelle que des routes existantes de l'API, qui exigent la clé d'API", async () => {
    const source = readFileSync(CLIENT_API, 'utf8');
    const routes = [...source.matchAll(/['`](\/aml\/v1\/[a-z/-]+)/g)].map((m) => m[1]);
    expect(new Set(routes)).toEqual(
      new Set([
        '/aml/v1/pays',
        '/aml/v1/services',
        '/aml/v1/partenaires',
        '/aml/v1/accumulations/cumuls',
        '/aml/v1/accumulations/reinitialisation',
        '/aml/v1/alertes',
        '/aml/v1/transactions-signalees',
        '/aml/v1/liste-noire',
        '/aml/v1/liste-noire/', // suivi de {numero}/levee/{etape}
      ]),
    );
    expect(source).toContain('/levee/${etape}');
    expect(source).toContain("etape: 'demande' | 'validation'");

    const http = app.getHttpServer();
    const exploitation = (req: request.Test) => req.set('x-api-key', CLE_API_TEST).set('x-utilisateur', 'recette-admin');
    await request(http).get('/aml/v1/pays').expect(401);
    await request(http).get('/aml/v1/pays').set('x-api-key', CLE_API_TEST).expect(200);
    for (const route of ['/aml/v1/services', '/aml/v1/partenaires']) {
      await request(http).get(route).expect(401);
      await request(http).get(route).set('x-api-key', CLE_API_TEST).expect(200);
    }
    await exploitation(request(http).get('/aml/v1/accumulations/cumuls?paysCode=CI&typeCible=AGENCE&valeurCible=AG_TOTAL_01')).expect(200);
    // Aperçu sans motif : la route existe et refuse (422), rien n'est écrit.
    await exploitation(request(http).post('/aml/v1/accumulations/reinitialisation'))
      .send({ portee: { paysCode: 'CI', typeCible: 'AGENCE', valeurCible: 'AG_TOTAL_01' } })
      .expect(422);

    // Écrans de suivi : consultations d'exploitation (clé d'API et x-utilisateur).
    for (const route of ['/aml/v1/alertes?statut=NOUVELLE', '/aml/v1/transactions-signalees?paysCode=CI', '/aml/v1/liste-noire?statut=ACTIVE']) {
      await request(http).get(route).expect(401);
      await exploitation(request(http).get(route)).expect(200);
    }
    // Levée en deux étapes : les routes existent (inscription inconnue = 404), rien n'est écrit.
    for (const etape of ['demande', 'validation']) {
      await request(http).post(`/aml/v1/liste-noire/INCONNUE/levee/${etape}`).expect(401);
      await exploitation(request(http).post(`/aml/v1/liste-noire/INCONNUE/levee/${etape}`)).expect(404);
    }
  });
});
