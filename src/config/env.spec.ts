import { validerEnv } from './env.js';

const URL = 'postgresql://u:p@localhost:5432/aml';
const CLE = 'cle-valide-0123456789';

describe('validerEnv', () => {
  it('accepte une configuration complète et découpe API_KEYS', () => {
    const env = validerEnv({ DATABASE_URL: URL, API_KEYS: ` ${CLE} , autre-cle-0123456789 `, PORT: '4000' });
    expect(env).toMatchObject({ DATABASE_URL: URL, API_KEYS: [CLE, 'autre-cle-0123456789'], PORT: 4000 });
  });

  it('PORT vaut 3000 par défaut', () => {
    expect(validerEnv({ DATABASE_URL: URL, API_KEYS: CLE }).PORT).toBe(3000);
  });

  it('refuse le démarrage sans clé d’API', () => {
    expect(() => validerEnv({ DATABASE_URL: URL })).toThrow(/API_KEYS/);
    expect(() => validerEnv({ DATABASE_URL: URL, API_KEYS: ' , ' })).toThrow(/API_KEYS/);
  });

  it('refuse une clé trop courte sans divulguer sa valeur', () => {
    expect(() => validerEnv({ DATABASE_URL: URL, API_KEYS: 'secret' })).toThrow(/16 caractères/);
    expect(() => validerEnv({ DATABASE_URL: URL, API_KEYS: 'secret' })).not.toThrow(/secret/);
  });

  it('refuse une URL de base absente ou non PostgreSQL', () => {
    expect(() => validerEnv({ API_KEYS: CLE })).toThrow(/DATABASE_URL/);
    expect(() => validerEnv({ DATABASE_URL: 'mysql://x', API_KEYS: CLE })).toThrow(/DATABASE_URL/);
  });

  it('minuteur d’expiration : 60 s par défaut, 0 accepté (désactivé), négatif ou non entier refusé', () => {
    expect(validerEnv({ DATABASE_URL: URL, API_KEYS: CLE }).EXPIRATION_INTERVALLE_SECONDES).toBe(60);
    expect(validerEnv({ DATABASE_URL: URL, API_KEYS: CLE, EXPIRATION_INTERVALLE_SECONDES: '0' }).EXPIRATION_INTERVALLE_SECONDES).toBe(0);
    expect(() => validerEnv({ DATABASE_URL: URL, API_KEYS: CLE, EXPIRATION_INTERVALLE_SECONDES: '-1' })).toThrow(/EXPIRATION_INTERVALLE_SECONDES/);
    expect(() => validerEnv({ DATABASE_URL: URL, API_KEYS: CLE, EXPIRATION_INTERVALLE_SECONDES: '1.5' })).toThrow(/EXPIRATION_INTERVALLE_SECONDES/);
  });

  it('refuse un PORT invalide', () => {
    expect(() => validerEnv({ DATABASE_URL: URL, API_KEYS: CLE, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('valeurs techniques par défaut du pool et des transactions', () => {
    expect(validerEnv({ DATABASE_URL: URL, API_KEYS: CLE })).toMatchObject({
      DB_POOL_MAX: 10,
      DB_TX_MAX_WAIT_MS: 5000,
      DB_TX_TIMEOUT_MS: 5000,
      DB_LOCK_TIMEOUT_MS: 3000,
      RESERVATION_TTL_SECONDES: 900,
    });
  });

  it('refuse un délai de verrou supérieur ou égal à la durée de transaction', () => {
    expect(() =>
      validerEnv({ DATABASE_URL: URL, API_KEYS: CLE, DB_LOCK_TIMEOUT_MS: '5000', DB_TX_TIMEOUT_MS: '5000' }),
    ).toThrow(/DB_LOCK_TIMEOUT_MS/);
  });

  it('refuse un pool ou un TTL invalide', () => {
    expect(() => validerEnv({ DATABASE_URL: URL, API_KEYS: CLE, DB_POOL_MAX: '0' })).toThrow(/DB_POOL_MAX/);
    expect(() => validerEnv({ DATABASE_URL: URL, API_KEYS: CLE, RESERVATION_TTL_SECONDES: '1.5' })).toThrow(
      /RESERVATION_TTL_SECONDES/,
    );
  });
});
