import { dateFrancaise, normaliserNom } from './identite.js';

describe('normaliserNom', () => {
  it.each([
    ['N’Guessan', 'NGUESSAN'], // apostrophe typographique (scénario 5)
    ["n'guessan", 'NGUESSAN'], // apostrophe droite, minuscules
    ['Élise', 'ELISE'],
    ['ELISE', 'ELISE'],
    ['Aya-Élise', 'AYAELISE'],
    ['  Kouamé   Yao ', 'KOUAMEYAO'],
    ['Ñandú', 'NANDU'],
    ['Koné 2', 'KONE'],
  ])('%s → %s', (brut, attendu) => {
    expect(normaliserNom(brut)).toBe(attendu);
  });

  it('une saisie sans lettre donne une chaîne vide (rejetée par l’appelant)', () => {
    expect(normaliserNom('123 - ’')).toBe('');
  });
});

describe('dateFrancaise', () => {
  it('AAAA-MM-JJ → JJ/MM/AAAA', () => {
    expect(dateFrancaise('1988-03-14')).toBe('14/03/1988');
  });
});
