// Module 4 — les mesures « sous le verrou » (délai, série) voient les transactions concurrentes
// (revue de concurrence du module 3, L3), à travers le pipeline HTTP complet.
import { demarrerApp, motif, plateforme, remettreAZero, type Recette } from '../recette/support/app.js';
import { demande, numeroCI } from '../recette/support/donnees.js';

describe('Pipeline — mesures sous verrou (concurrence)', () => {
  let r: Recette;
  beforeAll(async () => {
    r = await demarrerApp();
  });
  afterAll(() => r.app.close());

  it('10 évaluations simultanées du même numéro au même instant : 1 autorisée, 9 bloquées par le délai (× 5)', async () => {
    for (let tour = 1; tour <= 5; tour++) {
      await remettreAZero(r);
      const num = numeroCI();
      const reponses = await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          plateforme(r.app).post('/aml/v1/evaluations', demande({ serviceCode: 'WAVE_PAIEMENT', montant: 1_000 + i, numeroOrigine: num.national }, r.horloge.maintenant())),
        ),
      );
      expect(reponses.map((x) => x.status), `tour ${tour}`).toEqual(Array(10).fill(200));
      const autorisees = reponses.filter((x) => x.body.verdict === 'AUTORISEE');
      expect(autorisees, `tour ${tour}`).toHaveLength(1);
      for (const x of reponses.filter((y) => y.body.verdict === 'BLOQUEE')) {
        expect(motif(x.body, 'R_DELAI_NUMERO'), `tour ${tour}`).toMatchObject({ resultat: 'VIOLEE', valeurMesuree: 0, seuil: 10 });
      }
    }
  });

  it('6 retraits simultanés de même montant dans une agence : exactement 5 autorisés (série sous verrou, × 5)', async () => {
    for (let tour = 1; tour <= 5; tour++) {
      await remettreAZero(r);
      const reponses = await Promise.all(
        Array.from({ length: 6 }, () =>
          plateforme(r.app).post(
            '/aml/v1/evaluations',
            demande({ serviceCode: 'MTN_CASHOUT', montant: 10_000, numeroOrigine: numeroCI().national, agenceOrigine: 'AG_TOTAL_01' }, r.horloge.maintenant()),
          ),
        ),
      );
      expect(reponses.map((x) => x.status), `tour ${tour}`).toEqual(Array(6).fill(200));
      expect(reponses.filter((x) => x.body.verdict === 'AUTORISEE'), `tour ${tour}`).toHaveLength(5);
      const bloquee = reponses.find((x) => x.body.verdict === 'BLOQUEE')!;
      expect(motif(bloquee.body, 'R_SERIE_AGENCE'), `tour ${tour}`).toMatchObject({ valeurMesuree: 6, seuil: 5, taux: 120 });
    }
  });
});
