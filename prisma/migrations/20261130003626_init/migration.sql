-- CreateEnum
CREATE TYPE "Statut" AS ENUM ('ACTIF', 'INACTIF');

-- CreateEnum
CREATE TYPE "TypeService" AS ENUM ('PAYIN', 'PAYOUT');

-- CreateEnum
CREATE TYPE "Perimetre" AS ENUM ('PAYIN', 'PAYOUT', 'TOUS');

-- CreateEnum
CREATE TYPE "NatureOperation" AS ENUM ('PAIEMENT_MARCHAND', 'CASHOUT', 'CASHIN');

-- CreateEnum
CREATE TYPE "TypePartenaire" AS ENUM ('DISTRIBUTEUR', 'B2B');

-- CreateEnum
CREATE TYPE "StatutOperationnel" AS ENUM ('EN_ATTENTE', 'REUSSIE', 'ECHOUEE', 'ANNULEE');

-- CreateEnum
CREATE TYPE "Verdict" AS ENUM ('AUTORISEE', 'BLOQUEE');

-- CreateEnum
CREATE TYPE "FamilleRegle" AS ENUM ('REGLEMENTAIRE', 'INTERNE');

-- CreateEnum
CREATE TYPE "MomentControle" AS ENUM ('AVANT', 'APRES');

-- CreateEnum
CREATE TYPE "Periode" AS ENUM ('HEURE', 'JOUR', 'SEMAINE', 'MOIS');

-- CreateEnum
CREATE TYPE "TypeCible" AS ENUM ('TELEPHONE', 'AGENCE', 'PARTENAIRE');

-- CreateEnum
CREATE TYPE "ConsequenceRegle" AS ENUM ('BLOQUER', 'BANNIR');

-- CreateEnum
CREATE TYPE "ConsequenceAlerte" AS ENUM ('BLOCAGE', 'BANNISSEMENT');

-- CreateEnum
CREATE TYPE "StatutTraitement" AS ENUM ('NOUVELLE', 'EN_COURS', 'TRAITEE', 'CLASSEE');

-- CreateEnum
CREATE TYPE "TypeCibleListeNoire" AS ENUM ('TELEPHONE', 'IDENTITE', 'AGENCE');

-- CreateEnum
CREATE TYPE "OrigineInscription" AS ENUM ('MANUELLE', 'AUTOMATIQUE');

-- CreateEnum
CREATE TYPE "StatutListeNoire" AS ENUM ('ACTIVE', 'LEVEE_DEMANDEE', 'LEVEE');

-- CreateEnum
CREATE TYPE "RoleAgence" AS ENUM ('ORIGINE', 'DESTINATION');

-- CreateEnum
CREATE TYPE "EtatReservation" AS ENUM ('PROVISOIRE', 'CONFIRMEE', 'LIBEREE');

-- CreateEnum
CREATE TYPE "ResultatEvaluation" AS ENUM ('CONFORME', 'VIOLEE');

-- CreateTable
CREATE TABLE "pays" (
    "code_Pays" CHAR(2) NOT NULL,
    "lib_Pays" VARCHAR(50) NOT NULL,
    "dev_Pays" CHAR(3) NOT NULL,
    "stat_Pays" "Statut" NOT NULL DEFAULT 'ACTIF',

    CONSTRAINT "pays_pkey" PRIMARY KEY ("code_Pays")
);

-- CreateTable
CREATE TABLE "service" (
    "code_Serv" VARCHAR(15) NOT NULL,
    "lib_Serv" VARCHAR(50) NOT NULL,
    "type_Serv" "TypeService" NOT NULL,
    "regime_Serv" VARCHAR(50) NOT NULL,
    "stat_Serv" "Statut" NOT NULL DEFAULT 'ACTIF',

    CONSTRAINT "service_pkey" PRIMARY KEY ("code_Serv")
);

-- CreateTable
CREATE TABLE "partenaire_reseau" (
    "code_Part" VARCHAR(15) NOT NULL,
    "type_Part" "TypePartenaire" NOT NULL,
    "rais_Part" VARCHAR(50) NOT NULL,
    "stat_Part" "Statut" NOT NULL DEFAULT 'ACTIF',

    CONSTRAINT "partenaire_reseau_pkey" PRIMARY KEY ("code_Part")
);

-- CreateTable
CREATE TABLE "agence" (
    "code_Ag" VARCHAR(15) NOT NULL,
    "lib_Ag" VARCHAR(50) NOT NULL,
    "stat_Ag" "Statut" NOT NULL DEFAULT 'ACTIF',
    "code_Part" VARCHAR(15) NOT NULL,

    CONSTRAINT "agence_pkey" PRIMARY KEY ("code_Ag")
);

