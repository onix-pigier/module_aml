import { decrireErreur, estIndisponibilite } from './erreurs.filter.js';

/** Formes relevées sur Prisma 7 + adapter-pg (base arrêtée, verrou tenu au-delà de lock_timeout). */
const prisma = (code: string, cause?: object) =>
  Object.assign(new Error('Invalid invocation'), {
    name: 'PrismaClientKnownRequestError',
    code,
    meta: cause ? { driverAdapterError: Object.assign(new Error('DriverAdapterError'), { cause }) } : {},
  });

describe('classification des erreurs inattendues', () => {
  it.each([
    ['base injoignable (P1001)', prisma('P1001', { kind: 'DatabaseNotReachable', host: '127.0.0.1', port: 5432 })],
    ['lock_timeout (P2010, 55P03)', prisma('P2010', { kind: 'postgres', originalCode: '55P03', message: 'canceling statement due to lock timeout' })],
    ['statement_timeout (57014)', prisma('P2010', { kind: 'postgres', originalCode: '57014' })],
    ['interblocage (40P01)', prisma('P2010', { kind: 'postgres', originalCode: '40P01' })],
    ['pool saturé (P2024)', prisma('P2024')],
    ['transaction expirée (P2028)', prisma('P2028')],
    ['connexion perdue (08006)', prisma('P2010', { kind: 'postgres', originalCode: '08006' })],
    ['initialisation', Object.assign(new Error('init'), { name: 'PrismaClientInitializationError' })],
  ])('%s : indisponibilité (503)', (_cas, erreur) => {
    expect(estIndisponibilite(erreur)).toBe(true);
  });

  it.each([
    ['erreur de programmation', new TypeError("Cannot read properties of undefined (reading 'code')")],
    ['contrainte violée (23514)', prisma('P2010', { kind: 'postgres', originalCode: '23514' })],
    ['unicité (P2002)', prisma('P2002')],
    ['valeur non Error', 'chaîne'],
    ['null', null],
  ])('%s : erreur interne (500)', (_cas, erreur) => {
    expect(estIndisponibilite(erreur)).toBe(false);
  });

  it('décrit le nom et la chaîne de codes, sans boucler sur une cause circulaire', () => {
    const e = prisma('P2010', { kind: 'postgres', originalCode: '55P03' }) as Error & { cause?: unknown };
    e.cause = e;
    expect(decrireErreur(e)).toEqual({ nom: 'PrismaClientKnownRequestError', codes: ['P2010', 'postgres', '55P03'] });
  });
});
