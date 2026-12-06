// Jeu de données initial (données de démonstration, sans paiement réel — mémoire, chap. II §VI-1-g).
// Valeurs : docs/recette.md, section « Jeu de données initial ». Elles doivent reproduire
// exactement les résultats des scénarios de recette (1 à 16 ; 17 : règle d'écart ; 18 et 19 : règles APRÈS).
//
// Exécuté par `npx prisma db seed` (Node exécute le TypeScript directement).
// SQL brut via `pg` : les colonnes portent les noms du MLD (docs/modele.md).
// Idempotent : référentiel et règles mis à jour, associations des règles reconstruites.
import 'dotenv/config';
import pg from 'pg';

type TypeService = 'PAYIN' | 'PAYOUT';
type Perimetre = TypeService | 'TOUS';

const PAYS = [
  { code: 'CI-TOUCH', libelle: "Côte d'Ivoire", devise: 'XOF' },
  { code: 'GN-TOUCH', libelle: 'Guinée', devise: 'GNF' },
];

const SERVICES: { code: string; libelle: string; type: TypeService }[] = [
  { code: 'MTN_CASHIN', libelle: 'MTN Mobile Money — dépôt', type: 'PAYOUT' },
  { code: 'ORANGE_CASHIN', libelle: 'Orange Money — dépôt', type: 'PAYOUT' },
  { code: 'MTN_CASHOUT', libelle: 'MTN Mobile Money — retrait', type: 'PAYIN' },
  { code: 'ORANGE_CASHOUT', libelle: 'Orange Money — retrait', type: 'PAYIN' },
  { code: 'WAVE_PAIEMENT', libelle: 'Wave — paiement marchand', type: 'PAYIN' },
];
const TOUS_SERVICES = SERVICES.map((s) => s.code);

const PARTENAIRES = [
  { code: 'PART_TOTAL', type: 'DISTRIBUTEUR', raisonSociale: 'Total Distribution (démo)' },
  { code: 'PART_B2B_01', type: 'B2B', raisonSociale: 'Marchand B2B 01 (démo)' },
  { code: 'PART_GN_01', type: 'DISTRIBUTEUR', raisonSociale: 'Distributeur Guinée 01 (démo)' },
];

const AGENCES = [
  { code: 'AG_TOTAL_01', libelle: 'Total — agence 01', partenaire: 'PART_TOTAL', statut: 'ACTIF' },
  { code: 'AG_TOTAL_02', libelle: 'Total — agence 02', partenaire: 'PART_TOTAL', statut: 'ACTIF' },
  { code: 'AG_TOTAL_03', libelle: 'Total — agence 03', partenaire: 'PART_TOTAL', statut: 'ACTIF' },
  { code: 'AG_GN_01', libelle: 'Guinée — agence 01', partenaire: 'PART_GN_01', statut: 'ACTIF' },
  { code: 'AG_TOTAL_99', libelle: 'Total — agence 99 (fermée)', partenaire: 'PART_TOTAL', statut: 'INACTIF' },
  // Agence de démonstration de la règle d'écart (scénario 17) : aucun autre scénario ne l'utilise.
  { code: 'AG_TOTAL_04', libelle: 'Total — agence 04 (démo écart)', partenaire: 'PART_TOTAL', statut: 'ACTIF' },
  // Agences de démonstration des règles APRÈS (scénarios 18 et 19).
  { code: 'AG_TOTAL_05', libelle: 'Total — agence 05 (démo APRÈS)', partenaire: 'PART_TOTAL', statut: 'ACTIF' },
  { code: 'AG_TOTAL_06', libelle: 'Total — agence 06 (démo APRÈS)', partenaire: 'PART_TOTAL', statut: 'ACTIF' },
];

interface Regle {
  code: string;
  pays: string;
  famille: 'REGLEMENTAIRE' | 'INTERNE';
  intitule: string;
  perimetre: Perimetre;
  /** AVANT par défaut ; APRES : contrôlée à la confirmation REUSSIE, sur les cumuls confirmés (jamais BLOQUER). */
  moment?: 'AVANT' | 'APRES';
  periode: 'HEURE' | 'JOUR' | 'SEMAINE' | 'MOIS' | null;
  nbMax?: number;
  cumulMax?: number;
  montantMax?: number;
  serieMax?: number;
  delai?: number;
  cible: 'TELEPHONE' | 'AGENCE' | 'PARTENAIRE' | null;
  consequence: 'BLOQUER' | 'BANNIR' | 'ALERTER';
  seuilSig: number | null;
  /** Règle d'écart : pourcentage entier du montant moyen (300 = ×3), fenêtre (jours), historique minimal. */
  ecart?: { facteur: number; fenetre: number; histMin: number };
  services: string[];
  agences?: string[]; // VISER : aucune ligne = toutes les agences
  partenaires?: string[]; // ENCADRER : aucune ligne = tous les partenaires
}

