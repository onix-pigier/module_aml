import type { ListeNoire, Prisma } from '../generated/prisma/client.js';
import type { Tx } from '../prisma/prisma.service.js';

/** Cible d'une inscription en liste noire, déjà normalisée (E.164, identité NFKD, date JJ/MM/AAAA). */
export type CibleInscription =
  | { typeCible: 'TELEPHONE'; telephone: string }
  | { typeCible: 'AGENCE'; agenceCode: string }
  | { typeCible: 'IDENTITE'; nom: string; prenoms: string; date: string; numeroPiece: string | null };

const STATUTS_EN_VIGUEUR = ['ACTIVE', 'LEVEE_DEMANDEE'] as const;

/**
 * Critère de correspondance d'une cible, le même qu'au contrôle des parties (niveau 2) :
 * téléphone, agence, ou identité par nom + prénom + date de naissance, ou par numéro de pièce (BF3).
 */
export function critere(cible: CibleInscription): Prisma.ListeNoireWhereInput {
  switch (cible.typeCible) {
    case 'TELEPHONE':
      return { typeCible: 'TELEPHONE', telephone: cible.telephone };
    case 'AGENCE':
      return { typeCible: 'AGENCE', agenceCode: cible.agenceCode };
    case 'IDENTITE':
      return {
        typeCible: 'IDENTITE',
        OR: [
          { nom: cible.nom, prenoms: cible.prenoms, dateLieuNaissance: { startsWith: cible.date } },
          ...(cible.numeroPiece ? [{ numeroPiece: cible.numeroPiece }] : []),
        ],
      };
  }
}

/** Clés de verrou d'une cible : une identité est aussi reconnue par sa pièce, d'où deux clés. */
function cles(cible: CibleInscription): string[] {
  switch (cible.typeCible) {
    case 'TELEPHONE':
      return [`liste-noire|TELEPHONE|${cible.telephone}`];
    case 'AGENCE':
      return [`liste-noire|AGENCE|${cible.agenceCode}`];
    case 'IDENTITE':
      return [
        `liste-noire|IDENTITE|${cible.nom}|${cible.prenoms}|${cible.date}`,
        ...(cible.numeroPiece ? [`liste-noire|PIECE|${cible.numeroPiece}`] : []),
      ];
  }
}

/**
 * Sérialise les inscriptions d'une même cible jusqu'à la fin de la transaction SQL
 * (`pg_advisory_xact_lock`) : « chercher l'inscription en vigueur, sinon créer » ne peut plus créer
 * deux inscriptions pour deux demandes simultanées. Clés triées, prises en une fois par transaction :
 * pas d'interblocage entre inscriptions. Une évaluation ne verrouille que ses propres cibles, dont elle
 * tient déjà les compteurs, et l'identité déclarée.
 */
export async function verrouillerCibles(tx: Tx, cibles: CibleInscription[]): Promise<void> {
  const triees = [...new Set(cibles.flatMap(cles))].sort();
  for (const cle of triees) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${cle}, 0))`;
  }
}

/**
 * Inscription qui couvre déjà cette cible pour la portée demandée : une inscription « tous services »
 * couvre tout ; une inscription limitée à un service ne couvre que ce service (RG 33).
 * Statuts retenus : par défaut, en vigueur (active ou levée demandée), pour refuser une inscription
 * manuelle en double. Un bannissement automatique ne reprend qu'une inscription ACTIVE : une levée
 * déjà demandée ne doit pas effacer, une fois validée, un bannissement plus récent.
 */
export function inscriptionCouvrante(
  tx: Tx,
  cible: CibleInscription,
  serviceCode: string | null,
  statuts: readonly ListeNoire['statut'][] = STATUTS_EN_VIGUEUR,
): Promise<ListeNoire | null> {
  return tx.listeNoire.findFirst({
    where: {
      statut: { in: [...statuts] },
      AND: [critere(cible), serviceCode === null ? { serviceCode: null } : { OR: [{ serviceCode: null }, { serviceCode }] }],
    },
    orderBy: { numero: 'asc' },
  });
}
