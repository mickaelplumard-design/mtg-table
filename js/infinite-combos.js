// Boucles expliquées en français. Cartes et variantes : Commander Spellbook.
// Ne pas déduire une boucle d’un simple résultat « infinite » (ex. meuler toute une bibliothèque).
(function () {
  const recipes = [];
  function recipe(result, setup, loop, variants, once) {
    for (const [id, ...cards] of variants) recipes.push({ id, cards, result, setup, loop, once: !!once });
  }
  const face = name => String(name || '').split(' // ')[0].replace(/’/g, "'").trim().toLowerCase();
  window.MT.Deck.infiniteCombos = (cards, db) => {
    const present = new Map();
    for (const e of cards || []) {
      const d = e && db && db[e.key];
      if (d && e.n > 0 && !/\bToken\b/.test(d.type || '')) present.set(face(d.name), e.key);
    }
    const matches = [];
    for (const r of recipes) {
      if (r.cards.every(name => present.has(face(name)))) {
        matches.push({ ...r, keys: r.cards.map(name => present.get(face(name))) });
      }
    }
    return matches.sort((a, b) => a.keys.length - b.keys.length || a.result.localeCompare(b.result, 'fr'));
  };
  recipe("Mana pour les sorts de créature",
    "La créature doit pouvoir être relancée depuis l’exil. Commence avec les deux permanents en jeu.",
    "Exile la créature avec Chaîne alimentaire : tu reçois sa valeur de mana plus un dans une couleur. Relance-la depuis l’exil, puis recommence. Chaque passage laisse un mana de plus, utilisable uniquement pour lancer des créatures. Prévois les bonnes couleurs pour la relancer.", [
      ["3519-8294", "Food Chain", "Khan, Vengeful Heart"],
      ["3519-3705", "Food Chain", "Squee, the Immortal"],
      ["1806-3519", "Food Chain", "Eternal Scourge"],
      ["3519-4347", "Food Chain", "Misthollow Griffin"],
    ]);
  recipe("Trésors et drain de vie",
    "Au moins 2 PV, une autre créature à sacrifier et les trois permanents en jeu.",
    "Paie 1 PV et sacrifie la créature à la Marchande. Sa mort fait perdre de la vie à un ou plusieurs adversaires et te rend 1 PV. La Marchande crée un Trésor et Chatterfang ajoute un Écureuil. Sacrifie cet Écureuil au passage suivant : tu gardes chaque Trésor.", [
      ["1385-3000-5670", "Warren Soultrader", "Zulaport Cutthroat", "Chatterfang, Squirrel General"],
      ["2842-3000-5670", "Warren Soultrader", "Blood Artist", "Chatterfang, Squirrel General"],
    ]);
  recipe("Sacrifices et réduction d’endurance",
    "Un Écureuil supplémentaire, une cible légale et un mana noir.",
    "Paie un noir et sacrifie un Écureuil à Chatterfang. Sa mort crée un Trésor et Chatterfang ajoute un nouvel Écureuil. Le Trésor fournit le noir suivant. Recommence en réponse pour empiler les effets +1/−1 avant leur résolution.", [
      ["3000-4871", "Chatterfang, Squirrel General", "Pitiless Plunderer"],
    ]);
  recipe("Copies de sort et drain de vie",
    "Le permanent avec sorcellerie en jeu et la Chaîne en main. Tu risques de perdre ta main.",
    "Lance la Chaîne en te ciblant. À sa résolution, défausse-toi puis choisis de la copier en te ciblant encore. Même main vide, tu peux continuer. Chaque copie déclenche le drain de vie : laisse-le se résoudre avant la copie suivante.", [
      ["326-2522", "Chain of Smog", "Witherbloom Apprentice"],
      ["326-613", "Chain of Smog", "Professor Onyx"],
    ]);
  recipe("Mana et retours en jeu",
    "Dragon au cimetière, réanimation en main et sources de mana qui reviennent dégagées. Prévois une autre cible au cimetière pour sortir de la boucle.",
    "Réanime le Dragon. Il exile tes autres permanents, dont l’enchantement. Sa disparition fait sacrifier le Dragon : les permanents reviennent et l’enchantement peut le réanimer de nouveau. Engage tes sources à chaque retour. Sans issue, une boucle obligatoire peut rendre la partie nulle.", [
      ["4812-4846", "Worldgorger Dragon", "Animate Dead"],
      ["3605-4846", "Worldgorger Dragon", "Dance of the Dead"],
      ["2896-4846", "Worldgorger Dragon", "Necromancy"],
    ]);
  recipe("Sacrifices, relances et drain",
    "Au moins 2 PV et la Marchande en jeu : il est elle-même un zombie. Joue pendant ta phase principale, pile vide. Avec Sephiroth, utilise sa face avant ou son emblème.",
    "Paie 1 PV et sacrifie le Rampeur à la Marchande pour créer un Trésor. Sacrifie le Trésor pour un mana noir et relance le Rampeur du cimetière. La troisième carte rembourse le PV et fait perdre de la vie à la mort, au lancement ou au retour de la créature. Recommence.", [
      ["1385-2577-5670", "Warren Soultrader", "Gravecrawler", "Zulaport Cutthroat"],
      ["2577-3025-5670", "Warren Soultrader", "Gravecrawler", "Bastion of Remembrance"],
      ["884-2577-5670", "Warren Soultrader", "Gravecrawler", "Ayara, First of Locthwain"],
      ["2577-2932-5670", "Warren Soultrader", "Gravecrawler", "Bontu's Monument"],
      ["2577-5670-6578", "Warren Soultrader", "Gravecrawler", "Sephiroth, Fabled SOLDIER"],
      ["2577-2842-5670", "Warren Soultrader", "Gravecrawler", "Blood Artist"],
    ]);
  recipe("Retours du Squelette et drain de vie",
    "Les quatre permanents en jeu, au moins 2 PV. Pour Sephiroth, face avant ou emblème.",
    "Paie 1 PV et sacrifie le Squelette à la Marchande. La Marchande et le Pillard créent chacun un Trésor, tandis que le drain compense le PV payé. Sacrifie les deux Trésors pour payer {1}{B} et ramener le Squelette engagé. Tu peux le sacrifier à nouveau.", [
      ["1580-2842-4871-5670", "Warren Soultrader", "Pitiless Plunderer", "Reassembling Skeleton", "Blood Artist"],
      ["1385-1580-4871-5670", "Warren Soultrader", "Pitiless Plunderer", "Reassembling Skeleton", "Zulaport Cutthroat"],
      ["1580-4871-5670-6578", "Warren Soultrader", "Pitiless Plunderer", "Reassembling Skeleton", "Sephiroth, Fabled SOLDIER"],
      ["1580-3025-4871-5670", "Warren Soultrader", "Pitiless Plunderer", "Reassembling Skeleton", "Bastion of Remembrance"],
    ]);
  recipe("Crimes et retours du Mineur",
    "Avec la Marchande, prévois 2 PV et un mana noir d’avance. Le drain doit cibler un adversaire. Sephiroth doit être sur sa face avant ou avoir donné son emblème.",
    "Sacrifie le Mineur à l’autel pour du noir, ou à la Marchande pour un Trésor. Cibler un adversaire avec le déclenchement de mort est un crime : paie {B} pour ramener le Mineur. Résous le drain puis, avec la Marchande, utilise le Trésor pour financer le retour suivant.", [
      ["5544-5670-6578", "Warren Soultrader", "Forsaken Miner", "Sephiroth, Fabled SOLDIER"],
      ["4050-5544-6578", "Forsaken Miner", "Phyrexian Altar", "Sephiroth, Fabled SOLDIER"],
      ["2842-5544-5670", "Warren Soultrader", "Forsaken Miner", "Blood Artist"],
      ["2842-4050-5544", "Forsaken Miner", "Phyrexian Altar", "Blood Artist"],
    ]);
  recipe("Sacrifices du Squelette",
    "Le doubleur de déclenchements doit être actif sur la capacité du Pillard (équipe-le si tu utilises Masamune). Le Squelette et le moteur de sacrifice sont en jeu.",
    "Sacrifie le Squelette. Le Pillard se déclenche deux fois, ce qui donne deux Trésors. Utilise-les pour payer {1}{B} et le ramener. Recommence pour répéter les morts et obtenir à chaque fois un regard ou un marqueur sur la créature qui le sacrifie.", [
      ["1580-2292-4871-6663", "Pitiless Plunderer", "Reassembling Skeleton", "The Masamune", "Viscera Seer"],
      ["1580-2438-4871-6663", "Pitiless Plunderer", "Reassembling Skeleton", "The Masamune", "Carrion Feeder"],
      ["1580-2292-4871-5111", "Pitiless Plunderer", "Reassembling Skeleton", "Drivnod, Carnage Dominus", "Viscera Seer"],
      ["1580-2438-4871-5111", "Pitiless Plunderer", "Reassembling Skeleton", "Drivnod, Carnage Dominus", "Carrion Feeder"],
    ]);
  recipe("Sacrifices et relances du Rampeur",
    "Contrôle un autre zombie qui reste en jeu. Lance le Rampeur pendant ta phase principale, pile vide.",
    "Sacrifie le Rampeur. L’Autel phyrexian fournit directement {B} ; dans les variantes avec le Pillard, sacrifie le Trésor créé à sa mort pour obtenir {B}. Relance-le depuis le cimetière grâce à l’autre zombie. Recommence pour répéter les morts et les arrivées. Le drain nécessite un effet supplémentaire.", [
      ["2292-2577-4871", "Gravecrawler", "Pitiless Plunderer", "Viscera Seer"],
      ["2034-2577-4871", "Gravecrawler", "Pitiless Plunderer", "Ashnod's Altar"],
      ["2438-2577-4871", "Gravecrawler", "Pitiless Plunderer", "Carrion Feeder"],
      ["2577-4050", "Gravecrawler", "Phyrexian Altar"],
    ]);
  recipe("Retours et sacrifices du Squelette",
    "Les trois permanents sont sur le champ de bataille.",
    "Sacrifie le Squelette à l’autel. Utilise le Trésor ou sacrifie le jeton créé à sa mort pour compléter le mana de l’autel. Paie {1}{B} pour ramener le Squelette. Il revient engagé mais peut être sacrifié aussitôt. Avec l’Autel d’Ashnod et le Pillard, il reste un mana incolore par passage.", [
      ["1580-4050-4314", "Reassembling Skeleton", "Phyrexian Altar", "Pawn of Ulamog"],
      ["1580-2034-4871", "Pitiless Plunderer", "Ashnod's Altar", "Reassembling Skeleton"],
      ["1580-4050-4871", "Pitiless Plunderer", "Phyrexian Altar", "Reassembling Skeleton"],
      ["792-1580-4050", "Totentanz, Swarm Piper", "Phyrexian Altar", "Reassembling Skeleton"],
    ]);
  recipe("Mana coloré et sacrifices",
    "Les trois permanents sont en jeu. Le Traître doit aller au cimetière.",
    "Sacrifie le Traître à l’autel pour {B}. Sa mort crée un jeton de créature. Sacrifie ce jeton pour un mana de ton choix : sa mort permet de payer le noir réservé pour ramener le Traître. Chaque passage laisse un mana disponible.", [
      ["3240-4050-4314", "Nether Traitor", "Phyrexian Altar", "Pawn of Ulamog"],
      ["792-3240-4050", "Nether Traitor", "Phyrexian Altar", "Totentanz, Swarm Piper"],
      ["3240-4050-5687", "Nether Traitor", "Phyrexian Altar", "Skittering Precursor"],
    ]);
  recipe("Clignotement et Trésors",
    "Les adversaires contrôlent au total au moins trois artefacts ou enchantements. Prévois trois manas.",
    "Paie {3} à Emiel pour exiler puis ramener l’Extorqueur. Son arrivée crée au moins trois Trésors. Utilise-en trois pour recommencer. À trois tu répètes les arrivées ; à quatre ou plus tu accumules aussi des Trésors.", [
      ["914-4499", "Dockside Extortionist", "Emiel the Blessed"],
    ]);
  recipe("Drain de vie en boucle",
    "Les deux permanents en jeu. Gagne des PV ou fais perdre des PV à un adversaire pour démarrer.",
    "La perte de vie adverse te fait gagner autant de PV. Ce gain déclenche l’autre carte, qui fait perdre des PV à un ou plusieurs adversaires. Cette nouvelle perte relance le premier effet. Sans intervention, la boucle continue tant qu’il reste des adversaires affectés.", [
      ["314-6191", "Bloodthirsty Conqueror", "Vito, Thorn of the Dusk Rose"],
      ["690-6191", "Bloodthirsty Conqueror", "Sanguine Bond"],
      ["5755-6191", "Bloodthirsty Conqueror", "Enduring Tenacity"],
      ["110-6191", "Bloodthirsty Conqueror", "Marauding Blight-Priest"],
      ["3966-5755", "Exquisite Blood", "Enduring Tenacity"],
      ["110-3966", "Exquisite Blood", "Marauding Blight-Priest"],
      ["314-3966", "Exquisite Blood", "Vito, Thorn of the Dusk Rose"],
      ["690-3966", "Exquisite Blood", "Sanguine Bond"],
      ["5867-6191", "Bloodthirsty Conqueror", "Starscape Cleric"],
      ["3966-5867", "Exquisite Blood", "Starscape Cleric"],
    ]);
  recipe("Tirs de 50 blessures",
    "Au moins 51 PV et un adversaire qui peut perdre effectivement 50 PV par tir.",
    "Paie 50 PV au Réservoir pour infliger 50 blessures à un adversaire. Sa perte de vie te rend 50 PV avec l’autre permanent. Laisse ce gain se résoudre avant de payer de nouveau. Si les blessures sont prévenues, la boucle peut s’arrêter.", [
      ["4740-6191", "Aetherflux Reservoir", "Bloodthirsty Conqueror"],
      ["3966-4740", "Aetherflux Reservoir", "Exquisite Blood"],
    ]);
  recipe("Meule et perte de vie",
    "Trois marqueurs quête ou plus sur l’Ascension. Fais perdre au moins 1 PV à un adversaire.",
    "Il meule autant de cartes que de PV perdus. Pour chaque carte mise dans son cimetière, l’Ascension peut lui faire perdre 2 PV et t’en faire gagner 2. Chaque perte provoque une nouvelle meule. La boucle s’arrête si la bibliothèque est vide ou si le joueur perd.", [
      ["1290-7848", "Bloodchief Ascension", "The Master of Lake-town"],
      ["936-1290", "Bloodchief Ascension", "Mindcrank"],
    ]);
  recipe("Jetons et morts en chaîne",
    "Deux autres créatures à 1 d’endurance et un moyen de mettre un marqueur −1/−1 sur la première. Les jetons doivent rester 1/1.",
    "Tue la première avec le marqueur. Cible la seconde avec l’Infestation et fais résoudre la création du jeton avant le marqueur. Quand la seconde meurt, vise le jeton précédent. Chaque mort prépare ainsi la cible suivante. Prévois comment arrêter la chaîne.", [
      ["1084-4994", "Blowfly Infestation", "Flourishing Defenses"],
      ["2760-4994", "Blowfly Infestation", "Nest of Scarabs"],
      ["2228-4994", "Blowfly Infestation", "Hapatra, Vizier of Poisons"],
    ]);
  recipe("Morts et retours de la Druidesse",
    "Mikaeus confère la survivance à la Druidesse, qui n’est pas humaine.",
    "Active plusieurs fois le dégagement de la Druidesse en lui mettant des marqueurs −1/−1 jusqu’à sa mort. La survivance la ramène avec un +1/+1. Le premier −1/−1 annule ce marqueur, puis tu peux recommencer. Cela répète les morts, pas le mana sans célérité.", [
      ["628-4762", "Mikaeus, the Unhallowed", "Devoted Druid"],
    ]);
  recipe("Renvois de blessures",
    "Le Métamorphe copie l’équipement. Les deux exemplaires équipent la même créature indestructible. Inflige-lui une blessure.",
    "Les deux équipements se déclenchent. Avec le premier, renvoie les blessures sur un adversaire ; avec le second, sur la créature équipée. Elle survit et les deux capacités repartent. Pour arrêter, choisis d’autres cibles.", [
      ["2723-3734", "Blazing Sunsteel", "Phyrexian Metamorph"],
    ]);
  recipe("Blessures répétées à un adversaire",
    "Donna est associée au Loup-garou, qui doit être indestructible. Inflige-lui une blessure.",
    "La capacité de Donna renvoie les blessures à un adversaire. Fais ensuite que le Loup-garou s’inflige à lui-même autant de blessures. Les deux effets se déclenchent à nouveau. Choisis une autre cible pour arrêter.", [
      ["918-3417", "Donna Noble", "Ill-Tempered Loner"],
    ]);
  recipe("Blessures à toute la table",
    "Bouclier attaché à une créature indestructible, Lien en main et de quoi blesser cette créature.",
    "Lance le sort sur la créature équipée, puis blesse-la. Elle inflige autant de blessures à chaque autre créature et à chaque joueur. Le Bouclier redirige ta part vers elle, ce qui redéclenche le sort. Attention aux boucles obligatoires.", [
      ["518-1640", "Arcbond", "Pariah's Shield"],
    ]);
  recipe("Blessures de la Poupée",
    "Le Loup-garou est sur sa face nocturne et la Poupée peut s’engager. Choisis un adversaire à son arrivée.",
    "Engage la Poupée pour qu’elle se blesse. Elle frappe le joueur choisi. Le Loup-garou renvoie la même quantité sur la Poupée indestructible, ce qui relance les deux capacités.", [
      ["3417-3799", "Ill-Tempered Loner", "Stuffy Doll"],
    ]);
  recipe("Soldats et arrivées en boucle",
    "Abdel a déjà exilé l’Ange ou le Gardien. Le traqueur est en main.",
    "Fais exiler Abdel par le Pisteur. La créature libérée exile puis ramène le Pisteur. Abdel revient dès le départ du Pisteur. Résous son arrivée avant celle du Pisteur : exile à nouveau la créature libérée et crée un Soldat. Fais ensuite exiler Abdel par le Pisteur et recommence.", [
      ["372-1090-6966", "Abdel Adrian, Gorion's Ward", "All-Fates Stalker", "Restoration Angel"],
      ["372-2781-6966", "Abdel Adrian, Gorion's Ward", "All-Fates Stalker", "Felidar Guardian"],
    ]);
  recipe("Soldats à volonté",
    "Abdel sur le champ de bataille a exilé l’Ange ou le Gardien. Garde le sort de clignotement en main.",
    "Exile puis ramène Abdel avec le sort. La créature libérée doit cibler Abdel revenu. Résous d’abord l’arrivée d’Abdel pour exiler cette créature et créer un Soldat, puis sa capacité déjà en pile pour faire clignoter Abdel. À chaque retour, reprends le même ordre.", [
      ["372-1090-5144", "Abdel Adrian, Gorion's Ward", "Restoration Angel", "Ephemerate"],
      ["372-2781-5144", "Abdel Adrian, Gorion's Ward", "Felidar Guardian", "Ephemerate"],
      ["372-1090-3603", "Abdel Adrian, Gorion's Ward", "Restoration Angel", "Cloudshift"],
      ["372-2781-3603", "Abdel Adrian, Gorion's Ward", "Felidar Guardian", "Cloudshift"],
    ]);
  recipe("Arrivées et départs à volonté",
    "L’une des deux créatures arrive alors que l’autre est en jeu. Le Gardien ne doit pas être un ange.",
    "L’Ange exile puis ramène le Gardien. À son retour, le Gardien exile puis ramène l’Ange. Répète en les ciblant mutuellement, puis refuse l’effet facultatif pour arrêter. Il faut une autre carte pour transformer ces arrivées en victoire.", [
      ["1090-2781", "Restoration Angel", "Felidar Guardian"],
    ]);
  recipe("Mana de terrains et sorts à volonté",
    "Le doubleur est actif. Jusqu’à cinq terrains produisent ensemble au moins {3}{U}{U}. Drakôn et Venser en main.",
    "Lance le Drakôn. Ses deux déclenchements dégagent les terrains deux fois : reprends du mana entre les deux. Lance Venser et utilise ses deux déclenchements pour renvoyer en main Venser et le Drakôn. Tu retrouves tes terrains dégagés avec du mana en réserve.", [
      ["3634-3821-6751", "Peregrine Drake", "Starfield Vocalist", "Venser, Shaper Savant"],
      ["1770-3634-3821", "Peregrine Drake", "Elesh Norn, Mother of Machines", "Venser, Shaper Savant"],
      ["2397-3634-3821", "Peregrine Drake", "Panharmonicon", "Venser, Shaper Savant"],
    ]);
  recipe("Arrivées et mana de terrains",
    "Associe le Navigateur à la créature qui dégage les terrains. Deux terrains pour les Faeries ou cinq pour le Drakôn doivent fournir au moins {1}{U}.",
    "Engage les terrains et paie {1}{U} pour exiler puis ramener la créature associée. Dégage les terrains à son retour et associe-la de nouveau au Navigateur. Recommence. Il faut produire plus de deux manas par passage pour en accumuler.", [
      ["1409-1741", "Cloud of Faeries", "Deadeye Navigator"],
      ["1409-3821", "Peregrine Drake", "Deadeye Navigator"],
    ]);
  recipe("Clignotements et mana de terrains",
    "Les créatures et l’éventuel doubleur sont en jeu. Garde le sort en main et {2}{U} pour le lancer. Les dégagements doivent générer au moins {2}{U} à chaque cycle.",
    "Lance le sort sur l’Archéomancienne et la créature qui dégage les terrains. L’Archéomancienne récupère le sort après sa résolution. Reprends le mana grâce aux terrains dégagés, entre les déclenchements si nécessaire. Relance le même sort et conserve le surplus.", [
      ["1741-1770-1987-2493", "Cloud of Faeries", "Archaeomancer", "Ghostly Flicker", "Elesh Norn, Mother of Machines"],
      ["1741-1987-2397-2493", "Cloud of Faeries", "Archaeomancer", "Ghostly Flicker", "Panharmonicon"],
      ["1987-2493-3821", "Ghostly Flicker", "Peregrine Drake", "Archaeomancer"],
    ]);
  recipe("Copies de la capacité de Brago",
    "Brago inflige des blessures de combat à un joueur. Le Résonateur est dégagé et tes artefacts fournissent au moins deux manas.",
    "Laisse la capacité de Brago en pile. Paie {2} et engage le Résonateur pour la copier. Avec la copie, exile puis ramène le Résonateur et les artefacts à mana. Ils reviennent dégagés : recommence avant de résoudre la capacité originale. Au-delà de deux manas, garde le surplus.", [
      ["2751-3557", "Brago, King Eternal", "Strionic Resonator"],
    ]);
  recipe("Retours du Champion",
    "Tu as attaqué ce tour-ci et les trois permanents sont en jeu.",
    "Sacrifie le Champion à l’autel pour un noir. Sa mort crée un jeton. Sacrifie aussi ce jeton à l’autel et paie {1}{B} pour ramener le Champion grâce au saccage. Recommence.", [
      ["792-1263-4050", "Totentanz, Swarm Piper", "Phyrexian Altar", "Bloodsoaked Champion"],
      ["1263-4050-4314", "Bloodsoaked Champion", "Phyrexian Altar", "Pawn of Ulamog"],
    ]);
  recipe("Retours du Conscrit",
    "Les trois permanents sont sur le champ de bataille.",
    "Sacrifie le Conscrit à l’autel pour {B}. Totentanz crée un Rat. Sacrifie-le pour un autre mana. La mort du Rat, qui n’est pas un squelette, autorise le retour du Conscrit pour {1}{B}. Il revient engagé et peut être sacrifié de nouveau.", [
      ["792-2946-4050", "Totentanz, Swarm Piper", "Phyrexian Altar", "Cult Conscript"],
    ]);
  recipe("Marqueurs et blessures à volonté",
    "Balliste avec au moins deux marqueurs +1/+1, effet augmentant les marqueurs actif (niveau 3 pour le Talent). Fais entrer Gatta et Luzzu en ciblant la Balliste.",
    "Retire un marqueur pour que la Balliste se blesse elle-même. La prévention transforme cette blessure en marqueur et le bonus en ajoute au moins un de plus. Accumule ainsi des marqueurs puis retire le surplus pour infliger des blessures aux adversaires.", [
      ["3693-6593-6627", "Gatta and Luzzu", "The Earth Crystal", "Walking Ballista"],
      ["3693-5902-6593", "Gatta and Luzzu", "Innkeeper's Talent", "Walking Ballista"],
      ["81-3693-6593", "Gatta and Luzzu", "Kami of Whispered Hopes", "Walking Ballista"],
      ["2265-3693-6593", "Gatta and Luzzu", "Hardened Scales", "Walking Ballista"],
    ]);
  recipe("Mana vert et sacrifices",
    "La capacité de Zimone s’est déjà résolue une fois ce tour-ci. Les trois créatures sont en jeu.",
    "Sacrifie la créature autre que Zimone et Yedora. Yedora la ramène face cachée comme forêt. En réponse à Zimone, engage cette forêt pour {G}, puis retourne-la face visible grâce à Zimone. Même engagée, elle peut se sacrifier de nouveau.", [
      ["575-4991-5971", "Zimone, Mystery Unraveler", "Yedora, Grave Gardener", "Whisperwood Elemental"],
      ["575-1478-5971", "Sakura-Tribe Elder", "Zimone, Mystery Unraveler", "Yedora, Grave Gardener"],
    ]);
  recipe("Marqueurs, jetons et mana incolore",
    "Kudo et Ayula sont en jeu. Fais entrer le Lézard.",
    "Grâce à Kudo, le Lézard arrive comme ours. Ayula lui donne deux marqueurs et il crée un jeton Eldrazi. Celui-ci est aussi un ours : donne à nouveau les marqueurs au Lézard. Répète puis place les marqueurs ailleurs. Sacrifie les jetons pour du mana incolore.", [
      ["4304-5612-5641", "Ayula, Queen Among Bears", "Basking Broodscale", "Kudo, King Among Bears"],
    ]);
  recipe("Jetons, marqueurs et mana incolore",
    "Le Lézard est sans marqueur +1/+1 et tu disposes de {1}{G} pour son adaptation. Prévois un moyen d’interrompre la boucle.",
    "Adapte le Lézard. Le marqueur crée un jeton, dont l’arrivée fait mettre un marqueur sur toutes tes créatures par la Croisade. Le Lézard crée alors un autre jeton. Tu peux sacrifier ces jetons pour {C}, mais cela seul n’arrête pas les déclenchements obligatoires.", [
      ["2744-5641", "Basking Broodscale", "Cathars' Crusade"],
    ]);
  recipe("Mana et dégagements à volonté",
    "La créature peut s’engager et produit au moins cinq manas par activation. Le Bâton est dégagé.",
    "Engage la créature pour au moins cinq manas. Paie {3} et engage le Bâton pour la dégager, puis {1} pour dégager le Bâton. Tu conserves au moins un mana. Répète puis utilise le Bâton pour gagner de la vie ou piocher dans la limite de ta bibliothèque.", [
      ["1376-2645", "Priest of Titania", "Staff of Domination"],
      ["2645-3151", "Elvish Archdruid", "Staff of Domination"],
      ["1902-2645", "Wirewood Channeler", "Staff of Domination"],
      ["2436-2645", "Marwyn, the Nurturer", "Staff of Domination"],
      ["1526-2645", "Circle of Dreams Druid", "Staff of Domination"],
    ]);
  recipe("Mana de toutes les couleurs",
    "Au moins cinq créatures avec le défenseur, Gardien compris. Il doit pouvoir s’engager.",
    "Engage le Gardien pour produire au moins cinq manas, dont un blanc et un bleu. Paie {2}{W}{U} pour le dégager avec Alerte rouge. Il reste au moins un mana et tu peux recommencer. Avec quatre défenseurs, il n’y a pas de surplus.", [
      ["3043-4896", "Axebane Guardian", "High Alert"],
    ]);
  recipe("Clignotements de permanents",
    "Le Serment est actif. Nicol Bolas a accès au −1 d’Aminatou, ou le Double est une copie non légendaire d’Aminatou. Prévois assez de loyauté pour deux activations.",
    "Avec Aminatou, fais clignoter un autre permanent que tu possèdes, puis l’autre planeswalker. Celui-ci revient neuf : utilise son −1 copié pour faire clignoter Aminatou. Elle peut à nouveau activer deux capacités. En choisissant un terrain qui revient dégagé, tu peux aussi accumuler du mana.", [
      ["193-1180-2369", "Aminatou, the Fateshifter", "Nicol Bolas, Dragon-God", "Oath of Teferi"],
      ["193-2369-3908", "Aminatou, the Fateshifter", "Spark Double", "Oath of Teferi"],
    ]);
  recipe("Morts et réanimations de dragon",
    "Échos en jeu avec Dragon ou Zombie choisi. Fais entrer le dragon non-jeton et laisse-le aller au cimetière.",
    "Les Échos en créent une copie. À cause de la règle des légendes, garde le jeton et mets l’original au cimetière. La capacité du jeton peut le ramener. Garde encore le jeton quand l’original revient : son arrivée crée une nouvelle copie. Arrête en refusant la réanimation.", [
      ["2506-3362", "Bladewing the Risen", "Molten Echoes"],
    ]);
  recipe("Mana incolore",
    "Monolithe dégagé, Anneaux en jeu et deux manas disponibles en plus.",
    "Engage le Monolithe pour {C}{C}{C}. Dépense ces trois manas pour le dégager et paie {2} aux Anneaux pour copier ce dégagement. Après la copie, engage de nouveau le Monolithe avant que la capacité originale le dégage. Tu termines avec trois manas au lieu de deux. Recommence.", [
      ["4131-4235", "Basalt Monolith", "Rings of Brighthearth"],
    ]);
  recipe("Mana vert",
    "La Druidesse peut s’engager et le Vizir est en jeu.",
    "Engage la Druidesse pour {G}. Active son dégagement en mettant un marqueur −1/−1 sur elle : le Vizir réduit ce nombre à zéro. Elle se dégage sans s’affaiblir. Recommence.", [
      ["978-4762", "Devoted Druid", "Vizier of Remedies"],
    ]);
  recipe("Blessures et gain de vie",
    "Balliste avec au moins deux marqueurs +1/+1. Paie {1}{W} pour lui donner le lien de vie avec Héliode.",
    "Retire un marqueur pour infliger 1 blessure à un adversaire. Le lien de vie te fait gagner 1 PV : Héliode remet un marqueur sur la Balliste. Attends sa résolution puis répète.", [
      ["1274-3693", "Heliod, Sun-Crowned", "Walking Ballista"],
    ]);
  recipe("Jetons avec célérité",
    "Kiki-Jiki est dégagé et peut activer sa capacité. Prépare la boucle avant les attaquants.",
    "Engage Kiki-Jiki pour copier l’autre créature. À son arrivée, le jeton dégage Kiki-Jiki ou, avec l’Ange, le fait revenir dégagé avec la célérité. Copie encore la créature originale. Les jetons peuvent attaquer avant leur sacrifice à la prochaine étape de fin.", [
      ["618-1537", "Kiki-Jiki, Mirror Breaker", "Zealous Conscripts"],
      ["618-2905", "Kiki-Jiki, Mirror Breaker", "Pestermite"],
      ["618-2198", "Kiki-Jiki, Mirror Breaker", "Deceiver Exarch"],
      ["618-2059", "Kiki-Jiki, Mirror Breaker", "Village Bell-Ringer"],
      ["618-1090", "Kiki-Jiki, Mirror Breaker", "Restoration Angel"],
    ]);
  recipe("Dégagements et mana",
    "Imprime le Renversement sur le Sceptre. Tes sources non-terrain doivent produire au moins trois manas.",
    "Produis le mana, puis paie {2} et engage le Sceptre pour lancer une copie du Renversement. Il dégage les permanents non-terrain, dont le Sceptre et tes sources. Répète en gardant le surplus.", [
      ["4821-5261", "Isochron Scepter", "Dramatic Reversal"],
    ]);
  recipe("Blessures à tous les adversaires",
    "Le Loup-garou est sur sa face nocturne. Enchante une créature indestructible de force positive avec l’aura et prévois une autre créature à blesser.",
    "À l’arrivée de l’aura, fais blesser ton autre créature sans tuer le Loup-garou. Sa capacité renvoie les blessures sur la créature enchantée. Celle-ci blesse chaque adversaire, et le Loup-garou peut la blesser encore. Vise ailleurs pour arrêter.", [
      ["3417-6889", "Ill-Tempered Loner", "Pain for All"],
    ]);
  recipe("Jetons et sacrifices de Nourriture",
    "Les deux permanents et trois Nourritures en jeu. Garde assez de cartes en bibliothèque pour les pioches que tu laisseras se résoudre.",
    "Sacrifie trois Nourritures à Peregrin. Résous les trois déclenchements de l’autre carte : chacun crée un jeton et Peregrin ajoute une Nourriture. Les trois Nourritures sont reconstituées. Recommence avant de résoudre la pioche. Tu peux empiler les activations, mais chaque pioche reste obligatoire : ne dépasse pas ta bibliothèque sans moyen de gagner avant.", [
      ["1575-4321", "Peregrin Took", "Nuka-Cola Vending Machine"],
      ["2590-4321", "Peregrin Took", "Experimental Confectioner"],
    ]);
  recipe("Mana à volonté",
    "L’aura enchante une créature qui peut s’engager et produire au moins deux manas dont un bleu. Pour le Gardien, contrôle au moins deux défenseurs.",
    "Engage la créature. Dépense un bleu pour la dégager avec l’aura : tu conserves le reste. Répète pour accumuler toutes les couleurs que la créature fournit en surplus.", [
      ["3043-4222", "Freed from the Real", "Axebane Guardian"],
      [null, "Pemmin's Aura", "Axebane Guardian"],
      ["4222-5168", "Freed from the Real", "Bloom Tender"],
      ["3525-5168", "Pemmin's Aura", "Bloom Tender"],
      ["570-4222", "Freed from the Real", "Faeburrow Elder"],
      ["570-3525", "Pemmin's Aura", "Faeburrow Elder"],
    ]);
  recipe("Drain de vie en boucle",
    "Les deux permanents sont en jeu. Gagne des PV ou fais perdre des PV à un adversaire.",
    "La perte de vie adverse te fait gagner des PV. Ton gain déclenche la seconde carte et fait de nouveau perdre des PV. Ce nouvel événement relance la boucle jusqu’à une intervention ou à l’élimination des adversaires concernés.", [
      ["2939-3966", "Exquisite Blood", "Defiant Bloodlord"],
      ["2939-6191", "Bloodthirsty Conqueror", "Defiant Bloodlord"],
      ["3966-4912", "Exquisite Blood", "Epicure of Blood"],
      ["4912-6191", "Bloodthirsty Conqueror", "Epicure of Blood"],
      ["3966-4789", "Exquisite Blood", "Cliffhaven Vampire"],
      ["4789-6191", "Bloodthirsty Conqueror", "Cliffhaven Vampire"],
    ]);
  recipe("Gain de vie et sacrifices",
    "Les trois permanents sont en jeu et la créature avec la persistance ne porte pas de marqueur −1/−1.",
    "Sacrifie la créature avec la persistance. Elle revient sans son marqueur −1/−1 grâce au permanent qui interdit ces marqueurs. Son arrivée te fait gagner 2 PV et elle est prête à être sacrifiée de nouveau.", [
      [null, "Solemnity", "Kitchen Finks", "Viscera Seer"],
      [null, "Melira, Sylvok Outcast", "Kitchen Finks", "Viscera Seer"],
      [null, "Melira, Sylvok Outcast", "Kitchen Finks", "Ashnod's Altar"],
    ]);
  recipe("Blessures à volonté",
    "Mikaeus et le Triskèle sont en jeu. Le Triskèle doit pouvoir s’infliger des blessures et ne pas être indestructible.",
    "Retire tous ses marqueurs +1/+1, en dirigeant deux blessures sur lui et le reste sur les adversaires. Sans marqueur il est 2/2 grâce à Mikaeus : il meurt puis revient avec ses trois marqueurs et un quatrième de la survivance. Recommence.", [
      ["628-1495", "Mikaeus, the Unhallowed", "Triskelion"],
    ]);
  recipe("Jetons avec célérité",
    "La créature enchantée par le Jumeau peut s’engager. Commence avant les attaquants.",
    "Engage la créature pour créer sa copie avec la célérité. À son arrivée, le jeton dégage la créature enchantée. Recommence autant de fois que souhaité et attaque avant que les copies soient exilées.", [
      ["2905-4702", "Splinter Twin", "Pestermite"],
      ["2198-4702", "Splinter Twin", "Deceiver Exarch"],
      ["2059-4702", "Splinter Twin", "Village Bell-Ringer"],
    ]);
  recipe("Mana de toutes les couleurs",
    "Le Pili-Pala peut utiliser le symbole de dégagement. Paie un bleu à l’Architecte pour le rendre bleu.",
    "Engage le Pili-Pala bleu avec la capacité de l’Architecte pour deux manas incolores. Dépense-les pour activer le dégagement du Pili-Pala, qui est un artefact. Il produit un mana de la couleur de ton choix et retrouve sa position initiale.", [
      ["1247-2470", "Grand Architect", "Pili-Pala"],
    ]);
  recipe("Écureuils à volonté",
    "Le Nid enchante un terrain de base dégagé. L’autre enchantement est sur le champ de bataille.",
    "Engage le terrain pour créer un Écureuil. Engage ce jeton pour payer la capacité de l’autre enchantement et dégager le terrain de base. Le mal d’invocation ne gêne pas car la capacité appartient à l’enchantement. Recommence : les Écureuils utilisés restent engagés.", [
      ["515-2757", "Squirrel Nest", "Earthcraft"],
    ]);
  recipe("Dégâts et perte de vie en masse",
    "Un adversaire a une bibliothèque au moins aussi grande que son total de vie. {4}{B}{B}{B} disponible.",
    "Lance Regard dans l’abîme sur cet adversaire : il pioche la moitié de sa bibliothèque et perd la moitié de ses PV, arrondie au supérieur. L’archer orque inflige 1 blessure à l’adversaire à chaque carte ainsi piochée : il perd la partie.", [
      ["1561-3862", "Orcish Bowmasters", "Peer into the Abyss"],
    ], true);
  recipe("Perte de vie massive",
    "Un adversaire a une bibliothèque au moins égale à la moitié de son total de vie. {4}{B}{B}{B} disponible.",
    "Lance Regard dans l’abîme sur un adversaire : pour chaque carte qu’il pioche, Sheoldred lui fait perdre 2 PV. Il pioche la moitié de sa bibliothèque, donc perd au moins autant de vie que son total de départ et quitte la partie.", [
      ["1561-2498", "Peer into the Abyss", "Sheoldred, the Apocalypse"],
    ], true);
  recipe("Dégâts en masse",
    "L’Ancien dragon d’or peut attaquer sans être bloqué et la Tempête de dragons est en jeu.",
    "L’Ancien dragon d’or inflige ses blessures de combat : tu lances un d20 et crées autant de Dragon féerique 1/1 (qui sont aussi des dragons). Chaque dragon qui arrive déclenche la Tempête, qui inflige autant de blessures que tu contrôles de dragons. Répartis-les sur les créatures et les joueurs adverses.", [
      ["2855-5982", "Ancient Gold Dragon", "Dragon Tempest"],
    ], true);
  recipe("Pioche et dégâts infinis",
    "Les deux créatures sont en jeu et tu as un moyen de piocher une carte (ou de blesser le Corps de connaissances).",
    "Pioche une carte : Niv-Mizzet inflige 1 blessure au Corps de connaissances. Le Corps pioche autant de cartes que de blessures reçues, ce qui déclenche Niv-Mizzet à nouveau. Tu peux diriger les blessures vers un adversaire pour arrêter la boucle ou le tuer.", [
      ["700-2353", "Body of Knowledge", "Niv-Mizzet, Parun"],
      ["700-4971", "Body of Knowledge", "Niv-Mizzet, the Firemind"],
    ]);
  recipe("Marqueurs -1/-1 infinis",
    "Un moyen d’infliger des blessures non de combat à une créature adverse.",
    "Tente d’infliger au moins 1 blessure non de combat à une créature adverse : à la place, elle reçoit autant de marqueurs -1/-1. Tout ne fera qu’un déclenche et inflige autant de blessures à une cible ; vise encore une créature adverse pour répéter, ou un adversaire pour le tuer.", [
      ["691-2390", "All Will Be One", "Everlasting Torment"],
    ]);
  recipe("Marqueurs -1/-1 et drain infinis",
    "Une autre créature à sacrifier, un adversaire qui contrôle une créature, et au moins 2 PV.",
    "Paie 1 PV et sacrifie une autre créature à Yawgmoth pour mettre un marqueur -1/-1 et piocher. Hapatra crée un jeton Serpent 1/1 ; l’Araignée obélisque fait perdre 1 PV à chaque adversaire et t’en fait gagner 1, ce qui rembourse le PV payé. Sacrifie le Serpent au tour suivant.", [
      ["53-2228-4279", "Hapatra, Vizier of Poisons", "Yawgmoth, Thran Physician", "Obelisk Spider"],
    ]);
  recipe("Meule de sa propre bibliothèque",
    "Tu as plus de cartes en main que ta taille de main maximale (7).",
    "À ta phase de nettoyage, défausse Dakmor Salvage. Le Monstre de Gitrog déclenche, meule 2 cartes et te fait revenir Dakmor en main ; comme tu es encore au-dessus de ta main maximale, tu dois le défausser de nouveau et recommencer. Chaque terrain meulé te fait piocher une carte.", [
      ["250-779", "Dakmor Salvage", "The Gitrog Monster"],
    ]);
  recipe("Meule complète",
    "Les deux permanents sont en jeu et {4}{U}{U} disponible.",
    "Lance Overture (la face sort de Jidoor) en ciblant un adversaire : il meule la moitié de sa bibliothèque, arrondie à l’inférieur. Bruvac double ce nombre : toute sa bibliothèque part au cimetière.", [
      ["95-6590", "Jidoor, Aristocratic Capital", "Bruvac the Grandiloquent"],
    ], true);
  recipe("Meule complète",
    "Les deux permanents sont en jeu et {4}{U}{U} disponible.",
    "Lance Cacophonie affolante avec la mise à niveau ({4}{U}{U}) : chaque adversaire meule la moitié de sa bibliothèque, arrondie au supérieur. Bruvac double ce nombre : toutes les bibliothèques partent au cimetière.", [
      ["95-5080", "Maddening Cacophony", "Bruvac the Grandiloquent"],
    ], true);
  recipe("Meule complète",
    "Le Monument est en jeu, encore dégagé et sa capacité d’épuisement n’a pas été activée. {6}{U}{U}{U}{U} disponible.",
    "Lance Overture : chaque adversaire meule la moitié de sa bibliothèque, arrondie à l’inférieur. Active ensuite la capacité d’épuisement du Monument de Riverchurn ({2}{U}{U}, engage-le) : chaque joueur meule autant de cartes que son cimetière en contient, ce qui vide le reste de sa bibliothèque.", [
      ["6285-6590", "Jidoor, Aristocratic Capital", "Riverchurn Monument"],
    ], true);
  recipe("Meule complète",
    "Le Monument est en jeu, encore dégagé et sa capacité d’épuisement n’a pas été activée. {6}{U}{U}{U}{U} disponible.",
    "Lance Cacophonie affolante avec la mise à niveau ({4}{U}{U}) : chaque adversaire meule la moitié de sa bibliothèque, arrondie au supérieur. Active la capacité d’épuisement du Monument de Riverchurn ({2}{U}{U}, engage-le) : chaque joueur meule autant de cartes que son cimetière en contient, ce qui vide le reste de sa bibliothèque.", [
      ["5080-6285", "Maddening Cacophony", "Riverchurn Monument"],
    ], true);
  recipe("Meule complète",
    "Les deux permanents sont en jeu et {4}{U}{U} disponible.",
    "Lance Cut Your Losses en ciblant un adversaire : il meule la moitié de sa bibliothèque, arrondie à l’inférieur. Bruvac double ce nombre : toute sa bibliothèque part au cimetière.", [
      ["95-1861", "Cut Your Losses", "Bruvac the Grandiloquent"],
    ], true);
  recipe("Meule complète",
    "Bruvac et le Gobeur de flotte sont en jeu et la créature peut attaquer.",
    "Attaque avec le Gobeur de flotte : sa capacité d’attaque fait meuler la moitié de la bibliothèque d’un adversaire, arrondie au supérieur. Bruvac double ce nombre : toute la bibliothèque part au cimetière.", [
      ["95-1848", "Fleet Swallower", "Bruvac the Grandiloquent"],
    ], true);
  recipe("Meule complète",
    "Bruvac et le Briseur d’esprit sont en jeu et la créature peut attaquer.",
    "Attaque avec le Briseur d’esprit : sa capacité d’attaque fait meuler la moitié de sa bibliothèque à chaque adversaire, arrondie au supérieur. Bruvac double ce nombre : toutes les bibliothèques partent au cimetière.", [
      ["95-5230", "Terisian Mindbreaker", "Bruvac the Grandiloquent"],
    ], true);
  recipe("Meule complète",
    "Les deux permanents sont en jeu et {3}{U}{U} disponible.",
    "Lance Traumatisme sur un adversaire : il meule la moitié de sa bibliothèque, arrondie à l’inférieur. Bruvac double ce nombre : toute sa bibliothèque part au cimetière.", [
      ["95-781", "Traumatize", "Bruvac the Grandiloquent"],
    ], true);
  recipe("Meule complète",
    "Fraying Sanity enchante un adversaire. {4}{U}{U} disponible.",
    "Lance Cut Your Losses sur l’adversaire enchanté : il meule la moitié de sa bibliothèque, arrondie à l’inférieur. Au début de ton étape de fin, Fraying Sanity lui fait meuler autant de cartes qu’il en est entré dans son cimetière ce tour-ci : il meule le reste de sa bibliothèque.", [
      ["464-1861", "Fraying Sanity", "Cut Your Losses"],
    ], true);
  recipe("Meule complète",
    "Fraying Sanity enchante un adversaire et le Gobeur de flotte peut attaquer.",
    "Attaque avec le Gobeur de flotte : l’adversaire enchanté meule la moitié de sa bibliothèque, arrondie au supérieur. Au début de ton étape de fin, Fraying Sanity lui fait meuler autant de cartes qu’il en est entré dans son cimetière ce tour-ci : il meule le reste de sa bibliothèque.", [
      ["464-1848", "Fraying Sanity", "Fleet Swallower"],
    ], true);
  recipe("Meule complète",
    "Fraying Sanity enchante un adversaire. {4}{U}{U} disponible.",
    "Lance Overture en ciblant l’adversaire enchanté : il meule la moitié de sa bibliothèque, arrondie à l’inférieur. Au début de ton étape de fin, Fraying Sanity lui fait meuler autant de cartes qu’il en est entré dans son cimetière ce tour-ci : il meule le reste de sa bibliothèque.", [
      ["464-6590", "Fraying Sanity", "Jidoor, Aristocratic Capital"],
    ], true);
  recipe("Meule complète",
    "Fraying Sanity enchante un adversaire et le Briseur d’esprit peut attaquer.",
    "Attaque avec le Briseur d’esprit : chaque adversaire meule la moitié de sa bibliothèque, arrondie au supérieur. Au début de ton étape de fin, Fraying Sanity fait meuler à l’adversaire enchanté autant de cartes qu’il en est entré dans son cimetière ce tour-ci : il meule le reste de sa bibliothèque.", [
      ["464-5230", "Fraying Sanity", "Terisian Mindbreaker"],
    ], true);
  recipe("Meule complète",
    "Fraying Sanity enchante un adversaire. {3}{U}{U} disponible.",
    "Lance Traumatisme sur l’adversaire enchanté : il meule la moitié de sa bibliothèque, arrondie à l’inférieur. Au début de ton étape de fin, Fraying Sanity lui fait meuler autant de cartes qu’il en est entré dans son cimetière ce tour-ci : il meule le reste de sa bibliothèque.", [
      ["464-781", "Fraying Sanity", "Traumatize"],
    ], true);
  recipe("Meule complète",
    "Le Monument est dégagé, sa capacité d’épuisement n’a pas été activée et {6}{U}{U}{U}{U} est disponible.",
    "Lance Cut Your Losses sur un adversaire : il meule la moitié de sa bibliothèque, arrondie au supérieur. Active la capacité d’épuisement du Monument ({2}{U}{U}, engage-le) : chaque joueur meule autant de cartes que son cimetière en contient, ce qui vide le reste de la bibliothèque visée.", [
      ["1861-6285", "Cut Your Losses", "Riverchurn Monument"],
    ], true);
  recipe("Meule complète",
    "Le Monument est dégagé, sa capacité d’épuisement n’a pas été activée, et le Gobeur de flotte peut attaquer. {2}{U}{U} disponible.",
    "Attaque avec le Gobeur de flotte : un adversaire meule la moitié de sa bibliothèque, arrondie au supérieur. Active la capacité d’épuisement du Monument ({2}{U}{U}, engage-le) : chaque joueur meule autant de cartes que son cimetière en contient, ce qui vide le reste de la bibliothèque visée.", [
      ["1848-6285", "Fleet Swallower", "Riverchurn Monument"],
    ], true);
  recipe("Meule complète",
    "Le Monument est dégagé, sa capacité d’épuisement n’a pas été activée, et le Briseur d’esprit peut attaquer. {2}{U}{U} disponible.",
    "Attaque avec le Briseur d’esprit : chaque adversaire meule la moitié de sa bibliothèque, arrondie au supérieur. Active la capacité d’épuisement du Monument ({2}{U}{U}, engage-le) : chaque joueur meule autant de cartes que son cimetière en contient, ce qui vide le reste de sa bibliothèque.", [
      ["5230-6285", "Terisian Mindbreaker", "Riverchurn Monument"],
    ], true);
  recipe("Meule complète",
    "Le Monument est dégagé, sa capacité d’épuisement n’a pas été activée et {5}{U}{U}{U}{U} est disponible.",
    "Lance Traumatisme sur un adversaire : il meule la moitié de sa bibliothèque, arrondie à l’inférieur. Active la capacité d’épuisement du Monument ({2}{U}{U}, engage-le) : chaque joueur meule autant de cartes que son cimetière en contient, ce qui vide le reste de sa bibliothèque.", [
      ["781-6285", "Traumatize", "Riverchurn Monument"],
    ], true);
  recipe("Pioche et trésors infinis",
    "Au moins trois adversaires et un moyen de payer {3}{U} (les adversaires ne doivent pas pouvoir payer la Dîme).",
    "Active le Maître des esprits ({3}{U}) : chaque joueur pioche une carte. La Dîme écrasante crée un Trésor pour chaque adversaire qui ne paie pas {2}. Avec Xorn, chaque déclenchement crée un Trésor de plus ; avec le Dragon aux écailles d’or, chaque Trésor sacrifié donne deux manas. Sacrifie assez de Trésors pour payer {3}{U} et recommencer : chaque boucle force tous les joueurs à piocher.", [
      ["184-3809-4682", "Faerie Mastermind", "Smothering Tithe", "Goldspan Dragon"],
      ["184-4682-5184", "Faerie Mastermind", "Smothering Tithe", "Xorn"],
    ]);
  recipe("Tempête et meule infinies",
    "Au moins six autres cartes dans ta main ou ton cimetière, et Faille du monde souterrain en jeu.",
    "Sacrifie le Diamant de l’œil de lion en défaussant ta main pour {U}{U}{U}, puis relance-le depuis le cimetière par l’Échappée (coût 0 + exil de 3 cartes). Lance Gel cérébral par l’Échappée : sa tempête le copie une fois de plus à chaque itération et meule ta bibliothèque. Chaque carte meulée alimente les itérations suivantes. Attention : la boucle meule ta propre bibliothèque ; elle ne fait gagner qu’avec un effet qui en tire parti.", [
      ["1368-3518-4856", "Lion's Eye Diamond", "Underworld Breach", "Brain Freeze"],
    ]);
  recipe("Tempête et meule infinies",
    "Au moins six autres cartes dans ta main ou ton cimetière (plus quatre si Gel cérébral y est).",
    "Sacrifie le Pétale de lotus pour {U}, relance-le par l’Échappée (exile 3 autres cartes) et recommence une fois pour deux manas bleus. Lance ensuite Gel cérébral par l’Échappée : la tempête le copie et meule les cartes qui alimentent les itérations suivantes. Attention : la boucle meule ta propre bibliothèque ; elle ne fait gagner qu’avec un effet qui en tire parti.", [
      ["1368-1414-4856", "Lotus Petal", "Underworld Breach", "Brain Freeze"],
    ]);
  recipe("Mana et pioche infinis",
    "Les trois permanents sont en jeu et {1} disponible.",
    "Lance l’artefact mana pour {1} : le Chaton déplaceur fait clignoter Téferi, qui revient avec sa loyauté initiale. Engage l’artefact pour son mana, puis active la capacité de Téferi qui renvoie l’artefact en main. Relance l’artefact et recommence : tu accumules du mana et des pioches.", [
      ["1170-2364-4761", "Teferi, Time Raveler", "Displacer Kitten", "Mana Vault"],
      ["1170-4761-5034", "Teferi, Time Raveler", "Displacer Kitten", "Sol Ring"],
    ]);
  recipe("Perte de vie massive",
    "Les deux permanents sont en jeu et {5}{W} disponible.",
    "Lance le Phare de l’immortalité : tu doubles ton total de vie (tu gagnes autant de PV que ton total actuel) et le sort retourne dans ta bibliothèque. Vito fait perdre à un adversaire autant de PV que tu en as gagné : il perd ton total de vie de départ.", [
      ["314-4996", "Vito, Thorn of the Dusk Rose", "Beacon of Immortality"],
    ], true);
  recipe("Perte de vie massive",
    "Les deux permanents sont en jeu et {5}{W} disponible.",
    "Lance le Phare de l’immortalité : tu doubles ton total de vie (tu gagnes autant de PV que ton total actuel) et le sort retourne dans ta bibliothèque. Enduring Tenacity fait perdre à un adversaire autant de PV que tu en as gagné : il perd ton total de vie de départ.", [
      ["4996-5755", "Beacon of Immortality", "Enduring Tenacity"],
    ], true);
  recipe("Pioche et drain infinis",
    "Les deux créatures sont en jeu et tu as un moyen de piocher une carte.",
    "Pioche une carte : Queza fait perdre 1 PV à un adversaire et t’en fait gagner 1. Le Reaver Drogskol déclenche sur ce gain de vie et te fait piocher une carte. Recommence : il te faut plus de cartes en bibliothèque que le total de PV adverses.", [
      ["444-1786", "Drogskol Reaver", "Queza, Augur of Agonies"],
    ]);
  recipe("Pioche et gain de vie infinis",
    "Les deux créatures sont en jeu et tu as un moyen de piocher une carte.",
    "Pioche une carte : Sheoldred te fait gagner 2 PV. Le Reaver Drogskol te fait piocher une carte. Recommence.", [
      ["444-2498", "Drogskol Reaver", "Sheoldred, the Apocalypse"],
    ]);
  recipe("Pioche et drain infinis",
    "Les deux créatures sont en jeu et tu as un moyen de piocher une carte.",
    "Pioche une carte : Queza te fait gagner 1 PV et un adversaire en perd 1. Niv-Mizzet te fait payer 1 PV pour piocher une carte. Recommence.", [
      ["1786-8192", "Niv-Mizzet, Ghost Counsel", "Queza, Augur of Agonies"],
    ]);
  recipe("Pioche et gain de vie infinis",
    "Les deux créatures sont en jeu et tu as un moyen de piocher une carte.",
    "Pioche une carte : Sheoldred te fait gagner 2 PV. Niv-Mizzet te fait payer 2 PV pour piocher deux cartes : Sheoldred déclenche deux fois et tu gagnes 4 PV. Recommence.", [
      ["2498-8192", "Niv-Mizzet, Ghost Counsel", "Sheoldred, the Apocalypse"],
    ]);
})();