-- CreateTable
CREATE TABLE "transaction" (
    "ref_Trans" VARCHAR(30) NOT NULL,
    "nat_Trans" "NatureOperation" NOT NULL,
    "mont_Trans" BIGINT NOT NULL,
    "dateH_Trans" TIMESTAMPTZ(3) NOT NULL,
    "numOrig_Trans" VARCHAR(15),
    "numDest_Trans" VARCHAR(15),
    "ident_Trans" VARCHAR(100),
    "statOp_Trans" "StatutOperationnel" NOT NULL DEFAULT 'EN_ATTENTE',
    "verdict_Trans" "Verdict" NOT NULL,
    "score_Trans" INTEGER NOT NULL DEFAULT 0,
    "code_Serv" VARCHAR(15) NOT NULL,
    "code_Part" VARCHAR(15),
    "code_Pays" CHAR(2) NOT NULL,
    "cleIdem_Trans" VARCHAR(64) NOT NULL,
    "empreinte_Trans" CHAR(64) NOT NULL,
    "dateEval_Trans" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reponse_Trans" JSONB NOT NULL,

    CONSTRAINT "transaction_pkey" PRIMARY KEY ("ref_Trans")
);

-- CreateTable
CREATE TABLE "regle_aml" (
    "code_Reg" VARCHAR(30) NOT NULL,
    "fam_Reg" "FamilleRegle" NOT NULL,
    "int_Reg" VARCHAR(150) NOT NULL,
    "perim_Reg" "Perimetre" NOT NULL,
    "moment_Reg" "MomentControle" NOT NULL DEFAULT 'AVANT',
    "period_Reg" "Periode",
    "nbMax_Reg" INTEGER,
    "cumMax_Reg" BIGINT,
    "montMax_Reg" BIGINT,
    "serie_Reg" INTEGER,
    "delai_Reg" INTEGER,
    "cible_Reg" "TypeCible" NOT NULL,
    "conseq_Reg" "ConsequenceRegle" NOT NULL DEFAULT 'BLOQUER',
    "seuilSig_Reg" INTEGER NOT NULL,
    "stat_Reg" "Statut" NOT NULL DEFAULT 'ACTIF',
    "code_Pays" CHAR(2) NOT NULL,

    CONSTRAINT "regle_aml_pkey" PRIMARY KEY ("code_Reg")
);

-- CreateTable
CREATE TABLE "accumulation" (
    "num_Acc" VARCHAR(30) NOT NULL,
    "typeCib_Acc" "TypeCible" NOT NULL,
    "valCib_Acc" VARCHAR(15) NOT NULL,
    "perim_Acc" "Perimetre" NOT NULL,
    "period_Acc" "Periode" NOT NULL,
    "tranche_Acc" VARCHAR(10) NOT NULL,
    "nbTrans_Acc" INTEGER NOT NULL DEFAULT 0,
    "cumul_Acc" BIGINT NOT NULL DEFAULT 0,
    "solde_Acc" BIGINT NOT NULL DEFAULT 0,
    "serie_Acc" JSONB NOT NULL DEFAULT '{}',
    "dateReinit_Acc" TIMESTAMPTZ(3),
    "auteurReinit_Acc" VARCHAR(50),
    "motifReinit_Acc" VARCHAR(255),
    "code_Pays" CHAR(2) NOT NULL,

    CONSTRAINT "accumulation_pkey" PRIMARY KEY ("num_Acc")
);

-- CreateTable
CREATE TABLE "alerte" (
    "num_Al" VARCHAR(30) NOT NULL,
    "dateH_Al" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "conseq_Al" "ConsequenceAlerte" NOT NULL,
    "motif_Al" VARCHAR(255) NOT NULL,
    "statTrait_Al" "StatutTraitement" NOT NULL DEFAULT 'NOUVELLE',
    "ref_Trans" VARCHAR(30) NOT NULL,
    "code_Reg" VARCHAR(30) NOT NULL,
    "num_LN" VARCHAR(30),

    CONSTRAINT "alerte_pkey" PRIMARY KEY ("num_Al")
);

-- CreateTable
CREATE TABLE "liste_noire" (
    "num_LN" VARCHAR(30) NOT NULL,
    "typeCib_LN" "TypeCibleListeNoire" NOT NULL,
    "tel_LN" VARCHAR(15),
    "nom_LN" VARCHAR(50),
    "pren_LN" VARCHAR(50),
    "dateLieuN_LN" VARCHAR(60),
    "numPiece_LN" VARCHAR(20),
    "cause_LN" VARCHAR(100) NOT NULL,
    "desc_LN" VARCHAR(255),
    "orig_LN" "OrigineInscription" NOT NULL,
    "dateIns_LN" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "stat_LN" "StatutListeNoire" NOT NULL DEFAULT 'ACTIVE',
    "valLev_LN" VARCHAR(50),
    "code_Serv" VARCHAR(15),
    "code_Ag" VARCHAR(15),

    CONSTRAINT "liste_noire_pkey" PRIMARY KEY ("num_LN")
);

