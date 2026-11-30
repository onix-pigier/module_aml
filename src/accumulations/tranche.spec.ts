import { cleTranche } from './tranche.js';

describe('cleTranche', () => {
  const instant = new Date('2026-11-26T10:42:17Z');

  it('produit les clés du dictionnaire des données', () => {
    expect(cleTranche('HEURE', instant)).toBe('2026112610');
    expect(cleTranche('JOUR', instant)).toBe('20261126');
    expect(cleTranche('SEMAINE', instant)).toBe('2026-W48');
    expect(cleTranche('MOIS', instant)).toBe('202611');
  });

  it("reproduit la tranche horaire de l'annexe 3", () => {
    expect(cleTranche('HEURE', new Date('2026-11-29T10:05:00Z'))).toBe('2026112910');
  });

  it("travaille en UTC quel que soit le fuseau de l'instant fourni", () => {
    // 23 h 30 à UTC−5 = 04 h 30 UTC le lendemain
    const d = new Date('2026-11-26T23:30:00-05:00');
    expect(cleTranche('JOUR', d)).toBe('20261127');
    expect(cleTranche('HEURE', d)).toBe('2026112704');
  });

  it('change de tranche à minuit pile', () => {
    expect(cleTranche('JOUR', new Date('2026-11-26T23:59:59.999Z'))).toBe('20261126');
    expect(cleTranche('JOUR', new Date('2026-11-27T00:00:00.000Z'))).toBe('20261127');
  });

  it("prend l'année ISO de la semaine aux bords d'année", () => {
    // Lundi 29 décembre 2025 appartient à la semaine 1 de 2026
    expect(cleTranche('SEMAINE', new Date('2025-12-29T12:00:00Z'))).toBe('2026-W01');
    // Vendredi 1er janvier 2027 appartient à la semaine 53 de 2026
    expect(cleTranche('SEMAINE', new Date('2027-01-01T12:00:00Z'))).toBe('2026-W53');
    // Dimanche 3 janvier 2027 : encore 2026-W53 ; lundi 4 : 2027-W01
    expect(cleTranche('SEMAINE', new Date('2027-01-03T23:59:59Z'))).toBe('2026-W53');
    expect(cleTranche('SEMAINE', new Date('2027-01-04T00:00:00Z'))).toBe('2027-W01');
  });
});
