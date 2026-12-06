import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import type { ConsequenceAlerte, StatutOperationnel, StatutTraitement } from '../generated/prisma/enums.js';
import { versNombre } from '../common/taux.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { FiltreAlertes, FiltreSignalees } from './alertes.schema.js';

const LIMITE = 200;

export interface AlerteConsultee {
  numero: string;
  dateHeure: string;
  consequence: ConsequenceAlerte;
  statut: StatutTraitement;
  motif: string;
  regle: string;
  transaction: string;
  listeNoire: string | null;
}

export interface TransactionSignalee {
  reference: string;
  dateEvaluation: string;
  pays: string;
  service: string;
  montant: number;
  score: number;
  statutOperationnel: StatutOperationnel;
}

/** Suivi d’exploitation (BF7, BF11) : alertes et transactions autorisées signalées, plus récentes d'abord. */
@Injectable()
export class AlertesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Filtres : statut de traitement ; agence impliquée dans la transaction (IMPLIQUER). Agence inconnue = 422. */
  async alertes(filtre: FiltreAlertes): Promise<AlerteConsultee[]> {
    if (filtre.agence !== undefined && !(await this.prisma.agence.findUnique({ where: { code: filtre.agence } }))) {
      throw new UnprocessableEntityException('Agence inconnue');
    }
    const lignes = await this.prisma.alerte.findMany({
      where: {
        statutTraitement: filtre.statut,
        transaction: filtre.agence === undefined ? undefined : { impliquer: { some: { agenceCode: filtre.agence } } },
      },
      orderBy: [{ dateHeure: 'desc' }, { numero: 'asc' }],
      take: LIMITE,
    });
    return lignes.map((a) => ({
      numero: a.numero,
      dateHeure: a.dateHeure.toISOString(),
      consequence: a.consequence,
      statut: a.statutTraitement,
      motif: a.motif,
      regle: a.regleCode,
      transaction: a.transactionRef,
      listeNoire: a.listeNoireNumero,
    }));
  }

  /**
   * Transactions autorisées et signalées (seuil de signalement d’une règle atteint ou règle ALERTER violée, AGENTS.md §7).
   * Le drapeau est lu dans la réponse figée (reponse_Trans) : pas de colonne ajoutée au MLD.
   */
  async signalees(filtre: FiltreSignalees): Promise<TransactionSignalee[]> {
    if (filtre.paysCode !== undefined) {
      const pays = await this.prisma.pays.findUnique({ where: { code: filtre.paysCode } });
      if (!pays || pays.statut !== 'ACTIF') throw new UnprocessableEntityException('Pays inconnu ou inactif');
    }
    const lignes = await this.prisma.$queryRaw<
      { reference: string; dateEvaluation: Date; pays: string; service: string; montant: bigint; score: number; statutOperationnel: StatutOperationnel }[]
    >`
      SELECT "ref_Trans" AS reference, "dateEval_Trans" AS "dateEvaluation", "code_Pays" AS pays, "code_Serv" AS service,
        "mont_Trans" AS montant, "score_Trans" AS score, "statOp_Trans"::text AS "statutOperationnel"
      FROM "transaction"
      WHERE "verdict_Trans" = 'AUTORISEE' AND ("reponse_Trans" ->> 'signalee') = 'true'
        AND (${filtre.paysCode ?? null}::text IS NULL OR "code_Pays" = ${filtre.paysCode ?? null})
      ORDER BY "dateEval_Trans" DESC, "ref_Trans"
      LIMIT ${LIMITE}`;
    return lignes.map((t) => ({ ...t, dateEvaluation: t.dateEvaluation.toISOString(), montant: versNombre(t.montant) }));
  }
}
