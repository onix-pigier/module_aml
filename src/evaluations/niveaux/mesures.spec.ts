import { mesurer, type CibleMesuree, type ContexteMesure, type RegleMesurable } from './mesures.js';

/** Fabrique de règles : valeurs du seed de docs/recette.md (aucun plafond par défaut). */
function regle(surcharge: Partial<RegleMesurable> & { code: string }): RegleMesurable {
  return {
    famille: 'INTERNE',
    intitule: surcharge.code,
    perimetre: 'TOUS',
    periode: 'JOUR',
    nbMax: null,
    cumulMax: null,
    montantMax: null,
    serieMax: null,
    delaiSecondes: null,
    cible: 'TELEPHONE',
    consequence: 'BLOQUER',
    seuilSignalement: null,
    ...surcharge,
  };
}

const R_CUMUL_JOUR_NUMERO = regle({ code: 'R_CUMUL_JOUR_NUMERO', famille: 'REGLEMENTAIRE', cumulMax: 500_000n, seuilSignalement: 80 });
const R_PAYOUT_MAX = regle({ code: 'R_PAYOUT_MAX', famille: 'REGLEMENTAIRE', perimetre: 'PAYOUT', montantMax: 300_000n, seuilSignalement: 80 });
const R_MARCHAND_MAX = regle({ code: 'R_MARCHAND_MAX', perimetre: 'PAYIN', montantMax: 150_000n, seuilSignalement: 80 });
const R_INTERDICTION = regle({ code: 'R_INTERDICTION', famille: 'REGLEMENTAIRE', montantMax: 2_000_000n, consequence: 'BANNIR' });
const R_DELAI_NUMERO = regle({ code: 'R_DELAI_NUMERO', delaiSecondes: 10 });
const R_SERIE_AGENCE = regle({ code: 'R_SERIE_AGENCE', perimetre: 'PAYIN', periode: 'HEURE', cible: 'AGENCE', serieMax: 5 });
const R_NB_AGENCE_HEURE = regle({ code: 'R_NB_AGENCE_HEURE', perimetre: 'PAYIN', periode: 'HEURE', cible: 'AGENCE', nbMax: 5 });
const R_CUMUL_JOUR_NUMERO_GN = regle({ code: 'R_CUMUL_JOUR_NUMERO_GN', famille: 'REGLEMENTAIRE', cumulMax: 5_000_000n, seuilSignalement: 80 });

const TEL: CibleMesuree = { typeCible: 'TELEPHONE', valeur: '+2250700000001' };
const AGENCE: CibleMesuree = { typeCible: 'AGENCE', valeur: 'AG_TOTAL_03' };
const T0 = new Date('2026-11-30T10:15:00Z');

function ctx(surcharge: Partial<ContexteMesure> & { montant: bigint }): ContexteMesure {
  return { instant: T0, compteur: null, serie: null, derniereOperation: null, ...surcharge };
}
const compteur = (nbTransactions: number, cumul: bigint) => ({ nbTransactions, cumul });
const avant = (ms: number) => new Date(T0.getTime() - ms);

function une(m: ReturnType<typeof mesurer>) {
  expect(m).toHaveLength(1);
  return m[0]!;
}

