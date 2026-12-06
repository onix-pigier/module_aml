# Stack, outils et bibliothèques

Inventaire du projet au 05/12/2026, versions effectivement installées (`npm ls`). Pour chaque élément : à quoi il sert **ici**, et où le voir dans le dépôt. Les choix sont fixés par [AGENTS.md](../AGENTS.md) §3 : toute nouvelle dépendance doit répondre à un besoin validé.

## Vue d'ensemble

| Couche | Choix | Version |
|---|---|---|
| Langage | TypeScript (ESM) | 6.0 |
| Exécution | Node.js | 22 |
| Framework API | NestJS | 12.6 |
| Base de données | PostgreSQL | 16 |
| Accès aux données | Prisma ORM | 7.10 |
| Documentation API | Swagger / OpenAPI | `@nestjs/swagger` 12.1 |
| Interface `/admin` | Next.js + React + Tailwind CSS | 16.4 / 19.3 / 4.3 |
| Tests | Vitest + Supertest | 4.1 / 7.3 |
| Qualité | oxlint, TypeScript (`npm run check`) | 1.95 / 6.0 |
| Conteneurs | Docker, Docker Compose | image `node:22-alpine`, `postgres:16-alpine` |
| Intégration continue | GitHub Actions | `.github/workflows/ci.yml` |
| Mesure de charge | k6 | 2.4 (image `grafana/k6`) |
| Paquets | npm | 10 (Docker, CI) ou 11 (poste) |

Une seule application déployable : l'API NestJS sert aussi la documentation (`/docs`) et l'interface `/admin` (fichiers statiques construits par Next.js). PostgreSQL est la seule source de vérité : pas de Redis, pas de file de messages.

## 1. Socle

| Outil | Utilité dans le projet |
|---|---|
| **Node.js 22** | Exécute l'API (`node dist/main.js`), les tests et les outils. Version imposée par l'image Docker et la CI. |
| **TypeScript 6** (`typescript`) | Tout le code est typé (`src/`, `test/`, `interface-admin/`). `tsc --noEmit` vérifie les types en CI. Projet en modules ES (`"type": "module"`). |
| **npm** | Installation (`npm ci`), scripts (`package.json`), verrouillage des versions (`package-lock.json`, un pour l'API, un pour l'interface). |

## 2. API (NestJS)

