// Scénario 18 (évolution du 04/12/2026) : règle APRÈS de conséquence ALERTER, appliquée à la
// confirmation REUSSIE sur les cumuls CONFIRMÉS uniquement.
// R_CUMUL_CONFIRME_DEMO : cumul confirmé d'un numéro par jour ≤ 200 000 F, opérations à l'agence
// AG_TOTAL_05 (VISER), retraits MTN_CASHOUT et ORANGE_CASHOUT (CONCERNER), périmètre PAYIN.
// Une règle APRÈS ne bloque jamais.
import { conformite, controle, demarrerApp, plateforme, remettreAZero, type Recette } from './support/app.js';
import { demande, numeroCI } from './support/donnees.js';

const REGLE = 'R_CUMUL_CONFIRME_DEMO';
const INTITULE = 'Un numéro ne doit pas dépasser 200 000 F de retraits confirmés par jour';
const TTL = 900;

describe('Scénario 18 — Règle APRÈS (ALERTER) sur le cumul confirmé', () => {
  let r: Recette;
  const num = numeroCI();
  const refs: Record<string, string> = {};
  const motifAttendu = (cumul: number) =>
    `[${REGLE}] ${INTITULE} — TELEPHONE ${num.e164} — Montant cumulé : ${cumul} pour un maximum de 200000`;

  async function evaluer(nom: string, montant: number) {
    r.horloge.avancer(15); // R_DELAI_NUMERO : 10 s
    const res = await plateforme(r.app)
      .post('/aml/v1/evaluations', demande({ serviceCode: 'MTN_CASHOUT', montant, numeroOrigine: num.national, agenceOrigine: 'AG_TOTAL_05' }, r.horloge.maintenant()))
      .expect(200);
    expect(res.body.verdict).toBe('AUTORISEE');
    // Une règle APRÈS n'est jamais évaluée avant l'exécution.
    expect(controle(res.body, REGLE)).toBeUndefined();
    refs[nom] = res.body.reference;
    return res.body;
  }
  const confirmer = (nom: string, statut: 'REUSSIE' | 'ECHOUEE' | 'ANNULEE' = 'REUSSIE') =>
    plateforme(r.app).post(`/aml/v1/evaluations/${refs[nom]}/confirm`, { statut }).expect(200);
  const journal = (nom: string) => r.prisma.evaluer.findUnique({ where: { transactionRef_regleCode: { transactionRef: refs[nom], regleCode: REGLE } } });
  const compteurJour = () =>
    r.prisma.accumulation.findFirstOrThrow({ where: { typeCible: 'TELEPHONE', valeurCible: num.e164, perimetre: 'PAYIN', periode: 'JOUR' } });

  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  it('T1 (120 000 F) réussie : cumul confirmé 120 000, conforme (60 %), aucune alerte', async () => {
    await evaluer('T1', 120_000);
    const res = await confirmer('T1');
    expect(res.body).toEqual({ reference: refs.T1, statutOperationnel: 'REUSSIE', reservations: 'CONFIRMEE', alertes: [] });
    expect(await journal('T1')).toMatchObject({ valeurMesuree: 120_000n, seuil: 200_000n, taux: 60, resultat: 'CONFORME' });
  });

  it('T2 (70 000) et T3 (50 000) évaluées, T3 réussie : confirmé 170 000 (conforme, 85 %) alors que le cumul total vaut 240 000', async () => {
    await evaluer('T2', 70_000);
    await evaluer('T3', 50_000);
    const res = await confirmer('T3');
    expect(res.body.alertes).toEqual([]);
    expect(await journal('T3')).toMatchObject({ valeurMesuree: 170_000n, taux: 85, resultat: 'CONFORME' });
    // Preuve de « confirmé uniquement » : la réservation provisoire de T2 est comptée dans le cumul, pas dans la mesure.
    expect((await compteurJour()).cumul).toBe(240_000n);
  });

  it('T2 réussie : confirmé 240 000 > 200 000 → alerte ALERTE (120 %), réservations confirmées, verdict de T2 inchangé', async () => {
    const avant = (await plateforme(r.app).get(`/aml/v1/transactions/${refs.T2}`).expect(200)).body;
    const res = await confirmer('T2');
    expect(res.body).toEqual({
      reference: refs.T2,
      statutOperationnel: 'REUSSIE',
      reservations: 'CONFIRMEE',
      alertes: [{ numero: expect.any(String), consequence: 'ALERTE', motif: motifAttendu(240_000), listeNoire: null }],
    });
    expect(await journal('T2')).toMatchObject({ valeurMesuree: 240_000n, seuil: 200_000n, taux: 120, resultat: 'VIOLEE' });
    const reservations = await r.prisma.alimenter.findMany({ where: { transactionRef: refs.T2 } });
    expect(reservations.every((a) => a.etat === 'CONFIRMEE')).toBe(true);
    // Le verdict et le score de l'évaluation sont figés : la règle APRÈS ne les modifie pas.
    expect((await plateforme(r.app).get(`/aml/v1/transactions/${refs.T2}`).expect(200)).body).toEqual(avant);
    expect(await r.prisma.transaction.findUniqueOrThrow({ where: { reference: refs.T2 } })).toMatchObject({ verdict: 'AUTORISEE', statutOperationnel: 'REUSSIE' });
    expect(await r.prisma.listeNoire.count()).toBe(0);

    // Alerte visible dans le suivi, rattachée à la règle APRÈS et à la transaction.
    const alertes = await conformite(r.app, 'resp.surveillance').get('/aml/v1/alertes?agence=AG_TOTAL_05').expect(200);
    expect(alertes.body).toEqual([expect.objectContaining({ consequence: 'ALERTE', regle: REGLE, transaction: refs.T2, motif: motifAttendu(240_000) })]);
  });

  it('rejeu de la confirmation de T2 : corps identique, toujours une seule alerte', async () => {
    const premiere = await r.prisma.alerte.findMany({ where: { transactionRef: refs.T2 } });
    const rejeu = await confirmer('T2');
    expect(rejeu.body.alertes).toEqual([{ numero: premiere[0]!.numero, consequence: 'ALERTE', motif: motifAttendu(240_000), listeNoire: null }]);
    expect(await r.prisma.alerte.count({ where: { transactionRef: refs.T2 } })).toBe(1);
  });

  it('T4 (30 000) expirée puis réussie : recomptée une seule fois, confirmé 270 000, une alerte', async () => {
    await evaluer('T4', 30_000);
    r.horloge.avancer(TTL + 1);
    expect((await plateforme(r.app).post('/aml/v1/reservations/expirer').expect(200)).body).toMatchObject({ liberees: 1, references: [refs.T4] });
    expect((await compteurJour()).cumul).toBe(240_000n);
    const res = await confirmer('T4');
    expect(res.body.alertes).toEqual([{ numero: expect.any(String), consequence: 'ALERTE', motif: motifAttendu(270_000), listeNoire: null }]);
    expect((await compteurJour()).cumul).toBe(270_000n);
    expect(await journal('T4')).toMatchObject({ valeurMesuree: 270_000n, taux: 135, resultat: 'VIOLEE' });
  });

  it('T5 (20 000) échouée : aucune règle APRÈS, aucune alerte, aucune ligne EVALUER APRÈS ; réservation libérée', async () => {
    const avant = (await compteurJour()).cumul;
    await evaluer('T5', 20_000);
    expect((await compteurJour()).cumul).toBe(avant + 20_000n);
    const res = await confirmer('T5', 'ECHOUEE');
    expect(res.body).toEqual({ reference: refs.T5, statutOperationnel: 'ECHOUEE', reservations: 'LIBEREE', alertes: [] });
    expect(await journal('T5')).toBeNull();
    expect(await r.prisma.alerte.count({ where: { transactionRef: refs.T5 } })).toBe(0);
    expect((await compteurJour()).cumul).toBe(avant);
    const reservations = await r.prisma.alimenter.findMany({ where: { transactionRef: refs.T5 } });
    expect(reservations.length).toBeGreaterThan(0);
    expect(reservations.every((a) => a.etat === 'LIBEREE')).toBe(true);
  });

  it('après une réinitialisation du jour, une nouvelle réussite est mesurée à partir de 0', async () => {
    const portee = { paysCode: 'CI-TOUCH', typeCible: 'TELEPHONE', valeurCible: num.national, periode: 'JOUR' };
    await conformite(r.app, 'resp.surveillance')
      .post('/aml/v1/accumulations/reinitialisation', { portee, motif: 'Erreur avérée : démonstration du scénario 18', confirmer: true })
      .expect(200);
    await evaluer('T6', 10_000);
    const res = await confirmer('T6');
    expect(res.body.alertes).toEqual([]);
    expect(await journal('T6')).toMatchObject({ valeurMesuree: 10_000n, taux: 5, resultat: 'CONFORME' });
  });
});
