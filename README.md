# Magic entre amis

Site gratuit pour jouer Ã  Magic entre amis avec ses propres decks (cartes en franÃ§ais via Scryfall).
Aucun serveur Ã  faire tourner : les joueurs se connectent directement entre eux (WebRTC / PeerJS).

## Site en ligne

https://mickaelplumard-design.github.io/mtg-table/ (GitHub Pages, gratuit, mises Ã  jour illimitÃ©es).

Mettre Ã  jour : `deploy.ps1` (PowerShell, rien Ã  installer) envoie le site sur le dÃ©pÃ´t GitHub `mtg-table`
en un seul commit et active Pages si besoin. Il lit le jeton dans la variable d'environnement `GITHUB_TOKEN`
(jeton Â« classic Â» avec `public_repo`). En ligne 1 Ã  2 minutes aprÃ¨s.

Bugs : le bouton ðŸž (en partie et dans le salon) envoie la description, le journal et les cartes en jeu
Ã  un formulaire Google. `bugs.ps1` affiche les signalements (`-Depuis 2026-12-10`, `-Court`).

## Jouer

- L'hÃ´te clique sur Â« CrÃ©er une partie Â» puis envoie le lien d'invitation.
- Chacun importe son deck (liste Moxfield, Archidekt, MTGO, Arena ; noms FR ou EN) et le choisit.
- BibliothÃ¨que de decks commune : chaque deck importÃ© est publiÃ© (version abrÃ©gÃ©e : noms des cartes, commandant)
  dans le formulaire Google du site, et chacun relit la feuille (toutes les 5 min). Les decks de Micka sont donc
  disponibles mÃªme quand Micka n'est pas lÃ  ; les cartes sont rechargÃ©es depuis Scryfall au moment de choisir le deck.
  Filtre : Â« Mes decks Â» (par dÃ©faut), Â« Tous les decks Â», Â« Decks de Yuuki Â»â€¦
  PropriÃ©tÃ© par pseudo : un deck appartient au pseudo qui l'a publiÃ© en premier (lignes Â« #DECK v2 Â») ;
  avec le mÃªme pseudo (sur n'importe quel appareil), on le voit dans Â« Mes decks Â» et on peut le supprimer.
  Les modifications venant d'un autre pseudo sont ignorÃ©es. En salle, les decks se copient aussi entre joueurs.
- Format choisi par l'hÃ´te : Â« Duel Â» (20 PV, le premier joueur ne pioche pas) ou Â« Multi Â» (40 PV, le premier pioche).
  Par dÃ©faut : Duel Ã  2 joueurs, Multi Ã  3 ou plus. Cases Â« 1er mulligan gratuit Â» / Â« Tous les mulligans gratuits Â».
- DÃ©but de partie : chacun lance un dÃ©, le plus petit rÃ©sultat choisit s'il commence ; puis les mulligans (le premier est gratuit).
- Import : case Â« Commandant Â» Ã  part (un par ligne, deux avec partenaire / passÃ© / amis pour toujours / compagnon du Docteur),
  puis les 99 (ou 98) autres cartes. VÃ©rifiÃ© Ã  l'import : commandant lÃ©gendaire, paire valide, 100 cartes, pas de doublon
  (sauf terrains de base et Â« any number of cards named Â»). On peut importer quand mÃªme aprÃ¨s l'avertissement.
- Format Commander (30 ou 40 PV, ou decks avec commandant) : chaque deck doit avoir un commandant (bouton ðŸ‘‘), sinon la partie ne se lance pas.
- Clic droit sur une zone vide de son plateau â†’ Â« ðŸ§¹ RÃ©organiser mon plateau Â» : crÃ©atures en haut,
  artefacts / enchantements / autres au milieu, terrains alignÃ©s en bas (les engagÃ©s empilÃ©s Ã  gauche).
- CapacitÃ©s Â« you may â€¦ Â» (Â« vous pouvez Â») : le moteur demande Oui / Non au joueur.
- Clic droit sur une de ses cartes â†’ Â« ðŸŽ¨ Changer l'illustration Â» : choix gardÃ© pour toutes ses parties.
- Les cartes restÃ©es en anglais sont retraduites automatiquement quand on choisit le deck.
  Celles qui n'existent pas en franÃ§ais (Black Lotusâ€¦) : traduction automatique (Google Traduction, gratuit)
  affichÃ©e par-dessus le texte au survol et dans l'aperÃ§u, avec un bouton Â« Voir en anglais / en franÃ§ais Â».
- Accueil : liste Â« Parties en cours Â» (salles ouvertes â†’ Rejoindre ; parties en cours â†’ ðŸ‘ Regarder en spectateur,
  mains cachÃ©es). Les hÃ´tes s'annoncent toutes les 2 minutes sur ntfy.sh (gratuit, sans compte : code, pseudos, phase).
- L'hÃ´te lance la partie. Si l'hÃ´te ferme son onglet, la partie se met en pause : elle reste dans Â« Parties en cours Â»
  chez lui (Â« ta partie Â», 14 jours, plusieurs Ã  la fois) avec Â« Reprendre Â» ou ðŸ—‘ ; les autres se reconnectent tout seuls.
- Une salle inactive disparaÃ®t de la liste publique (salon sans autre joueur depuis 30 min, ou aucune action depuis 1 h)
  et y revient dÃ¨s qu'il se passe quelque chose.
- Bouton Â« ? Â» en jeu : liste des commandes et raccourcis.

## Moteur de rÃ¨gles (`js/rules.js`)

Le moteur lit le texte Oracle anglais des cartes :
- tour automatique (dÃ©gagement, pioche, phases), prioritÃ© et pile ;
- mana : coÃ»ts vÃ©rifiÃ©s et payÃ©s automatiquement avec les terrains et sources de mana (hybride, phyrexian, X,
  taxe de commandant), rÃ©serve de mana qui se vide Ã  chaque Ã©tape ; les cartes jouables sont entourÃ©es de vert ;
- rÃ¨gles de timing : un terrain par tour, rituels / crÃ©atures / Ã©quipement / loyautÃ© seulement en phase principale pile vide,
  pioche uniquement Ã  l'Ã©tape de pioche (le premier joueur ne pioche pas en duel), dÃ©fausse jusqu'Ã  7 en fin de tour ;
- rÃ¨gle des lÃ©gendaires, retour du commandant en zone de commandement, dÃ©faite en piochant dans une bibliothÃ¨que vide,
  sacrifices et dÃ©fausses au choix du joueur ;
- cartes qui modifient les rÃ¨gles reconnues automatiquement : terrains supplÃ©mentaires (permanents, sorts, capacitÃ©s
  d'arrivÃ©e), flash pour tous les sorts, pas / autre taille maximale de main, jouer depuis le dessus de la bibliothÃ¨que,
  terrains depuis le cimetiÃ¨re, flashback, rÃ©ductions et taxes de coÃ»t, pioche supplÃ©mentaire (Â« si ~ est dÃ©gagÃ© Â») ;
  le reste passe par clic droit â†’ Â« âœ¨ Autre effet de carteâ€¦ Â» ;
- bulle Â« Rappels Â» (ce qu'il ne faut pas oublier) : terrain pas encore jouÃ©, coÃ»ts rÃ©duits / sorts gratuits en main,
  capacitÃ©s dÃ©clenchÃ©es de masse de tes permanents (Â« quand un Dragon attaqueâ€¦ Â»), crÃ©atures prÃªtes Ã  attaquer,
  capacitÃ©s de planeswalker, mana qui va se perdre, dÃ©fausse Ã  prÃ©voir, effets Ã  faire Ã  la main, effets actifs ;
- combat : attaquants, bloqueurs, blessures et points de vie calculÃ©s (vol, portÃ©e, piÃ©tinement, contact mortel,
  lien de vie, initiative, double initiative, vigilance, menace, infection, mal d'invocation, dÃ©fenseur) ;
  les bloqueurs possibles clignotent en bleu, puis les attaquants que le bloqueur choisi peut bloquer ;
- jetons crÃ©Ã©s par le moteur : illustration cherchÃ©e automatiquement sur Scryfall (sinon aperÃ§u en texte au survol) ;
- actions basÃ©es sur l'Ã©tat : crÃ©atures mortes, dÃ©faite Ã  0 PV, 10 poisons ou 21 blessures de commandant ;
- capacitÃ©s dÃ©clenchÃ©es courantes (arrivÃ©e, mort, attaque, entretien, fin de tour, Â« chaque fois que vous lancez Â»,
  gain de vie, arrivÃ©e d'une crÃ©ature ou d'un terrainâ€¦) ;
- effets simples rÃ©solus automatiquement : blessures, gain et perte de vie, pioche, destruction, exil, renvoi en main,
  contresort, +X/+X, marqueurs, jetons, regard, meule, rechercheâ€¦
- Â« peut payer {X}, sinonâ€¦ Â» / Â« Ã  moins que â€¦ paie Â» (DÃ®me Ã©touffante, Ã‰tude rhystique) : question au joueur concernÃ© ;
- recherche dans la bibliothÃ¨que guidÃ©e (cartes valides surlignÃ©es, filtre Â« seulement les cartes valides Â») ;
- monarque, initiative (Undercity), donjons (choix des salles, effets appliquÃ©s), ascend / bÃ©nÃ©diction de la citÃ© ;
- Â« devient la cible d'un sort Â», coÃ»ts en points de vie (fetchs), Â« choisissez un type de crÃ©ature Â» (Incubateur d'Urza),
  rÃ©ductions de coÃ»t (Ã©minence depuis la zone de commandement, type choisi) ;
- jetons cherchables en franÃ§ais (Â« trÃ©sor Â», Â« soldat Â», Â« nourriture Â»â€¦).
Ce qui n'est pas reconnu est signalÃ© par âœ‹ dans le journal.

RÃ¨gles strictes (option de l'hÃ´te, activÃ©e par dÃ©faut) : pas d'engagement / dÃ©gagement ou de retour en main Â« gratuit Â».
Les corrections passent par clic droit â†’ Â« âœ‹ Correction manuelleâ€¦ Â», signalÃ©es Ã  tous.
Â« â†¶ Annuler Â» (Ctrl+Z) revient sur sa derniÃ¨re action, avec l'accord des autres joueurs.

## Tester sur son PC

`serve.ps1` lance un petit serveur local sur http://localhost:8080 (PowerShell, rien Ã  installer).

## Fichiers

- `js/state.js` : Ã©tat de la partie et actions (exÃ©cutÃ© chez l'hÃ´te).
- `js/net.js` : connexion pair Ã  pair (et synchro des decks).
- `js/lib.js` : bibliothÃ¨que de decks partagÃ©e (IndexedDB).
- `js/deck.js` : lecture des listes et rÃ©cupÃ©ration des cartes franÃ§aises sur Scryfall.
- `js/app.js` : interface.

Projet de fans, non affiliÃ© Ã  Wizards of the Coast. Images et donnÃ©es des cartes : Scryfall.
