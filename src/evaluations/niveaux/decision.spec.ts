import { decider, estBloquante, laPlusConsommee, ordreRegles } from './decision.js';
import type { Mesure, RegleMesurable, TypeMesure } from './mesures.js';

function regle(code: string, seuilSignalement: number | null = null, famille: RegleMesurable['famille'] = 'INTERNE'): RegleMesurable {
  return {
    code,
    famille,
    intitule: code,
    perimetre: 'TOUS',
    periode: 'JOUR',
    nbMax: null,
    cumulMax: null,
    montantMax: null,
    serieMax: null,
    delaiSecondes: null,
    cible: 'TELEPHONE',
    consequence: 'BLOQUER',
    seuilSignalement,
  };
}

/** Mesure chiffrée : valeur/seuil → taux floor, violée si valeur > seuil. */
function mesure(r: RegleMesurable, valeur: bigint, seuil: bigint, type: TypeMesure = 'CUMUL'): Mesure {
  return {
    regle: r,
    cible: { typeCible: 'TELEPHONE', valeur: '+2250700000001' },
    type,
    valeurMesuree: valeur,
    seuil,
    taux: Number((valeur * 100n) / seuil),
    violee: valeur > seuil,
  };
}
function delai(r: RegleMesurable, violee: boolean): Mesure {
  return {
    regle: r,
    cible: { typeCible: 'TELEPHONE', valeur: '+2250700000001' },
    type: 'DELAI',
    valeurMesuree: violee ? 5n : null,
    seuil: violee ? 10n : null,
    taux: null,
    violee,
  };
}

const CUMUL = regle('R_CUMUL_JOUR_NUMERO', 80, 'REGLEMENTAIRE');
const MARCHAND = regle('R_MARCHAND_MAX', 80);
const INTERDICTION = regle('R_INTERDICTION', null, 'REGLEMENTAIRE');
const DELAI = regle('R_DELAI_NUMERO');
const SERIE = regle('R_SERIE_AGENCE');
const GN = regle('R_CUMUL_JOUR_NUMERO_GN', 80, 'REGLEMENTAIRE');

