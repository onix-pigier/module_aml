import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { Prisma } from '../generated/prisma/client.js';
import type { Perimetre, TypeService } from '../generated/prisma/enums.js';
import { Horloge } from '../common/horloge.js';
import type { Env } from '../config/env.js';
import { PrismaService, type Tx } from '../prisma/prisma.service.js';
import { comparerCles, trierCles, type CleCompteur } from './compteurs.js';

/** Compteur verrouillé (SELECT … FOR UPDATE) dans la transaction courante. */
export interface Compteur extends CleCompteur {
  numero: string;
  nbTransactions: number;
  cumul: bigint;
  solde: bigint;
}

/** Compteur visé par une règle APRÈS (la tranche est celle de l'évaluation, lue dans ALIMENTER). */
export type CompteurVise = Pick<CleCompteur, 'typeCible' | 'valeurCible' | 'perimetre' | 'periode'>;

export interface ResultatConfirmation {
  /** Réservations PROVISOIRE passées à CONFIRMEE (compteurs inchangés). */
  confirmees: number;
  /** Réservations déjà LIBEREE (expirées) recomptées puis CONFIRMEE (AGENTS.md §12). */
  recomptees: number;
}

export interface ResultatExpiration {
  liberees: number;
  references: string[];
  /** Références dont la libération a échoué (verrou indisponible, invariant violé…) : retentées au prochain passage. */
  echecs: string[];
}

/** Compteur avant / après une réinitialisation : seules les réservations PROVISOIRE restent comptées. */
export interface CompteurReinitialise extends CleCompteur {
  numero: string;
  avant: { nbTransactions: number; cumul: bigint };
  apres: { nbTransactions: number; cumul: bigint };
}

const COLONNES_COMPTEUR = Prisma.raw(`
  "num_Acc" AS numero, "code_Pays"::text AS "paysCode", "typeCib_Acc"::text AS "typeCible",
  "valCib_Acc" AS "valeurCible", "perim_Acc"::text AS perimetre, "period_Acc"::text AS periode,
  "tranche_Acc" AS tranche, "nbTrans_Acc" AS "nbTransactions", "cumul_Acc" AS cumul, "solde_Acc" AS solde`);

/**
 * Ordre de verrouillage côté PostgreSQL : même tuple que `comparerCles`, comparé octet par
 * octet (enums convertis en texte : l'ordre natif d'un enum est celui de sa déclaration).
 */
const ORDRE_VERROUILLAGE = Prisma.raw(`
  "code_Pays"::text COLLATE "C", "typeCib_Acc"::text COLLATE "C", "valCib_Acc" COLLATE "C",
  "perim_Acc"::text COLLATE "C", "period_Acc"::text COLLATE "C", "tranche_Acc" COLLATE "C"`);

/**
 * Cumuls avec réservation (AGENTS.md §8, §12).
 *
 * Protocole de verrouillage, commun à toutes les opérations qui modifient un compteur :
 *  1. les compteurs sont créés s'ils manquent (INSERT … ON CONFLICT DO NOTHING), dans l'ordre
 *     de la clé naturelle ;
 *  2. ils sont verrouillés (SELECT … ORDER BY clé naturelle FOR UPDATE) dans ce même ordre ;
 *  3. les lignes ALIMENTER ne changent d'état que par UPDATE conditionnel (… WHERE etat = …
 *     RETURNING) : seules les lignes effectivement passées d'un état à l'autre modifient les
 *     compteurs. Aucune double libération ni double confirmation possible.
 * Les méthodes qui reçoivent un `tx` doivent être appelées dans `PrismaService.enTransaction`.
 *
 * Condition de l'absence d'interblocage : UNE seule acquisition de verrous de compteurs par
 * transaction SQL (un seul appel à `verrouiller`, ou un seul `liberer` / `confirmer`), sans
 * compteur verrouillé auparavant, et une seule référence par transaction. Dans `enTransaction`,
 * n'utiliser que `tx`, jamais `this.prisma` (sinon on attend sa propre transaction).
 * Verrous `FOR NO KEY UPDATE` : ils sérialisent les écrivains de compteurs sans bloquer les
 * `FOR KEY SHARE` posés par la clé étrangère d'ALIMENTER.
 */
