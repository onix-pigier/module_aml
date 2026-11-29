-- CreateEnum
CREATE TYPE "TypeService" AS ENUM ('PAYIN', 'PAYOUT');

-- CreateEnum
CREATE TYPE "PerimetreService" AS ENUM ('PAYIN', 'PAYOUT', 'TOUS');

-- CreateEnum
CREATE TYPE "NatureOperation" AS ENUM ('PAIEMENT_MARCHAND', 'CASHOUT', 'CASHIN');

-- CreateEnum
CREATE TYPE "Statut" AS ENUM ('ACTIF', 'INACTIF');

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
CREATE TYPE "ConsequenceRegle" AS ENUM ('BLOQUER', 'BANNIR');

-- CreateEnum
CREATE TYPE "ResultatEvaluation" AS ENUM ('CONFORME', 'VIOLEE');

-- CreateEnum
CREATE TYPE "TypeCible" AS ENUM ('TELEPHONE', 'AGENCE', 'PARTENAIRE');

-- CreateEnum
CREATE TYPE "RoleAgence" AS ENUM ('ORIGINE', 'DESTINATION');

-- CreateEnum
CREATE TYPE "EtatReservation" AS ENUM ('PROVISOIRE', 'CONFIRMEE', 'LIBEREE');

-- CreateEnum
CREATE TYPE "NatureAlerte" AS ENUM ('INTERDICTION', 'SEUIL');

-- CreateEnum
CREATE TYPE "ConsequenceAlerte" AS ENUM ('BLOCAGE', 'BANNISSEMENT');

-- CreateEnum
CREATE TYPE "StatutTraitement" AS ENUM ('NOUVELLE', 'EN_COURS', 'TRAITEE', 'CLASSEE');

-- CreateEnum
CREATE TYPE "TypeCibleListeNoire" AS ENUM ('TELEPHONE', 'IDENTITE', 'AGENCE');

-- CreateEnum
CREATE TYPE "OrigineInscription" AS ENUM ('MANUELLE', 'AUTOMATIQUE');

-- CreateEnum
CREATE TYPE "PorteeListeNoire" AS ENUM ('TOUS_SERVICES', 'UN_SERVICE');

-- CreateEnum
CREATE TYPE "StatutListeNoire" AS ENUM ('ACTIVE', 'LEVEE_DEMANDEE', 'LEVEE');

-- CreateTable
CREATE TABLE "service" (
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "typeService" "TypeService" NOT NULL,
    "regimeReglementaire" TEXT NOT NULL,
    "statut" "Statut" NOT NULL DEFAULT 'ACTIF',

    CONSTRAINT "service_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "partenaire_reseau" (
    "code" TEXT NOT NULL,
    "type" "TypePartenaire" NOT NULL,
    "raisonSociale" TEXT NOT NULL,
    "statut" "Statut" NOT NULL DEFAULT 'ACTIF',

    CONSTRAINT "partenaire_reseau_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "agence" (
    "code" TEXT NOT NULL,
    "libelle" TEXT NOT NULL,
    "statut" "Statut" NOT NULL DEFAULT 'ACTIF',
    "partenaireCode" TEXT NOT NULL,

    CONSTRAINT "agence_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "transaction" (
    "reference" TEXT NOT NULL,
    "natureOperation" "NatureOperation" NOT NULL,
    "montant" DECIMAL(18,2) NOT NULL,
    "devise" CHAR(3) NOT NULL DEFAULT 'XOF',
    "dateHeure" TIMESTAMP(3) NOT NULL,
    "numeroOrigine" TEXT,
    "numeroDestination" TEXT,
    "nomDeclare" TEXT,
    "prenomDeclare" TEXT,
    "dateNaissanceDecl" DATE,
    "lieuNaissanceDecl" TEXT,
    "statutOperationnel" "StatutOperationnel" NOT NULL DEFAULT 'EN_ATTENTE',
    "verdict" "Verdict" NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,
    "cleIdempotence" TEXT NOT NULL,
    "empreinteContenu" TEXT NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmeeLe" TIMESTAMP(3),
    "serviceCode" TEXT NOT NULL,
    "partenaireBenefCode" TEXT,

    CONSTRAINT "transaction_pkey" PRIMARY KEY ("reference")
);

-- CreateTable
CREATE TABLE "impliquer_agence" (
    "transactionRef" TEXT NOT NULL,
    "role" "RoleAgence" NOT NULL,
    "agenceCode" TEXT NOT NULL,

    CONSTRAINT "impliquer_agence_pkey" PRIMARY KEY ("transactionRef","role")
);