describe('decider — cas de la recette', () => {
  it('s01 : 10, 3, 0 → AUTORISEE, score 10, FAIBLE, non signalée', () => {
    const d = decider(
      [mesure(MARCHAND, 15_000n, 150_000n, 'MONTANT'), mesure(CUMUL, 15_000n, 500_000n), mesure(INTERDICTION, 15_000n, 2_000_000n, 'MONTANT'), delai(DELAI, false)],
      false,
    );
    expect(d).toEqual({ verdict: 'AUTORISEE', score: 10, niveau: 'FAIBLE', signalee: false });
  });

  it('s02 : 450 000 / 500 000 → 90, ELEVE, signalée', () => {
    expect(decider([mesure(CUMUL, 450_000n, 500_000n)], false)).toEqual({ verdict: 'AUTORISEE', score: 90, niveau: 'ELEVE', signalee: true });
  });

  it('s03 : 510 000 / 500 000 → BLOQUEE, 102, DEPASSE, non signalée', () => {
    expect(decider([mesure(CUMUL, 510_000n, 500_000n)], false)).toEqual({ verdict: 'BLOQUEE', score: 102, niveau: 'DEPASSE', signalee: false });
  });

  it('s04 : 400 000 / 300 000 → 133', () => {
    const d = decider([mesure(regle('R_PAYOUT_MAX', 80, 'REGLEMENTAIRE'), 400_000n, 300_000n, 'MONTANT')], false);
    expect(d).toEqual({ verdict: 'BLOQUEE', score: 133, niveau: 'DEPASSE', signalee: false });
  });

  it('s05 : violations 125 et 500 → score 500 (taux max)', () => {
    const d = decider([mesure(INTERDICTION, 2_500_000n, 2_000_000n, 'MONTANT'), mesure(CUMUL, 2_500_000n, 500_000n)], false);
    expect(d).toEqual({ verdict: 'BLOQUEE', score: 500, niveau: 'DEPASSE', signalee: false });
  });

  it('s06 : 5e retrait 5/5 = 100 → AUTORISEE, ELEVE, NON signalée (seuilSignalement null)', () => {
    const m = mesure(SERIE, 5n, 5n, 'SERIE');
    expect(m.taux).toBe(100);
    expect(decider([m], false)).toEqual({ verdict: 'AUTORISEE', score: 100, niveau: 'ELEVE', signalee: false });
  });

  it('s06 : 6e retrait 6/5 = 120 → BLOQUEE, 120', () => {
    expect(decider([mesure(SERIE, 6n, 5n, 'SERIE')], false)).toEqual({ verdict: 'BLOQUEE', score: 120, niveau: 'DEPASSE', signalee: false });
  });

  it('s09 : bloquée par le seul délai (taux null) → score 100', () => {
    expect(decider([delai(DELAI, true)], false)).toEqual({ verdict: 'BLOQUEE', score: 100, niveau: 'DEPASSE', signalee: false });
  });

  it('s09 : délai conforme seul → AUTORISEE, 0, FAIBLE', () => {
    expect(decider([delai(DELAI, false)], false)).toEqual({ verdict: 'AUTORISEE', score: 0, niveau: 'FAIBLE', signalee: false });
  });

  it('s12 : 6/5 → 120', () => {
    expect(decider([mesure(regle('R_NB_AGENCE_HEURE'), 6n, 5n, 'NOMBRE')], false).score).toBe(120);
  });

  it('s13 : GN 4 000 000 / 5 000 000 → 80, signalée (>= seuil 80)', () => {
    expect(decider([mesure(GN, 4_000_000n, 5_000_000n)], false)).toEqual({ verdict: 'AUTORISEE', score: 80, niveau: 'ELEVE', signalee: true });
  });
});

