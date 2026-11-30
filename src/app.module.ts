import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { createObserveModule } from '@nestjs/observe';
import { AccumulationsModule } from './accumulations/accumulations.module.js';
import { AdminModule } from './admin/admin.module.js';
import { AlertesModule } from './alertes/alertes.module.js';
import { ApiKeyGuard } from './auth/api-key.guard.js';
import { FiltreErreurs } from './common/erreurs.filter.js';
import { HorlogeModule } from './common/horloge.js';
import { validerEnv } from './config/env.js';
import { ConfirmationsModule } from './confirmations/confirmations.module.js';
import { EvaluationsModule } from './evaluations/evaluations.module.js';
import { ListeNoireModule } from './liste-noire/liste-noire.module.js';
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
    EvaluationsModule,
    ConfirmationsModule,
    ListeNoireModule,
    AlertesModule,
    AdminModule,
  ],
  providers: [
    // useExisting : le guard reste remplaçable dans les tests (overrideProvider).
    ApiKeyGuard,
    { provide: APP_GUARD, useExisting: ApiKeyGuard },
    // Validation des corps déclarant un schéma (Zod, Standard Schema) : forme invalide = 400.
    // Enregistrée comme provider pour s'appliquer aussi dans les tests (qui n'exécutent pas main.ts).
    { provide: APP_PIPE, useClass: StandardSchemaValidationPipe },
    // Erreurs inattendues : journalisées avec un identifiant, 500 ou 503, jamais de verdict (§10).
    { provide: APP_FILTER, useClass: FiltreErreurs },
  ],
})
export class AppModule {}
