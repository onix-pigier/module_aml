# Recette (mémoire, chap. V §VIII)

> Extrait du mémoire de soutenance (source de vérité). Ne pas modifier sans mettre le mémoire à jour.

### VIII. Recette

Le script de démonstration rejoue dix-neuf scénarios qui couvrent les exigences du cahier des charges. Il remet les données transactionnelles à zéro, appelle l’API comme le ferait une plateforme et compare chaque réponse au résultat attendu.

***Tableau 35** : Scénarios de recette*

| **N°** | **Scénario**                                        | **Résultat attendu et obtenu**                               |
|--------|-----------------------------------------------------|--------------------------------------------------------------|
| 1      | Transaction normale (paiement marchand de 15 000 F) | Autorisée, score 10                                          |
| 2      | Cumul à 90 % du plafond journalier                  | Autorisée et signalée (score 90)                             |
| 3      | Plafond journalier dépassé (510 000 / 500 000 F)    | Bloquée, motif et alerte                                     |
| 4      | PAYOUT au-dessus du maximum (400 000 / 300 000 F)   | Bloquée                                                      |
| 5      | Règle d’interdiction (2 500 000 F)                  | Bloquée, numéro et identité inscrits en liste noire          |
| 6      | Fractionnement en agence (6 retraits de 10 000 F)   | 6e retrait bloqué                                            |
| 7      | Idempotence (même clé rejouée)                      | Même réponse ; 409 si contenu différent                      |
| 8      | Exécution échouée                                   | Réservation libérée, cumul ramené à 0                        |
| 9      | Délai minimal entre deux transactions (5 s \< 10 s) | Bloquée                                                      |
| 10     | Levée de liste noire en double validation           | Refus au demandeur, levée par un second validateur           |
| 11     | Sécurité (sans clé, nature incohérente)             | 401 et 422                                                   |
| 12     | Concurrence : 25 retraits simultanés                | Exactement 5 autorisés                                       |
| 13     | Pays et devise (GNF / XOF)                          | 422 si devise incohérente ; plafonds propres à chaque pays   |
| 14     | API de cumuls par période                           | Cumul, maximum et reste exacts                               |
| 15     | Simulation                                          | Verdict rendu, cumuls inchangés                              |
| 16     | Réinitialisation des accumulateurs                  | Refus sans motif ou sans confirmation ; remise à zéro tracée |
| 17     | Écart au profil habituel (règle ALERTER)            | Non applicable sous 3 transactions réussies ; 61 000 F au-delà de 300 % de la moyenne : autorisée, score 101, signalée, alerte |
| 18     | Règle APRÈS sur le cumul confirmé (ALERTER)         | Alerte à la confirmation qui porte le confirmé à 240 000 / 200 000 F ; réservation provisoire non comptée |
| 19     | Règle APRÈS de bannissement (2 retraits réussis par heure) | 3e confirmation : numéro et identité inscrits ; opération suivante bloquée |

***Figure 22** : Exécution des scénarios de recette (extrait)*

***Figure 23** : Fin de la recette : tous les scénarios sont conformes*

##### Conclusion partielle

Ces captures donnent un aperçu du module et de ses fonctionnalités, réalisées conformément au cahier des charges et aux modèles du chapitre III. Les dix-neuf scénarios de recette, dont vingt-cinq retraits simultanés, confirment que le module rend un verdict motivé et tient des cumuls exacts.

## Jeu de données initial (seed) — validé

> Données de démonstration (mémoire : « données de démonstration, sans paiement réel »).
> Implémenté dans `prisma/seed.ts` ; rejoué par la recette (`test/recette/`).

### Référentiel

