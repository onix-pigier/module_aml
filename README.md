# Module AML InTouch

Module AML indépendant, appelé par API avant chaque transaction : il rend un verdict motivé (`AUTORISEE` ou `BLOQUEE`), la plateforme garde la maîtrise de l'exécution. Consignes et arbitrages : [AGENTS.md](AGENTS.md) ; mémoire : [docs/](docs/).

## Démarrer

```bash
cp .env.example .env
```

```bash
docker compose up -d
```

```bash
npm ci && npx prisma generate && npx prisma migrate deploy && npx prisma db seed
```

Après chaque `git pull` qui apporte une migration : `npx prisma migrate deploy` puis `npx prisma generate`. Prisma 7 ne régénère plus le client automatiquement (`src/generated/prisma`, non versionné) ; un client périmé donne une erreur de compilation du type « Property 'dateLevee' does not exist ».

```bash
npm run build:admin
```

```bash
npm run dev
```

| Adresse | Contenu |
|---|---|
| `http://localhost:3000/aml/v1/…` | API (en-tête `x-api-key`) |
| `http://localhost:3000/docs` | Documentation OpenAPI (Swagger) |
| `http://localhost:3000/admin` | Interface du service conformité (Next.js, export statique) |

Pour travailler sur l'interface avec rechargement à chaud : `npm --prefix interface-admin run dev` (port 3001, appels relayés vers l'API du port 3000), puis `http://localhost:3001/admin`.

## Tester

À la main (curl, Postman, Insomnia) : [docs/tests-manuels.md](docs/tests-manuels.md).

```bash
npm test
```

```bash
npm run build:admin && npm run test:e2e
```

La recette e2e (16 scénarios du mémoire) tourne sur une base dédiée `aml_test` ; elle est rejouée par GitHub Actions à chaque push. Mesures de latence : [docs/performance.md](docs/performance.md).
