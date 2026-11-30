import { execFileSync } from 'node:child_process';
import pg from 'pg';
import { URL_BASE_TEST } from '../vitest.config.e2e.js';

/**
 * Base de recette : créée si besoin, migrations appliquées, référentiel et règles du seed chargés.
 * Garde-fou : la recette efface les données transactionnelles, elle refuse donc de tourner
 * sur une base dont le nom ne contient pas « test » (jamais la base de développement).
 */
export default async function setup(): Promise<void> {
  const url = new URL(URL_BASE_TEST);
  const nomBase = decodeURIComponent(url.pathname.slice(1));
  if (!/test/i.test(nomBase)) {
    throw new Error(`Recette refusée : la base « ${nomBase} » n'est pas une base de test (son nom doit contenir « test »).`);
  }
  if (!/^[a-z0-9_]+$/i.test(nomBase)) {
    throw new Error(`Nom de base de test invalide : « ${nomBase} »`);
  }

  // Création de la base de test si elle n'existe pas (connexion à la base d'administration).
  const admin = new URL(URL_BASE_TEST);
  admin.pathname = '/postgres';
  admin.search = '';
  const client = new pg.Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    const existe = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [nomBase]);
    if (existe.rowCount === 0) await client.query(`CREATE DATABASE "${nomBase}"`);
  } finally {
    await client.end();
  }

  const env = { ...process.env, DATABASE_URL: URL_BASE_TEST };
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], { env, stdio: 'pipe' });
  execFileSync('node', ['prisma/seed.ts'], { env, stdio: 'pipe' });
}
