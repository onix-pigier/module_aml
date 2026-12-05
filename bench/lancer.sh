#!/usr/bin/env bash
# Mesure de latence hors CI (docs/performance.md).
#  - application compilée dans son conteneur (Dockerfile), base dédiée aml_bench sur le PostgreSQL
#    du docker-compose.yml (port 5436, jamais la base de développement ni celle de la recette) ;
#  - client k6 dans un autre conteneur (autre processus) ;
#  - 1. échauffement 10 s non mesuré ; 2. charge normale 10 req/s × 60 s ; 3. scénario 12 ;
#    4. évaluer puis confirmer 10 opérations/s × 60 s (règles APRÈS à la confirmation).
# Volume (10 millions de transactions, profil de la règle d'écart) : bench/volume.sh.
# Usage : docker compose up -d && bench/lancer.sh
# DIAG=1 (bench/diagnostic.sh) : en plus, chaque requête horodatée (k6 --out csv, diag-<phase>.csv),
# début et fin de chaque phase (diag-phases.txt) et journal du conteneur (diag-aml-bench.log), dans bench/resultats/.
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

echo "• Base $BASE (migrations + seed)"
docker exec "$PG" psql -U aml -d aml -tAc "SELECT 1 FROM pg_database WHERE datname = '$BASE'" | grep -q 1 \
  || docker exec "$PG" createdb -U aml "$BASE"
DATABASE_URL="$URL_DB" npx prisma migrate deploy >/dev/null 2>&1
DATABASE_URL="$URL_DB" node prisma/seed.ts >/dev/null
vider() {
  docker exec "$PG" psql -U aml -d "$BASE" -qc \
    'TRUNCATE TABLE alerte, evaluer, alimenter, impliquer, accumulation, liste_noire, "transaction"'
}

echo "• Image et conteneur de l'application"
docker build -q -t aml-module:bench . >/dev/null
docker rm -f aml-bench >/dev/null 2>&1 || true
docker run -d --name aml-bench --network host \
  -e DATABASE_URL="$URL_DB" -e API_KEYS="$CLE" -e PORT="$PORT" aml-module:bench >/dev/null
DIAG=${DIAG:-0}
fin() {
  [ "$DIAG" = 1 ] && docker logs -t aml-bench >"$RESULTATS/diag-aml-bench.log" 2>&1
  docker rm -f aml-bench >/dev/null 2>&1 || true
}
trap fin EXIT
for _ in $(seq 1 50); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/")" != "000" ] && break
  sleep 0.2
done

k6() {
  local sortie=()
  if [ "$DIAG" = 1 ]; then
    sortie=(--out "csv=/resultats/diag-${2%.js}-$1.csv")
    echo "debut $1 $2 $(date -u +%FT%T.%3NZ)" >>"$RESULTATS/diag-phases.txt"
  fi
  docker run --rm --network host -u "$(id -u):$(id -g)" \
    -v "$PWD/bench/k6:/scripts:ro,z" -v "$RESULTATS:/resultats:z" -e K6_CSV_TIME_FORMAT=unix_milli \
    -e URL_API="http://127.0.0.1:$PORT" -e CLE_API="$CLE" -e RUN_ID="$RUN_ID$1" "${@:3}" \
    "$K6" run --quiet "${sortie[@]}" "/scripts/$2"
  [ "$DIAG" = 1 ] && echo "fin $1 $2 $(date -u +%FT%T.%3NZ)" >>"$RESULTATS/diag-phases.txt"
  return 0
}

echo "• Échauffement (10 s, non mesuré)"
vider
k6 e charge.js -e DUREE=10s >/dev/null
echo "• Charge normale"
vider
k6 c charge.js
echo "• Scénario 12"
vider
k6 s s12.js
echo "• Évaluer puis confirmer"
vider
k6 f confirmation.js
echo "Détail : $RESULTATS/charge.json, $RESULTATS/s12.json, $RESULTATS/confirmation.json"
