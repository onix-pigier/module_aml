// Scénario 7 : idempotence → même réponse ; 409 si contenu différent.
import { demarrerApp, plateforme, remettreAZero, type Recette } from './support/app.js';
import { demande, numeroCI } from './support/donnees.js';

describe('Scénario 7 — Idempotence (même clé rejouée)', () => {
  let r: Recette;
  let premiereReponse: { reference: string };
  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  it('même clé, même contenu : même réponse, aucune nouvelle évaluation', async () => {
    const api = plateforme(r.app);
    const num = numeroCI();
    const d = demande({ serviceCode: 'MTN_CASHOUT', montant: 100_000, numeroOrigine: num.national }, r.horloge.maintenant());

    const premiere = await api.post('/aml/v1/evaluations', d).expect(200);
    r.horloge.avancer(30); // un rejeu plus tard ne doit ni réévaluer ni être bloqué par le délai
    const rejeu = await api.post('/aml/v1/evaluations', d).expect(200);

    expect(rejeu.body).toEqual(premiere.body);
    premiereReponse = premiere.body;
    expect(await r.prisma.transaction.count()).toBe(1);
    const compteur = await r.prisma.accumulation.findFirstOrThrow({ where: { valeurCible: num.e164, periode: 'JOUR', perimetre: 'TOUS' } });
    expect(compteur.cumul).toBe(100_000n);
    expect(compteur.nbTransactions).toBe(1);
  });

  it('GET /transactions/{reference} rejoue la réponse 200 d’origine', async () => {
    const res = await plateforme(r.app).get(`/aml/v1/transactions/${premiereReponse.reference}`).expect(200);
    expect(res.body).toEqual(premiereReponse);
  });

  it('même clé, contenu différent : 409, rien n’est modifié', async () => {
    const api = plateforme(r.app);
    const d = demande({ serviceCode: 'MTN_CASHOUT', montant: 20_000, numeroOrigine: numeroCI().national }, r.horloge.maintenant());
    await api.post('/aml/v1/evaluations', d).expect(200);
    const avant = await r.prisma.transaction.count();

    await api.post('/aml/v1/evaluations', { ...d, montant: 20_001 }).expect(409);
    expect(await r.prisma.transaction.count()).toBe(avant);
  });

  it('deux envois simultanés de la même demande : une seule évaluation', async () => {
    const api = plateforme(r.app);
    r.horloge.avancer(30);
    const num = numeroCI();
    const d = demande({ serviceCode: 'MTN_CASHOUT', montant: 30_000, numeroOrigine: num.national }, r.horloge.maintenant());

    const reponses = await Promise.all(Array.from({ length: 10 }, () => api.post('/aml/v1/evaluations', d)));

    for (const res of reponses) expect([200, 409]).toContain(res.status);
    // Chaque 200 est la réponse figée du gagnant, jamais celle d'une évaluation perdante (§9).
    const figee = (await api.get(`/aml/v1/transactions/${d.reference}`).expect(200)).body;
    const ok = reponses.filter((res) => res.status === 200);
    expect(ok.length).toBeGreaterThanOrEqual(1);
    for (const res of ok) expect(res.body).toEqual(figee);
    expect(await r.prisma.transaction.count({ where: { reference: d.reference } })).toBe(1);
    // Les compteurs ne sont alimentés qu'une fois.
    const compteur = await r.prisma.accumulation.findFirstOrThrow({ where: { valeurCible: num.e164, periode: 'JOUR', perimetre: 'TOUS' } });
    expect(compteur).toMatchObject({ cumul: 30_000n, nbTransactions: 1 });
  });
});
