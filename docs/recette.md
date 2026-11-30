# Recette (mémoire, chap. V §VIII)

> Extrait du mémoire de soutenance (source de vérité). Ne pas modifier sans mettre le mémoire à jour.

### VIII. Recette

Le script de démonstration rejoue seize scénarios qui couvrent les exigences du cahier des charges. Il remet les données transactionnelles à zéro, appelle l’API comme le ferait une plateforme et compare chaque réponse au résultat attendu.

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

***Figure 22** : Exécution des scénarios de recette (extrait)*

***Figure 23** : Fin de la recette : tous les scénarios sont conformes*

##### Conclusion partielle

Ces captures donnent un aperçu du module et de ses fonctionnalités, réalisées conformément au cahier des charges et aux modèles du chapitre III. Les seize scénarios de recette, dont vingt-cinq retraits simultanés, confirment que le module rend un verdict motivé et tient des cumuls exacts.

## Jeu de données initial (seed) — à confirmer

Le mémoire ne publie que trois règles complètes (annexes 2 et 3) :

| Code | Famille | Contrôle | Seuil | Cible |
|---|---|---|---|---|
| R_CUMUL_JOUR_NUMERO | RÉGLEMENTAIRE | cumul par jour, périmètre TOUS | 500 000 F | TÉLÉPHONE |
| R_PAYOUT_MAX | RÉGLEMENTAIRE | montant par transaction, PAYOUT | 300 000 F | TÉLÉPHONE |
| R_DELAI_NUMERO | INTERNE | délai minimal entre deux transactions | 10 s | TÉLÉPHONE |

Les autres règles doivent être choisies pour reproduire exactement les résultats du tableau ci-dessus :
- scénario 1 : score 10 pour 15 000 F (le cumul journalier donnerait 3 : une autre règle doit consommer 10 %) ;
- scénario 5 : règle d'interdiction (conséquence BANNIR) déclenchée par 2 500 000 F ;
- scénario 6 : fractionnement en agence, 6e retrait de 10 000 F bloqué ;
- scénario 12 : 25 retraits simultanés, exactement 5 autorisés ;
- scénario 13 : un second pays en GNF avec ses propres plafonds.