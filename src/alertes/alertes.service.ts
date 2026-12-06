import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import type { ConsequenceAlerte, StatutOperationnel, StatutTraitement, Verdict } from '../generated/prisma/enums.js';
import { Prisma } from '../generated/prisma/client.js';
import { normaliserTelephone } from '../common/telephone.js';
import { versNombre } from '../common/taux.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { FiltreAlertes, FiltreSignalees } from './alertes.schema.js';

const LIMITE = 200;

/**
 * Données de la transaction reprises dans les listes de suivi (colonnes du back-office : destinataire, montant,
 * code service, nom agence, réseau, pays, état, plus verdict et score). Agence = agence d'origine, sinon de
 * destination (même règle que le partenaire de la transaction) ; réseau = partenaire de la transaction.
 */
export interface DonneesTransaction {
  pays: string;
  libellePays: string;
  service: string;
  libelleService: string;
  montant: number;
  numeroOrigine: string | null;
  numeroDestination: string | null;
  agence: string | null;
  nomAgence: string | null;
  partenaire: string | null;
  libellePartenaire: string | null;
  statutOperationnel: StatutOperationnel;
  verdict: Verdict;
  score: number;
}

export interface AlerteConsultee extends DonneesTransaction {
  numero: string;
  dateHeure: string;
  consequence: ConsequenceAlerte;
  statut: StatutTraitement;
  motif: string;
  regle: string;
  transaction: string;
  listeNoire: string | null;
}

export interface TransactionSignalee extends DonneesTransaction {
  reference: string;
  dateEvaluation: string;
}

type LigneTransaction = Omit<DonneesTransaction, 'montant'> & { montant: bigint };

/** Colonnes et jointures communes (alias `t` = transaction). */
const COLONNES = Prisma.sql`
  t."code_Pays" AS pays, p."lib_Pays" AS "libellePays", t."code_Serv" AS service, s."lib_Serv" AS "libelleService",
  t."mont_Trans" AS montant, t."numOrig_Trans" AS "numeroOrigine", t."numDest_Trans" AS "numeroDestination",
  ag."code_Ag" AS agence, ag."lib_Ag" AS "nomAgence", t."code_Part" AS partenaire, pr."rais_Part" AS "libellePartenaire",
  t."statOp_Trans"::text AS "statutOperationnel", t."verdict_Trans"::text AS verdict, t."score_Trans" AS score`;

const JOINTURES = Prisma.sql`
  JOIN pays p ON p."code_Pays" = t."code_Pays"
  JOIN service s ON s."code_Serv" = t."code_Serv"
  LEFT JOIN partenaire_reseau pr ON pr."code_Part" = t."code_Part"
  LEFT JOIN LATERAL (
    SELECT a."code_Ag", a."lib_Ag" FROM impliquer i JOIN agence a ON a."code_Ag" = i."code_Ag"
    WHERE i."ref_Trans" = t."ref_Trans" ORDER BY (i."role_Imp" = 'ORIGINE') DESC LIMIT 1
  ) ag ON true`;

const enDonnees = <T extends LigneTransaction>(l: T) => ({ ...l, montant: versNombre(l.montant) });

