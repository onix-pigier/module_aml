// Test lancé par la configuration Vitest de la racine (`npm test`) : fonctions pures de /admin.
import type { Inscription, ResultatReinitialisation } from './api';
import {
  cibleInscription,
  periodesEnAvant,
  tronquerMilieu,
  etapeLevee,
  formatCible,
  formatDateHeure,
  formatMontant,
  formatNombre,
  formatPlafond,
  lireCause,
  lireMotif,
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
    expect(formatCible('PARTENAIRE PART_TOTAL')).toBe('Réseau PART_TOTAL');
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

// Motifs réels produits par le serveur (npm run demo:donnees), format de src/evaluations/alertes-regles.ts.
const MOTIF_NOMBRE =
  '[R_NB_CONFIRME_DEMO] Un numéro ne doit pas dépasser 2 retraits réussis par heure — TELEPHONE +2250791689320 — Nombre de transactions : 3 pour un maximum de 2';
const MOTIF_ECART =
  '[R_ECART_PROFIL_DEMO] Retrait supérieur à 3 fois la moyenne du numéro — TELEPHONE +2250798560237 — Montant comparé au profil habituel : 61000 pour un maximum de 60000 (300 % de la moyenne 20000, 3 réussies en 30 j)';
const MOTIF_LISTE_NOIRE =
  '[R_LISTE_NOIRE_CI] Partie inscrite en liste noire (règle technique) — IDENTITE KONE AYA — inscription cmxazc2yb0001lxijecuqxook : Règle R_NB_CONFIRME_DEMO : bannissement automatique';

describe('lireMotif — motif d’alerte découpé en règle, cible et constat', () => {
  it('mesure de nombre : constat lisible, sans « pour un maximum de »', () => {
    expect(lireMotif(MOTIF_NOMBRE)).toEqual({
      regle: 'R_NB_CONFIRME_DEMO',
      intitule: 'Un numéro ne doit pas dépasser 2 retraits réussis par heure',
      cible: 'Téléphone +2250791689320',
      constat: 'Nombre de transactions : 3 pour 2 au plus',
      precision: null,
    });
  });
  it('écart au profil : montants groupés, profil habituel en précision', () => {
    expect(lireMotif(MOTIF_ECART)).toMatchObject({
      constat: `Montant comparé au profil habituel : ${formatNombre(61000)} pour ${formatNombre(60000)} au plus`,
      precision: `300 % de la moyenne ${formatNombre(20000)}, 3 réussies en 30 j`,
    });
  });
  it('délai minimal : unité en secondes sur les valeurs, « au moins »', () => {
    expect(lireMotif('[R_DELAI_NUMERO] Délai minimal — TELEPHONE +2250701020304 — Délai depuis la transaction précédente (s) : 5 pour un minimum de 10')).toMatchObject({
      constat: 'Délai depuis la transaction précédente : 5 s pour 10 s au moins',
    });
  });
  it('partie listée : identité avec espaces, cause reformulée en constat, numéro d’inscription en précision', () => {
    expect(lireMotif(MOTIF_LISTE_NOIRE)).toEqual({
      regle: 'R_LISTE_NOIRE_CI',
      intitule: 'Partie inscrite en liste noire (règle technique)',
      cible: 'Identité KONE AYA',
      constat: 'Bannissement automatique par la règle R_NB_CONFIRME_DEMO',
      precision: 'Inscription n° cmxazc2yb0001lxijecuqxook',
    });
  });
  it('intitulé libre contenant « — CIBLE valeur — » : la seule découpe retenue est celle du serveur', () => {
    // Avec une découpe au premier « — », la cible lue aurait été « Agence X ».
    const motif =
      '[R_LIBRE] Retrait max — AGENCE X — puis contrôle — TELEPHONE +2250701020304 — Montant cumulé : 5 pour un maximum de 3';
    expect(lireMotif(motif)).toMatchObject({
      intitule: 'Retrait max — AGENCE X — puis contrôle',
      cible: 'Téléphone +2250701020304',
      constat: 'Montant cumulé : 5 pour 3 au plus',
    });
  });
  it('libellé de mesure inconnu du serveur : null plutôt qu’une découpe hasardeuse', () => {
    expect(lireMotif('[R] Intitulé — TELEPHONE +2250701020304 — Autre mesure : 5 pour un maximum de 3')).toBeNull();
  });
  it('motif tronqué (255 caractères) ou hors format : null, l’écran l’affiche tel quel', () => {
    expect(lireMotif(`${MOTIF_ECART.slice(0, 254)}…`)).toBeNull();
    expect(lireMotif('Motif libre')).toBeNull();
  });
});

describe('lireCause — cause d’une inscription en liste noire', () => {
  const banni = { origine: 'AUTOMATIQUE' as const, cause: 'Règle R_NB_CONFIRME_DEMO : bannissement automatique', description: MOTIF_NOMBRE };
  it('numéro banni : règle avec son intitulé, constat', () => {
    expect(lireCause(inscription(banni))).toEqual({
      titre: 'Bannissement automatique',
      regle: { code: 'R_NB_CONFIRME_DEMO', intitule: 'Un numéro ne doit pas dépasser 2 retraits réussis par heure' },
      details: ['Nombre de transactions : 3 pour 2 au plus'],
    });
  });
  it('identité bannie avec le numéro : l’écran dit pourquoi un téléphone apparaît', () => {
    expect(lireCause(inscription({ ...banni, typeCible: 'IDENTITE', telephone: null, nom: 'KONE', prenoms: 'AYA' })).details).toEqual([
      'Nombre de transactions : 3 pour 2 au plus',
      "Identité déclarée dans l'opération (Téléphone +2250791689320)",
    ]);
  });
  it('inscription manuelle dont la cause imite un bannissement : jamais affichée comme bannissement automatique', () => {
    expect(
      lireCause(inscription({ origine: 'MANUELLE', cause: 'Règle R_INTERDICTION : bannissement automatique', description: 'Inscription manuelle par awa.kone' })),
    ).toEqual({ titre: 'Règle R_INTERDICTION : bannissement automatique', regle: null, details: ['Inscription manuelle par awa.kone'] });
  });
  it('inscription manuelle : cause saisie, auteur et complément', () => {
    expect(
      lireCause(inscription({ origine: 'MANUELLE', cause: 'Fraude avérée signalée par le partenaire', description: 'Inscription manuelle par awa.kone — signalement du 01/12' })),
    ).toEqual({ titre: 'Fraude avérée signalée par le partenaire', regle: null, details: ['Inscription manuelle par awa.kone', 'signalement du 01/12'] });
  });
  it('description hors format : cause et description telles quelles, origine en tête', () => {
    expect(lireCause(inscription({ origine: 'AUTOMATIQUE', cause: 'Autre cause', description: 'Texte libre' }))).toEqual({
      titre: 'Autre cause',
      regle: null,
      details: ['Automatique', 'Texte libre'],
    });
  });
});

describe('tronquerMilieu', () => {
  it('garde le début et la fin d’un identifiant long', () => {
    expect(tronquerMilieu('cmxbqoy2y0001mjljp1x5sicc')).toBe('cmxbqoy2…x5sicc');
  });
  it('laisse intact un identifiant court', () => {
    expect(tronquerMilieu('DEMO-S17-12')).toBe('DEMO-S17-12');
    expect(tronquerMilieu('123456789012345')).toBe('123456789012345');
  });
});

describe('periodesEnAvant', () => {
  it('met en avant les périodes visées par un plafond et replie les autres, dans l’ordre heure → mois', () => {
    expect(periodesEnAvant([{ periode: 'JOUR' }])).toEqual({ enAvant: ['JOUR'], repliees: ['HEURE', 'SEMAINE', 'MOIS'] });
    expect(periodesEnAvant([{ periode: 'MOIS' }, { periode: 'HEURE' }, { periode: 'MOIS' }])).toEqual({ enAvant: ['HEURE', 'MOIS'], repliees: ['JOUR', 'SEMAINE'] });
  });
  it('sans plafond, affiche les quatre périodes sans en replier', () => {
    expect(periodesEnAvant([])).toEqual({ enAvant: ['HEURE', 'JOUR', 'SEMAINE', 'MOIS'], repliees: [] });
  });
});
