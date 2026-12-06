import { normaliserTelephone } from '../../src/common/telephone.js';
import { DEBUT_RECETTE, demarrerApp, plateforme, remettreAZero, type Recette } from './support/app.js';
import { numeroCI, numeroGN } from './support/donnees.js';

describe('Support de recette', () => {
  let r: Recette;

  beforeAll(async () => {
    r = await demarrerApp();
  });
  afterAll(async () => {
    await r.app.close();
  });

  it('le seed est chargé : 13 règles, 5 services, 8 agences', async () => {
    expect(await r.prisma.regleAml.count()).toBe(13);
    expect(await r.prisma.service.count()).toBe(5);
    expect(await r.prisma.agence.count()).toBe(8);
  });

  it('remet à zéro les données transactionnelles, conserve le référentiel et recale l’horloge', async () => {
    await r.prisma.accumulation.create({
      data: { typeCible: 'TELEPHONE', valeurCible: '+2250700000000', perimetre: 'TOUS', periode: 'JOUR', tranche: '20261130', paysCode: 'CI-TOUCH' },
    });
    r.horloge.avancer(3600);
    await remettreAZero(r);
    expect(await r.prisma.accumulation.count()).toBe(0);
    expect(await r.prisma.regleAml.count()).toBe(13);
    expect(r.horloge.maintenant()).toEqual(DEBUT_RECETTE);
  });

  it('les numéros générés sont valides et déjà au format E.164 attendu', () => {
    for (let i = 0; i < 30; i++) {
      const ci = numeroCI();
      expect(normaliserTelephone(ci.national, 'CI-TOUCH')).toBe(ci.e164);
      const gn = numeroGN();
      expect(normaliserTelephone(gn.national, 'GN-TOUCH')).toBe(gn.e164);
    }
  });

  it('le client pose la clé d’API', async () => {
    await plateforme(r.app).get('/aml/v1/pays').expect(200);
  });
});
