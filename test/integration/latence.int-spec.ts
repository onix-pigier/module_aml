// Latence du pipeline (objectif du mémoire : < 1 s en charge normale).
// Charge normale estimée par le MPD : ~5 500 transactions par jour, soit bien moins d'une par seconde.
// Seule la latence d'une évaluation isolée est une exigence ; 25 évaluations simultanées (charge
// très supérieure) sont mesurées et journalisées pour le mémoire, sans seuil bloquant.
import { demarrerApp, plateforme, remettreAZero, type Recette } from '../recette/support/app.js';
import { demande, numeroCI } from '../recette/support/donnees.js';

describe('Latence du pipeline (mesure)', () => {
  let r: Recette;
  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  it('évaluation isolée < 1 s ; 25 simultanées mesurées', async () => {
    const api = plateforme(r.app);
    const une = async (champs: Record<string, unknown>) => {
      const debut = performance.now();
      const res = await api.post('/aml/v1/evaluations', demande({ serviceCode: 'WAVE_PAIEMENT', montant: 1_000, numeroOrigine: numeroCI().national, ...champs }, r.horloge.maintenant()));
      expect(res.status).toBe(200);
      return performance.now() - debut;
    };
    await une({}); // échauffement
    const isolees: number[] = [];
    for (let i = 0; i < 20; i++) isolees.push(await une({}));
    const simultanees = await Promise.all(Array.from({ length: 25 }, () => une({})));
    const p = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))];
    console.log(
      `latence isolée : médiane ${p(isolees, 0.5).toFixed(0)} ms, max ${Math.max(...isolees).toFixed(0)} ms ; ` +
        `25 simultanées : médiane ${p(simultanees, 0.5).toFixed(0)} ms, max ${Math.max(...simultanees).toFixed(0)} ms`,
    );
    expect(Math.max(...isolees)).toBeLessThan(1000);
  });
});
