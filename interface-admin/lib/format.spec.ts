// Test lancé par la configuration Vitest de la racine (`npm test`) : fonctions pures de /admin.
import type { Inscription, ResultatReinitialisation } from './api';
import {
  cibleInscription,
  etapeLevee,
  formatCible,
  formatDateHeure,
  formatMontant,
  formatNombre,
  formatPlafond,
  matriceCompteurs,
  resumeReinitialisation,
  valeurCible,
} from './format';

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

describe('formatCible — un seul libellé par type de cible', () => {
  it('cible renvoyée par l’API : type en français, valeur normalisée conservée', () => {
    expect(formatCible('TELEPHONE +2250505998877')).toBe('Téléphone +2250505998877');
    expect(formatCible('AGENCE AG_TOTAL_01')).toBe('Agence AG_TOTAL_01');
    expect(formatCible('PARTENAIRE PART_TOTAL')).toBe('Partenaire PART_TOTAL');
    expect(valeurCible('TELEPHONE +2250505998877')).toBe('+2250505998877');
  });
  it('format inattendu : rendu tel quel, jamais vidé', () => {
    expect(formatCible('INCONNU X')).toBe('INCONNU X');
    expect(formatCible('')).toBe('');
  });
});

it('formatDateHeure : heure UTC, celle des tranches, quel que soit le fuseau du navigateur', () => {
  expect(formatDateHeure('2026-12-05T21:46:12.000Z')).toBe('05/12/2026 21:46');
});

const grandeurs = (montantCumule: number, nbTransactions = 1) => ({ montantCumule, nbTransactions });
const reinit: ResultatReinitialisation = {
  apercu: true,
  compteurs: [
    // Ordre de l'API : périmètre puis période ; l'écran doit le ranger comme le tableau des cumuls.
    { cible: 'TELEPHONE +2250505998877', perimetre: 'PAYIN', periode: 'JOUR', tranche: '20261205', avant: grandeurs(450_000, 5), apres: grandeurs(0, 0) },
    { cible: 'TELEPHONE +2250505998877', perimetre: 'TOUS', periode: 'JOUR', tranche: '20261205', avant: grandeurs(465_000, 6), apres: grandeurs(60_000, 1) },
    { cible: 'TELEPHONE +2250505998877', perimetre: 'PAYIN', periode: 'HEURE', tranche: '2026120521', avant: grandeurs(120_000, 2), apres: grandeurs(0, 0) },
  ],
};

describe('réinitialisation : même lecture que le tableau des cumuls', () => {
  it('matriceCompteurs : lignes par période (heure avant jour), colonnes PAYIN, PAYOUT, Tous services', () => {
    const m = matriceCompteurs(reinit);
    expect(m.map((l) => l.periode)).toEqual(['HEURE', 'JOUR']);
    expect(m[1]!.tranche).toBe('20261205');
    expect(m[1]!.cellules.map((c) => c?.perimetre ?? null)).toEqual(['PAYIN', null, 'TOUS']);
    expect(m[0]!.cellules.map((c) => c?.perimetre ?? null)).toEqual(['PAYIN', null, null]);
  });
  it('resumeReinitialisation : par période, le compteur Tous services, à défaut le premier présent', () => {
    expect(resumeReinitialisation(reinit)).toEqual([
      { periode: 'HEURE', avant: grandeurs(120_000, 2), apres: grandeurs(0, 0) },
      { periode: 'JOUR', avant: grandeurs(465_000, 6), apres: grandeurs(60_000, 1) },
    ]);
  });
  it('aucun compteur : ni ligne ni résumé', () => {
    expect(matriceCompteurs({ apercu: true, compteurs: [] })).toEqual([]);
    expect(resumeReinitialisation({ apercu: true, compteurs: [] })).toEqual([]);
  });
});

const inscription = (champs: Partial<Inscription>): Inscription => ({
  numero: 'LN-1',
  typeCible: 'TELEPHONE',
  telephone: '+2250701020304',
  agence: null,
  nom: null,
  prenoms: null,
  dateLieuNaissance: null,
  numeroPiece: null,
  cause: 'Règle R_NB_CONFIRME_DEMO : bannissement automatique',
  description: null,
  origine: 'AUTOMATIQUE',
  dateInscription: '2026-12-05T21:00:00.000Z',
  statut: 'ACTIVE',
  validationLevee: null,
  dateLevee: null,
  ...champs,
});

describe('liste noire', () => {
  it('cibleInscription : numéro, agence ou identité normalisée', () => {
    expect(cibleInscription(inscription({}))).toBe('+2250701020304');
    expect(cibleInscription(inscription({ typeCible: 'AGENCE', telephone: null, agence: 'AG_TOTAL_06' }))).toBe('AG_TOTAL_06');
    expect(
      cibleInscription(
        inscription({ typeCible: 'IDENTITE', telephone: null, nom: 'KONE', prenoms: 'AWA', dateLieuNaissance: '12/04/1990, Bouaké', numeroPiece: 'CI00112233' }),
      ),
    ).toBe('KONE AWA · né(e) le 12/04/1990, Bouaké · pièce CI00112233');
  });

  it('etapeLevee : demande sur une inscription active, validation par un second utilisateur seulement (casse ignorée, comme l’API)', () => {
    expect(etapeLevee(inscription({ statut: 'ACTIVE' }), 'awa')).toBe('demander');
    const demandee = inscription({ statut: 'LEVEE_DEMANDEE', validationLevee: 'Awa.Kone' });
    expect(etapeLevee(demandee, 'awa.kone')).toBe('attendre');
    expect(etapeLevee(demandee, ' AWA.KONE ')).toBe('attendre');
    expect(etapeLevee(demandee, 'yao.konan')).toBe('valider');
    expect(etapeLevee(inscription({ statut: 'LEVEE', validationLevee: 'Awa.Kone / yao.konan' }), 'yao.konan')).toBeNull();
  });
});
