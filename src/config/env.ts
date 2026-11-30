// Validation des variables d'environnement au démarrage : une configuration
// invalide empêche l'application de démarrer (jamais de fonctionnement dégradé).

export interface Env {
  DATABASE_URL: string;
  /** Clés d'API des plateformes appelantes, séparées par des virgules. */
  API_KEYS: string[];
  PORT: number;
}

const LONGUEUR_MIN_CLE = 16;

export function validerEnv(brut: Record<string, unknown>): Env {
  const erreurs: string[] = [];

  const databaseUrl = typeof brut.DATABASE_URL === 'string' ? brut.DATABASE_URL.trim() : '';
  if (!/^postgres(ql)?:\/\//.test(databaseUrl)) {
    erreurs.push('DATABASE_URL doit être une URL postgresql://');
  }

  const apiKeys = (typeof brut.API_KEYS === 'string' ? brut.API_KEYS : '')
    .split(',')
    .map((k) => k.trim())
    .filter((k) => k.length > 0);
  if (apiKeys.length === 0) {
    erreurs.push('API_KEYS doit contenir au moins une clé');
  } else if (apiKeys.some((k) => k.length < LONGUEUR_MIN_CLE)) {
    erreurs.push(`chaque clé de API_KEYS doit faire au moins ${LONGUEUR_MIN_CLE} caractères`);
  }

  const port = brut.PORT === undefined || brut.PORT === '' ? 3000 : Number(brut.PORT);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    erreurs.push('PORT doit être un entier entre 1 et 65535');
  }

  if (erreurs.length > 0) {
    // Ne jamais inclure les valeurs : elles peuvent contenir des secrets.
    throw new Error(`Configuration invalide : ${erreurs.join(' ; ')}`);
  }
  return { DATABASE_URL: databaseUrl, API_KEYS: apiKeys, PORT: port };
}
