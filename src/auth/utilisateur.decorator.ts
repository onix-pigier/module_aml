import { BadRequestException, createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

const LONGUEUR_MAX = 50; // auteurReinit_Acc : 50 caractères (levée : 23, voir ListeNoireService)

/**
 * Nom de l'utilisateur du service conformité (AGENTS.md §12, [validé]) : en-tête `x-utilisateur`,
 * obligatoire sur les routes du service conformité ; absent ou vide = 400. Enregistré comme auteur.
 * S'exécute après le guard x-api-key : une clé invalide donne toujours 401 d'abord.
 */
export const Utilisateur = createParamDecorator((_data: unknown, ctx: ExecutionContext): string => {
  const valeur = ctx.switchToHttp().getRequest<Request>().headers['x-utilisateur'];
  const nom = typeof valeur === 'string' ? valeur.trim() : '';
  if (nom.length === 0) {
    throw new BadRequestException("En-tête x-utilisateur obligatoire (nom de l'utilisateur du service conformité)");
  }
  if (nom.length > LONGUEUR_MAX) {
    throw new BadRequestException(`En-tête x-utilisateur : ${LONGUEUR_MAX} caractères au plus`);
  }
  return nom;
});