describe('decider — cas limites', () => {
  it('liste vide → 0, FAIBLE, non signalée', () => {
    expect(decider([], false)).toEqual({ verdict: 'AUTORISEE', score: 0, niveau: 'FAIBLE', signalee: false });
  });
  it('partie listée sans mesure → BLOQUEE, 100, DEPASSE', () => {
    expect(decider([], true)).toEqual({ verdict: 'BLOQUEE', score: 100, niveau: 'DEPASSE', signalee: false });
  });
  it('partie listée avec mesures conformes faibles → 100 (plancher)', () => {
    expect(decider([mesure(CUMUL, 5_000n, 500_000n)], true)).toMatchObject({ verdict: 'BLOQUEE', score: 100, niveau: 'DEPASSE' });
  });
  it('partie listée avec taux max 500 → 500', () => {
    expect(decider([mesure(CUMUL, 2_500_000n, 500_000n)], true).score).toBe(500);
  });
  it('bloquée avec taux max inférieur à 100 (violation par le délai, autre mesure à 40) → 100', () => {
    expect(decider([mesure(CUMUL, 200_000n, 500_000n), delai(DELAI, true)], false).score).toBe(100);
  });

  describe('niveau', () => {
    it.each([
      [49n, 'FAIBLE'],
      [50n, 'ELEVE'],
      [99n, 'ELEVE'],
      [100n, 'ELEVE'],
    ])('taux %s → %s', (valeur, niveau) => {
      const d = decider([mesure(regle('R_N'), valeur, 100n)], false);
      expect(d.verdict).toBe('AUTORISEE');
      expect(d.niveau).toBe(niveau);
    });
    it('violation (101/100, taux 101) → DEPASSE', () => {
      expect(decider([mesure(regle('R_N'), 101n, 100n)], false).niveau).toBe('DEPASSE');
    });
    it('seuil + 1 avec taux 100 (floor) → BLOQUEE / DEPASSE : le verdict ne se lit pas sur le taux', () => {
      const m = mesure(regle('R_N'), 300_001n, 300_000n);
      expect(m.taux).toBe(100);
      expect(decider([m], false)).toEqual({ verdict: 'BLOQUEE', score: 100, niveau: 'DEPASSE', signalee: false });
    });
  });

  describe('signalement', () => {
    it('exactement au seuil de la règle (80 / 80) → signalée', () => {
      expect(decider([mesure(CUMUL, 400_000n, 500_000n)], false).signalee).toBe(true);
    });
    it('juste en dessous (79) → non signalée', () => {
      const d = decider([mesure(CUMUL, 399_999n, 500_000n)], false);
      expect(d.signalee).toBe(false);
      expect(d.score).toBe(79);
    });
    it('seuilSignalement null → jamais, même à 100', () => {
      expect(decider([mesure(regle('R_S', null), 100n, 100n)], false).signalee).toBe(false);
    });
    it('seuilSignalement 0 → signalée dès qu\'une mesure chiffrée existe', () => {
      expect(decider([mesure(regle('R_S0', 0), 1n, 100n)], false).signalee).toBe(true);
    });
    it('le seuil est celui de la règle de la mesure, pas celui d\'une autre règle ni le score global', () => {
      // Mesure A : taux 90 mais seuil 95 (non atteint) ; mesure B : taux 60, seuil 80 (non atteint).
      const a = mesure(regle('R_A', 95), 90n, 100n);
      const b = mesure(regle('R_B', 80), 60n, 100n);
      const d = decider([a, b], false);
      expect(d.score).toBe(90);
      expect(d.signalee).toBe(false);
      // Mesure C : taux 60 atteint SON seuil 50 alors que le score global vaut 90.
      expect(decider([a, mesure(regle('R_C', 50), 60n, 100n)], false).signalee).toBe(true);
    });
    it('le score global ne signale pas : taux max 90 d\'une règle sans seuil, autre règle seuil 95 à 10', () => {
      expect(decider([mesure(regle('R_A', null), 90n, 100n), mesure(regle('R_B', 95), 10n, 100n)], false).signalee).toBe(false);
    });
    it('une mesure sans taux (délai) ne signale pas', () => {
      expect(decider([delai(regle('R_D', 0), false)], false).signalee).toBe(false);
    });
    it('une décision bloquée n\'est jamais signalée (même au-dessus du seuil)', () => {
      expect(decider([mesure(CUMUL, 510_000n, 500_000n)], false).signalee).toBe(false);
      expect(decider([mesure(CUMUL, 450_000n, 500_000n)], true).signalee).toBe(false);
    });
  });
});

