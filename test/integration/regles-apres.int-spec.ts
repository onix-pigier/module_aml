// Évolution du 04/12/2026 (étape 3) : règles APRÈS à la confirmation REUSSIE.
// - tout ou rien : une erreur des règles APRÈS annule la confirmation (500, rien d'écrit) ; la
//   réservation expire ensuite, puis le rejeu de la confirmation la recompte une seule fois ;
// - concurrence : confirmations simultanées, confirmation et évaluation, BANNIR et inscription
//   manuelle, confirmation et expiration ;
// - règle APRÈS créée après l'évaluation (compteur absent) : NON_APPLICABLE, jamais de 500 ;
// - confirmation d'une transaction encore invisible à la préparation : 500, jamais sans règles APRÈS ;
// - la réponse ne rend que les alertes APRÈS ; ECHOUEE / ANNULEE n'appliquent aucune règle APRÈS.
import { AccumulationsService } from '../../src/accumulations/accumulations.service.js';
import { ConfirmationsService } from '../../src/confirmations/confirmations.service.js';
import { conformite, demarrerApp, plateforme, remettreAZero, type Recette } from '../recette/support/app.js';
import { demande, numeroCI } from '../recette/support/donnees.js';

const REGLE_CUMUL = 'R_CUMUL_CONFIRME_DEMO'; // APRÈS, ALERTER, cumul confirmé ≤ 200 000 / jour, AG_TOTAL_05
const REGLE_NB = 'R_NB_CONFIRME_DEMO'; // APRÈS, BANNIR, ≤ 2 retraits réussis / heure, AG_TOTAL_06
const TTL = 900;

