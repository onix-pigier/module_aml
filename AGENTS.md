# Mémoire projet AML InTouch

## 1. Contexte et objectif
-   Projet académique de conception/réalisation d'un moteur AML pour le
    Groupe InTouch, dans le cadre d'une soutenance de diplôme.
-   InTouch intervient dans les paiements électroniques et
    l'agrégation/interconnexion de moyens de paiement.
-   Le moteur est un backend indépendant, API-first, qui évalue les
    transactions avant règlement et retourne une recommandation au
    système appelant.
-   Le moteur ne réalise jamais le paiement : le système partenaire
    reste responsable de son exécution.
-   V1 : contrôle transactionnel temps réel, décision déterministe et
    traçabilité.
## 2. Périmètre V1
**Inclus :** API M2M d'évaluation ; contrôle obligatoire `PRE_AUTH` ;
identification des parties/contexte réseau ; screening ; règles AML ;
score et décision ; alertes ; cumuls et réservations provisoires ;
confirmation du règlement ; audit des évaluations et transitions.
**Exclus :** exécution/orchestration du paiement ; portefeuille client,
inscription, dépôt/retrait ; investigation conformité approfondie ;
gestion de dossiers ; reporting analytique/tableaux de bord historiques
; évaluation post-exécution comme mode normal. Toutes les transactions
concernées passent par `PRE_AUTH`.
## 3. Stack technique du prototype
  Domaine                                 Choix
  --------------------------------------- ---------------------------
  Langage / backend                       TypeScript / NestJS
  Base / ORM                              PostgreSQL / TypeORM
  Conteneurisation                        Docker
  Tests unitaires et intégration          Jest
  Tests API                               Postman
  Packages / versionnement                Yarn / Git-GitHub
  Hébergement de démonstration envisagé   VPS Linux Ubuntu + Docker
Ces choix décrivent le prototype académique, pas une infrastructure
officiellement adoptée par InTouch. Hébergeur et capacité serveur
restent à déterminer. **Redis n'est pas retenu** : PostgreSQL suffit en
V1 pour les cumuls et réservations. Ne pas ajouter de technologie sans
besoin justifié.
## 4. Architecture
-   Cible : monolithe modulaire NestJS ; PostgreSQL est la source de
    vérité.
-   Transactions SQL et mécanismes de verrouillage adaptés pour la
    cohérence des cumuls/réservations en concurrence.
-   Pas de microservices ni de composants distribués inutiles en V1.
-   Modules indicatifs : `evaluations`, `transactions`, `parties`,
    `screening`, `rules`, `scoring`, `decisions`, `alerts`,
    `accumulations`, `confirmations`, `audit`.
-   Conserver la structure et les conventions déjà présentes dans le
    dépôt si elles existent.
## 5. Entités métier retenues
Neuf entités principales : `PARTENAIRE_RESEAU`, `AGENCE`, `SERVICE`,
`TRANSACTION`, `REGLE_AML`, `ACCUMULATION`, `ALERTE`, `LISTE_NOIRE`,
`ACTEUR_SURVEILLE`. - Ne pas multiplier les entités sans nécessité
démontrée. - Pas de `GUICHET`, `GUICHETIER` ou `GROUPE_RESEAU` dans le
périmètre retenu. - Pas de rapprochement d'identités entre
providers/partenaires en V1 : les parties sont isolées par partenaire. -
Ne pas inventer un processus KYC complet ; utiliser les identifiants
disponibles des parties.
## 6. Parcours fonctionnels
1.  Réception/validation de la demande et idempotence.
2.  Identification des parties et du contexte réseau.
3.  Screening des acteurs surveillés et listes configurées.
4.  Application des règles AML pertinentes.
5.  Calcul du score et détermination de la décision.
6.  Génération des alertes et réservation des cumuls.
7.  Retour de la décision au système partenaire.
8.  Confirmation du règlement et mise à jour des réservations, sans
    nouvelle évaluation.
## 7. Règles AML et décision
-   Conditions d'une règle reliées par `AND` ou `OR`.
-   Fenêtres : horaire, journalière, hebdomadaire, mensuelle.
-   Contrôles : nombre d'opérations, montants cumulés, seuils,
    fractionnement, plafonds payout.
-   Actions : `BLOCK`, `REVIEW`, `WARN`; priorité :
    `BLOCK > REVIEW > WARN`.
-   Correspondance : `BLOCK` → `REJECTED` ; `REVIEW` → `REVIEW` ; `WARN`
    → `APPROVED`.
-   Score indicatif, il ne détermine pas seul la décision :
    `score = min(100, somme des poids_score des règles déclenchées)`.
-   Chaque règle compte une seule fois par évaluation ; aucune règle
    déclenchée = score `0`.
-   Distinguer état de traitement d'une alerte, effet de l'alerte,
    décision transactionnelle et bannissement d'un acteur.
## 8. Cumuls et réservations
-   Les réservations provisoires intègrent les transactions en cours
    dans les cumuls AML.
