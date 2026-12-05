#!/usr/bin/env bash
# Volume de référence hors CI (docs/performance.md, évolution du 04/12/2026, étape 4).
#  1. base aml_bench recréée (migrations + seed), 10 millions de transactions (bench/volume.sql), ANALYZE ;
#  2. profil de la règle d'écart (bench/profil.sql) : tailles, plan à chaud, 1 000 appels ;
#  3. à froid (bench/profil-froid.sql) : PostgreSQL redémarré (cache de PostgreSQL vidé ; le cache du système de fichiers,
#     qui demande les droits root, ne l'est pas) — coupe aussi aml et aml_test quelques secondes ;
#  4. pipeline complet : application compilée dans son conteneur, k6 dans un autre, 10 évaluations/s
#     × 60 s à AG_TOTAL_04 par les numéros très actifs (bench/k6/ecart.js) ;
#  5. suppression d'aml_bench.
# Usage : docker compose up -d && bench/volume.sh   (environ 15 à 25 minutes, 5 à 6 Go temporaires)
set -euo pipefail
cd "$(dirname "$0")/.."

PG=aml-pg16
BASE=aml_bench
URL_DB="postgresql://aml:${POSTGRES_PASSWORD:-aml_dev}@127.0.0.1:5436/${BASE}"
PORT=${BENCH_PORT:-3100}
K6=${K6_IMAGE:-grafana/k6:2.4.0}
CLE=$(node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))") # éphémère, jamais écrite
RUN_ID=$(date +%s | tail -c 7)
RESULTATS="$PWD/bench/resultats"
mkdir -p "$RESULTATS"
psql_bench() { docker exec -i "$PG" psql -U aml -d "$BASE" -X "$@"; }
attendre_pg() { for _ in $(seq 1 60); do docker exec "$PG" pg_isready -U aml -q && return 0; sleep 1; done; return 1; }

echo "• Espace libre sur le volume de PostgreSQL"
docker exec "$PG" df -h /var/lib/postgresql/data

nettoyer() {
  docker rm -f aml-bench >/dev/null 2>&1 || true
  docker exec "$PG" dropdb -U aml --if-exists "$BASE" && echo "• $BASE supprimée"
}
trap nettoyer EXIT

echo "• Base $BASE recréée (migrations + seed)"
docker exec "$PG" dropdb -U aml --if-exists "$BASE"
docker exec "$PG" createdb -U aml "$BASE"
DATABASE_URL="$URL_DB" npx prisma migrate deploy >/dev/null 2>&1
DATABASE_URL="$URL_DB" node prisma/seed.ts >/dev/null

echo "• Chargement de 10 millions de transactions"
time psql_bench -q < bench/volume.sql

echo "• Profil à chaud"
psql_bench < bench/profil.sql | tee "$RESULTATS/profil.txt"

echo "• Profil à froid (redémarrage de PostgreSQL)"
docker restart "$PG" >/dev/null
attendre_pg
psql_bench < bench/profil-froid.sql | tee -a "$RESULTATS/profil.txt"

echo "• Pipeline complet sur le volume"
docker build -q -t aml-module:bench . >/dev/null
docker rm -f aml-bench >/dev/null 2>&1 || true
docker run -d --name aml-bench --network host \
  -e DATABASE_URL="$URL_DB" -e API_KEYS="$CLE" -e PORT="$PORT" aml-module:bench >/dev/null
for _ in $(seq 1 50); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/")" != "000" ] && break
  sleep 0.2
done
k6() {
  docker run --rm --network host -u "$(id -u):$(id -g)" \
    -v "$PWD/bench/k6:/scripts:ro,z" -v "$RESULTATS:/resultats:z" \
    -e URL_API="http://127.0.0.1:$PORT" -e CLE_API="$CLE" -e RUN_ID="$RUN_ID$1" "${@:3}" \
    "$K6" run --quiet "/scripts/$2"
}
k6 e ecart.js -e DUREE=10s >/dev/null # échauffement non mesuré
k6 m ecart.js
psql_bench <<SQL
SELECT e."result_Eval" AS ecart, t."verdict_Trans" AS verdict, count(*) AS evaluations
FROM evaluer e JOIN "transaction" t ON t."ref_Trans" = e."ref_Trans"
WHERE e."code_Reg" = 'R_ECART_PROFIL_DEMO' AND t."ref_Trans" LIKE 'E${RUN_ID}m-%'
GROUP BY 1, 2 ORDER BY 1, 2;
SQL
