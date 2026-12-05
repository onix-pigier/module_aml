-- Évolution du 04/12/2026, étape 4 (RG 18 du mémoire, 05/12/2026) : une règle de conséquence BANNIR
-- ne cible jamais un partenaire réseau, qui ne peut pas être inscrit en liste noire (avant comme après
-- l'exécution). Refus à la création (contrainte) et contrôle au démarrage (src/evaluations/configuration.ts).
-- Vérifié avant la migration : aucune règle BANNIR de cible PARTENAIRE dans aml ni dans aml_test.
ALTER TABLE "regle_aml" ADD CONSTRAINT "regle_bannir_sans_partenaire"
  CHECK (NOT ("conseq_Reg" = 'BANNIR' AND "cible_Reg" IS NOT NULL AND "cible_Reg" = 'PARTENAIRE'));
