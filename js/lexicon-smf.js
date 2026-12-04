// Tous les mots du lexique smfcorp.net (n° de fiche, nom FR, nom EN) avec une définition courte rédigée pour ce site
// (l'effet du mot, pas son histoire). Description vide : celle de MT.LEXICON (même nom anglais) est utilisée.
(function () {
  const MT = (window.MT = window.MT || {});
  const RAW = `9217|Fusion|Fuse|Carte double : depuis la main, on peut lancer les deux moitiés ensemble en payant les deux coûts.
9218|Extorsion|Extort|
9219|Évolution|Evolve|
9220|Coup de sang|Bloodrush|Défausser la carte (payer son coût) pour donner sa force / endurance et ses capacités à une créature attaquante jusqu'à la fin du tour.
9221|Bataillon|Battalion|Se déclenche quand cette créature et au moins deux autres attaquent.
9222|Cryptage|Cipher|Après la résolution, exiler la carte « encodée » sur une créature : chaque fois qu'elle inflige des blessures de combat à un joueur, on peut relancer une copie du sort gratuitement.
9224|APNAP|Active player, Nonactive player|Ordre de résolution : le joueur actif met ses déclenchements sur la pile d'abord, puis les autres dans l'ordre du tour (donc ceux du joueur actif se résolvent en dernier).
9225|BREAD|BREAD|Méthode de choix de cartes en draft : Bombes, Removal (destruction), Evasion, Aggro, Déchets.
9226|DEBT|DEBT|Méthode de choix de cartes en draft (variante de BREAD).
9234|Vorthos|Vorthos|Joueur qui s'intéresse surtout à l'histoire et à l'univers de Magic.
9237|Futurshiftée|Futureshifted|Carte de Vision de l'avenir au cadre « futuriste », reprenant des mécaniques à venir.
9239|Colorshiftée|Colorshifted|Ancienne carte réimprimée (Chaos planaire) dans une autre couleur.
9240|Timeshiftée|Timeshifted|Ancienne carte réimprimée avec son vieux cadre (Spirale temporelle).
9241|Strictement pire|Strictly worse|Carte moins bonne qu'une autre en tout point (même effet, coût plus élevé…).
9242|Fonctionnellement identique|Functionally identical|Deux cartes différentes qui font exactement la même chose.
9244|Strictement meilleure|Strictly better|Carte meilleure qu'une autre en tout point.
9248|Praetor|Praetor|Les grands dirigeants phyrexians (une créature légendaire par couleur).
9249|Hippogriffe|Hippogriff|Type de créature.
9250|Gremlin|Gremlin|Type de créature.
9251|Germe|Germ|Type de créature : jeton 0/0 créé par l'arme vivante, qui porte l'équipement.
9252|Association d'âmes|Soulbond|La créature peut s'associer à une autre créature non associée quand l'une des deux arrive : les deux gagnent le bonus indiqué tant qu'elles restent associées.
9253|Miracle|Miracle|Si c'est la première carte piochée du tour, on peut la révéler et la lancer tout de suite pour son coût de miracle (réduit).
9254|Trick|Trick|Éphémère joué en combat pour surprendre l'adversaire (bonus de force, protection…).
9255|Thon|Thon|Argot : adversaire faible ou facile à battre.
9256|Loup-garou|Werewolf|Type de créature, souvent des cartes recto verso qui se transforment de jour / de nuit.
9257|Heure fatidique|Fateful hour|Bonus si on a 5 points de vie ou moins.
9258|Survivance|Undying|
9259|RDW|Red Deck Wins|Deck rouge agressif : petites créatures et sorts de blessures directes.
9260|Morbidité|Morbid|
9262|Moderne|Modern|Format construit : cartes imprimées depuis Huitième édition, avec une liste de cartes bannies.
9264|Zombie|Zombie|Type de créature.
9265|Sorcier|Wizard|Type de créature.
9266|Guerrier|Warrior|Type de créature.
9267|Vampire|Vampire|Type de créature.
9268|Surrakar|Surrakar|Type de créature.
9269|Sortisan|Spellshaper|Type de créature : créatures dont la capacité activée demande de défausser une carte.
9270|Engeance|Spawn|Type de créature (jetons Eldrazi 0/1 qui se sacrifient pour {C}).
9271|Sirène|Siren|Type de créature.
9272|Shamane|Shaman|Type de créature.
9273|Éclaireur|Scout|Type de créature.
9274|Ondin|Merfolk|Type de créature.
9275|Harpie|Harpy|Type de créature.
9276|Mégère|Hag|Type de créature.
9277|Griffon|Griffin|Type de créature.
9278|Gorgonoïde|Gorgon|Type de créature.
9279|Golem|Golem|Type de créature.
9280|Gobelin|Goblin|Type de créature.
9281|Chèvre|Goat|Type de créature.
9282|Gnome|Gnome|Type de créature.
9283|Géant|Giant|Type de créature.
9284|Gargouille|Gargoyle|Type de créature.
9285|Fongus|Fungus|Type de créature.
9286|Grenouille|Frog|Type de créature.
9287|Renard|Fox|Type de créature.
9288|Poisson|Fish|Type de créature.
9289|Furet|Ferret|Type de créature.
9290|Peuple fée|Faerie|Type de créature.
9291|Œil|Eye|Type de créature.
9292|Élan|Elk|Type de créature.
9293|Elfe|Elf|Type de créature.
9294|Éléphant|Elephant|Type de créature.
9295|Élémental|Elemental|Type de créature.
9296|Eldrazi|Eldrazi|Type de créature : créatures colossales, souvent incolores, avec annihilateur ou engeances.
9297|Ancêtre|Elder|Type de créature.
9298|Éfrit|Efreet|Type de créature.
9299|Nain|Dwarf|Type de créature.
9300|Dryade|Dryad|Type de créature.
9301|Drone|Drone|Type de créature.
9302|Cuirassé|Dreadnought|Type de créature.
9303|Drakôn|Drake|Type de créature.
9304|Dragon|Dragon|Type de créature.
9305|Djinn|Djinn|Type de créature.
9306|Diable|Devil|Type de créature.
9307|Démon|Demon|Type de créature.
9308|Crocodile|Crocodile|Type de créature.
9309|Crabe|Crab|Type de créature.
9310|Construction|Construct|Type de créature.
9311|Cocatrix|Cockatrice|Type de créature.
9312|Chimère|Chimera|Type de créature.
9313|Céphalide|Cephalid|Type de créature.
9314|Centaure|Centaur|Type de créature.
9315|Chat|Cat|Type de créature.
9316|Caribou|Caribou|Type de créature.
9317|Chameau|Camel|Type de créature.
9318|Camaride|Camarid|Type de créature.
9319|Annonciateur|Bringer|Type de créature.
9320|Sanglier|Boar|Type de créature.
9321|Scintimite|Blinkmoth|Type de créature.
9322|Oiseau|Bird|Type de créature.
9323|Ours|Bear|Type de créature.
9324|Chauve-souris|Bat|Type de créature.
9325|Basilic|Basilisk|Type de créature.
9326|Blaireau|Badger|Type de créature.
9327|Ouvrier spécialisé|Assembly-worker|Type de créature.
9328|Grand singe|Ape|Type de créature.
9329|Fourmilier|Anteater|Type de créature.
9330|Allié|Ally|Type de créature, avec des capacités qui se déclenchent quand un Allié arrive sous ton contrôle.
9331|Identité couleur|Color identity|
9332|EDH|Elder Dragon Highlander|Ancien nom du format Commander.
9333|Commander (format)|Commander (format)|Format multijoueur : 100 cartes toutes différentes (sauf terrains de base) dont un commandant légendaire, 40 points de vie, cartes dans l'identité de couleur du commandant.
9334|Union des forces|Join forces|Chaque joueur peut payer autant de mana qu'il veut ; l'effet dépend du total payé par tous.
9335|Défense talismanique|Hexproof|
9336|Dominarien|Dominarian|Habitant du plan de Dominaria.
9337|Dominaria|Dominaria|Plan d'origine de nombreuses histoires de Magic.
9338|Monstruosité (créature)|Hellion|Type de créature (Hellion).
9339|Hippopotame|Hippo|Type de créature.
9340|Homaride|Homarid|Type de créature.
9341|Homoncule|Homunculus|Type de créature.
9342|Cheval|Horse|Type de créature.
9343|Chien de chasse|Hound|Type de créature.
9344|Humain|Human|Type de créature.
9345|Hyène|Hyena|Type de créature.
9346|Illusion|Illusion|Type de créature, souvent sacrifiée quand elle devient la cible d'un sort.
9347|Diablotin|Imp|Type de créature.
9348|Incarnation|Incarnation|Type de créature (cycle de créatures qui donnent un bonus depuis le cimetière).
9349|Insecte|Insect|Type de créature.
9350|Méduse|Jellyfish|Type de créature.
9351|Djaggernaut|Juggernaut|Type de créature.
9352|Abuser|Break|Exploiter une carte ou une combinaison de façon trop puissante.
9353|Hydre|Hydra|Type de créature, souvent avec des marqueurs +1/+1 (X).
9354|Arme vivante|Living weapon|Quand l'équipement arrive, crée un jeton Germe 0/0 noir et l'équipe.
9355|Cri de guerre|Battle cry|Quand cette créature attaque, les autres créatures attaquantes gagnent +1/+0.
9356|Kavru|Kavu|Type de créature.
9357|Kirin|Kirin|Type de créature.
9358|Sangami|Kithkin|Type de créature.
9359|Kobold|Kobold|Type de créature.
9360|Kor|Kor|Type de créature.
9361|Kraken|Kraken|Type de créature.
9362|Lamassu|Lammasu|Type de créature.
9363|Léviathan|Leviathan|Type de créature.
9364|Litique|Licid|Type de créature qui peut devenir une aura attachée à une autre créature.
9365|Lézard|Lizard|Type de créature.
9366|Manticore|Manticore|Type de créature.
9367|Masticore|Masticore|Type de créature.
9368|Art des métaux|Metalcraft|
9369|Proliférer|Proliferate|
9370|Infection|Infect|
9371|Emblème|Emblem|Objet dans la zone de commandement (souvent créé par un planeswalker) dont l'effet dure toute la partie ; il ne peut pas être détruit.
9372|Métathran|Metathran|Type de créature.
9373|Bovidé|Ox|Type de créature.
9374|Pégase|Pegasus|Type de créature.
9375|Minotaure|Minotaur|Type de créature.
9376|Mangouste|Mongoose|Type de créature.
9377|Moine|Monk|Type de créature.
9378|Lunaréen|Moonfolk|Type de créature.
9379|Mutant|Mutant|Type de créature.
9380|Myr|Myr|Type de créature (petites créatures artefacts, souvent productrices de mana).
9381|Mystique|Mystic|Type de créature.
9382|Nautile|Nautilus|Type de créature.
9383|Nephilim|Nephilim|Type de créature.
9384|Cauchemar|Nightmare|Type de créature.
9385|Chassenuit|Nightstalker|Type de créature.
9386|Neugle|Noggle|Type de créature.
9387|Nomade|Nomad|Type de créature.
9388|Pieuvre|Octopus|Type de créature.
9389|Ogre|Ogre|Type de créature.
9390|Orbe|Orb|Type de créature.
9391|Orque|Orc|Type de créature.
9392|Orgg|Orgg|Type de créature.
9393|Orphe|Ouphe|Type de créature.
9395|Force|Power|Le premier nombre d'une créature (X/…) : les blessures qu'elle inflige en combat.
9397|Capacité de loyauté|Loyalty ability|Capacité de planeswalker dont le coût ajoute ou retire des marqueurs loyauté ; une seule par tour et par planeswalker, en phase principale, pile vide.
9398|Rebond|Rebound|
9399|Armure d'ombre|Umbra armor|Si la créature enchantée devait être détruite, on retire à la place toutes ses blessures et on détruit cette aura.
9400|Annihilateur|Annihilator|
9401|Monteur de niveau|Leveler|Créature avec « montée de niveau » : elle gagne des capacités selon son nombre de marqueurs niveau.
9402|Montée de niveau|Level up|Payer le coût (rituel) : mettre un marqueur niveau sur la créature ; ses bonus dépendent du nombre de marqueurs.
9403|Reserved list|Reserved list|Liste de vieilles cartes que Wizards s'est engagé à ne jamais réimprimer.
9404|Capacité récurrente|Evergreen ability|Mot-clé présent dans presque toutes les éditions (vol, piétinement, célérité…).
9405|De base|Basic|Super-type des terrains de base (Plaine, Île, Marais, Montagne, Forêt, Désert enneigé…).
9406|T3|Type 3|Ancien format très restreint (vieux nom).
9407|Multikick|Multikicker|Comme le kicker, mais on peut payer le surcoût autant de fois qu'on veut ; l'effet est répété pour chaque paiement.
9408|Choix|Pick|En draft : la carte qu'on prend dans un booster.
9409|Premier choix|First pick|La meilleure carte d'un booster, prise en premier en draft.
9410|Régénération|Regeneration|
9413|WW|Weenie White|Deck blanc de petites créatures rapides.
9414|Troll à deux têtes|Two-Headed Giant|Format en équipes de deux : chaque équipe partage ses points de vie (30) et joue ses tours ensemble.
9415|T2T|2HG|Abréviation de Troll à deux têtes.
9416|DCI|Duelists' Convocation International|Ancien organisme officiel des tournois de Magic.
9417|Bloc (format)|Block (format)|Format construit limité aux cartes d'un même bloc d'éditions.
9418|T1.5|Type 1.5|Ancien nom du format Legacy.
9419|T1.X|Type 1.X|Ancien format intermédiaire entre Vintage et Legacy.
9420|T1|Type 1|Ancien nom du format Vintage.
9421|Vintage (format)|Vintage (format)|Format avec toutes les cartes de l'histoire ; certaines sont restreintes à un exemplaire.
9422|Legacy (format)|Legacy (format)|Format avec toutes les cartes de l'histoire, sauf une liste de cartes bannies.
9423|Éternel|Eternal|Formats où toutes les éditions sont autorisées (Vintage, Legacy, Commander…).
9424|Étendu|Extended|Ancien format construit (les éditions des dernières années).
9425|T2|Type 2|Ancien nom du format Standard.
9427|Standard (format)|Standard (format)|Format construit avec seulement les éditions récentes.
9435|Non-permanent|Non permanent|Carte qui ne reste pas en jeu : éphémère ou rituel.
9436|Étape|Step|Subdivision d'une phase du tour (entretien, pioche, déclaration des attaquants…).
9441|Joueur|Player|Une des personnes qui jouent la partie.
9444|Terrain bicolore|Bicolor land|Terrain qui produit du mana de deux couleurs.
9445|Cycle|Cycle|Groupe de cartes semblables, souvent une par couleur.
9447|Nom de carte|Card name|Le nom imprimé en haut de la carte ; « nommer une carte » se fait avec ce nom.
9449|Deck-building|Deck-building|Construction d'un deck.
9450|Action à mot-clé|Keyword action|Verbe avec un sens de règles précis : détruire, exiler, sacrifier, regard, meuler, enquêter…
9456|Hasbro|Hasbro|Société propriétaire de Wizards of the Coast.
9458|Terme obsolète|Obsolete term|Ancien mot de règles qui n'est plus utilisé.
9460|Classe|Class|Type de créature lié au métier (Guerrier, Sorcier…) ; voir aussi l'enchantement Classe.
9461|Race|Race|Type de créature lié à l'espèce (Elfe, Humain, Gobelin…).
9462|Faune et flore du Multivers|Multiverse wildlife|Créatures et plantes des différents plans.
9467|Plan|Plane|Un des mondes du Multivers (Dominaria, Zendikar…) ; en Planechase, carte de plan.
9470|Joueur professionnel|Proplayer|Joueur qui gagne sa vie en tournois.
9471|Nom de deck|Deck name|Surnom donné à un archétype de deck.
9472|Capacité à mot-clé|Keyword ability|Capacité résumée par un mot (vol, piétinement…), avec un texte de rappel.
9474|Zendikar|Zendikar|Plan des terrains vivants et des Eldrazi.
9475|Sejiri|Sejiri|Région de Zendikar.
9476|Jwar|Jwar|Région de Zendikar.
9477|Agadeem|Agadeem|Région de Zendikar.
9478|Tournebois|Turntimber|Région de Zendikar.
9479|Tranchées de Makindi|Makindi Trenches|Région de Zendikar.
9480|Ondou|Ondu|Région de Zendikar.
9481|Roulis|Roil|Phénomène des terres changeantes de Zendikar.
9482|Porte des Mers|Sea Gate|Région de Zendikar.
9483|Hédron|Hedron|Pierres flottantes de Zendikar qui emprisonnaient les Eldrazi.
9484|Eméria|Emeria|Région de Zendikar.
9485|Oumara|Umara|Région de Zendikar.
9486|Oran-Rief|Oran-Rief|Région de Zendikar.
9487|Halimar|Halimar|Région de Zendikar.
9488|Tazeem|Tazeem|Région de Zendikar.
9489|Kazuul|Kazuul|Région de Zendikar.
9490|Murasa|Murasa|Région de Zendikar.
9491|Tajuru|Tajuru|Région de Zendikar.
9492|Bala Ged|Bala Ged|Région de Zendikar.
9493|Joraga|Joraga|Région de Zendikar.
9494|Akoum|Akoum|Région de Zendikar.
9496|Exiler|Exile|
9497|Affa|Affa|Région de Zendikar.
9498|Malakir|Malakir|Région de Zendikar.
9499|Citerne d'Hagra|Hagra Cistern|Région de Zendikar.
9500|Guul Draz|Guul Draz|Région de Zendikar.
9501|Toucheterre|Landfall|
9502|Type de créature|Creature type|Sous-type d'une créature (Elfe, Dragon, Guerrier…), écrit après le tiret.
9503|Éclat|Shard|Groupe de trois couleurs alliées (une couleur et ses deux voisines) : Bant, Esper, Grixis, Jund, Naya.
9504|Naya|Naya|Éclat vert-rouge-blanc.
9505|Jund|Jund|Éclat noir-rouge-vert.
9506|Grixis|Grixis|Éclat bleu-noir-rouge.
9507|Esper|Esper|Éclat blanc-bleu-noir.
9508|Bant|Bant|Éclat vert-blanc-bleu.
9509|Guilde|Guild|Paire de deux couleurs, nommée d'après les guildes de Ravnica.
9510|Simic|Simic|Guilde vert-bleu.
9511|Rakdos|Rakdos|Guilde noir-rouge.
9512|Azorius|Azorius|Guilde blanc-bleu.
9513|Orzhov|Orzhov|Guilde blanc-noir.
9514|Gruul|Gruul|Guilde rouge-vert.
9515|Izzet|Izzet|Guilde bleu-rouge.
9516|Golgari|Golgari|Guilde noir-vert.
9517|Boros|Boros|Guilde rouge-blanc.
9518|Selesnya|Selesnya|Guilde vert-blanc.
9519|Dimir|Dimir|Guilde bleu-noir.
9520|Action basée sur un état|State-based action|Vérifications automatiques chaque fois qu'un joueur reçoit la priorité : créature à 0 d'endurance ou blessures mortelles, joueur à 0 PV, 10 poisons, règle des légendes…
9521|Effet basé sur un état|State-based effect|Ancien nom des actions basées sur un état.
9522|ABE|SBA|Abréviation d'action basée sur un état.
9523|EBE|SBE|Abréviation d'effet basé sur un état.
9524|Fortification|Fortification|Sous-type d'artefact qui s'attache à un terrain (comme un équipement pour les créatures).
9525|CCM|CMC|Coût converti de mana : ancien nom de la valeur de mana.
9526|Coût converti de mana|Converted mana cost|Ancien nom de la valeur de mana (total du coût de mana).
9527|Domaine|Domain|Bonus selon le nombre de types de terrains de base parmi tes terrains (jusqu'à 5).
9528|Texte de rappel|Reminder text|Texte en italique entre parenthèses qui explique un mot-clé ; il n'a pas d'effet de règles.
9529|Mot-clé|Keyword|Mot qui résume une capacité ou une action de règles.
9530|Cascade|Cascade|
9531|En jeu|In play|Ancien nom du champ de bataille.
9532|Intimidation|Intimidate|
9533|Équipement (capacité)|Equip|Payer le coût : attacher cet équipement à une de tes créatures (vitesse rituel).
9534|Mot de capacité|Ability Word|Mot en italique (raid, toucheterre…) qui regroupe des capacités semblables ; il n'a pas de règle propre.
9535|Champ de bataille|Battlefield|
9536|Capacité de sort|Spell ability|Texte d'un éphémère ou d'un rituel, appliqué quand le sort se résout.
9537|Capacité statique|Static Ability|Capacité toujours active tant que la carte est en jeu, sans activation ni déclenchement.
9539|Arbitrairement grand|Arbitrary large|Nombre aussi grand qu'on veut (combo infinie).
9540|Blessures de combat|Combat damage|Blessures infligées par les créatures attaquantes et bloqueuses à l'étape des blessures.
9542|Arpenteurs des plans|Planeswalkers|Personnages qui voyagent entre les plans ; cartes de type planeswalker.
9543|Arpenteur|Planeswalker|Abréviation de planeswalker.
9544|Z|Z|Symbole de variable, comme X et Y.
9545|Y|Y|Deuxième variable de coût ou d'effet, comme X.
9546|Capacité d'évasion|Evasion ability|Capacité qui rend une créature difficile à bloquer (vol, menace, distorsion…).
9547|Fat Pack|Fatpack|Boîte de boosters avec accessoires (dés, terrains, guide).
9548|Booster|Booster|Paquet de cartes aléatoires.
9549|Boost|Boost|Bonus temporaire de force / endurance.
9550|Fixeur de mana|Mana fixer|Carte qui aide à produire les bonnes couleurs de mana.
9551|Sider|Side|Changer des cartes entre le deck et la réserve entre deux manches.
9552|Désider|Unside|Remettre les cartes de réserve hors du deck.
9553|Jeu principal|Main deck|Les cartes du deck, hors réserve.
9554|Tuteur|Tutor|Carte qui va chercher une carte dans la bibliothèque.
9555|Boîte à outils|Toolbox|Deck avec des réponses variées en un exemplaire, qu'on va chercher selon la situation.
9556|Bloc|Block|Groupe d'éditions qui se suivent dans la même histoire.
9557|Cible légale|Legal target|Objet ou joueur qui correspond à ce que la cible demande ; si toutes les cibles deviennent illégales, le sort ne fait rien.
9558|Légale|Legal|Carte autorisée dans un format.
9559|Bannie|Banned|Carte interdite dans un format.
9560|Aggro-contrôle|Aggro-control|Deck qui attaque tôt puis protège son avantage avec des contresorts ou des destructions.
9561|Bête|Beast|Type de créature.
9562|Terrain non-base|Nonbasic land|Tout terrain qui n'a pas le super-type « de base ».
9563|Terrain de base|Basic land|
9564|Terrain|Land|
9565|Artefact|Artifact|
9566|Pentavite|Pentavite|Type de créature.
9567|Parasite|Pest|Type de créature.
9568|Rhinocéros|Rhino|Type de créature.
9569|Phénix|Phoenix|Type de créature, souvent capable de revenir du cimetière.
9570|Pirate|Pirate|Type de créature.
9571|Exhumation|Unearth|
9572|Dévorement|Devour|En arrivant, la créature peut sacrifier d'autres créatures ; elle reçoit N marqueurs +1/+1 par créature sacrifiée.
9573|Exaltation|Exalted|
9574|Cyclope|Cyclops|Type de créature.
9575|Soldat|Soldier|Type de créature.
9576|Pinceur|Pincher|Type de créature.
9577|Plante|Plant|Type de créature.
9578|Prisme|Prism|Type de créature.
9579|Propagateur|Carrier|Type de créature.
9580|Chromatique|Chroma|Effet qui compte les symboles de mana d'une couleur dans les coûts.
9581|Pistage|Retrace|
9582|Lapin|Rabbit|Type de créature.
9583|Avatar|Avatar|Type de créature.
9584|Rat|Rat|Type de créature.
9585|Reflet|Reflection|Type de créature.
9586|Gredin|Rogue|Type de créature.
9587|Salamandre|Salamander|Type de créature.
9588|Sable|Sand|Type de créature.
9589|Saprobionte|Saproling|Type de créature (souvent des jetons 1/1 verts).
9590|Satyre|Satyr|Type de créature.
9591|Exécuteur|Finisher|Carte puissante qui termine la partie.
9592|Épouvantail|Scarecrow|Type de créature.
9593|Dégénéré|Broken|Carte ou combo beaucoup trop puissante.
9594|Gamebreaker|Gamebreaker|Carte qui gagne la partie à elle seule.
9595|Juzám|Juzám|Surnom du Djinn Juzám, vieille carte célèbre.
9596|Kenny|Kenny|Argot : joueur qui perd toujours.
9597|Coût de lancement total|Total Casting Cost|Ancien nom de la valeur de mana.
9598|Invoquer|Summon|Ancien mot pour lancer une créature.
9599|Lancé avec succès|Successfully Cast|Ancien terme : sort qui n'a pas été contrecarré.
9600|Rediriger|Redirect|Faire infliger des blessures à une autre cible.
9601|Poly artefact|Poly Artifact|Ancien type d'artefact à capacités multiples.
9602|Définitivement|Permanently|Ancien terme pour un effet sans fin.
9603|Mono artefact|Mono Artifact|Ancien type d'artefact qu'on engageait pour l'utiliser.
9604|Enchantement local|Local Enchantment|Ancien nom de l'aura.
9605|Enchantement global|Global Enchantment|Ancien nom de l'enchantement qui n'est pas une aura.
9606|Pendant|During|Indique le moment où un effet ou une capacité est utilisable.
9607|Compte comme|Counts As|Ancien terme d'équivalence.
9608|Artefact continu|Continuous Artifact|Ancien type d'artefact à effet permanent.
9609|Coût de lancement|Casting Cost|Ancien nom du coût de mana.
9610|Lanceur|Caster|Le joueur qui lance un sort.
9611|Lancer|Cast|Mettre une carte sur la pile en payant ses coûts : c'est alors un sort.
9612|Interruption|Interrupt|Ancien type de carte, fusionné avec l'éphémère.
9613|Source de mana|Mana Source|Ancien type ; aujourd'hui « capacité de mana ».
9614|Sdt|Sdt|Abréviation utilisée par les joueurs (voir la fiche).
9615|Balle d'argent|Silver bullet|Carte très efficace contre un adversaire précis, qu'on va chercher au bon moment.
9616|Slot|Slot|Emplacement d'une carte dans la liste d'un deck.
9617|Coût d'activation|Activation cost|Ce qu'il faut payer (avant les deux-points) pour activer une capacité.
9625|Fast mana|Fast Mana|Cartes qui donnent beaucoup de mana très tôt (Anneau solaire…).
9626|Stompy|Stompy|Deck vert agressif de grosses créatures pas chères.
9627|Un-sets|Un-sets|Éditions humoristiques (Unglued, Unhinged…), non légales en tournoi.
9628|Mise|Ante|Ancienne règle : chaque joueur mettait une carte en jeu de la partie, gagnée par le vainqueur.
9629|Highlander|Highlander|Format où chaque carte n'est présente qu'en un exemplaire.
9630|Weenie|Weenie|Deck de petites créatures pas chères.
9631|Blast|Blast|Sort qui inflige des blessures.
9632|Burn|Burn|Sorts rouges de blessures directes ; deck qui gagne avec.
9633|Casual|Casual|Parties pour le plaisir, hors tournoi.
9634|Rituel|Sorcery|
9635|Désencavé|Graveborn|Type de créature.
9636|Flétrissure|Wither|Les blessures que cette source inflige aux créatures sont des marqueurs -1/-1.
9637|Persistance|Persist|
9638|Conspiration|Conspire|En lançant le sort, on peut engager deux créatures non engagées qui partagent une de ses couleurs pour le copier.
9639|Légendaire|Legendary|
9640|Sur-type|Supertype|Mot avant le type : légendaire, de base, neigeux, du monde.
9641|Sous-type|Subtype|Mot après le tiret : type de créature, Aura, Équipement…
9642|Type|Type|Créature, artefact, enchantement, terrain, planeswalker, éphémère, rituel, bataille…
9643|Vanilla|Vanilla|Créature sans aucune capacité.
9644|Grizzlis|Bears|Créature 2/2 pour 2 mana.
9645|Meule|Mill|
9646|Déchu|Déchéance|Argot : créature ou carte devenue mauvaise.
9647|Appariement|Pairing|Désignation des adversaires d'une ronde de tournoi.
9648|Bye|Bye|Ronde gagnée sans jouer, faute d'adversaire.
9649|Johnny|Johnny|Profil de joueur qui aime créer des combos originales.
9650|Hardcaster|Hardcast|Lancer un sort en payant son coût normal (au lieu d'un coût alternatif).
9651|Timmy|Timmy|Profil de joueur qui aime les grosses créatures et les gros effets.
9652|Spike|Spike (player)|Profil de joueur qui joue pour gagner.
9653|Scorpion|Scorpion|Type de créature.
9654|Grand serpent|Serpent|Type de créature.
9655|Ombre|Shade|Type de créature (souvent : {B} : +1/+1).
9656|Atog|Atog|Type de créature (sacrifie des artefacts pour grandir).
9657|Bibule|Beeble|Type de créature.
9658|Lhurgoyf|Lhurgoyf|Type de créature dont la taille dépend des cartes dans les cimetières.
9659|Changeforme|Shapeshifter|Type de créature.
9660|Mouton|Sheep|Type de créature.
9661|Rebelle|Rebel|Type de créature.
9662|Squelette|Skeleton|Type de créature.
9663|Mercenaire|Mercenary|Type de créature.
9664|Slivoïde|Sliver|Type de créature : chaque Slivoïde donne sa capacité à tous les Slivoïdes.
9665|Slith|Slith|Type de créature.
9666|Ange|Angel|Type de créature.
9667|Limace|Slug|Type de créature.
9668|Poisson rouge|Goldfish|Tester un deck seul, contre un adversaire qui ne fait rien.
9669|Fizzler|Fizzle|Sort qui ne fait rien parce que toutes ses cibles sont devenues illégales.
9670|Serpent|Snake|Type de créature.
9671|Recyclage de type|Typecycling|Payer le coût et défausser la carte pour chercher une carte du type indiqué dans sa bibliothèque.
9672|Recyclage de terrain|Landcycling|
9673|Du Monde|World|Super-type : un seul permanent « du monde » peut rester en jeu.
9674|LIFO|LIFO|« Dernier entré, premier sorti » : la pile résout d'abord le dernier sort ajouté.
9675|Spectre|Specter|Type de créature (souvent : fait défausser en infligeant des blessures).
9676|Sphinx|Sphinx|Type de créature.
9677|Araignée|Spider|Type de créature (souvent avec la portée).
9678|Épix|Spike|Type de créature (avec des marqueurs +1/+1 qu'il peut déplacer).
9679|Esprit|Spirit|Type de créature.
9680|Mignon|Minion|Type de créature.
9681|Négociant|Monger|Type de créature.
9682|Chevalier|Knight|Type de créature.
9683|Esquille|Splinter|Type de créature.
9684|CoB|CoB|Abréviation de City of Brass (Cité d'airain).
9685|CoP|CoP|Abréviation des Cercles de protection.
9686|Druide|Druid|Type de créature.
9687|Éponge|Sponge|Type de créature.
9688|Clerc|Cleric|Type de créature.
9689|Calamar|Squid|Type de créature.
9690|Barbare|Barbarian|Type de créature.
9691|Écureuil|Squirrel|Type de créature.
9692|Assassin|Assassin|Type de créature.
9693|Étoile de mer|Starfish|Type de créature.
9694|Tetravite|Tetravite|Type de créature.
9695|Bosquérisson|Brushwagg|Type de créature.
9696|Soltari|Soltari|Type de créature (avec la distorsion).
9697|Dauthi|Dauthi|Type de créature (avec la distorsion).
9698|Super célérité|Super haste|Pouvoir attaquer avec une créature le tour où on la lance, avant même qu'elle soit en jeu (effet humoristique).
9699|Majesté|Grandeur|Défausser une autre carte du même nom pour activer l'effet.
9700|Indestructible|Indestructible|
9701|Thalakos|Thalakos|Type de créature.
9702|Survivant|Survivor|Type de créature.
9703|Déserteur|Deserter|Type de créature.
9704|Mécanoptère|Thopter|Type de créature (souvent des jetons artefacts 1/1 volants).
9705|Enseigne|Flagbearer|Les adversaires doivent cibler un Enseigne s'ils le peuvent.
9706|Srâne|Thrull|Type de créature.
9707|Samouraï|Samurai|Type de créature.
9708|Sylvin|Treefolk|Type de créature.
9709|Citoyen|Citizen|Type de créature.
9710|Berserker|Berserker|Type de créature.
9711|Serf|Serf|Type de créature.
9712|Triskelavite|Triskelavite|Type de créature.
9714|Couard|Coward|Type de créature qui ne peut pas bloquer les Guerriers.
9715|Troll|Troll|Type de créature.
9716|Ninja|Ninja|Type de créature.
9717|Tortue|Turtle|Type de créature.
9718|Zubera|Zubera|Type de créature (avec un effet quand il meurt).
9719|Yéti|Yeti|Type de créature.
9720|Guivre|Wurm|Type de créature.
9721|Apparition|Wraith|Type de créature.
9722|Ver|Worm|Type de créature.
9723|Licorne|Unicorn|Type de créature.
9724|Wombat|Wombat|Type de créature.
9725|Glouton|Wolverine|Type de créature.
9726|Loup|Wolf|Type de créature.
9727|Baleine|Whale|Type de créature.
9728|Anomalie|Weird|Type de créature.
9729|Évolien|Volver|Type de créature.
9730|Viashino|Viashino|Type de créature.
9731|Vedalken|Vedalken|Type de créature.
9732|Phelddagrif|Phelddagrif|Type de créature.
9733|Huître|Oyster|Type de créature.
9734|Limon|Ooze|Type de créature.
9735|Sangsue|Leech|Type de créature.
9736|Horreur|Horror|Type de créature.
9737|Aurochs|Aurochs|Type de créature.
9738|Antilope|Antelope|Type de créature.
9739|Artificier|Artificer|Type de créature.
9740|Archer|Archer|Type de créature.
9741|Archonte|Archon|Type de créature.
9742|Conseiller|Advisor|Type de créature.
9743|Neigeux|Snow|Super-type ; un permanent neigeux qui produit du mana donne du mana neigeux.
9744|Enchantement du monde|World Enchantment|Enchantement « du monde » : quand un nouveau arrive, les autres vont au cimetière.
9745|Cachette|Hideaway|
9746|Transfiguration|Transfigure|Sacrifier la créature et payer : chercher une créature de même valeur de mana et la mettre en jeu (rituel).
9747|Empoisonnement|Poisonous|Quand la créature inflige des blessures de combat à un joueur, il reçoit N marqueurs poison.
9748|Déluge de cimetière|Gravestorm|En lançant le sort, le copier une fois par permanent mis au cimetière ce tour-ci.
9749|Frénésie|Frenzy|Quand la créature attaque sans être bloquée, elle gagne +N/+0.
9750|Fortification (capacité)|Fortify|Payer : attacher la fortification à un terrain que tu contrôles (rituel).
9751|Fouille|Delve|
9752|Contact mortel|Deathtouch|
9753|Destin|Fateseal|Regarder les N cartes du dessus de la bibliothèque d'un adversaire, en mettre au-dessous et le reste dans l'ordre de son choix.
9754|Acharnement|Hellbent|Bonus si tu n'as aucune carte en main.
9755|Irradiance|Radiance|L'effet touche aussi chaque autre permanent qui partage une couleur avec la cible.
9756|Échange d'aura|Aura swap|Payer : échanger cette aura avec une carte d'aura de ta main.
9757|Absorption|Absorb|Prévenir N des blessures que la créature devrait subir de chaque source.
9758|Remous|Ripple|En lançant le sort, révéler les N cartes du dessus : on peut lancer gratuitement celles du même nom, le reste au-dessous.
9759|Greffe|Graft|La créature arrive avec N marqueurs +1/+1 ; quand une autre créature arrive, on peut lui déplacer un marqueur.
9760|GàL|(non usité)|Ancienne abréviation non utilisée.
9761|Duplication|Replicate|
9762|Hantise|Haunt|Quand la carte meurt ou se résout, l'exiler en hantant une créature : son effet se répète quand cette créature meurt.
9763|Soif de sang|Bloodthirst|Si un adversaire a subi des blessures ce tour-ci, la créature arrive avec N marqueurs +1/+1.
9764|Transmutation|Transmute|Payer et défausser : chercher une carte de même valeur de mana (rituel).
9765|Dragage|Dredge|
9766|Convocation|Convoke|
9767|Mana neigeux|Snow mana|Mana produit par un permanent neigeux ; certains coûts demandent {S}.
9768|Renfort|Reinforce|Payer et défausser : mettre N marqueurs +1/+1 sur une créature ciblée (vitesse éphémère).
9769|Incursion|Prowl|Coût alternatif si une créature du même type a infligé des blessures de combat à un joueur ce tour-ci.
9770|Parenté|Kinship|À l'entretien, regarder le dessus de la bibliothèque : si c'est une créature d'un même type, la révéler pour un bonus.
9771|Proxy|Proxy|Carte de remplacement (photocopie, carte annotée) pour tester une carte qu'on n'a pas.
9772|Cantrip|Cantrip|Sort qui pioche une carte en plus de son effet.
9773|Premium|Foil|Version brillante d'une carte.
9774|Playset|Playset|Quatre exemplaires d'une même carte.
9775|Évocation|Evoke|
9776|Appui|Champion|En arrivant, exiler un autre permanent du type indiqué que tu contrôles (sinon sacrifier celui-ci) ; il revient quand celui-ci part.
9777|Changelin|Changeling|
9778|Confrontation|Clash|Chaque joueur révèle sa carte du dessus ; celui qui a la plus grande valeur de mana gagne ; chacun la remet dessus ou dessous.
9779|Planeswalker|Planeswalker|
9780|Prévision|Forecast|Pendant ton entretien, révéler la carte depuis ta main et payer pour obtenir son effet (une fois par tour).
9781|Tribal|Tribal|Ancien type (aujourd'hui « Kindred ») qui donne des types de créature à un non-créature.
9782|Linceul|Shroud|
9783|Portée|Reach|
9784|Lien de vie|Lifelink|
9785|JCC|TCG|Jeu de cartes à collectionner.
9786|Mana death|Mana death|Partie perdue faute d'avoir pioché assez de terrains.
9787|Mana full|Mana Full|Partie perdue en piochant trop de terrains.
9788|Match up|Match up|Confrontation entre deux decks précis et qui y est favori.
9789|Top deck|Topdeck|La carte piochée qui tombe à point.
9791|Draw|Draw|Match nul.
9792|Color death|Color death|Avoir des terrains mais pas les bonnes couleurs.
9793|Drop|Drop|Abandonner un tournoi ; ou « 1-drop » : carte à 1 mana.
9794|Deck check|Deck check|Vérification des decks par les arbitres en tournoi.
9795|Game Loss|GL|Pénalité de tournoi : perte de la manche.
9796|Splasher|Splash|Ajouter une petite touche d'une couleur supplémentaire dans un deck.
9797|Rochester Draft|Rochester Draft|Draft où les boosters sont ouverts face visible sur la table.
9798|FNM|Friday Night Magic|Tournoi amical du vendredi soir en boutique.
9799|Joug des îles|Islandhome|Ancienne capacité : la créature ne peut attaquer que si le défenseur contrôle une Île, et meurt si tu n'en contrôles pas.
9801|Enchanter|Enchant|Ce à quoi une aura peut être attachée (« Enchanter : créature »).
9802|Attacher|Attach|Mettre une aura, un équipement ou une fortification sur un objet.
9803|Aura|Aura|
9804|Disparition|Vanishing|Arrive avec N marqueurs temps ; à ton entretien on en retire un ; quand le dernier part, on la sacrifie.
9805|Mal d'invocation|Summoning sickness|
9806|Ravland|Ravland|Les terrains bicolores de Ravnica (Bouncelands « Karoo » ou Shocklands selon les joueurs).
9807|Kill|Kill|Sort qui tue une créature.
9808|Missplay|Misplay|Erreur de jeu.
9809|Sacrifier|Sacrifice|
9810|Beta|Beta|Deuxième tirage de la première édition (1993).
9811|Alpha|Alpha|Tout premier tirage de Magic (1993).
9812|BEB|BEB|Blue Elemental Blast (Explosion élémentaire bleue).
9813|REB|REB|Red Elemental Blast (Explosion élémentaire rouge).
9814|StP|StP|Swords to Plowshares (Retour au pays).
9815|P9|Power 9|Les neuf cartes les plus puissantes des débuts (Black Lotus, Moxen, Time Walk…).
9816|Bounceland|Bounceland|Terrain qui arrive engagé en renvoyant un terrain en main et produit deux mana.
9818|Biland|Dual-land|Les terrains doubles originaux (Taïga, Toundra…), avec deux types de terrain de base.
9819|Chocland|Shockland|Terrain bicolore qui arrive engagé, sauf si on paie 2 PV.
9820|Fetchland|Fetchland|Terrain qu'on sacrifie (souvent avec 1 PV) pour aller chercher un terrain dans la bibliothèque.
9821|Painland|Painland|Terrain qui donne {C}, ou une couleur en infligeant 1 blessure à son contrôleur.
9822|TfK|TfK|Abréviation de Thirst for Knowledge.
9823|Défenseur|Defender|
9824|Flash|Flash|
9825|Fraction de seconde|Split second|Tant que ce sort est sur la pile, personne ne peut lancer de sort ni activer de capacité (sauf mana).
9826|Suspension|Suspend|
9827|Réserve|Sideboard|Cartes à part (15 en tournoi) qu'on échange avec le deck entre les manches.
9828|Réponse|Response to a spell or ability on the stack|Lancer un sort ou une capacité alors qu'un autre est sur la pile : il se résout avant.
9830|Recouvrement|Recover|Quand une créature va dans ton cimetière, payer pour reprendre cette carte en main, sinon l'exiler.
9831|Mélanger|Shuffle|Mettre la bibliothèque dans un ordre aléatoire.
9832|Solarisation|Sunburst|Arrive avec un marqueur par couleur de mana dépensée pour le lancer.
9833|CA|Card advantage|Avantage de cartes : avoir plus de ressources que l'adversaire.
9834|Bounce|Bounce|Renvoyer un permanent dans la main.
9835|BoB|BoB|Abréviation de Dark Confidant (Bob).
9837|CotV|CotV|Abréviation de Chalice of the Void.
9838|Drain|Drain|Faire perdre des PV à un adversaire et en gagner autant.
9839|BoP|BoP|Abréviation de Birds of Paradise (Oiseaux de paradis).
9840|FoW|FoW|Abréviation de Force of Will.
9841|LoA|LoA|Abréviation de Library of Alexandria.
9842|Créature non bloquée|Unblocked creature|Créature attaquante qu'aucune créature n'a bloquée : elle blesse le joueur (ou planeswalker) attaqué.
9843|Contrôle|Control|Deck qui contre et détruit tout, puis gagne tard dans la partie.
9844|MtG|MtG|Magic: The Gathering.
9845|Environnement|Metagame|Les decks les plus joués du moment dans un format.
9846|Tiers|Tier|Niveau de puissance d'un deck dans un format (tier 1 = les meilleurs).
9847|WotC|Wizards of the Coast|L'éditeur de Magic.
9848|Gène|Disrupt|Effet qui perturbe le jeu de l'adversaire (défausse, taxe…).
9849|Combo|Combo|Combinaison de cartes qui gagne ou fait un effet énorme ; deck basé dessus.
9850|Aggro|Aggro|Deck qui attaque vite et fort.
9851|Spoiler|Spoiler|Liste des cartes d'une édition avant sa sortie.
9852|Permanent|Permanent|
9853|Ordre|Order|Choix de l'ordre (bloqueurs, déclenchements, cartes remises dans la bibliothèque…).
9854|Offrande|Offering|On peut lancer ce sort à vitesse éphémère en sacrifiant une créature du type indiqué, dont le coût est déduit.
9855|Ninjutsu|Ninjutsu|
9856|Enterrer|Bury|Ancien terme : détruire sans régénération possible (aujourd'hui : sacrifier ou détruire).
9857|Vous|You|Sur une carte, « vous » désigne son contrôleur.
9858|Tour|Turn|Le tour d'un joueur : début, phase principale, combat, deuxième phase principale, fin.
9859|Texte d'ambiance|Flavor Text|Texte en italique pour l'histoire, sans effet de jeu.
9860|Sort|Spell|
9861|Révéler|Reveal|
9862|Réserve de mana|Mana pool|
9863|Piocher|Draw|Prendre la carte du dessus de sa bibliothèque et la mettre dans sa main.
9864|Phase principale|Main phase|Phase où l'on peut jouer un terrain et lancer créatures, rituels, etc. (deux par tour).
9865|Phase|Phase|Partie du tour : début, principale, combat, principale, fin.
9866|Étape de dégagement|Untap step|Début du tour : le joueur actif dégage ses permanents ; personne ne reçoit la priorité.
9867|Entretien|Upkeep|Étape après le dégagement, où se déclenchent les capacités « au début de votre entretien ».
9868|Dégager|Untap|Remettre une carte engagée à la verticale.
9869|Enchantement|Enchantment|
9870|Effet|Effect|Ce qui se passe quand un sort ou une capacité se résout.
9871|Engager|Tap|Tourner une carte sur le côté pour l'utiliser ({T}).
9872|Endurance|Toughness|Le second nombre d'une créature : elle meurt si ses blessures atteignent ce nombre.
9873|Défausser|Discard|
9874|Créature bloqueuse|Blocking creature|Créature qui a bloqué un attaquant.
9875|Créature bloquée|Blocked creature|Attaquant bloqué par au moins une créature (il le reste même si le bloqueur part).
9876|Créature attaquante|Attacking creature|Créature déclarée attaquante jusqu'à la fin du combat.
9877|Comme si|As though|L'effet fait comme si une condition était remplie (« comme si elle avait le flash »).
9878|Capacité de mana|Mana ability|Capacité qui produit du mana sans cible : elle ne passe pas par la pile.
9879|Capacité activée|Activated ability|Capacité « coût : effet » qu'on utilise en payant son coût.
9880|Capacité déclenchée|Triggered ability|Capacité « quand / chaque fois que / au début de… » qui se déclenche toute seule.
9881|Capacité|Ability|Texte d'une carte qui produit un effet (statique, activée ou déclenchée).
9882|Contrecarrer|Counter|
9883|Contrôleur|Controller|Le joueur qui contrôle un permanent, un sort ou une capacité (souvent celui qui l'a joué).
9884|Propriétaire|Owner|
9885|Épique|Epic|Après ce sort, tu ne peux plus lancer de sorts de la partie, mais au début de chaque entretien tu en copies l'effet.
9886|Balayage|Sweep|Renvoyer en main des terrains d'un type pour amplifier l'effet.
9887|Transfert|Channel|Effet en payant des points de vie pour du mana (carte Channel).
9888|Sagesse|Wisdom|Ancien nom de mécanique.
9889|Régénérer|Regenerate|La prochaine fois que la créature devrait être détruite ce tour-ci, on la dégage, on retire ses blessures et on la retire du combat à la place.
9890|Fourbe|Deceiver|Type de créature.
9891|X|X|Variable : on choisit sa valeur en lançant le sort ; elle compte dans le coût.
9892|Sacrifice|Sacrifice|Mettre un de ses propres permanents au cimetière ; ce n'est pas une destruction (l'indestructible n'empêche rien).
9893|Détruire|Destroy|
9894|Coût de mana|Mana cost|Les symboles de mana en haut à droite de la carte.
9895|Blessures|Damage|
9896|Vigilance|Vigilance|
9897|Imprégnation|Splice|En lançant un sort Arcane, révéler cette carte et payer son coût pour ajouter son effet au sort.
9898|Transmigration|Soulshift|Quand la créature meurt, reprendre en main un Esprit de valeur de mana N ou moins du cimetière.
9899|Bushido|Bushido|
9900|Brûlure de mana|Mana burn|Ancienne règle : perdre 1 PV par mana inutilisé quand la réserve se vidait.
9901|Copie|Copy|
9902|Mulligan|Mulligan|
9903|Mur|Wall|Type de créature (souvent avec le défenseur).
9904|Marqueur|Counter|Objet posé sur un permanent ou un joueur (+1/+1, loyauté, poison…).
9905|Main|Hand|Cartes que tu tiens, cachées aux autres.
9906|Créature|Creature|
9907|Cible|Target|
9908|Débordement|Flanking|Quand une créature sans débordement bloque celle-ci, le bloqueur prend -1/-1 jusqu'à la fin du tour.
9909|Vol|Flying|
9910|Célérité|Haste|
9911|Traversée des terrains|Landwalk|Imblocable tant que le défenseur contrôle un terrain du type indiqué (traversée des forêts…).
9912|Protection|Protection|
9913|Distorsion|Shadow|Ne peut bloquer ou être bloquée que par des créatures avec la distorsion.
9914|Piétinement|Trample|
9915|Regroupement|Banding|Ancienne capacité : des créatures attaquent en groupe et leur contrôleur répartit les blessures.
9916|Regroupement avec les autres|Bands with other|Variante du regroupement limitée à certaines créatures.
9917|Sauvagerie|Rampage|+N/+N pour chaque bloqueur au-delà du premier.
9918|Entretien cumulatif|Cumulative upkeep|
9919|Enneigé|Snow-covered|Terrains de base neigeux.
9920|Déphasage|Phasing|
9921|Rappel|Buyback|
9922|Équitation|Horsemanship|Ne peut être bloquée que par des créatures avec l'équitation.
9923|Recyclage|Cycling|
9924|Écho|Echo|
9925|Évanescence|Fading|Arrive avec N marqueurs évanescence ; à ton entretien on en retire un, ou on la sacrifie s'il n'y en a plus.
9926|Kick|Kicker|
9927|Flashback|Flashback|
9928|Seuil|Threshold|
9929|Folie|Madness|
9930|Peur|Fear|
9931|Mue|Morph|
9932|Amplification|Amplify|En arrivant, révéler des cartes du même type de créature : un marqueur +1/+1 (ou N) par carte révélée.
9933|Double initiative|Double Strike|
9934|Provocation|Provoke|Quand elle attaque, on peut dégager une créature ciblée du défenseur : elle doit bloquer cet attaquant si possible.
9935|Déluge|Storm|
9936|Affinité|Affinity|
9937|Union|Entwine|
9938|Équipement|Equipment|Artefact qu'on attache à une de ses créatures (capacité Équipement) pour lui donner un bonus.
9939|Empreinte|Imprint|Exiler une carte « empreinte » sur l'artefact ; ses effets en dépendent.
9940|Modularité|Modular|
9941|Regard|Scry|
9942|Bibliothèque|Library|
9943|Pile|Stack|
9944|Mana|Mana|Ressource pour lancer des sorts : blanc, bleu, noir, rouge, vert, incolore.
9945|Légende|Legend|Ancien type ; aujourd'hui super-type légendaire.
9946|Jeton|Token|
9947|Initiative|First strike|
9948|Imblocable|Unblockable|Ne peut pas être bloquée.
9949|Éphémère|Instant|
10188|Grâce|Bestow|
10195|Héroïque|Heroic|
10196|Monstruosité|Monstrosity|
10197|Dévotion|Devotion|
14193|Spotland|Spotland|Terrain qui produit du mana seulement si on contrôle un type de terrain de base précis.
14196|Lagland|Lagland|Terrain qui arrive engagé.
14244|Peasant|Peasant|Format où l'on ne joue que des communes et un peu de peu communes.
14319|Réanimateur|Reanimator|Deck qui met de grosses créatures au cimetière pour les ramener en jeu.
14394|Stockland|Storage land|Terrain qui stocke des marqueurs pour produire beaucoup de mana plus tard.
14641|Inspiration|Inspired|Se déclenche quand la créature se dégage.
14663|Pauper (format)|Pauper (format)|Format construit avec seulement des cartes communes.
14757|Obstination|Strive|Le sort coûte plus cher pour chaque cible au-delà de la première.
14758|Constellation|Constellation|Se déclenche quand un enchantement arrive sous ton contrôle.
14880|Récompense du héros|Hero's Reward|Récompense des decks Défi du héros (Theros).
15183|Wedge|Wedge|Groupe de trois couleurs : une couleur et ses deux ennemies (Abzan, Jeskaï, Sultaï, Mardu, Témur).
15187|Nymphe|Nymph|Type de créature.
15200|Warning|Warning|Avertissement d'arbitre en tournoi.
15207|Rule Enforcement Level|REL|Niveau d'exigence des règles en tournoi.
15208|Dieu|God|Type de créature (Theros, Amonkhet…).
15210|Zibeline|Sable|Type de créature.
15222|Match Loss|ML|Pénalité de tournoi : perte du match.
15225|Caution|Caution|Avertissement léger d'arbitre.
15226|Disqualification|DQ|Exclusion d'un tournoi.
15411|Saccage|Raid|
15412|Férocité|Ferocious|
15413|Prouesse|Prowess|
15414|Résilience|Outlast|Payer et engager la créature : un marqueur +1/+1 (rituel).
15415|Pourparlers|Parley|Chaque joueur révèle sa carte du dessus ; effet pour chaque carte non-terrain révélée, puis chacun pioche.
15416|Parenté|Kinship|À l'entretien, regarder le dessus : si c'est une créature d'un même type, la révéler pour un bonus.
15417|Offre tentante|Tempting offer|Chaque adversaire peut profiter du même effet ; pour chacun qui accepte, tu le refais.
15418|Volonté du conseil|Will of the council|Chaque joueur vote pour une option ; l'effet dépend des votes.
15419|Intentions cachées|Hidden Agenda|Conspiration mise face cachée en nommant une carte en secret.
15581|Lieutenant|Lieutenant|Bonus si tu contrôles ton commandant.
15587|Faction mirrane|Mirran Faction|Camp des Mirrans (Cicatrices de Mirrodin).
15589|Faction phyrexianne|Phyrexian Faction|Camp des Phyrexians (Cicatrices de Mirrodin).
15596|Couvée Sultaï|Sultaï brood|Clan noir-vert-bleu de Tarkir.
15597|Maisons Abzanes|Abzan houses|Clan blanc-noir-vert de Tarkir.
15598|Voie Jeskaï|Jeskai way|Clan bleu-rouge-blanc de Tarkir.
15599|Frontière Témurienne|Temur frontier|Clan vert-bleu-rouge de Tarkir.
15600|Horde Marduenne|Mardu horde|Clan rouge-blanc-noir de Tarkir.
15723|Couvée de Dromoka|Dromoka's brood|Clan vert-blanc de Tarkir.
15724|Couvée d'Ojutaï|Ojutai's brood|Clan blanc-bleu de Tarkir.
15725|Couvée de Silumgar|Silumgar's brood|Clan bleu-noir de Tarkir.
15726|Couvée de Kolaghan|Kolaghan's brood|Clan noir-rouge de Tarkir.
15727|Couvée d'Atarka|Atarka's brood|Clan rouge-vert de Tarkir.
15728|Couvées draconiques|Dragon broods|Les cinq clans de dragons de Tarkir.
15745|Manifester|Manifest|Mettre la carte du dessus en jeu face cachée comme une créature 2/2 ; on peut la retourner pour son coût si c'est une créature.
15746|Renforcement|Bolster|Mettre N marqueurs +1/+1 sur ta créature à la plus faible endurance.
15747|Précipitation|Dash|
15938|Exploitation|Exploit|
15939|Redoutable|Formidable|Bonus si tes créatures ont une force totale de 8 ou plus.
15940|Mégamue|Megamorph|Comme la mue, mais la créature reçoit un marqueur +1/+1 quand on la retourne.
16344|Cube|Cube|Format de draft avec une sélection de cartes choisies (souvent puissantes).
16364|Menace|Menace|
16365|Réputation|Renown|
16366|Maîtrise de sort|Spell mastery|Bonus s'il y a au moins deux éphémères et/ou rituels dans ton cimetière.
17171|Improvisation|Improvise|
17172|Révolte|Revolt|Bonus si un de tes permanents a quitté le champ de bataille ce tour-ci.
17173|Outils (cycle)|Implement (cycle)|Petits artefacts à sacrifier pour un effet et une pioche.
17174|Expertise (cycle)|Expertise (cycle)|Sorts qui permettent de lancer gratuitement une carte de valeur de mana inférieure.
17175|Partenariat|Partner|
17176|Témérité|Undaunted|Le sort coûte {1} de moins par adversaire.
17177|Énergie|Energy|
17178|Pilotage|Crew|
17179|Fabrication|Fabricate|
17180|Carcasses mécaniques|Gearhulk|Cycle de grosses créatures artefacts de Kaladesh.
17181|Créer|Create|Mettre un jeton sur le champ de bataille.
17182|Terrains rapides|Fast land|Terrains bicolores qui arrivent engagés si tu contrôles déjà trois autres terrains ou plus.
17184|Enquêter|Investigate|
17185|Délire|Delirium|
17186|Furtivité|Skulk|Ne peut pas être bloquée par des créatures de force supérieure.
17283|Embaumement|Embalm|
17284|Surmener|Exert|En attaquant, on peut surmener la créature : bonus, mais elle ne se dégage pas à ton prochain tour.
17285|Répercussion|Aftermath|Carte double dont la seconde moitié ne se lance que depuis le cimetière (puis exilée).
17286|Monument des dieux|Gods Monument|Cycle d'artefacts d'Amonkhet.
17287|Épreuves des cinq dieux|Trials of the five gods|Cycle d'enchantements d'Amonkhet.
17434|Éternalisation|Eternalize|
17435|Affliction|Afflict|Quand la créature est bloquée, le défenseur perd N points de vie.
17436|Déserts d'Amonkhet|Amonkhet deserts|Cycle de terrains Désert.
17550|Explorer|Explore|
17551|Rage|Enrage|Se déclenche quand la créature subit des blessures.
17552|Trésor|Treasure|
17596|Appareil|Contraption|Artefacts des Un-sets assemblés dans une pile à part.
17597|Assembler|Assemble|Mettre un Appareil en jeu (Un-sets).
17688|Ascension|Ascend|Si tu contrôles dix permanents ou plus, tu obtiens la bénédiction de la cité pour le reste de la partie.
17898|Saga|Saga|
17899|Rituel légendaire|Legendary Sorcery|Rituel qu'on ne peut lancer que si l'on contrôle une créature ou un planeswalker légendaire.
18086|Brawl|Brawl|Format type Commander à 60 cartes avec des cartes récentes.
18238|Monarque|Monarch|
18239|Partenariat avec|Partner with|Les deux commandants nommés peuvent être joués ensemble ; quand l'un arrive, un joueur peut chercher l'autre dans sa bibliothèque.
18240|Assistance|Assist|Un autre joueur peut payer une partie du coût générique du sort.
18616|Surveillance|Surveil|
18617|Relance|Jump-Start|
18618|Maquis|Undergrowth|Effet qui compte les cartes de créature dans ton cimetière.
18619|Mentor|Mentor|
18757|Affinité / Robot|Affinity / Robot|Deck d'artefacts (Moderne).
18919|Colère|Wrath|Sort qui détruit toutes les créatures.
18920|Humains|Humans|Deck de créatures Humains (Moderne).
19015|Au-delà|Afterlife|Quand la créature meurt, crée N jetons Esprit 1/1 blanc et noir volants.
19016|Addenda|Addendum|Bonus si tu lances le sort pendant ta phase principale.
19017|Spectacle|Spectacle|
19018|Émeute|Riot|
19019|Adapter|Adapt|
19274|Mana hybride|Hybrid Mana|Symbole payable avec l'une ou l'autre des deux couleurs.
19275|Carte double|Split Card|Deux sorts sur une même carte ; on en lance un (ou les deux avec fusion).
19281|Aristocrate|Aristocrat|Deck qui sacrifie ses créatures pour faire perdre des PV.
19282|Antienne|Anthem|Effet qui donne +1/+1 (ou plus) à toutes tes créatures.
19359|Amasser|Amass|
19360|Dieux des Épreuves|Gods of the Trials|Cycle de dieux d'Amonkhet.
19361|Éternels-dieux|God-eternals|Cycle de créatures de la Guerre de l'Étincelle.
19491|Élément de l'histoire|Story spotlight|Carte qui illustre un moment clé de l'histoire d'une édition.
19525|Phyrexia|Phyrexia|Plan des Phyrexians.
19532|Alara|Alara|Plan divisé en cinq éclats.
19537|Innistrad|Innistrad|Plan gothique (vampires, loups-garous).
19540|Kamigawa|Kamigawa|Plan inspiré du Japon.
19860|Collector Booster|Collector Booster|Booster rempli de cartes rares et premium.
19897|Aventure|Adventure|
19900|Inflexible|Adamant|Bonus si au moins trois mana d'une même couleur ont été dépensés pour lancer le sort.
19901|Nourriture|Food|
20079|Pioneer (format)|Pioneer (format)|Format construit avec les cartes depuis Retour sur Ravnica.
20391|Échappée|Escape|
20632|Compagnon|Companion|
20633|Mutation|Mutate|
20634|Marqueur de mot-clef|Keyword counter|Marqueur qui donne une capacité (vol, piétinement…) au permanent.
21113|Meuler|Mill|Mettre les cartes du dessus de la bibliothèque au cimetière.
21114|Chien|Dog|Type de créature.
21244|Historic|Historic|Format de MTG Arena.
21455|Carte modale recto-verso|Modal double-faced card|Carte avec deux faces : on choisit laquelle jouer.
21456|Groupe|Party|Jusqu'à un Clerc, un Gredin, un Guerrier et un Sorcier que tu contrôles ; l'effet compte leur nombre.
21457|Thème du clerc|Zendikar Rising: Cleric theme|Cartes Clerc de la Renaissance de Zendikar.
21458|Thème du gredin|Zendikar Rising: Rogue theme|Cartes Gredin de la Renaissance de Zendikar.
21459|Thème du guerrier|Zendikar Rising: Warrior theme|Cartes Guerrier de la Renaissance de Zendikar.
21460|Thème du sorcier|Zendikar Rising: Wizard theme|Cartes Sorcier de la Renaissance de Zendikar.
21639|Draft Commander|Commander Draft|Draft dont on construit un deck Commander.
21640|Encore|Encore|Exiler depuis le cimetière en payant : pour chaque adversaire, crée une copie jeton qui l'attaque, avec célérité, sacrifiée à la fin du tour.
21641|Volonté du commandant|Commander's Will|Choisir plus de modes si tu contrôles ton commandant.
21869|Prédiction|Foretell|
21870|Vantardise|Boast|Capacité activable une fois par tour, seulement si la créature a attaqué ce tour-ci.
21871|Rune|Rune|Sous-type d'aura qui donne un bonus à la créature enchantée (et une pioche à l'arrivée).
22425|Tactique de meute|Pack tactics|Bonus si tes créatures attaquantes ont une force totale de 6 ou plus.
22426|Classe|Class|Enchantement à niveaux : payer pour passer au niveau suivant (vitesse rituel) et gagner de nouvelles capacités.
22464|Conjurer|Conjure|(Arena) Créer une carte dans une zone à partir de rien.
22465|Trouver|Seek|(Arena) Prendre une carte au hasard dans la bibliothèque, selon un critère.
22466|Perpétuellement|Perpetually|(Arena) Modification qui suit la carte dans toutes les zones.
22904|Halfelin|Halfling|Type de créature.
22906|Gnoll|Gnoll|Type de créature.
22907|Tyrannœil|Beholder|Type de créature.
22908|Mots d'ambiance|Flavor Words|Mots en italique sans effet de règles.
22953|Manland|Manland|Terrain qui peut devenir une créature.
22954|d20|d20|Dé à 20 faces.
22955|Donjons|Dungeons|Cartes de donjon dont on traverse les salles en s'aventurant.
22956|S'aventurer dans le donjon|Venture into the Dungeon|
22957|Ranger|Ranger|Type de créature.
22958|Hamster|Hamster|Type de créature.
22961|Tieffelin|Tiefling|Type de créature.
22962|Barde|Bard|Type de créature.
22963|Psychagogue|Warlock|Type de créature.
23043|Reconfiguration|Reconfigure|Créature-équipement : payer pour l'attacher à une autre créature (elle n'est plus une créature) ou la détacher.
23044|Parachevé|Compleated|Pour les symboles phyrexians payés en PV, le planeswalker arrive avec moins de loyauté.
23045|Modifié|Modified|Créature avec un marqueur, équipée ou enchantée par une aura que tu contrôles.
23052|Conniver|Connive|
23053|Victime|Casualty|En lançant le sort, on peut sacrifier une créature de force N ou plus pour le copier.
23054|Blitz|Blitz|
23055|Alliance|Alliance|Se déclenche quand une autre créature arrive sous ton contrôle.
23056|Bouclier|Shield|Marqueur bouclier : il est retiré à la place d'une destruction ou de blessures.
23059|Armée|Army|Type de créature des jetons créés en amassant.
23060|Azra|Azra|Type de créature.
23061|Gréeur|Rigger|Type de créature.
23118|Prendre l'initiative|Take the Initiative|Tu entres dans le Souterrain ; à ton entretien tu avances d'une salle ; un joueur qui t'inflige des blessures de combat te prend l'initiative.
23119|Passé|Background|Enchantement légendaire qu'on peut avoir comme second commandant avec un commandant « Choisissez un Passé ».
23120|Choisissez un Passé|Choose a Background|Ce commandant peut être accompagné d'un enchantement Passé comme second commandant.
23131|Archive mystique|Mystical Archive|Éphémères et rituels célèbres réimprimés dans Strixhaven.
23132|Sorcellerie|Magecraft|Se déclenche quand tu lances ou copies un éphémère ou un rituel.
23133|Parade|Ward|
23134|Leçon|Lesson|Sous-type de sort qu'on peut aller chercher hors du jeu en apprenant.
23135|Apprenez|Learn|Révéler une Leçon de ta réserve et la mettre en main, ou défausser une carte pour en piocher une.
23136|Démonstration|Demonstrate|En lançant le sort, on peut le copier ; un adversaire en copie alors une aussi.
23137|Valeur de mana|Mana Value|
23486|Diurne et nocturne|Daybound|Cartes qui se transforment selon le jour ou la nuit.
23487|Cycle jour-nuit|Day-Night Cycle|Quand il fait jour, si le joueur actif ne lance aucun sort pendant son tour, il fait nuit ; la nuit, s'il en lance deux ou plus, il fait jour.
23488|Perturbation|Disturb|
23489|Congrégation|Coven|Bonus si tu contrôles trois créatures ou plus de forces différentes.
23490|Entraînement|Training|
23491|Tranchage|Cleave|Coût alternatif : on enlève le texte entre crochets du sort.
23492|Sang|Blood|
23793|Lecture rapide|Read ahead|La saga arrive avec le chapitre de ton choix.
23794|Enrôlement|Enlist|En attaquant, on peut engager une créature non attaquante pour ajouter sa force.
23795|Jeton Lithoforce|Powerstone token|Artefact jeton : {T} : ajoute {C}, utilisable seulement pour des non-artefacts.
23796|Étourdissement|Stun|Marqueur : au lieu de se dégager, le permanent perd un marqueur.
23797|Pour Mirrodin !|For Mirrodin!|L'équipement arrive avec un jeton Rebelle 2/2 rouge qui l'équipe.
23798|Corrompu|Corrupted|Bonus si un adversaire a trois marqueurs poison ou plus.
23799|Marqueur pétrole|Oil counter|Marqueur que certaines cartes accumulent ou consomment.
23800|Prototype|Prototype|On peut lancer la créature-artefact pour un coût réduit, avec une force / endurance et une couleur différentes.
23833|Décomposition|Decayed|Ne peut pas bloquer ; quand elle attaque, on la sacrifie à la fin du combat.
23965|L'Anneau vous tente|The Ring tempts you|Choisis un porteur de l'Anneau ; il gagne de nouvelles capacités à chaque tentation.
23966|Amasser des orques|Amass Orcs|Comme amasser, avec une armée Orque.
23968|Historique|Historic|Légendaire, artefact ou saga.
24116|Jeton de rôle|Role|Aura jeton qui donne un bonus ; une seule par joueur sur une même créature.
24117|Négociation|Negociate|Mécanique de choix entre joueurs.
24118|Célébration|Celebration|Bonus si au moins deux permanents non-terrain sont arrivés sous ton contrôle ce tour-ci.
24288|Façonnage|Craft|Exiler ce permanent et des matériaux pour le retourner (face transformée).
24289|Descendu|Descended|Bonus si une carte permanent est allée dans ton cimetière ce tour-ci.
24290|Descente|Descend|Bonus selon le nombre de cartes permanent dans ton cimetière.
24291|Découvrir|Discover|
24292|Jeton carte|Map Token|Artefact jeton : payer et sacrifier : la créature ciblée explore.
24293|Marqueur fatalité|Finality counter|Si le permanent devait mourir, il est exilé à la place.
24567|Affaire|Case|Enchantement « Affaire » résolu quand sa condition est remplie, pour un bonus.
24569|Rassembler des preuves|Collect evidence|Exiler des cartes de ton cimetière de valeur de mana totale N ou plus.
24570|Suspect|Suspect|Une créature suspecte a la menace et ne peut pas bloquer.
24571|Radiation|Rad|
24572|Bric-à-brac|Junk|Artefact jeton : sacrifier pour exiler le dessus de la bibliothèque et pouvoir le jouer ce tour-ci.
24625|Hors-la-loi|Outlaw|Assassin, Mercenaire, Pirate, Gredin ou Sorcier.
24626|Crime|Crime|Cibler un adversaire ou ce qu'il contrôle.
24627|Complot|Plot|
24628|Seller|Saddle|Engager des créatures de force totale N pour seller la monture.
24629|Impétuosité|Spree|Choisir un ou plusieurs modes, en payant le surcoût de chacun.
24630|Désert|Desert|Sous-type de terrain.
24649|Kitchen (format)|Kitchen (format)|Format fait maison.
24657|Format|Format|Règles de construction de deck et cartes autorisées.
24767|Course libre|Freerunning|Coût alternatif si un Assassin ou un commandant a infligé des blessures de combat ce tour-ci.
24865|Cadeau|Gift|Option : offrir un cadeau à un adversaire pour améliorer l'effet du sort.
24866|Progéniture|Offspring|
24867|Fourrager|Forage|Exiler trois cartes de ton cimetière ou sacrifier une Nourriture.
24868|Débourser|Expend|Se déclenche quand tu as dépensé ton Nᵉ mana de ce tour.
24869|Vaillant|Valiant|Se déclenche la première fois de chaque tour que tu cibles cette créature.
24870|Saison|Season|Sort à modes avec des points (pattes) à répartir.
24959|Pièce|Room|Enchantement en deux portes qu'on déverrouille séparément.
24960|Imminence|Impending|Coût alternatif : arrive avec des marqueurs temps et n'est pas une créature tant qu'il en reste.
24961|Manifestez l'effroi|Manifest dread|Regarder les deux cartes du dessus, en manifester une, l'autre au cimetière.
24962|Survie|Survival|Se déclenche au début de ta seconde phase principale si la créature est engagée.
24964|Angoisse|Eerie|Se déclenche quand un enchantement arrive sous ton contrôle ou que tu déverrouilles une porte.
25043|Explorateur (format)|Explorer (format)|Format de MTG Arena proche du Pioneer.
25069|Adversaire|Opponent|Joueur contre qui tu joues.
25070|Source|Source|Ce qui inflige des blessures ou produit un effet.
25074|Muraganda|Muraganda|Plan préhistorique.
25082|Amonkhet|Amonkhet|Plan inspiré de l'Égypte ancienne.
25083|Multivers|Multiverse|L'ensemble des plans de Magic.
25084|Émergence|Emerge|
25086|Arcavios|Arcavios|Plan de l'université de Strixhaven.
25095|Æther|Aether|Énergie qui relie les plans du Multivers.
25098|Avishkar|Avishkar|Région de Kaladesh.
25111|Voracité|Ravenous|La créature arrive avec X marqueurs +1/+1 ; si X vaut 5 ou plus, on pioche une carte.
25112|Escouade|Squad|En lançant la créature, payer N fois le surcoût pour créer N copies jetons.
25113|Exhumation|Unearth|
25123|TIX|TIX|Monnaie de Magic Online.
25128|Ping|Ping|Infliger 1 blessure.
25130|ETB|ETB|« Enters the battlefield » : capacité qui se déclenche quand le permanent arrive.
25140|Assimilation|Assimilation|Mécanique phyrexiane.
25141|Intensification|Escalate|
25195|Épuisement|Exhaust|Capacité activable une seule fois par partie.
25196|Vitesse|Speed|Compteur du joueur (0 à 4) qui augmente une fois par tour quand un adversaire perd des PV.
25197|Allumez les moteurs !|Start your engines!|Tu commences à vitesse 1 si tu n'en as pas.
25198|Vitesse maximale|Max speed|Bonus quand ta vitesse est à 4.
25451|Présage|Omen|Sort secondaire d'une carte ; après résolution, la carte est mélangée dans la bibliothèque.
25466|Mobilisation|Mobilize|Quand la créature attaque, crée N jetons Guerrier 1/1 attaquants, sacrifiés à la fin du tour.
25468|Harmonisation|Harmonize|Lancer depuis le cimetière en engageant une créature pour réduire le coût, puis exiler.
25471|Contempler|Behold|Choisir une carte du type indiqué dans ta main ou en jeu et la montrer.
25472|Endurer|Endure|Mettre N marqueurs +1/+1 sur la créature, ou créer un Esprit N/N.
25473|Renouveau|Renew|Exiler la carte du cimetière pour un effet (rituel).
25474|Rafale|Flurry|Se déclenche quand tu lances ton deuxième sort du tour.
25767|Partenaire avec|Partner with|
25908|Créatures Saga|Saga creatures|Sagas qui deviennent des créatures au dernier chapitre.
25925|Xerex|Xerex|Lieu de l'univers de Magic.
25958|Hyperespace|Warp|Lancer pour un coût réduit : exilé à la fin du tour, on pourra le relancer plus tard.
25959|Vide|Void|Bonus si un non-terrain a quitté le champ de bataille ou si un sort a été hyperspacé ce tour-ci.
25960|Module de descente|Lander token|Artefact jeton : sacrifier pour chercher un terrain de base.
25961|Station|Station|
26789|Lanceur de toile|Web-slinging|Coût alternatif en renvoyant une de tes créatures engagées dans ta main.
26790|Désordre|Mayhem|Lancer depuis le cimetière si tu as défaussé la carte ce tour-ci.
26791|Infini|Infinity|Symbole ∞ : quantité infinie (cartes humoristiques).
28217|Maîtrise du feu|Firebending|Quand la créature attaque, ajoute N mana rouge jusqu'à la fin du combat.
28218|Maîtriser la terre|Earthbend|Transformer un terrain en créature avec des marqueurs +1/+1.
28219|Maîtriser l'eau|Waterbend|Payer en engageant des artefacts ou créatures pour certains coûts.
28220|Maîtriser l'air|Airbend|Exiler un permanent, qu'on pourra relancer plus tard.
30723|Gangrène|Blight|Mécanique de marqueurs -1/-1.
30724|Éclatant|Vivid|Terrain qui arrive engagé avec des marqueurs pour produire n'importe quelle couleur.
31275|Infiltration|Sneak|Coût alternatif en renvoyant un attaquant non bloqué.
31276|Volatilisation|Disappear|Se déclenche quand un permanent quitte le champ de bataille sous ton contrôle.
32289|Riposte|Repartee|Se déclenche quand tu lances un sort qui cible une créature.
32443|Opus|Opus|Bonus selon le mana dépensé pour l'éphémère ou le rituel.
32444|Apport|Infusion|Bonus si tu as gagné des PV ce tour-ci.
32445|Paradigme|Paradigm|Après le premier lancement, on pourra relancer une copie à chaque tour.
32446|Incrémentation|Increment|Marqueur +1/+1 si le mana dépensé dépasse la force ou l'endurance.
32447|Préparer|Prepare|Préparer une créature permet de lancer son sort associé plus tard.`;
  MT.LEXICON_SMF_ALL = RAW.split('\n').map((l) => { const [id, fr, en, d] = l.split('|'); return { id, fr, en, d: d || '' }; });
})();
