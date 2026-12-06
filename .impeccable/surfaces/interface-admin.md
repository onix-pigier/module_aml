---
version: 1
slug: "interface-admin"
primary_target: "interface-admin"
related_targets: []
---

# /admin — outil d'exploitation (mode Operate)

Scope : toute l'interface `interface-admin/` (identification, barre latérale, écrans Cumuls, Alertes, Transactions signalées, Liste noire, dialogues). Public : jury de soutenance au vidéoprojecteur puis exploitants au bureau. Tâches : consulter les cumuls d'une cible et réinitialiser avec motif ; suivre alertes et transactions signalées avec les filtres et colonnes du back-office InTouch (Date de transaction, Etat, Pays, Agence, Service, Réseau, Destinataire ; Destinataire, Montant, Code service, Nom agence, Réseau, Pays, Date, Etat, Verdict, Score) ; lever une inscription en deux étapes. Contraintes : routes de l'API seulement, aucune dépendance npm, CSP stricte, tableaux restent des tableaux.

## Direction contract

THESIS: Un back-office clair et doux, du niveau des meilleurs tableaux SaaS : cartes blanches arrondies sur fond gris perle, pastilles de statut à point coloré, pagination familière. Refuse le monde précédent, trop carré et trop gros (aplats, capitales condensées).

OWN-WORLD: Fond gris perle #f6f6f8, cartes blanches rayon 14 px, filets #ebebef, champs rayon 10 px bord #8f8f9c. Violet ndaya (#7c3aed) pour l'action principale, l'écran actif (teinte #f5f0ff) et le focus ; ambre ndaya (#f5a524) pour la vigilance ; rouge #d92d20 blocage et irréversible ; vert #067647 succès ; encre #18181b. Onest (400/500/600, auto-hébergée ; Inter écartée car trop commune, Onest garde des chiffres tabulaires nets et une rondeur proche de ndaya), titres 24 px semibold, tableaux 14 px, en-têtes 12 px gris. Boutons en pilule.

STORY: Le jury sait où il est (entrée active teintée violet), lit chaque transaction dans les mots du back-office, voit l'état et le verdict en pastilles. L'exploitant filtre, pagine, confirme une action irréversible dans un dialogue rouge explicite.

FIRST VIEWPORT: Barre latérale blanche 248 px, filet à droite : marque (tuile violette « AML », « Module AML · Exploitation »), quatre entrées icône + libellé 14 px, entrée active en pilule teintée ; en bas, carte utilisateur bordée (nom, changer, déconnexion). À droite : titre 24 px + phrase grise, puis une carte blanche : filtres en grille, tableau, pied de pagination (Précédent / Suivant à gauche, « 25 par page » et « Page 1 sur N » à droite). Sous 1024 px, barre en bande haute.

FORM: seed: none (pinned) — « c'est trop carré, inspire toi de tout ça en terme de design graphique […] aussi inspiration visuelle de ce site : https://ndaya.com/fr » (captures Customers et Grovio fournies). Signature : pastilles d'état à point coloré, une couleur fixe par état (Réussie vert, En attente bleu, Bloquée rouge, Alerte ambre, Bannissement encre) ; jauge de plafond arrondie avec repère au plafond.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
