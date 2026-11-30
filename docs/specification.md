# Spécification du module (mémoire, chap. II §VI-1)

> Extrait du mémoire de soutenance (source de vérité). Ne pas modifier sans mettre le mémoire à jour.

### VI. Cahier des charges

Le cahier des charges formalise les attentes vis-à-vis du module : il spécifie les besoins, planifie le travail dans le temps et en évalue le coût.

#### 1- Spécification des besoins

La spécification décrit ce que le module doit faire (besoins fonctionnels), les qualités qu’il doit avoir (besoins non fonctionnels), son fonctionnement par niveau, les parcours de ses utilisateurs et les exigences techniques qui conditionnent son intégration.

##### a- Besoins fonctionnels

***Tableau 3** : Besoins fonctionnels du module*

| **N°**   | **Besoin**                                          | **Description**                                                                                                                                                                                     |
|----------|-----------------------------------------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **BF1**  | **Évaluer une transaction avant son exécution**     | Recevoir la demande de la plateforme (POST /aml/v1/evaluations) et rendre un verdict AUTORISÉE ou BLOQUÉE, avec score, motifs et détail des contrôles.                                              |
| **BF2**  | **Vérifier la demande**                             | Contrôler la clé d’API, les champs obligatoires, le pays actif, la devise du pays et la cohérence entre la nature de l’opération et le type du service ; rejeter sans verdict une demande invalide. |
| **BF3**  | **Contrôler les parties**                           | Rechercher en liste noire les numéros, agences et identités (nom, prénom et date de naissance) des deux côtés de la transaction, sur des données normalisées.                                       |
| **BF4**  | **Appliquer les règles AML du pays**                | Mesurer, pour chaque règle active, le montant unitaire, le nombre et le cumul de transactions par période, la répétition d’un même montant et le délai minimal.                                     |
| **BF5**  | **Calculer le score et signaler**                   | Retenir comme score le taux de consommation le plus élevé ; signaler une transaction autorisée qui atteint le seuil de signalement d’une règle.                                                     |
| **BF6**  | **Générer les alertes**                             | Créer une alerte par règle violée et par cible ; inscrire automatiquement en liste noire la cible d’une règle d’interdiction.                                                                       |
| **BF7**  | **Gérer les accumulations**                         | Réserver provisoirement les cumuls, les confirmer ou les libérer selon la réponse de la plateforme, et libérer les réservations expirées.                                                           |
| **BF8**  | **Simuler une transaction**                         | Appliquer le même contrôle sans rien enregistrer (POST /aml/v1/evaluations/simulation).                                                                                                             |
| **BF9**  | **Administrer les accumulateurs**                   | Consulter les cumuls d’une cible par heure, jour, semaine et mois ; réinitialiser des compteurs avec un motif obligatoire, en traçant l’auteur et la date.                                          |
| **BF10** | **Gérer la liste noire**                            | Inscrire une cible manuellement ; lever une inscription en deux étapes, par deux personnes distinctes.                                                                                              |
| **BF11** | **Consulter les alertes et transactions signalées** | Mettre à la disposition du service conformité les alertes (filtrables par statut et agence) et les transactions proches des plafonds.                                                               |

##### b- Besoins non fonctionnels

***Tableau 4** : Besoins non fonctionnels du module*

| **Exigence**              | **Description**                                                                                                                                  |
|---------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------|
| **Performance**           | Réponse en temps réel, compatible avec le parcours de paiement (objectif : moins d’une seconde en charge normale).                               |
| **Exactitude des cumuls** | Aucun dépassement de plafond par simultanéité : les compteurs d’une même cible sont verrouillés et traités l’un après l’autre.                   |
| **Sécurité**              | Clé d’API obligatoire, API exposée en HTTPS, secrets fournis par l’environnement, conteneur sans droits d’administrateur.                        |
| **Fiabilité (sûreté)**    | Une erreur ou une panne ne produit jamais d’autorisation implicite ; une demande rejouée avec la même clé d’idempotence renvoie la même réponse. |
| **Traçabilité**           | Chaque évaluation est journalisée avec ses mesures, ses seuils et ses motifs ; réinitialisations et levées gardent leur auteur et leur date.     |
| **Maintenabilité**        | Règles paramétrables sans modification du code ; code modulaire (un module par domaine) et typé.                                                 |
| **Portabilité**           | Exécution identique sur tout serveur Linux grâce à Docker ; base PostgreSQL standard.                                                            |
| **Interopérabilité**      | API REST en JSON, documentée selon la norme OpenAPI (Swagger), utilisable par toute plateforme.                                                  |
| **Testabilité**           | Seize scénarios de recette rejoués automatiquement à chaque modification du code.                                                                |

##### c- Fonctionnement du module par niveau

Une transaction traverse les niveaux dans l’ordre ; dès qu’un niveau conclut au rejet ou au blocage, les niveaux suivants ne sont pas exécutés, à l’exception de la génération des alertes et de la journalisation.

***Tableau 5** : Fonctionnement du module par niveau*

