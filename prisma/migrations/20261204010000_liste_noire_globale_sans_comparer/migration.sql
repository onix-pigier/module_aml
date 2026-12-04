-- MCD final (décision de l'encadreur, 04/12/2026) : relations Service – Liste noire et
-- Règle AML – Accumulation retirées.
--
-- 1. Liste noire globale : une inscription vaut pour tous les services. Vérifié avant la migration
--    (bases aml et aml_test) : aucune inscription n'avait de code_Serv renseigné, donc aucune
--    inscription n'est élargie. Sur une autre base, une inscription limitée à un service deviendrait
--    valable pour tous : sens prudent (on bloque plus, jamais moins).
-- 2. COMPARER : table de journal (règle ↔ compteur) jamais lue par le calcul des cumuls ; vide dans
--    les bases vérifiées.

-- DropForeignKey
ALTER TABLE "liste_noire" DROP CONSTRAINT "liste_noire_code_Serv_fkey";

-- AlterTable
ALTER TABLE "liste_noire" DROP COLUMN "code_Serv";

-- DropForeignKey
ALTER TABLE "comparer" DROP CONSTRAINT "comparer_code_Reg_fkey";

-- DropForeignKey
ALTER TABLE "comparer" DROP CONSTRAINT "comparer_num_Acc_fkey";

-- DropTable
DROP TABLE "comparer";
