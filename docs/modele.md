# Modèle de données (mémoire, chap. III)

> Extrait du mémoire de soutenance (source de vérité). Ne pas modifier sans mettre le mémoire à jour.

### IV. Le modèle conceptuel des données (MCD)

Le MCD représente les entités et leurs relations sans tenir compte des contraintes techniques.

#### 1- Domaine d’étude

Contrôle AML des transactions : évaluation de chaque transaction avant son exécution, mise à jour des cumuls après son exécution, gestion des alertes et de la liste noire, réinitialisation encadrée des accumulateurs. Les règles s’appliquent par pays : leurs seuils sont exprimés dans la devise du pays (une transaction en francs CFA n’a pas la même valeur qu’une transaction en francs guinéens), et les cumuls ne mélangent jamais deux devises.

#### 2- Entités

L’analyse du domaine fait apparaître les neuf entités suivantes :

- Pays

- Service

- Partenaire réseau

- Agence

- Transaction

- Règle AML

- Accumulation

- Alerte

- Liste noire

Ces entités sont reliées par quatorze associations :

- **huit dépendances fonctionnelles (x,1)** : RELEVER (Transaction → Service), BENEFICIER (Transaction → Partenaire réseau), DEROULER (Transaction → Pays), APPLIQUER (Règle AML → Pays), RATTACHER (Accumulation → Pays), RAPPORTER (Alerte → Liste noire), APPARTENIR (Agence → Partenaire réseau), CIBLER (Liste noire → Agence) ;

- **six associations composites (n,n)** : IMPLIQUER (Transaction, Agence), ALIMENTER (Transaction, Accumulation), EVALUER (Transaction, Règle AML), CONCERNER (Règle AML, Service), ENCADRER (Règle AML, Partenaire réseau), VISER (Règle AML, Agence).

Le MCD ne relie pas : Service et Liste noire (la liste noire est globale, elle vaut pour tous les services), Règle AML et Alerte, Règle AML et Accumulation, Alerte et Transaction.

#### 3- Règles de gestion

Une règle de gestion est une contrainte applicable à une action, une activité ou un processus au sein de l’entreprise. Elle peut découler de l’environnement externe ou être définie par l’entreprise elle-même. Ces règles peuvent s’appliquer aux sous-systèmes opérationnels, de pilotage ou d’information. Après analyse, nous avons identifié les règles de gestion suivantes :

**RG 1 :** Une transaction relève d’un seul service (RELEVER)

**RG 2 :** Une transaction bénéficie à zéro ou un seul partenaire réseau (BENEFICIER)

**RG 3 :** Une transaction implique zéro, une ou deux agences : au plus une d’origine et une de destination (IMPLIQUER)

**RG 4 :** Une transaction alimente zéro ou plusieurs compteurs d’accumulation (ALIMENTER)

**RG 5 :** Une transaction est évaluée par zéro ou plusieurs règles AML (EVALUER)

**RG 6 :** Une règle AML concerne un ou plusieurs services (CONCERNER)

**RG 7 :** Une règle AML encadre zéro ou plusieurs partenaires réseau (ENCADRER)

**RG 8 :** Une règle AML vise zéro ou plusieurs agences (VISER)

**RG 9 :** Une alerte se rapporte à zéro ou une seule inscription en liste noire (RAPPORTER)

**RG 10 :** Une agence appartient à un seul partenaire réseau (APPARTENIR)

**RG 11 :** Une transaction se déroule dans un seul pays (DEROULER)

**RG 12 :** Une règle AML s’applique dans un seul pays, dont la devise exprime ses seuils (APPLIQUER)

**RG 13 :** Un compteur d’accumulation est rattaché à un seul pays (RATTACHER)

**RG 14 :** Une inscription en liste noire cible zéro ou une seule agence (CIBLER)

**RG 15 :** Une transaction est déclarée dans la devise de son pays ; sinon elle est refusée sans être enregistrée

**RG 16 :** Le périmètre de cumul d’une règle AML est compatible avec le type des services qu’elle concerne (TOUS si elle concerne des services PAYIN et PAYOUT)

**RG 17 :** Le verdict d’une transaction est BLOQUÉE dès qu’une de ses parties est inscrite en liste noire ou qu’une évaluation réalisée avant son exécution, pour une règle de conséquence BLOQUER ou BANNIR, est violée ; son score vaut alors au moins 100. Une règle de conséquence ALERTER violée produit une alerte sans bloquer la transaction, qui est signalée si elle est autorisée. Le score est le taux de consommation le plus élevé parmi les évaluations réalisées avant l’exécution, règles ALERTER comprises ; il peut dépasser 100 pour une transaction autorisée.

**RG 18 :** Une règle AML contrôlée APRÈS l’exécution porte sur une période et ne mesure que le nombre ou le cumul maximal de transactions ; elle s’applique à la confirmation d’une transaction réussie, sur la part confirmée des cumuls, et ne peut qu’alerter ou bannir : bannir inscrit en liste noire le numéro ou l’agence ciblés et, si elle est déclarée, l’identité de la partie, pour leurs transactions suivantes, sans revenir sur la transaction déjà exécutée. Une règle de conséquence BANNIR ne cible jamais un partenaire réseau, qui ne peut pas être inscrit en liste noire.

**RG 19 :** Une règle d’écart est contrôlée avant l’exécution et cible un numéro de téléphone : elle est violée si le montant de la transaction dépasse le montant moyen des transactions réussies de ce numéro, en origine ou en destination, dans le même pays et le même périmètre, sur sa fenêtre, multiplié par son facteur ; la fenêtre est mesurée à l’heure du module, et l’évaluation est NON APPLICABLE tant que le numéro compte moins de transactions réussies que l’historique minimal.

#### 4- Le dictionnaire des données

Un dictionnaire des données est une collection de métadonnées ou de références nécessaires à la conception d’une base de données. Le tableau suivant en donne le détail, entité par entité, puis pour les associations porteuses de propriétés.

***Tableau 13** : Dictionnaire des données*

