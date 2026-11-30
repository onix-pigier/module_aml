-- Retour au MLD : valLev_LN en VARCHAR(50) (dictionnaire des données du mémoire).
-- « demandeur / validateur » tient en 50 caractères : chaque nom est limité à 23 caractères
-- pour une levée (23 + 3 + 23 = 49). L'ALTER échoue si une valeur existante dépasse 50 :
-- rien n'est tronqué silencieusement.
ALTER TABLE "liste_noire" ALTER COLUMN "valLev_LN" SET DATA TYPE VARCHAR(50);
