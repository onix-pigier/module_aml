---
name: Module AML — Exploitation
description: Back-office doux pour l'exploitation du module AML (cumuls, alertes, transactions signalées, liste noire).
colors:
  violet-50: "#f5f0ff"
  violet-100: "#ece2ff"
  violet-200: "#d9c7ff"
  violet-500: "#9056f5"
  violet-600: "#7c3aed"
  violet-700: "#6d28d9"
  violet-800: "#5b21b6"
  ambre: "#f5a524"
  ambre-50: "#fff6e5"
  ambre-texte: "#93500a"
  danger: "#d92d20"
  danger-fonce: "#b42318"
  danger-50: "#fef3f2"
  succes: "#067647"
  succes-point: "#17b26a"
  succes-50: "#ecfdf3"
  info: "#175cd3"
  info-50: "#eff8ff"
  perle: "#f6f6f8"
  piste: "#eeeef2"
  filet: "#ebebef"
  bord: "#e2e2e8"
  trait: "#8f8f9c"
  encre: "#18181b"
  encre-doux: "#52525b"
  encre-pale: "#6b6b76"
  blanc: "#ffffff"
typography:
  headline:
    fontFamily: "Onest, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: "2rem"
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Onest, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: "1.5rem"
  title-dialog:
    fontFamily: "Onest, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: "1.5rem"
  body:
    fontFamily: "Onest, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.25rem"
    fontFeature: "\"tnum\""
  label:
    fontFamily: "Onest, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: "1rem"
  code:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "0.8125rem"
    fontWeight: 500
rounded:
  champ: "10px"
  carte-utilisateur: "12px"
  carte: "14px"
  dialogue: "16px"
  pilule: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  carte-y: "20px"
  carte-x: "24px"
  page: "32px"
  barre-laterale: "248px"
components:
  button-primary:
    backgroundColor: "{colors.violet-600}"
    textColor: "{colors.blanc}"
    typography: "{typography.body}"
    rounded: "{rounded.pilule}"
    padding: "0 20px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.violet-700}"
  button-secondary:
    backgroundColor: "{colors.blanc}"
    textColor: "{colors.encre}"
    rounded: "{rounded.pilule}"
    padding: "0 20px"
    height: "40px"
  button-secondary-hover:
    backgroundColor: "{colors.perle}"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.blanc}"
    rounded: "{rounded.pilule}"
    padding: "0 20px"
    height: "40px"
  button-danger-hover:
    backgroundColor: "{colors.danger-fonce}"
  button-discret:
    textColor: "{colors.violet-700}"
    rounded: "{rounded.pilule}"
    padding: "0 12px"
    height: "40px"
  button-disabled:
    backgroundColor: "{colors.piste}"
    textColor: "{colors.encre-pale}"
    rounded: "{rounded.pilule}"
  input:
    backgroundColor: "{colors.blanc}"
    textColor: "{colors.encre}"
    typography: "{typography.body}"
    rounded: "{rounded.champ}"
    padding: "8px 12px"
    height: "40px"
  card:
    backgroundColor: "{colors.blanc}"
    rounded: "{rounded.carte}"
    padding: "20px 24px"
  nav-item:
    textColor: "{colors.encre-doux}"
    typography: "{typography.body}"
    rounded: "{rounded.champ}"
    padding: "0 12px"
    height: "40px"
  nav-item-active:
    backgroundColor: "{colors.violet-50}"
    textColor: "{colors.violet-700}"
  pill-succes:
    backgroundColor: "{colors.succes-50}"
    textColor: "{colors.succes}"
    typography: "{typography.label}"
    rounded: "{rounded.pilule}"
    padding: "2px 8px"
  pill-info:
    backgroundColor: "{colors.info-50}"
    textColor: "{colors.info}"
    rounded: "{rounded.pilule}"
    padding: "2px 8px"
  pill-avertissement:
    backgroundColor: "{colors.ambre-50}"
    textColor: "{colors.ambre-texte}"
    rounded: "{rounded.pilule}"
    padding: "2px 8px"
  pill-danger:
    backgroundColor: "{colors.danger-50}"
    textColor: "{colors.danger-fonce}"
    rounded: "{rounded.pilule}"
    padding: "2px 8px"
  pill-encre:
    backgroundColor: "{colors.encre}"
    textColor: "{colors.blanc}"
    rounded: "{rounded.pilule}"
    padding: "2px 8px"
  pill-neutre:
    backgroundColor: "{colors.piste}"
    textColor: "{colors.encre-doux}"
    rounded: "{rounded.pilule}"
    padding: "2px 8px"
