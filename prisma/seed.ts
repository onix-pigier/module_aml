// Jeu de données initial. Exécuté par `npx prisma db seed` (Node exécute le TypeScript directement).
// SQL brut via `pg` : les noms de colonnes sont ceux du MLD (docs/modele.md).
// Idempotent : rejouable sans doublon.
//
// Contenu actuel : référentiel des pays uniquement.
// Services, partenaires, agences et règles AML : ajoutés au module 2 avec les valeurs
// de la recette (AGENTS.md §12, [à confirmer]).
import 'dotenv/config';
import pg from 'pg';

const PAYS = [
  { code: 'CI', libelle: "Côte d'Ivoire", devise: 'XOF' },
  { code: 'GN', libelle: 'Guinée', devise: 'GNF' },
];

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query('BEGIN');
  for (const p of PAYS) {
    await client.query(
      `INSERT INTO pays ("code_Pays", "lib_Pays", "dev_Pays", "stat_Pays")
       VALUES ($1, $2, $3, 'ACTIF')
       ON CONFLICT ("code_Pays") DO UPDATE
         SET "lib_Pays" = EXCLUDED."lib_Pays", "dev_Pays" = EXCLUDED."dev_Pays"`,
      [p.code, p.libelle, p.devise],
    );
  }
  await client.query('COMMIT');
  console.log(`Seed : ${PAYS.length} pays.`);
} catch (err) {
  await client.query('ROLLBACK');
  throw err;
} finally {
  await client.end();
}
