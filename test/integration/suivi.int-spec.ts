// Suivi du service conformité : filtres des alertes et des transactions signalées ; série de
// montants identiques sans les transactions bloquées (AGENTS.md §12, arbitrage du 30/11/2026).
import { conformite, controle, demarrerApp, plateforme, remettreAZero, type Recette } from '../recette/support/app.js';
import { demande, numeroCI, numeroGN } from '../recette/support/donnees.js';

describe('Suivi : alertes, transactions signalées, série', () => {
  let r: Recette;
  beforeAll(async () => {
    r = await demarrerApp();
  });
  beforeEach(() => remettreAZero(r));
  afterAll(() => r.app.close());

  const alice = () => conformite(r.app, 'agent.alice');
  const evaluer = (champs: Parameters<typeof demande>[0]) => {
    r.horloge.avancer(1);
    return plateforme(r.app).post('/aml/v1/evaluations', demande(champs, r.horloge.maintenant())).expect(200);
  };

  it('GET /alertes : filtres statut et agence (IMPLIQUER), plus récentes d’abord ; agence inconnue = 422', async () => {
    // Alerte 1 : PAYOUT au-dessus du maximum, depuis AG_TOTAL_02.
    const avecAgence = await evaluer({ serviceCode: 'MTN_CASHIN', montant: 400_000, numeroDestination: numeroCI().national, agenceOrigine: 'AG_TOTAL_02' });
    // Alerte 2 : même règle, sans agence, une seconde plus tard.
    const sansAgence = await evaluer({ serviceCode: 'MTN_CASHIN', montant: 400_000, numeroDestination: numeroCI().national });
    const [a1, a2] = [avecAgence.body.alertes[0].numero, sansAgence.body.alertes[0].numero];
    await r.prisma.alerte.update({ where: { numero: a1 }, data: { statutTraitement: 'EN_COURS' } });

    const toutes = await alice().get('/aml/v1/alertes').expect(200);
    expect(toutes.body.map((a: { numero: string }) => a.numero)).toEqual([a2, a1]);
    const nouvelles = await alice().get('/aml/v1/alertes?statut=NOUVELLE').expect(200);
    expect(nouvelles.body.map((a: { numero: string }) => a.numero)).toEqual([a2]);
    const parAgence = await alice().get('/aml/v1/alertes?agence=AG_TOTAL_02').expect(200);
    expect(parAgence.body).toEqual([expect.objectContaining({ numero: a1, statut: 'EN_COURS', regle: 'R_PAYOUT_MAX', transaction: avecAgence.body.reference })]);
    await alice().get('/aml/v1/alertes?agence=AG_INCONNUE').expect(422);
    await alice().get('/aml/v1/alertes?statut=INCONNU').expect(400);
    await plateforme(r.app).get('/aml/v1/alertes').expect(400);
  });

  it('GET /transactions-signalees : autorisées et signalées seulement, filtre pays', async () => {
    const signaleeCI = await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 450_000, numeroOrigine: numeroCI().national });
    expect(signaleeCI.body).toMatchObject({ verdict: 'AUTORISEE', signalee: true });
    const signaleeGN = await evaluer({ serviceCode: 'MTN_CASHOUT', paysCode: 'GN', montant: 4_500_000, numeroOrigine: numeroGN().national });
    expect(signaleeGN.body).toMatchObject({ verdict: 'AUTORISEE', signalee: true });
    await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 10_000, numeroOrigine: numeroCI().national }); // autorisée, non signalée
    await evaluer({ serviceCode: 'MTN_CASHIN', montant: 400_000, numeroDestination: numeroCI().national }); // bloquée

    const toutes = await alice().get('/aml/v1/transactions-signalees').expect(200);
    expect(toutes.body.map((t: { reference: string }) => t.reference)).toEqual([signaleeGN.body.reference, signaleeCI.body.reference]);
    const gn = await alice().get('/aml/v1/transactions-signalees?paysCode=GN').expect(200);
    expect(gn.body).toEqual([expect.objectContaining({ reference: signaleeGN.body.reference, pays: 'GN', montant: 4_500_000, score: 90 })]);
    await alice().get('/aml/v1/transactions-signalees?paysCode=CITCH').expect(422); // pays inconnu : réseau non traduit
  });

  it('données de la transaction (vocabulaire du back-office) et filtres date, état, pays, agence, service, partenaire, destinataire', async () => {
    const jour = r.horloge.maintenant().toISOString().slice(0, 10);
    const dest = numeroCI();
    // Bloquée (PAYOUT au-dessus du maximum), destinataire et agence d'origine : une alerte R_PAYOUT_MAX.
    const bloquee = await evaluer({ serviceCode: 'MTN_CASHIN', montant: 400_000, numeroDestination: dest.national, agenceOrigine: 'AG_TOTAL_02' });
    // Signalée en CI depuis AG_TOTAL_01, puis exécutée (REUSSIE) ; signalée en GN, sans agence, restée EN_ATTENTE.
    const client = numeroCI();
    const ci = await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 450_000, numeroOrigine: client.national, agenceOrigine: 'AG_TOTAL_01' });
    await plateforme(r.app).post(`/aml/v1/evaluations/${ci.body.reference}/confirm`, { statut: 'REUSSIE' }).expect(200);
    const gn = await evaluer({ serviceCode: 'MTN_CASHOUT', paysCode: 'GN', montant: 4_500_000, numeroOrigine: numeroGN().national });
    expect([ci.body.signalee, gn.body.signalee]).toEqual([true, true]);

    const ag2 = await r.prisma.agence.findUniqueOrThrow({ where: { code: 'AG_TOTAL_02' }, include: { partenaire: true } });
    const service = await r.prisma.service.findUniqueOrThrow({ where: { code: 'MTN_CASHIN' } });
    const alertes = await alice().get(`/aml/v1/alertes?destinataire=${dest.national}&paysCode=CI`).expect(200);
    expect(alertes.body).toEqual([
      expect.objectContaining({
        regle: 'R_PAYOUT_MAX', transaction: bloquee.body.reference, pays: 'CI', libellePays: "Côte d'Ivoire", service: 'MTN_CASHIN',
        libelleService: service.libelle, montant: 400_000, numeroOrigine: null, numeroDestination: dest.e164, agence: 'AG_TOTAL_02',
        nomAgence: ag2.libelle, partenaire: ag2.partenaireCode, libellePartenaire: ag2.partenaire.raisonSociale,
        statutOperationnel: 'EN_ATTENTE', verdict: 'BLOQUEE', score: bloquee.body.score,
      }),
    ]);

    const refs = async (requete: string) =>
      (await alice().get(`/aml/v1/transactions-signalees${requete}`).expect(200)).body.map((t: { reference: string }) => t.reference);
    const [rci, rgn] = [ci.body.reference, gn.body.reference];
    expect(await refs(`?dateDebut=${jour}&dateFin=${jour}`)).toEqual([rgn, rci]);
    expect(await refs('?dateDebut=2026-12-31')).toEqual([]);
    expect(await refs('?etat=REUSSIE')).toEqual([rci]);
    expect(await refs('?etat=EN_ATTENTE')).toEqual([rgn]);
    expect(await refs('?serviceCode=MTN_CASHOUT')).toEqual([rgn, rci]);
    expect(await refs('?agence=AG_TOTAL_01')).toEqual([rci]);
    expect(await refs('?partenaireCode=PART_TOTAL')).toEqual([rci]);
    // Destinataire : numéro de destination, sinon d'origine (retrait CI sans destinataire).
    expect(await refs(`?destinataire=${encodeURIComponent(client.e164)}`)).toEqual([rci]);
    const [ligneGn] = (await alice().get('/aml/v1/transactions-signalees?paysCode=GN').expect(200)).body;
    expect(ligneGn).toMatchObject({ reference: rgn, agence: null, nomAgence: null, partenaire: null, libellePartenaire: null, verdict: 'AUTORISEE' });

    await alice().get(`/aml/v1/alertes?destinataire=${dest.national}`).expect(422); // numéro national sans pays
    await alice().get('/aml/v1/transactions-signalees?serviceCode=INCONNU').expect(422);
    await alice().get('/aml/v1/transactions-signalees?partenaireCode=INCONNU').expect(422);
    await alice().get('/aml/v1/transactions-signalees?agence=AG_INCONNUE').expect(422);
    await alice().get('/aml/v1/transactions-signalees?dateDebut=2026-12-07&dateFin=2026-12-06').expect(400);
    await alice().get('/aml/v1/transactions-signalees?dateDebut=2026-02-30').expect(400);
    await alice().get('/aml/v1/alertes?etat=INCONNU').expect(400);
  });

  it('GET /services et /partenaires : référentiel actif « code, libellé » des filtres', async () => {
    const services = await r.prisma.service.findMany({ where: { statut: 'ACTIF' }, orderBy: { code: 'asc' } });
    const res = await plateforme(r.app).get('/aml/v1/services').expect(200);
    expect(res.body).toEqual(services.map((s) => ({ code: s.code, libelle: s.libelle, type: s.type })));
    const partenaires = await r.prisma.partenaireReseau.findMany({ where: { statut: 'ACTIF' }, orderBy: { code: 'asc' } });
    expect((await plateforme(r.app).get('/aml/v1/partenaires').expect(200)).body).toEqual(partenaires.map((p) => ({ code: p.code, libelle: p.raisonSociale })));
  });

  it('série : les transactions bloquées ne comptent pas (seules les réservations en cours comptent)', async () => {
    // Trois retraits de 10 000 F à AG_TOTAL_01 par un numéro en liste noire : bloqués au niveau 2.
    const liste = numeroCI();
    await alice().post('/aml/v1/liste-noire', { typeCible: 'TELEPHONE', telephone: liste.e164, cause: 'test série' }).expect(201);
    for (let i = 0; i < 3; i++) {
      const res = await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 10_000, numeroOrigine: liste.national, agenceOrigine: 'AG_TOTAL_01' });
      expect(res.body.verdict).toBe('BLOQUEE');
      r.horloge.avancer(10);
    }
    // Retrait autorisé du même montant dans la même agence : la série vaut 1, pas 4.
    const res = await evaluer({ serviceCode: 'MTN_CASHOUT', montant: 10_000, numeroOrigine: numeroCI().national, agenceOrigine: 'AG_TOTAL_01' });
    expect(res.body.verdict).toBe('AUTORISEE');
    expect(controle(res.body, 'R_SERIE_AGENCE')).toMatchObject({ resultat: 'CONFORME', valeurMesuree: 1, seuil: 5, taux: 20 });
  });
});
