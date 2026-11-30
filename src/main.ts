import { ConsoleLogger, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule, ObserveInstrument } from './app.module.js';
import type { Env } from './config/env.js';
import { publierDocumentation } from './documentation/openapi.js';

const logger = new Logger('Processus');

// Erreur hors requête : journalisée, puis arrêt (l'orchestrateur relance) plutôt qu'un état incertain.
process.on('unhandledRejection', (raison) => {
  logger.fatal(`Promesse rejetée non gérée : ${String(raison)}`, raison instanceof Error ? raison.stack : undefined);
  process.exit(1);
});
process.on('uncaughtException', (erreur) => {
  logger.fatal(`Exception non rattrapée : ${erreur.message}`, erreur.stack);
  process.exit(1);
});

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    instrument: ObserveInstrument,
    // Production : une ligne JSON par événement sur la sortie standard, collectée par la plateforme.
    logger: new ConsoleLogger({ json: process.env.NODE_ENV === 'production' }),
  });
  app.enableShutdownHooks();
  publierDocumentation(app);
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  await app.listen(config.get('PORT', { infer: true }));
}
await bootstrap();
