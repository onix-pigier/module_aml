// Suivi du service conformité : filtres des alertes et des transactions signalées ; série de
// montants identiques sans les transactions bloquées (AGENTS.md §12, arbitrage du 30/11/2026).
import { conformite, controle, demarrerApp, plateforme, remettreAZero, type Recette } from '../recette/support/app.js';
import { demande, numeroCI, numeroGN } from '../recette/support/donnees.js';

describe('Suivi : alertes, transactions signalées, série', () => {
  let r: Recette;
  beforeAll(async () => {
    r = await demarrerApp();
  });
  beforeEach(() => remettreAZero(r));
  afterAll(() => r.app.close());

  const alice = () => conformite(r.app, 'agent.alice');
  const evaluer = (champs: Parameters<typeof demande>[0]) => {
    r.horloge.avancer(1);
    return plateforme(r.app).post('/aml/v1/evaluations', demande(champs, r.horloge.maintenant())).expect(200);
  };

  it('GET /alertes : filtres statut et agence (IMPLIQUER), plus récentes d’abord ; agence inconnue = 422', async () => {
    // Alerte 1 : PAYOUT au-dessus du maximum, depuis AG_TOTAL_02.
    const avecAgence = await evaluer({ serviceCode: 'MTN_CASHIN', montant: 400_000, numeroDestination: numeroCI().national, agenceOrigine: 'AG_TOTAL_02' });
    // Alerte 2 : même règle, sans agence, une seconde plus tard.
    const sansAgence = await evaluer({ serviceCode: 'MTN_CASHIN', montant: 400_000, numeroDestination: numeroCI().national });
    const [a1, a2] = [avecAgence.body.alertes[0].numero, sansAgence.body.alertes[0].numero];
    await r.prisma.alerte.update({ where: { numero: a1 }, data: { statutTraitement: 'EN_COURS' } });

    const toutes = await alice().get('/aml/v1/alertes').expect(200);
    expect(toutes.body.map((a: { numero: string }) => a.numero)).toEqual([a2, a1]);
    const nouvelles = await alice().get('/aml/v1/alertes?statut=NOUVELLE').expect(200);
    expect(nouvelles.body.map((a: { numero: string }) => a.numero)).toEqual([a2]);
    const parAgence = await alice().get('/aml/v1/alertes?agence=AG_TOTAL_02').expect(200);
    expect(parAgence.body).toEqual([expect.objectContaining({ numero: a1, statut: 'EN_COURS', regle: 'R_PAYOUT_MAX', transaction: avecAgence.body.reference })]);
    await alice().get('/aml/v1/alertes?agence=AG_INCONNUE').expect(422);
    await alice().get('/aml/v1/alertes?statut=INCONNU').expect(400);
    await plateforme(r.app).get('/aml/v1/alertes').expect(400);
  });

  it('GET /transactions-signalees : autorisées et signalées seulement, filtre pays', async () => {
    const signaleeCI = await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 450_000, numeroOrigine: numeroCI().national });
    expect(signaleeCI.body).toMatchObject({ verdict: 'AUTORISEE', signalee: true });
    const signaleeGN = await evaluer({ serviceCode: 'MTN_CASHOUT', paysCode: 'GN-TOUCH', montant: 4_500_000, numeroOrigine: numeroGN().national });
    expect(signaleeGN.body).toMatchObject({ verdict: 'AUTORISEE', signalee: true });
    await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 10_000, numeroOrigine: numeroCI().national }); // autorisée, non signalée
    await evaluer({ serviceCode: 'MTN_CASHIN', montant: 400_000, numeroDestination: numeroCI().national }); // bloquée

    const toutes = await alice().get('/aml/v1/transactions-signalees').expect(200);
    expect(toutes.body.map((t: { reference: string }) => t.reference)).toEqual([signaleeGN.body.reference, signaleeCI.body.reference]);
    const gn = await alice().get('/aml/v1/transactions-signalees?paysCode=GN-TOUCH').expect(200);
    expect(gn.body).toEqual([expect.objectContaining({ reference: signaleeGN.body.reference, pays: 'GN-TOUCH', montant: 4_500_000, score: 90 })]);
    await alice().get('/aml/v1/transactions-signalees?paysCode=GN').expect(422); // code pays hors format XX-TOUCH
  });

  it('série : les transactions bloquées ne comptent pas (seules les réservations en cours comptent)', async () => {
    // Trois retraits de 10 000 F à AG_TOTAL_01 par un numéro en liste noire : bloqués au niveau 2.
    const liste = numeroCI();
    await alice().post('/aml/v1/liste-noire', { typeCible: 'TELEPHONE', telephone: liste.e164, cause: 'test série' }).expect(201);
    for (let i = 0; i < 3; i++) {
      const res = await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 10_000, numeroOrigine: liste.national, agenceOrigine: 'AG_TOTAL_01' });
      expect(res.body.verdict).toBe('BLOQUEE');
      r.horloge.avancer(10);
    }
    // Retrait autorisé du même montant dans la même agence : la série vaut 1, pas 4.
    const res = await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 10_000, numeroOrigine: numeroCI().national, agenceOrigine: 'AG_TOTAL_01' });
    expect(res.body.verdict).toBe('AUTORISEE');
    expect(controle(res.body, 'R_SERIE_AGENCE')).toMatchObject({ resultat: 'CONFORME', valeurMesuree: 1, seuil: 5, taux: 20 });
  });
});
