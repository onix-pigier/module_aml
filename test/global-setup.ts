import { execFileSync } from 'node:child_process';
import { URL_BASE_TEST } from '../vitest.config.e2e.js';

/** Base de recette : migrations appliquées, référentiel et règles du seed chargés. */
export default function setup(): void {
  const env = { ...process.env, DATABASE_URL: URL_BASE_TEST };
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], { env, stdio: 'pipe' });
  execFileSync('node', ['prisma/seed.ts'], { env, stdio: 'pipe' });
}
