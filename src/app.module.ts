import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { createObserveModule } from '@nestjs/observe';
import { AccumulationsModule } from './accumulations/accumulations.module.js';
import { ApiKeyGuard } from './auth/api-key.guard.js';
import { HorlogeModule } from './common/horloge.js';
import { validerEnv } from './config/env.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ReferentielModule } from './referentiel/referentiel.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validerEnv }),
    PrismaModule,
    HorlogeModule,
    ReferentielModule,
    AccumulationsModule,
  ],
  providers: [
    // useExisting : le guard reste remplaçable dans les tests (overrideProvider).
    ApiKeyGuard,
    { provide: APP_GUARD, useExisting: ApiKeyGuard },
  ],
})
export class AppModule {}
