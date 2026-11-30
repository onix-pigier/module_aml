import { ArgumentsHost, Catch, HttpException, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';

/** Codes Prisma d'une base injoignable ou saturée (connexion, pool, transaction expirée). */
const CODES_PRISMA_INDISPONIBLE = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2028']);
/** Erreurs du pilote PostgreSQL (DriverAdapterError.cause.kind) liées à la disponibilité. */
const GENRES_INDISPONIBLE = new Set([
  'DatabaseNotReachable',
  'DatabaseDoesNotExist',
  'ConnectionClosed',
  'SocketTimeout',
  'TooManyConnections',
  'TransactionAlreadyClosed',
]);
/**
 * SQLSTATE PostgreSQL transitoires : verrou indisponible (lock_timeout), requête annulée
 * (statement_timeout), sérialisation, interblocage, trop de connexions, arrêt du serveur, connexion.
 */
const SQLSTATE_INDISPONIBLE = /^(55P03|57014|40001|40P01|53300|57P0[1-3]|08\w{3})$/;

/** Résumé d'une erreur et de ses causes : nom, code Prisma, genre et SQLSTATE du pilote. */
export function decrireErreur(erreur: unknown): { nom: string; codes: string[] } {
  const codes: string[] = [];
  const vus = new Set<unknown>();
  const visiter = (e: unknown, profondeur: number): void => {
    if (e === null || typeof e !== 'object' || vus.has(e) || profondeur > 5) return;
    vus.add(e);
    const o = e as Record<string, unknown>;
    for (const cle of ['code', 'kind', 'originalCode']) {
      if (typeof o[cle] === 'string' && !codes.includes(o[cle])) codes.push(o[cle]);
    }
    visiter(o.cause, profondeur + 1);
    visiter((o.meta as Record<string, unknown> | undefined)?.driverAdapterError, profondeur + 1);
  };
  visiter(erreur, 0);
  const nom = erreur instanceof Error ? erreur.name : typeof erreur;
  return { nom, codes };
}

/** Base indisponible ou saturée (503) plutôt qu'erreur interne (500) : AGENTS.md §10. */
export function estIndisponibilite(erreur: unknown): boolean {
  if (erreur instanceof Error && erreur.name === 'PrismaClientInitializationError') return true;
  return decrireErreur(erreur).codes.some(
    (c) => CODES_PRISMA_INDISPONIBLE.has(c) || GENRES_INDISPONIBLE.has(c) || SQLSTATE_INDISPONIBLE.test(c),
  );
}

/**
 * Filtre global des erreurs (enregistré par APP_FILTER, donc actif aussi dans les tests).
 * - Erreur HTTP prévue (400, 401, 404, 409, 422…) : réponse standard de Nest, inchangée.
 * - Erreur inattendue : 503 si la base est indisponible ou saturée, sinon 500 ; jamais de verdict
 *   (fail-closed, §10). Le corps donne un identifiant d'erreur, que le journal reprend avec la
 *   méthode, le chemin, la cause et la pile. Le journal ne contient ni corps de requête, ni
 *   paramètres de requête, ni en-têtes (clé d'API, numéros de téléphone).
 */
@Catch()
export class FiltreErreurs extends BaseExceptionFilter {
  private readonly logger = new Logger('Erreurs');

  override catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') return super.catch(exception, host);
    const req = host.switchToHttp().getRequest<Request>();
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      if (status >= 500) this.logger.error(`${req.method} ${req.path} → ${status} : ${exception.message}`);
      return super.catch(exception, host);
    }

    const identifiant = randomUUID();
    const indisponible = estIndisponibilite(exception);
    const status = indisponible ? 503 : 500;
    const { nom, codes } = decrireErreur(exception);
    const message = exception instanceof Error ? exception.message.trim().split('\n').pop()!.trim() : String(exception);
    this.logger.error(
      `[${identifiant}] ${req.method} ${req.path} → ${status} : ${nom}${codes.length ? ` (${codes.join(', ')})` : ''} — ${message}`,
      exception instanceof Error ? exception.stack : undefined,
    );

    if (res.headersSent) return;
    res.status(status).json({
      statusCode: status,
      message: indisponible
        ? 'Service momentanément indisponible : aucun verdict rendu, réessayer'
        : 'Erreur interne : aucun verdict rendu',
      erreur: identifiant,
    });
  }
}