describe('Règles APRÈS : tout ou rien, concurrence, compteur absent', () => {
  let r: Recette;

  async function evaluer(num: { national: string }, montant: number, agenceOrigine: string, extra: object = {}) {
    r.horloge.avancer(15); // R_DELAI_NUMERO
    const res = await plateforme(r.app)
      .post('/aml/v1/evaluations', demande({ serviceCode: 'MTN_CASHOUT', montant, numeroOrigine: num.national, agenceOrigine, ...extra }, r.horloge.maintenant()))
      .expect(200);
    expect(res.body.verdict).toBe('AUTORISEE');
    return res.body.reference as string;
  }
  const confirmer = (reference: string, statut = 'REUSSIE') => plateforme(r.app).post(`/aml/v1/evaluations/${reference}/confirm`, { statut });
  const compteurJour = (e164: string) =>
    r.prisma.accumulation.findFirstOrThrow({ where: { typeCible: 'TELEPHONE', valeurCible: e164, perimetre: 'PAYIN', periode: 'JOUR' } });

  beforeAll(async () => {
    r = await demarrerApp();
  });
  beforeEach(async () => {
    vi.restoreAllMocks();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  it('tout ou rien : erreur des règles APRÈS → 500, rien n’est confirmé ; expiration ; rejeu → recompté une seule fois, règle APRÈS appliquée', async () => {
    const num = numeroCI();
    const reference = await evaluer(num, 150_000, 'AG_TOTAL_05');
    expect((await compteurJour(num.e164)).cumul).toBe(150_000n);

    // 1. Panne pendant l'étape APRÈS (après la confirmation des cumuls, dans la même transaction SQL).
    const espion = vi.spyOn(r.app.get(AccumulationsService), 'partsConfirmees').mockRejectedValueOnce(new Error('panne simulée'));
    const echec = await confirmer(reference).expect(500);
    expect(espion).toHaveBeenCalledTimes(1);
    expect(echec.body).not.toHaveProperty('statutOperationnel');
    expect(echec.body).not.toHaveProperty('alertes');
    expect(await r.prisma.transaction.findUniqueOrThrow({ where: { reference } })).toMatchObject({ statutOperationnel: 'EN_ATTENTE' });
    expect((await r.prisma.alimenter.findMany({ where: { transactionRef: reference } })).every((a) => a.etat === 'PROVISOIRE')).toBe(true);
    expect(await r.prisma.evaluer.count({ where: { transactionRef: reference, regleCode: REGLE_CUMUL } })).toBe(0);
    expect(await r.prisma.alerte.count({ where: { transactionRef: reference } })).toBe(0);

    // 2. Sans nouvel essai, la réservation expire : le cumul est sous-évalué jusqu'au rejeu (limite documentée).
    r.horloge.avancer(TTL + 1);
    expect((await plateforme(r.app).post('/aml/v1/reservations/expirer').expect(200)).body.references).toEqual([reference]);
    expect((await r.prisma.alimenter.findMany({ where: { transactionRef: reference } })).every((a) => a.etat === 'LIBEREE')).toBe(true);
    expect((await compteurJour(num.e164)).cumul).toBe(0n);

    // 3. Rejeu de la confirmation : recomptée une seule fois, règle APRÈS appliquée (150 000 / 200 000 = 75 %).
    const reprise = await confirmer(reference).expect(200);
    expect(reprise.body).toEqual({ reference, statutOperationnel: 'REUSSIE', reservations: 'CONFIRMEE', alertes: [] });
    expect((await compteurJour(num.e164)).cumul).toBe(150_000n);
    expect(await r.prisma.evaluer.findUniqueOrThrow({ where: { transactionRef_regleCode: { transactionRef: reference, regleCode: REGLE_CUMUL } } })).toMatchObject({
      valeurMesuree: 150_000n, taux: 75, resultat: 'CONFORME',
    });
    // Rejeu du rejeu : même corps, toujours compté une fois.
    expect((await confirmer(reference).expect(200)).body).toEqual(reprise.body);
    expect((await compteurJour(num.e164)).cumul).toBe(150_000n);
  });

  it('deux confirmations simultanées du même numéro qui franchissent ensemble le plafond : exactement une alerte', async () => {
    const num = numeroCI();
    await confirmer(await evaluer(num, 120_000, 'AG_TOTAL_05')).expect(200);
    const a = await evaluer(num, 50_000, 'AG_TOTAL_05');
    const b = await evaluer(num, 50_001, 'AG_TOTAL_05');
    const [ra, rb] = await Promise.all([confirmer(a), confirmer(b)]);
    expect([ra.status, rb.status]).toEqual([200, 200]);
    // Sérialisées par les verrous des compteurs : la première voit 170 000 (conforme), la seconde 220 001.
    expect(ra.body.alertes.length + rb.body.alertes.length).toBe(1);
    expect([...ra.body.alertes, ...rb.body.alertes][0].motif).toContain('Montant cumulé : 220001 pour un maximum de 200000');
    expect(await r.prisma.alerte.count({ where: { regleCode: REGLE_CUMUL } })).toBe(1);
  });

  it('confirmation et évaluation simultanées du même numéro : les deux aboutissent (pas d’interblocage)', async () => {
    const num = numeroCI();
    const reference = await evaluer(num, 30_000, 'AG_TOTAL_05');
    r.horloge.avancer(15);
    const [confirmation, evaluation] = await Promise.all([
      confirmer(reference),
      plateforme(r.app).post('/aml/v1/evaluations', demande({ serviceCode: 'MTN_CASHOUT', montant: 31_000, numeroOrigine: num.national, agenceOrigine: 'AG_TOTAL_05' }, r.horloge.maintenant())),
    ]);
    expect(confirmation.status).toBe(200);
    expect(evaluation.status).toBe(200);
    expect(evaluation.body.verdict).toBe('AUTORISEE');
  });

  it('BANNIR à la confirmation et inscription manuelle simultanées du même numéro : une seule inscription', async () => {
    const num = numeroCI();
    const refs = [await evaluer(num, 10_000, 'AG_TOTAL_06'), await evaluer(num, 11_000, 'AG_TOTAL_06'), await evaluer(num, 12_000, 'AG_TOTAL_06')];
    await confirmer(refs[0]!).expect(200);
    await confirmer(refs[1]!).expect(200);
    const [confirmation, manuelle] = await Promise.all([
      confirmer(refs[2]!),
      conformite(r.app, 'agent.alice').post('/aml/v1/liste-noire', { typeCible: 'TELEPHONE', telephone: num.e164, cause: 'Signalement simultané' }),
    ]);
    expect(confirmation.status).toBe(200);
    expect([201, 409]).toContain(manuelle.status);
    const inscriptions = await r.prisma.listeNoire.findMany({ where: { typeCible: 'TELEPHONE', telephone: num.e164 } });
    expect(inscriptions).toHaveLength(1);
    // L'alerte de bannissement porte l'unique inscription (créée par elle, ou reprise si la manuelle est passée avant).
    expect(confirmation.body.alertes).toEqual([expect.objectContaining({ consequence: 'BANNISSEMENT', listeNoire: inscriptions[0]!.numero })]);
    expect(await r.prisma.alerte.count({ where: { regleCode: REGLE_NB } })).toBe(1);
  });

  it('confirmation et expiration simultanées d’une réservation échue : comptée une seule fois, confirmée', async () => {
    const num = numeroCI();
    const reference = await evaluer(num, 40_000, 'AG_TOTAL_05');
    r.horloge.avancer(TTL + 1);
    const [confirmation, expiration] = await Promise.all([confirmer(reference), plateforme(r.app).post('/aml/v1/reservations/expirer')]);
    expect(confirmation.status).toBe(200);
    expect(expiration.status).toBe(200);
    expect(expiration.body.echecs).toEqual([]);
    expect((await r.prisma.alimenter.findMany({ where: { transactionRef: reference } })).every((a) => a.etat === 'CONFIRMEE')).toBe(true);
    expect((await compteurJour(num.e164)).cumul).toBe(40_000n);
  });

  // BANNIR sur un partenaire réseau : refusé par la base (un partenaire n'est jamais inscrit en liste
  // noire : contrainte regle_bannir_sans_partenaire, test/integration/regles-contraintes.int-spec.ts) et
  // signalé au démarrage ; plus de cas à confirmer ici.

  it('transaction encore invisible à la préparation, transition réussie ensuite : 500, rien n’est confirmé ; le rejeu applique la règle', async () => {
    const num = numeroCI();
    const reference = await evaluer(num, 210_000, 'AG_TOTAL_05');
    // Préparation hors verrou qui ne voit pas la transaction (confirmation envoyée avant la fin de l'évaluation).
    const espion = vi.spyOn(r.app.get(ConfirmationsService) as unknown as { preparer: () => Promise<null> }, 'preparer').mockResolvedValueOnce(null);
    await confirmer(reference).expect(500);
    expect(espion).toHaveBeenCalledTimes(1);
    expect(await r.prisma.transaction.findUniqueOrThrow({ where: { reference } })).toMatchObject({ statutOperationnel: 'EN_ATTENTE' });
    expect((await r.prisma.alimenter.findMany({ where: { transactionRef: reference } })).every((a) => a.etat === 'PROVISOIRE')).toBe(true);
    expect(await r.prisma.evaluer.count({ where: { transactionRef: reference, regleCode: REGLE_CUMUL } })).toBe(0);

    const reprise = await confirmer(reference).expect(200);
    expect(reprise.body.alertes).toEqual([expect.objectContaining({ consequence: 'ALERTE', motif: expect.stringContaining(`[${REGLE_CUMUL}]`) })]);
  });

  it.each(['ECHOUEE', 'ANNULEE'] as const)('%s d’une 3e opération à AG_TOTAL_06 : aucune règle APRÈS, aucune inscription en liste noire', async (statut) => {
    const num = numeroCI();
    await confirmer(await evaluer(num, 10_000, 'AG_TOTAL_06')).expect(200);
    await confirmer(await evaluer(num, 11_000, 'AG_TOTAL_06')).expect(200);
    const troisieme = await evaluer(num, 12_000, 'AG_TOTAL_06');
    const res = await confirmer(troisieme, statut).expect(200);
    expect(res.body).toEqual({ reference: troisieme, statutOperationnel: statut, reservations: 'LIBEREE', alertes: [] });
    expect(await r.prisma.evaluer.count({ where: { transactionRef: troisieme, regleCode: REGLE_NB } })).toBe(0);
    expect(await r.prisma.alerte.count({ where: { regleCode: REGLE_NB } })).toBe(0);
    expect(await r.prisma.listeNoire.count()).toBe(0);
  });

  it('ANNULEE au-delà du plafond confirmé (250 000 / 200 000) : aucune règle APRÈS, réservation libérée', async () => {
    const num = numeroCI();
    const reference = await evaluer(num, 250_000, 'AG_TOTAL_05');
    expect((await compteurJour(num.e164)).cumul).toBe(250_000n);
    const res = await confirmer(reference, 'ANNULEE').expect(200);
    expect(res.body).toEqual({ reference, statutOperationnel: 'ANNULEE', reservations: 'LIBEREE', alertes: [] });
    expect(await r.prisma.evaluer.count({ where: { transactionRef: reference, regleCode: REGLE_CUMUL } })).toBe(0);
    expect(await r.prisma.alerte.count({ where: { transactionRef: reference } })).toBe(0);
    expect((await compteurJour(num.e164)).cumul).toBe(0n);
    expect((await r.prisma.alimenter.findMany({ where: { transactionRef: reference } })).every((a) => a.etat === 'LIBEREE')).toBe(true);
  });

  describe('la réponse de confirmation ne rend que les alertes des règles APRÈS', () => {
    const REGLE_AVANT = 'R_TEST_ALERTER_AVANT';
    beforeEach(async () => {
      await r.prisma.regleAml.create({
        data: {
          code: REGLE_AVANT, famille: 'INTERNE', intitule: 'Retrait de test au-delà de 10 000 F', perimetre: 'PAYIN', moment: 'AVANT',
          montantMax: 10_000n, cible: 'TELEPHONE', consequence: 'ALERTER', statut: 'ACTIF', paysCode: 'CI-TOUCH',
          concerner: { create: [{ serviceCode: 'MTN_CASHOUT' }] },
          viser: { create: [{ agenceCode: 'AG_TOTAL_05' }] },
        },
      });
    });
    afterEach(async () => {
      await remettreAZero(r); // ALERTE et EVALUER référencent la règle de test
      await r.prisma.regleAml.deleteMany({ where: { code: REGLE_AVANT } });
    });

    it('alerte ALERTER de l’évaluation absente de la réponse ; seule l’alerte APRÈS y figure, aussi au rejeu', async () => {
      const num = numeroCI();
      const t1 = await evaluer(num, 150_000, 'AG_TOTAL_05');
      expect(await r.prisma.alerte.count({ where: { transactionRef: t1, regleCode: REGLE_AVANT } })).toBe(1);
      expect((await confirmer(t1).expect(200)).body.alertes).toEqual([]);

      const t2 = await evaluer(num, 60_000, 'AG_TOTAL_05');
      const res = await confirmer(t2).expect(200);
      const apres = await r.prisma.alerte.findFirstOrThrow({ where: { transactionRef: t2, regleCode: REGLE_CUMUL } });
      expect(res.body.alertes).toEqual([{ numero: apres.numero, consequence: 'ALERTE', motif: apres.motif, listeNoire: null }]);
      expect(await r.prisma.alerte.count({ where: { transactionRef: t2 } })).toBe(2); // ALERTER (avant) + APRÈS
      expect((await confirmer(t2).expect(200)).body).toEqual(res.body);
    });
  });

  describe('règle APRÈS créée après l’évaluation (compteur PARTENAIRE absent)', () => {
    const REGLE = 'R_TEST_APRES_PARTENAIRE';
    afterEach(async () => {
      await remettreAZero(r); // EVALUER référence la règle de test
      await r.prisma.regleAml.deleteMany({ where: { code: REGLE } });
    });

    it('contrôle NON_APPLICABLE, aucune alerte, confirmation réussie (jamais de 500)', async () => {
      const num = numeroCI();
      const reference = await evaluer(num, 10_000, 'AG_TOTAL_01'); // aucune règle PARTENAIRE : pas de compteur PARTENAIRE
      await r.prisma.regleAml.create({
        data: {
          code: REGLE, famille: 'INTERNE', intitule: 'Cumul confirmé d’un partenaire (test)', perimetre: 'TOUS', moment: 'APRES', periode: 'JOUR',
          cumulMax: 1n, cible: 'PARTENAIRE', consequence: 'ALERTER', statut: 'ACTIF', paysCode: 'CI-TOUCH',
          concerner: { create: [{ serviceCode: 'MTN_CASHOUT' }] },
        },
      });
      const res = await confirmer(reference).expect(200);
      expect(res.body).toEqual({ reference, statutOperationnel: 'REUSSIE', reservations: 'CONFIRMEE', alertes: [] });
      expect(await r.prisma.evaluer.findUniqueOrThrow({ where: { transactionRef_regleCode: { transactionRef: reference, regleCode: REGLE } } })).toMatchObject({
        resultat: 'NON_APPLICABLE', valeurMesuree: null, seuil: null, taux: null,
      });
    });
  });
});