describe('mesurer — cas de la recette', () => {
  it('s01 : 15 000 F marchand, numéro neuf → 10, 3, 0, aucune violation', () => {
    const c = ctx({ montant: 15_000n, compteur: compteur(0, 0n) });
    const marchand = une(mesurer(R_MARCHAND_MAX, TEL, c));
    const cumul = une(mesurer(R_CUMUL_JOUR_NUMERO, TEL, c));
    const interdiction = une(mesurer(R_INTERDICTION, TEL, c));
    expect([marchand.taux, cumul.taux, interdiction.taux]).toEqual([10, 3, 0]); // 10 ; 3 (3,0) ; 0 (0,75)
    expect([marchand.violee, cumul.violee, interdiction.violee]).toEqual([false, false, false]);
    expect(marchand).toMatchObject({ type: 'MONTANT', valeurMesuree: 15_000n, seuil: 150_000n });
    expect(cumul).toMatchObject({ type: 'CUMUL', valeurMesuree: 15_000n, seuil: 500_000n });
  });

  it('s01 : délai sans transaction précédente → ni valeur, ni seuil, ni taux, conforme (annexe 3)', () => {
    const m = une(mesurer(R_DELAI_NUMERO, TEL, ctx({ montant: 15_000n })));
    expect(m).toMatchObject({ type: 'DELAI', valeurMesuree: null, seuil: null, taux: null, violee: false });
  });

  it('s02 : 450 000 F sur numéro neuf → 90, non violée', () => {
    const m = une(mesurer(R_CUMUL_JOUR_NUMERO, TEL, ctx({ montant: 450_000n, compteur: compteur(0, 0n) })));
    expect(m).toMatchObject({ valeurMesuree: 450_000n, seuil: 500_000n, taux: 90, violee: false });
  });

  it('s03 : 450 000 déjà cumulés + 60 000 → 510 000 / 500 000 = 102, violée', () => {
    const m = une(mesurer(R_CUMUL_JOUR_NUMERO, TEL, ctx({ montant: 60_000n, compteur: compteur(1, 450_000n) })));
    expect(m).toMatchObject({ type: 'CUMUL', valeurMesuree: 510_000n, seuil: 500_000n, taux: 102, violee: true });
  });

  it('s04 : payout 400 000 / 300 000 → 133 (133,33 tronqué), violée', () => {
    const m = une(mesurer(R_PAYOUT_MAX, TEL, ctx({ montant: 400_000n })));
    expect(m).toMatchObject({ type: 'MONTANT', valeurMesuree: 400_000n, seuil: 300_000n, taux: 133, violee: true });
  });

  it('s05 : 2 500 000 F → interdiction 125 et cumul 500, deux violations', () => {
    const c = ctx({ montant: 2_500_000n, compteur: compteur(0, 0n) });
    const interdiction = une(mesurer(R_INTERDICTION, TEL, c));
    const cumul = une(mesurer(R_CUMUL_JOUR_NUMERO, TEL, c));
    expect(interdiction).toMatchObject({ taux: 125, violee: true });
    expect(cumul).toMatchObject({ taux: 500, violee: true });
  });

  it('s06 : série — 5e retrait (4 identiques avant) = 5/5 = 100 autorisé ; 6e (5 avant) = 6/5 = 120 violée', () => {
    const cinquieme = une(mesurer(R_SERIE_AGENCE, AGENCE, ctx({ montant: 10_000n, serie: 4 })));
    expect(cinquieme).toMatchObject({ type: 'SERIE', valeurMesuree: 5n, seuil: 5n, taux: 100, violee: false });
    const sixieme = une(mesurer(R_SERIE_AGENCE, AGENCE, ctx({ montant: 10_000n, serie: 5 })));
    expect(sixieme).toMatchObject({ valeurMesuree: 6n, seuil: 5n, taux: 120, violee: true });
  });

  it('s06 : première transaction de la série (0 avant) → 1/5 = 20', () => {
    expect(une(mesurer(R_SERIE_AGENCE, AGENCE, ctx({ montant: 10_000n, serie: 0 }))).taux).toBe(20);
  });

  it('s09 : délai 5 s < 10 s → violée, valeur 5, seuil 10, taux null', () => {
    const m = une(mesurer(R_DELAI_NUMERO, TEL, ctx({ montant: 1_000n, derniereOperation: avant(5_000) })));
    expect(m).toMatchObject({ type: 'DELAI', valeurMesuree: 5n, seuil: 10n, taux: null, violee: true });
  });

  it('s09 : délai 10 s pile → conforme', () => {
    const m = une(mesurer(R_DELAI_NUMERO, TEL, ctx({ montant: 1_000n, derniereOperation: avant(10_000) })));
    expect(m).toMatchObject({ valeurMesuree: 10n, seuil: 10n, taux: null, violee: false });
  });

  it('s12 : 6e retrait de l\'heure (5 déjà comptées) → 6/5 = 120, violée ; 5e → 100 autorisée', () => {
    const sixieme = une(mesurer(R_NB_AGENCE_HEURE, AGENCE, ctx({ montant: 10_006n, compteur: compteur(5, 50_000n) })));
    expect(sixieme).toMatchObject({ type: 'NOMBRE', valeurMesuree: 6n, seuil: 5n, taux: 120, violee: true });
    const cinquieme = une(mesurer(R_NB_AGENCE_HEURE, AGENCE, ctx({ montant: 10_005n, compteur: compteur(4, 40_000n) })));
    expect(cinquieme).toMatchObject({ valeurMesuree: 5n, taux: 100, violee: false });
  });

  it('s13 : GN 4 000 000 / 5 000 000 → 80, non violée (aurait dépassé le plafond CI de 500 000)', () => {
    const c = ctx({ montant: 4_000_000n, compteur: compteur(0, 0n) });
    expect(une(mesurer(R_CUMUL_JOUR_NUMERO_GN, TEL, c))).toMatchObject({ taux: 80, violee: false });
    expect(une(mesurer(R_CUMUL_JOUR_NUMERO, TEL, c))).toMatchObject({ taux: 800, violee: true });
  });
});

