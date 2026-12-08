# Magic entre amis

Site gratuit pour jouer à Magic entre amis avec ses propres decks (cartes en français via Scryfall).
Aucun serveur à faire tourner : les joueurs se connectent directement entre eux (WebRTC / PeerJS).

## Site en ligne

https://mickaelplumard-design.github.io/mtg-table/ (GitHub Pages, gratuit, mises à jour illimitées).

Mettre à jour : `deploy.ps1` (PowerShell, rien à installer) envoie le site sur le dépôt GitHub `mtg-table`
en un seul commit et active Pages si besoin. Il lit le jeton dans la variable d'environnement `GITHUB_TOKEN`
(jeton « classic » avec `public_repo`). En ligne 1 à 2 minutes après.

Bugs : le bouton 🐞 (en partie et dans le salon) envoie la description, le journal et les cartes en jeu
à un formulaire Google. `bugs.ps1` affiche les signalements (`-Depuis 2026-12-10`, `-Court`).

## Jouer

- L'hôte clique sur « Créer une partie » puis envoie le lien d'invitation.
- Chacun importe son deck (liste Moxfield, Archidekt, MTGO, Arena ; noms FR ou EN) et le choisit.
- Bibliothèque de decks commune : chaque deck importé est publié (version abrégée : noms des cartes, commandant)
  dans le formulaire Google du site, et chacun relit la feuille (toutes les 5 min). Les decks de Micka sont donc
  disponibles même quand Micka n'est pas là ; les cartes sont rechargées depuis Scryfall au moment de choisir le deck
  (versions françaises cherchées 12 cartes par requête, ~2 requêtes/s comme l'exige Scryfall : ~15 s pour 100 cartes ;
  une coupure réseau est retentée).
