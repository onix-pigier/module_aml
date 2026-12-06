# Module AML InTouch — consignes projet

> Source de vérité : le mémoire de soutenance, *Mise en place d'un module AML pour une fintech — cas d'InTouch*, extrait dans `docs/` : `specification.md`, `modele.md` (RG, dictionnaire, MLD, MPD), `api.md` (routes, annexes = contrat JSON exact), `recette.md`.
> Tout autre document (ancien cahier des charges, anciennes versions de ce fichier) est obsolète.
> Le code doit **prouver le mémoire** : chaque comportement décrit ici doit pouvoir être démontré devant le jury.
> Statuts : **[validé]** = écrit dans le mémoire · **[proposé]** = choix d'implémentation à confirmer · **[à confirmer]** = question ouverte, ne pas inventer.

## 1. Contexte et objectif [validé]
- Projet académique (licence pro, PIGIER) réalisé lors d'un stage au Groupe InTouch.
- Module AML **indépendant, appelé par API** avant chaque transaction : il rend un verdict motivé, la plateforme garde la maîtrise de l'exécution.
- Le module n'exécute jamais le paiement.
- **[validé — encadreur, 04/12/2026]** Module M2M : le **seul acteur** de la conception est la plateforme de paiement. Le service conformité n'est pas un acteur ; l'interface `/admin` et les routes protégées par `x-utilisateur` sont des **outils d'exploitation** (textes visibles : « Exploitation »).
- Objectif de performance : réponse en moins d'une seconde en charge normale.

## 2. Périmètre V1 [validé]
**Inclus** : évaluation avant exécution, contrôle des parties en liste noire, règles AML par pays, score et signalement, alertes, inscription automatique en liste noire, cumuls avec réservation / confirmation / libération / expiration, simulation, administration des accumulateurs, liste noire avec levée en double validation, consultation des alertes et des transactions signalées, journalisation. **[validé — 04/12/2026, BF12, RG 18 et 19]** contrôle après exécution par les règles `APRÈS` (à la confirmation `REUSSIE`) ; règle d'écart au profil habituel (numéros de téléphone) ; conséquence `ALERTER` (alerte sans blocage).

