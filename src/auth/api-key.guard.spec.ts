import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { ApiKeyGuard } from './api-key.guard.js';
import { Public } from './public.decorator.js';
import type { Env } from '../config/env.js';

const CLES = ['cle-plateforme-A-0123456789', 'cle-plateforme-B-0123456789'];

function guard(): ApiKeyGuard {
  const config = { get: () => CLES } as unknown as ConfigService<Env, true>;
  return new ApiKeyGuard(config, new Reflector());
}

class Route {
  gerer() {}
}

function contexte(headers: Record<string, unknown>, cible: new () => object = Route): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
    getHandler: () => cible.prototype.gerer ?? Route.prototype.gerer,
    getClass: () => cible,
  } as unknown as ExecutionContext;
}

describe('ApiKeyGuard', () => {
  it('laisse passer chacune des clés configurées', () => {
    expect(guard().canActivate(contexte({ 'x-api-key': CLES[0] }))).toBe(true);
    expect(guard().canActivate(contexte({ 'x-api-key': CLES[1] }))).toBe(true);
  });

  it.each([
    ['absente', {}],
    ['vide', { 'x-api-key': '' }],
    ['inconnue', { 'x-api-key': 'cle-inconnue-0123456789' }],
    ['préfixe d’une clé valide', { 'x-api-key': CLES[0].slice(0, -1) }],
    ['répétée (tableau)', { 'x-api-key': [CLES[0], CLES[0]] }],
  ])('rejette une clé %s par 401', (_cas, headers) => {
    expect(() => guard().canActivate(contexte(headers))).toThrow(UnauthorizedException);
  });

  it('une route sans @Public() exige la clé ; une classe @Public() en est dispensée', () => {
    @Public()
    class RoutePublique {
      gerer() {}
    }
    expect(() => guard().canActivate(contexte({}))).toThrow(UnauthorizedException);
    expect(guard().canActivate(contexte({}, RoutePublique))).toBe(true);
  });
});
