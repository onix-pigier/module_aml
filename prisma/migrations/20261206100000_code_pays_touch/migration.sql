-- Code pays : code ISO à 2 lettres suivi de « -TOUCH » (ex. CI-TOUCH, GN-TOUCH), 8 caractères.
-- code_Pays passe de CHAR(2) à CHAR(8) dans PAYS et dans les clés étrangères (TRANSACTION, REGLE_AML, ACCUMULATION).
ALTER TABLE "pays" ALTER COLUMN "code_Pays" TYPE CHAR(8);
ALTER TABLE "transaction" ALTER COLUMN "code_Pays" TYPE CHAR(8);
ALTER TABLE "regle_aml" ALTER COLUMN "code_Pays" TYPE CHAR(8);
ALTER TABLE "accumulation" ALTER COLUMN "code_Pays" TYPE CHAR(8);

-- Données existantes : CI → CI-TOUCH, GN → GN-TOUCH. Les clés étrangères sont ON UPDATE CASCADE :
-- transactions, règles et compteurs suivent. (CHAR complète par des espaces, retirés par la conversion en texte.)
UPDATE "pays" SET "code_Pays" = rtrim("code_Pays") || '-TOUCH' WHERE rtrim("code_Pays") ~ '^[A-Z]{2}$';