describe('decider — règles ALERTER : alerte sans blocage (évolution du 04/12/2026)', () => {
  const alerter = (code: string, seuilSignalement: number | null = null): RegleMesurable => ({ ...regle(code, seuilSignalement), consequence: 'ALERTER' });

  it('mesure ALERTER violée à 150 % seule → AUTORISEE, score 150 (au-delà de 100), ELEVE, signalée', () => {
    const d = decider([mesure(alerter('R_ALERTE'), 15_000n, 10_000n, 'MONTANT'), mesure(CUMUL, 15_000n, 500_000n)], false);
    expect(d).toEqual({ verdict: 'AUTORISEE', score: 150, niveau: 'ELEVE', signalee: true });
  });
  it('mesure ALERTER violée sans taux (délai) → AUTORISEE, signalée, score des autres mesures', () => {
    const d = decider([delai(alerter('R_DELAI_ALERTE'), true), mesure(CUMUL, 20_000n, 500_000n)], false);
    expect(d).toEqual({ verdict: 'AUTORISEE', score: 4, niveau: 'FAIBLE', signalee: true });
  });
  it('mesure ALERTER conforme sous son seuil de signalement → non signalée', () => {
    expect(decider([mesure(alerter('R_ALERTE', 80), 7_000n, 10_000n)], false)).toEqual({
      verdict: 'AUTORISEE', score: 70, niveau: 'ELEVE', signalee: false,
    });
  });
  it('ALERTER violée + BLOQUER violée → BLOQUEE, score = taux le plus élevé, ALERTER comprise', () => {
    const d = decider([mesure(alerter('R_ALERTE'), 30_000n, 10_000n, 'MONTANT'), mesure(CUMUL, 600_000n, 500_000n)], false);
    expect(d).toEqual({ verdict: 'BLOQUEE', score: 300, niveau: 'DEPASSE', signalee: false });
  });
  it('BANNIR violée → BLOQUEE (inchangé)', () => {
    const d = decider([mesure({ ...INTERDICTION, consequence: 'BANNIR' }, 2_500_000n, 2_000_000n, 'MONTANT')], false);
    expect(d.verdict).toBe('BLOQUEE');
  });
  it('partie listée → BLOQUEE même si seule une règle ALERTER est violée', () => {
    expect(decider([mesure(alerter('R_ALERTE'), 15_000n, 10_000n, 'MONTANT')], true).verdict).toBe('BLOQUEE');
  });
  it('contrôle NON_APPLICABLE (écart sous l’historique minimal) : ni blocage, ni signalement, hors score', () => {
    const na: Mesure = { ...mesure(alerter('R_ECART'), 2n, 3n), type: 'ECART', taux: null, violee: false, nonApplicable: true };
    expect(decider([na, mesure(CUMUL, 20_000n, 500_000n)], false)).toEqual({ verdict: 'AUTORISEE', score: 4, niveau: 'FAIBLE', signalee: false });
  });
  it('estBloquante : violée et conséquence BLOQUER ou BANNIR seulement', () => {
    expect(estBloquante(mesure(CUMUL, 600_000n, 500_000n))).toBe(true);
    expect(estBloquante(mesure({ ...CUMUL, consequence: 'BANNIR' }, 600_000n, 500_000n))).toBe(true);
    expect(estBloquante(mesure(alerter('R_ALERTE'), 600_000n, 500_000n))).toBe(false);
    expect(estBloquante(mesure(CUMUL, 400_000n, 500_000n))).toBe(false);
  });
});

describe('laPlusConsommee', () => {
  it('aucune mesure → erreur', () => {
    expect(() => laPlusConsommee([])).toThrow();
  });
  it('une seule mesure → elle-même', () => {
    const m = mesure(CUMUL, 1n, 2n);
    expect(laPlusConsommee([m])).toBe(m);
  });
  it('taux le plus élevé parmi des mesures conformes', () => {
    const a = mesure(CUMUL, 10n, 100n, 'MONTANT');
    const b = mesure(CUMUL, 70n, 100n, 'NOMBRE');
    const c = mesure(CUMUL, 40n, 100n, 'CUMUL');
    expect(laPlusConsommee([a, b, c])).toBe(b);
    expect(laPlusConsommee([b, a, c])).toBe(b);
  });
  it('une mesure violée l\'emporte sur une conforme au taux plus élevé (100 conforme vs 101 violée et vs 100 violé)', () => {
    const conforme = mesure(CUMUL, 100n, 100n, 'MONTANT');
    const violee = mesure(CUMUL, 101n, 100n, 'NOMBRE');
    expect(laPlusConsommee([conforme, violee])).toBe(violee);
    expect(laPlusConsommee([violee, conforme])).toBe(violee);
    const violee100 = mesure(CUMUL, 300_001n, 300_000n, 'CUMUL'); // taux 100 mais violée
    expect(laPlusConsommee([conforme, violee100])).toBe(violee100);
  });
  it('parmi plusieurs violées : taux le plus élevé', () => {
    const a = mesure(CUMUL, 125n, 100n, 'MONTANT');
    const b = mesure(CUMUL, 500n, 100n, 'CUMUL');
    expect(laPlusConsommee([a, b])).toBe(b);
  });
  it('règle violée par le délai (taux null) face à une chiffrée violée → la chiffrée', () => {
    const d = delai(DELAI, true);
    const c = mesure(DELAI, 130n, 100n, 'MONTANT');
    expect(laPlusConsommee([d, c])).toBe(c);
    expect(laPlusConsommee([c, d])).toBe(c);
  });
  it('délai violé (taux null) face à une chiffrée conforme → le délai (violée d\'abord)', () => {
    const d = delai(DELAI, true);
    const c = mesure(DELAI, 99n, 100n, 'MONTANT');
    expect(laPlusConsommee([c, d])).toBe(d);
    expect(laPlusConsommee([d, c])).toBe(d);
  });
  it('taux null conforme après toute mesure chiffrée, même à 0', () => {
    const d = delai(DELAI, false);
    const zero = mesure(DELAI, 0n, 100n, 'MONTANT');
    expect(laPlusConsommee([d, zero])).toBe(zero);
    expect(laPlusConsommee([zero, d])).toBe(zero);
  });
  it('délai seul → ce délai', () => {
    const d = delai(DELAI, false);
    expect(laPlusConsommee([d])).toBe(d);
  });
  it('égalité : la première', () => {
    const a = mesure(CUMUL, 50n, 100n, 'MONTANT');
    const b = mesure(CUMUL, 50n, 100n, 'NOMBRE');
    expect(laPlusConsommee([a, b])).toBe(a);
    expect(laPlusConsommee([b, a])).toBe(b);
    const d1 = delai(DELAI, true);
    const d2 = delai(DELAI, true);
    expect(laPlusConsommee([d1, d2])).toBe(d1);
  });
});