---

# Design System: Module AML — Exploitation

## Overview

**Creative North Star: "Le back-office doux"**

Un outil d'exploitation clair et calme, du niveau des bons tableaux SaaS : des cartes blanches aux coins arrondis posées sur un fond gris perle, des filets fins plutôt que des aplats, des boutons en pilule, et des pastilles d'état à point coloré qui disent l'état d'une transaction d'un coup d'œil. L'interface est lue au vidéoprojecteur par un jury puis au bureau par des exploitants : elle reste dense (tableaux à dix colonnes et plus) sans jamais paraître lourde.

La couleur porte du sens et seulement du sens. Le violet signale ce qu'on peut faire (action principale, écran actif, focus) ; l'ambre signale la vigilance ; le rouge est réservé au blocage et aux actions irréversibles ; le vert à la réussite ; le bleu à l'attente. Tout le reste est encre et gris. Une seule animation : l'écran affiché entre en glissant de 6 px.

Le texte visible est en français ; l'outil se nomme « Exploitation » et ne reprend ni logo ni contenu InTouch. Les libellés de filtres et de colonnes suivent le vocabulaire du back-office InTouch et sont fixés (voir Components).

**Key Characteristics:**
- Fond gris perle, cartes blanches rayon 14 px, filets fins, ombres à peine perceptibles.
- Violet pour agir, ambre pour surveiller, rouge pour bloquer ; jamais de couleur décorative.
- Boutons, pastilles, sélecteurs et pagination en pilule ; champs rayon 10 px.
- Barre latérale blanche de 248 px, bande haute sous 1024 px.
- Tableaux restés tableaux : chiffres tabulaires, codes en chasse fixe, pagination côté navigateur.
- Onest seule, trois graisses (400, 500, 600).

## Colors

Une palette neutre gris-encre froide, quatre couleurs sémantiques et un violet d'action.

### Primary
- **Violet d'action** (violet-600): bouton principal, entrée active de la barre latérale (texte violet-700 sur teinte violet-50), anneau de focus, curseur de saisie, tuile « AML » de la marque, segment coché du sélecteur de cible, jauge sous 80 %. Texte blanc dessus à 5,7:1.
- **Violet appuyé** (violet-700): survol du bouton principal, texte des boutons discrets et de l'entrée active.
- **Teintes violettes** (violet-50, violet-100, violet-200): fond de l'entrée active et des messages d'information, halo de focus des champs (violet-100), bordure du bouton « Changer d'utilisateur » (violet-200), pastille d'initiales.

### Secondary
- **Ambre de vigilance** (ambre): point des pastilles d'alerte, jauge de 80 % à 100 % du plafond, petit point sur la tuile de marque.
- **Ambre texte** (ambre-texte) sur **ambre pâle** (ambre-50): pastilles « Alerte » et « Levée demandée », messages d'avertissement, score d'une transaction autorisée qui atteint 100 ou plus (4,8:1).

### Tertiary
- **Rouge de blocage** (danger): pastilles « Bloquée » et « Active » (liste noire), bouton d'action irréversible, part d'une jauge au-delà du plafond, score d'une transaction bloquée, icône des dialogues irréversibles.
- **Rouge appuyé** (danger-fonce) et **rouge pâle** (danger-50): survol du bouton rouge, texte des pastilles et des messages d'erreur, en-tête teinté des cartes d'action irréversible.
- **Vert de réussite** (succes, succes-point, succes-50): pastilles « Réussie » et « Autorisée », messages de succès.
- **Bleu d'attente** (info, info-50): pastille « En attente », pastille « Aperçu ».

### Neutral
- **Gris perle** (perle): fond de page, survol des lignes et des boutons secondaires, fond des champs désactivés.
- **Piste** (piste): rail des jauges, fond du sélecteur segmenté, fond des boutons indisponibles et des pastilles neutres.
- **Filet** (filet): séparateurs de lignes, bord des en-têtes de carte et du pied de pagination.
- **Bord** (bord): contour des cartes, de la carte utilisateur, de la barre latérale.
- **Trait** (trait): contour des champs, des sélecteurs et des boutons secondaires (3:1 au moins sur blanc).
- **Encre** (encre), **encre douce** (encre-doux), **encre pâle** (encre-pale): texte principal, texte secondaire et descriptions, aides, en-têtes de tableau et heures (4,8:1 sur blanc pour la plus pâle).

