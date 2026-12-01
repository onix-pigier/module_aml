// Scénario 12 : concurrence, 25 retraits simultanés → exactement 5 autorisés.
// AG_TOTAL_03, 25 numéros distincts, montants distincts (10 001 à 10 025) : seule R_NB_AGENCE_HEURE (nbMax 5) joue.
import { demarrerApp, motif, plateforme, remettreAZero, type Recette } from './support/app.js';
import { demande, numeroCI } from './support/donnees.js';

describe('Scénario 12 — Concurrence : 25 retraits simultanés', () => {
  let r: Recette;
  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  it('exactement 5 autorisés, 20 bloqués, aucune erreur 500', async () => {
    const api = plateforme(r.app);
    const demandes = Array.from({ length: 25 }, (_, i) =>
      demande(
        { serviceCode: 'MTN_CASHOUT', montant: 10_001 + i, numeroOrigine: numeroCI().national, agenceOrigine: 'AG_TOTAL_03' },
        r.horloge.maintenant(),
      ),
    );

    const reponses = await Promise.all(demandes.map((d) => api.post('/aml/v1/evaluations', d)));

    expect(reponses.map((res) => res.status)).toEqual(Array(25).fill(200));
    const autorisees = reponses.filter((res) => res.body.verdict === 'AUTORISEE');
    const bloquees = reponses.filter((res) => res.body.verdict === 'BLOQUEE');
    expect(autorisees).toHaveLength(5);
    expect(bloquees).toHaveLength(20);
    // Autorisées à au plus 100 % de R_NB_AGENCE_HEURE, qui n'a pas de seuil de signalement.
    // Taux du nombre par agence : 1/5 à 5/5 → scores 20, 40, 60, 80, 100 ; FAIBLE sous 50, ELEVE au-delà.
    expect(autorisees.map((res) => res.body.score).sort((a, b) => a - b)).toEqual([20, 40, 60, 80, 100]);
    for (const res of autorisees) {
      expect(res.body).toMatchObject({ niveau: res.body.score < 50 ? 'FAIBLE' : 'ELEVE', signalee: false });
    }
    for (const res of bloquees) {
      expect(res.body).toMatchObject({ score: 120, niveau: 'DEPASSE', cumuls: [] });
      expect(motif(res.body, 'R_NB_AGENCE_HEURE')).toMatchObject({ resultat: 'VIOLEE', valeurMesuree: 6, seuil: 5, taux: 120 });
      expect(res.body.motifs).toHaveLength(1);
    }
  });

  it('le compteur de l’agence vaut exactement 5 et chaque blocage a son alerte', async () => {
    const compteur = await r.prisma.accumulation.findFirstOrThrow({
      where: { typeCible: 'AGENCE', valeurCible: 'AG_TOTAL_03', perimetre: 'PAYIN', periode: 'HEURE', tranche: '2026113010' },
    });
    expect(compteur.nbTransactions).toBe(5);
    // AGENTS.md §12 : 4 périodes × (PAYIN + TOUS) pour l'agence ; aucun compteur PARTENAIRE
    // car aucune règle de cible PARTENAIRE n'est active en CI.
    const agence = await r.prisma.accumulation.findMany({ where: { typeCible: 'AGENCE', valeurCible: 'AG_TOTAL_03' } });
    expect(agence).toHaveLength(8);
    expect(agence.every((c) => c.nbTransactions === 5)).toBe(true);
    expect(await r.prisma.accumulation.count({ where: { typeCible: 'PARTENAIRE' } })).toBe(0);
    expect(await r.prisma.transaction.count()).toBe(25);
    expect(await r.prisma.alerte.count({ where: { regleCode: 'R_NB_AGENCE_HEURE' } })).toBe(20);
  });
});
