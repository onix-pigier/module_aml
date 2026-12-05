# Performance de l'évaluation

Objectif du mémoire (AGENTS.md §1) : **réponse en moins d'une seconde en charge normale**.
Ordre de grandeur de la charge normale : environ 5 500 transactions par jour (MPD), soit moins d'une transaction par seconde en moyenne. Le bench mesure à **10 requêtes par seconde**, plus de dix fois cette moyenne.

## Méthode

Scripts : `bench/lancer.sh` (latence) et `bench/volume.sh` (10 millions de transactions, profil de la règle d'écart). Ils ne sont pas lancés en CI, car une mesure de latence sur un exécuteur partagé n'est pas fiable.

| Élément | Choix |
|---|---|
| Application | Image `Dockerfile` (code compilé, `node dist/main.js`, utilisateur sans droits), un seul processus Node |
| Base | PostgreSQL 16 du `docker-compose.yml`, base dédiée `aml_bench` (migrations + seed de la recette), vidée avant chaque mesure |
| Client | k6 2.4.0 dans un autre conteneur, donc un autre processus que l'application |
| Échauffement | 10 s à 10 req/s, non mesurées (compilation JIT, pool de connexions) |
| Charge normale | `bench/k6/charge.js` : 10 req/s à débit constant pendant 60 s (≈ 600 évaluations) |
| Scénario 12 | `bench/k6/s12.js` : 25 retraits simultanés à `AG_TOTAL_03`, une fois |
| Évaluer puis confirmer | `bench/k6/confirmation.js` (depuis le 05/12/2026) : 10 opérations/s pendant 60 s, chacune évaluée puis, si elle est autorisée, confirmée REUSSIE (règles APRÈS à `AG_TOTAL_05` et `AG_TOTAL_06`) ; latences de l'évaluation et de la confirmation séparées |
| Mesure | `http_req_duration` de k6 : du premier octet envoyé au dernier octet reçu |

Données de la charge normale :
- les 5 services du seed, chacun avec sa nature ;
- un numéro d'origine tiré parmi 2 000, plus un numéro de destination une fois sur deux ;
- une agence d'origine sur trois agences actives, ou aucune ;
- montants de 1 000 à 99 000 F.

Le mélange produit des verdicts autorisés et bloqués (série, délai, nombre par agence) : les deux chemins sont mesurés.

Machine : Intel Core i7-8565U (4 cœurs, 8 fils), 15 Go de RAM, Fedora, Docker 29. L'application, PostgreSQL et k6 tournent sur la même machine, sans latence réseau.

## Résultats (30/11/2026, 3 exécutions)

### Charge normale : 10 req/s pendant 60 s

| Exécution | Requêtes | Hors 200 | p50 | p95 | p99 | max |
|---|---|---|---|---|---|---|
| 1 | 601 | 0 | 65,8 ms | 126,7 ms | 328,9 ms | 655,9 ms |
| 2 | 601 | 0 | 65,8 ms | 180,4 ms | 400,6 ms | 728,8 ms |
| 3 | 600 | 0 | 67,1 ms | 143,3 ms | 225,2 ms | 505,7 ms |

**L'objectif est atteint** : p99 entre 225 et 401 ms, et aucune réponse au-delà de 0,73 s.

Le p50, autour de 66 ms, est celui d'une évaluation complète avec environ quinze allers-retours vers la base :
- vérification ;
- liste noire ;
- verrouillage de 8 à 24 compteurs ;
- liste noire relue sous le verrou ;
- série et délai ;
- écritures de TRANSACTION, EVALUER, COMPARER, ALIMENTER et des alertes (mesures du 30/11/2026 : COMPARER, retirée le 04/12/2026, y est encore écrite ; voir les mesures du 05/12/2026 ci-dessous).

Les queues (p99, max) viennent surtout des moments où plusieurs requêtes arrivent ensemble sur la même agence. Elles attendent alors le verrou des compteurs, ce qui est voulu (voir ci-dessous). Le ramasse-miettes de Node joue aussi.

### Scénario 12 : 25 retraits simultanés dans la même agence

| Exécution | Autorisées / bloquées | p50 | p95 | dernière réponse |
|---|---|---|---|---|
| 1 | 5 / 20 | 325,2 ms | 529,0 ms | 552,9 ms |
| 2 | 5 / 20 | 378,7 ms | 604,5 ms | 627,5 ms |
| 3 | 5 / 20 | 304,6 ms | 492,4 ms | 537,2 ms |

**Ici, la sérialisation est voulue.**
- Les 25 évaluations alimentent les mêmes compteurs d'agence. AGENTS.md §8 exige qu'il n'y ait aucun dépassement de plafond par simultanéité, d'où le verrouillage : chaque évaluation verrouille ces compteurs (`SELECT … FOR NO KEY UPDATE`), mesure, décide et réserve, puis libère le verrou en validant sa transaction.
- Les évaluations passent donc l'une après l'autre. La n-ième attend les n − 1 précédentes : la latence croît avec le rang (p50 ≈ 0,3 s, dernière ≈ 0,55 à 0,63 s), soit environ 20 ms de verrou tenu par évaluation.
- C'est le prix de la garantie « exactement 5 autorisées ». Sans cette file, plusieurs évaluations liraient le même compteur à 4 et s'autoriseraient toutes. Le test de concurrence du module 3 l'a démontré : 13 autorisées au lieu de 5.

Marge de sûreté :
- `DB_LOCK_TIMEOUT_MS` vaut 3 000 ms. À environ 20 ms par évaluation, il faudrait plus d'une centaine de requêtes simultanées sur la même agence pour que les dernières dépassent ce délai.
- Ces dernières reçoivent alors une erreur 503, sans verdict, et jamais d'autorisation (fail-closed, AGENTS.md §10).

## Résultats du 05/12/2026 (règles APRÈS, règle d'écart, nouvelle RG 17)

Même machine, même méthode, deux séries :
- **machine chargée** (mesures faites pendant le développement : plusieurs éditeurs et sessions ouverts, charge moyenne autour de 2). Pour séparer l'effet du code de celui de la machine, la version d'avant l'évolution (commit `c7e2ea0`) a été remesurée le même jour, dans les mêmes conditions ;
- **machine au repos** : série sous contrôle de 3 exécutions de `bench/lancer.sh` lancées par `bench/diagnostic.sh` (conditions ci-dessous), code du commit `c26acd2`.

### Conditions de la série « machine au repos »

- Portable (Intel Core i7-8565U, 15 W), sur secteur, profil d'énergie « balanced », gouverneur `powersave` (préférence `balance_performance`) ; indexeur de fichiers de GNOME (`localsearch-3`) arrêté pendant la mesure ; pause de 2 minutes entre les exécutions.
- Relevés chaque seconde : fréquence et température du processeur, compteurs de bridage thermique, pression processeur / mémoire / disque, swap, `vmstat`, processus les plus actifs. PostgreSQL journalise, le temps de la mesure, les attentes de verrous, chaque passage de l'autovacuum et les requêtes de plus de 250 ms (réglages rétablis ensuite). k6 enregistre chaque requête horodatée. Analyse : `bench/analyse-diagnostic.py`.
- Constats : aucun bridage thermique (compteurs inchangés, 72 °C au plus), aucune attente de verrou, aucune erreur, aucune pression mémoire. Seules 11 requêtes dépassent 250 ms sur les trois exécutions (hors scénario 12, lent par construction), en 3 groupes de moins de 0,6 s ; chacun coïncide avec une écriture disque lente d'un `COMMIT` (environ 250 ms d'attente disque), un passage de l'autovacuum sur six tables ou une activité brève d'un navigateur resté ouvert.
- Incident non reproduit : une première série, sans pause et avec l'indexeur actif (qui plantait en boucle), a donné une troisième exécution dégradée (charge normale p95 513 ms, p99 891 ms, max 1,3 s ; évaluation max 3,7 s) alors que les deux premières étaient saines. Sa cause n'a pas pu être établie (ni requêtes horodatées ni journal de l'application conservés) ; la série sous contrôle ne l'a pas reproduite.

### Charge normale et scénario 12 — machine chargée

| Version | Charge normale : p50 · p95 · p99 · max | Scénario 12 : dernière réponse |
|---|---|---|
| Avant l'évolution (`c7e2ea0`), exécution 1 | 95,4 · 203,5 · 551,1 · 705,5 ms | 1 235,5 ms |
| Avant l'évolution (`c7e2ea0`), exécution 2 | 93,0 · 179,7 · 309,0 · 416,9 ms | 1 070,9 ms |
| Après l'évolution, exécution 1 | 81,4 · 119,1 · 153,7 · 216,4 ms | 1 060,6 ms |
| Après l'évolution, exécutions 2 et 3 | — | 987,5 ms · 981,6 ms |

### Charge normale et scénario 12 — machine au repos

| Exécution | Charge normale : p50 · p95 · p99 · max | Scénario 12 : autorisées / bloquées · dernière réponse |
|---|---|---|
| 1 | 61,8 · 100,7 · 121,1 · 143,2 ms | 5 / 20 · 758,5 ms |
| 2 | 71,2 · 107,5 · 128,5 · 375,8 ms | 5 / 20 · 707,5 ms |
| 3 | 68,2 · 118,9 · 147,0 · 184,0 ms | 5 / 20 · 556,7 ms |

Aucune réponse hors 200 (600 ou 601 requêtes par exécution).

### Lecture

- **Charge normale : objectif atteint**, et aucune dégradation due à l'évolution (p99 de 154 ms contre 309 à 551 ms pour l'ancienne version le même jour).
- **Scénario 12 : la dernière des 25 réponses simultanées frôle ou dépasse 1 s sur la machine chargée, avant comme après l'évolution** (l'ancienne version fait même un peu moins bien). C'est la file d'attente voulue sur les compteurs d'une même agence (voir ci-dessus), allongée par la charge de la machine ; ce n'est pas la charge normale. Toujours 5 autorisées et 20 bloquées.
- **Machine au repos** : charge normale p99 de 121 à 147 ms (max 0,38 s) et dernière réponse du scénario 12 entre 0,56 et 0,76 s, sous la seconde : l'écart avec la série chargée vient de la machine, pas du code.

