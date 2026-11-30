> **Document obsolète**, conservé pour l'historique. Il ne fait plus foi : la référence est le mémoire extrait dans `specification.md`, `modele.md`, `api.md` et `recette.md`, et les arbitrages de `AGENTS.md` (voir l'en-tête de ce fichier).

# Cahier des charges — Module AML transactionnel indépendant (V1)

## PARTIE I — PRÉSENTATION GÉNÉRALE ET CADRAGE DU PROJET

### 1. Contexte et problématique

Les plateformes de paiement doivent contrôler les flux qu'elles traitent pour respecter la lutte contre le blanchiment de capitaux et le financement du terrorisme (LBC/FT). Le besoin est un module autonome, appelé par API, qui répond à une seule question : **cette transaction est-elle autorisée, et sinon pourquoi ?**

### 2. Objectif et périmètre V1

**Objectif.** Une plateforme soumet une transaction ; le module rend un verdict motivé (AUTORISÉE ou BLOQUÉE) et tient à jour les cumuls nécessaires aux règles.

**Approche : analyse de trafic, pas profil client.** Le module ne connaît pas le client. Il analyse ce qui circule : type de transaction, montant, origine, destination, et activité cumulée au niveau de l'agence et du réseau de distribution.

**Dans le périmètre V1**

