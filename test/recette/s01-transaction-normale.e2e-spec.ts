// Scénario 1 (docs/recette.md) : paiement marchand de 15 000 F → autorisée, score 10.
// score = max(R_MARCHAND_MAX 15 000/150 000 = 10, R_CUMUL_JOUR_NUMERO 15 000/500 000 = 3) = 10.
import { controle, demarrerApp, plateforme, remettreAZero, type Recette } from './support/app.js';
import { demande, numeroCI } from './support/donnees.js';

describe('Scénario 1 — Transaction normale (paiement marchand de 15 000 F)', () => {
  let r: Recette;
  beforeAll(async () => {
    r = await demarrerApp();
    await remettreAZero(r);
  });
  afterAll(() => r.app.close());

  it('autorisée, score 10, non signalée, cumuls réservés', async () => {
    const num = numeroCI();
    const d = demande({ serviceCode: 'WAVE_PAIEMENT', montant: 15_000, numeroOrigine: num.national }, r.horloge.maintenant());

    const res = await plateforme(r.app).post('/aml/v1/evaluations', d).expect(200);

    expect(res.body).toMatchObject({
      reference: d.reference,
      pays: 'CI-TOUCH',
      montant: 15_000,
      devise: 'XOF',
      verdict: 'AUTORISEE',
      score: 10,
      niveau: 'FAIBLE',
      signalee: false,
      statutOperationnel: 'EN_ATTENTE',
      motifs: [],
      alertes: [],
    });
    // Annexes 2 et 3 : exactement ces clés, dans cet ordre (un champ en trop serait une rupture de contrat).
    expect(Object.keys(res.body)).toEqual([
      'reference', 'pays', 'montant', 'devise', 'verdict', 'score', 'niveau', 'signalee',
      'statutOperationnel', 'motifs', 'controles', 'alertes', 'cumuls',
    ]);
    expect(controle(res.body, 'R_MARCHAND_MAX')).toEqual({
      regle: 'R_MARCHAND_MAX',
      famille: 'INTERNE',
      intitule: 'Un paiement marchand ne doit pas dépasser 150 000 F',
      resultat: 'CONFORME',
      valeurMesuree: 15_000,
      seuil: 150_000,
      taux: 10,
    });
    expect(controle(res.body, 'R_CUMUL_JOUR_NUMERO')).toMatchObject({ resultat: 'CONFORME', valeurMesuree: 15_000, seuil: 500_000, taux: 3 });
    // Annexe 3 : le délai minimal n'a ni valeur, ni seuil, ni taux quand il n'y a pas de transaction précédente.
    expect(controle(res.body, 'R_DELAI_NUMERO')).toMatchObject({ resultat: 'CONFORME', valeurMesuree: null, seuil: null, taux: null });
    // R_PAYOUT_MAX ne concerne pas WAVE_PAIEMENT (CONCERNER) : jamais appliquée hors contexte.
    expect(controle(res.body, 'R_PAYOUT_MAX')).toBeUndefined();
    // AGENTS.md §12 : 4 périodes × (type du service + TOUS) = 8 compteurs pour le numéro.
    const tranches = ['HEURE 2026113010', 'JOUR 20261130', 'SEMAINE 2026-W49', 'MOIS 202611'];
    expect(res.body.cumuls).toHaveLength(8);
    for (const perimetre of ['PAYIN', 'TOUS']) {
      for (const tranche of tranches) {
        expect(res.body.cumuls).toContainEqual(
          expect.objectContaining({
            cible: `TELEPHONE ${num.e164}`,
            perimetre,
            tranche,
            reservation: 'PROVISOIRE',
            nbTransactions: 1,
            montantCumule: 15_000,
          }),
        );
      }
    }
  });
});
