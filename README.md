# Module AML InTouch

Module AML indépendant, appelé par API avant chaque transaction : il rend un verdict motivé (`AUTORISEE` ou `BLOQUEE`), la plateforme garde la maîtrise de l'exécution. Consignes et arbitrages : [AGENTS.md](AGENTS.md) ; mémoire : [docs/](docs/). Stack, outils et bibliothèques : [docs/stack.md](docs/stack.md).

## Démarrer

Prérequis : Node.js 22 ou plus, npm, Docker (pour PostgreSQL 16).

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
npm ci && npm run db:migrate && npm run db:seed
```

`db:migrate` applique les migrations puis génère le client Prisma (`src/generated/prisma`, non versionné ; Prisma 7 ne le génère plus à l'installation). **Après chaque `git pull`**, relancer `npm ci && npm run db:migrate` : un client périmé donne une erreur de compilation du type « Property 'dateLevee' does not exist ».

Puis, pour développer l'API et l'interface avec rechargement à chaud :

```bash
npm run dev:full
```

| Adresse | Contenu |
|---|---|
| `http://localhost:3000/aml/v1/…` | API (en-tête `x-api-key`) |
| `http://localhost:3000/docs` | Documentation OpenAPI (Swagger), bouton *Authorize* pour essayer les routes |
| `http://localhost:3000/docs-json` | Document OpenAPI à importer dans Postman ou Insomnia |
| `http://localhost:3000/admin` | Interface d'exploitation exportée (après `npm run build:admin`) |
| `http://localhost:3001/admin` | Interface d'exploitation en développement, avec rechargement à chaud |

En développement, ouvrez `http://localhost:3001/admin` : les appels sont relayés vers l'API du port 3000 et les modifications de `interface-admin/` sont prises en compte automatiquement. Le port 3000 sert l'export statique ; il faut relancer `npm run build:admin` puis l'API pour actualiser cette version.

Vérification rapide (remplacer la clé ; attendu : la Côte d'Ivoire en XOF et la Guinée en GNF) :

```bash
curl -s http://localhost:3000/aml/v1/pays -H 'x-api-key: VOTRE_CLE'
```

L'interface a quatre écrans : cumuls et réinitialisation, alertes, transactions signalées, liste noire (levée en deux étapes, par deux utilisateurs distincts).

### Données de démonstration

L'API étant démarrée en local sur la base `aml` :

```bash
npm run demo:donnees
```

Le script rejoue par l'API, comme une plateforme, quelques évaluations et confirmations (environ 45 s) : un numéro à 93 % de son plafond journalier, une transaction signalée (scénario 17), une alerte après exécution (scénario 18), un numéro et une identité bannis (scénario 19). Il affiche à la fin les numéros et références à consulter dans `/admin`. Il peut être relancé : chaque passage utilise des numéros neufs. Il refuse une API qui n'est pas locale.

### Repartir de données vierges

Les scores dépendent des transactions déjà évaluées (cumuls, délai minimal, profil habituel). Pour rejouer les exemples de [docs/tests-manuels.md](docs/tests-manuels.md) depuis zéro, vider les données transactionnelles (le référentiel et les règles restent) :

```bash
docker exec aml-pg16 psql -U aml -d aml -c 'TRUNCATE TABLE alerte, evaluer, alimenter, impliquer, accumulation, liste_noire, "transaction"'
```

## Commandes

Toutes se lancent à la racine du dépôt. Elles sont rangées dans `package.json` dans l'ordre où on les utilise.

**1. Installation, puis après chaque `git pull`** (PostgreSQL démarré : `docker compose up -d`)

| Commande | Ce qu'elle fait | Quand |
|---|---|---|
| `npm run db:migrate` | Applique les migrations à la base `aml`, puis génère le client Prisma | Après `npm ci`, à l'installation et après chaque `git pull` |
| `npm run db:seed` | Charge le référentiel et les règles (jeu de données de la recette) | À l'installation, ou après avoir vidé la base |

**2. Développement** (laisser tourner dans un terminal)

| Commande | Ce qu'elle fait | Quand |
|---|---|---|
| `npm run dev` | API sur `localhost:3000`, redémarrée à chaque modification de `src/` | Pour travailler sur l'API |
| `npm run dev:admin` | Interface sur `localhost:3001/admin`, rechargée à chaud ; appels relayés vers l'API du port 3000 | Pour travailler sur l'interface, `npm run dev` lancé dans un autre terminal |
| `npm run dev:full` | Les deux à la fois (Ctrl+C arrête les deux) | Pour travailler sur l'API et l'interface, dans un seul terminal |
| `npm run demo:donnees` | Remplit la base `aml` par l'API locale (environ 45 s, voir ci-dessus) | API démarrée, avant une démonstration ou des captures de `/admin` |

**3. Vérification** (avant de pousser)

| Commande | Ce qu'elle fait | Quand |
|---|---|---|
| `npm test` | Tests unitaires de l'API et des fonctions de l'interface (quelques secondes, sans base) | Après chaque modification |
| `npm run test:watch` | Les mêmes, relancés à chaque enregistrement | Pendant l'écriture d'un test ou d'une règle |
| `npm run test:cov` | Les mêmes, avec le taux de couverture (rapport dans `coverage/`) | Pour citer la couverture |
| `npm run test:e2e` | Recette des 19 scénarios et tests d'intégration, sur la base `aml_test` créée au besoin | Avant de pousser ; exige PostgreSQL et `npm run build:admin` |
| `npm run typecheck` | Types de l'API, des tests, des scripts et du seed | Inclus dans `check` |
| `npm run typecheck:admin` | Types de l'interface | Inclus dans `check` |
| `npm run lint` | oxlint sur `src/`, `test/`, `scripts/` et `prisma/` | Inclus dans `check` |
| `npm run check` | Types, lint, tests unitaires et les deux constructions : la CI sans la recette | Avant de pousser, puis `npm run test:e2e` |

**4. Construction et production**

| Commande | Ce qu'elle fait | Quand |
|---|---|---|
| `npm run build` | Compile l'API dans `dist/` | Avant `npm start` |
| `npm run build:admin` | Installe les dépendances de l'interface et l'exporte dans `interface-admin/out/`, servie sur `localhost:3000/admin` au démarrage suivant de l'API | Avant `npm start` ou `npm run test:e2e` ; pour voir l'interface sur le port 3000 |
| `npm start` | Lance l'API compilée, comme en production (l'image Docker fait de même) | Après `npm run build` et `npm run build:admin` |

Pour déboguer, ouvrir un *JavaScript Debug Terminal* dans VS Code et y lancer `npm run dev` ou `npm test` : le débogueur s'attache sans commande dédiée.

Le code est mis en forme à la main : il n'y a pas de commande de formatage, car Prettier réécrirait une centaine de fichiers.

## Tester

À la main (curl, Postman, Insomnia) : [docs/tests-manuels.md](docs/tests-manuels.md) : import de la collection, parcours complet et codes d'erreur attendus.

```bash
npm run check && npm run test:e2e
```

La recette e2e (19 scénarios du mémoire) tourne sur une base dédiée `aml_test` ; elle est rejouée par GitHub Actions à chaque push. Mesures de latence : [docs/performance.md](docs/performance.md).