- Téléphone / tablette : partie en paysage uniquement (Android : plein écran + paysage verrouillé au 1er toucher ; iPhone :
  message « tourne ton téléphone »), la table est réduite pour tenir à l'écran, pincer zoome le plateau. Toucher une carte en
  main ou en jeu = carte en grand (pincer pour l'agrandir) avec « ▶ Utiliser » (= double-clic en main, clic en jeu) et
  « ☰ Plus… » (= clic droit) ; toucher à côté ferme ; glisser pour jouer / déplacer. Pendant un choix (cible, attaque,
  blocage, défausse), le toucher agit directement. Ailleurs (salon, historique) : appui long pour voir la carte.
- « Ajouter à l'écran d'accueil » (manifest.json) : le site s'ouvre comme une appli, sans barre du navigateur.
- Codes de salle : mots français de 5 lettres sans accent (TABLE, NEIGE…), jamais un code déjà annoncé ; majuscules ou
  minuscules acceptées. Une partie supprimée est annoncée fermée et masquée localement 10 min.
- Spectateur : voit toutes les mains ; un joueur en bas (sa main dans la barre), les autres en haut (✋ clic pour voir), « 🔄 Changer de vue ».
- Téléphone / tablette : une flèche › / ‹ replie ou rouvre le panneau de droite (historique, chat…).
- Appli de l'écran d'accueil : hors partie, à l'ouverture / au retour, recharge si une version plus récente est en ligne.
- Annonces des salles (ntfy.sh, ~250 messages / jour / connexion) : toutes les 5 min et au plus toutes les 30 s.
- Pile vide masquée (elle réapparaît pendant qu'on glisse une carte, pour pouvoir y déposer un sort).
  Filtre : « Mes decks » (par défaut), « Tous les decks », « Decks de Yuuki »…
  Propriété par pseudo : un deck appartient au pseudo qui l'a publié en premier (lignes « #DECK v2 ») ;
  avec le même pseudo (sur n'importe quel appareil), on le voit dans « Mes decks » et on peut le supprimer.
  Les modifications venant d'un autre pseudo sont ignorées. En salle, les decks se copient aussi entre joueurs.
- Format choisi par l'hôte : « Duel » (20 PV, le premier joueur ne pioche pas) ou « Multi » (40 PV, le premier pioche).
  Par défaut : Duel à 2 joueurs, Multi à 3 ou plus. Cases « 1er mulligan gratuit » / « Tous les mulligans gratuits ».
- Début de partie : chacun lance un dé, le plus petit résultat choisit s'il commence ; puis les mulligans (le premier est gratuit).
- Import : case « Commandant » à part (un par ligne, deux avec partenaire / passé / amis pour toujours / compagnon du Docteur),
  puis les 99 (ou 98) autres cartes. Vérifié à l'import : commandant légendaire, paire valide, 100 cartes, pas de doublon
  (sauf terrains de base et « any number of cards named »). On peut importer quand même après l'avertissement.
- Format Commander (30 ou 40 PV, ou decks avec commandant) : chaque deck doit avoir un commandant (bouton 👑), sinon la partie ne se lance pas.
- Clic droit sur une zone vide de son plateau → « 🧹 Réorganiser mon plateau » : créatures en haut,
  artefacts / enchantements / autres au milieu, terrains alignés en bas (les engagés empilés à gauche).
- Capacités « you may … » (« vous pouvez ») : le moteur demande Oui / Non au joueur.
- Clic droit sur une de ses cartes → « 🎨 Changer l'illustration » : choix gardé pour toutes ses parties.
- Les cartes restées en anglais sont retraduites automatiquement quand on choisit le deck.
  Celles qui n'existent pas en français (Black Lotus…) : traduction automatique (Google Traduction, gratuit)
  affichée par-dessus le texte au survol et dans l'aperçu, avec un bouton « Voir en anglais / en français ».
- Accueil : liste « Parties en cours » (salles ouvertes → Rejoindre ; parties en cours → 👁 Regarder en spectateur,
  mains cachées). Les hôtes s'annoncent toutes les 2 minutes sur ntfy.sh (gratuit, sans compte : code, pseudos, phase).
- L'hôte lance la partie. Si l'hôte ferme son onglet, la partie se met en pause : elle reste dans « Parties en cours »
  chez lui (« ta partie », 14 jours, plusieurs à la fois) avec « Reprendre » ou 🗑 ; les autres se reconnectent tout seuls.
- Une salle inactive disparaît de la liste publique (salon sans autre joueur depuis 30 min, ou aucune action depuis 1 h)
  et y revient dès qu'il se passe quelque chose.
- Bouton « ? » en jeu : liste des commandes et raccourcis.
- Clic gauche sur un de ses permanents : menu de ses capacités (+ « ✖ Annuler ») ; le clic droit ne sert qu'aux
  corrections manuelles et à l'illustration. Couleurs de mana affichées en pastilles (Lanterne chromatique…).
- Options (⚙), en cases à cocher : « Zoom des cartes au survol », « Arrêter le jeu à chaque changement de priorité »
  (tout contrôler étape par étape ; sinon le jeu ne s'arrête que quand on peut agir), « Ne pas m'arrêter quand un
  adversaire joue » ; section Partie : recommencer, retour au salon (hôte), 🏳 abandonner, quitter.
- Bibliothèque : statistiques par deck (victoires / défaites / égalités), enregistrées à la fin de chaque partie (sur l'appareil).
- Classes : le niveau suivant apparaît en semi-transparent au bout de la main quand on peut le payer.
- Commandant : taxe affichée sur la zone de commandement, halo vert quand on peut le lancer ;
  quand il va au cimetière ou en exil, son propriétaire choisit de le remettre ou non dans la zone de commandement.
- Choix de l'illustration : zoom au survol des illustrations proposées.
- Clic gauche sur un terrain : son mana directement (Montagne → {R}) ; terrain bicolore → choix entre ses couleurs,
  les couleurs données par un autre permanent (Lanterne chromatique) sont sous « 🌈 Autre couleur… ».
- Clic droit sur sa bibliothèque → « 📋 Voir la liste de mon deck » : cartes restantes (deck − cartes vues ailleurs) ou tout le deck.
- Recherche dans le cimetière, l'exil, la bibliothèque et la liste du deck : nom, type ou texte, en français ou en anglais,
  même partiel (« drag », « the ur », « art », « vol », « si ce dragon »).
- Mode solo (test) : au salon, l'hôte clique « ➕ Ajouter un 2ᵉ joueur » (nommé « pseudo (2) ») : il est joué depuis le
  même ordinateur (choisir le deck de chacun avec les boutons de joueur). En partie, la vue passe toute seule au joueur
  qui doit agir, ou à la main avec les boutons de la barre du haut.
- Salon : sa propre ligne est surlignée ; liste des decks : « Choisir » puis « Deck » (voir / modifier) ;
  « 🎲 Aléatoire » choisit un deck au hasard parmi ceux du filtre (Mes decks, Tous, Decks de …).
- Modifier ses propres decks : « Deck » → « ✏ Modifier » : − / + par carte, 👑 pour le commandant, champ
  « Ajouter une carte » (FR ou EN) ; légalité vérifiée à chaque changement (100 cartes, doublons, identité de couleur).
- « Mes decks » = decks publiés avec son pseudo (en changeant de pseudo, les decks de l'ancien pseudo passent dans « Decks de … »).
- Zoom : bulles d'explication des mots-clés à droite de la carte (texte de la carte + mots-clés donnés par d'autres cartes) ;
  ← → pendant le zoom d'une de ses cartes : illustration précédente / suivante (aussi au salon, dans la liste d'un deck).
- Onglet « 💬 Questions » (panneau de droite) : questions de règles (ou autre) à Gemini (`js/ask.js`),
  gratuit pour les joueurs : la clé Gemini (Google AI Studio) est cachée dans un relais Cloudflare Worker
  (`relais/gemini-worker.js`, secret `GEMINI_KEY`) dont l'adresse va dans `RELAY` en haut de `js/ask.js` ;
  modèles Gemini essayés dans l'ordre de `MODELS` (flash puis flash-lite) ; si Gemini échoue, le relais passe à ChatGPT (`gpt-5-mini`) quand le secret `CHATGPT_Key` existe ;
  case « Joindre l'état de la partie » (PV, cartes en jeu, sa main, la pile).
- Main : glisser une carte à gauche / à droite pour la ranger (aussi pendant les mulligans).
- Placement automatique : créatures en haut, artefacts / enchantements / autres au milieu, terrains en bas.
- Combat : un bloqueur « can block any number of creatures » / « an additional creature » (Wall of Glare) peut
  bloquer plusieurs attaquants (le sélectionner, puis cliquer chaque attaquant) ; journal des blessures avec une ligne
  par attaquant, puis le calcul des PV de chaque joueur (« 20 − 6 (Jury…) − 6 (Mur…) = 8 PV », lien de vie compris).
- Menu ⚙ « Quand le jeu s'arrête pour toi » : Auto (arrêt seulement si tu peux lancer un sort, jouer un terrain,
  activer une capacité, ou répondre à un sort adverse) ou Partout (à chaque changement de priorité).
- Cibles : un sort ou une capacité refuse une cible du mauvais type (« target creature » ≠ enchantement,
  « any target », joueur…) avec un message ; la sélection reste ouverte.
- Lexique : nos définitions + tous les mots du lexique smfcorp.net (`js/lexicon-smf.js`, ~950 mots : mots-clés,
  types de créatures, formats, argot…), définitions courtes réécrites (l'effet, pas l'historique), lien direct vers
  la fiche smfcorp.
- Bas du panneau de droite : bouton « 🐞 Signaler un bug » (l'accueil reste dans le menu ⚙).
- Paiement automatique : à nombre de couleurs égal, artefacts simples, puis terrains, puis artefacts à effet en plus
  (Talisman, Trésor…) ; d'abord ce qui ne produit qu'une couleur (ou incolore), puis 2, puis 3… ; créatures à mana en dernier.
- Rappels « 📜 » : une phrase par effet actif (« Tu peux lancer tes Dragons et artefacts comme s'ils avaient le flash »),
  sans doublon pour les copies (jetons).

## Moteur de règles (`js/rules.js`)

Le moteur lit le texte Oracle anglais des cartes, aidé par les scripts de cartes du projet Forge :
- déclencheurs : à l'import d'un deck (et en arrière-plan pour les decks déjà enregistrés), le site récupère le script
  Forge de chaque carte (dépôt GitHub de Forge, `js/forge-names.json` pour les noms de fichiers irréguliers) ; quand Forge
  décrit entièrement une ligne « When/Whenever/At… », c'est lui qui dit quand elle se déclenche (arrivée/départ de n'importe
  quelle zone, blessures, bloqué / non bloqué, héroïque, phases…) ;
- effets : si la lecture du texte laisse une partie « à faire à la main » et que le script Forge est entièrement compris
  (pioche, blessures, vie, meule, bonus, marqueurs, jetons, destruction, déplacements de zone, recherche, sacrifice,
  défausse, engager/dégager, contresort), c'est le script Forge qui est exécuté ; une carte qui « se souvient »
  (Fiend Hunter) passe entièrement par Forge ;
- Forge, suite : conditions (IsPresent, CheckSVar, Condition*), modes à choisir (Charm), Dig / DigUntil, blessures à tous,
  monarque, initiative, prolifération, poison, regard, surveillance, combat, régénération, brouillard, amasser, enquête,
  animation (Animate, terrabattement), contrôle, copie, RepeatEach, cibles prises dans le cimetière ; déclencheurs
  sacrifice, défausse, vie perdue / gagnée, pioche, marqueurs, jetons créés, meule, « une fois par événement » ;
  statiques Forge simples (bonus d'équipe, réductions / hausses de coût) ;
- Forge, lot 3 : effets temporaires (jouer les cartes exilées, imblocable, « comme s'ils avaient le flash »), emblèmes,
  effets différés (« au début de la prochaine étape de fin »), « choisis un type de créature », copie (Clone),
  « à moins que son contrôleur ne paie… », interdictions de blocage, mana accordé (« have {T}: Add… »),
  jouer le dessus de sa bibliothèque, déclenchements doublés (Panharmonicon). Couverture des 100 decks EDHREC : 72 % des cartes ;
- Forge, lot 4 : emblèmes et effets en cours affichés en puces près des compteurs (survol : la carte emblème en grand) ;
  types qui changent (Urborg, Blood Moon, dieux de Theros), force fixée (Body of Knowledge…), « ne peut pas lancer de sorts »
  (Grand Abolisher), ward accordé, jets de dé, remplacements (jetons doublés, marqueurs +1 ou doublés, blessures doublées,
  vie +1 ou doublée, « arrivent engagés »). Couverture : 73 % des cartes ;
- Forge, lot 5 : prévention (blessures, gain de vie : Iroas, Sulfuric Vortex), « exilez-la au lieu du cimetière » (Liesa,
  Dauthi Voidwalker), dés avec bonus (Revivify), X payé / force de la carte / plus grande force enfin reconnus. Couverture : 73,6 % ;
- signalements du 05/12 : « Quand vous faites ainsi, … » (Relique de liche), Kratos (créatures qui n'ont pas attaqué), Jace architecte
  du Multivers (+1 et −3), force/endurance visibles sous la traduction auto ; « au lieu du cimetière » : Valgavoth, Kalitas (+ Zombie),
  Rest in Peace (sorts compris), Blightsteel / Progenitus (mélangé dans la bibliothèque) ; Danse Macabre.
  « All creatures have haste » (Kratos) et « deals 1 damage to them » (Razorkin Needlehead) sans script Forge. Couverture : 73,8 %.
- lot 7 : Valgavoth (jouer les cartes exilées pendant ton tour en payant des PV), Razorkin (initiative pendant ton tour) ;
  coûts alternatifs depuis la main (menu de la carte : Force of Will, Force of Negation, Snuff Out, Daze, Évocation), fouille,
  improvisation, affinité, Brainstorm, copie de sorts (Dualcaster, Reflections of Littjara) et tempête, mana en plus quand un
  terrain est engagé (Crypt Ghast, Wild Growth, Mirari's Wake, Mana Reflection), extorsion, « you may pay … If you do »,
  « lance un sort de VM X ou moins depuis ta main » (Electrodominance), Villainous Wealth, cibles dans n'importe quel cimetière
  (Scavenging Ooze, Klothys), emblèmes à bonus (Elspeth), « jusqu'à ton prochain tour » (Jace, the Perfected Mind),
  filtres Historic / MultiColor / kicked / X, « one or more creatures attack » filtré. Archonte de la cruauté (signalement :
  cible « adversaire » qui acceptait un artefact, sacrifice « créature ou planeswalker », suite de l'effet après le sacrifice).
  Couverture : 75,6 %.
- lot 8 (mots-clés) : peur, intimidation, annihilateur, mobilisation, disparition, suspension (menu de la carte en main),
  fabrication (marqueurs ou Servos), évolution, cascade, découverte, multikicker (Everflowing Chalice), progéniture,
  dégagement pendant le tour des autres (Seedborn Muse), « Lands you control enter untapped », « activate only during your
  turn », combat supplémentaire (Aurelia), Ponder / Sensei's Top (remettre dans l'ordre choisi), Windfall, Mana Vault,
  jetons « tapped and attacking » qui attaquent vraiment, rejetons éldrazi. Couverture : 77,0 %.
- lot 9 : suspension par la pile (célérité au lancement), cascade sur la pile, « une seule fois par tour » compté seulement
  si l'effet est fait, Faeburrow Elder, Braids (les deux), Goldspan Dragon, Animate Dead (cible au cimetière, sacrifice au
  départ), Academy Manufactor, Bolas's Citadel, Embaumer / Éterniser, The Great Henge / Ghalta, Underworld Breach (choix des
  cartes exilées). Exhumer et recycler passent par la pile. Corrigé : actions spéciales refusées en mode strict, multikicker 0.
  Pseudo finissant par « (admin) » : modifier/supprimer tous les decks. Painlands : 1 blessure seulement si la couleur sert.
  Fouille (delve) : choix des cartes exilées. « Cast any number of spells from among them » (Villainous Wealth, Glorious
  Purpose) : choix pendant la résolution, cartes adverses comprises. Balrog of Moria : cible chez chaque adversaire. Couverture : 77,7 %.
- lot 10 (langage Forge) : effets RemoveCounter, Shuffle, LosesGame, SetLife, AddTurn (tours supplémentaires), FlipCoin, ChooseColor /
  ChoosePlayer / ChooseNumber, ImmediateTrigger (capacité réflexive), RevealHand, TapOrUntap, Explore, Connive, Discover ;
  explorer / conspirer / « take an extra turn » aussi depuis le texte. 72 effets Forge sur 132 utilisés. Couverture : 78,0 %.
- lot 11 (langage Forge) : effets Play, ChooseCard, SetState (transformer), GenericChoice, CopySpellAbility, Repeat, RemoveFromCombat,
  ExchangeControl, StoreSVar, Goad (+ « attacks each combat if able » enfin appliqué au combat) ; déclencheurs TapsForMana (mana : sans
  la pile), Taps, Untaps, Scry, Surveil, Explores, Connive, Proliferate, LosesGame, TurnBegin, RolledDie(Once), Transformed.
- lot 12 (langage Forge) : effets AddPhase (combats / phases principales supplémentaires), PeekAndReveal, Radiation (marqueurs rad,
  meule au début de la 1re phase principale), Manifest, ManifestDread ; statiques Forge CantAttack, CantBlock, MustAttack, CastWithFlash,
  CantGainLife, CantDraw, IgnoreLegendRule.
- lot 13 (langage Forge) : déclencheurs SacrificedOnce, MilledOnce, LifeLostAll, SpellCastOrCopy, SpellCopy, Countered, CounterRemoved,
  PayLife, BecomesCrewed, ChangesController, SearchedLibrary, BecomeMonstrous (Monstruosité), CommitCrime (crime), AbilityCast,
  BecomesTargetOnce ; statiques CantSacrifice, CantPlayLand, CantBeActivated, ActivateAbilityAsIfHaste, CantTransform, NoCleanupDamage ;
  effets Reveal, SkipPhase (sauter pioche / phase principale / combat), Detain (détention) ; remplacement Untap (« ne se dégage pas »).
- lot 14 (langage Forge) : protection contre les couleurs (mot-clé imprimé ou accordé : blessures prévenues, blocage et ciblage interdits) ;
  effets Protection, ProtectionAll, Unattach, ExchangeLifeVariant (Arbres), PreventDamage (boucliers « prevent the next N damage ») ;
  déclencheurs AttackersDeclaredOneTarget, DamageAll, Exiled, DungeonCompleted, SpellAbilityCast, Foretell, Always (déclencheurs d'état) ;
  statiques CombatDamageToughness, UntapOtherPlayer, CantPutCounter, CantPayLife, NumLoyaltyAct, WitherDamage, InfectDamage, CantDraw
  (limite par tour), DisableTriggers (Hushbringer), ManaBurn ; CantSacrifice « pour un coût » ; remplacements GameLoss, GameWin, BeginTurn.
- lot 15 (langage Forge) : effets VillainousChoice (choix crapuleux), Cloak (voiler : manifesté avec ward {2}), RearrangeTopOfLibrary,
- lot 16 (langage Forge) : corrections — perte de PV centralisée (Bloodletter double aussi les paiements, comme Forge), MayShuffle proposé (réordonner ou mélanger), ManaRestriction (Myr Superion : mana de créatures seulement), War's Toll reconnu ; statiques Forge préférées à la lecture Oracle de la même ligne (CantAttackUnless, CanAttackDefender, CombatDamageToughness, MustBlock). Nouveau : l'Anneau te tente (porteur légendaire, niveaux 1 à 4), marqueurs étourdissement, effets Blight, AddOrRemoveCounter, MustBlock, GainControlVariant, ManaReflected (Reflecting Pool, Mana Flare), DamageResolve ; déclencheurs RingTemptsYou, TapAll, ManifestDread, ManaExpend (expend N), CounterPlayerAddedAll, AbilityTriggered ; statiques CantAttackUnless (Ghostly Prison, Sphere of Safety), ManaConvert (Chromatic Orrery), AssignCombatDamageAsUnblocked (choix avant les blessures), MustBlock (Khârn) ; remplacements Proliferate (×2), RemoveCounter (Fear of Sleep Paralysis), ProduceMana (Mana Reflection, Nyxbloom), Explore (×2), TurnFaceUp (Hooded Hydra).
- lot 17 (langage Forge) : jour / nuit (DayTime, jour-lié / nuit-lié, changement au début du tour, déclencheur DayTimeChanges), vote (Vote : chaque joueur vote à son tour), maîtrise de l'air (Airbend : exilé, relançable pour {2}) + déclencheur ElementalBend, ChangeTargets (nouvelles cibles, « devient la cible » de Hydroelectric Specimen), ControlSpell (Commandeer), ChangeX (Unbound Flourishing double X), ChangeCombatants (Misleading Signpost), DigMultiple (Kaalia, Ojer Kaslem) ; mot-clé Exploit + déclencheur Exploited ; statiques CantBlockUnless (Archangel of Tithes : payer pour bloquer), MustBlock de Khârn (statique sans texte rattachée à sa ligne) ; remplacements « ne peut pas être contrecarré » (Forge), pioche ×2 sauf la 1re de l'étape (Alhammarret's Archive), victoire en piochant une bibliothèque vide (Laboratory Maniac, Jace), Leader (pioche avant de conspirer).
- lot 18 (langage Forge) : salles / portes (Room : la porte lancée est déverrouillée, action « 🚪 Déverrouiller » au coût de la porte en phase principale, effet UnlockDoor (verrouiller / déverrouiller), déclencheurs UnlockDoor / FullyUnlock), DigMultiple corrigé (au plus une carte par catégorie, ex. Kaalia), vote « pour chaque voix » (StoreVoteNum, ex. Capital Punishment), validation des choix de vote.
- lot 19 (langage Forge) : sagas (marqueur de lore à l’arrivée et après la pioche, chapitres déclenchés, sacrifice après le dernier, lecture anticipée, « exile-la puis renvoie-la transformée »), déclencheurs AbilityResolves (dernier chapitre) et Vote (Grudge Keeper), TwoPiles (Fact or Fiction, Liliana of the Veil, Sauron’s Ransom), Incubate (jeton Incubateur transformable), AlterAttribute (suspect = menace + ne peut pas bloquer, affaire résolue, prêt, plot), cartes « prepare » (face créature sur le champ, menu « ✨ Lancer une copie »), marqueurs mot-clé (Indestructible…), « +1/+1 ou loyauté ». Le tableau mesure aussi les mots-clés K:.
- lot 20 (mots-clés) : furtivité (skulk), ombre, équitation, traversée de terrain (islandwalk…), toxique N (poison en combat), split second (rien d’autre que le mana tant qu’il est sur la pile), afterlife, cri de guerre, arme vivante (Germe + attache), bushido, afflict, déclencheur « devient bloquée », persistance (outlast), armure d’umbra, vorace (ravenous), dévorer (devour).
- lot 21 (mots-clés) : maîtrise du feu (firebending, mana {R} gardé jusqu’à la fin du combat), détrôner, mêlée, myriade, flanquement, écho, rebond, soif de sang (bloodthirst), métal vivant (living metal), transmutation, « ne peut attaquer que seul » ; corrigé : afflict vise bien le joueur défenseur, bushido s’applique à la créature elle-même.
- lot 22 (fin des mots-clés + statiques manquants) : web-slinging, freerunning, More Than Meets the Eye, mayhem, mentor, enlist, soulbond, start your engines (vitesse), reconfigure, transfigure, backup, reinforce, gravestorm, demonstrate, increment, sunburst, cipher, paradigm, gift, spree / tiered / escalate, strive, leurre ; storied (histoire durable), ajustement de dé, mutation (dessus / dessous, déclencheur « mutates ») ; coûts additionnels facultatifs (blight, waterbend, révéler un Dragon, Defiler of Vigor), CantExile, épuisement (exert).
- lot 23 (statiques partielles) : bonus à montant variable (X), protection / traversée accordées, conditions seuil / délire / hellbent / metalcraft / vitesse max, déclencheurs accordés (« Equipped creature has "Whenever…" », Slivers), comptes Forge élargis (types au cimetière, plusieurs zones, sorts lancés ce tour, domaine, Attached / AttachedTo / partage de nom ou de type), réductions et hausses de coût conditionnelles (premier sort du tour, IsPresent, CheckSVar), limite de sorts par tour (Ethersworn Canonist, Rule of Law), valeur de mana paire / impaire.
- lot 24 (plus aucun raccourci) : modes choisis au lancement (coûts Spree / Tiered / Escalate payés à ce moment, copies avec les mêmes modes), promesse du cadeau au lancement (sorts et permanents), mutation = vraie cible, mentor ciblé, enrôler / myriade / chiffrement / écho / entretien cumulatif / rebond / Anneau = capacités déclenchées sur la pile, renfort donne les capacités, tempête funèbre compte les jetons, waterbend limité à N permanents, X de « Prepare », +1/−1 sur un dé au choix du joueur, chapitre de Saga après les choix, marqueurs de joueur comptés, cause « capacité déclenchée » transmise partout (CantExile aussi).
- lot 25 (statiques partielles) : protection contre un type (« protection from Assassins / instants »), mots-clés déclencheurs accordés (poisonous, afflict, annihilator, bushido…), « is goaded » permanent (Impetus), blocage de créatures supplémentaires accordé (Watcher in the Web, Entangler), comptes Forge expérience / PV de départ / mana en réserve / PV le plus bas d’un adversaire, comparaison à une quantité (Righteous Valkyrie), textes Oracle reformulés reconnus par proximité (Panharmonicon et autres).
- lot 26 (remplacements) : Plague Drone (gain de vie → perte), Archon of Coronation (monarque : les blessures ne font pas perdre de vie), The Golden Throne (défaite → exil + 1 PV), Thryx (sorts de VM 5+ incontrecarrables, filtre wasCastByYou), Xorn / Divine Visitation (jetons ajoutés / remplacés), Vorinclex, Winding Constrictor, Aether Refinery, Izzet Generatorium (marqueurs, y compris poison / énergie / expérience / rad des joueurs, moitié arrondie), redirection des blessures (Ancient Adamantoise, With Great Power, Pariah’s Shield), retrait de marqueurs au lieu des blessures (Protean Hydra, Unbreathing Horde), source rouge (Torbran), pioche remplacée par une chaîne Forge (Uba Mask, Underrealm Lich), arrivée sur le champ de bataille engagée ou dégagée lue dans le script
- lot 27 (tous les effets Forge) : contrôler un adversaire pendant son tour / son combat (bouton pour jouer à sa place, ses cartes cachées visibles, lui ne peut plus agir), source choisie (Deflecting Palm, Cercles de protection : « la prochaine fois qu'une source de ton choix… »), échange de boîtes de texte (Exchange of Words, Deadpool) et changement de type dans le texte (New Blood), fusion (Meld : la carte fusionnée est lue sur Scryfall), entretien cumulatif : tous les coûts imprimés (PV, sacrifice, défausse, mana au choix, adversaire qui gagne des PV, marqueurs, jetons, contrôle de terrain, cimetière, pièce…).
- lot 28 (sagas) : contrôle temporaire (fin du tour, tant que la source reste / qu’on la contrôle, jusqu’à la fin de ton prochain tour), modes tirés au hasard, « lancer » limité aux sorts (ValidSA), marqueurs « Stun » et autres à la casse libre, « ne peut pas bloquer / attaquer » accordés, durées sur PumpAll, coût de mana {0} / {1} (Urza’s Saga). Statiques : un permanent peut devenir autre chose (Darksteel Mutation : perd ses types et capacités, force de base fixée, couleur fixée, mots-clés donnés).
- lot 29 : verso des cartes modales double face jouable depuis la main (fantôme semi-transparent « Verso » à droite de la main), moitié aventure aussi en fantôme, moitié « Vengeance » (lancée seulement depuis le cimetière puis exilée), modes à pattes {P} (« Choose up to five {P} worth of modes ») et modes répétables, compte des permanents sacrifiés ce tour.
- lot 30 : permissions « jouer depuis le cimetière / l’exil / le dessus de la bibliothèque » des scripts Forge (limites par tour, sans payer, en PV, avec flash), mots-clés accordés aux cartes en main / cimetière / pile (Convoke, Flashback, Retrace, Affinité, Cascade…), Sièges (mode choisi à l’arrivée), cartes « exilées avec », « arrivées ce tour », « meulées ce tour », types ajoutés avec bonus de force.
- lot 31 : contrôle des 17 decks publiés (rapport tests/decks-rapport.md), ninjutsu, « clignotements » (Restoration Angel, Ephemerate, Brago…), Shadowspear (perte de mots-clés), Insurrection, Necropotence, Grafdigger’s Cage / Soulless Jailer (pas de sorts depuis le cimetière…), protection contre tout accordée (The One Ring).
- lot 32 (cartes des decks du site) : le tour du joueur actif ne passe plus tout seul (arrêt aux phases principales même sans rien de jouable), joueur défendant / contrôleur de l’attaquant / cible déclencheuse dans les scripts, carte du dessus de la bibliothèque (Necropotence), « à moins de défausser une carte » (Painful Quandary), Kazuul, retour d’une carte où qu’elle soit (Kaya’s Ghostform), « ne peut pas recevoir de marqueurs -1/-1 / poison » (Melira, Darksteel Angel), pas de taille maximale de main (Anvil of Bogardan, Ancient Silver Dragon), « you may pay (any amount of) life. If you do » (Necrodominance, Niv-Mizzet, Ghost Counsel), attacher un autre objet (Codsworth, Sigarda’s Aid, Hammer of Nazahn) ; rapport : 270 → 256 cartes différentes non entièrement gérées
- Ciblage : une fenêtre « 🎯 Cibles possibles » s’ouvre avec les cibles légales (cartes avec leur contrôleur et leur propriétaire, joueurs, sorts de la pile) ; bouton « 📋 Cibles possibles » dans le bandeau pour la rouvrir. Decks : bouton « ✎ Renommer » (ses decks, ou tous en admin). « (admin) » n’est plus montré aux autres. Véhicules / vaisseaux légendaires avec force et endurance acceptés comme commandants.
  NameCard (nommer une carte, filtre NamedCard), PermanentCreature, EachDamage, ChooseDirection ; déclencheurs TurnFaceUp (retourner face
  visible), ExcessDamage, ExcessDamageAll, DamagePreventedOnce ; statiques CantPreventDamage, CanAttackDefender, MinMaxBlocker, AttackRestrict,
  BlockRestrict, UnspentMana, SurveilNum, GainLifeRadiation, Devotion, AttackRequirement ; remplacements LoseMana (Kruphix), BeginPhase
  (sauter la pioche), RollDice (dé en plus), CopySpell (Twinning Staff), Mill (Bruvac), LifeReduced (Bloodletter).
- tour automatique (dégagement, pioche, phases), priorité et pile ;
- mana : coûts vérifiés et payés automatiquement avec les terrains et sources de mana (hybride, phyrexian, X,
  taxe de commandant), réserve de mana qui se vide à chaque étape ; les cartes jouables sont entourées de vert ;
- règles de timing : un terrain par tour, rituels / créatures / équipement / loyauté seulement en phase principale pile vide,
  pioche uniquement à l'étape de pioche (le premier joueur ne pioche pas en duel), défausse jusqu'à 7 en fin de tour ;
- règle des légendaires, retour du commandant en zone de commandement, défaite en piochant dans une bibliothèque vide,
  sacrifices et défausses au choix du joueur ;
- cartes qui modifient les règles reconnues automatiquement : terrains supplémentaires (permanents, sorts, capacités
  d'arrivée), flash pour tous les sorts, pas / autre taille maximale de main, jouer depuis le dessus de la bibliothèque,
  terrains depuis le cimetière, flashback, réductions et taxes de coût, pioche supplémentaire (« si ~ est dégagé ») ;
  le reste passe par clic droit → « ✨ Autre effet de carte… » ;
- bulle « Rappels » (ce qu'il ne faut pas oublier) : terrain pas encore joué, coûts réduits / sorts gratuits en main,
  capacités déclenchées de masse de tes permanents (« quand un Dragon attaque… »), créatures prêtes à attaquer,
  capacités de planeswalker, mana qui va se perdre, défausse à prévoir, effets à faire à la main, effets actifs ;
- combat : attaquants, bloqueurs, blessures et points de vie calculés (vol, portée, piétinement, contact mortel,
  lien de vie, initiative, double initiative, vigilance, menace, infection, mal d'invocation, défenseur) ;
  les bloqueurs possibles clignotent en bleu, puis les attaquants que le bloqueur choisi peut bloquer ;
- jetons créés par le moteur : illustration cherchée automatiquement sur Scryfall (sinon aperçu en texte au survol) ;
- actions basées sur l'état : créatures mortes, défaite à 0 PV, 10 poisons ou 21 blessures de commandant ;
- capacités déclenchées courantes (arrivée, mort, attaque, entretien, fin de tour, « chaque fois que vous lancez »,
  gain de vie, arrivée d'une créature ou d'un terrain…) ;
- effets simples résolus automatiquement : blessures, gain et perte de vie, pioche, destruction, exil, renvoi en main,
  contresort, +X/+X, marqueurs, jetons, regard, meule, recherche…
- « peut payer {X}, sinon… » / « à moins que … paie » (Dîme étouffante, Étude rhystique) : question au joueur concerné ;
- recherche dans la bibliothèque guidée (cartes valides surlignées, filtre « seulement les cartes valides ») ;
- monarque, initiative (Undercity), donjons (choix des salles, effets appliqués), ascend / bénédiction de la cité ;
- « devient la cible d'un sort », coûts en points de vie (fetchs), « choisissez un type de créature » (Incubateur d'Urza),
  réductions de coût (éminence depuis la zone de commandement, type choisi) ;
- jetons cherchables en français (« trésor », « soldat », « nourriture »…).
- copies : jetons copies (« sauf qu'il n'est pas légendaire »), « arrive comme une copie de » (Clone, Mur d'identité volée) ;
- cartes du cimetière : « renvoyez la carte de créature Dragon ciblée de votre cimetière » → fenêtre de choix avec
  « ✓ Valides » / « Tout » ; « renvoyez toutes les cartes de créature de force 2 ou moins » ;
- cartes doubles (Dusk // Dawn) : « Lancer Dusk » / « Lancer Dawn » (aftermath depuis le cimetière, puis exil) ;
- « choisissez un nombre », échange de points de vie et d'endurance, « ne se dégage pas » (Mur de glace, Pierre de Meek).
- **cartes jouables hors de la main** : affichées au bout de la main, après un espace « Hors main », en semi-transparent
  avec l'icône de leur zone (double-clic, glisser ou clic droit pour les jouer) : flashback, aventures (Tueur de géant),
  cartes exilées jouables (Tinybones, Bauble Burglar, Light Up the Stage, Etali…), évasion, saut, rétrospection,
  perturbation, harmonisation, prédire, préparer, exhumer, terrains / sorts depuis le cimetière (Muldrotha, Karador…),
  dessus de la bibliothèque ; durée respectée (« ce tour-ci », « jusqu'à la fin de votre prochain tour ») ;
- copies non légendaires (Miirym, Spark Double, Heaume de l'hôte…) : pas de règle des légendes ;
- kicker : choix « Avec kicker (+coût) / Sans kicker » au lancement si on peut payer les deux ; les phrases
  « si ce sort a été kické » s'appliquent (et « … à la place » remplace l'effet de base, Burst Lightning : 4 au lieu de 2) ;
- cyclage, pilotage des véhicules, protection (ward), convocation, exaltation, persistance, sans mort,
  doublement des jetons (Saison de la multiplication), Lanterne chromatique, sorts gratuits avec un commandant ;
- une carte avec cyclage en main (terrain ou sort) : choix « jouer » / « recycler », et recyclage direct si on ne peut
  plus la jouer (terrain déjà joué) ;
- doublement des marqueurs (Saison de la multiplication, Évolution ramifiée, Écailles durcies), émeute, régénération,
  entretien cumulatif (Rémora mystique), taxe d'attaque (Prison fantomatique, Propagande), Protection de Teferi
  (points de vie bloqués, permanents hors phase), Chaos Warp, Leylines, mana « pour chaque couleur » (Tendre floraison),
  Coursier escouflenfer (commandant mis en jeu puis renvoyé à l'étape de fin) ;
- Classes (niveaux : capacités débloquées niveau par niveau, « quand cette Classe passe au niveau N »),
  canalisation depuis la main (Boseiju, Otawara : clic droit sur la carte en main, réduction par légendaire),
  « regardez / révélez les N cartes du dessus, prenez-en une X, le reste au-dessous ou au cimetière » (fenêtre limitée
  à ces cartes), Fabled Passage, Victimize, Sanguine Bond (« perd autant de PV ») ;
- marqueurs du joueur : poison, expérience (Ezuri), énergie, rad (meule au premier écran principal), tickets —
  pastilles à côté des PV, affichées seulement s'il y en a (clic +1, clic droit −1, bouton ＋ pour en ajouter) ;
- étiquettes des mots-clés sur les créatures en jeu (vol, indestructible…, nom complet au survol) ;
- blessures de commandant comptées **par commandant** (partenaires à part) : pastille « ⚔ Nom 12/21 » à côté des PV
  du joueur blessé (rouge à partir de 15), défaite à 21 ; ajout manuel par le bouton ＋ ;
- prolifération : fenêtre de choix (permanents avec marqueurs, joueurs avec poison / expérience / énergie / rad) ;
- Classes : bouton vert « ⬆ Niv. N » sur la carte quand on peut payer le niveau suivant ;
- sorts « choisissez un type de créature » (Kindred Dominance, Kindred Summons, Pact of the Serpent) et « choisissez
  une couleur » (Nykthos, Queen's Diamond, Astral Cornucopia), Deflecting Swat (nouvelles cibles), vaisseaux Station,
  créatures Enduring, modes nommés (Black Market Connections), « … à la place » (Scute Swarm), Dissimulation
  (Mosswort Bridge…), Call the Spirit Dragons (victoire à 5 Dragons) ;
- **Maj+clic** sur sa bibliothèque : piocher ; sur un permanent : engager / dégager (correction manuelle) ;
- lexique (≈180 termes) : clic sur un mot → sa fiche sur smfcorp.net (lien direct si connu, sinon recherche) ;
- survol d'un nom de carte dans l'historique ou les rappels : image de la carte ;
- **Maj enfoncée** pendant une action : elle passe même si les règles la refusent (correction manuelle signalée à tous).

Interface de partie : panneau de droite en onglets (📜 Historique, 💡 Rappels, 📖 Lexique des mots-clés avec recherche),
zoom des cartes au survol réglable à la molette (taille mémorisée), retour à l'accueil par le logo ou le bouton
« 🏠 Retour à l'accueil ». Une partie se lance à 2 joueurs minimum. Dans la liste d'un deck (« Deck ») : clic sur une
carte pour choisir son illustration.
Ce qui n'est pas reconnu est signalé par ✋ dans le journal, et envoyé automatiquement (par l'hôte, une fois par effet)
dans la feuille des bugs avec le préfixe #MANUEL : `bugs.ps1 -Manuels` les affiche.

Règles strictes (toujours actives) : pas d'engagement / dégagement ou de retour en main « gratuit ».
Les corrections passent par clic droit → « ✋ Correction manuelle… », signalées à tous.
« ↶ Annuler » (Ctrl+Z) revient sur sa dernière action, avec l'accord des autres joueurs.

## Tester sur son PC

`serve.ps1` lance un petit serveur local sur http://localhost:8080 (PowerShell, rien à installer).

Tests du moteur sur les decks EDHREC (dossier `tests\`, non publié) :
`tests\edhrec.ps1` (decks moyens des 100 commandants les plus joués sur 2 ans ; `-Pages 2,3` pour les rangs
101 à 300, `-Week` pour la semaine), puis
`tests\carddb.ps1` (textes Oracle depuis Scryfall), puis dans la console de la page :
`await import('./tests/coverage.js'); await COV.run('decks-year.json'); COV.top(50)`.

## Fichiers

- `js/state.js` : état de la partie et actions (exécuté chez l'hôte).
- `js/net.js` : connexion pair à pair (et synchro des decks).
- `js/lib.js` : bibliothèque de decks partagée (IndexedDB).
- `js/deck.js` : lecture des listes et récupération des cartes françaises sur Scryfall.
- `js/app.js` : interface.
- `js/lexicon.js` : lexique des mots-clés (onglet 📖).
- `js/forge-names.json` : noms de fichiers Forge qui ne suivent pas la règle (généré depuis Forge 2.0.13).

Projet de fans, non affilié à Wizards of the Coast. Images et données des cartes : Scryfall.
Scripts de cartes : projet Forge (https://github.com/Card-Forge/forge), sous licence GPLv3. Ce site est donc lui aussi
sous licence GPLv3 (fichier `LICENSE`).
- lot 33 (signalements) : force/endurance toujours visibles sur les cartes sans image (nom long), commandant marqué dès la mise en place du deck (blessures de commandant après ninjutsu, Yuriko)
- lot 34 (signalements) : ninjutsu de commandant depuis la zone de commandement (Yuriko), « you may pay {N}. When you do » + une cible par adversaire (Lich's Relic), renforcement « empower Jace N » (Way of the Healer)
- lot 35 : marqueurs +X/+Y autres que +1/+1 (+2/+1, +1/+2…) comptés dans la force et l'endurance
- lot 36 : Morph / Megamorph / Disguise (lancer face cachée pour {3}, retourner face visible en payant le coût, +1/+1 pour megamorph, protection {2} pour disguise) ; contrôle des 25 decks publiés
- Lot 37 : cartes face cachée (filtres faceDown/faceUp), TargetOnly, ParentTarget/ParentTargeted$ (Master's Rebuke), Black Sun's Zenith, recherche pour chaque joueur (Field of Ruin), Devoid (incolore).
- Lot 38 : coût « sacrifie un artefact ou défausse une carte » (Demand Answers), capacités activées depuis le cimetière, Untap UntapType/Amount, SetState TurnFaceUp (choix), Dig avec mémoire (suite après le choix), ChangeZone main et/ou cimetière, Count$AltCost / ResolvedThisTurn / DungeonsCompleted, RememberedCard, exaltation accordée, recherche du contrôleur ciblé.
- Lot 52-63 (167 -> 155, 129 tests, 93,3 %) : animation temporaire (Restless Anchorage), copie à l'arrivée (Cursed Mirror), improvise accordé pour le tour (Archway of Innovation), Ad Nauseam, évasion avec marqueurs (Chainweb Aracnir), devour land (Famished Worldsire), « quand elle meurt, exilez-la » (Rivaz), Kazuul (paiement optionnel de l'attaquant), Soulless Jailer (prévention d'arrivée + sorts non-créature), Curse of Opulence (auras sur joueur + évènement « joueur attaqué »), Commander's Plate (identité du commandant), Chrome Mox, Nashi (lancer en PV). Correctifs : multiplicateur de devour à null, retour en main d'Acererak, options d'un addPick lues dans `options`.
- Lot 43-51 (173 -> 167, 116 tests, 92,4 %) : mécaniques ajoutées — donjons (salles doublées, Acererak, donjons terminés mémorisés) ; Encore ; Offspring ; Impending ; Dredge 2 (pioche suspendue par un choix) ; Bestow (aura attachée / créature détachée) ; restrictions de lancer (Reflector Mage) ; variante « If you're the monarch, instead » (Cour de l'ambition). Correctifs : « mills cards equal to X » perdait le verbe (Autel de la démence), noms de donjons anglais/français, découpage des propositions étendu (sans « attach »).
- Lot 42 (176 -> 173, 106 tests) : donjons — capacites de salle doublees (Hama Pashar, Dungeon Delver), Acererak (retour en main si la Tombe est inachevee), suivi des donjons termines par nom.
- Lot 41b (191 -> 185, 95 tests) : blocage interdit (Untimely Malfunction, Sundering Eruption), Tinder Wall, Tinybones, Unstoppable Slasher, Super State, World Shaper, Spit Flame, Winds of Rath, Totentanz, Scorpion God.
- Lot 41 : convergence (X = couleurs dépensées), statiques depuis le cimetière (Anger), premier équipement gratuit (Forge Anew, Bruenor), équiper {0} en métalforge (Puresteel), équiper à vitesse d'éclair (Forge Anew), coût des capacités activées réduit (Training Grounds), « triggers an additional time » (Cloud), capacités de Classe niveau N, « other <type>s get +X/+X » (Ashcoat). Outil `tests/near-miss.js` : cartes à une seule phrase manquante.
- Lot 39 : Untap UntapType au choix (fgCard untap, plus de raccourci), zone de commandement (Hellkite Courser : fgRemPick mem/rest), AttachedTo (search.attachTo : Mantle of the Ancients, Light-Paws), filtres CanEnchantEquippedBy/CanEnchantSource/doesNotShareNameWith/cmcLEX, GainControl NewController (Domineering Will, Alexios) + MustBlock (c.mustBlockT), recherche retenue (dest mark) et suite Forge après toute recherche (fgThen), Scroll Rack (exil depuis la main + remise dessus dans l'ordre choisi).

- Lot 64 : copie d'une capacité activée (Illusionist's Bracers, Battlemage's Bracers, Rings of Brighthearth…) — la copie garde le texte et les cibles de la capacité, « you may choose new targets » reste facultatif (bouton sur la pile) ; déclencheur Forge `AbilityCast` avec l'objet de pile d'origine ; filtre `+inRealZoneBattlefield` compris.
- Lot 65 : filtres et quantités Forge — « ControlledBy TriggeredTarget », « OwnedBy TriggeredTarget », « blockingEquipped », `TriggeredTargetController`, `Sacrificed$Valid X`, `+inRealZoneBattlefield` ; `Manifest` depuis la bibliothèque d'un autre joueur (Orochi Soul-Reaver, Thieving Amalgam) ; `SkipPhase Step$ Untap` (Brine Elemental) ; statiques `AffectedDefined$ Equipped` avec `Affected`, `RemoveKeyword` (Melira), `Secondary` (Hunter's Blowgun). Cartes : Nasty End, Blazing Sunsteel, Melira, Hunter's Blowgun, Repercussion, Brine Elemental, Cavern-Hoard Dragon, Orochi Soul-Reaver, Thieving Amalgam, Trailblazer's Torch. Couverture : 95 % des cartes uniques des 25 decks.
- Lot 66 : Gift of Doom (mue dont le coût est « sacrifie une autre créature », attachement facultatif au retournement), Seize the Spotlight (chaque adversaire choisit gloire ou fortune : contrôle + célérité, ou pioche + trésor), The Soul Stone (attribut « harnaché », capacité ∞ reconnue derrière son préfixe, coût d'activation « exile une créature »). Couverture : 95,2 % des cartes uniques des 25 decks (58 cartes restantes, toutes dans un seul deck).
- Lot 67 : Urza's Bauble (carte au hasard dans la main d'un joueur ciblé, pioche différée à l'entretien suivant) et Tangle Wire (Fading 4 : compteurs fade, retrait à l'entretien, sacrifice si on ne peut pas ; chaque joueur engage autant de permanents qu'il y a de marqueurs). Couverture : 95,4 % des cartes uniques (56 cartes restantes).
- Lot 68 : Screaming Nemesis — `RememberDamaged` dans `DealDamage` (les joueurs blessés sont mémorisés), effets statiques `CantGainLife` portés par un `Effect` (drapeau `noGain` par joueur, permanent) : la créature renvoie les blessures qu'elle reçoit et le joueur touché ne peut plus gagner de points de vie. Couverture : 95,5 % des cartes uniques (55 cartes restantes).
- Lot 69 : Neheb, Dreadhorde Champion (défausse « autant de cartes qu'on veut » : multi-choix 0..N sur la main, mémorisation, pioche et mana égaux au nombre défaussé, mana qui ne se vide pas du tour) et Seasoned Pyromancer (quantité `Remembered$Valid X` : un jeton par carte non-terrain défaussée). Couverture : 95,7 % des cartes uniques (53 cartes restantes).
- Lot 70 : Extinction Event (« Choose odd or even » : choix pair/impair puis exil des créatures de cette valeur de mana), Deadly Tempest (quantité `RememberedLKI$Valid Card.RememberedPlayerCtrl` : un PV perdu par créature détruite sous son contrôle), Donna Noble (filtre `Creature.PairedWith` pour l'engagement d'âme ; « Doctor's companion » reconnu). Couverture : 95,9 % des cartes uniques (50 cartes restantes).
- Lot 71 (cartes signalées par l'import du deck Lathril) : Champions of the Perfect (coût additionnel « beholder un elfe et l'exiler », carte liée au permanent via `exBy`, `Defined$ ExiledWith`), Skemfar Shadowsage (quantité `Count$MostProminentCreatureType` : plus grand nombre de créatures partageant un type), Galadhrim Ambush (les `Effect` portant une règle de remplacement reconnue sont exécutés ; clause « where X is … » acceptée dans le rapprochement texte/description).
- Lot 72 : Arcane Adaptation et Leyline of Transformation (« creatures you control are the chosen type » : statiques `Continuous` avec `AffectedZone$ All` désormais acceptées, le type choisi s'ajoute à toutes tes créatures et à elles seules). Limite connue : le type n'est pas propagé aux cartes hors du champ de bataille (main, bibliothèque, cimetière) ni aux sorts sur la pile. Couverture : 96,1 % des cartes uniques (48 cartes restantes).
- Lot 73 : Become Anonymous — `TargetOnly` mémorise sa cible (`RememberTargets`), `Dig` accepte `NoLooking`/`ExileFaceDown`, et `Cloak` sait voiler des cartes désignées (`Defined$ Remembered`, `Tapped$ True`, `Shuffle$ True`) : la créature visée et les deux cartes du dessus arrivent face cachée, engagées, avec ward {2}. Couverture : 96,1 % (47 cartes restantes).
- Lot 74 : Avatar Roku, Firebender — `Mana` avec `CombatMana$ True` : six manas rouges à la déclaration des attaquants, conservés d'étape en étape jusqu'à la fin du combat (`p.keepManaC`). Couverture : 96,2 % des cartes uniques (46 cartes restantes).
- Lot 75 : comptage honnête des pioches — `state.draw` renvoie le nombre de cartes **réellement** piochées (une pioche remplacée par un effet ne compte plus comme une pioche, ce qui faisait afficher « pioche 2 cartes » pour zéro carte). Base du chantier « pioche remplacée » (Chains of Mephistopheles), encore inachevé.
- Lot 76 : Chains of Mephistopheles et la pioche remplacée — `Draw` Forge respecte enfin `Defined$` (il piochait toujours pour le contrôleur de l'effet : la relance « that player draws a card » allait au mauvais joueur), `fgDone` retrouve le script d'une carte pour un remplacement (il ne savait le faire que pour un sort/déclencheur, donc la suite de la chaîne ne partait jamais), `NotFirstCardInDrawStep` compris (la première carte de l'étape de pioche n'est pas remplacée) et la pioche issue d'un remplacement ne se remplace pas elle-même (`noRep`, règle 614.11). Couverture : 96,3 % (45 cartes restantes).
- Lot 77 : Damping Sphere — `addMana` connaît désormais sa source et applique le remplacement de production (`R:Event$ ProduceMana`, `ReplaceMana$ C`) : un terrain engagé pour deux manas ou plus ne produit qu'un `{C}`, un terrain à un mana n'est pas touché ; et `RaiseCost` accepte `Relative` (le sort en cours n'étant pas encore compté, « for each other spell » tombe juste). Couverture : 96,4 % (44 cartes restantes).
- Lot 78 : Bloodsoaked Champion (Raid), Cult Conscript (mort d'une créature non-Squelette) et Printlifter Ooze — conditions d'activation « Activate only if … » reconnues et appliquées (`Raid`, `Deaths`, avec `gyCtrl` mémorisé à la mort), événement Forge `TurnFaceUp` enfin émis, jetons créés avec leurs marqueurs (`WithCountersType`/`WithCountersAmount`, « the token enters with X +1/+1 counters »). Couverture : 96,6 % (41 cartes restantes).
- Lot 79 : Secrets of the Golden City (`Count$Blessing.3.2` : deux pioches, trois avec la bénédiction de la cité) et The Master of Lake-town (`PlayerCountPlayers$HasProperty…GE7` : une carte par cimetière à sept cartes ou plus). Couverture : 96,8 % (39 cartes restantes).
- Lot 80 : Lord Windgrace — « destroy up to six target nonland permanents » (destruction multi-cibles, cibles non-terrain seulement ; les terrains proposés sont refusés comme cibles illégales). Couverture : 96,9 % (38 cartes restantes).
- Lot 81 : Shay Cormac — « permanents your opponents control lose hexproof, indestructible, protection, shroud, and ward » : `Protection` sans sous-type est désormais connu (`pro:all`) ainsi que `Ward` seul. Couverture : 97,0 % (37 cartes restantes).
- Lot 82 : Agitator Ant — `ChooseCard` avec `Defined$ Player` (`ControlledByPlayer$ Chooser`, `MinAmount$ 0`) : chaque joueur choisit une de ses créatures, les choix sont regroupés (`fgWait`/`fgDone`) pour que la suite ne parte qu'une fois, `PutCounterAll` accepte `Placer`/`RememberPut` et `ChosenCard` cumule les choix de tous les joueurs. Couverture : 97,0 % (36 cartes restantes).
- Lot 83 : Imoen, Mystic Trickster et Feywild Caretaker — « if you have the initiative, … » reconnu dans les effets (`s.initiative`), `CheckDefinedPlayer$ You.hasInitiative` compris par les déclencheurs Forge, et « draw another card if you've completed a dungeon ». Couverture : 97,2 % (34 cartes restantes).
- Lot 84 : Kelsien, the Plague — déclencheur différé conditionné à la mort d'une carte mémorisée (`IsTriggerRemembered`), et `PutCounter` avec `CounterType$ Experience` crédite enfin les marqueurs d'expérience du joueur (`p.pc.xp`) au lieu d'un permanent. Couverture : 97,3 % (33 cartes restantes).
- Lot 85 (outillage) : `tests/selfplay.js` est portable — la racine du projet est déduite de `__dirname` au lieu du chemin codé en dur `/root/mtg-table`, et le script accepte des arguments : `node tests/selfplay.js "Kadina" "Brago"` joue un seul duel (recherche par nom, insensible à la casse, préfixe accepté), `node tests/selfplay.js` garde le gauntlet des 25 decks. Un 3ᵉ argument numérique règle le nombre de tours.
- Lot 86 (collaboration et robustesse) : `CLAUDE.md` reçoit une section « Collaboration Hermès ⇄ Claude Code » (dépôt = source de vérité, `git pull --rebase` avant, `fix-tests.js` avant tout commit, périmètres de fichiers, interdiction de `deploy.ps1`, convention de numérotation des lots). `tests/selfplay.js` gagne un garde-fou de 20 s par partie (`SELFPLAY_MAXMS`) pour qu'un test non surveillé ne bloque jamais, et `revealUntil` (cascade/découverte) ne peut plus boucler à l'infini sur un identifiant périmé — cause probable d'un gel observé une fois sur la simulation.
- Lot 87 (hygiène) : `.gitignore` ajouté (`desktop.ini`, `Thumbs.db`, `.DS_Store`, `*.tmp`) — Google Drive et Windows déposent un `desktop.ini` dans chaque dossier, y compris `.git/refs/`, où git le prenait pour une branche et refusait de `pull` (`bad object refs/desktop.ini`). Le dossier de travail Windows est désormais un clone fonctionnel au lot 86.
- Lot 88 (outillage) : `tests/selfplay.js` joue enfin les combats — les attaques étaient envoyées à l'étape `bcombat` (ignorées par le moteur) sans `confirmAttack`, d'où des parties bloquées à l'étape `attackers` jusqu'au budget de 6 000 actions (tour 5 à 9, PV 20/20) ; B s'attaquait lui-même (`def:'B'`). Désormais : déclaration à l'étape `attackers` contre l'adversaire, `confirmAttack`, `confirmBlock` sans bloqueur, arrêt dès qu'un joueur a perdu (colonne « gagnant »), et le 3e argument (tours) est vraiment appliqué.
- Lot 89 (moteur) : `kwOf()` et `fx()` s'appelaient mutuellement à l'infini sur certaines cartes (reproduit avec Diabolic Intent, un plateau contenant Kratos et Melira) : la partie se figeait sans message, `castCheck` ne rendait jamais la main. Garde `FX_STACK` : `fx` refuse de recalculer une carte déjà en cours de calcul (profondeur 1 par carte). Mesure : 10 gauntlets consécutifs complets (avant : 1 blocage tous les 3-4), 22/25 parties avec un gagnant, 0 erreur, 0 ✋.
- Lot 90 (affichage) : plus de traduction automatique superposée par défaut sur les cartes sans édition française — l'aperçu et le zoom montrent le texte imprimé (anglais), et le bouton « 🇫🇷 Voir en français » reste disponible pour la demander. Réglage stocké sous `mt.trLang2` (nouvelle clé, pour que l'ancien choix « fr » ne s'impose plus) ; la traduction n'est plus déclenchée tant qu'on ne la demande pas (moins d'appels réseau).
- Lot 91 (moteur) : « if …, choose one — • A — … • B — … » est joué par le moteur de texte. Cas réel : Jin Sakai, Ghost of Tsushima affichait « ✋ À faire à la main » quand son script Forge n'avait pas pu être chargé (le chargeur de scripts marque un échec pendant 7 jours) — Standoff (double initiative) et Ghost (imblocable) sont maintenant proposés au choix et appliqués à l'attaquant, avec ou sans script. 351 tests OK.
- Lot 92 : le « choose one » de Jin Sakai est évalué **par cible** (« if no other creatures are attacking that player ») : en multi, deux créatures attaquant deux joueurs différents déclenchent bien deux choix, tandis que deux créatures sur le même joueur ne déclenchent rien. Vérifié dans les deux chemins (script Forge et texte seul), test de régression à 3 joueurs. 352 tests OK.
- Lot 93 : les cibles « target attacking creature » / « tapped » / « untapped » / « blocking » sont enfin filtrées (`targetLegal` ignorait ces qualificatifs et proposait toutes les créatures). Cas signalé : Kamiz, oculus des Obscura proposait 4 créatures alors qu'une seule attaquait — il ne propose plus que l'attaquant. 353 tests OK.
- Lot 94 : Kamiz, oculus des Obscura — le second choix (« another attacking creature with lesser power ») proposait la créature déjà rendue imblocable, ce qui donnait la double initiative à la même créature (`NotDefinedTargeted` et `powerLTX` n'étaient pas gérés). Désormais le choix exclut la cible et exige une force strictement inférieure : vérifié Jin Sakai imblocable + Skirk 1/1 → seul Skirk est proposé et seul Skirk gagne la double initiative. 353 tests OK.
- Lot 95 : deux bugs de règles signalés — (1) les mots-clés accordés par un équipement n'étaient pas lus quand ils contenaient « protection from X » : l'Épée de Festin et de Famine donnait bien +2/+2 mais **aucune protection**, donc une créature noire pouvait bloquer Jin Sakai et lui infliger des blessures ; (2) « Whenever one or more −1/−1 counters are put on a creature » (Tante Ool, Auntie Ool) déclenchait sur **n'importe quel** marqueur : un +1/+1 faisait perdre 1 PV. Le type est désormais lu dans la phrase et comparé. 355 tests OK.
- Lot 96 : (1) l'équipement ne propose plus que **tes** créatures (`Attach CARDNAME to target creature you control` n'était pas vérifié) ; (2) la ligne « ✋ … doit défausser N carte(s) » disparaît de l'historique — le panneau de choix suffit, seule la ligne de résolution (« Micka défausse X ») reste. 355 tests OK.
- Lot 97 : le badge de coût affichait toujours le coût **imprimé** (Excalibur restait à {12} alors que le moteur ne facturait que {5}). Il affiche maintenant le coût **réel** — réductions (Excalibur, Ur-Dragon, médaillons) et taxe de commandant comprises — avec une infobulle « coût réel / coût imprimé », dans la main **et** en zone de commandement. Vérifié : Kamiz (mv 4) + Épée de Festin et de Famine (mv 3) en jeu → 12 − 7 = **{5}**, et le sort ne prélève que 5 manas. 355 tests OK.
- Lot 98 : le coût réel ne s'affichait pas pendant le combat — `castCheck` sortait avant de calculer les réductions dès qu'on n'avait pas la priorité (le badge d'Excalibur restait donc à {12} alors qu'il ne coûtait que {5}). L'aperçu de coût passe par `castCheck(..., {force:true})`, qui calcule réductions et taxe sans dépendre de la phase ni de la priorité. Vérifié : phase principale et combat → −7 dans les deux cas ; commandant avec 2 lancers → taxe {4} affichée. 355 tests OK.
- Lot 99 : glossaire des mots-clés dans l'aperçu au survol — la carte affiche désormais en clair ce que veulent dire les termes qu'elle contient (historique, connive, double initiative, protection, garde, équiper, célérité…). Excalibur → Historique / Vigilance / Équiper / Créature équipée ; Kamiz → Connive / Double initiative. 355 tests OK.
- Lot 100 : les bulles de mots-clés reconnaissent **Connive** (« connives » ne matchait pas « Connive ») et **Historique** (entrée absente du lexique). La comparaison tolère désormais les formes verbales (s/es/d/ed/ing). 355 tests OK.
- Lot 101 : lexique porté à **243 termes** à partir de la liste de Micka (149 des 156 demandés), avec noms FR **vérifiés sur les impressions françaises** (Scryfall). Corrections trouvées au passage : Storm = Déluge (pas Tempête), Kicker = Kick (pas Union), Backup = Main-forte (pas Renfort), Adamant = Inflexible, Magecraft = Sorcellerie, Eerie = Angoisse, Bloodrush = Coup de sang, Flurry = Rafale, Formidable = Redoutable, Rally = Ralliement, Undergrowth = Maquis, Parley = Pourparler, Radiance = Irradiance, Scavenge = Récupération, Forage = Fourrager, Endure = Endurer, Hellbent = Acharnement, Coven = Congrégation, Converge = Convergence, Chroma = Chromatique, Cohort = Cohorte, Domain = Domaine, Enrage = Rage, Valiant = Vaillant, Firebending = Maîtrise du Feu. Les bulles au survol : détection FR **et** anglais, homonyme « Initiative » (frappe en premier vs donjon) désambiguïsé, tri par catégorie (capacité → action → mot de capacité → notion) et plafond de 8 bulles. 358 tests OK.
- Lot 102 : **Absorption N** (Lymph Sliver) — le mot-clé français est « absorption » et il ne s'agissait pas d'un faux terme : Scryfall ne l'indexe simplement pas. Ajouté au lexique (244 termes) **et au moteur** : `AddKeyword$ Absorb:1` est lu, et les blessures sont prévenues à l'arrivée sur la créature (vérifié : 3 blessures → 2 marquées). 359 tests OK.
- Lot 103 : les 6 derniers mots-clés de la liste de Micka, vérifiés sur ses cartes FR — **Maîtrise de la Terre** (Earthbend), **Maîtrise de l'Air** (Airbend), **Maîtrise de l'Eau** (Waterbend), **Tactique de meute** (Pack Tactics), **Heure fatidique** (Fateful Hour), **Groupe** (Party, « groupe complet » = clerc + gredin + guerrier + sorcier). Le lexique couvre désormais **156/156** des termes demandés (250 entrées). Vérifié au passage : *earthbend 2* fonctionne dans le moteur (un terrain devient 2/2 avec 2 marqueurs +1/+1). 359 tests OK.
- Lot 104 : **règle 122.3** — les marqueurs +1/+1 et -1/-1 s'annulent deux à deux sur un même permanent. `pt()` donnait déjà la bonne force/endurance (il soustrayait), mais les marqueurs restaient tous les deux : tout effet « pour chaque marqueur +1/+1 » comptait des marqueurs qui ne devaient plus exister. Annulation dans `addCtr` et dans `sba`, journalisée (« 2 +1/+1 et 2 -1/-1 s'annulent »). 360 tests OK.
- Lot 105 : **coût du commandant dans la zone de commandement** — le badge de coût était bien construit pour `where === 'pile'` mais `pileTag` seul est rendu en pile : il était jeté. Il s'affiche maintenant en haut à droite de la carte, **taxe incluse** (vérifié : Kamiz `{1}{W}{U}{B}` + 1 lancer → badge `3⚪🔵⚫`), et le chip « Taxe +2 » est descendu en bas de la carte pour ne plus le recouvrir.
- Lot 106 : **terrains engagés empilés à gauche** — ils quittent leur rangée pour une pile contre le bord arrière du plateau : inclinés de 12°, décalés de 20 px chacun pour laisser voir le haut, ombre portée vers la droite ; la pile du bas remonte et celle de l'adversaire descend depuis son coin. Les terrains disponibles restent au centre, bien séparés. Vérifié en navigateur (Chrome headless, deux plateaux).
- Lot 107 : **marqueurs et mots-clés au survol** — infobulle de la carte en jeu : marqueurs réellement posés (+1/+1, −1/−1, autres), blessures marquées, puis le nom et l'**explication** de chaque mot-clé de la carte. Le rappel entre parenthèses ne déclenche plus de faux mot-clé (« … with flying or reach » n'ajoute plus « Portée »). Vérifié en navigateur : `Grizzly Bears — marqueurs +1/+1 : 2 · Vol : … · Vigilance : …`. 360 tests OK.
- Lot 108 (reprise de la campagne de couverture) : deux cartes sorties de la liste de travail (33 → 31 cartes, 98.4 % des 1905 cartes des 25 decks).
  **Valakut, the Molten Pinnacle** — le filtre `Mountain.YouCtrl+!TriggeredCard` (« cinq **autres** montagnes ») n'était pas compris : `TriggeredCard` ajouté aux propriétés de filtre, avec transmission de la carte du déclencheur à la condition. Vérifié : 6 montagnes → 3 blessures à n'importe quelle cible, 5 montagnes → rien.
  **Bounty Board** — `Defined$ Player.OpponentOf TriggeredCardController` (« les adversaires de son contrôleur ») n'existait pas : accepté dans `fgDefOk` et résolu comme le complément du joueur désigné. Vérifié : une créature à marqueur prime meurt → l'adversaire gagne 2 PV et pioche une carte. 362 tests OK.
- Lot 109 : **la couverture ne signale plus comme manques les cartes entièrement lues par leur script Forge**. `coverage()` recoupait déjà les déclencheurs et capacités, mais pas les statiques : une carte dont le texte Oracle n'est pas rapproché de sa description restait comptée. Nouveau contrôle `fgScripted` (déclencheurs, capacités, **statiques réellement produites par le moteur**, remplacements) qui ne fait que **retirer** des manques — jamais en ajouter. 31 → 24 cartes, 98.4 → **98.7 %** des 1905 cartes des 25 decks. Quatre cartes restent volontairement signalées parce que leur statique n'existe pas dans le moteur : **Pithing Needle** (`CantBeActivated`), **Ixidron** et **Swift Reconfiguration** (`Continuous`), **Vesuvan Shapeshifter** (remplacement sans `Mode`) — elles ne font rien en jeu aujourd'hui. 362 tests OK.
- Lot 110 : **les deux jetons manquants**. *Careful Cultivation* — le jeton générique perdait la capacité donnée entre guillemets (`with "{T}: Add {G}."`), il a maintenant sa capacité de mana ; jeton défini au passage (`g_1_1_human_monk_g`, 1/1 vert Humain moine). *Daxos the Returned* — jeton `wb_x_x_e_spirit_experience` défini, et **caractéristique définissante** ajoutée au moteur : « force et endurance égales au nombre de marqueurs expérience » (2 marqueurs → 2/2, 4 → 4/4, vérifié). 364 tests OK.
- Lot 111 : **sacrifier comme coût à la résolution** (`Cost$ Sac<1/Creature.Other;Artifact/…>`), mécanisme commun à *Gut, True Soul Zealot* et *Khan, Vengeful Heart* — et grammaire des filtres Forge étendue : `A;B` = « A ou B » (les alternatives étaient ignorées partout). Le coût se paie en choisissant le permanent (question « sacrifier … ? », puis choix dans la liste avec les noms) ; refuser annule la suite, et `TokenAttacking$ True` fait arriver le jeton **engagé et attaquant**. Vérifié : Khan sacrifie puis pioche 2 (refus → rien) ; Gut sacrifie puis crée un 4/1 Squelette engagé et attaquant. Couverture des 25 decks : 98.7 → **99 %** (19 cartes restantes). 366 tests OK.
- Lot 112 : **les cartes qui ne faisaient rien**. *Pithing Needle* — la statique `CantBeActivated` avec `ValidSA$ Activated.!ManaAbility` était refusée : elle est produite, le nom de carte se choisit à l'arrivée, les capacités activées de la carte nommée sont bloquées et **les capacités de mana restent utilisables** (vérifié sur Bounty Board). *Ixidron* — le retournement face cachée et la caractéristique définissante « P/T = nombre de créatures face cachée » fonctionnaient déjà, mais la couverture ne les voyait pas : le contrôle `fgScripted` comparait le nom du scope (`fg:Continuous`) alors que les statiques typées sortent en `fgcda` — comparaison par **identité de l'objet** désormais. Couverture : 99 → **99.1 %**, 17 cartes.
- Lot 113 : **terrains engagés à 90°** dans la pile de gauche (au lieu de l'inclinaison à 12°) : rotation antihoraire ancrée en haut à gauche pour mon plateau, horaire ancrée en bas à gauche pour l'adversaire, chaque carte décalée de 20 px. La pile reste entièrement dans le plateau (ancrée au bord arrière, elle remonte chez moi et descend chez l'adversaire). Vérifié en navigateur sur les deux plateaux. 368 tests OK.
- Lot 114 : **une capacité annulée rend le mana**. L'activation payait avant le choix des cibles : cliquer « Sans cible » sur une capacité qui **exige** une cible laissait les terrains engagés (signalé avec The Scorpion God). Le paiement est maintenant photographié à l'activation (réserve + permanents déjà engagés + vie) ; si le joueur valide sans cible, la capacité quitte la pile, **les permanents payés sont dégagés et la réserve est restaurée**, avec la ligne « Capacité annulée faute de cible : mana et permanents rendus ». Vérifié dans les deux sens : annulation (3 terrains dégagés, aucun marqueur) et résolution normale (marqueur posé, 3 terrains engagés). 370 tests OK.
- Lot 115 : **ciblage d'un sort** — « contrez le sort non-créature ciblé » proposait **tout le plateau** (25 cartes visibles dans la fenêtre de cibles de Tutelle féroce). `tgtCands` ne restreint plus rien quand la phrase parle d'un sort : seuls les objets de la pile sont candidats, avec les filtres de la phrase (`non-créature`, `éphémère ou rituel`, `de créature`) et sans se proposer elle-même ; « sort **ou** permanent / joueur » rouvre les autres familles. Les compteurs de la fenêtre incluent les sorts (« Tous (1) », « 1 carte(s)/sort(s) affiché(s) »). Vérifié en navigateur : la fenêtre ne liste plus que « 📜 Intervention héroïque (pile, Micka) ». 371 tests OK.
- Lot 116 : **fenêtre de la pile déplaçable** — on la saisit par son titre (clic gauche maintenu) et on la pose où on veut ; la position est mémorisée (`mt.stackPos`) et le corps reste une zone de dépôt pour les sorts. Vérifié en navigateur (déplacement + persistance).
- Lot 117 : **deux défauts de ciblage**. (1) Un sort qui exige un **sort ou une capacité** en cible n'est plus proposé quand la pile est vide (le jeu proposait les contresorts de testeur 1 après la fin de tour de Micka) : refus avec « Il n'y a aucun sort ni capacité à cibler », sauf si la phrase autorise une autre cible (« sort **ou** permanent »). (2) La fenêtre de cibles affiche désormais les sorts de la pile **en tuile avec leur image** (« 📜 sur la pile — à Micka ») au lieu d'une simple ligne de bouton, et le message « Aucune carte ne correspond au filtre » ne s'affiche plus quand un sort est valide. Vérifié en navigateur. 372 tests OK.
- Lot 118 : **fenêtre de ciblage simplifiée** — bouton « Valider » retiré, « Sans cible » devient **Annuler** (même taille que l'autre bouton) et « Fermer » devient **Réduire** : la fenêtre se range sans se rouvrir toute seule, et le bouton « 🎯 Choisir les cibles » de la pile la rappelle. Le **bandeau de ciblage** en arrière-plan est supprimé (il faisait doublon). Dans la pile, « ✖ Retirer » devient **✖ Annuler** et fait exactement comme l'annulation au ciblage : la carte revient en main et **le mana payé est rendu** (les sorts n'avaient aucun instantané de paiement : ajouté au lancement). Vérifié en navigateur et par test : annuler un sort rend les terrains et remet la carte en main. 373 tests OK.
- Lot 119 : **infobulle native retirée** — au survol, l'infobulle grise reprenait le nom de la carte et l'explication des mots-clés, déjà affichées en bulles dans le panneau de droite : elle venait se superposer au texte de la carte. Elle n'apparaît plus que s'il y a des **marqueurs** ou des blessures à signaler (« Grizzly Bears — marqueurs +1/+1 : 2 »). 373 tests OK.
- Lot 120 : **équipements attachés**. (1) Déplacer une créature équipée **déplace ses équipements et auras** avec elle (même écart conservé) ; (2) deux équipements sur la même créature ne se superposent plus : ils sont posés en **cascade** à côté de leur hôte, à l'équipement (`Attach`), à la pose d'une aura et dans « Réorganiser mon plateau » (avant, tous recevaient le même décalage et on n'en voyait qu'un). Vérifié par test et en navigateur. 374 tests OK.
- Lot 121 : **Kamiz, occlus des Obscura**. Trois défauts pour une même carte. (1) `DB$ Connive` ne lisait que la source (`Self`) et ignorait `Defined$ Targeted` : la créature ne conspirait jamais. (2) Le ciblage peut utiliser le **`ValidTgts` du script Forge** (`Creature.attacking`) au lieu de deviner à partir du texte — une base en français ou une description en anglais ne perturbe plus la fenêtre. (3) Une capacité déclenchée qui **exige une cible** et n'en a aucune ne va plus sur la pile (603.3b) : plus de fenêtre de ciblage vide, ni de question « choisir une autre créature attaquante » sans cible désignée — le journal dit « Capacité de X ignorée : aucune cible légale ». Vérifié : enchaînement complet (imblocable → connive → double initiative à une autre attaquante) et cas d'une attaquante protégée du noir. 376 tests OK.
- Lot 122 : **quatre retouches d'affichage**. Équipements et auras se posent **derrière leur hôte, décalés vers le haut** (on voit le haut de chaque carte, jamais à droite : plus d'empiètement sur la créature voisine), et la réorganisation leur **réserve la hauteur** pour ne pas toucher la rangée du dessous. Au déclenchement des attaquantes, celles qui **peuvent attaquer sont surlignées** (liseré orange). Les marqueurs **+1/+1 et -1/-1 s'affichent sur la carte** en pastilles verte / rouge (cliquables comme les autres) au lieu d'une infobulle. « conspire » corrigé en **connive** (le mot imprimé en français). 377 tests OK.
- Lot 123 : **trois retouches**. (1) Un permanent non-terrain avec une **capacité de mana** (Ignoble hiérarche) est surligné comme jouable — les terrains restent neutres, sinon tout le plateau s'allume. (2) Le menu de choix de couleur d'une capacité de mana a une entrée **✖ Annuler** (rien n'est payé tant que la couleur n'est pas choisie). (3) Un contresort n'est plus proposé quand la pile ne contient **qu'une capacité** : la cible « sort » est lue dans `TargetType$ Spell` du script Forge (indépendant de la langue du texte) — Mana Drain était proposé sur Doyen aux rameaux d'osier. 378 tests OK.
- Lot 124 : **coût « retirez un marqueur de CARDNAME »**. Les capacités du type « {G}, retirez un marqueur -1/-1 de cette créature : détruisez l'artefact ou l'enchantement ciblé » (Doyen aux rameaux d'osier, Wickerbough Elder, Grim Poppet…) payaient le mana mais **laissaient le marqueur**. Le coût est maintenant lu dans le texte de la capacité (nombres en lettres ou chiffres, marqueurs nommés ou `+1/+1`/`-1/-1`), vérifié à l'activation (refus si le marqueur manque) et **réellement retiré** au paiement, avec la ligne « 1 marqueur(s) -1/-1 retiré(s) (coût) ». Vérifié dans les deux sens. 379 tests OK.
- Lot 125 : **cinq retouches**. (1) Le menu « Quelle couleur ? » d'une **source de mana** (Ignoble hiérarche, terrains) a l'entrée **✖ Annuler** — elle manquait là, alors qu'elle existait sur les capacités activées. (2) Les **équipements s'empilent dans le coin haut-droit** de l'hôte : la créature reste au premier plan, le 2ᵉ équipement au 2ᵉ plan, le 3ᵉ au 3ᵉ plan (`attZ` sert de z-index, hôte à 45). (3) Les choix multiples (Kamiz « choisir une autre créature attaquante », **prolifération**) affichent l'**image** de chaque carte au-dessus du libellé. (4) Le mot-clé **Équipement** ne génère plus d'infobulle (le type de carte n'est pas une capacité). (5) **Ninjutsu** : il était refusé quand le jeu saute l'étape des bloqueurs (aucun bloqueur possible) — il est maintenant accepté aussi à l'étape de **fin de combat**, où les attaquantes sont encore attaquantes. Vérifié : l'attaquant revient en main, le ninja arrive engagé et attaquant. 380 tests OK.
- Lot 126 : (1) **Taxe de commandant** affichée quel que soit le point de vue : le coût effectif est calculé avec le **propriétaire** de la carte, pas avec le joueur qui regarde (le badge d'un commandant adverse montrait le coût imprimé). (2) **Textes de la pile en français** : le paragraphe correspondant du texte français de la carte est utilisé quand il existe (repli sur l'anglais sinon). (3) **Marqueurs en français** : « chorus » → « chœur », charge, huile, commotion, savoir… (4) **Fin de partie** : boutons « ↻ Rejouer » et « 🏠 Retour au salon » au lieu d'un bandeau inerte. (5) **Déclencheur de mort avec marqueurs** : « draw a card for each -1/-1 counter on it » comptait le coût converti (Dusk Urchins piochait 3 cartes sans marqueur) — la valeur est lue dans la **dernière information connue** de la carte. (6) **Effet optionnel sous condition** : un nœud Forge `Optional` avec `ConditionPresent` n'est plus proposé si la condition est fausse (Malcolm demandait « cast the discarded card » avec 1 marqueur au lieu de 4). (7) **Équipements** : le décalage horizontal est borné à l'espace libre jusqu'à la carte voisine — plus de débordement sur la créature de droite. 381 tests OK.
- Lot 127 : **ninjutsu injouable au double-clic**. Le panneau de la carte en main proposait bien « Ninjutsu » au clic droit, mais le geste naturel — le double-clic — se contentait d'un refus, donc le moment passait inaperçu. Désormais : (1) quand le ninjutsu est utilisable, la carte en main est **surlignée en vert** avec une pastille 🥷 ; (2) le **double-clic** déclenche le ninjutsu quand le sort ne peut pas être lancé (idem pour « prédire ») ; (3) la fenêtre inclut l'étape de fin de combat. Vérifié au navigateur : carte `playable` + pastille, et le double-clic ouvre « Choisis l'attaquant à renvoyer en main ». 381 tests OK.
- Lot 128 : **nouveau mode de priorité « Jamais hors de mon tour »**. Dans ⚙ Options → « Quand le jeu s'arrête pour toi », troisième choix : hors de son tour, le joueur **passe toujours**, même s'il aurait pu répondre à un sort ou activer une capacité (pour les tests). Sur son propre tour, il fonctionne comme « Auto ». Un de ses déclencheurs en attente de cible arrête toujours le jeu (sinon le choix se perdrait). `shouldAutoPass` est exposé pour les tests. 382 tests OK.
- Lot 129 : **questions d'effets optionnels courtes et en français**. Le bandeau reprenait tout le texte anglais de la capacité (« put a chorus counter on it. Draw a card, then discard a card… — le faire ? »). Il pose maintenant la question du nœud Forge : « **Voulez-vous jouer la carte défaussée ?** » (verbe de `DB$` + objet de `DefinedDesc$`, ou « la carte défaussée » quand la carte mémorisée est au cimetière). Repli sur le texte de la capacité traduit par `frSentence` si le nœud ne peut pas être décrit. Le **journal des déclencheurs** utilise aussi le texte français de la carte quand il existe. 382 tests OK.
- Lot 130 : **français dans la pile et le journal**. Les textes de capacités écrits en dur **en anglais par le moteur** (exaltation, flanquement, sacrifice, pioche, trésor) sont traduits à **l'affichage** — le moteur continue de les analyser tels quels, donc aucune règle ne bouge. Les cartes **sans version française** utilisent la traduction automatique déjà mise en cache par l'app. La ligne d'activation (« active §0 : « … » ») et le journal des déclencheurs passent par `frSentence` : le texte français de la carte est repris tel quel. Vérifié au navigateur : pile et journal affichent « Une créature ciblée gagne -1/-1 jusqu'à la fin du tour. » 382 tests OK.
- Lot 131 : **émojis des marqueurs et des mots-clés**. Sur les cartes, un marqueur nommé devient un émoji + son nombre : chœur → **🩷 1**, charge → **⚡ 2**, huile 🛢️, commotion 💫, bouclier 🛡️, savoir 📖, temps ⌛, poison ☠️, etc. (une quarantaine de marqueurs ; le nom français reste dans l'infobulle, le clic ±1 ne change pas). Les **zones** gagnent leur icône : 📚 bibliothèque, 🪦 cimetière, 🌀 exil, 👑 commandement. Les **étiquettes de mots-clés** complètent leur liste : protection 🔒, peur 😨, intimidation 😱, ombre 🌑, flanquement 🐎, bushido 🗾, absorption 🫧, annihilateur 💥, mêlée 🤺, furtivité 🕵️, équitation 🐴, saccage 🐗, exaltation 👑, exploitation ⚰️, persistance 💠, revenance 🧿, phasage 👓, cri de guerre 📣. Enfin les **noms de marqueurs dans le journal** passent par `CTRL()` : « 1 marqueur chœur » au lieu de « 1 marqueur chorus ». Vérifié au navigateur : `🩷 1`, `⚡ 2`, `📚/🪦/🌀/👑`. 382 tests OK.
- Lot 132 : **déclencheurs de la pile en français**. La phrase du déclencheur restait en anglais (« Whenever you attack : … »). Elle est traduite via `frSentence` (exporté par le moteur) et réduite à sa proposition : « **À chaque fois que vous attaquez** : … ». **Menus de choix avec images** : la question « copier quel permanent ? » venait de l'overlay de choix du moteur (`addPick`), pas du menu contextuel — un rendu distinct que les images n'avaient pas. Toute option qui désigne une carte affiche maintenant son illustration (et « Ne rien copier » reste un bouton simple). **Règle des légendes** : (1) elle ne s'applique plus quand un permanent du contrôleur porte « The “legend rule” doesn’t apply to permanents you control » — lu sur le **texte de la carte d'origine**, donc valable aussi pour Sakashima devenu copie (le guillemet typographique et l'apostrophe courbe sont acceptés) ; (2) quand elle s'applique, **le contrôleur choisit** quel légendaire il garde (`askPick`, en attente par groupe pour ne pas boucler) au lieu de perdre automatiquement le plus ancien. Tests 384 et 385. Vérifié au navigateur : pile « À chaque fois que vous attaquez : … », 2 images sur les 2 options de copie. 384 tests OK.