- **Pays** : CI-TOUCH (XOF), GN-TOUCH (GNF).
- **Services** (`regime_Serv` = `MONNAIE_ELECTRONIQUE`, tous actifs) : `MTN_CASHIN` (PAYOUT), `ORANGE_CASHIN` (PAYOUT), `MTN_CASHOUT` (PAYIN), `ORANGE_CASHOUT` (PAYIN), `WAVE_PAIEMENT` (PAYIN, paiement marchand).
- **Partenaires** : `PART_TOTAL` (DISTRIBUTEUR), `PART_B2B_01` (B2B), `PART_GN_01` (DISTRIBUTEUR).
- **Agences** : `AG_TOTAL_01` (scénario 6), `AG_TOTAL_02` (annexes), `AG_TOTAL_03` (scénario 12) → `PART_TOTAL` ; `AG_GN_01` → `PART_GN_01` ; `AG_TOTAL_99` → `PART_TOTAL`, **inactive** (test du 422) ; `AG_TOTAL_04` (scénario 17), `AG_TOTAL_05` (scénario 18), `AG_TOTAL_06` (scénario 19) → `PART_TOTAL`.

### Règles (statut ACTIVE ; moment AVANT, sauf mention APRÈS)

Convention : aucune ligne `VISER` / `ENCADRER` pour une règle = elle vaut pour toutes les agences / tous les partenaires. `CONCERNER` liste toujours les services (RG 6).

| Code | Pays | Famille | Mesure | Période | Cible | Services | Conséq. | seuilSig |
|---|---|---|---|---|---|---|---|---|
| R_CUMUL_JOUR_NUMERO | CI-TOUCH | RÉGLEMENTAIRE | cumMax 500 000, perim TOUS | JOUR | TÉLÉPHONE | tous | BLOQUER | 80 |
| R_PAYOUT_MAX | CI-TOUCH | RÉGLEMENTAIRE | montMax 300 000, perim PAYOUT | JOUR | TÉLÉPHONE | MTN_CASHIN, ORANGE_CASHIN | BLOQUER | 80 |
| R_MARCHAND_MAX | CI-TOUCH | INTERNE | montMax 150 000, perim PAYIN | JOUR | TÉLÉPHONE | WAVE_PAIEMENT | BLOQUER | 80 |
| R_INTERDICTION | CI-TOUCH | RÉGLEMENTAIRE | montMax 2 000 000, perim TOUS | JOUR | TÉLÉPHONE | tous | BANNIR | — |
| R_DELAI_NUMERO | CI-TOUCH | INTERNE | delai 10 s, perim TOUS | JOUR | TÉLÉPHONE | tous | BLOQUER | — |
| R_SERIE_AGENCE | CI-TOUCH | INTERNE | serie 5 montants identiques, perim PAYIN | HEURE | AGENCE | MTN_CASHOUT, ORANGE_CASHOUT | BLOQUER | — |
| R_NB_AGENCE_HEURE | CI-TOUCH | INTERNE | nbMax 5, perim PAYIN, VISER = AG_TOTAL_03 seule | HEURE | AGENCE | MTN_CASHOUT, ORANGE_CASHOUT | BLOQUER | — |
| R_CUMUL_JOUR_NUMERO_GN | GN-TOUCH | RÉGLEMENTAIRE | cumMax 5 000 000 GNF, perim TOUS | JOUR | TÉLÉPHONE | tous | BLOQUER | 80 |
| R_ECART_PROFIL_DEMO | CI-TOUCH | INTERNE | écart : facteur 300 % de la moyenne, fenêtre 30 j, historique minimal 3, perim PAYIN, VISER = AG_TOTAL_04 | — | TÉLÉPHONE | MTN_CASHOUT | ALERTER | — |
| R_CUMUL_CONFIRME_DEMO | CI-TOUCH | INTERNE | **APRÈS** : cumMax 200 000 confirmés, perim PAYIN, VISER = AG_TOTAL_05 | JOUR | TÉLÉPHONE | MTN_CASHOUT, ORANGE_CASHOUT | ALERTER | — |
| R_NB_CONFIRME_DEMO | CI-TOUCH | INTERNE | **APRÈS** : nbMax 2 confirmés, perim PAYIN, VISER = AG_TOTAL_06 | HEURE | TÉLÉPHONE | MTN_CASHOUT, ORANGE_CASHOUT | BANNIR | — |
| R_LISTE_NOIRE_CI / _GN | CI-TOUCH / GN-TOUCH | INTERNE | règle technique (écart assumé « alerte rattachée à une règle au niveau physique »), aucune mesure | — | — | tous | BLOQUER | — |