describe('ordreRegles', () => {
  const tri = (regles: { famille: string; code: string }[]) => [...regles].sort(ordreRegles).map((r) => r.code);

  it('communautaires (RÉGLEMENTAIRE) avant les internes, puis par code', () => {
    expect(
      tri([
        { famille: 'INTERNE', code: 'A_INTERNE' },
        { famille: 'REGLEMENTAIRE', code: 'Z_REGL' },
        { famille: 'INTERNE', code: 'B_INTERNE' },
        { famille: 'REGLEMENTAIRE', code: 'M_REGL' },
      ]),
    ).toEqual(['M_REGL', 'Z_REGL', 'A_INTERNE', 'B_INTERNE']);
  });
  it('seed : réglementaires d\'abord, internes ensuite', () => {
    const seed = [
      ['R_MARCHAND_MAX', 'INTERNE'],
      ['R_PAYOUT_MAX', 'REGLEMENTAIRE'],
      ['R_DELAI_NUMERO', 'INTERNE'],
      ['R_INTERDICTION', 'REGLEMENTAIRE'],
      ['R_CUMUL_JOUR_NUMERO', 'REGLEMENTAIRE'],
    ].map(([code, famille]) => ({ code: code!, famille: famille! }));
    expect(tri(seed)).toEqual(['R_CUMUL_JOUR_NUMERO', 'R_INTERDICTION', 'R_PAYOUT_MAX', 'R_DELAI_NUMERO', 'R_MARCHAND_MAX']);
  });
  it('signe : négatif, positif, nul', () => {
    expect(ordreRegles({ famille: 'REGLEMENTAIRE', code: 'Z' }, { famille: 'INTERNE', code: 'A' })).toBeLessThan(0);
    expect(ordreRegles({ famille: 'INTERNE', code: 'A' }, { famille: 'REGLEMENTAIRE', code: 'Z' })).toBeGreaterThan(0);
    expect(ordreRegles({ famille: 'INTERNE', code: 'A' }, { famille: 'INTERNE', code: 'A' })).toBe(0);
    expect(ordreRegles({ famille: 'INTERNE', code: 'A' }, { famille: 'INTERNE', code: 'B' })).toBeLessThan(0);
  });
});
