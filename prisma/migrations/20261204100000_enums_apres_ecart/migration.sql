-- Évolution V1 « règles APRÈS et règle d'écart » (décision du 04/12/2026), étape 1.
-- Seule dans sa migration : une valeur ajoutée à une énumération ne peut pas servir dans la même
-- transaction, et la migration suivante l'utilise dans ses contraintes.

-- Règle de conséquence ALERTER : sa violation crée une alerte sans bloquer (RG 17 modifiée).
ALTER TYPE "ConsequenceRegle" ADD VALUE 'ALERTER';

-- Alerte produite par une règle ALERTER.
ALTER TYPE "ConsequenceAlerte" ADD VALUE 'ALERTE';

-- Contrôle sans objet (règle d'écart sous l'historique minimal, règle APRÈS sans compteur).
ALTER TYPE "ResultatEvaluation" ADD VALUE 'NON_APPLICABLE';
