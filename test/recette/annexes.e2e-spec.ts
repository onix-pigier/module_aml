// Annexes 1 à 3 du mémoire (docs/api.md) rejouées à l'identique : la requête de l'annexe 1 produit
// la réponse de l'annexe 2 ; le retrait de 120 000 F produit la réponse de l'annexe 3.
// Les annexes abrègent `controles` (et `cumuls` pour l'annexe 3) : les entrées montrées doivent
// figurer telles quelles ; tout le reste de la réponse est comparé exactement.
import { demarrerApp, plateforme, remettreAZero, type Recette } from './support/app.js';

describe('Annexes 1 à 3 — réponses du mémoire rejouées à l’identique', () => {
  let r: Recette;
  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
    r.horloge.regler(new Date('2026-11-29T10:30:00.000Z'));
  });
  afterAll(() => r.app.close());

  it('annexe 1 → annexe 2 : CASHIN de 450 000 F bloqué par R_PAYOUT_MAX (taux 150)', async () => {
    const annexe1 = {
      reference: 'TX-2026-B8423',
      cleIdempotence: 'TX-2026-B8423',
      serviceCode: 'MTN_CASHIN',
      paysCode: 'CI-TOUCH',
      natureOperation: 'CASHIN',
      montant: 450000,
      dateHeure: '2026-11-29T11:00:00Z',
      numeroDestination: '0505998877',
      agenceOrigine: 'AG_TOTAL_02',
    };
    const { body } = await plateforme(r.app).post('/aml/v1/evaluations', annexe1).expect(200);

    const violation = {
      regle: 'R_PAYOUT_MAX',
      famille: 'REGLEMENTAIRE',
      intitule: 'Un PAYOUT ne doit pas dépasser 300 000 F',
      resultat: 'VIOLEE',
      valeurMesuree: 450000,
      seuil: 300000,
      taux: 150,
    };
    const { controles, alertes, ...reste } = body;
    expect(reste).toEqual({
      reference: 'TX-2026-B8423',
      pays: 'CI-TOUCH',
      montant: 450000,
      devise: 'XOF',
      verdict: 'BLOQUEE',
      score: 150,
      niveau: 'DEPASSE',
      signalee: false,
      statutOperationnel: 'EN_ATTENTE',
      motifs: [violation],
      cumuls: [],
    });
    expect(controles).toEqual(
      expect.arrayContaining([
        {
          regle: 'R_CUMUL_JOUR_NUMERO',
          famille: 'REGLEMENTAIRE',
          intitule: 'Un numéro ne doit pas dépasser 500 000 F cumulés par jour',
          resultat: 'CONFORME',
          valeurMesuree: 450000,
          seuil: 500000,
          taux: 90,
        },
        violation,
      ]),
    );
    expect(alertes).toEqual([
      {
        numero: expect.any(String),
        consequence: 'BLOCAGE',
        motif:
          '[R_PAYOUT_MAX] Un PAYOUT ne doit pas dépasser 300 000 F — TELEPHONE +2250505998877 — Montant par transaction : 450000 pour un maximum de 300000',
        listeNoire: null,
      },
    ]);
  });

  it('annexe 3 : retrait de 120 000 F autorisé, score 24, cumuls réservés provisoirement', async () => {
    const { body } = await plateforme(r.app)
      .post('/aml/v1/evaluations', {
        reference: 'TX-2026-8423',
        cleIdempotence: 'TX-2026-8423',
        serviceCode: 'MTN_CASHOUT',
        paysCode: 'CI-TOUCH',
        natureOperation: 'CASHOUT',
        montant: 120000,
        dateHeure: '2026-11-29T10:30:00Z',
        numeroOrigine: '0708112233',
      })
      .expect(200);

    const { controles, cumuls, ...reste } = body;
    expect(reste).toEqual({
      reference: 'TX-2026-8423',
      pays: 'CI-TOUCH',
      montant: 120000,
      devise: 'XOF',
      verdict: 'AUTORISEE',
      score: 24,
      niveau: 'FAIBLE',
      signalee: false,
      statutOperationnel: 'EN_ATTENTE',
      motifs: [],
      alertes: [],
    });
    expect(controles).toEqual(
      expect.arrayContaining([
        {
          regle: 'R_CUMUL_JOUR_NUMERO',
          famille: 'REGLEMENTAIRE',
          intitule: 'Un numéro ne doit pas dépasser 500 000 F cumulés par jour',
          resultat: 'CONFORME',
          valeurMesuree: 120000,
          seuil: 500000,
          taux: 24,
        },
        {
          regle: 'R_DELAI_NUMERO',
          famille: 'INTERNE',
          intitule: 'Au moins 10 secondes entre deux transactions d’un même numéro',
          resultat: 'CONFORME',
          valeurMesuree: null,
          seuil: null,
          taux: null,
        },
      ]),
    );
    const reservation = (tranche: string) => ({
      cible: 'TELEPHONE +2250708112233',
      perimetre: 'TOUS',
      tranche,
      reservation: 'PROVISOIRE',
      nbTransactions: 1,
      montantCumule: 120000,
      soldeCalcule: 120000,
    });
    expect(cumuls).toEqual(expect.arrayContaining([reservation('HEURE 2026112910'), reservation('JOUR 20261129')]));
  });
});
