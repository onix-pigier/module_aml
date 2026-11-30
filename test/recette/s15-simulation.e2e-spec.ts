// Scénario 15 : simulation → verdict rendu, cumuls inchangés (ni transaction, ni cumul, ni alerte).
import { demarrerApp, motif, plateforme, remettreAZero, uneFois, type Recette } from './support/app.js';
import { demande, numeroCI } from './support/donnees.js';

describe('Scénario 15 — Simulation', () => {
  let r: Recette;
  const num = numeroCI();
  let refReelle: string;
  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  const preparer = uneFois(async () => {
    const reelle = demande({ serviceCode: 'MTN_CASHOUT', montant: 450_000, numeroOrigine: num.national }, r.horloge.maintenant());
    refReelle = reelle.reference;
    await plateforme(r.app).post('/aml/v1/evaluations', reelle).expect(200);
    r.horloge.avancer(15);
  });

  const etat = async () => ({
    transactions: await r.prisma.transaction.count(),
    alertes: await r.prisma.alerte.count(),
    reservations: await r.prisma.alimenter.count(),
    compteurs: await r.prisma.accumulation.findMany({ orderBy: { numero: 'asc' } }),
  });

  it('simulation bloquante : verdict rendu, rien n’est enregistré', async () => {
    await preparer();
    const avant = await etat();
    const d = demande({ serviceCode: 'MTN_CASHOUT', montant: 60_000, numeroOrigine: num.national }, r.horloge.maintenant());

    const res = await plateforme(r.app).post('/aml/v1/evaluations/simulation', d).expect(200);

    expect(res.body).toMatchObject({ verdict: 'BLOQUEE', score: 102 });
    expect(motif(res.body, 'R_CUMUL_JOUR_NUMERO')).toMatchObject({ valeurMesuree: 510_000, taux: 102 });
    expect(await etat()).toEqual(avant);
    // La route existe (la transaction réelle est retrouvée) mais la simulation n'a rien enregistré.
    await plateforme(r.app).get(`/aml/v1/transactions/${refReelle}`).expect(200);
    await plateforme(r.app).get(`/aml/v1/transactions/${d.reference}`).expect(404);
  });

  it('simulation autorisée : verdict rendu, aucune réservation', async () => {
    await preparer();
    const avant = await etat();
    const d = demande({ serviceCode: 'MTN_CASHOUT', montant: 30_000, numeroOrigine: num.national }, r.horloge.maintenant());

    const res = await plateforme(r.app).post('/aml/v1/evaluations/simulation', d).expect(200);

    expect(res.body).toMatchObject({ verdict: 'AUTORISEE', score: 96, signalee: true });
    expect(await etat()).toEqual(avant);
  });

  it('les simulations n’ont pas consommé le plafond ni déclenché le délai', async () => {
    await preparer();
    const d = demande({ serviceCode: 'MTN_CASHOUT', montant: 30_000, numeroOrigine: num.national }, r.horloge.maintenant());
    const res = await plateforme(r.app).post('/aml/v1/evaluations', d).expect(200);
    expect(res.body).toMatchObject({ verdict: 'AUTORISEE', score: 96 });
  });
});
