# Performance de l'évaluation

Objectif du mémoire (AGENTS.md §1) : **réponse en moins d'une seconde en charge normale**.
Ordre de grandeur de la charge normale : environ 5 500 transactions par jour (MPD), soit moins d'une transaction par seconde en moyenne. Le bench mesure à **10 requêtes par seconde**, plus de dix fois cette moyenne.

## Méthode

Script : `bench/lancer.sh`. Il n'est pas lancé en CI, car une mesure de latence sur un exécuteur partagé n'est pas fiable.

| Élément | Choix |
|---|---|
| Application | Image `Dockerfile` (code compilé, `node dist/main.js`, utilisateur sans droits), un seul processus Node |
| Base | PostgreSQL 16 du `docker-compose.yml`, base dédiée `aml_bench` (migrations + seed de la recette), vidée avant chaque mesure |
| Client | k6 2.4.0 dans un autre conteneur, donc un autre processus que l'application |
| Échauffement | 10 s à 10 req/s, non mesurées (compilation JIT, pool de connexions) |
| Charge normale | `bench/k6/charge.js` : 10 req/s à débit constant pendant 60 s (≈ 600 évaluations) |
| Scénario 12 | `bench/k6/s12.js` : 25 retraits simultanés à `AG_TOTAL_03`, une fois |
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
- écritures de TRANSACTION, EVALUER, COMPARER, ALIMENTER et des alertes (COMPARER est retirée depuis le 04/12/2026 : ces mesures, antérieures, la comptent encore et n’ont pas été refaites).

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

## Pourquoi un bench hors des tests

Une première mesure du module 4 faisait tourner l'application et le client de test (Supertest) dans le même processus Node. Les deux se partageaient un seul fil d'exécution, et le scénario 12 y semblait prendre environ 2,5 s pour la dernière réponse. Ce test a été retiré : les tests ne portent aucun seuil de latence, et les chiffres de référence sont ceux de ce document, mesurés avec un client séparé.

## Limites

- Tout tourne sur une seule machine : il n'y a pas de latence réseau entre la plateforme, le module et la base. En production, chaque aller-retour vers la base ajoute la latence du réseau.
- Base petite et chaude : elle ne contient que les données du bench. La croissance des tables touche le délai (index sur `numOrig_Trans` / `numDest_Trans` + `dateEval_Trans`) et la série (index d'`ALIMENTER` par compteur et état).
- Un seul processus Node. Au-delà, la montée en charge passe par plusieurs instances derrière un répartiteur, PostgreSQL restant la seule source de vérité (AGENTS.md §4).
- Mesure non rejouée en CI. Pour la reproduire : `docker compose up -d && bench/lancer.sh`.
