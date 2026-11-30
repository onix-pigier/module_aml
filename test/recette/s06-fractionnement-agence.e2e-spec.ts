// Scénario 6 : fractionnement en agence (6 retraits de 10 000 F) → 6e retrait bloqué.
// 6 numéros distincts à AG_TOTAL_01, même heure ; R_SERIE_AGENCE : série 6 > 5.
import { demarrerApp, motif, plateforme, remettreAZero, type Recette } from './support/app.js';
import { demande, numeroCI } from './support/donnees.js';

describe('Scénario 6 — Fractionnement en agence (6 retraits de 10 000 F)', () => {
  let r: Recette;
  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  it('les 5 premiers retraits passent, le 6e est bloqué par R_SERIE_AGENCE', async () => {
    const api = plateforme(r.app);
    const reponses: { body: Record<string, any> }[] = [];
    for (let i = 0; i < 6; i++) {
      r.horloge.avancer(1);
      const d = demande(
        { serviceCode: 'MTN_CASHOUT', montant: 10_000, numeroOrigine: numeroCI().national, agenceOrigine: 'AG_TOTAL_01' },
        r.horloge.maintenant(),
      );
      reponses.push(await api.post('/aml/v1/evaluations', d).expect(200));
    }

    expect(reponses.map((res) => res.body.verdict)).toEqual(['AUTORISEE', 'AUTORISEE', 'AUTORISEE', 'AUTORISEE', 'AUTORISEE', 'BLOQUEE']);
    // 5e retrait : série 5/5 = 100 % autorisée ; R_SERIE_AGENCE n'a pas de seuil de signalement → non signalée.
    // Départage une implémentation fausse « signalée si score ≥ 80 ».
    expect(reponses[4].body).toMatchObject({ verdict: 'AUTORISEE', score: 100, niveau: 'ELEVE', signalee: false });
    const sixieme = reponses[5].body;
    expect(sixieme).toMatchObject({ verdict: 'BLOQUEE', score: 120, niveau: 'DEPASSE', cumuls: [] });
    expect(motif(sixieme, 'R_SERIE_AGENCE')).toMatchObject({ resultat: 'VIOLEE', valeurMesuree: 6, seuil: 5, taux: 120 });
    expect(sixieme.motifs).toHaveLength(1);
    expect(sixieme.alertes).toHaveLength(1);
    expect(sixieme.alertes[0].motif).toContain('AGENCE AG_TOTAL_01');
  });

  it('R_NB_AGENCE_HEURE ne vise que AG_TOTAL_03 (VISER) : elle ne s’applique pas à AG_TOTAL_01', async () => {
    // Les 6 retraits ont bien été évalués par R_SERIE_AGENCE (qui vaut pour toutes les agences)…
    expect(await r.prisma.evaluer.count({ where: { regleCode: 'R_SERIE_AGENCE' } })).toBe(6);
    // … mais jamais par R_NB_AGENCE_HEURE.
    expect(await r.prisma.evaluer.count({ where: { regleCode: 'R_NB_AGENCE_HEURE' } })).toBe(0);
  });
});
