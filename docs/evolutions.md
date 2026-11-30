# Évolutions (V2) et limites connues de la V1

Décisions du 30/11/2026, après revue par les agents du projet (architect, code-reviewer, database-specialist, test-engineer). Chaque évolution change le MLD ou le contrat d'API du mémoire : elle est volontairement hors V1.

## Évolutions proposées

### 1. Montants en unités mineures (centimes)

- **Besoin** : déclarer 10,50 USD, EUR, GBP… La V1 manipule des montants entiers dans l'unité de la devise (XOF et GNF n'ont pas de subdivision ; `mont_Trans` N 15).
- **Proposition** : porter sur `PAYS` le nombre de décimales de la devise (ISO 4217 : 0 pour XOF, 2 pour USD, 3 pour certaines devises) ; exprimer montants et plafonds en unités mineures (entiers, toujours sans flottant) ; convertir à la réception et à l'affichage.
- **Impact** : colonne `PAYS`, annexes 1 à 3, dictionnaire.

### 2. Règle comportementale « écart au profil habituel »

- **Besoin** : bloquer ou signaler une transaction qui dépasse ×1,5, ×2 ou ×3 le montant, le cumul ou le volume habituel du client sur la même période.
- **Proposition** :
  - nouveau plafond de règle `facteurProfil` (par exemple 200 = 200 %) ;
  - profil = moyenne des N dernières tranches **closes** de la même période, calculée depuis `TRANSACTION` (transactions confirmées), et non depuis `ACCUMULATION` : une réinitialisation remet le confirmé à zéro et fausserait la moyenne ;
  - historique minimal (par exemple 3 tranches) avant d'appliquer la règle, sinon un nouveau client serait jugé sur un profil vide ;
  - taux = valeur ÷ (profil × facteur) × 100, avec le même moteur de score.
- **Impact** : colonne `REGLE_AML`, mesure nouvelle au niveau 3, dictionnaire, recette.

### 3. Pays de destination

- **Besoin** : évaluer le risque d'un transfert vers un pays à risque. En V1, une transaction se déroule dans un seul pays (RG 27).
- **Proposition** : champ facultatif `paysDestination` (requête et `TRANSACTION`), règles ciblant un pays de destination, liste de pays à risque tenue par la conformité (sans présumer d'une liste réglementaire).
- **Impact** : annexe 1, colonne `TRANSACTION`, attribut de règle.

### 4. Traitement des alertes

- **État V1** : `statTrait_Al` prévoit `NOUVELLE`, `EN_COURS`, `TRAITEE`, `CLASSEE`. La V1 crée les alertes en `NOUVELLE` et permet de les consulter et de les filtrer (BF11). La gestion de dossiers et l'investigation sont exclues du périmètre ; le traitement se fait hors du module.
- **Proposition V2** : route de transition de statut, tracée (auteur, date, commentaire).
- **Impact** : table des routes du mémoire.

### 5. Screening étendu

- **État V1** : contrôle des parties par liste noire interne, sur données normalisées, par correspondance exacte (téléphone E.164, agence, identité nom + prénom + date de naissance, ou numéro de pièce).
- **Proposition V2** : correspondance approchée (variantes d'orthographe, translittération), listes de sanctions (ONU, UE, OFAC) et personnes politiquement exposées. Le KYC reste hors périmètre du module.

## Limites connues de la V1

- **Réinitialisation à cheval sur un changement de tranche** : la confirmation recalcule les tranches en cours. Un aperçu à 10:59:58 et une confirmation à 11:00:02 ne visent pas la même heure. Le résultat avant / après montre les tranches réellement remises à zéro, et la trace (`dateReinit_Acc`, auteur, motif) reste exacte. L'interface `/admin` signale le décalage.
- **Délai minimal** : deux évaluations d'un même numéro de part et d'autre d'un lundi 1er à 00:00 UTC ne partagent aucun compteur.
- **Double validation des levées** : le nom de l'utilisateur (`x-utilisateur`) est déclaratif ; la séparation des personnes repose sur la gestion des clés d'API et des comptes côté InTouch.
- **Partie inscrite deux fois** : une inscription en levée demandée et un bannissement automatique plus récent donnent deux inscriptions en vigueur, donc deux alertes au contrôle des parties (une par inscription, RG 23). C'est voulu : la levée en cours n'efface pas le bannissement récent.
