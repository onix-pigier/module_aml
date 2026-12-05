// Test lancé par la configuration Vitest de la racine (`npm test`) : fonctions pures de /admin.
import { formatMontant, formatNombre, formatPlafond } from './format';

describe('formatPlafond — nature du plafond donnée par l’API (champ mesure)', () => {
  it('plafond de nombre ≥ 1 000 : affiché en transactions, pas en montant', () => {
    expect(formatPlafond(1500, 'NOMBRE', 'XOF')).toBe(formatNombre(1500));
    expect(formatPlafond(1500, 'NOMBRE', 'XOF')).not.toContain('XOF');
  });
  it('plafond de cumul < 1 000 : affiché en montant, avec la devise', () => {
    expect(formatPlafond(800, 'CUMUL', 'XOF')).toBe(formatMontant(800, 'XOF'));
    expect(formatPlafond(800, 'CUMUL', 'GNF')).toBe('800 GNF');
  });
});