seuilSig « — » = pas de signalement (`seuilSig_Reg` NULL) ; cible « — » = `cible_Reg` NULL.

### Mise en place des scénarios

Les numéros utilisés sont valides en E.164 (CI : +225 + 10 chiffres ; GN : +224 + 9 chiffres). Horloge simulée, départ 2026-11-30T10:15:00Z.

| N° | Mise en place | Attendu chiffré |
|---|---|---|
| 1 | WAVE_PAIEMENT 15 000 F, `numeroOrigine` seul, sans agence | score = max(10, 3) = 10, non signalée |
| 2 | MTN_CASHOUT 450 000 F sur un numéro neuf | R_CUMUL_JOUR_NUMERO à 90 → autorisée, signalée |
| 3 | même numéro : 450 000 F puis, 15 s plus tard, 60 000 F | 510 000 > 500 000 → bloquée (taux 102) + alerte |
| 4 | MTN_CASHIN 400 000 F | R_PAYOUT_MAX violée (taux 133) → bloquée |
| 5 | MTN_CASHOUT 2 500 000 F avec `identiteDeclaree` | R_INTERDICTION (BANNIR, 125) + R_CUMUL_JOUR (BLOQUER, 500) : deux motifs ; numéro et identité en liste noire (`orig_LN` = AUTOMATIQUE) |
| 6 | 6 retraits MTN_CASHOUT de 10 000 F à AG_TOTAL_01 par 6 numéros distincts | 6e : série 6 > 5 → bloqué |
| 8 | MTN_CASHOUT 50 000 F autorisée, puis confirm ECHOUEE | réservation libérée, cumul à 0 |
| 9 | même numéro, deux transactions à 5 s d'écart | bloquée (R_DELAI_NUMERO) |
| 12 | 25 retraits MTN_CASHOUT simultanés à AG_TOTAL_03, 25 numéros et montants distincts (10 001 à 10 025) | R_NB_AGENCE_HEURE → exactement 5 autorisés, 20 bloqués, zéro 500 |
| 13 | `paysCode` GN-TOUCH + `devise` XOF ; puis transaction GN-TOUCH de 4 000 000 GNF | 422 ; puis autorisée (dépasserait le plafond CI, pas celui de GN) |
| 17 | MTN_CASHOUT à AG_TOTAL_04 : 20 000, 22 000, 18 000 F, chacune confirmée REUSSIE ; simulation de 60 000 F ; évaluation de 61 000 F ; puis 31 jours plus tard | NON_APPLICABLE (historique 0, 1, 2 < 3), score 20 (R_SERIE_AGENCE) ; 60 000 = 300 % × 20 000 : conforme, score 100 ; 61 000 : violée, taux 101, autorisée, signalée, alerte ALERTE ; à 31 jours : NON_APPLICABLE |
| 18 | MTN_CASHOUT à AG_TOTAL_05 : T1 120 000 F confirmée ; T2 70 000 et T3 50 000 évaluées, T3 confirmée ; T2 confirmée ; T4 30 000 expirée puis confirmée ; T5 20 000 ECHOUEE ; réinitialisation du jour puis T6 10 000 confirmée | confirmé 120 000 (60 %), 170 000 (85 %, cumul total 240 000), 240 000 → alerte ALERTE (120 %), 270 000 → alerte (135 %) ; T5 sans règle APRÈS ; T6 mesurée depuis 0 (5 %) |
| 19 | 3 retraits MTN_CASHOUT à AG_TOTAL_06 avec `identiteDeclaree`, confirmés REUSSIE dans l'ordre | 1/2 et 2/2 conformes ; 3/2 → BANNISSEMENT, numéro et identité inscrits (AUTOMATIQUE) ; opération suivante bloquée par R_LISTE_NOIRE_CI (score 100) |
