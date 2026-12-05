// Module 5 — confirmation après exécution (annexe 4, AGENTS.md §9, conditions d'usage du module 3) :
// transitions, rejeu, 409, 404, et courses confirmation / confirmation et confirmation / expiration.
import { demarrerApp, plateforme, remettreAZero, type Recette } from '../recette/support/app.js';
import { demande, numeroCI } from '../recette/support/donnees.js';
import { sousVerrouTenu, sousVerrouTenuDansLOrdre } from './support.js';

const TTL = 900; // RESERVATION_TTL_SECONDES [validé]

describe('Confirmation après exécution', () => {
  let r: Recette;
  beforeAll(async () => {
    r = await demarrerApp();
  });
  afterAll(() => r.app.close());
  beforeEach(() => remettreAZero(r));

  /** Évaluation autorisée de 50 000 F sur un numéro neuf : référence et compteur JOUR/TOUS. */
  async function autorisee() {
    const num = numeroCI();
    const d = demande({ serviceCode: 'MTN_CASHOUT', montant: 50_000, numeroOrigine: num.national }, r.horloge.maintenant());
    const res = await plateforme(r.app).post('/aml/v1/evaluations', d).expect(200);
    expect(res.body.verdict).toBe('AUTORISEE');
    const compteur = () =>
      r.prisma.accumulation.findFirstOrThrow({ where: { typeCible: 'TELEPHONE', valeurCible: num.e164, periode: 'JOUR', perimetre: 'TOUS' } });
    return { reference: d.reference, e164: num.e164, compteur };
  }
  const confirmer = (reference: string, statut: string) => plateforme(r.app).post(`/aml/v1/evaluations/${reference}/confirm`, { statut });
  const etats = async (reference: string) =>
    [...new Set((await r.prisma.alimenter.findMany({ where: { transactionRef: reference } })).map((a) => a.etat))];

  it('REUSSIE : réservations CONFIRMEE, cumul conservé, réponse { reference, statutOperationnel, reservations }', async () => {
    const t = await autorisee();
    const res = await confirmer(t.reference, 'REUSSIE').expect(200);
    // Contrat étendu le 04/12/2026 : alertes des règles APRÈS (aucune ne s'applique ici).
    expect(res.body).toEqual({ reference: t.reference, statutOperationnel: 'REUSSIE', reservations: 'CONFIRMEE', alertes: [] });
    expect(await etats(t.reference)).toEqual(['CONFIRMEE']);
    expect((await t.compteur()).cumul).toBe(50_000n);
    expect((await r.prisma.transaction.findUniqueOrThrow({ where: { reference: t.reference } })).statutOperationnel).toBe('REUSSIE');
  });

  it('ANNULEE : réservations libérées ; puis REUSSIE = 409 ; ANNULEE rejouée = même réponse', async () => {
    const t = await autorisee();
    const premiere = await confirmer(t.reference, 'ANNULEE').expect(200);
    expect(premiere.body).toEqual({ reference: t.reference, statutOperationnel: 'ANNULEE', reservations: 'LIBEREE', alertes: [] });
    await confirmer(t.reference, 'REUSSIE').expect(409);
    await confirmer(t.reference, 'ECHOUEE').expect(409);
    expect((await confirmer(t.reference, 'ANNULEE').expect(200)).body).toEqual(premiere.body);
    expect((await t.compteur()).cumul).toBe(0n);
  });

  it('référence inconnue = 404 ; statut inconnu ou absent = 400 ; référence trop longue = 400', async () => {
    await confirmer('INCONNUE-0001', 'REUSSIE').expect(404);
    const t = await autorisee();
    await confirmer(t.reference, 'EXECUTEE').expect(400);
    await plateforme(r.app).post(`/aml/v1/evaluations/${t.reference}/confirm`, {}).expect(400);
    await confirmer('R'.repeat(31), 'REUSSIE').expect(400);
    expect(await etats(t.reference)).toEqual(['PROVISOIRE']);
  });

  it('sans clé d’API : 401', async () => {
    const t = await autorisee();
    const { default: request } = await import('supertest');
    await request(r.app.getHttpServer()).post(`/aml/v1/evaluations/${t.reference}/confirm`).send({ statut: 'REUSSIE' }).expect(401);
  });

  it('REUSSIE après expiration : montant recompté une seule fois (AGENTS.md §12, choix 25)', async () => {
    const t = await autorisee();
    r.horloge.avancer(TTL + 1);
    expect((await plateforme(r.app).post('/aml/v1/reservations/expirer').expect(200)).body.references).toEqual([t.reference]);
    expect((await t.compteur()).cumul).toBe(0n);
    await confirmer(t.reference, 'REUSSIE').expect(200);
    await confirmer(t.reference, 'REUSSIE').expect(200);
    expect((await t.compteur()).cumul).toBe(50_000n);
    expect(await etats(t.reference)).toEqual(['CONFIRMEE']);
  });

  it('ECHOUEE après expiration : rien à libérer, cumul à 0 ; REUSSIE ensuite = 409 (jamais recomptée)', async () => {
    const t = await autorisee();
    r.horloge.avancer(TTL + 1);
    await plateforme(r.app).post('/aml/v1/reservations/expirer').expect(200);
    await confirmer(t.reference, 'ECHOUEE').expect(200);
    await confirmer(t.reference, 'REUSSIE').expect(409);
    expect((await t.compteur()).cumul).toBe(0n);
    expect(await etats(t.reference)).toEqual(['LIBEREE']);
  });

  it('REUSSIE et ECHOUEE simultanées : une seule transition, compteurs cohérents avec la gagnante (× 5)', async () => {
    for (let tour = 1; tour <= 5; tour++) {
      await remettreAZero(r);
      const t = await autorisee();
      // La première confirmation fait la transition puis attend les compteurs ; la seconde attend la ligne de TRANSACTION.
      const resultats = await sousVerrouTenu(r.prisma, t.e164, 2, () => [confirmer(t.reference, 'REUSSIE').then((x) => x), confirmer(t.reference, 'ECHOUEE').then((x) => x)]);
      const [reussie, echouee] = resultats.map((x) => {
        if (x.status !== 'fulfilled') throw x.reason;
        return x.value.status;
      });
      expect([reussie, echouee].sort((a, b) => a - b), `tour ${tour}`).toEqual([200, 409]);
      const statut = (await r.prisma.transaction.findUniqueOrThrow({ where: { reference: t.reference } })).statutOperationnel;
      expect(statut, `tour ${tour}`).toBe(reussie === 200 ? 'REUSSIE' : 'ECHOUEE');
      expect((await t.compteur()).cumul, `tour ${tour}`).toBe(statut === 'REUSSIE' ? 50_000n : 0n);
      expect(await etats(t.reference), `tour ${tour}`).toEqual([statut === 'REUSSIE' ? 'CONFIRMEE' : 'LIBEREE']);
    }
  });

  it('deux ECHOUEE simultanées : 200 et 200, une seule libération (pas de compteur négatif ni d’erreur)', async () => {
    const t = await autorisee();
    const resultats = await sousVerrouTenu(r.prisma, t.e164, 2, () => [1, 2].map(() => confirmer(t.reference, 'ECHOUEE').then((x) => x)));
    const reponses = resultats.map((x) => {
      if (x.status !== 'fulfilled') throw x.reason;
      return x.value;
    });
    expect(reponses.map((x) => x.status)).toEqual([200, 200]);
    expect(reponses[0].body).toEqual(reponses[1].body);
    expect((await t.compteur()).cumul).toBe(0n);
  });

  it.each([
    ['expiration puis REUSSIE', ['expirer', 'confirmer']],
    ['REUSSIE puis expiration', ['confirmer', 'expirer']],
  ])('course confirmation / expiration (%s) : montant compté exactement une fois', async (_nom, ordre) => {
    const t = await autorisee();
    r.horloge.avancer(TTL + 1);
    const operations = ordre.map((op) => () =>
      (op === 'expirer' ? plateforme(r.app).post('/aml/v1/reservations/expirer') : confirmer(t.reference, 'REUSSIE')).then((x) => x),
    );
    const resultats = await sousVerrouTenuDansLOrdre(r.prisma, t.e164, operations);
    for (const x of resultats) {
      if (x.status !== 'fulfilled') throw x.reason;
      expect(x.value.status).toBe(200);
      if (x.value.body.echecs) expect(x.value.body.echecs).toEqual([]);
    }
    expect((await t.compteur()).cumul).toBe(50_000n);
    expect((await t.compteur()).nbTransactions).toBe(1);
    expect(await etats(t.reference)).toEqual(['CONFIRMEE']);
  });
});