-- CreateTable
CREATE TABLE "impliquer" (
    "ref_Trans" VARCHAR(30) NOT NULL,
    "code_Ag" VARCHAR(15) NOT NULL,
    "role_Imp" "RoleAgence" NOT NULL,

    CONSTRAINT "impliquer_pkey" PRIMARY KEY ("ref_Trans","code_Ag")
);

-- CreateTable
CREATE TABLE "alimenter" (
    "ref_Trans" VARCHAR(30) NOT NULL,
    "num_Acc" VARCHAR(30) NOT NULL,
    "etat_Res" "EtatReservation" NOT NULL DEFAULT 'PROVISOIRE',

    CONSTRAINT "alimenter_pkey" PRIMARY KEY ("ref_Trans","num_Acc")
);

-- CreateTable
CREATE TABLE "evaluer" (
    "ref_Trans" VARCHAR(30) NOT NULL,
    "code_Reg" VARCHAR(30) NOT NULL,
    "valMes_Eval" BIGINT,
    "seuil_Eval" BIGINT,
    "taux_Eval" INTEGER,
    "result_Eval" "ResultatEvaluation" NOT NULL,

    CONSTRAINT "evaluer_pkey" PRIMARY KEY ("ref_Trans","code_Reg")
);

-- CreateTable
CREATE TABLE "concerner" (
    "code_Reg" VARCHAR(30) NOT NULL,
    "code_Serv" VARCHAR(15) NOT NULL,

    CONSTRAINT "concerner_pkey" PRIMARY KEY ("code_Reg","code_Serv")
);

-- CreateTable
CREATE TABLE "encadrer" (
    "code_Reg" VARCHAR(30) NOT NULL,
    "code_Part" VARCHAR(15) NOT NULL,

    CONSTRAINT "encadrer_pkey" PRIMARY KEY ("code_Reg","code_Part")
);

-- CreateTable
CREATE TABLE "viser" (
    "code_Reg" VARCHAR(30) NOT NULL,
    "code_Ag" VARCHAR(15) NOT NULL,

    CONSTRAINT "viser_pkey" PRIMARY KEY ("code_Reg","code_Ag")
);

-- CreateTable
CREATE TABLE "comparer" (
    "code_Reg" VARCHAR(30) NOT NULL,
    "num_Acc" VARCHAR(30) NOT NULL,

    CONSTRAINT "comparer_pkey" PRIMARY KEY ("code_Reg","num_Acc")
);

-- CreateIndex
CREATE INDEX "agence_code_Part_idx" ON "agence"("code_Part");

-- CreateIndex
CREATE UNIQUE INDEX "transaction_cleIdem_Trans_key" ON "transaction"("cleIdem_Trans");

-- CreateIndex
CREATE INDEX "transaction_numOrig_Trans_dateEval_Trans_idx" ON "transaction"("numOrig_Trans", "dateEval_Trans");

-- CreateIndex
CREATE INDEX "transaction_numDest_Trans_dateEval_Trans_idx" ON "transaction"("numDest_Trans", "dateEval_Trans");

-- CreateIndex
CREATE INDEX "transaction_verdict_Trans_dateEval_Trans_idx" ON "transaction"("verdict_Trans", "dateEval_Trans");

-- CreateIndex
CREATE INDEX "regle_aml_code_Pays_stat_Reg_idx" ON "regle_aml"("code_Pays", "stat_Reg");

-- CreateIndex
CREATE UNIQUE INDEX "accumulation_code_Pays_typeCib_Acc_valCib_Acc_perim_Acc_per_key" ON "accumulation"("code_Pays", "typeCib_Acc", "valCib_Acc", "perim_Acc", "period_Acc", "tranche_Acc");

-- CreateIndex
CREATE INDEX "alerte_ref_Trans_idx" ON "alerte"("ref_Trans");

-- CreateIndex
CREATE INDEX "alerte_statTrait_Al_dateH_Al_idx" ON "alerte"("statTrait_Al", "dateH_Al");

-- CreateIndex
CREATE INDEX "liste_noire_tel_LN_stat_LN_idx" ON "liste_noire"("tel_LN", "stat_LN");

-- CreateIndex
CREATE INDEX "liste_noire_nom_LN_pren_LN_stat_LN_idx" ON "liste_noire"("nom_LN", "pren_LN", "stat_LN");

-- CreateIndex
CREATE INDEX "liste_noire_code_Ag_stat_LN_idx" ON "liste_noire"("code_Ag", "stat_LN");

