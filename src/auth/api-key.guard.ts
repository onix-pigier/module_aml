import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import type { Env } from '../config/env.js';

/**
 * Guard global : toute route exige l'en-tête `x-api-key` (AGENTS.md §9, scénario 11).
 * Comparaison à temps constant sur les empreintes SHA-256 (longueur fixe), sans
 * sortie anticipée : le temps de réponse ne révèle ni la clé ni sa position.
 * La clé reçue n'est jamais journalisée.
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  private readonly empreintes: Buffer[];

  constructor(config: ConfigService<Env, true>) {
    this.empreintes = config.get('API_KEYS', { infer: true }).map(sha256);
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const recue = request.headers['x-api-key'];
    if (typeof recue !== 'string' || recue.length === 0) {
      throw new UnauthorizedException("Clé d'API absente ou invalide");
    }
    const empreinte = sha256(recue);
    let valide = false;
    for (const attendue of this.empreintes) {
      valide = timingSafeEqual(empreinte, attendue) || valide;
    }
    if (!valide) {
      throw new UnauthorizedException("Clé d'API absente ou invalide");
    }
    return true;
  }
}

function sha256(valeur: string): Buffer {
  return createHash('sha256').update(valeur, 'utf8').digest();
}
