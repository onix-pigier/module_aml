import { normaliserTelephone } from './telephone.js';

describe('normaliserTelephone (E.164)', () => {
  it.each([
    ['0505998877', 'CI-TOUCH', '+2250505998877'], // annexe 2
    ['0708112233', 'CI-TOUCH', '+2250708112233'], // annexe 3
    ['07 08 11 22 33', 'CI-TOUCH', '+2250708112233'],
    ['+225 07-08-11-22-33', 'CI-TOUCH', '+2250708112233'],
    ['00225 0505998877', 'CI-TOUCH', '+2250505998877'],
    ['622123456', 'GN-TOUCH', '+224622123456'],
    ['+224 622 12 34 56', 'GN-TOUCH', '+224622123456'],
    ['0505998877', 'ci', '+2250505998877'],
  ])('%s (%s) → %s', (brut, pays, attendu) => {
    expect(normaliserTelephone(brut, pays)).toBe(attendu);
  });

  it('donne la même valeur quelle que soit la saisie (une seule cible par numéro)', () => {
    const saisies = ['0505998877', '05 05 99 88 77', '+2250505998877', '002250505998877'];
    expect(new Set(saisies.map((s) => normaliserTelephone(s, 'CI-TOUCH')))).toEqual(new Set(['+2250505998877']));
  });

  it('un numéro international garde son pays', () => {
    expect(normaliserTelephone('+224 622 12 34 56', 'CI-TOUCH')).toBe('+224622123456');
  });

  it.each([
    ['505998877', 'CI-TOUCH'], // ancien format à 8/9 chiffres
    ['0622123456', 'GN-TOUCH'],
    ['0505998877', 'GN-TOUCH'], // numéro ivoirien lu en Guinée
    ['12345', 'CI-TOUCH'],
    ['', 'CI-TOUCH'],
    ['abc', 'CI-TOUCH'],
  ])('rejette %s (%s)', (brut, pays) => {
    expect(normaliserTelephone(brut, pays)).toBeNull();
  });
});