### Évaluer puis confirmer : 10 opérations par seconde pendant 60 s

Machine chargée : 600 évaluations, aucune réponse hors 200, 19 alertes produites par les règles APRÈS à la confirmation.

| Série | Appel | p50 | p95 | p99 | max |
|---|---|---|---|---|---|
| Machine chargée | Évaluation | 67,1 ms | 105,0 ms | 153,8 ms | 260,9 ms |
| Machine chargée | Confirmation (règles APRÈS comprises) | 39,2 ms | 76,9 ms | 119,9 ms | 168,9 ms |
| Machine au repos, exécution 1 | Évaluation | 56,9 ms | 112,8 ms | 158,2 ms | 197,2 ms |
| Machine au repos, exécution 1 | Confirmation | 24,7 ms | 83,9 ms | 115,5 ms | 183,1 ms |
| Machine au repos, exécution 2 | Évaluation | 57,2 ms | 106,1 ms | 162,5 ms | 400,5 ms |
| Machine au repos, exécution 2 | Confirmation | 24,9 ms | 81,8 ms | 129,4 ms | 364,7 ms |
| Machine au repos, exécution 3 | Évaluation | 56,0 ms | 104,3 ms | 155,3 ms | 329,7 ms |
| Machine au repos, exécution 3 | Confirmation | 24,8 ms | 72,4 ms | 126,6 ms | 390,0 ms |

