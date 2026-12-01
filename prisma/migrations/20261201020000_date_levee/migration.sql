-- Traçabilité des levées (specification.md, tableau 4 : « les levées gardent leur auteur et leur
-- date ») : valLev_LN porte les auteurs, dateLev_LN la date de la levée effective (étape 2).
-- Colonne ajoutée au MLD pour ce besoin validé (AGENTS.md §5) ; NULL tant que la levée n'est pas validée.
ALTER TABLE "liste_noire" ADD COLUMN "dateLev_LN" TIMESTAMPTZ(3);