| Bibliothèque | Version | Utilité dans le projet |
|---|---|---|
| `@nestjs/core`, `@nestjs/common` | 12.6 | Framework : un module par domaine (`src/evaluations`, `confirmations`, `accumulations`, `liste-noire`, `alertes`, `referentiel`, `admin`), contrôleurs, injection de dépendances, garde global de la clé d'API (`src/auth/api-key.guard.ts`), filtre global des erreurs (`src/common/erreurs.filter.ts`), validation des corps (`StandardSchemaValidationPipe`). |
| `@nestjs/platform-express` | 12.6 | Serveur HTTP (Express 5) sous NestJS. |
| `@nestjs/config` | 12.1 | Lecture et validation des variables d'environnement au démarrage (`src/config/env.ts`) : clés d'API, connexion à la base, délais de verrou, durée des réservations. Une variable invalide empêche le démarrage. |
| `@nestjs/swagger` | 12.1 | Génère la documentation OpenAPI à partir du code et la publie sur `/docs` (page) et `/docs-json` (document à importer dans Postman ou Insomnia) : `src/documentation/openapi.ts`. |
| Minuteur d'expiration (sans bibliothèque) | — | `src/accumulations/expiration.minuteur.ts` : libère toutes les `EXPIRATION_INTERVALLE_SECONDES` (60 s par défaut, 0 = désactivé) les réservations jamais confirmées, avec un simple `setInterval`. |
| `reflect-metadata` | 0.2 | Métadonnées des décorateurs NestJS (`@Controller`, `@Injectable`…). |
| `rxjs` | 7.8 | Dépendance interne de NestJS (flux d'événements). Non utilisée directement par le code métier. |

## 3. Données

| Bibliothèque / outil | Version | Utilité dans le projet |
|---|---|---|
| **PostgreSQL 16** | 16 | Base unique : tables du MLD du mémoire (9 entités ; 14 associations, dont 6 composites en tables : IMPLIQUER, ALIMENTER, EVALUER, CONCERNER, ENCADRER, VISER), contraintes `CHECK` (compteurs jamais négatifs, cible de liste noire renseignée, montant positif), verrous de ligne `FOR NO KEY UPDATE` sur les compteurs et verrous consultatifs (`pg_advisory_xact_lock`) sur la liste noire pour la concurrence (scénario 12). Lancée par `docker-compose.yml` (port 5436). |
| `prisma` (CLI) | 7.10 | Migrations (`prisma/migrations/`, une par évolution du schéma) et génération du client (`npm run db:migrate`), seed du référentiel et des règles (`npm run db:seed`, `prisma/seed.ts`). Configuration : `prisma.config.ts`. |
| `@prisma/client` | 7.10 | Client typé généré depuis `prisma/schema.prisma` (traduction directe du MLD, noms du MPD conservés par `@map`) dans `src/generated/prisma` (non versionné : généré par `npm run db:migrate`, à relancer après chaque `git pull`). |
| `@prisma/adapter-pg` | 7.10 | Pilote : Prisma passe par `pg` (pool de connexions réglé dans `src/prisma/prisma.service.ts`). |
| `pg` | 8.23 | Pilote PostgreSQL : utilisé par l'adaptateur Prisma, par le seed et par la préparation de la base de recette (`test/global-setup.ts`). |

Particularités : montants en entiers (`BigInt`, jamais de flottant) ; transactions en `READ COMMITTED` avec `lock_timeout` et `statement_timeout` locaux ; SQL brut là où Prisma ne pose pas de verrou de ligne.

## 4. Règles métier : validation et normalisation

| Bibliothèque | Version | Utilité dans le projet |
|---|---|---|
| `zod` | 4.6 | Schémas des requêtes (`src/**/*.schema.ts`) : forme invalide = 400 avant tout traitement. Les mêmes schémas alimentent la documentation Swagger et ses exemples. |
| `libphonenumber-js` | 1.13 | Normalise les numéros en E.164 (`0505998877` → `+2250505998877`) d'après le pays de la transaction, pour que la liste noire et les cumuls reconnaissent un numéro quelle que soit sa saisie ; numéro invalide = 422 (`src/common/telephone.ts`). |

Écrit à la main, sans bibliothèque : normalisation de l'identité (`src/common/identite.ts`, NFKD, majuscules), calcul des taux en entiers (`src/common/taux.ts`), décision et score (`src/evaluations/niveaux/decision.ts`), découpage des tranches horaire, journalière, hebdomadaire et mensuelle (`src/accumulations/tranche.ts`), empreinte SHA-256 de l'idempotence (`node:crypto`).

## 5. Interface `/admin` (exploitation)

Application séparée dans `interface-admin/`, avec son propre `package.json`. `npm run build:admin` l'exporte en fichiers statiques que l'API sert sous `/admin`.

| Bibliothèque | Version | Utilité dans le projet |
|---|---|---|
| `next` | 16.4 | Construction de l'interface (App Router) et export statique (`output: 'export'`, `basePath: '/admin'`). En développement (`npm run dev:admin`, port 3001), relaie les appels `/aml/v1/*` vers l'API. |
| `react`, `react-dom` | 19.3 | Les quatre écrans d'exploitation (`interface-admin/components/ecran-*.tsx`) : cumuls par période et par règle avec réinitialisation (aperçu, dialogue de confirmation, avant / après), alertes, transactions signalées, liste noire avec levée en deux étapes. |
| `tailwindcss`, `@tailwindcss/postcss` | 4.3 | Styles ; identité « back-office doux » : cartes blanches arrondies, violet, ambre, rouge (`interface-admin/app/globals.css`). |
| Onest, police variable (fichiers `interface-admin/app/fonts/`, licence SIL OFL) | — | Polices hébergées avec l'application, sans paquet npm : aucune requête vers Google Fonts, compatible avec la politique de sécurité du contenu (CSP) stricte de `/admin`. |

## 6. Tests

| Bibliothèque | Version | Utilité dans le projet |
|---|---|---|
| `vitest` | 4.1 | Lanceur de tests. `npm test` : tests unitaires (`src/**/*.spec.ts`, sans base). `npm run test:e2e` : les 19 scénarios du mémoire (`test/recette/`, dont l'écart au profil habituel et les règles APRÈS), les annexes 1 à 3 rejouées à l'identique, et les tests d'intégration (`test/integration/` : concurrence, liste noire, profil, règles APRÈS, configuration, suivi), sur la base dédiée `aml_test`. |
| `@vitest/coverage-v8` | 4.1 | Couverture de code (`npm run test:cov`). |
| `@nestjs/testing` | 12.6 | Démarre l'application complète dans les tests, avec une horloge simulée (`test/recette/support/app.ts`). |
| `supertest` | 7.3 | Envoie les requêtes HTTP aux routes dans les tests, comme le ferait une plateforme. |

## 7. Qualité du code

| Outil | Version | Utilité dans le projet |
|---|---|---|
| `oxlint` + `oxlint-tsgolint` | 1.95 / 7.0 | Analyse statique avec les types (`npm run lint`) ; interdit notamment les promesses non attendues (`.oxlintrc.json`). |
| `prettier` | 3.10 | Installé mais sans commande : le code est mis en forme à la main (Prettier réécrirait une centaine de fichiers). |
| `@types/node`, `@types/express`, `@types/pg`, `@types/supertest` | — | Types TypeScript des bibliothèques JavaScript. |
| `dotenv` | 18.0 | Charge `.env` pour la CLI Prisma (`prisma.config.ts`). |
| `@nestjs/cli`, `@nestjs/schematics` | 12.0 | Compilation et lancement (`nest build` ; `npm run dev` = `nest start --watch` ; `npm run dev:full` lance l'API et l'interface ensemble). |
| `source-map-support` | 0.5 | Piles d'erreurs pointant vers le TypeScript d'origine. |

## 8. Conteneurs, intégration continue, performance

| Outil | Utilité dans le projet |
|---|---|
| **Docker** (`Dockerfile`) | Image en deux étapes : construction de l'API et de l'interface, puis image d'exécution sans dépendances de développement, lancée sous l'utilisateur `node`, sans droits administrateur. Aucun secret dans l'image. |
| **Docker Compose** (`docker-compose.yml`) | PostgreSQL 16 en local (conteneur `aml-pg16`, port 5436). |
| **GitHub Actions** (`.github/workflows/ci.yml`) | À chaque push et chaque PR : types, lint, tests unitaires, build de l'API et de l'interface, recette e2e sur PostgreSQL 16, construction de l'image Docker. Une fonctionnalité est « terminée » quand sa recette passe ici (AGENTS.md §11). |
| **Données de démonstration** (`scripts/demo-donnees.ts`) | `npm run demo:donnees` : rejoue par l'API quelques évaluations et confirmations sur la base locale `aml` pour remplir les écrans de `/admin` (scénarios 17 à 19). Refuse une API qui n'est pas locale. |
| **k6** (`bench/`) | Mesure de latence hors CI : 10 requêtes/s pendant 60 s, plus le scénario 12 ; résultats dans [performance.md](performance.md). |

## 9. Tester à la main

| Outil | Utilité |
|---|---|
| **Swagger** (`/docs`) | Essayer chaque route depuis le navigateur (bouton *Authorize*). |
| **Postman**, **Insomnia** | Importer `/docs-json` : collection complète, avec un exemple de corps pour chaque requête. |
| **curl** | Parcours complet en ligne de commande. |

Mode d'emploi : [tests-manuels.md](tests-manuels.md).

## 10. Outils d'assistance IA (développement)

| Élément | Utilité |
|---|---|
| **Agents du projet** (`.claude/agents/`) | `architect` (analyse et arbitrages avant une évolution), `backend-developer` (implémentation), `code-reviewer` (revue indépendante), `database-specialist` (schéma, migrations, verrous, index), `test-engineer` (tests et couverture). Tous lisent AGENTS.md et `docs/` comme seules références. |
| **Skills** (`.claude/skills/`) | Guides de méthode : NestJS (`nestjs`, `nestjs-auth`, `nestjs-feature`, `nestjs-production`, `nestjs-testing`), Prisma (`prisma-cli`, `prisma-client-api`), tests (`test-driven-development`), débogage (`systematic-debugging`). |
| **AGENTS.md** | Consignes du projet : sources de vérité, décisions validées et proposées, règles de travail. |

## 11. Maintenance et sécurité des dépendances

- `npm audit` à 0 à la racine et dans `interface-admin/`.
- Surcharges npm pour corriger des failles que les dernières versions des outils figent encore : `effect` 3.22.5 (via Prisma 7, sans quitter Prisma 7) et `minimatch` 11.0.10 (via la CLI NestJS). À retirer dès que ces outils embarquent la correction (AGENTS.md §3).
- Statistiques d'usage de `@scarf/scarf` (installé avec Swagger) désactivées (`scarfSettings`).
- Retirés car hors stack : `@nestjs/observe` (suivi des performances envoyé à un service externe), `@nestjs/mau`, script `nest deploy`.
- Prisma reste en 7.x : la version 8 proposée par la CLI est une préversion majeure.

## Volontairement absent

Redis, file de messages, microservices, autre ORM, bibliothèque de planification (l'expiration des réservations passe par un simple minuteur du module, `src/accumulations/expiration.minuteur.ts`, toutes les `EXPIRATION_INTERVALLE_SECONDES` ; la route `POST /aml/v1/reservations/expirer` reste disponible), service de télémétrie externe.
