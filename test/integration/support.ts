import type { TypeService } from '../../src/generated/prisma/enums.js';
import type { Tx } from '../../src/prisma/prisma.service.js';

/** Insère une transaction minimale (le pipeline du module 4 le fera) pour porter les réservations. */
export async function creerTransaction(
  tx: Tx,
  reference: string,
  champs: {
    montant: bigint;
    numeroOrigine?: string;
    numeroDestination?: string;
    serviceCode?: string;
    verdict?: 'AUTORISEE' | 'BLOQUEE';
    dateEvaluation: Date;
    paysCode?: string;
  },
): Promise<void> {
  await tx.transaction.create({
    data: {
      reference,
      nature: champs.serviceCode?.includes('CASHIN') ? 'CASHIN' : 'CASHOUT',
      montant: champs.montant,
      dateHeure: champs.dateEvaluation,
      numeroOrigine: champs.numeroOrigine,
      numeroDestination: champs.numeroDestination,
      verdict: champs.verdict ?? 'AUTORISEE',
      score: 0,
      serviceCode: champs.serviceCode ?? 'MTN_CASHOUT',
      paysCode: champs.paysCode ?? 'CI-TOUCH',
      cleIdempotence: reference,
      empreinte: '0'.repeat(64),
      dateEvaluation: champs.dateEvaluation,
      reponse: {},
    },
  });
}

export const typeDe = (serviceCode: string): TypeService => (serviceCode.includes('CASHIN') ? 'PAYOUT' : 'PAYIN');

import type { PrismaService } from '../../src/prisma/prisma.service.js';

/** Bloqueur : tient le verrou des compteurs d'une cible jusqu'à `relacher()`. */
async function bloquer(prisma: PrismaService, valeurCible: string) {
  let relacher!: () => void;
  const relache = new Promise<void>((ok) => (relacher = ok));
  let pret!: (pid: number) => void;
  const pid = new Promise<number>((ok) => (pret = ok));
  const fin = prisma.enTransaction(async (tx) => {
    const [{ moi }] = await tx.$queryRaw<{ moi: number }[]>`SELECT pg_backend_pid() AS moi`;
    await tx.$queryRaw`SELECT 1 FROM accumulation WHERE "valCib_Acc" = ${valeurCible} FOR UPDATE`;
    pret(moi);
    await relache;
  });
  return { pid: await pid, relacher: async () => { relacher(); await fin; } };
}

/**
 * Attend que `n` sessions soient bloquées, directement ou en file derrière une autre, par la
 * session `pidBloqueur` (pg_blocking_pids, récursif). Seules ces sessions comptent : une session
 * étrangère en attente de verrou sur la base ne fait pas passer la barrière.
 */
async function attendreBloquees(prisma: PrismaService, pidBloqueur: number, n: number): Promise<void> {
  const limite = Date.now() + 2000; // < DB_LOCK_TIMEOUT_MS (3 s)
  for (;;) {
    const [{ bloquees }] = await prisma.$queryRaw<{ bloquees: bigint }[]>`
      WITH RECURSIVE chaine(pid) AS (
        SELECT a.pid FROM pg_stat_activity a WHERE ${pidBloqueur}::int = ANY(pg_blocking_pids(a.pid))
        UNION
        SELECT a.pid FROM pg_stat_activity a JOIN chaine c ON c.pid = ANY(pg_blocking_pids(a.pid))
      )
      SELECT count(*) AS bloquees FROM chaine`;
    if (Number(bloquees) >= n) return;
    if (Date.now() > limite) throw new Error(`barrière : ${bloquees} sessions bloquées sur ${n} attendues`);
    await new Promise((ok) => setTimeout(ok, 10));
  }
}

/**
 * Ouvre une fenêtre de course déterministe : une transaction tient le verrou des compteurs d'une
 * cible pendant que `operations` démarrent. On attend que `attendues` sessions soient bloquées
 * derrière elle (donc qu'elles aient lu l'état AVANT toute validation), puis on relâche.
 * Sans cette barrière, des opérations très courtes s'exécutent de fait l'une après l'autre et le
 * test ne prouve rien.
 */
export async function sousVerrouTenu<T>(
  prisma: PrismaService,
  valeurCible: string,
  attendues: number,
  operations: () => Promise<T>[],
  /** Exécuté pendant que les opérations attendent le verrou (après leurs lectures hors verrou). */
  pendant?: () => Promise<unknown>,
): Promise<PromiseSettledResult<T>[]> {
  const bloqueur = await bloquer(prisma, valeurCible);
  const enCours = Promise.allSettled(operations());
  try {
    await attendreBloquees(prisma, bloqueur.pid, attendues);
    await pendant?.();
  } finally {
    await bloqueur.relacher();
  }
  return enCours;
}

/**
 * Comme `sousVerrouTenu`, mais impose l'ordre de passage : chaque opération est lancée seulement
 * quand la précédente est bloquée ; à la libération, la file des verrous les sert dans cet ordre.
 */
export async function sousVerrouTenuDansLOrdre<T>(
  prisma: PrismaService,
  valeurCible: string,
  operations: (() => Promise<T>)[],
): Promise<PromiseSettledResult<T>[]> {
  const bloqueur = await bloquer(prisma, valeurCible);
  const lancees: Promise<T>[] = [];
  try {
    for (const [i, operation] of operations.entries()) {
      lancees.push(operation());
      await attendreBloquees(prisma, bloqueur.pid, i + 1);
    }
  } finally {
    await bloqueur.relacher();
  }
  return Promise.allSettled(lancees);
}
