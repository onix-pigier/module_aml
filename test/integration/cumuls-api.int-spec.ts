// Module 3 — GET /aml/v1/accumulations/cumuls et POST /aml/v1/reservations/expirer (routes réelles).
import { AccumulationsService } from '../../src/accumulations/accumulations.service.js';
import { clesCompteurs } from '../../src/accumulations/compteurs.js';
import { conformite, DEBUT_RECETTE, demarrerApp, plateforme, remettreAZero, type Recette } from '../recette/support/app.js';
import { numeroCI } from '../recette/support/donnees.js';
import { creerTransaction, typeDe } from './support.js';

describe('API de cumuls (module 3)', () => {
  let r: Recette;
  let svc: AccumulationsService;
  const num = numeroCI();
  const url = (valeur: string, type = 'TELEPHONE', pays = 'CI-TOUCH') =>
    `/aml/v1/accumulations/cumuls?paysCode=${pays}&typeCible=${type}&valeurCible=${encodeURIComponent(valeur)}`;

  async function reserver(reference: string, serviceCode: string, montant: bigint, agence?: string) {
    await r.prisma.enTransaction(async (tx) => {
      const cibles = [{ typeCible: 'TELEPHONE' as const, valeurCible: num.e164 }, ...(agence ? [{ typeCible: 'AGENCE' as const, valeurCible: agence }] : [])];
      const compteurs = await svc.verrouiller(tx, clesCompteurs('CI-TOUCH', typeDe(serviceCode), cibles, r.horloge.maintenant()));
      await creerTransaction(tx, reference, { montant, numeroOrigine: num.e164, serviceCode, dateEvaluation: r.horloge.maintenant() });
      await svc.reserver(tx, reference, compteurs, montant, typeDe(serviceCode));
    });
  }

  beforeAll(async () => {
    r = await demarrerApp();
    svc = r.app.get(AccumulationsService);
    await remettreAZero(r);
    await reserver('API-1', 'MTN_CASHOUT', 120_000n, 'AG_TOTAL_03');
    await reserver('API-2', 'WAVE_PAIEMENT', 100_000n);
    await reserver('API-3', 'MTN_CASHIN', 30_000n); // PAYOUT : compté dans TOUS, solde négatif
  });
  afterAll(() => r.app.close());

  it('téléphone : 4 périodes × 3 périmètres et cumul / maximum / reste / taux par règle', async () => {
    const res = await conformite(r.app, 'resp.surveillance').get(url(num.national)).expect(200);

    expect(res.body).toMatchObject({ pays: 'CI-TOUCH', devise: 'XOF', cible: `TELEPHONE ${num.e164}` });
    expect(res.body.periodes).toHaveLength(12);
    for (const [periode, tranche] of [['HEURE', '2026113010'], ['JOUR', '20261130'], ['SEMAINE', '2026-W49'], ['MOIS', '202611']]) {
      expect(res.body.periodes).toContainEqual({ periode, tranche, perimetre: 'TOUS', nbTransactions: 3, montantCumule: 250_000 });
      expect(res.body.periodes).toContainEqual({ periode, tranche, perimetre: 'PAYIN', nbTransactions: 2, montantCumule: 220_000 });
      expect(res.body.periodes).toContainEqual({ periode, tranche, perimetre: 'PAYOUT', nbTransactions: 1, montantCumule: 30_000 });
    }
    // Seule règle AVANT de cumul ou de nombre visant un téléphone en CI : R_CUMUL_JOUR_NUMERO (TOUS, JOUR) ;
    // les règles APRÈS sont exclues (test suivant).
    expect(res.body.regles).toEqual([
      { regle: 'R_CUMUL_JOUR_NUMERO', periode: 'JOUR', mesure: 'CUMUL', cumul: 250_000, maximum: 500_000, reste: 250_000, taux: 50 },
    ]);
    const solde = await r.prisma.accumulation.findFirstOrThrow({ where: { valeurCible: num.e164, perimetre: 'TOUS', periode: 'JOUR' } });
    expect(solde.solde).toBe(190_000n); // 120 000 + 100 000 − 30 000
  });

  it('règles APRÈS exclues : leur plafond porte sur la part confirmée, pas sur le cumul affiché (provisoire compris)', async () => {
    const apres = await r.prisma.regleAml.findMany({
      where: { paysCode: 'CI-TOUCH', statut: 'ACTIF', moment: 'APRES', cible: 'TELEPHONE' },
      orderBy: { code: 'asc' },
      select: { code: true, cumulMax: true, nbMax: true },
    });
    // Le seed en a deux, avec un plafond de cumul ou de nombre par période : elles seraient candidates sans le filtre.
    expect(apres).toEqual([
      { code: 'R_CUMUL_CONFIRME_DEMO', cumulMax: 200_000n, nbMax: null },
      { code: 'R_NB_CONFIRME_DEMO', cumulMax: null, nbMax: 2 },
    ]);
    const res = await conformite(r.app, 'resp.surveillance').get(url(num.national)).expect(200);
    expect(res.body.regles.map((x: { regle: string }) => x.regle)).toEqual(['R_CUMUL_JOUR_NUMERO']);
  });

  it('agence visée par R_NB_AGENCE_HEURE (VISER) : la règle de nombre apparaît', async () => {
    const res = await conformite(r.app, 'resp.surveillance').get(url('AG_TOTAL_03', 'AGENCE')).expect(200);
    expect(res.body.regles).toEqual([{ regle: 'R_NB_AGENCE_HEURE', periode: 'HEURE', mesure: 'NOMBRE', cumul: 1, maximum: 5, reste: 4, taux: 20 }]);
  });

  it('agence non visée : R_NB_AGENCE_HEURE n’apparaît pas', async () => {
    const res = await conformite(r.app, 'resp.surveillance').get(url('AG_TOTAL_01', 'AGENCE')).expect(200);
    expect(res.body.regles).toEqual([]);
    expect(res.body.periodes.every((p: { nbTransactions: number }) => p.nbTransactions === 0)).toBe(true);
  });

  it('numéro sans activité : 200 avec des cumuls à zéro', async () => {
    const res = await conformite(r.app, 'resp.surveillance').get(url(numeroCI().national)).expect(200);
    expect(res.body.regles).toEqual([{ regle: 'R_CUMUL_JOUR_NUMERO', periode: 'JOUR', mesure: 'CUMUL', cumul: 0, maximum: 500_000, reste: 500_000, taux: 0 }]);
  });

  it('nature du plafond (champ mesure) : un nombre ≥ 1 000 reste NOMBRE, un cumul < 1 000 reste CUMUL', async () => {
    // Règles temporaires : l'ancienne déduction de /admin (« maximum < 1 000 = nombre ») se trompait sur les deux.
    const codes = ['R_TEST_NB_GRAND', 'R_TEST_CUMUL_PETIT'];
    const base = { famille: 'INTERNE', perimetre: 'TOUS', moment: 'AVANT', periode: 'JOUR', cible: 'TELEPHONE', consequence: 'BLOQUER', statut: 'ACTIF', paysCode: 'CI-TOUCH' } as const;
    try {
      await r.prisma.regleAml.create({ data: { ...base, code: codes[0]!, intitule: 'Nombre de test', nbMax: 1_500, concerner: { create: [{ serviceCode: 'MTN_CASHOUT' }] } } });
      await r.prisma.regleAml.create({ data: { ...base, code: codes[1]!, intitule: 'Cumul de test', cumulMax: 800n, concerner: { create: [{ serviceCode: 'MTN_CASHOUT' }] } } });
      const res = await conformite(r.app, 'resp.surveillance').get(url(numeroCI().national)).expect(200);
      expect(res.body.regles).toContainEqual({ regle: 'R_TEST_NB_GRAND', periode: 'JOUR', mesure: 'NOMBRE', cumul: 0, maximum: 1_500, reste: 1_500, taux: 0 });
      expect(res.body.regles).toContainEqual({ regle: 'R_TEST_CUMUL_PETIT', periode: 'JOUR', mesure: 'CUMUL', cumul: 0, maximum: 800, reste: 800, taux: 0 });
    } finally {
      await r.prisma.regleAml.deleteMany({ where: { code: { in: codes } } });
    }
  });

  it('la consultation ne crée aucun compteur', async () => {
    const avant = await r.prisma.accumulation.count();
    await conformite(r.app, 'resp.surveillance').get(url(numeroCI().national)).expect(200);
    expect(await r.prisma.accumulation.count()).toBe(avant);
  });

  it.each([
    ['sans x-utilisateur', () => plateforme(r.app).get(url(num.national)), 400],
    ['typeCible inconnu', () => conformite(r.app, 'u').get(url(num.national, 'CLIENT')), 400],
    ['valeurCible absente', () => conformite(r.app, 'u').get('/aml/v1/accumulations/cumuls?paysCode=CI-TOUCH&typeCible=TELEPHONE'), 400],
    ['paysCode absent', () => conformite(r.app, 'u').get('/aml/v1/accumulations/cumuls?typeCible=TELEPHONE&valeurCible=0505998877'), 400],
    ['paysCode hors format (ancien code CI)', () => conformite(r.app, 'u').get(url(num.national, 'TELEPHONE', 'CI')), 422],
    ['pays inconnu', () => conformite(r.app, 'u').get(url(num.national, 'TELEPHONE', 'ZZ-TOUCH')), 422],
    ['numéro invalide', () => conformite(r.app, 'u').get(url('12345')), 422],
    ['agence inconnue', () => conformite(r.app, 'u').get(url('AG_INCONNUE', 'AGENCE')), 422],
  ])('%s → %i', async (_cas, appel, code) => {
    await appel().expect(code);
  });

  it('POST /reservations/expirer : libère les réservations expirées (horloge du module)', async () => {
    await plateforme(r.app).post('/aml/v1/reservations/expirer').expect(200, { liberees: 0, references: [], echecs: [] });
    r.horloge.avancer(901);
    const res = await plateforme(r.app).post('/aml/v1/reservations/expirer').expect(200);
    expect(res.body).toEqual({ liberees: 3, references: ['API-1', 'API-2', 'API-3'], echecs: [] });
    const c = await r.prisma.accumulation.findFirstOrThrow({ where: { valeurCible: num.e164, perimetre: 'TOUS', periode: 'JOUR' } });
    expect(c).toMatchObject({ nbTransactions: 0, cumul: 0n, solde: 0n });
    r.horloge.regler(DEBUT_RECETTE);
  });
});
