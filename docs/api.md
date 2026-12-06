# Contrat d'API (mémoire, chap. V et annexes)

> Extrait du mémoire de soutenance (source de vérité). Ne pas modifier sans mettre le mémoire à jour.

### I. Architecture du module

Le code est organisé en modules NestJS qui correspondent aux opérations conceptuelles du MCT : évaluer une transaction, confirmer son exécution, consulter et réinitialiser les accumulations, gérer la liste noire.

***Figure 11** : Arborescence du projet*

### II. Documentation de l’API

La documentation est générée automatiquement à partir du code et publiée à l’adresse /docs. Elle regroupe les routes par domaine et indique pour chacune les champs attendus, la sécurité par clé d’API et les réponses possibles. Le tableau suivant récapitule les principales routes.

***Tableau 34** : Principales routes de l’API du module*

| **Méthode** | **Route**                                     | **Rôle**                                                                           |
|-------------|-----------------------------------------------|------------------------------------------------------------------------------------|
| POST        | /aml/v1/evaluations                           | Avant la transaction : verdict, score, motifs et réservation provisoire des cumuls |
| POST        | /aml/v1/evaluations/simulation                | Même contrôle, sans rien enregistrer                                               |
| POST        | /aml/v1/evaluations/{reference}/confirm       | Après la transaction : REUSSIE confirme les cumuls et applique les règles APRÈS, ECHOUEE ou ANNULEE les libère |
| GET         | /aml/v1/transactions/{reference}              | Rejouer la réponse d’une évaluation                                                |
| POST        | /aml/v1/reservations/expirer                  | Libérer les réservations jamais confirmées (tâche planifiée)                       |
| GET / POST  | /aml/v1/liste-noire                           | Lister ou inscrire manuellement une cible                                          |
| POST        | /aml/v1/liste-noire/{numero}/levee/demande    | Levée, étape 1 (demandeur)                                                         |
| POST        | /aml/v1/liste-noire/{numero}/levee/validation | Levée, étape 2 (validateur distinct du demandeur)                                  |
| GET         | /aml/v1/alertes                               | Alertes et données de leur transaction (filtres statut, date de transaction, état, pays, agence, service, partenaire, destinataire) |
| GET         | /aml/v1/accumulations/cumuls                  | Cumuls d’une cible par heure, jour, semaine et mois, et reste avant chaque plafond |
| POST        | /aml/v1/accumulations/reinitialisation        | Réinitialiser des accumulateurs (motif obligatoire, auteur tracé)                  |
| GET         | /aml/v1/pays                                  | Pays actifs et leur devise                                                         |
| GET         | /aml/v1/services                              | Services actifs (code, libellé, type)                                              |
| GET         | /aml/v1/partenaires                           | Partenaires réseau actifs (code, raison sociale)                                   |
| GET         | /aml/v1/transactions-signalees                | Transactions signalées (proches d’un plafond ou ayant violé une règle ALERTER), mêmes filtres que les alertes |

***Figure 12** : Documentation interactive de l’API (Swagger)*

### III. Évaluation d’une transaction

Avant d’exécuter une transaction, la plateforme envoie sa demande à la route POST /aml/v1/evaluations. Le module répond toujours avec le code 200 quand il a pu évaluer, que la transaction soit autorisée ou bloquée ; le verdict est dans la réponse.

#### 1- Transaction autorisée

Un retrait de 120 000 F est conforme à toutes les règles. Le score de risque vaut 24 : le contrôle le plus avancé consomme 24 % de son plafond. Les cumuls sont réservés jusqu’à la confirmation de l’exécution.

***Figure 13** : Réponse du module pour une transaction autorisée*

#### 2- Transaction bloquée

Un dépôt (CASHIN) de 450 000 F dépasse le maximum de 300 000 F fixé pour un PAYOUT. Le module répond BLOQUÉE avec le motif (règle, valeur mesurée, seuil, taux de 150 %) et génère une alerte de blocage.

***Figure 14** : Réponse du module pour une transaction bloquée*

### IV. Simulation d’une transaction

La route POST /aml/v1/evaluations/simulation applique exactement le même contrôle sans rien enregistrer : ni transaction, ni cumul, ni alerte. Elle permet à une plateforme ou à un analyste de savoir à l’avance si une opération passerait. La capture montre une simulation lancée depuis la documentation interactive.

