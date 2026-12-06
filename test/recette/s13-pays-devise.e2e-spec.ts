// Scénario 13 : pays et devise (GNF / XOF) → 422 si devise incohérente ; plafonds propres à chaque pays.
import { controle, demarrerApp, motif, plateforme, remettreAZero, type Recette } from './support/app.js';
import { demande, numeroCI, numeroGN } from './support/donnees.js';

describe('Scénario 13 — Pays et devise (GNF / XOF)', () => {
  let r: Recette;
  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  it('GET /pays : CI en XOF, GN en GNF', async () => {
    const res = await plateforme(r.app).get('/aml/v1/pays').expect(200);
    expect(res.body).toEqual([
      { code: 'CI-TOUCH', libelle: "Côte d'Ivoire", devise: 'XOF' },
      { code: 'GN-TOUCH', libelle: 'Guinée', devise: 'GNF' },
    ]);
  });

  it('transaction GN déclarée en XOF : 422, rien n’est enregistré (devise du pays)', async () => {
    const d = demande(
      { serviceCode: 'MTN_CASHOUT', paysCode: 'GN-TOUCH', devise: 'XOF', montant: 100_000, numeroOrigine: numeroGN().national },
      r.horloge.maintenant(),
    );
    await plateforme(r.app).post('/aml/v1/evaluations', d).expect(422);
    expect(await r.prisma.transaction.count()).toBe(0);
  });

  it('transaction GN de 4 000 000 GNF : autorisée selon le plafond guinéen (signalée à 80 %)', async () => {
    const num = numeroGN();
    const d = demande({ serviceCode: 'MTN_CASHOUT', paysCode: 'GN-TOUCH', montant: 4_000_000, numeroOrigine: num.national }, r.horloge.maintenant());

    const res = await plateforme(r.app).post('/aml/v1/evaluations', d).expect(200);

    expect(res.body).toMatchObject({ pays: 'GN-TOUCH', devise: 'GNF', montant: 4_000_000, verdict: 'AUTORISEE', score: 80, signalee: true });
    expect(controle(res.body, 'R_CUMUL_JOUR_NUMERO_GN')).toMatchObject({ valeurMesuree: 4_000_000, seuil: 5_000_000, taux: 80 });
    // Les règles ivoiriennes ne s'appliquent pas en Guinée.
    expect(controle(res.body, 'R_CUMUL_JOUR_NUMERO')).toBeUndefined();
    expect(controle(res.body, 'R_INTERDICTION')).toBeUndefined();
    expect(res.body.cumuls).toContainEqual(expect.objectContaining({ cible: `TELEPHONE ${num.e164}`, montantCumule: 4_000_000 }));
    // Compteurs rattachés au pays de la transaction (RATTACHER) : les cumuls ne mélangent jamais deux devises.
    expect(await r.prisma.accumulation.count({ where: { valeurCible: num.e164, paysCode: 'GN-TOUCH' } })).toBe(8);
    expect(await r.prisma.accumulation.count({ where: { valeurCible: num.e164, paysCode: 'CI-TOUCH' } })).toBe(0);
  });

  it('même montant de 600 000 : bloqué en CI (XOF), autorisé en GN (GNF)', async () => {
    const api = plateforme(r.app);
    const ci = await api
      .post('/aml/v1/evaluations', demande({ serviceCode: 'MTN_CASHOUT', montant: 600_000, numeroOrigine: numeroCI().national }, r.horloge.maintenant()))
      .expect(200);
    expect(ci.body.verdict).toBe('BLOQUEE');
    expect(motif(ci.body, 'R_CUMUL_JOUR_NUMERO')).toMatchObject({ taux: 120 });

    const gn = await api
      .post(
        '/aml/v1/evaluations',
        demande({ serviceCode: 'MTN_CASHOUT', paysCode: 'GN-TOUCH', montant: 600_000, numeroOrigine: numeroGN().national }, r.horloge.maintenant()),
      )
      .expect(200);
    expect(gn.body).toMatchObject({ verdict: 'AUTORISEE', devise: 'GNF', score: 12 });
  });

  it('devise fournie et égale à celle du pays : acceptée', async () => {
    const d = demande(
      { serviceCode: 'WAVE_PAIEMENT', devise: 'XOF', montant: 1_000, numeroOrigine: numeroCI().national },
      r.horloge.maintenant(),
    );
    const res = await plateforme(r.app).post('/aml/v1/evaluations', d).expect(200);
    expect(res.body).toMatchObject({ devise: 'XOF', verdict: 'AUTORISEE' });
  });
});
