-- Revue du module 4 (L1) : jsonb réordonne les clés ; la réponse figée doit être rejouée à l'identique.
ALTER TABLE "transaction" ALTER COLUMN "reponse_Trans" SET DATA TYPE JSON USING "reponse_Trans"::json;
