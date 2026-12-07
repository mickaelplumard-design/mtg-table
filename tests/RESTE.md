# Où en est le chantier « cartes entièrement gérées »

État au dernier commit (voir `git log -1`) :

- 25 decks, 1747 cartes, **1653 gérées (94,6 %)** ; uniques 980/1073 (91,3 %)
- **130 points restants** dans `tests/plan-310.md` (départ : 310)
- `node tests/fix-tests.js` → **155 tests, 0 échec**
- `node tests/run-fg.js .` → **92 scénarios, 0 erreur**

## Session « étapes 1 à 6 » — état

Fait (tests de comportement à chaque carte) :
- **Étape 1 (déclencheurs)** : Thunderbreak Regent, Hateful Eidolon, Willbreaker (gain de
  contrôle), Tergrid (sacrifice/défausse adverse). Restent **Breena** (3 joueurs),
  **Shelob** (copie de jeton « Food »), **Khârn** (« quand tu perds le contrôle »).
- **Étape 2 (répartition)** : Fury (montant demandé cible par cible). Reste
  **Captain America** (seconde capacité). Piège corrigé : les branches à effet
  s'exécutaient en double pendant la passe à blanc de `runEffects` (`it.dry`).
- **Étape 3 (chaque joueur choisit)** : Slaughter the Strong, Planetary Annihilation,
  Patriarch's Bidding. Reste **Liliana of the Veil** (les deux piles).
- **Étape 4 (fouille guidée)** : Expressive Iteration, Tiamat. Restent
  **The Key to the Vault**, **Songbirds' Blessing**, **Conduit of Worlds**,
  **Ripples of Undeath**, **Zara**.

Non commencé : **étape 5** (effets différés liés : Puppeteer Clique, Kheru Spellsnatcher,
Saw in Half, The Ozolith, Oft-Nabbed Goat) et **étape 6** (compteurs nommés + Ward—Blight :
Auntie Ool, Scuzzback, Lasting Tarfire, Vraska, Ravenloft, Karumonix).

Pièges rencontrés (à ne pas réapprendre) :
- une ligne de déclencheur n'existe que si `parseTriggers` la comprend : le script Forge
  ne fait que fournir l'effet ;
- pour « une créature/un dragon devient la cible », il faut ajouter le porteur du
  déclencheur aux candidats dans `fire()` (SELF ne contient que la carte ciblée) ;
- dans `answerPick`, **retourner `true`** sinon le choix reste en attente et se rejoue ;
- l'effet arrive découpé par « · » quand la carte est traitée en « manuel ».

## Les trois familles de ce qui reste

1. **Fragments d'analyseur** — bouts de phrase découpés dans une carte dont l'effet
   principal est déjà géré (« each player », « round up each time », « you draw cards »,
   « exile one of them », « paradigm », « repeat this process any number of times »).
   **Ne pas ajouter de motif vide pour les faire disparaître** : ça maquille le compteur
   sans rien faire fonctionner. À trier et à documenter comme tels.

2. **Mesure à corriger** — mécanique déjà implémentée et testée, mais que l'analyseur ne
   reconnaît pas (cas de Chainweb Aracnir, lot 71). Légitime, mais ce n'est pas du code.

3. **Vraies cartes à faire** — gros morceaux :
   - **Opposition Agent** (2 decks) : contrôler la recherche adverse, exiler les cartes trouvées.
   - **Gemstone Caverns** (2 decks) : mécanique de main de départ, avant le début de partie.
   - **Saw in Half** : moitié de force/endurance arrondie au supérieur, jetons copies.
   - **Breena** : comparer les vies entre deux adversaires (nécessite 3 joueurs au test).
   - **Auntie Ool** : Ward payée en 2 marqueurs -1/-1 sur ses propres créatures.
   - **Ink-Eyes** / **Clique de marionnettiste** : choix dans la main ou le cimetière adverse.

## Méthode (validée par 95 lots)

- Un lot = une carte ou une mécanique, un test de comportement, une sortie de tests relue
  **en entier** avant `commit` + `push`.
- Toujours vérifier si le **test** est faux avant de toucher au moteur.
- Les conditions « If you control … » sont traitées **avant** la boucle de motifs (bloc `ifc`).
- Pour un effet différé, pousser un champ dans `s.delayed` et le traiter dans le hook
  correspondant (`enter` pour une phase, `resolveAttackDelayed` pour une attaque).
- Un `/skill` utile : la fiche `mtg-table-web-game` contient le détail des pièges du harnais.
