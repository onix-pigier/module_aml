import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import type { AccumulationsService, ResultatExpiration } from './accumulations.service.js';
import { MinuteurExpiration } from './expiration.minuteur.js';

const AUCUNE: ResultatExpiration = { liberees: 0, references: [], echecs: [] };

function minuteur(intervalle: number, expirer: () => Promise<ResultatExpiration>) {
  const accumulations = { expirer: vi.fn(expirer) };
  const config = { get: () => intervalle } as unknown as ConfigService<Env, true>;
  return { m: new MinuteurExpiration(accumulations as unknown as AccumulationsService, config), expirer: accumulations.expirer };
}

describe('MinuteurExpiration — libération automatique des réservations expirées', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('appelle expirer à chaque intervalle, plus après l’arrêt du module', async () => {
    const { m, expirer } = minuteur(60, async () => AUCUNE);
    m.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(59_999);
    expect(expirer).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(expirer).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(expirer).toHaveBeenCalledTimes(3);
    m.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(expirer).toHaveBeenCalledTimes(3);
  });

  it('0 = désactivé : aucun minuteur, aucun appel', async () => {
    const { m, expirer } = minuteur(0, async () => AUCUNE);
    m.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(24 * 3600 * 1000);
    expect(expirer).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('un passage non terminé fait sauter les suivants (pas de chevauchement)', async () => {
    let terminer: (r: ResultatExpiration) => void = () => {};
    const { m, expirer } = minuteur(1, () => new Promise((resolve) => (terminer = resolve)));
    m.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(expirer).toHaveBeenCalledTimes(1);
    terminer(AUCUNE);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(expirer).toHaveBeenCalledTimes(2);
    m.onModuleDestroy();
  });

  it('une erreur est absorbée et journalisée ; le passage suivant réessaie', async () => {
    const { m, expirer } = minuteur(10, async () => AUCUNE);
    expirer.mockRejectedValueOnce(Object.assign(new Error('base indisponible'), { code: 'P1001' }));
    m.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(10_000);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(expirer).toHaveBeenCalledTimes(2);
    m.onModuleDestroy();
  });

  it('passage() ne lève jamais', async () => {
    const { m } = minuteur(0, async () => Promise.reject(new Error('panne')));
    await expect(m.passage()).resolves.toBeUndefined();
  });
});
