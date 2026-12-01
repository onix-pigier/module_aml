# Module AML InTouch

Module AML indépendant, appelé par API avant chaque transaction : il rend un verdict motivé (`AUTORISEE` ou `BLOQUEE`), la plateforme garde la maîtrise de l'exécution. Consignes et arbitrages : [AGENTS.md](AGENTS.md) ; mémoire : [docs/](docs/). Stack, outils et bibliothèques : [docs/stack.md](docs/stack.md).

## Démarrer en local

Prérequis : Node.js 22 ou plus, npm, Docker (pour PostgreSQL 16).

### 1. Installation (une fois)

```bash
cp .env.example .env
```

Choisir une clé d'API (16 caractères au moins) et la mettre dans `API_KEYS` du fichier `.env`. C'est cette clé que Postman, Insomnia ou curl enverront dans l'en-tête `x-api-key`. Pour en générer une :

```bash
openssl rand -hex 24
```

```bash
docker compose up -d
```

```bash
npm ci && npx prisma generate && npx prisma migrate deploy && npx prisma db seed
```

```bash
npm run build:admin
```

### 2. Lancer l'API

```bash
npm run start:dev
```

`start:dev` recompile à chaque modification ; `npm run dev` lance une seule fois. Version compilée, comme en production : `npm run build` puis `npm run start:prod`.

| Adresse | Contenu |
|---|---|
| `http://localhost:3000/aml/v1/…` | API (en-tête `x-api-key`) |
| `http://localhost:3000/docs` | Documentation OpenAPI (Swagger), bouton *Authorize* pour essayer les routes |
| `http://localhost:3000/docs-json` | Document OpenAPI à importer dans Postman ou Insomnia |
| `http://localhost:3000/admin` | Interface du service conformité (Next.js, export statique) |

Vérification rapide (remplacer la clé) :

```bash
curl -s http://localhost:3000/aml/v1/pays -H 'x-api-key: VOTRE_CLE'
```

Attendu : la Côte d'Ivoire (XOF) et la Guinée (GNF).

Pour travailler sur l'interface avec rechargement à chaud : `npm --prefix interface-admin run dev` (port 3001, appels relayés vers l'API du port 3000), puis `http://localhost:3001/admin`.

### 3. Après chaque `git pull`

```bash
npm ci && npx prisma migrate deploy && npx prisma generate && npm run build:admin
```

Prisma 7 ne régénère plus le client automatiquement (`src/generated/prisma`, non versionné) : un client périmé donne une erreur de compilation du type « Property 'dateLevee' does not exist ».

### 4. Repartir de données vierges

Les scores dépendent des transactions déjà évaluées (cumuls, délai minimal). Pour rejouer les exemples de [docs/tests-manuels.md](docs/tests-manuels.md) depuis zéro, vider les données transactionnelles (le référentiel et les règles restent) :

```bash
docker exec aml-pg16 psql -U aml -d aml -c 'TRUNCATE TABLE alerte, evaluer, alimenter, impliquer, comparer, accumulation, liste_noire, "transaction"'
```

## Tester

### À la main : curl, Postman, Insomnia

Voir [docs/tests-manuels.md](docs/tests-manuels.md) : import de la collection, parcours complet (évaluation, idempotence, confirmation, liste noire, réinitialisation) et codes d'erreur attendus.

### Tests automatisés

```bash
npm test
```

```bash
npm run test:e2e
```

`npm test` lance les tests unitaires (sans base). `npm run test:e2e` lance la recette des 16 scénarios du mémoire et les tests d'intégration. Elle exige PostgreSQL démarré (`docker compose up -d`) et l'interface construite (`npm run build:admin`). Elle crée et utilise sa propre base `aml_test` : la base `aml` n'est jamais touchée. GitHub Actions la rejoue à chaque push. Mesures de latence : [docs/performance.md](docs/performance.md).
