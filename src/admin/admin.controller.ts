import { Controller, Get, NotFoundException, Param, Res } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import type { Response } from 'express';
import { Public } from '../auth/public.decorator.js';

/** Fichiers de l'interface, lus une fois au démarrage (copiés dans dist/ par nest-cli.json « assets »). */
const FICHIERS: Record<string, { type: string; contenu: Buffer }> = Object.fromEntries(
  [
    ['index.html', 'text/html; charset=utf-8'],
    ['admin.css', 'text/css; charset=utf-8'],
    ['admin.js', 'text/javascript; charset=utf-8'],
  ].map(([nom, type]) => [nom, { type, contenu: readFileSync(new URL(`./public/${nom}`, import.meta.url)) }]),
);

/**
 * Politique de sécurité du contenu : seuls les fichiers de /admin et les appels à l'API de la même
 * origine sont autorisés (pas de script en ligne, pas de ressource externe, pas d'intégration en cadre).
 */
const ENTETES = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

/**
 * Interface /admin du service conformité (docs/api.md chap. V) : HTML/JS statique, sans framework.
 * Les fichiers sont publics (aucune donnée) ; la page appelle uniquement les routes existantes de
 * l'API avec la clé d'API et le nom de l'utilisateur saisis par celui-ci.
 */
@Public()
@Controller('admin')
export class AdminController {
  @Get()
  page(@Res() res: Response): void {
    envoyer(res, 'index.html');
  }

  @Get(':fichier')
  fichier(@Param('fichier') fichier: string, @Res() res: Response): void {
    if (fichier === 'index.html' || !Object.hasOwn(FICHIERS, fichier)) throw new NotFoundException();
    envoyer(res, fichier);
  }
}

function envoyer(res: Response, nom: string): void {
  const { type, contenu } = FICHIERS[nom];
  res.set(ENTETES).type(type).send(contenu);
}
