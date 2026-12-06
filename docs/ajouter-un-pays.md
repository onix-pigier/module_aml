# Ajouter un pays

Le module est multi-pays sans modification du code : chaque pays a sa devise et ses propres règles AML, en base (RG 11 à 13 et RG 15). Ajouter un pays, par exemple le Ghana (devise GHS), revient à insérer des lignes dans le référentiel.

## Ce qu'il faut créer

1. **Le pays et sa devise** : code pays = code ISO à 2 lettres suivi de « -TOUCH » (8 caractères, ex. `GH-TOUCH`), seul format accepté par l'API (422 sinon) ; tous les plafonds de ses règles sont exprimés dans cette devise (RG 12). Une transaction de ce pays déclarée dans une autre devise est refusée (422, RG 15).
2. **La règle technique de liste noire** `R_LISTE_NOIRE_<pays>` : obligatoire (écart assumé « alerte rattachée à une règle au niveau physique » : toute alerte porte une règle, y compris l'alerte d'une partie listée). Sans elle, l'API signale au démarrage une erreur qui nomme le pays, et une partie listée de ce pays reçoit une erreur 500 sans verdict, jamais une autorisation. Les autres pays continuent de fonctionner.
3. **Les règles AML du pays**, avec leurs plafonds dans la devise du pays et les services concernés (CONCERNER). Un pays jugé plus risqué reçoit des règles plus strictes : plafonds plus bas, délai plus long, conséquence `BANNIR` plus tôt. La base refuse une règle incohérente (contraintes de `regle_aml`) : règle APRÈS de conséquence `BLOQUER` ou sans période, règle APRÈS qui mesure autre chose que le nombre ou le cumul, règle `BANNIR` ciblant un partenaire, règle d'écart incomplète (RG 17 à 19).

Les services, partenaires et agences sont communs ; la liste noire aussi (un numéro listé est bloqué dans tous les pays).

## Exemple (seuils de démonstration, à remplacer par les seuils validés par la conformité)

```sql
BEGIN;
INSERT INTO pays ("code_Pays", "lib_Pays", "dev_Pays", "stat_Pays") VALUES ('GH-TOUCH', 'Ghana', 'GHS', 'ACTIF');

INSERT INTO regle_aml ("code_Reg", "fam_Reg", "int_Reg", "perim_Reg", "moment_Reg", "conseq_Reg", "stat_Reg", "code_Pays")
VALUES ('R_LISTE_NOIRE_GH', 'INTERNE', 'Partie en liste noire', 'TOUS', 'AVANT', 'BLOQUER', 'ACTIF', 'GH-TOUCH');

INSERT INTO regle_aml ("code_Reg", "fam_Reg", "int_Reg", "perim_Reg", "moment_Reg", "period_Reg", "cumMax_Reg",
  "cible_Reg", "conseq_Reg", "seuilSig_Reg", "stat_Reg", "code_Pays")
VALUES ('R_CUMUL_JOUR_GH', 'REGLEMENTAIRE', 'Un numéro ne doit pas dépasser 10 000 GHS cumulés par jour', 'TOUS', 'AVANT', 'JOUR', 10000,
  'TELEPHONE', 'BLOQUER', 80, 'ACTIF', 'GH-TOUCH');
INSERT INTO concerner ("code_Reg", "code_Serv")
SELECT 'R_CUMUL_JOUR_GH', "code_Serv" FROM service WHERE "stat_Serv" = 'ACTIF';
COMMIT;
```

Puis redémarrer l'API : aucune erreur « Pays actifs sans règle technique de liste noire » ne doit apparaître dans le journal de démarrage. Le pays apparaît dans `GET /aml/v1/pays` et dans l'interface `/admin`.

## Résultat (essai du 30/11/2026)

Le même montant de 1 000 ne pèse pas pareil selon la devise du pays :

| Transaction | Règle | Taux | Verdict |
|---|---|---|---|
| 1 000 XOF, Côte d'Ivoire | 500 000 XOF par jour | 0 % | AUTORISEE |
| 1 000 GHS, Ghana | 10 000 GHS par jour | 10 % | AUTORISEE |
| 1 000 USD, États-Unis | 3 000 USD par jour | 33 % | AUTORISEE |
| + 2 500 USD, même numéro | 3 500 / 3 000 | 116 % | BLOQUEE |

## Limites de la V1

- **Montants entiers** dans l'unité de la devise : les devises à centimes (USD, EUR, GBP, QAR, INR…) ne peuvent pas déclarer 10,50 (400). Voir [evolutions.md](evolutions.md).
- **Une transaction, un pays** (RG 11) : le risque d'un pays de destination n'est pas évalué. Voir [evolutions.md](evolutions.md).
- Le numéro national est lu dans le pays de la transaction ; un numéro étranger se déclare au format international (`+1…`, `+233…`).
