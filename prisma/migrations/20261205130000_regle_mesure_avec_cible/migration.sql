-- Revue du 05/12/2026 avant fusion. Vérifié avant la migration (bases aml et aml_test, 13 règles) :
-- aucune règle à mesure sans cible, aucun historique minimal au-delà de 9999.

-- Une règle qui mesure (plafond, série, délai ou écart) compte une cible : sans cible, l'évaluation
-- (et la confirmation REUSSIE, pour une règle APRÈS) échouerait à chaque transaction où elle s'applique.
-- Seules les règles techniques sans mesure (R_LISTE_NOIRE_<pays>) n'ont pas de cible.
ALTER TABLE "regle_aml" ADD CONSTRAINT "regle_mesure_avec_cible"
  CHECK ("cible_Reg" IS NOT NULL OR (
    "nbMax_Reg" IS NULL AND "cumMax_Reg" IS NULL AND "montMax_Reg" IS NULL
    AND "serie_Reg" IS NULL AND "delai_Reg" IS NULL AND "facteur_Reg" IS NULL));

-- Historique minimal de la règle d'écart borné à 9999, comme sa longueur au dictionnaire (N 4).
ALTER TABLE "regle_aml" DROP CONSTRAINT "regle_ecart_coherente";
ALTER TABLE "regle_aml" ADD CONSTRAINT "regle_ecart_coherente"
  CHECK (
    ("facteur_Reg" IS NULL AND "fenetre_Reg" IS NULL AND "histMin_Reg" IS NULL)
    OR (
      "facteur_Reg" IS NOT NULL AND "facteur_Reg" BETWEEN 101 AND 9999
      AND "fenetre_Reg" IS NOT NULL AND "fenetre_Reg" BETWEEN 1 AND 366
      AND "histMin_Reg" IS NOT NULL AND "histMin_Reg" BETWEEN 1 AND 9999
      AND "moment_Reg" = 'AVANT'
      AND "cible_Reg" IS NOT NULL AND "cible_Reg" = 'TELEPHONE'
      AND "nbMax_Reg" IS NULL AND "cumMax_Reg" IS NULL AND "montMax_Reg" IS NULL
      AND "serie_Reg" IS NULL AND "delai_Reg" IS NULL AND "period_Reg" IS NULL
    )
  );
