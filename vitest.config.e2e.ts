import { defineConfig } from 'vitest/config';

// La recette tourne sur une vraie base PostgreSQL DÉDIÉE (aml_test, même serveur que le
// docker compose) : elle remet les données transactionnelles à zéro et ne doit jamais
// toucher la base de développement (aml). Garde-fou dans test/global-setup.ts.
// Les variables sont posées avant l'import d'AppModule ; elles priment sur le fichier .env.
export const CLE_API_TEST = 'cle-api-recette-0123456789';
export const URL_BASE_TEST =
  process.env.TEST_DATABASE_URL ?? 'postgresql://aml:aml_dev@127.0.0.1:5436/aml_test?schema=public';

export default defineConfig({
  test: {
    globals: true,
    include: ['test/**/*.e2e-spec.ts', 'test/**/*.int-spec.ts'],
    // Migrations + seed une fois avant la recette.
    globalSetup: ['./test/global-setup.ts'],
    // Les scénarios partagent la base : un fichier à la fois.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      DATABASE_URL: URL_BASE_TEST,
      API_KEYS: CLE_API_TEST,
      // Minuteur d'expiration désactivé : la recette pilote l'horloge et appelle la route elle-même.
      EXPIRATION_INTERVALLE_SECONDES: '0',
    },
  },
});
