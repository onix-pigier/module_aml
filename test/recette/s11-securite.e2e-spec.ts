// Scénario 11 : sécurité (sans clé, nature incohérente) → 401 et 422.
// Complété par les autres rejets du contrat de requête (parcours P3 : rien n'est enregistré).
import request from 'supertest';
import { demarrerApp, plateforme, remettreAZero, type Recette } from './support/app.js';
import { demande, numeroCI, type DemandeEvaluation } from './support/donnees.js';

describe('Scénario 11 — Sécurité (sans clé, nature incohérente)', () => {
  let r: Recette;
  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  afterEach(async () => {
    // P3 : une demande rejetée n'enregistre rien.
    expect(await r.prisma.transaction.count()).toBe(0);
    expect(await r.prisma.accumulation.count()).toBe(0);
  });

  const valide = (champs: Partial<DemandeEvaluation> = {}) =>
    demande({ serviceCode: 'MTN_CASHOUT', montant: 10_000, numeroOrigine: numeroCI().national, ...champs }, r.horloge.maintenant());

  it('401 sans clé d’API', async () => {
    await request(r.app.getHttpServer()).post('/aml/v1/evaluations').send(valide()).expect(401);
  });

  it('401 avec une clé inconnue', async () => {
    await request(r.app.getHttpServer())
      .post('/aml/v1/evaluations')
      .set('x-api-key', 'cle-inconnue-0123456789')
      .send(valide())
      .expect(401);
  });

  it('422 si la nature est incohérente avec le service (CASHIN sur MTN_CASHOUT)', async () => {
    await plateforme(r.app).post('/aml/v1/evaluations', valide({ natureOperation: 'CASHIN' })).expect(422);
  });

  it('422 si PAIEMENT_MARCHAND sur un service PAYOUT', async () => {
    await plateforme(r.app)
      .post('/aml/v1/evaluations', valide({ serviceCode: 'MTN_CASHIN', natureOperation: 'PAIEMENT_MARCHAND' }))
      .expect(422);
  });

  describe('autres rejets du contrat de requête', () => {
    it.each<[string, Partial<DemandeEvaluation>]>([
      ['ni numéro ni agence', { numeroOrigine: undefined }],
      ['agence inconnue', { agenceOrigine: 'AG_INCONNUE' }],
      ['agence inactive', { agenceOrigine: 'AG_TOTAL_99' }],
      ['partenaire qui ne correspond pas à l’agence (APPARTENIR)', { agenceOrigine: 'AG_TOTAL_01', partenaireCode: 'PART_B2B_01' }],
      ['partenaire inconnu', { partenaireCode: 'PART_INCONNU' }],
      ['service inconnu', { serviceCode: 'SERVICE_INCONNU', natureOperation: 'CASHOUT' }],
      ['pays inconnu', { paysCode: 'ZZ-TOUCH' }],
      ['numéro de téléphone invalide', { numeroOrigine: '12345' }],
    ])('422 : %s', async (_cas, champs) => {
      await plateforme(r.app).post('/aml/v1/evaluations', valide(champs)).expect(422);
    });

    it.each(['CI', 'ci-touch', 'CIV-TOUCH', 'CI-TOUCH ', 'CI_TOUCH', ''])('422 : code pays hors format « %s » (^[A-Z]{2}-TOUCH$)', async (paysCode) => {
      const res = await plateforme(r.app).post('/aml/v1/evaluations', valide({ paysCode })).expect(422);
      expect(res.body.message).toMatch(/-TOUCH/);
    });

    it('le partenaire fourni et cohérent avec l’agence est accepté (contrôle de non-régression du 422)', async () => {
      // Seul test de ce bloc qui enregistre : on vérifie puis on remet à zéro pour le afterEach.
      await plateforme(r.app)
        .post('/aml/v1/evaluations', valide({ agenceOrigine: 'AG_TOTAL_01', partenaireCode: 'PART_TOTAL' }))
        .expect(200);
      await remettreAZero(r);
    });

    it.each<[string, Record<string, unknown>]>([
      ['montant non numérique', { montant: 'abc' }],
      ['montant décimal (pas de subdivision en XOF)', { montant: 10_000.5 }],
      ['montant négatif', { montant: -10 }],
      ['montant nul', { montant: 0 }],
      ['date invalide', { dateHeure: 'hier' }],
      ['nature inconnue', { natureOperation: 'VIREMENT' }],
      ['identité déclarée sans date de naissance', { identiteDeclaree: { nom: 'Koné', prenom: 'Awa' } }],
    ])('400 : %s', async (_cas, champs) => {
      await plateforme(r.app).post('/aml/v1/evaluations', { ...valide(), ...champs }).expect(400);
    });

    it.each(['reference', 'cleIdempotence', 'serviceCode', 'paysCode', 'natureOperation', 'montant', 'dateHeure'])(
      '400 : champ obligatoire %s absent',
      async (champ) => {
        const corps: Record<string, unknown> = { ...valide() };
        delete corps[champ];
        await plateforme(r.app).post('/aml/v1/evaluations', corps).expect(400);
      },
    );
  });
});