| **Niv.** | **Étape**                     | **Traitements**                                                                                                           | **Résultat**                                   |
|----------|-------------------------------|---------------------------------------------------------------------------------------------------------------------------|------------------------------------------------|
| 1        | **Réception et vérification** | Clé d’API, champs obligatoires, pays actif, devise, cohérence nature / service, idempotence.                              | Demande conforme ou rejet (400, 401, 409, 422) |
| 2        | **Contrôle des parties**      | Recherche en liste noire du téléphone, de l’agence et de l’identité, de part et d’autre de la transaction.                | Partie listée : BLOQUÉE                        |
| 3        | **Application des règles**    | Chargement des règles actives du pays, verrouillage des compteurs, mesures (montant, nombre, cumul, répétition, délai).   | Taux de consommation par règle                 |
| 4        | **Décision**                  | Verdict (une seule mesure violée suffit à bloquer), score et signalement.                                                 | AUTORISÉE ou BLOQUÉE, score                    |
| 5        | **Alertes et journalisation** | Alertes de blocage ou de bannissement, inscription automatique en liste noire, journal de l’évaluation.                   | Alertes, évaluation tracée                     |
| 6        | **Après l’exécution**         | Confirmation (REUSSIE) ou libération (ECHOUEE, ANNULEE) des cumuls réservés ; expiration des réservations non confirmées. | Cumuls à jour                                  |
| 7        | **Administration**            | Consultation des cumuls, réinitialisation tracée, gestion de la liste noire, suivi des alertes.                           | Actions du service conformité                  |

##### d- Les parcours

***Tableau 6** : Parcours des acteurs du module*

| **Parcours**                                | **Acteur(s)**                              | **Déroulement**                                                                                                                                             | **Résultat**                          |
|---------------------------------------------|--------------------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------------|---------------------------------------|
| **P1 — Transaction conforme**               | Plateforme de paiement                     | Envoi de la demande → contrôles des niveaux 1 à 4 → réponse AUTORISÉE avec score → exécution par la plateforme → confirmation REUSSIE.                      | Cumuls confirmés                      |
| **P2 — Transaction bloquée**                | Plateforme de paiement, service conformité | Envoi de la demande → partie listée ou règle violée → réponse BLOQUÉE avec motifs → alerte au service conformité ; la plateforme n’exécute pas l’opération. | Aucun cumul, alerte ouverte           |
| **P3 — Demande invalide**                   | Plateforme de paiement                     | Envoi d’une demande incomplète ou incohérente (devise, nature, agence inconnue) → rejet avec code d’erreur, sans verdict.                                   | Rien n’est enregistré                 |
| **P4 — Exécution échouée ou annulée**       | Plateforme de paiement                     | Transaction autorisée → échec chez l’opérateur → confirmation ECHOUEE ou ANNULEE.                                                                           | Réservation libérée                   |
| **P5 — Réinitialisation des accumulateurs** | Service conformité                         | Connexion à /admin → consultation des cumuls → choix de la portée et du motif → aperçu → confirmation.                                                      | Compteurs remis à zéro, action tracée |
| **P6 — Levée d’une inscription**            | Service conformité (deux personnes)        | Demande de levée par un premier agent → validation par un second agent distinct.                                                                            | Inscription levée ou refus            |

##### e- Exigences techniques des plateformes cibles

Le module ne dépend d’aucune technologie particulière chez l’appelant. Une plateforme cible doit toutefois respecter les exigences suivantes :

- appeler l’API en HTTPS, au format JSON, avec l’en-tête x-api-key qui lui a été attribué ;

- fournir une référence et une clé d’idempotence uniques par transaction, et réutiliser la même clé en cas de nouvel essai ;

- n’exécuter la transaction que sur un verdict AUTORISÉE, et la refuser en l’absence de verdict (erreur, délai dépassé) ;

- transmettre systématiquement le résultat de l’exécution (REUSSIE, ECHOUEE ou ANNULEE) à la route de confirmation ;

- transmettre les données utiles aux contrôles : service, pays, nature de l’opération, montant, date et heure, numéros, agences, partenaire et, si possible, identité déclarée.

Côté serveur, le module requiert un système Linux 64 bits avec Docker Engine, Node.js 22 (dans l’image), PostgreSQL 16, un proxy inverse HTTPS et la configuration minimale décrite au chapitre IV (2 vCPU, 4 Go de RAM, 40 Go SSD). L’interface d’administration fonctionne dans tout navigateur récent.

##### f- Acteurs cibles du module

***Tableau 7** : Acteurs cibles du module et leurs accès*

| **Acteur cible**                                     | **Usage du module**                                                 | **Accès**                                                                                    |
|------------------------------------------------------|---------------------------------------------------------------------|----------------------------------------------------------------------------------------------|
| **Plateformes de paiement d’InTouch**                | Appellent le module avant et après chaque transaction               | Clé d’API propre à chaque plateforme ; routes d’évaluation, de simulation et de confirmation |
| **Service conformité (responsable de surveillance)** | Traite les alertes, suit les cumuls, réinitialise les accumulateurs | Interface /admin et routes de consultation, avec son nom enregistré comme auteur             |
| **Service conformité (validateurs)**                 | Demandent puis valident les levées de liste noire                   | Deux personnes distinctes pour une même levée                                                |
| **Équipe technique (DevOps)**                        | Déploie, sauvegarde et supervise le module                          | Serveur, Docker, variables d’environnement, sauvegardes                                      |
| **Autorités (CENTIF-CI)**                            | Destinataires des déclarations de soupçon                           | Hors périmètre V1 : aucun accès au module                                                    |

##### g- Périmètre de la version V1

- données de démonstration, sans paiement réel ni connexion aux opérateurs ;

- pas de déclaration automatique à la CENTIF-CI ; les alertes sont traitées par le service conformité ;

- règles chargées par le jeu de données initial (pas encore d’écran de gestion des règles) ; seules les règles de contrôle « avant » sont exécutées.