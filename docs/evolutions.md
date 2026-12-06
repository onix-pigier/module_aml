# Évolutions (V2) et limites connues de la V1

Décisions du 30/11/2026, après revue par les agents du projet (architect, code-reviewer, database-specialist, test-engineer). Chaque évolution change le MLD ou le contrat d'API du mémoire : elle est volontairement hors V1. L'ancienne évolution « écart au profil habituel » est réalisée en V1 depuis le 04/12/2026 (RG 19, pour les numéros de téléphone) ; l'évolution 2 en décrit la suite.

## Évolutions proposées

### 1. Montants en unités mineures (centimes)

- **Besoin** : déclarer 10,50 USD, EUR, GBP… La V1 manipule des montants entiers dans l'unité de la devise (XOF et GNF n'ont pas de subdivision ; `mont_Trans` N 15).
- **Proposition** : porter sur `PAYS` le nombre de décimales de la devise (ISO 4217 : 0 pour XOF, 2 pour USD, 3 pour certaines devises) ; exprimer montants et plafonds en unités mineures (entiers, toujours sans flottant) ; convertir à la réception et à l'affichage.
- **Impact** : colonne `PAYS`, annexes 1 à 3, dictionnaire.

### 2. Profil habituel des agences et des partenaires, écart après l'exécution

