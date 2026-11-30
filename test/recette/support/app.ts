import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../../src/app.module.js';
import { Horloge } from '../../../src/common/horloge.js';
import { PrismaService } from '../../../src/prisma/prisma.service.js';
import { CLE_API_TEST } from '../../../vitest.config.e2e.js';

/** Instant de départ de la recette : en milieu d'heure, pour rester dans la même tranche HEURE. */
export const DEBUT_RECETTE = new Date('2026-11-30T10:15:00.000Z');

/** Horloge simulée : la recette ne dort jamais, elle avance le temps. */
export class HorlogeSimulee extends Horloge {
  private instant = new Date(DEBUT_RECETTE);

  override maintenant(): Date {
    return new Date(this.instant);
  }
  regler(instant: Date): void {
    this.instant = new Date(instant);
  }
  avancer(secondes: number): void {
    this.instant = new Date(this.instant.getTime() + secondes * 1000);
  }
}

export interface Recette {
  app: INestApplication;
  horloge: HorlogeSimulee;
  prisma: PrismaService;
}

/** Application Nest complète (comme en production), sans port réseau, horloge simulée. */
export async function demarrerApp(): Promise<Recette> {
  const horloge = new HorlogeSimulee();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(Horloge)
    .useValue(horloge)
    .compile();
  const app = moduleRef.createNestApplication();
  await app.init();
  return { app, horloge, prisma: app.get(PrismaService) };
}

/** Appels comme une plateforme : en-tête x-api-key déjà posé. */
export function plateforme(app: INestApplication) {
  const http = app.getHttpServer();
  return {
    get: (url: string) => request(http).get(url).set('x-api-key', CLE_API_TEST),
    post: (url: string, corps?: object) =>
      request(http).post(url).set('x-api-key', CLE_API_TEST).send(corps ?? {}),
  };
}

/**
 * Appels du service conformité : clé d'API + nom de l'utilisateur (AGENTS.md §12).
 * [validé] en-tête `x-utilisateur` (absent = 400).
 */
export function conformite(app: INestApplication, utilisateur: string) {
  const http = app.getHttpServer();
  return {
    get: (url: string) =>
      request(http).get(url).set('x-api-key', CLE_API_TEST).set('x-utilisateur', utilisateur),
    post: (url: string, corps?: object) =>
      request(http)
        .post(url)
        .set('x-api-key', CLE_API_TEST)
        .set('x-utilisateur', utilisateur)
        .send(corps ?? {}),
  };
}

/**
 * Remise à zéro des données transactionnelles (docs/recette.md), au début de chaque scénario.
 * Le référentiel et les règles du seed sont conservés.
 * Pas de CASCADE : si une table non listée référence ces tables, TRUNCATE échoue au lieu
 * d'effacer silencieusement le référentiel.
 */
export async function remettreAZero(r: Recette): Promise<void> {
  await r.prisma.$executeRawUnsafe(
    'TRUNCATE TABLE alerte, evaluer, alimenter, impliquer, comparer, accumulation, liste_noire, "transaction"',
  );
  r.horloge.regler(DEBUT_RECETTE);
}

/** Contrôle d'une règle dans la réponse (annexes 2 et 3). */
export function controle(corps: { controles?: { regle: string }[] }, regle: string) {
  return corps.controles?.find((c) => c.regle === regle);
}

/** Motif de blocage d'une règle dans la réponse (annexe 2). */
export function motif(corps: { motifs?: { regle: string }[] }, regle: string) {
  return corps.motifs?.find((m) => m.regle === regle);
}

/**
 * Préparation d'un scénario exécutée une seule fois, à l'intérieur des tests (et non dans
 * beforeAll) : si elle échoue, chaque test du scénario échoue avec cette cause au lieu
 * d'être marqué « skipped ».
 */
export function uneFois(preparation: () => Promise<void>): () => Promise<void> {
  let promesse: Promise<void> | undefined;
  return () => (promesse ??= preparation());
}
