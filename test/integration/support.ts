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
      paysCode: 'CI',
      cleIdempotence: reference,
      empreinte: '0'.repeat(64),
      dateEvaluation: champs.dateEvaluation,
      reponse: {},
    },
  });
}

export const typeDe = (serviceCode: string): TypeService => (serviceCode.includes('CASHIN') ? 'PAYOUT' : 'PAYIN');

import type { PrismaService } from '../../src/prisma/prisma.service.js';

/**
 * Ouvre une fenêtre de course déterministe : une transaction tient le verrou des compteurs d'une
 * cible pendant que `operations` démarrent. On attend que `attendues` sessions soient bloquées sur
 * un verrou (donc qu'elles aient lu l'état AVANT toute validation), puis on relâche.
 * Sans cette barrière, des opérations très courtes s'exécutent de fait l'une après l'autre et le
 * test ne prouve rien.
 */
export async function sousVerrouTenu<T>(
  prisma: PrismaService,
  valeurCible: string,
  attendues: number,
  operations: () => Promise<T>[],
): Promise<PromiseSettledResult<T>[]> {
  let relacher!: () => void;
  const relache = new Promise<void>((ok) => (relacher = ok));
  let signalerVerrouPris!: () => void;
  const verrouPris = new Promise<void>((ok) => (signalerVerrouPris = ok));

  const bloqueur = prisma.enTransaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM accumulation WHERE "valCib_Acc" = ${valeurCible} FOR UPDATE`;
    signalerVerrouPris();
    await relache;
  });
  await verrouPris;

  const enCours = Promise.allSettled(operations());
  const limite = Date.now() + 2000; // < DB_LOCK_TIMEOUT_MS (3 s)
  for (;;) {
    const [{ n }] = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock' AND state = 'active'`;
    if (Number(n) >= attendues) break;
    if (Date.now() > limite) {
      relacher();
      await bloqueur;
      throw new Error(`barrière : ${n} sessions bloquées sur ${attendues} attendues`);
    }
    await new Promise((ok) => setTimeout(ok, 10));
  }
  relacher();
  await bloqueur;
  return enCours;
}
