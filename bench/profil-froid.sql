-- Profil à froid, juste après le redémarrage de PostgreSQL (bench/volume.sh) : cache de PostgreSQL vide.
-- Le cache du système de fichiers n'est pas vidé (il faudrait les droits root) : les lectures « disque »
-- peuvent venir de la mémoire du système. Plan sur le numéro 42, puis un appel sur chacun des 99 autres
-- numéros très actifs, chacun lu pour la première fois depuis le redémarrage.
\set ON_ERROR_STOP on
\pset footer off
\echo '--- Plan à froid (numéro 42, première lecture)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
SELECT count(*)::int AS nb, COALESCE(sum(t."mont_Trans"), 0)::bigint AS somme
FROM "transaction" t JOIN service s ON s."code_Serv" = t."code_Serv"
WHERE (t."numOrig_Trans" = '+2250790000042' OR t."numDest_Trans" = '+2250790000042')
  AND t."dateEval_Trans" >= now() - interval '30 days' AND t."dateEval_Trans" < now()
  AND t."code_Pays" = 'CI-TOUCH' AND t."statOp_Trans" = 'REUSSIE'
  AND ('PAYIN'::text = 'TOUS' OR s."type_Serv"::text = 'PAYIN');

\echo '--- À froid : un appel sur chacun des 99 autres numéros (durées en ms)'
CREATE TEMP TABLE durees_froid (ms float8);
DO $$
DECLARE
  t0 timestamptz; nb int; somme bigint; tel text;
BEGIN
  FOR k IN 0..99 LOOP
    CONTINUE WHEN k = 42;
    tel := '+22507900000' || lpad(k::text, 2, '0');
    t0 := clock_timestamp();
    SELECT count(*)::int, COALESCE(sum(t."mont_Trans"), 0)::bigint INTO nb, somme
    FROM "transaction" t JOIN service s ON s."code_Serv" = t."code_Serv"
    WHERE (t."numOrig_Trans" = tel OR t."numDest_Trans" = tel)
      AND t."dateEval_Trans" >= now() - interval '30 days' AND t."dateEval_Trans" < now()
      AND t."code_Pays" = 'CI-TOUCH' AND t."statOp_Trans" = 'REUSSIE'
      AND ('PAYIN'::text = 'TOUS' OR s."type_Serv"::text = 'PAYIN');
    INSERT INTO durees_froid VALUES (extract(epoch FROM clock_timestamp() - t0) * 1000);
  END LOOP;
END $$;
SELECT count(*) AS appels,
       round(percentile_cont(0.5) WITHIN GROUP (ORDER BY ms)::numeric, 2) AS p50_ms,
       round(percentile_cont(0.99) WITHIN GROUP (ORDER BY ms)::numeric, 2) AS p99_ms,
       round(max(ms)::numeric, 2) AS max_ms
FROM durees_froid;
