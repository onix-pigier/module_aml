// Scénario 8 : exécution échouée → réservation libérée, cumul ramené à 0.
import { demarrerApp, plateforme, remettreAZero, type Recette } from './support/app.js';
import { demande, numeroCI } from './support/donnees.js';

describe('Scénario 8 — Exécution échouée', () => {
  let r: Recette;
  const num = numeroCI();
  let reference: string;
  let premiereConfirmation: unknown;

  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  const compteurJour = () =>
    r.prisma.accumulation.findFirstOrThrow({ where: { typeCible: 'TELEPHONE', valeurCible: num.e164, periode: 'JOUR', perimetre: 'TOUS' } });

  it('MTN_CASHOUT 50 000 F autorisée : 50 000 F réservés', async () => {
    const d = demande({ serviceCode: 'MTN_CASHOUT', montant: 50_000, numeroOrigine: num.national }, r.horloge.maintenant());
    reference = d.reference;
    const res = await plateforme(r.app).post('/aml/v1/evaluations', d).expect(200);
    expect(res.body.verdict).toBe('AUTORISEE');
    expect((await compteurJour()).cumul).toBe(50_000n);
  });

  it('confirmation ECHOUEE : réservation libérée, cumul ramené à 0', async () => {
    const res = await plateforme(r.app).post(`/aml/v1/evaluations/${reference}/confirm`, { statut: 'ECHOUEE' }).expect(200);
    premiereConfirmation = res.body;

    const compteur = await compteurJour();
    expect(compteur.cumul).toBe(0n);
    expect(compteur.nbTransactions).toBe(0);
    const reservations = await r.prisma.alimenter.findMany({ where: { transactionRef: reference } });
    expect(reservations.length).toBeGreaterThan(0);
    expect(reservations.every((a) => a.etat === 'LIBEREE')).toBe(true);
    const t = await r.prisma.transaction.findUniqueOrThrow({ where: { reference } });
    expect(t.statutOperationnel).toBe('ECHOUEE');
  });

  it('même statut rejoué : même réponse, aucune double libération', async () => {
    const api = plateforme(r.app);
    const a = await api.post(`/aml/v1/evaluations/${reference}/confirm`, { statut: 'ECHOUEE' }).expect(200);
    const b = await api.post(`/aml/v1/evaluations/${reference}/confirm`, { statut: 'ECHOUEE' }).expect(200);
    expect(a.body).toEqual(premiereConfirmation);
    expect(b.body).toEqual(premiereConfirmation);
    expect((await compteurJour()).cumul).toBe(0n);
  });

  it('statut contradictoire : 409, rien ne change', async () => {
    await plateforme(r.app).post(`/aml/v1/evaluations/${reference}/confirm`, { statut: 'REUSSIE' }).expect(409);
    expect((await compteurJour()).cumul).toBe(0n);
  });
});