### Named Rules
**The Couleur-Sens Rule.** Chaque couleur saturée a un seul rôle : violet = agir, ambre = surveiller, rouge = bloquer ou irréversible, vert = réussi, bleu = en attente. Aucune couleur n'est employée pour décorer.

**The Rouge Rare Rule.** Le rouge n'apparaît que pour un blocage, une inscription active en liste noire, un dépassement de plafond ou une action qu'on ne peut pas défaire. Une étape sans effet immédiat (demande de levée) reste neutre.

**The Une Couleur par État Rule.** Un état a la même couleur partout : Réussie et Autorisée vert, En attente bleu, Bloquée rouge, Alerte ambre, Bannissement encre, Échouée et Annulée neutre.

## Typography

**Display Font:** Onest (avec ui-sans-serif, system-ui)
**Body Font:** Onest (avec ui-sans-serif, system-ui)
**Label/Mono Font:** chasse fixe du système (ui-monospace, SFMono-Regular, Menlo, Consolas) pour les codes seulement

**Character:** Une seule famille, ronde et nette, auto-hébergée (latin et latin étendu, graisses 400 à 600). La hiérarchie vient de la taille et de la graisse, jamais de capitales ni de chasse condensée.

### Hierarchy
- **Headline** (600, 24 px, 32 px, interlettrage -0,025em): titre de l'écran, suivi d'une phrase en encre douce limitée à la largeur de lecture.
- **Title** (600, 16 px, 24 px): titre de carte ; 18 px pour le titre d'un dialogue, 20 px pour la carte d'identification.
- **Body** (400 à 600, 14 px, 20 px): tout le contenu, cellules de tableau, champs, boutons (600), entrées de navigation (500). Chiffres tabulaires dans les tableaux.
- **Label** (500, 12 px, 16 px): en-têtes de colonnes en encre pâle, aides sous les champs, pastilles, heures « UTC ».
- **Code** (500, 12 à 13 px, chasse fixe): codes de service, de réseau et de pays, références, codes de règle, identifiants tronqués.

### Named Rules
**The Pas de Capitales Rule.** Aucun texte en capitales ni en surtitre : les libellés sont en casse de phrase. Seuls les codes métier (MTN_CASHOUT, CI, R_CUMUL_JOUR) gardent leurs capitales, en chasse fixe.

**The Chiffres Alignés Rule.** Tout montant, score, taux ou date d'un tableau est en chiffres tabulaires et les colonnes numériques (Montant, Score) sont alignées à droite.

## Layout

Grille à deux colonnes à partir de 1024 px : barre latérale collante de 248 px, puis zone principale (padding 32 px, 20 px sous 640 px) centrée jusqu'à 1680 px. Sous 1024 px, la barre devient une bande haute : la marque, puis les entrées défilant horizontalement avec un fondu à droite, puis l'utilisateur et ses deux actions en icônes.

Chaque écran : titre et phrase, puis une ou plusieurs cartes. Dans une carte, les filtres forment une grille (1 colonne, 2 dès 640 px, 4 dès 1024 px ; la plage de dates occupe deux colonnes), puis la ligne d'actions (bouton principal et « Effacer les filtres » discret), le décompte, le tableau et son pied de pagination, qui touchent les bords de la carte.

Rythme : 4 px de base ; écarts de 16 px entre champs, 24 px de marge entre titre d'écran et carte, carte en 24 px horizontal et 20 px vertical, en-tête de carte en 16 px vertical. Les tableaux alignent leur première et dernière colonne sur le contenu de la carte (24 px) et resserrent les colonnes intérieures (12 px, 8 px au-delà de dix colonnes).

**The Tableau Reste Tableau Rule.** Aucune liste de cartes à la place d'un tableau, même à 390 px : le tableau défile horizontalement, avec un fondu blanc de 40 px sur le bord droit tant qu'il reste des colonnes à droite.

## Elevation & Depth