describe('mesurer — bornes', () => {
  const plafond = regle({ code: 'R_X', montantMax: 300_000n });

  it('valeur = seuil → conforme, taux 100', () => {
    expect(une(mesurer(plafond, TEL, ctx({ montant: 300_000n })))).toMatchObject({ taux: 100, violee: false });
  });
  it('seuil + 1 → violée, taux 100 (floor : le verdict ne se lit pas sur le taux)', () => {
    expect(une(mesurer(plafond, TEL, ctx({ montant: 300_001n })))).toMatchObject({ taux: 100, violee: true });
  });
  it('seuil - 1 → conforme, taux 99 (99,9996 tronqué)', () => {
    expect(une(mesurer(plafond, TEL, ctx({ montant: 299_999n })))).toMatchObject({ taux: 99, violee: false });
  });
  it('99,99 % → 99', () => {
    const r = regle({ code: 'R_Y', montantMax: 10_000n });
    expect(une(mesurer(r, TEL, ctx({ montant: 9_999n })))).toMatchObject({ taux: 99, violee: false });
  });
  it('montant 0 → taux 0', () => {
    expect(une(mesurer(plafond, TEL, ctx({ montant: 0n }))).taux).toBe(0);
  });
  it('montants au-delà de Number.MAX_SAFE_INTEGER : calcul exact en BigInt', () => {
    const grand = 10n ** 18n;
    const r = regle({ code: 'R_Z', montantMax: grand });
    expect(une(mesurer(r, TEL, ctx({ montant: grand + 1n })))).toMatchObject({ taux: 100, violee: true });
    expect(une(mesurer(r, TEL, ctx({ montant: grand })))).toMatchObject({ taux: 100, violee: false });
  });

  describe('délai', () => {
    it.each([
      [9_999, true, 9n],
      [10_000, false, 10n],
      [10_001, false, 10n],
      [0, true, 0n],
      [9_000, true, 9n],
    ])('écart %i ms → violée=%s, valeur mesurée %s s (floor)', (ecartMs, violee, secondes) => {
      const m = une(mesurer(R_DELAI_NUMERO, TEL, ctx({ montant: 1n, derniereOperation: avant(ecartMs) })));
      expect(m.violee).toBe(violee);
      expect(m.valeurMesuree).toBe(secondes);
      expect(m.seuil).toBe(10n);
      expect(m.taux).toBeNull();
    });

    it('écart négatif (dernière opération postérieure à l\'instant) → violation', () => {
      const m = une(mesurer(R_DELAI_NUMERO, TEL, ctx({ montant: 1n, derniereOperation: avant(-2_000) })));
      expect(m.violee).toBe(true);
      expect(m.taux).toBeNull();
      expect(m.seuil).toBe(10n);
      expect(m.valeurMesuree).toBe(0n); // jamais négatif dans la réponse (AGENTS.md §12, choix 8)
    });
  });

  describe('structure des mesures', () => {
    it('règle multi-plafonds → une mesure par plafond, dans l\'ordre montant, nombre, cumul, série, délai', () => {
      const complete = regle({ code: 'R_COMPLETE', montantMax: 100n, nbMax: 10, cumulMax: 1_000n, serieMax: 3, delaiSecondes: 10 });
      const mesures = mesurer(
        complete,
        TEL,
        ctx({ montant: 50n, compteur: compteur(1, 200n), serie: 1, derniereOperation: avant(60_000) }),
      );
      expect(mesures.map((m) => m.type)).toEqual(['MONTANT', 'NOMBRE', 'CUMUL', 'SERIE', 'DELAI']);
      expect(mesures.map((m) => m.valeurMesuree)).toEqual([50n, 2n, 250n, 2n, 60n]);
      expect(mesures.map((m) => m.seuil)).toEqual([100n, 10n, 1_000n, 3n, 10n]);
      expect(mesures.map((m) => m.taux)).toEqual([50, 20, 25, 66, null]);
      expect(mesures.every((m) => !m.violee && m.regle === complete && m.cible === TEL)).toBe(true);
    });

    it('montantMax + cumulMax → deux mesures, montant puis cumul, indépendantes', () => {
      const r = regle({ code: 'R_DEUX', montantMax: 100n, cumulMax: 150n });
      const mesures = mesurer(r, TEL, ctx({ montant: 100n, compteur: compteur(0, 100n) }));
      expect(mesures.map((m) => [m.type, m.violee])).toEqual([
        ['MONTANT', false],
        ['CUMUL', true],
      ]);
    });

    it('règle sans plafond (ex. règle technique liste noire) → aucune mesure', () => {
      expect(mesurer(regle({ code: 'R_LISTE_NOIRE_CI', cible: null }), TEL, ctx({ montant: 10n }))).toEqual([]);
    });

    it('le délai seul ne requiert ni compteur ni série', () => {
      expect(() => mesurer(R_DELAI_NUMERO, TEL, ctx({ montant: 1n }))).not.toThrow();
    });
  });

  describe('données manquantes → erreur (jamais d\'autorisation)', () => {
    it('nbMax sans compteur', () => {
      expect(() => mesurer(R_NB_AGENCE_HEURE, AGENCE, ctx({ montant: 1n }))).toThrow('R_NB_AGENCE_HEURE');
    });
    it('cumulMax sans compteur', () => {
      expect(() => mesurer(R_CUMUL_JOUR_NUMERO, TEL, ctx({ montant: 1n }))).toThrow('R_CUMUL_JOUR_NUMERO');
    });
    it('serieMax sans série', () => {
      expect(() => mesurer(R_SERIE_AGENCE, AGENCE, ctx({ montant: 1n }))).toThrow('R_SERIE_AGENCE');
    });
    it('montantMax seul : aucun compteur requis', () => {
      expect(() => mesurer(R_PAYOUT_MAX, TEL, ctx({ montant: 1n }))).not.toThrow();
    });
  });
});

