-- Évolution V1 « règles APRÈS et règle d'écart » (décision du 04/12/2026), étape 1.
-- Vérifié avant la migration (bases aml et aml_test) : aucune règle APRES, 10 règles AVANT.

-- Règle d'écart au profil habituel (toutes NULL : règle sans écart).
--   facteur_Reg : pourcentage entier du montant moyen (300 = 3 fois la moyenne) ;
--   fenetre_Reg : fenêtre glissante du profil, en jours ;
--   histMin_Reg : nombre minimal de transactions réussies du profil (en dessous : NON_APPLICABLE).
ALTER TABLE "regle_aml"
  ADD COLUMN "facteur_Reg" INTEGER,
  ADD COLUMN "fenetre_Reg" INTEGER,
  ADD COLUMN "histMin_Reg" INTEGER;

-- Une règle APRÈS (exécutée à la confirmation REUSSIE, opération déjà exécutée) ne bloque jamais.
ALTER TABLE "regle_aml" ADD CONSTRAINT "regle_apres_sans_blocage"
  CHECK (NOT ("moment_Reg" = 'APRES' AND "conseq_Reg" = 'BLOQUER'));

-- Une règle APRÈS ne mesure que le nombre et le cumul confirmés, sans seuil de signalement
-- (le score et le signalement sont figés à l'évaluation).
ALTER TABLE "regle_aml" ADD CONSTRAINT "regle_apres_mesures"
  CHECK ("moment_Reg" = 'AVANT' OR (
    "montMax_Reg" IS NULL AND "serie_Reg" IS NULL AND "delai_Reg" IS NULL
    AND "seuilSig_Reg" IS NULL AND "facteur_Reg" IS NULL));

-- Règle d'écart : trois colonnes renseignées ensemble et dans leurs bornes, contrôle avant
-- exécution, cible téléphone, aucune autre mesure ni période. Les IS NOT NULL explicites évitent
-- qu'une comparaison à NULL (résultat inconnu) laisse passer une ligne incohérente.
ALTER TABLE "regle_aml" ADD CONSTRAINT "regle_ecart_coherente"
  CHECK (
    ("facteur_Reg" IS NULL AND "fenetre_Reg" IS NULL AND "histMin_Reg" IS NULL)
    OR (
      "facteur_Reg" IS NOT NULL AND "facteur_Reg" BETWEEN 101 AND 9999
      AND "fenetre_Reg" IS NOT NULL AND "fenetre_Reg" BETWEEN 1 AND 366
      AND "histMin_Reg" IS NOT NULL AND "histMin_Reg" >= 1
      AND "moment_Reg" = 'AVANT'
      AND "cible_Reg" IS NOT NULL AND "cible_Reg" = 'TELEPHONE'
      AND "nbMax_Reg" IS NULL AND "cumMax_Reg" IS NULL AND "montMax_Reg" IS NULL
      AND "serie_Reg" IS NULL AND "delai_Reg" IS NULL AND "period_Reg" IS NULL
    )
  );
