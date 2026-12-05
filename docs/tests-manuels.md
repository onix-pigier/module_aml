# Tester l'API à la main (curl, Postman, Insomnia)

Prérequis : l'API tourne (voir le [README](../README.md)) sur une base où le seed est chargé. Les exemples supposent une base sans activité : les cumuls d'une base déjà utilisée changent les scores.

## Postman ou Insomnia

1. Importer le document OpenAPI depuis l'URL `http://localhost:3000/docs-json` (Postman : *Import → Link* ; Insomnia : *Import → URL*). Les routes arrivent groupées par domaine, avec un exemple de corps pour chaque requête.
2. Définir l'authentification de la collection : *API Key*, en-tête `x-api-key`, valeur = une des clés de `API_KEYS` du fichier `.env`.
3. Pour les routes d'exploitation (cumuls, réinitialisation, liste noire, alertes, transactions signalées), ajouter l'en-tête `x-utilisateur` (votre nom, enregistré comme auteur).

La page `http://localhost:3000/docs` permet aussi d'essayer chaque route depuis le navigateur (bouton *Authorize*).

## curl

Variables utilisées par toutes les commandes :

```bash
BASE=http://localhost:3000/aml/v1; CLE='remplacer-par-une-cle-de-API_KEYS'
```

### Référentiel

```bash
curl -s "$BASE/pays" -H "x-api-key: $CLE"
```

Attendu : la Côte d'Ivoire (XOF) et la Guinée (GNF).

### Évaluation autorisée (scénario 1)

```bash
curl -s -X POST "$BASE/evaluations" -H "x-api-key: $CLE" -H 'content-type: application/json' -d '{"reference":"TRX-001","cleIdempotence":"TRX-001","serviceCode":"WAVE_PAIEMENT","paysCode":"CI","natureOperation":"PAIEMENT_MARCHAND","montant":15000,"dateHeure":"2026-11-30T10:15:00Z","numeroOrigine":"0505998877"}'
```

Attendu : `"verdict":"AUTORISEE"`, `"score":10`, `"niveau":"FAIBLE"`, la liste des `controles` et les 8 `cumuls` réservés.

Rejouer la réponse enregistrée :

```bash
curl -s "$BASE/transactions/TRX-001" -H "x-api-key: $CLE"
```

### Idempotence (scénario 7)

Renvoyer exactement la même requête rend la même réponse. Avec la même clé et un autre montant :

```bash
curl -s -X POST "$BASE/evaluations" -H "x-api-key: $CLE" -H 'content-type: application/json' -d '{"reference":"TRX-001","cleIdempotence":"TRX-001","serviceCode":"WAVE_PAIEMENT","paysCode":"CI","natureOperation":"PAIEMENT_MARCHAND","montant":16000,"dateHeure":"2026-11-30T10:15:00Z","numeroOrigine":"0505998877"}'
```

Attendu : 409.

### Compte rendu d'exécution (annexe 4)

```bash
curl -s -X POST "$BASE/evaluations/TRX-001/confirm" -H "x-api-key: $CLE" -H 'content-type: application/json' -d '{"statut":"REUSSIE"}'
```

Attendu : `{"reference":"TRX-001","statutOperationnel":"REUSSIE","reservations":"CONFIRMEE","alertes":[]}`. `alertes` contient les alertes des règles APRÈS franchies à cette confirmation (scénarios 18 et 19, annexe 4) ; `ECHOUEE` ou `ANNULEE` libère au contraire la réservation (scénario 8), sans règle APRÈS. Une erreur (500 ou 503) n'enregistre rien : rejouer la confirmation.

### Évaluation bloquée (scénario 4)

```bash
curl -s -X POST "$BASE/evaluations" -H "x-api-key: $CLE" -H 'content-type: application/json' -d '{"reference":"TRX-002","cleIdempotence":"TRX-002","serviceCode":"MTN_CASHIN","paysCode":"CI","natureOperation":"CASHIN","montant":400000,"dateHeure":"2026-11-30T10:16:00Z","numeroDestination":"0707112233","agenceOrigine":"AG_TOTAL_02"}'
```

Attendu : 200 avec `"verdict":"BLOQUEE"`, `"score":133`, le motif `R_PAYOUT_MAX` et une alerte.

### Simulation (scénario 15)

Même corps que l'évaluation, sur `/evaluations/simulation` : verdict rendu (ici `AUTORISEE`, score 10), rien n'est enregistré, `alertes: []`.