| **Code**                     | **Signification**                                         | **Type** | **Longueur** | **Nature** | **Observation**  |
|------------------------------|-----------------------------------------------------------|----------|--------------|------------|------------------|
| **Entité Pays**              |                                                           |          |              |            |                  |
| **<u>code_Pays</u>**         | Code du pays (ISO 3166-1 + « -TOUCH », ex. CI-TOUCH)      | A        | 8            | E/SIG      | ID               |
| lib_Pays                     | Libellé du pays                                           | A        | 50           | E/SIG      |                  |
| dev_Pays                     | Devise du pays (ISO 4217)                                 | A        | 3            | E/SIG      |                  |
| stat_Pays                    | Statut du pays                                            | A        | 10           | E/SIT      |                  |
| **Entité Service**           |                                                           |          |              |            |                  |
| **<u>code_Serv</u>**         | Code du service                                           | AN       | 15           | E/SIG      | ID               |
| lib_Serv                     | Libellé du service                                        | A        | 50           | E/SIG      |                  |
| type_Serv                    | Type de service (PAYIN / PAYOUT)                          | A        | 6            | E/SIG      |                  |
| regime_Serv                  | Régime réglementaire du service                           | A        | 50           | E/SIG      |                  |
| stat_Serv                    | Statut du service                                         | A        | 10           | E/SIT      |                  |
| **Entité Partenaire réseau** |                                                           |          |              |            |                  |
| **<u>code_Part</u>**         | Code du partenaire réseau                                 | AN       | 15           | E/SIG      | ID               |
| type_Part                    | Type de partenaire (DISTRIBUTEUR / B2B)                   | A        | 12           | E/SIG      |                  |
| rais_Part                    | Raison sociale du partenaire                              | AN       | 50           | E/SIG      |                  |
| stat_Part                    | Statut du partenaire                                      | A        | 10           | E/SIT      |                  |
| **Entité Agence**            |                                                           |          |              |            |                  |
| **<u>code_Ag</u>**           | Code de l’agence                                          | AN       | 15           | E/SIG      | ID               |
| lib_Ag                       | Libellé de l’agence                                       | AN       | 50           | E/SIG      |                  |
| stat_Ag                      | Statut de l’agence                                        | A        | 10           | E/SIT      |                  |
| **Entité Transaction**       |                                                           |          |              |            |                  |
| **<u>ref_Trans</u>**         | Référence de la transaction                               | AN       | 30           | E/SIG      | ID               |
| nat_Trans                    | Nature de l’opération                                     | A        | 20           | E/SIG      |                  |
| mont_Trans                   | Montant de la transaction                                 | N        | 15           | E/MVT      |                  |
| dateH_Trans                  | Date et heure de la transaction                           | AN       | 16           | E/MVT      | JJ/MM/AAAA hh:mm |
| numOrig_Trans                | Numéro de téléphone d’origine                             | AN       | 15           | E/MVT      |                  |
| numDest_Trans                | Numéro de téléphone de destination                        | AN       | 15           | E/MVT      |                  |
| ident_Trans                  | Identité déclarée (facultative)                           | AN       | 100          | E/SIG      |                  |
| statOp_Trans                 | Statut opérationnel de la transaction                     | A        | 10           | E/SIT      |                  |
| verdict_Trans                | Verdict AML (AUTORISÉE / BLOQUÉE), déduit des évaluations | A        | 9            | CA         |                  |
| score_Trans                  | Score de risque (sans borne haute)                        | N        | 5            | CA         |                  |
| **Entité Règle AML**         |                                                           |          |              |            |                  |
| **<u>code_Reg</u>**          | Code de la règle                                          | AN       | 30           | E/SIG      | ID               |
| fam_Reg                      | Famille (RÉGLEMENTAIRE / INTERNE)                         | A        | 13           | E/SIG      |                  |
| int_Reg                      | Intitulé de la règle                                      | AN       | 150          | E/SIG      |                  |
| perim_Reg                    | Périmètre de cumul (PAYIN / PAYOUT / TOUS)                | A        | 6            | E/SIG      |                  |
| moment_Reg                   | Moment du contrôle (AVANT / APRÈS)                        | A        | 5            | E/SIG      |                  |
| period_Reg                   | Période (HEURE / JOUR / SEMAINE / MOIS)                   | A        | 7            | E/SIG      |                  |
| nbMax_Reg                    | Nombre maximal de transactions                            | N        | 6            | E/SIG      |                  |
| cumMax_Reg                   | Montant cumulé maximal                                    | N        | 15           | E/SIG      |                  |
| montMax_Reg                  | Montant maximal par transaction                           | N        | 15           | E/SIG      |                  |
| serie_Reg                    | Série maximale de montants identiques                     | N        | 4            | E/SIG      |                  |
| delai_Reg                    | Délai minimal entre deux transactions (s)                 | N        | 6            | E/SIG      |                  |
| cible_Reg                    | Cible comptée (TÉLÉPHONE / AGENCE / PARTENAIRE)           | A        | 10           | E/SIG      |                  |
| conseq_Reg                   | Conséquence (ALERTER / BLOQUER / BANNIR)                  | A        | 7            | E/SIG      |                  |
| seuilSig_Reg                 | Seuil de signalement du score                             | N        | 3            | E/SIG      |                  |
| stat_Reg                     | Statut de la règle                                        | A        | 10           | E/SIT      |                  |
| facteur_Reg                  | Facteur d’écart toléré, en pourcentage de la moyenne (300 = × 3) | N | 4         | E/SIG      |                  |
| fenetre_Reg                  | Fenêtre du profil habituel (jours)                        | N        | 3            | E/SIG      |                  |
| histMin_Reg                  | Historique minimal du profil (transactions réussies)      | N        | 4            | E/SIG      |                  |
| **Entité Accumulation**      |                                                           |          |              |            |                  |
| **<u>num_Acc</u>**           | Numéro du compteur                                        | AN       | 30           | E/SIG      | ID               |
| typeCib_Acc                  | Type de cible                                             | A        | 10           | E/SIG      |                  |
| valCib_Acc                   | Valeur de la cible                                        | AN       | 15           | E/SIG      |                  |
| perim_Acc                    | Périmètre (PAYIN / PAYOUT / TOUS)                         | A        | 6            | E/SIG      |                  |
| period_Acc                   | Période (HEURE / JOUR / SEMAINE / MOIS)                   | A        | 7            | E/SIG      |                  |
| tranche_Acc                  | Tranche de la période                                     | AN       | 10           | E/SIG      | selon la période |
| nbTrans_Acc                  | Nombre de transactions                                    | N        | 6            | E/SIT      |                  |
| cumul_Acc                    | Montant cumulé                                            | N        | 15           | E/SIT      |                  |
| solde_Acc                    | Solde (PAYIN − PAYOUT)                                    | N        | 15           | E/SIT      |                  |
| serie_Acc                    | Série de montants                                         | AN       | 255          | E/SIT      |                  |
| dateReinit_Acc               | Date de la dernière réinitialisation                      | AN       | 16           | E/MVT      | JJ/MM/AAAA hh:mm |
| auteurReinit_Acc             | Auteur de la réinitialisation                             | AN       | 50           | E/SIT      |                  |
| motifReinit_Acc              | Motif de la réinitialisation                              | AN       | 255          | E/SIT      |                  |
| **Entité Alerte**            |                                                           |          |              |            |                  |
| **<u>num_Al</u>**            | Numéro de l’alerte                                        | AN       | 30           | E/SIG      | ID               |
| dateH_Al                     | Date et heure de l’alerte                                 | AN       | 16           | E/MVT      | JJ/MM/AAAA hh:mm |
| conseq_Al                    | Conséquence de l’alerte (ALERTE / BLOCAGE / BANNISSEMENT) | A        | 12           | E/SIG      | figée à la date  |
| motif_Al                     | Motif de l’alerte                                         | AN       | 255          | E/SIG      |                  |
| statTrait_Al                 | Statut de traitement                                      | A        | 10           | E/SIT      |                  |
| **Entité Liste noire**       |                                                           |          |              |            |                  |
| **<u>num_LN</u>**            | Numéro d’inscription                                      | AN       | 30           | E/SIG      | ID               |
| typeCib_LN                   | Type de cible (TÉLÉPHONE / IDENTITÉ / AGENCE)             | A        | 10           | E/SIG      |                  |
| tel_LN                       | Téléphone inscrit                                         | AN       | 15           | E/SIG      |                  |
| nom_LN                       | Nom                                                       | A        | 50           | E/SIG      |                  |
| pren_LN                      | Prénoms                                                   | A        | 50           | E/SIG      |                  |
| dateLieuN_LN                 | Date et lieu de naissance                                 | AN       | 60           | E/SIG      | JJ/MM/AAAA       |
| numPiece_LN                  | Numéro de pièce d’identité                                | AN       | 20           | E/SIG      |                  |
| cause_LN                     | Cause de l’inscription                                    | AN       | 100          | E/SIG      |                  |
| desc_LN                      | Description                                               | AN       | 255          | E/SIG      |                  |
| orig_LN                      | Origine (MANUELLE / AUTOMATIQUE)                          | A        | 11           | E/SIG      |                  |
| dateIns_LN                   | Date d’inscription                                        | AN       | 10           | E/SIG      | JJ/MM/AAAA       |
| stat_LN                      | Statut de l’inscription                                   | A        | 14           | E/SIT      |                  |
| valLev_LN                    | Validation de la levée                                    | AN       | 50           | E/SIT      |                  |
| **Association Impliquer**    |                                                           |          |              |            |                  |
| role_Imp                     | Rôle de l’agence (ORIGINE / DESTINATION)                  | A        | 11           | E/SIG      |                  |
| **Association Alimenter**    |                                                           |          |              |            |                  |
| etat_Res                     | État de la réservation (PROVISOIRE / CONFIRMÉE / LIBÉRÉE) | A        | 10           | E/SIT      |                  |
| **Association Évaluer**      |                                                           |          |              |            |                  |
| valMes_Eval                  | Valeur mesurée par le contrôle                            | N        | 15           | CA         |                  |
| seuil_Eval                   | Seuil appliqué                                            | N        | 15           | E/SIG      | figé à la date   |
| taux_Eval                    | Taux de consommation du seuil (%)                         | N        | 5            | CA         |                  |
| result_Eval                  | Résultat de l’évaluation (CONFORME / VIOLÉE / NON APPLICABLE) | A    | 14           | CA         |                  |

