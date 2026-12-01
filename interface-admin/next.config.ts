import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

/**
 * Interface /admin (docs/api.md chap. V) : export statique (HTML/CSS/JS) servi par l'API Nest sous
 * /admin, à la même origine que l'API (pas de CORS, un seul déployable).
 * En développement (`npm run dev`, port 3001), les appels /aml/v1/* sont relayés vers l'API (port 3000).
 */
const API_DEV = process.env.AML_API_URL ?? 'http://localhost:3000';
// Application autonome (son propre package-lock.json) dans le dépôt de l'API : racine explicite.
const RACINE = fileURLToPath(new URL('.', import.meta.url));

const config: NextConfig =
  process.env.NODE_ENV === 'development'
    ? {
        basePath: '/admin',
        turbopack: { root: RACINE },
        rewrites: async () => [{ source: '/aml/v1/:chemin*', destination: `${API_DEV}/aml/v1/:chemin*`, basePath: false }],
      }
    : { output: 'export', basePath: '/admin', images: { unoptimized: true }, poweredByHeader: false, turbopack: { root: RACINE } };

export default config;
