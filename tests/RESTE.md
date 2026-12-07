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

Fait depuis (mêmes règles de vérification) :
- **Étape 5** : **Puppeteer Clique** (ramener du cimetière adverse + exil différé),
  **Saw in Half** (deux jetons copies à moitié de force/endurance, arrondi supérieur).
- **Étape 6** : **Persistent Constrictor**, **Auntie Ool** (Ward—Blight 2),
  **Scuzzback Scrounger** (blight facultatif + jeton Trésor), **Karumonix** (Rats révélés),
  **Lasting Tarfire** (marqueur posé ce tour), **Vraska** (poison à neuf, créature → artefact
  Trésor). Motifs génériques ajoutés au moteur : « put a +1/+1 counter on target creature »,
  ward payé en blight, répartition de blessures cible par cible.

Reste des étapes 1 à 6 :
- **Étape 1** : **Breena** ✅ (banc 3 joueurs, condition « le défenseur a plus de vies qu'un autre
  adversaire », pioche de l'attaquant + deux +1/+1 sur une créature de ton choix) et **Khârn** ✅
  (déclencheur « quand tu perds le contrôle », événement `ctrlLost` émis avant le changement de
  contrôle) et le remplacement de Khârn « The Betrayer » ✅ (blessures prévenues, un adversaire
  choisi en prend le contrôle via `addPick` op `kharnGive`, ce qui redéclenche la perte de contrôle).
  **Shelob** ✅ aussi (suivi `c.dmgBy` des blessures par araignée ce tour, jeton copie « artefact
  Food qui perd ses autres types »). Étape 1 TERMINÉE.

  Piège à retenir (Shelob) : quand une carte a un script Forge, `runEffects` prend le chemin Forge
  et ignore les motifs de texte ; `CopyPermanent` avec `Defined$ TriggeredCardLKICopy` +
  `AddTypes/RemoveCardTypes/AddAbilities` n'est pas exécutable, d'où le contournement explicite
  placé dans `runEffects` avant `fgEntry`. Attention aussi : `copyToken` teste l'exception avec
  `/a Food artifact/i` et non `/is a Food artifact/` (« it's a Food… » ne contient pas « is a »).
- **Étape 2** : Captain America, seconde capacité (dégâts = valeur de mana répartis).
- **Étape 3** : Liliana of the Veil (deux piles).
- **Étape 4** : The Key to the Vault, Songbirds' Blessing, Conduit of Worlds,
  Ripples of Undeath, Zara.
- **Étape 5** : Kheru Spellsnatcher, The Ozolith, Oft-Nabbed Goat.
- **Étape 6** : **Ravenloft Adventurer**, **Oft-Nabbed Goat**.

Piste pour Ravenloft (rien n'existe encore) : le remplacement « If a creature an opponent
controls would die, instead exile it and put a hit counter on it » demande (1) un mod lisible
par `parseRuleMods`, (2) un point d'accroche dans le chemin de mort (là où `dies` est émis)
pour exiler au lieu du cimetière, (3) le marqueur nommé `hit` sur la carte exilée, et (4) le
déclencheur d'attaque qui compte les cartes exilées du joueur défenseur avec ce marqueur.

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
