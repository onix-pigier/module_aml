import { clesCompteurs, comparerCles, trierCles, type CleCompteur } from './compteurs.js';

const instant = new Date('2026-11-30T10:15:00Z');

describe('clesCompteurs', () => {
  it('8 compteurs par cible : 4 périodes × (type du service + TOUS)', () => {
    const cles = clesCompteurs('CI-TOUCH', 'PAYIN', [{ typeCible: 'TELEPHONE', valeurCible: '+2250700000001' }], instant);
    expect(cles).toHaveLength(8);
    expect(new Set(cles.map((c) => `${c.perimetre} ${c.periode} ${c.tranche}`))).toEqual(
      new Set([
        'PAYIN HEURE 2026113010', 'TOUS HEURE 2026113010',
        'PAYIN JOUR 20261130', 'TOUS JOUR 20261130',
        'PAYIN SEMAINE 2026-W49', 'TOUS SEMAINE 2026-W49',
        'PAYIN MOIS 202611', 'TOUS MOIS 202611',
      ]),
    );
  });

  it('PAYOUT : périmètres PAYOUT et TOUS', () => {
    const cles = clesCompteurs('CI-TOUCH', 'PAYOUT', [{ typeCible: 'AGENCE', valeurCible: 'AG_TOTAL_02' }], instant);
    expect(new Set(cles.map((c) => c.perimetre))).toEqual(new Set(['PAYOUT', 'TOUS']));
  });

  it('un numéro présent en origine et en destination n’est compté qu’une fois', () => {
    const tel = { typeCible: 'TELEPHONE' as const, valeurCible: '+2250700000001' };
    expect(clesCompteurs('CI-TOUCH', 'PAYIN', [tel, tel], instant)).toHaveLength(8);
  });

  it('téléphone + agence : 16 compteurs, triés', () => {
    const cles = clesCompteurs(
      'CI-TOUCH',
      'PAYIN',
      [
        { typeCible: 'TELEPHONE', valeurCible: '+2250700000001' },
        { typeCible: 'AGENCE', valeurCible: 'AG_TOTAL_03' },
      ],
      instant,
    );
    expect(cles).toHaveLength(16);
    for (let i = 1; i < cles.length; i++) expect(comparerCles(cles[i - 1], cles[i])).toBeLessThan(0);
  });
});

describe('trierCles (ordre de verrouillage)', () => {
  const cle = (valeurCible: string, extra: Partial<CleCompteur> = {}): CleCompteur => ({
    paysCode: 'CI-TOUCH', typeCible: 'TELEPHONE', valeurCible, perimetre: 'TOUS', periode: 'JOUR', tranche: '20261130', ...extra,
  });

  it('même ordre quel que soit l’ordre d’arrivée (deux transactions croisées A→B et B→A)', () => {
    const a = cle('+2250700000001');
    const b = cle('+2250700000002');
    expect(trierCles([a, b])).toEqual(trierCles([b, a]));
  });

  it('ordre octet par octet (équivalent COLLATE "C"), pas l’ordre des enums PostgreSQL', () => {
    // En COLLATE "C" : 'AGENCE' < 'PARTENAIRE' < 'TELEPHONE' ; 'HEURE' < 'JOUR' < 'MOIS' < 'SEMAINE'
    const tries = trierCles([
      cle('X', { typeCible: 'TELEPHONE' }),
      cle('X', { typeCible: 'AGENCE' }),
      cle('X', { typeCible: 'PARTENAIRE' }),
    ]);
    expect(tries.map((c) => c.typeCible)).toEqual(['AGENCE', 'PARTENAIRE', 'TELEPHONE']);
    const periodes = trierCles(['SEMAINE', 'HEURE', 'MOIS', 'JOUR'].map((p) => cle('X', { periode: p as CleCompteur['periode'] })));
    expect(periodes.map((c) => c.periode)).toEqual(['HEURE', 'JOUR', 'MOIS', 'SEMAINE']);
  });

  it('retire les doublons', () => {
    expect(trierCles([cle('+2250700000001'), cle('+2250700000001')])).toHaveLength(1);
  });

  it('refuse une valeur non ASCII (l’ordre JS divergerait de PostgreSQL)', () => {
    expect(() => trierCles([cle('AGÉNCE')])).toThrow(RangeError);
    expect(() => trierCles([cle('')])).toThrow(RangeError);
  });
});