- Contrôle avant chaque transaction (verdict) et mise à jour des cumuls après son succès.
- Règles paramétrables sur montant, nombre, cumul, série de montants et délai, par période (heure, jour, semaine, mois).
- Deux types de service : PAYIN et PAYOUT.
- Liste noire, alertes motivées, blocage de la transaction.
- Un seul réseau de distribution (Côte d'Ivoire), analysé jusqu'à l'agence.

**Hors périmètre V1**

- Client, KYC/KYB, authentification, listes PPE et sanctions : traités en amont par l'entreprise.
- Groupe réseau (un seul réseau), guichet et guichetier : si l'agence est fermée, ce qui est en dessous n'existe pas pour le module.
- Déclaration de soupçon à la CENTIF : hors V1, mais les alertes produites en seront la matière première.
- Gestion du réseau de distribution : l'entreprise ne le gère pas, elle le surveille seulement.

### 3. Entreprise cible

Fintech africaine de solutions de paiement omnicanales pour entreprises et institutions. La V1 couvre la filiale de Côte d'Ivoire ; les autres pays seront traités à part. Selon les cas et les services, l'entreprise agit comme établissement de paiement ou de monnaie électronique agréé, ou comme agrégateur technique : le module est conçu pour l'exigence la plus forte.

Le réseau de distribution comprend deux types de partenaires, puis leurs agences :

|  | Distributeur (grossiste) | B2B (client marchand) |
| --- | --- | --- |
| Rôle | Agent mandaté, commissionné | Utilisateur de la solution, paie des frais |
| Opérations | Dépôts, retraits, transferts | Paiements (encaissement) |
| Points | Agences, stations | Agences, magasins |

L'entreprise ne gère pas ce réseau : elle le surveille. Les services sont rendus via des fournisseurs (Orange, MTN, Wave, Moov, SODECI).

### 4. Vocabulaire

Un terme unique par réalité, dans tout le document.

| Terme | Définition |
| --- | --- |
| Transaction | Opération soumise au module, avec origine, destination, montant et service |
| Origine | Numéro de téléphone ou agence à l'initiative du flux |
| Destination | Numéro de téléphone, ou agence / partenaire réseau bénéficiaire |
| Service | Prestation exploitée (ex. Orange, Wave) de type PAYIN ou PAYOUT |
| PAYIN | Paiement marchand et cashout |
| PAYOUT | Cashin (dépôt sur compte client) |
| Partenaire réseau | Distributeur ou B2B |
| Agence | Point du réseau rattaché à un partenaire ; niveau le plus fin du module |
| Cumul (accumulation) | Compteurs par cible et par tranche de période |
| Alerte | Constat motivé d'une règle violée ou d'une interdiction |
| Liste noire | Cibles bannies : plus aucune transaction autorisée |

### 5. Cadre réglementaire

Texte de référence : **loi uniforme LBC/FT/FP de l'UMOA (mars 2023)**, texte modèle transposé par chaque État membre (la référence nationale ivoirienne est à vérifier). La BCEAO et la Commission bancaire supervisent ; la CENTIF-CI reçoit les déclarations de soupçon. Les instructions BCEAO n°001-03-2025 et n°003-03-2025 (18 mars 2025) sont citées sans relecture détaillée. Les articles ci-dessous sont ceux de la loi uniforme.

| Obligation | Articles | Prise en charge par le module |
| --- | --- | --- |
| Organisation et contrôle interne | 12 à 13 | Journal d'audit, règles versionnées |
| Évaluation des risques | 15 | Règles paramétrables par service |
| Vigilance, examen particulier, distributeurs et agents | 16 à 21 | Surveillance des agences et partenaires réseau |
| Conservation 10 ans | 23 | Archivage des analyses et alertes |
| Recours à un tiers sans décharge de responsabilité | 35 | L'entreprise reste responsable du réseau |
| Déclaration de soupçon, abstention, confidentialité | 60 à 65 | Hors V1 ; motifs jamais exposés au client |
| Gel sans délai (24 h) | 89 à 91, 124 | Liste noire, levée encadrée |

### 6. Frontières de responsabilité

| Domaine | Entreprise appelante | Module AML |
| --- | --- | --- |
| Identité, KYC/KYB | Collecte et validation | Ne gère pas ; reçoit au plus des champs d'identité facultatifs |
| Authentification | Clients et agents | Authentifie seulement l'appelant (machine à machine) |
| Exécution financière | Exécute ou annule | Rend le verdict et met à jour les cumuls |
| Documents | Stockage des pièces | Aucun stockage |

Le module n'a aucune connaissance du client : il ne reçoit que les champs nécessaires au contrôle.

**Conclusion partielle.** Le projet vise à doter l'entreprise d'un mécanisme centralisé et indépendant qui dit si une transaction est autorisée et pourquoi, par analyse de trafic, sans connaître le client et sans exécuter les paiements.

## PARTIE II — SPÉCIFICATION DES BESOINS

### 7. Acteurs

| Acteur | Rôle |
| --- | --- |
| Plateforme appelante | Système de paiement de l'entreprise : soumet les transactions, reçoit le verdict, exécute ou non, confirme le résultat |
| Prestataire de service (Orange, MTN, Wave, Moov, SODECI) | Exécute le service PAYIN ou PAYOUT ; n'échange pas avec le module |
| Module AML | Évalue, tient les cumuls, génère les alertes, applique la liste noire |
| Administrateur conformité | Paramètre règles et seuils, inscrit et lève les entrées de la liste noire (double validation) |
| Responsable de surveillance | Consulte alertes et activité par agence et par partenaire ; surveille le réseau sans le gérer |

### 8. Besoins fonctionnels

1. Recevoir et valider une demande d'évaluation (identifiant unique, service, origine, destination, montant, horodatage).
2. Contrôler la liste noire sur l'origine et la destination : téléphone d'abord, identité si elle est fournie.
3. Appliquer les règles communautaires puis internes qui correspondent au service (PAYIN ou PAYOUT), à l'agence et au partenaire.
4. Évaluer les plafonds de montant (dont celui du PAYOUT), le nombre, le cumul, la série de montants et le délai, par période.
5. Rendre un verdict AUTORISÉE ou BLOQUÉE avec les motifs.
6. Générer une alerte à chaque blocage ; bannir la cible quand l'alerte relève d'une interdiction.
7. Réserver provisoirement les cumuls avant l'exécution.
8. Recevoir le résultat de l'exécution, confirmer ou libérer la réservation et calculer le solde.
9. Gérer les règles (création, versions, activation) et la liste noire (inscription, levée à double validation).
10. Consulter les alertes, les motifs et l'historique des évaluations par transaction, agence et partenaire.
11. Conserver une trace exploitable de chaque évaluation.

### 9. Besoins non fonctionnels

- Verdict synchrone, délai court (objectif à mesurer en démonstration) : les règles lisent des compteurs précalculés, jamais l'historique brut.
- Idempotence par identifiant de transaction ; compteurs atomiques.
- Mode de défaillance : si le module est indisponible, refus sur les flux irréversibles (PAYOUT) ; tolérance encadrée sous un seuil, avec revue a posteriori.
- Journal d'audit : règle déclenchée, valeurs cumulées, horodatage, auteur ; conservation 10 ans.
- Règles versionnées, seuils paramétrables sans redéploiement.
- Authentification machine à machine de l'appelant.

### 10. Exigences techniques, plateformes et acteurs cibles

**Plateformes cibles.** Le module est un service backend indépendant, sans interface pour le client final. Il est appelé par les plateformes de paiement de l'entreprise (machine à machine) et offre une consultation minimale à l'administrateur conformité et au responsable de surveillance. Trois environnements : développement, test, production. Aucun choix de pile technique à ce stade.

**Interfaces (proposition).**

- `POST /aml/v1/evaluations` : reçoit une transaction, retourne le verdict.
- `POST /aml/v1/evaluations/{transaction_id}/confirm` : reçoit le résultat de l'exécution (réussie, échouée ou annulée) et met à jour cumuls et solde.

**Exigences.** API REST sécurisée ; authentification et autorisation de la plateforme appelante ; idempotence ; validation des données ; cohérence des accès concurrents aux cumuls ; journalisation des verdicts et des changements d'état.

| Code HTTP | Signification |
| --- | --- |
| 200 | Évaluation effectuée (AUTORISÉE ou BLOQUÉE) |
| 400 | Requête mal formée |
| 401 / 403 | Authentification invalide / accès non autorisé |
| 409 | Conflit d'idempotence (même clé, contenu différent) |
| 422 | Données métier invalides |
| 500 / 503 | Erreur interne / module indisponible : jamais interprété comme une autorisation |

**Conclusion partielle.** Les besoins définissent un moteur backend indépendant, sécurisé et fiable, qui s'intègre aux plateformes existantes sans prendre en charge l'exécution des paiements.

## PARTIE III — FONCTIONNEMENT DU MODULE PAR NIVEAU

### Niveaux d'analyse

| Niveau | Question posée | Exemples de règles |
| --- | --- | --- |
| Transaction | Ce montant, ce service, cette origine et cette destination sont-ils permis ? | Montant max par transaction, plafond du PAYOUT, liste noire |
| Numéro de téléphone | Le numéro dépasse-t-il nombre ou cumul sur la période ? | Cumul max, répétition de montants, délai minimal |
| Agence | L'agence concentre-t-elle un volume anormal ou fractionne-t-elle ? | Fractionnement et fraude à la commission, volume |
| Partenaire réseau | Le réseau du partenaire dépasse-t-il ses plafonds ? | Cumul par partenaire |

### 11. Règles AML

Une règle s'applique à un ou plusieurs services (PAYIN, PAYOUT, ou les deux), peut viser une agence ou un partenaire réseau, et porte une famille :

- **Règle communautaire (réglementaire)** : issue de la réglementation UMOA, par exemple un compte ou un numéro qui ne doit pas dépasser un montant donné.
- **Règle interne** : fixée par l'entreprise selon son appréciation du risque.

**Paramètres d'une règle**

- Type de service visé et moment du contrôle (avant, après).
- Période : heure, jour, semaine ou mois.
- Nombre maximal de transactions ; montant cumulé maximal ; montant maximal par transaction (un PAYOUT ne doit pas dépasser un montant donné).
- Solde : calculé et conservé dans les cumuls, mais exclu des règles en V1 sur décision de l'encadreur ; un seuil de solde est prévu en V2.
- Série de montants répétés et délai minimal entre deux transactions.
- Conséquence : **bloquer** la transaction, ou **bannir** (interdiction : transaction bloquée et cible inscrite en liste noire).

Une règle sans transaction préalable s'applique quand même, aux PAYIN comme aux PAYOUT.

**Typologie**

- Fractionnement : plusieurs petites opérations sous un plafond, ou fraude à la commission (10 × 10 000 F rapportent 20 F au lieu de 10 F pour 100 000 F). Appliquée au niveau de l'agence, pour les distributeurs.
- Répétition de montants, de numéros ou d'agences ; transactions rapprochées.
- Dépassement de plafond sur les montants.

### 12. Accumulation

Le module tient des compteurs par **cible** (numéro de téléphone, agence, partenaire réseau), par **service** et par **tranche de période** :

| Période | Clé (exemple) |
| --- | --- |
| Heure | 2026112610 (date complète + heure) |
| Jour | 20261126 |
| Semaine | 2026-W48 |
| Mois | 202611 |

Chaque compteur porte : nombre de transactions, montant cumulé, solde calculé, série de montants.

**Avant** la transaction : lecture des compteurs et évaluation des règles, avec réservation provisoire. **Après** : si la transaction réussit, la réservation est confirmée ; si elle échoue, est annulée ou expire, elle est libérée. Une transaction bloquée, annulée ou rejouée (même clé d'idempotence) ne gonfle jamais les cumuls. Les compteurs sont modifiés de façon atomique.

### 13. Alertes, blocage et liste noire

Toute alerte bloque la transaction : le blocage n'est plus une entité séparée, il est porté par l'**alerte**.

| Nature de l'alerte | Effet |
| --- | --- |
| Interdiction (cible en liste noire, règle de conséquence « bannir ») | Transaction bloquée et cible inscrite en liste noire |
| Dépassement de seuil (nombre, cumul, montant, série, délai) | Transaction bloquée uniquement, sans bannissement |

**Liste noire.** Chaque inscription garde la cause, la description, l'origine (manuelle ou automatique), la date, la portée (tous services ou un service) et le statut. La levée exige une double validation (contrôleur distinct de l'auteur).

**Reconnaissance d'une cible.** D'abord par le numéro de téléphone ; ensuite, si la transaction les fournit, par nom, prénom, date et lieu de naissance. Données normalisées (casse, accents, espaces, format du numéro). Nom et prénom seuls ne suffisent jamais à bannir. Les deux côtés de la transaction sont vérifiés.

### 14. Cinématique et verdict

1. La plateforme soumet la transaction (identifiant unique, horodatage, service, origine, destination, montant).
2. Le module vérifie l'appelant et l'idempotence.
3. Contrôle de la liste noire sur l'origine et la destination.
4. Évaluation des règles communautaires puis internes applicables au service, à l'agence et au partenaire.
5. Verdict : **AUTORISÉE**, ou **BLOQUÉE** avec la liste des motifs (code de règle, famille, valeurs mesurées), accompagné du score. Une alerte est créée pour chaque blocage.
6. La plateforme exécute ou non, puis confirme le résultat : les cumuls sont mis à jour si la transaction a réussi.

Les motifs détaillés sont réservés à la plateforme et aux superviseurs ; ils ne sont pas exposés au client final.

**Score de risque : taux de consommation du plafond.** Comme toute alerte bloque, le score ne décide pas du verdict : il mesure à quel point une transaction autorisée s'approche des limites. Pour chaque règle à seuil applicable (nombre de transactions, cumul, montant), le module calcule la valeur après transaction divisée par le seuil ; le score est le taux le plus élevé, ramené sur 100.

Exemple : plafond journalier d'un numéro de 500 000 F, 380 000 F déjà cumulés, transaction de 70 000 F : score = 450 000 ÷ 500 000 = 90.

| Score | Niveau | Effet |
| --- | --- | --- |
| 0 à 69 | Faible | Autorisée |
| 70 à 99 | Élevé | Autorisée, signalée au responsable de surveillance |
| 100 et plus | Dépassé | Bloquée, avec alerte |

Les règles sans seuil numérique (liste noire, interdiction) n'entrent pas dans le score : elles bloquent directement. Les bornes 70 et 100 sont des paramètres fixés par l'entreprise, pas une norme réglementaire. Un score élevé répété sur un même numéro ou une même agence est la signature du fractionnement juste sous les plafonds.

**Conclusion partielle.** Le module fonctionne en trois temps : un contrôle avant la transaction, un verdict motivé (autorisée ou bloquée), puis une mise à jour des cumuls après son succès. Les règles s'appliquent aux niveaux transaction, numéro, agence et partenaire réseau, pour les PAYIN comme pour les PAYOUT.

## PARTIE IV — TESTS ET VALIDATION

### 15. Scénarios de validation

| Scénario | Résultat attendu |
| --- | --- |
| Aucune règle violée | AUTORISÉE |
| Plafond de nombre ou de cumul atteint | BLOQUÉE, alerte de seuil, sans bannissement |
| PAYOUT au-dessus du montant maximal | BLOQUÉE avec motif |
| Règle d'interdiction violée | BLOQUÉE et cible en liste noire |
| Numéro déjà en liste noire, en origine ou en destination | BLOQUÉE |
| Même clé et même contenu | Pas de nouvelle évaluation |
| Même clé, contenu différent | Conflit 409 |
| Exécution confirmée | Cumuls et solde mis à jour |
| Exécution échouée ou annulée | Réservation libérée, cumuls inchangés |
| Module indisponible | Aucune autorisation implicite |
| Cumul à 90 % du plafond après transaction | AUTORISÉE, score 90, signalée au responsable de surveillance |
| Aucune règle à seuil applicable | Score 0 |

**Conclusion partielle.** Ces scénarios vérifient le verdict, les alertes, la liste noire et la cohérence des cumuls.

## CONCLUSION GÉNÉRALE

Le module AML apporte à l'entreprise un contrôle indépendant, appelé par API, qui répond à chaque transaction par un verdict motivé, fondé sur l'analyse du trafic et des cumuls par agence et par réseau. Il ne connaît pas le client et n'exécute aucun paiement : il autorise ou bloque, et dit pourquoi.

## ANNEXES

### Annexe A. Ce que le module doit éviter

- Exiger ou stocker des données de KYC, des documents ou des authentifiants.
- Appliquer une règle hors de son contexte (service, agence, partenaire, moment).
- Laisser passer une opération interdite puis corriger après coup.
- Compter une transaction échouée, bloquée ou en double dans les cumuls.
- Bannir sur un simple nom et prénom, ou sans trace de cause et de date.
- Bloquer sans piste d'audit, ou bannir sans possibilité de levée encadrée.
- Se laisser contourner par le fractionnement.

### Annexe B — Points à trancher par l'encadreur

- **Définition du solde** : cumul `PAYIN` moins cumul `PAYOUT` sur la période (formule et périmètre à valider). Tranché : solde calculé mais exclu des règles AML en V1, seuil de solde reporté en V2.
- **« Règles de l'assurance l'entreprise »** : interprétées comme règles internes de protection / garde-fou de l'entreprise.
- **Bannissement automatique** : limité aux règles d'interdiction formelle.
