import { defineConfig } from 'vitest/config';

// La recette tourne sur une vraie base PostgreSQL (docker compose, port 5436 par défaut).
// Les variables sont posées avant l'import d'AppModule ; elles priment sur le fichier .env.
export const CLE_API_TEST = 'cle-api-recette-0123456789';

export default defineConfig({
  test: {
    globals: true,
    include: ['test/**/*.e2e-spec.ts'],
    // Les scénarios partagent la base : un fichier à la fois.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    env: {
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ?? 'postgresql://aml:aml_dev@127.0.0.1:5436/aml?schema=public',
      API_KEYS: CLE_API_TEST,
    },
  },
});
