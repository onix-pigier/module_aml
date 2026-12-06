-- Code pays : code ISO du pays, 8 caractères au plus (VARCHAR(8)) dans PAYS et les clés étrangères.
-- Valeurs inchangées (CI, GN) : la plateforme traduit son réseau (CITCH, APPROPROXY…) en code ISO du pays.
ALTER TABLE "pays" ALTER COLUMN "code_Pays" TYPE VARCHAR(8);
ALTER TABLE "transaction" ALTER COLUMN "code_Pays" TYPE VARCHAR(8);
ALTER TABLE "regle_aml" ALTER COLUMN "code_Pays" TYPE VARCHAR(8);
ALTER TABLE "accumulation" ALTER COLUMN "code_Pays" TYPE VARCHAR(8);

-- Code service : 30 caractères (codes réels de la plateforme plus longs que 15, ex. GU2_CI_PAIEMENT…).
ALTER TABLE "service" ALTER COLUMN "code_Serv" TYPE VARCHAR(30);
ALTER TABLE "transaction" ALTER COLUMN "code_Serv" TYPE VARCHAR(30);
ALTER TABLE "concerner" ALTER COLUMN "code_Serv" TYPE VARCHAR(30);
