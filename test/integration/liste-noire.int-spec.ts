// Liste noire : inscription manuelle par type de cible, doublons (y compris simultanés),
// bannissement automatique concurrent, filtres de consultation (AGENTS.md §9, §12 module 6).
import { conformite, demarrerApp, plateforme, remettreAZero, type Recette } from '../recette/support/app.js';
import { demande, numeroCI } from '../recette/support/donnees.js';
import { inscriptionCouvrante } from '../../src/liste-noire/inscriptions.js';

describe('Liste noire : inscriptions, doublons et consultation', () => {
  let r: Recette;
  beforeAll(async () => {
    r = await demarrerApp();
  });
  beforeEach(() => remettreAZero(r));
  afterAll(() => r.app.close());

  const alice = () => conformite(r.app, 'agent.alice');
  const identite = (nom: string, prenom: string, extra: object = {}) => ({
    typeCible: 'IDENTITE',
    nom,
    prenom,
    dateNaissance: '1990-04-12',
    cause: 'Test intégration',
    ...extra,
  });

  it('deux identités distinctes : 201 et 201 ; la même identité (casse, accents) : 409', async () => {
    const a = await alice().post('/aml/v1/liste-noire', identite('Koné', 'Awa', { lieuNaissance: 'Abidjan' })).expect(201);
    expect(a.body).toMatchObject({ typeCible: 'IDENTITE', nom: 'KONE', prenoms: 'AWA', dateLieuNaissance: '12/04/1990, Abidjan', origine: 'MANUELLE' });
    await alice().post('/aml/v1/liste-noire', identite('Traoré', 'Moussa')).expect(201);
    const doublon = await alice().post('/aml/v1/liste-noire', identite('KONE', 'awa')).expect(409);
    expect(doublon.body.message).toContain(a.body.numero);
  });

  it('identité reconnue par son numéro de pièce : 409 même sous un autre nom', async () => {
    await alice().post('/aml/v1/liste-noire', identite('Koné', 'Awa', { numeroPiece: 'CI-0012345' })).expect(201);
    await alice().post('/aml/v1/liste-noire', identite('Diallo', 'Fatou', { numeroPiece: 'CI-0012345' })).expect(409);
  });

  it('agence : inconnue = 422 ; connue = 201 puis 409', async () => {
    await alice().post('/aml/v1/liste-noire', { typeCible: 'AGENCE', agenceCode: 'AG_INCONNUE', cause: 'x' }).expect(422);
    await alice().post('/aml/v1/liste-noire', { typeCible: 'AGENCE', agenceCode: 'AG_TOTAL_01', cause: 'x' }).expect(201);
    await alice().post('/aml/v1/liste-noire', { typeCible: 'AGENCE', agenceCode: 'AG_TOTAL_01', cause: 'x' }).expect(409);
  });

  it('portée par service (RG 33) : « tous services » couvre tout ; un service ne couvre que lui-même', async () => {
    const telA = numeroCI().e164;
    await alice().post('/aml/v1/liste-noire', { typeCible: 'TELEPHONE', telephone: telA, cause: 'x' }).expect(201);
    await alice().post('/aml/v1/liste-noire', { typeCible: 'TELEPHONE', telephone: telA, cause: 'x', serviceCode: 'MTN_CASHOUT' }).expect(409);

    const telB = numeroCI().e164;
    await alice().post('/aml/v1/liste-noire', { typeCible: 'TELEPHONE', telephone: telB, cause: 'x', serviceCode: 'MTN_CASHOUT' }).expect(201);
    await alice().post('/aml/v1/liste-noire', { typeCible: 'TELEPHONE', telephone: telB, cause: 'x', serviceCode: 'MTN_CASHOUT' }).expect(409);
    await alice().post('/aml/v1/liste-noire', { typeCible: 'TELEPHONE', telephone: telB, cause: 'x', serviceCode: 'WAVE_PAIEMENT' }).expect(201);
    await alice().post('/aml/v1/liste-noire', { typeCible: 'TELEPHONE', telephone: telB, cause: 'x' }).expect(201);
  });

  it('auteur de l’inscription manuelle tracé dans la description', async () => {
    const res = await alice()
      .post('/aml/v1/liste-noire', { typeCible: 'TELEPHONE', telephone: numeroCI().e164, cause: 'x', description: 'signalement partenaire' })
      .expect(201);
    expect(res.body.description).toBe('Inscription manuelle par agent.alice — signalement partenaire');
  });

  it('après une levée complète, la cible peut être réinscrite', async () => {
    const tel = numeroCI().e164;
    const ins = await alice().post('/aml/v1/liste-noire', { typeCible: 'TELEPHONE', telephone: tel, cause: 'x' }).expect(201);
    await alice().post(`/aml/v1/liste-noire/${ins.body.numero}/levee/demande`).expect(200);
    await conformite(r.app, 'agent.bob').post(`/aml/v1/liste-noire/${ins.body.numero}/levee/validation`).expect(200);
    await alice().post('/aml/v1/liste-noire', { typeCible: 'TELEPHONE', telephone: tel, cause: 'récidive' }).expect(201);
  });

  it('levée demandée : bloque encore une inscription manuelle (409), mais n’est pas reprise par un bannissement automatique', async () => {
    const tel = numeroCI().e164;
    const ins = await alice().post('/aml/v1/liste-noire', { typeCible: 'TELEPHONE', telephone: tel, cause: 'x' }).expect(201);
    await alice().post(`/aml/v1/liste-noire/${ins.body.numero}/levee/demande`).expect(200);
    await alice().post('/aml/v1/liste-noire', { typeCible: 'TELEPHONE', telephone: tel, cause: 'x' }).expect(409);
    const cible = { typeCible: 'TELEPHONE' as const, telephone: tel };
    await r.prisma.enTransaction(async (tx) => {
      expect((await inscriptionCouvrante(tx, cible, null))?.numero).toBe(ins.body.numero);
      expect(await inscriptionCouvrante(tx, cible, null, ['ACTIVE'])).toBeNull();
    });
  });

  it('8 inscriptions simultanées du même numéro : une seule ligne (201), les autres 409', async () => {
    const tel = numeroCI().e164;
    const reponses = await Promise.all(
      Array.from({ length: 8 }, () => alice().post('/aml/v1/liste-noire', { typeCible: 'TELEPHONE', telephone: tel, cause: 'x' })),
    );
    expect(reponses.map((x) => x.status).sort()).toEqual([201, 409, 409, 409, 409, 409, 409, 409]);
    expect(await r.prisma.listeNoire.count({ where: { telephone: tel } })).toBe(1);
  });

  it('bannissements simultanés d’une même identité par deux numéros : une seule inscription IDENTITE', async () => {
    const identiteDeclaree = { nom: 'Bamba', prenom: 'Issa', dateNaissance: '1985-01-20' };
    const reponses = await Promise.all(
      [numeroCI(), numeroCI()].map((n) =>
        plateforme(r.app).post(
          '/aml/v1/evaluations',
          demande({ serviceCode: 'MTN_CASHOUT', montant: 2_500_000, numeroOrigine: n.national, identiteDeclaree }, r.horloge.maintenant()),
        ),
      ),
    );
    expect(reponses.map((x) => [x.status, x.body.verdict])).toEqual([
      [200, 'BLOQUEE'],
      [200, 'BLOQUEE'],
    ]);
    expect(await r.prisma.listeNoire.count({ where: { typeCible: 'IDENTITE', nom: 'BAMBA', prenoms: 'ISSA' } })).toBe(1);
  });

  it('GET /liste-noire : filtres statut et type ; sans x-utilisateur = 400', async () => {
    const tel = numeroCI().e164;
    const ins = await alice().post('/aml/v1/liste-noire', { typeCible: 'TELEPHONE', telephone: tel, cause: 'x' }).expect(201);
    await alice().post('/aml/v1/liste-noire', identite('Koné', 'Awa')).expect(201);
    await alice().post(`/aml/v1/liste-noire/${ins.body.numero}/levee/demande`).expect(200);

    const parType = await alice().get('/aml/v1/liste-noire?typeCible=IDENTITE').expect(200);
    expect(parType.body.map((l: { typeCible: string }) => l.typeCible)).toEqual(['IDENTITE']);
    const parStatut = await alice().get('/aml/v1/liste-noire?statut=LEVEE_DEMANDEE').expect(200);
    expect(parStatut.body.map((l: { numero: string }) => l.numero)).toEqual([ins.body.numero]);
    await alice().get('/aml/v1/liste-noire?statut=INCONNU').expect(400);
    await plateforme(r.app).get('/aml/v1/liste-noire').expect(400);
  });
});
