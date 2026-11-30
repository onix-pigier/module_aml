// Scénario 9 : délai minimal entre deux transactions (5 s < 10 s) → bloquée.
import { controle, demarrerApp, motif, plateforme, remettreAZero, type Recette } from './support/app.js';
import { demande, numeroCI } from './support/donnees.js';

describe('Scénario 9 — Délai minimal entre deux transactions (5 s < 10 s)', () => {
  let r: Recette;
  const num = numeroCI();
  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  const paiement = () =>
    demande({ serviceCode: 'WAVE_PAIEMENT', montant: 10_000, numeroOrigine: num.national }, r.horloge.maintenant());

  it('deuxième transaction 5 s après la première : bloquée par R_DELAI_NUMERO', async () => {
    const api = plateforme(r.app);
    await api.post('/aml/v1/evaluations', paiement()).expect(200).expect((res) => expect(res.body.verdict).toBe('AUTORISEE'));

    r.horloge.avancer(5);
    const res = await api.post('/aml/v1/evaluations', paiement()).expect(200);

    // AGENTS.md §12 : bloquée par le seul délai → score 100, niveau DEPASSE.
    expect(res.body).toMatchObject({ verdict: 'BLOQUEE', score: 100, niveau: 'DEPASSE', cumuls: [] });
    expect(res.body.motifs).toHaveLength(1);
    // Le délai minimal n'a pas de taux (AGENTS.md §7, annexe 3).
    expect(motif(res.body, 'R_DELAI_NUMERO')).toMatchObject({ regle: 'R_DELAI_NUMERO', famille: 'INTERNE', resultat: 'VIOLEE', taux: null });
    expect(res.body.alertes).toEqual([expect.objectContaining({ consequence: 'BLOCAGE' })]);
  });

  it('le délai court depuis la dernière transaction autorisée (la bloquée ne compte pas)', async () => {
    // t0 autorisée, t0+5 bloquée ; t0+12 : 12 s depuis la dernière autorisée → autorisée
    r.horloge.avancer(7);
    const res = await plateforme(r.app).post('/aml/v1/evaluations', paiement()).expect(200);
    expect(res.body.verdict).toBe('AUTORISEE');
  });

  it('écart exactement égal au délai (10 s pile) : autorisée (AGENTS.md §12, violation seulement si écart < délai)', async () => {
    r.horloge.avancer(10);
    const res = await plateforme(r.app).post('/aml/v1/evaluations', paiement()).expect(200);
    expect(res.body.verdict).toBe('AUTORISEE');
    expect(controle(res.body, 'R_DELAI_NUMERO')).toMatchObject({ resultat: 'CONFORME', valeurMesuree: 10, seuil: 10, taux: null });
  });

  it('9,999 s après : bloquée', async () => {
    r.horloge.regler(new Date(r.horloge.maintenant().getTime() + 9_999));
    const res = await plateforme(r.app).post('/aml/v1/evaluations', paiement()).expect(200);
    expect(res.body.verdict).toBe('BLOQUEE');
    expect(motif(res.body, 'R_DELAI_NUMERO')).toMatchObject({ valeurMesuree: 9, seuil: 10 });
  });
});
