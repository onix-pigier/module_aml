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
npm ci && npx prisma migrate deploy && npx prisma db seed
```

Pour le développement de l'API seule :

```bash
npm run dev
```

Pour servir l'interface exportée par l'API sur le port 3000 :

```bash
npm run build:admin
```

Pour l'interface avec rechargement à chaud, dans un second terminal :

```bash
npm run dev:admin
```

Ou lancez les deux serveurs ensemble :

```bash
npm run dev:full
```

| Adresse | Contenu |
|---|---|
| `http://localhost:3000/aml/v1/…` | API (en-tête `x-api-key`) |
| `http://localhost:3000/docs` | Documentation OpenAPI (Swagger) |
| `http://localhost:3000/admin` | Interface d'exploitation exportée (après `npm run build:admin`) |
| `http://localhost:3001/admin` | Interface d'exploitation en développement, avec rechargement à chaud |

En développement, ouvrez `http://localhost:3001/admin` : les appels sont relayés vers l'API du port 3000 et les modifications de `interface-admin/` sont prises en compte automatiquement. Le port 3000 sert l'export statique ; il faut relancer `npm run build:admin` puis l'API pour actualiser cette version.

L'interface a quatre écrans : cumuls et réinitialisation, alertes, transactions signalées, liste noire (levée en deux étapes, par deux utilisateurs distincts).

### Données de démonstration

L'API étant démarrée en local sur la base `aml` :

```bash
npm run demo:donnees
```

Le script rejoue par l'API, comme une plateforme, quelques évaluations et confirmations (environ 45 s) : un numéro à 93 % de son plafond journalier, une transaction signalée (scénario 17), une alerte après exécution (scénario 18), un numéro et une identité bannis (scénario 19). Il affiche à la fin les numéros et références à consulter dans `/admin`. Il peut être relancé : chaque passage utilise des numéros neufs. Il refuse une API qui n'est pas locale.

## Tester

À la main (curl, Postman, Insomnia) : [docs/tests-manuels.md](docs/tests-manuels.md).

```bash
npm test
```

```bash
npm run build:admin && npm run test:e2e
```

La recette e2e (16 scénarios du mémoire) tourne sur une base dédiée `aml_test` ; elle est rejouée par GitHub Actions à chaque push. Mesures de latence : [docs/performance.md](docs/performance.md).
