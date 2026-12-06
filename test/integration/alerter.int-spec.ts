// Évolution du 04/12/2026 (étape 1) — règle de décision modifiée : une règle de conséquence ALERTER violée crée
// une alerte (conséquence ALERTE) sans bloquer ; le score reste le taux le plus élevé, ALERTER
// comprise, et peut donc dépasser 100 pour une transaction autorisée (niveau ELEVE).
// Règle et agence TEMPORAIRES, créées par le test puis retirées : le seed n'a aucune règle ALERTER
// active à cette étape, et les scénarios s01-s16 n'en voient jamais (VISER sur une agence de test).
import { conformite, controle, demarrerApp, plateforme, remettreAZero, type Recette } from '../recette/support/app.js';
import { demande, numeroCI } from '../recette/support/donnees.js';

const AGENCE = 'AG_TEST_ALERTE';
const REGLE = 'R_TEST_ALERTER';
const INTITULE = 'Montant de test au-delà de 10 000 F';

describe('Règle ALERTER : alerte sans blocage', () => {
  let r: Recette;
  const evaluer = (champs: Parameters<typeof demande>[0]) => plateforme(r.app).post('/aml/v1/evaluations', demande(champs, r.horloge.maintenant()));

  async function retirer(): Promise<void> {
    await remettreAZero(r); // IMPLIQUER et ALERTE référencent l'agence et la règle de test
    await r.prisma.regleAml.deleteMany({ where: { code: REGLE } }); // CONCERNER et VISER en cascade
    await r.prisma.agence.deleteMany({ where: { code: AGENCE } });
  }

  beforeAll(async () => {
    r = await demarrerApp();
    await retirer();
    await r.prisma.agence.create({ data: { code: AGENCE, libelle: 'Agence de test ALERTER', partenaireCode: 'PART_TOTAL' } });
    await r.prisma.regleAml.create({
      data: {
        code: REGLE, famille: 'INTERNE', intitule: INTITULE, perimetre: 'TOUS', moment: 'AVANT', periode: 'JOUR',
        montantMax: 10_000n, cible: 'TELEPHONE', consequence: 'ALERTER', seuilSignalement: null, statut: 'ACTIF', paysCode: 'CI',
        concerner: { create: [{ serviceCode: 'MTN_CASHOUT' }] },
        viser: { create: [{ agenceCode: AGENCE }] },
      },
    });
  });
  afterAll(async () => {
    try {
      await retirer();
    } finally {
      await r.app.close();
    }
  });

  it('violée seule (15 000 / 10 000) : AUTORISEE, score 150, ELEVE, signalée ; alerte ALERTE, ni blocage ni liste noire', async () => {
    const num = numeroCI();
    const res = await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 15_000, numeroOrigine: num.national, agenceOrigine: AGENCE }).expect(200);

    expect(res.body).toMatchObject({ verdict: 'AUTORISEE', score: 150, niveau: 'ELEVE', signalee: true, statutOperationnel: 'EN_ATTENTE' });
    const attendu = { regle: REGLE, famille: 'INTERNE', intitule: INTITULE, resultat: 'VIOLEE', valeurMesuree: 15_000, seuil: 10_000, taux: 150 };
    expect(controle(res.body, REGLE)).toEqual(attendu);
    expect(res.body.motifs).toEqual([attendu]); // motifs = mesures violées, ALERTER comprise
    expect(res.body.alertes).toEqual([
      {
        numero: expect.any(String),
        consequence: 'ALERTE',
        motif: `[${REGLE}] ${INTITULE} — TELEPHONE ${num.e164} — Montant par transaction : 15000 pour un maximum de 10000`,
        listeNoire: null,
      },
    ]);
    // Autorisée : les cumuls sont réservés (8 compteurs pour le numéro, 8 pour l'agence).
    expect(res.body.cumuls).toHaveLength(16);

    expect(await r.prisma.listeNoire.count()).toBe(0);
    const alerte = await r.prisma.alerte.findFirstOrThrow({ where: { transactionRef: res.body.reference } });
    expect(alerte).toMatchObject({ consequence: 'ALERTE', regleCode: REGLE, statutTraitement: 'NOUVELLE', listeNoireNumero: null });
    const journal = await r.prisma.evaluer.findUniqueOrThrow({ where: { transactionRef_regleCode: { transactionRef: res.body.reference, regleCode: REGLE } } });
    expect(journal).toMatchObject({ valeurMesuree: 15_000n, seuil: 10_000n, taux: 150, resultat: 'VIOLEE' });
    const transaction = await r.prisma.transaction.findUniqueOrThrow({ where: { reference: res.body.reference } });
    expect(transaction).toMatchObject({ verdict: 'AUTORISEE', score: 150 });

    // Remonte dans les transactions signalées (ligne complète) et dans les alertes de l'agence, et
    // seulement de celle-ci (filtre par agence impliquée, IMPLIQUER).
    // Données de la transaction (colonnes du back-office), communes aux deux listes.
    const donnees = {
      pays: 'CI',
      libellePays: "Côte d'Ivoire",
      service: 'MTN_CASHOUT',
      libelleService: 'MTN Mobile Money — retrait',
      montant: 15_000,
      numeroOrigine: num.e164,
      numeroDestination: null,
      agence: AGENCE,
      nomAgence: 'Agence de test ALERTER',
      partenaire: 'PART_TOTAL',
      libellePartenaire: 'Total Distribution (démo)',
      statutOperationnel: 'EN_ATTENTE',
      verdict: 'AUTORISEE',
      score: 150,
    };
    const signalees = await conformite(r.app, 'agent.alice').get('/aml/v1/transactions-signalees').expect(200);
    expect(signalees.body.filter((t: { reference: string }) => t.reference === res.body.reference)).toEqual([
      { reference: res.body.reference, dateEvaluation: transaction.dateEvaluation.toISOString(), ...donnees },
    ]);
    const alertes = await conformite(r.app, 'agent.alice').get(`/aml/v1/alertes?agence=${AGENCE}`).expect(200);
    expect(alertes.body).toEqual([
      {
        numero: alerte.numero,
        dateHeure: alerte.dateHeure.toISOString(),
        consequence: 'ALERTE',
        statut: 'NOUVELLE',
        motif: res.body.alertes[0].motif,
        regle: REGLE,
        transaction: res.body.reference,
        listeNoire: null,
        ...donnees,
      },
    ]);
    const autreAgence = await conformite(r.app, 'agent.alice').get('/aml/v1/alertes?agence=AG_TOTAL_01').expect(200);
    expect(autreAgence.body.map((a: { transaction: string }) => a.transaction)).not.toContain(res.body.reference);
  });

  it('violée avec une règle BLOQUER violée (600 000 F) : BLOQUEE, score = taux ALERTER (6 000), une alerte de chaque conséquence', async () => {
    r.horloge.avancer(60);
    const num = numeroCI();
    const res = await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 600_000, numeroOrigine: num.national, agenceOrigine: AGENCE }).expect(200);

    expect(res.body).toMatchObject({ verdict: 'BLOQUEE', score: 6_000, niveau: 'DEPASSE', signalee: false, cumuls: [] });
    expect(res.body.motifs.map((m: { regle: string }) => m.regle)).toEqual(['R_CUMUL_JOUR_NUMERO', REGLE]);
    expect(res.body.alertes.map((a: { consequence: string; motif: string }) => [a.consequence, a.motif.split(']')[0]])).toEqual([
      ['BLOCAGE', '[R_CUMUL_JOUR_NUMERO'],
      ['ALERTE', `[${REGLE}`],
    ]);
  });

  it('conforme (8 000 / 10 000) : AUTORISEE, non signalée (pas de seuil de signalement), aucune alerte', async () => {
    r.horloge.avancer(60);
    const res = await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 8_000, numeroOrigine: numeroCI().national, agenceOrigine: AGENCE }).expect(200);
    expect(res.body).toMatchObject({ verdict: 'AUTORISEE', score: 80, niveau: 'ELEVE', signalee: false, motifs: [], alertes: [] });
    expect(controle(res.body, REGLE)).toMatchObject({ resultat: 'CONFORME', taux: 80 });
  });
});