***Figure 15** : Simulation d’un retrait depuis la documentation interactive*

### V. Interface d’administration des accumulateurs

L’interface, accessible à l’adresse /admin, est un outil d’exploitation : elle n’ajoute pas d’acteur au module, dont le seul acteur est la plateforme de paiement. Elle s’appuie sur les mêmes API que les plateformes et exige la clé d’API et le nom de l’utilisateur, qui est enregistré comme auteur des réinitialisations.

#### 1- Consultation des cumuls par période

Pour un pays et une cible (téléphone, agence ou partenaire), l’écran affiche les cumuls de l’heure, du jour, de la semaine et du mois en cours, puis, pour chaque règle, la nature du plafond (nombre de transactions ou montant cumulé), le cumul actuel, le maximum, le reste et le taux de consommation du plafond. Les règles contrôlées après l’exécution (APRÈS) n’y figurent pas : elles mesurent la part confirmée des cumuls, alors que le cumul affiché comprend les réservations provisoires.

***Figure 16** : Consultation des cumuls d’un numéro par période*

#### 2- Réinitialisation des accumulateurs

La réinitialisation lève un plafond : elle est réservée aux erreurs avérées. L’utilisateur choisit la portée, saisit un motif obligatoire, consulte l’aperçu des compteurs concernés, puis confirme.

***Figure 17** : Confirmation d’une réinitialisation*

Le résultat présente les compteurs avant et après. Chaque compteur garde la date, l’auteur et le motif de sa dernière réinitialisation ; les transactions encore en réservation provisoire restent comptées.

***Figure 18** : Résultat d’une réinitialisation (avant / après)*

### VI. Extraits du code source

#### 1- Verrouillage des compteurs

C’est le point le plus sensible du module : si deux retraits arrivent au même instant sur le même numéro, chacun pourrait lire le même cumul et passer sous le plafond. Les compteurs sont donc créés s’ils manquent, puis verrouillés dans un ordre fixe pour éviter les interblocages.

***Figure 19** : Création et verrouillage des compteurs*

#### 2- Mesures, verdict et score

Chaque règle applicable produit une ou plusieurs mesures (montant, nombre, cumul, écart au montant habituel, répétition, délai). Une seule mesure violée d’une règle BLOQUER ou BANNIR suffit à bloquer ; une règle ALERTER alerte sans bloquer. Le score est le taux de consommation le plus élevé, au moins 100 quand la transaction est bloquée ; il peut dépasser 100 pour une transaction autorisée (RG 17).

***Figure 20** : Calcul des mesures, du verdict et du score*

### VII. Données enregistrées

Chaque transaction évaluée est conservée avec son verdict, son score et son statut opérationnel. Une transaction bloquée reste EN_ATTENTE : elle n’est jamais exécutée et ne gonfle aucun cumul.

***Figure 21** : Transactions évaluées dans la base PostgreSQL*

# ANNEXES

### Annexe 1 : Requête d’évaluation d’une transaction (POST /aml/v1/evaluations)

En-têtes : content-type: application/json ; x-api-key: \<clé de la plateforme\>. Corps de la requête :

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<tbody>
<tr class="odd">
<td><blockquote>
<p>{</p>
<p>    "reference": "TX-2026-B8423",</p>
<p>    "cleIdempotence": "TX-2026-B8423",</p>
<p>    "serviceCode": "MTN_CASHIN",</p>
<p>    "paysCode": "CI",</p>
<p>    "natureOperation": "CASHIN",</p>
<p>    "montant": 450000,</p>
<p>    "dateHeure": "2026-11-29T11:00:00Z",</p>
<p>    "numeroDestination": "0505998877",</p>
<p>    "agenceOrigine": "AG_TOTAL_02"</p>
<p>}</p>
</blockquote></td>
</tr>
</tbody>
</table>

### Annexe 2 : Réponse du module pour une transaction bloquée

