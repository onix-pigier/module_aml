-- Volume de référence (docs/performance.md, évolution du 04/12/2026, étape 4) : 10 millions de
-- transactions dans aml_bench, pour mesurer le profil habituel de la règle d'écart.
-- Hypothèses du MPD (docs/modele.md) : ~5 500 transactions par jour sur 5 ans.
--  - 9 700 000 transactions « ordinaires » : 500 000 numéros (préfixe 05), 5 ans d'historique, 5 % en
--    Guinée, 20 % avec un numéro de destination, 5 services ; ~90 % REUSSIE, le reste ECHOUEE,
--    ANNULEE ou EN_ATTENTE ; 1 sur 33 BLOQUEE (EN_ATTENTE, comme le pipeline) ;
--  - 300 000 transactions de 100 numéros très actifs (+22507900000xx) : 1 500 chacun sur les
--    30 derniers jours, 1 500 entre 30 et 365 jours (la fenêtre doit réellement écarter des lignes),
--    historique mélangé pour chaque numéro : 80 % de retraits MTN_CASHOUT, 10 % de paiements WAVE,
--    10 % de dépôts MTN_CASHIN ; 90 % REUSSIE.
-- Heure de référence : now() du serveur (l'application mesure la fenêtre à l'heure du module).
-- Seule TRANSACTION est chargée : le profil ne lit qu'elle.
\set ON_ERROR_STOP on
SET synchronous_commit = off;

CREATE TEMP TABLE services (n int PRIMARY KEY, code text, nature text);
INSERT INTO services VALUES (0, 'MTN_CASHOUT', 'CASHOUT'), (1, 'ORANGE_CASHOUT', 'CASHOUT'),
  (2, 'WAVE_PAIEMENT', 'PAIEMENT_MARCHAND'), (3, 'MTN_CASHIN', 'CASHIN'), (4, 'ORANGE_CASHIN', 'CASHIN');

-- Réponse figée d'environ 250 caractères : taille de ligne proche du MPD.
SET bench.reponse = '{"verdict":"AUTORISEE","score":10,"niveau":"FAIBLE","signalee":false,"statutOperationnel":"EN_ATTENTE","motifs":[],"controles":[{"regle":"R_CUMUL_JOUR_NUMERO","resultat":"CONFORME","valeurMesuree":10000,"seuil":500000,"taux":2}],"alertes":[]}';

SELECT 'Chargement des transactions ordinaires (10 lots)' AS etape;
DO $$
BEGIN
  FOR lot IN 0..9 LOOP
    INSERT INTO "transaction" ("ref_Trans", "nat_Trans", "mont_Trans", "dateH_Trans", "numOrig_Trans", "numDest_Trans",
      "statOp_Trans", "verdict_Trans", "score_Trans", "code_Serv", "code_Pays", "cleIdem_Trans", "empreinte_Trans", "dateEval_Trans", "reponse_Trans")
    SELECT 'VOL-' || i, s.nature::"NatureOperation", 1000 + (i * 37 % 200) * 500, d.t,
      CASE WHEN s.nature = 'CASHIN' THEN NULL ELSE '+22505' || lpad((i % 500000)::text, 8, '0') END,
      CASE WHEN s.nature = 'CASHIN' OR i % 5 = 0 THEN '+22501' || lpad((i * 7 % 500000)::text, 8, '0') END,
      (CASE WHEN i % 33 = 0 THEN 'EN_ATTENTE' WHEN i % 100 < 90 THEN 'REUSSIE' WHEN i % 100 < 95 THEN 'ECHOUEE'
            WHEN i % 100 < 98 THEN 'ANNULEE' ELSE 'EN_ATTENTE' END)::"StatutOperationnel",
      (CASE WHEN i % 33 = 0 THEN 'BLOQUEE' ELSE 'AUTORISEE' END)::"Verdict", 10, s.code,
      CASE WHEN i % 20 = 0 THEN 'GN-TOUCH' ELSE 'CI-TOUCH' END, 'VOL-' || i, repeat('0', 64), d.t, current_setting('bench.reponse')::json
    FROM generate_series(lot * 970000 + 1, (lot + 1) * 970000) AS i
    JOIN services s ON s.n = i % 5
    CROSS JOIN LATERAL (SELECT now() - ((i::bigint * 7919) % (5 * 365 * 86400)) * interval '1 second' AS t) d;
    COMMIT;
    RAISE NOTICE 'lot % chargé', lot + 1;
  END LOOP;
END $$;

SELECT 'Chargement des 100 numéros très actifs' AS etape;
INSERT INTO "transaction" ("ref_Trans", "nat_Trans", "mont_Trans", "dateH_Trans", "numOrig_Trans", "numDest_Trans",
  "statOp_Trans", "verdict_Trans", "score_Trans", "code_Serv", "code_Pays", "cleIdem_Trans", "empreinte_Trans", "dateEval_Trans", "reponse_Trans")
SELECT 'ACT-' || j, s.nature::"NatureOperation", 5000 + (j * 13 % 60) * 1000, d.t,
  CASE WHEN s.nature = 'CASHIN' THEN NULL ELSE num END,
  CASE WHEN s.nature = 'CASHIN' THEN num END,
  (CASE WHEN (j / 1000) % 10 < 9 THEN 'REUSSIE' ELSE 'ECHOUEE' END)::"StatutOperationnel", 'AUTORISEE', 10, s.code,
  'CI-TOUCH', 'ACT-' || j, repeat('0', 64), d.t, current_setting('bench.reponse')::json
FROM generate_series(1, 300000) AS j
-- j = numéro + 100 × rang : le type et le statut dépendent du rang, pas du numéro (historique mélangé).
JOIN services s ON s.n = CASE WHEN (j / 100) % 10 < 8 THEN 0 WHEN (j / 100) % 10 = 8 THEN 2 ELSE 3 END
CROSS JOIN LATERAL (SELECT '+22507900000' || lpad((j % 100)::text, 2, '0') AS num) n
CROSS JOIN LATERAL (
  SELECT CASE WHEN j <= 150000
    THEN now() - ((j::bigint * 7919) % (30 * 86400)) * interval '1 second' - interval '1 minute'
    ELSE now() - interval '30 days' - ((j::bigint * 7919) % (335 * 86400)) * interval '1 second' - interval '1 hour'
  END AS t) d;

ANALYZE "transaction";
