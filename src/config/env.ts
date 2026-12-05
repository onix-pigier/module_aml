// Validation des variables d'environnement au démarrage : une configuration
// invalide empêche l'application de démarrer (jamais de fonctionnement dégradé).

export interface Env {
  DATABASE_URL: string;
  /** Clés d'API des plateformes appelantes, séparées par des virgules. */
  API_KEYS: string[];
  PORT: number;
  /** Connexions maximales du pool PostgreSQL. */
  DB_POOL_MAX: number;
  /** Attente maximale d'une connexion libre pour ouvrir une transaction (ms). */
  DB_TX_MAX_WAIT_MS: number;
  /** Durée maximale d'une transaction interactive (ms). */
  DB_TX_TIMEOUT_MS: number;
  /** Attente maximale d'un verrou de ligne (ms) : au-delà, erreur → 503, jamais d'autorisation. */
  DB_LOCK_TIMEOUT_MS: number;
  /** Durée de vie d'une réservation provisoire avant expiration (s). [validé] 900 s : surcompter vaut mieux que sous-compter. */
  RESERVATION_TTL_SECONDES: number;
  /** Intervalle du minuteur qui libère les réservations expirées (s) ; 0 = minuteur désactivé (route seule). */
  EXPIRATION_INTERVALLE_SECONDES: number;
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

  const entier = (nom: string, defaut: number, min: number, max: number): number => {
    const v = brut[nom];
    const n = v === undefined || v === '' ? defaut : Number(v);
    if (!Number.isInteger(n) || n < min || n > max) {
      erreurs.push(`${nom} doit être un entier entre ${min} et ${max}`);
    }
    return n;
  };

  const env: Env = {
    DATABASE_URL: databaseUrl,
    API_KEYS: apiKeys,
    PORT: entier('PORT', 3000, 1, 65535),
    DB_POOL_MAX: entier('DB_POOL_MAX', 10, 1, 200),
    DB_TX_MAX_WAIT_MS: entier('DB_TX_MAX_WAIT_MS', 5000, 100, 60_000),
    DB_TX_TIMEOUT_MS: entier('DB_TX_TIMEOUT_MS', 5000, 100, 60_000),
    DB_LOCK_TIMEOUT_MS: entier('DB_LOCK_TIMEOUT_MS', 3000, 100, 60_000),
    RESERVATION_TTL_SECONDES: entier('RESERVATION_TTL_SECONDES', 900, 1, 7 * 24 * 3600),
    EXPIRATION_INTERVALLE_SECONDES: entier('EXPIRATION_INTERVALLE_SECONDES', 60, 0, 24 * 3600),
  };

  if (env.DB_LOCK_TIMEOUT_MS >= env.DB_TX_TIMEOUT_MS) {
    erreurs.push('DB_LOCK_TIMEOUT_MS doit être inférieur à DB_TX_TIMEOUT_MS');
  }

  if (erreurs.length > 0) {
    // Ne jamais inclure les valeurs : elles peuvent contenir des secrets.
    throw new Error(`Configuration invalide : ${erreurs.join(' ; ')}`);
  }
  return env;
}
