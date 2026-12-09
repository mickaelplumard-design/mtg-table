# Magic entre amis — notes pour Claude

Site statique (HTML/CSS/JS sans build) de table Magic en ligne entre amis, en français. Utilisateur francophone :
répondre en français, réponses courtes. README.md = liste détaillée des fonctionnalités (ne le lire qu'au besoin).

## Collaboration Hermès ⇄ Claude Code (à lire avant de toucher au code)

**Le dépôt GitHub `mickaelplumard-design/mtg-table` (branche `main`) est la seule source de vérité.**
Il peut exister plusieurs clones (VPS d'Hermès, PC de Mickaël) ; c'est le dépôt qui arbitre.

### Synchronisation (règle dure, sans exception)
- **Toute demande commence par `git pull --rebase`**, avant même de lire un fichier — y compris quand la demande paraît
  triviale ou porte sur un seul fichier. Hermès pousse à la fin de chaque lot : travailler sur une copie en retard fait
  rapporter des bugs déjà corrigés et mesurer un harnais qui n'existe plus.
- Vérifier ensuite `git log --oneline -1` et citer le hash dans la réponse : c'est la preuve de ce qui a été testé.
- **Après avoir travaillé** : `node tests/fix-tests.js` doit être vert (le chiffre monte à chaque lot),
  puis `git commit` + `git push`. Un `push` sur `main` **met le site en ligne immédiatement** (GitHub Pages, ~1 min).
- Hermès applique la même règle de son côté et pousse immédiatement : personne ne garde un commit en local.
- **Si le pull échoue** (`cannot pull with rebase: You have unstaged changes`, ou un commit local en avance) :
  **ne rien stasher, ne rien supprimer, ne pas continuer sur une copie périmée.** Commiter le travail en cours sur
  une branche dédiée (`git checkout -b claude/en-cours`), la pousser (`git push -u origin claude/en-cours`), revenir
  sur `main` rebasé, puis le dire dans la réponse : le travail est conservé et Hermès le voit.
- Pour une modification risquée du moteur : branche dédiée (`claude/<sujet>`) et PR, pas de push direct sur `main`.
- **Ne jamais relancer `deploy.ps1`** : cet ancien script (il vivait dans le dossier Drive `H:\\Mon Drive\\MTG\\mtg-table`)
  remplaçait tout le contenu du dépôt (perte de `tests/`, `js/bot.js`, des commits). Il n'existe plus et son dossier est
  abandonné : le dépôt de travail est **`C:\\dev\\mtg-table`**. La mise en ligne se fait par `git push`.

### Qui touche quoi (pour éviter les collisions)
- **Hermès** : `js/rules.js`, `js/state.js`, `tests/fix-tests.js` (moteur et tests de comportement) — un lot = un thème = un commit.
- **Claude Code** : documentation, outillage (`tests/*.js` hors `fix-tests.js`, `README.md`, `CLAUDE.md`), analyse, et
  corrections ciblées **après accord**. Toute intervention dans `rules.js` se fait sur une branche, avec les tests verts.
- En cas de doute : demander à Mickaël plutôt que de modifier un fichier hors de son périmètre.

### Tests exécutables sous Windows (Node 26, sans bash)
- `node tests/fix-tests.js` → suite de comportement (350 tests). **C'est le juge de paix.**
- `node tests/selfplay.js` → gauntlet des 25 decks ; `node tests/selfplay.js "Kadina" "Brago"` → un seul duel ;
  `node tests/selfplay.js "Kadina" "Brago" 30` → 30 tours max. Portable (racine déduite de `__dirname`).
  Garde-fou : 20 s par partie (`SELFPLAY_MAXMS`), 6 000 actions. Combat déclaré à l'étape `attackers` (attack + confirmAttack),
  pas de bloqueurs, arrêt dès qu'un joueur a `lost` (colonne « gagnant »). Choix toujours la 1re option : il mesure les
  plantages et les cartes « ✋ », pas vraiment la force d'un deck.
- `node tests/cast-all.js` → autres vérifications ponctuelles.
- Les scripts `*.sh` (dont `verifier.sh` du skill Hermès) **ne tournent pas sous Windows** : ne pas conclure « tout va bien » sans `fix-tests.js`.

### Conventions de commit
`Lot NN : <carte ou mécanique> — <effet réel>. N tests OK, couverture X %, N cartes restantes.`
Le compteur de lots est tenu par Hermès (dernier en date : **lot 86**). Un nouveau lot prend le suivant.

## Fichiers
- `js/state.js` : état de partie, `apply(s, pid, action)` (actions, mulligan, historique), placement (`autoPlace`).
- `js/rules.js` : moteur de règles par motifs sur le texte Oracle (`applyEffects`, `castCheck`, `activateCheck`,
  `setTargets`/`targetLegal`, combat `combatDamage`, arrêts auto `shouldAutoPass`). Gros fichier : chercher avec Grep.
- `js/app.js` : interface (salon, partie, menus, lexique `renderLex`). Gros fichier : Grep, ne pas tout lire.
- `js/net.js` (PeerJS), `js/deck.js`, `js/lib.js`, `js/community.js`, `js/ask.js` (onglet Questions → relais Gemini
  `relais/gemini-worker.js`), `js/lexicon.js` + `js/lexicon-smf.js` (lexique, définitions réécrites, pas copiées).

## Forge (GPLv3, site sous GPLv3 aussi)
- Chaque carte d'un deck porte `db[key].forge` : son script Forge (lu sur le dépôt GitHub de Forge par `addForge` dans deck.js,
  à l'import et en arrière-plan au chargement pour les decks existants). `js/forge-names.json` = noms de fichiers irréguliers.
- rules.js `forgeTriggers` : si Forge décrit entièrement une ligne de déclencheur (modes/paramètres connus : `FG_MODES`,
  `FG_PARAMS`, filtres `fgKnown`), il remplace la lecture par motifs ; événements `F:<Mode>` déclenchés par `fire`.
- Effets : rules.js `runEffects` (résolution) → texte Oracle, sinon `forgeRun` si `fgChainOk` (API `FG_API`, params `FG_BASE`,
  quantités `fgAmountOk`, jetons `fgToken` + `FG_CTYPES`). Mémoire Forge : `card.fgMem`. Couverture : `COV.run(f, 'db-forge.json')`
  (tests/db-forge.json = db.json + scripts de la copie locale, généré par scratchpad mkdb.js).
- Fait : conditions, Charm/Dig/Animate/Earthbend/RepeatEach…, cibles cimetière (startZonePick), choix asynchrones (fgWait/fgDone),
  événements groupés (s.fgEvt, « Once »), statiques Forge Continuous + ReduceCost/RaiseCost (forgeStatics → info().fgCov / rmods).
  Diagnostic : tests/why.js `WHY()` (window.WHYF filtre) ; scénarios : tests/fgtest.js `FGT([noms])`.
  Lot 3 : Effect (fgEff → mayPlay / kwTemp / s.fgEff flash), emblèmes et DelayedTrigger = pseudo-cartes sans zone
  (s.fgEmb, card.fgTrig, card.emblem), ChooseType (op fgType → card.chosenType), Clone (copyOf + cloneEot), UnlessCost (op fgUnless),
  statiques fgcb (CantBlockBy → canBlockAtt), fgmana (manaUnits), fgTop (ruleMods), fgharm (Panharmonicon dans fire).
  Lot 4 : emblèmes en puces (app.js playerCtrsHTML, data-emb → zoom), statiques fgty (fgTypes dans sba → card.tyMod lu par info()),
  fgcda (fgSetPT dans pt()), fgnc (fgNoCast dans castCheck0), Ward accordé (fgWard), RollDice (it.lastRoll), lignes R: (sc.repl →
  fgRepl → statique fgrep ; fgRepls/fgApplyN dans gainLife, dealDamage, addCtr, makeTokens, onEnter).
  Lot 5 : prévention (fgRepl → rp.prevent, fgApplyN → 0), Moved→Graveyard exil (gyRepl appelé par state.moveCard, dieWord),
  c.gyFromBf (Count$ThisTurnEntered…, ThisTurnEnteredFrom_Battlefield), Defined « ValidGraveyard … », Count$Valid…$GreatestCardPower.
  Lot 6 : « When you do, » → capacité réflexive (applyEffects, cibles déjà choisies reprises), c.atkTurn (attackedThisTurn),
  F:Phase porte pid, Hand→Library bottom (startZonePick dest 'bottom'), gyRepl aussi dans state.placeCard (sorts) + zone library/shuffle
  + sub (gyReplSub), RememberedLKI$Valid…$CardToughness, ChangeType IsRemembered → addMulti op fgRemPick (fgNoRem).
  Lot 7 : handAlts/altParse (coûts alternatifs depuis la main, opts.hAlt/pick, c.evoked), delve/improvise/affinité (rmods),
  copySpell (it.copy, sans carte) + storm, manaUnits = manaUnits0 + rmods tapBonus, op mayPay (« you may pay … If you do »),
  extort, searchPick dest 'cast' (byEffect), op fgGyT (cible dans un cimetière quelconque → suite de la chaîne Forge),
  emblèmes fgCont (lus par fx), c.lmods (Pump Duration, nettoyé au changement de tour), Condition PlayerTurn, ValidAttackers.
  Lot 8 : mots-clés déclencheurs écrits en texte de rappel dans parseTriggers (Annihilator/Mobilize/Vanishing), rmods suspend
  (specialAct) / fabricate / evolve (onEnter) / cascade (cast) / otherUntap / landsUntapped / noop, revealUntil (cascade +
  « discover N », op revealCast), kickN (multikicker, opts.kick nombre), s.turn.extraCombat (enter main2 → bcombat),
  p.search.hold/then (la suite du texte attend la fin d'un startDig dest 'top'), lastTok = jetons créés par la phrase.
  Lot 9 : ops de pile suspTick/suspCast/cascade/unearth/cycle/embalm/eternalize/reanimSac, item.once + onceDone
  (« only once each turn »), manaRider, rmods fgSacMana/fgSelfReduce/fgEscape/lifeMV, ReplaceToken (makeTokens),
  GY_AURA (Animate Dead), BRAIDS_RE, plan.need → manaRider choisit la capacité de mana (painlands), op delve (choix + paiement différé), op castAmong, it.tOwner (ownerTOk). Lot 10 : s.extraTurns (newTurn), op fgPick (couleur/joueur/nombre), it.fgRef (ImmediateTrigger → fgEntry), explore/connive (conniveEnd). Lot 11 : tapSet (F:Taps/Untaps), déclencheurs Static (mana) résolus dans fire, fgPlay, ops fgCard/fgChoice, c.goads + rmod mustAttack (confirmAttack), c.fgSv (StoreSVar lu par fgAmount). Lot 12 : fgStat(s, mode, {card|pid}) pour statiques simples (scope 'fg:<Mode>'), t.extraMain / extraCombatMain (enter), p.rad, manifest(), ops dread / fgPeekRev. Lot 13 : sba compare c.ctrlSeen / c.ctrSeen (F:ChangesController / F:CounterRemoved), paidLife() (F:PayLife), alias dans fire (…Once, SpellCastOrCopy), c.monstrous, c.detained (newTurn), p.skip (SkipPhase, lu au début de enter), fgRepls 'untap'. Lot 14 : kw 'pro:W…/all/creatures/multi/C' (parseKw, giveProt, protects() dans dealDamage / canBlockAtt / cibles), prevShield (cartes et joueurs, nettoyage), SIMPLE 'A|B' + SIMPLE_X (paramètres propres), fgStat o2.cost (ForCost) / o2.drawn (DrawLimit), DisableTriggers lu dans fire (cut), F:Always dans sba, fgRepls 'loss'/'win'/'xturn', c.loyN. Lot 15 : fgStatsAll(s, mode) / fgForPid (statiques avec condition), dealDamage noPrev / prev() / excess, emptyPools keep/conv, cloak() + c.cloaked (fgWard), me.namedCard, MT.Rules.onFaceUp (state faceDown), fgRepls 'losemana'/'skipph'/'roll'/'copy'/'mill'/'lifered'. Lot 16 : loseLife(s, pid, n) = seul point de perte de PV (lifered), FG_PREFER + fst.drop (ligne Oracle retirée si statique Forge préférée), planPay exclude = filtre (ManaRestriction), plan.spent → expend() (F:ManaExpend), fgReflect (manaUnits0), manaMore (prodmana), fgConv (ManaConvert), p.ring/p.ringB + c.ringB (ringLvl, ringBear, ringTrig, combat.ringSac), stun dans tapSet (ctrLocked), s.tapBatch / s.ctrBatch + s.resCtrl vidés dans sba, asUnblAsk (op fgAsUnbl), c.mustBlock (confirmBlock), explore(s, pid, c, again), proliferate1. Lot 17 : s.dayTime / setDay (newTurn, sba, isDaybound → c.back), voteNext (op fgVote), fgNoCtr (contrecarrer), MT.Rules.drawMore / drawWin (state.draw, free = pioches de remplacement), p.__desc (statique sans Description = ligne précédente, mineD), exploit (onEnter → item exploit, op fgExploit → F:Exploited), fgPick what reatk / ring / blight / aorc. lang.js ne compte plus les corps Replace* comme effets. Lot 18 : c.doors (Room : faceData, onEnter depuis c.half, specialCheck/specialAct unlock0|1, unlockDoor → F:UnlockDoor / F:FullyUnlock, doorOp, fgPick what door, p.__door par bloc de script), op fgDigMulti (affectation carte → filtre), Vote num (StoreVoteNum → me.fgSv.VoteNum). lang.js : texte clean() + lignes comprises par l’Oracle comptées. Lot 19 : sc.chap (K:Chapter) / sc.readAhead, sagaSc + chapterTrig (addCtr lore), lore en main1 (enter), sacrifice 714.4 (sba), item.chapter → F:AbilityResolves, F:Vote ctx.votes → item.votes (TriggeredOpponentVotedDiff), pilesNext (op fgPiles, fgPick pile/pilesep), INCUBATOR, c.suspected / c.solved / c.prepared (special prep), moveCard to.back (Transformed), kwOf lit les marqueurs mot-clé. lang.js : ligne Mots-clés (K:), approximative (analyse Oracle ou nom présent dans rules.js). Lot 20 : kwRules(line) = mots-clés déclencheurs → texte de règles relu par parseTriggers, KW + skulk/shadow/horsemanship/split second/umbra armor (canBlockAtt, splitSec dans castCheck/activateCheck, umbra() dans destroy et sba), kw.toxic (nombre, dealDamage), kw walk:<type>, ev blocked (SELF), Outlast dans parseActs, onEnter Ravenous (c.castX) / Devour (op devour). Lot 21 : kwAttack (fire attacks : dethrone / melee / myriad → cb.myriad exilés en ecombat), effet « firebend N » + p.fbKeep (emptyPools), c.echoDue (op cumUpkeep o.lab), c.rebound (resolveTop → exil, upkeep → revealCast mode rebound), p.dmgT (Bloodthirst), c.lmOn (Living metal, sba → info), rmod transmute (op cycle it.mv), flanking (blockers), ev blocked pid = défenseur. Mesure du langage : scratchpad lang.js (tableau à donner à chaque message). Admin = pseudo « (admin) » (lib.js canEdit). 'special' doit rester dans FREE (state.js). Lot 22 : handAlts web-slinging / freerunning (me.frT) / mutate (pick mutate → item.mutT → op mutate : c.mutU ids + c.mutK clés, info ajoute le texte des clés, state.moveCard emmène les mutU), op mentor / enlist / pair (c.pairTxt) / gift / demo / cipher / paradigm, p.speed + c.maxSpd, c.notCre (reconfigure), p.story (Condition EnduringStory/Blessing dans fgCond), dieMod, optCosts(s,pid,c) + opts.opt/optPick (it.optPaid, it.optPow ; Count$OptionalGenericCostPaid, Revealed$CardPower ; KRE « additional cost was paid »), op exert (c.exertT, skipUntap), fgStat ValidCause Triggered.YouCtrl (o2.trig/trigCtrl). Lot 23 : fgCondKw (Threshold/Delirium/Hellbent/Metalcraft/MaxSpeed), fgKwKey (Protection:X, Landwalk:X), amtOk = tout fgAmountOk, statique fgtrig (AddTrigger → fire granted(c), item.fgRef/fgSrcKey → fgEntry lit le script source), Count$Valid multi-zones/$CardTypes/$CardCounters, ops Plus.Y, s.castsT {n, ids, by} (Count$ThisTurnCast_, NumLimitEachTurn), rmods reduce/tax avec fp/sc/amt (fgRc dans castCheck0), fgSelfReduce avec conditions. Lot 24 (plus de raccourcis) : pushItem → castMode (modeSpec/modeCost, op castMode → it.modeSel + it.tText ; applyEffects et Charm Forge lisent modeSel), op giftCast/giftCastTo (it.giftAsk/giftTo, giftGive, c.giftP → giftPerm dans info), dieModCan/dieModAsk (op dieMod, rollFinFg, p.rollHold = attente du texte Oracle), ops pile echo/cumUp (cumUpAsk)/rebound/ringSac/myriad/cipher/enlist, mentorOk (setTargets), c.bkTxt (Backup), s.gyBf (state.moveCard), s.pendAR (F:AbilityResolves après choix), pctr → s.ctrBatchP, s.resTrig + ch.trigCtrl (ValidCause), MT.Rules.cantExile (state.moveCard). Lot 25 : proType / kw pro:t:<Type> (protects), fgKwTrig (mots-clés déclencheurs accordés → fgtrig trs kwT, sans fgGrant), Goad$ True (goadsOf), fgAff(s, scope, c), fgblk (blockCap), forgeStatics : description la plus proche (oset/fz, out.fz lu par lang.js). Interface : rules tgtCands(s, pid, sid) → app modal type 'targets' (ouvert par startTargeting), pubN() masque « (admin) » (getName, auteur des decks), data-dvren (renommer).
  Lot 26 : fgRepl b0 (corps du remplacement) → lifeLoss (gainLife), nodmgloss (dealDamage, Monarch), lossExile (vérif. de défaite : exil + PV), nocounter avec ValidCard (fgNoCtr), dmgRedir (redirection au début de dealDamage, tgt.redir), dmgCtr (retrait de marqueurs, avant les boucliers), drawRep (MT.Rules.drawRep, appelé par state.draw avant le test de bibliothèque vide, exécute la chaîne par forgeRun avec ctxPid = ReplacedPlayer), fgPcN(s, q, type, n, by) pour les marqueurs des joueurs, val() HalfDown/HalfUp → keep, tokOk lit ValidPlayer, propriétés wasCast / wasCastByYou / <Couleur>Source. Lot 27 : s.mind / s.mindNext (mindAdd/mindStart/mindEnd ; state.apply a.as, viewFor sees() ; app MIND_AS + mindHTML, act → actRaw), srcCands/srcPick/srcShield (p.srcShields lu au début des préventions de dealDamage, op fgSrc / srcShield), c.txtKey/txtBy/txtRep (txtDb, repWords, info clé kt ; op chText), meldDo (db[k].meld par deck.js addForge, s.db["meld:"+clé] + script ALTERNATE, c.meldPend → onEnter copyOf, c.meldK, mutU), cuSpec/cuCan/cuStep/cuUnit (op cuStep). Lot 28 : c.ctrlTmp (GainControl LoseControl, ctrlBack ; sba LeavesPlay/LoseControl, nettoyage EOT / UntilTheEndOfYourNextTurn), HIDDEN_KW (kwList), Charm Random, Play ValidSA, propriété ManaCostN, tyMod étendu (rmCard/rmCre/noAb/col/p/t/kw : fgTypes → info, permColors). lang.js : Chapter évalué sur chaque face. Lot 29 : c.mdfcB (verso MDFC lancé : castCheck opts.alt mdfcBack / back, info + image, remis à faux hors pile/champ dans state.js), altPlays zone hand (mdfcBack, advHand), isVeng (moitié Vengeance : alt vengeance depuis le cimetière, flashback = exil), modeSpec pattes {P} (how paw, mset) + « same mode more than once », p.sacN/sacTn (PlayerCountPropertyYou$SacrificedThisTurn).  Lot 30 : statique fgmay (fgMays(s) : champ + cimetière/exil si EffectZone, altWays alt fgmay, mayKey → mayMark / p.fgMayU), fgzkw (fgZoneKw dans sba → c.zKw, zkwTxt, lu par info), s.resSrc → c.exBy (ExiledWithSource), c.zT / c.zFrom (ThisTurnEntered[From_X]), c.millT, hasKeywordX, c.chosenMode (op cmode, ChosenModeX ; forgeStatics découpe les puces des Sièges), tyOk + AddPower/AddToughness (2e statique fg). Lot 31 : contrôle des decks publiés = scratchpad decks.js (feuille → tests/decks-site.json) + chk.js (db-site.json via deck.js resolve/addForge, User-Agent requis par Scryfall ; coverage → tests/decks-rapport.md) + why2.js (raisons fgWhy), ChangeZone Origin All/listes + RememberTargets, fgKwArr (KW Forge : Protection:X, from everything), RemoveKeywords (kwTemp false), GainControl AllValid, ExileFaceDown, CantBeCast Origin, rmod ninjutsu (specialCheck/Act, ninUnbl, op ninja → item op ninja). Lot 32 : shouldAutoPass arrête toujours le joueur actif en main1/main2, FG_DEF TriggeredDefendingPlayer (s.combat.attackers[tc.id]) / TriggeredAttackerController / TriggeredTargetLKICopy / TopOfLibrary, filtre ControlledBy TriggeredDefendingPlayer (o.dp), UnlessCost Discard<N/Card> (o.disc → addChoice discard), ChangeZone Defined sans Origin, fgStat CantPutCounter + CounterType (o2.ctr), rmod nomax who / p.noMax (fgEff k nomax), op fgCost (PayLife<X> au début d’un déclencheur, xLife → it.x), Attach Object (ctx.prevLast pour ParentTarget).
  Piège : antislashs perdus même dans un heredoc 'EOF' (Git Bash) → modifier avec l'outil Edit (ou String.fromCharCode(92)), puis vérifier : grep -c $'\x08'.
  Signalements des amis : lus dans la feuille publiée (`#CARTES v1`, gid 1240348150) ; l'ancien `bugs.ps1` n'existe plus.
  Reste : Vren (X exilées ce tour),
  Twinning Staff, déclencheurs Taps / TurnFaceUp, cartes sans script Forge (réessayées chaque semaine par deck.js).
  Traduction : Scryfall (FR imprimé le plus récent) > cardnames-fr-FR.txt de Forge (plus ancien, rien de plus) → pas utilisé.
  Tests Node sans navigateur : scratchpad run.js / fg.js (window = global, fetch → fichiers locaux).
  Copie locale des scripts (Retroid, Forge 2.0.13) : à refaire depuis
  `Android/obb/forge.app/Forge/res/cardsfolder/cardsfolder.zip` si besoin.

## Tester
- Serveur local : n'importe quel serveur statique sur ce dossier — `python -m http.server 8080` ou `npx serve -l 8080` (http://localhost:8080).
- Banc de test : `await import('/tests/setup-lot.js?'+Date.now()); await setupLot([...cartes])`, helpers `H.*`.
- Vérif. syntaxe : `new Function(texte)` sur chaque fichier JS modifié.

## Mettre en ligne (GitHub Pages)
`git push origin main` (depuis `C:\\dev\\mtg-table`). GitHub Pages publie en une minute : vérifier ensuite que la page en
ligne référence la nouvelle version (`app.js?v=AAAA.MM.JJ-NNN` dans `index.html`).
Ne jamais demander ni utiliser un jeton collé dans la conversation.

## Économie de tokens
- Lire des extraits ciblés (Grep + Read avec offset/limit), jamais app.js / rules.js en entier.
- Tests navigateur seulement pour ce qui touche l'interface ou les règles ; sinon vérif. syntaxe et mise en ligne.
- Mettre à jour README.md en quelques lignes à chaque lot.