describe('mesurer — écart au profil habituel (évolution du 04/12/2026)', () => {
  const R_ECART = regle({
    code: 'R_ECART_PROFIL_DEMO', perimetre: 'PAYIN', periode: null, consequence: 'ALERTER', facteurProfil: 300, fenetreJours: 30, historiqueMin: 3,
  });
  const profil = (nb: number, somme: bigint) => ({ nb, somme });

  it.each([0, 1, 2])('historique de %i transaction(s) < 3 → NON_APPLICABLE (valeur = historique, seuil = minimum, taux null)', (nb) => {
    const m = une(mesurer(R_ECART, TEL, ctx({ montant: 1_000_000n, profil: profil(nb, BigInt(nb) * 20_000n) })));
    expect(m).toMatchObject({ type: 'ECART', valeurMesuree: BigInt(nb), seuil: 3n, taux: null, violee: false, nonApplicable: true });
  });

  it('historique minimal atteint pile (3) → mesuré : seuil = 300 % de la moyenne 20 000 = 60 000', () => {
    const p = profil(3, 60_000n);
    expect(une(mesurer(R_ECART, TEL, ctx({ montant: 60_000n, profil: p })))).toEqual({
      regle: R_ECART, cible: TEL, type: 'ECART', valeurMesuree: 60_000n, seuil: 60_000n, taux: 100, violee: false, profil: p,
    });
    expect(une(mesurer(R_ECART, TEL, ctx({ montant: 61_000n, profil: p })))).toMatchObject({ seuil: 60_000n, taux: 101, violee: true });
  });

  it('arrondi entier : somme 60 001, facteur 150, 3 transactions → seuil floor(30 000,5) = 30 000 ; 30 001 violé, 30 000 conforme', () => {
    const r = { ...R_ECART, facteurProfil: 150 };
    const p = profil(3, 60_001n);
    expect(une(mesurer(r, TEL, ctx({ montant: 30_001n, profil: p })))).toMatchObject({ seuil: 30_000n, violee: true, taux: 100 });
    expect(une(mesurer(r, TEL, ctx({ montant: 30_000n, profil: p })))).toMatchObject({ seuil: 30_000n, violee: false, taux: 100 });
  });

  it('pas de flottant : grands montants exacts (somme 3 × 999 999 999 999, facteur 9999)', () => {
    const p = profil(3, 2_999_999_999_997n);
    expect(une(mesurer({ ...R_ECART, facteurProfil: 9999 }, TEL, ctx({ montant: 1n, profil: p })))).toMatchObject({ seuil: 99_989_999_999_900n, violee: false });
  });

  it('profil absent pour une règle d’écart → erreur (jamais d’autorisation silencieuse)', () => {
    expect(() => mesurer(R_ECART, TEL, ctx({ montant: 1n }))).toThrow('profil non mesuré');
  });

  it('règle d’écart incomplète → erreur', () => {
    expect(() => mesurer({ ...R_ECART, historiqueMin: null }, TEL, ctx({ montant: 1n, profil: profil(3, 3n) }))).toThrow('incomplète');
  });

  it('règle sans écart : aucune mesure ÉCART, profil ignoré', () => {
    expect(mesurer(R_CUMUL_JOUR_NUMERO, TEL, ctx({ montant: 1n, compteur: compteur(0, 0n), profil: profil(3, 3n) })).map((m) => m.type)).toEqual(['CUMUL']);
  });
});