-   `REVIEW` entraîne également une réservation provisoire.
-   TTL configurable par partenaire, avec valeur globale de repli.
-   À expiration : politique `retain`, aucune libération automatique ;
    statut `EXPIRED_PENDING_RECONCILIATION`.
-   `CONFIRMED` : réservation convertie en montant confirmé, toujours
    comptabilisé.
-   `FAILED` ou `CANCELLED` : réservation libérée.
-   Transitions auditables ; éviter doubles libérations et incohérences
    concurrentes.
-   Statuts envisagés : `PROVISOIRE`, `CONFIRME`, `LIBERE`,
    `EXPIRED_PENDING_RECONCILIATION`, `NON_APPLICABLE`.
## 9. API et routing
**Évaluation :** `POST /aml/v1/evaluations` - Contrôle V1 : `PRE_AUTH`
uniquement. - Entrée : `idempotency_key`, `timestamp_eval`, transaction,
contexte réseau, parties. - Transaction : `transaction_id`, `type_flux`,
`type_transac`, `montant`, `devise`, `date_heure`. - Contexte :
`partenaire_id`, `agence_id`, `service_id`, `canal`. - Parties :
émetteur et bénéficiaire ; identifiants possibles : téléphone normalisé,
pièce, autre identifiant, nom, pays. - Au moins un identifiant
exploitable parmi les parties. - `solde_calcule` a été retiré : ne pas
le réintroduire. - `transaction_id` unique au minimum dans le périmètre
partenaire. - Même clé + même contenu = retransmission idempotente ;
même clé + contenu différent = `409`. Nouvelle opération = nouvelle
clé. - Montants : représentation monétaire exacte, pas de flottant
binaire.
**Confirmation :** `POST /aml/v1/evaluations/{transaction_id}/confirm` -
Corps prévu : `idempotency_key`, `timestamp_confirmation`,
`statut_reglement`. - Statuts : `CONFIRMED`, `FAILED`, `CANCELLED`. -
Liée à l'évaluation, au partenaire et à la transaction ; met à jour les
réservations sans réévaluer. - Gérer doublons, confirmations
inconnues/tardives/contradictoires sans écrasement silencieux.
**Réponse :** `evaluation_id`, `transaction_id`, `idempotency_key`,
décision, score, `motif`/`motif_code`, message utilisateur neutre,
statut/TTL réservation, règles déclenchées et alertes. - Ne pas exposer
les détails internes sensibles sans nécessité. - `APPROVED` signifie que
le moteur ne s'oppose pas à l'exécution ; il n'exécute pas le
paiement. - `REVIEW` n'est jamais une autorisation implicite.
## 10. Erreurs et sécurité
  HTTP        Signification
  ----------- -------------------------------------------------------
  200         Évaluation effectuée, quelle que soit la décision AML
  400         Requête mal formée
  401 / 403   Authentification / autorisation
  409         Conflit d'idempotence
  422         Données métier invalides
  500 / 503   Erreur interne / moteur indisponible
-   Politique fail-closed : timeout, panne ou erreur technique ne valent
    jamais `APPROVED`; le partenaire ne règle pas sans réponse AML
    valide.
-   Sécuriser les API M2M, valider les entrées et protéger les données
    sensibles.
-   Journaliser décisions, versions de règles, événements et transitions
    ; ne jamais journaliser les secrets.
## 11. Tests
-   Jest : tests unitaires règles, conditions, score, décisions et
    transitions.
-   Intégration : NestJS, TypeORM et PostgreSQL.
-   Postman : scénarios API M2M, erreurs et confirmations.
-   Docker : environnement reproductible.
-   Tester : absence de règle ; `WARN`/`REVIEW`/`BLOCK` ; priorités ;
    idempotence et conflit 409 ; réservations ;
    confirmation/échec/annulation/expiration ; indisponibilité ;
    concurrence et absence de double libération.
-   Une erreur technique ne doit jamais être convertie en approbation.

## 12. Consignes aux agents IA
-   Lire ce fichier avant toute tâche sur le projet.
-   Respecter le périmètre V1 et les décisions validées.
-   Ne pas réintroduire Redis, microservices ou fonctions hors périmètre
    sans demande explicite.
-   Ne pas multiplier entités, abstractions ou dépendances « au cas où
    ».
-   Ne pas modifier contrats API ou règles métier sans expliciter
    l'impact.
-   Ne pas confondre décision AML et statut opérationnel du paiement.
-   Ne pas inventer l'organisation interne, les procédures ou les
    contraintes réglementaires propres à InTouch.
-   Distinguer **validé**, **proposé** et **à confirmer**.
-   Avant toute migration, examiner le schéma existant et les données
    concernées.
-   Ajouter des tests ciblés à chaque changement métier.
-   Privilégier une solution simple, testable, transactionnelle et
    maintenable.
-   Si une ambiguïté métier bloque l'implémentation, poser une question
    précise au lieu d'inventer.
