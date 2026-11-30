// Scénario 10 : levée de liste noire en double validation → refus au demandeur, levée par un second validateur.
// Contrat des routes de liste noire : [proposé] (AGENTS.md §12).
import { conformite, demarrerApp, motif, plateforme, remettreAZero, type Recette } from './support/app.js';
import { demande, numeroCI } from './support/donnees.js';

describe('Scénario 10 — Levée de liste noire en double validation', () => {
  let r: Recette;
  const num = numeroCI();
  let numero: string;

  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  const transaction = () =>
    demande({ serviceCode: 'WAVE_PAIEMENT', montant: 5_000, numeroOrigine: num.national }, r.horloge.maintenant());

  it('inscription manuelle d’un numéro : la partie est ensuite bloquée', async () => {
    const res = await conformite(r.app, 'agent.alice')
      .post('/aml/v1/liste-noire', { typeCible: 'TELEPHONE', telephone: num.e164, cause: 'Recette — scénario 10' })
      .expect(201);
    expect(res.body).toMatchObject({ typeCible: 'TELEPHONE', telephone: num.e164, origine: 'MANUELLE', statut: 'ACTIVE' });
    numero = res.body.numero;

    const ev = await plateforme(r.app).post('/aml/v1/evaluations', transaction()).expect(200);
    expect(ev.body).toMatchObject({ verdict: 'BLOQUEE', score: 100, niveau: 'DEPASSE' });
    expect(motif(ev.body, 'R_LISTE_NOIRE_CI')).toBeDefined();
  });

  it('les routes du service conformité exigent le nom de l’utilisateur', async () => {
    await plateforme(r.app).post(`/aml/v1/liste-noire/${numero}/levee/demande`).expect(400);
  });

  it('validation sans demande préalable : 409', async () => {
    await conformite(r.app, 'agent.bob').post(`/aml/v1/liste-noire/${numero}/levee/validation`).expect(409);
  });

  it('étape 1 : demande de levée par agent.alice', async () => {
    const res = await conformite(r.app, 'agent.alice').post(`/aml/v1/liste-noire/${numero}/levee/demande`).expect(200);
    expect(res.body).toMatchObject({ numero, statut: 'LEVEE_DEMANDEE', validationLevee: 'agent.alice' });
  });

  it('étape 2 par le demandeur lui-même : refusée (422), l’inscription reste en attente', async () => {
    await conformite(r.app, 'agent.alice').post(`/aml/v1/liste-noire/${numero}/levee/validation`).expect(422);
    const ln = await r.prisma.listeNoire.findUniqueOrThrow({ where: { numero } });
    expect(ln.statut).toBe('LEVEE_DEMANDEE');
  });

  it('étape 2 par un second validateur : inscription levée, auteurs tracés', async () => {
    const res = await conformite(r.app, 'agent.bob').post(`/aml/v1/liste-noire/${numero}/levee/validation`).expect(200);
    expect(res.body).toMatchObject({ numero, statut: 'LEVEE', validationLevee: 'agent.alice / agent.bob' });
  });

  it('après la levée, le numéro peut de nouveau transiger', async () => {
    r.horloge.avancer(60);
    const ev = await plateforme(r.app).post('/aml/v1/evaluations', transaction()).expect(200);
    expect(ev.body.verdict).toBe('AUTORISEE');
  });

  it('une levée déjà faite ne peut pas être revalidée : 409', async () => {
    await conformite(r.app, 'agent.carol').post(`/aml/v1/liste-noire/${numero}/levee/validation`).expect(409);
  });
});