@Injectable()
export class AccumulationsService {
  private readonly logger = new Logger(AccumulationsService.name);
  private readonly ttlSecondes: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly horloge: Horloge,
    config: ConfigService<Env, true>,
  ) {
    this.ttlSecondes = config.get('RESERVATION_TTL_SECONDES', { infer: true });
  }

  /** Crée les compteurs manquants puis les verrouille, toujours dans l'ordre de la clé naturelle. */
  async verrouiller(tx: Tx, cles: readonly CleCompteur[]): Promise<Compteur[]> {
    const triees = trierCles(cles);
    if (triees.length === 0) return [];

    const nouvelles = triees.map(
      (c) =>
        Prisma.sql`(${nouvelId()}, ${c.paysCode}, CAST(${c.typeCible} AS "TypeCible"), ${c.valeurCible},
          CAST(${c.perimetre} AS "Perimetre"), CAST(${c.periode} AS "Periode"), ${c.tranche})`,
    );
    await tx.$executeRaw`
      INSERT INTO accumulation ("num_Acc", "code_Pays", "typeCib_Acc", "valCib_Acc", "perim_Acc", "period_Acc", "tranche_Acc")
      VALUES ${Prisma.join(nouvelles)}
      ON CONFLICT ("code_Pays", "typeCib_Acc", "valCib_Acc", "perim_Acc", "period_Acc", "tranche_Acc") DO NOTHING`;

    const tuples = triees.map(
      (c) =>
        Prisma.sql`(${c.paysCode}, CAST(${c.typeCible} AS "TypeCible"), ${c.valeurCible},
          CAST(${c.perimetre} AS "Perimetre"), CAST(${c.periode} AS "Periode"), ${c.tranche})`,
    );
    const compteurs = await tx.$queryRaw<Compteur[]>`
      SELECT ${COLONNES_COMPTEUR} FROM accumulation
      WHERE ("code_Pays", "typeCib_Acc", "valCib_Acc", "perim_Acc", "period_Acc", "tranche_Acc") IN (${Prisma.join(tuples)})
      ORDER BY ${ORDRE_VERROUILLAGE}
      FOR NO KEY UPDATE`;

    if (compteurs.length !== triees.length) {
      throw new Error(`verrouillage : ${compteurs.length} compteurs trouvés pour ${triees.length} attendus`);
    }
    compteurs.forEach((c, i) => {
      if (comparerCles(c, triees[i]) !== 0) {
        throw new Error('verrouillage : l’ordre PostgreSQL diverge de l’ordre de la clé naturelle');
      }
    });
    return compteurs;
  }

  /**
   * Réserve provisoirement une transaction autorisée sur des compteurs déjà verrouillés par
   * `verrouiller` dans la même transaction : ALIMENTER = PROVISOIRE, compteurs incrémentés.
   * Solde : + montant pour un PAYIN, − montant pour un PAYOUT.
   */
  async reserver(tx: Tx, reference: string, compteurs: readonly Compteur[], montant: bigint, typeService: TypeService): Promise<void> {
    if (compteurs.length === 0) return;
    const numeros = compteurs.map((c) => c.numero);
    await tx.$executeRaw`
      INSERT INTO alimenter ("ref_Trans", "num_Acc", "etat_Res")
      VALUES ${Prisma.join(numeros.map((n) => Prisma.sql`(${reference}, ${n}, 'PROVISOIRE')`))}`;
    await this.ajuster(tx, numeros, montant, typeService, +1);
  }

  /**
   * Libère les réservations PROVISOIRE d'une transaction (ECHOUEE, ANNULEE, expiration) :
   * ALIMENTER = LIBEREE, compteurs décrémentés. Retourne le nombre de réservations libérées
   * (0 si déjà libérées ou confirmées : appel idempotent).
   */
  async liberer(tx: Tx, reference: string): Promise<number> {
    const lignes = await this.reservations(tx, reference, ['PROVISOIRE']);
    if (lignes.length === 0) return 0;

    await this.verrouillerExistants(tx, lignes.map((l) => l.numero));
    const liberees = await tx.$queryRaw<{ numero: string }[]>`
      UPDATE alimenter SET "etat_Res" = 'LIBEREE'
      WHERE "ref_Trans" = ${reference} AND "etat_Res" = 'PROVISOIRE'
        AND "num_Acc" IN (${Prisma.join(lignes.map((l) => l.numero))})
      RETURNING "num_Acc" AS numero`;
    await this.ajuster(tx, liberees.map((l) => l.numero), lignes[0].montant, lignes[0].typeService, -1);
    return liberees.length;
  }

  /**
   * Confirme les réservations d'une transaction réussie : PROVISOIRE → CONFIRMEE sans toucher
   * aux compteurs (le montant est déjà compté). Une réservation déjà LIBEREE par expiration est
   * recomptée puis CONFIRMEE, et l'écart est journalisé (AGENTS.md §12).
   * L'appelant garantit qu'il s'agit d'une transition EN_ATTENTE → REUSSIE : une réservation
   * libérée par ECHOUEE / ANNULEE ne doit jamais être confirmée.
   */
  async confirmer(tx: Tx, reference: string): Promise<ResultatConfirmation> {
    const lignes = await this.reservations(tx, reference, ['PROVISOIRE', 'LIBEREE']);
    if (lignes.length === 0) return { confirmees: 0, recomptees: 0 };

    const numeros = lignes.map((l) => l.numero);
    await this.verrouillerExistants(tx, numeros);
    const confirmees = await tx.$queryRaw<{ numero: string }[]>`
      UPDATE alimenter SET "etat_Res" = 'CONFIRMEE'
      WHERE "ref_Trans" = ${reference} AND "etat_Res" = 'PROVISOIRE' AND "num_Acc" IN (${Prisma.join(numeros)})
      RETURNING "num_Acc" AS numero`;
    const recomptees = await tx.$queryRaw<{ numero: string }[]>`
      UPDATE alimenter SET "etat_Res" = 'CONFIRMEE'
      WHERE "ref_Trans" = ${reference} AND "etat_Res" = 'LIBEREE' AND "num_Acc" IN (${Prisma.join(numeros)})
      RETURNING "num_Acc" AS numero`;
    await this.ajuster(tx, recomptees.map((l) => l.numero), lignes[0].montant, lignes[0].typeService, +1);
    if (recomptees.length > 0) {
      this.logger.warn(
        `Confirmation REUSSIE après expiration de la réservation ${reference} : ${recomptees.length} compteurs recomptés`,
      );
    }
    return { confirmees: confirmees.length, recomptees: recomptees.length };
  }

  /**
   * Part confirmée des compteurs alimentés par une transaction (règles APRÈS, évolution du
   * 04/12/2026) : nombre et cumul moins les réservations encore PROVISOIRE de chaque compteur.
   * Sans réinitialisation, c'est exactement la somme des réservations CONFIRMEE (cumul_Acc = provisoire
   * + confirmé par construction : reserver, liberer, confirmer) ; après une réinitialisation, c'est la
   * somme des confirmations postérieures, cohérent avec la remise à zéro du confirmé. Seules les
   * réservations PROVISOIRE sont relues (index (num_Acc, etat_Res), peu de lignes grâce au TTL).
   * À appeler sous le verrou de ces compteurs (après `confirmer`, même transaction SQL) : la
   * transaction elle-même y est donc déjà CONFIRMEE. Une ligne par compteur visé (cible, périmètre,
   * période) parmi ceux de la transaction, tranche de l'évaluation : les réservations PROVISOIRE des
   * autres compteurs ne sont pas relues.
   */
  async partsConfirmees(tx: Tx, reference: string, visees: readonly CompteurVise[]): Promise<Compteur[]> {
    if (visees.length === 0) return [];
    const cles = Prisma.join(visees.map((v) => Prisma.sql`(${v.typeCible}, ${v.valeurCible}, ${v.perimetre}, ${v.periode})`));
    return tx.$queryRaw<Compteur[]>`
      SELECT acc."num_Acc" AS numero, acc."code_Pays"::text AS "paysCode", acc."typeCib_Acc"::text AS "typeCible",
        acc."valCib_Acc" AS "valeurCible", acc."perim_Acc"::text AS perimetre, acc."period_Acc"::text AS periode,
        acc."tranche_Acc" AS tranche,
        (acc."nbTrans_Acc" - COALESCE(p.nb, 0))::int AS "nbTransactions",
        (acc."cumul_Acc" - COALESCE(p.somme, 0))::bigint AS cumul,
        acc."solde_Acc" AS solde
      FROM alimenter a
      JOIN accumulation acc ON acc."num_Acc" = a."num_Acc"
      LEFT JOIN LATERAL (
        SELECT count(*)::int AS nb, sum(t."mont_Trans") AS somme
        FROM alimenter a2 JOIN "transaction" t ON t."ref_Trans" = a2."ref_Trans"
        WHERE a2."num_Acc" = acc."num_Acc" AND a2."etat_Res" = 'PROVISOIRE'
      ) p ON true
      WHERE a."ref_Trans" = ${reference}
        AND (acc."typeCib_Acc"::text, acc."valCib_Acc", acc."perim_Acc"::text, acc."period_Acc"::text) IN (${cles})
      ORDER BY acc."num_Acc"`;
  }

  /**
   * Libère les réservations PROVISOIRE dont l'évaluation date de plus de RESERVATION_TTL_SECONDES
   * (heure du module, `Horloge`). Une transaction SQL par transaction AML : une erreur sur l'une
   * n'annule pas les autres, et chaque libération suit le protocole de verrouillage.
   */
  async expirer(): Promise<ResultatExpiration> {
    const limite = new Date(this.horloge.maintenant().getTime() - this.ttlSecondes * 1000);
    const candidates = await this.prisma.$queryRaw<{ reference: string }[]>`
      SELECT DISTINCT a."ref_Trans" AS reference
      FROM alimenter a JOIN "transaction" t ON t."ref_Trans" = a."ref_Trans"
      WHERE a."etat_Res" = 'PROVISOIRE' AND t."dateEval_Trans" < ${limite}
      ORDER BY 1`;
    const references: string[] = [];
    const echecs: string[] = [];
    for (const { reference } of candidates) {
      try {
        const liberees = await this.prisma.enTransaction((tx) => this.liberer(tx, reference));
        if (liberees > 0) references.push(reference);
      } catch (erreur) {
        // Journal sans donnée sensible : référence et code d'erreur seulement.
        const code = (erreur as { code?: string }).code ?? (erreur as Error).name;
        this.logger.error(`Expiration de la réservation ${reference} impossible (${code}) : retentée au prochain passage`);
        echecs.push(reference);
      }
    }
    return { liberees: references.length, references, echecs };
  }

  /**
   * Série de montants identiques (AGENTS.md §12) : transactions non libérées qui alimentent ce
   * compteur (même cible, même périmètre, même tranche) avec ce montant. Calculée depuis
   * TRANSACTION + ALIMENTER, jamais depuis serie_Acc. Le compteur doit être verrouillé par
   * l'appelant. La transaction courante n'est pas comptée.
   */
  async serie(tx: Tx, numeroCompteur: string, montant: bigint): Promise<number> {
    const [{ n }] = await tx.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n
      FROM alimenter a JOIN "transaction" t ON t."ref_Trans" = a."ref_Trans"
      WHERE a."num_Acc" = ${numeroCompteur} AND a."etat_Res" <> 'LIBEREE' AND t."mont_Trans" = ${montant}`;
    return Number(n);
  }

  /**
   * Heure d'évaluation de la dernière transaction autorisée et non libérée d'un numéro dans un
   * pays, en origine ou en destination, toutes tranches confondues (délai minimal, AGENTS.md §12).
   * Filtrée sur le pays pour rester dans la portée du verrou : les compteurs du numéro sont
   * rattachés au pays et doivent être verrouillés par l'appelant.
   * Limite connue : deux évaluations d'un même numéro de part et d'autre d'un lundi 1er à 00:00 UTC
   * (heure, jour, semaine et mois changent ensemble) ne partagent aucun compteur.
   */
  async derniereOperation(tx: Tx, paysCode: string, telephone: string): Promise<Date | null> {
    // Une sous-requête par côté, parcourue à rebours sur les index (numOrig|numDest, dateEval) et
    // arrêtée à la première transaction retenue : la durée sous verrou ne croît pas avec l'historique.
    const [{ derniere }] = await tx.$queryRaw<{ derniere: Date | null }[]>`
      SELECT GREATEST(
        (SELECT t."dateEval_Trans" FROM "transaction" t
          WHERE t."numOrig_Trans" = ${telephone} AND t."code_Pays" = ${paysCode} AND t."verdict_Trans" = 'AUTORISEE'
            AND EXISTS (SELECT 1 FROM alimenter a WHERE a."ref_Trans" = t."ref_Trans" AND a."etat_Res" <> 'LIBEREE')
          ORDER BY t."dateEval_Trans" DESC LIMIT 1),
        (SELECT t."dateEval_Trans" FROM "transaction" t
          WHERE t."numDest_Trans" = ${telephone} AND t."code_Pays" = ${paysCode} AND t."verdict_Trans" = 'AUTORISEE'
            AND EXISTS (SELECT 1 FROM alimenter a WHERE a."ref_Trans" = t."ref_Trans" AND a."etat_Res" <> 'LIBEREE')
          ORDER BY t."dateEval_Trans" DESC LIMIT 1)
      ) AS derniere`;
    return derniere;
  }

  /**
   * Profil habituel d'un numéro pour la règle d'écart (évolution du 04/12/2026) : nombre et somme des
   * transactions REUSSIE du numéro (origine ou destination, comptées une fois), dans le pays, sur la
   * fenêtre glissante [debut ; fin[ de l'heure serveur d'évaluation (dateEval_Trans, jamais la date
   * déclarée par la plateforme), restreintes au périmètre de la règle. La transaction courante n'est
   * pas encore enregistrée (et serait EN_ATTENTE) : elle est exclue par construction.
   * Index : (numOrig_Trans, dateEval_Trans) et (numDest_Trans, dateEval_Trans), combinés par
   * PostgreSQL (BitmapOr) ; le statut est filtré à la lecture (pas d'index sur statOp_Trans, pour
   * garder les mises à jour de confirmation HOT). Lu sous le verrou des compteurs du numéro.
   */
  async profil(tx: Tx, paysCode: string, telephone: string, perimetre: Perimetre, debut: Date, fin: Date): Promise<{ nb: number; somme: bigint }> {
    const [{ nb, somme }] = await tx.$queryRaw<{ nb: number; somme: bigint }[]>`
      SELECT count(*)::int AS nb, COALESCE(sum(t."mont_Trans"), 0)::bigint AS somme
      FROM "transaction" t JOIN service s ON s."code_Serv" = t."code_Serv"
      WHERE (t."numOrig_Trans" = ${telephone} OR t."numDest_Trans" = ${telephone})
        AND t."dateEval_Trans" >= ${debut} AND t."dateEval_Trans" < ${fin}
        AND t."code_Pays" = ${paysCode} AND t."statOp_Trans" = 'REUSSIE'
        AND (${perimetre}::text = 'TOUS' OR s."type_Serv"::text = ${perimetre}::text)`;
    return { nb, somme };
  }

  /**
   * Réinitialisation de compteurs existants (BF9, scénario 16, docs/api.md §V-2) : le confirmé est
   * remis à zéro, les réservations PROVISOIRE restent comptées (nombre, cumul et solde recalculés
   * depuis ALIMENTER, sous le verrou). Sans `trace`, aperçu seulement : rien n'est écrit.
   * Même protocole que les autres écritures (conditions d'usage du module 3) : une seule
   * acquisition de verrous, dans l'ordre de la clé naturelle ; aucun compteur créé ni supprimé.
   * Limite : la série et le délai, calculés depuis TRANSACTION, ne sont pas remis à zéro.
   */
  async reinitialiser(
    tx: Tx,
    numeros: readonly string[],
    trace: { auteur: string; motif: string; instant: Date } | null,
  ): Promise<CompteurReinitialise[]> {
    if (numeros.length === 0) return [];
    await this.verrouillerExistants(tx, numeros);
    const liste = Prisma.join([...numeros]);
    const lignes = await tx.$queryRaw<(Compteur & { nbProvisoire: number; cumulProvisoire: bigint; soldeProvisoire: bigint })[]>`
      SELECT ${COLONNES_COMPTEUR},
        COALESCE(p."nbP", 0)::int AS "nbProvisoire",
        COALESCE(p."cumulP", 0)::bigint AS "cumulProvisoire",
        COALESCE(p."soldeP", 0)::bigint AS "soldeProvisoire"
      FROM accumulation
        LEFT JOIN (
          SELECT a."num_Acc" AS "numP", count(*) AS "nbP", sum(t."mont_Trans") AS "cumulP",
            sum(CASE WHEN s."type_Serv" = 'PAYIN' THEN t."mont_Trans" ELSE -t."mont_Trans" END) AS "soldeP"
          FROM alimenter a
            JOIN "transaction" t ON t."ref_Trans" = a."ref_Trans"
            JOIN service s ON s."code_Serv" = t."code_Serv"
          WHERE a."etat_Res" = 'PROVISOIRE' AND a."num_Acc" IN (${liste})
          GROUP BY a."num_Acc"
        ) p ON p."numP" = "num_Acc"
      WHERE "num_Acc" IN (${liste})
      ORDER BY ${ORDRE_VERROUILLAGE}`;

    if (trace) {
      for (const l of lignes) {
        await tx.accumulation.update({
          where: { numero: l.numero },
          data: {
            nbTransactions: l.nbProvisoire,
            cumul: l.cumulProvisoire,
            solde: l.soldeProvisoire,
            dateReinit: trace.instant,
            auteurReinit: trace.auteur,
            motifReinit: trace.motif,
          },
        });
      }
    }
    return lignes.map((l) => ({
      numero: l.numero,
      paysCode: l.paysCode,
      typeCible: l.typeCible,
      valeurCible: l.valeurCible,
      perimetre: l.perimetre,
      periode: l.periode,
      tranche: l.tranche,
      avant: { nbTransactions: l.nbTransactions, cumul: l.cumul },
      apres: { nbTransactions: l.nbProvisoire, cumul: l.cumulProvisoire },
    }));
  }

  // ---------------------------------------------------------------------------

  private async reservations(tx: Tx, reference: string, etats: ('PROVISOIRE' | 'LIBEREE')[]) {
    return tx.$queryRaw<{ numero: string; montant: bigint; typeService: TypeService }[]>`
      SELECT a."num_Acc" AS numero, t."mont_Trans" AS montant, s."type_Serv"::text AS "typeService"
      FROM alimenter a
        JOIN "transaction" t ON t."ref_Trans" = a."ref_Trans"
        JOIN service s ON s."code_Serv" = t."code_Serv"
      WHERE a."ref_Trans" = ${reference} AND a."etat_Res"::text IN (${Prisma.join(etats)})`;
  }

  /** Verrouille des compteurs existants dans l'ordre de la clé naturelle. */
  private async verrouillerExistants(tx: Tx, numeros: readonly string[]): Promise<void> {
    if (numeros.length === 0) return;
    await tx.$queryRaw`
      SELECT "num_Acc" FROM accumulation WHERE "num_Acc" IN (${Prisma.join([...numeros])})
      ORDER BY ${ORDRE_VERROUILLAGE}
      FOR NO KEY UPDATE`;
  }

  private async ajuster(tx: Tx, numeros: readonly string[], montant: bigint, typeService: TypeService, sens: 1 | -1) {
    if (numeros.length === 0) return;
    const delta = BigInt(sens) * montant;
    const deltaSolde = typeService === 'PAYIN' ? delta : -delta;
    await tx.$executeRaw`
      UPDATE accumulation
      SET "nbTrans_Acc" = "nbTrans_Acc" + ${sens}, "cumul_Acc" = "cumul_Acc" + ${delta}, "solde_Acc" = "solde_Acc" + ${deltaSolde}
      WHERE "num_Acc" IN (${Prisma.join([...numeros])})`;
  }
}

/** Identifiant de compteur (num_Acc, 30 caractères au plus). */
function nouvelId(): string {
  return `acc_${randomBytes(12).toString('hex')}`;
}
