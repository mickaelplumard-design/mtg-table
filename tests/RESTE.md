# Où en est le chantier « cartes entièrement gérées »

État au dernier commit (voir `git log -1`) :

- 25 decks, 1747 cartes ; audit : **40 cartes à problème, 67 fragments**
- `node tests/fix-tests.js` → **206 tests, 0 échec**
- `node tests/run-fg.js .` → **92 scénarios, 0 erreur**
- `node tests/run-cov.js . decks-site.json db-forge.json` → `issues` 91

## Étapes 1 à 6 du plan de départ

- **Étape 1 — TERMINÉE** : Thunderbreak Regent, Hateful Eidolon, Willbreaker, Tergrid,
  **Breena** (banc 3 joueurs, condition de vies, pioche + deux +1/+1 au choix),
  **Khârn the Betrayer** (déclencheur `ctrlLost` émis AVANT le changement de contrôle ;
  remplacement « The Betrayer » : blessures prévenues + adversaire choisi qui en prend le
  contrôle via `addPick` op `kharnGive`), **Shelob** (suivi `c.dmgBy`, jeton copie « artefact
  Food qui perd ses autres types »).
- **Étape 2 — 1/2** : Fury (répartition cible par cible). Reste **Captain America**
  (dégâts = valeur de mana de l'équipement, répartis sur 1 à 3 cibles).
- **Étape 3 — TERMINÉE** : Slaughter the Strong, Planetary Annihilation, Patriarch's Bidding,
  **Liliana of the Veil** (`addMulti` op `piles` puis `addPick` op `pilesPick`).
- **Étape 4 — 3/5** : Expressive Iteration, Tiamat, **The Key to the Vault** (regarder N,
  exiler un non-terrain au choix, lancer gratuit via `mayPlay`), **Ripples of Undeath**
  (meule 3, paie {1} + 3 vies, choix de la carte meulée ; suivi `s.lastMill`).
  Restent **Songbirds' Blessing**, **Conduit of Worlds**, **Zara** (texte reconnu, exécution KO).
- **Étape 5 — TERMINÉE** : Puppeteer Clique, Saw in Half, **Kheru Spellsnatcher**,
  **The Ozolith**, **Oft-Nabbed Goat**.
- **Étape 6 — TERMINÉE** : Persistent Constrictor, Auntie Ool, Scuzzback Scrounger, Karumonix,
  Lasting Tarfire, Vraska, **Ravenloft Adventurer**, **Oft-Nabbed Goat**.

## Chantier « scripts Forge » (les 4 points demandés)

1. **`Effect` + `StaticAbilities`/`MayPlay` — ✅** pont de lancement gratuit depuis l'exil.
2. **`Counter` + `Destination$ Exile` — ✅** `RememberCountered` + `s.lastCountered`.
3. **`ChangesZone` + `PutCounter` — ✅** `Defined`, `EachFromSource$ TriggeredCardLKICopy`, et
   **`HasCounters` évalué en LKI** (`lastCounters`) : sans ça les marqueurs étaient déjà effacés.
4. **`Choices`/`Chooser` — ✅** `GenericChoice` adressé au joueur désigné (`Defined$ Opponent`),
   `UnlessCost$ Sac<N/filtre>` (op `fgUnlessSac`), `UnlessPayer$ Remembered` accepté.
   Test de bout en bout : **Torment of Hailfire** (X=1 → l'adversaire choisit, paie ou subit).

Outils de diagnostic (à réutiliser) : `MT.Rules._fg.fgWhy(sc, ref)` donne la **raison exacte**
du refus d'une chaîne ; `fgScript` / `fgEntry` sont exportés pour reconstruire un cas.

Bugs de robustesse corrigés au passage : `fgAmount` ne plante plus sur une valeur non
numérique ; un `case 'GenericChoice'` en double a été supprimé.

## Mécanique « octroi de capacité citée » (juin 2026)

`grantLine()` (analyse) + `gselOk()` + `fgGrant(s)` (recopie à chaque passe, appelée dans `sba` juste
avant `fgTypes`) : une ligne « X has/gains "…" » pose `c.grantTxt` sur la carte visée, et `info()`
ajoute ce texte à `f.text` (clé de cache `#g…`). Les mots-clés de la même ligne vont dans `permKw`
(retirés quand la source part). Débloque **Thornbite Staff** (équipée) et **Mari, the Killing Quill**
(subtypes + contact mortel), **Whisperwood Elemental** (octroi temporaire à toutes tes créatures
face visible) et **The Pride of Hull Clade** (+1/+0, capacité citée et attaque malgré le défenseur).

Octroi **temporaire** : champ `c.grantTmp` (texte ajouté à `f.text`, clé de cache `#t…`), posé par
les effets et **effacé dans `finishCleanup`**, à côté du `cloneEot` existant — couvert par un test.

**Faire avancer un tour dans un test** : `H.nextTurn(s)`. Il pose `skipTurn` pour le joueur actif
(sinon la déclaration d'attaquants bloque : `s.prio` vaut `null` à cette étape et rien ne repart)
puis passe jusqu'au tour suivant, en répondant aux choix. Sans `skipTurn`, les `pass` tournent en
boucle indéfiniment à l'étape `attackers`.

## Lot « 45 cartes à fragment unique » — 23 livrées

Ajoutées depuis : **Lozhan** (blessures = valeur de mana, cible non-commandant), **Light-Paws**
(recherche d'Aura ≤ valeur de mana, nom différent, attachée au même permanent), **Ink-Eyes**
(carte du cimetière adverse sous ton contrôle — lire `it.targets[0]`, `tCard()` ne rend pas une
carte au cimetière), **Don Andres** (`notOwned` : owner ≠ ctrl), **Likeness Looter** et
**Sarkhan** (copies, `copyOf` + `cloneEot`), **Kamiz** (choix d'une attaquante de force
inférieure → double initiative), **Pain for All** (voir piège de normalisation ci-dessous),
**Ram Through** (excédent de piétinement), **Killian** (`costLessTgtCreature`, réduction dans
`planPay`), **Zirda** (`costLessAbil`, plafond « pas moins d'un mana »), **Fury** (ligne Evoke
reconnue, coût alternatif déjà géré).

**Exil lié** : `c.linkedExile` (liste d'ids) existe déjà (Grasp of Fate). Pour « tu peux jouer les
cartes exilées avec ~ » (Evendo Brushrazer), l'alternative de lancement est ajoutée dans la branche
`loc.zone === 'exile'` de `castCheck0`, conditionnée par le statique `playLinked` (+ `myTurn`,
`needsSac`). Les sacrifices de permanents **non-jeton** sont déjà suivis par le moteur :
`s.players[pid].sacNTn` (renseigné sur `F:Sacrificed`, ignoré si `ctx.card.token`).

**Choix (`pick`) — corrigé** : `answerPick` nettoyait *toute* valeur comme une saisie libre
(`replace(/[^A-Za-zÀ-ÿ' -]/g)` puis capitalisation), ce qui transformait un identifiant en lettre
(`c2` → `C`, `sTest` → `STest`) : la carte ou la capacité désignée n'était alors jamais retrouvée.
Désormais le nettoyage ne s'applique **que si la valeur ne correspond pas exactement à une option**
(`if (!(ch.options || []).includes(value))`). Les identifiants arrivent intacts : comparer
directement (`x.sid === value`). C'est ce qui débloquait « manifest dread ».

**Pour tester un coût** : engager les terrains avec `H.act(s, pid, { type: 'tapMana', id })`
**avant** de lancer ; sans ça le moteur répond « Pas assez de mana » (comportement correct).
Attention aussi : la **première** capacité listée d'un permanent est souvent celle qui produit du
mana — vérifier `idx` et le champ `mana` avant de tester une activation (piège rencontré sur
Nesting Grounds).

## Lot « 45 cartes à fragment unique » — 11 premières livrées

Lagomos (compteur `s.diedT` de morts par tour + condition d'activation), Stuffy Doll
(`choosePlayerOnEnter`), Conduit of Worlds (lancer depuis le cimetière si aucun sort lancé),
Alexios (`mustAttack` + `cantSac` filtré au centre + `noAtkOwner`), Terror of the Peaks
(`taxTarget` payé au lancement, refus si la vie manque), Caduceus (statique `att` conditionnée
`minLife` + `preventAll`), Sting (`condBlocking` + mots-clés lus via `kwOf → fx`),
Nesting Grounds (déplacement de marqueur avec choix du type), Triskaidekaphile (13 cartes =
victoire), Kiora (jeton nommé facultatif), **Pain for All** (blessures = force de la créature
enchantée).

## Fait hors plan (cette session)

Ravenloft Adventurer, Vraska, Scroll of Fate (manifeste la carte de main choisie),
Promise of Loyalty (marqueur « vow » + sacrifice des autres + interdiction d'attaque appliquée),
The Key to the Vault, Ripples of Undeath, Kheru, The Ozolith, Oft-Nabbed Goat, Breena,
Shelob, Khârn, Liliana.

## Reste à faire, par mécanique

- **Zara, Renegade Recruiter** — texte reconnu, mais **c'est un déclencheur FORGE** (`F:Attacks`) :
  mes motifs de texte ne s'exécutent donc jamais (vérifié : la pile reste vide, `lookHand` nul).
  Il faut traiter `F:Attacks` + ses SVar (`LookAt`/`Dig` puis `ChangeZone` avec
  `Tapped$ True` et `TokenAttacking`), pas le texte. C'est le même famille que le point 4.
- **Stuffy Doll** — « As CARDNAME enters, choose a player » : choix à l'arrivée, non branché.
- **Kamiz, Obscura Oculus** — « choose another attacking creature with lesser power ».
- **Jin Sakai**, **Eventide's Shadow** — retrait de marqueurs sur plusieurs permanents.
- **Songbirds' Blessing** — révéler jusqu'à un Aura, la mettre en jeu attachée ou en main.
- **Conduit of Worlds** — jouer des terrains depuis le cimetière + lancer une carte du cimetière.
- **Captain America** — dégâts égaux à la valeur de mana de l'équipement répartis 1 à 3 cibles ;
  et « au début du combat, attacher un équipement ».
- 27 des 67 cartes restantes n'ont qu'un fragment de type **statique (O)** :
  `Teferi's Puzzle Box`, `Serra's Emissary`, `Zirda`, `Caduceus`, `Nissa, Leyline Tamer`,
  `Way of the Necromancer`…

## Pièges rencontrés (à ne pas réapprendre)

- une ligne de déclencheur n'existe que si `parseTriggers` la comprend ; le script Forge ne
  fournit que l'effet ;
- pour « une créature devient la cible », ajouter le porteur du déclencheur aux candidats dans
  `fire()` (SELF ne contient que la carte ciblée) ; idem pour `attacks`/`dies` avec `f.breena`,
  `f.oppCtl`, `f.shelob` ;
- dans `answerPick`, **retourner `true`** sinon le choix reste en attente et se rejoue ;
- l'effet arrive découpé par « · » quand la carte est traitée en « manuel » ;
- **quand une carte a un script Forge, `runEffects` prend le chemin Forge et ignore les motifs
  de texte** ; un motif qui ne sert qu'à la couverture sans rien exécuter est du maquillage ;
- `H.add(..., 'battlefield')` n'émet **aucun** événement `ChangesZone` : piège de test ;
- **le texte est normalisé AVANT d'être confronté aux motifs** : « deals damage equal to its
  power » devient « deals **0** damage ». Un motif qui capture un montant lira donc `0`. Il faut
  trancher sur `info(s.db, c).text` (texte d'origine), pas sur la phrase transformée — c'est ce qui
  bloquait Pain for All et probablement Ram Through / Lozhan ;
- quand une carte a un script Forge, son déclencheur peut être en `F:…` (ex. Zara `F:Attacks`) :
  les motifs de texte ne s'exécutent alors jamais, il faut traiter le chemin Forge ;
- `copyToken` teste l'exception en `/a Food artifact/i` (« it's a Food… » ne contient pas « is a ») ;
- un choix se répond avec `{ type: 'choose', cid, value }` (et non `answer`).

## Méthode

- Un lot = une carte ou une mécanique, un test de comportement, la sortie des tests relue
  **en entier** avant `commit` + `push`.
- Toujours vérifier si le **test** est faux avant de toucher au moteur.
- Les conditions « If you control … » sont traitées **avant** la boucle de motifs (bloc `ifc`).
- Pour un effet différé, pousser un champ dans `s.delayed` et le traiter dans le hook
  correspondant (`enter` pour une phase, `resolveAttackDelayed` pour une attaque).
- Un test qui échoue mais dont la cause est comprise se **retire** du dépôt (suite verte) et se
  documente ici ; jamais une assertion complaisante.
- La fiche `mtg-table-web-game` contient le détail des pièges du harnais.
