-- CreateIndex
CREATE INDEX "alimenter_etat_Res_ref_Trans_idx" ON "alimenter"("etat_Res", "ref_Trans");

-- Invariant des compteurs : jamais négatifs. Une double libération ou une décrémentation
-- erronée échoue (erreur → 500/503, transaction annulée) au lieu de fausser les cumuls.
-- Le solde (PAYIN − PAYOUT) peut être négatif : il n'est pas contraint.
ALTER TABLE "accumulation"
  ADD CONSTRAINT "accumulation_compteurs_positifs" CHECK ("nbTrans_Acc" >= 0 AND "cumul_Acc" >= 0);
