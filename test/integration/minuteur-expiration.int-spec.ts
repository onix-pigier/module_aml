// Minuteur d'expiration (EXPIRATION_INTERVALLE_SECONDES) : le module libère lui-même les réservations
// expirées, sans appel à POST /aml/v1/reservations/expirer. La recette désactive le minuteur (0) et
// pilote l'horloge : le test déclenche un passage du minuteur réellement câblé dans l'application.
import { MinuteurExpiration } from '../../src/accumulations/expiration.minuteur.js';
import { demarrerApp, plateforme, remettreAZero, type Recette } from '../recette/support/app.js';
import { demande, numeroCI } from '../recette/support/donnees.js';

describe('Minuteur d’expiration des réservations', () => {
  let r: Recette;
  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  it('un passage libère une réservation échue sans appel à la route, une seule fois ; une réservation récente reste', async () => {
    const num = numeroCI();
    const compteurJour = () =>
      r.prisma.accumulation.findFirstOrThrow({ where: { typeCible: 'TELEPHONE', valeurCible: num.e164, perimetre: 'TOUS', periode: 'JOUR' } });
    const evaluer = async (montant: number) => {
      r.horloge.avancer(15); // R_DELAI_NUMERO
      const res = await plateforme(r.app)
        .post('/aml/v1/evaluations', demande({ serviceCode: 'MTN_CASHOUT', montant, numeroOrigine: num.national }, r.horloge.maintenant()))
        .expect(200);
      expect(res.body.verdict).toBe('AUTORISEE');
      return res.body.reference as string;
    };
    const etats = async (reference: string) => [...new Set((await r.prisma.alimenter.findMany({ where: { transactionRef: reference } })).map((a) => a.etat))];

    const ancienne = await evaluer(10_000);
    r.horloge.avancer(890);
    const recente = await evaluer(20_000); // évaluée 905 s après l'ancienne
    expect((await compteurJour()).cumul).toBe(30_000n);

    const minuteur = r.app.get(MinuteurExpiration);
    await minuteur.passage();
    expect(await etats(ancienne)).toEqual(['LIBEREE']);
    expect(await etats(recente)).toEqual(['PROVISOIRE']);
    expect((await compteurJour()).cumul).toBe(20_000n);

    await minuteur.passage(); // deuxième passage : rien à libérer, aucun double décompte
    expect((await compteurJour()).cumul).toBe(20_000n);
  });
});