-- CreateIndex
CREATE INDEX "impliquer_code_Ag_idx" ON "impliquer"("code_Ag");

-- CreateIndex
CREATE UNIQUE INDEX "impliquer_ref_Trans_role_Imp_key" ON "impliquer"("ref_Trans", "role_Imp");

-- CreateIndex
CREATE INDEX "alimenter_num_Acc_etat_Res_idx" ON "alimenter"("num_Acc", "etat_Res");

-- CreateIndex
CREATE INDEX "evaluer_code_Reg_result_Eval_idx" ON "evaluer"("code_Reg", "result_Eval");

-- AddForeignKey
ALTER TABLE "agence" ADD CONSTRAINT "agence_code_Part_fkey" FOREIGN KEY ("code_Part") REFERENCES "partenaire_reseau"("code_Part") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_code_Serv_fkey" FOREIGN KEY ("code_Serv") REFERENCES "service"("code_Serv") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_code_Part_fkey" FOREIGN KEY ("code_Part") REFERENCES "partenaire_reseau"("code_Part") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_code_Pays_fkey" FOREIGN KEY ("code_Pays") REFERENCES "pays"("code_Pays") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "regle_aml" ADD CONSTRAINT "regle_aml_code_Pays_fkey" FOREIGN KEY ("code_Pays") REFERENCES "pays"("code_Pays") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accumulation" ADD CONSTRAINT "accumulation_code_Pays_fkey" FOREIGN KEY ("code_Pays") REFERENCES "pays"("code_Pays") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerte" ADD CONSTRAINT "alerte_ref_Trans_fkey" FOREIGN KEY ("ref_Trans") REFERENCES "transaction"("ref_Trans") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerte" ADD CONSTRAINT "alerte_code_Reg_fkey" FOREIGN KEY ("code_Reg") REFERENCES "regle_aml"("code_Reg") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerte" ADD CONSTRAINT "alerte_num_LN_fkey" FOREIGN KEY ("num_LN") REFERENCES "liste_noire"("num_LN") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liste_noire" ADD CONSTRAINT "liste_noire_code_Serv_fkey" FOREIGN KEY ("code_Serv") REFERENCES "service"("code_Serv") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liste_noire" ADD CONSTRAINT "liste_noire_code_Ag_fkey" FOREIGN KEY ("code_Ag") REFERENCES "agence"("code_Ag") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "impliquer" ADD CONSTRAINT "impliquer_ref_Trans_fkey" FOREIGN KEY ("ref_Trans") REFERENCES "transaction"("ref_Trans") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "impliquer" ADD CONSTRAINT "impliquer_code_Ag_fkey" FOREIGN KEY ("code_Ag") REFERENCES "agence"("code_Ag") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alimenter" ADD CONSTRAINT "alimenter_ref_Trans_fkey" FOREIGN KEY ("ref_Trans") REFERENCES "transaction"("ref_Trans") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alimenter" ADD CONSTRAINT "alimenter_num_Acc_fkey" FOREIGN KEY ("num_Acc") REFERENCES "accumulation"("num_Acc") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluer" ADD CONSTRAINT "evaluer_ref_Trans_fkey" FOREIGN KEY ("ref_Trans") REFERENCES "transaction"("ref_Trans") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluer" ADD CONSTRAINT "evaluer_code_Reg_fkey" FOREIGN KEY ("code_Reg") REFERENCES "regle_aml"("code_Reg") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concerner" ADD CONSTRAINT "concerner_code_Reg_fkey" FOREIGN KEY ("code_Reg") REFERENCES "regle_aml"("code_Reg") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concerner" ADD CONSTRAINT "concerner_code_Serv_fkey" FOREIGN KEY ("code_Serv") REFERENCES "service"("code_Serv") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encadrer" ADD CONSTRAINT "encadrer_code_Reg_fkey" FOREIGN KEY ("code_Reg") REFERENCES "regle_aml"("code_Reg") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encadrer" ADD CONSTRAINT "encadrer_code_Part_fkey" FOREIGN KEY ("code_Part") REFERENCES "partenaire_reseau"("code_Part") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "viser" ADD CONSTRAINT "viser_code_Reg_fkey" FOREIGN KEY ("code_Reg") REFERENCES "regle_aml"("code_Reg") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "viser" ADD CONSTRAINT "viser_code_Ag_fkey" FOREIGN KEY ("code_Ag") REFERENCES "agence"("code_Ag") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comparer" ADD CONSTRAINT "comparer_code_Reg_fkey" FOREIGN KEY ("code_Reg") REFERENCES "regle_aml"("code_Reg") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comparer" ADD CONSTRAINT "comparer_num_Acc_fkey" FOREIGN KEY ("num_Acc") REFERENCES "accumulation"("num_Acc") ON DELETE CASCADE ON UPDATE CASCADE;
