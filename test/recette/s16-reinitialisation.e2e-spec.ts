// Scénario 16 : réinitialisation des accumulateurs → refus sans motif ou sans confirmation ; remise à zéro tracée.
// Corps { portee, motif, confirmer } et format de réponse : [validé] (AGENTS.md §12).
// Les transactions encore en réservation provisoire restent comptées (docs/api.md §V-2).
import { conformite, DEBUT_RECETTE, demarrerApp, plateforme, remettreAZero, uneFois, type Recette } from './support/app.js';
import { demande, numeroCI } from './support/donnees.js';

describe('Scénario 16 — Réinitialisation des accumulateurs', () => {
  let r: Recette;
  const num = numeroCI();
  const portee = { paysCode: 'CI-TOUCH', typeCible: 'TELEPHONE', valeurCible: num.national };
  const route = '/aml/v1/accumulations/reinitialisation';
  const motifReinit = 'Doublon de saisie constaté par la plateforme (recette)';
  let refConfirmee: string;

  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  const preparer = uneFois(async () => {
    const api = plateforme(r.app);
    // 300 000 F confirmés + 100 000 F en réservation provisoire = 400 000 F sur la journée.
    const d1 = demande({ serviceCode: 'MTN_CASHOUT', montant: 300_000, numeroOrigine: num.national }, r.horloge.maintenant());
    await api.post('/aml/v1/evaluations', d1).expect(200);
    refConfirmee = d1.reference;
    await api.post(`/aml/v1/evaluations/${d1.reference}/confirm`, { statut: 'REUSSIE' }).expect(200);
    r.horloge.avancer(15);
    await api
      .post('/aml/v1/evaluations', demande({ serviceCode: 'MTN_CASHOUT', montant: 100_000, numeroOrigine: num.national }, r.horloge.maintenant()))
      .expect(200);
  });

  const compteurJour = () =>
    r.prisma.accumulation.findFirstOrThrow({ where: { typeCible: 'TELEPHONE', valeurCible: num.e164, periode: 'JOUR', perimetre: 'TOUS' } });

  it('REUSSIE : réservations CONFIRMEE et statut opérationnel REUSSIE', async () => {
    await preparer();
    const t = await r.prisma.transaction.findUniqueOrThrow({ where: { reference: refConfirmee }, include: { alimenter: true } });
    expect(t.statutOperationnel).toBe('REUSSIE');
    expect(t.alimenter).toHaveLength(8);
    expect(t.alimenter.every((a) => a.etat === 'CONFIRMEE')).toBe(true);
  });

  it('sans nom d’utilisateur : 400', async () => {
    await preparer();
    await plateforme(r.app).post(route, { portee, motif: motifReinit, confirmer: true }).expect(400);
  });

  it('sans motif ou code pays hors format : 422, rien ne change', async () => {
    await preparer();
    await conformite(r.app, 'resp.surveillance').post(route, { portee, confirmer: true }).expect(422);
    await conformite(r.app, 'resp.surveillance').post(route, { portee, motif: '   ', confirmer: true }).expect(422);
    await conformite(r.app, 'resp.surveillance').post(route, { portee: { ...portee, paysCode: 'CI' }, motif: 'Erreur de saisie', confirmer: true }).expect(422);
    expect((await compteurJour()).cumul).toBe(400_000n);
  });

  it('sans confirmation : aperçu avant / après seulement, rien ne change', async () => {
    await preparer();
    const res = await conformite(r.app, 'resp.surveillance').post(route, { portee, motif: motifReinit }).expect(200);

    expect(res.body.apercu).toBe(true);
    expect(res.body.compteurs).toContainEqual(
      expect.objectContaining({
        periode: 'JOUR',
        tranche: '20261130',
        perimetre: 'TOUS',
        avant: { nbTransactions: 2, montantCumule: 400_000 },
        apres: { nbTransactions: 1, montantCumule: 100_000 },
      }),
    );
    const c = await compteurJour();
    expect(c.cumul).toBe(400_000n);
    expect(c.dateReinit).toBeNull();
  });

  it('avec motif et confirmation : remise à zéro (hors réservations provisoires), tracée', async () => {
    await preparer();
    const res = await conformite(r.app, 'resp.surveillance').post(route, { portee, motif: motifReinit, confirmer: true }).expect(200);
    expect(res.body.apercu).toBe(false);

    const c = await compteurJour();
    expect(c.cumul).toBe(100_000n);
    expect(c.nbTransactions).toBe(1);
    expect(c.auteurReinit).toBe('resp.surveillance');
    expect(c.motifReinit).toBe(motifReinit);
    expect(c.dateReinit?.getTime()).toBe(DEBUT_RECETTE.getTime() + 15_000);
  });

  it('le plafond est effectivement levé : 350 000 F passent (100 000 + 350 000 ≤ 500 000)', async () => {
    await preparer();
    r.horloge.avancer(15);
    const res = await plateforme(r.app)
      .post('/aml/v1/evaluations', demande({ serviceCode: 'MTN_CASHOUT', montant: 350_000, numeroOrigine: num.national }, r.horloge.maintenant()))
      .expect(200);
    expect(res.body).toMatchObject({ verdict: 'AUTORISEE', score: 90 });
  });
});
