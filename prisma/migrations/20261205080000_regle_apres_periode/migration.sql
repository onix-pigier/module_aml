-- Évolution V1 « règles APRÈS et règle d'écart », étape 3 (complément du 05/12/2026).
-- Une règle APRÈS mesure le nombre ou le cumul confirmés d'une période : sans période, elle ferait
-- échouer (500) toutes les confirmations REUSSIE où elle s'applique (confirmation en tout ou rien).
-- Refus à la création, comme les autres incohérences (arbitrage : contrainte + contrôle au démarrage).
-- Vérifié avant la migration : aml 0 règle APRES ; aml_test 2 règles APRES, toutes avec une période.
ALTER TABLE "regle_aml" ADD CONSTRAINT "regle_apres_periode"
  CHECK ("moment_Reg" = 'AVANT' OR "period_Reg" IS NOT NULL OR ("nbMax_Reg" IS NULL AND "cumMax_Reg" IS NULL));
