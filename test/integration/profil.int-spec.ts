// Évolution du 04/12/2026 (étape 2) : profil habituel d'un numéro pour la règle d'écart
// (AccumulationsService.profil). Seules comptent les transactions REUSSIE du numéro, dans le pays,
// sur la fenêtre [début ; fin[ de l'heure serveur d'évaluation, dans le périmètre de la règle.
// Les transactions sont créées par l'API (évaluation puis confirmation), comme en production.
import { AccumulationsService } from '../../src/accumulations/accumulations.service.js';
import { demarrerApp, plateforme, remettreAZero, type Recette } from '../recette/support/app.js';
import { demande, numeroCI } from '../recette/support/donnees.js';

describe('Profil habituel (règle d’écart) : sélection des transactions', () => {
  let r: Recette;
  const num = numeroCI();
  const refs: Record<string, string> = {};

  /** Évalue, puis confirme si un statut est donné ; 15 s entre deux opérations (R_DELAI_NUMERO). */
  async function operation(nom: string, champs: Parameters<typeof demande>[0], statut?: 'REUSSIE' | 'ECHOUEE' | 'ANNULEE', verdict = 'AUTORISEE') {
    r.horloge.avancer(15);
    const res = await plateforme(r.app).post('/aml/v1/evaluations', demande(champs, r.horloge.maintenant())).expect(200);
    expect(res.body.verdict).toBe(verdict);
    if (statut) await plateforme(r.app).post(`/aml/v1/evaluations/${res.body.reference}/confirm`, { statut }).expect(200);
    refs[nom] = res.body.reference;
  }
  const dateEval = async (nom: string) => (await r.prisma.transaction.findUniqueOrThrow({ where: { reference: refs[nom] } })).dateEvaluation;
  const profil = (perimetre: 'PAYIN' | 'PAYOUT' | 'TOUS', debut: Date, fin: Date, pays = 'CI-TOUCH', tel = num.e164) =>
    r.prisma.enTransaction((tx) => r.app.get(AccumulationsService).profil(tx, pays, tel, perimetre, debut, fin));
  const LARGE = { debut: new Date('2026-01-01T00:00:00Z'), fin: new Date('2027-01-01T00:00:00Z') };

  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
    await operation('T1', { serviceCode: 'MTN_CASHOUT', montant: 10_000, numeroOrigine: num.national }, 'REUSSIE');
    await operation('T2', { serviceCode: 'WAVE_PAIEMENT', montant: 20_000, numeroOrigine: num.national }, 'REUSSIE');
    await operation('T3', { serviceCode: 'MTN_CASHOUT', montant: 30_000, numeroOrigine: num.national }, 'ECHOUEE');
    await operation('T4', { serviceCode: 'MTN_CASHOUT', montant: 40_000, numeroOrigine: num.national }, 'ANNULEE');
    await operation('T5', { serviceCode: 'MTN_CASHOUT', montant: 50_000, numeroOrigine: num.national }); // EN_ATTENTE
    await operation('T6', { serviceCode: 'MTN_CASHIN', montant: 60_000, numeroDestination: num.national }, 'REUSSIE'); // PAYOUT
    await operation('T7', { serviceCode: 'MTN_CASHIN', montant: 400_000, numeroDestination: num.national }, undefined, 'BLOQUEE');
    // Même numéro (E.164) dans une transaction guinéenne réussie : hors du pays de la règle.
    await operation('T8', { serviceCode: 'MTN_CASHOUT', paysCode: 'GN-TOUCH', montant: 70_000, numeroOrigine: num.e164 }, 'REUSSIE');
    // Numéro des deux côtés, date déclarée en 2020 (sans effet : seule l'heure serveur compte).
    await operation(
      'T9',
      { serviceCode: 'MTN_CASHOUT', montant: 80_000, numeroOrigine: num.national, numeroDestination: num.national, dateHeure: '2020-01-01T00:00:00Z' },
      'REUSSIE',
    );
  });
  afterAll(() => r.app.close());

  it('PAYIN : T1, T2, T9 seulement (REUSSIE du pays) ; T9, numéro des deux côtés, compte une fois', async () => {
    // Exclues : ECHOUEE (T3), ANNULEE (T4), EN_ATTENTE (T5), PAYOUT (T6), BLOQUEE (T7), autre pays (T8).
    expect(await profil('PAYIN', LARGE.debut, LARGE.fin)).toEqual({ nb: 3, somme: 110_000n });
  });

  it('TOUS : la PAYOUT réussie (T6) compte aussi ; PAYOUT : elle seule', async () => {
    expect(await profil('TOUS', LARGE.debut, LARGE.fin)).toEqual({ nb: 4, somme: 170_000n });
    expect(await profil('PAYOUT', LARGE.debut, LARGE.fin)).toEqual({ nb: 1, somme: 60_000n });
  });

  it('pays : la transaction guinéenne n’est comptée que pour la Guinée', async () => {
    expect(await profil('PAYIN', LARGE.debut, LARGE.fin, 'GN-TOUCH')).toEqual({ nb: 1, somme: 70_000n });
  });

  it('fenêtre [début ; fin[ sur l’heure serveur : début inclus, fin exclue', async () => {
    const t1 = await dateEval('T1');
    const t9 = await dateEval('T9');
    expect(await profil('PAYIN', t1, LARGE.fin)).toEqual({ nb: 3, somme: 110_000n }); // début = T1 : inclus
    expect(await profil('PAYIN', new Date(t1.getTime() + 1), LARGE.fin)).toEqual({ nb: 2, somme: 100_000n }); // T1 sort
    expect(await profil('PAYIN', t1, t9)).toEqual({ nb: 2, somme: 30_000n }); // fin = T9 : exclue
  });

  it('date déclarée par la plateforme sans effet : T9 (déclarée en 2020) est dans la fenêtre de 2026, pas dans celle de 2020', async () => {
    expect(await profil('PAYIN', new Date('2019-12-01T00:00:00Z'), new Date('2020-02-01T00:00:00Z'))).toEqual({ nb: 0, somme: 0n });
    const t9 = await dateEval('T9');
    expect(await profil('PAYIN', t9, new Date(t9.getTime() + 1))).toEqual({ nb: 1, somme: 80_000n });
  });

  it('numéro sans historique : 0 transaction, somme 0', async () => {
    expect(await profil('TOUS', LARGE.debut, LARGE.fin, 'CI-TOUCH', numeroCI().e164)).toEqual({ nb: 0, somme: 0n });
  });
});
