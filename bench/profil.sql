-- Mesures du profil habituel (règle d'écart) sur aml_bench chargée par bench/volume.sql.
-- Même requête que AccumulationsService.profil (paramètres liés, comme Prisma) : PAYIN, fenêtre de
-- 30 jours, numéro très actif (~1 500 transactions sur 30 jours).
\set ON_ERROR_STOP on
\pset footer off

SELECT (SELECT count(*) FROM "transaction") AS transactions,
       pg_size_pretty(pg_relation_size('"transaction"')) AS table_seule,
       pg_size_pretty(pg_indexes_size('"transaction"')) AS index,
       pg_size_pretty(pg_total_relation_size('"transaction"')) AS total;

SELECT count(*) AS lignes_du_numero_sur_30_jours,
       count(*) FILTER (WHERE "statOp_Trans" = 'REUSSIE' AND "nat_Trans" <> 'CASHIN') AS reussies_payin
FROM "transaction"
WHERE ("numOrig_Trans" = '+2250790000007' OR "numDest_Trans" = '+2250790000007') AND "dateEval_Trans" >= now() - interval '30 days';

PREPARE profil(text, timestamptz, timestamptz, text, text) AS
  SELECT count(*)::int AS nb, COALESCE(sum(t."mont_Trans"), 0)::bigint AS somme
  FROM "transaction" t JOIN service s ON s."code_Serv" = t."code_Serv"
  WHERE (t."numOrig_Trans" = $1 OR t."numDest_Trans" = $1)
    AND t."dateEval_Trans" >= $2 AND t."dateEval_Trans" < $3
    AND t."code_Pays" = $4 AND t."statOp_Trans" = 'REUSSIE'
    AND ($5::text = 'TOUS' OR s."type_Serv"::text = $5::text);

\echo '--- Plan à chaud (numéro très actif)'
EXECUTE profil('+2250790000007', now() - interval '30 days', now(), 'CI-TOUCH', 'PAYIN');
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF) EXECUTE profil('+2250790000007', now() - interval '30 days', now(), 'CI-TOUCH', 'PAYIN');

\echo '--- 1 000 appels sur les 100 numéros très actifs (durées en ms)'
CREATE TEMP TABLE durees (ms float8);
DO $$
DECLARE
  t0 timestamptz; nb int; somme bigint; tel text;
BEGIN
  FOR k IN 1..1000 LOOP
    tel := '+22507900000' || lpad((k % 100)::text, 2, '0');
    t0 := clock_timestamp();
    SELECT count(*)::int, COALESCE(sum(t."mont_Trans"), 0)::bigint INTO nb, somme
    FROM "transaction" t JOIN service s ON s."code_Serv" = t."code_Serv"
    WHERE (t."numOrig_Trans" = tel OR t."numDest_Trans" = tel)
      AND t."dateEval_Trans" >= now() - interval '30 days' AND t."dateEval_Trans" < now()
      AND t."code_Pays" = 'CI-TOUCH' AND t."statOp_Trans" = 'REUSSIE'
      AND ('PAYIN'::text = 'TOUS' OR s."type_Serv"::text = 'PAYIN');
    INSERT INTO durees VALUES (extract(epoch FROM clock_timestamp() - t0) * 1000);
  END LOOP;
END $$;
SELECT count(*) AS appels,
       round(percentile_cont(0.5) WITHIN GROUP (ORDER BY ms)::numeric, 2) AS p50_ms,
       round(percentile_cont(0.99) WITHIN GROUP (ORDER BY ms)::numeric, 2) AS p99_ms,
       round(max(ms)::numeric, 2) AS max_ms
FROM durees;
