-- Index des recherches réelles : liste noire par numéro de pièce (contrôle des parties, BF3) ;
-- alertes les plus récentes d'abord (GET /aml/v1/alertes sans filtre de statut).
CREATE INDEX "liste_noire_numPiece_LN_idx" ON "liste_noire"("numPiece_LN");
CREATE INDEX "alerte_dateH_Al_idx" ON "alerte"("dateH_Al");

-- Cohérence d'une inscription : la colonne de sa cible est renseignée. Sans elle, une inscription
-- « TELEPHONE » sans numéro ne bloquerait personne (échec silencieux du contrôle des parties).
ALTER TABLE "liste_noire"
  ADD CONSTRAINT "liste_noire_cible_renseignee" CHECK (
    ("typeCib_LN" = 'TELEPHONE' AND "tel_LN" IS NOT NULL)
    OR ("typeCib_LN" = 'AGENCE' AND "code_Ag" IS NOT NULL)
    OR ("typeCib_LN" = 'IDENTITE' AND "nom_LN" IS NOT NULL AND "pren_LN" IS NOT NULL)
  );

-- Montant entier strictement positif (déjà imposé à la réception : défense en profondeur).
ALTER TABLE "transaction" ADD CONSTRAINT "transaction_montant_positif" CHECK ("mont_Trans" > 0);