-- CreateTable
CREATE TABLE "regle_aml" (
    "code" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "famille" "FamilleRegle" NOT NULL,
    "intitule" TEXT NOT NULL,
    "typeServiceVise" "PerimetreService" NOT NULL DEFAULT 'TOUS',
    "momentControle" "MomentControle" NOT NULL DEFAULT 'AVANT',
    "periode" "Periode",
    "nbMaxTransactions" INTEGER,
    "montantCumuleMax" DECIMAL(18,2),
    "montantMaxParTransaction" DECIMAL(18,2),
    "serieMontantsMax" INTEGER,
    "delaiMinimalSecondes" INTEGER,
    "consequence" "ConsequenceRegle" NOT NULL DEFAULT 'BLOQUER',
    "seuilSignalementScore" INTEGER NOT NULL DEFAULT 70,
    "statut" "Statut" NOT NULL DEFAULT 'ACTIF',
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "regle_aml_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "evaluation" (
    "transactionRef" TEXT NOT NULL,
    "regleCode" TEXT NOT NULL,
    "regleVersion" INTEGER NOT NULL,
    "resultat" "ResultatEvaluation" NOT NULL,
    "valeurMesuree" DECIMAL(18,2),
    "seuilApplique" DECIMAL(18,2),
    "tauxConsommation" INTEGER,
    "evalueeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evaluation_pkey" PRIMARY KEY ("transactionRef","regleCode")
);

-- CreateTable
CREATE TABLE "accumulation" (
    "numero" TEXT NOT NULL,
    "typeCible" "TypeCible" NOT NULL,
    "valeurCible" TEXT NOT NULL,
    "perimetre" "PerimetreService" NOT NULL DEFAULT 'TOUS',
    "periode" "Periode" NOT NULL,
    "tranchePeriode" TEXT NOT NULL,
    "nbTransactions" INTEGER NOT NULL DEFAULT 0,
    "montantCumule" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "soldeCalcule" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "serieMontants" JSONB NOT NULL DEFAULT '{}',
    "derniereOpLe" TIMESTAMP(3),

    CONSTRAINT "accumulation_pkey" PRIMARY KEY ("numero")
);

-- CreateTable
CREATE TABLE "reservation" (
    "transactionRef" TEXT NOT NULL,
    "accumulationNum" TEXT NOT NULL,
    "etat" "EtatReservation" NOT NULL DEFAULT 'PROVISOIRE',
    "montant" DECIMAL(18,2) NOT NULL,
    "expireLe" TIMESTAMP(3) NOT NULL,
    "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifieLe" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reservation_pkey" PRIMARY KEY ("transactionRef","accumulationNum")
);

-- CreateTable
CREATE TABLE "alerte" (
    "numero" TEXT NOT NULL,
    "dateHeure" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nature" "NatureAlerte" NOT NULL,
    "consequence" "ConsequenceAlerte" NOT NULL,
    "motif" TEXT NOT NULL,
    "statutTraitement" "StatutTraitement" NOT NULL DEFAULT 'NOUVELLE',
    "transactionRef" TEXT NOT NULL,
    "regleCode" TEXT NOT NULL,
    "listeNoireNum" TEXT,

    CONSTRAINT "alerte_pkey" PRIMARY KEY ("numero")
);

-- CreateTable
CREATE TABLE "liste_noire" (
    "numero" TEXT NOT NULL,
    "typeCible" "TypeCibleListeNoire" NOT NULL,
    "telephone" TEXT,
    "nom" TEXT,
    "prenom" TEXT,
    "dateNaissance" DATE,
    "lieuNaissance" TEXT,
    "numeroPiece" TEXT,
    "agenceCode" TEXT,
    "cause" TEXT NOT NULL,
    "description" TEXT,
    "origine" "OrigineInscription" NOT NULL,
    "portee" "PorteeListeNoire" NOT NULL DEFAULT 'TOUS_SERVICES',
    "dateInscription" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "statut" "StatutListeNoire" NOT NULL DEFAULT 'ACTIVE',
    "inscritPar" TEXT NOT NULL,
    "leveeDemandeePar" TEXT,
    "leveeValideePar" TEXT,
    "dateLevee" TIMESTAMP(3),
    "serviceCode" TEXT,

    CONSTRAINT "liste_noire_pkey" PRIMARY KEY ("numero")
);

-- CreateTable
CREATE TABLE "_Encadrer" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_Encadrer_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_Viser" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_Viser_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_Concerner" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_Concerner_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_Comparer" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_Comparer_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "agence_partenaireCode_idx" ON "agence"("partenaireCode");

-- CreateIndex
CREATE UNIQUE INDEX "transaction_cleIdempotence_key" ON "transaction"("cleIdempotence");

-- CreateIndex
CREATE INDEX "transaction_numeroOrigine_dateHeure_idx" ON "transaction"("numeroOrigine", "dateHeure");

-- CreateIndex
CREATE INDEX "transaction_numeroDestination_dateHeure_idx" ON "transaction"("numeroDestination", "dateHeure");

-- CreateIndex
CREATE INDEX "transaction_serviceCode_dateHeure_idx" ON "transaction"("serviceCode", "dateHeure");

-- CreateIndex
CREATE INDEX "transaction_verdict_dateHeure_idx" ON "transaction"("verdict", "dateHeure");

-- CreateIndex
CREATE INDEX "impliquer_agence_agenceCode_idx" ON "impliquer_agence"("agenceCode");

