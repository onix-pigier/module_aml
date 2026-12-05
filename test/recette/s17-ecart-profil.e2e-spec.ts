// Scénario 17 (évolution du 04/12/2026) : règle d'écart au profil habituel.
// R_ECART_PROFIL_DEMO : retrait MTN_CASHOUT à l'agence AG_TOTAL_04 (VISER), cible TÉLÉPHONE,
// facteur 300 % de la moyenne des transactions REUSSIE du numéro sur 30 jours glissants, historique
// minimal 3, conséquence ALERTER (alerte sans blocage).
// À l'agence AG_TOTAL_04 s'applique aussi R_SERIE_AGENCE (série 1 sur 5 = 20 %) : score plancher 20.
import { conformite, controle, demarrerApp, plateforme, remettreAZero, type Recette } from './support/app.js';
import { demande, numeroCI } from './support/donnees.js';

const REGLE = 'R_ECART_PROFIL_DEMO';
const INTITULE = 'Retrait supérieur à 3 fois la moyenne du numéro';
const AGENCE = 'AG_TOTAL_04';

describe('Scénario 17 — Écart au profil habituel (règle ALERTER)', () => {
  let r: Recette;
  const num = numeroCI();
  const retrait = (montant: number, agenceOrigine: string | null = AGENCE) =>
    demande({ serviceCode: 'MTN_CASHOUT', montant, numeroOrigine: num.national, ...(agenceOrigine ? { agenceOrigine } : {}) }, r.horloge.maintenant());
  const ecart = (corps: object) => controle(corps as { controles: { regle: string }[] }, REGLE);

  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  it('historique insuffisant (0, 1, 2 transactions réussies < 3) : contrôle NON_APPLICABLE, ni alerte ni blocage', async () => {
    const montants = [20_000, 22_000, 18_000];
    const cumulJour = [4, 8, 12]; // R_CUMUL_JOUR_NUMERO : 20 000, 42 000, 60 000 / 500 000
    for (const [i, montant] of montants.entries()) {
      r.horloge.avancer(15); // R_DELAI_NUMERO : 10 s
      const res = await plateforme(r.app).post('/aml/v1/evaluations', retrait(montant)).expect(200);
      expect(res.body).toMatchObject({ verdict: 'AUTORISEE', score: 20, niveau: 'FAIBLE', signalee: false, motifs: [], alertes: [] });
      expect(ecart(res.body)).toEqual({ regle: REGLE, famille: 'INTERNE', intitule: INTITULE, resultat: 'NON_APPLICABLE', valeurMesuree: i, seuil: 3, taux: null });
      expect(controle(res.body, 'R_CUMUL_JOUR_NUMERO')).toMatchObject({ taux: cumulJour[i] });
      const journal = await r.prisma.evaluer.findUniqueOrThrow({ where: { transactionRef_regleCode: { transactionRef: res.body.reference, regleCode: REGLE } } });
      expect(journal).toMatchObject({ resultat: 'NON_APPLICABLE', valeurMesuree: BigInt(i), seuil: 3n, taux: null });
      // Exécution réussie : la transaction entre dans le profil du numéro.
      await plateforme(r.app).post(`/aml/v1/evaluations/${res.body.reference}/confirm`, { statut: 'REUSSIE' }).expect(200);
    }
  });

  it('règle hors contexte : sans l’agence visée, le contrôle d’écart n’apparaît pas', async () => {
    r.horloge.avancer(15);
    const res = await plateforme(r.app).post('/aml/v1/evaluations/simulation', retrait(1_000, null)).expect(200);
    expect(ecart(res.body)).toBeUndefined();
  });

  it('simulation de 60 000 F : seuil = 300 % de la moyenne 20 000 = 60 000, égalité autorisée (taux 100), cumuls inchangés', async () => {
    r.horloge.avancer(15);
    const avant = await r.prisma.accumulation.findMany({ orderBy: { numero: 'asc' } });
    const res = await plateforme(r.app).post('/aml/v1/evaluations/simulation', retrait(60_000)).expect(200);
    expect(res.body).toMatchObject({ verdict: 'AUTORISEE', score: 100, niveau: 'ELEVE', signalee: false, motifs: [], alertes: [] });
    expect(ecart(res.body)).toEqual({ regle: REGLE, famille: 'INTERNE', intitule: INTITULE, resultat: 'CONFORME', valeurMesuree: 60_000, seuil: 60_000, taux: 100 });
    expect(await r.prisma.accumulation.findMany({ orderBy: { numero: 'asc' } })).toEqual(avant);
  });

  it('61 000 F : AUTORISEE score 101 (ELEVE), signalée ; contrôle VIOLEE ; alerte ALERTE au motif explicable', async () => {
    const res = await plateforme(r.app).post('/aml/v1/evaluations', retrait(61_000)).expect(200);
    const viole = { regle: REGLE, famille: 'INTERNE', intitule: INTITULE, resultat: 'VIOLEE', valeurMesuree: 61_000, seuil: 60_000, taux: 101 };
    expect(res.body).toMatchObject({ verdict: 'AUTORISEE', score: 101, niveau: 'ELEVE', signalee: true, statutOperationnel: 'EN_ATTENTE', motifs: [viole] });
    expect(ecart(res.body)).toEqual(viole);
    expect(res.body.alertes).toEqual([
      {
        numero: expect.any(String),
        consequence: 'ALERTE',
        motif:
          `[${REGLE}] ${INTITULE} — TELEPHONE ${num.e164} — Montant comparé au profil habituel : 61000 pour un maximum de 60000 ` +
          '(300 % de la moyenne 20000, 3 réussies en 30 j)',
        listeNoire: null,
      },
    ]);
    expect(res.body.cumuls.length).toBeGreaterThan(0); // autorisée : cumuls réservés
    expect(await r.prisma.listeNoire.count()).toBe(0);

    const signalees = await conformite(r.app, 'resp.surveillance').get('/aml/v1/transactions-signalees').expect(200);
    expect(signalees.body).toContainEqual(expect.objectContaining({ reference: res.body.reference, score: 101 }));
    // Rejeu de la réponse figée.
    const rejeu = await plateforme(r.app).get(`/aml/v1/transactions/${res.body.reference}`).expect(200);
    expect(rejeu.body).toEqual(res.body);
  });

  it('fenêtre de 30 jours exactement : la première réussite compte à 30 j − 1 s, plus à 30 j + 1 s', async () => {
    const reussies = await r.prisma.transaction.findMany({
      where: { numeroOrigine: num.e164, statutOperationnel: 'REUSSIE' },
      orderBy: { dateEvaluation: 'asc' },
    });
    expect(reussies).toHaveLength(3);
    const premiere = reussies[0]!.dateEvaluation;
    const TRENTE_JOURS = 30 * 86_400_000;

    r.horloge.regler(new Date(premiere.getTime() + TRENTE_JOURS - 1_000));
    const dedans = await plateforme(r.app).post('/aml/v1/evaluations/simulation', retrait(60_000)).expect(200);
    expect(ecart(dedans.body)).toEqual({ regle: REGLE, famille: 'INTERNE', intitule: INTITULE, resultat: 'CONFORME', valeurMesuree: 60_000, seuil: 60_000, taux: 100 });

    r.horloge.regler(new Date(premiere.getTime() + TRENTE_JOURS + 1_000));
    const dehors = await plateforme(r.app).post('/aml/v1/evaluations/simulation', retrait(60_000)).expect(200);
    expect(ecart(dehors.body)).toEqual({ regle: REGLE, famille: 'INTERNE', intitule: INTITULE, resultat: 'NON_APPLICABLE', valeurMesuree: 2, seuil: 3, taux: null });
  });

  it('fenêtre glissante : 31 jours plus tard, les trois transactions sortent du profil → NON_APPLICABLE', async () => {
    r.horloge.avancer(31 * 86_400);
    const res = await plateforme(r.app).post('/aml/v1/evaluations', retrait(10_000)).expect(200);
    expect(res.body).toMatchObject({ verdict: 'AUTORISEE', signalee: false, alertes: [] });
    expect(ecart(res.body)).toMatchObject({ resultat: 'NON_APPLICABLE', valeurMesuree: 0, seuil: 3, taux: null });
  });
});
