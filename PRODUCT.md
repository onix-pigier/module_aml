# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Jury de soutenance** (licence pro, PIGIER) : regarde la démonstration de l'interface `/admin` au vidéoprojecteur, dans une salle éclairée, et lit ses captures dans le mémoire (figures 16 à 18). Doit comprendre en quelques secondes ce que fait chaque écran.
- **Exploitants** du module AML (outil d'exploitation, pas un acteur de la conception) : sur un poste de bureau, consultent les cumuls d'une cible, réinitialisent un compteur avec un motif, suivent les alertes et les transactions signalées, gèrent la liste noire et ses levées.

## Product Purpose

Module AML indépendant d'InTouch, appelé par API (M2M) avant chaque transaction : il rend un verdict motivé, la plateforme de paiement garde l'exécution. `/admin` est l'outil d'exploitation de ce module : il rend visibles et actionnables les cumuls, alertes, transactions signalées et la liste noire, sur les routes existantes de l'API. Succès : chaque comportement du mémoire se démontre devant le jury, et un exploitant agit sans ambiguïté sur des actions irréversibles et tracées.

## Positioning

Un outil d'exploitation d'un moteur de règles AML multi-pays, qui montre pour chaque cible ce que le moteur compte (cumuls par période, reste avant plafond) et pourquoi il a agi (règle, cible, constat), sans jamais exécuter un paiement.

## Operating Context

- Projet académique réalisé en stage au Groupe InTouch ; démonstration en soutenance puis usage de bureau.
- Données de démonstration : `npm run demo:donnees` rejoue des évaluations sur l'API locale.
- Identification par clé d'API et nom de l'utilisateur (tracé comme auteur), rien n'est conservé par le navigateur.

## Capabilities and Constraints

- Quatre écrans : **Cumuls** (consultation par pays, type de cible, valeur ; réinitialisation avec aperçu, dialogue de confirmation, avant / après), **Alertes** (filtres statut et agence), **Transactions signalées** (filtre pays), **Liste noire** (filtres statut et type ; levée en deux étapes, validateur distinct du demandeur). Pas d'inscription manuelle dans `/admin`.
- Sur les routes existantes uniquement, aucune route nouvelle (liste vérifiée par `test/admin.e2e-spec.ts`).
- Next.js 16 + Tailwind CSS 4, export statique servi par Nest sous `/admin`, même origine que l'API.
- Aucune nouvelle dépendance npm. CSP stricte : `script-src 'self'` plus empreintes des scripts en ligne de Next, jamais `'unsafe-inline'` pour les scripts.
- Pas de version mobile en cartes : les tableaux restent des tableaux.
- Libellé « Exploitation » dans les textes visibles. Nom de l'utilisateur : 23 caractères au plus.
- Textes en français. Montants entiers (XOF, GNF), heure du serveur en UTC.

## Brand Commitments

- Aucun logo ni contenu repris d'InTouch.
- Rendu voulu par l'utilisateur : moderne (demande du 06/12/2026), avec une barre latérale.

## Evidence on Hand

- Contrat de l'API et formats des réponses : `docs/api.md`, `AGENTS.md` §9 et §12.
- Données réelles uniquement issues de la base locale (seed + `npm run demo:donnees`) ; aucune statistique, client ou chiffre d'activité à inventer.

## Product Principles

1. Prouver le mémoire : chaque écran démontre un comportement décrit, lisible par un jury.
2. Une action irréversible se voit, s'explique et se confirme (réinitialisation, levée).
3. Montrer le pourquoi : règle, cible et constat avant le texte brut.
4. Ne rien inventer : données et libellés viennent de l'API.

## Accessibility & Inclusion

Contraste AA minimum (lisible au vidéoprojecteur), navigation au clavier, focus visible, noms accessibles explicites.
