import { validerEnv } from './env.js';

const URL = 'postgresql://u:p@localhost:5432/aml';
const CLE = 'cle-valide-0123456789';

describe('validerEnv', () => {
  it('accepte une configuration complète et découpe API_KEYS', () => {
    const env = validerEnv({ DATABASE_URL: URL, API_KEYS: ` ${CLE} , autre-cle-0123456789 `, PORT: '4000' });
    expect(env).toEqual({ DATABASE_URL: URL, API_KEYS: [CLE, 'autre-cle-0123456789'], PORT: 4000 });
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

  it('refuse un PORT invalide', () => {
    expect(() => validerEnv({ DATABASE_URL: URL, API_KEYS: CLE, PORT: 'abc' })).toThrow(/PORT/);
  });
});
