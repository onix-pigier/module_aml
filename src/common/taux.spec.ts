import { taux, versNombre } from './taux.js';

describe('taux (floor BigInt)', () => {
  it.each([
    [15_000n, 150_000n, 10], // scénario 1
    [15_000n, 500_000n, 3],
    [450_000n, 500_000n, 90], // scénario 2
    [510_000n, 500_000n, 102], // scénario 3
    [400_000n, 300_000n, 133], // scénario 4 : 133,33 → 133
    [450_000n, 300_000n, 150], // annexe 2
    [5n, 5n, 100], // 5/5 reste autorisé
    [6n, 5n, 120], // scénarios 6 et 12
    [15_000n, 2_000_000n, 0], // 0,75 → 0
    [299_999n, 300_000n, 99], // 99,9997 → 99 (jamais arrondi vers le haut)
    [300_001n, 300_000n, 100], // violé (valeur > seuil) mais taux 100 : le verdict ne se lit pas sur le taux
  ])('%s / %s → %i', (valeur, seuil, attendu) => {
    expect(taux(valeur, seuil)).toBe(attendu);
  });

  it('reste exact sur de grands montants (pas de flottant)', () => {
    expect(taux(9_007_199_254_740_993n, 9_007_199_254_740_993n)).toBe(100);
  });

  it('refuse un seuil nul ou négatif et une valeur négative', () => {
    expect(() => taux(1n, 0n)).toThrow(RangeError);
    expect(() => taux(-1n, 10n)).toThrow(RangeError);
  });

  it('versNombre refuse une perte de précision', () => {
    expect(versNombre(42n)).toBe(42);
    expect(() => versNombre(BigInt(Number.MAX_SAFE_INTEGER) + 1n)).toThrow(RangeError);
  });
});