const REGLES: Regle[] = [
  {
    code: 'R_CUMUL_JOUR_NUMERO', pays: 'CI-TOUCH', famille: 'REGLEMENTAIRE',
    intitule: 'Un numéro ne doit pas dépasser 500 000 F cumulés par jour',
    perimetre: 'TOUS', periode: 'JOUR', cumulMax: 500_000, cible: 'TELEPHONE',
    consequence: 'BLOQUER', seuilSig: 80, services: TOUS_SERVICES,
  },
  {
    code: 'R_PAYOUT_MAX', pays: 'CI-TOUCH', famille: 'REGLEMENTAIRE',
    intitule: 'Un PAYOUT ne doit pas dépasser 300 000 F',
    perimetre: 'PAYOUT', periode: 'JOUR', montantMax: 300_000, cible: 'TELEPHONE',
    consequence: 'BLOQUER', seuilSig: 80, services: ['MTN_CASHIN', 'ORANGE_CASHIN'],
  },
  {
    code: 'R_MARCHAND_MAX', pays: 'CI-TOUCH', famille: 'INTERNE',
    intitule: 'Un paiement marchand ne doit pas dépasser 150 000 F',
    perimetre: 'PAYIN', periode: 'JOUR', montantMax: 150_000, cible: 'TELEPHONE',
    consequence: 'BLOQUER', seuilSig: 80, services: ['WAVE_PAIEMENT'],
  },
  {
    code: 'R_INTERDICTION', pays: 'CI-TOUCH', famille: 'REGLEMENTAIRE',
    intitule: 'Toute opération au-delà de 2 000 000 F est interdite',
    perimetre: 'TOUS', periode: 'JOUR', montantMax: 2_000_000, cible: 'TELEPHONE',
    consequence: 'BANNIR', seuilSig: null, services: TOUS_SERVICES,
  },
  {
    code: 'R_DELAI_NUMERO', pays: 'CI-TOUCH', famille: 'INTERNE',
    intitule: 'Au moins 10 secondes entre deux transactions d’un même numéro',
    perimetre: 'TOUS', periode: 'JOUR', delai: 10, cible: 'TELEPHONE',
    consequence: 'BLOQUER', seuilSig: null, services: TOUS_SERVICES,
  },
  {
    code: 'R_SERIE_AGENCE', pays: 'CI-TOUCH', famille: 'INTERNE',
    intitule: 'Une agence ne doit pas répéter plus de 5 fois le même montant de retrait par heure',
    perimetre: 'PAYIN', periode: 'HEURE', serieMax: 5, cible: 'AGENCE',
    consequence: 'BLOQUER', seuilSig: null, services: ['MTN_CASHOUT', 'ORANGE_CASHOUT'],
  },
  {
    code: 'R_NB_AGENCE_HEURE', pays: 'CI-TOUCH', famille: 'INTERNE',
    intitule: 'L’agence AG_TOTAL_03 ne doit pas dépasser 5 retraits par heure',
    perimetre: 'PAYIN', periode: 'HEURE', nbMax: 5, cible: 'AGENCE',
    consequence: 'BLOQUER', seuilSig: null, services: ['MTN_CASHOUT', 'ORANGE_CASHOUT'],
    agences: ['AG_TOTAL_03'],
  },
  {
    code: 'R_CUMUL_JOUR_NUMERO_GN', pays: 'GN-TOUCH', famille: 'REGLEMENTAIRE',
    intitule: 'Un numéro ne doit pas dépasser 5 000 000 GNF cumulés par jour',
    perimetre: 'TOUS', periode: 'JOUR', cumulMax: 5_000_000, cible: 'TELEPHONE',
    consequence: 'BLOQUER', seuilSig: 80, services: TOUS_SERVICES,
  },
  {
    // Démonstration de la règle d'écart (scénario 17) : VISER AG_TOTAL_04 l'isole des scénarios 1 à 16.
    code: 'R_ECART_PROFIL_DEMO', pays: 'CI-TOUCH', famille: 'INTERNE',
    intitule: 'Retrait supérieur à 3 fois la moyenne du numéro',
    perimetre: 'PAYIN', periode: null, cible: 'TELEPHONE',
    consequence: 'ALERTER', seuilSig: null, services: ['MTN_CASHOUT'], agences: ['AG_TOTAL_04'],
    ecart: { facteur: 300, fenetre: 30, histMin: 3 },
  },
  {
    // Démonstration d'une règle APRÈS ALERTER (scénario 18) : VISER AG_TOTAL_05 l'isole des autres scénarios.
    code: 'R_CUMUL_CONFIRME_DEMO', pays: 'CI-TOUCH', famille: 'INTERNE',
    intitule: 'Un numéro ne doit pas dépasser 200 000 F de retraits confirmés par jour',
    perimetre: 'PAYIN', moment: 'APRES', periode: 'JOUR', cumulMax: 200_000, cible: 'TELEPHONE',
    consequence: 'ALERTER', seuilSig: null, services: ['MTN_CASHOUT', 'ORANGE_CASHOUT'], agences: ['AG_TOTAL_05'],
  },
  {
    // Démonstration d'une règle APRÈS BANNIR (scénario 19) : VISER AG_TOTAL_06.
    code: 'R_NB_CONFIRME_DEMO', pays: 'CI-TOUCH', famille: 'INTERNE',
    intitule: 'Un numéro ne doit pas dépasser 2 retraits réussis par heure',
    perimetre: 'PAYIN', moment: 'APRES', periode: 'HEURE', nbMax: 2, cible: 'TELEPHONE',
    consequence: 'BANNIR', seuilSig: null, services: ['MTN_CASHOUT', 'ORANGE_CASHOUT'], agences: ['AG_TOTAL_06'],
  },
  {
    code: 'R_LISTE_NOIRE_CI', pays: 'CI-TOUCH', famille: 'INTERNE',
    intitule: 'Partie inscrite en liste noire (règle technique)',
    perimetre: 'TOUS', periode: null, cible: null,
    consequence: 'BLOQUER', seuilSig: null, services: TOUS_SERVICES,
  },
  {
    code: 'R_LISTE_NOIRE_GN', pays: 'GN-TOUCH', famille: 'INTERNE',
    intitule: 'Partie inscrite en liste noire (règle technique)',
    perimetre: 'TOUS', periode: null, cible: null,
    consequence: 'BLOQUER', seuilSig: null, services: TOUS_SERVICES,
  },
];