Réponse HTTP 200 (contrôles conformes abrégés) : la règle R_PAYOUT_MAX est violée (taux de 150 %), le verdict est BLOQUÉE, une alerte de blocage est générée et aucun cumul n’est réservé.

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<tbody>
<tr class="odd">
<td><blockquote>
<p>{</p>
<p>    "reference": "TX-2026-B8423",</p>
<p>    "pays": "CI",</p>
<p>    "montant": 450000,</p>
<p>    "devise": "XOF",</p>
<p>    "verdict": "BLOQUEE",</p>
<p>    "score": 150,</p>
<p>    "niveau": "DEPASSE",</p>
<p>    "signalee": false,</p>
<p>    "statutOperationnel": "EN_ATTENTE",</p>
<p>    "motifs": [</p>
<p>        {</p>
<p>            "regle": "R_PAYOUT_MAX",</p>
<p>            "famille": "REGLEMENTAIRE",</p>
<p>            "intitule": "Un PAYOUT ne doit pas dépasser 300 000 F",</p>
<p>            "resultat": "VIOLEE",</p>
<p>            "valeurMesuree": 450000,</p>
<p>            "seuil": 300000,</p>
<p>            "taux": 150</p>
<p>        }</p>
<p>    ],</p>
<p>    "controles": [</p>
<p>        {</p>
<p>            "regle": "R_CUMUL_JOUR_NUMERO",</p>
<p>            "famille": "REGLEMENTAIRE",</p>
<p>            "intitule": "Un numéro ne doit pas dépasser 500 000 F cumulés par jour",</p>
<p>            "resultat": "CONFORME",</p>
<p>            "valeurMesuree": 450000,</p>
<p>            "seuil": 500000,</p>
<p>            "taux": 90</p>
<p>        },</p>
<p>        {</p>
<p>            "regle": "R_PAYOUT_MAX",</p>
<p>            "famille": "REGLEMENTAIRE",</p>
<p>            "intitule": "Un PAYOUT ne doit pas dépasser 300 000 F",</p>
<p>            "resultat": "VIOLEE",</p>
<p>            "valeurMesuree": 450000,</p>
<p>            "seuil": 300000,</p>
<p>            "taux": 150</p>
<p>        }</p>
<p>    ],</p>
<p>    "alertes": [</p>
<p>        {</p>
<p>            "numero": "cmx1z4h2c0000hq7d4n6g0gsw",</p>
<p>            "consequence": "BLOCAGE",</p>
<p>            "motif": "[R_PAYOUT_MAX] Un PAYOUT ne doit pas dépasser 300 000 F — TELEPHONE +2250505998877 — Montant par transaction : 450000 pour un maximum de 300000",</p>
<p>            "listeNoire": null</p>
<p>        }</p>
<p>    ],</p>
<p>    "cumuls": []</p>
<p>}</p>
</blockquote></td>
</tr>
</tbody>
</table>

### Annexe 3 : Réponse du module pour une transaction autorisée

Réponse HTTP 200 (contrôles et cumuls abrégés) : toutes les règles sont conformes, le score vaut 24 et les cumuls sont réservés provisoirement jusqu’à la confirmation de l’exécution.

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<tbody>
<tr class="odd">
<td><blockquote>
<p>{</p>
<p>    "reference": "TX-2026-8423",</p>
<p>    "pays": "CI",</p>
<p>    "montant": 120000,</p>
<p>    "devise": "XOF",</p>
<p>    "verdict": "AUTORISEE",</p>
<p>    "score": 24,</p>
<p>    "niveau": "FAIBLE",</p>
<p>    "signalee": false,</p>
<p>    "statutOperationnel": "EN_ATTENTE",</p>
<p>    "motifs": [],</p>
<p>    "controles": [</p>
<p>        {</p>
<p>            "regle": "R_CUMUL_JOUR_NUMERO",</p>
<p>            "famille": "REGLEMENTAIRE",</p>
<p>            "intitule": "Un numéro ne doit pas dépasser 500 000 F cumulés par jour",</p>
<p>            "resultat": "CONFORME",</p>
<p>            "valeurMesuree": 120000,</p>
<p>            "seuil": 500000,</p>
<p>            "taux": 24</p>
<p>        },</p>
<p>        {</p>
<p>            "regle": "R_DELAI_NUMERO",</p>
<p>            "famille": "INTERNE",</p>
<p>            "intitule": "Au moins 10 secondes entre deux transactions d’un même numéro",</p>
<p>            "resultat": "CONFORME",</p>
<p>            "valeurMesuree": null,</p>
<p>            "seuil": null,</p>
<p>            "taux": null</p>
<p>        }</p>
<p>    ],</p>
<p>    "alertes": [],</p>
<p>    "cumuls": [</p>
<p>        {</p>
<p>            "cible": "TELEPHONE +2250708112233",</p>
<p>            "perimetre": "TOUS",</p>
<p>            "tranche": "HEURE 2026112910",</p>
<p>            "reservation": "PROVISOIRE",</p>
<p>            "nbTransactions": 1,</p>
<p>            "montantCumule": 120000,</p>
<p>            "soldeCalcule": 120000</p>
<p>        },</p>
<p>        {</p>
<p>            "cible": "TELEPHONE +2250708112233",</p>
<p>            "perimetre": "TOUS",</p>
<p>            "tranche": "JOUR 20261129",</p>
<p>            "reservation": "PROVISOIRE",</p>
<p>            "nbTransactions": 1,</p>
<p>            "montantCumule": 120000,</p>
<p>            "soldeCalcule": 120000</p>
<p>        }</p>
<p>    ]</p>
<p>}</p>
</blockquote></td>
</tr>
</tbody>
</table>

