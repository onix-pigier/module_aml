// Scénario 2 : cumul à 90 % du plafond journalier → autorisée et signalée, score 90.
// MTN_CASHOUT 450 000 F sur un numéro neuf ; R_CUMUL_JOUR_NUMERO 450 000/500 000 = 90 ≥ seuilSig 80.
import { conformite, controle, demarrerApp, plateforme, remettreAZero, type Recette } from './support/app.js';
import { demande, numeroCI } from './support/donnees.js';

describe('Scénario 2 — Cumul à 90 % du plafond journalier', () => {
  let r: Recette;
  let refSignalee: string;
  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  it('autorisée et signalée, score 90', async () => {
    const num = numeroCI();
    const d = demande({ serviceCode: 'MTN_CASHOUT', montant: 450_000, numeroOrigine: num.national }, r.horloge.maintenant());

    refSignalee = d.reference;
    const res = await plateforme(r.app).post('/aml/v1/evaluations', d).expect(200);

    expect(res.body).toMatchObject({ verdict: 'AUTORISEE', score: 90, niveau: 'ELEVE', signalee: true, motifs: [], alertes: [] });
    expect(controle(res.body, 'R_CUMUL_JOUR_NUMERO')).toMatchObject({ resultat: 'CONFORME', valeurMesuree: 450_000, seuil: 500_000, taux: 90 });
    expect(res.body.cumuls).toContainEqual(
      expect.objectContaining({ cible: `TELEPHONE ${num.e164}`, tranche: 'JOUR 20261130', reservation: 'PROVISOIRE', montantCumule: 450_000 }),
    );
  });

  it('apparaît dans les transactions signalées, contrairement à une transaction non signalée', async () => {
    const autre = demande({ serviceCode: 'WAVE_PAIEMENT', montant: 10_000, numeroOrigine: numeroCI().national }, r.horloge.maintenant());
    await plateforme(r.app)
      .post('/aml/v1/evaluations', autre)
      .expect(200)
      .expect((res) => expect(res.body).toMatchObject({ verdict: 'AUTORISEE', signalee: false }));

    // Route de consultation du service conformité (BF11) : clé d'API + x-utilisateur.
    const res = await conformite(r.app, 'resp.surveillance').get('/aml/v1/transactions-signalees').expect(200);
    const texte = JSON.stringify(res.body);
    expect(texte).toContain(refSignalee);
    expect(texte).not.toContain(autre.reference);
  });
});
