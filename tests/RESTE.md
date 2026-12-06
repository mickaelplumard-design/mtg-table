# Où en est le chantier « cartes entièrement gérées »

État au dernier commit (voir `git log -1`) :

- 25 decks, 1747 cartes, **1639 gérées (94,2 %)** ; uniques 968/1073 (90,2 %)
- **144 points restants** dans `tests/plan-310.md` (départ : 310)
- `node tests/fix-tests.js` → **140 tests, 0 échec**
- `node tests/run-fg.js .` → **92 scénarios, 0 erreur**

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