### Annexe 4 : Confirmation de l’exécution et codes de réponse

Après l’exécution, la plateforme transmet sa réponse à la route POST /aml/v1/evaluations/{reference}/confirm :

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<tbody>
<tr class="odd">
<td><blockquote>
<p>{</p>
<p>    "statut": "REUSSIE"</p>
<p>}</p>
</blockquote></td>
</tr>
</tbody>
</table>

Les valeurs possibles sont REUSSIE (les cumuls réservés sont confirmés, puis les règles APRÈS sont appliquées sur les cumuls confirmés), ECHOUEE ou ANNULEE (la réservation est libérée).

Réponse HTTP 200 (rejeu réel de la confirmation REUSSIE d’une transaction du scénario 18 : la règle APRÈS R_CUMUL_CONFIRME_DEMO est franchie, une alerte est produite). Le même statut rejoué rend la même réponse ; pour ECHOUEE ou ANNULEE, alertes est vide.

<table>
<colgroup>
<col style="width: 100%" />
</colgroup>
<tbody>
<tr class="odd">
<td><blockquote>
<p>{</p>
<p>    "reference": "REC-0003",</p>
<p>    "statutOperationnel": "REUSSIE",</p>
<p>    "reservations": "CONFIRMEE",</p>
<p>    "alertes": [</p>
<p>        {</p>
<p>            "numero": "cmxa54k6w000053ijyg51w56s",</p>
<p>            "consequence": "ALERTE",</p>
<p>            "motif": "[R_CUMUL_CONFIRME_DEMO] Un numéro ne doit pas dépasser 200 000 F de retraits confirmés par jour — TELEPHONE +2250700000001 — Montant cumulé : 240000 pour un maximum de 200000",</p>
<p>            "listeNoire": null</p>
<p>        }</p>
<p>    ]</p>
<p>}</p>
</blockquote></td>
</tr>
</tbody>
</table>

***Tableau 37** : Codes de réponse de l’API*

| **Code**  | **Signification**                                                                                               |
|-----------|-----------------------------------------------------------------------------------------------------------------|
| 200       | Évaluation rendue : transaction autorisée ou bloquée (le verdict est dans la réponse)                           |
| 201       | Inscription manuelle en liste noire créée (POST /aml/v1/liste-noire)                                            |
| 400       | Requête mal formée (champ manquant ou de mauvais type)                                                          |
| 401       | Clé d’API absente ou invalide                                                                                   |
| 404       | Référence inconnue (rejeu d’une évaluation, confirmation d’une transaction)                                     |
| 409       | Conflit d’idempotence (même clé, contenu différent) ou de statut                                                |
| 422       | Donnée métier invalide (pays inactif, devise incohérente, nature incompatible avec le service, agence inconnue) |
| 500 / 503 | Erreur interne ou base indisponible, sans verdict : jamais une autorisation implicite                           |