À savoir : deux évaluations d'un même numéro à moins de 10 s d'intervalle sont bloquées par `R_DELAI_NUMERO` (délai minimal, scénario 9). Attendre 10 s ou changer de numéro entre deux essais.

```bash
curl -s -X POST "$BASE/evaluations/simulation" -H "x-api-key: $CLE" -H 'content-type: application/json' -d '{"reference":"SIMU-1","cleIdempotence":"SIMU-1","serviceCode":"WAVE_PAIEMENT","paysCode":"CI","natureOperation":"PAIEMENT_MARCHAND","montant":15000,"dateHeure":"2026-11-30T10:17:00Z","numeroOrigine":"0505998866"}'
```

### Routes d'exploitation

```bash
U='x-utilisateur: agent.alice'
```

Cumuls d'un numéro (scénario 14) :

```bash
curl -s "$BASE/accumulations/cumuls?paysCode=CI&typeCible=TELEPHONE&valeurCible=0505998877" -H "x-api-key: $CLE" -H "$U"
```

Alertes et transactions signalées :

```bash
curl -s "$BASE/alertes?statut=NOUVELLE" -H "x-api-key: $CLE" -H "$U"
```

```bash
curl -s "$BASE/transactions-signalees?paysCode=CI" -H "x-api-key: $CLE" -H "$U"
```

Réinitialisation (scénario 16) : sans `confirmer`, aperçu seulement ; avec `"confirmer":true`, remise à zéro tracée.

```bash
curl -s -X POST "$BASE/accumulations/reinitialisation" -H "x-api-key: $CLE" -H "$U" -H 'content-type: application/json' -d '{"portee":{"paysCode":"CI","typeCible":"TELEPHONE","valeurCible":"0505998877"},"motif":"Erreur de saisie avérée"}'
```

Liste noire et levée en double validation (scénario 10) :

```bash
curl -s -X POST "$BASE/liste-noire" -H "x-api-key: $CLE" -H "$U" -H 'content-type: application/json' -d '{"typeCible":"TELEPHONE","telephone":"0707123456","paysCode":"CI","cause":"Test manuel"}'
```

Avec le `numero` renvoyé (201) :

```bash
curl -s -X POST "$BASE/liste-noire/NUMERO/levee/demande" -H "x-api-key: $CLE" -H "$U"
```

```bash
curl -s -X POST "$BASE/liste-noire/NUMERO/levee/validation" -H "x-api-key: $CLE" -H 'x-utilisateur: agent.bob'
```

La validation par `agent.alice` elle-même est refusée (422).

Libération des réservations jamais confirmées. Le module la déclenche lui-même toutes les `EXPIRATION_INTERVALLE_SECONDES` (60 s par défaut, 0 = désactivé) ; l'appel manuel reste possible :

```bash
curl -s -X POST "$BASE/reservations/expirer" -H "x-api-key: $CLE"
```

### Erreurs attendues

| Essai | Code |
|---|---|
| Sans en-tête `x-api-key` | 401 |
| Corps vide ou montant non entier | 400 |
| Route d'exploitation sans `x-utilisateur` | 400 |
| `"devise":"XOF"` avec `"paysCode":"GN"`, ou `CASHIN` avec `MTN_CASHOUT` | 422 |
| Même clé d'idempotence, contenu différent | 409 |
| Référence inconnue | 404 |

## Erreurs inattendues et journal

Une erreur imprévue ne produit jamais de verdict (fail-closed, AGENTS.md §10) :
- **503** si la base est indisponible ou saturée (connexion perdue, verrou ou requête hors délai, pool épuisé) : la plateforme peut réessayer ;
- **500** pour toute autre erreur.

Le corps contient un identifiant, par exemple `{"statusCode":503,"message":"Service momentanément indisponible : aucun verdict rendu, réessayer","erreur":"9112ca54-…"}`. Le même identifiant figure dans le journal de l'API, avec la méthode, le chemin, la cause (code Prisma, SQLSTATE PostgreSQL) et la pile d'appels :

```text
[9112ca54-…] POST /aml/v1/evaluations → 503 : PrismaClientKnownRequestError (P2010, 55P03, postgres) — … canceling statement due to lock timeout
```

Le journal ne contient ni corps de requête, ni paramètres d'URL, ni en-têtes : pas de clé d'API ni de numéro de téléphone. En production (`NODE_ENV=production`), chaque ligne est un objet JSON sur la sortie standard.