-- CreateIndex
CREATE INDEX "regle_aml_statut_typeServiceVise_idx" ON "regle_aml"("statut", "typeServiceVise");

-- CreateIndex
CREATE INDEX "evaluation_regleCode_resultat_idx" ON "evaluation"("regleCode", "resultat");

-- CreateIndex
CREATE UNIQUE INDEX "accumulation_typeCible_valeurCible_perimetre_periode_tranch_key" ON "accumulation"("typeCible", "valeurCible", "perimetre", "periode", "tranchePeriode");

-- CreateIndex
CREATE INDEX "reservation_etat_expireLe_idx" ON "reservation"("etat", "expireLe");

-- CreateIndex
CREATE INDEX "alerte_transactionRef_idx" ON "alerte"("transactionRef");

-- CreateIndex
CREATE INDEX "alerte_statutTraitement_dateHeure_idx" ON "alerte"("statutTraitement", "dateHeure");

-- CreateIndex
CREATE INDEX "liste_noire_telephone_statut_idx" ON "liste_noire"("telephone", "statut");

-- CreateIndex
CREATE INDEX "liste_noire_nom_prenom_dateNaissance_statut_idx" ON "liste_noire"("nom", "prenom", "dateNaissance", "statut");

-- CreateIndex
CREATE INDEX "liste_noire_numeroPiece_statut_idx" ON "liste_noire"("numeroPiece", "statut");

-- CreateIndex
CREATE INDEX "liste_noire_agenceCode_statut_idx" ON "liste_noire"("agenceCode", "statut");

-- CreateIndex
CREATE INDEX "_Encadrer_B_index" ON "_Encadrer"("B");

-- CreateIndex
CREATE INDEX "_Viser_B_index" ON "_Viser"("B");

-- CreateIndex
CREATE INDEX "_Concerner_B_index" ON "_Concerner"("B");

-- CreateIndex
CREATE INDEX "_Comparer_B_index" ON "_Comparer"("B");

-- AddForeignKey
ALTER TABLE "agence" ADD CONSTRAINT "agence_partenaireCode_fkey" FOREIGN KEY ("partenaireCode") REFERENCES "partenaire_reseau"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_serviceCode_fkey" FOREIGN KEY ("serviceCode") REFERENCES "service"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_partenaireBenefCode_fkey" FOREIGN KEY ("partenaireBenefCode") REFERENCES "partenaire_reseau"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "impliquer_agence" ADD CONSTRAINT "impliquer_agence_transactionRef_fkey" FOREIGN KEY ("transactionRef") REFERENCES "transaction"("reference") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "impliquer_agence" ADD CONSTRAINT "impliquer_agence_agenceCode_fkey" FOREIGN KEY ("agenceCode") REFERENCES "agence"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation" ADD CONSTRAINT "evaluation_transactionRef_fkey" FOREIGN KEY ("transactionRef") REFERENCES "transaction"("reference") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evaluation" ADD CONSTRAINT "evaluation_regleCode_fkey" FOREIGN KEY ("regleCode") REFERENCES "regle_aml"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_transactionRef_fkey" FOREIGN KEY ("transactionRef") REFERENCES "transaction"("reference") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_accumulationNum_fkey" FOREIGN KEY ("accumulationNum") REFERENCES "accumulation"("numero") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerte" ADD CONSTRAINT "alerte_transactionRef_fkey" FOREIGN KEY ("transactionRef") REFERENCES "transaction"("reference") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerte" ADD CONSTRAINT "alerte_regleCode_fkey" FOREIGN KEY ("regleCode") REFERENCES "regle_aml"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerte" ADD CONSTRAINT "alerte_listeNoireNum_fkey" FOREIGN KEY ("listeNoireNum") REFERENCES "liste_noire"("numero") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liste_noire" ADD CONSTRAINT "liste_noire_serviceCode_fkey" FOREIGN KEY ("serviceCode") REFERENCES "service"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_Encadrer" ADD CONSTRAINT "_Encadrer_A_fkey" FOREIGN KEY ("A") REFERENCES "partenaire_reseau"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_Encadrer" ADD CONSTRAINT "_Encadrer_B_fkey" FOREIGN KEY ("B") REFERENCES "regle_aml"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_Viser" ADD CONSTRAINT "_Viser_A_fkey" FOREIGN KEY ("A") REFERENCES "agence"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_Viser" ADD CONSTRAINT "_Viser_B_fkey" FOREIGN KEY ("B") REFERENCES "regle_aml"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_Concerner" ADD CONSTRAINT "_Concerner_A_fkey" FOREIGN KEY ("A") REFERENCES "regle_aml"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_Concerner" ADD CONSTRAINT "_Concerner_B_fkey" FOREIGN KEY ("B") REFERENCES "service"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_Comparer" ADD CONSTRAINT "_Comparer_A_fkey" FOREIGN KEY ("A") REFERENCES "accumulation"("numero") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_Comparer" ADD CONSTRAINT "_Comparer_B_fkey" FOREIGN KEY ("B") REFERENCES "regle_aml"("code") ON DELETE CASCADE ON UPDATE CASCADE;
