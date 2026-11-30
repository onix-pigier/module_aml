-- valLev_LN contient « demandeur / validateur » (AGENTS.md §12) : deux noms de 50 caractères au plus
-- (auteurReinit_Acc, x-utilisateur) et le séparateur. Le MLD prévoit 50 caractères : écart signalé.
ALTER TABLE "liste_noire" ALTER COLUMN "valLev_LN" SET DATA TYPE VARCHAR(103);