**Exclus** : exécution du paiement, KYC, gestion de dossiers et investigation, tableaux de bord, déclarations CENTIF-CI, seuil de solde (le solde n'entre pas dans les règles en V1), profil habituel des agences et des partenaires (évolution, `docs/evolutions.md`).

## 3. Stack [validé]
| Domaine | Choix |
|---|---|
| Langage / framework | TypeScript / NestJS (un module par domaine) |
| Base / ORM | PostgreSQL 16 / **Prisma** (`schema.prisma` = traduction directe du MLD) |
| Documentation API | Swagger (OpenAPI), publiée sur `/docs` |
| Interface `/admin` | **[validé — demande du 30/11/2026]** Next.js 16 + Tailwind CSS 4 (`interface-admin/`), export statique servi par Nest à la même origine que l'API |
| Tests | Vitest (projet en ESM) : unitaires + recette e2e des 19 scénarios (**[validé — 04/12/2026]** 17 à 19 ajoutés) |
| Conteneur / CI | Docker (conteneur sans droits admin) / GitHub Actions |
| Paquets | npm |

Interdits sans demande explicite : Redis, file de messages, microservices, autre ORM, nouvelle dépendance « au cas où ». `@nestjs/observe` (APM vers un service externe), `@nestjs/mau` et le script `nest deploy`, présents depuis l'initialisation, ont été retirés le 30/11/2026.

- **Surcharge npm (01/12/2026)** : `"overrides": { "@prisma/config": { "effect": "3.22.5" } }` corrige GHSA-7589-6fvf-x4pw (ReDoS ; `@prisma/config` 7.10.1 épingle `effect` 3.20.0) sans rétrograder Prisma en 6.12 comme le proposait `npm audit fix --force`. Paquets de développement seulement (absents de l'image d'exécution). **À retirer** dès qu'une version 7.x de `@prisma/config` dépend d'`effect` ≥ 3.22.5, sinon la surcharge le rétrograderait. Même méthode pour `"@nestjs/cli": { "minimatch": "11.0.10" }` (05/12/2026) : GHSA-3924-r96c-gp9w, gravité faible ; `@nestjs/cli` 12.0.15 épingle `minimatch` 11.0.9 ; à retirer dès qu'une version de la CLI dépend de 11.0.10 ou plus. `npm audit` est à 0 à la racine et dans `interface-admin/` (lockfile séparé, à auditer à part).
- **Statistiques d'usage désactivées (01/12/2026)** : `@scarf/scarf` (installé par `swagger-ui-dist`, via `@nestjs/swagger`) envoie des statistiques d'usage à l'installation. Désactivé par `"scarfSettings": { "enabled": false }` dans `package.json` (vaut pour npm 10 dans Docker et la CI, qui ignore `allowScripts`), et refusé dans `allowScripts` (npm 11).

## 4. Architecture [validé]
- Monolithe modulaire NestJS ; PostgreSQL est la seule source de vérité.
- Modules alignés sur les opérations du MCT : évaluations, confirmations, accumulations, règles, liste noire, alertes, référentiel (pays, services, partenaires, agences), journal.
- Conserver la structure et les conventions déjà présentes dans le dépôt.

## 5. Modèle de données [validé]
**[validé — encadreur, 04/12/2026]** MCD : **9 entités et 14 associations** (RG 1 à 17 de `docs/modele.md`).
- Entités (une table chacune) : `PAYS`, `SERVICE`, `PARTENAIRE_RESEAU`, `AGENCE`, `TRANSACTION`, `REGLE_AML`, `ACCUMULATION`, `ALERTE`, `LISTE_NOIRE`.
- 8 dépendances fonctionnelles (x,1), traduites en clés étrangères : RELEVER (Transaction → Service), BENEFICIER (Transaction → Partenaire), DEROULER (Transaction → Pays), APPLIQUER (Règle → Pays), RATTACHER (Accumulation → Pays), RAPPORTER (Alerte → Liste noire), APPARTENIR (Agence → Partenaire), CIBLER (Liste noire → Agence).
- 6 associations composites (n,n), une table chacune : `IMPLIQUER`, `ALIMENTER`, `EVALUER`, `CONCERNER`, `ENCADRER`, `VISER`.
- Relations supprimées du MCD : Service – Liste noire (la liste noire est **globale** : colonne `code_Serv` de `LISTE_NOIRE` retirée), Règle – Accumulation (table `COMPARER` retirée : journal jamais lu par le calcul des cumuls), Règle – Alerte et Alerte – Transaction (gardées au niveau physique, voir les écarts ci-dessous). Migration `20261204010000_liste_noire_globale_sans_comparer` (bases `aml` et `aml_test` vérifiées avant : aucune inscription limitée à un service, `comparer` vide).
- Pas d'`ACTEUR_SURVEILLE`, `GUICHET`, `GUICHETIER`, `CLIENT`, `GROUPE_RESEAU` ni `BLOCAGE` (fusionné dans `ALERTE`).
- **[validé — 06/12/2026]** `paysCode` = code ISO du pays (`CI`, `GN`) : il doit exister et être actif dans `PAYS`, sinon 422, sur toutes les routes qui le reçoivent (plus de format imposé). Un « groupe réseaux » de la plateforme (`CITCH`, `APPROPROXY`…) n'est pas un pays : la plateforme le traduit en code ISO. `code_Pays` VARCHAR(8) et `code_Serv` VARCHAR(30) (codes de service réels de plus de 15 caractères) : migration `20261206100000_code_pays_code_service`. Destinataire autre qu'un numéro de téléphone : non pris en charge en V1 (422, `docs/evolutions.md`).
- Le pays porte la devise des seuils (RG 12, RG 15). Une transaction déclarée dans une autre devise est refusée sans être enregistrée.
- Services : `PAYIN` (paiement marchand, cashout) et `PAYOUT` (cashin).
- Les colonnes suivent le MLD de `docs/modele.md` (ex. `code_Reg`, `cible_Reg`, `seuilSig_Reg`, `tranche_Acc`, `etat_Res`, `valMes_Eval`…). Ajouter une colonne reste possible si un besoin validé l'exige ; ajouter une table, non.
- Identité en liste noire : `nom_LN`, `pren_LN`, `dateLieuN_LN` (date et lieu de naissance), `numPiece_LN`.
- **[validé]** Colonnes ajoutées au MLD dans `TRANSACTION` : `cleIdem_Trans` (unique), `empreinte_Trans` (SHA-256 du contenu), `dateEval_Trans` (heure serveur UTC), `reponse_Trans` (réponse 200 figée, détail complet des mesures). `ident_Trans` en `text`.
- **[validé]** `EVALUER` garde une ligne par règle : la mesure la plus consommée ; le détail complet est dans `reponse_Trans`.
- **[validé]** `score_Trans` sans borne haute (l'annexe 2 fait foi, score 150) ; le « 0 à 100 » du dictionnaire est caduc.
- **[validé]** `statTrait_Al` : `NOUVELLE`, `EN_COURS`, `TRAITEE`, `CLASSEE`. **[validé — 30/11/2026]** La V1 crée en `NOUVELLE`, consulte et filtre (BF11) ; aucune route de transition (traitement hors du module, exclusion « gestion de dossiers et investigation ») : évolution V2, `docs/evolutions.md`.
- **[validé — 30/11/2026]** Colonne ajoutée au MLD dans `LISTE_NOIRE` : `dateLev_LN` (timestamptz, NULL), date de la levée effective, renseignée à l'étape 2 depuis `Horloge` et exposée `dateLevee` (tableau 4 de la spécification : les levées gardent auteur et date). Impact mémoire : dictionnaire, MLD et MPD de LISTE_NOIRE.
- **[validé]** `serie_Acc` est conservée mais n'est **pas** source de vérité (voir §12, série de montants).
- **[validé — 04/12/2026, RG 18 et 19]** Colonnes ajoutées au MLD dans `REGLE_AML` : `facteur_Reg` (N 4, facteur d'écart toléré en pourcentage de la moyenne, 300 = × 3), `fenetre_Reg` (N 3, jours), `histMin_Reg` (N 4, transactions réussies) ; NULL = règle sans écart. Valeurs ajoutées : `conseq_Reg` `ALERTER`, `conseq_Al` `ALERTE`, `result_Eval` `NON_APPLICABLE` (A 14). Valeurs d'énumération ajoutées par la migration `20261204100000`. Contraintes `CHECK` de `regle_aml` (refus à la création, aucune route de création de règle) : `regle_apres_sans_blocage`, `regle_apres_mesures`, `regle_ecart_coherente` (`20261204100100` ; facteur 101 à 9999, fenêtre 1 à 366 jours, historique minimal 1 à 9999 depuis `20261205130000`), `regle_apres_periode` (`20261205080000`), `regle_bannir_sans_partenaire` (`20261205082000`), **[validé — revue du 05/12/2026]** `regle_mesure_avec_cible` (`20261205130000` : une règle à mesure a une cible ; sans cible, seules les règles techniques sans mesure) ; mêmes vérifications au démarrage (`src/evaluations/configuration.ts`, « Règle mal configurée », démarrage non bloqué), qui signale aussi une règle `APRÈS` sans aucune mesure (acceptée par la base, jamais appliquée). MPD : `REGLE_AML` 306 octets, `EVALUER` 109 octets ; **[validé — 05/12/2026]** `TRANSACTION` 2 832 octets (5 attributs techniques au MLD, `reponse_Trans` 2 400), `LISTE_NOIRE` 700, `ALERTE` 353 (sans `ref_Trans` ni `code_Reg`), `ALIMENTER` 120 millions de lignes ; volume logique total 44,52 Go (**[06/12/2026]** `code_Pays` 8 caractères, `code_Serv` 30) ; disque recommandé 120 Go SSD (note technique hors mémoire, `docs/modele.md`).

### Écarts assumés entre conception et implémentation [validé — encadreur, 04/12/2026]
- **Alerte rattachée à sa transaction au niveau physique** : `ALERTE.ref_Trans` (NOT NULL, clé étrangère vers `TRANSACTION`) est gardée alors que le MCD ne relie pas Alerte et Transaction. Justification : traçabilité d'une alerte (quelle évaluation l'a produite), filtre des alertes par agence via `IMPLIQUER`, motif rejouable avec la réponse figée.
- **Alerte rattachée à une règle au niveau physique** : `ALERTE.code_Reg` (NOT NULL, clé étrangère vers `REGLE_AML`) est gardée alors que le MCD ne relie pas Alerte et Règle. Justification : traçabilité (quelle règle a été violée). Conséquence : l'alerte d'une partie listée doit elle aussi porter une règle, d'où la règle technique `R_LISTE_NOIRE_<pays>` (famille INTERNE, contrôlée `AVANT`, sans cible, sans mesure) obligatoire pour chaque pays actif ; son absence est signalée au démarrage et donne un 500 sans verdict pour une partie listée de ce pays.
- **[validé — 05/12/2026]** Écart assumé : la base réelle conserve ref_Trans et code_Reg dans ALERTE pour la traçabilité (60 octets par alerte, soit 30 000 000 octets, 0,03 Go) ; le MPD du mémoire, dérivé du MLD, ne les compte pas. (`docs/modele.md`, sous le MLD ; ni au MLD ni au tableau 24 du MPD.)
- **Conséquence `BANNIR`** : valeur technique de la conséquence « interdiction » du mémoire (règle d'interdiction : blocage + inscription automatique en liste noire ; alerte `BANNISSEMENT`). `BLOQUER` = blocage seul (alerte `BLOCAGE`). Énumérations non renommées ; correspondance documentée dans `docs/modele.md` (dictionnaire).
- Le code ne cite aucun numéro de RG : il nomme l'association ou l'énoncé de la règle (la numérotation du mémoire peut changer). Exception tolérée : les commentaires des migrations déjà appliquées (`20261204100000`, `20261205082000`) gardent leur numéro de RG, car modifier une migration appliquée change son empreinte, vérifiée par Prisma.
- **[validé]** Téléphones normalisés en E.164 avec `libphonenumber-js` (numéro national lu dans le pays de la transaction) ; numéro invalide = 422.
- **[validé — 05/12/2026 : implémenté et testé]** Modèles Prisma avec des noms lisibles, mappés sur les noms du MPD (`@@map` / `@map`), pour que la base corresponde aux figures du mémoire (schéma identique aux migrations : `prisma migrate diff` vide).
- **[validé — 05/12/2026 : implémenté et testé]** Montants en entiers (`BigInt`, unité monétaire entière : XOF et GNF n'ont pas de subdivision). Jamais de flottant (`taux.spec.ts`, `mesures.spec.ts`).

## 6. Fonctionnement par niveau [validé]
La transaction traverse les niveaux dans l'ordre. Dès qu'un niveau rejette ou bloque, les suivants ne s'exécutent pas, **sauf les alertes et la journalisation**.
1. **Réception et vérification** : clé d'API, champs obligatoires, pays actif, devise du pays, cohérence nature / service, idempotence → 400, 401, 409, 422.
2. **Contrôle des parties** : recherche en liste noire du téléphone, de l'agence et de l'identité (nom, prénom, date de naissance), des deux côtés, sur données normalisées → partie listée = BLOQUÉE.
3. **Application des règles** : règles actives du pays, verrouillage des compteurs, mesures (montant unitaire, nombre, cumul par période, écart au montant habituel, série de montants identiques, délai minimal) → taux de consommation par règle.
4. **Décision** (**[validé — 04/12/2026]** RG 17) : une seule mesure violée d'une règle `BLOQUER` ou `BANNIR` suffit à bloquer ; une règle `ALERTER` alerte sans bloquer → AUTORISÉE ou BLOQUÉE, score, signalement.
5. **Alertes et journalisation** : une alerte par règle violée et par cible ; conséquence `BANNIR` = inscription automatique en liste noire ; journal de l'évaluation (mesures, seuils, motifs).
6. **Après l'exécution** : `REUSSIE` confirme les cumuls réservés puis applique les règles `APRÈS` sur les cumuls confirmés (**[validé — 04/12/2026]** BF12, RG 18 : alerte ou bannissement, jamais de blocage) ; `ECHOUEE` ou `ANNULEE` les libère ; les réservations non confirmées expirent et sont libérées.
7. **Administration** : consultation des cumuls, réinitialisation tracée, liste noire, suivi des alertes.

## 7. Règles, score et verdict [validé]
- Règle = pays + périmètre (`PAYIN` / `PAYOUT` / `TOUS`) + période (`HEURE` / `JOUR` / `SEMAINE` / `MOIS`) + cible comptée (`TÉLÉPHONE` / `AGENCE` / `PARTENAIRE`) + plafonds (`nbMax`, `cumMax`, `montMax`, `serie`, `delai`, ou écart : `facteur`, `fenetre`, `histMin`) + moment (`AVANT` / `APRÈS`) + conséquence (`ALERTER` / `BLOQUER` / `BANNIR` = « interdiction » du mémoire) + seuil de signalement. **[validé — 04/12/2026]** Une règle `APRÈS` mesure seulement `nbMax` / `cumMax` sur une période, sans seuil de signalement, et ne bloque jamais (RG 18) ; une règle `BANNIR` ne cible jamais un partenaire (RG 18) ; une règle d'écart est `AVANT` et cible un téléphone (RG 19).
- Famille : `RÉGLEMENTAIRE` ou `INTERNE`. Le périmètre doit être compatible avec les services concernés (RG 16).
- Une mesure est **violée si la valeur mesurée est strictement supérieure au seuil** (5/5 = 100 % reste autorisé).
- Taux d'une mesure = valeur mesurée (transaction courante incluse) / seuil × 100. Le délai minimal n'a pas de taux (`null`, annexe 3). **[validé — 04/12/2026]** Écart : seuil = `floor(facteur × somme / (100 × nb))` du profil, taux = montant / seuil × 100 ; sous l'historique minimal, contrôle `NON_APPLICABLE` (valeur = historique, seuil = minimum, taux null).
- **Score = taux le plus élevé, non plafonné**, parmi les évaluations avant exécution, règles `ALERTER` comprises (**[validé — 04/12/2026]** RG 17) : **au moins 100 si bloquée** (annexe 2 : score 150) ; une transaction autorisée peut dépasser 100 (règle `ALERTER` violée). Aucune mesure chiffrée = score 0. Formules exactes : §12.
- Champ `niveau` de la réponse : `FAIBLE` … `DEPASSE` (annexes 2 et 3) ; définition exacte : §12.
- Verdict : **AUTORISÉE** ou **BLOQUÉE**. Une transaction autorisée qui atteint le seuil de signalement d'une règle, ou **[validé — 04/12/2026]** dont une règle `ALERTER` est violée, est **signalée** (une transaction bloquée ne l'est jamais).
- Réponse 200 : format exact des annexes 2 et 3 (`verdict` `AUTORISEE`/`BLOQUEE`, `score`, `niveau`, `signalee`, `statutOperationnel`, `motifs`, `controles`, `alertes`, `cumuls`).
- Les règles sont paramétrables sans modifier le code.

## 8. Cumuls et concurrence [validé]
- Réservation provisoire des cumuls à l'évaluation autorisée ; confirmation ou libération selon le compte rendu ; libération des réservations expirées (minuteur du module toutes les `EXPIRATION_INTERVALLE_SECONDES`, et `POST /aml/v1/reservations/expirer`).
- **Aucun dépassement de plafond par simultanéité** : les compteurs d'une même cible sont verrouillés et traités l'un après l'autre. Preuve : scénario 12 (25 retraits simultanés → exactement 5 autorisés).
- Exigences d'implémentation :
  - créer la ligne de compteur si elle manque (`INSERT … ON CONFLICT DO NOTHING`), puis `SELECT … FOR UPDATE` : on ne verrouille pas une ligne qui n'existe pas ;
  - verrouiller plusieurs compteurs toujours dans le même ordre (tri par identifiant), sinon interblocages ;
  - verrouillage via `prisma.$transaction` avec SQL brut : l'API haut niveau de Prisma ne pose pas de verrou de ligne ;
  - aucune double libération ni double confirmation (transition de statut conditionnelle, sinon 409).

## 9. API [validé]
| Méthode | Route | Rôle |
|---|---|---|
| POST | `/aml/v1/evaluations` | Verdict, score, motifs, réservation provisoire |
| POST | `/aml/v1/evaluations/simulation` | Même contrôle, rien n'est enregistré |
| POST | `/aml/v1/evaluations/{reference}/confirm` | `REUSSIE` confirme et applique les règles `APRÈS`, `ECHOUEE` / `ANNULEE` libèrent |
| GET | `/aml/v1/transactions/{reference}` | Rejouer la réponse d'une évaluation |
| POST | `/aml/v1/reservations/expirer` | Libérer les réservations jamais confirmées |
| GET / POST | `/aml/v1/liste-noire` | Lister / inscrire manuellement |
| POST | `/aml/v1/liste-noire/{numero}/levee/demande` | Levée, étape 1 (demandeur) |
| POST | `/aml/v1/liste-noire/{numero}/levee/validation` | Levée, étape 2 (validateur ≠ demandeur) |
| GET | `/aml/v1/alertes` | Alertes et données de leur transaction (filtres statut, date de transaction, état, pays, agence, service, partenaire, destinataire) |
| GET | `/aml/v1/accumulations/cumuls` | Cumuls heure / jour / semaine / mois et reste avant plafond |
| POST | `/aml/v1/accumulations/reinitialisation` | Réinitialiser (motif obligatoire, auteur tracé) |
| GET | `/aml/v1/pays` | Pays actifs et devise |
| GET | `/aml/v1/services` | **[validé — demande du 06/12/2026]** Services actifs (code, libellé, type) |
| GET | `/aml/v1/partenaires` | **[validé — demande du 06/12/2026]** Partenaires réseau actifs (code, raison sociale) |
| GET | `/aml/v1/transactions-signalees` | Transactions signalées (proches d'un plafond ou ayant violé une règle `ALERTER`), mêmes filtres de transaction |

- Authentification : en-tête `x-api-key`, HTTPS, secrets fournis par l'environnement, jamais dans le code ni dans les logs.
- Requête d'évaluation : champs de l'annexe 1 (`reference`, `cleIdempotence`, `serviceCode`, `paysCode`, `natureOperation`, `montant`, `dateHeure`), complétés **[validé]** :
  - `numeroOrigine`, `numeroDestination`, `agenceOrigine`, `agenceDestination` : facultatifs ; au moins un numéro ou une agence, sinon 422 ;
  - `partenaireCode` : facultatif, déduit de l'agence (RG 10) ; fourni et différent du partenaire de l'agence = 422 ;
  - `devise` : facultative ; absente = devise du pays ; fournie et ≠ `dev_Pays` = 422 sans enregistrement (RG 15) ;
  - `identiteDeclaree` : objet facultatif `{ nom, prenom, dateNaissance (AAAA-MM-JJ), lieuNaissance?, numeroPiece? }` = identité du client ; stockée normalisée dans `ident_Trans` ; en liste noire `dateLieuN_LN` = « JJ/MM/AAAA, lieu » ; correspondance sur nom + prénom + date de naissance normalisés (BF3), ou sur `numeroPiece` ;
  - `natureOperation` : `CASHIN` ↔ PAYOUT ; `CASHOUT` et `PAIEMENT_MARCHAND` ↔ PAYIN ; sinon 422.
- Confirmation : corps `{ "statut": "REUSSIE" | "ECHOUEE" | "ANNULEE" }` (annexe 4). Même statut rejoué = même réponse ; statut contradictoire ou transaction BLOQUEE = 409. **[validé — 04/12/2026]** Réponse 200 `{ reference, statutOperationnel, reservations, alertes }` (annexe 4, exemple réel du scénario 18) : `alertes` = alertes des règles `APRÈS`, vide pour `ECHOUEE` / `ANNULEE`. Erreur (500 / 503) : rien n'est confirmé, la plateforme rejoue.
- Idempotence : même clé + même contenu = même réponse ; même clé + contenu différent = 409 ; deux requêtes simultanées avec la même clé : une seule évalue, l'autre rejoue ou reçoit 409.

## 10. Codes de réponse et sûreté [validé]
| Code | Signification |
|---|---|
| 200 | Évaluation rendue (autorisée **ou** bloquée : le verdict est dans le corps) |
| 201 | Inscription manuelle en liste noire créée (`POST /liste-noire`) |
| 400 | Requête mal formée |
| 401 | Clé d'API absente ou invalide |
| 404 | Référence inconnue (`GET /transactions/{reference}`, confirmation) |
| 409 | Conflit d'idempotence ou de statut |
| 422 | Donnée métier invalide (pays inactif, devise incohérente, nature incompatible, agence inconnue) |
| 500 / 503 | Erreur interne ou base indisponible, **sans verdict** |

**Fail-closed** : une erreur, une panne ou un timeout ne produit jamais d'autorisation implicite.

- **[validé — demande du 30/11/2026]** Erreurs inattendues : filtre global `FiltreErreurs` (`src/common/erreurs.filter.ts`, `APP_FILTER`). 503 si la base est indisponible ou saturée (codes Prisma P1001, P1002, P1008, P1017, P2024, P2028 ; SQLSTATE 55P03, 57014, 40001, 40P01, 53300, 57P01-03, 08xxx), sinon 500 ; corps `{ statusCode, message, erreur }` sans verdict, `erreur` = identifiant repris dans le journal avec la méthode, le chemin, la cause et la pile. Jamais de corps, de paramètres d'URL ni d'en-têtes dans le journal. Erreurs prévues (4xx) : réponse standard de Nest, non journalisées. Promesse rejetée non gérée ou exception non rattrapée : journalisée (`fatal`) puis arrêt du processus. Journal JSON si `NODE_ENV=production`. Tests : `erreurs.filter.spec.ts`, `test/erreurs.e2e-spec.ts`.

## 11. Recette : définition de « terminé » [validé]
Une fonctionnalité est terminée quand son scénario passe dans la recette automatisée (rejouée par GitHub Actions à chaque push).

| N° | Scénario | Attendu |
|---|---|---|
| 1 | Paiement marchand de 15 000 F | Autorisée, score 10 |
| 2 | Cumul à 90 % du plafond journalier | Autorisée et signalée, score 90 |
| 3 | Plafond journalier dépassé (510 000 / 500 000 F) | Bloquée, motif et alerte |
| 4 | PAYOUT au-dessus du maximum (400 000 / 300 000 F) | Bloquée |
| 5 | Règle d'interdiction (2 500 000 F) | Bloquée, numéro et identité en liste noire |
| 6 | Fractionnement en agence (6 retraits de 10 000 F) | 6e retrait bloqué |
| 7 | Idempotence | Même réponse ; 409 si contenu différent |
| 8 | Exécution échouée | Réservation libérée, cumul ramené à 0 |
| 9 | Délai minimal (5 s < 10 s) | Bloquée |
| 10 | Levée de liste noire en double validation | Refus au demandeur, levée par un second validateur |
| 11 | Sécurité | 401 sans clé, 422 si nature incohérente |
| 12 | Concurrence : 25 retraits simultanés | Exactement 5 autorisés |
| 13 | Pays et devise (GNF / XOF) | 422 si devise incohérente ; plafonds propres à chaque pays |
| 14 | API de cumuls | Cumul, maximum et reste exacts |
| 15 | Simulation | Verdict rendu, cumuls inchangés |
| 16 | Réinitialisation des accumulateurs | Refus sans motif ou sans confirmation ; remise à zéro tracée |
| 17 | Écart au profil habituel (ALERTER) | NON APPLICABLE sous 3 réussies ; 61 000 F > 300 % de 20 000 : autorisée, score 101, signalée, alerte |
| 18 | Règle APRÈS sur le cumul confirmé (ALERTER) | Alerte quand le confirmé atteint 240 000 / 200 000 F ; provisoire non compté |
| 19 | Règle APRÈS BANNIR (2 retraits réussis / heure) | 3e confirmation : numéro et identité inscrits ; opération suivante bloquée |

La recette remet les données transactionnelles à zéro avant de s'exécuter. Le **seed** (référentiel et règles) doit produire exactement les chiffres ci-dessus.

## 12. Arbitrages d'implémentation
**[validé — mémoire]**
- Multi-pays : règles, compteurs et devise par pays (RG 11 à 13 et RG 15, scénario 13). L'hypothèse « un seul réseau CI » de l'ancien cahier est caduque. Ajouter un pays = données seulement (`docs/ajouter-un-pays.md`) ; **[validé — 30/11/2026]** au démarrage, un pays actif sans règle technique `R_LISTE_NOIRE…` active est signalé en erreur (écart assumé « alerte rattachée à une règle au niveau physique », §5) sans bloquer le démarrage (un pays mal configuré ne rend pas les autres indisponibles) ; une partie listée de ce pays reçoit un 500 sans verdict. Test : `test/integration/configuration.int-spec.ts`.
- **[validé — 30/11/2026]** Hors V1, documentés dans `docs/evolutions.md` : montants en unités mineures (devises à centimes), profil habituel des agences et des partenaires (**[validé — 04/12/2026]** l'écart au profil des numéros est en V1, RG 19), pays de destination, screening étendu (correspondance approchée, sanctions, PPE), **[validé — 06/12/2026]** clés d'API par rôle (plateforme / exploitation) avec traçabilité de la clé appelante (limite V1 : toutes les clés ont les mêmes droits, l'auteur d'exploitation `x-utilisateur` est déclaratif). Limite connue : la confirmation d'une réinitialisation recalcule les tranches en cours (l'interface `/admin` signale un décalage avec l'aperçu ; contrat inchangé).
- Agence ou partenaire inconnu ou inactif : 422. Pas de 403.
- Journal sans table supplémentaire : évaluation = `TRANSACTION` + `EVALUER` (mesure, seuil, taux, résultat) ; réservations = `ALIMENTER.etat_Res` ; réinitialisation = colonnes `dateReinit_Acc`, `auteurReinit_Acc`, `motifReinit_Acc` (dernière réinitialisation par compteur) ; liste noire = `orig_LN`, `stat_LN`, `valLev_LN`. Conservation longue durée : hors V1.
- Interface /admin et routes d'exploitation : clé d'API **et nom de l'utilisateur**, enregistré comme auteur.

**[validé — 05/12/2026 : implémenté et testé]** (tests entre parenthèses)
- Cible `TÉLÉPHONE` : chaque numéro présent (origine et destination) a ses propres compteurs. Bannissement : la cible qui a violé la règle `BANNIR`, plus l'identité déclarée si elle est fournie (s01, s05, s19 ; RG 18).
- Délai minimal : calculé depuis la dernière transaction autorisée et non libérée du même numéro dans `TRANSACTION` (toutes tranches confondues), sous le verrou des compteurs de ce numéro (s09, `pipeline-revue.int-spec.ts`).
- **[validé]** Série de montants identiques : calculée depuis `TRANSACTION` (transactions non libérées, même cible, même tranche, même montant), sous le verrou des compteurs de la cible, comme le délai. `serie_Acc` n'est pas une source de vérité.
- Heure de référence des tranches : heure du serveur en UTC (la Côte d'Ivoire et la Guinée sont en UTC+0) ; `dateHeure` du client est enregistrée mais ne choisit pas la tranche. Horloge injectable pour les tests. (s01, `profil.int-spec.ts`)
- Verrouillage : tri par clé naturelle (`code_Pays`, `typeCib`, `valCib`, `perim`, `period`, `tranche`) pour l'insertion comme pour le `FOR UPDATE` ; pool, `maxWait` et `timeout` Prisma réglés explicitement pour le scénario 12 ; tous les compteurs alimentés par la transaction (voir « Compteurs tenus ») sont verrouillés. (s12, `accumulations-concurrence.int-spec.ts`)
- Alerte sur partie en liste noire : toute alerte porte une règle (écart assumé « alerte rattachée à une règle au niveau physique », §5), donc une règle technique `R_LISTE_NOIRE` (famille INTERNE) dans le seed. La cible figure dans `motif_Al` (annexe 2). (s05, s10, `configuration.int-spec.ts`)
- Levée en deux étapes : étape 1 → `stat_LN` = `LEVEE_DEMANDEE`, `valLev_LN` = demandeur ; étape 2 refusée si validateur = demandeur, sinon `stat_LN` = `LEVEE` et `valLev_LN` = « demandeur / validateur ». (s10)
- Réinitialisation (scénario 16) : corps `{ portee, motif, confirmer }` ; sans `confirmer: true`, la route renvoie seulement l'aperçu avant / après ; sans motif, 422. (s16)
- **[validé]** Confirmation `REUSSIE` après expiration et libération : 200, le montant est recompté dans les cumuls sans nouvelle évaluation, et l'écart est journalisé.
**[validé — arbitrages du 30/11/2026]**
- **Taux** = `floor(valeur × 100 / seuil)`, calculé en BigInt, sans flottant (133,33 → 133). La violation se teste sur les valeurs exactes (`valeur > seuil`), jamais sur le taux arrondi.
- **Score** : autorisée = taux le plus élevé (0 si aucune mesure chiffrée), règles `ALERTER` comprises, sans borne (**[validé — 04/12/2026]**) ; bloquée = `max(taux le plus élevé, 100)`. Blocage par le seul délai minimal ou par la liste noire → score 100. Un contrôle `NON_APPLICABLE` n'a pas de taux.
- **`niveau`** : `DEPASSE` si et seulement si le verdict est `BLOQUEE` ; sinon `FAIBLE` (score < 50) ou `ELEVE` (50 ou plus, **[validé — 04/12/2026]** sans borne haute).
- **Compteurs tenus** : pour chaque téléphone et chaque agence présents dans la transaction, les 4 périodes (`HEURE`, `JOUR`, `SEMAINE`, `MOIS`) × 2 périmètres (type du service + `TOUS`), soit 8 compteurs par cible. Compteurs `PARTENAIRE` (mêmes 8) seulement si une règle de cible `PARTENAIRE` est active dans le pays. Les compteurs sont rattachés au pays de la transaction.
- **Scénario 5** : deux lignes `LISTE_NOIRE`, une `TELEPHONE` et une `IDENTITE`.
- **Normalisation de l'identité** (nom, prénom ; liste noire et `ident_Trans`) : NFKD, diacritiques retirés, majuscules, lettres uniquement (ni espace ni ponctuation). Ex. « N’Guessan » → `NGUESSAN`, « Aya-Élise » → `AYAELISE`.
- **[validé — 05/12/2026]** **Normalisation du numéro de pièce** (`numPiece_LN`, correspondance au contrôle des parties) : NFKD, diacritiques retirés, majuscules, lettres A-Z et chiffres uniquement (`src/common/identite.ts`). Ex. « ci 0012-345 » → `CI0012345`. Limite (`docs/evolutions.md`) : sans type de pièce ni pays d'émission, deux documents différents peuvent avoir le même numéro normalisé.

- Recette **[validé]** (contrats non fixés par le mémoire, encodés dans `test/recette/`) :
  - routes d'exploitation : en-tête `x-utilisateur` (nom de l'utilisateur), absent = 400 ;
  - liste noire : `POST /liste-noire` → 201 `{ numero, typeCible, telephone, origine, statut, … }` ; levée par le demandeur = 422 ; validation sans demande ou déjà levée = 409 ;
  - cumuls : `GET /accumulations/cumuls?paysCode&typeCible&valeurCible` → `{ pays, devise, cible, periodes: [{ periode, tranche, perimetre, nbTransactions, montantCumule }], regles: [{ regle, periode, mesure, cumul, maximum, reste, taux }] }` (**[validé — 05/12/2026]** `mesure` = `NOMBRE` | `CUMUL`, ajout compatible) ;
  - réinitialisation : portée `{ paysCode, typeCible, valeurCible, periode? }` ; réponse `{ apercu, compteurs: [{ cible, perimetre, periode, tranche, avant, apres }] }` ; la réinitialisation remet à zéro le confirmé et garde les réservations provisoires (docs/api.md §V-2) ;
  - montant non entier, négatif ou nul, date invalide, nature inconnue, identité sans date de naissance = 400.

**[validé]** Seed : `docs/recette.md`, section « Jeu de données initial ».

- Recette exécutée sur une base dédiée `aml_test` (jamais la base de développement `aml`) : `test/global-setup.ts` refuse toute base dont le nom ne contient pas « test ».

**Module 3 — cumuls** (`src/accumulations/`)
- [validé — exigence] Protocole de verrouillage commun : `INSERT … ON CONFLICT DO NOTHING` puis `SELECT … FOR UPDATE`, ordre de la clé naturelle comparée octet par octet (`::text COLLATE "C"` côté PostgreSQL, comparaison de code unité côté TypeScript ; valeurs ASCII imposées, ordre vérifié à chaque verrouillage) ; libération et confirmation verrouillent d'abord les compteurs puis changent l'état d'ALIMENTER par `UPDATE … WHERE etat = … RETURNING`.
- [validé] Invariant SQL `CHECK (nbTrans_Acc >= 0 AND cumul_Acc >= 0)` : une décrémentation en trop échoue au lieu de fausser un cumul. Le solde n'est pas contraint.
- **[validé — 05/12/2026 : implémenté et testé]** Paramètres techniques (variables d'environnement, défauts ; `env.spec.ts`, `accumulations-concurrence.int-spec.ts` ; valeurs de production à régler par l'exploitation) : `DB_POOL_MAX` 10, `DB_TX_MAX_WAIT_MS` 5000, `DB_TX_TIMEOUT_MS` 5000, `DB_LOCK_TIMEOUT_MS` 3000 (`SET LOCAL lock_timeout`, doit rester < timeout), **[validé — 05/12/2026]** `EXPIRATION_INTERVALLE_SECONDES` 60 (0 = minuteur désactivé). Dépassement = erreur, jamais d'autorisation.
- [validé] `POST /aml/v1/reservations/expirer` → 200 `{ liberees, references, echecs }` ; **[validé — 05/12/2026]** déclenché par le module lui-même : `MinuteurExpiration` (`src/accumulations/expiration.minuteur.ts`, `setInterval`, sans dépendance de planification) appelle `expirer()` toutes les `EXPIRATION_INTERVALLE_SECONDES` (60 s par défaut, 0 = désactivé ; la recette le désactive et pilote l'horloge) ; un passage non terminé fait sauter le suivant, une erreur est journalisée et retentée au passage suivant ; plusieurs instances sont sûres (transition conditionnelle sous verrou). Une réservation expire donc entre le TTL et le TTL + l'intervalle. La route reste pour un déclenchement manuel ou externe. Tests : `expiration.minuteur.spec.ts`, `env.spec.ts`, `minuteur-expiration.int-spec.ts`. Expiration mesurée sur `dateEval_Trans` avec `Horloge` ; une réservation pile au TTL n'est pas expirée ; un échec sur une référence (verrou indisponible, invariant) est journalisé, listé dans `echecs` et n'interrompt pas les suivantes.
- [validé] `GET /accumulations/cumuls` : `periodes` = 4 périodes × 3 périmètres (zéros si pas de compteur) ; `regles` = règles actives du pays contrôlées `AVANT`, cible = typeCible, avec `cumMax` ou `nbMax` (une entrée par plafond) ; **[validé — revue du 05/12/2026]** les règles `APRÈS` sont exclues : elles mesurent la part confirmée, alors que le cumul affiché comprend les réservations provisoires (`cumuls-api.int-spec.ts`) ; VISER / ENCADRER filtrent pour une agence ou un partenaire. Agence ou partenaire inconnu = 422. La consultation ne crée aucun compteur.
- **[validé — 05/12/2026 : implémenté et testé]** Routes de consultation d'exploitation avec `x-utilisateur` (s02, s14, `suivi.int-spec.ts`, `documentation.e2e-spec.ts`) : `/accumulations/cumuls`, `/transactions-signalees`, `/alertes`, `/liste-noire`.
- Verrous `FOR NO KEY UPDATE` (sérialisent les écrivains de compteurs sans bloquer les `FOR KEY SHARE` des clés étrangères) ; transactions en READ COMMITTED imposé, avec `lock_timeout` et `statement_timeout` locaux.
- Délai minimal limité au pays de la transaction (portée des compteurs qui le protègent). Limite connue : deux évaluations d'un même numéro de part et d'autre d'un lundi 1er à 00:00 UTC ne partagent aucun compteur.
- **Conditions d'usage (revue de concurrence du module 3)** :
  - une seule acquisition de verrous de compteurs par transaction SQL (un seul `verrouiller`, ou un seul `liberer` / `confirmer`), une seule référence par transaction ; dans `enTransaction`, n'utiliser que `tx` ;
  - module 4 : `dateEval_Trans` écrit depuis `Horloge` (jamais le défaut `now()` de la base) ; lectures sans besoin de verrou (règles, liste noire, référentiel) faites hors de la section verrouillée ; écart de délai négatif (instant capturé avant l'attente du verrou) traité comme une violation ; idempotence revérifiée après `verrouiller`, et violation d'unicité sur la clé traitée comme un envoi concurrent : rejeu de la réponse figée **du gagnant** si l'empreinte est identique, sinon 409 — jamais un 200 issu de l'évaluation perdante (§9) ; mesure de charge refaite avec le pipeline complet ;
  - module 5 : transition `UPDATE … WHERE statOp = 'EN_ATTENTE'` sur TRANSACTION **d'abord**, puis `liberer` / `confirmer`, dans la même transaction ; `confirmer` recompte toute réservation LIBEREE, sa sûreté repose sur cette transition ;
  - module 6 (réinitialisation) : même protocole (`verrouillerExistants`), réservations PROVISOIRE calculées depuis ALIMENTER sous le verrou ; jamais de DELETE de compteur.

**Module 4 — pipeline** (`src/evaluations/`)
- [validé] Validation de forme par Zod (`StandardSchemaValidationPipe`, provider `APP_PIPE`) → 400 ; contrôles métier du niveau 1 dans le service → 422. Dépendance ajoutée : `zod`.
- [validé] `controles` : une entrée par mesure (règle × cible × plafond), dans l'ordre réglementaires puis internes, puis par code ; `motifs` = mesures violées ; format exact des annexes (sans champ cible). EVALUER garde la mesure la plus consommée.
- [validé] Délai minimal avec transaction précédente : `valeurMesuree` = écart en secondes (arrondi inférieur), `seuil` = délai, `taux` null.
- [validé] Alerte : une par règle violée et par cible ; motif « [CODE] intitulé — CIBLE valeur — mesure : valeur pour un maximum (ou minimum) de seuil », 255 caractères au plus. Partie listée : alerte BLOCAGE sur la règle technique `R_LISTE_NOIRE_<pays>` (règle active du pays, sans cible, code préfixé `R_LISTE_NOIRE`), une par inscription détectée, `listeNoire` = cette inscription.
- **[validé — 05/12/2026, RG 18]** BANNIR sur une cible PARTENAIRE : refusé par la base (`regle_bannir_sans_partenaire`) et signalé au démarrage ; le code garde une défense (alerte sans inscription, jamais `BLOCAGE` après l'exécution).
- [validé] Simulation : même pipeline dans une transaction SQL annulée, sous une référence interne `SIM-…` (aucun conflit d'idempotence) ; réponse avec la référence de la demande et `alertes: []`.
- [validé] Partenaire de la transaction = partenaire de l'agence d'origine, sinon de l'agence de destination (si les deux agences ont des partenaires différents, celui de l'origine porte la transaction) ; un `partenaireCode` fourni doit être celui-là, sinon 422. Le partenaire de chaque agence présente doit être actif (422).
- [validé] Annexes 1 à 3 rejouées à l'identique (score 150 et 24, motif d'alerte exact) : `test/recette/annexes.e2e-spec.ts`.
- Latence : mesures de référence dans `docs/performance.md` (`bench/lancer.sh`, hors CI : application compilée dans Docker, client k6 dans un autre processus). 30/11/2026 : 10 req/s × 60 s : p50 ≈ 66 ms, p99 225-400 ms, max < 0,75 s ; scénario 12 : dernière réponse ≈ 0,55-0,63 s (sérialisation voulue). **[05/12/2026]** machine chargée : charge normale p99 154 ms ; évaluer puis confirmer : confirmation p99 120 ms ; scénario 12 ≈ 1 s, comme l'ancienne version remesurée le même jour (machine, pas code) ; machine au repos (série sous contrôle, `bench/diagnostic.sh`, conditions dans `docs/performance.md`) : charge normale p99 121-147 ms, max 0,38 s ; scénario 12 : dernière réponse 0,56-0,76 s ; confirmation p99 116-129 ms. Volume (`bench/volume.sh`, 10 millions de transactions) : profil d'un numéro très actif p50 6 ms, p99 18 ms à chaud, 45 ms à froid, plan BitmapOr sur les index (numéro, `dateEval_Trans`), aucun parcours séquentiel de `transaction` ; pipeline complet p99 280 ms, max 0,61 s. Les tests ne portent pas de seuil de latence en charge.

**Module 5 — confirmation** (`src/confirmations/`)
- Protocole des conditions d'usage : `UPDATE … WHERE statOp = 'EN_ATTENTE' AND verdict = 'AUTORISEE'` sur TRANSACTION d'abord, puis `confirmer` / `liberer`, dans la même transaction SQL. Ordre des verrous : ligne de TRANSACTION puis compteurs (aucun autre chemin ne verrouille une TRANSACTION existante après des compteurs).
- **[validé — 04/12/2026]** Réponse 200 `{ reference, statutOperationnel, reservations: CONFIRMEE | LIBEREE, alertes }`, dérivée de l'état final (alertes des règles `APRÈS` relues dans `ALERTE`, même lecture au premier envoi et au rejeu) : le rejeu du même statut rend la même réponse. Référence inconnue (ou référence de simulation, jamais enregistrée) = 404 ; statut absent ou inconnu = 400.
- **[validé — 04/12/2026]** Règles `APRÈS` (BF12, RG 18), dans la même transaction SQL : (1) transition conditionnelle de TRANSACTION, (2) `confirmer` (une réservation expirée est recomptée), (3) sous les verrous déjà pris, sans nouvelle acquisition : part confirmée des compteurs de la tranche de l'évaluation = `cumul_Acc − Σ PROVISOIRE` (et nombre ; égale à la somme des `CONFIRMEE` hors réinitialisation, et remise à zéro par une réinitialisation), mesurée avec le même moteur (transaction courante comprise), `EVALUER`, alertes (`ALERTE`, ou `BANNISSEMENT` + inscription du numéro ou de l'agence et de l'identité déclarée). Ordre des verrous : ligne TRANSACTION, compteurs, verrous consultatifs de liste noire. Lectures sans verrou (transaction, agences, règles `APRÈS`) avant la section verrouillée. Seuls les compteurs visés par les règles `APRÈS` (cible, périmètre, période) sont relus pour la part confirmée. Compteur absent (règle créée après l'évaluation) : `NON_APPLICABLE`. **[validé — revue du 05/12/2026]** Transaction pas encore visible `EN_ATTENTE` à la préparation (confirmation envoyée avant la fin de l'évaluation) mais transition réussie ensuite : 500, rien n'est confirmé, la plateforme rejoue ; jamais une confirmation sans les règles `APRÈS`. Règle `APRÈS` `BLOQUER` ou sans période rencontrée malgré les contraintes : 500. `ECHOUEE` / `ANNULEE` : aucune règle `APRÈS`. **Tout ou rien** : une erreur des règles `APRÈS` annule aussi la confirmation des cumuls (500 / 503, `EN_ATTENTE`, `PROVISOIRE`) ; la plateforme rejoue. Limites (`docs/evolutions.md`) : une transaction exécutée jamais confirmée échappe aux règles `APRÈS` ; une erreur persistante des règles `APRÈS` empêche les confirmations ; les réservations restent comptées jusqu'à leur expiration (900 s), puis les cumuls sont sous-évalués jusqu'au rejeu. Code partagé avec l'évaluation : `src/evaluations/niveaux/applicabilite.ts`, `src/evaluations/alertes-regles.ts`. Tests : s18, s19, `test/integration/regles-apres.int-spec.ts`.
- ECHOUEE / ANNULEE après expiration : 200, rien à libérer ; une transaction ECHOUEE ou ANNULEE n'est jamais recomptée (REUSSIE ensuite = 409).

**Documentation OpenAPI** (`src/documentation/openapi.ts`)
- [validé] Swagger publié sur `/docs` (JSON : `/docs-json`) par `@nestjs/swagger`, depuis le code : corps et paramètres issus des schémas Zod, routes groupées par domaine, sécurité `x-api-key`, en-tête `x-utilisateur` sur les routes d'exploitation, codes 200/201, 400, 401, 404, 409, 422, 500, 503. Page et document servis sans clé (aucune donnée). `/admin` exclu. Chaque corps de requête a un exemple (`.meta({ examples })` des schémas Zod), repris par Postman et Insomnia à l'import de `/docs-json` ; guide : `docs/tests-manuels.md`. Test : `test/documentation.e2e-spec.ts` (les 16 opérations de §9, ni plus ni moins ; exemples acceptés par l'API).

**Module 6 — administration** (`src/liste-noire/`, `src/alertes/`, `src/accumulations/reinitialisation.*`, `src/admin/`)
- [validé] Interface `/admin` (docs/api.md chap. V, figures 16 à 18) : application Next.js 16 + Tailwind CSS 4 dans `interface-admin/` (dépendances propres, `npm run build:admin`), exportée en fichiers statiques (`output: 'export'`, `basePath: '/admin'`) et servie par `AdminModule` : un seul déployable, même origine que l'API, pas de CORS. Périmètre du mémoire : consultation des cumuls et réinitialisation (aperçu, puis dialogue de confirmation, puis avant / après). Elle n'appelait au départ que `GET /pays`, `GET /accumulations/cumuls`, `POST /accumulations/reinitialisation` (écrans de suivi ajoutés le 05/12/2026, ci-dessous), avec la clé d'API et `x-utilisateur` saisis par l'utilisateur ; rien n'est conservé par le navigateur. **[validé — demande du 06/12/2026]** Refonte : barre latérale (bande en haut sous 1024 px) et identité « back-office doux » (seconde refonte du 06/12/2026, inspirée des captures fournies par l'utilisateur et de ndaya.com : fond gris perle, cartes blanches arrondies, barre latérale blanche, boutons en pilule violets, pastilles d'état à point coloré, ambre pour la vigilance, rouge pour le blocage et les actions irréversibles ; pagination des listes dans le navigateur, 10 / 25 / 50 / 100 par page, sur les 200 lignes renvoyées ; police Onest auto-hébergée dans `interface-admin/app/fonts/`, paquets `@fontsource` retirés), sans logo ni contenu InTouch repris ; fiche produit `PRODUCT.md`, contrat de direction `.impeccable/surfaces/interface-admin.md`. Impact mémoire : recapturer les figures 16 à 18.
- **[validé — demande du 05/12/2026]** Finitions de `/admin` (critique de design du 05/12/2026) et écrans de suivi, **sur les routes existantes, sans route nouvelle** (`admin.e2e-spec.ts` vérifie la liste exacte des routes appelées et qu'elles exigent la clé d'API) :
  - identification d'abord (clé d'API, nom de 23 caractères au plus pour que la trace d'une levée tienne dans `valLev_LN`), puis quatre écrans dans une barre latérale : **Cumuls** (consultation et réinitialisation), **Alertes** (`GET /alertes`, filtres statut et agence), **Transactions signalées** (`GET /transactions-signalees`, filtre pays), **Liste noire** (`GET /liste-noire`, filtres statut et type ; levée en deux étapes par `POST /liste-noire/{numero}/levee/demande` puis `…/validation`, chacune après une boîte de confirmation ; la validation n'est proposée qu'à un utilisateur distinct du demandeur, même comparaison que l'API). « Changer d'utilisateur » garde la clé et vide les écrans. Pas d'inscription manuelle dans `/admin` (Swagger) ;
  - plus de bandeau d'accueil ; messages affichés dans la carte de leur action ; décalage de tranches après une réinitialisation réussie = avertissement (ambre), plus une erreur ; dialogue de confirmation avec la cible normalisée par l'API et l'effet chiffré par période ; aperçu et résultat rangés comme le tableau des cumuls (période × périmètre) ; un seul libellé par type de cible ; tableau « Par règle » lisible à 1280 px ; rouge des actions irréversibles assombri (`#c62828`, contraste AA ; depuis la refonte du 06/12/2026 : `#d92d20`, survol `#b42318`). Fonctions pures testées : `interface-admin/lib/format.spec.ts` ;
  - **[validé — demande du 06/12/2026]** motifs lisibles, sans changement d'API : l'écran Alertes découpe le motif du serveur (format fixe de `motifAlerte` et de l'alerte de partie listée) en colonnes Règle, Cible et Constat (« Nombre de transactions : 3 pour 2 au plus », profil habituel en précision) ; un motif hors format (tronqué à 255 caractères) est affiché tel quel. La cause d'une inscription en liste noire est détaillée : règle qui a banni la cible et son intitulé, constat, et pour une identité « Identité déclarée dans l'opération (cible) » ; inscription manuelle : auteur. Cumuls d'un partenaire : l'aide et le tableau « Par règle » vide rappellent que ses compteurs ne sont tenus que si une règle du pays cible les partenaires. Swagger : exemple `awa.kone` pour `x-utilisateur` (sans exemple, l'auteur enregistré devenait « string ») ; test `documentation.e2e-spec.ts`. Fonctions `lireMotif`, `lireCause`, `formatCause` (`format.ts`) testées sur des motifs réels ;
  - données de démonstration : `npm run demo:donnees` (`scripts/demo-donnees.ts`) rejoue par HTTP, comme une plateforme, des évaluations et confirmations sur l'API **locale** (base `aml`) : cumuls à 93 % d'un numéro (s02), transaction signalée par l'écart au profil (s17), alerte après exécution (s18), numéro et identité bannis puis opération bloquée (s19) ; numéros, références et identité neufs à chaque passage ; refuse une API non locale. Test : `test/demo-donnees.e2e-spec.ts` (deux passages, horloge simulée) ;
  - impact mémoire : recapturer les figures 16 à 18 (après `npm run demo:donnees`, fenêtre seule, sans en-tête collant au milieu) ; les trois écrans de suivi ne figurent pas au chapitre V (`docs/api.md`) : les y présenter est un choix de rédaction (nouvelles figures, numérotation à reprendre).
- **[validé — 05/12/2026 : implémenté et testé]** (`admin.e2e-spec.ts`) Fichiers de `/admin` servis sans clé (`@Public()`, aucune donnée) depuis une liste blanche établie au démarrage (aucun chemin construit depuis la requête) ; toute donnée passe par l'API protégée. CSP : `script-src 'self'` + empreintes SHA-256 des scripts en ligne de Next (jamais `'unsafe-inline'` pour les scripts), `connect-src 'self'`, `frame-ancestors 'none'`. Interface non construite : `/admin` = 503. Test : `test/admin.e2e-spec.ts` (exige `npm run build:admin`, fait par la CI).
- **[validé — 05/12/2026 : implémenté et testé]** Nature d'un plafond : champ `mesure` (`NOMBRE` | `CUMUL`) dans les `regles` de `/accumulations/cumuls` (ajout compatible, aucun champ retiré) ; `/admin` le lit (`formatPlafond`, `interface-admin/lib/format.ts`) au lieu de la déduction « maximum < 1 000 = nombre », fausse pour un nombre ≥ 1 000 ou un cumul < 1 000 (`cumuls-api.int-spec.ts`, `interface-admin/lib/format.spec.ts`, s14). Impact mémoire : exemple de réponse de `/accumulations/cumuls` s'il figure dans le mémoire.
- **[validé — 05/12/2026 : implémenté et testé]** (s16, s18) Réinitialisation : compteurs **existants** des tranches en cours de la cible (une période ou les quatre, tous périmètres) ; la série, le délai et le profil de la règle d'écart, calculés depuis TRANSACTION, ne sont pas remis à zéro ; la part confirmée des règles APRÈS l'est.
- **[validé — 05/12/2026 : implémenté et testé]** (`liste-noire.int-spec.ts`, s10) Liste noire : `GET` filtré par `statut` / `typeCible` (200 lignes au plus) ; inscription manuelle d'une cible déjà inscrite (active ou levée demandée) = 409 ; **[validé — 04/12/2026]** liste noire globale : plus de `serviceCode` dans `POST /liste-noire` (ignoré s'il est envoyé, l'inscription vaut pour tous les services) ni de champ `service` dans la réponse ; l'auteur d'une inscription manuelle est tracé dans `desc_LN` (pas de colonne d'auteur au MLD).
- [validé — revue du 30/11/2026] Pas de doublon en liste noire : toute inscription (manuelle, ou automatique par BANNIR) prend d'abord un verrou consultatif de transaction par cible (`pg_advisory_xact_lock`, clés triées ; identité = nom + prénom + date, et pièce), puis reprend l'inscription qui la couvre au lieu d'en créer une seconde (`src/liste-noire/inscriptions.ts`) : une inscription manuelle est refusée (409) si une inscription ACTIVE ou LEVEE_DEMANDEE la couvre ; un bannissement automatique ne reprend qu'une inscription ACTIVE (une levée déjà demandée ne doit pas effacer, une fois validée, un bannissement plus récent ; la partie a alors deux inscriptions en vigueur, donc deux alertes au contrôle des parties). Même critère de correspondance qu'au contrôle des parties. Pas d'index unique : une violation d'unicité serait lue comme un conflit d'idempotence. Ordre des verrous : une évaluation tient déjà les compteurs de ses cibles, puis prend en une fois, triées, les clés de toutes les cibles qu'elle bannit et de l'identité déclarée (les clés ne portent pas le pays : deux évaluations de pays différents peuvent viser les mêmes cibles) ; une inscription manuelle ne prend que les clés de sa cible. Tests : `test/integration/liste-noire.int-spec.ts`.
- [validé — revue du 30/11/2026] Contraintes SQL : `liste_noire_cible_renseignee` (la colonne de la cible est renseignée selon `typeCib_LN`) et `transaction_montant_positif` ; index `numPiece_LN` et `dateH_Al` (migration `20261201010000_coherence_liste_noire`).
- **[validé — 30/11/2026]** `valLev_LN` reste en **VARCHAR(50)** comme au MLD (migration `20261130050000_validation_levee_mld`, qui annule le passage à 103) : pour une levée, le nom du demandeur et celui du validateur font 23 caractères au plus (23 + « / » + 23 = 49), sinon 422 ; jamais de troncature (s10).
- **[validé — 05/12/2026 : implémenté et testé]** (`suivi.int-spec.ts`, s02, s18) Alertes : filtres `statut` et `agence` (agence impliquée, IMPLIQUER ; inconnue = 422). Transactions signalées : AUTORISEE avec `signalee: true` dans `reponse_Trans` (pas de colonne ajoutée), filtre `paysCode`, plus récentes d'abord.
- **[validé — demande du 06/12/2026 : implémenté et testé]** (`suivi.int-spec.ts`) Vocabulaire du back-office InTouch dans `/admin`, par **ajout compatible** à l'API (aucun champ retiré) :
  - `GET /alertes` et `GET /transactions-signalees` renvoient les données de la transaction : `pays`, `libellePays`, `service`, `libelleService`, `montant`, `numeroOrigine`, `numeroDestination`, `agence` et `nomAgence` (agence d'origine, sinon de destination), `partenaire` et `libellePartenaire` (partenaire de la transaction), `statutOperationnel`, `verdict`, `score` ;
  - filtres communs : `dateDebut` / `dateFin` (AAAA-MM-JJ, jour UTC de `dateEval_Trans`, bornes incluses ; ordre inversé ou date inexistante = 400), `etat` (statut opérationnel), `paysCode`, `agence` (impliquée), `serviceCode`, `partenaireCode`, `destinataire` (numéro de destination, sinon d'origine ; normalisé en E.164 ; numéro national sans `paysCode` = 422) ; code inconnu = 422 ;
  - `GET /services` et `GET /partenaires` (actifs, clé d'API) : listes « code (libellé) » des filtres ;
  - `/admin` : filtres Date de transaction, Etat, Pays, Agence, Service, Réseau (= partenaire réseau), Destinataire ; colonnes Destinataire, Montant, Code service, Nom agence, Réseau, Pays, Date, Etat, puis Verdict et Score ; « Réseau » remplace « Partenaire » dans les libellés ; pas de Login agent, Proxy ni Tag (données absentes du module) ; « Pays » (code ISO) et non « Groupe Réseaux ». Destinataire = `numeroDestination`, sinon `numeroOrigine` (mention « Numéro d’origine » sous le numéro) ; une transaction bloquée garde l'état `EN_ATTENTE` (jamais exécutée).
  - Impact mémoire : tableau des routes (docs/api.md chap. I), figures des écrans de suivi s'ils sont présentés.
- **[validé — demande du 06/12/2026]** Écran Cumuls de `/admin`, sans changement d'API : textes réduits au nécessaire ; tableau « Par période » : les périodes visées par un plafond (règles listées dans `regles`) sont en tête avec la mention « Plafond », les autres sont repliées derrière « Afficher les périodes sans plafond » (toujours accessibles ; sans aucun plafond, les quatre sont affichées) ; fonction `periodesEnAvant` testée (`format.spec.ts`). Cumuls d'une date passée : hors V1 (`docs/evolutions.md`, § 7).

**[validé — arbitrages du 30/11/2026, suite]**
- `RESERVATION_TTL_SECONDES` = **900 s** (15 min), variable d'environnement globale. Justification : en AML, surcompter vaut mieux que sous-compter ; une réservation garde le montant dans les cumuls pendant toute la durée raisonnable d'une exécution, et une confirmation tardive est de toute façon recomptée.
- Série de montants : une transaction BLOQUEE n'a pas de réservation et **ne compte pas** dans la série (« non libérées » = réservations PROVISOIRE ou CONFIRMEE). V2 : compter les tentatives bloquées.
- Délai minimal : un écart **égal** au délai est autorisé ; violation seulement si écart < délai (10 s pile = autorisée).

**[validé — arbitrages du 30/11/2026, choix encodés dans les tests]** (test entre parenthèses)
1. Liste noire globale : toute inscription vaut pour tous les services (relation Service – Liste noire supprimée) (s05, intégration liste noire et pipeline).
2. L'alerte de bannissement porte l'inscription de la cible qui a violé la règle (le numéro) ; l'inscription de l'identité n'a pas d'alerte propre (RG 9) (s05).
3. Une alerte par règle violée et par cible : S5 = 2 alertes, R_INTERDICTION et R_CUMUL_JOUR_NUMERO sur le numéro (s05).
4. L'alerte d'une partie listée porte l'inscription détectée (RG 9) (s05).
5. Blocage liste noire : motif sur `R_LISTE_NOIRE_<pays>`, valeur, seuil et taux à null (écart assumé « alerte rattachée à une règle au niveau physique », §5) (s05, s10).
6. `controles` ne contient que les règles appliquées : jamais de règle hors contexte (annexe A) (s01).
7. Une réponse autorisée liste les 8 compteurs réservés par cible dans `cumuls` (s01).
8. Délai avec transaction précédente : `valeurMesuree` = écart arrondi à la seconde inférieure (jamais négatif), `seuil` = délai (s09, intégration pipeline).
9. Statut initial d'une alerte = `NOUVELLE` (s03).
10. `GET /transactions/{reference}` inconnue = 404 (s15).
11. Transactions signalées : la réponse contient la référence ; format fixé au module 6 (s02).
12. Cumuls d'une cible sans activité = 200 avec des zéros (s14, intégration cumuls).
13. `valeurCible` accepté au format national, normalisé en E.164 (s14, intégration cumuls).
14. Consultation des cumuls : agence ou partenaire inconnu = 422 (intégration cumuls).
15. Consultation : 4 périodes × 3 périmètres (zéros compris), une entrée par plafond ; aucun compteur créé (intégration cumuls).
16. Motif de réinitialisation fait d'espaces = 422 (s16).
17. `avant` / `apres` = `{ nbTransactions, montantCumule }` (s16).
18. `dateReinit_Acc` (et l'expiration des réservations) prises sur l'horloge du module (`Horloge`, jamais `new Date()`) (s16).
19. Liste noire : `POST` → 201 `{ numero, typeCible, telephone, origine, statut }`, téléphone en E.164 ; levée : 200 aux deux étapes, champ `validationLevee` (s10).
20. Numéro de téléphone invalide = 422 (s11).
21. Service inconnu = 422 ; pays inconnu = 422 (comme pays inactif) (s11).
22. Partenaire déduit de l'agence d'origine, sinon de destination ; l'origine l'emporte si les deux diffèrent ; fourni, il doit être celui-là, sinon 422 (RG 2, RG 10) (s11).
23. Réservation pile au TTL non expirée (expiration stricte) (intégration expiration).
24. `expirer` → `{ liberees, references, echecs }` (intégration cumuls et concurrence).
25. Confirmation `REUSSIE` après expiration : montant recompté une seule fois (intégration).
26. Contrainte `CHECK` : compteurs jamais négatifs (intégration « invariant SQL »).
27. Délai minimal limité au pays de la transaction (intégration « délai : limité au pays »).

**Règle d'écart** (`src/evaluations/`, `src/accumulations/accumulations.service.ts`) — **[validé — 04/12/2026, RG 19]**
- Profil = nombre et somme des transactions `REUSSIE` du numéro (origine ou destination, comptée une fois), même pays, périmètre de la règle, fenêtre `[instant − fenetre_Reg jours ; instant[` sur `dateEval_Trans` (jamais `dateH_Trans`), transaction courante exclue, lu sous le verrou du numéro (`AccumulationsService.profil`). Index existants `(numOrig|numDest, dateEval_Trans)` combinés en BitmapOr, aucun index ajouté ; mesures sur 10 millions de transactions : `docs/performance.md`.
- Motif : format validé suivi de « (300 % de la moyenne 20000, 3 réussies en 30 j) » ; longueur ≤ 255 vérifiée par le seed dans le pire cas.
- Seed de démonstration (isolé par `VISER`) : `AG_TOTAL_04` / `R_ECART_PROFIL_DEMO` (s17), `AG_TOTAL_05` / `R_CUMUL_CONFIRME_DEMO` (APRÈS, ALERTER, périmètre PAYIN, retraits MTN_CASHOUT et ORANGE_CASHOUT, s18), `AG_TOTAL_06` / `R_NB_CONFIRME_DEMO` (APRÈS, BANNIR, s19).
- Tests : `mesures.spec.ts`, `decision.spec.ts`, `configuration.spec.ts`, `test/integration/profil.int-spec.ts`, `alerter.int-spec.ts`, `regles-contraintes.int-spec.ts`, s17.

## 13. Consignes aux agents IA
- Lire ce fichier avant toute tâche ; en cas d'écart entre ce fichier et le code, le signaler au lieu de choisir.
- Ne jamais modifier le contrat d'API, le modèle ou une règle de gestion sans expliciter l'impact sur le mémoire.
- Distinguer **validé**, **proposé** et **à confirmer** ; ne rien inventer sur l'organisation ou la réglementation d'InTouch.
- Avant toute migration, examiner le schéma existant et les données concernées.
- Tout changement métier s'accompagne d'un test ciblé ; ne jamais affaiblir un test pour le faire passer.
- Une erreur technique ne doit jamais devenir une autorisation.
- Solution la plus simple, testable et transactionnelle ; pas d'abstraction anticipée.
- Si une ambiguïté métier bloque, poser une question précise.