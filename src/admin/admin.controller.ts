import { Controller, Get, Logger, NotFoundException, Req, Res, ServiceUnavailableException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Request, Response } from 'express';
import { Public } from '../auth/public.decorator.js';

/**
 * Export statique de l'application Next.js `interface-admin/` (`npm run build:admin`).
 * Même chemin relatif depuis src/admin (tests) et dist/admin (production) : deux niveaux sous la racine.
 */
export const DOSSIER_INTERFACE = fileURLToPath(new URL('../../interface-admin/out/', import.meta.url));

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

interface Fichier {
  chemin: string;
  type: string;
  /** Pages HTML : contenu et politique de sécurité calculés une fois (empreintes des scripts en ligne). */
  html?: { contenu: Buffer; csp: string };
}

/**
 * Liste blanche des fichiers servis, établie au démarrage : seule une URL qui correspond exactement à
 * un fichier de l'export est servie (pas de résolution de chemin à partir de la requête).
 */
function inventorier(racine: string): Map<string, Fichier> {
  const fichiers = new Map<string, Fichier>();
  if (!existsSync(racine)) return fichiers;
  for (const entree of readdirSync(racine, { recursive: true, withFileTypes: true })) {
    if (!entree.isFile()) continue;
    const absolu = join(entree.parentPath, entree.name);
    const cle = relative(racine, absolu).split(sep).join('/');
    const type = TYPES[extname(cle)];
    if (!type) continue;
    const f: Fichier = { chemin: absolu, type };
    if (extname(cle) === '.html') {
      const contenu = readFileSync(absolu);
      f.html = { contenu, csp: politique(contenu.toString('utf8')) };
    }
    fichiers.set(cle, f);
  }
  return fichiers;
}

/**
 * Politique de sécurité du contenu : scripts de la même origine, plus les scripts en ligne de Next
 * autorisés un par un par leur empreinte SHA-256 (jamais 'unsafe-inline' pour les scripts).
 */
function politique(html: string): string {
  const empreintes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    .filter((m) => m[1].length > 0)
    .map((m) => `'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
  return [
    "default-src 'none'",
    `script-src 'self' ${[...new Set(empreintes)].join(' ')}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

const ENTETES = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };

/**
 * Interface /admin du service conformité (docs/api.md chap. V) : application Next.js exportée en
 * fichiers statiques, servie à la même origine que l'API. Les fichiers sont publics (aucune donnée) ;
 * la page appelle uniquement les routes existantes de l'API avec la clé d'API et le nom de l'utilisateur.
 */
@Public()
@ApiExcludeController()
@Controller('admin')
export class AdminController {
  private readonly logger = new Logger(AdminController.name);
  private readonly fichiers = inventorier(DOSSIER_INTERFACE);

  constructor() {
    if (!this.fichiers.has('index.html')) {
      this.logger.warn(`Interface /admin non construite (${DOSSIER_INTERFACE} absent) : lancer « npm run build:admin »`);
    }
  }

  @Get()
  page(@Res() res: Response): void {
    this.envoyer(res, 'index.html');
  }

  @Get('*fichier')
  fichier(@Req() req: Request, @Res() res: Response): void {
    const cle = decodeURIComponent(req.path.replace(/^\/admin\/?/, ''));
    if (cle === '' || cle === 'index.html') return this.envoyer(res, 'index.html');
    if (!this.fichiers.has(cle)) throw new NotFoundException();
    this.envoyer(res, cle);
  }

  private envoyer(res: Response, cle: string): void {
    const f = this.fichiers.get(cle);
    if (!f) throw new ServiceUnavailableException('Interface /admin non construite : lancer « npm run build:admin »');
    res.set(ENTETES).type(f.type);
    if (f.html) {
      res.set({ 'Content-Security-Policy': f.html.csp, 'Cache-Control': 'no-store' }).send(f.html.contenu);
      return;
    }
    // Fichiers de _next/static : nom haché par le build, cacheables longtemps.
    res.set('Cache-Control', cle.startsWith('_next/static/') ? 'public, max-age=31536000, immutable' : 'no-store');
    res.sendFile(f.chemin);
  }
}