/** Suivi d’exploitation (BF7, BF11) : alertes et transactions autorisées signalées, plus récentes d'abord. */
@Injectable()
export class AlertesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Filtres : statut de traitement de l'alerte, puis filtres de la transaction (agence impliquée : IMPLIQUER). */
  async alertes(filtre: FiltreAlertes): Promise<AlerteConsultee[]> {
    const conditions = await this.conditions(filtre);
    if (filtre.statut) conditions.push(Prisma.sql`al."statTrait_Al"::text = ${filtre.statut}`);
    const lignes = await this.prisma.$queryRaw<(LigneTransaction & Omit<AlerteConsultee, keyof DonneesTransaction | 'dateHeure'> & { dateHeure: Date })[]>`
      SELECT al."num_Al" AS numero, al."dateH_Al" AS "dateHeure", al."conseq_Al"::text AS consequence, al."statTrait_Al"::text AS statut,
        al."motif_Al" AS motif, al."code_Reg" AS regle, al."ref_Trans" AS transaction, al."num_LN" AS "listeNoire", ${COLONNES}
      FROM alerte al JOIN "transaction" t ON t."ref_Trans" = al."ref_Trans" ${JOINTURES}
      WHERE ${where(conditions)}
      ORDER BY al."dateH_Al" DESC, al."num_Al" ASC
      LIMIT ${LIMITE}`;
    return lignes.map((l) => {
      const { numero, dateHeure, consequence, statut, motif, regle, transaction, listeNoire, ...donnees } = enDonnees(l);
      return { numero, dateHeure: dateHeure.toISOString(), consequence, statut, motif, regle, transaction, listeNoire, ...donnees };
    });
  }

  /**
   * Transactions autorisées et signalées (seuil de signalement d’une règle atteint ou règle ALERTER violée, AGENTS.md §7).
   * Le drapeau est lu dans la réponse figée (reponse_Trans) : pas de colonne ajoutée au MLD.
   */
  async signalees(filtre: FiltreSignalees): Promise<TransactionSignalee[]> {
    const conditions = await this.conditions(filtre);
    conditions.push(Prisma.sql`t."verdict_Trans" = 'AUTORISEE'`, Prisma.sql`(t."reponse_Trans" ->> 'signalee') = 'true'`);
    const lignes = await this.prisma.$queryRaw<(LigneTransaction & { reference: string; dateEvaluation: Date })[]>`
      SELECT t."ref_Trans" AS reference, t."dateEval_Trans" AS "dateEvaluation", ${COLONNES}
      FROM "transaction" t ${JOINTURES}
      WHERE ${where(conditions)}
      ORDER BY t."dateEval_Trans" DESC, t."ref_Trans"
      LIMIT ${LIMITE}`;
    return lignes.map((l) => {
      const { reference, dateEvaluation, ...donnees } = enDonnees(l);
      return { reference, dateEvaluation: dateEvaluation.toISOString(), ...donnees };
    });
  }

  /**
   * Conditions SQL des filtres de la transaction. Codes inconnus (pays inactif compris) et destinataire invalide = 422.
   * Date de transaction = jour UTC de l'évaluation (`dateEval_Trans`, heure du serveur), bornes incluses.
   * Destinataire = numéro de destination, sinon d'origine ; au format national, lu dans le pays filtré, sinon le format international (+…) est exigé.
   */
  private async conditions(f: FiltreSignalees): Promise<Prisma.Sql[]> {
    await this.verifierCodes(f);
    const c: Prisma.Sql[] = [];
    if (f.dateDebut) c.push(Prisma.sql`t."dateEval_Trans" >= ${new Date(`${f.dateDebut}T00:00:00Z`)}`);
    if (f.dateFin) c.push(Prisma.sql`t."dateEval_Trans" < ${new Date(Date.parse(`${f.dateFin}T00:00:00Z`) + 86_400_000)}`);
    if (f.etat) c.push(Prisma.sql`t."statOp_Trans"::text = ${f.etat}`);
    if (f.paysCode) c.push(Prisma.sql`t."code_Pays" = ${f.paysCode}`);
    if (f.serviceCode) c.push(Prisma.sql`t."code_Serv" = ${f.serviceCode}`);
    if (f.partenaireCode) c.push(Prisma.sql`t."code_Part" = ${f.partenaireCode}`);
    if (f.agence) c.push(Prisma.sql`EXISTS (SELECT 1 FROM impliquer im WHERE im."ref_Trans" = t."ref_Trans" AND im."code_Ag" = ${f.agence})`);
    if (f.destinataire) {
      const numero = normaliserTelephone(f.destinataire, f.paysCode);
      if (!numero) throw new UnprocessableEntityException('Destinataire invalide (numéro national : préciser le pays)');
      // Numéro de destination, sinon d'origine : deux conditions d'égalité, servies par les index (numéro, dateEval_Trans).
      c.push(Prisma.sql`(t."numDest_Trans" = ${numero} OR (t."numDest_Trans" IS NULL AND t."numOrig_Trans" = ${numero}))`);
    }
    return c;
  }

  private async verifierCodes(f: FiltreSignalees): Promise<void> {
    if (f.paysCode !== undefined) {
      const pays = await this.prisma.pays.findUnique({ where: { code: f.paysCode } });
      if (!pays || pays.statut !== 'ACTIF') throw new UnprocessableEntityException('Pays inconnu ou inactif');
    }
    if (f.agence !== undefined && !(await this.prisma.agence.findUnique({ where: { code: f.agence } }))) {
      throw new UnprocessableEntityException('Agence inconnue');
    }
    if (f.serviceCode !== undefined && !(await this.prisma.service.findUnique({ where: { code: f.serviceCode } }))) {
      throw new UnprocessableEntityException('Service inconnu');
    }
    if (f.partenaireCode !== undefined && !(await this.prisma.partenaireReseau.findUnique({ where: { code: f.partenaireCode } }))) {
      throw new UnprocessableEntityException('Partenaire inconnu');
    }
  }
}

const where = (conditions: Prisma.Sql[]) => (conditions.length > 0 ? Prisma.join(conditions, ' AND ') : Prisma.sql`true`);
