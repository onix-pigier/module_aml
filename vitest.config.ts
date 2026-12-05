import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    // interface-admin/lib : fonctions pures de l'interface /admin (sans dépendance de test propre).
    include: ['src/**/*.spec.ts', 'interface-admin/lib/**/*.spec.ts'],
  },
});
