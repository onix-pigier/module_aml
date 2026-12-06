import { empreinteDemande } from './empreinte.js';
import type { DemandeEvaluation } from './demande.schema.js';

const base: DemandeEvaluation = {
  reference: 'TX-1',
  cleIdempotence: 'TX-1',
  serviceCode: 'MTN_CASHOUT',
  paysCode: 'CI-TOUCH',
  natureOperation: 'CASHOUT',
  montant: 10_000,
  dateHeure: '2026-11-30T10:15:00.000Z',
  numeroOrigine: '0700000001',
  identiteDeclaree: { nom: 'Koné', prenom: 'Awa', dateNaissance: '1990-01-01' },
};

describe('empreinteDemande', () => {
  it('ne dépend pas de l’ordre des champs, y compris imbriqués', () => {
    const inverse = {
      identiteDeclaree: { dateNaissance: '1990-01-01', prenom: 'Awa', nom: 'Koné' },
      numeroOrigine: '0700000001',
      dateHeure: '2026-11-30T10:15:00.000Z',
      montant: 10_000,
      natureOperation: 'CASHOUT',
      paysCode: 'CI-TOUCH',
      serviceCode: 'MTN_CASHOUT',
      cleIdempotence: 'TX-1',
      reference: 'TX-1',
    } as DemandeEvaluation;
    expect(empreinteDemande(inverse)).toBe(empreinteDemande(base));
  });

  it('change dès qu’un champ change (montant, date, identité)', () => {
    const e = empreinteDemande(base);
    expect(empreinteDemande({ ...base, montant: 10_001 })).not.toBe(e);
    expect(empreinteDemande({ ...base, dateHeure: '2026-11-30T10:15:01.000Z' })).not.toBe(e);
    expect(empreinteDemande({ ...base, identiteDeclaree: { ...base.identiteDeclaree!, prenom: 'Aya' } })).not.toBe(e);
  });

  it('un champ facultatif absent ou undefined donne la même empreinte', () => {
    expect(empreinteDemande({ ...base, devise: undefined })).toBe(empreinteDemande(base));
  });

  it('SHA-256 hexadécimal (64 caractères, empreinte_Trans)', () => {
    expect(empreinteDemande(base)).toMatch(/^[0-9a-f]{64}$/);
  });
});
