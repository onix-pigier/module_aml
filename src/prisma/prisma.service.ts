import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';
import type { Env } from '../config/env.js';

/** Client transactionnel passé aux traitements qui verrouillent des compteurs. */
export type Tx = Prisma.TransactionClient;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly maxWait: number;
  private readonly timeout: number;
  private readonly lockTimeoutMs: number;

  constructor(config: ConfigService<Env, true>) {
    // Pool dimensionné explicitement (AGENTS.md §12) : une transaction qui n'obtient pas de
    // connexion dans DB_TX_MAX_WAIT_MS échoue (503), elle n'est jamais autorisée.
    const adapter = new PrismaPg({
      connectionString: config.get('DATABASE_URL', { infer: true }),
      max: config.get('DB_POOL_MAX', { infer: true }),
      connectionTimeoutMillis: config.get('DB_TX_MAX_WAIT_MS', { infer: true }),
    });
    super({ adapter });
    this.maxWait = config.get('DB_TX_MAX_WAIT_MS', { infer: true });
    this.timeout = config.get('DB_TX_TIMEOUT_MS', { infer: true });
    this.lockTimeoutMs = config.get('DB_LOCK_TIMEOUT_MS', { infer: true });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  /**
   * Transaction interactive aux délais explicites, avec `lock_timeout` et `statement_timeout`
   * locaux : une attente de verrou ou une instruction trop longue lève une erreur au lieu de
   * garder les verrous (fail-closed).
   * Isolation READ COMMITTED imposée (indépendante du réglage de la base) : chaque instruction
   * lue après un verrou voit les écritures validées par les transactions qui le tenaient.
   */
  enTransaction<T>(traitement: (tx: Tx) => Promise<T>): Promise<T> {
    return this.$transaction(
      async (tx) => {
        // Valeurs entières validées au démarrage (env.ts) : pas d'injection possible.
        await tx.$executeRawUnsafe(`SET LOCAL lock_timeout = '${this.lockTimeoutMs}ms'`);
        await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = '${this.timeout}ms'`);
        return traitement(tx);
      },
      { maxWait: this.maxWait, timeout: this.timeout, isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}