**<u>Légende</u>**

|                                                     |                      |                             |
|-----------------------------------------------------|----------------------|-----------------------------|
| A = Alphabétique                                    | N = Numérique        | AN = Alphanumérique         |
| E = Élémentaire                                     | CA = Calculée        | ID = Identifiant (souligné) |
| SIG = Signalétique                                  | SIT = Situationnelle | MVT = Mouvement             |
| JJ/MM/AAAA hh:mm = jour, mois, année, heure, minute |                      |                             |

**Conséquence d’une règle :** la valeur technique `BANNIR` de `conseq_Reg` correspond à la conséquence « interdiction » du mémoire : avant l’exécution, la transaction est bloquée et la cible inscrite automatiquement en liste noire ; après l’exécution (règle APRÈS, RG 18), la cible est inscrite pour ses transactions suivantes, sans revenir sur la transaction exécutée. `BLOQUER` correspond au blocage seul ; `ALERTER` produit une alerte sans bloquer (RG 17). L’alerte correspondante porte `conseq_Al` = `BANNISSEMENT`, `BLOCAGE` ou `ALERTE`. Les noms des énumérations ne sont pas modifiés.

#### 5- Graphe de dépendances fonctionnelles (GDF)

***Figure 4** : Graphe de dépendances fonctionnelles*

**Lecture :** pour une association de cardinalité (x,1), le fils est placé en haut et la flèche pointe vers le père, placé en bas ; les pointillés marquent une dépendance partielle (0,1). Pour une association (n,n), les deux identifiants convergent vers une forme composite placée en bas, qui porte les propriétés de l’association.

#### 6- Schéma du MCD

***Figure 5** : Modèle conceptuel des données (MCD)*

### V. Le modèle logique des données (MLD)

Le MLD est la transformation du MCD en un modèle exploitable par un SGBD relationnel, avec toutes les règles de gestion formalisées.

#### 1- Règles de passage du MCD au MLD

- **Chaque entité** est transformée en **table**.

- **Les propriétés** de l’entité deviennent les **attributs** de la table.

- **L’identifiant** de l’entité devient la **clé primaire** de la table.

- **Dans une relation un à plusieurs** (cardinalité maximale 1 d’un côté), la table « père » transmet sa **clé primaire** à la table « fils », où elle devient une **clé étrangère**.

- **Dans une relation plusieurs à plusieurs**, la concaténation des clés primaires des deux tables donne naissance à une **nouvelle table**, qui reçoit aussi les propriétés de l’association.

#### 2- Le modèle logique des données

**PAYS** (<u>code_Pays</u>, lib_Pays, dev_Pays, stat_Pays)

**SERVICE** (<u>code_Serv</u>, lib_Serv, type_Serv, regime_Serv, stat_Serv)

**PARTENAIRE_RESEAU** (<u>code_Part</u>, type_Part, rais_Part, stat_Part)