/** Le périmètre d'une règle est compatible avec le type des services qu'elle concerne (TOUS si PAYIN et PAYOUT). */
function verifierPerimetres(): void {
  const typeDe = new Map(SERVICES.map((s) => [s.code, s.type]));
  for (const r of REGLES) {
    const types = new Set(r.services.map((c) => typeDe.get(c)));
    if (types.has(undefined)) throw new Error(`${r.code} : service inconnu`);
    const attendu: Perimetre = types.size > 1 ? 'TOUS' : [...types][0]!;
    if (r.perimetre !== attendu) {
      throw new Error(`Périmètre incompatible : ${r.code} a le périmètre ${r.perimetre}, ses services imposent ${attendu}`);
    }
  }
}

verifierPerimetres();

/**
 * Motif d'alerte d'une règle d'écart (255 caractères au plus, motif_Al) : vérifié dans le pire cas
 * (numéro E.164 de 15 caractères, montants de 15 chiffres) pour que l'explication ne soit jamais tronquée.
 */
function verifierMotifsEcart(): void {
  const montant = '9'.repeat(15);
  for (const r of REGLES) {
    if (!r.ecart) continue;
    const motif =
      `[${r.code}] ${r.intitule} — TELEPHONE +${'9'.repeat(14)} — Montant comparé au profil habituel : ${montant} pour un maximum de ${montant}` +
      ` (${r.ecart.facteur} % de la moyenne ${montant}, ${'9'.repeat(6)} réussies en ${r.ecart.fenetre} j)`;
    if (motif.length > 255) throw new Error(`${r.code} : motif d'alerte de ${motif.length} caractères (255 au plus) : raccourcir l'intitulé`);
  }
}