- **État V1** (évolution du 04/12/2026, RG 19) : la règle d'écart est contrôlée avant l'exécution, pour un numéro de téléphone seulement. Le profil (transactions REUSSIE du numéro, même pays, même périmètre, fenêtre glissante mesurée à l'heure du module) est calculé depuis `TRANSACTION` avec les index existants (numéro, `dateEval_Trans`) ; mesures sur 10 millions de transactions : `docs/performance.md`.
- **Besoin** : le même contrôle pour une agence ou un partenaire, et un contrôle de l'écart après l'exécution.
- **Proposition** :
  - agence : ajouter la date à `IMPLIQUER` et un index (agence, date). Sans cela, le profil d'une agence lit tout son historique (environ 550 000 lignes en 5 ans pour une agence à 300 opérations par jour) ;
  - partenaire : index (`code_Part`, `dateEval_Trans`) ; coût estimé de 30 à 150 ms par évaluation pour un partenaire dominant, payé sous le verrou de ses compteurs ;
  - écart après l'exécution : même calcul à la confirmation REUSSIE (règle APRÈS).
- **Impact** : MLD (`IMPLIQUER`), contrainte `regle_ecart_coherente`, recette.

### 3. Pays de destination

- **Besoin** : évaluer le risque d'un transfert vers un pays à risque. En V1, une transaction se déroule dans un seul pays (RG 11).
- **Proposition** : champ facultatif `paysDestination` (requête et `TRANSACTION`), règles ciblant un pays de destination, liste de pays à risque tenue par la conformité (sans présumer d'une liste réglementaire).
- **Impact** : annexe 1, colonne `TRANSACTION`, attribut de règle.

### 4. Traitement des alertes

- **État V1** : `statTrait_Al` prévoit `NOUVELLE`, `EN_COURS`, `TRAITEE`, `CLASSEE`. La V1 crée les alertes en `NOUVELLE` et permet de les consulter et de les filtrer (BF11). La gestion de dossiers et l'investigation sont exclues du périmètre ; le traitement se fait hors du module.
- **Proposition V2** : route de transition de statut, tracée (auteur, date, commentaire).
- **Impact** : table des routes du mémoire.

### 5. Screening étendu

- **État V1** : contrôle des parties par liste noire interne, sur données normalisées, par correspondance exacte (téléphone E.164, agence, identité nom + prénom + date de naissance, ou numéro de pièce).
- **Proposition V2** : correspondance approchée (variantes d'orthographe, translittération), listes de sanctions (ONU, UE, OFAC) et personnes politiquement exposées. Le KYC reste hors périmètre du module.

### 6. Clés d'API par rôle

- **État V1** : toute route `/aml/v1/…` exige l'en-tête `x-api-key` ; les clés sont listées dans `API_KEYS` (séparées par des virgules, 16 caractères au moins), comparées à temps constant et jamais journalisées. Toutes les clés ont les mêmes droits, et le module ne trace pas quelle clé a fait quel appel.
- **Proposition V2** : un rôle par clé, **plateforme** (évaluation, simulation, confirmation, consultation d'une transaction) ou **exploitation** (cumuls, réinitialisation, liste noire et levées, alertes, transactions signalées), refusé en 403 hors de son rôle ; chaque évaluation, confirmation et action d'exploitation enregistre l'identifiant de la clé appelante (jamais la clé elle-même), pour savoir quelle plateforme ou quel poste d'exploitation est à l'origine d'un appel.
- **Impact** : codes de réponse du mémoire (403 ajouté), colonne d'identifiant de clé dans `TRANSACTION` et dans la trace des actions d'exploitation (MLD), configuration des clés.

### 7. Cumuls d'une date passée

- **État V1** : `GET /aml/v1/accumulations/cumuls` et l'écran Cumuls de `/admin` ne montrent que les tranches en cours (heure, jour, semaine, mois, sur l'heure du serveur en UTC). Les compteurs des tranches passées restent en base (aucun compteur n'est supprimé), mais ne sont pas consultables.
- **Proposition V2** : paramètre de date facultatif sur la consultation des cumuls, qui choisit les tranches contenant cette date ; pour une date passée, « reste avant plafond » devient « plafond atteint ou non ». La réinitialisation reste limitée aux tranches en cours.
- **Impact** : contrat de `GET /aml/v1/accumulations/cumuls` (paramètre ajouté, compatible), exemple de réponse du mémoire s'il y figure. Écarté de la V1 le 06/12/2026 : contrat d'API inchangé.

## Limites connues de la V1

- **Destinataire autre qu'un numéro de téléphone** : non pris en charge. `numeroOrigine` et `numeroDestination` sont normalisés au format téléphone (E.164) ; une autre valeur (compte, facture, référence de 13 chiffres…) est refusée en 422 et l'évaluation n'a pas lieu. Pour un paiement vers un compte ou une facture, la plateforme envoie le numéro du payeur et l'agence, sans destinataire.
- **Réseau et pays** : le module ne connaît que le code ISO du pays (`paysCode`, ex. `CI`, `GN`), qui doit exister et être actif dans `PAYS` (422 sinon). Un « groupe réseaux » de la plateforme n'est pas un pays (`CITCH`, `SN`, `APPROPROXY`…, un même pays pouvant avoir plusieurs réseaux) : c'est la plateforme qui traduit son réseau en code ISO du pays avant d'appeler le module.
- **Réinitialisation à cheval sur un changement de tranche** : la confirmation recalcule les tranches en cours. Un aperçu à 10:59:58 et une confirmation à 11:00:02 ne visent pas la même heure. Le résultat avant / après montre les tranches réellement remises à zéro, et la trace (`dateReinit_Acc`, auteur, motif) reste exacte. L'interface `/admin` signale le décalage.
- **Délai minimal** : deux évaluations d'un même numéro de part et d'autre d'un lundi 1er à 00:00 UTC ne partagent aucun compteur.
- **Clés d'API sans rôle** : toutes les clés ont les mêmes droits. Une clé remise à la plateforme de paiement peut aussi appeler les routes d'exploitation (réinitialisation, levée), et le module ne sait pas quelle clé a fait un appel. L'auteur d'une action d'exploitation vient de l'en-tête `x-utilisateur`, déclaré par l'appelant : il est tracé, pas vérifié. La séparation repose sur la remise des clés côté InTouch (une clé par plateforme, une pour l'exploitation). Évolution 6.
- **Double validation des levées** : le nom de l'utilisateur (`x-utilisateur`) est déclaratif ; la séparation des personnes repose sur la gestion des clés d'API et des comptes côté InTouch.
- **Transaction exécutée jamais confirmée** : elle échappe aux règles APRÈS (RG 18) ; sa réservation expire au bout de `RESERVATION_TTL_SECONDES` (900 s) et son montant sort des cumuls jusqu'à une confirmation tardive, qui le recompte.
- **Erreur persistante des règles APRÈS** : une erreur persistante des règles APRÈS empêche les confirmations. Les réservations restent PROVISOIRE, donc comptées dans les cumuls, jusqu'à leur expiration (`RESERVATION_TTL_SECONDES`, 900 s) ; ensuite, les cumuls sont sous-évalués jusqu'au rejeu. La confirmation est en tout ou rien (500 ou 503, transaction EN_ATTENTE, réservations PROVISOIRE) ; après l'expiration, le rejeu recompte la réservation une seule fois.
- **Profil habituel** : calculé pour les numéros de téléphone seulement (agences et partenaires : évolution 2).
- **Réinitialisation et mesures calculées depuis TRANSACTION** : la réinitialisation remet à zéro la part confirmée mesurée par les règles APRÈS (le confirmé repart de 0, les réservations provisoires restent comptées). Elle ne touche ni le profil habituel de la règle d'écart, ni la série de montants identiques, ni le délai minimal, calculés depuis TRANSACTION.
- **Taux et score en entiers de 32 bits** : `taux_Eval` et `score_Trans` sont des entiers de 32 bits. Un taux supérieur à 2 147 483 647 (montant énorme face à un très petit seuil d'écart, par exemple une moyenne de quelques francs) ferait échouer l'enregistrement de l'évaluation : réponse 500 sans verdict, donc jamais d'autorisation, y compris pour une règle ALERTER. Cas irréaliste avec des montants réels ; correction possible : entiers de 64 bits.
- **Transactions signalées** (`GET /transactions-signalees`) : le signalement est lu dans la réponse figée (`reponse_Trans ->> 'signalee'`), un filtre sur du JSON sans index. Sur un gros volume, la requête parcourt toutes les transactions autorisées (index `verdict_Trans, dateEval_Trans`) pour n'en garder que les signalées : son temps croît avec l'historique. Non mesuré sur 10 millions de transactions.
  - **Proposition** : un index partiel sur le signalement, au niveau physique seulement (aucune colonne ni changement du MLD), par exemple `CREATE INDEX … ON "transaction" ("dateEval_Trans" DESC) WHERE "verdict_Trans" = 'AUTORISEE' AND ("reponse_Trans" ->> 'signalee') = 'true'` (`reponse_Trans` est en `json` : l'expression doit être identique à celle de la requête). À mesurer avec `bench/volume.sh` avant et après, en ajoutant des transactions signalées au jeu de données ; vérifier aussi le coût en écriture à l'évaluation.
- **Numéro de pièce sans type ni pays d'émission** : le numéro de pièce est comparé après normalisation (lettres et chiffres en majuscules, « ci 0012-345 » → `CI0012345`), sans type de pièce ni pays d'émission. Deux documents différents peuvent donc avoir le même numéro normalisé : la correspondance peut bloquer à tort, jamais autoriser à tort. Évolution : enregistrer et comparer aussi le type de pièce et son pays d'émission.
- **Croissance d'ACCUMULATION** : chaque compteur est une ligne par cible, période, périmètre et tranche ; les tranches closes ne sont jamais purgées. Le mémoire suppose qu'on ne garde que les trois derniers mois. Aucune règle ne porte au-delà du mois, et le profil habituel est calculé depuis TRANSACTION : une purge des tranches closes de plus de trois mois ne changerait aucun verdict d'évaluation. Sans purge, la table croît sans limite. Évolution : purge planifiée des tranches closes de plus de trois mois, avec les lignes ALIMENTER qui les référencent.
- **Partie inscrite deux fois** : une inscription en levée demandée et un bannissement automatique plus récent donnent deux inscriptions en vigueur, donc deux alertes au contrôle des parties (une par inscription, RG 9). C'est voulu : la levée en cours n'efface pas le bannissement récent.
