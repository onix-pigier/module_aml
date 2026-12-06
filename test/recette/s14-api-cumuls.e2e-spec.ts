// Scénario 14 : API de cumuls par période → cumul, maximum et reste exacts.
// Format de réponse : [validé] (AGENTS.md §12).
import { conformite, demarrerApp, plateforme, remettreAZero, uneFois, type Recette } from './support/app.js';
import { demande, numeroCI } from './support/donnees.js';

describe('Scénario 14 — API de cumuls par période', () => {
  let r: Recette;
  const num = numeroCI();
  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  const preparer = uneFois(async () => {
    const api = plateforme(r.app);
    // 120 000 F (retrait) puis, 15 s plus tard, 100 000 F (paiement marchand) : 220 000 F sur la journée.
    await api
      .post('/aml/v1/evaluations', demande({ serviceCode: 'MTN_CASHOUT', montant: 120_000, numeroOrigine: num.national }, r.horloge.maintenant()))
      .expect(200);
    r.horloge.avancer(15);
    await api
      .post('/aml/v1/evaluations', demande({ serviceCode: 'WAVE_PAIEMENT', montant: 100_000, numeroOrigine: num.national }, r.horloge.maintenant()))
      .expect(200);
  });

  const url = `/aml/v1/accumulations/cumuls?paysCode=CI-TOUCH&typeCible=TELEPHONE&valeurCible=${num.national}`;

  it('cumuls des 4 périodes et, par règle, cumul, maximum, reste et taux', async () => {
    await preparer();
    const res = await conformite(r.app, 'resp.surveillance').get(url).expect(200);

    expect(res.body).toMatchObject({ pays: 'CI-TOUCH', devise: 'XOF', cible: `TELEPHONE ${num.e164}` });
    // Les deux transactions sont dans la même heure (10:15:00 et 10:15:15).
    for (const [periode, tranche] of [['HEURE', '2026113010'], ['JOUR', '20261130'], ['SEMAINE', '2026-W49'], ['MOIS', '202611']]) {
      expect(res.body.periodes).toContainEqual(
        expect.objectContaining({ periode, tranche, perimetre: 'TOUS', nbTransactions: 2, montantCumule: 220_000 }),
      );
    }
    expect(res.body.regles).toContainEqual({
      regle: 'R_CUMUL_JOUR_NUMERO',
      periode: 'JOUR',
      mesure: 'CUMUL',
      cumul: 220_000,
      maximum: 500_000,
      reste: 280_000,
      taux: 44,
    });
  });

  it('les réservations provisoires sont comptées ; une libération les retire', async () => {
    await preparer();
    const t = await r.prisma.transaction.findFirstOrThrow({ where: { montant: 100_000n } });
    await plateforme(r.app).post(`/aml/v1/evaluations/${t.reference}/confirm`, { statut: 'ANNULEE' }).expect(200);

    const res = await conformite(r.app, 'resp.surveillance').get(url).expect(200);
    expect(res.body.regles).toContainEqual(expect.objectContaining({ regle: 'R_CUMUL_JOUR_NUMERO', cumul: 120_000, reste: 380_000, taux: 24 }));
  });

  it('cible inconnue : 200 avec des cumuls à zéro', async () => {
    await preparer();
    const res = await conformite(r.app, 'resp.surveillance')
      .get(`/aml/v1/accumulations/cumuls?paysCode=CI-TOUCH&typeCible=TELEPHONE&valeurCible=${numeroCI().national}`)
      .expect(200);
    expect(res.body.regles).toContainEqual(expect.objectContaining({ regle: 'R_CUMUL_JOUR_NUMERO', cumul: 0, reste: 500_000, taux: 0 }));
  });
});