verifierMotifsEcart();

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query('BEGIN');

  for (const p of PAYS) {
    await client.query(
      `INSERT INTO pays ("code_Pays", "lib_Pays", "dev_Pays", "stat_Pays") VALUES ($1, $2, $3, 'ACTIF')
       ON CONFLICT ("code_Pays") DO UPDATE
         SET "lib_Pays" = EXCLUDED."lib_Pays", "dev_Pays" = EXCLUDED."dev_Pays", "stat_Pays" = 'ACTIF'`,
      [p.code, p.libelle, p.devise],
    );
  }

  for (const s of SERVICES) {
    await client.query(
      `INSERT INTO service ("code_Serv", "lib_Serv", "type_Serv", "regime_Serv", "stat_Serv")
       VALUES ($1, $2, $3, 'MONNAIE_ELECTRONIQUE', 'ACTIF')
       ON CONFLICT ("code_Serv") DO UPDATE
         SET "lib_Serv" = EXCLUDED."lib_Serv", "type_Serv" = EXCLUDED."type_Serv",
             "regime_Serv" = EXCLUDED."regime_Serv", "stat_Serv" = 'ACTIF'`,
      [s.code, s.libelle, s.type],
    );
  }

  for (const p of PARTENAIRES) {
    await client.query(
      `INSERT INTO partenaire_reseau ("code_Part", "type_Part", "rais_Part", "stat_Part")
       VALUES ($1, $2, $3, 'ACTIF')
       ON CONFLICT ("code_Part") DO UPDATE
         SET "type_Part" = EXCLUDED."type_Part", "rais_Part" = EXCLUDED."rais_Part", "stat_Part" = 'ACTIF'`,
      [p.code, p.type, p.raisonSociale],
    );
  }

  for (const a of AGENCES) {
    await client.query(
      `INSERT INTO agence ("code_Ag", "lib_Ag", "stat_Ag", "code_Part") VALUES ($1, $2, $3, $4)
       ON CONFLICT ("code_Ag") DO UPDATE
         SET "lib_Ag" = EXCLUDED."lib_Ag", "stat_Ag" = EXCLUDED."stat_Ag", "code_Part" = EXCLUDED."code_Part"`,
      [a.code, a.libelle, a.statut, a.partenaire],
    );
  }

  for (const r of REGLES) {
    await client.query(
      `INSERT INTO regle_aml ("code_Reg", "fam_Reg", "int_Reg", "perim_Reg", "moment_Reg", "period_Reg",
         "nbMax_Reg", "cumMax_Reg", "montMax_Reg", "serie_Reg", "delai_Reg", "cible_Reg", "conseq_Reg",
         "seuilSig_Reg", "stat_Reg", "code_Pays", "facteur_Reg", "fenetre_Reg", "histMin_Reg")
       VALUES ($1, $2, $3, $4, $18, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'ACTIF', $14, $15, $16, $17)
       ON CONFLICT ("code_Reg") DO UPDATE SET
         "fam_Reg" = EXCLUDED."fam_Reg", "int_Reg" = EXCLUDED."int_Reg", "perim_Reg" = EXCLUDED."perim_Reg",
         "moment_Reg" = EXCLUDED."moment_Reg", "period_Reg" = EXCLUDED."period_Reg", "nbMax_Reg" = EXCLUDED."nbMax_Reg",
         "cumMax_Reg" = EXCLUDED."cumMax_Reg", "montMax_Reg" = EXCLUDED."montMax_Reg",
         "serie_Reg" = EXCLUDED."serie_Reg", "delai_Reg" = EXCLUDED."delai_Reg", "cible_Reg" = EXCLUDED."cible_Reg",
         "conseq_Reg" = EXCLUDED."conseq_Reg", "seuilSig_Reg" = EXCLUDED."seuilSig_Reg", "stat_Reg" = 'ACTIF',
         "code_Pays" = EXCLUDED."code_Pays", "facteur_Reg" = EXCLUDED."facteur_Reg",
         "fenetre_Reg" = EXCLUDED."fenetre_Reg", "histMin_Reg" = EXCLUDED."histMin_Reg"`,
      [
        r.code, r.famille, r.intitule, r.perimetre, r.periode,
        r.nbMax ?? null, r.cumulMax ?? null, r.montantMax ?? null, r.serieMax ?? null, r.delai ?? null,
        r.cible, r.consequence, r.seuilSig, r.pays,
        r.ecart?.facteur ?? null, r.ecart?.fenetre ?? null, r.ecart?.histMin ?? null, r.moment ?? 'AVANT',
      ],
    );
    for (const table of ['concerner', 'viser', 'encadrer']) {
      await client.query(`DELETE FROM ${table} WHERE "code_Reg" = $1`, [r.code]);
    }
    for (const s of r.services) {
      await client.query(`INSERT INTO concerner ("code_Reg", "code_Serv") VALUES ($1, $2)`, [r.code, s]);
    }
    for (const a of r.agences ?? []) {
      await client.query(`INSERT INTO viser ("code_Reg", "code_Ag") VALUES ($1, $2)`, [r.code, a]);
    }
    for (const p of r.partenaires ?? []) {
      await client.query(`INSERT INTO encadrer ("code_Reg", "code_Part") VALUES ($1, $2)`, [r.code, p]);
    }
  }

  await client.query('COMMIT');
  console.log(
    `Seed : ${PAYS.length} pays, ${SERVICES.length} services, ${PARTENAIRES.length} partenaires, ` +
      `${AGENCES.length} agences, ${REGLES.length} règles.`,
  );
} catch (err) {
  await client.query('ROLLBACK');
  throw err;
} finally {
  await client.end();
}
