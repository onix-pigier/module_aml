import { anomaliesDeRegles, type RegleAVerifier } from './configuration.js';

/** Règle AVANT de plafond, cohérente (comme R_CUMUL_JOUR_NUMERO). */
function regle(surcharge: Partial<RegleAVerifier> = {}): RegleAVerifier {
  return {
    code: 'R_TEST',
    moment: 'AVANT',
    consequence: 'BLOQUER',
    periode: 'JOUR',
    cible: 'TELEPHONE',
    nbMax: null,
    cumulMax: 500_000n,
    montantMax: null,
    serieMax: null,
    delaiSecondes: null,
    seuilSignalement: 80,
    facteurProfil: null,
    fenetreJours: null,
    historiqueMin: null,
    ...surcharge,
  };
}
const ECART = { periode: null, cumulMax: null, seuilSignalement: null, consequence: 'ALERTER', facteurProfil: 300, fenetreJours: 30, historiqueMin: 3 } as const;
const APRES = { moment: 'APRES', consequence: 'ALERTER', seuilSignalement: null } as const;

describe('anomaliesDeRegles — vérification de configuration au démarrage', () => {
  it('règles cohérentes (plafond AVANT, ALERTER AVANT, APRÈS ALERTER ou BANNIR, écart) → aucune anomalie', () => {
    expect(
      anomaliesDeRegles([
        regle(),
        regle({ code: 'R_ALERTE_AVANT', consequence: 'ALERTER' }),
        regle({ code: 'R_APRES', ...APRES }),
        regle({ code: 'R_APRES_BANNIR', ...APRES, consequence: 'BANNIR', cumulMax: null, nbMax: 2 }),
        regle({ code: 'R_ECART', ...ECART }),
        regle({ code: 'R_LISTE_NOIRE_CI', periode: null, cible: null, cumulMax: null, seuilSignalement: null }),
      ]),
    ).toEqual([]);
  });

  it.each(['AVANT', 'APRES'] as const)('règle %s BANNIR ciblant un partenaire → signalée', (moment) => {
    const r = regle({ code: 'R_PART', moment, consequence: 'BANNIR', cible: 'PARTENAIRE', seuilSignalement: null });
    expect(anomaliesDeRegles([r])).toEqual(['R_PART : une règle BANNIR ne cible jamais un partenaire réseau']);
  });

  it('règle APRÈS de conséquence BLOQUER → signalée, nommée', () => {
    expect(anomaliesDeRegles([regle({ code: 'R_APRES_BLOQUANTE', ...APRES, consequence: 'BLOQUER' })])).toEqual([
      'R_APRES_BLOQUANTE : une règle APRES ne peut pas avoir la conséquence BLOQUER',
    ]);
  });

  it.each([
    ['montant maximal', { montantMax: 100n }],
    ['série', { serieMax: 3 }],
    ['délai', { delaiSecondes: 10 }],
  ])('règle APRÈS avec %s → signalée', (_nom, surcharge) => {
    expect(anomaliesDeRegles([regle({ ...APRES, ...surcharge })])).toEqual(['R_TEST : une règle APRES ne mesure que le nombre et le cumul confirmés']);
  });

  it('règle APRÈS sans période → signalée (elle ferait échouer les confirmations)', () => {
    expect(anomaliesDeRegles([regle({ ...APRES, periode: null })])).toEqual(['R_TEST : une règle APRES mesure sur une période']);
  });

  it('règle APRÈS avec seuil de signalement → signalée', () => {
    expect(anomaliesDeRegles([regle({ ...APRES, seuilSignalement: 80 })])).toEqual(['R_TEST : une règle APRES n’a pas de seuil de signalement']);
  });

  it('écart incomplet → signalé', () => {
    expect(anomaliesDeRegles([regle({ ...ECART, historiqueMin: null })])).toEqual([
      'R_TEST : facteur, fenêtre et historique minimal se renseignent ensemble',
    ]);
  });

  it.each([
    [{ facteurProfil: 100 }, 'facteur hors de 101 à 9999 (pourcentage entier)'],
    [{ facteurProfil: 10_000 }, 'facteur hors de 101 à 9999 (pourcentage entier)'],
    [{ fenetreJours: 0 }, 'fenêtre hors de 1 à 366 jours'],
    [{ fenetreJours: 367 }, 'fenêtre hors de 1 à 366 jours'],
    [{ historiqueMin: 0 }, 'historique minimal inférieur à 1'],
    [{ cible: 'AGENCE' as const }, 'une règle d’écart cible un téléphone'],
    [{ periode: 'JOUR' as const }, 'une règle d’écart n’a ni autre mesure ni période'],
    [{ nbMax: 5 }, 'une règle d’écart n’a ni autre mesure ni période'],
  ])('écart %o → « %s »', (surcharge, raison) => {
    expect(anomaliesDeRegles([regle({ ...ECART, ...surcharge })])).toEqual([`R_TEST : ${raison}`]);
  });

  it('écart contrôlé APRÈS → signalé (deux raisons, une ligne)', () => {
    expect(anomaliesDeRegles([regle({ ...ECART, moment: 'APRES' })])).toEqual([
      'R_TEST : une règle APRES ne mesure que le nombre et le cumul confirmés ; une règle d’écart est contrôlée avant l’exécution',
    ]);
  });

  it('une ligne par règle fautive, dans l’ordre reçu', () => {
    const anomalies = anomaliesDeRegles([regle({ code: 'R_B', ...APRES, consequence: 'BLOQUER' }), regle(), regle({ code: 'R_C', ...ECART, fenetreJours: 0 })]);
    expect(anomalies.map((a) => a.split(' : ')[0])).toEqual(['R_B', 'R_C']);
  });
});
