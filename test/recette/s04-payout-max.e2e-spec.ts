// Scénario 4 : PAYOUT au-dessus du maximum (400 000 / 300 000 F) → bloquée.
// MTN_CASHIN (PAYOUT) 400 000 F → R_PAYOUT_MAX violée, taux 133.
import { demarrerApp, motif, plateforme, remettreAZero, type Recette } from './support/app.js';
import { demande, numeroCI } from './support/donnees.js';

describe('Scénario 4 — PAYOUT au-dessus du maximum (400 000 / 300 000 F)', () => {
  let r: Recette;
  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  it('bloquée, motif R_PAYOUT_MAX à 133 %, alerte de blocage', async () => {
    const num = numeroCI();
    const d = demande(
      { serviceCode: 'MTN_CASHIN', montant: 400_000, numeroDestination: num.national, agenceOrigine: 'AG_TOTAL_02' },
      r.horloge.maintenant(),
    );

    const res = await plateforme(r.app).post('/aml/v1/evaluations', d).expect(200);

    expect(res.body).toMatchObject({ verdict: 'BLOQUEE', score: 133, niveau: 'DEPASSE', signalee: false, cumuls: [] });
    expect(motif(res.body, 'R_PAYOUT_MAX')).toEqual({
      regle: 'R_PAYOUT_MAX',
      famille: 'REGLEMENTAIRE',
      intitule: 'Un PAYOUT ne doit pas dépasser 300 000 F',
      resultat: 'VIOLEE',
      valeurMesuree: 400_000,
      seuil: 300_000,
      taux: 133,
    });
    expect(res.body.motifs).toHaveLength(1);
    expect(res.body.alertes).toEqual([expect.objectContaining({ consequence: 'BLOCAGE', listeNoire: null })]);
  });
});