Système plat à filets : la profondeur vient du contraste blanc sur gris perle et des bords fins. Les ombres sont ambiantes et minimes au repos ; seules les surfaces modales (dialogue, carte d'identification) se soulèvent nettement.

### Shadow Vocabulary
- **Carte** (`box-shadow: 0 1px 2px rgba(24,24,27,0.05)`): toutes les cartes de contenu.
- **Bouton principal** (`box-shadow: 0 1px 2px rgba(91,33,182,0.25)`) et **bouton rouge** (`box-shadow: 0 1px 2px rgba(180,35,24,0.25)`): léger ancrage teinté.
- **Segment coché** (`box-shadow: 0 1px 3px rgba(24,24,27,0.12)`): option choisie du sélecteur segmenté.
- **Carte d'identification** (`box-shadow: 0 12px 32px -12px rgba(24,24,27,0.12)`).
- **Dialogue** (`box-shadow: 0 24px 48px -12px rgba(24,24,27,0.28)`), sur un voile encre à 40 %.

### Named Rules
**The Filet d'abord Rule.** Séparer par un filet (filet ou bord), jamais par une ombre plus forte ; une ombre marquée n'appartient qu'à une surface modale.

## Shapes

Formes douces et cohérentes : pilule (rayon complet) pour tout ce qui se clique ou qualifie (boutons, pastilles, sélecteur segmenté, sélecteur de taille de page, jauges) ; 10 px pour ce qui se remplit ou se sélectionne dans une liste (champs, entrées de navigation, messages, tuile de marque) ; 12 px pour la carte utilisateur ; 14 px pour les cartes et l'état vide (bord en tirets) ; 16 px pour le dialogue et la carte d'identification. Icônes au trait de 1,75 px sur une grille de 24, dessinées pour l'outil.

## Components

### Buttons
Pilules sobres, une seule action principale par zone.
- **Shape:** pilule, hauteur 40 px (36 px dans la pagination).
- **Primary:** violet d'action, texte blanc 14 px semibold, 20 px de padding latéral ; survol violet appuyé.
- **Secondary:** blanc, contour intérieur trait ; survol gris perle.
- **Danger:** rouge de blocage, texte blanc ; survol rouge appuyé. Réservé à l'action qui confirme un effet irréversible.
- **Discret:** texte violet appuyé sans fond, survol teinte violet-50 (« Effacer les filtres », « Afficher »).
- **Indisponible:** ton neutre (fond piste, texte encre pâle, sans ombre ni contour), aucune couleur d'action. **En cours:** la couleur reste, atténuée, avec une roue de chargement.
- **Focus:** contour violet 2 px décalé de 2 px.

### Chips (pastilles d'état)
- **Style:** pilule 12 px medium, fond pâle et texte foncé du même ton, précédée d'un point de 6 px de la couleur pleine.
- **Tons:** succès, info, avertissement, danger, encre (fond encre, point blanc), neutre. Correspondance fixe : Réussie, Autorisée, Effectuée vert ; En attente, Aperçu bleu ; Bloquée, Active rouge ; Alerte, Levée demandée ambre ; Bannissement encre ; Échouée, Annulée, Levée neutre.

### Cards / Containers
- **Corner Style:** 14 px.
- **Background:** blanc sur gris perle.
- **Shadow Strategy:** ombre « Carte » (voir Elevation & Depth).
- **Border:** bord 1 px ; carte d'action irréversible : bord rouge à 25 %, en-tête teinté rouge pâle avec icône d'avertissement ronde et titre rouge appuyé.
- **Internal Padding:** 24 px horizontal, 20 px vertical ; en-tête 16 px vertical, séparé par un filet.

### Inputs / Fields
- **Style:** blanc, bord trait 1 px, rayon 10 px, hauteur 40 px, padding 8 × 12 px, texte 14 px ; libellé 14 px medium au-dessus (6 px d'écart), aide 12 px encre pâle dessous. Listes déroulantes avec chevron au trait de 1,75 px.
- **Focus:** bord violet d'action et halo de 4 px violet-100.
- **Disabled:** fond gris perle.
- **Sélecteur segmenté** (type de cible): rail pilule piste, option cochée en pilule blanche, texte violet, ombre « Segment coché ».

### Navigation
- **Barre latérale:** blanche, filet à droite ; marque en haut (tuile violette 36 px « AML » avec point ambre, « Module AML » et « Exploitation »).
- **Entrées:** icône 20 px + libellé 14 px medium, hauteur 40 px, rayon 10 px, encre douce ; survol gris perle et encre ; active teinte violet-50, texte violet appuyé, `aria-current`.
- **Carte utilisateur:** en bas, bordée, rayon 12 px : initiales sur violet-100, nom, « Connecté », icône de déconnexion, bouton pilule « Changer d'utilisateur » contour violet-200.
- **Mobile:** bande haute, entrées en ligne défilantes avec fondu, utilisateur et actions en icônes.

### Tables
- **En-tête:** 12 px medium encre pâle sur gris perle à 60 %, filets haut et bas.
- **Lignes:** filet entre lignes, survol gris perle à 70 %, contenu aligné en haut ; cellules sur deux niveaux (valeur medium encre, précision 12 px encre douce ou pâle).
- **Colonnes de suivi (fixes):** Destinataire, Montant, Code service, Nom agence, Réseau, Pays, Date, Etat, Verdict, Score, puis Alerte, Motif, Référence (Alertes) ou Référence (Transactions signalées). Score coloré : rouge si bloquée, ambre texte si autorisée à 100 ou plus.
- **Filtres de suivi (fixes):** Date de transaction (du / au), Etat, Pays, Agence, Service, Réseau, Destinataire.
- **Identifiant:** identifiant long tronqué au milieu en chasse fixe 12 px, valeur entière en infobulle et pour les lecteurs d'écran.

### Pagination
Pied de tableau séparé par un filet : Précédent et Suivant (pilules secondaires 36 px) à gauche ; sélecteur pilule « 25 par page » (10, 25, 50, 100) et « Page 1 sur N » à droite. Pagination côté navigateur, retour à la page 1 à chaque nouvelle liste.

### Jauge de plafond
Rail pilule piste de 8 px ; remplissage violet sous 80 %, ambre de 80 % à 100 % ; au-delà, la part dépassée est peinte en rouge après le repère. Repère encre fixe au plafond, placé aux 4/5 de la barre ; taux en 14 px semibold à gauche, rouge s'il dépasse 100 %.

### Dialogue
Dialogue natif rayon 16 px, 560 px au plus : icône ronde (triangle rouge sur rouge pâle pour l'irréversible, information violette pour une étape neutre), titre 18 px, focus initial sur Annuler.

### Messages
Bloc rayon 10 px, padding 12 × 16 px, fond pâle et texte foncé du ton (info violet, succès vert, avertissement ambre, erreur rouge), affiché dans la carte de l'action concernée.

## Do's and Don'ts

### Do:
- **Do** poser chaque contenu dans une carte blanche rayon 14 px sur le fond gris perle (#f6f6f8).
- **Do** réserver le violet d'action (#7c3aed) au bouton principal, à l'entrée active et au focus.
- **Do** montrer chaque état par une pastille à point coloré, avec la couleur fixe de son état.
- **Do** passer en ambre ce qui demande de la vigilance : jauge à 80 % ou plus, score d'une transaction autorisée à 100 ou plus.
- **Do** demander une confirmation dans un dialogue rouge explicite avant toute action irréversible.
- **Do** garder les libellés du back-office InTouch tels quels (Date de transaction, Etat, Pays, Agence, Service, Réseau, Destinataire ; Code service, Nom agence).
- **Do** paginer les listes (10, 25, 50, 100 par page) et signaler par un fondu à droite un tableau qui déborde.
- **Do** donner aux boutons indisponibles un ton neutre (fond piste, texte encre pâle).

### Don't:
- **Don't** revenir aux formes carrées, aux aplats ni aux capitales condensées du monde précédent.
- **Don't** employer le rouge pour une étape sans effet immédiat ni pour décorer.
- **Don't** écrire de surtitre ou de libellé en capitales ; seuls les codes métier gardent leurs capitales.
- **Don't** remplacer un tableau par des cartes empilées, même sur mobile.
- **Don't** reprendre de logo ou de contenu InTouch, ni renommer « Réseau » en « Partenaire » ou « Pays » en « Groupe Réseaux ».
- **Don't** utiliser une bibliothèque d'icônes ou une police système en titre : Onest et des icônes au trait de 1,75 px dessinées pour l'outil.
- **Don't** ajouter d'animation autre que l'entrée de l'écran (280 ms, glissement de 6 px), coupée si l'utilisateur réduit les animations.