Machine au repos : 600, 601 et 601 évaluations, aucune réponse hors 200, aucune opération abandonnée ; 22, 16 et 12 alertes des règles APRÈS. Mesure faite avant la revue du 05/12/2026, qui limite ensuite la part confirmée aux seuls compteurs visés par les règles APRÈS (moins de lectures sous verrou).

La confirmation, qui applique les règles APRÈS sous les verrous des compteurs (part confirmée, mesures, EVALUER, alertes, inscriptions en liste noire), reste bien sous la seconde.

### Profil de la règle d'écart sur 10 millions de transactions (`bench/volume.sh`)

Base `aml_bench` créée pour la mesure, puis supprimée. Chargement : 9,7 millions de transactions « ordinaires » (500 000 numéros, 5 ans d'historique, environ 90 % REUSSIE, 5 services, 5 % en Guinée) et **100 numéros très actifs**, chacun avec 1 500 transactions sur les 30 derniers jours (historique mélangé : 80 % de retraits, 10 % de paiements, 10 % de dépôts ; 90 % REUSSIE) et 1 500 plus anciennes, que la fenêtre doit écarter. Table `transaction` : 10 000 000 lignes, 4 340 Mo de données et 2 332 Mo d'index (6,7 Go au total ; chargement en 24 min), puis `ANALYZE`.

Requête mesurée : celle de `AccumulationsService.profil`, pour un numéro très actif, périmètre PAYIN, fenêtre de 30 jours (1 500 lignes du numéro dans la fenêtre, dont 1 215 retraits ou paiements réussis).

**Plan (à chaud) : les deux index (numéro, `dateEval_Trans`) sont utilisés et combinés ; aucun parcours séquentiel de `transaction`.**

```
Aggregate (actual time=4.500..4.502 rows=1)
  Buffers: shared hit=2866
  ->  Nested Loop (rows=1215)
        ->  Bitmap Heap Scan on transaction t (rows=1350)
              Filter: statOp_Trans = 'REUSSIE' AND code_Pays = 'CI'   (150 lignes écartées)
              Heap Blocks: exact=1500
              ->  BitmapOr
                    ->  Bitmap Index Scan on "transaction_numOrig_Trans_dateEval_Trans_idx"  (rows=1350)
                          Index Cond: numOrig_Trans = '+2250790000007' AND dateEval_Trans >= … AND dateEval_Trans < …
                    ->  Bitmap Index Scan on "transaction_numDest_Trans_dateEval_Trans_idx"  (rows=150)
                          Index Cond: numDest_Trans = '+2250790000007' AND dateEval_Trans >= … AND dateEval_Trans < …
        ->  Seq Scan on service s   (table de référence de 5 lignes, pas la table des transactions)
Execution Time: 4.589 ms
```

À froid (PostgreSQL redémarré, cache de PostgreSQL vide), le plan est le même (BitmapOr sur les deux index, 1 523 pages lues) : 51,3 ms pour la première lecture du numéro 42.

| Mesure (100 numéros très actifs) | Appels | p50 | p99 | max |
|---|---|---|---|---|
| À chaud : 1 000 appels répartis sur les 100 numéros | 1 000 | 6,12 ms | 17,87 ms | 67,26 ms |
| À froid : première lecture de chacun des 99 autres numéros, juste après le redémarrage | 99 | 8,18 ms | 45,29 ms | 69,24 ms |

Limite de la mesure à froid : vider le cache du système de fichiers demande les droits root ; seules les pages de PostgreSQL sont froides, certaines lectures « disque » peuvent venir de la mémoire du système.

**Pipeline complet sur ce volume** (`bench/k6/ecart.js`) : application compilée pointant sur `aml_bench`, 10 évaluations par seconde pendant 60 s, retraits à `AG_TOTAL_04` par les 100 numéros très actifs (règle d'écart appliquée à chaque évaluation, profil de 1 215 transactions calculé sous le verrou du numéro) : 601 requêtes, aucune hors 200, **p50 64,7 ms · p95 99,8 ms · p99 280,2 ms · max 608,9 ms** (machine chargée). Contrôles d'écart : 300 conformes, 301 violés (montants tirés de 5 000 à 204 000 F, seuil = 300 % d'une moyenne d'environ 36 000 F) ; les blocages viennent des autres règles (cumul du jour, délai), ces numéros revenant souvent.

**Conclusion : le profil reste de l'ordre de la milliseconde à quelques dizaines de millisecondes sur 10 millions de transactions, et l'évaluation complète reste sous la seconde.** Aucun index n'a été ajouté.

## Pourquoi un bench hors des tests

Une première mesure du module 4 faisait tourner l'application et le client de test (Supertest) dans le même processus Node. Les deux se partageaient un seul fil d'exécution, et le scénario 12 y semblait prendre environ 2,5 s pour la dernière réponse. Ce test a été retiré : les tests ne portent aucun seuil de latence, et les chiffres de référence sont ceux de ce document, mesurés avec un client séparé.

## Limites

- Tout tourne sur une seule machine : il n'y a pas de latence réseau entre la plateforme, le module et la base. En production, chaque aller-retour vers la base ajoute la latence du réseau.
- Base petite et chaude pour `bench/lancer.sh` : elle ne contient que les données du bench. La croissance des tables touche le délai et le profil de la règle d'écart (index sur `numOrig_Trans` / `numDest_Trans` + `dateEval_Trans`, mesurés sur 10 millions de transactions ci-dessus) et la série (index d'`ALIMENTER` par compteur et état).
- Un seul processus Node. Au-delà, la montée en charge passe par plusieurs instances derrière un répartiteur, PostgreSQL restant la seule source de vérité (AGENTS.md §4).
- Mesure non rejouée en CI. Pour la reproduire : `docker compose up -d && bench/lancer.sh` (latence) ; `bench/volume.sh` (volume : environ 35 minutes, 7 Go temporaires, redémarre PostgreSQL ; `aml_bench` est supprimée à la fin).