**AGENCE** (<u>code_Ag</u>, lib_Ag, stat_Ag, \#code_Part)

**TRANSACTION** (<u>ref_Trans</u>, nat_Trans, mont_Trans, dateH_Trans, numOrig_Trans, numDest_Trans, ident_Trans, statOp_Trans, verdict_Trans, score_Trans, cleIdem_Trans, empreinte_Trans, dateEval_Trans, reponse_Trans, \#code_Serv, \#code_Part, \#code_Pays)

**REGLE_AML** (<u>code_Reg</u>, fam_Reg, int_Reg, perim_Reg, moment_Reg, period_Reg, nbMax_Reg, cumMax_Reg, montMax_Reg, serie_Reg, delai_Reg, cible_Reg, conseq_Reg, seuilSig_Reg, stat_Reg, facteur_Reg, fenetre_Reg, histMin_Reg, \#code_Pays)

**ACCUMULATION** (<u>num_Acc</u>, typeCib_Acc, valCib_Acc, perim_Acc, period_Acc, tranche_Acc, nbTrans_Acc, cumul_Acc, solde_Acc, serie_Acc, dateReinit_Acc, auteurReinit_Acc, motifReinit_Acc, \#code_Pays)

**ALERTE** (<u>num_Al</u>, dateH_Al, conseq_Al, motif_Al, statTrait_Al, \#num_LN)

**LISTE_NOIRE** (<u>num_LN</u>, typeCib_LN, tel_LN, nom_LN, pren_LN, dateLieuN_LN, numPiece_LN, cause_LN, desc_LN, orig_LN, dateIns_LN, stat_LN, valLev_LN, dateLev_LN, \#code_Ag)

**IMPLIQUER** (<u>\#ref_Trans</u>, <u>\#code_Ag</u>, role_Imp)

**ALIMENTER** (<u>\#ref_Trans</u>, <u>\#num_Acc</u>, etat_Res)

**EVALUER** (<u>\#ref_Trans</u>, <u>\#code_Reg</u>, valMes_Eval, seuil_Eval, taux_Eval, result_Eval)

**CONCERNER** (<u>\#code_Reg</u>, <u>\#code_Serv</u>)

**ENCADRER** (<u>\#code_Reg</u>, <u>\#code_Part</u>)

**VISER** (<u>\#code_Reg</u>, <u>\#code_Ag</u>)

**Légende :** clé primaire soulignée ; **\#** = clé étrangère.

Le passage au niveau logique ajoute cinq attributs techniques, absents du MCD qui reste au niveau métier : la clé d’idempotence et l’empreinte de la demande (cleIdem_Trans, empreinte_Trans), qui permettent de rejouer une même demande sans la compter deux fois ; la date d’évaluation par le module (dateEval_Trans), seule heure de référence des fenêtres de calcul ; la réponse rendue à la plateforme (reponse_Trans), conservée pour un rejeu identique ; la date de levée d’une inscription en liste noire (dateLev_LN).

Écart assumé : la base réelle conserve ref_Trans et code_Reg dans ALERTE pour la traçabilité (60 octets par alerte, soit 30 000 000 octets, 0,03 Go) ; le MPD du mémoire, dérivé du MLD, ne les compte pas.

### IX. Le modèle physique des données (MPD)

Le MPD décrit l’implantation des tables sur le support de stockage : pour chaque table, la taille d’un enregistrement (somme des longueurs de ses attributs), le nombre d’enregistrements prévu et le volume qui en résulte.

Les volumes reposent sur les hypothèses suivantes : environ 10 millions de transactions sur cinq ans ; une transaction autorisée alimente en moyenne 12 compteurs (8 pour une seule cible, 16 pour un numéro et une agence, valeurs mesurées pendant la recette), d’où 120 millions de lignes ALIMENTER ; la réponse rendue occupe en moyenne 2 400 octets (mesure de la recette) ; une transaction implique en moyenne 1,5 agence (15 millions de lignes IMPLIQUER), est évaluée par 6 règles (60 millions de lignes EVALUER) et produit une alerte sur vingt (500 000 alertes) ; la table ACCUMULATION ne conserve que les tranches des trois derniers mois, les tranches plus anciennes étant purgées, car aucune règle ne porte sur une période plus longue que le mois.

Les volumes sont convertis avec 1 Ko = 1 024 octets, 1 Mo = 1 024 Ko et 1 Go = 1 024 Mo ; ils n’incluent ni les index ni l’espace propre au SGBD.

***Tableau 17** : Table PAYS*

<table>
<colgroup>
<col style="width: 22%" />
<col style="width: 48%" />
<col style="width: 12%" />
<col style="width: 17%" />
</colgroup>
<tbody>
<tr class="odd">
<td colspan="2"><p>Nom de la table : PAYS</p>
<p>Clé primaire : code_Pays</p>
<p>Clé(s) étrangère(s) : Aucune</p>
<p>Support : disque dur</p>
<p>Accès : séquentiel indexé</p></td>
<td colspan="2"><p>Taille : 71 octets</p>
<p>Nombre d’enregistrements : 20</p>
<p>Volume : 1 420 octets</p>
<p>soit 1,39 Ko</p></td>
</tr>
<tr class="even">
<td><strong>CODE</strong></td>
<td><strong>DÉSIGNATION</strong></td>
<td><strong>TYPE</strong></td>
<td><strong>LONGUEUR</strong></td>
</tr>
<tr class="odd">
<td>code_Pays</td>
<td>Code du pays (code ISO 3166-1 à 2 lettres + « -TOUCH », ex. CI-TOUCH)</td>
<td>A</td>
<td>8</td>
</tr>
<tr class="even">
<td>lib_Pays</td>
<td>Libellé du pays</td>
<td>A</td>
<td>50</td>
</tr>
<tr class="odd">
<td>dev_Pays</td>
<td>Devise du pays (ISO 4217)</td>
<td>A</td>
<td>3</td>
</tr>
<tr class="even">
<td>stat_Pays</td>
<td>Statut du pays</td>
<td>A</td>
<td>10</td>
</tr>
</tbody>
</table>

***Tableau 18** : Table SERVICE*

<table>
<colgroup>
<col style="width: 22%" />
<col style="width: 48%" />
<col style="width: 12%" />
<col style="width: 17%" />
</colgroup>
<tbody>
<tr class="odd">
<td colspan="2"><p>Nom de la table : SERVICE</p>
<p>Clé primaire : code_Serv</p>
<p>Clé(s) étrangère(s) : Aucune</p>
<p>Support : disque dur</p>
<p>Accès : séquentiel indexé</p></td>
<td colspan="2"><p>Taille : 131 octets</p>
<p>Nombre d’enregistrements : 50</p>
<p>Volume : 6 550 octets</p>
<p>soit 6,40 Ko</p></td>
</tr>
<tr class="even">
<td><strong>CODE</strong></td>
<td><strong>DÉSIGNATION</strong></td>
<td><strong>TYPE</strong></td>
<td><strong>LONGUEUR</strong></td>
</tr>
<tr class="odd">
<td>code_Serv</td>
<td>Code du service</td>
<td>AN</td>
<td>15</td>
</tr>
<tr class="even">
<td>lib_Serv</td>
<td>Libellé du service</td>
<td>A</td>
<td>50</td>
</tr>
<tr class="odd">
<td>type_Serv</td>
<td>Type de service (PAYIN / PAYOUT)</td>
<td>A</td>
<td>6</td>
</tr>
<tr class="even">
<td>regime_Serv</td>
<td>Régime réglementaire du service</td>
<td>A</td>
<td>50</td>
</tr>
<tr class="odd">
<td>stat_Serv</td>
<td>Statut du service</td>
<td>A</td>
<td>10</td>
</tr>
</tbody>
</table>

***Tableau 19** : Table PARTENAIRE_RESEAU*

<table>
<colgroup>
<col style="width: 22%" />
<col style="width: 48%" />
<col style="width: 12%" />
<col style="width: 17%" />
</colgroup>
<tbody>
<tr class="odd">
<td colspan="2"><p>Nom de la table : PARTENAIRE_RESEAU</p>
<p>Clé primaire : code_Part</p>
<p>Clé(s) étrangère(s) : Aucune</p>
<p>Support : disque dur</p>
<p>Accès : séquentiel indexé</p></td>
<td colspan="2"><p>Taille : 87 octets</p>
<p>Nombre d’enregistrements : 200</p>
<p>Volume : 17 400 octets</p>
<p>soit 16,99 Ko</p></td>
</tr>
<tr class="even">
<td><strong>CODE</strong></td>
<td><strong>DÉSIGNATION</strong></td>
<td><strong>TYPE</strong></td>
<td><strong>LONGUEUR</strong></td>
</tr>
<tr class="odd">
<td>code_Part</td>
<td>Code du partenaire réseau</td>
<td>AN</td>
<td>15</td>
</tr>
<tr class="even">
<td>type_Part</td>
<td>Type de partenaire (DISTRIBUTEUR / B2B)</td>
<td>A</td>
<td>12</td>
</tr>
<tr class="odd">
<td>rais_Part</td>
<td>Raison sociale du partenaire</td>
<td>AN</td>
<td>50</td>
</tr>
<tr class="even">
<td>stat_Part</td>
<td>Statut du partenaire</td>
<td>A</td>
<td>10</td>
</tr>
</tbody>
</table>

***Tableau 20** : Table AGENCE*

<table>
<colgroup>
<col style="width: 22%" />
<col style="width: 48%" />
<col style="width: 12%" />
<col style="width: 17%" />
</colgroup>
<tbody>
<tr class="odd">
<td colspan="2"><p>Nom de la table : AGENCE</p>
<p>Clé primaire : code_Ag</p>
<p>Clé(s) étrangère(s) : code_Part</p>
<p>Support : disque dur</p>
<p>Accès : séquentiel indexé</p></td>
<td colspan="2"><p>Taille : 90 octets</p>
<p>Nombre d’enregistrements : 10 000</p>
<p>Volume : 900 000 octets</p>
<p>soit 878,91 Ko</p></td>
</tr>
<tr class="even">
<td><strong>CODE</strong></td>
<td><strong>DÉSIGNATION</strong></td>
<td><strong>TYPE</strong></td>
<td><strong>LONGUEUR</strong></td>
</tr>
<tr class="odd">
<td>code_Ag</td>
<td>Code de l’agence</td>
<td>AN</td>
<td>15</td>
</tr>
<tr class="even">
<td>lib_Ag</td>
<td>Libellé de l’agence</td>
<td>AN</td>
<td>50</td>
</tr>
<tr class="odd">
<td>stat_Ag</td>
<td>Statut de l’agence</td>
<td>A</td>
<td>10</td>
</tr>
<tr class="even">
<td>code_Part</td>
<td>Code du partenaire réseau</td>
<td>AN</td>
<td>15</td>
</tr>
</tbody>
</table>

***Tableau 21** : Table TRANSACTION*

<table>
<colgroup>
<col style="width: 22%" />
<col style="width: 48%" />
<col style="width: 12%" />
<col style="width: 17%" />
</colgroup>
<tbody>
<tr class="odd">
<td colspan="2"><p>Nom de la table : TRANSACTION</p>
<p>Clé primaire : ref_Trans</p>
<p>Clé(s) étrangère(s) : code_Serv, code_Part, code_Pays</p>
<p>Support : disque dur</p>
<p>Accès : séquentiel indexé</p></td>
<td colspan="2"><p>Taille : 2 817 octets</p>
<p>Nombre d’enregistrements : 10 000 000</p>
<p>Volume : 28 170 000 000 octets</p>
<p>soit 26,24 Go</p></td>
</tr>
<tr class="even">
<td><strong>CODE</strong></td>
<td><strong>DÉSIGNATION</strong></td>
<td><strong>TYPE</strong></td>
<td><strong>LONGUEUR</strong></td>
</tr>
<tr class="odd">
<td>ref_Trans</td>
<td>Référence de la transaction</td>
<td>AN</td>
<td>30</td>
</tr>
<tr class="even">
<td>nat_Trans</td>
<td>Nature de l’opération</td>
<td>A</td>
<td>20</td>
</tr>
<tr class="odd">
<td>mont_Trans</td>
<td>Montant de la transaction</td>
<td>N</td>
<td>15</td>
</tr>
<tr class="even">
<td>dateH_Trans</td>
<td>Date et heure de la transaction</td>
<td>AN</td>
<td>16</td>
</tr>
<tr class="odd">
<td>numOrig_Trans</td>
<td>Numéro de téléphone d’origine</td>
<td>AN</td>
<td>15</td>
</tr>
<tr class="even">
<td>numDest_Trans</td>
<td>Numéro de téléphone de destination</td>
<td>AN</td>
<td>15</td>
</tr>
<tr class="odd">
<td>ident_Trans</td>
<td>Identité déclarée (facultative)</td>
<td>AN</td>
<td>100</td>
</tr>
<tr class="even">
<td>statOp_Trans</td>
<td>Statut opérationnel de la transaction</td>
<td>A</td>
<td>10</td>
</tr>
<tr class="odd">
<td>verdict_Trans</td>
<td>Verdict AML (AUTORISÉE / BLOQUÉE), déduit des évaluations</td>
<td>A</td>
<td>9</td>
</tr>
<tr class="even">
<td>score_Trans</td>
<td>Score de risque (sans borne haute)</td>
<td>N</td>
<td>5</td>
</tr>
<tr class="odd">
<td>cleIdem_Trans</td>
<td>Clé d’idempotence fournie par la plateforme</td>
<td>AN</td>
<td>64</td>
</tr>
<tr class="even">
<td>empreinte_Trans</td>
<td>Empreinte de la demande (SHA-256)</td>
<td>AN</td>
<td>64</td>
</tr>
<tr class="odd">
<td>dateEval_Trans</td>
<td>Date et heure d’évaluation par le module</td>
<td>AN</td>
<td>16</td>
</tr>
<tr class="even">
<td>reponse_Trans</td>
<td>Réponse rendue à la plateforme (JSON)</td>
<td>AN</td>
<td>2400</td>
</tr>
<tr class="odd">
<td>code_Serv</td>
<td>Code du service</td>
<td>AN</td>
<td>15</td>
</tr>
<tr class="even">
<td>code_Part</td>
<td>Code du partenaire réseau</td>
<td>AN</td>
<td>15</td>
</tr>
<tr class="odd">
<td>code_Pays</td>
<td>Code du pays (code ISO 3166-1 à 2 lettres + « -TOUCH », ex. CI-TOUCH)</td>
<td>A</td>
<td>8</td>
</tr>
</tbody>
</table>

***Tableau 22** : Table REGLE_AML*

<table>
<colgroup>
<col style="width: 22%" />
<col style="width: 48%" />
<col style="width: 12%" />
<col style="width: 17%" />
</colgroup>
<tbody>
<tr class="odd">
<td colspan="2"><p>Nom de la table : REGLE_AML</p>
<p>Clé primaire : code_Reg</p>
<p>Clé(s) étrangère(s) : code_Pays</p>
<p>Support : disque dur</p>
<p>Accès : séquentiel indexé</p></td>
<td colspan="2"><p>Taille : 306 octets</p>
<p>Nombre d’enregistrements : 300</p>
<p>Volume : 91 800 octets</p>
<p>soit 89,65 Ko</p></td>
</tr>
<tr class="even">
<td><strong>CODE</strong></td>
<td><strong>DÉSIGNATION</strong></td>
<td><strong>TYPE</strong></td>
<td><strong>LONGUEUR</strong></td>
</tr>
<tr class="odd">
<td>code_Reg</td>
<td>Code de la règle</td>
<td>AN</td>
<td>30</td>
</tr>
<tr class="even">
<td>fam_Reg</td>
<td>Famille (RÉGLEMENTAIRE / INTERNE)</td>
<td>A</td>
<td>13</td>
</tr>
<tr class="odd">
<td>int_Reg</td>
<td>Intitulé de la règle</td>
<td>AN</td>
<td>150</td>
</tr>
<tr class="even">
<td>perim_Reg</td>
<td>Périmètre de cumul (PAYIN / PAYOUT / TOUS)</td>
<td>A</td>
<td>6</td>
</tr>
<tr class="odd">
<td>moment_Reg</td>
<td>Moment du contrôle (AVANT / APRÈS)</td>
<td>A</td>
<td>5</td>
</tr>
<tr class="even">
<td>period_Reg</td>
<td>Période (HEURE / JOUR / SEMAINE / MOIS)</td>
<td>A</td>
<td>7</td>
</tr>
<tr class="odd">
<td>nbMax_Reg</td>
<td>Nombre maximal de transactions</td>
<td>N</td>
<td>6</td>
</tr>
<tr class="even">
<td>cumMax_Reg</td>
<td>Montant cumulé maximal</td>
<td>N</td>
<td>15</td>
</tr>
<tr class="odd">
<td>montMax_Reg</td>
<td>Montant maximal par transaction</td>
<td>N</td>
<td>15</td>
</tr>
<tr class="even">
<td>serie_Reg</td>
<td>Série maximale de montants identiques</td>
<td>N</td>
<td>4</td>
</tr>
<tr class="odd">
<td>delai_Reg</td>
<td>Délai minimal entre deux transactions (s)</td>
<td>N</td>
<td>6</td>
</tr>
<tr class="even">
<td>cible_Reg</td>
<td>Cible comptée (TÉLÉPHONE / AGENCE / PARTENAIRE)</td>
<td>A</td>
<td>10</td>
</tr>
<tr class="odd">
<td>conseq_Reg</td>
<td>Conséquence (ALERTER / BLOQUER / BANNIR)</td>
<td>A</td>
<td>7</td>
</tr>
<tr class="even">
<td>seuilSig_Reg</td>
<td>Seuil de signalement du score</td>
<td>N</td>
<td>3</td>
</tr>
<tr class="odd">
<td>stat_Reg</td>
<td>Statut de la règle</td>
<td>A</td>
<td>10</td>
</tr>
<tr class="even">
<td>facteur_Reg</td>
<td>Facteur d’écart toléré, en pourcentage de la moyenne (300 = × 3)</td>
<td>N</td>
<td>4</td>
</tr>
<tr class="odd">
<td>fenetre_Reg</td>
<td>Fenêtre du profil habituel (jours)</td>
<td>N</td>
<td>3</td>
</tr>
<tr class="even">
<td>histMin_Reg</td>
<td>Historique minimal du profil (transactions réussies)</td>
<td>N</td>
<td>4</td>
</tr>
<tr class="odd">
<td>code_Pays</td>
<td>Code du pays (code ISO 3166-1 à 2 lettres + « -TOUCH », ex. CI-TOUCH)</td>
<td>A</td>
<td>8</td>
</tr>
</tbody>
</table>

***Tableau 23** : Table ACCUMULATION*

<table>
<colgroup>
<col style="width: 22%" />
<col style="width: 48%" />
<col style="width: 12%" />
<col style="width: 17%" />
</colgroup>
<tbody>
<tr class="odd">
<td colspan="2"><p>Nom de la table : ACCUMULATION</p>
<p>Clé primaire : num_Acc</p>
<p>Clé(s) étrangère(s) : code_Pays</p>
<p>Support : disque dur</p>
<p>Accès : séquentiel indexé</p></td>
<td colspan="2"><p>Taille : 698 octets</p>
<p>Nombre d’enregistrements : 5 000 000</p>
<p>Volume : 3 490 000 000 octets</p>
<p>soit 3,25 Go</p></td>
</tr>
<tr class="even">
<td><strong>CODE</strong></td>
<td><strong>DÉSIGNATION</strong></td>
<td><strong>TYPE</strong></td>
<td><strong>LONGUEUR</strong></td>
</tr>
<tr class="odd">
<td>num_Acc</td>
<td>Numéro du compteur</td>
<td>AN</td>
<td>30</td>
</tr>
<tr class="even">
<td>typeCib_Acc</td>
<td>Type de cible</td>
<td>A</td>
<td>10</td>
</tr>
<tr class="odd">
<td>valCib_Acc</td>
<td>Valeur de la cible</td>
<td>AN</td>
<td>15</td>
</tr>
<tr class="even">
<td>perim_Acc</td>
<td>Périmètre (PAYIN / PAYOUT / TOUS)</td>
<td>A</td>
<td>6</td>
</tr>
<tr class="odd">
<td>period_Acc</td>
<td>Période (HEURE / JOUR / SEMAINE / MOIS)</td>
<td>A</td>
<td>7</td>
</tr>
<tr class="even">
<td>tranche_Acc</td>
<td>Tranche de la période</td>
<td>AN</td>
<td>10</td>
</tr>
<tr class="odd">
<td>nbTrans_Acc</td>
<td>Nombre de transactions</td>
<td>N</td>
<td>6</td>
</tr>
<tr class="even">
<td>cumul_Acc</td>
<td>Montant cumulé</td>
<td>N</td>
<td>15</td>
</tr>
<tr class="odd">
<td>solde_Acc</td>
<td>Solde (PAYIN − PAYOUT)</td>
<td>N</td>
<td>15</td>
</tr>
<tr class="even">
<td>serie_Acc</td>
<td>Série de montants</td>
<td>AN</td>
<td>255</td>
</tr>
<tr class="odd">
<td>dateReinit_Acc</td>
<td>Date de la dernière réinitialisation</td>
<td>AN</td>
<td>16</td>
</tr>
<tr class="even">
<td>auteurReinit_Acc</td>
<td>Auteur de la réinitialisation</td>
<td>AN</td>
<td>50</td>
</tr>
<tr class="odd">
<td>motifReinit_Acc</td>
<td>Motif de la réinitialisation</td>
<td>AN</td>
<td>255</td>
</tr>
<tr class="even">
<td>code_Pays</td>
<td>Code du pays (code ISO 3166-1 à 2 lettres + « -TOUCH », ex. CI-TOUCH)</td>
<td>A</td>
<td>8</td>
</tr>
</tbody>
</table>

***Tableau 24** : Table ALERTE*

<table>
<colgroup>
<col style="width: 22%" />
<col style="width: 48%" />
<col style="width: 12%" />
<col style="width: 17%" />
</colgroup>
<tbody>
<tr class="odd">
<td colspan="2"><p>Nom de la table : ALERTE</p>
<p>Clé primaire : num_Al</p>
<p>Clé(s) étrangère(s) : num_LN</p>
<p>Support : disque dur</p>
<p>Accès : séquentiel indexé</p></td>
<td colspan="2"><p>Taille : 353 octets</p>
<p>Nombre d’enregistrements : 500 000</p>
<p>Volume : 176 500 000 octets</p>
<p>soit 168,32 Mo</p></td>
</tr>
<tr class="even">
<td><strong>CODE</strong></td>
<td><strong>DÉSIGNATION</strong></td>
<td><strong>TYPE</strong></td>
<td><strong>LONGUEUR</strong></td>
</tr>
<tr class="odd">
<td>num_Al</td>
<td>Numéro de l’alerte</td>
<td>AN</td>
<td>30</td>
</tr>
<tr class="even">
<td>dateH_Al</td>
<td>Date et heure de l’alerte</td>
<td>AN</td>
<td>16</td>
</tr>
<tr class="odd">
<td>conseq_Al</td>
<td>Conséquence de l’alerte (ALERTE / BLOCAGE / BANNISSEMENT)</td>
<td>A</td>
<td>12</td>
</tr>
<tr class="even">
<td>motif_Al</td>
<td>Motif de l’alerte</td>
<td>AN</td>
<td>255</td>
</tr>
<tr class="odd">
<td>statTrait_Al</td>
<td>Statut de traitement</td>
<td>A</td>
<td>10</td>
</tr>
<tr class="even">
<td>num_LN</td>
<td>Numéro d’inscription</td>
<td>AN</td>
<td>30</td>
</tr>
</tbody>
</table>

***Tableau 25** : Table LISTE_NOIRE*

<table>
<colgroup>
<col style="width: 22%" />
<col style="width: 48%" />
<col style="width: 12%" />
<col style="width: 17%" />
</colgroup>
<tbody>
<tr class="odd">
<td colspan="2"><p>Nom de la table : LISTE_NOIRE</p>
<p>Clé primaire : num_LN</p>
<p>Clé(s) étrangère(s) : code_Ag</p>
<p>Support : disque dur</p>
<p>Accès : séquentiel indexé</p></td>
<td colspan="2"><p>Taille : 700 octets</p>
<p>Nombre d’enregistrements : 50 000</p>
<p>Volume : 35 000 000 octets</p>
<p>soit 33,38 Mo</p></td>
</tr>
<tr class="even">
<td><strong>CODE</strong></td>
<td><strong>DÉSIGNATION</strong></td>
<td><strong>TYPE</strong></td>
<td><strong>LONGUEUR</strong></td>
</tr>
<tr class="odd">
<td>num_LN</td>
<td>Numéro d’inscription</td>
<td>AN</td>
<td>30</td>
</tr>
<tr class="even">
<td>typeCib_LN</td>
<td>Type de cible (TÉLÉPHONE / IDENTITÉ / AGENCE)</td>
<td>A</td>
<td>10</td>
</tr>
<tr class="odd">
<td>tel_LN</td>
<td>Téléphone inscrit</td>
<td>AN</td>
<td>15</td>
</tr>
<tr class="even">
<td>nom_LN</td>
<td>Nom</td>
<td>A</td>
<td>50</td>
</tr>
<tr class="odd">
<td>pren_LN</td>
<td>Prénoms</td>
<td>A</td>
<td>50</td>
</tr>
<tr class="even">
<td>dateLieuN_LN</td>
<td>Date et lieu de naissance</td>
<td>AN</td>
<td>60</td>
</tr>
<tr class="odd">
<td>numPiece_LN</td>
<td>Numéro de pièce d’identité</td>
<td>AN</td>
<td>20</td>
</tr>
<tr class="even">
<td>cause_LN</td>
<td>Cause de l’inscription</td>
<td>AN</td>
<td>100</td>
</tr>
<tr class="odd">
<td>desc_LN</td>
<td>Description</td>
<td>AN</td>
<td>255</td>
</tr>
<tr class="even">
<td>orig_LN</td>
<td>Origine (MANUELLE / AUTOMATIQUE)</td>
<td>A</td>
<td>11</td>
</tr>
<tr class="odd">
<td>dateIns_LN</td>
<td>Date d’inscription</td>
<td>AN</td>
<td>10</td>
</tr>
<tr class="even">
<td>stat_LN</td>
<td>Statut de l’inscription</td>
<td>A</td>
<td>14</td>
</tr>
<tr class="odd">
<td>valLev_LN</td>
<td>Validation de la levée</td>
<td>AN</td>
<td>50</td>
</tr>
<tr class="even">
<td>dateLev_LN</td>
<td>Date de levée de l’inscription</td>
<td>AN</td>
<td>10</td>
</tr>
<tr class="even">
<td>code_Ag</td>
<td>Code de l’agence</td>
<td>AN</td>
<td>15</td>
</tr>
</tbody>
</table>

***Tableau 26** : Table IMPLIQUER*

<table>
<colgroup>
<col style="width: 22%" />
<col style="width: 48%" />
<col style="width: 12%" />
<col style="width: 17%" />
</colgroup>
<tbody>
<tr class="odd">
<td colspan="2"><p>Nom de la table : IMPLIQUER</p>
<p>Clé primaire : ref_Trans, code_Ag</p>
<p>Clé(s) étrangère(s) : ref_Trans, code_Ag</p>
<p>Support : disque dur</p>
<p>Accès : séquentiel indexé</p></td>
<td colspan="2"><p>Taille : 56 octets</p>
<p>Nombre d’enregistrements : 15 000 000</p>
<p>Volume : 840 000 000 octets</p>
<p>soit 801,09 Mo</p></td>
</tr>
<tr class="even">
<td><strong>CODE</strong></td>
<td><strong>DÉSIGNATION</strong></td>
<td><strong>TYPE</strong></td>
<td><strong>LONGUEUR</strong></td>
</tr>
<tr class="odd">
<td>ref_Trans</td>
<td>Référence de la transaction</td>
<td>AN</td>
<td>30</td>
</tr>
<tr class="even">
<td>code_Ag</td>
<td>Code de l’agence</td>
<td>AN</td>
<td>15</td>
</tr>
<tr class="odd">
<td>role_Imp</td>
<td>Rôle de l’agence (ORIGINE / DESTINATION)</td>
<td>A</td>
<td>11</td>
</tr>
</tbody>
</table>

***Tableau 27** : Table ALIMENTER*

<table>
<colgroup>
<col style="width: 22%" />
<col style="width: 48%" />
<col style="width: 12%" />
<col style="width: 17%" />
</colgroup>
<tbody>
<tr class="odd">
<td colspan="2"><p>Nom de la table : ALIMENTER</p>
<p>Clé primaire : ref_Trans, num_Acc</p>
<p>Clé(s) étrangère(s) : ref_Trans, num_Acc</p>
<p>Support : disque dur</p>
<p>Accès : séquentiel indexé</p></td>
<td colspan="2"><p>Taille : 70 octets</p>
<p>Nombre d’enregistrements : 120 000 000</p>
<p>Volume : 8 400 000 000 octets</p>
<p>soit 7,82 Go</p></td>
</tr>
<tr class="even">
<td><strong>CODE</strong></td>
<td><strong>DÉSIGNATION</strong></td>
<td><strong>TYPE</strong></td>
<td><strong>LONGUEUR</strong></td>
</tr>
<tr class="odd">
<td>ref_Trans</td>
<td>Référence de la transaction</td>
<td>AN</td>
<td>30</td>
</tr>
<tr class="even">
<td>num_Acc</td>
<td>Numéro du compteur</td>
<td>AN</td>
<td>30</td>
</tr>
<tr class="odd">
<td>etat_Res</td>
<td>État de la réservation (PROVISOIRE / CONFIRMÉE / LIBÉRÉE)</td>
<td>A</td>
<td>10</td>
</tr>
</tbody>
</table>

***Tableau 28** : Table EVALUER*

<table>
<colgroup>
<col style="width: 22%" />
<col style="width: 48%" />
<col style="width: 12%" />
<col style="width: 17%" />
</colgroup>
<tbody>
<tr class="odd">
<td colspan="2"><p>Nom de la table : EVALUER</p>
<p>Clé primaire : ref_Trans, code_Reg</p>
<p>Clé(s) étrangère(s) : ref_Trans, code_Reg</p>
<p>Support : disque dur</p>
<p>Accès : séquentiel indexé</p></td>
<td colspan="2"><p>Taille : 109 octets</p>
<p>Nombre d’enregistrements : 60 000 000</p>
<p>Volume : 6 540 000 000 octets</p>
<p>soit 6,09 Go</p></td>
</tr>
<tr class="even">
<td><strong>CODE</strong></td>
<td><strong>DÉSIGNATION</strong></td>
<td><strong>TYPE</strong></td>
<td><strong>LONGUEUR</strong></td>
</tr>
<tr class="odd">
<td>ref_Trans</td>
<td>Référence de la transaction</td>
<td>AN</td>
<td>30</td>
</tr>
<tr class="even">
<td>code_Reg</td>
<td>Code de la règle</td>
<td>AN</td>
<td>30</td>
</tr>
<tr class="odd">
<td>valMes_Eval</td>
<td>Valeur mesurée par le contrôle</td>
<td>N</td>
<td>15</td>
</tr>
<tr class="even">
<td>seuil_Eval</td>
<td>Seuil appliqué</td>
<td>N</td>
<td>15</td>
</tr>
<tr class="odd">
<td>taux_Eval</td>
<td>Taux de consommation du seuil (%)</td>
<td>N</td>
<td>5</td>
</tr>
<tr class="even">
<td>result_Eval</td>
<td>Résultat de l’évaluation (CONFORME / VIOLÉE / NON APPLICABLE)</td>
<td>A</td>
<td>14</td>
</tr>
</tbody>
</table>

***Tableau 29** : Table CONCERNER*

<table>
<colgroup>
<col style="width: 22%" />
<col style="width: 48%" />
<col style="width: 12%" />
<col style="width: 17%" />
</colgroup>
<tbody>
<tr class="odd">
<td colspan="2"><p>Nom de la table : CONCERNER</p>
<p>Clé primaire : code_Reg, code_Serv</p>
<p>Clé(s) étrangère(s) : code_Reg, code_Serv</p>
<p>Support : disque dur</p>
<p>Accès : séquentiel indexé</p></td>
<td colspan="2"><p>Taille : 45 octets</p>
<p>Nombre d’enregistrements : 1 000</p>
<p>Volume : 45 000 octets</p>
<p>soit 43,95 Ko</p></td>
</tr>
<tr class="even">
<td><strong>CODE</strong></td>
<td><strong>DÉSIGNATION</strong></td>
<td><strong>TYPE</strong></td>
<td><strong>LONGUEUR</strong></td>
</tr>
<tr class="odd">
<td>code_Reg</td>
<td>Code de la règle</td>
<td>AN</td>
<td>30</td>
</tr>
<tr class="even">
<td>code_Serv</td>
<td>Code du service</td>
<td>AN</td>
<td>15</td>
</tr>
</tbody>
</table>

***Tableau 30** : Table ENCADRER*

<table>
<colgroup>
<col style="width: 22%" />
<col style="width: 48%" />
<col style="width: 12%" />
<col style="width: 17%" />
</colgroup>
<tbody>
<tr class="odd">
<td colspan="2"><p>Nom de la table : ENCADRER</p>
<p>Clé primaire : code_Reg, code_Part</p>
<p>Clé(s) étrangère(s) : code_Reg, code_Part</p>
<p>Support : disque dur</p>
<p>Accès : séquentiel indexé</p></td>
<td colspan="2"><p>Taille : 45 octets</p>
<p>Nombre d’enregistrements : 600</p>
<p>Volume : 27 000 octets</p>
<p>soit 26,37 Ko</p></td>
</tr>
<tr class="even">
<td><strong>CODE</strong></td>
<td><strong>DÉSIGNATION</strong></td>
<td><strong>TYPE</strong></td>
<td><strong>LONGUEUR</strong></td>
</tr>
<tr class="odd">
<td>code_Reg</td>
<td>Code de la règle</td>
<td>AN</td>
<td>30</td>
</tr>
<tr class="even">
<td>code_Part</td>
<td>Code du partenaire réseau</td>
<td>AN</td>
<td>15</td>
</tr>
</tbody>
</table>

***Tableau 31** : Table VISER*

<table>
<colgroup>
<col style="width: 22%" />
<col style="width: 48%" />
<col style="width: 12%" />
<col style="width: 17%" />
</colgroup>
<tbody>
<tr class="odd">
<td colspan="2"><p>Nom de la table : VISER</p>
<p>Clé primaire : code_Reg, code_Ag</p>
<p>Clé(s) étrangère(s) : code_Reg, code_Ag</p>
<p>Support : disque dur</p>
<p>Accès : séquentiel indexé</p></td>
<td colspan="2"><p>Taille : 45 octets</p>
<p>Nombre d’enregistrements : 1 500</p>
<p>Volume : 67 500 octets</p>
<p>soit 65,92 Ko</p></td>
</tr>
<tr class="even">
<td><strong>CODE</strong></td>
<td><strong>DÉSIGNATION</strong></td>
<td><strong>TYPE</strong></td>
<td><strong>LONGUEUR</strong></td>
</tr>
<tr class="odd">
<td>code_Reg</td>
<td>Code de la règle</td>
<td>AN</td>
<td>30</td>
</tr>
<tr class="even">
<td>code_Ag</td>
<td>Code de l’agence</td>
<td>AN</td>
<td>15</td>
</tr>
</tbody>
</table>

#### Récapitulatif des volumes

***Tableau 32** : Récapitulatif des volumes du MPD*

| **Table**         | **Taille (octets)** | **Enregistrements** | **Volume**   |
|-------------------|---------------------|---------------------|--------------|
| PAYS              | 71                  | 20                  | 1,39 Ko      |
| SERVICE           | 131                 | 50                  | 6,40 Ko      |
| PARTENAIRE_RESEAU | 87                  | 200                 | 16,99 Ko     |
| AGENCE            | 90                  | 10 000              | 878,91 Ko    |
| TRANSACTION       | 2 817               | 10 000 000          | 26,24 Go     |
| REGLE_AML         | 306                 | 300                 | 89,65 Ko     |
| ACCUMULATION      | 698                 | 5 000 000           | 3,25 Go      |
| ALERTE            | 353                 | 500 000             | 168,32 Mo    |
| LISTE_NOIRE       | 700                 | 50 000              | 33,38 Mo     |
| IMPLIQUER         | 56                  | 15 000 000          | 801,09 Mo    |
| ALIMENTER         | 70                  | 120 000 000         | 7,82 Go      |
| EVALUER           | 109                 | 60 000 000          | 6,09 Go      |
| CONCERNER         | 45                  | 1 000               | 43,95 Ko     |
| ENCADRER          | 45                  | 600                 | 26,37 Ko     |
| VISER             | 45                  | 1 500               | 65,92 Ko     |
| **TOTAL**         |                     | **210 563 670**     | **44,38 Go** |

Volume logique : PostgreSQL compresse les réponses de plus de 2 Ko ; la recette mesure environ 1 040 octets réels en moyenne pour reponse_Trans (contre 2 344 en texte), la place réelle est donc inférieure.

Le volume logique total des données est d’environ 44,38 Go.

**Note technique (hors mémoire)** : PostgreSQL compresse les réponses de plus de 2 Ko : la recette mesure environ 1 040 octets réels en moyenne pour reponse_Trans, la place réelle est donc inférieure au volume logique. Dimensionnement du disque : (données + index estimés à 50 % + journal de 2 Go) × marge de 1,5, soit environ 103 Go en volume logique et 74 Go avec la compression réelle. Recommandation : 120 Go SSD.

##### Conclusion partielle

La méthode MERISE nous a permis de décrire les données du module (MCD, MLD, MPD) et ses traitements (MCT, MOT), puis de détailler l’évaluation d’une transaction et la mise à jour des accumulations par deux logigrammes. Ces modèles constituent la base de la réalisation présentée dans la troisième partie.