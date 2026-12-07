// Moteur de règles : tour, priorité, pile, mana, combat, capacités, effets, actions basées sur l'état.
// Fonctionne sur le texte Oracle anglais des cartes. Ce qui n'est pas reconnu reste à faire à la main.
(function () {
  const MT = (window.MT = window.MT || {});
  const St = () => MT.State._;

  const STEPS = ['untap', 'upkeep', 'draw', 'main1', 'bcombat', 'attackers', 'blockers', 'fsdamage', 'damage', 'ecombat', 'main2', 'end', 'cleanup'];
  const STEP_FR = {
    mulligan: 'Mulligans', untap: 'Dégagement', upkeep: 'Entretien', draw: 'Pioche', main1: 'Principale 1', bcombat: 'Début combat',
    attackers: 'Attaquants', blockers: 'Bloqueurs', fsdamage: 'Initiative', damage: 'Blessures', ecombat: 'Fin combat',
    main2: 'Principale 2', end: 'Fin de tour', cleanup: 'Nettoyage',
  };
  const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  const KW = ['flying', 'reach', 'vigilance', 'trample', 'deathtouch', 'lifelink', 'first strike', 'double strike', 'menace', 'indestructible',
    'haste', 'defender', 'infect', 'hexproof', 'shroud', 'flash', 'wither', 'prowess', 'fear', 'intimidate', 'umbra armor', 'totem armor', 'dethrone', 'melee', 'myriad', 'flanking', 'mentor', 'enlist', 'skulk', 'shadow', 'horsemanship', 'split second', 'undying', 'persist', 'rebound'];
  const KW_FR = { shadow: 'ombre', horsemanship: 'équitation', toxic: 'toxique', flying: 'vol', reach: 'portée', vigilance: 'vigilance', trample: 'piétinement', deathtouch: 'contact mortel', lifelink: 'lien de vie',
    'first strike': 'initiative', 'double strike': 'double initiative', menace: 'menace', indestructible: 'indestructible', haste: 'célérité',
    defender: 'défenseur', infect: 'infection', hexproof: 'défense talismanique', shroud: 'linceul', flash: 'flash', wither: 'flétrissure', prowess: 'prouesse', fear: 'peur', intimidate: 'intimidation' };
  const ALL5 = ['W', 'U', 'B', 'R', 'G'];

  // ---------- Lecture des cartes ----------
  const cache = {};
  const EMPTY = { type: '', name: '', text: '', kw: {}, trig: [], acts: [], statics: [], rmods: [] };
  function faceData(db, c) {
    const d = db[c.copyOf || c.key] || {};
    if (d.layout === 'prepare' && d.faces && d.faces.length > 1) { const f = d.faces[0]; return { name: f.name || '', type: f.type || '', text: f.text || '', power: f.power, toughness: f.toughness, loyalty: null, cost: f.cost || '' }; }
    // Room : seules les portes déverrouillées comptent (c.doors)
    if (d.faces && d.faces.length > 1 && c.doors && /\bRoom\b/.test(d.type || '')) {
      const u = [0, 1].filter((i) => c.doors[i]);
      if (u.length === 1) { const f = d.faces[u[0]]; return { name: f.name || '', type: f.type || '', text: f.text || '', power: null, toughness: null, loyalty: null, cost: f.cost || '' }; }
      return { name: d.name || '', type: d.faces[0].type || '', text: u.length ? d.faces.map((f) => f.text || '').join('\n') : '', power: null, toughness: null, loyalty: null, cost: u.length ? d.faces.map((f) => f.cost || '').join('') : '' };
    }
    // Cartes doubles « Dusk // Dawn » (split / aftermath) : la moitié choisie au lancement (c.half), sinon les deux.
    if (d.faces && d.faces.length > 1 && ['split', 'aftermath'].includes(d.layout) && c.half != null) {
      const f = d.faces[c.half] || d.faces[0];
      return { name: f.name || '', type: f.type || d.type || '', text: f.text || '', power: null, toughness: null, loyalty: null, cost: f.cost || '' };
    }
    // Aventure (« Tueur de géant // Abattage ») : la créature par défaut, l'aventure quand elle est lancée comme telle (c.half = 1).
    if (d.faces && d.faces.length > 1 && d.layout === 'adventure') {
      const f = d.faces[c.half === 1 ? 1 : 0] || d.faces[0];
      return { name: f.name || '', type: f.type || '', text: f.text || '', power: c.half === 1 ? null : f.power, toughness: c.half === 1 ? null : f.toughness, loyalty: null, cost: f.cost || '' };
    }
    if (d.faces && d.faces.length > 1 && ['transform', 'modal_dfc', 'flip', 'meld'].includes(d.layout)) {
      const f = d.faces[c.back || c.mdfcB ? 1 : 0] || d.faces[0];
      return { name: f.name || '', type: f.type || '', text: f.text || '', power: f.power, toughness: f.toughness, loyalty: c.back || c.mdfcB ? null : d.loyalty, cost: f.cost != null ? f.cost : d.cost };
    }
    return { name: d.name || '', type: d.type || '', text: d.text || '', power: d.power, toughness: d.toughness, loyalty: d.loyalty, cost: d.cost };
  }
  function clean(text, name) {
    let t = String(text || '').replace(/\([^)]*\)/g, '').replace(/[ \t]+/g, ' ');
    // « this creature / this Spacecraft / this Vehicle » désignent toujours la carte elle-même (templating moderne)
    t = t.replace(/\bthis (?:creature|permanent|Spacecraft|Vehicle|artifact|enchantment|land|Aura|Equipment|token)\b/gi, 'CARDNAME');
    const names = [name, String(name).split(',')[0]].filter((n) => n && n.length > 2).sort((a, b) => b.length - a.length);
    for (const n of names) t = t.split(n).join('CARDNAME');
    // Nom court des légendaires (« Edgar » pour Edgar Markov) quand il est utilisé comme sujet.
    const first = String(name || '').split(/[ ,]/)[0];
    if (first && first.length >= 3 && /\s/.test(String(name)) && /^[A-Z]/.test(first)) {
      const esc2 = first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      t = t.replace(new RegExp(`(?<!\\b(?:a|an|another|each|other|target|your|their|that|the|non-?) )\\b${esc2}(?=( is | isn't |'s | deals | gets | gains | has | can | can't | enters| attacks| blocks| dies| becomes|, |\\.))`, 'g'), 'CARDNAME');
    }
    t = t.replace(/\bthis (creature|artifact|enchantment|land|permanent|spell|card|planeswalker|vehicle|aura|equipment|token)\b/gi, 'CARDNAME');
    return t.split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
  }
  // Mots-clés cachés de Forge (« HIDDEN CARDNAME can't block. ») → clés du moteur
  const HIDDEN_KW = { "hidden cardname can't block.": ['cantBlock'], "hidden cardname can't attack.": ['defender'], "hidden cardname can't attack or block.": ['defender', 'cantBlock'], "hidden cardname can't be blocked.": ['unblockable'], exalted: ['exalted'] };
  function kwList(str) { return [].concat(...String(str).toLowerCase().split(/,\s*(?:and\s+)?|\s+and\s+/).map((k) => k.trim()).map((k) => HIDDEN_KW[k] || (KW.includes(k) ? [k] : []))); }
  // Protection : clés « pro:W/U/B/R/G/C/all/creatures/multi » dans les mots-clés (imprimés ou accordés via kwTemp)
  const PRO_W = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G', colorless: 'C', everything: 'all', creatures: 'creatures', multicolored: 'multi', 'all colors': 'colors', 'each color': 'colors' };
  // Protection contre un type (« protection from Assassins / artifacts / instants ») : clé « t:<Type> » (702.16a)
  const PRO_CT = { artifact: 'Artifact', enchantment: 'Enchantment', instant: 'Instant', sorcery: 'Sorcery', planeswalker: 'Planeswalker', land: 'Land', creature: 'Creature', battle: 'Battle' };
  function proType(w) {
    w = String(w).trim().toLowerCase(); const IRR = { elves: 'elf', dwarves: 'dwarf', wolves: 'wolf', sorceries: 'sorcery', mercenaries: 'mercenary', faeries: 'faerie', zombies: 'zombie', allies: 'ally' };
    for (const x of [IRR[w], w, w.replace(/s$/, '')]) { if (!x) continue; if (PRO_CT[x]) return 't:' + PRO_CT[x]; if (FG_CTYPES.has(x)) return 't:' + x.charAt(0).toUpperCase() + x.slice(1); }
    return null;
  }
  function parseKw(text) {
    const kw = {};
    for (const line of text.split('\n')) {
      const parts = line.toLowerCase().replace(/\.$/, '').split(/,\s*|;\s*/).map((p) => p.trim()).filter(Boolean);
      const isKw = (p) => KW.some((k) => p === k || p.startsWith(k + ' ')) || /^(ward|protection|equip|enchant|.*walk$|cumulative|kicker|flashback|cycling|cascade|toxic \d+$)/.test(p);
      if (parts.length && parts.every(isKw)) for (const p of parts) { const k = KW.find((k) => p === k || p.startsWith(k + ' ')); if (k) kw[k] = true;
        const tx = p.match(/^toxic (\d+)$/); if (tx) kw.toxic = (+kw.toxic || 0) + +tx[1]; // Toxique N (702.164)
        const lw = p.match(/^(plains|island|swamp|mountain|forest|desert|nonbasic land|legendary land|snow land|artifact land)walk$/); if (lw) kw['walk:' + lw[1]] = true; // traversée de terrain (702.14)
        const pm = p.match(/^protection from (.+)$/); if (pm) for (const w of pm[1].split(/,? and from |, from |, | and /)) { const x = PRO_W[w.trim()] || proType(w); if (x) kw['pro:' + x] = true; } }
    }
    if (/CARDNAME can't block/i.test(text)) kw.cantBlock = true;
    if (/CARDNAME can't be blocked\.?$/im.test(text)) kw.unblockable = true;
    if (/CARDNAME can't attack/i.test(text)) kw.defender = true;
    if (/CARDNAME can't be countered/i.test(text)) kw.uncounterable = true;
    if (/^Changeling(?: \(|$)/im.test(text)) kw.changeling = true;
    return kw;
  }
  // Lignes logiques : les puces « • » d'un « choose one — » restent avec leur ligne.
  function lines2(text) { const out = []; for (const l of String(text).split('\n')) { if (/^•/.test(l.trim()) && out.length) out[out.length - 1] += '\n' + l.trim(); else out.push(l); } return out; }
  // Mots-clés déclencheurs → leur texte de règles (lu ensuite par les motifs habituels)
  function kwRules(line) { let m;
    if ((m = line.match(/^Afterlife (\d+)(?: \(|$)/))) return [`When CARDNAME dies, create ${m[1] === '1' ? 'a 1/1 white and black Spirit creature token' : m[1] + ' 1/1 white and black Spirit creature tokens'} with flying.`];
    if (/^Battle cry(?: \(|$)/.test(line)) return ['Whenever CARDNAME attacks, each other attacking creature gets +1/+0 until end of turn.'];
    if ((m = line.match(/^Afflict (\d+)(?: \(|$)/))) return [`Whenever CARDNAME becomes blocked, defending player loses ${m[1]} life.`];
    if ((m = line.match(/^Backup (\d+)(?: \(|$)/))) return [`When CARDNAME enters, put ${m[1] === '1' ? 'a +1/+1 counter' : m[1] + ' +1/+1 counters'} on target creature. Give CARDNAME's backup abilities to that creature until end of turn.`]; // 702.165
    if ((m = line.match(/^Firebending (\d+)(?: \(|$)/))) return [`Whenever CARDNAME attacks, firebend ${m[1]}.`]; // 702.188 : N {R} jusqu'à la fin du combat
    if (/^Living weapon(?: \(|$)/.test(line)) return ['When CARDNAME enters, create a 0/0 black Phyrexian Germ creature token. Attach CARDNAME to that token.'];
    if ((m = line.match(/^Bushido (\d+)(?: \(|$)/))) return [`Whenever CARDNAME blocks or becomes blocked, CARDNAME gets +${m[1]}/+${m[1]} until end of turn.`];
    if ((m = line.match(/^Poisonous (\d+)(?: \(|$)/))) return [`Whenever CARDNAME deals combat damage to a player, that player gets ${m[1]} poison counter${m[1] === '1' ? '' : 's'}.`]; // 702.70
    return null; }
  function parseTriggers(text) {
    const out = [];
    for (let line of lines2(text)) {
      line = line.replace(/^[A-Z][\w' -]{2,30} — /, '');
      const hide = line.match(/^Hideaway (\d+)/i); // Dissimulation : capacité d'arrivée (texte de rappel)
      if (hide) { out.push({ ev: 'etb', f: {}, cond: 'When CARDNAME enters', eff: `Look at the top ${hide[1]} cards of your library. Exile one of them face down. Put the rest on the bottom of your library in a random order.`, text: line }); continue; }
      // Mots-clés = capacités déclenchées (texte de rappel)
      const kx = kwRules(line); if (kx) { for (const l2 of kx) out.push(...parseTriggers(l2).map((o) => Object.assign(o, { text: line }))); continue; }
      const kt = line.match(/^(Annihilator|Mobilize|Vanishing) (\d+)(?: \(|$)/);
      if (kt) {
        const n = kt[2], atk = { ev: 'attacks', f: {}, cond: 'Whenever CARDNAME attacks', text: line };
        if (kt[1] === 'Annihilator') out.push(Object.assign(atk, { eff: `Defending player sacrifices ${n} permanents.` }));
        else if (kt[1] === 'Mobilize') out.push(Object.assign(atk, { eff: `Create ${n} 1/1 red Warrior creature tokens that are tapped and attacking. Sacrifice them at the beginning of the next end step.` }));
        else {
          out.push({ ev: 'etb', f: {}, cond: 'When CARDNAME enters', eff: `Put ${n} time counters on CARDNAME.`, text: line });
          out.push({ ev: 'upkeep', f: { who: 'you' }, cond: 'At the beginning of your upkeep', eff: 'Remove a time counter from CARDNAME. If there are no time counters on it, sacrifice it.', text: line });
        }
        continue;
      }
      const m = line.match(/^(When|Whenever|At)\b([^,]*?),\s*([\s\S]+)$/i);
      if (!m) continue;
      let cond = (m[1] + m[2]).toLowerCase().replace(/cardname/g, 'CARDNAME');
      const eff = m[3];
      const evs = []; const f = {};
      // « with power 4 or greater » (Temur Ascendancy, Garruk's Uprising…)
      const pw = cond.match(/ with power (\d+) or greater/);
      if (pw) { f.minPow = +pw[1]; cond = cond.replace(pw[0], ''); }
      const pl = cond.match(/ with power (\d+) or less/);
      if (pl) { f.maxPow = +pl[1]; cond = cond.replace(pl[0], ''); }
      const self = /^(when|whenever) CARDNAME\b/.test(cond);
      if (self && /\benters\b/.test(cond) && !/another/.test(cond)) evs.push('etb');
      if (self && /\battacks\b/.test(cond)) evs.push('attacks');
      if (self && /\bblocks\b/.test(cond)) evs.push('blocks');
      if (self && /becomes blocked/.test(cond)) evs.push('blocked');
      if (self && /\bmutates\b/.test(cond)) evs.push('mutates');
      if (self && (/\bdies\b/.test(cond) || /put into a graveyard from the battlefield/.test(cond))) evs.push('dies');
      if (self && /deals combat damage to a player/.test(cond)) evs.push('cdmg');
      let w;
      if (self && (w = cond.match(/becomes the target of (a spell or ability|a spell|an ability)( an opponent controls)?/))) {
        evs.push('targeted'); f.spell = /spell/.test(w[1]); f.ability = /ability/.test(w[1]); f.opp = !!w[2];
      }
      // « Whenever a Dragon you control becomes the target of a spell or ability an opponent controls » (Thunderbreak Regent)
      else if (!self && (w = cond.match(/^whenever (?:a|an|another) ([a-z]+) you control becomes the target of (a spell or ability|a spell|an ability)( an opponent controls)?/i))) {
        evs.push('targeted'); f.spell = /spell/.test(w[2]); f.ability = /ability/.test(w[2]); f.opp = !!w[3]; f.allyType = w[1];
      }
      // « Whenever a creature an opponent controls becomes the target of a spell or ability you control » (Willbreaker)
      else if (!self && (w = cond.match(/^whenever (?:a|an|another) creature an opponent controls becomes the target of (a spell or ability|a spell|an ability) you control/i))) {
        evs.push('targeted'); f.spell = /spell/.test(w[1]); f.ability = /ability/.test(w[1]); f.mine = true; f.oppCreature = true;
      }
      if ((w = cond.match(/^at the beginning of (your|each|each player's|each opponent's|the) upkeep/))) { evs.push('upkeep'); f.who = who(w[1]); }
      if ((w = cond.match(/^at the beginning of (your|each|each player's|each opponent's|the) draw step/))) { evs.push('draw'); f.who = who(w[1]); }
      if (/^at the beginning of (your )?(precombat|first) main phase/.test(cond)) { evs.push('main1'); f.who = 'you'; }
      if (/^at the beginning of combat on your turn/.test(cond)) { evs.push('combat'); f.who = 'you'; }
      else if (/^at the beginning of each combat/.test(cond)) { evs.push('combat'); f.who = 'any'; }
      if ((w = cond.match(/^at the beginning of (your|each|each player's|each opponent's|the) end step/))) { evs.push('end'); f.who = who(w[1]); }
      if (/^whenever (a|an|another|one or more)( other)?( nontoken)? creatures?( you control)? enters?/.test(cond) || /^whenever (a|another)( nontoken)? creature enters the battlefield under your control/.test(cond)) {
        evs.push('creatureEtb'); f.another = /another|other/.test(cond); f.you = /you control|under your control/.test(cond); f.nontoken = /nontoken/.test(cond);
      }
      // « Whenever a Dragon you control enters », « Whenever CARDNAME or another Dragon you control enters »
      if (!evs.includes('creatureEtb') && (w = cond.match(/^whenever (?:(a|an|another|one or more)|CARDNAME or another) (other )?(nontoken )?([a-z]+?)s? you control enters?\b/))) {
        if (!/^(creature|land|permanent|artifact|enchantment|token)$/.test(w[4]) || /^(artifact|enchantment)$/.test(w[4])) { evs.push('creatureEtb'); f.filter = w[4]; f.you = true; f.another = !!(w[1] === 'another' || w[2]); f.nontoken = !!w[3]; f.anyType = /^(artifact|enchantment)$/.test(w[4]); }
      }
      if ((w = cond.match(/^whenever (a|an|another) (nontoken )?(creature|[a-z]+) you control deals combat damage to a player/))) { evs.push('allyCdmg'); f.filter = w[3] === 'creature' ? '' : w[3]; f.another = w[1] === 'another'; }
      if ((w = cond.match(/^whenever (a|an|another) (nontoken )?creature you control with (\w+) (enters|blocks|attacks)\b/))) {
        evs.push(w[4] === 'enters' ? 'creatureEtb' : w[4] === 'blocks' ? 'allyBlocks' : 'allyAttacks'); f.you = true; f.withKw = w[3]; f.another = w[1] === 'another'; f.nontoken = !!w[2];
      }
      if (/^whenever (a|one or more) lands? (you control )?enters?/.test(cond) || /^whenever a land enters the battlefield under your control/.test(cond)) evs.push('landfall');
      if (/^whenever (?:CARDNAME or )?another land (?:you control )?enters/.test(cond)) evs.push('landfall'); // Champ des morts
      if (/^whenever (a|an|another|one or more)( other)?( nontoken)? creatures?( you control)? dies?/.test(cond)) {
        evs.push('creatureDies'); f.another = /another|other/.test(cond); f.you = /you control/.test(cond); f.nontoken = /nontoken/.test(cond);
      }
      // « Whenever a Dragon you control attacks », « Whenever one or more creatures you control attack », « Whenever you attack »
      if (!self && (w = cond.match(/^whenever (a|an|another|one or more) (other )?(nontoken )?(.*?)\s*you control attacks?\b/))) {
        const fl = w[4].replace(/\bcreatures?\b/, '').trim();
        if (w[1] === 'one or more') { evs.push('youAttack'); f.filter = fl; }
        else { evs.push('allyAttacks'); f.filter = fl; f.another = /another|other/.test(w[1] + (w[2] || '')); f.nontoken = !!w[3]; }
      } else if (/^whenever you attack\b/.test(cond)) evs.push('youAttack');
      if (/^whenever (?:a|an|another) creature an opponent controls attacks?\s*$/.test(cond)) { evs.push('attacks'); f.oppCtl = true; } // Kazuul
      if (/^whenever enchanted player is attacked$/.test(cond)) { evs.push('attackedP'); f.enchPlayer = true; } // Curse of Opulence
      if ((w = cond.match(/^whenever you cast (?:(?:a|an|your first|your second|your) )?(.*?)spell/))) { evs.push('cast'); f.filter = w[1].trim(); }
      if (/^whenever an opponent casts/.test(cond)) evs.push('oppcast');
      if (/^whenever an opponent draws (a|one or more) cards?/.test(cond)) evs.push('oppdraw');
      else if (/^whenever (a|each) player draws (a|one or more) cards?/.test(cond)) evs.push('anydraw');
      else if (/^whenever you draw (a|one or more) cards?/.test(cond)) evs.push('youdraw');
      if (/^whenever you gain life/.test(cond)) evs.push('gainlife');
      if (/^whenever an opponent discards a card/.test(cond)) evs.push('oppdiscard');
      // « Whenever a creature you control leaves the battlefield, if it had counters on it, put those counters on CARDNAME » (The Ozolith)
      if (/^whenever a creature you control leaves the battlefield, if it had counters on it, put those counters on cardname/i.test(cond)) { evs.push('leavesBf'); f.ozolith = true; }
      // « Whenever another creature dealt damage this turn by a Spider you controlled dies » (Shelob)
      if (/^whenever another creature dealt damage this turn by a spider you controlled dies/i.test(cond)) { evs.push('dies'); f.shelob = true; }
      // « When you lose control of CARDNAME » (Khârn the Betrayer)
      if (/^when you lose control of cardname/i.test(cond)) { evs.push('ctrlLost'); f.self = true; }
      // « Whenever a player attacks one of your opponents, if that opponent has more life than another of your opponents » (Breena)
      if (/^whenever a player attacks one of your opponents/i.test(cond)) { evs.push('attacks'); f.breena = true; }
      // « Whenever an opponent sacrifices a nontoken permanent or discards a permanent card » (Tergrid)
      if (/^whenever an opponent sacrifices a nontoken permanent or discards a permanent card/i.test(cond)) { evs.push('oppSacrifice'); evs.push('oppPermDiscard'); f.oppPerm = true; }
      if (/^whenever (equipped|enchanted) creature dies/.test(cond)) { evs.push('creatureDies'); f.equipped = true; }
      if (/^whenever you play a card from exile|^whenever you cast a spell from exile/.test(cond)) evs.push('playExile');
      if (/^whenever (?:a|one or more) permanents? you control (?:is|are) turned face up/i.test(cond)) evs.push('permFaceUp'); // Plans secrets
      // « Whenever you activate a loyalty ability » (Ajani) / « Whenever you sacrifice a land » (Cœur-de-terre)
      if (/^whenever you activate a loyalty ability/.test(cond)) evs.push('loyaltyAct');
      if ((w = cond.match(/^whenever you sacrifice (a|an|another|one or more) ([a-z]+)s?$/))) { evs.push('selfSac'); f.filter = w[2]; }
      if (/^whenever you discard a card/.test(cond)) evs.push('selfDiscard');
      // « Whenever you put one or more counters on a permanent or player » (Tout ne sera qu'un)
      if (/^whenever you put one or more counters on a (permanent or player|creature or player|permanent|player)/.test(cond)) evs.push('counterOnAny');
      // forme passive : « Whenever one or more -1/-1 counters are put on a creature » (Tante Ool)
      if (/^whenever one or more .{0,20}counters? (?:are|is) put on a (?:creature|permanent|player)/.test(cond)) evs.push('counterOnAny');
      for (const ev of evs) out.push({ ev, f, cond: m[1] + m[2], eff, text: line });
    }
    return out;
  }
  function who(w) { return w === 'your' ? 'you' : w === "each opponent's" ? 'opp' : 'any'; }

  // ---------- Scripts Forge (projet Forge, GPLv3 : https://github.com/Card-Forge/forge) ----------
  // Pour les lignes « When/Whenever/At … » que parseTriggers ne reconnaît pas, on lit le déclencheur « T:Mode$ … » du script
  // Forge de la carte ; l'effet reste le texte Oracle (exécuté par applyEffects comme les autres déclencheurs).
  // Seuls les modes et paramètres connus sont acceptés : un déclencheur Forge non compris est ignoré (comme avant).
  const FG_PARAMS = new Set(['Mode', 'Execute', 'TriggerDescription', 'TriggerZones', 'OptionalDecider', 'Secondary', 'ValidCard', 'Origin', 'Destination', 'ValidAttackers',
    'ValidSource', 'ValidTarget', 'CombatDamage', 'ValidBlocker', 'ValidBlocked', 'ValidActivatingPlayer', 'TargetsValid', 'Phase', 'ValidPlayer',
    'IsPresent', 'PresentCompare', 'PresentZone', 'CheckSVar', 'SVarCompare', 'CounterType', 'ValidToken', 'AttackingPlayer', 'Number', 'ValidCards', 'ActivationLimit', 'NoResolvingCheck', 'Static', 'PlayerTurn', 'ActivatorThisTurnCast', 'OpponentTurn', 'ResolvedLimit', 'Activator', 'Produced', 'Attacker', 'ValidResult', 'ValidExplored', 'ValidCause', 'ValidSA', 'SearchOwnLibrary', 'ValidOriginalController', 'AttackedTarget', 'ValidAttackersAmount', 'HasXManaCost', 'LifeTotal', 'LifeAmount', 'Amount', 'Player', 'ValidObject', 'ValidMode', 'ValidDestination', 'ThisDoor', '__door']);
  const FG_MODES = new Set(['ChangesZone', 'Attacks', 'Blocks', 'AttackerBlocked', 'AttackerBlockedByCreature', 'AttackerUnblocked', 'DamageDone', 'SpellCast', 'Phase',
    'DamageDoneOnce', 'Discarded', 'Sacrificed', 'ChangesZoneAll', 'LifeLost', 'LifeGained', 'CounterAdded', 'CounterAddedOnce', 'Drawn', 'BecomesTarget', 'AttackersDeclared', 'TokenCreated',
    'LandPlayed', 'Cycled', 'Milled', 'MilledAll', 'DamageDealtOnce', 'DiscardedAll', 'TapsForMana', 'Taps', 'Untaps', 'Scry', 'Surveil', 'Explores', 'Proliferate',
    'LosesGame', 'TurnBegin', 'RolledDie', 'RolledDieOnce', 'Connive', 'Transformed', 'Mutates',
    'SacrificedOnce', 'MilledOnce', 'LifeLostAll', 'SpellCastOrCopy', 'SpellCopy', 'Countered', 'CounterRemoved', 'PayLife', 'BecomesCrewed', 'ChangesController', 'SearchedLibrary',
    'BecomeMonstrous', 'CommitCrime', 'AbilityCast', 'BecomesTargetOnce', 'AttackersDeclaredOneTarget', 'DamageAll', 'Exiled', 'DungeonCompleted', 'SpellAbilityCast', 'Foretell', 'Always', 'TurnFaceUp', 'ExcessDamage', 'ExcessDamageAll', 'DamagePreventedOnce', 'RingTemptsYou', 'TapAll', 'ManifestDread', 'ManaExpend', 'CounterPlayerAddedAll', 'AbilityTriggered', 'DayTimeChanges', 'ElementalBend', 'Exploited', 'UnlockDoor', 'FullyUnlock', 'AbilityResolves', 'Vote']);
  for (const x of ['ValidSpellAbility', 'List', 'Attacked', 'FirstCombat', 'Revolt', 'Threshold', 'Metalcraft', 'Hellbent', 'Delirium', 'DamageAmount']) FG_PARAMS.add(x);
  const FG_VPARAMS = ['ValidAttackers', 'ValidCard', 'ValidSource', 'ValidTarget', 'ValidBlocker', 'ValidBlocked', 'ValidActivatingPlayer', 'TargetsValid', 'ValidPlayer', 'IsPresent', 'ValidToken', 'ValidCards', 'AttackingPlayer', 'ValidOriginalController'];
  const FG_PHASE = { Upkeep: 'upkeep', Draw: 'draw', Main1: 'main1', BeginCombat: 'bcombat', EndCombat: 'ecombat', Main2: 'main2', 'End of Turn': 'end', 'End Of Turn': 'end' };
  const FG_ZONE = { battlefield: 'Battlefield', graveyard: 'Graveyard', exile: 'Exile', hand: 'Hand', library: 'Library', command: 'Command', stack: 'Stack' };
  const FG_COLOR = { White: 'W', Blue: 'U', Black: 'B', Red: 'R', Green: 'G' };
  const FG_TYPE = /^(Card|Permanent|Creature|Land|Artifact|Enchantment|Planeswalker|Instant|Sorcery|Battle|Legendary|Token|Equipment|Aura|Vehicle|[A-Z][a-z]+)$/;
  const FG_PROP = /^(Creature|Land|Artifact|Enchantment|Planeswalker|Instant|Sorcery|Legendary|Basic|Battle|Snow|Self|Other|StrictlyOther|YouCtrl|OppCtrl|YouOwn|OppOwn|wasCast|wasCastByYou|faceDown|faceUp|enchanted|equipped|CanEnchantEquippedBy|IsRemembered|token|nonToken|attacking|blocking|tapped|untapped|FullyUnlocked|IsSuspected|IsSolved|IsPrepared|inZoneBattlefield|IsCommander|HasCounters|ThisTurnEnteredFrom_Battlefield|ExiledWithSource|ChosenMode[A-Za-z]+|ThisTurnEntered|ThisTurnEnteredFrom_(?:Library|Graveyard|Hand|Exile|Stack)|milledThisTurn|hasKeyword[A-Z][A-Za-z]+|attackedThisTurn|ControlledBy TriggeredPlayer|ControlledBy TriggeredDefendingPlayer|YouDontCtrl|StrictlySelf|ChosenType|IsNotChosenType|NamedCard|greatestPower|EquippedBy|EnchantedBy|AttachedBy|Attached|cmcEven|cmcOdd|ManaCost\d+|AttachedTo [A-Z][\w.!]*|sharesNameWith|sharesCreatureTypeWith|CanEnchantEquippedBy|CanEnchantSource|(?:power|toughness|cmc)(?:GE|LE|EQ|GT|LT)X|doesNotShareNameWith .+|base(?:Power|Toughness)(?:GE|LE|EQ|GT|LT)\d+|Colorless|Multicolor|MultiColor|Historic|kicked|hasXCost|(non)?(White|Blue|Black|Red|Green)(Source)?|non[A-Z][a-z]+|with[A-Z][A-Za-z]+|(power|toughness|cmc)(GE|LE|EQ|GT|LT)\d+|counters_(GE|LE|EQ|GT|LT)\d+_[A-Z0-9]+|sharesNameWith .+|sharesCardTypeWith .+|nonChosenCard|ChosenCard|Plains|Island|Swamp|Mountain|Forest)$/;
  // propriété comprise : FG_PROP, type de créature (« Creature.Shaman »), négation (« !token »)
  const FG_ATYPES = new Set(['treasure', 'food', 'clue', 'blood', 'map', 'powerstone', 'gold', 'incubator', 'junk', 'equipment', 'vehicle', 'aura', 'saga', 'shrine', 'class', 'room', 'case']); // sous-types d'artefact / enchantement
  const fgPropOk = (x) => { x = x.replace(/^!/, ''); return FG_PROP.test(x) || (/^[A-Z][a-z]+$/.test(x) && (FG_CTYPES.has(x.toLowerCase()) || FG_ATYPES.has(x.toLowerCase()))); };
  const fgCmp = (v, op, n) => (op === 'GE' ? v >= n : op === 'LE' ? v <= n : op === 'GT' ? v > n : op === 'LT' ? v < n : op === 'NE' ? v !== n : v === n);
  const fgEsc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const fgNorm = (t) => String(t).replace(/^[A-Z][\w' -]{2,30} — /, '').replace(/\bNICKNAME\b/g, 'CARDNAME')
    .replace(/\bthis (creature|artifact|enchantment|land|permanent|spell|card|planeswalker|vehicle|aura|equipment|token)\b/gi, 'CARDNAME')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/ (him|her)( |$)/g, ' it$2').trim();
  function fgParams(line) { const p = {}; for (const part of line.split('|')) { const m = part.match(/^\s*([A-Za-z]+)\$\s?(.*?)\s*$/); if (m) p[m[1]] = m[2]; } return p; }
  // Un filtre « Creature.Other+YouCtrl,Artifact.YouCtrl » / « You » / « Player.Opponent » est-il compris ?
  function fgKnown(spec) {
    return String(spec).split(',').every((alt) => {
      const [ty, ...rest] = alt.trim().split('.');
      if (/^(You|Opponent|Player)$/.test(ty)) return rest.every((x) => /^(You|Opponent)$/.test(x));
      return FG_TYPE.test(ty) && rest.join('.').split('+').filter(Boolean).every(fgPropOk);
    });
  }
  // Un objet (carte ou {pid}) correspond-il au filtre, vu depuis la carte src ?
  function fgValid(s, src, spec, o) {
    return String(spec).split(',').some((alt) => {
      const [ty, ...rest] = alt.trim().split('.');
      // « Aura.AttachedTo Creature.EnchantedBy » : le filtre passé à AttachedTo garde ses propres
      // qualificatifs (sinon le découpage sur « . » casse la propriété en deux)
      const rawProps = rest.join('.').split('+').filter(Boolean); const props = [];
      for (let k = 0; k < rawProps.length; k++) {
        if (/^AttachedTo /.test(rawProps[k]) && k + 1 < rawProps.length) { props.push(rawProps[k] + '.' + rawProps[k + 1]); k++; }
        else props.push(rawProps[k]);
      }
      if (ty === 'Any') return o.pid ? !!s.players[o.pid] : !!o.card && /\b(Creature|Planeswalker|Battle)\b/.test(info(s.db, o.card).type);
      if (o.pid) {
        if (!/^(You|Opponent|Player)$/.test(ty)) return false;
        const you = o.pid === src.ctrl;
        return (ty !== 'You' || you) && (ty !== 'Opponent' || !you) && props.every((x) => (x === 'You' ? you : !you));
      }
      const c = o.card; if (!c) return false;
      const i = info(s.db, c);
      if (ty === 'Permanent' && /\b(Instant|Sorcery)\b/.test(i.type)) return false;
      if (ty === 'Token' && !c.token) return false;
      if (!/^(Card|Permanent|Token)$/.test(ty) && !new RegExp('\\b' + ty + '\\b').test(i.type) && !(kwOf(s, c).changeling && isCreature(s.db, c) && !/^(Creature|Land|Artifact|Enchantment|Planeswalker|Instant|Sorcery|Battle|Legendary|Equipment|Aura|Vehicle)$/.test(ty))) return false;
      return props.every((x0) => (x0.startsWith('!') ? !prop(x0.slice(1)) : prop(x0)));
      function prop(x) {
        let m;
        if (/^(Creature|Land|Artifact|Enchantment|Planeswalker|Instant|Sorcery|Legendary|Basic|Battle|Snow)$/.test(x)) return new RegExp('\\b' + x + '\\b').test(i.type);
        if (x === 'Self') return c.id === src.id || (!!src.selfId && c.id === src.selfId); // déclencheur différé : « Self » = la carte source
        if (x === 'Other' || x === 'StrictlyOther') return c.id !== src.id;
        if (x === 'YouCtrl') return c.ctrl === src.ctrl;
        if (x === 'faceDown' || x === 'faceUp') return !!c.faceDown === (x === 'faceDown');
        if (x === 'wasCast' || x === 'wasCastByYou') return (s.stack || []).some((it) => it.kind === 'spell' && !it.copy && it.cardId === c.id && (x === 'wasCast' || it.ctrl === src.ctrl));
        if (x === 'OppCtrl') return c.ctrl !== src.ctrl;
        if (x === 'YouOwn') return c.owner === src.ctrl;
        if (x === 'OppOwn') return c.owner !== src.ctrl;
        if (x === 'token') return !!c.token;
        if (x === 'nonToken') return !c.token;
        if (x === 'attacking') return !!(s.combat && s.combat.attackers[c.id]);
        if (x === 'blocking') return !!(s.combat && s.combat.blockers[c.id]);
        if (x === 'tapped') return !!c.tapped;
        if (x === 'untapped') return !c.tapped;
        if (x === 'FullyUnlocked') return !!(c.doors && c.doors[0] && c.doors[1]);
        if (x === 'IsSuspected') return !!c.suspected; if (x === 'IsSolved') return !!c.solved; if (x === 'IsPrepared') return !!c.prepared;
        // LKI : une carte qui vient de quitter le champ a ses marqueurs dans lastCounters (The Ozolith)
        if (x === 'HasCounters') return Object.values(c.counters || {}).some((v) => v > 0) || Object.values(c.lastCounters || {}).some((v) => v > 0);
        if (x === 'StrictlySelf') return c.id === src.id;
        if (x === 'greatestPower') { const mx = Math.max(...bfCards(s).filter((o) => isCreature(s.db, o)).map((o) => pt(s, o).p)); return isCreature(s.db, c) && pt(s, c).p >= mx; }
        if (x === 'ChosenType' || x === 'IsNotChosenType') { const T = src && s.cards[src.id] && s.cards[src.id].chosenType; const has = !!T && (new RegExp('\\b' + T + '\\b', 'i').test(i.type) || !!kwOf(s, c).changeling); return x === 'ChosenType' ? has : !has; }
        if (x === 'NamedCard') { const nm = src && s.cards[src.id] && s.cards[src.id].namedCard; return !!nm && info(s.db, c).name === nm; }
        if (x === 'inZoneBattlefield') return zoneOf(s, c.id) === 'battlefield';
        if (x === 'IsCommander') return !!c.isCmd;
        if (x === 'YouDontCtrl') return c.ctrl !== src.ctrl;
        if (x === 'attackedThisTurn') return !!s.turn && c.atkTurn === s.turn.n;
        if (x === 'ControlledBy TriggeredPlayer') return !!o.tp && c.ctrl === o.tp;
        if (x === 'ControlledBy TriggeredDefendingPlayer') return !!o.dp && c.ctrl === o.dp;
        if (x === 'ThisTurnEnteredFrom_Battlefield') return !!s.turn && c.gyFromBf === s.turn.n && zoneOf(s, c.id) === 'graveyard';
        if ((m = x.match(/^ChosenMode([A-Za-z]+)$/))) return c.chosenMode === m[1]; // Sièges : mode choisi en arrivant
        if (x === 'ExiledWithSource') return !!src && c.exBy === src.id && zoneOf(s, c.id) === 'exile'; // exilée par un effet de la source
        if (x === 'IsRemembered') return !!src && (src.fgMem || []).includes(c.id); // « Card.IsRemembered » (Malcolm, Improvisation)
        if (x === 'ThisTurnEntered') return !!s.turn && c.zT === s.turn.n;
        if ((m = x.match(/^ThisTurnEnteredFrom_(\w+)$/))) return !!s.turn && c.zT === s.turn.n && c.zFrom === m[1].toLowerCase();
        if (x === 'milledThisTurn') return !!s.turn && c.millT === s.turn.n && zoneOf(s, c.id) === 'graveyard';
        if ((m = x.match(/^hasKeyword([A-Z][A-Za-z]+)$/))) return !!kwOf(s, c)[m[1].toLowerCase()];
        if (/^(EquippedBy|EnchantedBy|AttachedBy)$/.test(x)) return src.attachedTo === c.id;
        if ((m = x.match(/^ManaCost(\d+)$/))) return String((s.db[c.key] || {}).cost || '') === '{' + m[1] + '}';
        if (x === 'cmcEven' || x === 'cmcOdd') return ((s.db[c.key] || {}).cmc || 0) % 2 === (x === 'cmcEven' ? 0 : 1);
        if (x === 'Attached') return !!src && c.attachedTo === src.id; // attaché(e) à la source
        if (x === 'CanEnchantEquippedBy') return /\bAura\b/.test(String(i.type || '')) || isType(s.db, c, 'Artifact');
        // « Creature.enchanted / .equipped » : la carte a au moins une aura / un équipement attaché.
        // On regarde aussi le cimetière : au moment du déclencheur de mort, les auras ont déjà bougé.
        if (x === 'enchanted' || x === 'equipped') {
          const t = x === 'enchanted' ? 'Enchantment' : 'Artifact';
          return [].concat(bfCards(s), ...s.order.map((q) => (s.players[q].zones.graveyard || []).map((id) => s.cards[id])))
            .filter(Boolean).some((a) => a.attachedTo === c.id && isType(s.db, a, t));
        }
        if ((m = x.match(/^AttachedTo (.+)$/))) { const h = c.attachedTo && s.cards[c.attachedTo]; return !!h && fgValid(s, src, m[1], { card: h }); }
        if (x === 'sharesNameWith') { const S = src && s.cards[src.id]; return !!S && info(s.db, S).name === i.name; }
        // « …+sharesNameWith Targeted / RememberedCard » (Echoing Return, Rat King)
        if ((m = x.match(/^sharesNameWith (.+)$/))) {
          const ref = m[1] === 'RememberedCard' ? (src && (src.fgMem || []).map((id) => s.cards[id])[0]) : (o.tg && o.tg.map((t) => t.id && s.cards[t.id]).filter(Boolean)[0]);
          return !!ref && St().cardName(s, ref) === St().cardName(s, c);
        }
        // « …+sharesCardTypeWith RememberedCard » (Braids, Arisen Nightmare)
        if ((m = x.match(/^sharesCardTypeWith (.+)$/))) {
          const ref = m[1] === 'RememberedCard' ? (src && (src.fgMem || []).map((id) => s.cards[id])[0]) : (src && s.cards[src.id]);
          if (!ref) return false;
          const ty = (y) => String(info(s.db, y).type).split('—')[0].split(/\s+/).filter((w) => /^(Artifact|Creature|Enchantment|Land|Planeswalker|Instant|Sorcery|Battle)$/.test(w));
          return ty(ref).some((w) => ty(c).includes(w));
        }
        // « Land.nonChosenCard » / « Creature.!ChosenCard » (Planetary Annihilation, Slaughter the Strong)
        if (x === 'nonChosenCard') { const ch = (src && src.chosenCards) || []; return !ch.includes(c.id); }
        if (x === 'ChosenCard') { const ch = (src && src.chosenCards) || []; return ch.includes(c.id); }
        // types de terrain de base lus comme propriété (« Card.Plains », Knight of the White Orchid)
        if (/^(Plains|Island|Swamp|Mountain|Forest)$/.test(x)) return new RegExp('\\b' + x + '\\b').test(i.type);
        if (x === 'sharesCreatureTypeWith') { const S = src && s.cards[src.id]; if (!S) return false; const sub = (y) => (String(info(s.db, y).type).split('—')[1] || '').trim().split(/\s+/).filter(Boolean); const a = sub(S); return sub(c).some((w) => a.includes(w)) || (!!kwOf(s, c).changeling && a.length > 0); }
        if ((m = x.match(/^base(Power|Toughness)(GE|LE|EQ|GT|LT)(\d+)$/))) return fgCmp(+(m[1] === 'Power' ? i.power : i.toughness) || 0, m[2], +m[3]);
        const cols = permColors(s, c);
        if (x === 'Colorless') return !cols.length;
        if (x === 'Multicolor' || x === 'MultiColor') return cols.length > 1;
        if (x === 'Historic') return /\b(Legendary|Artifact|Saga)\b/.test(i.type);
        if (x === 'kicked') return !!c.kicked;
        if (x === 'CanEnchantEquippedBy' || x === 'CanEnchantSource') { const S = src && (s.cards[src.id] || src); const T = x === 'CanEnchantSource' ? S : S && s.cards[S.attachedTo]; // Aura / Équipement qui pourrait y être attaché(e)
          if (!T || zoneOf(s, T.id) !== 'battlefield') return false; if (/\bEquipment\b/.test(i.type)) return isCreature(s.db, T);
          return /\bAura\b/.test(i.type) && /^Enchant (?:creature|permanent)\b/mi.test(i.text) && (isCreature(s.db, T) || /^Enchant permanent/mi.test(i.text)); }
        if ((m = x.match(/^doesNotShareNameWith (.+)$/))) return !bfCards(s).some((o2) => o2.id !== c.id && fgValid(s, src, m[1], { card: o2 }) && info(s.db, o2).name === i.name);
        if (x === 'hasXCost') return /\{X\}/.test((s.db[c.key] || {}).cost || '');
        if ((m = x.match(/^(non)?(White|Blue|Black|Red|Green)(?:Source)?$/))) return cols.includes(FG_COLOR[m[2]]) !== !!m[1];
        if ((m = x.match(/^non([A-Z][a-z]+)$/))) return !new RegExp('\\b' + m[1] + '\\b').test(i.type);
        if ((m = x.match(/^with([A-Z][A-Za-z]+)$/))) return !!kwOf(s, c)[m[1].replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()];
        if ((m = x.match(/^(power|toughness|cmc)(GE|LE|EQ|GT|LT)(\d+)$/))) {
          const v = m[1] === 'cmc' ? ((s.db[c.key] || {}).cmc || 0) : m[1] === 'power' ? pt(s, c).p : pt(s, c).t;
          return fgCmp(v, m[2], +m[3]);
        }
        if ((m = x.match(/^counters_(GE|LE|EQ|GT|LT)(\d+)_([A-Z0-9]+)$/))) return fgCmp((c.counters || {})[FG_CTR[m[3]] || m[3].toLowerCase()] || 0, m[1], +m[2]);
        if (FG_CTYPES.has(x.toLowerCase())) return new RegExp('\\b' + x + '\\b').test(i.type) || !!(kwOf(s, c).changeling && isCreature(s.db, c));
        if (FG_ATYPES.has(x.toLowerCase())) return new RegExp('\\b' + x + '\\b').test(i.type);
        return false;
      }
    });
  }
  // Déclencheurs d'une carte : ceux de parseTriggers (trig), sauf pour les lignes que le script Forge décrit entièrement (Forge l'emporte).
  // Déclencheur Forge entièrement compris (modes / paramètres / filtres connus)
  function fgTOk(sc, p) {
    const cmpOk = (v) => v == null || /^(GE|LE|EQ|GT|LT|NE)(\d+|[A-Za-z]\w*)$/.test(v) && (/\d$/.test(v) || fgAmountOk(sc, v.slice(2)));
    const ok = (p) => FG_MODES.has(p.Mode) && !Object.keys(p).some((k) => !FG_PARAMS.has(k))
      && !FG_VPARAMS.some((k) => p[k] != null && !fgKnown(p[k]))
      && !(p.Mode === 'Phase' && !String(p.Phase).split(',').every((x) => FG_PHASE[x.trim()]))
      && (p.CheckSVar == null || fgAmountOk(sc, p.CheckSVar)) && cmpOk(p.SVarCompare) && cmpOk(p.PresentCompare)
      && (p.PresentZone == null || /^(Battlefield|Graveyard|Hand|Exile)$/.test(p.PresentZone))
      && (p.CounterType == null || /^[A-Z0-9]+$/.test(p.CounterType)) && (p.Number == null || /^\d+$/.test(p.Number))
      && (p.ActivationLimit == null || p.ActivationLimit === '1') && (p.ResolvedLimit == null || p.ResolvedLimit === '1') && (p.Static !== 'True' || p.Mode === 'TapsForMana') && cmpOk(p.ActivatorThisTurnCast) && (p.Amount == null || (p.Mode === 'ManaExpend' && /^\d+$/.test(p.Amount))) && (p.Player == null || /^(You|Opponent|Player)$/.test(p.Player)) && (p.ValidObject == null || String(p.ValidObject).split(',').every((x) => x.trim() === 'Player' || fgKnown(x.trim().replace(/\+inRealZoneBattlefield/g, '')))) && (p.ValidMode == null || String(p.ValidMode).split(',').every((x) => FG_MODES.has(x.trim()))) && (p.ValidDestination == null || /^(Battlefield|Graveyard|Hand|Exile)$/.test(p.ValidDestination))
      && (p.Activator == null || fgKnown(p.Activator)) && (p.ValidExplored == null || fgKnown(p.ValidExplored)) && (p.Produced == null || /^[WUBRGC]( [WUBRGC])*$|^Any$/.test(p.Produced))
      && (p.ValidResult == null || /^(GE|LE|EQ|GT|LT|NE)?\d+$/.test(p.ValidResult))
      && (p.ValidCause == null || /^SpellAbility(\.(YouCtrl|OppCtrl))?$/.test(p.ValidCause)) && (p.ValidSA == null || (p.Mode === 'SpellAbilityCast' ? p.ValidSA.split(',').every((x) => /^(Activated|Instant|Sorcery|Creature|Artifact|Enchantment|Planeswalker|Spell)$/.test(x)) : /^(Spell|Activated|SpellAbility)(\.!ManaAbility)?$/.test(p.ValidSA)))
      && (p.SearchOwnLibrary == null || p.SearchOwnLibrary === 'True') && (p.AttackedTarget == null || fgKnown(p.AttackedTarget)) && (p.ValidAttackersAmount == null || /^(GE|LE|EQ|GT|LT|NE)\d+$/.test(p.ValidAttackersAmount))
      && (p.Attacked == null || fgKnown(p.Attacked)) && ['FirstCombat', 'Revolt', 'Threshold', 'Metalcraft', 'Hellbent', 'Delirium'].every((k) => p[k] == null || p[k] === 'True') && (p.DamageAmount == null || /^(GE|LE|EQ|GT|LT|NE)\d+$/.test(p.DamageAmount))
      && (p.HasXManaCost == null || p.HasXManaCost === 'True') && (p.LifeTotal == null || p.LifeTotal === 'You') && (p.LifeAmount == null || /^(GE|LE|EQ|GT|LT|NE)\d+$/.test(p.LifeAmount));
    return ok(p);
  }
  function forgeTriggers(d, name, text, trig) {
    if (!d || !d.forge) return trig;
    const sc = fgScript(d, name); const fts = sc.trig; const ok = (p) => fgTOk(sc, p);
    const words = (x) => new Set(fgNorm(x).split(' '));
    const sim =(a, b) => { const A = words(a), B = words(b); let n = 0; for (const w of A) if (B.has(w)) n++; return n / (A.size + B.size - n); };
    // « … Catch — At the beginning of combat … » : une capacité nommée peut être précédée d'une ellipse
    // (« ... » ou « . . . »), que le texte Oracle utilise alors que le script Forge écrit « . . . ».
    const stripName = (l) => String(l).replace(/^\s*(?:\.{3}|…|\.(?:\s*\.){2,})\s*/, '').replace(/^[A-Z][\w' -]{2,30} — /, '');
    const lines = lines2(text).map(stripName).filter((l) => /^((?:When|Whenever|At)\b[^,]*?),\s*([\s\S]+)$/i.test(l));
    const exact = (l) => { const cond = fgNorm(l.match(/^((?:When|Whenever|At)\b[^,]*?),/i)[1]); return fts.filter((p) => p.TriggerDescription && fgNorm(String(p.TriggerDescription).split(',')[0]) === cond); };
    const used = new Set(); for (const l of lines) exact(l).forEach((p) => used.add(p));
    const out = []; const replaced = new Set();
    for (const line of lines) {
      const m = line.match(/^((?:When|Whenever|At)\b[^,]*?),\s*([\s\S]+)$/i);
      let mine = exact(line);
      // Texte Oracle reformulé depuis (« an opponent controls enters » / « enters under an opponent's control ») : le plus proche, sans ambiguïté
      if (!mine.length) {
        const sc2 = fts.filter((p) => p.TriggerDescription && !used.has(p)).map((p) => [p, sim(line, p.TriggerDescription)]).sort((a, b) => b[1] - a[1]);
        // même description (« enters or attacks » = 2 déclencheurs Forge) : on les prend ensemble
        const same = sc2.filter(([p]) => sc2.length && p.TriggerDescription === sc2[0][0].TriggerDescription); const other = sc2.find(([p]) => p.TriggerDescription !== (sc2[0] || [{}])[0].TriggerDescription);
        if (sc2.length && sc2[0][1] >= 0.6 && (!other || other[1] < sc2[0][1] - 0.1)) { mine = same.map(([p]) => p); mine.forEach((p) => used.add(p)); }
      }
      // Effet Forge utilisable seulement si le déclencheur est compris (sinon condition cachée possible)
      if (mine.length && mine[0].Execute && ok(mine[0])) for (const t of trig) if (t.text === line) { t.fgx = mine[0].Execute; t.fgOpt = !!mine[0].OptionalDecider; t.fgDesc = mine[0].TriggerDescription; }
      if (!mine.length || !mine.every(ok)) continue; // Forge ne décrit pas (entièrement) cette ligne : on garde la lecture du texte
      replaced.add(line);
      for (const p of mine) out.push({ ev: 'F:' + (p.Mode === 'SpellCast' && p.TargetsValid ? 'SpellCastT' : p.Mode), fg: p, f: {}, cond: m[1], eff: m[2], text: line, fgx: p.Execute || null, fgOpt: !!p.OptionalDecider, fgDesc: p.TriggerDescription });
    }
    return trig.filter((t) => !replaced.has(t.text)).concat(out);
  }
  // Capacités activées : la ligne « A:AB$ … | SpellDescription$ … » qui correspond à l'effet (entrée « A#n »)
  function forgeActs(d, name, acts) {
    const sc = fgScript(d, name); if (!sc) return acts;
    for (const a of acts) {
      if (a.mana) continue;
      const e = fgNorm(a.effect);
      // la description commence parfois par le coût (« +1: … ») : on compare avec et sans
      const ds = (p) => [p.SpellDescription, String(p.SpellDescription).replace(/^[^:]*:\s*/, '')].map((x) => fgNorm(String(x).replace(/\([^)]*\)/g, '').replace(/\s*Activate (?:only|this ability only|no more)[^.]*\./gi, '')));
      let k = sc.abil.findIndex((p) => p.AB && p.SpellDescription && ds(p).some((x) => x === e));
      // description partielle (la suite est dans les sous-capacités) : début du texte, sans ambiguïté
      // texte reformulé (« you draw a card and lose 1 life » / « … and you lose 1 life ») : le plus proche, sans ambiguïté
      if (k < 0) { const W = (x) => new Set(x.split(' ')); const sim = (a, b) => { const A = W(a), Bs = W(b); let n = 0; for (const w of A) if (Bs.has(w)) n++; return n / (A.size + Bs.size - n); };
        const r = sc.abil.map((p, j) => [j, p.AB && !/^Mana/.test(p.AB) && p.SpellDescription ? Math.max(...ds(p).map((x) => sim(x, e))) : 0]).sort((a, b) => b[1] - a[1]);
        if (r.length && r[0][1] >= 0.75 && (r.length < 2 || r[1][1] < r[0][1] - 0.1) && !acts.some((o) => o !== a && o.fgx === 'A#' + r[0][0])) k = r[0][0]; }
      if (k < 0) { const ks = sc.abil.map((p, j) => (p.AB && !/^Mana$/.test(p.AB) && p.SpellDescription && ds(p).some((x) => x.length > 8 && e.startsWith(x)) ? j : -1)).filter((j) => j >= 0); if (ks.length === 1) k = ks[0]; }
      if (k >= 0) a.fgx = 'A#' + k;
    }
    return acts;
  }
  // Statiques Forge « S:Mode$ Continuous | Affected$ Creature.Elf+YouCtrl | AddPower$ 1 | AddToughness$ 1 | AddKeyword$ Flying » : pour les lignes
  // que parseStatics / parseKw / parseRuleMods ne comprennent pas. Pas de filtre sur la force (fx → pt → fx : boucle).
  const FG_SPARAMS = new Set(['Mode', 'Affected', 'AffectedZone', 'AddPower', 'AddToughness', 'AddKeyword', 'AddSVar', 'Description', 'EffectZone', 'IsPresent', 'PresentCompare', 'PresentZone', 'CheckSVar', 'SVarCompare', 'Condition', 'Goad']);
  // Remplacement Forge (R:) compris : { k: 'tok' | 'ctr' | 'dmg' | 'life' | 'etbTap', mult, plus } ou null
  const FG_RNAME = { DoubleToken: { mult: 2 }, DoubleCounters: { mult: 2 }, AddOneMoreCounters: { plus: 1 }, DmgTwice: { mult: 2 }, GainDouble: { mult: 2 } };
  function fgRepl(sc, p, eff) {
    const only = (ks) => Object.keys(p).every((k) => ['Event', 'ActiveZones', 'ReplaceWith', 'Description', 'AILogic', 'EffectOnly', 'ReplacementResult', ...ks].includes(k));
    // une règle portée par un effet (emblème) est active hors du champ de bataille (ActiveZones$ Command)
    if (p.ActiveZones && p.ActiveZones !== 'Battlefield' && !(eff && p.ActiveZones === 'Command')) return null;
    // « If an opponent would gain life, that player loses that much life instead » (Plague Drone)
    const b0 = sc.svar[p.ReplaceWith] ? fgParams(sc.svar[p.ReplaceWith]) : null;
    if (p.Event === 'GainLife' && only(['ValidPlayer']) && /^(You|Player|Opponent)$/.test(p.ValidPlayer || '') && b0 && b0.DB === 'LoseLife' && b0.Defined === 'ReplacedPlayer' && /^ReplaceCount\$LifeGained$/.test(String(sc.svar[b0.LifeAmount] || b0.LifeAmount))
      && Object.keys(b0).every((k) => ['DB', 'Defined', 'LifeAmount'].includes(k))) return { k: 'lifeLoss' };
    // « If you would lose the game, instead exile ~ and your life total becomes N » (The Golden Throne)
    if (p.Event === 'GameLoss' && only(['ValidPlayer']) && p.ValidPlayer === 'You' && b0 && b0.DB === 'ChangeZone' && b0.Origin === 'Battlefield' && b0.Destination === 'Exile' && b0.Defined === 'Self' && b0.SubAbility
      && Object.keys(b0).every((k) => ['DB', 'Origin', 'Destination', 'Defined', 'SubAbility'].includes(k))) {
      const b1 = sc.svar[b0.SubAbility] ? fgParams(sc.svar[b0.SubAbility]) : null;
      if (b1 && b1.DB === 'SetLife' && b1.Defined === 'You' && /^\d+$/.test(b1.LifeAmount || '') && Object.keys(b1).every((k) => ['DB', 'Defined', 'LifeAmount'].includes(k))) return { k: 'lossExile', life: +b1.LifeAmount };
    }
    // « Spells you cast with mana value 5 or greater … can't be countered » (Thryx : ValidCard non Self)
    if (p.Event === 'Counter' && p.Layer === 'CantHappen' && !p.ReplaceWith && only(['ValidCard', 'ValidSA', 'Layer', 'Secondary']) && p.ValidCard && p.ValidCard !== 'Card.Self' && fgKnown(p.ValidCard) && /^Spell$/.test(p.ValidSA || 'Spell')) return { k: 'nocounter' };
    // « As long as you're the monarch, damage doesn't cause you to lose life » (Archon of Coronation)
    if (p.Event === 'LifeReduced' && p.Layer === 'CantHappen' && p.IsDamage === 'True' && !p.ReplaceWith && only(['ValidPlayer', 'IsDamage', 'Monarch', 'Layer']) && /^(You|Player)$/.test(p.ValidPlayer || 'You') && /^(True)?$/.test(p.Monarch || '')) return { k: 'nodmgloss' };
    // « All damage that would be dealt to you … is dealt to ~ / enchanted creature / equipped creature instead » (Ancient Adamantoise, With Great Power, Pariah's Shield)
    if (p.Event === 'DamageDone' && /^(Self|Enchanted|Equipped)$/.test(p.DamageTarget || '') && only(['ValidTarget', 'DamageTarget', 'IsPresent', 'PresentDefined']) && p.ValidTarget && fgKnown(String(p.ValidTarget).split(',').filter((a) => !/^(You|Opponent|Player)$/.test(a.trim())).join(',') || 'Card')
      && (!p.IsPresent || (p.IsPresent === 'Card.equipping' && p.PresentDefined === 'Self')) && b0 && b0.DB === 'ReplaceEffect' && b0.VarName === 'Affected' && b0.VarValue === p.DamageTarget && Object.keys(b0).every((k) => ['DB', 'VarName', 'VarValue', 'VarType'].includes(k))) return { k: 'dmgRedir', to: p.DamageTarget };
    // « If damage would be dealt to ~, prevent it and remove that many / a +1/+1 counter(s) from it » (Protean Hydra, Unbreathing Horde)
    if (p.Event === 'DamageDone' && p.PreventionEffect === 'True' && only(['ValidTarget', 'PreventionEffect', 'AlwaysReplace']) && /^Card\.Self(\+counters_GE1_[A-Z0-9]+)?$/.test(p.ValidTarget || '') && b0 && b0.DB === 'RemoveCounter' && /^(Self|ReplacedTarget)$/.test(b0.Defined) && FG_CTR[b0.CounterType]
      && Object.keys(b0).every((k) => ['DB', 'Defined', 'CounterType', 'CounterNum'].includes(k))) {
      const cn = String(sc.svar[b0.CounterNum] || b0.CounterNum || '');
      if (/^\d+$/.test(cn) || cn === 'ReplaceCount$DamageAmount') return { k: 'dmgCtr', ctr: FG_CTR[b0.CounterType], num: /^\d+$/.test(cn) ? +cn : null };
    }
    if (fgEtbTapOk(sc, p)) return { k: 'etbSelf' }; // « enters tapped [unless …] » : lu à l'arrivée (fgEtbTap)
    { const b = sc.svar[p.ReplaceWith] ? fgParams(sc.svar[p.ReplaceWith]) : null; // « Lands you control enter untapped » (The Wandering Minstrel)
      if (p.Event === 'Moved' && p.Destination === 'Battlefield' && p.ValidCard && !/\bSelf\b/.test(p.ValidCard) && fgKnown(p.ValidCard) && Object.keys(p).every((k) => ['Event', 'ValidCard', 'Destination', 'ReplacementResult', 'ReplaceWith', 'ActiveZones', 'Description'].includes(k))
        && b && b.DB === 'Untap' && b.ETB === 'True' && b.Defined === 'ReplacedCard' && Object.keys(b).every((k) => ['DB', 'ETB', 'Defined', 'StackDescription'].includes(k))) return { k: 'etbUntap' }; }
    const body = sc.svar[p.ReplaceWith] ? fgParams(sc.svar[p.ReplaceWith]) : null;
    const val = (v) => { const x = String(sc.svar[v] || v || ''); let m; if ((m = x.match(/^ReplaceCount\$\w+\/(Twice|Thrice|HalfDown|HalfUp|Plus\.(\d+)|Times\.(\d+))$/))) return /^Half/.test(m[1]) ? { keep: m[1] === 'HalfDown' ? 'down' : 'up' } : m[1] === 'Twice' ? { mult: 2 } : m[1] === 'Thrice' ? { mult: 3 } : m[3] ? { mult: +m[3] } : { plus: +m[2] }; return null; };
    const okSpec = (v) => v == null || fgKnown(String(v).split(',').filter((a) => !/^(Emblem|Player)\b/.test(a.trim())).join(',') || 'Card');
    let r = null;
    // « Prevent all damage that would be dealt to … » / « that player gains no life instead » (Prevent$ True, sans ReplaceWith)
    if (p.Prevent === 'True' && !p.ReplaceWith) {
      if (p.Event === 'DamageDone' && only(['ValidSource', 'ValidTarget', 'IsCombat', 'Prevent']) && okSpec(p.ValidSource) && okSpec(p.ValidTarget) && /^(True|False)?$/.test(p.IsCombat || '')) return { k: 'dmg', prevent: true };
      if (p.Event === 'GainLife' && only(['ValidPlayer', 'Prevent']) && /^(You|Player|Opponent)?$/.test(p.ValidPlayer || '')) return { k: 'life', prevent: true };
      return null;
    }
    // « You don't lose the game for having 0 or less life » / « You can't win the game and your opponents can't lose the game » (Phyrexian Unlife, Abyssal Persecutor)
    if (/^Game(Loss|Win)$/.test(p.Event) && p.Layer === 'CantHappen' && only(['ValidPlayer', 'ValidLoseReason', 'Layer', 'Secondary']) && /^(You|Opponent|Player)$/.test(p.ValidPlayer || '')
      && /^(LifeReachedZero)?$/.test(p.ValidLoseReason || '')) return { k: p.Event === 'GameLoss' ? 'loss' : 'win', life: p.ValidLoseReason === 'LifeReachedZero' };
    // « Your opponents can't take extra turns » (Trouble in Pairs : BeginTurn ExtraTurn Skip)
    if (p.Event === 'BeginTurn' && p.Skip === 'True' && p.ExtraTurn === 'True' && only(['ValidPlayer', 'ExtraTurn', 'Skip']) && /^(You|Opponent|Player)$/.test(p.ValidPlayer || '')) return { k: 'xturn' };
    // Kruphix / Horizon Stone : le mana non dépensé devient incolore (ou d'une couleur) au lieu de disparaître
    if (p.Event === 'LoseMana' && only(['ValidPlayer']) && /^(You|Player)$/.test(p.ValidPlayer || '') && body && body.DB === 'ReplaceMana' && /^(C|White|Blue|Black|Red|Green)$/.test(body.ReplaceType || '') && Object.keys(body).every((k) => ['DB', 'ReplaceType'].includes(k)))
      return { k: 'losemana', to: { C: 'C', White: 'W', Blue: 'U', Black: 'B', Red: 'R', Green: 'G' }[body.ReplaceType] };
    // « Skip your draw step » (Necropotence, Solitary Confinement)
    if (p.Event === 'BeginPhase' && p.Phase === 'Draw' && p.Skip === 'True' && only(['ValidPlayer', 'Phase', 'Skip']) && /^(You|Opponent|Player)$/.test(p.ValidPlayer || '')) return { k: 'skipph' };
    // « If you would roll a die, roll an additional die and ignore the lowest » (Barbarian Class)
    if (p.Event === 'RollDice' && only(['ValidPlayer']) && p.ValidPlayer === 'You' && body && body.DB === 'ReplaceEffect' && body.VarName === 'Number' && /Plus\.1$/.test(body.VarValue || '') && body.SubAbility === 'IgnoreLowest') return { k: 'roll' };
    // « If you would copy a spell, copy it an additional time » (Twinning Staff)
    if (p.Event === 'CopySpell' && only(['ValidPlayer', 'ValidSpell']) && p.ValidPlayer === 'You' && /^(Spell)?$/.test(p.ValidSpell || '') && body && body.DB === 'ReplaceEffect' && (/Plus\.1$/.test(body.VarValue || '') || /Plus\.1$/.test(sc.svar[body.VarValue] || '')) && !body.SubAbility) return { k: 'copy' };
    // « If an opponent would mill one or more cards, they mill twice that many / that many plus four » (Bruvac, The Water Crystal)
    if (p.Event === 'Mill' && only(['ValidPlayer']) && /^(Player\.Opponent|Opponent|Player|You)$/.test(p.ValidPlayer || '') && body && body.DB === 'ReplaceEffect' && body.VarName === 'Number' && !body.SubAbility && val(body.VarValue)) return Object.assign({ k: 'mill' }, val(body.VarValue));
    // « If an opponent would lose life during your turn, they lose twice that much » (Bloodletter of Aclazotz)
    if (p.Event === 'LifeReduced' && only(['ValidPlayer', 'PlayerTurn']) && p.PlayerTurn === 'True' && /^(Opponent|Player)$/.test(p.ValidPlayer || '') && body && body.DB === 'ReplaceEffect' && body.VarName === 'Amount' && /\/Twice$/.test(body.VarValue || '')) return { k: 'lifered' };
    // « If you would proliferate, proliferate twice instead » (Tekuthal)
    if (p.Event === 'Proliferate' && only(['ValidPlayer']) && p.ValidPlayer === 'You' && body && body.DB === 'ReplaceEffect' && body.VarName === 'Num' && /\/Twice$/.test(body.VarValue || '') && !body.SubAbility) return { k: 'prolif' };
    // « Stun counters can't be removed from permanents your opponents control » (Fear of Sleep Paralysis)
    if (p.Event === 'RemoveCounter' && p.Layer === 'CantHappen' && !p.ReplaceWith && only(['ValidCard', 'ValidCounterType', 'Layer']) && okSpec(p.ValidCard) && /^[A-Z0-9]+$/.test(p.ValidCounterType || '')) return { k: 'rmctr' };
    // « If you tap a permanent for mana, it produces twice / three times as much » (Mana Reflection, Nyxbloom Ancient)
    if (p.Event === 'ProduceMana' && only(['ValidActivator', 'ValidCard']) && p.ValidActivator === 'You' && okSpec(p.ValidCard) && body && body.DB === 'ReplaceMana' && /^\d+$/.test(body.ReplaceAmount || '') && Object.keys(body).every((k) => ['DB', 'ReplaceAmount'].includes(k))) return { k: 'prodmana', n: +body.ReplaceAmount };
    // « If a creature you control would explore, instead it explores, then it explores again » (Topography Tracker)
    if (p.Event === 'Explore' && only(['ValidExplorer']) && okSpec(p.ValidExplorer) && body && body.DB === 'Explore' && body.Defined === 'ReplacedCard' && /^\d+$/.test(body.Num || '') && Object.keys(body).every((k) => ['DB', 'Defined', 'Num'].includes(k))) return { k: 'explore', n: +body.Num };
    // « As ~ is turned face up, put five +1/+1 counters on it » (Hooded Hydra)
    if (p.Event === 'TurnFaceUp' && only(['ValidCard']) && p.ValidCard === 'Card.Self' && body && body.DB === 'PutCounter' && body.Defined === 'Self' && /^\d+$/.test(body.CounterNum || '') && FG_CTR[body.CounterType] && Object.keys(body).every((k) => ['DB', 'Defined', 'CounterNum', 'CounterType'].includes(k))) return { k: 'faceup', n: +body.CounterNum, ctr: FG_CTR[body.CounterType] };
    // « This spell can't be countered » / « Creature spells you control can't be countered » (Layer CantHappen)
    if (p.Event === 'Counter' && p.Layer === 'CantHappen' && !p.ReplaceWith && only(['ValidCard', 'ValidSA', 'Layer']) && (p.ValidCard == null || p.ValidCard === 'Card.Self')
      && String(p.ValidSA || 'Spell').split(',').every((x) => /^(Spell|Activated|Triggered)$/.test(x.trim()) || (/^Spell\./.test(x.trim()) && fgKnown(fgSaSpec(x))))) return { k: 'nocounter' };
    // « If a player would draw a card, … instead » (Uba Mask, Asmodeus, Underrealm Lich, Eruth) : la chaîne Forge est exécutée à la place de la pioche
    if (p.Event === 'Draw' && only(['ValidPlayer']) && /^(You|Player|Opponent)$/.test(p.ValidPlayer || '') && body && !body.ValidTgts && body.DB !== 'Draw' && fgChainOk(sc, p.ReplaceWith)) return { k: 'drawRep', ref: p.ReplaceWith };
    // « If you would draw a card except the first one you draw in each of your draw steps, draw two cards instead » (Alhammarret's Archive)
    if (p.Event === 'Draw' && only(['ValidPlayer', 'NotFirstCardInDrawStep']) && p.ValidPlayer === 'You' && body && body.DB === 'Draw' && body.Defined === 'You' && body.NumCards === '2' && !body.SubAbility) return { k: 'draw', more: 1, nf: p.NotFirstCardInDrawStep === 'True' };
    // « If you would draw a card while your library has no cards in it, you win the game instead » (Laboratory Maniac)
    if (p.Event === 'Draw' && only(['ValidPlayer', 'IsPresent', 'PresentZone', 'PresentCompare']) && p.ValidPlayer === 'You' && p.IsPresent === 'Card.YouOwn' && p.PresentZone === 'Library' && p.PresentCompare === 'EQ0' && body && body.DB === 'WinsGame' && body.Defined === 'You' && !body.SubAbility) return { k: 'draw', win: true };
    // « If a creature you control would connive, instead you draw a card and then that creature connives » (Leader, Super-Genius)
    if (p.Event === 'Connive' && only(['ValidCard']) && okSpec(p.ValidCard) && body && body.DB === 'Draw' && !body.NumCards && !body.Defined && body.SubAbility && /^DB\$\s*Connive\b/.test(sc.svar[body.SubAbility] || '')) return { k: 'connive' };
    // « This artifact doesn't untap during your untap step » (Mana Vault, Meekstone…)
    if (p.Event === 'Untap' && p.Layer === 'CantHappen' && only(['ValidCard', 'ValidStepTurnToController', 'Layer', 'Secondary']) && p.ValidStepTurnToController === 'You' && okSpec(p.ValidCard)) return { k: 'untap' };
    // « If a card/creature … would be put into a graveyard …, exile it instead » (Dauthi Voidwalker, Liesa)
    if (p.Event === 'Moved' && p.Destination === 'Graveyard' && only(['ValidCard', 'ValidLKI', 'Origin', 'Destination', 'ActiveZones']) && /^(Battlefield)?$/.test(p.Origin || '') && okSpec(p.ValidCard) && okSpec(p.ValidLKI)
      && body && body.DB === 'ChangeZone' && /^(Exile|Library)$/.test(body.Destination) && body.Defined === 'ReplacedCard' && Object.keys(body).every((k) => ['DB', 'Hidden', 'Origin', 'Destination', 'Defined', 'WithCountersType', 'Reveal', 'Shuffle', 'SubAbility'].includes(k))
      && /^[A-Z0-9]*$/.test(body.WithCountersType || '') && (!body.SubAbility || fgChainOk(sc, body.SubAbility)))
      return { k: 'gy', zone: body.Destination === 'Library' ? 'library' : 'exile', shuffle: body.Shuffle === 'True', sub: body.SubAbility || null, ctr: body.WithCountersType ? FG_CTR[body.WithCountersType] || body.WithCountersType.toLowerCase() : null };
    // « If you would create a Clue, Food, or Treasure token, instead create one of each » (Academy Manufactor)
    if (p.Event === 'CreateToken' && only(['ValidToken', 'ValidPlayer']) && /^(You)?$/.test(p.ValidPlayer || '') && okSpec(p.ValidToken) && body && body.DB === 'ReplaceToken' && body.Type === 'ReplaceToken' && body.TokenScript
      && Object.keys(body).every((k) => ['DB', 'Type', 'TokenScript', 'SpellDescription'].includes(k))) {
      const each = String(body.TokenScript).split(',').map((x) => (x.trim().match(/^c_a_(\w+?)_/) || [])[1]);
      if (each.every((x) => x && NAMED_TOKENS[x])) return { k: 'tok', each, you: p.ValidPlayer === 'You' };
      if (String(body.TokenScript).includes(",")) return null;
    }
    // « those tokens plus that many 1/1 Squirrels » / « plus an additional Thopter » (AddToken) ; « create a 4/4 Angel instead » (ReplaceToken)
    if (p.Event === 'CreateToken' && only(['ValidToken', 'ValidPlayer']) && /^(You)?$/.test(p.ValidPlayer || '') && okSpec(p.ValidToken) && body && body.DB === 'ReplaceToken' && /^(AddToken|ReplaceToken)$/.test(body.Type) && body.TokenScript && fgToken(body.TokenScript)
      && Object.keys(body).every((k) => ['DB', 'Type', 'TokenScript', 'Amount', 'ValidCard', 'SpellDescription'].includes(k)) && (!body.ValidCard || fgKnown(body.ValidCard)) && /^(\d+)?$/.test(body.Amount || '') && !(body.Type === 'ReplaceToken' && body.Amount))
      return body.Type === 'AddToken' ? { k: 'tokAdd', tok: body.TokenScript, amt: body.Amount ? +body.Amount : null } : { k: 'tokRep', tok: body.TokenScript };
    if (p.Event === 'CreateToken' && only(['ValidToken']) && okSpec(p.ValidToken)) r = body ? (body.DB === 'ReplaceToken' && body.Type === 'Amount' && (!body.Amount || val(body.Amount)) ? (body.Amount ? val(body.Amount) : { mult: 2 }) : null) : FG_RNAME[p.ReplaceWith];
    else if (p.Event === 'AddCounter' && only(['ValidCard', 'ValidObject', 'ValidCounterType', 'ValidSource', 'ValidPlayer']) && okSpec(p.ValidCard) && okSpec(p.ValidObject) && /^(You|Opponent)?$/.test(p.ValidSource || '') && /^(You|Opponent|Player)?$/.test(p.ValidPlayer || '') && /^[A-Z0-9]*$/.test(p.ValidCounterType || ''))
      r = body ? (body.DB === 'ReplaceCounter' && (!body.ValidSource || body.ValidSource === p.ValidSource) && Object.keys(body).every((k) => ['DB', 'ValidCounterType', 'ValidSource', 'ChooseCounter', 'Amount', 'SpellDescription', 'Description', 'StackDescription'].includes(k)) ? val(body.Amount) : null) : FG_RNAME[p.ReplaceWith];
    // Prévention partielle : « prevent half that damage, rounded up » (Gisela), « all but 1 of that damage » (Temple Altisaur), « prevent 1 of that damage »
    if (p.Event === 'DamageDone' && only(['ValidSource', 'ValidTarget', 'IsCombat', 'PreventionEffect']) && okSpec(p.ValidSource) && okSpec(p.ValidTarget) && /^(True|False)?$/.test(p.IsCombat || '')
      && body && body.DB === 'ReplaceDamage' && Object.keys(body).every((k) => ['DB', 'Amount'].includes(k))) {
      const a = String(sc.svar[body.Amount] || body.Amount || ''); let m;
      if (/^\d+$/.test(a)) return { k: 'dmg', minus: +a };
      if ((m = a.match(/^ReplaceCount\$DamageAmount\/(HalfUp|HalfDown|Minus\.(\d+))$/))) return { k: 'dmg', keep: m[1] === 'HalfUp' ? 'down' : m[1] === 'HalfDown' ? 'up' : null, cap: m[2] ? +m[2] : null };
      return null;
    }
    else if (p.Event === 'DamageDone' && only(['ValidSource', 'ValidTarget', 'IsCombat']) && okSpec(p.ValidSource) && okSpec(p.ValidTarget) && /^(True|False)?$/.test(p.IsCombat || ''))
      r = body ? (body.DB === 'ReplaceEffect' && body.VarName === 'DamageAmount' && !body.SubAbility ? val(body.VarValue) : null) : FG_RNAME[p.ReplaceWith];
    else if (p.Event === 'GainLife' && only(['ValidPlayer']) && /^(You|Player|Opponent)?$/.test(p.ValidPlayer || ''))
      r = body ? (body.DB === 'ReplaceEffect' && body.VarName === 'LifeGained' && !body.SubAbility ? val(body.VarValue) : null) : FG_RNAME[p.ReplaceWith];
    else if (p.Event === 'Moved' && p.Destination === 'Battlefield' && only(['ValidCard', 'Destination']) && p.ValidCard && okSpec(p.ValidCard) && !/\bSelf\b/.test(p.ValidCard) && body && body.DB === 'Tap' && body.ETB === 'True'
      && Object.keys(body).every((k) => ['DB', 'ETB', 'Defined', 'SpellDescription'].includes(k)) && (!body.Defined || body.Defined === 'ReplacedCard')) r = {};
    if (!r) return null;
    return Object.assign({ k: { CreateToken: 'tok', AddCounter: 'ctr', DamageDone: 'dmg', GainLife: 'life', Moved: 'etbTap' }[p.Event] }, r);
  }
  // Remplacements actifs pour un événement (permanents en jeu)
  // ne peut pas être contrecarré (Forge R:Event$ Counter | Layer$ CantHappen) : script du sort lui-même ou permanents
  function fgNoCtr(s, tc) {
    const sc = fgScript(s.db[tc.copyOf || tc.key], info(s.db, tc).name);
    if (sc && (sc.repl || []).some((q) => q.Event === 'Counter' && q.Layer === 'CantHappen' && q.ValidCard === 'Card.Self' && fgRepl(sc, q))) return true;
    if (fgRepls(s, 'nocounter').some(([o, q]) => q.ValidCard && q.ValidCard !== 'Card.Self' && fgValid(s, o, q.ValidCard, { card: tc }))) return true;
    return fgRepls(s, 'nocounter').some(([o, q]) => !q.ValidCard && String(q.ValidSA || 'Spell').split(',').some((x) => { x = x.trim(); return x === 'Spell' || (/^Spell\./.test(x) && fgValid(s, o, fgSaSpec(x), { card: tc })); }));
  }
  // « Spell.YouCtrl » / « Spell.Creature+YouCtrl » → filtre de carte
  function fgSaSpec(x) { const r = String(x).trim().slice(6); const a = r.replace('+', '.'); return fgKnown(a) ? a : 'Card.' + r; }
  function fgRepls(s, k) { const out = []; if (!s.players || !s.order) return out;
    // règles de remplacement portées par un emblème (DB$ Effect | ReplacementEffects$ …)
    for (const id of (s.fgEmb || [])) { const e = s.cards[id]; if (!e) continue; for (const r of (e.fgRepl || [])) if (r.rp && r.rp.k === k) out.push([e, r.fg, r.rp]); }
    for (const o of bfCards(s)) for (const st of info(s.db, o).statics) if (st.scope === 'fgrep' && st.rp.k === k) out.push([o, st.fg, st.rp]); return out; }
  const fgApplyN = (n, list) => { if (list.some(([, , r]) => r.prevent)) return 0; for (const [, , r] of list) if (r.plus) n += r.plus; for (const [, , r] of list) if (r.mult) n *= r.mult;
    for (const [, , r] of list) { if (r.minus) n = Math.max(0, n - r.minus); if (r.keep) n = r.keep === 'down' ? Math.floor(n / 2) : Math.ceil(n / 2); if (r.cap != null) n = Math.min(n, r.cap); } return n; }; // préventions partielles après les augmentations
  const FG_WARD = /^Ward:(?:(\d+)|PayLife<(\d+)>)$/;
  const FG_PREFER = new Set(['CantAttackUnless', 'CanAttackDefender', 'CombatDamageToughness', 'MustBlock', 'MustAttack']); // statiques Forge préférées à la lecture Oracle de la même ligne
  const FG_COL = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
  function fgKwKey(k) { k = String(k).trim(); let m; if (KW.includes(k.toLowerCase())) return k.toLowerCase();
    if (/^Protection from everything$/i.test(k)) return 'pro:all';
    if ((m = k.match(/^Protection(?::| from )(White|Blue|Black|Red|Green)$/i))) return 'pro:' + FG_COL[m[1].toLowerCase()];
    if ((m = k.match(/^Landwalk:(Plains|Island|Swamp|Mountain|Forest|Desert)$/i))) return 'walk:' + m[1].toLowerCase();
    if ((m = k.match(/^Protection:([A-Z][a-z]+)(?::[a-z ]+)?$/)) && proType(m[1])) return 'pro:' + proType(m[1]); // Protection:Assassin, Protection:Instant:instants
    return null; }
  // Mot-clé déclencheur accordé (« have afflict 3 », « have poisonous 1 ») : ligne de mot-clé relue par kwRules / parseTriggers
  function fgKwTrig(k) { const m = String(k).trim().match(/^(Afflict|Poisonous|Annihilator|Bushido|Afterlife|Mobilize|Firebending):(\d+)$/); const l = m ? m[1] + ' ' + m[2] : /^Battle cry$/i.test(String(k).trim()) ? 'Battle cry' : null;
    return l && parseTriggers(l).length ? l : null; }
  function forgeStatics(d, name, text) {
    const out = { statics: [], lines: [], rmods: [], drop: [] }; const sc = d && d.forge ? fgScript(d, name) : null; if (!sc || (!sc.stat.length && !sc.repl.length)) return out;
    const safe = (spec) => spec == null || (fgKnown(String(spec).replace(/^Card\.Self$/, 'Card')) && !/(power|toughness|cmc)(GE|LE|EQ|GT|LT)|Power|Toughness/.test(spec));
    const amtOk = (v) => v == null || /^[+-]?\d+$/.test(v) || (fgAmountOk(sc, v) && !/^(Targeted|Triggered)/.test(String(sc.svar[String(v).replace(/^[+-]/, '')] || ''))); // récursion fx → pt bloquée par FX_IN
    const ok = (p) => p.Mode === 'Continuous' && p.Affected && Object.keys(p).every((k) => FG_SPARAMS.has(k)) && safe(p.Affected) && safe(p.IsPresent)
      && (p.EffectZone == null || p.EffectZone === 'Battlefield') && (p.AddPower || p.AddToughness || p.AddKeyword || p.Goad === 'True') && amtOk(p.AddPower) && amtOk(p.AddToughness) && /^(True)?$/.test(p.Goad || '')
      && (p.AddKeyword == null || String(p.AddKeyword).split(' & ').every((k) => fgKwKey(k) || FG_WARD.test(k.trim()) || fgKwTrig(k) || /^Ward:X$/i.test(k.trim()) || /^Protection:ChosenType$/i.test(k.trim()) || /^Ripple:\d+$/i.test(k.trim())))
      && /^(PlayerTurn|NotPlayerTurn|EnduringStory|Blessing|Threshold|Delirium|Hellbent|Metalcraft|MaxSpeed)?$/.test(p.Condition || '') && (p.CheckSVar == null || amtOk(p.CheckSVar))
      && (p.SVarCompare == null || (/^(GE|LE|EQ|GT|LT|NE)(\d+|[A-Za-z]\w*)$/.test(p.SVarCompare) && (/\d$/.test(p.SVarCompare) || amtOk(p.SVarCompare.slice(2))))) && (p.PresentCompare == null || /^(GE|LE|EQ|GT|LT|NE)\d+$/.test(p.PresentCompare));
    const strip = (x) => fgNorm(String(x).replace(/\([^)]*\)/g, '').replace(/\bthat opponent\b/gi, 'that player')); // War's Toll : Description « that player », Oracle « that opponent »
    for (const p of sc.stat) if (p.AffectedDefined === 'Self' && !p.Affected) { p.Affected = 'Card.Self'; delete p.AffectedDefined; }
    sc.stat.forEach((p, k) => { if (!p.Description && k && (sc.stat[k - 1].Description || sc.stat[k - 1].__desc)) Object.defineProperty(p, '__desc', { value: sc.stat[k - 1].Description || sc.stat[k - 1].__desc, enumerable: false }); }); // statique sans texte : même ligne que la précédente (Khârn)
    const oset = new Set(lines2(text).map(strip)); const fz = [];
    for (const l of lines2(text).flatMap((x) => (/^As CARDNAME enters(?: the battlefield)?, choose [A-Z]\w* or [A-Z]\w*\.\n•/.test(x) ? x.split('\n') : [x]))) { // Sièges : une ligne par mode
      if (!l.trim() || /^(When|Whenever|At)\b/i.test(l) || /^[^:"]{1,90}:/.test(l)) continue;
      const orc = parseStatics(l).length || Object.keys(parseKw(l)).length || parseRuleMods(l).length;
      if (orc && !sc.stat.some((p) => (p.Description || p.__desc) && FG_PREFER.has(p.Mode) && strip(p.Description || p.__desc) === strip(l))) continue;
      let mine = sc.stat.filter((p) => p.Description && strip(p.Description) === strip(l)); const mineD = sc.stat.filter((p) => !p.Description && p.__desc && strip(p.__desc) === strip(l));
      // Texte Oracle reformulé depuis le script (« If a triggered ability of … » / « If an ability of … ») : la description la plus proche, sans ambiguïté
      if (!mine.length && !mineD.length && !(sc.repl || []).some((p) => p.Description && strip(p.Description) === strip(l))) {
        const W = (x) => new Set(strip(x).split(' ')); const sim = (a, b) => { const A = W(a), B = W(b); let n = 0; for (const w of A) if (B.has(w)) n++; return n / (A.size + B.size - n); };
        const r = sc.stat.filter((p) => p.Description && !oset.has(strip(p.Description))).map((p) => [p, sim(p.Description, l)]).sort((a, b) => b[1] - a[1]);
        const oth = r.find(([p]) => p.Description !== (r[0] || [{}])[0].Description);
        if (r.length && r[0][1] >= 0.7 && (!oth || oth[1] < r[0][1] - 0.1)) { mine = r.filter(([p]) => p.Description === r[0][0].Description).map(([p]) => p); fz.push([mine[0].Description, l]); }
      }
      const rmine = (sc.repl || []).filter((p) => p.Description && strip(p.Description) === strip(l));
      if (rmine.length && !mine.length && rmine.every((p) => fgRepl(sc, p))) { out.lines.push(l); for (const p of rmine) out.statics.push({ scope: 'fgrep', fg: Object.fromEntries(Object.entries(p).map(([a, v]) => [a, /^Valid/.test(a) ? String(v).split(',').filter((x) => !/^Emblem\b/.test(x.trim())).join(',') : v])), sc, rp: fgRepl(sc, p), p: 0, t: 0, kw: [] }); continue; }
      if (mine.length && mine.every((p) => (p.Mode === 'OptionalCost' && /^(Blight<\d+>|Waterbend<\d+>|RevealOrChoose<1\/\w+>|PayLife<2>)$/.test(p.Cost || '')) || (p.Mode === 'OptionalAttackCost' && /^Exert<1\/CARDNAME>$/.test(p.Cost || '')))) { out.lines.push(l); continue; } // lus depuis l'Oracle (optCosts, épuisement)
      // « Creature spells you cast cost {1} less » / « Spells your opponents cast cost {1} more » (ReduceCost / RaiseCost)
      const costC = (p) => (!p.CheckSVar || fgAmountOk(sc, p.CheckSVar)) && [p.SVarCompare, p.PresentCompare].every((v) => v == null || /^(GE|LE|EQ|GT|LT|NE)\d+$/.test(v)) && safe(p.IsPresent) && /^(PlayerTurn|NotPlayerTurn|EnduringStory|Blessing|Threshold|Delirium|Hellbent|Metalcraft|MaxSpeed)?$/.test(p.Condition || '') && /^(True)?$/.test(p.OnlyFirstSpell || '');
      const cost = (p) => /^(ReduceCost|RaiseCost)$/.test(p.Mode) && Object.keys(p).every((k) => ['Mode', 'ValidCard', 'Type', 'Activator', 'Amount', 'Description', 'EffectZone', 'IsPresent', 'PresentCompare', 'CheckSVar', 'SVarCompare', 'Condition', 'OnlyFirstSpell'].includes(k))
        && costC(p) && (/^\d+$/.test(p.Amount || '1') || amtOk(p.Amount)) && p.ValidCard !== 'Card.Self' && (p.Type == null || p.Type === 'Spell') && /^(You|Opponent|Player)$/.test(p.Activator || 'Player') && safe(p.ValidCard || 'Card') && (p.EffectZone == null || p.EffectZone === 'Battlefield');
      // « This spell costs {X} less to cast, where X is … » (Ghalta, The Great Henge) : montant variable, calculé au lancement
      const selfX = (p) => p.Mode === 'ReduceCost' && p.ValidCard === 'Card.Self' && (p.Type == null || p.Type === 'Spell') && /^(All|Hand|Stack)?$/.test(p.EffectZone || '')
        && Object.keys(p).every((k) => ['Mode', 'ValidCard', 'Type', 'Amount', 'Description', 'EffectZone', 'IsPresent', 'PresentCompare', 'CheckSVar', 'SVarCompare', 'Condition'].includes(k)) && costC(p) && fgAmountOk(sc, p.Amount || '1');
      if (mine.length && mine.every(selfX)) { out.lines.push(l); for (const p of mine) out.rmods.push({ k: 'fgSelfReduce', amt: p.Amount || '1', sc, fp: p }); continue; }
      if (mine.length && mine.every(cost)) {
        out.lines.push(l);
        for (const p of mine) { const x = { n: /^\d+$/.test(p.Amount || '1') ? +(p.Amount || 1) : 0, amt: /^\d+$/.test(p.Amount || '1') ? null : p.Amount, f: '', fg: p.ValidCard || 'Card', fp: p, sc };
          out.rmods.push(p.Mode === 'ReduceCost' ? Object.assign({ k: 'reduce', other: false, all: p.Activator !== 'You' }, x) : Object.assign({ k: 'tax', opp: p.Activator === 'Opponent' }, x)); }
        continue;
      }
      const only = (p, ks) => Object.keys(p).every((k) => ks.includes(k)); const cmp2 = (v) => v == null || /^(GE|LE|EQ|GT|LT|NE)\d+$/.test(v);
      const kwOk = (v) => v == null || String(v).split(' & ').every((k) => KW.includes(k.trim().toLowerCase()));
      // « Creatures with power 2 or less can't be blocked by … » (CantBlockBy) : pas dans fx, les filtres de force sont permis
      const cb = (p) => p.Mode === 'CantBlockBy' && only(p, ['Mode', 'ValidAttacker', 'ValidBlocker', 'Description', 'IsPresent', 'PresentCompare', 'EffectZone']) && p.ValidAttacker && fgKnown(p.ValidAttacker)
        && (!p.ValidBlocker || fgKnown(p.ValidBlocker)) && (!p.IsPresent || fgKnown(p.IsPresent)) && cmp2(p.PresentCompare) && (p.EffectZone == null || p.EffectZone === 'Battlefield');
      // « Creatures you control have "{T}: Add one mana of any color." » (AddAbility de mana)
      const manaAb = (n) => { const a = sc.svar[String(n).trim()] && fgParams(sc.svar[String(n).trim()]); return a && a.AB === 'Mana' && a.Cost === 'T' && /^(Any|[WUBRGC])$/.test(a.Produced || '') && (a.Amount == null || a.Amount === '1') && only(a, ['AB', 'Cost', 'Produced', 'Amount', 'SpellDescription']) ? a : null; };
      const mab = (p) => p.Mode === 'Continuous' && p.AddAbility && only(p, ['Mode', 'Affected', 'AddAbility', 'AddKeyword', 'Description', 'IsPresent', 'PresentCompare', 'EffectZone']) && safe(p.Affected) && safe(p.IsPresent) && cmp2(p.PresentCompare)
        && (p.EffectZone == null || p.EffectZone === 'Battlefield') && kwOk(p.AddKeyword) && String(p.AddAbility).split(' & ').every(manaAb);
      // « You may play lands and cast … from the top of your library » (MayPlay, TopLibrary)
      const topF = (spec) => String(spec).split(',').map((a) => a.trim().replace(/TopLibrary\+?|\+TopLibrary/g, '').replace(/\.$/, '')).join(',');
      const top = (p) => p.Mode === 'Continuous' && p.MayPlay === 'True' && p.AffectedZone === 'Library' && only(p, ['Mode', 'Affected', 'AffectedZone', 'MayPlay', 'MayPlayAltManaCost', 'Description', 'EffectZone'])
        && /^(PayLife<ConvertedManaCost>)?$/.test(p.MayPlayAltManaCost || '') // Bolas's Citadel : payer des PV égaux à la valeur de mana
        && String(p.Affected).split(',').every((a) => /TopLibrary/.test(a)) && fgKnown(topF(p.Affected));
      // « If a triggered ability of a permanent you control triggers, it triggers an additional time » (Panharmonicon)
      const harm = (p) => p.Mode === 'Panharmonicon' && only(p, ['Mode', 'ValidCard', 'ValidMode', 'ValidCause', 'Origin', 'Destination', 'IsPresent', 'PresentCompare', 'Description', 'EffectZone']) && fgKnown(p.ValidCard || 'X')
        && (!p.ValidCause || fgKnown(p.ValidCause)) && (!p.IsPresent || fgKnown(p.IsPresent)) && cmp2(p.PresentCompare) && (p.EffectZone == null || p.EffectZone === 'Battlefield')
        && (!p.ValidMode || String(p.ValidMode).split(',').every((x) => /^(ChangesZone|ChangesZoneAll|Attacks|AttackersDeclared|SpellCast)$/.test(x.trim()))) && /^(Battlefield|Graveyard)?$/.test(p.Origin || '') && /^(Battlefield|Graveyard)?$/.test(p.Destination || '');
      // « Each land is a Swamp in addition… », « As long as your devotion… is less than seven, ~ isn't a creature » : évalué dans sba (card.tyMod)
      const tyOk = (p) => p.Mode === 'Continuous' && (p.AddType || p.RemoveType || p.RemoveAllAbilities || p.RemoveCardTypes || p.SetColor) && only(p, ['Mode', 'Affected', 'AddType', 'RemoveType', 'RemoveLandTypes', 'RemoveCardTypes', 'RemoveCreatureTypes', 'RemoveAllAbilities', 'SetColor', 'SetPower', 'SetToughness', 'AddKeyword', 'AddPower', 'AddToughness', 'Description', 'IsPresent', 'PresentCompare', 'CheckSVar', 'SVarCompare', 'EffectZone', 'Condition']) && /^(PlayerTurn|NotPlayerTurn|EnduringStory|Blessing|Threshold|Delirium|Hellbent|Metalcraft|MaxSpeed)?$/.test(p.Condition || '')
        && safe(p.Affected || 'Card.Self') && amtOk(p.AddPower) && amtOk(p.AddToughness) && (!p.CheckSVar || fgAmountOk(sc, p.CheckSVar)) && cmp2(p.SVarCompare) && cmp2(p.PresentCompare) && safe(p.IsPresent) && (p.EffectZone == null || p.EffectZone === 'Battlefield')
        && String(p.AddType || '').split(' & ').every((x) => !x.trim() || x.trim() === 'ChosenType' || /^[A-Z][a-z]+$/.test(x.trim())) && (!p.RemoveType || /^(Creature|Artifact|Enchantment)$/.test(p.RemoveType))
        && /^(True)?$/.test(p.RemoveCardTypes || '') && /^(True)?$/.test(p.RemoveCreatureTypes || '') && /^(True)?$/.test(p.RemoveAllAbilities || '') && /^(\d+)?$/.test(p.SetPower || '') && /^(\d+)?$/.test(p.SetToughness || '')
        && /^((White|Blue|Black|Red|Green|Colorless)( & |,)?)*$/.test(p.SetColor || '') && (p.AddKeyword == null || String(p.AddKeyword).split(' & ').every((k) => fgKwKey(k) || FG_WARD.test(k.trim())));
      // « ~'s power and toughness are each equal to … » (CDA) / « Equipped creature has base power and toughness 7/7 »
      const cda = (p) => p.Mode === 'Continuous' && (p.SetPower || p.SetToughness) && only(p, ['Mode', 'Affected', 'CharacteristicDefining', 'SetPower', 'SetToughness', 'Description', 'EffectZone'])
        && (p.CharacteristicDefining === 'True' ? (!p.Affected || p.Affected === 'Card.Self') && [p.SetPower, p.SetToughness].every((v) => v == null || /^\d+$/.test(v) || fgAmountOk(sc, v))
          : safe(p.Affected) && /^\d+$/.test(p.SetPower || '0') && /^\d+$/.test(p.SetToughness || '0'));
      // « Your opponents can't cast spells during your turn » (CantBeCast)
      const nocast = (p) => p.Mode === 'CantBeCast' && only(p, ['Mode', 'ValidCard', 'Caster', 'Condition', 'OnlySorcerySpeed', 'Description', 'IsPresent', 'PresentCompare', 'EffectZone', 'NumLimitEachTurn', 'Origin']) && String(p.Origin || 'Hand').split(',').every((z) => ['Hand', 'Graveyard', 'Library', 'Exile', 'Command'].includes(z.trim())) && /^(\d+)?$/.test(p.NumLimitEachTurn || '')
        && /^(You|Opponent|Player|Player.Opponent)$/.test(p.Caster || 'Player') && fgKnown(p.ValidCard || 'Card') && (!p.Condition || p.Condition === 'PlayerTurn') && safe(p.IsPresent) && cmp2(p.PresentCompare);
      // Restrictions simples : ne peut pas attaquer / bloquer, doit attaquer, flash, pas de gain de PV, pas de pioche, règle des légendes (fgStat)
      const SIMPLE = { CantAttack: 'ValidCard', CantBlock: 'ValidCard', MustAttack: 'ValidCreature', CastWithFlash: 'ValidCard', CantGainLife: 'ValidPlayer', CantDraw: 'ValidPlayer', IgnoreLegendRule: 'ValidCard',
        CantSacrifice: 'ValidCard', CantExile: 'ValidCard', CantPlayLand: 'Player', CantBeActivated: 'ValidCard', ActivateAbilityAsIfHaste: 'ValidCard', CantTransform: 'ValidCard', NoCleanupDamage: 'ValidCard',
        CombatDamageToughness: 'ValidCard', UntapOtherPlayer: 'ValidCard', CantPutCounter: 'ValidCard|ValidPlayer', CantPayLife: 'ValidPlayer', NumLoyaltyAct: 'ValidCard',
        WitherDamage: 'ValidCard', InfectDamage: 'ValidTarget', ManaBurn: 'ValidPlayer',
        CantPreventDamage: 'ValidSource', CanAttackDefender: 'ValidCard', MinMaxBlocker: 'ValidCard', AttackRestrict: 'ValidDefender', BlockRestrict: 'ValidCard', UnspentMana: 'ValidPlayer',
        SurveilNum: 'ValidPlayer', GainLifeRadiation: 'ValidPlayer', Devotion: 'ValidPlayer', AttackRequirement: 'ValidCard|ValidAttacker',
        CantAttackUnless: 'ValidCard', ManaConvert: 'ValidPlayer|ValidCard', AssignCombatDamageAsUnblocked: 'ValidCard', MustBlock: 'ValidCreature', CantBlockUnless: 'ValidCard' };
      // paramètres propres à certains modes (et leur forme acceptée)
      const SIMPLE_X = { CantPutCounter: { CounterType: /^[A-Z0-9]+$/ }, NumLoyaltyAct: { Twice: /^True$/ }, CantDraw: { DrawLimit: /^\d+$/ }, CantSacrifice: { ValidCause: /^(Spell,Activated|Triggered\.YouCtrl)$/, ForCost: /^(True|False)$/ }, CantExile: { ValidCause: /^Triggered\.YouCtrl$/, ForCost: /^False$/ }, CantPreventDamage: { IsCombat: /^True$/ }, MinMaxBlocker: { Min: /^\d+$/, Max: /^\d+$/ },
        AttackRestrict: { MaxAttackers: /^\d+$/ }, BlockRestrict: { MaxBlockers: /^\d+$/ }, UnspentMana: { ManaType: /^(White|Blue|Black|Red|Green|Colorless)$/ }, SurveilNum: { Num: /^\d+$/, Optional: /^True$/ }, CantPayLife: { ValidCause: /^Spell,Activated$/, ForCost: /^True$/ },
        InfectDamage: { CheckSVar: /./, SVarCompare: /^(GE|LE|EQ|GT|LT|NE)-?\d+$/ },
        CantAttackUnless: { Target: /^(You|Planeswalker\.YouCtrl)(,(You|Planeswalker\.YouCtrl))?$/, Cost: /^(\d+|X)$/ }, ManaConvert: { ManaConversion: /^AnyType->AnyColor$/ }, AssignCombatDamageAsUnblocked: { Optional: /^True$/ }, CantBlockUnless: { Cost: /^\d+$/ } };
      const simple = (p) => SIMPLE[p.Mode] && only(p, ['Mode', ...SIMPLE[p.Mode].split('|'), ...Object.keys(SIMPLE_X[p.Mode] || {}), 'Description', 'IsPresent', 'PresentCompare', 'EffectZone', 'Caster', 'ValidSA', 'Condition', 'Activator', 'AffectedZone', 'Secondary'])
        && Object.entries(SIMPLE_X[p.Mode] || {}).every(([k, re]) => p[k] == null || re.test(p[k])) && (p.CheckSVar == null || fgAmountOk(sc, p.CheckSVar))
        && SIMPLE[p.Mode].split('|').every((k) => p[k] == null || fgKnown(p[k])) && safe(p.IsPresent) && cmp2(p.PresentCompare) && (p.EffectZone == null || p.EffectZone === 'Battlefield')
        && /^(You|Player)?$/.test(p.Caster || '') && /^(Spell|Activated)?$/.test(p.ValidSA || '') && /^(PlayerTurn|NotPlayerTurn|EnduringStory|Blessing|Threshold|Delirium|Hellbent|Metalcraft|MaxSpeed)?$/.test(p.Condition || '')
        && /^(Player|Opponent|You)?$/.test(p.Activator || '') && /^(Battlefield)?$/.test(p.AffectedZone || '') && (p.Mode !== 'CantAttackUnless' || p.Cost !== 'X' || fgAmountOk(sc, 'X'));
      // « Creatures entering the battlefield or dying don't cause abilities to trigger » (Hushbringer, Elesh Norn) : lu par fire
      const disT = (p) => p.Mode === 'DisableTriggers' && only(p, ['Mode', 'ValidCause', 'ValidMode', 'Origin', 'Destination', 'ValidCard', 'Description', 'Secondary', 'EffectZone'])
        && p.ValidMode === 'ChangesZone,ChangesZoneAll' && fgKnown(p.ValidCause || 'Card') && (!p.ValidCard || fgKnown(p.ValidCard)) && /^(Battlefield|Graveyard)$/.test(p.Destination || '') && /^(Battlefield)?$/.test(p.Origin || '');
      // « can block an additional seven creatures » / « can block any number of creatures » (lu par blockCap)
      const blk = (p) => p.Mode === 'Continuous' && (p.CanBlockAny === 'True' || /^\d+$/.test(p.CanBlockAmount || '')) && only(p, ['Mode', 'Affected', 'CanBlockAny', 'CanBlockAmount', 'Description', 'EffectZone'])
        && safe(p.Affected) && (p.EffectZone == null || p.EffectZone === 'Battlefield');
      const MAYK = ['Mode', 'Affected', 'AffectedZone', 'MayPlay', 'MayPlayLimit', 'MayPlayWithoutManaCost', 'MayPlayWithFlash', 'MayPlayAltManaCost', 'MayPlayText', 'MayLookAt', 'ValidAfterStack', 'Condition', 'EffectZone', 'Description', 'IsPresent', 'PresentCompare', 'CheckSVar', 'SVarCompare', 'Secondary', 'ReplaceGraveyard', 'RaiseCost', '__desc'];
      const may = (p) => p.Mode === 'Continuous' && (p.MayPlay === 'True' || (p.MayLookAt && !p.MayPlay)) && only(p, MAYK) && /^(Graveyard|Exile|Library)$/.test(p.AffectedZone || '')
        && String(p.Affected || '').split(',').every((a) => fgKnown(topF(a))) && /^(PlayerTurn)?$/.test(p.Condition || '') && /^(Battlefield|Graveyard|Exile)?$/.test(p.EffectZone || '')
        && /^(\d+)?$/.test(p.MayPlayLimit || '') && /^(True)?$/.test(p.MayPlayWithoutManaCost || '') && /^(True)?$/.test(p.MayPlayWithFlash || '') && /^(PayLife<ConvertedManaCost>|0)?$/.test(p.MayPlayAltManaCost || '') && /^(Exile)?$/.test(p.ReplaceGraveyard || '')
        && (!p.ValidAfterStack || (/^Spell(\.[A-Za-z0-9+_]+)?$/.test(p.ValidAfterStack) && fgKnown('Card' + p.ValidAfterStack.replace(/^Spell/, '')))) && safe(p.IsPresent) && cmp2(p.PresentCompare) && cmp2(p.SVarCompare) && (!p.CheckSVar || fgAmountOk(sc, p.CheckSVar));
      const zkw = (p) => p.Mode === 'Continuous' && p.AddKeyword && only(p, ['Mode', 'Affected', 'AffectedZone', 'AddKeyword', 'Condition', 'EffectZone', 'Description', 'CheckSVar', 'SVarCompare', '__desc']) && /^(Hand|Graveyard|Exile|Stack)$/.test(p.AffectedZone || '')
        && fgKnown(String(p.Affected || '').replace(/\+wasCastFrom(Hand|Exile|Graveyard)/g, '')) && /^(PlayerTurn)?$/.test(p.Condition || '') && /^(Battlefield)?$/.test(p.EffectZone || '') && cmp2(p.SVarCompare) && (!p.CheckSVar || fgAmountOk(sc, p.CheckSVar))
        && String(p.AddKeyword).split(' & ').every((k) => zkwTxt(k));
      const kind = (p) => (zkw(p) ? 'fgzkw' : may(p) && !top(p) ? 'fgmay' : tyOk(p) ? 'fgty' : cda(p) ? 'fgcda' : nocast(p) ? 'fgnc' : simple(p) ? 'fg:' + p.Mode : disT(p) ? 'fg:DisableTriggers' : blk(p) ? 'fgblk' : null);
      const mk = mineD.length && mine.length && mine.concat(mineD).every(kind) ? mine.concat(mineD) : mine;
      if (mk.length && mk.every(kind)) { out.lines.push(l); if (orc) out.drop.push(l); for (const p of mk) { out.statics.push({ scope: kind(p), fg: p, sc, p: 0, t: 0, kw: [] }); if (kind(p) === 'fgty' && (p.AddPower || p.AddToughness)) out.statics.push({ scope: 'fg', fg: p, sc, p: 0, t: 0, kw: [] }); } continue; }
      if (orc) continue;
      // « Treasures you control have "{T}, Sacrifice this artifact: Add two mana of any one color." » (Goldspan Dragon)
      const sacMana = (p) => { if (!(p.Mode === 'Continuous' && p.AddAbility && only(p, ['Mode', 'Affected', 'AddAbility', 'Description', 'EffectZone']) && safe(p.Affected) && (p.EffectZone == null || p.EffectZone === 'Battlefield'))) return null;
        const a = sc.svar[String(p.AddAbility).trim()] && fgParams(sc.svar[String(p.AddAbility).trim()]);
        return a && a.AB === 'Mana' && /^T Sac<1\/CARDNAME/.test(a.Cost || '') && a.Produced === 'Any' && /^\d+$/.test(a.Amount || '1') && only(a, ['AB', 'Cost', 'Produced', 'Amount', 'SpellDescription']) ? +(a.Amount || 1) : null; };
      // « Each nonland card in your graveyard has escape … » (Underworld Breach)
      const gyEsc = (p) => p.Mode === 'Continuous' && p.AffectedZone === 'Graveyard' && only(p, ['Mode', 'Affected', 'AffectedZone', 'AddKeyword', 'Description', 'EffectZone']) && fgKnown(p.Affected)
        && /^Escape:CardManaCost ExileFromGrave<\d+\/Card\.Other\/[^>]*>$/.test(p.AddKeyword || '');
      // « Players have no maximum hand size » (Anvil of Bogardan) / « You have no maximum hand size » (Reliquary Tower)
      const noMax = (p) => p.Mode === 'Continuous' && /^(You|Player|Opponent)$/.test(p.Affected || '') && p.SetMaxHandSize === 'Unlimited' && only(p, ['Mode', 'Affected', 'SetMaxHandSize', 'Description', 'EffectZone']) && (p.EffectZone || 'Battlefield') === 'Battlefield';
      if (mine.length && mine.every(noMax)) { out.lines.push(l); for (const p of mine) out.rmods.push({ k: 'nomax', who: p.Affected }); continue; }
      if (mine.length && mine.every(gyEsc)) { out.lines.push(l); for (const p of mine) out.rmods.push({ k: 'fgEscape', fg: p.Affected, n: +p.AddKeyword.match(/ExileFromGrave<(\d+)/)[1] }); continue; }
      if (mine.length && mine.every(sacMana)) { out.lines.push(l); for (const p of mine) out.statics.push({ scope: 'fgSacMana', fg: p, sc, n: sacMana(p), p: 0, t: 0, kw: [] }); continue; }
      if (mine.length && mine.every(harm)) { out.lines.push(l); for (const p of mine) out.statics.push({ scope: 'fgharm', fg: p, sc, p: 0, t: 0, kw: [] }); continue; }
      if (mine.length && mine.every((p) => cb(p) || mab(p) || top(p))) {
        out.lines.push(l);
        for (const p of mine) {
          if (cb(p)) out.statics.push({ scope: 'fgcb', fg: p, sc, p: 0, t: 0, kw: [] });
          else if (top(p)) out.rmods.push({ k: 'fgTop', fg: topF(p.Affected), lifeMV: !!p.MayPlayAltManaCost });
          else {
            const cols = new Set(); for (const n of String(p.AddAbility).split(' & ')) { const a = manaAb(n); (a.Produced === 'Any' ? ['W', 'U', 'B', 'R', 'G'] : [a.Produced]).forEach((x) => cols.add(x)); }
            out.statics.push({ scope: 'fgmana', fg: p, sc, cols: [...cols], p: 0, t: 0, kw: [] });
            if (p.AddKeyword) out.statics.push({ scope: 'fg', fg: p, sc, p: 0, t: 0, kw: String(p.AddKeyword).split(' & ').map((k) => k.trim().toLowerCase()) });
          }
        }
        continue;
      }
      const grantT = (p) => { if (!(p.Mode === 'Continuous' && p.AddTrigger && only(p, ['Mode', 'Affected', 'AddTrigger', 'AddSVar', 'AddPower', 'AddToughness', 'AddKeyword', 'Description', 'EffectZone', 'IsPresent', 'PresentCompare', 'Condition'])
        && safe(p.Affected) && amtOk(p.AddPower) && amtOk(p.AddToughness) && (p.AddKeyword == null || String(p.AddKeyword).split(' & ').every((k) => fgKwKey(k))) && /^(PlayerTurn|NotPlayerTurn|EnduringStory|Blessing|Threshold|Delirium|Hellbent|Metalcraft|MaxSpeed)?$/.test(p.Condition || '')
        && (p.EffectZone == null || p.EffectZone === 'Battlefield') && safe(p.IsPresent) && cmp2(p.PresentCompare))) return null;
        const trs = []; for (const n of String(p.AddTrigger).split(' & ')) { const v = sc.svar[n.trim()]; const tp = v && fgParams(v); if (!tp || !tp.Mode || !tp.Execute || !fgTOk(sc, tp) || !fgChainOk(sc, tp.Execute)) return null;
          trs.push({ ev: 'F:' + (tp.Mode === 'SpellCast' && tp.TargetsValid ? 'SpellCastT' : tp.Mode), fg: tp, f: {}, cond: '', eff: tp.TriggerDescription || n, text: tp.TriggerDescription || n, fgx: tp.Execute, fgOpt: !!tp.OptionalDecider, fgDesc: tp.TriggerDescription }); }
        return trs; };
      if (mine.length && mine.every(grantT)) { out.lines.push(l); for (const p of mine) { out.statics.push({ scope: 'fgtrig', fg: p, sc, trs: grantT(p), p: 0, t: 0, kw: [] });
        if (p.AddPower || p.AddToughness || p.AddKeyword) out.statics.push({ scope: 'fg', fg: p, sc, p: 0, t: 0, kw: p.AddKeyword ? String(p.AddKeyword).split(' & ').map(fgKwKey) : [] }); } continue; }
      if (!mine.length || !mine.every(ok)) continue;
      out.lines.push(l);
      for (const p of mine) { const ks = p.AddKeyword ? String(p.AddKeyword).split(' & ').map((k) => k.trim()) : []; const wd = ks.map((k) => k.match(FG_WARD)).find(Boolean);
        const wdx = ks.some((k) => /^Ward:X$/i.test(k)); // « Ward:X », X = marqueurs d'expérience (Minthara)
        const proCh = ks.some((k) => /^Protection:ChosenType$/i.test(k)); // protection contre le type choisi (Serra's Emissary)
        const rip = ks.map((k) => /^Ripple:(\d+)$/i.exec(k)).find(Boolean); // « Ripple:N » (Thrumming Stone)
        out.statics.push({ scope: 'fg', fg: p, sc, p: 0, t: 0, proChosen: proCh, rippleN: rip ? +rip[1] : 0, kw: ks.filter((k) => !FG_WARD.test(k) && !/^(Ward:X|Protection:ChosenType)$/i.test(k) && fgKwKey(k)).map(fgKwKey), wardX: wdx, ward: wd ? (wd[2] ? { life: +wd[2] } : { cost: '{' + wd[1] + '}' }) : null });
        const kt = ks.map(fgKwTrig).filter(Boolean); // mots-clés déclencheurs accordés : capacités déclenchées de la créature elle-même (fire → granted)
        if (kt.length) out.statics.push({ scope: 'fgtrig', fg: p, sc, trs: [].concat(...kt.map((l2) => parseTriggers(l2).map((o) => Object.assign(o, { kwT: true })))), p: 0, t: 0, kw: [] }); }
    }
    out.fz = fz.filter(([, l]) => out.lines.includes(l)).map(([d]) => d); // descriptions Forge reconnues par proximité (mesure du langage)
    return out;
  }
  // Condition « if … » d'un déclencheur ou d'un effet Forge : IsPresent / PresentCompare / PresentZone, CheckSVar / SVarCompare
  // Mots de condition : seuil (7 cartes au cimetière), délire (4 types), hellbent (main vide), metalcraft (3 artefacts), vitesse max
  function fgCondKw(s, pid, k) { const P = s.players[pid]; if (!P) return false;
    if (k === 'Threshold') return P.zones.graveyard.length >= 7;
    if (k === 'Hellbent') return P.zones.hand.length === 0;
    if (k === 'MaxSpeed') return (P.speed || 0) >= 4;
    if (k === 'Metalcraft') return P.zones.battlefield.filter((id) => s.cards[id] && isType(s.db, s.cards[id], 'Artifact')).length >= 3;
    if (k === 'Delirium') { const ty = new Set(); for (const id of P.zones.graveyard) { const c = s.cards[id]; if (c) for (const x of ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Instant', 'Kindred', 'Land', 'Planeswalker', 'Sorcery']) if (isType(s.db, c, x)) ty.add(x); } return ty.size >= 4; }
    return true; }
  function fgCond(s, c, sc, p, it, ctx, pre, defs) {
    const k = (x) => p[(pre || '') + x];
    if (!pre && p.Condition === 'PlayerTurn' && s.turn && s.turn.pid !== c.ctrl) return false;
    if (!pre && p.Condition === 'NotPlayerTurn' && s.turn && s.turn.pid === c.ctrl) return false;
    if (!pre && p.Condition === 'EnduringStory' && !(s.players[c.ctrl] || {}).story) return false;
    if (!pre && p.Condition === 'Blessing' && !(s.players[c.ctrl] || {}).blessing) return false;
    if (!pre && p.Condition && /^(Threshold|Delirium|Hellbent|Metalcraft|MaxSpeed)$/.test(p.Condition) && !fgCondKw(s, c.ctrl, p.Condition)) return false;
    const amount = (v) => fgAmount(s, it || {}, sc, v, ctx || { me: c, src: c, lki: [] });
    const cmp = (n, op) => { const m = String(op || 'GE1').match(/^(GE|LE|EQ|GT|LT|NE)(.+)$/); if (!m) return true; return fgCmp(n, m[1], /^\d+$/.test(m[2]) ? +m[2] : amount(m[2])); };
    const pres = pre ? k('Present') : p.IsPresent;
    if (pres != null) {
      const zone = String((pre ? k('Zone') : p.PresentZone) || 'Battlefield').toLowerCase();
      const pool = pre && k('Defined') && defs ? defs(k('Defined')).map((o) => o.card).filter(Boolean) : zone === 'battlefield' ? bfCards(s) : [].concat(...s.order.map((q) => (s.players[q].zones[zone] || []).map((id) => s.cards[id]))).filter(Boolean);
      if (!cmp(pool.filter((x) => fgValid(s, c, pres, { card: x })).length, pre ? k('Compare') : p.PresentCompare)) return false;
    }
    const sv = pre ? k('CheckSVar') : p.CheckSVar;
    if (sv != null && !cmp(amount(sv), pre ? k('SVarCompare') : p.SVarCompare)) return false;
    return true;
  }
  function fgMatch(s, c, t, ctx) {
    const p = t.fg; const o = ctx.card;
    const vc = (k, x) => p[k] == null || (!!x && fgValid(s, c, p[k], x));
    // La source doit être en jeu, sauf déclencheur sur elle-même (« When CARDNAME dies / is put into exile… ») ou TriggerZones
    const where = zoneOf(s, c.id);
    const selfT = /\bSelf\b/.test(p.ValidCard || p.ValidSource || p.ValidTarget || '');
    if (c.emblem && c.emblem.from > s.turn.n) return false;
    if (!c.emblem && where !== 'battlefield' && !selfT && !(p.TriggerZones && FG_ZONE[where] && p.TriggerZones.split(',').map((x) => x.trim()).includes(FG_ZONE[where]))) return false;
    const zoneIn = (list, z) => list == null || list.split(',').map((x) => x.trim()).some((x) => x === 'Any' || x === FG_ZONE[z]);
    const ctrOk = () => p.CounterType == null || ctx.ctr === (FG_CTR[p.CounterType] || p.CounterType.toLowerCase());
    let r;
    switch (p.Mode) {
      case 'ChangesZone': case 'ChangesZoneAll': r = zoneIn(p.Origin, ctx.from) && zoneIn(p.Destination, ctx.to) && vc('ValidCard', { card: o }) && vc('ValidCards', { card: o }); break;
      case 'Attacks': case 'AttackerBlocked': case 'AttackerUnblocked': r = vc('ValidCard', { card: o }) && (p.Attacked == null || (ctx.tgt != null && vc('Attacked', s.players[ctx.tgt] ? { pid: ctx.tgt } : { card: s.cards[ctx.tgt] }))); break;
      case 'AttackerBlockedByCreature': r = vc('ValidCard', { card: o }) && vc('ValidBlocker', { card: ctx.other }); break;
      case 'Blocks': r = vc('ValidCard', { card: o }) && vc('ValidBlocked', { card: ctx.other }); break;
      case 'DamageDone': case 'DamageDoneOnce': case 'DamageAll':
        if (p.CombatDamage === 'True' && !ctx.combat) return false;
        if (p.CombatDamage === 'False' && ctx.combat) return false;
        r = (p.ValidSource == null || (ctx.srcs || [o]).some((x) => x && fgValid(s, c, p.ValidSource, { card: x }))) && vc('ValidTarget', ctx.other ? { card: ctx.other } : { pid: ctx.pid }); break;
      case 'SpellCast':
        if (t.ev === 'F:SpellCastT' && !(ctx.tids || []).some((id) => s.cards[id] && fgValid(s, c, p.TargetsValid, { card: s.cards[id] }))) return false;
        r = vc('ValidCard', { card: o }) && vc('ValidActivatingPlayer', { pid: ctx.pid }); break;
      case 'Phase': r = String(p.Phase).split(',').some((x) => FG_PHASE[x.trim()] === ctx.step) && vc('ValidPlayer', { pid: s.turn.pid }); break;
      case 'Discarded': case 'Sacrificed': case 'SacrificedOnce': r = vc('ValidCard', { card: o }) && vc('ValidPlayer', { pid: ctx.pid }); break;
      case 'LifeLost': case 'LifeGained': case 'LifeLostAll': r = vc('ValidPlayer', { pid: ctx.pid }) && vc('ValidSource', o ? { card: o } : null); break;
      case 'CounterAdded': case 'CounterAddedOnce': case 'CounterRemoved': r = ctrOk() && vc('ValidCard', { card: o }); break;
      case 'Drawn': r = vc('ValidCard', { card: o }) && (p.Number == null || +p.Number === ctx.nth); break;
      case 'BecomesTarget': r = vc('ValidTarget', { card: o }) && (p.ValidSource === 'Spell' ? !!ctx.spell : vc('ValidSource', ctx.other ? { card: ctx.other } : null)); break;
      case 'AttackersDeclared': r = vc('AttackingPlayer', { pid: ctx.pid }) && (!p.ValidAttackers || (ctx.ids || []).some((id) => s.cards[id] && fgValid(s, c, p.ValidAttackers, { card: s.cards[id] }))); break;
      case 'TokenCreated': r = vc('ValidToken', { card: o }); break;
      case 'AttackersDeclaredOneTarget': { const ids = (ctx.ids || []).filter((id) => s.cards[id] && (!p.ValidAttackers || fgValid(s, c, p.ValidAttackers, { card: s.cards[id] })));
        const am = String(p.ValidAttackersAmount || 'GE1').match(/^(\w\w)(\d+)$/);
        r = ids.length > 0 && fgCmp(ids.length, am[1], +am[2]) && vc('AttackingPlayer', { pid: ctx.pid }) && vc('AttackedTarget', s.players[ctx.tgt] ? { pid: ctx.tgt } : { card: s.cards[ctx.tgt] }); break; }
      case 'Exiled': r = zoneIn(p.Origin, ctx.from) && vc('ValidCard', { card: o }); break;
      case 'TurnFaceUp': r = vc('ValidCard', { card: o }) && (!/YouCtrl$/.test(p.ValidCause || '') || ctx.pid === c.ctrl); break;
      case 'ExcessDamage': case 'ExcessDamageAll': r = (p.CombatDamage !== 'True' || !!ctx.combat) && (p.CombatDamage !== 'False' || !ctx.combat) && vc('ValidTarget', { card: ctx.other }) && vc('ValidSource', { card: o }); break;
      case 'DamagePreventedOnce': r = vc('ValidTarget', ctx.other ? { card: ctx.other } : { pid: ctx.pid }); break;
      case 'SpellAbilityCast': r = vc('ValidActivatingPlayer', { pid: ctx.pid }) && (p.HasXManaCost !== 'True' || !!ctx.hasX)
        && (!p.ValidSA || p.ValidSA.split(',').some((x) => (x === 'Activated' ? !!ctx.ability : !ctx.ability && (x === 'Spell' || (!!o && isType(s.db, o, x)))))); break;
      case 'Always': { const m = String(p.LifeAmount || '').match(/^(\w\w)(\d+)$/); // déclencheur d'état : pas de nouveau tant qu'il est sur la pile
        r = !s.stack.some((x) => x.srcId === c.id && x.text === t.eff) && (!m || fgCmp(s.players[c.ctrl].life, m[1], +m[2])); break; }
      case 'LandPlayed': case 'Cycled': case 'Milled': case 'MilledAll': case 'MilledOnce': case 'DiscardedAll': r = vc('ValidCard', { card: o }) && vc('ValidCards', { card: o }) && vc('ValidPlayer', { pid: ctx.pid }); break;
      case 'TapsForMana': r = vc('ValidCard', { card: o }) && vc('Activator', { pid: ctx.pid }) && (p.Produced == null || p.Produced === 'Any' || String(p.Produced).split(' ').some((x) => (ctx.produced || []).includes(x))); break;
      case 'Taps': r = vc('ValidCard', { card: o }) && vc('ValidPlayer', { pid: o && o.ctrl }) && (p.Attacker !== 'True' || !!ctx.attacker); break;
      case 'Untaps': case 'Transformed': case 'Mutates': case 'BecomesCrewed': case 'BecomeMonstrous': r = vc('ValidCard', { card: o }); break;
      case 'SpellCastOrCopy': case 'SpellCopy': case 'AbilityCast': r = vc('ValidCard', { card: o }) && vc('ValidActivatingPlayer', { pid: ctx.pid }); break;
      case 'Countered': r = vc('ValidCard', { card: o }) && (p.ValidSA !== 'Spell' || !!ctx.spell) && (!/YouCtrl$/.test(p.ValidCause || '') || ctx.pid === c.ctrl) && (!/OppCtrl$/.test(p.ValidCause || '') || (ctx.pid != null && ctx.pid !== c.ctrl)); break;
      case 'ChangesController': r = vc('ValidCard', { card: o }) && vc('ValidOriginalController', { pid: ctx.prev }); break;
      case 'BecomesTargetOnce': r = vc('ValidTarget', { card: o }) && (p.ValidSource === 'Spell' ? !!ctx.spell : p.ValidSource === 'Activated' ? !ctx.spell : vc('ValidSource', ctx.other ? { card: ctx.other } : null)); break;
      case 'Explores': case 'Connive': r = vc('ValidCard', { card: o }) && (p.ValidExplored == null || (s.cards[ctx.explored] && fgValid(s, c, p.ValidExplored, { card: s.cards[ctx.explored] }))); break;
      case 'Scry': case 'Surveil': case 'Proliferate': case 'DungeonCompleted': case 'Foretell': case 'PayLife': case 'SearchedLibrary': case 'CommitCrime': case 'LosesGame': case 'TurnBegin': case 'RolledDieOnce': r = vc('ValidPlayer', { pid: ctx.pid }); break;
      case 'RolledDie': { const m = String(p.ValidResult || '').match(/^(GE|LE|EQ|GT|LT|NE)?(\d+)$/); r = vc('ValidPlayer', { pid: ctx.pid }) && (!m || fgCmp(ctx.dmg, m[1] || 'EQ', +m[2])); break; }
      case 'DamageDealtOnce': r = vc('ValidSource', { card: o }) && (p.CombatDamage !== 'True' || !!ctx.combat) && (p.CombatDamage !== 'False' || !ctx.combat); break;
      case 'AbilityResolves': r = vc('ValidSource', { card: o }) && (!/LastChapter/.test(p.ValidSpellAbility || '') || !!ctx.last) && (!/^Triggered|^Ability/.test(p.ValidSpellAbility || 'Ability') || true); break;
      case 'Vote': r = true; break;
      case 'UnlockDoor': r = vc('ValidPlayer', { pid: ctx.pid }) && vc('ValidCard', { card: o }) && (p.ThisDoor !== 'True' || (!!o && o.id === c.id && p.__door === ctx.door)); break;
      case 'FullyUnlock': r = vc('ValidPlayer', { pid: ctx.pid }) && vc('ValidCard', { card: o }); break;
      case 'DayTimeChanges': r = true; break;
      case 'ElementalBend': r = vc('ValidPlayer', { pid: ctx.pid }); break;
      case 'Exploited': r = vc('ValidCard', { card: o }) && vc('ValidSource', ctx.other ? { card: ctx.other } : null); break;
      case 'RingTemptsYou': r = vc('ValidPlayer', { pid: ctx.pid }) && vc('ValidCard', o ? { card: o } : null); break;
      case 'TapAll': r = (ctx.ids || []).some((id) => s.cards[id] && fgValid(s, c, p.ValidCards || 'Card', { card: s.cards[id] })); break;
      case 'ManifestDread': r = vc('ValidPlayer', { pid: ctx.pid }); break;
      case 'ManaExpend': r = vc('Player', { pid: ctx.pid }) && (ctx.from || 0) < +p.Amount && ctx.dmg >= +p.Amount; break;
      case 'CounterPlayerAddedAll': { const vo = String(p.ValidObject || 'Card,Player').split(',').map((x) => x.trim().replace(/\+inRealZoneBattlefield/g, ''));
        const cs = vo.filter((x) => x !== 'Player').join(',');
        r = vc('ValidSource', { pid: ctx.pid }) && ((cs && (ctx.ids || []).some((id) => s.cards[id] && fgValid(s, c, cs, { card: s.cards[id] }))) || (vo.includes('Player') && (ctx.pids || []).length > 0)); break; }
      case 'AbilityTriggered': r = vc('ValidSource', { card: o }) && (!p.ValidMode || String(p.ValidMode).split(',').map((x) => x.trim()).includes(ctx.mode)) && (!p.ValidDestination || zoneIn(p.ValidDestination, ctx.to)); break;
      default: return false;
    }
    if (r && p.PlayerTurn === 'True' && s.turn.pid !== c.ctrl) r = false;
    if (r && p.OpponentTurn === 'True' && s.turn.pid === c.ctrl) r = false;
    if (r && p.FirstCombat === 'True' && (s.turn.nAtk || 0) > 1) r = false;
    if (r && p.Revolt === 'True' && (s.players[c.ctrl] || {}).revoltT !== s.turn.n) r = false;
    for (const k of ['Threshold', 'Metalcraft', 'Hellbent', 'Delirium']) if (r && p[k] === 'True' && !fgCondKw(s, c.ctrl, k)) r = false;
    if (r && p.DamageAmount) { const m = p.DamageAmount.match(/^(\w\w)(\d+)$/); r = fgCmp(ctx.dmg || 0, m[1], +m[2]); }
    if (r && p.ActivatorThisTurnCast) { const m = p.ActivatorThisTurnCast.match(/^(GE|LE|EQ|GT|LT|NE)(\d+)$/); r = !!m && fgCmp(ctx.nthCast || 0, m[1], +m[2]); }
    if (!r || !fgCond(s, c, fgScript(s.db[c.copyOf || c.key], info(s.db, c).name), p, { ctxId: o && o.id, dmg: ctx.dmg }, null)) return false;
    // « This ability triggers only once each turn » (ActivationLimit$ 1) ; « one or more … » (…Once / ChangesZoneAll) : une fois par événement
    c.fgOnce = c.fgOnce || {};
    if (p.ActivationLimit || p.ResolvedLimit) { const k = 't|' + t.text; if (c.fgOnce[k] === s.turn.n) return false; c.fgOnce[k] = s.turn.n; }
    if (/Once$|^(ChangesZoneAll|MilledAll|DiscardedAll|LifeLostAll|DamageAll|ExcessDamageAll)$/.test(p.Mode)) { const k = 'e|' + t.text; if (c.fgOnce[k] === (s.fgEvt || 0)) return false; c.fgOnce[k] = s.fgEvt || 0; }
    return true;
  }
  function parseActs(text) {
    const out = [];
    for (const line of lines2(text)) {
      const eq = line.match(/^Equip (\{[^}]+\}(?:\{[^}]+\})*)\.?$/i);
      if (eq) { out.push({ cost: eq[1], effect: 'Attach CARDNAME to target creature you control.', equip: true, sorcery: true, tap: false, mana: false }); continue; }
      const rc = line.match(/^Reconfigure ((?:\{[^}]+\})+)/); // 702.151
      if (rc) { out.push({ cost: rc[1], effect: 'Attach CARDNAME to target creature you control.', equip: true, sorcery: true, tap: false, mana: false }, { cost: rc[1], effect: 'Unattach CARDNAME.', sorcery: true, tap: false, mana: false }); continue; }
      const tf = line.match(/^Transfigure ((?:\{[^}]+\})+)/); // 702.71
      if (tf) { out.push({ cost: tf[1] + ', Sacrifice CARDNAME', effect: 'Search your library for a creature card with the same mana value as CARDNAME, put it onto the battlefield, then shuffle.', sorcery: true, tap: false, mana: false, sacSelf: true, payLife: 0 }); continue; }
      const ol = line.match(/^Outlast (\{[^}]+\}(?:\{[^}]+\})*)/i); // 702.107
      if (ol) { out.push({ cost: ol[1] + ', {T}', effect: 'Put a +1/+1 counter on CARDNAME.', sorcery: true, tap: true, mana: false, payLife: 0 }); continue; }
      const m = line.match(/^([^:"]{1,90}):\s*([\s\S]+)$/);
      if (!m) continue;
      const cost = m[1].trim();
      const loy = cost.match(/^([+−-]?)(\d+|X)$/);
      if (!(cost.includes('{') || loy || /^(sacrifice|discard|pay|remove|exile|tap|return|put)/i.test(cost))) continue;
      let effect = m[2].trim();
      const sorcery = /Activate only as a sorcery/i.test(effect) || !!loy;
      const myTurn = /Activate only during your turn/i.test(effect);
      const actIf = /Activate only if seven or more cards are in your graveyard/i.test(effect) ? 'Threshold' : /Activate only if you control three or more artifacts/i.test(effect) ? 'Metalcraft' : /Activate only if you have no cards in hand/i.test(effect) ? 'Hellbent' : null;
      effect = effect.replace(/\s*Activate only if (seven or more cards are in your graveyard|you control three or more artifacts|you have no cards in hand)\.?/gi, '').trim();
      effect = effect.replace(/\s*Activate only (as a sorcery|once each turn|during your turn)[^.]*\.?/gi, '').trim();
      out.push({ myTurn, actIf,
        cost, effect, tap: /\{T\}/.test(cost), mana: /^(?:choose a color\. )?add\b/i.test(effect), sorcery,
        loyalty: loy ? (loy[2] === 'X' ? null : (loy[1] === '-' || loy[1] === '−' ? -1 : 1) * +loy[2]) : undefined,
        loyX: !!(loy && loy[2] === 'X'),
        sacSelf: /sacrifice CARDNAME/i.test(cost),
        payLife: +((cost.match(/pay (\d+) life/i) || [])[1] || 0),
      });
    }
    return out;
  }
  // Octroi d'une capacité citée : « Equipped creature has "{2}, {T}: …" », « Assassins … you control have deathtouch and "…" »
  function grantLine(l) {
    const grab = (t) => { const a = []; const re = /"([^"]+)"/g; let x; while ((x = re.exec(t))) a.push(x[1]); return a; };
    let sel = null, body = null, m2;
    if ((m2 = l.match(/^Equipped creature (?:has|gains?) (.+)$/i))) { sel = { att: 'equip' }; body = m2[1]; }
    else if ((m2 = l.match(/^Enchanted creature (?:has|gains?) (.+)$/i))) { sel = { att: 'aura' }; body = m2[1]; }
    else if ((m2 = l.match(/^(.+?) you control (?:have|gains?) (.+)$/i))) { sel = { ctrl: 'you', sub: m2[1] }; body = m2[2]; }
    if (!sel || !body || body.indexOf('"') < 0) return null;
    const txt = grab(body); if (!txt.length) return null;
    const head = body.slice(0, body.indexOf('"')).replace(/\band\s*$/i, '').replace(/^gains?\s+/i, '').trim();
    const kw = head ? kwList(head) : [];
    if (sel.sub) { // « Face-up nontoken creatures », « Assassins, Mercenaries, and Rogues »
      if (/creatures?\b/i.test(sel.sub)) sel.creature = true;
      else { sel.subs = sel.sub.split(/,|\band\b/i).map((x) => x.trim()).filter(Boolean); sel.creature = true; }
      if (/face-up/i.test(sel.sub)) sel.faceUp = true;
      if (/nontoken/i.test(sel.sub)) sel.nonToken = true;
    }
    return { scope: 'you', p: 0, t: 0, kw: [], grant: { sel, txt, kw } };
  }
  function gselOk(s, o, c, sel) {
    if (!sel || zoneOf(s, c.id) !== 'battlefield') return false;
    const ot = String(info(s.db, o).type || '');
    if (sel.att) { if (o.attachedTo !== c.id) return false; return sel.att === 'equip' ? /\bEquipment\b/i.test(ot) : /\bAura\b/i.test(ot); }
    if (sel.ctrl && c.ctrl !== o.ctrl) return false;
    const ty = String(info(s.db, c).type || '');
    if (sel.creature && !/\bCreature\b/.test(ty)) return false;
    if (sel.faceUp && c.faceDown) return false;
    if (sel.nonToken && (c.token || c.isToken)) return false;
    if (sel.subs && sel.subs.length && !sel.subs.some((x) => new RegExp('\\b' + String(x).replace(/ies$/i, 'y').replace(/s$/i, '') + 's?\\b', 'i').test(ty))) return false;
    return true;
  }
  function fgGrant(s) { // octroi des capacités citées (recopié à chaque passe, comme les types)
    for (const c of bfCards(s)) {
      const T = [], K = [];
      for (const o of bfCards(s)) {
        if (o.id === c.id) continue;
        for (const st of info(s.db, o).statics) { if (!st.grant || !gselOk(s, o, c, st.grant.sel)) continue;
          for (const x of st.grant.txt || []) T.push(x); for (const k of st.grant.kw || []) K.push(k); }
      }
      const sig = T.join('|') + '#' + K.join(',');
      if (c.gSig === sig) continue;
      c.gSig = sig;
      for (const k of c.gKw || []) if (c.permKw) delete c.permKw[k];
      c.gKw = K; for (const k of K) c.permKw = Object.assign({}, c.permKw, { [k]: true });
      c.grantTxt = T.length ? T : null;
    }
  }
  function enchAuraNoAtk(s, c, def) { // Eriette : une créature enchantée par une aura du défenseur ne peut pas l'attaquer
    if (!c || !def) return false;
    for (const o of bfCards(s)) { if (o.ctrl !== def) continue;
      if (!(info(s.db, o).statics || []).some((x) => x.enchAuraNoAtk)) continue;
      for (const a of bfCards(s)) if (a.attachedTo === c.id && a.ctrl === def && /\bAura\b/i.test(info(s.db, a).type || '')) return true; }
    return false;
  }
  function fgAttMod(s) { // effet d'une aura / d'un équipement sur son hôte (protection, transformation en terrain)
    for (const o of bfCards(s)) {
      const sts = (info(s.db, o).statics || []).filter((x) => x.attProChosenColor || x.attMoon);
      if (!sts.length) continue;
      const c = o.attachedTo && s.cards[o.attachedTo]; if (!c || zoneOf(s, c.id) !== 'battlefield') continue;
      for (const x of sts) {
        if (x.attProChosenColor && o.chosenColor) { c.permKw = Object.assign({}, c.permKw, { ['pro:' + o.chosenColor]: true }); c.proBy = o.id; }
        if (x.attMoon) { c.anim = { types: 'Land', replace: true }; c.tyMod = Object.assign({}, c.tyMod, { noAb: true }); c.moonBy = o.id;
          L(s, c.ctrl, `§0 devient un terrain incolore sans capacité (Imprisoned in the Moon).`, [c.key]); }
      }
    }
    for (const c of bfCards(s)) {
      if (c.proBy && zoneOf(s, c.proBy) !== 'battlefield') { const o = c.proBy; c.proBy = null; if (s.cards[o] && s.cards[o].chosenColor) { c.permKw = Object.assign({}, c.permKw); delete c.permKw['pro:' + s.cards[o].chosenColor]; } }
      if (c.moonBy && zoneOf(s, c.moonBy) !== 'battlefield') { c.anim = null; if (c.tyMod) delete c.tyMod.noAb; c.moonBy = null; }
    }
  }
  function parseStatics(text) {
    const out = [];
    for (let l of text.split('\n')) {
      l = l.replace(/\.$/, '');
      { const g = grantLine(l); if (g) { out.push(g); continue; } }
      let m;
      if ((m = l.match(/^Each creature you control(?: with (\w+))? assigns combat damage equal to its toughness rather than its power( and can attack as though it didn't have \w+)?$/i))) {
        out.push({ scope: 'you', withKw: m[1] ? m[1].toLowerCase() : null, p: 0, t: 0, kw: m[2] ? ['toughDmg', 'attackDef'] : ['toughDmg'] }); continue;
      }
      if ((m = l.match(/^Creatures you control(?: with (\w+))? can attack as though they didn't have defender$/i))) { out.push({ scope: 'you', withKw: m[1] ? m[1].toLowerCase() : null, p: 0, t: 0, kw: ['attackDef'] }); continue; }
      if ((m = l.match(/^Each (legendary|token) creature you control gets ([+-]\d+)\/([+-]\d+)$/i))) { out.push({ scope: 'you', sub: m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase(), p: +m[2], t: +m[3], kw: [] }); continue; }
      if ((m = l.match(/^(Other )?creatures you control with (\w+) get ([+-]\d+)\/([+-]\d+)$/i))) { out.push({ scope: 'you', other: !!m[1], withKw: m[2].toLowerCase(), p: +m[3], t: +m[4], kw: [] }); continue; }
      const color = (w) => /^(white|blue|black|red|green|colorless|multicolored|nontoken|token|attacking|blocking|tapped|untapped|legendary)$/i.test(w || '');
      if ((m = l.match(/^Face-down creatures you control get ([+-]\d+)\/([+-]\d+)$/i))) {
        out.push({ scope: 'you', p: +m[1], t: +m[2], kw: [], faceDownOnly: true }); // Plans secrets (Secret Plans)
        continue;
      }
      if ((m = l.match(/^Face-down creatures get ([+-]\d+)\/([+-]\d+)$/i))) {
        out.push({ scope: 'all', p: +m[1], t: +m[2], kw: [], faceDownOnly: true }); // Ixidor, Reality Sculptor
        continue;
      }
      if ((m = l.match(/^(Other )?(?:([A-Za-z-]+) )?creatures you control get ([+-]\d+)\/([+-]\d+)(?: and have ([a-z ,]+))?$/i))) {
        if (!color(m[2])) out.push({ scope: 'you', other: !!m[1], sub: m[2] || null, p: +m[3], t: +m[4], kw: m[5] ? kwList(m[5]) : [] });
      } else if ((m = l.match(/^(Other )?(?:([A-Za-z-]+) )?creatures you control have ([a-z0-9 ,]+)$/i))) {
        if (!color(m[2])) out.push({ scope: 'you', other: !!m[1], sub: m[2] || null, p: 0, t: 0, kw: kwList(m[3]) });
      } else if ((m = l.match(/^(Other )?([A-Z][a-z]+?)s you control (?:get ([+-]\d+)\/([+-]\d+)(?: and have ([a-z ,]+))?|have ([a-z0-9 ,]+))$/)) && !/^(Creature|Permanent|Land|Artifact|Enchantment|Token|Spell)$/.test(m[2])) {
        out.push({ scope: 'you', other: !!m[1], sub: m[2], p: m[3] ? +m[3] : 0, t: m[4] ? +m[4] : 0, kw: kwList(m[5] || m[6] || '') });
      } else if ((m = l.match(/^Creatures your opponents control with counters on them can't attack or block$/i))) {
        out.push({ scope: 'opp', withCounters: true, p: 0, t: 0, kw: ['defender', 'cantBlock'] });
      } else if ((m = l.match(/^Creatures your opponents control with counters on them can't attack$/i))) {
        out.push({ scope: 'opp', withCounters: true, p: 0, t: 0, kw: ['defender'] });
      } else if ((m = l.match(/^Creatures your opponents control with counters on them can't block$/i))) {
        out.push({ scope: 'opp', withCounters: true, p: 0, t: 0, kw: ['cantBlock'] });
      } else if ((m = l.match(/^Creatures (you|your opponents) control can't have ([+-]\d+\/[+-]\d+) counters? put on them$/i))) {
        out.push({ scope: m[1].toLowerCase() === 'you' ? 'you' : 'opp', noCtr: m[2], p: 0, t: 0, kw: [] }); // Ange d'acier noir
      } else if (/^You can't lose the game and your opponents can't win the game$/i.test(l)) {
        out.push({ scope: 'self', noLose: true, p: 0, t: 0, kw: [] }, { scope: 'self', noWin: true, p: 0, t: 0, kw: [] });
      } else if ((m = l.match(/^Each ([A-Z][a-z]+) you control enters with an additional ([+-]1\/[+-]1) counter on it$/i))) {
        out.push({ scope: 'self', etbCtr: m[2], etbSub: m[1], p: 0, t: 0, kw: [] }); // Globe de tempête draconique
      } else if ((m = l.match(/^Creatures your opponents control get ([+-]\d+)\/([+-]\d+)$/i))) {
        out.push({ scope: 'opp', p: +m[1], t: +m[2], kw: [] });
      } else if ((m = l.match(/^All creatures get ([+-]\d+)\/([+-]\d+)(?: and have ([a-z ,]+))?$/i))) {
        out.push({ scope: 'all', p: +m[1], t: +m[2], kw: m[3] ? kwList(m[3]) : [] });
      } else if ((m = l.match(/^All creatures have ([a-z ,]+)$/i))) { // Kratos, God of War : « All creatures have haste »
        out.push({ scope: 'all', p: 0, t: 0, kw: kwList(m[1]) });
      } else if ((m = l.match(/^(?:Equipped|Enchanted) creature gets ([+-]\d+)\/([+-]\d+)(?: and (has|loses) ([a-z ,]+))?$/i))) {
        out.push(Object.assign({ scope: 'att', p: +m[1], t: +m[2], kw: m[3] === 'has' ? kwList(m[4]) : [] }, m[3] === 'loses' ? { lose: kwList(m[4]) } : {}));
      } else if ((m = l.match(/^Each creature you control gets ([+-]\d+)\/([+-]\d+) for each (?:Equipment|Aura)(?: or Equipment)? attached to it$/i))) {
        out.push({ scope: 'you', perAtt: true, p: +m[1], t: +m[2], kw: [] });
      } else if ((m = l.match(/^Creatures you control that are (?:enchanted or equipped|equipped or enchanted) have ([a-z ,]+)$/i))) {
        out.push({ scope: 'you', attCond: true, p: 0, t: 0, kw: kwList(m[1]) });
      } else if (/^You control your opponents while they['’]re searching their libraries/i.test(l)
        || /^While an opponent is searching their library, they exile each card they find/i.test(l)) {
        out.push({ scope: 'global', oppSearch: true }); // Opposition Agent (interception dans searchPick)
      } else if (/^If CARDNAME is in your opening hand and you['’]re not the starting player/i.test(l)
        || /^If you do, exile a card from your hand\.?$/i.test(l)) {
        out.push({ scope: 'self', preGame: true }); // Gemstone Caverns (traité au moment de garder la main)
      } else if (/^As CARDNAME enters, it becomes your choice of a \d+\/\d+/i.test(l)) {
        out.push({ scope: 'self', shapeChoice: true }); // Corrupted Shapeshifter (traité à l'arrivée)
      } else if (/^If CARDNAME would enter, you may discard a land card instead/i.test(l)) {
        out.push({ scope: 'self', moxDiscard: true }); // Mox Diamond (traité à l'arrivée)
      } else if (/^If (?:you do, put CARDNAME onto the battlefield|you don't, put it into its owner's graveyard)\.?$/i.test(l)) {
        out.push({ scope: 'self', moxDiscardFollow: true }); // suites de Mox Diamond, déjà gérées par le choix
      } else if (/^Permanent cards in graveyards can't enter the battlefield\.?$/i.test(l)) {
        out.push({ scope: 'player', noGyEnter: true }); // Soulless Jailer
      } else if (/^Players can't cast noncreature spells from graveyards or exile\.?$/i.test(l)) {
        out.push({ scope: 'player', noGyCast: true }); // Soulless Jailer
      } else if (/^Creature cards in graveyards and libraries can['’]t enter the battlefield\.?$/i.test(l)) {
        out.push({ scope: 'player', noGyLibEnter: true, creatureOnly: true }); // Grafdigger's Cage
      } else if (/^Nonland permanent cards in graveyards and libraries can['’]t enter the battlefield\.?$/i.test(l)) {
        out.push({ scope: 'player', noGyLibEnter: true, nonland: true }); // Weathered Runestone
      } else if (/^Players can['’]t cast spells from graveyards or libraries\.?$/i.test(l)) {
        out.push({ scope: 'player', noGyLibCast: true }); // Grafdigger's Cage, Weathered Runestone
      } else if (/^Players can['’]t untap more than one nonbasic land during their untap steps\.?$/i.test(l)) {
        out.push({ scope: 'player', untapOneNonbasic: true }); // Winter Moon
      } else if ((m = l.match(/^Face-down creature spells you cast cost \{(\d+)\} less to cast\.?$/i))) {
        out.push({ scope: 'self', chiselFaceDown: +m[1] }); // Dream Chisel
      } else if (/^Enchanted creature has protection from the chosen colou?r\.?(?: This effect doesn't remove CARDNAME\.?)?$/i.test(l)) {
        out.push({ scope: 'att', kw: [], attProChosenColor: true }); // Flickering Ward
      } else if (/^Enchanted permanent is a colorless land with "\{T\}: Add \{C\}" and loses all other card types and abilities\.?$/i.test(l)) {
        out.push({ scope: 'att', kw: [], attMoon: true }); // Imprisoned in the Moon
      } else if (/^Each creature that['’]s enchanted by an Aura you control can['’]t attack you or planeswalkers you control\.?$/i.test(l)) {
        out.push({ scope: 'you', p: 0, t: 0, kw: [], enchAuraNoAtk: true }); // Eriette of the Charmed Apple
      } else if ((m = l.match(/^Ninjutsu abilities you activate cost \{(\d+)\} less to activate\.?$/i))) {
        out.push({ scope: 'self', p: 0, t: 0, kw: [], costLessNinjutsu: +m[1] }); // Silver-Fur Master
      } else if (/^Spells of the chosen type you cast cost \{W\}\{U\}\{B\}\{R\}\{G\} less to cast\.?(?: This effect reduces only the amount of colored mana you pay\.?)?$/i.test(l)) {
        out.push({ scope: 'self', p: 0, t: 0, kw: [], costLessColored: 'WUBRG' }); // Morophon, the Boundless
      } else if (/^During your turn, as long as you['’]ve sacrificed a nontoken permanent this turn, you may play cards exiled with CARDNAME\.?$/i.test(l)) {
        out.push({ scope: 'self', p: 0, t: 0, kw: [], playLinked: true, myTurn: true, needsSac: true }); // Evendo Brushrazer
      } else if ((m = l.match(/^The first face-down creature spell you cast each turn costs \{(\d+)\} less to cast\.?$/i))) {
        out.push({ scope: 'self', p: 0, t: 0, kw: [], costLessFaceDown: +m[1] }); // Kadena, Slinking Sorcerer
      } else if (/^Evoke—/i.test(l)) {
        out.push({ scope: 'self', evokeLine: true }); // Evoke : coût alternatif déjà géré par optCosts (hAlt.evoke)
      } else if ((m = l.match(/^Abilities you activate that aren't mana abilities cost \{(\d+)\} less to activate\.?(?: This effect can't reduce the mana in that cost to less than one mana\.?)?$/i))) {
        out.push({ scope: 'self', costLessAbil: +m[1] }); // Zirda, the Dawnwaker
      } else if ((m = l.match(/^Spells you cast that target a creature cost \{(\d+)\} less to cast\.?$/i))) {
        out.push({ scope: 'self', costLessTgtCreature: +m[1] }); // Killian, Ink Duelist
      } else if ((m = l.match(/^Each creature you control but don't own gets \+(\d+)\/\+(\d+), has ([a-z]+) and ([a-z]+), and is a ([A-Z][a-z]+) in addition to its other types\.?$/i))) {
        out.push({ scope: 'you', notOwned: true, p: +m[1], t: +m[2], kw: [m[3].toLowerCase(), m[4].toLowerCase()] }); // Don Andres
      } else if ((m = l.match(/^Equipped creature has ([a-z ]+?) as long as it's blocking or blocked by ([^.]+)\.?$/i))) {
        out.push({ scope: 'att', kw: [m[1].toLowerCase()], condBlocking: m[2].split(/or|,/).map((x) => x.trim()).filter(Boolean) }); // Sting, the Glinting Dagger
      } else if ((m = l.match(/^As long as you have (\d+) or more life, equipped creature gets \+(\d+)\/\+(\d+) and has ([a-z]+)(?: and "([^"]*)")?\.?$/i))) {
        out.push({ scope: 'att', p: +m[2], t: +m[3], kw: [m[4].toLowerCase()], minLife: +m[1], preventAll: /^prevent all damage/i.test(m[5] || '') }); // Caduceus, Staff of Hermes
      } else if (/^Equipped creature gets \+(\d+)\/\+(\d+) and has protection from each color that's not in your commander's color identity\.?$/i.test(l)) {
        const pm = l.match(/^Equipped creature gets \+(\d+)\/\+(\d+)/i);
        out.push({ scope: 'att', p: pm ? +pm[1] : 0, t: pm ? +pm[2] : 0, proNotCmdr: true }); // Commander's Plate
      } else if ((m = l.match(/^Devour (land )?(\d+)(?: \(|$)/i))) {
        out.push({ scope: 'self', devour: +m[2], devourLand: !!m[1] }); // Devour / Devour land (traité à l'arrivée)
      } else if (/^As (?:CARDNAME|this [a-z]+) enters?, you may have it become a copy of any [a-z]+/i.test(l)) {
        out.push({ scope: 'self', copyOnEnter: true }); // Cursed Mirror (traité à l'arrivée dans onEnter)
      } else if ((m = l.match(/^(?:CARDNAME|This creature) and enchanted creature each get \+(\d+)\/\+(\d+) for each ([a-z]+) you control and \+(\d+)\/\+(\d+) for each ([a-z]+) you control$/i))) {
        out.push({ scope: 'self', alsoAttached: true, perKinds: [{ f: m[3], p: +m[1], t: +m[2] }, { f: m[6], p: +m[4], t: +m[5] }] }); // Eidolon of Countless Battles
      } else if (/^Room abilities of dungeons you own trigger an additional time\.?$/i.test(l)
        || /^Commander creatures you own have "Room abilities of dungeons you own trigger an additional time\."$/i.test(l)) {
        out.push({ scope: 'self', roomTrigExtra: true }); // Hama Pashar, Dungeon Delver
      } else if ((m = l.match(/^Creatures you don't control get -1\/-1 for each ([a-z]+) counter on (?:them|it)\.?$/i))) {
        out.push({ scope: 'opp', perOwnCtr: m[1].toLowerCase(), p: -1, t: -1, kw: [] }); // Toxrill, the Corrosive
      } else if (/^Each creature you control with toughness greater than its power assigns combat damage equal to its toughness rather than its power\.?$/i.test(l)) {
        out.push({ scope: 'self', toughGtPow: true }); // Ghalta the Immovable
      } else if ((m = l.match(/^As long as CARDNAME is in your graveyard and you control (?:a|an) ([A-Z][a-z]+), creatures you control have ([a-z ]+?)\.?$/i))) {
        out.push({ scope: 'self', gyKw: { need: m[1], kw: m[2].toLowerCase() } }); // Anger
      } else if (/^You may pay \{0\} rather than pay the equip cost of the first equip ability you activate (?:during each of your turns?|each turn)\.?$/i.test(l)) {
        out.push({ scope: 'player', firstEquipFree: true }); // Bruenor Battlehammer, Forge Anew
      } else if ((m = l.match(/^(?:Metalcraft — )?Equipment you control have equip \{(\d+)\}(?: as long as you control (\w+) or more artifacts)?/i))) {
        const NA = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
        out.push({ scope: 'player', equipOverride: +m[1], needArtifacts: m[2] ? (NA[m[2].toLowerCase()] || +m[2] || 0) : null }); // Puresteel Paladin
      } else if ((m = l.match(/^Activated abilities of creatures you control cost \{(\d+)\} less to activate/i))) {
        out.push({ scope: 'player', actReduce: +m[1] }); // Training Grounds (plancher : 1 mana, géré par planPay)
      } else if (/^During your turn, you may activate equip abilities any time you could cast an instant\.?$/i.test(l)) {
        out.push({ scope: 'self', equipInstant: true });
      } else if (/^As long as CARDNAME is equipped, if a triggered ability of CARDNAME or an Equipment attached to it triggers, that ability triggers an additional time$/.test(l)) {
        out.push({ scope: 'self', extraTrig: true }); // Cloud, mercenaire de Midgar
      } else if ((m = l.match(/^(?:Equipped|Enchanted) creature is a(?: [a-z]+)? ([A-Z][a-z]+)? ?with base power and toughness (\d+)\/(\d+), has ([a-z ,]+), and is goaded$/))) {
        out.push({ scope: 'att', setP: +m[2], setT: +m[3], p: 0, t: 0, kw: kwList(m[4]).concat(['goaded']) }); // Œil de Nidhogg
      } else if ((m = l.match(/^(?:Equipped|Enchanted) creature has base power and toughness (\d+)\/(\d+)(?: and has ([a-z ,]+))?$/i))) {
        out.push({ scope: 'att', setP: +m[1], setT: +m[2], p: 0, t: 0, kw: m[3] ? kwList(m[3]) : [] });
      } else if ((m = l.match(/^(?:Equipped|Enchanted) creature has ([a-z ,]+)$/i))) {
        out.push({ scope: 'att', p: 0, t: 0, kw: kwList(m[1]) });
      }
    }
    return out;
  }
  // Effets qui modifient les règles du jeu (terrains supplémentaires, flash, taille de main, jouer depuis le cimetière…)
  function parseRuleMods(text) {
    const out = []; let m;
    const n = (w) => NUM[String(w).toLowerCase()] || parseInt(w, 10) || 1;
    for (let l of text.split('\n')) {
      l = l.replace(/\.$/, '');
      if ((m = l.match(/^(?:You|Each player) may play (an|one|two|three) additional lands? on each of (?:your|their) turns/i))) out.push({ k: 'land', n: n(m[1]), all: /^Each/i.test(l) });
      if ((m = l.match(/^You may cast ([a-z ]*?)spells(?: and activate abilities)? as though they had flash/i))) out.push({ k: 'flash', f: m[1].trim() });
      if (/^You have no maximum hand size/i.test(l)) out.push({ k: 'nomax' });
      if ((m = l.match(/^Your maximum hand size is (\w+)/i))) out.push({ k: 'maxhand', n: n(m[1]) });
      if (/^You may play lands from your graveyard/i.test(l)) out.push({ k: 'gyLands' });
      if (/You may play lands from the top of your library/i.test(l)) out.push({ k: 'topLands' });
      if (/You may play the top card of your library/i.test(l)) out.push({ k: 'topAll' });
      if ((m = l.match(/You may cast ([a-z ]*?)spells from the top of your library/i))) out.push({ k: 'topSpells', f: m[1].trim() });
      if (/You may look at the top card of your library any time/i.test(l)) out.push({ k: 'lookTop' });
      if (/^Play with the top card of your library revealed/i.test(l)) out.push({ k: 'revealTop' });
      // « Dragon spells you cast cost {1} less », « Eminence — …, other Dragon spells you cast… », « Creature spells of the chosen type cost {2} less »
      if ((m = l.match(/(?:^|, )(other )?([a-z ]*?)spells ((?:you cast |of the chosen type )*)cost \{(\d+)\} less to cast/i)))
        out.push({ k: 'reduce', n: +m[4], f: m[2].trim(), other: !!m[1], chosen: /chosen/i.test(m[3] || ''), all: !/you cast/i.test(l), emin: /command zone/i.test(l) });
      if ((m = l.match(/^([a-z ]*?)spells (your opponents cast )?cost \{(\d+)\} more to cast/i))) out.push({ k: 'tax', n: +m[3], f: m[1].trim(), opp: !!m[2] });
      if (/^You may cast CARDNAME from your graveyard/i.test(l)) out.push({ k: 'selfGy' });
      if ((m = l.match(/^You may cast ([a-z ]*?)spells(?: from your hand)? without paying their mana costs?/i))) out.push({ k: 'free', f: m[1].trim() });
      if ((m = l.match(/^Flashback[ —-]*((?:\{[^}]+\})+)/i))) out.push({ k: 'flashback', cost: m[1] });
      // Autres façons de lancer depuis le cimetière / l'exil
      if ((m = l.match(/^Escape—((?:\{[^}]+\})+), Exile (\w+) other cards? from your graveyard/i))) out.push({ k: 'escape', cost: m[1], n: n(m[2]) });
      if (/^Jump-start\b/i.test(l)) out.push({ k: 'jumpstart' });
      if (/^Retrace\b/i.test(l)) out.push({ k: 'retrace' });
      if ((m = l.match(/^Disturb ((?:\{[^}]+\})+)/i))) out.push({ k: 'disturb', cost: m[1] });
      if ((m = l.match(/^Harmonize ((?:\{[^}]+\})+)/i))) out.push({ k: 'harmonize', cost: m[1] });
      if ((m = l.match(/^Foretell ((?:\{[^}]+\})+)/i))) out.push({ k: 'foretell', cost: m[1] });
      if ((m = l.match(/^(Morph|Megamorph|Disguise) ((?:\{[^}]+\})+)/i))) out.push({ k: 'morph', kind: m[1].toLowerCase(), cost: m[2] });
      if ((m = l.match(/^(Commander )?Ninjutsu ((?:\{[^}]+\})+)/i))) out.push({ k: 'ninjutsu', cost: m[2], cmd: !!m[1] });
      if ((m = l.match(/^Plot ((?:\{[^}]+\})+)/i))) out.push({ k: 'plot', cost: m[1] });
      if ((m = l.match(/^Unearth ((?:\{[^}]+\})+)/i))) out.push({ k: 'unearth', cost: m[1] });
      if ((m = l.match(/^Encore ((?:\{[^}]+\})+)/i))) out.push({ k: 'encore', cost: m[1] }); // Encore {3}{R}
      if ((m = l.match(/^Impending (\d+) ?[—-] ?((?:\{[^}]+\})+)/i))) out.push({ k: 'impending', n: +m[1], cost: m[2] }); // Impending 4—{2}{W}{W}
      if ((m = l.match(/^Dredge (\d+)\b/i))) out.push({ k: 'dredge', n: +m[1] }); // Dredge 2
      if ((m = l.match(/^Bestow ((?:\{[^}]+\})+)/i))) out.push({ k: 'bestow', cost: m[1] }); // Bestow {2}{W}{W}
      if ((m = l.match(/^CARDNAME escapes with (\w+) \+1\/\+1 counters? on it\.?$/i))) out.push({ k: 'escapeCtr', n: m[1] }); // Chainweb Aracnir (appliqué à l'arrivée)
      if ((m = l.match(/^(Embalm|Eternalize) ((?:\{[^}]+\})+)/i))) out.push({ k: m[1].toLowerCase(), cost: m[2] });
      // Cyclage (« Cycling {2} », « Swampcycling {2} », « Basic landcycling {1} »)
      if ((m = l.match(/^(?:([A-Za-z ]+?)cycling|Cycling) ((?:\{[^}]+\})+)/i))) out.push({ k: 'cycling', cost: m[2], find: m[1] ? m[1].trim().toLowerCase() : null });
      if ((m = l.match(/^Transmute ((?:\{[^}]+\})+)/))) out.push({ k: 'transmute', cost: m[1] });
      if ((m = l.match(/^Reinforce (\d+)—((?:\{[^}]+\})+)/))) out.push({ k: 'reinforce', cost: m[2], n: +m[1] });
      if ((m = l.match(/^Crew (\d+)/i))) out.push({ k: 'crew', n: +m[1] });
      if (/^Station\b/i.test(l)) out.push({ k: 'station' });
      if ((m = l.match(/^Ward (\{[^}]+\}(?:\{[^}]+\})*)/i))) out.push({ k: 'ward', cost: m[1] });
      else if ((m = l.match(/^Ward—Pay (\d+) life/i))) out.push({ k: 'ward', life: +m[1] });
      else if ((m = l.match(/^Ward—Discard (\d+) cards?/i))) out.push({ k: 'ward', disc: +m[1] });
      else if ((m = l.match(/^Ward—Discard a card/i))) out.push({ k: 'ward', disc: 1 });
      else if ((m = l.match(/^Ward—Blight (\d+)/i))) out.push({ k: 'ward', blight: +m[1] }); // Auntie Ool : blight 2
      if (/^If a creature an opponent controls would die, instead exile it and put a hit counter on it\.?$/i.test(l)) out.push({ k: 'dieExile' }); // Ravenloft Adventurer
      if (/^only your opponents may activate this ability(?: and only as a sorcery)?\.?$/i.test(l)) out.push({ k: 'oppOnly' }); // Oft-Nabbed Goat (mesure)
      if (/^as cardname enters, choose a player\.?$/i.test(l)) out.push({ k: 'choosePlayerOnEnter' }); // Stuffy Doll
      if ((m = l.match(/^spells your opponents cast that target cardname cost an additional (\d+) life to cast\.?$/i))) out.push({ k: 'taxTarget', n: +m[1] }); // Terror of the Peaks
      if (/^cardname attacks each combat if able, can't be sacrificed, and can't attack its owner/i.test(l)) { // Alexios
        out.push({ k: 'mustAttack' }); out.push({ k: 'cantSac' }); out.push({ k: 'noAtkOwner' });
      }
      if ((m = l.match(/^activate only if (\w+) or more creatures died this turn\.?$/i))) out.push({ k: 'needsDeaths', n: ({ two: 2, three: 3, four: 4, five: 5, six: 6 })[m[1].toLowerCase()] || +m[1] || 1 }); // Lagomos
      if (/if damage would be dealt to cardname, prevent that damage and an opponent of your choice gains control of it/i.test(l)) out.push({ k: 'dmgCtrl' }); // Khârn, The Betrayer
      else if ((m = l.match(/^Ward—Sacrifice a (\w+)/i))) out.push({ k: 'ward', sac: m[1] });
      if (/(?:^|, )Convoke(?: \(|,|$)/i.test(l)) out.push({ k: 'convoke' });
      if (/^Improvise(?: \(|$)/i.test(l)) out.push({ k: 'improvise' });
      if (/^Storm(?: \(|$)/.test(l)) out.push({ k: 'storm' });
      if (/^Cascade(?: \(|$)/i.test(l)) out.push({ k: 'cascade' });
      if (/^Extort(?: \(|$)/.test(l)) out.push({ k: 'extort' });
      { const af = l.match(/^Affinity for (\w+?)s?(?: \(|$)/i); if (af) out.push({ k: 'selfReduce', n: 1, what: af[1] + ' you control' }); }
      if (/^Delve(?: \(|$)/i.test(l)) out.push({ k: 'delve' });
      if (/(?:^|, )Exalted(?: \(|,|$)/i.test(l)) out.push({ k: 'exalted' });
      if ((m = l.match(/^Suspend (\d+)—((?:\{[^}]+\})+)/))) out.push({ k: 'suspend', n: +m[1], cost: m[2] });
      if ((m = l.match(/^Fabricate (\d+)(?: \(|$)/))) out.push({ k: 'fabricate', n: +m[1] });
      if (/^Evolve(?: \(|$)/.test(l)) out.push({ k: 'evolve' });
      if ((m = l.match(/^Untap (CARDNAME|all ([a-z ]+?) you control) during each other player's untap step/i))) out.push({ k: 'otherUntap', f: m[2] ? m[2].replace(/s$/, '') : null });
      if (/^Lands you control enter untapped/i.test(l)) out.push({ k: 'landsUntapped' });
      // Lignes sans effet de jeu ici (déjà gérées ailleurs ou seulement pour la construction du deck)
      if (/^CARDNAME attacks each (?:combat|turn) if able\.?$/i.test(l)) out.push({ k: 'mustAttack' });
      if (/^(Choose a Background|CARDNAME can be your commander|Compleated)(?: \(|$)/i.test(l)) out.push({ k: 'noop' });
      // lus ailleurs : kickerCost / onEnter
      if (/^(Multikicker|Offspring) \{|^CARDNAME enters(?: the battlefield)? with an? [a-z+\/1-]+ counter on it for each time it was kicked/i.test(l)) out.push({ k: 'noop' });
      // Mots-clés lus comme déclencheurs (parseTriggers)
      if (/^(Annihilator|Mobilize|Vanishing) \d+(?: \(|$)/.test(l) || kwRules(l)) out.push({ k: 'kwTrig' });
      if (/^Outlast \{/.test(l)) out.push({ k: 'noop' }); // lu par parseActs
      if (/^If you control a commander, you may cast CARDNAME without paying its mana cost/i.test(l)) out.push({ k: 'freeCmd' });
      if (altParse(l)) out.push({ k: 'altHand' }); // coût alternatif depuis la main (handAlts)
      if (/^If an effect would create one or more tokens under your control, it creates twice that many of those tokens instead/i.test(l)) out.push({ k: 'tokDouble' });
      // Doublement des marqueurs : Saison de la multiplication, Évolution ramifiée, Cristal de terre…
      if (/^If an effect would put one or more counters on a permanent you control, it puts twice that many/i.test(l)) out.push({ k: 'ctrDouble', all: true });
      if (/^If one or more \+1\/\+1 counters would be put on a creature you control, twice that many/i.test(l)) out.push({ k: 'ctrDouble', all: false });
      if (/^If one or more \+1\/\+1 counters would be put on a creature you control, that many plus one/i.test(l)) out.push({ k: 'ctrPlusOne' });
      // Prison fantomatique, Propagande : « Creatures can't attack you unless their controller pays {2} for each creature… »
      if ((m = l.match(/^Creatures can't attack you(?: or planeswalkers you control)? unless their controller pays \{(\d+)\} for each (?:creature they control that's attacking you|of those creatures)/i))) out.push({ k: 'atkTax', n: +m[1] });
      // Entretien cumulatif (Rémora mystique…)
      if ((m = l.match(/^Cumulative upkeep (\{[^}]+\}(?:\{[^}]+\})*|.+?)(?: \(|$)/i))) out.push({ k: 'cumUpkeep', cost: m[1] });
      // Rythme de la nature : « Nontoken creatures you control have riot »
      if (/^Nontoken creatures you control have riot/i.test(l)) out.push({ k: 'riotAll' });
      if (/^Riot(?: \(|$)/i.test(l)) out.push({ k: 'riot' });
      // Leylines : « If CARDNAME is in your opening hand, you may begin the game with it on the battlefield. »
      if (/^If CARDNAME is in your opening hand, you may begin the game with it on the battlefield/i.test(l)) out.push({ k: 'leyline' });
      if (/^Lands you control have "\{T\}: Add one mana of any color\."|^Lands you control are every basic land type/i.test(l)) out.push({ k: 'landsAny' });
      // Mana en plus quand un terrain est engagé (Crypt Ghast, Wild Growth, Mirari's Wake, Mana Reflection…) : lu par manaUnits
      { let tm; const what = (x) => { let q; if ((q = x.match(/^((?:\{[WUBRGC]\})+)$/))) return q[1].match(/[WUBRGC]/g).map((k) => [k]); if (/^one mana of (?:any color|the chosen color)$/i.test(x)) return [ALL5.slice()]; if (/^(?:one )?mana of any type that (?:land|permanent) produced$/i.test(x)) return 'same'; return null; };
        if ((tm = l.match(/^Whenever (you tap|a player taps) (?:a|an) (.+?) for mana, (?:that player )?adds? (?:an additional |one additional |one )?(.+?)\.?$/i)) && what(tm[3])) out.push({ k: 'tapBonus', who: /you/i.test(tm[1]) ? 'you' : 'any', f: tm[2], add: what(tm[3]) });
        else if ((tm = l.match(/^Whenever enchanted (land|[A-Z][a-z]+) is tapped for mana, its controller adds (?:an additional )?(.+?)\.?$/)) && what(tm[2].replace(/^one mana/, 'one mana'))) out.push({ k: 'tapBonus', who: 'ench', f: tm[1], add: what(tm[2]) });
        else if ((tm = l.match(/^If you tap a permanent for mana, it produces (twice|three times) as much of that mana instead\.?$/i))) out.push({ k: 'tapBonus', who: 'you', f: 'permanent', add: 'same', n: tm[1] === 'twice' ? 1 : 2 }); }
      if (/^Creatures you control have "\{T\}: Add one mana of any color\."/i.test(l)) out.push({ k: 'creaturesAny' });
      if (/^Creatures your opponents control enter(?: the battlefield)? tapped/i.test(l)) out.push({ k: 'oppEnterTapped' });
      if (/^Your opponents can't cast spells during your turn/i.test(l)) out.push({ k: 'noOppCast' });
      if (/^CARDNAME doesn't untap during your untap step/i.test(l)) out.push({ k: 'noUntap' });
      if ((m = l.match(/^(Persist|Undying)(?: \(|$)/i))) out.push({ k: m[1].toLowerCase() });
      if ((m = l.match(/^([A-Za-z ]*?)spells you control can't be countered/i))) out.push({ k: 'noCounter', f: m[1].trim() });
      if ((m = l.match(/^As an additional cost to cast CARDNAME, (pay X life|pay (\d+) life|sacrifice (an?|one|two) ([a-z ]+?)|discard (an?|one|two) ([a-z ]*?)cards?|exile ([a-z ]+?) from your graveyard)$/i))) out.push({ k: 'addCost', txt: m[1] });
      // « Once during each of your turns, you may cast a creature spell from your graveyard » (Karador, Lurrus, Kess, Muldrotha…)
      if ((m = l.match(/you may (?:play a land and )?cast (?:an? |one )?([a-z ]*?) spells?(?: with mana value (\d+) or less)?(?: of each permanent type)? from your graveyard/i)) && !/CARDNAME from/i.test(l)) {
        out.push({ k: 'gyCast', f: m[1].replace(/\b(an?|one)\b/g, '').trim(), mv: m[2] != null ? +m[2] : null, once: /^Once\b|of each permanent type/i.test(l) });
        if (/play a land and cast/i.test(l)) out.push({ k: 'gyLands' });
      }
      if ((m = l.match(/you may play cards you don't own with (\w+) counters on them from exile/i))) out.push({ k: 'stash', counter: m[1].toLowerCase() });
      if (/^The "legend rule" doesn't apply to permanents you control/i.test(l)) out.push({ k: 'noLegend' });
      // « This spell costs {1} less to cast for each creature card in your graveyard » (Karador, Ghalta, Scion de Draco…)
      if ((m = l.match(/^(?:[A-Z][a-z]+ — )?CARDNAME costs \{(\d+)\} less to cast for each (.+)$/i))) out.push({ k: 'selfReduce', n: +m[1], what: m[2] });
    }
    return out;
  }
  // Mot remplacé dans un texte (« replacing all instances of one creature type with Vampire ») : singulier et pluriel
  function repWords(str, reps) { let x = String(str || ''); for (const r of reps || []) x = x.replace(new RegExp('\\b' + r.from + '(s?)\\b', 'g'), (m0, pl) => r.to + pl); return x; }
  // Fiche de carte servant aux capacités (texte et script Forge) : boîte de texte échangée, mots remplacés
  function txtDb(db, c) { let d = db[c.txtKey || c.copyOf || c.key]; if (!d) return d; if (c.copyTypes) d = Object.assign({}, d, { type: String(d.type || '').trim() + ' ' + c.copyTypes }); if (c.txtKey) d = Object.assign({}, d, { text: String(d.text || '').split(d.name).join(db[c.copyOf || c.key] ? db[c.copyOf || c.key].name : d.name) });
    if (c.txtRep && c.txtRep.length) d = Object.assign({}, d, { forge: repWords(d.forge, c.txtRep), text: repWords(d.text, c.txtRep) }); return d; }
  function info(db, c) {
    if (!db) return EMPTY; // UI sans db (shim) : ne jamais jeter au milieu d'un rendu
    if (!c || !c.key) return EMPTY;
    if (c.faceDown && c.fdForest) return { type: 'Land — Forest', typeFr: 'Terrain — Forêt', name: '', text: '', power: '', toughness: '', kw: {}, trig: [], acts: [], statics: [], rmods: [] }; // Yedora
    if (c.faceDown) return { type: 'Creature', name: '', text: '', power: '2', toughness: '2', kw: {}, trig: [], acts: [], statics: [], rmods: [] };
    const base = c.copyOf || c.key;
    const k = base + (c.faceDown ? '#fd' : '') + (c.back || c.mdfcB ? '#b' : '') + (c.zKw ? '#zk' + c.zKw.join('|') : '') + (c.half != null ? '#h' + c.half : '') + (c.permKw ? '#k' : '') + (c.nonLeg ? '#nl' : '') + (c.notCre ? '#nc' : '') + (c.tyMod ? '#ty' + JSON.stringify(c.tyMod) : '') + (c.bestow ? '#bw' + (c.attachedTo ? 1 : 0) : '') + (c.anim ? '#an' + JSON.stringify(c.anim) : '') + (c.crewed ? '#cr' : '') + (c.ringB ? '#rb' : '') + (c.doors ? '#d' + c.doors.map(Number).join('') : '') + (c.suspected ? '#su' : '') + (c.lmOn ? '#lm' : '') + (c.maxSpd ? '#ms' : '') + (c.pairTxt ? '#pr' + c.pairTxt : '') + (c.bkTxt ? '#bk' + c.bkTxt.length : '') + (c.giftP != null ? '#gf' + c.giftP : '') + (c.mutK ? '#mu' + c.mutK.join(',') : '') + (c.copyTypes ? '#ct' + c.copyTypes : '') + (c.anim ? '#an' + c.anim.types + '|' + c.anim.p + '/' + c.anim.t : '') + (c.level > 1 ? '#lv' + c.level : '') + (c.counters && c.counters.charge ? '#ch' + c.counters.charge : '');
    const kt = k + (c.txtKey ? '#tx' + c.txtKey : '') + (c.txtRep && c.txtRep.length ? '#tr' + c.txtRep.map((r) => r.from + '>' + r.to).join(',') : '') + (c.grantTxt && c.grantTxt.length ? '#g' + c.grantTxt.join('|') : '') + (c.grantTmp && c.grantTmp.length ? '#t' + c.grantTmp.join('|') : '');
    if (cache[kt] && cache[kt].src === db[base]) return cache[kt];
    const f = Object.assign({}, faceData(db, c));
    if (c.copyTypes) { // copie qui « est aussi un artefact » (Phyrexian Metamorph) : type avant le tiret
      const t0 = String(f.type || ''); const pi = t0.indexOf(' — ');
      f.type = pi > 0 ? t0.slice(0, pi).trim() + ' ' + c.copyTypes + t0.slice(pi) : t0.trim() + ' ' + c.copyTypes;
    }
    const dt = (c.txtKey || (c.txtRep && c.txtRep.length)) ? txtDb(db, c) : null; // 612 : texte changé (le nom, le type et la force restent ceux de la carte)
    if (dt) { if (c.txtKey) f.text = dt.text; else f.text = repWords(f.text, c.txtRep); if (c.txtRep && c.txtRep.length) f.type = repWords(f.type, c.txtRep); }
    if (c.grantTxt && c.grantTxt.length) f.text = String(f.text || '') + '\n' + c.grantTxt.join('\n'); // capacités octroyées (« has "…" »)
    if (c.grantTmp && c.grantTmp.length) f.text = String(f.text || '') + '\n' + c.grantTmp.join('\n'); // octroi temporaire (jusqu'à la fin du tour)
    if (c.nonLeg) f.type = String(f.type || '').replace(/\bLegendary\s+/g, '');
    if (c.notCre) f.type = String(f.type || '').replace(/\s*\bCreature\b/, '').replace(/\s+—.*$/, ''); // Enduring revenu : enchantement non-créature // copie « sauf qu'elle n'est pas légendaire » (Spark Double…)
    if (c.ringB && !/\bLegendary\b/.test(f.type)) f.type = 'Legendary ' + f.type; // porteur de l'Anneau
    if (c.lmOn && !/\bCreature\b/.test(f.type)) f.type = f.type.replace(/\bArtifact\b/, 'Artifact Creature');
    if (c.crewed && !/\bCreature\b/.test(f.type)) f.type = String(f.type).replace(/\bArtifact\b/, 'Artifact Creature'); // véhicule piloté
    if (c.anim) { // animé par un effet : types ajoutés (ou remplacés), force / endurance de base
      const add = String(c.anim.types || '').split(',').map((x) => x.trim()).filter(Boolean);
      const CT = /^(Creature|Artifact|Enchantment|Land|Planeswalker)$/; const cards = add.filter((x) => CT.test(x)), subs = add.filter((x) => !CT.test(x));
      let [sup, sub] = String(f.type || '').split(/\s+—\s+/);
      if (c.anim.replace) sup = sup.replace(/\b(Creature|Artifact|Enchantment|Land|Planeswalker)\b/g, '').trim();
      for (const x of cards) if (!new RegExp('\\b' + x + '\\b').test(sup)) sup = (sup + ' ' + x).trim();
      sub = [sub, ...subs].filter(Boolean).join(' ');
      f.type = sup + (sub ? ' — ' + sub : '');
      if (c.anim.p != null) { f.power = String(c.anim.p); f.toughness = String(c.anim.t); }
    }
    if (c.bestow) { // Bestow : aura tant qu'elle est attachée, créature sinon (calculé, pas stocké)
      let [sup, sub] = String(f.type || '').split(/\s+—\s+/); sub = sub || '';
      if (c.attachedTo) {
        sup = sup.replace(/\s*\bCreature\b/, '').trim();
        sub = sub.split(' ').filter((x) => x && !FG_CTYPES.has(x.toLowerCase())).join(' ');
        if (!/\bAura\b/.test(sub)) sub = (sub + ' Aura').trim();
      } else {
        if (!/\bAura\b/.test(sub)) sub = sub.split(' ').filter((x) => x !== 'Aura').join(' ');
      }
      f.type = sup + (sub ? ' — ' + sub : '');
    }
    if (c.tyMod) { // types changés par une statique Forge (Urborg, Blood Moon, dieux de Theros…)
      let [sup, sub] = String(f.type || '').split(/\s+—\s+/); sub = sub || '';
      if (c.tyMod.rmCard) sup = sup.split(/\s+/).filter((x) => /^(Legendary|Basic|Snow|World)$/.test(x)).join(' '); // types de carte retirés (les super-types restent)
      if (c.tyMod.rmCre || c.tyMod.rmCard) sub = sub.split(' ').filter((x) => x && !FG_CTYPES.has(x.toLowerCase()) && !c.tyMod.rmCard).join(' ');
      if (c.tyMod.p != null) f.power = String(c.tyMod.p); if (c.tyMod.t != null) f.toughness = String(c.tyMod.t);
      if (c.tyMod.rm) { sup = sup.replace(new RegExp('\\s*\\b' + c.tyMod.rm + '\\b'), '').trim(); if (c.tyMod.rm === 'Creature') sub = sub.split(' ').filter((x) => !FG_CTYPES.has(x.toLowerCase())).join(' '); }
      if (c.tyMod.rmLand) { sub = sub.split(' ').filter((x) => !/^(Plains|Island|Swamp|Mountain|Forest|Desert|Gate|Lair|Locus|Mine|Power-Plant|Tower|Urza's|Cave|Sphere|Town)$/.test(x)).join(' '); f.text = ''; }
      for (const x of String(c.tyMod.add || '').split(',').filter(Boolean)) {
        if (/^(Creature|Artifact|Enchantment|Land|Planeswalker)$/.test(x)) { if (!new RegExp('\\b' + x + '\\b').test(sup)) sup = (sup + ' ' + x).trim(); }
        else if (!sub.split(' ').includes(x)) sub = (sub + ' ' + x).trim();
      }
      f.type = sup + (sub ? ' — ' + sub : '');
    }
    let text = clean(f.text, f.name);
    // Aftermath : la 2e moitié se lance depuis le cimetière, puis est exilée.
    if (c.half != null && /\bAftermath\b/i.test(text)) text = text.replace(/^Aftermath\s*\n?/im, '');
    // Classes (enchantements à niveaux) : seules les capacités des niveaux atteints sont actives ;
    // on garde la ligne « {coût}: Level N+1 » pour pouvoir monter d'un niveau.
    if (/^(?:\{[^}]+\})+: Level \d+$/m.test(text)) {
      const lvl = c.level || 1; const out = []; let cur = 1;
      for (const line of text.split('\n')) {
        const lm = line.match(/^(?:\{[^}]+\})+: Level (\d+)$/);
        if (lm) { cur = +lm[1]; if (cur === lvl + 1) out.push(line); continue; }
        if (/^\(Gain the next level/i.test(line)) continue;
        if (cur <= lvl) out.push(line);
      }
      text = out.join('\n');
    }
    // Station (vaisseaux) : les lignes « N+ | … » (et celles qui suivent) ne sont actives qu'avec N marqueurs charge ;
    // « It's an artifact creature at N+ » : créature à partir de N.
    let type = f.type;
    if (/^Station\b/m.test(text) && /^\d+\+ \| /m.test(text)) {
      const ch = (c.counters && c.counters.charge) || 0; const out = []; let need = 0;
      for (const line of text.split('\n')) {
        const sm = line.match(/^(\d+)\+ \| (.*)$/);
        if (sm) { need = +sm[1]; if (ch >= need) out.push(sm[2]); continue; }
        if (ch >= need) out.push(line);
      }
      text = out.join('\n');
      const cm = (f.text || '').match(/artifact creature at (\d+)\+/i);
      if (cm && ch >= +cm[1] && !/\bCreature\b/.test(type)) type = String(type).replace(/\bArtifact\b/, 'Artifact Creature');
    }
    if (/^Max speed — /m.test(text)) text = text.split('\n').filter((l) => !/^Max speed — /.test(l) || c.maxSpd).map((l) => l.replace(/^Max speed — /, '')).join('\n'); // 702.179
    if (c.pairTxt) text += '\n' + c.pairTxt; // engagement d'âme
    if (c.bkTxt) text += '\n' + c.bkTxt;
    if (c.giftP != null) text = giftPerm(text, c.giftP); // promesse du cadeau // Backup : capacités gagnées jusqu'à la fin du tour
    if (c.zKw) text += '\n' + c.zKw.join('\n'); // mots-clés accordés hors du champ (fgZoneKw)
    if (c.mutK) for (const k2 of c.mutK) if (db[k2]) text += '\n' + clean(db[k2].text || '', db[k2].name); // mutation : toutes les capacités du dessous
    if (c.tyMod && c.tyMod.noAb) text = ''; // 613.1f : perd toutes ses capacités
    const dsc = c.tyMod && c.tyMod.noAb ? null : (dt || db[base]); const fst = forgeStatics(dsc, f.name, text); const otx = fst.drop.length ? lines2(text).filter((x) => !fst.drop.includes(x)).join('\n') : text;
    const r = { src: db[base], type, name: f.name, text, cost: f.cost || '', power: f.power, toughness: f.toughness, loyalty: f.loyalty,
      kw: Object.assign(parseKw(otx), ...((c.tyMod && c.tyMod.kw) || []).map((k) => { const x = fgKwKey(k); return x ? { [x]: true } : {}; })), trig: forgeTriggers(dsc, f.name, text, parseTriggers(text)), acts: dsc ? forgeActs(dsc, f.name, parseActs(text)) : parseActs(text), statics: parseStatics(otx), rmods: parseRuleMods(otx) };
    r.statics = r.statics.concat(fst.statics); r.rmods = r.rmods.concat(fst.rmods); r.fgCov = fst.lines;
    cache[kt] = r; return r;
  }
  const num = (v) => { const n = parseInt(v, 10); return isNaN(n) ? 0 : n; };
  // Base de cartes de référence (celle de l'interface : nom, type, texte…). L'état envoyé au moteur
  // peut ne contenir que des fiches allégées (sans type) : on complète alors avec celle-ci.
  let EXTDB = {};
  // Filet de sécurité : une fiche sans type n'est jamais ciblable (aucun sort cible ne la trouve).
  // On complète avec la table de types (données Forge quand disponibles) et on garde la liste
  // de ce qui reste vide, pour ne plus jamais échouer en silence (cf. « Putréfier »).
  const MISSING_TYPES = new Set();
  function fillTypes(db) {
    const TY = (typeof window !== 'undefined' && window.MT && window.MT.CardTypes) || null;
    let n = 0;
    for (const k of Object.keys(db || {})) {
      const d = db[k]; if (!d || typeof d !== 'object') continue;
      if (String(d.type || '').trim()) continue;
      const t = TY ? (TY.byName(d.name) || TY.byName(d.nameFr) || '') : '';
      if (t) { d.type = t; n++; } else if (d.name) MISSING_TYPES.add(d.name);
    }
    return n;
  }
  const missingTypes = () => Array.from(MISSING_TYPES);
  function setCards(db) { EXTDB = db || {}; try { fillTypes(EXTDB); } catch (e) { /* jamais bloquant */ } }
  const fullDb = (db, key) => {
    const a = (db || {})[key]; if (a && a.type) return db;
    if (EXTDB[key] && (!a || !a.type)) return Object.assign({}, db || {}, EXTDB);
    return db;
  };
  const isType = (db, c, t) => new RegExp('\\b' + t + '\\b').test(info(fullDb(db, c && (c.copyOf || c.key)), c).type);
  // Type brut d'une carte, sans passer par info() ni son cache : cherche la fiche complète si besoin
  const typeOfCard = (db, c) => {
    if (!c) return '';
    if (c.faceDown && c.fdForest) return 'Land';
    if (c.faceDown) return 'Creature';
    const key = c.copyOf || c.key;
    const a = (db || {})[key] || {};
    const d = a.type ? a : (EXTDB[key] || a);
    return String(d.type || d.typeFr || d.typeLine || '');
  };
  const isCreature = (db, c) => isType(db, c, 'Creature');
  // Permanents en jeu (sans ceux « hors phase », traités comme s'ils n'existaient pas)
  function bfCards(s) { const out = []; for (const pid of s.order) for (const id of s.players[pid].zones.battlefield) if (s.cards[id] && s.cards[id].key && !s.cards[id].phased) out.push(s.cards[id]); return out; }

  // Effets continus (bonus, équipements, auras)
  let FX_IN = 0;
  function fx(s, c) {
    const r = { p: 0, t: 0, kw: {} };
    if (!c || !c.key || !s.players) return r;
    const cre = isCreature(s.db, c);
    // statiques actives depuis le cimetière (« As long as CARDNAME is in your graveyard and you control a Mountain, creatures you control have haste » — Anger)
    if (cre) for (const pid in s.players) {
      if (c.ctrl !== pid) continue;
      const gy = (s.players[pid].zones && s.players[pid].zones.graveyard) || [];
      for (const id of gy) {
        const g = s.cards[id]; if (!g) continue;
        for (const st of info(s.db, g).statics) {
          if (!st.gyKw) continue;
          if (!bfCards(s).some((o) => o.ctrl === pid && new RegExp(`\\b${st.gyKw.need}\\b`, 'i').test(info(s.db, o).type))) continue;
          r.kw[st.gyKw.kw] = true;
        }
      }
    }
    for (const o of bfCards(s)) {
      for (const st of info(s.db, o).statics) {
        let ok = false;
        if (st.scope === 'fg') {
          // évaluation sans récursion (un filtre peut demander les capacités d'une carte → fx)
          if (FX_IN) continue; FX_IN++;
          try {
            if (!fgValid(s, o, st.fg.Affected, { card: c }) || !fgCond(s, o, st.sc, st.fg, { ctrl: o.ctrl }, { me: o, src: o, lki: [] })) continue;
            // « AffectedX » se calcule par carte affectée (Moraug : +1/+0 par attaque de CETTE créature)
            const a = (v) => (v == null ? 0 : fgAmount(s, { ctrl: o.ctrl }, st.sc, v, { me: v === 'AffectedX' ? c : o, src: o, lki: [] }));
            if (cre) { r.p += a(st.fg.AddPower); r.t += a(st.fg.AddToughness); } for (const k of st.kw) r.kw[k] = true;
          } finally { FX_IN--; }
          continue;
        }
        if (st.proNotCmdr) { // « protection contre chaque couleur absente de l'identité de ton commandant » (Commander's Plate)
          if (o.attachedTo !== c.id) continue;
          const pz = s.players[o.ctrl]; const cols = new Set();
          for (const idc of (pz && pz.zones.command) || []) { const cc = s.cards[idc]; const d = cc && s.db[cc.key];
            for (const sm of String((d && d.cost) || '').matchAll(/\{([WUBRG])\}/g)) cols.add(sm[1]); }
          for (const col of ['W', 'U', 'B', 'R', 'G']) if (!cols.has(col)) r.kw['pro:' + col] = true;
          r.p += st.p || 0; r.t += st.t || 0;
          continue;
        }
        if (st.perKinds) { // « CARDNAME et la créature enchantée gagnent +N/+N par créature et par aura » (Eidolon of Countless Battles)
          const concerne = o === c || (st.alsoAttached && o.attachedTo === c.id);
          if (!concerne) continue;
          let nP = 0, nT = 0;
          for (const kd of st.perKinds) { const k = bfCards(s).filter((x) => x.ctrl === o.ctrl && (/^permanent$/i.test(kd.f) || matchF(s, x, kd.f))).length; nP += kd.p * k; nT += kd.t * k; }
          r.p += nP; r.t += nT; for (const k of st.kw || []) r.kw[k] = true;
          continue;
        }
        if (st.scope === 'att') ok = o.attachedTo === c.id;
        else if (!cre) ok = false;
        else if (st.scope === 'you') ok = o.ctrl === c.ctrl && !(st.other && o === c) && (!st.sub || (/^non-/.test(st.sub) ? !new RegExp('\\b' + st.sub.slice(4) + '\\b', 'i').test(info(s.db, c).type) : new RegExp('\\b' + st.sub + '\\b', 'i').test(info(s.db, c).type)));
        else if (st.scope === 'opp') ok = o.ctrl !== c.ctrl;
        else if (st.scope === 'all') ok = true;
        if (ok && st.withKw) ok = !!(info(s.db, c).kw[st.withKw] || (c.kwTemp || {})[st.withKw]);
        if (ok && st.attCond) ok = bfCards(s).some((o2) => o2.attachedTo === c.id); // « créatures enchantées ou équipées »
        if (ok && st.withCounters) ok = Object.keys(c.counters || {}).some((k) => (c.counters[k] || 0) > 0); // « avec des marqueurs »
        if (ok && st.minLife != null) ok = ((s.players[c.ctrl] || {}).life || 0) >= st.minLife; // « As long as you have 30 or more life » (Caduceus)
        if (ok && st.notOwned) ok = c.owner !== c.ctrl; // « Each creature you control but don't own » (Don Andres)
        if (ok && st.faceDownOnly) ok = !!c.faceDown; // « Face-down creatures get +1/+1 » (Ixidor)
        if (ok && st.condBlocking) { // « as long as it's blocking or blocked by … » (Sting)
          const cb0 = s.combat || {};
          const foes = [];
          if (cb0.blockers && cb0.blockers[c.id]) foes.push(cb0.blockers[c.id]); // je suis bloquée par …
          for (const atk of Object.keys(cb0.blockers || {})) if (cb0.blockers[atk] === c.id) foes.push(atk); // je bloque …
          if (cb0.extra) for (const atk of Object.keys(cb0.extra)) if ((cb0.extra[atk] || []).includes(c.id)) foes.push(atk);
          ok = foes.some((id) => { const o3 = s.cards[id]; return o3 && (!st.condBlocking.length || st.condBlocking.some((f) => matchF(s, o3, f))); });
        }
        if (!ok) continue;
        if (st.setP != null) { r.setP = st.setP; r.setT = st.setT; }
        if (st.perOwnCtr) { // « Creatures you don't control get -1/-1 for each slime counter on them » (Toxrill)
          const n = (c.counters || {})[st.perOwnCtr] || 0;
          r.p += st.p * n; r.t += st.t * n; for (const k of st.kw) r.kw[k] = true; continue;
        }
        if (st.perAtt) { // « +2/+0 pour chaque équipement attaché »
          const n = bfCards(s).filter((o2) => o2.attachedTo === c.id).length;
          r.p += st.p * n; r.t += st.t * n; for (const k of st.kw) r.kw[k] = true; continue;
        }
        r.p += st.p; r.t += st.t; for (const k of st.kw) r.kw[k] = true; for (const k of st.lose || []) r.kw[k] = false;
      }
    }
    // Emblèmes à statique continue (fgCont)
    if (!FX_IN) for (const id of s.fgEmb || []) { const e = s.cards[id]; for (const st of (e && e.fgCont) || []) {
      FX_IN++; let ok; try { ok = fgValid(s, e, st.Affected, { card: c }); } finally { FX_IN--; } if (!ok) continue;
      if (cre) { r.p += +(st.AddPower || 0); r.t += +(st.AddToughness || 0); } if (st.AddKeyword) for (const k of String(st.AddKeyword).split(' & ')) r.kw[k.trim().toLowerCase()] = true;
    } }
    return r;
  }
  // Force / endurance fixées par une statique Forge (CDA de la carte, ou « base power and toughness N/N »)
  function fgSetPT(s, c) {
    if (FX_IN || !s.players || !s.order) return null; let r = null; FX_IN++;
    try {
      for (const st of info(s.db, c).statics) if (st.scope === 'fgcda' && st.fg.CharacteristicDefining === 'True') {
        const a = (v) => fgAmount(s, { ctrl: c.ctrl }, st.sc, v, { me: c, src: c, lki: [] }); r = r || {};
        if (st.fg.SetPower) r.p = a(st.fg.SetPower); if (st.fg.SetToughness) r.t = a(st.fg.SetToughness);
      }
      if (zoneOf(s, c.id) === 'battlefield') for (const o of bfCards(s)) for (const st of info(s.db, o).statics) if (st.scope === 'fgcda' && st.fg.CharacteristicDefining !== 'True' && fgValid(s, o, st.fg.Affected, { card: c })) {
        r = r || {}; if (st.fg.SetPower) r.p = +st.fg.SetPower; if (st.fg.SetToughness) r.t = +st.fg.SetToughness;
      }
    } finally { FX_IN--; }
    return r;
  }
  // Ward accordé par une statique Forge (« Other creatures you control have ward {1} »)
  function fgWard(s, c) {
    if (c.cloaked && c.faceDown) return { k: 'ward', cost: '{2}' }; // voilé (Cloak)
    for (const o of bfCards(s)) for (const st of info(s.db, o).statics) if (st.wardX && fgValid(s, o, st.fg.Affected, { card: c })) {
      const x = ((s.players[o.ctrl] || {}).pc || {}).xp || 0; // marqueurs d'expérience du contrôleur
      if (x > 0) return Object.assign({ k: 'ward' }, { cost: '{' + x + '}' });
    }
    for (const o of bfCards(s)) for (const st of info(s.db, o).statics) if (st.ward && fgValid(s, o, st.fg.Affected, { card: c }) && fgCond(s, o, st.sc, st.fg, { ctrl: o.ctrl }, { me: o, src: o, lki: [] })) return Object.assign({ k: 'ward' }, st.ward);
    return null;
  }
  // Interdiction de lancer (CantBeCast) : raison, ou null
  // Statique Forge simple (scope 'fg:<Mode>') qui s'applique à la carte c ou au joueur pid
  function fgStat(s, mode, o2) {
    for (const o of bfCards(s)) for (const st of info(s.db, o).statics) {
      if (st.scope !== 'fg:' + mode) continue; const p = st.fg;
      if (p.Caster === 'You' && o2.pid != null && o2.pid !== o.ctrl) continue;
      if (p.Activator && o2.pid != null && !fgValid(s, o, p.Activator, { pid: o2.pid })) continue;
      if ((p.ForCost === 'True' && !o2.cost) || (p.ForCost === 'False' && o2.cost)) continue; // seulement pour payer un coût (ou jamais pour un coût)
      { const tc = o2.trig != null ? (o2.trig ? o2.trigCtrl : null) : (s.resTrig != null ? s.resTrig : null); // cause : capacité déclenchée (contrôleur) ou non
        if (p.ValidCause === 'Triggered.YouCtrl' && tc !== o.ctrl) continue; if (p.ValidCause === 'Spell,Activated' && tc != null) continue; }
      if (p.CounterType && p.CounterType !== o2.ctr) continue; // « can't have -1/-1 counters / can't get poison counters »
      if (p.DrawLimit != null && (o2.drawn || 0) < +p.DrawLimit) continue; // « can't draw more than one card each turn »
      if (o2.card && !p.ValidCard && !p.ValidCreature && (p.ValidPlayer || p.Player || p.ValidTarget)) continue; // statique de joueur : pas pour une carte
      if (!fgValid(s, o, p.ValidCard || p.ValidCreature || p.ValidPlayer || p.Player || p.ValidTarget || (o2.card ? 'Card' : 'Player'), o2.card ? { card: o2.card } : { pid: o2.pid })) continue;
      if (!fgCond(s, o, st.sc, p, { ctrl: o.ctrl }, { me: o, src: o, lki: [] })) continue;
      return o;
    }
    return null;
  }
  // Statiques Forge d'une portée qui touchent la carte c (Affected + condition) : [[source, statique]]
  function fgAff(s, scope, c) { const out = []; if (!s.players || !s.order) return out; for (const o of bfCards(s)) for (const st of info(s.db, o).statics)
    if (st.scope === scope && (!st.fg.Affected || fgValid(s, o, st.fg.Affected, { card: c })) && fgCond(s, o, st.sc, st.fg, { ctrl: o.ctrl }, { me: o, src: o, lki: [] })) out.push([o, st]); return out; }
  // Provocations : effets ponctuels (c.goads) + statiques « is goaded » (Forge Goad$ True, 701.15)
  const goadsOf = (s, c) => (c.goads || []).concat(fgAff(s, 'fg', c).filter(([, st]) => st.fg.Goad === 'True').map(([o]) => ({ by: o.ctrl })))
    .concat((() => { try { return (fx(s, c).kw || {}).goaded ? [{ by: (bfCards(s).find((o) => o.attachedTo === c.id) || {}).ctrl || null }] : []; } catch (e) { return []; } })()); // « is goaded » (Œil de Nidhogg)
  // Toutes les statiques Forge simples d'un mode dont la condition est remplie : [[source, paramètres]]
  function fgStatsAll(s, mode) { const out = []; for (const o of bfCards(s)) for (const st of info(s.db, o).statics) if (st.scope === 'fg:' + mode && fgCond(s, o, st.sc, st.fg, { ctrl: o.ctrl }, { me: o, src: o, lki: [] })) out.push([o, st.fg, st.sc]); return out; }
  const fgForPid = (s, mode, pid) => fgStatsAll(s, mode).filter(([o, p]) => fgValid(s, o, p.ValidPlayer || 'You', { pid }));
  const fgConv = (s, pid, c, sa) => fgStatsAll(s, 'ManaConvert').some(([o, p]) => fgValid(s, o, p.ValidPlayer || 'Player', { pid }) && (!p.ValidCard || fgValid(s, o, p.ValidCard, { card: c })) && (!p.ValidSA || p.ValidSA === sa));
  function fgNoCast(s, pid, c) {
    for (const o of bfCards(s)) for (const st of info(s.db, o).statics) {
      if (st.scope !== 'fgnc') continue; const p = st.fg; const cs = p.Caster || 'Player';
      if ((cs === 'You' && pid !== o.ctrl) || (/Opponent/.test(cs) && pid === o.ctrl)) continue;
      if (p.Condition === 'PlayerTurn' && s.turn.pid !== o.ctrl) continue;
      if (p.Origin && !String(p.Origin).split(',').some((z) => z.trim().toLowerCase() === (St().locate(s, c.id) || {}).zone)) continue; // Grafdigger's Cage : seulement depuis ces zones
      if (!fgValid(s, o, p.ValidCard || 'Card', { card: c }) || !fgCond(s, o, st.sc, p, { ctrl: o.ctrl }, { me: o, src: o, lki: [] })) continue;
      if (p.NumLimitEachTurn) { const T = s.castsT && s.turn && s.castsT.n === s.turn.n ? s.castsT : { ids: [], by: [] }; const k = T.ids.filter((x, j) => (T.by || [])[j] === pid && s.cards[x] && fgValid(s, o, p.ValidCard || 'Card', { card: s.cards[x] })).length;
        if (k < +p.NumLimitEachTurn) continue; return `${St().cardName(s, o)} : pas plus de ${p.NumLimitEachTurn} sort(s) de ce genre par tour.`; }
      if (p.OnlySorcerySpeed === 'True') { if (s.turn.pid === pid && /^main/.test(s.turn.step) && !s.stack.length) continue; return `${St().cardName(s, o)} : seulement quand tu pourrais lancer un rituel.`; }
      return `${St().cardName(s, o)} empêche de lancer ce sort.`;
    }
    return null;
  }
  // c a-t-il la protection contre la carte src ? (blessures prévenues, pas bloqué par, pas ciblé par)
  function protects(s, c, src) {
    if (!c || !src || !src.key) return false;
    // Protection contre un type choisi (« You and creatures you control have protection from the chosen card type »)
    for (const o of bfCards(s)) for (const st of info(s.db, o).statics) if (st.proChosen && o.chosenType
      && fgValid(s, o, st.fg.Affected, { card: c }) && isType(s.db, src, o.chosenType)) return true;
    const k = kwOf(s, c); if (!Object.keys(k).some((x) => /^pro:/.test(x))) return false;
    if (k['pro:all'] || (k['pro:creatures'] && isCreature(s.db, src))) return true;
    const cols = permColors(s, src);
    if (Object.keys(k).some((x) => k[x] && /^pro:t:/.test(x) && isType(s.db, src, x.slice(6)))) return true;
    return (k['pro:C'] && !cols.length) || (k['pro:multi'] && cols.length > 1) || (k['pro:colors'] && cols.length > 0) || cols.some((x) => k['pro:' + x]);
  }
  function giveProt(c, cols, perm) { const add = {}; for (const x of cols) if (x) add['pro:' + x] = true; if (perm) c.permKw = Object.assign({}, c.permKw, add); else c.kwTemp = Object.assign({}, c.kwTemp, add); }
  // Détacher un équipement / une aura de son porteur (Akiri, « unattach »)
  function ldetach(s, pid, c) { if (!c) return; const host = c.attachedTo && s.cards[c.attachedTo]; c.attachedTo = null; L(s, pid, `§0 est détaché${host ? ' de §1' : ''}.`, host ? [c.key, host.key] : [c.key]); }
  function kwOf(s, c) {
    const lk = {}; for (const m of c.lmods || []) for (const k of m.kw || []) lk[k] = true;
    // Mots-clés accordés par une statique de texte (équipement, aura) : lus via fx(); FX_IN évite la récursion
    if (!FX_IN && s.players && s.order && c && c.id) { try { const fr = fx(s, c); if (fr && fr.kw) for (const k in fr.kw) lk[k] = true; } catch (e) {} } for (const k in c.counters || {}) if (c.counters[k] > 0 && KW.includes(k)) lk[k] = true; /* marqueurs mot-clé (122.1b) */ return Object.assign({}, info(s.db, c).kw, fx(s, c).kw, c.permKw || {}, lk, c.kwTemp || {}); }
  // « … with toughness greater than its power assigns combat damage equal to its toughness » (Ghalta the Immovable)
  function toughDmgStatic(s, c) {
    if (!c || !s.players) return false;
    const v = pt(s, c); // appelé depuis les blessures de combat : fx n'est pas actif, pas de récursion
    if (v.t <= v.p) return false;
    for (const o of bfCards(s)) {
      if (o.ctrl !== c.ctrl) continue;
      if (info(s.db, o).statics.some((x) => x.toughGtPow)) return true;
    }
    return false;
  }
  // Force/endurance d'une créature face cachée : base 2/2 + statiques « face cachée +X/+Y » + marqueurs
  function faceDownPT(s, c) {
    let p = 2, t = 2;
    for (const o of bfCards(s)) {
      if (!o || o.ctrl !== c.ctrl) continue;
      for (const st of (info(s.db, o).statics || [])) if (st && st.faceDownOnly) { p += Number(st.p) || 0; t += Number(st.t) || 0; }
    }
    const plus = Number((c.counters || {})['+1/+1'] || 0), minus = Number((c.counters || {})['-1/-1'] || 0);
    p += plus - minus; t += plus - minus;
    return { p, t };
  }
  function pt(s, c) {
    const i = info(s.db, c);
    let p = num(i.power), t = num(i.toughness);
    const f = fx(s, c);
    const sp = fgSetPT(s, c); if (sp) { if (sp.p != null) p = sp.p; if (sp.t != null) t = sp.t; }
    if (c.setT != null) t = c.setT; // endurance fixée par un effet (Arbre de la rédemption…)
    if (c.setP != null) p = c.setP;
    // « base power and toughness N/N » d'une aura / d'un équipement : remplace la valeur de base, les marqueurs s'ajoutent
    if (f.setP != null) p = f.setP;
    if (f.setT != null) t = f.setT;
    const d = ((c.counters || {})['+1/+1'] || 0) - ((c.counters || {})['-1/-1'] || 0);
    p += d; t += d;
    for (const k in c.counters || {}) { const m = /^([+-]\d+)\/([+-]\d+)$/.exec(k); if (m && k !== '+1/+1' && k !== '-1/-1') { p += +m[1] * c.counters[k]; t += +m[2] * c.counters[k]; } } // +2/+1, +1/+2, +1/+0…
    for (const m of (c.mods || []).concat(c.lmods || [])) { p += m.p || 0; t += m.t || 0; }
    p += f.p; t += f.t;
    // Omnath, Locus of the Void : « CARDNAME gets +1/+1 for each unspent mana you have » (pas de script Forge)
    if (/gets \+1\/\+1 for each unspent mana you have/i.test(i.text || '')) {
      const pool = (s.players[c.ctrl] || {}).pool || {};
      const tot = ['W', 'U', 'B', 'R', 'G', 'C'].reduce((a, k) => a + (pool[k] || 0), 0);
      p += tot; t += tot;
    }
    return { p, t, base: i.power != null };
  }

  // Filtre du type « creature », « green creature », « noncreature », « instant and sorcery »
  const COLW = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
  function matchF(s, c, f) {
    f = String(f || '').toLowerCase().replace(/\b(a|an)\b/g, '').trim();
    if (!f) return true;
    const i = info(s.db, c);
    if (/ (and|or) /.test(f)) return f.split(/ (?:and|or) /).some((x) => matchF(s, c, x));
    return f.split(/\s+/).every((w) => {
      w = w.replace(/^[,.;:]+|[,.;:]+$/g, ''); if (!w) return true;
      let neg = false;
      if (w.startsWith('non')) { neg = true; w = w.slice(3).replace(/^-/, ''); }
      let ok;
      if (COLW[w]) ok = String(i.cost || '').toUpperCase().includes(COLW[w]);
      else if (w === 'colorless') ok = !/[WUBRG]/.test(String(i.cost || '').toUpperCase());
      else if (w === 'permanent' || w === 'permanents') ok = !/\b(Instant|Sorcery)\b/.test(i.type);
      else if (w === 'card' || w === 'cards') ok = true;
      else {
        ok = new RegExp('\\b' + w.replace(/s$/, '') + 's?\\b', 'i').test(i.type);
        // Changelin : tous les types de créature
        if (!ok && /^[a-z]+$/.test(w) && !/^(creature|artifact|enchantment|land|planeswalker|instant|sorcery|battle|legendary|basic|token|snow|tribal|kindred)s?$/.test(w) && /\bCreature\b/.test(i.type) && /^Changeling(?: \(|$)/im.test(i.text)) ok = true;
      }
      return neg ? !ok : ok;
    });
  }
  // Règles modifiées pour un joueur, d'après les permanents en jeu.
  // Statiques « fgmay » actives : [source, paramètres, script, index] (sur le champ, ou dans le cimetière / l'exil si EffectZone le dit)
  function fgMays(s) { const out = []; const zs = (o, z) => { const st = info(s.db, o).statics; st.forEach((x, j) => { if (x.scope === 'fgmay' && (x.fg.EffectZone || 'Battlefield') === z) out.push([o, x.fg, x.sc, j]); }); };
    for (const o of bfCards(s)) zs(o, 'Battlefield');
    for (const q of s.order || []) for (const z of ['graveyard', 'exile']) for (const id of s.players[q].zones[z]) { const o = s.cards[id]; const fs2 = o && String((s.db[o.key] || {}).forge || ''); if (fs2 && /MayPlay\$/.test(fs2) && new RegExp('EffectZone\\$ ' + (z === 'graveyard' ? 'Graveyard' : 'Exile')).test(fs2)) zs(Object.assign({}, o, { ctrl: o.owner }), z === 'graveyard' ? 'Graveyard' : 'Exile'); }
    return out; }
  function mayMark(s, pid, k) { const P = s.players[pid]; P.fgMayU = P.fgMayU || {}; const u = P.fgMayU[k]; P.fgMayU[k] = { t: s.turn.n, n: u && u.t === s.turn.n ? u.n + 1 : 1 }; }
  const topF0 = (a) => String(a).trim().replace(/TopLibrary\+?|\+TopLibrary/g, '').replace(/\.$/, '');
  function ruleMods(s, pid) {
    const r = { lands: 1, flash: [], nomax: false, maxHand: 7, gyLands: false, topLands: false, topAll: false, topSpells: [], fgTop: [], lookTop: false, revealTop: false, reduce: [], tax: [], free: [], gyCast: [], stash: [], noLegend: false, tokDouble: 0, landsAny: false, noCounter: [], src: [] };
    const p = s.players && s.players[pid]; if (!p) return r;
    r.lands += p.extraLands || 0;
    if (p.noMax) r.nomax = true; // effet permanent (Ancient Silver Dragon)
    if (p.extraLands) r.src.push({ k: 'land', txt: `+${p.extraLands} terrain(s) ce tour`, key: p.extraLandsKey });
    for (const c of bfCards(s)) {
      if (c.faceDown) continue;
      for (const m of info(s.db, c).rmods) {
        const mine = c.ctrl === pid;
        let used = true;
        switch (m.k) {
          case 'land': if (mine || m.all) r.lands += m.n; else used = false; break;
          case 'flash': if (mine) r.flash.push(m.f); else used = false; break;
          case 'nomax': if (mine || (m.who === 'Player') || (m.who === 'Opponent' && !mine)) r.nomax = true; else used = false; break;
          case 'maxhand': if (mine) r.maxHand = m.n; else used = false; break;
          case 'gyLands': case 'topLands': case 'topAll': case 'lookTop': case 'revealTop': if (mine) r[m.k] = true; else used = false; break;
          case 'topSpells': if (mine) r.topSpells.push(m.f); else used = false; break;
          case 'fgTop': if (mine) r.fgTop.push(Object.assign({ srcId: c.id }, m)); else used = false; break;
          case 'fgEscape': if (mine) (r.fgEscape = r.fgEscape || []).push(Object.assign({ srcId: c.id }, m)); else used = false; break;
          case 'free': if (mine) r.free.push(m.f); else used = false; break;
          case 'gyCast': if (mine) r.gyCast.push(Object.assign({ srcId: c.id, key: c.key }, m)); else used = false; break;
          case 'stash': if (mine) r.stash.push(m.counter); else used = false; break;
          case 'noLegend': if (mine) r.noLegend = true; else used = false; break;
          case 'tokDouble': if (mine) r.tokDouble++; else used = false; break;
          case 'ctrDouble': if (mine) { if (m.all) r.ctrAll = (r.ctrAll || 0) + 1; else r.ctrPlus = (r.ctrPlus || 0) + 1; } else used = false; break;
          case 'ctrPlusOne': if (mine) r.ctrPlusOne = (r.ctrPlusOne || 0) + 1; else used = false; break;
          case 'atkTax': if (mine) r.atkTax = (r.atkTax || 0) + m.n; else used = false; break;
          case 'riotAll': if (mine) r.riotAll = true; else used = false; break;
          case 'landsAny': if (mine) r.landsAny = true; else used = false; break;
          case 'landsUntapped': if (mine) r.landsUntapped = true; else used = false; break;
          case 'noCounter': if (mine) r.noCounter.push(m.f); else used = false; break;
          case 'reduce': {
            if (!mine && !m.all) { used = false; break; }
            if (m.chosen && !c.chosenType) { used = false; break; }
            const m2 = Object.assign({}, m, { srcId: c.id, f: m.chosen ? (m.f + ' ' + c.chosenType).trim() : m.f });
            r.reduce.push(m2); r.src.push({ k: m.k, key: c.key, id: c.id, m: m2 }); used = false; break;
          }
          case 'tax': if (!m.opp || !mine) r.tax.push(m.fg ? Object.assign({}, m, { srcId: c.id }) : m); else used = false; break;
          default: used = false;
        }
        if (used) r.src.push({ k: m.k, key: c.key, id: c.id, m });
      }
    }
    // Éminence : actif aussi depuis la zone de commandement.
    for (const id of p.zones.command || []) {
      const c = s.cards[id]; if (!c || !c.key) continue;
      for (const m of info(s.db, c).rmods) if (m.k === 'reduce' && m.emin) {
        const m2 = Object.assign({}, m, { srcId: c.id });
        r.reduce.push(m2); r.src.push({ k: m.k, key: c.key, id: c.id, m: m2 });
      }
    }
    if (r.topAll || r.topLands || r.topSpells.length || r.fgTop.length || fgMays(s).some(([o, p]) => o.ctrl === pid && p.AffectedZone === 'Library')) r.lookTop = true;
    return r;
  }

  // ---------- Mana ----------
  function parseCost(cost) {
    const r = { generic: 0, sym: [], x: 0 };
    for (const m of String(cost || '').matchAll(/\{([^}]+)\}/g)) {
      const t = m[1].toUpperCase();
      if (/^\d+$/.test(t)) r.generic += +t;
      else if (t === 'X') r.x++;
      else if (ALL5.includes(t) || t === 'C') r.sym.push({ o: [t] });
      else if (/^[WUBRG]\/[WUBRG]$/.test(t)) r.sym.push({ o: t.split('/') });
      else if (/^2\/[WUBRG]$/.test(t)) r.sym.push({ o: [t[2]], alt2: true });
      else if (/^[WUBRG]\/P$/.test(t)) r.sym.push({ o: [t[0]], life: true });
      else if (/^[WUBRG]\/[WUBRG]\/P$/.test(t)) r.sym.push({ o: [t[0], t[2]], life: true });
      else if (t === 'S') r.generic++;
    }
    return r;
  }
  function parseManaEffect(e) {
    const s0 = String(e).split('.')[0].trim();
    let m;
    if (/^add one mana of any (color|type)/i.test(s0)) return [ALL5.slice()];
    if ((m = s0.match(/^add (two|three) mana of any one color/i))) return Array.from({ length: m[1] === 'two' ? 2 : 3 }, () => ALL5.slice());
    if ((m = s0.match(/^add (two|three) mana in any combination of colors/i))) return Array.from({ length: m[1] === 'two' ? 2 : 3 }, () => ALL5.slice());
    m = s0.match(/^add ((?:\{[WUBRGC]\}(?:,? (?:or )?)?)+)$/i);
    if (!m) return null;
    const syms = [...m[1].matchAll(/\{([WUBRGC])\}/gi)].map((x) => x[1].toUpperCase());
    if (/ or /i.test(m[1])) return [syms];
    return syms.map((x) => [x]);
  }
  // Unités de mana que produit une source en s'engageant ({T}: Add …), ou null.
  // Couleurs d'un permanent (d'après son coût de mana, ou la couleur indiquée pour les jetons)
  function permColors(s, o) {
    if (o.faceDown) return []; // une carte face cachée n'a pas de coût de mana : elle est incolore
    if (o.tyMod && o.tyMod.col != null) return o.tyMod.col.split(''); // 613.1d : couleur fixée par un effet
    const d = s.db[o.key] || {}; const out = new Set(); if (/^Devoid\b/m.test(d.text || "")) return []; // 702.114 : incolore
    const cost = (o.back && d.faces && d.faces[1] ? d.faces[1].cost : d.cost) || '';
    for (const m of String(cost).matchAll(/\{([^}]+)\}/g)) for (const ch of m[1]) if ('WUBRG'.includes(ch)) out.add(ch);
    if (d.colors && typeof d.colors === 'string') for (const ch of d.colors.toUpperCase()) if ('WUBRG'.includes(ch)) out.add(ch);
    if (Array.isArray(d.colors)) for (const ch of d.colors) if ('WUBRG'.includes(ch)) out.add(ch);
    return [...out];
  }
  // Mana d'une source + mana en plus des permanents « Whenever you tap a Swamp for mana, add an additional {B} » (rmods tapBonus)
  function manaUnits(s, c) {
    const base = manaUnits0(s, c); if (!base || !s.players || !s.order) return base;
    let out = base;
    for (const o of bfCards(s)) if (!o.faceDown) for (const m of info(s.db, o).rmods) {
      if (m.k !== 'tapBonus') continue;
      if (m.who === 'ench' ? o.attachedTo !== c.id || !matchF(s, c, m.f) : (m.who === 'you' && o.ctrl !== c.ctrl) || !(/^permanent$/i.test(m.f) || matchF(s, c, m.f))) continue;
      const extra = m.add === 'same' ? (base.length === 1 ? Array.from({ length: m.n || 1 }, () => base[0].slice()) : m.n ? [].concat(...Array.from({ length: m.n }, () => base.map((u) => u.slice()))) : []) : m.add.map((u) => u.slice());
      if (extra.length) out = out.concat(extra);
    }
    return out;
  }
  function manaUnits0(s, c) {
    if (c && c.fdForest) return [['G']]; // face cachée « terrain Forêt » (Yedora) : {T} : ajouter {G}
    if (!c || !c.key || c.faceDown) return null;
    const i = info(s.db, c);
    // Gemstone Caverns : « Add {C}. If CARDNAME has a luck counter on it, instead add one mana of any color. »
    if (/luck counter/i.test(i.text) && /instead add one mana of any color/i.test(i.text)) {
      const has = ((c.counters || {}).luck || 0) > 0;
      return has ? [['W'], ['U'], ['B'], ['R'], ['G']] : [['C']];
    }
    // Lanterne chromatique : « Lands you control have "{T}: Add one mana of any color." »
    if (/\bLand\b/.test(i.type) && s.players && bfCards(s).some((o) => o.ctrl === c.ctrl && !o.faceDown && info(s.db, o).rmods.some((m) => m.k === 'landsAny'))) return [ALL5.slice()];
    if (/\bCreature\b/.test(i.type) && s.players && bfCards(s).some((o) => o.ctrl === c.ctrl && !o.faceDown && info(s.db, o).rmods.some((m) => m.k === 'creaturesAny'))) return [ALL5.slice()];
    // Tendre floraison, Ancien de Faeburrow : « For each color among permanents you control, add one mana of that color »
    if (/\{T\}: For each color among permanents you control, add one mana of that color/i.test(i.text)) {
      const cols = new Set();
      for (const o of bfCards(s)) if (o.ctrl === c.ctrl && !o.faceDown) for (const x of permColors(s, o)) cols.add(x);
      return cols.size ? [...cols].map((x) => [x]) : null;
    }
    { const rf = fgReflect(s, c); if (rf !== undefined) return rf; }
    if (i.manaU !== undefined) return fgManaMerge(s, c, i.manaU);
    let units = null; const single = new Set();
    for (const ab of i.acts) {
      if (!ab.mana || ab.cost.replace(/\s/g, '') !== '{T}') continue;
      const u = parseManaEffect(ab.effect); if (!u) continue;
      if (u.length === 1) u[0].forEach((x) => single.add(x)); else if (!units) units = u;
    }
    if (!units && /\bLand\b/.test(i.type)) {
      const bt = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' };
      for (const k in bt) if (new RegExp('\\b' + k + '\\b').test(i.type)) single.add(bt[k]);
    }
    if (!units && single.size) units = [[...single]];
    i.manaU = units;
    return fgManaMerge(s, c, units);
  }
  // Forge ManaReflected (« Add one mana of any type/color that a land you control / an opponent controls could produce ») : undefined si la carte n'en a pas
  let fgReflD = 0;
  function fgReflect(s, c) {
    const d = s.db[c.key] || {}; const m = /^A:AB\$\s*ManaReflected\b.*$/m.exec(d.forge || ''); if (!m || !s.players || !s.order) return undefined;
    const p = fgParams(m[0]); if (p.Cost !== 'T' || p.ReflectProperty !== 'Produce' || !/^(Color|Type)$/.test(p.ColorOrType || '') || !fgKnown(p.Valid || 'X')) return undefined;
    if (fgReflD > 2) return null; fgReflD++;
    const set = new Set();
    try { for (const o of bfCards(s)) if (o.id !== c.id && fgValid(s, c, p.Valid, { card: o })) for (const u of manaUnits(s, o) || []) for (const x of u) set.add(x); } finally { fgReflD--; }
    if (p.ColorOrType === 'Color') set.delete('C');
    return set.size ? [[...set]] : null;
  }
  // Forge ProduceMana (Mana Reflection ×2, Nyxbloom Ancient ×3) : le mana en plus va dans la réserve
  function manaMore(s, pid, c, cols) {
    const k = fgRepls(s, 'prodmana').filter(([o, q]) => o.ctrl === pid && fgValid(s, o, q.ValidCard || 'Permanent', { card: c })).reduce((a, [, , rp]) => a * rp.n, 1); if (k <= 1 || !cols || !cols.length) return;
    const p = s.players[pid]; p.pool = Object.assign(emptyPool(), p.pool || {}); for (const x of cols) if (p.pool[x] != null) p.pool[x] += k - 1;
    L(s, pid, `§0 produit ${k} fois plus de mana (+${cols.length * (k - 1)} en réserve).`, [c.key], 'tap');
  }
  // « expend N » (Forge ManaExpend) : N-ième mana dépensé pour des sorts ce tour
  function expend(s, pid, n) { const p = s.players[pid]; if (!p || !n || !s.turn) return; if (p.expT !== s.turn.n) { p.expT = s.turn.n; p.exp = 0; } const from = p.exp; p.exp += n; fire(s, 'F:ManaExpend', { pid, from, dmg: p.exp }); }
  // Capacités de mana accordées par une statique Forge (AddAbility « {T}: Add … »)
  function fgManaMerge(s, c, own) {
    if (!s.players || !s.order) return own;
    const G = new Set();
    for (const o of bfCards(s)) for (const st of info(s.db, o).statics) if (st.scope === 'fgmana' && fgValid(s, o, st.fg.Affected, { card: c }) && fgCond(s, o, st.sc, st.fg, { ctrl: o.ctrl }, { me: o, src: o, lki: [] })) st.cols.forEach((x) => G.add(x));
    if (!G.size) return own;
    if (!own) return [[...G]];
    return own.length === 1 ? [[...new Set([...own[0], ...G])]] : own;
  }
  const emptyPool = () => ({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 });
  function canTapForMana(s, c) {
    if (!c || c.tapped || !manaUnits(s, c)) return false;
    if (isCreature(s.db, c) && c.sick && !kwOf(s, c).haste) return false;
    return true;
  }
  // Calcule comment payer un coût. Renvoie {ok, taps, pool, life, leftover}.
  function planPay(s, pid, cost, x, extra, exclude) {
    const p = s.players[pid];
    const req = parseCost(cost);
    let generic = Math.max(0, req.generic + req.x * (x || 0) + (extra || 0));
    const pool = Object.assign(emptyPool(), p.pool || {});
    const units = [];
    const only = typeof exclude === 'function' ? exclude : null;
    if (!only) for (const k in pool) for (let n = 0; n < pool[k]; n++) units.push({ pool: k, o: [k] });
    for (const id of p.zones.battlefield) {
      const c = s.cards[id];
      if (!c || (only ? !only(id) : Array.isArray(exclude) ? exclude.includes(id) : id === exclude) || c.ctrl !== pid || !canTapForMana(s, c)) continue;
      manaUnits(s, c).forEach((o) => units.push({ src: id, o }));
    }
    const used = units.map(() => false);
    const assign = [];
    let life = 0, steps = 0;
    const syms = req.sym.slice().sort((a, b) => units.filter((u) => u.o.some((c) => a.o.includes(c))).length - units.filter((u) => u.o.some((c) => b.o.includes(c))).length);
    // Ordre d'utilisation : réserve, puis artefacts, puis terrains d'une seule couleur, de 2, de 3…, puis créatures.
    const srcRank = {};
    const rankOf = (id) => {
      if (srcRank[id] != null) return srcRank[id];
      const c = s.cards[id]; const i = info(s.db, c);
      let cols;
      if (/any color|any type|any combination of colors/i.test(i.text)) cols = 5;
      else {
        const set = new Set();
        for (const [t, col] of [['Plains', 'W'], ['Island', 'U'], ['Swamp', 'B'], ['Mountain', 'R'], ['Forest', 'G']]) if (new RegExp('\\b' + t + '\\b').test(i.type)) set.add(col);
        for (const line of i.text.split('\n')) if (/\bAdd\b/.test(line)) for (const m of line.matchAll(/\{([WUBRG])\}/g)) set.add(m[1]);
        cols = set.size;
      }
      // Par nombre de couleurs produites : à nombre égal, artefact « simple » d'abord, puis terrain, puis artefact
      // à effet en plus (sacrifice, perte de vie, blessures…) ; les créatures à mana en tout dernier.
      const cre = isCreature(s.db, c), land = isType(s.db, c, 'Land'), art = isType(s.db, c, 'Artifact');
      const side = i.text.split('\n').some((l) => /\bAdd\b/.test(l) && /Sacrifice|Pay \d+ life|pay \d+ life|damage|lose \d+ life|counter/i.test(l));
      const sub = cre ? 9 : art && !land && !side ? 0 : land ? 1 : art ? 2 : 3;
      return (srcRank[id] = (cre ? 100 : 0) + cols * 10 + sub);
    };
    const score = (u) => (u.pool ? 0 : 10 + rankOf(u.src) * 10) + u.o.length;
    function dfs(k) {
      if (++steps > 20000) return false;
      if (k === syms.length) return used.filter((v) => !v).length >= generic;
      const sym = syms[k];
      const cands = units.map((u, i) => i).filter((i) => !used[i] && units[i].o.some((c) => sym.o.includes(c))).sort((a, b) => score(units[a]) - score(units[b]));
      for (const i of cands) { used[i] = true; assign[k] = i; if (dfs(k + 1)) return true; used[i] = false; }
      if (sym.alt2) { generic += 2; assign[k] = -2; if (dfs(k + 1)) return true; generic -= 2; }
      if (sym.life) { life += 2; assign[k] = -1; if (dfs(k + 1)) return true; life -= 2; }
      return false;
    }
    if (!dfs(0)) return { ok: false };
    // Générique : réserve d'abord, puis sources déjà engagées, puis les moins utiles.
    const tapping = new Set(assign.filter((i) => i >= 0 && units[i].src).map((i) => units[i].src));
    const free = units.map((u, i) => i).filter((i) => !used[i]).sort((a, b) => {
      const A = units[a], B = units[b];
      const sa = (A.pool ? 0 : tapping.has(A.src) ? 1 : 2) * 100000 + (A.pool ? 0 : rankOf(A.src) * 10) + (A.o.length === 1 && A.o[0] === 'C' ? 0 : A.o.length);
      const sb = (B.pool ? 0 : tapping.has(B.src) ? 1 : 2) * 100000 + (B.pool ? 0 : rankOf(B.src) * 10) + (B.o.length === 1 && B.o[0] === 'C' ? 0 : B.o.length);
      return sa - sb;
    });
    for (let g = 0; g < generic; g++) { const i = free[g]; used[i] = true; if (units[i].src) tapping.add(units[i].src); }
    const poolUse = emptyPool();
    units.forEach((u, i) => { if (used[i] && u.pool) poolUse[u.pool]++; });
    const leftover = [];
    // need[src] : couleurs exigées de chaque source (symbole coloré ou mana laissé en réserve) → choix de la capacité de mana (manaRider)
    const need = {};
    const nd = (src, o) => (need[src] = need[src] || []).push(o);
    syms.forEach((sym, k) => { const u = units[assign[k]]; if (u && u.src) nd(u.src, sym.o.filter((c) => u.o.includes(c))); });
    units.forEach((u, i) => { if (!used[i] && u.src && tapping.has(u.src)) { leftover.push(u.o[0]); nd(u.src, [u.o[0]]); } });
    const cols = new Set(); syms.forEach((sym, k) => { const u = units[assign[k]]; if (u) cols.add(sym.o.find((x) => u.o.includes(x)) || u.o[0]); }); units.forEach((u, i) => { if (used[i] && !assign.includes(i)) cols.add(u.o[0]); });
    return { ok: true, taps: [...tapping], pool: poolUse, life, leftover, need, spent: used.filter(Boolean).length, cols: [...cols] };
  }
  function execPay(s, pid, plan) {
    const p = s.players[pid];
    p.pool = Object.assign(emptyPool(), p.pool || {});
    for (const k in plan.pool) p.pool[k] -= plan.pool[k];
    for (const id of plan.taps) tapSet(s, s.cards[id], true);
    for (const col of plan.leftover) p.pool[col]++;
    if (plan.life) { loseLife(s, pid, plan.life); paidLife(s, pid, plan.life); }
    for (const id of plan.taps) { manaRider(s, pid, s.cards[id], (plan.need || {})[id]); manaMore(s, pid, s.cards[id], ((plan.need || {})[id] || []).map((o) => o[0])); fire(s, 'F:TapsForMana', { card: s.cards[id], pid, produced: ((plan.need || {})[id] || []).map((o) => o[0]) }); }
    return plan.taps.map((id) => St().cardName(s, s.cards[id]));
  }
  // Suite d'une capacité de mana (« Add {G}{G}. You gain 2 life. » The Great Henge, painlands) : faite quand la carte est engagée pour du mana.
  // need = couleurs exigées de la carte ([[R,W],…]) : on prend une capacité qui les produit, sans suite si possible (painland → {C} pour le générique).
  const riderOf = (a) => { const r = String(a.effect || '').replace(/^Add [^.]*\.\s*/i, '').trim(); return r && !/^(Spend|Activate|This mana|If|Until)/i.test(r) ? r : ''; };
  function manaCols(a) {
    const add = (String(a.effect || '').match(/^Add [^.]*/i) || [''])[0];
    if (/any type/i.test(add)) return 'WUBRGC';
    if (/any color|any combination of colors|chosen color/i.test(add)) return 'WUBRG';
    return (add.match(/\{([WUBRGC])\}/g) || []).map((x) => x[1]).join('');
  }
  function manaRider(s, pid, c, need) {
    if (!c || !c.key) return;
    const ms = info(s.db, c).acts.filter((a) => a.mana); if (!ms.length) return;
    let a = ms[0];
    if (ms.length > 1) {
      const ok = ms.filter((m) => { const cs = manaCols(m); return (need || []).every((o) => !o.length || o.some((x) => cs.includes(x))); });
      a = (ok.length ? ok : ms).sort((x, y) => (riderOf(x) ? 1 : 0) - (riderOf(y) ? 1 : 0))[0];
    }
    const rest = riderOf(a); if (!rest) return;
    applyEffects(s, { kind: 'ability', ctrl: pid, key: c.key, srcId: c.id, targets: [], text: rest }, rest, c);
  }
  function addMana(s, pid, units, color) {
    const p = s.players[pid]; p.pool = Object.assign(emptyPool(), p.pool || {});
    const got = [];
    for (const u of units) { const col = color && u.includes(color) ? color : u[0]; p.pool[col]++; got.push('{' + col + '}'); }
    return got.join('');
  }
  function emptyPools(s) {
    const MT2 = { White: 'W', Blue: 'U', Black: 'B', Red: 'R', Green: 'G', Colorless: 'C' };
    for (const pid of s.order) { const p = s.players[pid]; const np = emptyPool(); let n = 0;
      const keep = s.phase === 'game' ? fgForPid(s, 'UnspentMana', pid) : [];
      // Omnath, Locus of the Void : « If you would lose unspent mana, that mana becomes colorless instead »
      const convTxt = s.phase === 'game' && bfCards(s).some((o) => o.ctrl === pid
        && /If you would lose unspent mana, that mana becomes colorless instead/i.test(info(s.db, o).text || '')) ? [null, null, { to: 'C' }] : null;
      const conv = convTxt || (s.phase === 'game' ? fgRepls(s, 'losemana').find(([o, q]) => fgValid(s, o, q.ValidPlayer, { pid })) : null);
      const fb = s.turn && /^(bcombat|attackers|blockers|fsdamage|damage|ecombat)$/.test(s.turn.step) ? p.fbKeep || 0 : 0; if (!fb) p.fbKeep = 0; // Firebending
      if (fb) { const k2 = Math.min(fb, (p.pool || {}).R || 0); np.R += k2; p.pool = Object.assign({}, p.pool, { R: ((p.pool || {}).R || 0) - k2 }); p.fbKeep = k2; }
      for (const k in np) { const v = (p.pool || {})[k] || 0; if (!v) continue;
        const ka = p.keepMana != null && s.turn && p.keepMana === s.turn.n; // Klauth : le mana reste
        if (ka || keep.some(([o, q]) => !q.ManaType || MT2[q.ManaType] === k)) np[k] += v; else if (conv) np[conv[2].to] += v; else n += v; }
      // Forge ManaBurn (Yurlok) : le mana non dépensé fait perdre autant de PV
      if (n > 0 && !p.lost && s.phase === 'game' && fgStat(s, 'ManaBurn', { pid })) { loseLife(s, pid, n); L(s, pid, `${pn(s, pid)} perd ${n} PV (mana non dépensé, brûlure de mana).`, [], 'life'); }
      p.pool = np; }
  }

  // ---------- Outils ----------
  const living = (s) => s.order.filter((pid) => s.players[pid].deck && !s.players[pid].lost);
  function nextLiving(s, pid) {
    const L2 = living(s); if (!L2.length) return pid;
    const i = s.order.indexOf(pid);
    for (let k = 1; k <= s.order.length; k++) { const q = s.order[(i + k) % s.order.length]; if (L2.includes(q)) return q; }
    return pid;
  }
  const L = (s, pid, msg, refs, kind) => St().log(s, pid, msg, refs, kind);
  const pn = (s, pid) => St().pn(s, pid);
  const zoneOf = (s, id) => { const l = St().locate(s, id); return l ? l.zone : null; };
  const pending = (s) => !!(s.choices && s.choices.length);
  function startPrio(s, pid) { s.prio = { pid: pid || s.turn.pid, passed: [] }; }
  function warn(s, pid, msg, refs) { L(s, pid, '⚠ ' + msg, refs || [], 'warn'); s.lastWarn = { pid, msg, t: Date.now() }; }
  const sorceryTime = (s, pid) => s.turn && s.turn.pid === pid && /^main/.test(s.turn.step) && !s.stack.length && !pending(s);

  // ---------- Choix (défausse, sacrifice) ----------
  function validFor(s, ch, c) {
    if (!c) return false;
    const loc = St().locate(s, c.id); if (!loc) return false;
    if (/[|]disc$/.test(ch.filter || '')) { if (loc.zone === 'hand' && loc.pid === ch.pid) return true; ch = Object.assign({}, ch, { filter: ch.filter.slice(0, -5) }); } // « sacrifice an artifact or discard a card »
    if (ch.kind === 'discard') return loc.zone === 'hand' && loc.pid === ch.pid && (ch.filter !== 'land' || isType(s.db, c, 'Land'));
    if (loc.zone !== 'battlefield' || c.ctrl !== ch.pid) return false;
    if (!ch.filter || ch.filter === 'permanent') return true;
    if (ch.filter === 'nonland permanent') return !isType(s.db, c, 'Land');
    return ch.filter.split(/\s+or\s+|\s*,\s*/).filter(Boolean).some((f) => isType(s.db, c, f.charAt(0).toUpperCase() + f.slice(1))); // « creature or planeswalker », « artifact, creature, … »
  }
  function candidates(s, ch) {
    const p = s.players[ch.pid];
    const ids = ch.kind === 'discard' ? p.zones.hand : bfCards(s).filter((c) => c.ctrl === ch.pid).map((c) => c.id).concat(/[|]disc$/.test(ch.filter || '') ? p.zones.hand : []);
    return ids.filter((id) => validFor(s, ch, s.cards[id]) && !(ch.kind === 'sacrifice' && info(s.db, s.cards[id]).rmods.some((mm) => mm.k === 'cantSac')) && !(ch.kind === 'sacrifice' && fgStat(s, 'CantSacrifice', { card: s.cards[id], cost: !!(ch.then && ch.then.op === 'abSac'), trig: ch.trigCtrl != null, trigCtrl: ch.trigCtrl })));
  }
  const CHV = { discard: 'défausse', sacrifice: 'sacrifie', bounce: 'renvoie en main' };
  const CHI = { discard: 'défausser', sacrifice: 'sacrifier', bounce: 'renvoyer en main' };
  function addChoice(s, pid, kind, n, filter, why, then) {
    s.choices = s.choices || [];
    s.nextCid = (s.nextCid || 0) + 1;
    const ch = { cid: 'h' + s.nextCid, pid, kind, n, filter: filter || null, why: why || '', then: then || null, trigCtrl: s.resTrig != null ? s.resTrig : null };
    const avail = candidates(s, ch).length;
    ch.n = Math.min(n, avail);
    if (ch.n <= 0) { if (then === 'cleanup') finishCleanup(s); return; }
    if (ch.n >= avail && !then) {
      // Pas de choix réel : on applique directement
      for (const id of candidates(s, ch).slice()) { const c = s.cards[id]; St().moveCard(s, pid, id, { zone: kind === 'bounce' ? 'hand' : 'graveyard' }, true); L(s, pid, `${pn(s, pid)} ${CHV[kind]} §0.`, [c.key]); if (kind === 'sacrifice') fire(s, 'F:Sacrificed', { pid, card: c }); if (kind === 'discard') fire(s, 'oppdiscard', { pid, card: c }); }
      return;
    }
    s.choices.push(ch);
    L(s, pid, `✋ ${pn(s, pid)} doit ${CHI[kind]} ${ch.n} ${kind === 'discard' ? 'carte(s)' : (ch.filter || 'permanent') + '(s)'}${why ? ' (' + why + ')' : ''}.`, [], 'manual');
  }
  function randomDiscard(s, pid, n) {
    const p = s.players[pid];
    for (let k = 0; k < n && p.zones.hand.length; k++) {
      const id = p.zones.hand[Math.floor(Math.random() * p.zones.hand.length)];
      const c = s.cards[id]; St().moveCard(s, pid, id, { zone: 'graveyard' }, true);
      L(s, pid, `${p.name} défausse §0 au hasard.`, [c.key]);
      fire(s, 'oppdiscard', { pid, card: c });
    }
  }
  function choose(s, pid, cid, id) {
    const ch = (s.choices || []).find((x) => x.cid === cid);
    if (!ch || ch.pid !== pid) return;
    const c = s.cards[id];
    if (!validFor(s, ch, c)) { warn(s, pid, 'Cette carte ne convient pas pour ce choix.'); return; }
    const abSac = ch.then && ch.then.op === 'abSac' ? ch.then : null;
    if (abSac && abSac.self === id) { warn(s, pid, 'Il faut sacrifier une autre carte.'); return; }
    if (abSac) { const v = pt(s, c); abSac.item.sacPow = (abSac.item.sacPow || 0) + v.p; abSac.item.sacTough = v.t; abSac.item.sacMV = (s.db[c.key] || {}).cmc || 0; }
    const inH = (St().locate(s, id) || {}).zone === 'hand';
    St().moveCard(s, pid, id, { zone: ch.kind === 'bounce' ? 'hand' : 'graveyard' }, true); ch.got = (ch.got || []).concat(id);
    L(s, pid, `${pn(s, pid)} ${inH ? CHV.discard : CHV[ch.kind]} §0.`, [c.key]);
    if (ch.kind === 'discard' || inH) fire(s, 'oppdiscard', { pid, card: c });
    if (ch.kind === 'sacrifice' && !inH) fire(s, 'F:Sacrificed', { pid, card: c });
    ch.n--;
    if (ch.n <= 0 || !candidates(s, ch).length) {
      s.choices = s.choices.filter((x) => x !== ch);
      if (ch.then === 'cleanup') finishCleanup(s);
      if (ch.then && ch.then.op === 'fgRest') fgDone(s, ch.then.g, ch.got || []);
      if (abSac) { pushItem(s, abSac.item); if (s.prio) startPrio(s, pid); }
      if (ch.then && ch.then.op === 'braids') braidsNext(s, ch.then.b, ch.got || []);
      if (ch.then && ch.then.op === 'connive') conniveEnd(s, ch.then, ch.got || []);
    }
  }
  // Effet Forge Play : lancer (ou jouer, pour un terrain) les cartes choisies ; o.free sans payer, o.exile en exil au lieu du cimetière
  function fgPlay(s, pid, ids, o) {
    for (const id of ids) {
      const c = s.cards[id]; if (!c || !St().locate(s, id)) continue;
      const n0 = s.stack.length; cast(s, pid, id, { free: o.free, force: true, byEffect: true });
      const it2 = s.stack.length > n0 ? s.stack[s.stack.length - 1] : null;
      if (it2 && it2.cardId === id && o.exile) it2.flashback = true;
      if (o.mem && s.cards[o.srcId]) s.cards[o.srcId].fgMem = (s.cards[o.srcId].fgMem || []).concat(id);
    }
  }
  // Manifester (701.40) : la carte arrive face cachée en créature 2/2
  function cloak(s, pid, id, src) { manifest(s, pid, id, src); const c = s.cards[id]; if (c) c.cloaked = true; L(s, pid, '(Voilé : protection (ward) {2}.)', [], 'sys'); }
  function manifest(s, pid, id, src) {
    const c = s.cards[id]; if (!c) return;
    c.faceDown = true; St().moveCard(s, pid, id, { zone: 'battlefield', pid }, true); c.faceDown = true; c.manifested = true; c.ctrl = pid; // face cachée avant d'arriver : pas de capacité d'arrivée
    L(s, pid, `${pn(s, pid)} manifeste une carte (créature 2/2 face cachée)${src ? ' (§0)' : ''}.`, src ? [src.key] : []);
  }
  // « Manifest dread » : regarder les deux cartes du dessus, en manifester une, l'autre au cimetière
  function manifestDread(s, pid, src) {
    const p = s.players[pid]; const lib = (p.zones.library || []).slice();
    if (!lib.length) return;
    if (lib.length === 1) { manifest(s, pid, lib[0], src); return; }
    const two = lib.slice(0, 2);
    addPick(s, pid, `Manifest dread : quelle carte garder face cachée ? (${two.map((id) => St().cardName(s, s.cards[id])).join(' / ')})`,
      two, { op: 'dreadPick', srcId: src ? src.id : null }, src ? src.key : null, 0);
  }
  // Engager / dégager un permanent : déclencheurs Forge Taps / Untaps (ex.attacker : engagé pour attaquer)
  // Forge RemoveCounter CantHappen (Fear of Sleep Paralysis)
  const ctrLocked = (s, c, k) => fgRepls(s, 'rmctr').some(([o, q]) => fgValid(s, o, q.ValidCard || 'Card', { card: c }) && (FG_CTR[q.ValidCounterType] || String(q.ValidCounterType).toLowerCase()) === k);
  function tapSet(s, c, v, ex) {
    if (!c) return; const was = !!c.tapped;
    if (was && !v && (c.counters || {}).stun > 0 && zoneOf(s, c.id) === 'battlefield') { // marqueur étourdissement : on en retire un au lieu de dégager
      if (!ctrLocked(s, c, 'stun')) { c.counters.stun--; if (!c.counters.stun) delete c.counters.stun; fire(s, 'F:CounterRemoved', { card: c, ctr: 'stun', dmg: 1 }); L(s, c.ctrl, `§0 reste engagé(e) : un marqueur étourdissement est retiré.`, [c.key], 'sys'); }
      return; }
    c.tapped = !!v; if (v && !was && s.players && zoneOf(s, c.id) === 'battlefield') (s.tapBatch = s.tapBatch || []).push(c.id);
    if (was !== !!v && zoneOf(s, c.id) === 'battlefield') fire(s, v ? 'F:Taps' : 'F:Untaps', Object.assign({ card: c, pid: c.ctrl }, ex || {}));
  }
  // Explorer (701.44) : révéler le dessus ; terrain → main ; sinon +1/+1 sur la créature et la carte peut aller au cimetière
  function explore(s, pid, c, again) {
    if (again == null) again = c ? fgRepls(s, 'explore').filter(([o, q]) => fgValid(s, o, q.ValidExplorer, { card: c })).reduce((a, [, , rp]) => a * rp.n, 1) - 1 : 0;
    const lib = s.players[pid].zones.library; if (!lib.length) { if (c && zoneOf(s, c.id) === 'battlefield') { addCtr(s, c, '+1/+1', 1); L(s, pid, `§0 explore (bibliothèque vide) : +1/+1.`, [c.key]); } if (c) fire(s, 'F:Explores', { pid, card: c }); if (again > 0) explore(s, pid, c, again - 1); return; }
    const top = s.cards[lib[0]];
    if (isType(s.db, top, 'Land')) { St().moveCard(s, pid, top.id, { zone: 'hand' }, true); L(s, pid, `${c ? '§0' : pn(s, pid)} explore : §1 (terrain) va dans la main.`, [c ? c.key : '', top.key]); }
    else {
      if (c && zoneOf(s, c.id) === 'battlefield') addCtr(s, c, '+1/+1', 1);
      L(s, pid, `${c ? '§0' : pn(s, pid)} explore : §1 révélée, +1/+1.`, [c ? c.key : '', top.key]);
      addAsk(s, pid, `Explorer : mettre ${St().cardName(s, top)} au cimetière ? (Non → reste sur le dessus)`, { op: 'exploreGy', id: top.id, again, cid: c ? c.id : null }, top.key);
    }
    if (c) fire(s, 'F:Explores', { pid, card: c, explored: top.id });
    if (again > 0 && isType(s.db, top, 'Land')) explore(s, pid, c, again - 1);
  }
  // Conspirer (701.50) : piocher N, défausser N ; un marqueur +1/+1 par carte non-terrain défaussée
  // Vote (Forge Vote) : chaque joueur vote à son tour (en commençant par le contrôleur), puis les options gagnantes sont faites
  function voteNext(s, v) {
    const me = s.cards[v.srcId]; const fe = me && fgEntry(s, v.it);
    if (v.i < v.voters.length) { addPick(s, v.voters[v.i], `Vote (${me ? St().cardName(s, me) : ''})${v.msg ? ' — ' + v.msg : ''}`, v.opts, { op: 'fgVote', v }, v.it.key, 0, v.labels); return; }
    const cnt = {}; for (const [, x] of v.votes) cnt[x] = (cnt[x] || 0) + 1; const max = Math.max(0, ...Object.values(cnt)); const win = v.opts.filter((x) => max > 0 && cnt[x] === max);
    L(s, v.it.ctrl, `🗳 Résultat du vote : ${win.map((x) => v.labels[v.opts.indexOf(x)]).join(', ')} (${max} voix).`, [], 'sys');
    fire(s, 'F:Vote', { pid: v.it.ctrl, votes: v.votes.slice() });
    if (!fe) return; const cx = { me, src: me, lki: v.lki || [], ti: v.ti || 0 };
    if (v.num) { for (const x of v.opts) if (cnt[x]) { me.fgSv = Object.assign({}, me.fgSv, { VoteNum: cnt[x] }); forgeRun(s, v.it, fe.sc, x, cx); } } // « for each death vote … for each taxes vote »
    else if (v.cards) { me.fgMem = win.slice(); if (v.sub) forgeRun(s, v.it, fe.sc, v.sub, cx); }
    else if (win.length > 1 && v.tied) forgeRun(s, v.it, fe.sc, v.tied, cx);
    else for (const x of win) forgeRun(s, v.it, fe.sc, x, cx);
    if (v.rest) forgeRun(s, v.it, fe.sc, v.rest, Object.assign(cx, { ok: false, opt: false }));
  }
  function connive(s, pid, c, n) {
    if (c && fgRepls(s, 'connive').some(([o, q]) => fgValid(s, o, q.ValidCard, { card: c }))) { St().draw(s, pid, 1); L(s, pid, `${pn(s, pid)} pioche une carte avant que §0 conspire.`, [c.key]); }
    const d = St().draw(s, pid, n || 1);
    L(s, pid, `${c ? '§0' : pn(s, pid)} conspire : ${pn(s, pid)} pioche ${d} carte(s).`, [c ? c.key : '']);
    addChoice(s, pid, 'discard', n || 1, null, 'conspiration' + (c ? ' de ' + St().cardName(s, c) : ''), { op: 'connive', id: c && c.id, pid });
  }
  function conniveEnd(s, t, got) {
    const c = t.id && s.cards[t.id]; const k = got.filter((id) => s.cards[id] && !isType(s.db, s.cards[id], 'Land')).length;
    if (c && k && zoneOf(s, c.id) === 'battlefield') { addCtr(s, c, '+1/+1', k); L(s, t.pid, `§0 reçoit ${k} marqueur(s) +1/+1 (conspiration).`, [c.key]); }
    if (c) fire(s, 'F:Connive', { pid: t.pid, card: c });
  }

  // ---------- Pile ----------
  // Copie d'un sort sur la pile (mêmes cibles, modifiables avec « Changer les cibles ») ; une copie n'a pas de carte.
  function copySpell(s, pid, src, n) {
    if (!src || src.kind !== 'spell') return;
    n = (n || 1) + fgRepls(s, 'copy').filter(([o]) => o.ctrl === pid).length; // Twinning Staff
    for (let k = 0; k < (n || 1); k++) {
      const cp = pushItem(s, { kind: 'spell', copy: true, cardId: null, key: src.key, ctrl: pid, text: src.text, x: src.x, nT: src.nT || 0, needT: !!src.nT && !(src.targets || []).length, from: 'copy', kicked: src.kicked, half: src.half, targets: (src.targets || []).map((t) => Object.assign({}, t)) });
      if (src.modeSel) { cp.modeSel = src.modeSel.slice(); cp.tText = src.tText; }
      if (s.cards[src.cardId]) fire(s, 'F:SpellCopy', { pid, item: cp, card: s.cards[src.cardId] });
    }
    L(s, pid, `${pn(s, pid)} copie §0${(n || 1) > 1 ? ' ' + n + ' fois' : ''}${src.nT ? ' (cibles modifiables)' : ''}.`, [src.key]);
  }
  function pushItem(s, item) {
    s.nextSid = (s.nextSid || 0) + 1;
    item.sid = 's' + s.nextSid;
    item.targets = item.targets || [];
    s.stack.push(item);
    if (!item.dry && !item.op && !item.modeSel && item.from !== 'copy' && item.text && item.kind !== 'mana') castMode(s, item);
    return item;
  }
  // Bloc modal d'un texte : « Choose one — • … », Spree (+ {coût} — …), Tiered (• Nom — {coût} — …), Escalate
  function modeSpec(text) {
    const lines = String(text || '').split('\n').map((l) => l.trim());
    const spree = lines.some((l) => /^Spree\b/i.test(l)), tier = lines.some((l) => /^Tiered\b/i.test(l)); const esc = (lines.find((l) => /^Escalate (\{[^}]+\})+/i.test(l)) || '').match(/^Escalate ((?:\{[^}]+\})+)/i);
    let ci = lines.findIndex((l) => /^choose (one or both|one or more|any number|up to one|up to two|one|two|three)\b/i.test(l)); const mcost = [];
    let bullets = ci >= 0 ? lines.slice(ci + 1).filter((l) => /^•/.test(l)).map((l) => l.replace(/^•\s*/, '').replace(/^[A-Z][^—.:]{1,40} — /, '')) : [];
    if (spree) { ci = lines.findIndex((l) => /^Spree\b/i.test(l)); bullets = lines.filter((l) => /^\+ (\{[^}]+\})+ — /.test(l)).map((l) => { const m = l.match(/^\+ ((?:\{[^}]+\})+) — (.*)$/); mcost.push(m[1]); return m[2]; }); } // 702.172
    if (tier) { ci = lines.findIndex((l) => /^Tiered\b/i.test(l)); bullets = lines.filter((l) => /^• .+? — (\{[^}]+\})+ — /.test(l)).map((l) => { const m = l.match(/^• .+? — ((?:\{[^}]+\})+) — (.*)$/); mcost.push(m[1]); return m[2]; }); } // 702.183a
    const NW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }; const rep = lines.some((l) => /You may choose the same mode more than once/i.test(l));
    const mset = (w, budget, exact) => { const out = []; const go = (k0, left, cur) => { if (cur.length && (!exact || cur.length === exact)) out.push(cur); if (exact && cur.length >= exact) return; for (let k = k0; k < w.length; k++) if (w[k] <= left) go(k, left - w[k], cur.concat(k)); }; go(0, budget, []); return out; };
    const pw = lines.findIndex((l) => /^Choose up to (\w+) \{P\} worth of modes/i.test(l));
    if (pw >= 0) { const B = NW[lines[pw].match(/^Choose up to (\w+)/i)[1].toLowerCase()] || +lines[pw].match(/^Choose up to (\w+)/i)[1] || 0; const pb = lines.filter((l) => /^(\{P\})+ — /.test(l)).map((l) => l.match(/^((?:\{P\})+) — (.*)$/));
      if (!B || pb.length < 1) return null; const w = pb.map((m) => m[1].length / 3); // 700.2i : pattes
      return { bullets: pb.map((m) => m[2]), mcost: [], esc: null, how: 'paw', howFr: `des modes pour ${B} 🐾 au plus (un mode peut être pris plusieurs fois)`, sets: mset(w, B, 0) }; }
    if (ci < 0 || bullets.length < 2) return null;
    const how = spree ? 'one or more' : tier ? 'one' : lines[ci].match(/^choose (one or both|one or more|any number|up to one|up to two|one|two|three)/i)[1].toLowerCase();
    const n = bullets.length, all = [];
    for (let mask = 1; n <= 5 && mask < (1 << n); mask++) { const ix = []; for (let k = 0; k < n; k++) if ((mask >> k) & 1) ix.push(k); all.push(ix); }
    let sets = how === 'one' || how === 'up to one' ? bullets.map((_, k) => [k]) : how === 'up to two' ? all.filter((x) => x.length <= 2) : how === 'two' ? all.filter((x) => x.length === 2) : how === 'three' ? all.filter((x) => x.length === 3) : all;
    if (rep && NW[how]) sets = mset(bullets.map(() => 1), NW[how], NW[how]); // 700.2d : même mode plusieurs fois
    if (!sets.length) sets = bullets.map((_, k) => [k]);
    return { bullets, mcost, esc, how, sets };
  }
  function modeCost(ms, x) { return (ms.mcost.length ? x.map((k) => ms.mcost[k] || '').join('') : '') + (ms.esc ? ms.esc[1].repeat(Math.max(0, x.length - 1)) : ''); }
  function modeLabels(s, it, ms, sets) { const d = s.db[it.key] || {}; const n = ms.bullets.length;
    const frB = String(d.textFr || '').split('\n').map((l) => l.trim()).filter((l) => /^•/.test(l)).map((l) => l.replace(/^•\s*/, ''));
    const lab = (k) => (frB.length === n ? frB[k] : ms.bullets[k].replace(/CARDNAME/g, '~'));
    return sets.map((x) => x.map(lab).join('  +  ') + (modeCost(ms, x) ? ' (' + modeCost(ms, x) + ')' : '')); }
  const MODE_FR = { one: 'un mode', two: 'deux modes', three: 'trois modes', 'one or both': 'un mode ou les deux', 'one or more': 'un ou plusieurs modes', 'any number': 'les modes voulus', 'up to one': 'au plus un mode', 'up to two': 'jusqu’à deux modes' };
  function castMode(s, it) { const ms = modeSpec(it.text); if (!ms) return;
    let sets = ms.sets; if (ms.mcost.length || ms.esc) sets = sets.filter((x) => !modeCost(ms, x) || planPay(s, it.ctrl, modeCost(ms, x), 0, 0).ok);
    if (!sets.length) { L(s, it.ctrl, `Aucun mode payable pour §0.`, [it.key], 'warn'); return; }
    it.modePend = true; it.needT = false;
    addPick(s, it.ctrl, `${St().cardName(s, { key: it.key })} : choisis ${MODE_FR[ms.how] || ms.howFr}`, sets.map((x) => x.join(',')), { op: 'castMode', sid: it.sid, costs: sets.map((x) => modeCost(ms, x)) }, it.key, null, modeLabels(s, it, ms, sets)); }
  // Cibles à choisir au lancement (les cartes ciblées dans un cimetière se choisissent à la résolution).
  // Cible légale ? « target creature », « target artifact or enchantment », « target nonland permanent », « any target »…
  // Retourne false seulement si AUCUN « target … » du texte n'accepte cette cible (dans le doute : légale).
  const PTYPES = ['creature', 'artifact', 'enchantment', 'land', 'planeswalker', 'battle'];
  // Capacité « pour chaque adversaire » : la cible doit être contrôlée par cet adversaire
  const ownerTOk = (s, it, t) => !it.tOwner || !t || !t.id || (s.cards[t.id] || {}).ctrl === it.tOwner;
  // Type d'une carte ramené en anglais minuscule, accents retirés (« Créature — Guerrier » → « creature ... »)
  // Chaîne de types d'une fiche, quel que soit le champ utilisé par la base (type, typeFr, types[], faces…)
  const typeStringOf = (d) => {
    if (!d) return '';
    const cand = [d.type, d.typeFr, d.typeLine, d.type_line, Array.isArray(d.types) ? d.types.join(' ') : d.types]
      .concat((d.faces || []).map((f) => f && (f.type || f.typeFr)) ).filter(Boolean);
    return cand.join(' ');
  };
  const normTy = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/artefacts?/g, 'artifact').replace(/creatures?/g, 'creature').replace(/enchantements?/g, 'enchantment')
    .replace(/terrains?/g, 'land').replace(/ephemeres?/g, 'instant').replace(/rituels?/g, 'sorcery')
    .replace(/batailles?/g, 'battle').replace(/planeswalkers?/g, 'planeswalker');
  function targetLegal(s, text, x) {
    const descs = [...String(text || '').matchAll(/\b(any target|target (?:[a-z]+, )+(?:or|and\/or|and) [a-z]+|target [^.,;:]*)/gi)].map((m) => m[1].toLowerCase().split(/\b(?:that|with|you|an opponent|to|from|on|in|and|it|this|among|which|whose|if|sacrifices?|discards?|loses?|gains?|draws?|mills?|reveals?|exiles?|creates?|searches|shuffles|chooses|may)\b/)[0]);
    if (!descs.length) return true;
    return descs.some((d) => {
      if (/any target/.test(d)) return x.pid || (x.id && /\b(Creature|Planeswalker|Battle)\b/.test(info(s.db, s.cards[x.id]).type));
      if (/\b(spell|ability|card|cards)\b/.test(d)) return true; // pile / cimetière : pas vérifié ici
      const wantsPlayer = /\b(player|opponent)\b/.test(d);
      const types = PTYPES.filter((t) => new RegExp('\\b(?<!non)' + t.toLowerCase() + 's?\\b').test(d));
      const perm = /\bpermanents?\b/.test(d);
      if (!types.length && !perm) return wantsPlayer ? !!x.pid : true; // « target opponent » : un joueur ; descripteur inconnu (type de créature seul…) : accepté
      if (x.pid) return wantsPlayer;
      const c = s.cards[x.id]; if (!c) return false;
      // Type normalisé en anglais : la base du site peut renvoyer les types en français (« Créature », « Artefact »…),
      // auquel cas aucune comparaison ne correspondait et le sort n'avait jamais de cible.
      // Type déduit avec le même prédicat que le reste du moteur (info().type est vide sur ces cartes)
      const ty = c.faceDown ? 'creature' : normTy(typeOfCard(s.db, c));
      const isPerm = PTYPES.some((t) => ty.includes(t.toLowerCase()));
      if (!isPerm) return false;
      for (const t of PTYPES) if (new RegExp('\\bnon' + t + '\\b').test(d) && ty.includes(t)) return false;
      return perm || types.some((t) => ty.includes(t));
    });
  }
  // Cibles possibles d'un objet de la pile (pour la fenêtre de choix) : mêmes contrôles que setTargets, sans message
  function tgtCands(s, pid, sid) {
    const it = (s.stack || []).find((x) => x.sid === sid); if (!it) return [];
    const txt = it.tText || it.text; const src = s.cards[it.cardId || it.srcId]; const out = [];
    const ok = (x) => {
      if (!(it.mutT && x.id === it.mutT) && !targetLegal(s, txt, x)) return false;
      if (it.op === 'mentor' && x.id && !mentorOk(s, s.cards[it.srcId], s.cards[x.id])) return false;
      if (!ownerTOk(s, it, x) || !x.id) return true;
      const c = s.cards[x.id]; const k = kwOf(s, c);
      return !(k.shroud || (k.hexproof && c.ctrl !== pid)) && !protects(s, c, src);
    };
    for (const q of living(s)) if (ok({ pid: q })) out.push({ pid: q });
    for (const c of bfCards(s)) if (c.id !== it.cardId && ok({ id: c.id })) out.push({ id: c.id });
    // « target creature card in a graveyard » (Necromancy, Mortuary Mire) : les cartes du cimetière sont des cibles
    if (/\bgraveyards?\b/i.test(txt)) for (const q of living(s)) for (const id of (s.players[q].zones.graveyard || [])) {
      const c = s.cards[id]; if (c && c.id !== it.cardId && ok({ id })) out.push({ id });
    }
    if (/\btarget (?:[a-z]+ )*(?:spell|ability|activated|triggered)\b/i.test(txt)) for (const o of s.stack) if (o.sid !== sid) out.push({ sid: o.sid });
    return out;
  }
  const countTargets = (text) => (String(text).replace(/\btarget\b[^.]*?\bcards?\b[^.]*?\bgraveyards?\b/gi, '').match(/\btarget\b/gi) || []).length;
  function spellCost(s, c) { return String(info(s.db, c).cost || '').split('//')[0].trim(); }

  // Cartes doubles (« Dusk // Dawn ») : quelle moitié ? Aftermath : 1re moitié depuis la main, 2e depuis le cimetière.
  const isVeng = (d) => !!(d && d.layout === 'adventure' && d.faces && d.faces[1] && (/\bVengeance\b/.test(d.faces[1].type || '') || /Cast only from your graveyard/i.test(d.faces[1].text || '')));
  function splitInfo(s, c, opts, zone) {
    const d = c && s.db[c.key];
    if (!d || !d.faces || d.faces.length < 2 || !['split', 'aftermath', 'adventure'].includes(d.layout)) return null;
    const veng = isVeng(d);
    const half = opts && opts.half != null ? +opts.half : ((d.layout === 'aftermath' || veng) && zone === 'graveyard' ? 1 : 0);
    return { half, aftermath: d.layout === 'aftermath', adventure: d.layout === 'adventure', veng };
  }
  // Façons de lancer / jouer une carte hors de la main (cimetière, exil, dessus de bibliothèque).
  // Renvoie une liste [{alt, via, cost?, exileAfter?, free?, anyMana?, anyTime?, discard?, exileN?, back?, land?}].
  function altWays(s, pid, c, loc, i, land) {
    const out = []; if (!c || !loc) return out;
    const rm = ruleMods(s, pid); const p = s.players[pid]; const my = s.turn && s.turn.pid === pid;
    const own = c.owner === pid || loc.pid === pid;
    const rmk = (k) => i.rmods.find((m) => m.k === k);
    const mp = c.mayPlay && c.mayPlay.pid === pid ? c.mayPlay : null;
    if (loc.zone === 'graveyard') {
      if (own && land && rm.gyLands) out.push({ alt: 'gyLand', via: 'depuis son cimetière', land: true });
      { const mh = own && i.text.match(/^Mayhem(?: ((?:\{[^}]+\})+))?/m); if (mh && s.turn && c.discT === s.turn.n) out.push({ alt: 'mayhem', via: 'avec mayhem (défaussée ce tour)', cost: mh[1] || undefined, land: land || undefined }); }
      if (!own || land) { if (mp && (!land || mp.land)) out.push({ alt: 'may', via: 'depuis le cimetière', free: mp.free, anyMana: mp.anyMana, anyTime: mp.anyTime, exileAfter: mp.exileAfter, cost: mp.cost }); return out; }
      if (rmk('selfGy')) out.push({ alt: 'selfGy', via: 'depuis son cimetière' });
      const fb = rmk('flashback'); if (fb) out.push({ alt: 'flashback', via: 'avec flashback', cost: fb.cost, exileAfter: true });
      if (mp) out.push({ alt: 'may', via: mp.flashback ? 'avec flashback' : 'depuis son cimetière', free: mp.free, anyMana: mp.anyMana, anyTime: mp.anyTime, exileAfter: mp.exileAfter || mp.flashback, cost: mp.cost });
      const es = rmk('escape'); if (es && p.zones.graveyard.length - 1 >= es.n) out.push({ alt: 'escape', via: 'avec évasion', cost: es.cost, exileN: es.n });
      // Évasion accordée (Underworld Breach : coût de mana de la carte + exiler N autres cartes)
      for (const m of rm.fgEscape || []) if (!land && fgValid(s, s.cards[m.srcId] || { id: null, ctrl: pid }, m.fg, { card: c }) && p.zones.graveyard.length - 1 >= m.n) { out.push({ alt: 'escape', via: 'avec évasion', cost: spellCost(s, c), exileN: m.n }); break; }
      if (rmk('jumpstart') && p.zones.hand.length) out.push({ alt: 'jumpstart', via: 'avec saut (défausse une carte)', exileAfter: true, discard: 'card' });
      if (rmk('retrace') && p.zones.hand.some((h) => s.cards[h] && isType(s.db, s.cards[h], 'Land'))) out.push({ alt: 'retrace', via: 'avec rétrospection (défausse un terrain)', discard: 'land' });
      const di = rmk('disturb'); if (di) out.push({ alt: 'disturb', via: 'avec perturbation (face arrière)', cost: di.cost, back: true });
      const hz = rmk('harmonize'); if (hz) out.push({ alt: 'harmonize', via: 'avec harmonisation', cost: hz.cost, exileAfter: true });
      // « you may cast spells from your graveyard this turn » (Walk-In Closet) : effet temporaire, pas une statique de carte
      if (p.gyCastTmp && p.gyCastTmp.n === (s.turn ? s.turn.n : -1) && !land) out.push({ alt: 'gyCast', via: 'depuis son cimetière (ce tour-ci)' });
      for (const g of rm.gyCast) {
        if (g.once && !my) continue;
        if (g.once && (p.gyUsed || {})[g.srcId] === s.turn.n) continue;
        if (!matchF(s, c, g.f || '') || (g.mv != null && ((s.db[c.key] || {}).cmc || 0) > g.mv)) continue;
        const src = s.cards[g.srcId];
        out.push({ alt: 'gyCast', via: `depuis son cimetière (${St().cardName(s, src || { key: g.key })})`, gySrc: g.once ? g.srcId : null, exileAfter: /exile it instead/i.test(src ? info(s.db, src).text : '') });
      }
    } else if (loc.zone === 'exile') {
      if (c.onAdventure && c.owner === pid && !land) out.push({ alt: 'adventure', via: 'depuis l’exil (aventure)' });
      if (mp && (!land || mp.land) && !(mp.myTurn && s.turn && s.turn.pid !== pid)) out.push({ alt: 'may', via: mp.lifeMV && !land ? 'depuis l’exil, en payant des PV' : 'depuis l’exil', free: mp.free || (mp.lifeMV && !land), lifeMV: mp.lifeMV && !land, anyMana: mp.anyMana, anyTime: mp.anyTime, cost: mp.cost, land });
      const fo = rmk('foretell'); if (c.foretold && c.owner === pid && fo && s.turn && s.turn.n > c.foretold) out.push({ alt: 'foretell', via: 'prédite', cost: fo.cost });
      if (c.plotted && c.owner === pid && s.turn && s.turn.n > c.plotted && my) out.push({ alt: 'plot', via: 'préparée (plot), sans payer son coût', free: true, sorcery: true });
      if (my && c.owner !== pid && rm.stash.some((k) => (c.counters || {})[k] > 0)) out.push({ alt: 'stash', via: 'depuis l’exil (marqueur)', anyMana: true, land });
      // « you may play cards exiled with CARDNAME » (Evendo Brushrazer)
      for (const o of bfCards(s)) {
        if (o.ctrl !== pid || !(o.linkedExile || []).includes(c.id)) continue;
        const st = (info(s.db, o).statics || []).find((x) => x.playLinked); if (!st) continue;
        if (st.myTurn && !my) continue;
        if (st.needsSac && !(s.players[pid].sacNTn === (s.turn && s.turn.n))) continue;
        out.push({ alt: 'linked', land, via: `exilée avec ${St().cardName(s, o)}` });
      }
    } else if (loc.zone === 'library' && loc.pid === pid && loc.i === 0) {
      const ft = rm.fgTop.filter((m) => fgValid(s, s.cards[m.srcId] || { id: null, ctrl: pid }, m.fg, { card: c }));
      if (rm.topAll || (land ? rm.topLands : rm.topSpells.some((f) => matchF(s, c, f))) || ft.some((m) => !m.lifeMV)) out.push({ alt: 'top', via: 'du dessus de sa bibliothèque', land });
      else if (ft.length) out.push(land ? { alt: 'top', via: 'du dessus de sa bibliothèque', land } : { alt: 'top', via: 'du dessus de sa bibliothèque, en payant des PV', free: true, lifeMV: true, land });
    }
    const ZN = { graveyard: 'Graveyard', exile: 'Exile', library: 'Library' };
    if (ZN[loc.zone] && !(loc.zone === 'library' && (loc.pid !== pid || loc.i !== 0))) for (const [o, fp, sc, j] of fgMays(s)) {
      if (!fp.MayPlay || fp.AffectedZone !== ZN[loc.zone] || o.ctrl !== pid || (fp.Condition === 'PlayerTurn' && !my)) continue;
      if (!String(fp.Affected).split(',').some((a) => fgValid(s, o, topF0(a), { card: c }))) continue;
      if (!land && fp.ValidAfterStack) { const r2 = fp.ValidAfterStack.replace(/^Spell\.?/, ''); if (r2 && !fgValid(s, o, 'Card.' + r2, { card: c })) continue; }
      if (!fgCond(s, o, sc, fp, { ctrl: o.ctrl }, { me: o, src: o, lki: [] })) continue;
      const key = o.id + ':' + j; const lim = +(fp.MayPlayLimit || 0); const u = (p.fgMayU || {})[key]; if (lim && u && u.t === s.turn.n && u.n >= lim) continue;
      const life = !land && /PayLife/.test(fp.MayPlayAltManaCost || '');
      // Créatures face cachée que je peux retourner face visible (mue / méga mue / déguisement)
      out.push({ raiseCtr: (function () { const mm = /RemoveAnyCounter<(\d+)\/Any\/Creature>/i.exec(String(fp.RaiseCost || '')); return mm ? +mm[1] : 0; })(),
        raiseSacLand: /Sac<\d+\/Land>/i.test(String(fp.RaiseCost || '')) ? 1 : 0, alt: 'fgmay', via: `${{ graveyard: 'depuis son cimetière', exile: 'depuis l’exil', library: 'du dessus de sa bibliothèque' }[loc.zone]} (${St().cardName(s, o)})${life ? ', en payant des PV' : ''}`, land, free: life || fp.MayPlayWithoutManaCost === 'True' || fp.MayPlayAltManaCost === '0', lifeMV: life, anyTime: fp.MayPlayWithFlash === 'True', exileAfter: fp.ReplaceGraveyard === 'Exile', mayKey: lim ? key : null });
    }
    return out;
  }
  // « for each creature card in your graveyard / artifact you control / opponent you have … » → nombre
  function countEach(s, pid, what, self) {
    const p = s.players[pid]; let m;
    what = String(what).replace(/\.$/, '').trim();
    if ((m = what.match(/^(.+?) cards? in your graveyard$/i))) return p.zones.graveyard.filter((id) => s.cards[id] && matchF(s, s.cards[id], m[1])).length;
    if (/^cards? in your graveyard$/i.test(what)) return p.zones.graveyard.length;
    if (/^cards? in your hand$/i.test(what)) return p.zones.hand.filter((id) => id !== (self && self.id)).length;
    if (/^opponent you have$/i.test(what)) return living(s).filter((q) => q !== pid).length;
    if (/^basic land type among lands you control$/i.test(what)) { const T = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']; return T.filter((ty) => bfCards(s).some((o) => o.ctrl === pid && isType(s.db, o, ty))).length; }
    if ((m = what.match(/^(other )?(.+?) you control$/i))) return bfCards(s).filter((o) => o.ctrl === pid && (/^permanent$/i.test(m[2]) || matchF(s, o, m[2]))).length;
    if ((m = what.match(/^(.+?) on the battlefield$/i))) return bfCards(s).filter((o) => matchF(s, o, m[1])).length;
    if ((m = what.match(/^(.+?) your opponents control$/i))) return bfCards(s).filter((o) => o.ctrl !== pid && matchF(s, o, m[1])).length;
    if (/^opponents? who (?:lost|have lost) life this turn$/i.test(what)) return living(s).filter((q) => q !== pid && (pst(s, q).lost || 0) > 0).length;
    return null; // forme inconnue : ne pas inventer un 0
  }
  // Liste des cartes jouables hors de la main pour un joueur (affichées à côté de la main).
  function altPlays(s, pid) {
    const p = s.players && s.players[pid]; if (!p) return [];
    const out = []; const seen = new Set();
    // Créatures face cachée sous mon contrôle que je peux retourner face visible (mue / méga mue / déguisement)
    for (const o of bfCards(s)) {
      if (o.ctrl !== pid || !o.faceDown) continue;
      const d0 = s.db[o.key] || {};
      const mm = (d0.text || '').match(/^(Morph|Megamorph|Disguise) ((?:\{[^}]+\})+)/m);
      const cloaked = !mm && (o.cloaked || o.manifested) && /\bCreature\b/.test(d0.type || '');
      if (!mm && !cloaked) continue;
      const chk = specialCheck(s, pid, o.id, 'unmorph');
      if (!chk.ok) continue;
      seen.add(o.id);
      out.push({ id: o.id, zone: 'battlefield', ways: [{ alt: 'unmorph', special: true, cost: mm ? mm[2] : (d0.cost || '{0}'),
        via: mm ? `retourner face visible (${mm[1].toLowerCase()} ${mm[2]})` : 'retourner face visible (voilée)' }] });
    }
    const add = (id, zone) => {
      const c = s.cards[id]; if (!c || !c.key || seen.has(id)) return;
      const loc = St().locate(s, id); if (!loc) return;
      const d = s.db[c.key] || {};
      const ways = [];
      const sp = d.faces && d.faces.length > 1 && ['split', 'aftermath', 'adventure'].includes(d.layout);
      if (sp && d.layout === 'aftermath' && zone === 'graveyard') ways.push({ alt: 'aftermath', via: 'aftermath', half: 1 });
      if (sp && isVeng(d) && zone === 'graveyard' && loc.pid === pid) ways.push({ alt: 'vengeance', via: 'depuis le cimetière (vengeance)', half: 1 });
      const prev = c.half; c.half = null;
      const i = info(s.db, c); const land = /\bLand\b/.test(i.type) && !/\b(Instant|Sorcery|Creature)\b/.test(i.type);
      ways.push(...altWays(s, pid, c, loc, i, land));
      if (zone === 'hand' && loc.pid === pid) for (const m of i.rmods) if (m.k === 'impending') ways.push({ alt: 'impending', via: 'avec impending', special: true, cost: m.cost });
      if (zone === 'hand' && loc.pid === pid) for (const m of i.rmods) if (m.k === 'bestow' && bfCards(s).some((o) => o.ctrl === pid && isCreature(s.db, o))) ways.push({ alt: 'bestow', via: 'avec bestow (aura)', special: true, cost: m.cost }); // Overlord of the Mistmoors
      if (zone === 'graveyard' && loc.pid === pid) for (const m of i.rmods) if (/^(unearth|embalm|eternalize|encore)$/.test(m.k)) ways.push({ alt: m.k, via: { unearth: 'exhumer', embalm: 'embaumer', eternalize: 'éterniser', encore: 'avec encore' }[m.k], special: true, cost: m.cost });
      c.half = prev;
      if (!ways.length) return;
      seen.add(id);
      out.push({ id, zone, ways: ways.map((w) => ({ alt: w.alt, via: w.via, half: w.half, special: w.special, cost: w.special ? w.cost : undefined })) });
    };
    for (const id of p.zones.hand) { const c = s.cards[id]; const d = c && s.db[c.key]; if (!d || !d.faces || d.faces.length < 2) continue;
      if (d.layout === 'modal_dfc') out.push({ id, zone: 'hand', ways: [{ alt: 'mdfcBack', via: 'verso', back: true }] });
      else if (d.layout === 'adventure' && !isVeng(d)) out.push({ id, zone: 'hand', ways: [{ alt: 'advHand', via: 'aventure', half: 1 }] }); }
    for (const id of p.zones.graveyard) add(id, 'graveyard');
    for (const q of s.order || []) for (const id of s.players[q].zones.exile) add(id, 'exile');
    for (const q of s.order || []) for (const id of s.players[q].zones.graveyard) if (q !== pid) add(id, 'graveyard');
    if (p.zones.library[0] && ruleMods(s, pid).lookTop) add(p.zones.library[0], 'library');
    return out;
  }
  // Vérifie qu'une carte peut être lancée / jouée maintenant. opts: {x, free, force, half}
  // Coûts alternatifs depuis la main : « (If …, ) you may <coût> rather than pay this spell's mana cost » (Force of Will, Snuff Out…), Évocation.
  // Renvoie [{ via, cost (mana) | free, life, pick: 'exile'|'return'|null, pf (filtre), cands (ids), evoke, ok, why }]
  function altParse(l) {
    // « pay {1}{B} rather than pay CARDNAME's mana cost » sans « you may » (Baleful Mastery)
    let m = l.match(/^(?:If (.+?), )?(?:you may )?(.+?) rather than pay (?:this spell's|CARDNAME's) mana cost\.?$/i); let evoke = false;
    if (!m) { const e = l.match(/^Evoke(?: ((?:\{[^}]+\})+)|—(.+?)\.)\s*(?:\(.*)?$/); if (!e) return null; evoke = true; m = [l, null, e[1] || e[2]]; }
    if (m[1] && !/^(it's not your turn|it's your turn|(you|an opponent) controls? (a|an) .+)$/i.test(m[1])) return null;
    const parts = String(m[2]).split(/,? and |, /).map((x) => x.trim().replace(/\.$/, '').replace(/^pay (?=\{)/i, ''));
    if (!parts.every((x) => /^(?:\{[^}]+\})+$|^pay \d+ life$|^exile (?:a|an) .*?card from your hand$|^return (?:a|an) .+? you control to its owner's hand$/i.test(x))) return null;
    return { cond: m[1] || null, parts, evoke };
  }
  function handAlts(s, pid, c) {
    const i = info(s.db, c); const out = []; const me = s.players[pid]; if (!me) return out;
    for (const l of lines2(i.text)) {
      const a = altParse(l); if (!a) continue;
      const h = { via: a.evoke ? 'avec évocation' : 'avec son coût alternatif', cost: null, free: true, life: 0, pick: null, pf: '', cands: [], evoke: a.evoke, ok: true, why: '' };
      const cd = a.cond; let q;
      if (!cd) { /* sans condition */ }
      else if (/^it's not your turn$/i.test(cd)) { if (!s.turn || s.turn.pid === pid) { h.ok = false; h.why = 'Seulement pendant le tour d’un adversaire.'; } }
      else if (/^it's your turn$/i.test(cd)) { if (!s.turn || s.turn.pid !== pid) { h.ok = false; h.why = 'Seulement pendant ton tour.'; } }
      else if ((q = cd.match(/^(you|an opponent) controls? (?:a|an) (.+)$/i))) { const f = q[2].replace(/s$/, ''); if (!bfCards(s).some((o) => (q[1] === 'you' ? o.ctrl === pid : o.ctrl !== pid) && matchF(s, o, f))) { h.ok = false; h.why = (q[1] === 'you' ? 'Il faut que tu contrôles : ' : 'Il faut qu’un adversaire contrôle : ') + q[2] + '.'; } }
      for (const p2 of a.parts) {
        if (/^(?:\{[^}]+\})+$/.test(p2)) { h.cost = p2; h.free = false; }
        else if ((q = p2.match(/^pay (\d+) life$/i))) h.life += +q[1];
        else if ((q = p2.match(/^exile (?:a|an) (.*?)card from your hand$/i))) { h.pick = 'exile'; h.pf = q[1].trim(); h.cands = me.zones.hand.filter((x) => x !== c.id && s.cards[x] && (!h.pf || matchF(s, s.cards[x], h.pf))); }
        else if ((q = p2.match(/^return (?:a|an) (.+?) you control to its owner's hand$/i))) { const f = q[1]; h.pick = 'return'; h.pf = f; h.cands = bfCards(s).filter((o) => o.ctrl === pid && matchF(s, o, f)).map((o) => o.id); }
      }
      if (h.ok && h.life && me.life < h.life) { h.ok = false; h.why = 'Il faut ' + h.life + ' PV.'; }
      if (h.ok && h.pick && !h.cands.length) { h.ok = false; h.why = h.pick === 'exile' ? 'Aucune carte ' + (h.pf || '') + ' à exiler de ta main.' : 'Rien à renvoyer (' + h.pf + ').'; }
      out.push(h);
    }
    { let m; const nm = { free: false, life: 0, pick: null, pf: '', cands: [], ok: true, why: '' };
      if ((m = i.text.match(/^(Morph|Megamorph|Disguise) ((?:\{[^}]+\})+)/m))) out.push(Object.assign({}, nm, { via: 'face cachée (' + m[1].toLowerCase() + ', créature 2/2 sans nom)', cost: '{3}', morph: m[1].toLowerCase() }));
      if ((m = i.text.match(/^Dash ((?:\{[^}]+\})+)/m))) out.push(Object.assign({}, nm, { via: 'avec Dash (célérité, revient en main à la fin du tour)', cost: m[1], dash: true }));
      if ((m = i.text.match(/^Web-slinging ((?:\{[^}]+\})+)/m))) { const cands = bfCards(s).filter((o) => o.ctrl === pid && o.tapped && isCreature(s.db, o)).map((o) => o.id); // 702.188
        out.push(Object.assign({}, nm, { via: 'avec web-slinging', cost: m[1], pick: 'return', pf: 'tapped creature', cands, ok: cands.length > 0, why: 'Il faut renvoyer une de tes créatures engagées.' })); }
      if ((m = i.text.match(/^Mutate ((?:\{[^}]+\})+)/m))) { const cands = bfCards(s).filter((o) => o.owner === pid && o.ctrl === pid && isCreature(s.db, o) && !/\bHuman\b/.test(info(s.db, o).type) && !protects(s, o, c) && !kwOf(s, o).hexproof && !kwOf(s, o).shroud).map((o) => o.id); // 702.140
        out.push(Object.assign({}, nm, { via: 'avec mutation', cost: m[1], pick: 'mutate', pf: 'non-Human creature you own', cands, ok: cands.length > 0, why: 'Il faut une créature non-Humain que tu possèdes.' })); }
      if ((m = i.text.match(/^Freerunning ((?:\{[^}]+\})+)/m))) out.push(Object.assign({}, nm, { via: 'avec freerunning', cost: m[1], ok: !!s.turn && me.frT === s.turn.n, why: 'Il faut avoir infligé des blessures de combat à un joueur ce tour avec un Assassin ou ton commandant.' }));
      if ((m = i.text.match(/^More Than Meets the Eye ((?:\{[^}]+\})+)/m))) out.push(Object.assign({}, nm, { via: 'convertie (More Than Meets the Eye)', cost: m[1], back: true })); }
    return out;
  }
  function castCheck(s, pid, id, opts) {
    const c = s.cards[id]; const loc = c && St().locate(s, id);
    if (opts && opts.alt === 'advHand') opts = Object.assign({}, opts, { alt: undefined, half: 1 });
    if (opts && (opts.alt === 'mdfcBack' || opts.back)) { // verso d'une carte modale double face (712.12)
      const d0 = c && s.db[c.key]; if (!d0 || d0.layout !== 'modal_dfc' || !d0.faces || d0.faces.length < 2) return { ok: false, why: 'Pas de verso jouable.' };
      const pv = c.mdfcB; c.mdfcB = true; const r = castCheck0(s, pid, id, Object.assign({}, opts, { alt: undefined, back: undefined })); c.mdfcB = pv; if (r.ok) r.back = true; return r; }
    const sp = splitInfo(s, c, opts, loc && loc.zone);
    if (!sp) return castCheck0(s, pid, id, opts);
    if (sp.aftermath && sp.half === 1 && loc.zone !== 'graveyard') return { ok: false, why: 'La 2e moitié (aftermath) se lance depuis le cimetière.' };
    if (sp.aftermath && sp.half === 0 && loc.zone === 'graveyard') return { ok: false, why: 'Depuis le cimetière, seule la 2e moitié (aftermath) peut être lancée.' };
    if (sp.veng && sp.half === 1 && loc.zone !== 'graveyard' && !(opts && opts.force)) return { ok: false, why: 'Cette moitié se lance seulement depuis ton cimetière (puis elle est exilée).' };
    if (sp.veng && sp.half === 1 && loc.pid !== pid && !(opts && opts.force)) return { ok: false, why: 'Seulement depuis ton propre cimetière.' };
    if (!sp.veng && sp.adventure && sp.half === 1 && loc.zone !== 'hand' && !(opts && opts.force)) return { ok: false, why: 'L’aventure se lance depuis la main.' };
    const fuseOk = /(?:^|\n)Fuse \(/i.test(String((s.db[c.key] || {}).text || ''));
    const half = (opts && opts.fuse && fuseOk) ? null : (sp.adventure && sp.half === 0 ? null : sp.half);
    const prev = c.half; c.half = half;
    const r = castCheck0(s, pid, id, Object.assign({}, opts, (sp.aftermath || sp.veng) && sp.half === 1 ? { aftermath: true, alt: undefined } : {}));
    c.half = prev;
    if (r.ok) { r.half = half; if (sp.adventure && sp.half === 1) { if (sp.veng) r.flashback = true; else r.adventure = true; } }
    return r;
  }
  // « As an additional cost to cast this spell, you may … » ; Defiler of Vigor : « you may pay 2 life » pour les sorts de permanent vert ({G} de moins)
  function optCosts(s, pid, c) { const i = info(s.db, c); const out = []; let m; const P = s.players[pid]; if (!P) return out;
    const am = i.text.match(/^As an additional cost to cast this spell, you may (.+?)\.(?: \(|$)/m);
    if (am) { const t2 = am[1];
      if ((m = t2.match(/^blight (\d+)$/i))) { if (bfCards(s).some((o) => o.ctrl === pid && isCreature(s.db, o))) out.push({ k: 'blight', n: +m[1], lab: `blight ${m[1]}` }); }
      else if ((m = t2.match(/^waterbend \{(\d+)\}$/i))) out.push({ k: 'waterbend', n: +m[1], lab: `waterbend {${m[1]}}` });
      else if ((m = t2.match(/^reveal an? (\w+) card from your hand or choose an? (\w+) you control$/i))) { const ty = m[1];
        const cands = P.zones.hand.filter((x) => x !== c.id && s.cards[x] && isType(s.db, s.cards[x], ty)).concat(bfCards(s).filter((o) => o.ctrl === pid && isType(s.db, o, ty)).map((o) => o.id));
        if (cands.length) out.push({ k: 'reveal', ty, cands, lab: `révéler / choisir : ${ty}` }); } }
    { const om = i.text.match(/^Offspring (\{[^}]+(?:\}\{[^}]+)*\})/m);
      if (om) out.push({ k: 'offspring', cost: om[1], lab: `offspring ${om[1]}` }); } // Starscape Cleric
    if (/\b(Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(i.type) && /\{G\}/.test(spellCost(s, c) || '') && P.life >= 2
      && bfCards(s).some((o) => o.ctrl === pid && /^As an additional cost to cast green permanent spells, you may pay 2 life/m.test(info(s.db, o).text))) out.push({ k: 'defiler', lab: 'payer 2 PV ({G} de moins)' });
    return out; }
  function castCheck0(s, pid, id, opts) {
    opts = opts || {};
    const c = s.cards[id];
    { const w = c && c.key && s.turn && !isType(s.db, c, 'Land') && fgNoCast(s, pid, c); if (w) return { ok: false, why: w }; }
    { // « Players can't cast noncreature spells from graveyards or exile » (Soulless Jailer)
      const z0 = c && c.id ? zoneOf(s, c.id) : null;
      if ((z0 === 'graveyard' || z0 === 'exile') && c.key && !/\bCreature\b/.test(info(s.db, c).type)
        && bfCards(s).some((o) => info(s.db, o).statics.some((st) => st.noGyCast)))
        return { ok: false, why: 'Un effet interdit de lancer des sorts non-créature depuis le cimetière ou l’exil.' };
    }
    { // « Players can't cast spells from graveyards or libraries » (Grafdigger's Cage, Weathered Runestone)
      const z1 = c && c.id ? zoneOf(s, c.id) : null;
      if ((z1 === 'graveyard' || z1 === 'library') && c.key
        && bfCards(s).some((o) => info(s.db, o).statics.some((st) => st.noGyLibCast)))
        return { ok: false, why: 'Un effet interdit de lancer des sorts depuis le cimetière ou la bibliothèque.' };
    }
    { // « can't cast spells with the same name … until your next turn » (Reflector Mage)
      const nm = c && c.key ? (s.db[c.key] || {}).name : null;
      const lk = nm && (s.castLock || []).find((x) => x.pid === pid && x.name === nm && !(s.turn && s.turn.pid === x.untilPid && s.turn.n > x.turnN));
      if (lk) return { ok: false, why: `Un effet interdit de lancer « ${nm} » jusqu'au prochain tour de ${pn(s, lk.untilPid)}.` };
    }
    { // « You can't cast additional spells this turn » (Puits des mondes)
      const PC = s.players[pid];
      if (PC && PC.noMoreSpellT != null && s.turn && PC.noMoreSpellT === s.turn.n && !isType(s.db, c, 'Land') && !(opts && opts.force))
        return { ok: false, why: 'Tu ne peux plus lancer de sorts ce tour-ci.' };
    }
    if (!c || !c.key) return { ok: false, why: 'Carte inconnue.' };
    const loc = St().locate(s, id);
    if (!loc) return { ok: false, why: 'Carte introuvable.' };
    if (loc.zone === 'battlefield') return { ok: false, why: 'Cette carte est déjà en jeu.' };
    const i = info(s.db, c);
    const land = /\bLand\b/.test(i.type) && !/\b(Instant|Sorcery|Creature)\b/.test(i.type);
    const rm = ruleMods(s, pid);
    const fb = i.rmods.find((m) => m.k === 'flashback');
    let via = '', flashback = false, way = null;
    if (loc.zone !== 'hand' && loc.zone !== 'command' && !opts.aftermath) {
      const ways = altWays(s, pid, c, loc, i, land);
      way = (opts.alt && ways.find((w) => w.alt === opts.alt)) || ways[0] || null;
    }
    if (loc.zone === 'hand' && opts.hAlt != null) {
      const h = handAlts(s, pid, c)[opts.hAlt]; if (!h) return { ok: false, why: 'Coût alternatif inconnu.' };
      if (!h.ok && !opts.force) return { ok: false, why: h.why };
      if (h.pick && !h.cands.includes(opts.pick)) return { ok: false, why: h.pick === 'mutate' ? 'Choisis la créature sur laquelle muter.' : 'Choisis la carte à ' + (h.pick === 'exile' ? 'exiler.' : 'renvoyer.') };
      way = { alt: 'hand', via: h.via, cost: h.cost, free: h.free, hAlt: h, pick: opts.pick, back: !!h.back };
    }
    if (way && way.raiseSacLand) { // « by sacrificing a land in addition to paying its other costs »
      const lands = bfCards(s).filter((o) => o.ctrl === pid && isType(s.db, o, 'Land'));
      if (lands.length < way.raiseSacLand) return { ok: false, why: `Il faut sacrifier ${way.raiseSacLand} terrain(s) en plus du coût.` };
    }
    if (loc.pid !== pid && !way && !opts.byEffect) return { ok: false, why: 'Ce n’est pas ta carte.' }; // byEffect : « cast … from among them » (Villainous Wealth)
    if (way) { via = way.via; flashback = !!way.exileAfter; }
    if (!opts.force) {
      if (loc.zone === 'graveyard' && opts.aftermath && !land) { via = 'depuis son cimetière (aftermath)'; flashback = true; }
      else if (loc.zone === 'library' && !way) return { ok: false, why: 'Depuis la bibliothèque, il faut un effet de carte.' };
      else if (loc.zone === 'graveyard' && !way) return { ok: false, why: 'Depuis le cimetière, il faut un effet de carte (flashback, etc.).' };
      else if (loc.zone !== 'hand' && loc.zone !== 'command' && !way) return { ok: false, why: 'Depuis cette zone, il faut un effet de carte.' };
      if (!s.turn || s.turn.step === 'mulligan') return { ok: false, why: 'Attends la fin des mulligans.' };
      if (pending(s)) return { ok: false, why: 'Un choix (défausse/sacrifice) est en attente.' };
      if (!s.prio || s.prio.pid !== pid) return { ok: false, why: 'Tu n’as pas la priorité.' };
      if (!land && splitSec(s)) return { ok: false, why: 'Un sort à « split second » est sur la pile : aucun sort ne peut être lancé.' };
      if (!land && s.turn.pid !== pid && bfCards(s).some((o) => o.ctrl === s.turn.pid && !o.faceDown && info(s.db, o).rmods.some((m) => m.k === 'noOppCast'))) return { ok: false, why: 'Un permanent adverse t’interdit de lancer des sorts pendant son tour.' };
      const flash = (/\bInstant\b/.test(i.type) && !(way && way.sorcery)) || kwOf(s, c).flash || rm.flash.some((f) => matchF(s, c, f)) || (way && way.anyTime)
      || (s.fgEff || []).some((e) => e.k === 'flash' && e.pid === pid && fgValid(s, s.cards[e.srcId] || { id: null, ctrl: pid }, e.fg, { card: c }))
      || !!fgStat(s, 'CastWithFlash', { card: c, pid });
      const sorc = land || !flash;
      if (sorc && !sorceryTime(s, pid)) return { ok: false, why: land ? 'Un terrain se joue pendant ta phase principale, pile vide.' : 'Ce sort se lance seulement pendant ta phase principale, pile vide (ce n’est pas un éphémère).' };
      if (land && fgStat(s, 'CantPlayLand', { pid })) return { ok: false, why: 'Tu ne peux pas jouer de terrain (effet de carte).' };
      if (land && (s.players[pid].landsPlayed || 0) >= rm.lands) return { ok: false, why: rm.lands > 1 ? `Tu as déjà joué tes ${rm.lands} terrains ce tour-ci.` : 'Tu as déjà joué un terrain ce tour-ci.' };
    } else if (loc.zone === 'graveyard' && fb && !land && !way) flashback = true;
    if (land) return { ok: true, land: true, via, way };
    if (way && way.lifeMV) { const mv = i.cmc || (s.db[c.key] || {}).cmc || 0; if (s.players[pid].life < mv) return { ok: false, why: `Il faut ${mv} PV pour lancer ce sort ainsi.` }; return { ok: true, plan: null, tax: 0, via, way, lifeMV: mv }; }
    if (opts.free || (way && way.free)) return { ok: true, plan: null, tax: 0, via, flashback, way, freeBy: !opts.free && !(way && way.hAlt) };
    // « Vous pouvez lancer des sorts de Dragon sans payer leur coût de mana » (Dracogenèse…) — depuis la main.
    if (loc.zone === 'hand' && rm.free.some((f) => matchF(s, c, f))) return { ok: true, plan: null, tax: 0, via, flashback, freeBy: true };
    // « If you control a commander, you may cast this spell without paying its mana cost » (Bouclier féroce, Riposte mortelle…)
    if (loc.zone === 'hand' && i.rmods.some((m) => m.k === 'freeCmd') && bfCards(s).some((o) => o.ctrl === pid && o.isCmd)) return { ok: true, plan: null, tax: 0, via: '(tu contrôles un commandant)', flashback, freeBy: true };
    const tax = loc.zone === 'command' ? 2 * (c.casts || 0) : 0;
    let adj = 0; const adjTxt = [];
    const fgOk = (m) => (!m.fg || fgValid(s, s.cards[m.srcId] || { id: null, ctrl: pid }, m.fg, { card: c })) && fgRc(m);
    const PC0 = s.players[pid]; const firstSp = !(PC0.castT && s.turn && PC0.castT.n === s.turn.n && PC0.castT.k > 0);
    function fgRc(m) { const o = s.cards[m.srcId]; if (!m.fp || !o) return true; if (m.fp.OnlyFirstSpell === 'True' && !firstSp) return false; const ok = fgCond(s, o, m.sc, m.fp, { ctrl: o.ctrl }, { me: o, src: o, lki: [] }); if (ok && m.amt) m.n = Math.max(0, fgAmount(s, { ctrl: o.ctrl }, m.sc, m.amt, { me: o, src: o, lki: [] })); return ok; }
    for (const m of rm.reduce) if (!(m.other && m.srcId === c.id) && matchF(s, c, m.f) && fgOk(m)) { adj -= m.n; adjTxt.push('−' + m.n); }
    for (const m of rm.tax) if (matchF(s, c, m.f) && fgOk(m)) { adj += m.n; adjTxt.push('+' + m.n); }
    for (const m of i.rmods) if (m.k === 'selfReduce') { const k = countEach(s, pid, m.what, c); if (k) { adj -= m.n * k; adjTxt.push('−' + m.n * k); } }
    for (const m of i.rmods) if (m.k === 'fgSelfReduce' && (!m.fp || fgCond(s, Object.assign({}, c, { ctrl: pid }), m.sc, m.fp, { ctrl: pid }, { me: Object.assign({}, c, { ctrl: pid }), src: c, lki: [] }))) { const k = Math.max(0, fgAmount(s, { ctrl: pid }, m.sc, m.amt, { me: Object.assign({}, c, { ctrl: pid }), src: c, lki: [] })); if (k) { adj -= k; adjTxt.push('−' + k); } }
    let cost = way && way.cost && !opts.aftermath ? way.cost : (opts.force && flashback && fb ? fb.cost : spellCost(s, c));
    // Kadena : le premier sort de créature face cachée du tour coûte {N} de moins
    if (way && way.hAlt && way.hAlt.morph && !(s.players[pid].fdCast === (s.turn && s.turn.n))) {
      let redFD = 0;
      for (const o of bfCards(s)) if (o.ctrl === pid) for (const st of info(s.db, o).statics) if (st.costLessFaceDown) redFD += st.costLessFaceDown;
      if (redFD) { const g = parseCost(cost).generic || 0; if (g > 0) { const kept = Math.max(0, g - redFD); cost = kept ? String(cost).replace('{' + g + '}', '{' + kept + '}') : String(cost).replace('{' + g + '}', ''); way.fdReduced = true; } }
    }
    // Dream Chisel : « Face-down creature spells you cast cost {1} less to cast » (tous les sorts face cachée)
    if (way && way.hAlt && way.hAlt.morph && !way.fdReduced) {
      let red = 0; for (const o of bfCards(s)) if (o.ctrl === pid) for (const st of info(s.db, o).statics) if (st.chiselFaceDown) red += st.chiselFaceDown;
      if (red) { const g = parseCost(cost).generic || 0; if (g > 0) { const kept = Math.max(0, g - red); cost = kept ? String(cost).replace('{' + g + '}', '{' + kept + '}') : String(cost).replace('{' + g + '}', ''); way.fdReduced = true; } }
    }
    // Kicker : coût supplémentaire facultatif
    if (opts.kick) { const kc = kickerCost(s, c); if (kc) cost = String(cost || '') + kc.repeat(typeof opts.kick === 'number' ? Math.max(1, opts.kick) : 1); }
    const oc = opts.opt ? optCosts(s, pid, c).find((o) => o.k === opts.opt) : null; if (opts.opt && !oc) return { ok: false, why: 'Ce coût additionnel ne peut pas être payé.' };
    if (oc && oc.k === 'reveal' && !oc.cands.includes(opts.optPick)) return { ok: false, why: 'Choisis la carte à révéler (ou le permanent).' };
    if (oc && oc.k === 'waterbend') cost = String(cost || '') + '{' + oc.n + '}';
    if (oc && oc.k === 'offspring') cost = String(cost || '') + oc.cost;
    if (oc && oc.k === 'defiler') cost = String(cost).replace('{G}', '');
    // « mana of any type can be spent » : les symboles de couleur se paient avec n'importe quel mana.
    if (way && way.anyMana) cost = String(cost).replace(/\{[WUBRG](?:\/[WUBRGP])?\}/gi, '{1}');
    if (fgConv(s, pid, c, 'Spell')) cost = String(cost).replace(/\{[WUBRG](?:\/[WUBRGP])?\}/gi, '{1}');
    const mRes = (/\bManaRestriction\$\s*(\w+)/.exec(((s.db[c.key] || {}).forge) || '') || [])[1];
    // Réduction « Spells you cast that target a creature cost {N} less » (Killian, Ink Duelist)
    let red = 0;
    { const tgs = (opts.targets || []).map((x) => x && x.id && s.cards[x.id]).filter(Boolean);
      if (tgs.some((c) => isCreature(s.db, c))) for (const o of bfCards(s)) if (o.ctrl === pid) for (const st of info(s.db, o).statics) if (st.costLessTgtCreature) red -= st.costLessTgtCreature; }
    // Réduction colorée « Spells of the chosen type you cast cost {W}{U}{B}{R}{G} less » (Morophon)
    for (const o of bfCards(s)) {
      if (o.ctrl !== pid || !o.chosenType) continue;
      if (!(info(s.db, o).statics || []).some((st) => st.costLessColored)) continue;
      if (!new RegExp('\\b' + o.chosenType + '\\b', 'i').test(info(s.db, c).type || '')) continue;
      for (const col of 'WUBRG') { const n0 = String(cost); const nx = n0.replace('{' + col + '}', ''); if (nx !== n0) cost = nx; }
    }
    let plan = planPay(s, pid, cost, opts.x || 0, tax + adj + red, mRes ? (id) => isType(s.db, s.cards[id], mRes) : undefined);
    // Convocation : chaque créature dégagée engagée paie {1}
    let convoke = null, delve = null;
    // Fouille (delve) : chaque carte exilée du cimetière paie {1} ; le joueur choisit les cartes (entre min, pour pouvoir payer, et max)
    if (i.rmods.some((m) => m.k === 'delve') && loc.zone === 'hand') {
      const gy = s.players[pid].zones.graveyard.filter((x) => x !== id); const pc = parseCost(cost);
      const max = Math.min(gy.length, Math.max(0, pc.generic + (opts.x || 0) * pc.x + tax + adj));
      let min = plan.ok ? 0 : -1;
      for (let j = 1; min < 0 && j <= max; j++) { const p2 = planPay(s, pid, cost, opts.x || 0, tax + adj - j); if (p2.ok) { plan = p2; min = j; } }
      if (max > 0 && min >= 0) delve = { ids: gy, min, max, cost, x: opts.x || 0, extra: tax + adj };
    }
    const cvk = i.rmods.some((m) => m.k === 'convoke'), imp = i.rmods.some((m) => m.k === 'improvise')
      || !!(s.players[pid] && s.turn && s.players[pid].improviseT === s.turn.n); // « the next spell you cast this turn has improvise » (Archway of Innovation)
    const wbd = !!(oc && oc.k === 'waterbend');
    if (!plan.ok && (cvk || imp || wbd)) {
      const free = (o) => (cvk && isCreature(s.db, o)) || (imp && isType(s.db, o, 'Artifact')); // sans limite
      const byMana = (a, b) => (manaUnits(s, a) ? 1 : 0) - (manaUnits(s, b) ? 1 : 0);
      const mine = bfCards(s).filter((o) => o.ctrl === pid && !o.tapped);
      const U = mine.filter(free).sort(byMana), W = wbd ? mine.filter((o) => !free(o) && (isCreature(s.db, o) || isType(s.db, o, 'Artifact'))).sort(byMana) : [];
      const cre = U.concat(W.slice(0, wbd ? oc.n : 0)).map((o) => o.id); // waterbend {N} : au plus N permanents de plus
      const gen = parseCost(cost).generic + (opts.x || 0) * parseCost(cost).x + tax + adj;
      for (let j = 1; j <= Math.min(cre.length, gen); j++) { const p2 = planPay(s, pid, cost, opts.x || 0, tax + adj - j, cre.slice(0, j)); if (p2.ok) { plan = p2; convoke = cre.slice(0, j); break; } }
    }
    if (!plan.ok) return { ok: false, why: `Pas assez de mana : coût ${cost || '0'}${tax ? ' + taxe de commandant {' + tax + '}' : ''}${adjTxt.length ? ' (modifié ' + adjTxt.join(' ') + ')' : ''}.` };
    return { ok: true, plan, tax, via, flashback, adj, way, convoke, delve };
  }

  // Cascade / découverte : exiler du dessus jusqu'à une carte non-terrain de valeur ≤ max, la lancer gratuitement (sinon en main pour découverte),
  // le reste dessous dans un ordre aléatoire.
  function revealUntil(s, pid, max, srcKey, mode) {
    const lib = s.players[pid].zones.library; const ex = []; let hit = null;
    while (lib.length) {
      const id = lib[0]; St().moveCard(s, pid, id, { zone: 'exile' }, true); ex.push(id);
      const c = s.cards[id]; if (!isType(s.db, c, 'Land') && mvOf(s, c) <= max) { hit = c; break; }
    }
    L(s, pid, `${mode === 'cascade' ? 'Cascade' : 'Découverte ' + max} de §0 : ${ex.length} carte(s) exilée(s)${hit ? ', on trouve §1' : ', rien trouvé'}.`, [srcKey].concat(hit ? [hit.key] : []));
    for (const id of ex.filter((x) => !hit || x !== hit.id).sort(() => Math.random() - 0.5)) St().moveCard(s, pid, id, { zone: 'library', pos: 'bottom' }, true);
    if (hit) addAsk(s, pid, `${St().cardName(s, hit)} : la lancer sans payer son coût ? (Non → ${mode === 'cascade' ? 'dessous de la bibliothèque' : 'dans ta main'})`, { op: 'revealCast', id: hit.id, mode }, hit.key);
  }
  const mvOf = (s, c) => { const i = info(s.db, c); return i.cmc != null ? i.cmc : ((s.db[c.key] || {}).cmc || 0); };
  function kickerCost(s, c) {
    const m = c && c.key && info(s.db, c).text.match(/^(?:Multikicker|Kicker|Offspring) ((?:\{[^}]+\})+)\s*(?:\(|$)/m);
    return m ? m[1] : null;
  }
  function cast(s, pid, id, opts) {
    opts = opts || {};
    let chk = castCheck(s, pid, id, opts);
    const c = s.cards[id];
    // Maj enfoncée (action « manuelle ») : on passe outre les règles, sans rien payer automatiquement.
    if (!chk.ok && opts.manual && c && St().locate(s, id)) {
      const why = chk.why;
      if (isType(s.db, c, 'Land')) {
        St().moveCard(s, pid, id, { zone: 'battlefield' }, true);
        L(s, pid, `✋ ${pn(s, pid)} joue §0 hors des règles (Maj) : ${why}`, [c.key], 'warn');
        return null;
      }
      chk = { ok: true, plan: null, forced: why };
    }
    if (!chk.ok) { warn(s, pid, chk.why + (c && c.key ? ' (§0)' : ''), c && c.key ? [c.key] : []); return null; }
    const fromEx = (St().locate(s, id) || {}).zone === 'exile';
    if (chk.back) c.mdfcB = true;
    if (chk.way && chk.way.mayKey) mayMark(s, pid, chk.way.mayKey);
    if (chk.land) { playLand(s, pid, id, chk.via); if (fromEx) fire(s, 'playExile', { pid }); return null; }
    if (chk.half != null) c.half = chk.half;
    const loc = St().locate(s, id);
    const i = info(s.db, c);
    // Fouille : le paiement attend le choix des cartes exilées (op delve)
    const paid = chk.plan && !chk.delve ? execPay(s, pid, chk.plan) : null; if (paid) expend(s, pid, chk.plan.spent);
    c.sunN = chk.plan && chk.plan.cols ? chk.plan.cols.filter((x) => x !== 'C').length : 0; // Sunburst
    if (chk.convoke) for (const x of chk.convoke) { tapSet(s, s.cards[x], true); if (paid) paid.push(St().cardName(s, s.cards[x]) + (isCreature(s.db, s.cards[x]) && info(s.db, c).rmods.some((m) => m.k === 'convoke') ? ' (convocation)' : ' (improvisation)')); }
    const p = s.players[pid];
    s.players[loc.pid].zones[loc.zone].splice(loc.i, 1);
    p.peek = p.peek.filter((x) => x !== id);
    if (loc.zone === 'command') c.casts = (c.casts || 0) + 1;
    c.ctrl = pid; c.tapped = false; c.faceDown = false;
    const way = chk.way;
    c.mayPlay = null; c.onAdventure = false; c.foretold = 0; c.plotted = 0; c.escaped = false;
    if (way) {
      if (way.back) c.back = true; // perturbation : lancée sur sa face arrière
      if (way.gySrc) { p.gyUsed = p.gyUsed || {}; p.gyUsed[way.gySrc] = s.turn.n; }
      if (way.exileN) { // évasion : le joueur choisit les N autres cartes du cimetière à exiler
        c.escaped = true;
        const gy = p.zones.graveyard.filter((x) => x !== c.id && s.cards[x]);
        if (gy.length <= way.exileN) escExile(s, pid, gy);
        else addMulti(s, pid, `Évasion de ${St().cardName(s, c)} : choisis ${way.exileN} carte(s) de ton cimetière à exiler.`,
          gy.map((x, j) => ({ v: x, key: s.cards[x].key, label: St().cardName(s, s.cards[x]), sel: j < way.exileN })), { op: 'escExile', n: way.exileN }, c.key);
      }
    }
    if (chk.delve) { const d = chk.delve;
      addMulti(s, pid, `Fouille de ${St().cardName(s, c)} : choisis de ${d.min} à ${d.max} carte(s) de ton cimetière à exiler (chacune paie {1}).`,
        d.ids.map((x, j) => ({ v: x, key: s.cards[x].key, label: St().cardName(s, s.cards[x]), sel: j < d.max })), Object.assign({ op: 'delve', key: c.key }, d), c.key); }
    const aura = /\bAura\b/.test(i.type);
    const perm = /\b(Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(i.type) && !/\b(Instant|Sorcery)\b/.test(i.type);
    const nT = perm && !aura ? 0 : aura ? 1 : countTargets(i.text);
    const kicked = !!(opts.kick && kickerCost(s, c));
    c.kicked = kicked; c.kickN = kicked ? (typeof opts.kick === 'number' ? opts.kick : 1) : 0; // gardé sur le permanent (« When ~ enters, if it was kicked, … »)
    { const nmc = (s.db[c.key] || {}).name; if (nmc) { s.castNames = s.castNames || {}; s.castNames[nmc] = (s.castNames[nmc] || 0) + 1; } } // « you've cast another spell named … this game » (Approach of the Second Sun)
    const item = pushItem(s, { kind: 'spell', cardId: id, key: c.key, ctrl: pid, text: i.text, x: opts.x, needT: nT > 0, nT, from: loc.zone, flashback: !!chk.flashback, adventure: !!chk.adventure, kicked });
    { const oc = opts.opt && optCosts(s, pid, c).find((o) => o.k === opts.opt);
      if (oc) { item.optPaid = true;
        if (oc.k === 'defiler') { loseLife(s, pid, 2); paidLife(s, pid, 2); L(s, pid, `${pn(s, pid)} paie 2 PV : §0 coûte {G} de moins.`, [c.key], 'life'); }
        if (oc.k === 'waterbend') L(s, pid, `${pn(s, pid)} paie waterbend {${oc.n}} pour §0.`, [c.key]);
        if (oc.k === 'offspring') { c.optOffspring = true; L(s, pid, `${pn(s, pid)} paie l'offspring ${oc.cost} de §0.`, [c.key]); }
        if (oc.k === 'reveal') { const r = s.cards[opts.optPick]; if (r) { item.optPow = zoneOf(s, r.id) === 'battlefield' ? pt(s, r).p : +info(s.db, r).power || 0; L(s, pid, `${pn(s, pid)} ${zoneOf(s, r.id) === 'hand' ? 'révèle' : 'choisit'} §1 pour §0 (force ${item.optPow}).`, [c.key, r.key]); } }
        if (oc.k === 'blight') { const cre = bfCards(s).filter((x) => x.ctrl === pid && isCreature(s.db, x));
          if (cre.length === 1) { const got = addCtr(s, cre[0], '-1/-1', oc.n); L(s, pid, `${pn(s, pid)} : ${got} marqueur(s) -1/-1 sur §1 (§0).`, [c.key, cre[0].key]); }
          else addPick(s, pid, `${St().cardName(s, c)} : mets ${oc.n} marqueur(s) -1/-1 sur une de tes créatures`, cre.map((x) => x.id), { op: 'fgPick', what: 'blight', n: oc.n, it: item, srcId: c.id, lki: [], rest: null }, c.key, 0, cre.map((x) => St().cardName(s, x))); } } }
    // Aura « Enchant creature card in a graveyard » (Animate Dead) : la cible est une carte de créature d'un cimetière, choisie dans une liste
    if (aura && GY_AURA.test(i.text)) {
      item.gyAura = true; item.needT = false; item.nT = 0;
      const cands = [].concat(...s.order.map((q) => s.players[q].zones.graveyard)).filter((x) => s.cards[x] && isCreature(s.db, s.cards[x]));
      if (cands.length) addMulti(s, pid, `${St().cardName(s, c)} : choisis la carte de créature à enchanter (dans un cimetière).`,
        cands.map((x, j) => ({ v: x, key: s.cards[x].key, label: `${St().cardName(s, s.cards[x])} (cimetière de ${pn(s, s.cards[x].owner)})`, sel: j === 0 })), { op: 'gyAuraT', sid: item.sid }, c.key);
      else warn(s, pid, 'Aucune carte de créature dans les cimetières : le sort n’aura pas de cible.', [c.key]);
    }
    if (chk.lifeMV) { loseLife(s, pid, chk.lifeMV); paidLife(s, pid, chk.lifeMV); L(s, pid, `${pn(s, pid)} paie ${chk.lifeMV} PV au lieu du coût de mana de §0.`, [c.key], 'life'); }
    if (way && way.alt === 'bestow') { item.bestow = true; item.nT = 1; item.needT = true; L(s, pid, `${pn(s, pid)} lance §0 avec bestow : c'est un sort d'aura.`, [c.key]); }
    if (way && way.alt === 'impending') { const im = i.rmods.find((x) => x.k === 'impending'); item.impending = im ? im.n : 4; c.optImpending = item.impending; }
    c.morphCast = way && way.hAlt && way.hAlt.morph || null;
    if (c.morphCast && s.players[pid] && s.turn) s.players[pid].fdCast = s.turn.n; // Kadena : un seul sort face cachée par tour
    // Vaisseau-couvée : « by sacrificing a land in addition to paying its other costs ».
    // On ne se fie pas au drapeau : on relit le coût dans la statique de la source qui autorise le lancement.
    const sacSrc = (way && way.alt === 'fgmay')
      ? bfCards(s).find((o) => o.ctrl === pid && (info(s.db, o).statics || []).some((st) => st.fg && /Sac<\d+\/Land>/i.test(String(st.fg.RaiseCost || ''))))
      : null;
    // Dawnhand Dissident : « by removing three counters from among creatures you control »
    const ctrSrc = (way && way.alt === 'fgmay')
      ? bfCards(s).find((o) => o.ctrl === pid && (info(s.db, o).statics || []).some((st) => st.fg && /RemoveAnyCounter<\d+\/Any\/Creature>/i.test(String(st.fg.RaiseCost || ''))))
      : null;
    if (way && way.raiseCtr && ctrSrc) {
      const n = way.raiseCtr, tot = (o) => Object.values(o.counters || {}).reduce((a, b) => a + b, 0);
      const cands = bfCards(s).filter((o) => o.ctrl === pid && tot(o) >= n);
      if (cands.length) addPick(s, pid, `Retirer ${n} marqueur(s) de quelle créature (coût supplémentaire) ?`,
        cands.map((o) => o.id), { op: 'ctrCostCast', n, srcId: c.id }, c.key, 0);
      else L(s, pid, `Aucune créature avec ${n} marqueurs : §0 ne peut pas être lancé ainsi.`, [c.key], 'sys');
    }
    if (way && (way.raiseSacLand || (way.alt === 'fgmay' && sacSrc))) {
      const lands = bfCards(s).filter((o) => o.ctrl === pid && isType(s.db, o, 'Land'));
      // Sans étiquettes : la réponse est l'identifiant du terrain (avec des étiquettes, c'est le libellé qui revient
      // et le sacrifice ne retrouvait pas la carte).
      if (lands.length) addPick(s, pid, `Quel terrain sacrifier (coût supplémentaire) ? ${lands.map((o) => St().cardName(s, o)).join(' / ')}`,
        lands.map((o) => o.id), { op: 'sacLandCast', srcId: c.id }, c.key, 0);
    } if (c.morphCast) { item.text = ''; item.needT = false; item.nT = 0; }
    c.evoked = !!(way && way.hAlt && way.hAlt.evoke); c.dashed = !!(way && way.hAlt && way.hAlt.dash);
    if (way && way.hAlt) { item.altPaid = true;
      const h = way.hAlt; const pk = s.cards[way.pick];
      if (h.life) { loseLife(s, pid, h.life); paidLife(s, pid, h.life); L(s, pid, `${pn(s, pid)} paie ${h.life} PV pour lancer §0 ${h.via}.`, [c.key], 'life'); }
      if (h.pick === 'exile' && pk) { St().moveCard(s, pid, pk.id, { zone: 'exile' }, true); L(s, pid, `${pn(s, pid)} exile §0 de sa main pour lancer §1.`, [pk.key, c.key]); }
      if (h.pick === 'return' && pk) { St().moveCard(s, pk.owner, pk.id, { zone: 'hand' }, true); L(s, pid, `${pn(s, pid)} renvoie §0 dans sa main pour lancer §1.`, [pk.key, c.key]); }
      if (h.pick === 'mutate' && pk) { item.mutT = pk.id; L(s, pid, `${pn(s, pid)} lance §1 en mutation sur §0.`, [pk.key, c.key]); s.mutCast = { sid: item.sid, id: pk.id }; }
      if (h.pick === 'mutate' && pk) { s.mutCast = null; item.nT = Math.max(item.nT || 0, 1); action(s, pid, { type: 'setTargets', sid: item.sid, targets: [{ id: pk.id }] }); } // vraie cible : ward, « devient la cible »
    }
    if (way && way.discard) addChoice(s, pid, 'discard', 1, way.discard === 'land' ? 'land' : null, `coût de ${St().cardName(s, c)}`);
    { const gm = i.text.match(GIFT_RE); if (gm) { item.giftAsk = true; item.giftTo = null; addAsk(s, pid, `${St().cardName(s, c)} : promettre « ${gm[1]} » à un adversaire ?`, { op: 'giftCast', sid: item.sid, gift: gm[1] }, c.key); } } // 702.174a : choisi en lançant
    // Coûts additionnels : « As an additional cost to cast this spell, pay X life / sacrifice a creature / discard a card »
    for (const ac of i.rmods.filter((m) => m.k === 'addCost')) {
      let m2; const why = `coût additionnel de ${St().cardName(s, c)}`;
      if (/^pay X life$/i.test(ac.txt)) { loseLife(s, pid, opts.x || 0); paidLife(s, pid, opts.x || 0); L(s, pid, `${pn(s, pid)} paie ${opts.x || 0} PV (${why}).`, [], 'life'); }
      else if ((m2 = ac.txt.match(/^pay (\d+) life$/i))) { loseLife(s, pid, +m2[1]); paidLife(s, pid, +m2[1]); L(s, pid, `${pn(s, pid)} paie ${m2[1]} PV (${why}).`, [], 'life'); }
      else if ((m2 = ac.txt.match(/^sacrifice (an?|one) ([a-z]+) or discard a card$/i))) addChoice(s, pid, 'sacrifice', 1, m2[2] + '|disc', why); // Demand Answers
      else if ((m2 = ac.txt.match(/^sacrifice (an?|one|two) ([a-z ]+?)$/i))) addChoice(s, pid, 'sacrifice', N(m2[1], {}), m2[2].replace(/s$/, ''), why);
      else if ((m2 = ac.txt.match(/^discard (an?|one|two) ([a-z ]*?)cards?$/i))) addChoice(s, pid, 'discard', N(m2[1], {}), /land/.test(m2[2]) ? 'land' : null, why);
      else L(s, pid, `✋ À faire à la main pour §0 : « ${ac.txt} » (${why}).`, [c.key], 'manual');
    }
    L(s, pid, `${pn(s, pid)} lance §0${chk.via ? ' ' + chk.via : ''}${opts.x ? ' (X = ' + opts.x + ')' : ''}${kicked ? ' avec kicker' : ''}${chk.tax ? ' (taxe +' + chk.tax + ')' : ''}${chk.adj ? ' (coût ' + (chk.adj > 0 ? '+' : '') + chk.adj + ')' : ''}${opts.free || chk.freeBy ? ' sans payer son coût' : ''}${paid && paid.length ? ' — engage : ' + paid.join(', ') : ''}.`, [c.key], 'cast');
    if (opts.force && !opts.byEffect) L(s, pid, `(lancé hors des règles normales : effet de carte)`, [], 'warn');
    if (chk.forced) L(s, pid, `✋ Lancé hors des règles (Maj) : ${chk.forced} Paie le coût toi-même si besoin.`, [], 'warn');
    // Prouesse
    if (!/\bCreature\b/.test(i.type)) for (const o of bfCards(s)) if (o.ctrl === pid && kwOf(s, o).prowess) { o.mods = (o.mods || []).concat({ p: 1, t: 1 }); L(s, pid, `Prouesse : §0 gagne +1/+1.`, [o.key]); }
    fire(s, 'cast', { pid, item, type: i.type });
    fire(s, 'oppcast', { pid, item, type: i.type });
    const PC = s.players[pid]; if (!PC.castT || PC.castT.n !== s.turn.n) PC.castT = { n: s.turn.n, k: 0 }; PC.castT.k++;
    if (!s.castsT || s.castsT.n !== s.turn.n) s.castsT = { n: s.turn.n, ids: [] }; s.castsT.ids.push(c.id); (s.castsT.by = s.castsT.by || []).push(pid);
    fire(s, 'F:SpellCast', { pid, item, card: c, nthCast: PC.castT.k });
    // Extorsion : pour chaque permanent avec extorsion, payer {W/B} pour drainer 1 PV à chaque adversaire
    for (const o of bfCards(s)) if (o.ctrl === pid && !o.faceDown) for (const m of info(s.db, o).rmods) if (m.k === 'extort' && planPay(s, pid, '{W/B}', 0, 0).ok)
      addAsk(s, pid, `Extorsion de ${St().cardName(s, o)} : payer {W/B} pour que chaque adversaire perde 1 PV (et tu les gagnes) ?`, { op: 'mayPay', it: { ctrl: pid, key: o.key, srcId: o.id, targets: [] }, srcId: o.id, life: 0, cost: '{W/B}', yes: 'each opponent loses 1 life. You gain ' + living(s).filter((q) => q !== pid).length + ' life', no: '' }, o.key);
    // Tempête : une copie pour chaque sort lancé avant celui-ci ce tour-ci (par tous les joueurs)
    if (/^Gravestorm\b/m.test(i.text)) { const n = s.gyBf && s.gyBf.n === s.turn.n ? s.gyBf.k : 0; if (n > 0) { L(s, pid, `Tempête funèbre : ${n} copie(s) de §0.`, [c.key]); copySpell(s, pid, item, n); } } // 702.69
    if (/^Demonstrate\b/m.test(i.text)) addAsk(s, pid, `Démonstration (${St().cardName(s, c)}) : copier ce sort ? (un adversaire choisi en aura aussi une copie)`, { op: 'demo', sid: item.sid }, c.key); // 702.144
    { const spent = chk.plan ? chk.plan.spent || 0 : 0; for (const o of bfCards(s)) if (o.ctrl === pid && /^Increment\b/m.test(info(s.db, o).text) && spent > Math.min(pt(s, o).p, pt(s, o).t)) pushItem(s, { kind: 'ability', trig: true, srcId: o.id, key: o.key, ctrl: pid, text: 'Put a +1/+1 counter on CARDNAME.', cond: 'incrément', needT: false, nT: 0 }); } // 702.181
    if (i.rmods.some((m) => m.k === 'storm')) { const n = s.order.reduce((a, q) => a + (s.players[q].castT && s.players[q].castT.n === s.turn.n ? s.players[q].castT.k : 0), 0) - 1; if (n > 0) { L(s, pid, `Tempête : ${n} copie(s) de §0.`, [c.key]); copySpell(s, pid, item, n); } }
    // Ripple (702.59) : « Ripple N » accordé aux sorts que tu lances (Thrumming Stone)
    { let rn = 0; for (const o of bfCards(s)) { if (o.ctrl !== pid) continue;
        for (const st of info(s.db, o).statics) if (st.rippleN && fgValid(s, o, st.fg.Affected || 'Card.YouCtrl', { card: c })) rn = Math.max(rn, st.rippleN); }
      if (rn) pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: pid, text: 'Ripple ' + rn, cond: 'lancement', op: 'ripple', max: rn, cname: i.name, needT: false, nT: 0 }); }
    // Cascade : capacité déclenchée au lancement, mise sur la pile au-dessus du sort (702.85a)
    for (const m of i.rmods) if (m.k === 'cascade') { pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: pid, text: 'Cascade', cond: 'lancement', op: 'cascade', max: mvOf(s, c) - 1, needT: false, nT: 0 }); L(s, pid, `⚡ Cascade de §0 sur la pile.`, [c.key], 'trigger'); }
    if (fromEx) fire(s, 'playExile', { pid });
    if (s.prio) startPrio(s, pid);
    return item;
  }

  // Actions spéciales hors lancement : prédire (foretell), préparer (plot), exhumer (unearth).
  // Créatures attaquantes non bloquées de pid (ninjutsu)
  const ninUnbl = (s, pid) => (s.combat ? Object.keys(s.combat.attackers).filter((a) => s.cards[a] && s.cards[a].ctrl === pid && zoneOf(s, a) === 'battlefield' && !Object.values(s.combat.blockers).some((b) => String(b) === String(a))) : []);
  function specialCheck(s, pid, id, kind, x) {
    const c = s.cards[id]; const loc = c && St().locate(s, id);
    if (!c || !loc || loc.pid !== pid) return { ok: false, why: 'Ce n’est pas ta carte.' };
    if (/^unlock[01]$/.test(kind)) { const i = +kind.slice(6); const fc = ((s.db[c.key] || {}).faces || [])[i];
      if (loc.zone !== 'battlefield' || c.ctrl !== pid || !c.doors || c.doors[i] || !fc) return { ok: false, why: 'Pas de porte verrouillée à déverrouiller.' };
      if (!s.turn || pending(s) || !s.prio || s.prio.pid !== pid || !sorceryTime(s, pid)) return { ok: false, why: 'On déverrouille une porte pendant sa phase principale, pile vide.' };
      const plan = planPay(s, pid, fc.cost || '', 0, 0); if (!plan.ok) return { ok: false, why: 'Pas assez de mana pour déverrouiller cette porte.' };
      return { ok: true, plan, door: i }; }
    if (kind === 'unmorph') {
      const d0 = s.db[c.key] || {}; const mm = (d0.text || '').match(/^(Morph|Megamorph|Disguise) ((?:\{[^}]+\})+)/m);
      // Carte voilée ou manifestée : on la retourne en payant son coût de mana (si c'est une carte de créature)
      let cost0 = mm ? mm[2] : null, mk0 = mm ? mm[1].toLowerCase() : null;
      if (!cost0 && (c.cloaked || c.manifested) && /\bCreature\b/.test(d0.type || '')) { cost0 = d0.cost || '{0}'; mk0 = c.cloaked ? 'cloak' : 'manifest'; }
      if (loc.zone !== 'battlefield' || c.ctrl !== pid || !c.faceDown || !cost0) return { ok: false, why: 'Cette carte ne peut pas être retournée ainsi.' };
      const mm2 = [null, mk0, cost0];
      if (!s.prio || s.prio.pid !== pid) return { ok: false, why: 'Tu n’as pas la priorité.' };
      const plan = planPay(s, pid, mm2[2], 0, 0); if (!plan.ok) return { ok: false, why: `Pas assez de mana pour la retourner (coût ${mm2[2]}).` };
      return { ok: true, plan, mk: mm2[1], cost: mm2[2] }; }
    if (kind === 'prep') { const d = s.db[c.key] || {}; const fc = d.layout === 'prepare' && (d.faces || [])[1];
      if (loc.zone !== 'battlefield' || c.ctrl !== pid || !c.prepared || !fc) return { ok: false, why: 'Cette carte n’est pas prête.' };
      if (!s.prio || s.prio.pid !== pid) return { ok: false, why: 'Tu n’as pas la priorité.' };
      if (!/\bInstant\b/.test(fc.type || '') && !sorceryTime(s, pid)) return { ok: false, why: 'Ce sort se lance pendant ta phase principale, pile vide.' };
      const plan = planPay(s, pid, String(fc.cost || ''), x || 0, 0); if (!plan.ok) return { ok: false, why: 'Pas assez de mana pour lancer la copie.' };
      return { ok: true, plan, fc }; }
    const m = info(s.db, c).rmods.find((x) => x.k === kind); if (!m) return { ok: false, why: 'Cette carte n’a pas cette capacité.' };
    if (!s.turn || s.turn.step === 'mulligan' || pending(s)) return { ok: false, why: 'Pas maintenant.' };
    if (!s.prio || s.prio.pid !== pid) return { ok: false, why: 'Tu n’as pas la priorité.' };
    if (kind === 'foretell') { if (loc.zone !== 'hand') return { ok: false, why: 'Se prédit depuis la main.' }; if (s.turn.pid !== pid) return { ok: false, why: 'On prédit pendant son propre tour.' }; }
    else if (kind === 'ninjutsu') { const mm = info(s.db, c).rmods.find((y) => y.k === 'ninjutsu');
      if (!(loc.zone === 'hand' || (mm && mm.cmd && loc.zone === 'command'))) return { ok: false, why: 'Le ninjutsu s’active depuis la main.' };
      if (!s.combat || !['blockers', 'fsdamage', 'damage'].includes(s.turn.step) || !ninUnbl(s, pid).length) return { ok: false, why: 'Il faut une de tes créatures attaquantes non bloquées (une fois les bloqueurs déclarés).' }; }
    else if (kind === 'plot') { if (loc.zone !== 'hand') return { ok: false, why: 'Se prépare depuis la main.' }; if (!sorceryTime(s, pid)) return { ok: false, why: 'Se prépare pendant ta phase principale, pile vide.' }; }
    else if (/^(unearth|embalm|eternalize|encore)$/.test(kind)) { if (loc.zone !== 'graveyard') return { ok: false, why: 'Depuis le cimetière seulement.' }; if (!sorceryTime(s, pid)) return { ok: false, why: 'Seulement pendant ta phase principale, pile vide (comme un rituel).' }; }
    else if (kind === 'cycling') { if (loc.zone !== 'hand') return { ok: false, why: 'Le cyclage se fait depuis la main.' }; }
    else if (kind === 'reinforce') { if (loc.zone !== 'hand') return { ok: false, why: 'Le renfort se fait depuis la main.' }; }
    else if (kind === 'transmute') { if (loc.zone !== 'hand') return { ok: false, why: 'La transmutation se fait depuis la main.' }; if (!sorceryTime(s, pid)) return { ok: false, why: 'On transmute pendant sa phase principale, pile vide.' }; }
    else if (kind === 'suspend') { if (loc.zone !== 'hand') return { ok: false, why: 'Se suspend depuis la main.' }; if (!/\bInstant\b/.test(info(s.db, c).type) && !kwOf(s, c).flash && !sorceryTime(s, pid)) return { ok: false, why: 'Se suspend quand tu pourrais lancer ce sort.' }; }
    else if (kind === 'station') {
      if (loc.zone !== 'battlefield' || c.ctrl !== pid) return { ok: false, why: 'Le vaisseau doit être en jeu sous ton contrôle.' };
      if (!sorceryTime(s, pid)) return { ok: false, why: 'La station se fait pendant ta phase principale, pile vide.' };
      const crew = bfCards(s).filter((o) => o.ctrl === pid && o.id !== c.id && !o.tapped && isCreature(s.db, o)).sort((a, b) => pt(s, b).p - pt(s, a).p);
      if (!crew.length) return { ok: false, why: 'Il faut une autre créature dégagée.' };
      return { ok: true, plan: null, crew: crew.map((o) => o.id) }; // le joueur choisit laquelle engager
    }
    else if (kind === 'crew') {
      if (loc.zone !== 'battlefield' || c.ctrl !== pid) return { ok: false, why: 'Le véhicule doit être en jeu sous ton contrôle.' };
      if (c.crewed) return { ok: false, why: 'Ce véhicule est déjà piloté ce tour-ci.' };
      // Équipage : les créatures dégagées les plus faibles d'abord, jusqu'à atteindre la force demandée.
      const crew = bfCards(s).filter((o) => o.ctrl === pid && o.id !== c.id && !o.tapped && isCreature(s.db, o)).sort((a, b) => pt(s, a).p - pt(s, b).p);
      const big = crew.find((o) => pt(s, o).p >= m.n);
      let pick = big ? [big] : []; let tot = big ? pt(s, big).p : 0;
      if (!big) for (const o of crew.slice().reverse()) { if (tot >= m.n) break; pick.push(o); tot += Math.max(0, pt(s, o).p); }
      if (tot < m.n) return { ok: false, why: `Il faut des créatures dégagées de force totale ${m.n} pour piloter.` };
      return { ok: true, plan: null, crew: pick.map((o) => o.id) };
    }
    if (kind === 'crew') return { ok: false };
    const cost = kind === 'foretell' ? '{2}' : m.cost;
    // « Abilities you activate that aren't mana abilities cost {N} less » (Zirda, the Dawnwaker)
    let abilRed = 0;
    if (!/\bMana\b/.test(String(kind || ''))) {
      for (const o of bfCards(s)) if (o.ctrl === pid) for (const st of info(s.db, o).statics) if (st.costLessAbil) abilRed -= st.costLessAbil;
      // « ne peut pas réduire le coût à moins d'un mana » : le générique reste ≥ 1
      if (kind === 'ninjutsu') for (const o of bfCards(s)) if (o.ctrl === pid) for (const st of info(s.db, o).statics) if (st.costLessNinjutsu) abilRed -= st.costLessNinjutsu;
      if (abilRed < 0) { const g0 = parseCost(cost).generic || 0; if (g0 > 0) abilRed = Math.max(abilRed, 1 - g0); }
    }
    const plan = planPay(s, pid, cost, 0, abilRed);
    if (!plan.ok) return { ok: false, why: `Pas assez de mana : coût ${cost}.` };
    return { ok: true, plan, cost };
  }
  function sagaSc(s, c) { const d = c && s.db[c.copyOf || c.key]; const sc = d && d.forge && /\bSaga\b/.test(info(s.db, c).type) ? fgScript(d, info(s.db, c).name) : null; return sc && sc.chap ? sc : null; }
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
  function chapterTrig(s, c, from, to) { const sc = sagaSc(s, c); if (!sc) return;
    for (let k = Math.max(1, from + 1); k <= Math.min(to, sc.chap.n); k++) { const ref = sc.chap.refs[k - 1]; const p = ref && fgNode(sc, ref); if (!p) continue;
      const tx = String(p.SpellDescription || '').replace(/CARDNAME|NICKNAME/g, St().cardName(s, c)); const nT = countTargets(tx);
      pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: c.ctrl, text: tx, fgRef: ref, cond: 'chapitre ' + ROMAN[k - 1], needT: nT > 0, nT, targets: [], chapter: k, chapLast: k === sc.chap.n });
      L(s, c.ctrl, `📜 Chapitre ${ROMAN[k - 1]} de §0 : « ${tx.slice(0, 200)} »`, [c.key], 'trigger'); } }
  const INCUBATOR = { key: 'tok:incubator', name: 'Incubator', nameFr: 'Incubateur', type: 'Token Artifact — Incubator', typeFr: 'Jeton artefact — Incubateur', text: '{2}: Transform CARDNAME.', colors: 'c', layout: 'transform', img: null,
    faces: [{ name: 'Incubator', type: 'Token Artifact — Incubator', text: '{2}: Transform CARDNAME.' }, { name: 'Phyrexian Token', type: 'Token Artifact Creature — Phyrexian', text: '', power: '0', toughness: '0' }] };
  // TwoPiles : l'opposant choisi (ou toi) sépare, puis le choix du tas, puis ChosenPile / UnchosenPile sur fgMem
  function pilesNext(s, st) { const me = s.cards[st.srcId]; if (!me) return;
    if (!st.sep) { addPick(s, st.ctrl, `${St().cardName(s, me)} : quel adversaire sépare les cartes ?`, st.seps, { op: 'fgPick', what: 'pilesep', st, it: st.it, srcId: st.srcId }, st.it.key, 0, st.seps.map((q) => pn(s, q))); return; }
    addMulti(s, st.sep, `${St().cardName(s, me)} : sépare ces cartes en deux tas — coche celles du tas 1${st.faceDown ? ' (face cachée)' : ''}, les autres forment le tas 2.`, st.pool.map((id) => ({ v: id, key: s.cards[id].key, label: St().cardName(s, s.cards[id]), sel: false })), { op: 'fgPiles', st }, st.it.key); }
  function unlockDoor(s, pid, c, i, paid) {
    c.doors = c.doors || [false, false]; if (c.doors[i]) return; c.doors[i] = true;
    const fc = ((s.db[c.key] || {}).faces || [])[i] || {}; L(s, pid, `🚪 ${pn(s, pid)} déverrouille « ${fc.name} » (§0)${paid && paid.length ? ' — engage : ' + paid.join(', ') : ''}.`, [c.key]);
    fire(s, 'F:UnlockDoor', { pid, card: c, door: i }); if (c.doors[0] && c.doors[1]) fire(s, 'F:FullyUnlock', { pid, card: c });
  }
  function doorOp(s, pid, v) { const [id, op] = String(v).split('|'); const c = s.cards[id]; if (!c || !c.doors || !op) return false; const i = +op.slice(1);
    if (op[0] === 'u') unlockDoor(s, pid, c, i); else if (c.doors[i]) { c.doors[i] = false; L(s, pid, `🔒 ${pn(s, pid)} verrouille « ${(((s.db[c.key] || {}).faces || [])[i] || {}).name} » (§0).`, [c.key]); } return true; }
  function specialAct(s, pid, id, kind, x) {
    const chk = specialCheck(s, pid, id, kind, x); const c = s.cards[id];
    if (!chk.ok) { warn(s, pid, chk.why); return; }
    if (/^unlock[01]$/.test(kind)) { const paid = execPay(s, pid, chk.plan); unlockDoor(s, pid, c, chk.door, paid); if (s.prio) startPrio(s, pid); return; }
    if (kind === 'unmorph') { execPay(s, pid, chk.plan); c.faceDown = false; c.cloaked = false; c.manifested = false;
      L(s, pid, `${pn(s, pid)} paie ${chk.cost} et retourne §0 face visible (${chk.mk}).`, [c.key]);
      if (chk.mk === 'megamorph') addCtr(s, c, '+1/+1', 1);
      fire(s, 'permFaceUp', { card: c, pid });
      MT.Rules.onFaceUp(s, c, pid); if (s.prio) startPrio(s, pid); return; }
    if (kind === 'prep') { execPay(s, pid, chk.plan); c.prepared = false; const tx = clean(chk.fc.text || '', chk.fc.name); const nT = countTargets(tx);
      pushItem(s, { kind: 'spell', copy: true, cardId: null, key: c.key, ctrl: pid, text: tx, x: x || 0, nT, needT: nT > 0, from: 'prep' }); L(s, pid, `✨ ${pn(s, pid)} lance une copie de « ${chk.fc.name} » (§0 n’est plus prêt).`, [c.key]); if (s.prio) startPrio(s, pid); return; }
    if (kind === 'station') {
      const cands = (chk.crew || []).filter((x) => s.cards[x]);
      if (!cands.length) return;
      addPick(s, pid, 'Quelle créature engager pour la station ?', cands, { op: 'station', id: c.id }, c.key, 0,
        cands.map((x) => St().cardName(s, s.cards[x]) + ' (' + pt(s, s.cards[x]).p + '/' + pt(s, s.cards[x]).t + ')'));
      return;
    }
    if (kind === 'crew') {
      for (const id2 of chk.crew) tapSet(s, s.cards[id2], true);
      c.crewed = true; fire(s, 'F:BecomesCrewed', { card: c, pid });
      L(s, pid, `${pn(s, pid)} pilote §0 en engageant ${chk.crew.map((_, k) => '§' + (k + 1)).join(', ')} : c'est une créature jusqu'à la fin du tour.`, [c.key].concat(chk.crew.map((x) => s.cards[x].key)));
      if (s.prio) startPrio(s, pid);
      return;
    }
    const paid = execPay(s, pid, chk.plan);
    const eng = paid && paid.length ? ' — engage : ' + paid.join(', ') : '';
    if (kind === 'ninjutsu') { const un = ninUnbl(s, pid); addPick(s, pid, `${St().cardName(s, c)} : ninjutsu — renvoie dans ta main une créature attaquante non bloquée`, un, { op: 'ninja', id }, c.key, null, un.map((a) => St().cardName(s, s.cards[a]))); return; }
    // Cyclage, exhumer, embaumer, éterniser : capacités activées (défausse / exil = coût), l'effet va sur la pile
    if (kind === 'reinforce') { const m = info(s.db, c).rmods.find((x) => x.k === 'reinforce'); St().moveCard(s, pid, id, { zone: 'graveyard' }, true); L(s, pid, `${pn(s, pid)} défausse §0 (renfort)${eng}.`, [c.key]); // 702.77
      pushItem(s, { kind: 'ability', srcId: c.id, key: c.key, ctrl: pid, text: `Put ${m.n === 1 ? 'a +1/+1 counter' : m.n + ' +1/+1 counters'} on target creature.`, cond: 'renfort', needT: true, nT: 1, targets: [] }); fire(s, 'oppdiscard', { pid, card: c }); if (s.prio) startPrio(s, pid); return; }
    if (kind === 'transmute') { const mv = (s.db[c.key] || {}).cmc || 0; St().moveCard(s, pid, id, { zone: 'graveyard' }, true); L(s, pid, `${pn(s, pid)} transmute §0${eng}.`, [c.key]);
      pushItem(s, { kind: 'ability', srcId: c.id, key: c.key, ctrl: pid, text: `Chercher une carte de valeur de mana ${mv}`, cond: 'transmutation', op: 'cycle', mv, needT: false, nT: 0 }); fire(s, 'oppdiscard', { pid, card: c }); if (s.prio) startPrio(s, pid); return; }
    if (kind === 'cycling') {
      const m = info(s.db, c).rmods.find((x) => x.k === 'cycling');
      St().moveCard(s, pid, id, { zone: 'graveyard' }, true);
      L(s, pid, `${pn(s, pid)} recycle §0${eng}.`, [c.key]);
      pushItem(s, { kind: 'ability', srcId: c.id, key: c.key, ctrl: pid, text: m && m.find ? `Chercher une carte « ${m.find} »` : 'Piocher une carte', cond: 'cyclage', op: 'cycle', find: m && m.find, needT: false, nT: 0 });
      fire(s, 'oppdiscard', { pid, card: c }); fire(s, 'F:Cycled', { pid, card: c });
      if (s.prio) startPrio(s, pid);
      return;
    }
    if (kind === 'encore') {
      St().moveCard(s, pid, id, { zone: 'exile' }, true); // exiler la carte fait partie du coût
      pushItem(s, { kind: 'ability', srcId: c.id, key: c.key, ctrl: pid, text: 'Encore : créer un jeton copie pour chaque adversaire, avec la célérité', cond: 'encore', op: 'encore', needT: false, nT: 0 });
      L(s, pid, `${pn(s, pid)} active l'encore de §0${eng} (carte exilée).`, [c.key], 'cast');
      return;
    }
    if (kind === 'unearth') {
      pushItem(s, { kind: 'ability', srcId: c.id, key: c.key, ctrl: pid, text: 'Revient sur le champ de bataille avec la célérité (exilée à la fin du tour)', cond: 'exhumer', op: 'unearth', needT: false, nT: 0 });
      L(s, pid, `${pn(s, pid)} active l'exhumation de §0${eng}.`, [c.key], 'cast');
    } else if (kind === 'embalm' || kind === 'eternalize') {
      St().moveCard(s, pid, id, { zone: 'exile' }, true); // exiler la carte fait partie du coût
      pushItem(s, { kind: 'ability', srcId: c.id, key: c.key, ctrl: pid, text: kind === 'embalm' ? 'Créer un jeton copie, Zombie blanc sans coût de mana' : 'Créer un jeton copie, Zombie noir 4/4 sans coût de mana', cond: kind === 'embalm' ? 'embaumement' : 'éternisation', op: kind, needT: false, nT: 0 });
      L(s, pid, `${pn(s, pid)} ${kind === 'embalm' ? 'embaume' : 'éternise'} §0 (exilée)${eng}.`, [c.key], 'cast');
    } else {
      St().moveCard(s, pid, id, { zone: 'exile' }, true);
      if (kind === 'suspend') { const m = info(s.db, c).rmods.find((x) => x.k === 'suspend'); c.counters = Object.assign({}, c.counters, { time: m.n }); c.suspended = true; L(s, pid, `${pn(s, pid)} suspend §0 avec ${m.n} marqueur(s) temps${eng}.`, [c.key]); }
      else if (kind === 'foretell') { c.foretold = s.turn.n; fire(s, 'F:Foretell', { pid, card: c }); L(s, pid, `${pn(s, pid)} prédit une carte (exilée, lançable à partir du prochain tour)${eng}.`); }
      else { c.plotted = s.turn.n; L(s, pid, `${pn(s, pid)} prépare §0 (plot : lançable gratuitement à un prochain tour)${eng}.`, [c.key]); }
    }
    if (s.prio) startPrio(s, pid);
  }

  function playLand(s, pid, id, via) {
    const p = s.players[pid];
    p.landsPlayed = (p.landsPlayed || 0) + 1;
    const c = s.cards[id];
    St().moveCard(s, pid, id, { zone: 'battlefield', pid }, !!via);
    if (via) L(s, pid, `${p.name} joue §0 ${via}.`, [c.key]);
    fire(s, 'F:LandPlayed', { pid, card: c });
  }

  const GY_AURA = /^Enchant creature card in a graveyard/im; // Animate Dead, Necromancy, Dance of the Dead
  function targetOk(s, t, it2) {
    if (!t) return false;
    if (t.pid) return s.players[t.pid] && !s.players[t.pid].lost;
    if (t.id) return zoneOf(s, t.id) === 'battlefield' || (!!it2 && /\bgraveyards?\b/i.test(String(it2.tText || it2.text || '')) && zoneOf(s, t.id) === 'graveyard');
    if (t.sid) return s.stack.some((x) => x.sid === t.sid);
    return false;
  }

  // « Do this only once each turn » : le joueur l'a fait (oui à « you may », paiement accepté)
  function onceDone(s, it) { const oc = it && it.once && s.cards[it.once.id]; if (oc) { oc.onceT = oc.onceT || {}; oc.onceT[it.once.k] = s.turn.n; } }
  function resolveTop(s) {
    s.fgEvt = (s.fgEvt || 0) + 1;
    for (const q in s.players) if (s.players[q].lifeSeen == null) s.players[q].lifeSeen = s.players[q].life;
    const it = s.stack.pop();
    if (!it) return;
    s.resCtrl = it.ctrl; s.resTrig = it.trig ? it.ctrl : null; s.resSrc = it.srcId || it.cardId || null;
    if (it.kind === 'spell' && it.copy) { // copie de sort : pas de carte ; un permanent copié devient un jeton
      const c = { id: null, key: it.key, ctrl: it.ctrl, owner: it.ctrl, half: it.half };
      const i = info(s.db, c);
      if (it.targets.length && !it.targets.some((t) => targetOk(s, t))) { L(s, it.ctrl, `La copie de §0 n'a plus de cible valide.`, [it.key]); return; }
      if (/\b(Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(i.type) && !/\b(Instant|Sorcery)\b/.test(i.type)) { L(s, it.ctrl, `La copie de §0 se résout et devient un jeton.`, [it.key], 'resolve'); copyToken(s, it.ctrl, c, 1, ''); return; }
      L(s, it.ctrl, `La copie de §0 se résout.`, [it.key], 'resolve');
      runEffects(s, it, i.text, c);
      return;
    }
    if (it.kind === 'spell') {
      const c = s.cards[it.cardId];
      if (!c) return;
      const i = info(s.db, c);
      const perm = /\b(Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(i.type) && !/\b(Instant|Sorcery)\b/.test(i.type);
      const tOk = (t) => (it.gyAura ? !!t.id && zoneOf(s, t.id) === 'graveyard' && isCreature(s.db, s.cards[t.id]) : targetOk(s, t));
      if ((it.targets.length || it.gyAura) && !it.mutT && !it.targets.some(tOk)) {
        L(s, it.ctrl, `§0 n'a plus de cible valide : le sort est contrecarré.`, [c.key]);
        St().placeCard(s, it.cardId, c.owner, 'graveyard');
        return;
      }
      if (perm && it.mutT) { const T = s.cards[it.mutT];
        if (T && zoneOf(s, T.id) === 'battlefield' && T.owner === it.ctrl && isCreature(s.db, T) && !/\bHuman\b/.test(info(s.db, T).type)) { addPick(s, it.ctrl, `Mutation : mettre ${St().cardName(s, c)} sur ou sous ${St().cardName(s, T)} ?`, ['over', 'under'], { op: 'mutate', id: c.id, tgt: T.id }, c.key, 0, ['Dessus', 'Dessous']); return; }
        L(s, it.ctrl, `La cible de la mutation n'est plus valide : §0 arrive comme une créature.`, [c.key]); }
      if (perm) {
        const tgt = (/\bAura\b/.test(i.type) || it.bestow) && it.targets[0] && it.targets[0].id && s.cards[it.targets[0].id];
        c.castX = it.x || 0;
        { const gm = it.giftAsk && i.text.match(GIFT_RE); if (gm) { const q = it.giftTo && s.players[it.giftTo] && !s.players[it.giftTo].lost ? it.giftTo : null; giftGive(s, it.ctrl, gm[1], q, c.key); } }
        St().placeCard(s, it.cardId, it.ctrl, 'battlefield', tgt ? { x: Math.min(0.94, tgt.x + 0.015), y: Math.max(0, tgt.y - 0.06) } : null);
        if (tgt) c.attachedTo = tgt.id;
        { const tp = /enchant player/i.test(i.text) && it.targets[0] && it.targets[0].pid; // « Enchant player » (Curse of Opulence)
          if (tp && s.players[tp] && s.players[tp].lost !== true) { c.enchPlayer = tp; L(s, it.ctrl, `§0 est attaché(e) au joueur ${pn(s, tp)}.`, [c.key]); } }
        if (it.giftAsk) c.giftP = !!it.giftTo;
        if (it.bestow) { c.bestow = true; L(s, c.ctrl, `Bestow : §0 est une aura tant qu'elle est attachée.`, [c.key]); }
        if (c.morphCast) { c.faceDown = true; c.cloaked = c.morphCast === 'disguise'; c.morphCast = null; } // arrive face cachée (déguisement : protection {2})
        L(s, it.ctrl, `§0 se résout et arrive sur le champ de bataille.`, [c.key], 'resolve');
        if (c.dashed) { c.dashed = false; c.permKw = Object.assign({}, c.permKw, { haste: true }); s.delayed = (s.delayed || []).concat({ end: true, id: c.id, from: 'battlefield', to: 'hand', key: c.key }); L(s, it.ctrl, `§0 a été lancé(e) avec Dash : célérité, et retour dans la main au début de la prochaine étape de fin.`, [c.key]); }
        if (c.evoked) { c.evoked = false; pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: it.ctrl, text: 'Sacrifice CARDNAME.', cond: 'évocation', needT: false, nT: 0 }); }
        onEnter(s, c, 'stack');
      } else {
        L(s, it.ctrl, `§0 se résout.`, [c.key], 'resolve');
        runEffects(s, it, i.text, c);
        if (s.cards[it.cardId] && !St().locate(s, it.cardId)) {
          const rb = it.from === 'hand' && !it.flashback && /^Rebound(?: \(|$)/m.test(i.text);
          const ci = !it.flashback && !it.adventure && /^Cipher\b/m.test(i.text) && bfCards(s).filter((o) => o.ctrl === it.ctrl && isCreature(s.db, o));
          if (ci && ci.length) { St().placeCard(s, it.cardId, c.owner, 'exile'); addPick(s, it.ctrl, `Chiffrement : encoder ${St().cardName(s, c)} sur une de tes créatures ?`, ci.map((o) => o.id).concat('none'), { op: 'cipher', id: c.id }, c.key, 0, ci.map((o) => St().cardName(s, o)).concat('Non')); return; }
          if (/^Paradigm\b/m.test(i.text) && !it.flashback) { St().placeCard(s, it.cardId, c.owner, 'exile'); c.paradigm = true; L(s, it.ctrl, `§0 est exilé(e) (paradigme) : une copie pourra être lancée au début de chacune de tes phases principales précombat.`, [c.key]); return; } // 702.183
          St().placeCard(s, it.cardId, c.owner, rb || it.adventure || it.flashback || /exile CARDNAME/i.test(i.text) ? 'exile' : 'graveyard');
          if (rb) { c.rebound = true; L(s, it.ctrl, `§0 est exilé(e) (rebond) : il pourra être relancé gratuitement à ton prochain entretien.`, [c.key]); }
          if (it.adventure) { c.onAdventure = true; L(s, it.ctrl, `§0 part à l'aventure (exil) : la créature pourra être lancée depuis l'exil.`, [c.key]); }
        }
        c.half = null;
      }
    } else {
      if (it.targets.length && !it.targets.some((t) => targetOk(s, t, it) && ownerTOk(s, it, t))) { L(s, it.ctrl, `La capacité de §0 n'a plus de cible valide.`, [it.key]); return; }
      L(s, it.ctrl, `La capacité de §0 se résout.`, [it.key], 'resolve');
      if (it.op === 'cascade') return revealUntil(s, it.ctrl, it.max, it.key, 'cascade');
      if (it.op === 'ripple') { // Ripple N : révéler N, proposer les cartes de même nom, le reste au fond
        const pid = it.ctrl, P = s.players[pid], n = it.max;
        const top = P.zones.library.slice(0, n);
        if (!top.length) return;
        const same = top.filter((id) => s.cards[id] && info(s.db, s.cards[id]).name === it.cname);
        L(s, pid, `Ripple ${n} : ${top.length} carte(s) révélée(s)${same.length ? `, dont ${same.length} au même nom` : ', aucune au même nom'}.`, [it.key]);
        for (const id of same) addAsk(s, pid, `${St().cardName(s, s.cards[id])} : la lancer sans payer son coût ? (Non → au-dessous de la bibliothèque)`, { op: 'rippleCast', id });
        for (const id of top) if (!same.includes(id)) { St().moveCard(s, pid, id, { zone: 'library' }, true); const lib = P.zones.library; const k2 = lib.indexOf(id); if (k2 >= 0) { lib.splice(k2, 1); lib.push(id); } }
        return;
      }
      if (it.op === 'reanimSac') {
        const t = s.cards[it.rid]; if (!t || zoneOf(s, t.id) !== 'battlefield') return;
        const q = t.ctrl; St().moveCard(s, q, t.id, { zone: 'graveyard' }, true); L(s, q, `${pn(s, q)} sacrifie §0.`, [t.key]); fire(s, 'F:Sacrificed', { pid: q, card: t });
        return;
      }
      if (it.op === 'enlist') { const c = s.cards[it.srcId], t2 = s.cards[it.tid]; if (!c || zoneOf(s, c.id) !== 'battlefield') return; const n = t2 ? pt(s, t2).p : 0; c.mods = (c.mods || []).concat({ p: n, t: 0 }); L(s, it.ctrl, `Enrôler : §0 gagne +${n}/+0 jusqu'à la fin du tour.`, [c.key]); return; }
      if (it.op === 'myriad') { const c = s.cards[it.srcId]; if (!c || !s.combat) return; const opps = living(s).filter((q) => q !== it.ctrl && q !== it.def); if (!opps.length) return;
        addMulti(s, it.ctrl, `Myriade (${St().cardName(s, c)}) : créer une copie attaquant quels adversaires ?`, opps.map((q) => ({ v: q, key: c.key, label: pn(s, q), sel: true })), { op: 'myriad', id: c.id }, c.key); return; }
      if (it.op === 'cipher') { const e = s.cards[it.eid]; if (!e || zoneOf(s, e.id) !== 'exile') return; addAsk(s, it.ctrl, `Chiffrement : copier ${St().cardName(s, e)} et lancer la copie sans payer son coût ?`, { op: 'cipherCast', id: e.id }, e.key); return; }
      if (it.op === 'echo') { const c = s.cards[it.srcId]; if (!c || zoneOf(s, c.id) !== 'battlefield') return; addAsk(s, it.ctrl, `Écho de ${St().cardName(s, c)} : payer ${it.cost} ? Sinon il est sacrifié.`, { op: 'cumUpkeep', id: c.id, cost: it.cost, lab: 'l’écho' }, c.key); return; }
      if (it.op === 'cumUp') { const c = s.cards[it.srcId]; if (!c || zoneOf(s, c.id) !== 'battlefield') return; addCtr(s, c, 'âge', 1); const age = (c.counters || {})['âge'] || 0; cumUpAsk(s, it.ctrl, c, it.cost, age); return; }
      if (it.op === 'ninja') { const c = s.cards[it.cid]; if (!c || !['hand', 'command'].includes(zoneOf(s, c.id))) return;
        St().moveCard(s, it.ctrl, c.id, { zone: 'battlefield', pid: it.ctrl }, true); c.tapped = true; if (s.combat) { s.combat.attackers[c.id] = it.def; c.atkTurn = s.turn.n; }
        L(s, it.ctrl, `§0 arrive sur le champ de bataille, engagé(e) et attaquant(e).`, [c.key]); return; }
      if (it.op === 'rebound') { const c = s.cards[it.cid]; if (!c || zoneOf(s, c.id) !== 'exile') return; addAsk(s, it.ctrl, `Rebond : lancer ${St().cardName(s, c)} depuis l'exil sans payer son coût ?`, { op: 'revealCast', id: c.id, mode: 'rebound' }, c.key); return; }
      if (it.op === 'ringSac') { if (s.combat && s.cards[it.oid]) { (s.combat.ringSac = s.combat.ringSac || []).push(it.oid); L(s, it.ctrl, `💍 L'Anneau : §0 sera sacrifié(e) à la fin du combat.`, [s.cards[it.oid].key]); } return; }
      if (it.op === 'mentor') { const c = s.cards[it.srcId]; const x = it.targets[0] && s.cards[it.targets[0].id];
        if (!x || !mentorOk(s, c, x)) { L(s, it.ctrl, `Mentor : la cible n'est plus valide.`, [it.key]); return; } addCtr(s, x, '+1/+1', 1); L(s, it.ctrl, `Mentor : §0 reçoit un marqueur +1/+1.`, [x.key]); return; }
      if (it.op === 'cycle') {
        if (it.mv != null) return startSearch(s, it.ctrl, `search your library for a card with mana value ${it.mv}, reveal it, put it into your hand`, { key: it.key, x: 0 });
        if (it.find) return startSearch(s, it.ctrl, `search your library for a ${it.find === 'land' ? 'land' : it.find === 'basic land' ? 'basic land' : it.find} card, reveal it, put it into your hand`, { key: it.key, x: 0 });
        return St().draw(s, it.ctrl, 1);
      }
      if (it.op === 'encore') { // un jeton copie par adversaire, avec la célérité
        const d = s.db[it.key] || {};
        const data = Object.assign({}, d, { key: 'tok:encore:' + it.key, typeFr: null, faces: null });
        const who = living(s).filter((q) => q !== it.ctrl).length;
        if (!who) { L(s, it.ctrl, `Aucun adversaire : aucun jeton créé (encore).`, [it.key]); return; }
        const avant = new Set(s.players[it.ctrl].zones.battlefield);
        makeTokens(s, it.ctrl, data, who);
        for (const id of s.players[it.ctrl].zones.battlefield) if (!avant.has(id) && s.cards[id]) s.cards[id].permKw = Object.assign({}, s.cards[id].permKw, { haste: true });
        L(s, it.ctrl, `Encore : ${who} jeton(s) copie de §0, avec la célérité.`, [it.key]);
        return;
      }
      if (it.op === 'unearth') {
        const c = s.cards[it.srcId]; if (!c || zoneOf(s, c.id) !== 'graveyard') { L(s, it.ctrl, `§0 n'est plus dans le cimetière.`, [it.key]); return; }
        St().moveCard(s, it.ctrl, c.id, { zone: 'battlefield', pid: it.ctrl }, true);
        c.permKw = Object.assign({}, c.permKw, { haste: true }); c.unearthed = true;
        L(s, it.ctrl, `§0 est exhumé (célérité, exilé à la fin du tour ou s'il quitte le champ de bataille).`, [c.key]);
        return;
      }
      if (it.op === 'embalm' || it.op === 'eternalize') { // copie de la carte : Zombie, sans coût de mana ; blanc (embaumer) ou noir 4/4 (éterniser)
        const d = s.db[it.key] || {}; const et = it.op === 'eternalize';
        const ty = String(d.type || '').replace(/^/, 'Token ').replace(/ — (.+)$/, (x, sub) => ' — ' + (/\bZombie\b/.test(sub) ? sub : 'Zombie ' + sub));
        const data = Object.assign({}, d, { key: 'tok:' + it.op + ':' + it.key, type: /—/.test(ty) ? ty : ty + ' — Zombie', typeFr: null, cost: '', cmc: 0, colors: et ? 'B' : 'W', faces: null },
          et ? { power: '4', toughness: '4' } : {});
        makeTokens(s, it.ctrl, data, 1);
        return;
      }
      if (it.once) {
        const oc = s.cards[it.once.id];
        if (oc && (oc.onceT || {})[it.once.k] === s.turn.n) { L(s, it.ctrl, `§0 : déjà fait une fois ce tour-ci, rien ne se passe.`, [it.key]); return; }
        if (!it.once.may) onceDone(s, it); // pas de choix : fait dès la résolution
      }
      if (it.op === 'suspTick') { // retirer un marqueur temps ; au dernier, nouveau déclencheur « tu peux la lancer »
        const c = s.cards[it.srcId]; if (!c || !c.suspended || zoneOf(s, c.id) !== 'exile') return;
        c.counters.time = Math.max(0, (c.counters.time || 0) - 1);
        L(s, it.ctrl, `Suspension : §0 perd un marqueur temps (reste ${c.counters.time}).`, [c.key]);
        if (!c.counters.time) { pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: it.ctrl, text: 'Dernier marqueur temps retiré : tu peux la lancer sans payer son coût', cond: 'suspension', op: 'suspCast', needT: false, nT: 0 }); if (s.prio) startPrio(s, s.turn.pid); }
        return;
      }
      if (it.op === 'suspCast') {
        const c = s.cards[it.srcId]; if (!c || zoneOf(s, c.id) !== 'exile') return;
        c.suspended = false;
        return addAsk(s, it.ctrl, `${St().cardName(s, c)} : la lancer sans payer son coût (suspension) ? (Non → elle reste en exil)`, { op: 'revealCast', id: c.id, mode: 'suspend' }, c.key);
      }
      const n0 = (s.choices || []).length; runEffects(s, it, it.text, it.srcId && s.cards[it.srcId]);
      if (it.chapter && s.cards[it.srcId]) { const ev = { card: s.cards[it.srcId], pid: it.ctrl, last: !!it.chapLast }; if ((s.choices || []).length > n0) (s.pendAR = s.pendAR || []).push({ id: it.srcId, pid: it.ctrl, last: !!it.chapLast, n0 }); else fire(s, 'F:AbilityResolves', ev); }
    }
  }

  // ---------- Effets ----------
  const N = (w, it) => { w = String(w).toLowerCase(); if (w === 'x') return it.x || 0; return NUM[w] != null ? NUM[w] : num(w); };
  const NW = '(a|an|one|two|three|four|five|six|seven|eight|nine|ten|x|\\d+)';
  // Permission de jouer des cartes exilées (« you may play those cards this turn »…)
  const MAYPLAY_RE = /^(?:(?:until end of turn|until the end of your next turn|until end of your next turn|until your next end step|during your next turn), )?(?:you may )?(play|cast) (?:it|that card|those cards|them|the exiled cards?|cards exiled this way|that spell|one of (?:them|those cards)|the card exiled this way)(?: this turn| until end of turn| until the end of your next turn| until end of your next turn| until your next end step| for as long as (?:it|that card|they|those cards) remains? exiled)?(?:,? and (?:you may spend mana as though it were mana of any (?:color|type)|mana of any type can be spent) to cast (?:it|that spell|them|those spells))?\.?$/i;
  const PERM = '((?:creature|artifact|enchantment|land|planeswalker|permanent|nonland permanent)(?:(?:, |,? or | and/or )(?:creature|artifact|enchantment|land|planeswalker|permanent|nonland permanent))*)s?(?: of (?:their|his or her|your) choice)?';

  function gainLife(s, pid, n) {
    if (n <= 0 || !s.players[pid]) return 0;
    if (fgStat(s, 'CantGainLife', { pid })) { L(s, pid, `${pn(s, pid)} ne peut pas gagner de points de vie.`, []); return 0; }
    if (fgRepls(s, 'lifeLoss').some(([o, p]) => fgValid(s, o, p.ValidPlayer || 'Player', { pid }))) { L(s, pid, `${pn(s, pid)} perd ${n} PV au lieu d'en gagner (effet de remplacement).`, []); loseLife(s, pid, n); return 0; } // Plague Drone
    n = fgApplyN(n, fgRepls(s, 'life').filter(([o, p]) => !p.ValidPlayer || p.ValidPlayer === 'Player' || (p.ValidPlayer === 'You') === (pid === o.ctrl)));
    if (n <= 0) { L(s, pid, `${pn(s, pid)} ne gagne pas de points de vie (effet de remplacement).`, []); return 0; }
    s.players[pid].life += n; pstAdd(s, pid, 'gained', n); s.players[pid].lifeSeen = (s.players[pid].lifeSeen != null ? s.players[pid].lifeSeen : s.players[pid].life - n) + n;
    fire(s, 'gainlife', { pid, dmg: n }); fire(s, 'F:LifeGained', { pid, dmg: n });
    return n;
  }
  function dealDamage(s, src, srcCtrl, tgt, n, combat) {
    if (n <= 0 || !tgt) return 0;
    // CantPreventDamage (Questing Beast…) : aucune prévention ; DamagePreventedOnce quand des blessures sont prévenues
    const noPrev = !!src && fgStatsAll(s, 'CantPreventDamage').some(([o, p]) => (!p.ValidSource || fgValid(s, o, p.ValidSource, { card: src })) && (p.IsCombat !== 'True' || !!combat));
    const n0 = n; const prev = () => { fire(s, 'F:DamagePreventedOnce', { card: src, other: tgt.id ? s.cards[tgt.id] : null, pid: tgt.pid || null, dmg: n0 }); return 0; };
    if (!tgt.redir && src) { // 614.9 : redirection (une fois par événement)
      const tv = tgt.pid ? { pid: tgt.pid } : { card: s.cards[tgt.id] };
      for (const [o, p, r] of fgRepls(s, 'dmgRedir')) {
        if (!fgValid(s, o, p.ValidTarget, tv)) continue;
        const to = r.to === 'Self' ? o : s.cards[o.attachedTo]; if (!to || to.id === tgt.id || zoneOf(s, to.id) !== 'battlefield') continue;
        L(s, o.ctrl, `Les blessures sont infligées à §0 à la place.`, [to.key]);
        return dealDamage(s, src, srcCtrl, { id: to.id, redir: true }, n, combat);
      }
    }
    if (src) n = fgApplyN(n, fgRepls(s, 'dmg').filter(([o, p, r]) => !(noPrev && (r.prevent || r.minus || r.keep || r.cap != null)) && (!p.ValidSource || fgValid(s, o, p.ValidSource, { card: src })) && (!p.ValidTarget || fgValid(s, o, p.ValidTarget, tgt.pid ? { pid: tgt.pid } : { card: s.cards[tgt.id] }))
      && (!p.IsCombat || (p.IsCombat === 'True') === !!combat)));
    if (n <= 0) { L(s, srcCtrl, `Les blessures infligées par §0 sont prévenues.`, src ? [src.key] : []); return prev(); }
    if (tgt.id && !noPrev) { const tc = s.cards[tgt.id]; const rc = fgRepls(s, 'dmgCtr').find(([o, p]) => o.id === tc.id && fgValid(s, o, p.ValidTarget, { card: tc }));
      if (rc) { const k = rc[2].ctr; const m = Math.min(rc[2].num != null ? rc[2].num : n, (tc.counters || {})[k] || 0);
        if (m && !ctrLocked(s, tc, k)) { tc.counters[k] -= m; if (!tc.counters[k]) delete tc.counters[k]; fire(s, 'F:CounterRemoved', { card: tc, ctr: k, dmg: m }); }
        L(s, srcCtrl, `Les blessures sont prévenues : ${m} marqueur(s) ${k} retiré(s) de §0.`, [tc.key]); return prev(); } }
    if (!noPrev && tgt.pid && src && s.players[tgt.pid]) { const P = s.players[tgt.pid]; const j = (P.srcShields || []).findIndex((x) => x.srcId === src.id && s.turn && x.n === s.turn.n);
      if (j >= 0) { const sh = P.srcShields.splice(j, 1)[0]; L(s, srcCtrl, `🛡 Les blessures infligées par §0 à ${pn(s, tgt.pid)} sont prévenues.`, [src.key]);
        const fr = s.cards[sh.from]; if (sh.reflect && fr && s.players[src.ctrl]) dealDamage(s, fr, tgt.pid, { pid: src.ctrl }, n); return prev(); } }
    // Boucliers « prevent the next N damage » (PreventDamage) ; protection contre la source
    { const sh = tgt.pid ? s.players[tgt.pid] : s.cards[tgt.id]; if (!noPrev && sh && sh.prevShield > 0) { const k = Math.min(sh.prevShield, n); sh.prevShield -= k; n -= k; if (n <= 0) { L(s, srcCtrl, `Les blessures infligées par §0 sont prévenues.`, src ? [src.key] : []); return prev(); } } }
    if (!noPrev && tgt.id) { // « Prevent all damage that would be dealt to CARDNAME » (Caduceus, via l'équipement attaché)
      const tc0 = s.cards[tgt.id];
      const pre = tc0 && bfCards(s).some((o2) => o2.attachedTo === tc0.id && info(s.db, o2).statics.some((st) => st.preventAll && ((s.players[o2.ctrl] || {}).life || 0) >= st.minLife));
      if (pre) { L(s, tc0.ctrl, `Les blessures infligées à §0 sont prévenues (Caduceus).`, [tc0.key]); return prev(); }
    }
    if (!noPrev && tgt.id && src && protects(s, s.cards[tgt.id], src)) { L(s, srcCtrl, `§1 a la protection : les blessures de §0 sont prévenues.`, [src.key, s.cards[tgt.id].key]); return prev(); }
    const kw = src ? kwOf(s, src) : {}; let excess = 0;
    if (tgt.pid) {
      const p = s.players[tgt.pid]; if (!p) return 0; if (n > 0 && s.turn) p.dmgT = s.turn.n;
      if (combat && src && n > 0 && s.turn && s.players[src.ctrl] && (src.isCmd || /\bAssassin\b/.test(info(s.db, src).type))) s.players[src.ctrl].frT = s.turn.n; // Freerunning
      if (combat && src && n > 0) for (const q of s.order) for (const eid of s.players[q].zones.exile) { const e = s.cards[eid]; if (!e || e.cipherOn !== src.id) continue; // Cipher (702.99) : capacité déclenchée de la créature
        pushItem(s, { kind: 'ability', trig: true, srcId: src.id, key: src.key, ctrl: src.ctrl, text: `Tu peux copier ${St().cardName(s, e)} (encodé) et lancer la copie sans payer son coût.`, cond: 'chiffrement', op: 'cipher', eid, needT: false, nT: 0 }); L(s, src.ctrl, `⚡ Capacité déclenchée de §0 (chiffrement : §1).`, [src.key, e.key], 'trigger'); }
      if (kw.infect || fgStat(s, 'InfectDamage', { pid: tgt.pid })) { if (!fgStat(s, 'CantPutCounter', { pid: tgt.pid }) && !fgStat(s, 'CantPutCounter', { pid: tgt.pid, ctr: 'POISON' })) { const pn2 = fgPcN(s, tgt.pid, 'POISON', n, srcCtrl); p.poison += pn2; pctr(s, tgt.pid, pn2); } }
      else if (fgRepls(s, 'nodmgloss').some(([o, rp]) => fgValid(s, o, rp.ValidPlayer || 'You', { pid: tgt.pid }) && (rp.Monarch !== 'True' || s.monarch === o.ctrl))) L(s, tgt.pid, `Les blessures ne font pas perdre de points de vie à ${pn(s, tgt.pid)}.`, [], 'sys'); // Archon of Coronation
      else loseLife(s, tgt.pid, n);
      if (combat && kw.toxic && !fgStat(s, 'CantPutCounter', { pid: tgt.pid }) && !fgStat(s, 'CantPutCounter', { pid: tgt.pid, ctr: 'POISON' })) { const tn = fgPcN(s, tgt.pid, 'POISON', kw.toxic === true ? 1 : +kw.toxic || 0, srcCtrl); p.poison = (p.poison || 0) + tn; pctr(s, tgt.pid, tn); L(s, srcCtrl, `☠ Toxique : ${pn(s, tgt.pid)} reçoit ${tn} marqueur(s) poison (§0).`, [src.key], 'life'); }
      if (combat && src && src.isCmd) {
        p.cmdDmg[src.owner] = (p.cmdDmg[src.owner] || 0) + n;
        p.cmdBy = p.cmdBy || {}; p.cmdBy[src.id] = (p.cmdBy[src.id] || 0) + n; // par commandant (partenaires comptés à part)
        L(s, tgt.pid, `⚔ Blessures de commandant de §0 sur ${pn(s, tgt.pid)} : ${p.cmdBy[src.id]}/21.`, [src.key], 'life');
      }
    } else if (tgt.id) {
      const c = s.cards[tgt.id]; if (!c || zoneOf(s, c.id) !== 'battlefield') return 0;
      if (isCreature(s.db, c)) { const left = Math.max(0, pt(s, c).t - (c.damage || 0)); excess = n - (kw.deathtouch ? Math.min(1, left) : left); } // blessures en trop (ExcessDamage)
      if (isType(s.db, c, 'Planeswalker') && !isCreature(s.db, c)) {
        c.counters['loyauté'] = Math.max(0, (c.counters['loyauté'] || 0) - n);
      } else if (kw.infect || kw.wither || (src && fgStat(s, 'WitherDamage', { card: src }))) {
        if (!fgStat(s, 'CantPutCounter', { card: c }) && !fgStat(s, 'CantPutCounter', { card: c, ctr: 'M1M1' })) c.counters['-1/-1'] = (c.counters['-1/-1'] || 0) + n;
      } else {
        // Khârn, « The Betrayer » : les blessures sont prévenues et un adversaire choisi en prend le contrôle
        if (!noPrev && info(s.db, c).rmods.some((m) => m.k === 'dmgCtrl')) {
          L(s, c.ctrl, `Les blessures infligées à §0 sont prévenues ; un adversaire de ton choix en prend le contrôle.`, [c.key]);
          const opps = living(s).filter((q) => q !== c.ctrl);
          if (opps.length) addPick(s, c.ctrl, `Qui prend le contrôle de ${St().cardName(s, c)} ?`, opps, { op: 'kharnGive', card: c.id }, c.key, 0, opps.map((q) => pn(s, q)));
          return prev();
        }
        // Shelob : noter la source des blessures de ce tour (araignée ou non)
        c.dmgBy = (c.dmgBy || []).concat([{ srcId: src ? src.id : null, ctrl: srcCtrl, spider: !!(src && /\bSpider\b/.test(info(s.db, src).type)), turn: s.turn ? s.turn.n : 0 }]);
        c.damage = (c.damage || 0) + n;
        if (kw.deathtouch) c.dt = true;
      }
    }
    if (kw.lifelink && srcCtrl) gainLife(s, srcCtrl, n);
    if (src) fire(s, 'F:DamageDone', { card: src, other: tgt.id ? s.cards[tgt.id] : null, pid: tgt.pid || null, dmg: n, combat: !!combat });
    if (src && !combat) fire(s, 'F:DamageDealtOnce', { card: src, dmg: n, combat: false });
    if (src && excess > 0) {
      { const vic = tgt.id ? s.cards[tgt.id] : null; // Rith : « a creature or planeswalker an opponent controlled was dealt excess damage this turn »
        if (vic && (isCreature(s.db, vic) || isType(s.db, vic, 'Planeswalker'))) s.excessT = { n: s.turn ? s.turn.n : null, by: srcCtrl, vic: tgt.id }; }
      for (const e of ['F:ExcessDamage', 'F:ExcessDamageAll']) fire(s, e, { card: src, other: s.cards[tgt.id], dmg: excess, combat: !!combat });
    }
    if (src && !combat) fire(s, 'F:DamageDoneOnce', { card: src, srcs: [src], other: tgt.id ? s.cards[tgt.id] : null, pid: tgt.pid || null, dmg: n, combat: false });
    return n;
  }
  // Ajoute des marqueurs en tenant compte des effets de doublement (Saison de la multiplication…)
  // Marqueurs de joueur (poison, énergie, expérience, rad) : notés pour F:CounterPlayerAddedAll
  // Marqueurs reçus par un joueur (poison, énergie, expérience, rad…) : remplacements AddCounter (Vorinclex, Winding Constrictor, Aether Refinery)
  function fgPcN(s, q, fk, n, by) {
    if (!(n > 0) || !s.players[q]) return n; if (fgStat(s, 'CantPutCounter', { pid: q }) || fgStat(s, 'CantPutCounter', { pid: q, ctr: fk })) return 0; const who = by != null ? by : s.resCtrl != null ? s.resCtrl : q;
    return fgApplyN(n, fgRepls(s, 'ctr').filter(([o, p]) => (p.ValidPlayer ? fgValid(s, o, p.ValidPlayer, { pid: q }) : /(^|,)\s*Player\b/.test(p.ValidObject || ''))
      && (!p.ValidCounterType || p.ValidCounterType === fk) && (!p.ValidSource || (p.ValidSource === 'You') === (who === o.ctrl))));
  }
  function pctr(s, q, n) { if (!(n > 0) || !s.players[q]) return; const who = s.resCtrl != null ? s.resCtrl : q; const b = (s.ctrBatchP = s.ctrBatchP || {}); (b[who] = b[who] || []).push(q); }
  // « Creatures you / your opponents control can't have -1/-1 counters put on them » (statique lue par addCtr)
  function noCtrStatic(s, c, k) {
    if (!s.db || !s.players || !c.ctrl) return false;
    for (const o of bfCards(s)) {
      if (!o || !o.key) continue;
      for (const st of info(s.db, o).statics) {
        if (!st.noCtr || st.noCtr !== k) continue;
        const sameCtrl = o.ctrl === c.ctrl;
        if (st.scope === 'you' ? !sameCtrl : st.scope === 'opp' ? sameCtrl : false) continue;
        return true;
      }
    }
    return false;
  }
  // « You can't lose the game and your opponents can't win the game » (Ange d'acier noir)
  function cantLose(s, pid) { for (const o of bfCards(s)) { if (o.ctrl !== pid) continue; for (const st of info(s.db, o).statics) if (st.noLose) return true; } return false; }
  function cantWin(s, pid) { for (const o of bfCards(s)) { if (o.ctrl === pid) continue; for (const st of info(s.db, o).statics) if (st.noWin) return true; } return false; }
  function addCtr(s, c, k, n) {
    if (!c || !n) return 0;
    if (n > 0 && s.players && zoneOf(s, c.id) === 'battlefield' && noCtrStatic(s, c, k)) return 0; // « ne peut pas recevoir de marqueurs -1/-1 » (Ange d'acier noir)
    if (n > 0 && s.players && zoneOf(s, c.id) === 'battlefield' && (fgStat(s, 'CantPutCounter', { card: c }) || fgStat(s, 'CantPutCounter', { card: c, ctr: Object.keys(FG_CTR).find((x) => FG_CTR[x] === k) || String(k).toUpperCase() }))) return 0; // Solemnity, Melira
    if (n > 0 && s.players && s.players[c.ctrl]) {
      const rm = ruleMods(s, c.ctrl);
      let mult = Math.pow(2, rm.ctrAll || 0);
      if (k === '+1/+1' && isCreature(s.db, c)) { n += rm.ctrPlusOne || 0; mult *= Math.pow(2, rm.ctrPlus || 0); }
      n *= mult;
      const fk = Object.keys(FG_CTR).find((x) => FG_CTR[x] === k) || String(k).toUpperCase();
      n = fgApplyN(n, fgRepls(s, 'ctr').filter(([o, p]) => !(p.ValidPlayer && p.ValidCard == null && p.ValidObject == null) && (!p.ValidCounterType || p.ValidCounterType === fk) && (!p.ValidSource || (p.ValidSource === 'You') === (c.ctrl === o.ctrl))
        && [p.ValidCard, p.ValidObject].every((v) => v == null || fgValid(s, o, String(v).split(',').filter((a) => !/^Player/.test(a.trim())).join(',') || 'Card', { card: c }))));
    }
    c.counters = c.counters || {}; c.counters[k] = (c.counters[k] || 0) + n;
    if (k === 'lore' && n > 0 && s.players && s.cards && s.cards[c.id] && zoneOf(s, c.id) === 'battlefield') chapterTrig(s, c, c.counters[k] - n, c.counters[k]);
    if (n > 0 && s.players && s.cards && s.cards[c.id]) { const who = s.resCtrl != null ? s.resCtrl : c.ctrl; const b = (s.ctrBatch = s.ctrBatch || {}); (b[who] = b[who] || []).push(c.id); } // qui met le marqueur : contrôleur de ce qui se résout, sinon celui qui paie le coût (contrôleur du permanent)
    if (n > 0 && s.cards && s.cards[c.id]) { fire(s, 'F:CounterAdded', { card: c, ctr: k, dmg: n }); fire(s, 'F:CounterAddedOnce', { card: c, ctr: k, dmg: n });
      // « if you put a counter on a creature this turn » (Lasting Tarfire) : on retient pour qui
      if (s.turn && /\bCreature\b/.test(String((s.db[c.key] || {}).type || ''))) { s.ctrOn = s.ctrOn || {}; const tn = s.turn.n; (s.ctrOn[tn] = s.ctrOn[tn] || {})[c.ctrl] = true; } }
    return n;
  }
  // Mentor : créature attaquante de force inférieure à celle de la source (vérifié au ciblage et à la résolution)
  function mentorOk(s, c, x) { return !!(c && x && s.combat && s.combat.attackers[x.id] != null && x.id !== c.id && zoneOf(s, x.id) === 'battlefield' && pt(s, x).p < pt(s, c).p); }
  function kwAttack(s, c, def) { const k = kwOf(s, c); const cb = s.combat; const trig = (text, cond) => { const nT = countTargets(text); pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: c.ctrl, text, cond, needT: nT > 0, nT, targets: [], ctxPid: def }); L(s, c.ctrl, `⚡ Capacité déclenchée de §0 (${cond}).`, [c.key], 'trigger'); };
    if (k.dethrone && def && s.players[def] && !(cb.pw && cb.pw[c.id]) && s.players[def].life >= Math.max(...living(s).map((q) => s.players[q].life))) trig('Put a +1/+1 counter on CARDNAME.', 'détrôner'); // 702.105
    if (k.melee) { const n = living(s).filter((q) => q !== c.ctrl && Object.keys(cb.attackers).some((x) => cb.attackers[x] === q && !(cb.pw && cb.pw[x]))).length; if (n) trig(`CARDNAME gets +${n}/+${n} until end of turn.`, 'mêlée'); } // 702.121
    if (k.mentor && Object.keys(cb.attackers).some((x) => x !== c.id && s.cards[x] && pt(s, s.cards[x]).p < pt(s, c).p)) pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: c.ctrl, text: 'Put a +1/+1 counter on target attacking creature with lesser power.', cond: 'mentor', op: 'mentor', needT: true, nT: 1 }); // 702.134
    if (k.enlist) { const cand = bfCards(s).filter((o) => o.ctrl === c.ctrl && o.id !== c.id && isCreature(s.db, o) && !o.tapped && !cb.attackers[o.id] && !(o.sick && !kwOf(s, o).haste)); // 702.154 : choix fait en déclarant les attaquants
      if (cand.length) addPick(s, c.ctrl, `Enrôler (${St().cardName(s, c)}) : engager une créature qui n'attaque pas pour ajouter sa force ?`, cand.map((o) => o.id).concat('none'), { op: 'enlist', id: c.id }, c.key, 0, cand.map((o) => St().cardName(s, o)).concat('Non')); }
    if (k.myriad && living(s).some((q) => q !== c.ctrl && q !== def)) { pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: c.ctrl, text: 'Myriade : pour chaque autre adversaire, tu peux créer un jeton copie qui l’attaque.', cond: 'myriade', op: 'myriad', def, needT: false, nT: 0 }); L(s, c.ctrl, `⚡ Capacité déclenchée de §0 (myriade).`, [c.key], 'trigger'); } // 702.116
  }
  function cantExile(s, c) { return !!fgStat(s, 'CantExile', { card: c }); }
  function umbra(s, c, actor) { const a = bfCards(s).find((o) => o.attachedTo === c.id && (kwOf(s, o)['umbra armor'] || kwOf(s, o)['totem armor']));
    if (!a) return false; c.damage = 0; c.dt = false; St().moveCard(s, a.ctrl, a.id, { zone: 'graveyard' }, true);
    L(s, actor != null ? actor : c.ctrl, `Armure d'umbra : §1 est détruite à la place de §0, ses blessures sont retirées.`, [c.key, a.key]); return true; }
  function destroy(s, id, actor) {
    const c = s.cards[id]; if (!c || zoneOf(s, id) !== 'battlefield') return;
    if (kwOf(s, c).indestructible) { L(s, actor, `§0 est indestructible.`, [c.key]); return; }
    if (umbra(s, c, actor)) return;
    // Régénération : bouclier posé ce tour-ci
    if (c.regen > 0) { c.regen--; c.tapped = true; c.damage = 0; if (s.combat) { delete s.combat.attackers[c.id]; delete s.combat.blockers[c.id]; } L(s, actor, `§0 se régénère (engagé(e), retiré(e) du combat).`, [c.key]); return; }
    St().moveCard(s, actor, id, { zone: 'graveyard' }, true);
    L(s, actor, `§0 est détruit(e).`, [c.key]);
  }
  function tokenData(n, p, t, desc, extra) {
    const words = desc.replace(/\b(white|blue|black|red|green|colorless|legendary|and|artifact|enchantment)\b/gi, ' ').replace(/\s+/g, ' ').trim();
    const name = words ? words.replace(/\b\w/g, (m) => m.toUpperCase()) : 'Jeton';
    const CL = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
    const colors = (desc.toLowerCase().match(/\b(white|blue|black|red|green)\b/g) || []).map((x) => CL[x]).join('') || (/colorless/i.test(desc) ? 'c' : '');
    return { key: 'tok:gen:' + (p + '/' + t + ' ' + desc + ' ' + (extra || '')).toLowerCase(), name, nameFr: name, colors, type: (/\bartifact\b/i.test(desc) ? 'Token Artifact Creature — ' : 'Token Creature — ') + name, typeFr: (/\bartifact\b/i.test(desc) ? 'Jeton créature artefact — ' : 'Jeton créature — ') + name, text: extra ? extra.replace(/^with /, '').replace(/^./, (m) => m.toUpperCase()) : '', power: String(p), toughness: String(t), img: null };
  }
  const TOKFR = { food: 'jeton Nourriture', treasure: 'jeton Trésor', clue: 'jeton Indice', blood: 'jeton Sang' };
  const NAMED_TOKENS = {
    treasure: { name: 'Treasure', nameFr: 'Trésor', type: 'Token Artifact — Treasure', typeFr: 'Jeton artefact — Trésor', text: '{T}, Sacrifice this artifact: Add one mana of any color.' },
    food: { name: 'Food', nameFr: 'Nourriture', type: 'Token Artifact — Food', typeFr: 'Jeton artefact — Nourriture', text: '{2}, {T}, Sacrifice this artifact: You gain 3 life.' },
    clue: { name: 'Clue', nameFr: 'Indice', type: 'Token Artifact — Clue', typeFr: 'Jeton artefact — Indice', text: '{2}, Sacrifice this artifact: Draw a card.' },
    blood: { name: 'Blood', nameFr: 'Sang', type: 'Token Artifact — Blood', typeFr: 'Jeton artefact — Sang', text: '{1}, {T}, Discard a card, Sacrifice this artifact: Draw a card.' },
    map: { name: 'Map', nameFr: 'Carte', type: 'Token Artifact — Map', typeFr: 'Jeton artefact — Carte', text: '{1}, {T}, Sacrifice this artifact: Target creature you control explores. Activate only as a sorcery.' },
    powerstone: { name: 'Powerstone', nameFr: 'Pierre de pouvoir', type: 'Token Artifact — Powerstone', typeFr: 'Jeton artefact — Pierre de pouvoir', text: "{T}: Add {C}. This mana can't be spent to cast a nonartifact spell." },
    gold: { name: 'Gold', nameFr: 'Or', type: 'Token Artifact — Gold', typeFr: 'Jeton artefact — Or', text: 'Sacrifice this artifact: Add one mana of any color.' },
  };
  function makeTokens(s, pid, data, n, tapped, noEach, rdone) {
    if (!s.db[data.key]) { s.db[data.key] = data; s.dbRev++; }
    const tokOk = (o, p, key) => (!p.ValidPlayer || fgValid(s, o, p.ValidPlayer, { pid })) && (!p.ValidToken || fgValid(s, o, p.ValidToken, { card: { id: null, key, ctrl: pid, owner: pid, token: true } }));
    // Academy Manufactor : chaque remplacement « un de chaque » s'applique à tout l'événement (deux Manufactor → 3 de chaque)
    const eachR = noEach || !(n > 0) ? [] : fgRepls(s, 'tok').filter(([o, p, r]) => r.each && (!r.you || o.ctrl === pid));
    if (eachR.length) {
      let cnt = {}; const nk = (data.key.match(/^tok:(?:named:)?(\w+)$/) || [])[1];
      if (nk) cnt[nk] = n;
      for (const x of ['clue', 'food', 'treasure'].concat(...eachR.map(([, , r]) => r.each))) if (!s.db['tok:named:' + x] && NAMED_TOKENS[x]) { s.db['tok:named:' + x] = Object.assign({ key: 'tok:named:' + x }, NAMED_TOKENS[x]); s.dbRev++; } // types connus pour le filtre ValidToken
      for (const [o, p, r] of eachR) {
        const hit = Object.keys(cnt).filter((x) => cnt[x] && tokOk(o, p, 'tok:named:' + x));
        if (!hit.length) continue;
        const tot = hit.reduce((a, x) => a + cnt[x], 0); for (const x of hit) delete cnt[x];
        for (const x of r.each) cnt[x] = (cnt[x] || 0) + tot;
      }
      if (!(nk && Object.keys(cnt).length === 1 && cnt[nk] === n)) {
        for (const x in cnt) makeTokens(s, pid, Object.assign({ key: 'tok:named:' + x }, NAMED_TOKENS[x]), cnt[x], tapped, true);
        return;
      }
    }
    // Saison de la multiplication, Vies parallèles, Procession consacrée : deux fois plus de jetons (par carte)
    const dbl = n > 0 && s.players && s.players[pid] ? ruleMods(s, pid).tokDouble : 0;
    if (dbl) { n *= Math.pow(2, dbl); }
    if (n > 0) n = fgApplyN(n, fgRepls(s, 'tok').filter(([o, p, r]) => !r.each && tokOk(o, p, data.key)));
    // « … those tokens are replaced by / plus that many … » (Divine Visitation, Chatterfang, Stridehangar) : chaque remplacement une fois par événement (616.1)
    const rd = rdone || []; const fresh = (k) => fgRepls(s, k).filter(([o, p]) => !rd.includes(o.id) && tokOk(o, p, data.key));
    if (n > 0) { const rp = fresh('tokRep')[0]; if (rp) { const d2 = fgToken(rp[2].tok); if (d2) return makeTokens(s, pid, d2, n, tapped, noEach, rd.concat(rp[0].id)); } }
    const adds = n > 0 ? fresh('tokAdd') : [];
    for (let k = 0; k < n; k++) {
      const id = St().newCard(s, data.key, pid, { token: true });
      St().autoPlace(s, pid, s.cards[id]);
      s.players[pid].zones.battlefield.push(id);
      onEnter(s, s.cards[id], null);
      if (tapped) s.cards[id].tapped = true;
      fire(s, 'F:TokenCreated', { card: s.cards[id], pid });
    }
    if (n > 0) L(s, pid, `${pn(s, pid)} crée ${n > 1 ? n + ' jetons' : 'un jeton'} §0${tapped ? ' (engagé)' : ''}.`, [data.key]);
    for (const [o, , r] of adds) { const d2 = fgToken(r.tok); if (d2) makeTokens(s, pid, d2, r.amt != null ? r.amt : n, false, noEach, rd.concat(adds.map(([x]) => x.id))); }
  }

  // Jeton copie d'une carte (« except it isn't legendary », « except it has haste »…). La règle des légendes s'applique ensuite.
  function copyToken(s, pid, c, n, except) {
    const base = c.copyOf || c.key; const d = s.db[base] || {};
    const nonLeg = /isn't legendary|aren't legendary|not legendary/i.test(except);
    const half = /half .*power|power is half/i.test(except);
    const key = 'tok:copy:' + base + (nonLeg ? ':nl' : '') + (half ? ':half' : '');
    const data = Object.assign({}, d, { key, faces: d.faces && ['transform', 'modal_dfc'].includes(d.layout) ? null : d.faces });
    if (half) { // Saw in Half : force et endurance réduites de moitié, arrondies au supérieur
      const p0 = parseInt(d.power, 10), t0 = parseInt(d.toughness, 10);
      if (!isNaN(p0)) data.power = String(Math.ceil(p0 / 2));
      if (!isNaN(t0)) data.toughness = String(Math.ceil(t0 / 2));
    }
    if (nonLeg) { data.type = String(d.type || '').replace(/\bLegendary\s+/g, ''); data.typeFr = String(d.typeFr || '').replace(/\s*légendaire/gi, ''); }
    if (!/^Token\b/.test(data.type || '')) { data.type = 'Token ' + (data.type || ''); }
    if (/a Food artifact/i.test(except)) { // Shelob : jeton copie « except it's a Food artifact »
      data.type = /loses all other card types/i.test(except) ? 'Token Artifact Food' : String(data.type || '').replace(/\bArtifact\b/, '').trim() + ' Artifact Food';
      data.text = ((data.text || '') + '\n{2}, {T}, Sacrifice this artifact: You gain 3 life.').trim();
      data.key = key + ':food'; s.db[data.key] = data;
    }
    const before = s.players[pid].zones.battlefield.length;
    makeTokens(s, pid, data, n);
    const ids = s.players[pid].zones.battlefield.slice(before);
    if (/has haste|gains? haste/i.test(except)) for (const id of ids) { const t = s.cards[id]; if (t) t.permKw = Object.assign({}, t.permKw, { haste: true }); }
    return ids;
  }

  // ---------- Effets Forge (« DB$ Draw | NumCards$ 2 | SubAbility$ … ») ----------
  // Utilisés seulement quand la lecture du texte Oracle laisserait une partie « à faire à la main » et que toute la chaîne
  // d'effets du script est comprise (API, paramètres, filtres, quantités) ; sinon on garde la lecture du texte.
  const FG_BASE = ['ActivationZone', 'UnlessCost', 'UnlessPayer', 'Defined', 'ValidTgts', 'TgtPrompt', 'SubAbility', 'SpellDescription', 'StackDescription', 'AILogic', 'AITgts', 'IsCurse', 'TargetMin',
    'TargetMax', 'TargetsForEachPlayer', 'Optional', 'Cost', 'PrecostDesc', 'CostDesc', 'SorcerySpeed', 'ActivationLimit', 'Planeswalker', 'Ultimate', 'TargetUnique', 'TgtPromptMessage',
    'ConditionCheckSVar', 'ConditionSVarCompare', 'ConditionPresent', 'ConditionCompare', 'ConditionZone', 'ConditionDescription', 'CheckSVar', 'SVarCompare', 'IsPresent',
    'PresentCompare', 'PresentZone', 'SelectPrompt', 'StackDescription', 'TgtZone', 'AnyPlayer', 'ActivationPhases', 'GameActivationLimit', 'OptionalDecider', 'ConditionDefined', 'ValidTgtDesc', 'ValidTgtsDesc', 'AILifeThreshold', 'AINoRecursiveCheck', 'NoPutDesc', 'DefinedDesc', 'AIPreference', 'Activation'];
  const FG_API = {
    Draw: ['NumCards', 'NumCardsDesc'], DealDamage: ['NumDmg', 'DamageSource'], GainLife: ['LifeAmount'], LoseLife: ['LifeAmount'],    Mill: ['NumCards', 'RememberMilled', 'Mode'],
    Pump: ['NumAtt', 'NumDef', 'KW', 'Duration'], PumpAll: ['ValidCards', 'NumAtt', 'NumDef', 'KW', 'Duration'],
    PutCounter: ['Placer', 'Chooser', 'Choices', 'ChoiceTitle', 'CounterType', 'CounterNum', 'Monstrosity', 'Defined', 'EachFromSource', 'TargetsWithDefinedController'], PutCounterAll: ['ValidCards', 'CounterType', 'CounterNum'],
    Token: ['TokenScript', 'TokenAmount', 'TokenOwner', 'TokenTapped', 'TokenPower', 'TokenToughness', 'RememberTokens', 'PumpKeywords', 'PumpDuration',
      'AttachedTo'], // jeton-aura attaché à la cible (Scriv, the Obligator)
    Destroy: ['NoRegen'], DestroyAll: ['ValidCards', 'NoRegen', 'RememberDestroyed'],
    ChangeZone: ['AttachedTo', 'Transformed', 'FaceDown', 'FaceDownSetType', 'DefinedPlayer', 'Chooser', 'Attacking', 'Duration', 'NoLooking', 'TgtZone', 'TargetUnique', 'TargetsWithDefinedController', 'Origin', 'Destination', 'Tapped', 'LibraryPosition', 'ChangeType', 'ChangeNum', 'ChangeTypeDesc', 'Shuffle', 'ShuffleNonMandatory', 'RememberChanged', 'ForgetOtherRemembered', 'Mandatory', 'Hidden', 'GainControl', 'WithCountersType', 'WithCountersAmount', 'NoShuffle', 'RememberTargets', 'ForgetOtherTargets', 'ExileFaceDown'],
    ChangeZoneAll: ['ChangeType', 'Origin', 'Destination', 'Tapped', 'RememberChanged', 'Shuffle', 'LibraryPosition', 'GainControl', 'DefinedPlayer', 'ForgetOtherRemembered'],
    Sacrifice: ['SacValid', 'Amount', 'SacMessage', 'RememberSacrificed'], Discard: ['NumCards', 'Mode', 'RememberDiscarded', 'DiscardValid'],
    Tap: ['ETB', 'Defined'], Untap: ['UntapType', 'UntapExactly', 'UntapUpTo', 'Amount'], TapAll: ['ValidCards'], UntapAll: ['ValidCards'], Counter: ['TargetType', 'Destination', 'LibraryPosition', 'RememberCountered'],    Cleanup: ['ClearRemembered', 'ClearChosenCard', 'ClearChosenPlayer', 'ClearChosenType'],
    Charm: ['Choices', 'CharmNum', 'MinCharmNum', 'AdditionalDescription', 'Random', 'Pawprint', 'CanRepeatModes'],
    DigUntil: ['Valid', 'ValidDescription', 'FoundDestination', 'RevealedDestination', 'RevealedLibraryPosition', 'Amount', 'RevealRandomOrder', 'Shuffle', 'Tapped', 'RememberFound', 'MinTotalCMC', 'RememberRevealed',
      'OptionalFoundMove', 'OptionalNoDestination', 'RememberFound'], // « you may put that card … if you don't, put it into your hand » (Songbirds' Blessing)
    Attach: ['Object'], Branch: ['BranchConditionSVar', 'BranchConditionSVarCompare', 'TrueSubAbility', 'FalseSubAbility'], GainControl: ['NewController', 'Untap', 'AddKWs', 'LoseControl', 'AllValid'],
    SacrificeAll: ['ValidCards', 'RememberSacrificed'], WinsGame: [],
    Animate: ['Power', 'Toughness', 'Types', 'Keywords', 'Duration', 'Colors', 'OverwriteColors', 'RemoveCreatureTypes', 'RemoveCardTypes', 'RemoveLandTypes', 'RemoveKeywords'], AnimateAll: ['ValidCards', 'Power', 'Toughness', 'Types', 'Keywords', 'Duration', 'Colors', 'OverwriteColors', 'RemoveCreatureTypes', 'RemoveKeywords'],
    Earthbend: ['Num'],
    RepeatEach: ['RepeatSubAbility', 'RepeatPlayers', 'RepeatCards', 'ClearRememberedBeforeLoop', 'ChangeZoneTable', 'DamageMap', 'ClearRemembered'],
    CopyPermanent: ['NumCopies', 'NonLegendary', 'TokenTapped', 'TokenAttacking', 'PumpKeywords', 'RememberTokens', 'Defined', 'AddTypes', 'RemoveCardTypes', 'RemoveSubTypes', 'AddAbilities', 'SetPower', 'SetToughness', 'AtEOT'], MoveCounter: ['Source', 'CounterType', 'CounterNum'], Dig: ['DigNum', 'ChangeNum', 'ChangeValid', 'DestinationZone', 'DestinationZone2', 'LibraryPosition2', 'LibraryPosition', 'AnyNumber', 'Reveal', 'NoReveal', 'RestRandomOrder', 'ChangeValidDesc', 'ForceRevealToController', 'RememberChanged'],
    DamageAll: ['NumDmg', 'ValidCards', 'ValidPlayers', 'ValidDescription', 'DamageSource', 'XColor'], BecomeMonarch: [], Proliferate: [], Poison: ['Num'], Scry: ['ScryNum'], Surveil: ['Amount'],
    DelayedTrigger: [...FG_PARAMS, 'RememberObjects', 'ThisTurn', 'NextTurn'],
    RollDice: ['Sides', 'Amount', 'ResultSubAbilities', 'ResultSVar', 'Modifier'],
    ChooseType: ['Type', 'AILogic'], Clone: ['CloneTarget', 'Duration', 'AddKeywords', 'AddTypes', 'Choices', 'NonLegendary', 'RememberCloneOrigin', 'AiChoiceLogic'],
    Effect: ['Triggers', 'StaticAbilities', 'ReplacementEffects', 'RememberObjects', 'Duration', 'ForgetOnMoved', 'ExileOnMoved', 'Name', 'Image', 'Stackable', 'AILogic'],
    RemoveCounter: ['CounterType', 'CounterNum', 'RememberRemoved', 'RememberAmount', 'Choices', 'ChoiceOptional'], Shuffle: [], LosesGame: [], SetLife: ['LifeAmount'], AddTurn: ['NumTurns'], ControlPlayer: ['Combat'], Meld: ['Name', 'Primary', 'Secondary', 'Tapped', 'Attacking'], ExchangeTextBox: ['Duration'], ChangeText: ['ChangeTypeWord', 'Duration'], ChooseSource: ['Choices', 'ChoiceTitle'],
    FlipCoin: ['WinSubAbility', 'LoseSubAbility'], ChooseColor: [], ChoosePlayer: ['Choices', 'ChoiceTitle'], ChooseNumber: ['Min', 'Max', 'ListTitle'],
    ImmediateTrigger: ['Execute', 'TriggerDescription'], RevealHand: [], TapOrUntap: [], Explore: [], Connive: ['ConniveNum'], Discover: ['Num'],
    Play: ['Valid', 'ValidZone', 'WithoutManaCost', 'Amount', 'Controller', 'RememberPlayed', 'ReplaceGraveyard', 'ValidSA', 'IfDesc'],
    ChooseCard: ['Choices', 'ChoiceZone', 'ChoiceTitle', 'RememberChosen', 'Mandatory', 'Amount', 'Reveal'], SetState: ['Mode', 'Choices', 'ChoiceTitle', 'Optional'],
    GenericChoice: ['Choices', 'ShowChoice', 'ChoicePrompt', 'TempRemember', 'FallbackAbility', 'Defined'], CopySpellAbility: ['Amount', 'MayChooseTarget', 'Controller'],
    Repeat: ['RepeatSubAbility', 'RepeatCount', 'MaxRepeat', 'RepeatOptional'], RemoveFromCombat: [], Goad: [],
    AddPhase: ['ExtraPhase', 'AfterPhase', 'FollowedBy', 'NumPhases', 'ConditionPhases', 'ExtraPhaseDelayedTrigger', 'ExtraPhaseDelayedTriggerExcute'], Radiation: ['Num'], Manifest: ['Amount', 'RememberManifested'], ManifestDread: ['Amount', 'RememberManifested'],
    PeekAndReveal: ['PeekAmount', 'RevealValid', 'RevealOptional', 'RememberRevealed', 'NoReveal', 'RememberPeeked', 'NoPeek'], ExchangeControl: [], StoreSVar: ['SVar', 'Type', 'Expression'],
    Protection: ['Gains', 'Choices', 'Duration'], ProtectionAll: ['ValidCards', 'Gains', 'Choices', 'Duration'], Unattach: [], ExchangeLifeVariant: ['Mode'], PreventDamage: ['Amount'],
    Empower: ['Type', 'Num'], TargetOnly: [], VillainousChoice: ['Choices'], Cloak: ['Choices', 'Amount', 'RememberCloaked'], RearrangeTopOfLibrary: ['NumCards', 'MayShuffle'], NameCard: [], PermanentCreature: ['ManaRestriction'],
    EachDamage: ['DefinedDamagers', 'NumDmg', 'EachToItself', 'ValidCards'], ChooseDirection: [],
    DamageResolve: [], Blight: ['Num'], AddOrRemoveCounter: ['CounterType', 'CounterNum'], MustBlock: ['DefinedAttacker', 'Duration', 'BlockAllDefined'], GainControlVariant: ['AllValid', 'ChangeController'],
    ManaReflected: ['ColorOrType', 'ReflectProperty', 'Valid'], RingTemptsYou: [],
    DayTime: ['Value'], UnlockDoor: ['Mode', 'Choices'], TwoPiles: ['Defined', 'DefinedCards', 'Separator', 'Chooser', 'ChosenPile', 'UnchosenPile', 'FaceDown', 'ValidCards', 'Zone'], Incubate: ['Amount', 'Times'], AlterAttribute: ['Attributes', 'Activate'], ChangeX: [], ChangeCombatants: ['Attacking'], Airbend: [], ChangeTargets: ['TargetType', 'DefinedMagnet', 'ChangeSingleTarget', 'Optional'], ControlSpell: ['Mode', 'TargetType'],
    DigMultiple: ['DigNum', 'ChangeValid', 'SourceZone', 'DestinationZone', 'DestinationZone2', 'LibraryPosition', 'Optional', 'RestRandomOrder', 'Reveal'], Vote: ['Choices', 'VoteCard', 'VoteMessage', 'VoteSubAbility', 'VoteTiedAbility', 'StoreVoteNum'],
    Reveal: ['RevealValid', 'Optional', 'RememberRevealed', 'RevealDefined'], SkipPhase: ['Phase', 'Step', 'Duration', 'IsCurse'], Detain: [],
    Fight: [], Regenerate: [], Fog: [], Amass: ['Num', 'Type'], Investigate: ['Num'], Venture: [], TakeInitiative: [], MultiplyCounter: ['CounterType', 'Multiplier'], Phases: [], Mana: ['Produced', 'Amount'],
  };
  const FG_DEF = /^(RememberedCard|TopOfLibrary|ReplacedPlayer|TriggeredDefendingPlayer|TriggeredAttackers|TriggeredAttackerController|TriggeredTargetLKICopy|TriggeredOpponentVotedDiff|ChosenPlayer|ChosenCard|TriggeredSpellAbility|You|Player|Opponent|Player\.Opponent|Self|Targeted|TargetedPlayer|TargetedController|TargetedOwner|TriggeredCard|TriggeredCardLKICopy|TriggeredNewCardLKICopy|TriggeredCardController|TriggeredPlayer|TriggeredActivator|TriggeredTarget|TriggeredSource|TriggeredSourceLKICopy|TriggeredCardOwner|TriggeredAttacker|TriggeredAttackerLKICopy|TriggeredBlocker|TriggeredBlockerLKICopy|TargetedAndYou|Player\.Other|Player\.IsRemembered|Remembered|DirectRemembered|RememberedLKI|DelayTriggerRemembered|DelayTriggerRememberedLKI|Enchanted|Equipped|ParentTarget|RememberedOwner|RememberedController|NonRememberedController|OppNonRememberedController|TriggeredSourceController|TriggeredDefendingPlayerController)$/;
  const FG_CTR = { P1P1: '+1/+1', M1M1: '-1/-1', LOYALTY: 'loyauté', CHARGE: 'charge', AGE: 'âge', LORE: 'lore' };
  const FG_KW = { flying: 'Flying', haste: 'Haste', lifelink: 'Lifelink', deathtouch: 'Deathtouch', vigilance: 'Vigilance', trample: 'Trample', reach: 'Reach', menace: 'Menace', defender: 'Defender', firststrike: 'First strike', indestructible: 'Indestructible', hexproof: 'Hexproof' };
  // Types de créature (liste de Forge, res/lists/TypeLists.txt) : pour lire les noms de jetons
  const FG_CTYPES = new Set("advisor aetherborn alien ally angel antelope ape archer archon armadillo artificer army assassin assembly-worker astartes atog aurochs avatar azra badger balloon barbarian bard basilisk bat bear beast beaver beeble beholder berserker bird bison blinkmoth boar bringer brushwagg camarid c'tan camel capybara caribou carrier cat centaur chimera citizen cleric clown cockatrice construct coward coyote crab crocodile cyberman cyclops dalek detective dauthi demigod demon deserter devil dinosaur djinn doctor dog dragon drake dreadnought drix drone druid dryad dwarf echidna efreet egg elder eldrazi elemental elephant elf elk employee eternal eye faerie ferret fish flagbearer fox fractal frog fungus gamer gamma gargoyle germ giant giraffe gith glimmer gnoll gnome goat goblin god golem gorgon graveborn gremlin griffin guest hag halfling hamster harpy hedgehog hellion hero hippo hippogriff homarid homunculus horror horse human hydra hyena illusion imp incarnation inhuman inkling inquisitor insect jackal jellyfish juggernaut kangaroo kavu kirin kithkin knight kobold kor kraken kree lamia lammasu leech lemur leviathan lhurgoyf licid lizard llama lobster manticore masticore mercenary merfolk metathran minion minotaur mite mole monger mongoose monk monkey moogle moonfolk mount mouse mutant myr mystic nautilus necron nephilim nightmare nightstalker ninja noble noggle nomad nymph octopus officer ogre ooze orb orc orgg otter ouphe ox oyster pangolin peasant pegasus pentavite performer pest phelddagrif phoenix phyrexian pilot pincher pirate plant platypus porcupine possum praetor primarch prism processor qu raccoon rabbit ranger rat rebel reflection rhino rigger robot rogue sable salamander samurai sand saproling satyr scarecrow scientist scion scorpion scout sculpture seal serf serpent servo shade shaman shapeshifter shark sheep siren skeleton skrull skunk slith sliver sloth slug snail snake soldier soltari sorcerer spawn specter spellshaper sphinx spider spike spirit splinter sponge spy squid squirrel starfish surrakar symbiote synth survivor tentacle tetravite thalakos thopter thrull tiefling toy treefolk trilobite triskelavite troll turtle tyranid unicorn utrom vampire varmint vedalken villain volver wall warlock warrior weasel weird werewolf whale wizard wolf wolverine wombat worm wraith wurm yeti zombie zubera".split(' '));
  const fgCache = new Map();
  // Script d'une face : { trig: [params T:], abil: [params A:], svar: { nom: texte } }
  function fgScript(d, name) {
    if (!d || !d.forge) return null;
    const k = name + '\u0001' + d.forge; if (fgCache.has(k)) return fgCache.get(k);
    const blocks = String(d.forge).split(/^(?:ALTERNATE|SPECIALIZE:\w+)\s*$/m);
    const b = blocks.find((x) => new RegExp('^Name:' + fgEsc(name) + '\\s*$', 'mi').test(x)) || blocks[0];
    const both = / \/\/ /.test(name) && blocks.length === 2 && /\bRoom\b/.test(d.type || '');
    const sc = { trig: [], abil: [], svar: {}, stat: [], repl: [] };
    for (const [bi, bb] of (both ? blocks.map((x, i) => [i, x]) : [[blocks.indexOf(b), b]])) for (const l of bb.split('\n')) {
      if (/^T:/.test(l)) { const tp = fgParams(l.slice(2)); if (/\bRoom\b/.test(d.type || '')) tp.__door = bi; sc.trig.push(tp); }
      else if (/^A:/.test(l)) sc.abil.push(fgParams(l.slice(2)));
      else if (/^S:/.test(l)) sc.stat.push(fgParams(l.slice(2)));
      else if (/^R:/.test(l)) sc.repl.push(fgParams(l.slice(2)));
      else if (/^K:Chapter:\d+:/.test(l)) { const m = l.split(':'); sc.chap = { n: +m[2], refs: m[3].split(',').map((x) => x.trim()) }; }
      else if (/^K:Read ahead\s*$/.test(l)) sc.readAhead = true;
      else { const m = l.match(/^SVar:([^:]+):(.*)$/); if (m) sc.svar[m[1]] = m[2]; }
    }
    for (const v of Object.values(sc.svar)) { const r = /ResultSVar\$ (\w+)/.exec(v); if (r && !sc.svar[r[1]]) sc.svar[r[1]] = 'Count$RollResult'; }
    for (const p of sc.abil) if (p.ResultSVar && !sc.svar[p.ResultSVar]) sc.svar[p.ResultSVar] = 'Count$RollResult';
    fgCache.set(k, sc); return sc;
  }
  const fgApi = (p) => p.DB || p.SP || p.AB;
  // Nœud d'une chaîne : nom de SVar, ou « A#n » (n-ième ligne A:)
  function fgNode(sc, ref) { if (/^A#\d+$/.test(ref)) return sc.abil[+ref.slice(2)] || null; return sc.svar[ref] ? fgParams(sc.svar[ref]) : null; }
  // Quantité : nombre, X payé, puissance de la cible, compte de permanents… (null si non compris)
  const FG_AOPS = /^(Times\.\d+|Plus\.\d+|Minus\.\d+|Twice|HalfUp|HalfDown|Negative|LimitMax\.\d+|LimitMin\.\d+)$/;
  // Statistiques du tour par joueur (PV perdus / gagnés, cartes défaussées…)
  const pst = (s, q) => { const P = s.players[q]; if (!P || !s.turn) return {}; if (!P.tst || P.tst.n !== s.turn.n) P.tst = { n: s.turn.n }; return P.tst; };
  function pstAdd(s, q, k, v) { const T = pst(s, q); if (T.n != null) T[k] = (T[k] || 0) + (v == null ? 1 : v); }
  const FGX_PP = /^(LifeTotal|CardsInHand|CardsInLibrary|CardsInGraveyard|LifeLostThisTurn|LifeGainedThisTurn|CardsDiscardedThisTurn|SpellsCastThisTurn|Amount|StartingLife|PoisonCounters)$/;
  const FGX_CP = /^(Card(Power|Toughness|ManaCost)(LKI)?|CardCounters\.[A-Z0-9_]+|CardTypes|CardNumColors)$/;
  const FGX_D = /^(TriggeredTarget|TriggeredPlayer|TriggeredActivator|TriggeredCard|TriggeredCardLKICopy|TriggeredSpellAbility|Targeted|TargetedPlayer|TargetedCard|Remembered|RememberedLKI|Enchanted|Equipped|Sacrificed|You|Self)$/;
  function fgxOk(base) { let m;
    if ((m = base.match(/^(\w+)\$(\w+(?:\.[A-Z0-9_]+)?)$/)) && FGX_D.test(m[1]) && (FGX_PP.test(m[2]) || FGX_CP.test(m[2]))) return true;
    if ((m = base.match(/^PlayerCount(Players|Opponents|RegisteredOpponents|Remembered)\$(Highest|Lowest)?(\w+)$/)) && FGX_PP.test(m[3])) return true;
    if ((m = base.match(/^PlayerCount(Players|Opponents)\$(Highest|Lowest)Valid (.+)$/))) return fgKnown(m[3]);
    if ((m = base.match(/^PlayerCount(Players|Opponents)\$(Highest|Lowest)Valid(Graveyard|Hand|Exile|Library) (.+)$/))) return fgKnown(m[4]);
    return /^(Count\$CardsInYourHand|Count\$YouDrewThisTurn|Number\$\d+|Count\$(Monarch|Initiative|Threshold|Metalcraft|Hellbent|Delirium|wasCastFrom(Hand|Exile|Graveyard))\.\d+\.\d+)$/.test(base); }
  function fgxVal(s, it, base, me, you, ctx) { let m;
    const pp = (q, k) => { const P = s.players[q]; if (!P) return 0; const T = pst(s, q);
      return k === 'LifeTotal' ? P.life : k === 'CardsInHand' ? P.zones.hand.length : k === 'CardsInLibrary' ? P.zones.library.length : k === 'CardsInGraveyard' ? P.zones.graveyard.length
        : k === 'LifeLostThisTurn' ? T.lost || 0 : k === 'LifeGainedThisTurn' ? T.gained || 0 : k === 'CardsDiscardedThisTurn' ? T.disc || 0 : k === 'SpellsCastThisTurn' ? (P.castT && s.turn && P.castT.n === s.turn.n ? P.castT.k : 0)
        : k === 'StartingLife' ? s.startLife || 20 : k === 'PoisonCounters' ? P.poison || 0 : 1; };
    const cp = (c, k) => { if (!c) return 0; const mm = k.match(/^CardCounters\.(\w+)$/); if (mm) return (c.counters || c.lastCounters || {})[FG_CTR[mm[1]] || mm[1].toLowerCase()] || 0;
      if (k === 'CardTypes') return ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Instant', 'Kindred', 'Land', 'Planeswalker', 'Sorcery'].filter((x) => isType(s.db, c, x)).length;
      if (k === 'CardNumColors') return permColors(s, c).length;
      return /ManaCost/.test(k) ? (s.db[c.key] || {}).cmc || 0 : zoneOf(s, c.id) === 'battlefield' ? (/Power/.test(k) ? pt(s, c).p : pt(s, c).t) : num(/Power/.test(k) ? info(s.db, c).power : info(s.db, c).toughness) || 0; };
    const objs = (d) => { const tg = (it.targets || []).filter((x) => x); const C = (id) => s.cards[id];
      switch (d) {
        case 'TriggeredTarget': return it.ctxOtherId && C(it.ctxOtherId) ? [{ card: C(it.ctxOtherId) }] : it.ctxPid ? [{ pid: it.ctxPid }] : [];
        case 'TriggeredPlayer': case 'TriggeredActivator': return it.ctxPid ? [{ pid: it.ctxPid }] : [];
        case 'TriggeredCard': case 'TriggeredCardLKICopy': return it.ctxId && C(it.ctxId) ? [{ card: C(it.ctxId) }] : [];
        case 'TriggeredSpellAbility': { const y = it.ctxSid && s.stack.find((z) => z.sid === it.ctxSid); return y && y.cardId && C(y.cardId) ? [{ card: C(y.cardId) }] : y ? [{ card: { key: y.key, id: null } }] : []; }
        case 'Targeted': return tg.map((x) => (x.pid ? { pid: x.pid } : x.id ? { card: C(x.id) } : null)).filter((o) => o && (o.pid || o.card));
        case 'TargetedPlayer': return tg.filter((x) => x.pid).map((x) => ({ pid: x.pid }));
        case 'TargetedCard': return tg.filter((x) => x.id && C(x.id)).map((x) => ({ card: C(x.id) }));
        case 'Remembered': case 'RememberedCard': case 'RememberedLKI': return ctx.remP ? [{ pid: ctx.remP }] : ((me && me.fgMem) || []).filter((id) => C(id)).map((id) => ({ card: C(id) }));
        case 'Enchanted': case 'Equipped': return me && me.attachedTo && C(me.attachedTo) ? [{ card: C(me.attachedTo) }] : [];
        case 'You': return [{ pid: you }];
        // « chaque joueur qui n'a pas pu … » : ceux dont aucune carte n'est retenue (Plaguecrafter)
        case 'NonRememberedController': case 'OppNonRememberedController': {
          const mem = new Set(((me && me.fgMem) || []).map((id) => C(id) && C(id).ctrl).filter(Boolean));
          return living(s).filter((q) => !mem.has(q) && (d === 'NonRememberedController' || q !== you)).map((q) => ({ pid: q }));
        }
        case 'TriggeredSourceController': return it.ctxOtherId && C(it.ctxOtherId) ? [{ pid: C(it.ctxOtherId).ctrl }] : [];
        case 'Self': return me ? [{ card: s.cards[me.id] || me }] : [];
        default: return []; } };
    if ((m = base.match(/^Sacrificed\$Card(Power|Toughness|ManaCost)$/))) return m[1] === 'Power' ? it.sacPow || 0 : m[1] === 'Toughness' ? it.sacTough || 0 : it.sacMV || 0;
    if ((m = base.match(/^(\w+)\$(\w+(?:\.[A-Z0-9_]+)?)$/)) && FGX_D.test(m[1])) { const k = m[2].replace(/LKI$/, ''); return objs(m[1]).reduce((a, o) => a + (o.pid ? (FGX_PP.test(k) ? pp(o.pid, k) : 0) : (FGX_CP.test(m[2]) ? cp(o.card, k) : 0)), 0); }
    const group = (g) => (g === 'Players' ? living(s) : g === 'Remembered' ? (ctx.remP ? [ctx.remP] : []) : living(s).filter((q) => q !== you));
    const agg = (h, vals) => (!vals.length ? 0 : h === 'Highest' ? Math.max(...vals) : h === 'Lowest' ? Math.min(...vals) : vals.reduce((a, b) => a + b, 0));
    if ((m = base.match(/^PlayerCount(Players|Opponents|RegisteredOpponents|Remembered)\$(Highest|Lowest)?(\w+)$/))) return agg(m[2], group(m[1].replace('Registered', '')).map((q) => pp(q, m[3])));
    if ((m = base.match(/^PlayerCount(Players|Opponents)\$(Highest|Lowest)Valid(Graveyard|Hand|Exile|Library)? (.+)$/))) { const z = m[3] ? m[3].toLowerCase() : null;
      return agg(m[2], group(m[1]).map((q) => { const who = Object.assign({}, me || {}, { ctrl: q }); const pool = z ? s.players[q].zones[z].map((id) => s.cards[id]) : bfCards(s); return pool.filter((c) => c && fgValid(s, who, m[4], { card: c })).length; })); }
    if (base === 'Count$CardsInYourHand') return s.players[you] ? s.players[you].zones.hand.length : 0;
    if (base === 'Count$YouDrewThisTurn') { const P = s.players[you]; return P && P.drawT && s.turn && P.drawT.n === s.turn.n ? P.drawT.k : 0; }
    if ((m = base.match(/^Number\$(\d+)$/))) return +m[1];
    if ((m = base.match(/^Count\$Monarch\.(\d+)\.(\d+)$/))) return s.monarch === you ? +m[1] : +m[2];
    if ((m = base.match(/^Count\$Initiative\.(\d+)\.(\d+)$/))) return s.initiative === you ? +m[1] : +m[2];
    if ((m = base.match(/^Count\$(Threshold|Metalcraft|Hellbent|Delirium)\.(\d+)\.(\d+)$/))) return fgCondKw(s, you, m[1]) ? +m[2] : +m[3];
    if ((m = base.match(/^Count\$wasCastFrom(Hand|Exile|Graveyard)\.(\d+)\.(\d+)$/))) return it.kind === 'spell' && it.from === m[1].toLowerCase() ? +m[2] : +m[3];
    return null; }
  function fgBaseOk(sc, base, d) {
    if (fgxOk(base)) return true;
    { const m = base.match(/^Count\$Compare (\w+) (GE|LE|EQ|GT|LT|NE)(\d+|\w+)\.(\d+)\.(\d+)$/); if (m) return fgAmountOk(sc, m[1]) && (/^\d+$/.test(m[3]) || fgAmountOk(sc, m[3])); }
    if (base === 'Count$RollResult' || base === 'Count$ChosenNumber' || base === 'DungeonsCompleted$Amount' || base === 'Count$ResolvedThisTurn' || /^Count\$AltCost\.\d+\.\d+$/.test(base)) return true;
    { const m = base.match(/^Count\$OptionalGenericCostPaid\.(\w+)\.(\w+)$/); if (m) return (d || 0) < 4 && [m[1], m[2]].every((x) => fgAmountOk(sc, x, (d || 0) + 1)); }
    if (base === 'Revealed$CardPower') return true;
    { const m = base.match(/^RememberedLKI\$Valid (.+?)\$Card(Power|Toughness)$/); if (m) return fgKnown(m[1]); }
    { const m = base.match(/^Count\$ThisTurnEntered_Graveyard_from_Battlefield_(.+)$/); if (m) return fgKnown(m[1]); }
    if (/^Count\$(Devotion|DevotionDual)\.(White|Blue|Black|Red|Green)(\.(White|Blue|Black|Red|Green))?$/.test(base)) return true;
    if (/^TriggeredCard\$AttachedTo .+$/.test(base)) return true; // « TriggeredCard$AttachedTo Aura.YouCtrl » (Hateful Eidolon)
    if (/^Count\$(xPaid|CardPower|CardToughness|CardManaCost|RememberedSize|RememberedNumber|CardNumAttacksThisTurn|YourLifeTotal|InYourHand|InYourYard|InYourLibrary)$/.test(base) || /^(Targeted|ParentTargeted|TriggeredCard)\$Card(Power|Toughness|ManaCost)$/.test(base)) return true;
    if (/^(TriggerCount\$(?:DamageAmount|LifeAmount|Amount|CounterAmount)|Remembered\$Amount|PlayerCountPlayers\$Amount|PlayerCountOpponents\$Amount|PlayerCountPropertyYou\$SacrificedThisTurn)$/.test(base) || /^Count\$CardCounters\.[A-Z0-9]+$/.test(base)) return true;
    const sv = base.match(/^SVar\$(\w+)$/); if (sv) return (d || 0) < 4 && fgAmountOk(sc, sv[1], (d || 0) + 1);
    { const m = base.match(/^Count\$ThisTurnCast_(.+)$/); if (m) return fgKnown(m[1]); }
    if (base === 'Count$Domain') return true;
    if (/^(Count\$YourCounters(Experience|Poison)|Count\$YourStartingLife|Count\$ManaPool:(white|blue|black|red|green|colorless|All)|PlayerCountOpponents\$(Lowest|Highest)LifeTotal)$/.test(base)) return true;
    const cv = base.match(/^Count\$Valid((?:Hand|Graveyard|Exile|Library|Battlefield|All)(?:,(?:Hand|Graveyard|Exile|Library|Battlefield))*)? (.+?)(\$(?:Greatest)?Card(?:Power|Toughness|ManaCost)|\$Colors|\$CardTypes|\$CardCounters\.[A-Z0-9]+)?$/); return !!(cv && fgKnown(cv[2]));
  }
  function fgAmountOk(sc, v, d) {
    if (v == null || v === 'OneEach') return true;
    const m = String(v).match(/^([+-]?)(\d+|[A-Za-z]\w*)$/); if (!m) return false;
    if (/^\d+$/.test(m[2])) return true;
    if (m[2] === 'VoteNum') return true; // nombre de voix (Vote StoreVoteNum)
    const e = sc.svar[m[2]]; if (e == null) return false;
    const [base, ...ops] = String(e).split('/');
    return ops.every((o) => FG_AOPS.test(o) || (/^(Times|Plus|Minus)\.[A-Za-z]\w*$/.test(o) && (d || 0) < 4 && fgAmountOk(sc, o.split('.')[1], (d || 0) + 1))) && fgBaseOk(sc, base, d || 0);
  }
  function fgAmount(s, it, sc, v, ctx) {
    if (v == null) return 1;
    if (v === 'OneEach') return living(s).filter((q) => q !== it.ctrl).length; // « for each opponent, up to one target … that player controls »
    const m = String(v).match(/^([+-]?)(\d+|[A-Za-z]\w*)$/); if (!m) return 1; // valeur Forge non numérique (filtre, coût) : on ne casse pas
    const sign = m[1] === '-' ? -1 : 1;
    if (/^\d+$/.test(m[2])) return sign * +m[2];
    { const me0 = ctx && (ctx.me || ctx.src); const c0 = me0 && (s.cards[me0.id] || me0); if (c0 && c0.fgSv && c0.fgSv[m[2]] != null) return sign * c0.fgSv[m[2]]; } // StoreSVar
    const [base, ...ops] = String(sc.svar[m[2]]).split('/'); let n = 0;
    const card = (c) => (c && s.cards[c.id] ? s.cards[c.id] : c);
    const me = ctx.me || ctx.src; const you = it.ctrl || (me && me.ctrl); let mm;
    if (base === 'Count$xPaid') n = it.x || 0;
    else if ((mm = base.match(/^Count\$OptionalGenericCostPaid\.(\w+)\.(\w+)$/))) { const w = it.optPaid ? mm[1] : mm[2]; n = /^\d+$/.test(w) ? +w : fgAmount(s, it, sc, w, ctx); }
    else if (base === 'Revealed$CardPower') n = it.optPow || 0;
    else if (base === 'Count$RollResult') n = it.lastRoll || 0;
    else if (base === 'DungeonsCompleted$Amount') n = (s.players[you] && s.players[you].dunDone) || 0; // donjons terminés (aucun donjon joué ici → 0)
    else if (base === 'Count$ResolvedThisTurn') n = ctx.resK || 1;
    else if ((mm = base.match(/^Count\$AltCost\.(\d+)\.(\d+)$/))) n = +(it.altPaid ? mm[1] : mm[2]); // Baleful Mastery
    else if (base === 'Count$ChosenNumber') n = (me && s.cards[me.id] && s.cards[me.id].chosenNumber) || 0;
    else if ((mm = base.match(/^RememberedLKI\$Valid (.+?)\$Card(Power|Toughness)$/))) { // Danse Macabre : la créature sacrifiée (au cimetière, contrôleur = propriétaire)
      for (const id of (me && me.fgMem) || []) { const c = s.cards[id]; if (c && fgValid(s, Object.assign({}, me, { ctrl: you }), mm[1], { card: c })) n += mm[2] === 'Power' ? pt(s, c).p : pt(s, c).t; }
    }
    else if ((mm = base.match(/^Count\$ThisTurnEntered_Graveyard_from_Battlefield_(.+)$/))) n = [].concat(...s.order.map((q) => s.players[q].zones.graveyard)).map((id) => s.cards[id]).filter((c) => c && s.turn && c.gyFromBf === s.turn.n && fgValid(s, me, mm[1], { card: c })).length;
    else if (base === 'Count$CardPower' || base === 'Count$CardToughness') { const c = ctx.src; n = c ? (base.endsWith('Power') ? pt(s, c).p : pt(s, c).t) : 0; }
    else if (base === 'Count$CardManaCost') n = me ? (s.db[me.key] || {}).cmc || 0 : 0;
    else if (base === 'Count$CardNumAttacksThisTurn') n = (me && s.turn && me.atkTurn === s.turn.n) ? (me.atkC || 0) : 0; // Moraug
    else if (base === 'Count$RememberedNumber') n = (me && me.fgSv && me.fgSv.RememberedNumber) || 0; // « RememberAmount$ True »
    else if (base === 'Count$RememberedSize' || base === 'Remembered$Amount') n = ((me && me.fgMem) || []).length;
    else if (base === 'Count$YourLifeTotal') n = s.players[you] ? s.players[you].life : 0;
    else if ((mm = base.match(/^Count\$InYour(Hand|Yard|Library)$/))) n = s.players[you] ? s.players[you].zones[{ Hand: 'hand', Yard: 'graveyard', Library: 'library' }[mm[1]]].length : 0;
    else if (base === 'PlayerCountPlayers$Amount') n = living(s).length;
    else if (base === 'PlayerCountPropertyYou$SacrificedThisTurn') { const P = s.players[you]; n = P && s.turn && P.sacTn === s.turn.n ? P.sacN || 0 : 0; }
    else if (base === 'PlayerCountOpponents$Amount') n = living(s).filter((q) => q !== you).length;
    else if ((mm = base.match(/^Count\$CardCounters\.([A-Z0-9]+)$/))) n = me ? ((card(me).counters || {})[FG_CTR[mm[1]] || mm[1].toLowerCase()] || 0) : 0;
    else if ((mm = base.match(/^SVar\$(\w+)$/))) n = fgAmount(s, it, sc, mm[1], ctx);
    else if (/^ParentTargeted\$/.test(base)) { const t = ((ctx.prevLast && ctx.prevLast.length ? ctx.prevLast : ctx.last) || []).find((x) => x.id); const lc = t && s.cards[t.id] && zoneOf(s, t.id) === 'battlefield' ? pt(s, s.cards[t.id]) : null; n = !t ? 0 : /Power$/.test(base) ? (lc ? lc.p : t.pow) : /Toughness$/.test(base) ? (lc ? lc.t : t.tou) : t.mv; } // Master's Rebuke : cible de l'effet précédent
    else if (/^Targeted\$/.test(base)) { const t = (ctx.lki || []).find((x) => x.id); n = !t ? 0 : /Power$/.test(base) ? t.pow : /Toughness$/.test(base) ? t.tou : t.mv; }
    else if ((mm = base.match(/^TriggeredCard\$AttachedTo (.+)$/))) {
      // Nombre de permanents attachés à la carte déclencheuse, sur l'état figé au déclenchement
      const list = ((it && it.ctxAttached) || []).map((id) => s.cards[id]).filter(Boolean);
      n = list.filter((a) => fgValid(s, Object.assign({}, me || {}, { ctrl: you }), mm[1].trim(), { card: a })).length;
    }
    else if (/^TriggeredCard\$/.test(base)) {
      // carte partie du champ de bataille : dernière information connue (ses marqueurs au moment du départ)
      const c = card(it.ctxId && s.cards[it.ctxId]); const gone = c && zoneOf(s, c.id) !== 'battlefield'; const lc = (gone && c.lastCounters) || {};
      const adj = (lc['+1/+1'] || 0) - (lc['-1/-1'] || 0);
      n = !c ? 0 : /Power$/.test(base) ? pt(s, c).p + adj : /Toughness$/.test(base) ? pt(s, c).t + adj : ((s.db[c.key] || {}).cmc || 0);
    }
    else if ((mm = base.match(/^Count\$Devotion(?:Dual)?\.(\w+)(?:\.(\w+))?$/))) { // dévotion : symboles de mana des permanents contrôlés
      const W = { White: 'W', Blue: 'U', Black: 'B', Red: 'R', Green: 'G' }; const cols = [mm[1], mm[2]].filter(Boolean).map((x) => W[x]);
      for (const c of bfCards(s)) if (c.ctrl === you) for (const sym of String(info(s.db, c).cost || '').matchAll(/\{([^}]+)\}/g)) if (cols.some((x) => sym[1].toUpperCase().includes(x))) n++;
      n += fgForPid(s, 'Devotion', you).length;
    }
    else if ((mm = base.match(/^Count\$ThisTurnCast_(.+)$/))) n = ((s.castsT && s.turn && s.castsT.n === s.turn.n && s.castsT.ids) || []).map((x) => s.cards[x]).filter((c) => c && fgValid(s, me, mm[1], { card: c })).length;
    else if (base === 'Count$Domain') n = new Set([].concat(...bfCards(s).filter((c) => c.ctrl === you && isType(s.db, c, 'Land')).map((c) => ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'].filter((b) => isType(s.db, c, b))))).size;
    else if (/^TriggerCount\$/.test(base)) n = it.dmg || 0;
    else if ((mm = base.match(/^Count\$YourCounters(Experience|Poison)$/))) { const P = s.players[you] || {}; n = mm[1] === 'Poison' ? P.poison || 0 : (P.pc || {}).xp || 0; }
    else if (base === 'Count$YourStartingLife') n = s.startLife || 20;
    else if ((mm = base.match(/^Count\$ManaPool:(\w+)$/))) { const pool = (s.players[you] || {}).pool || {}; const k = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G', colorless: 'C' }[mm[1]]; n = k ? pool[k] || 0 : Object.values(pool).reduce((a, x) => a + (+x || 0), 0); }
    else if ((mm = base.match(/^Count\$Compare (\w+) (GE|LE|EQ|GT|LT|NE)(\d+|\w+)\.(\d+)\.(\d+)$/))) n = fgCmp(fgAmount(s, it, sc, mm[1], ctx), mm[2], /^\d+$/.test(mm[3]) ? +mm[3] : fgAmount(s, it, sc, mm[3], ctx)) ? +mm[4] : +mm[5];
    else if (fgxOk(base) && !/^PlayerCountOpponents\$(Lowest|Highest)LifeTotal$/.test(base)) n = fgxVal(s, it, base, me, you, ctx) || 0;
    else if ((mm = base.match(/^PlayerCountOpponents\$(Lowest|Highest)LifeTotal$/))) { const ls = living(s).filter((q) => q !== you).map((q) => s.players[q].life); n = ls.length ? (mm[1] === 'Lowest' ? Math.min(...ls) : Math.max(...ls)) : 0; }
    else {
      const cv = base.match(/^Count\$Valid((?:Hand|Graveyard|Exile|Library|Battlefield|All)(?:,(?:Hand|Graveyard|Exile|Library|Battlefield))*)? (.+?)(?:\$(Greatest)?Card(Power|Toughness|ManaCost)|\$(Colors)|\$(CardTypes)|\$CardCounters\.([A-Z0-9]+))?$/);
      const ZN = { Hand: 'hand', Graveyard: 'graveyard', Exile: 'exile', Library: 'library', Battlefield: 'battlefield' }; const zs = !cv[1] ? ['battlefield'] : cv[1] === 'All' ? ['battlefield', 'graveyard', 'hand', 'exile', 'library'] : cv[1].split(',').map((z) => ZN[z]);
      const pool = [].concat(...zs.map((z) => z === 'battlefield' ? bfCards(s) : [].concat(...s.order.map((q) => s.players[q].zones[z].map((id) => s.cards[id]))).filter(Boolean)));
      const dp = it.ctxId && s.combat && s.combat.attackers ? s.combat.attackers[it.ctxId] : null; const hit = pool.filter((c) => fgValid(s, me, cv[2], { card: c, tp: it.ctxPid, dp }));
      // « $GreatestCardPower » : la plus grande valeur ; « $CardPower » : la somme
      const val = (c) => cv[4] === 'ManaCost' ? (s.db[c.key] || {}).cmc || 0 : cv[4] === 'Power' ? pt(s, c).p : pt(s, c).t;
      if (cv[6]) { const ty = new Set(); for (const c of hit) for (const x of ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Instant', 'Kindred', 'Land', 'Planeswalker', 'Sorcery']) if (isType(s.db, c, x)) ty.add(x); n = ty.size; }
      else if (cv[7]) { const k2 = FG_CTR[cv[7]] || cv[7].toLowerCase(); n = hit.reduce((a, c) => a + ((c.counters || {})[k2] || 0), 0); }
      else n = cv[5] ? new Set([].concat(...hit.map((c) => permColors(s, c)))).size : !cv[4] ? hit.length : cv[3] ? Math.max(0, ...hit.map(val)) : hit.reduce((a, c) => a + val(c), 0);
    }
    for (const o of ops) {
      const k = /^[A-Za-z]/.test(o.split('.')[1] || '') ? fgAmount(s, it, sc, o.split('.')[1], ctx) : +(o.split('.')[1] || 0);
      if (/^Times/.test(o)) n *= k; else if (/^Plus/.test(o)) n += k; else if (/^Minus/.test(o)) n -= k; else if (o === 'Twice') n *= 2;
      else if (o === 'HalfUp') n = Math.ceil(n / 2); else if (o === 'HalfDown') n = Math.floor(n / 2); else if (o === 'Negative') n = -n;
      else if (/^LimitMax/.test(o)) n = Math.min(n, k); else if (/^LimitMin/.test(o)) n = Math.max(n, k);
    }
    return sign * n;
  }
  // Jeton d'après le nom de son script Forge (« b_2_2_zombie », « c_1_1_a_thopter_flying », « c_a_treasure_sac »)
  // Jetons nommés définis par un script Forge (TokenScript$ <nom>) : le jeton n'est pas décrit par
  // la chaîne « w_1_1_soldier » mais par un nom seul. On les déclare ici, texte compris.
  const FG_NAMED_TOKENS = {
    contract: { name: 'Contract', nameFr: 'Contrat', colors: 'W', type: 'Token Enchantment — Aura', typeFr: 'Jeton enchantement — aura',
      text: 'Enchant creature\nWhenever enchanted creature attacks, it gets +2/+0 until end of turn if it\'s attacking one of your opponents. Otherwise, its controller loses 2 life.' },
  };
  function fgToken(name) {
    if (FG_NAMED_TOKENS[name]) return Object.assign({ key: 'tok:fg:' + name }, FG_NAMED_TOKENS[name]);
    const parts = String(name).split('_'); const col = parts[0];
    // jetons au nom propre (leur script Forge ne suit pas la convention couleur_puissance_endurance_type)
    const nt = {
      kobolds_of_kher_keep: ['r', 0, 1, 'Kobold', 'Kobolds of Kher Keep', ''],
      plaguebearer_of_nurgle: ['b', 1, 3, 'Demon', 'Plaguebearer of Nurgle', ''],
      scion_of_the_deep: ['U', 1, 1, 'Merfolk', 'Scion of the Deep', ''],
    }[name];
    if (nt) return { key: 'tok:fg:' + name, name: nt[4], nameFr: nt[4], colors: nt[0].toUpperCase(), type: 'Token Creature — ' + nt[3], typeFr: 'Jeton créature — ' + nt[3], text: nt[5] || '', power: String(nt[1]), toughness: String(nt[2]), img: null };
    if (!/^[wubrgc]+$/.test(col)) return null;
    if (parts[1] === 'a' && NAMED_TOKENS[parts[2]]) return Object.assign({ key: 'tok:' + parts[2] }, NAMED_TOKENS[parts[2]]);
    if (!/^(\d+|x)$/.test(parts[1] || '') || !/^(\d+|x)$/.test(parts[2] || '')) return null;
    let art = false; const types = [], kws = [];
    // mots-clés Forge sans équivalent direct dans FG_KW
    const EXTRA_KW = { decayed: 'Decayed', toxic: 'Toxic 1', lifelink: 'Lifelink', wither: 'Wither', indestructible: 'Indestructible', firststrike: 'First strike', doublestrike: 'Double strike' };
    for (const w of parts.slice(3)) { if (w === 'a') art = true; else if (w === 'noblock') kws.push("CARDNAME can't block."); else if (FG_KW[w]) kws.push(FG_KW[w]); else if (EXTRA_KW[w]) kws.push(EXTRA_KW[w]); else if (FG_CTYPES.has(w)) types.push(w.charAt(0).toUpperCase() + w.slice(1)); else return null; } // « sac », « draw »… : capacité du jeton, non gérée
    if (!types.length) return null;
    const nm = types.join(' ');
    return { key: 'tok:fg:' + name, name: nm, nameFr: nm, colors: col === 'c' ? 'c' : col.toUpperCase(), type: 'Token ' + (art ? 'Artifact ' : '') + 'Creature — ' + nm,
      typeFr: 'Jeton ' + (art ? 'artefact ' : '') + 'créature — ' + nm, text: [kws.filter((k) => !/\.$/.test(k)).join(', ')].concat(kws.filter((k) => /\.$/.test(k))).filter(Boolean).join('\n'), power: parts[1], toughness: parts[2], img: null };
  }
  // Toute la chaîne d'effets à partir de ref est-elle comprise ?
  function fgChainOk(sc, ref) { return !fgWhy(sc, ref); }
  // Raison du refus (texte court) ou null si toute la chaîne est comprise
  // Effet Forge (DB$ Effect) : statiques temporaires traduites vers les mécanismes du site
  const FG_EDUR = { '': 'turn', EndOfTurn: 'turn', UntilEndOfTurn: 'turn', Permanent: null, UntilTheEndOfYourNextTurn: 'next', UntilYourNextTurn: 'yourTurn', UntilYourNextEndStep: 'endStep' };
  let FG_EFF_D = 0;
  // Paramètres de déclencheur d'un nœud DelayedTrigger
  const fgDelT = (p) => { const o = {}; for (const k of Object.keys(p)) if (FG_PARAMS.has(k) && k !== 'TriggerDescription') o[k] = p[k]; o.TriggerDescription = p.TriggerDescription || p.SpellDescription || ''; return o; };
  function fgEff(sc, p) {
    const dur = p.Duration || ''; if (!(dur in FG_EDUR)) return 'durée ' + dur;
    if (p.RememberObjects && !String(p.RememberObjects).split(' & ').every((x) => FG_DEF.test(x.trim()))) return 'def ' + p.RememberObjects;
    const names = String(p.StaticAbilities || '').split(',').map((x) => x.trim()).filter(Boolean); const out = [];
    for (const n of String(p.Triggers || '').split(',').map((x) => x.trim()).filter(Boolean)) {
      if (!sc.svar[n]) return 'déclencheur ' + n; const tp = fgParams(sc.svar[n]);
      if (!fgTOk(sc, tp) || !tp.Execute || !tp.TriggerDescription || !/^(?:When|Whenever|At)\b[^,]*,/i.test(tp.TriggerDescription)) return 'déclencheur ' + tp.Mode;
      if (FG_EFF_D > 3) return 'récursion'; FG_EFF_D++; let w; try { w = fgWhy(sc, tp.Execute); } finally { FG_EFF_D--; } if (w) return 'déclencheur: ' + w;
      out.push({ k: 'trig', tp });
    }
    if (!names.length && !out.length) return 'sans statique';
    const REM = /^(Card|Permanent|Land|Creature)\.(IsRemembered(\+nonLand)?|nonLand\+IsRemembered)$/;
    const only = (st, ks) => Object.keys(st).every((k) => ks.includes(k));
    const eot = FG_EDUR[dur] === 'turn';
    for (const n of names) {
      if (!sc.svar[n] && n === 'MustBlock' && p.RememberObjects && eot) { out.push({ k: 'mustBlk' }); continue; } // « They block this turn if able » (Domineering Will : statique sans SVar)
      if (!sc.svar[n]) return 'statique ' + n; const st = fgParams(sc.svar[n]);
      if (st.Mode === 'Continuous' && st.MayPlay === 'True' && REM.test(st.Affected || '') && /^(Exile|Graveyard)$/.test(st.AffectedZone || 'Exile') && p.RememberObjects
        && only(st, ['Mode', 'Affected', 'AffectedZone', 'MayPlay', 'MayPlayWithoutManaCost', 'MayPlayIgnoreType', 'MayPlayIgnoreColor', 'MayLookAt', 'Description'])) out.push({ k: 'may', st });
      else if (st.Mode === 'Continuous' && st.MayPlay === 'True' && /^Card\.YouCtrl(\+nonLand)?$/.test(st.Affected || '') && st.AffectedZone === 'Graveyard'
        && only(st, ['Mode', 'Affected', 'AffectedZone', 'MayPlay', 'Description'])) out.push({ k: 'gyPlay', st }); // Yawgmoth's Will (Walk-In Closet)
      // « EFFECTSOURCE can't be blocked this turn » : durée implicite quand l'effet est exilé au départ du champ (Jin Sakai)
      else if (st.Mode === 'CantBlockBy' && /^(Card|Creature)\.IsRemembered$/.test(st.ValidAttacker || '') && only(st, ['Mode', 'ValidAttacker', 'Description']) && p.RememberObjects && (eot || p.ExileOnMoved === 'Battlefield')) out.push({ k: 'unb', st });
      else if (st.Mode === 'Continuous' && /^(Card|Creature|Permanent)\.IsRemembered$/.test(st.Affected || '') && (st.AffectedZone || 'Battlefield') === 'Battlefield' && p.RememberObjects && eot
        && only(st, ['Mode', 'Affected', 'AffectedZone', 'AddPower', 'AddToughness', 'AddKeyword', 'Description']) && /^[+-]?\d+$/.test(st.AddPower || '0') && /^[+-]?\d+$/.test(st.AddToughness || '0')
        && (!st.AddKeyword || String(st.AddKeyword).split(' & ').every((k) => KW.includes(k.trim().toLowerCase())))) out.push({ k: 'pump', st });
      // Emblème « Creatures you control get +2/+2 and have flying » (Elspeth, Sun's Champion) : statique continue de l'emblème (lue par fx)
      else if (st.Mode === 'Continuous' && st.Affected && !/IsRemembered/.test(st.Affected) && fgKnown(st.Affected) && (st.AffectedZone || 'Battlefield') === 'Battlefield'
        && only(st, ['Mode', 'Affected', 'AffectedZone', 'AddPower', 'AddToughness', 'AddKeyword', 'Description']) && /^[+-]?\d+$/.test(st.AddPower || '0') && /^[+-]?\d+$/.test(st.AddToughness || '0')
        && (!st.AddKeyword || String(st.AddKeyword).split(' & ').every((k) => KW.includes(k.trim().toLowerCase())))) out.push({ k: 'cont', st });
      else if (st.Mode === 'CastWithFlash' && (st.Caster || 'You') === 'You' && fgKnown(st.ValidCard || 'Card') && (!st.ValidSA || st.ValidSA === 'Spell') && FG_EDUR[dur] !== null
        && only(st, ['Mode', 'ValidCard', 'ValidSA', 'Caster', 'Description'])) out.push({ k: 'flash', st });
      // « … creatures they control can't attack Jaces you control this turn » (Jace, Multiverse Architect)
      else if (st.Mode === 'CantAttack' && st.ValidCard === 'Creature.ControlledBy Remembered' && st.Target && fgKnown(st.Target) && only(st, ['Mode', 'ValidCard', 'Target', 'Description']) && p.RememberObjects && eot) out.push({ k: 'noAtk', st });
      else if (st.Mode === 'Continuous' && /^(You|Player|Opponent)$/.test(st.Affected || '') && st.SetMaxHandSize === 'Unlimited' && FG_EDUR[dur] === null && only(st, ['Mode', 'Affected', 'SetMaxHandSize', 'Description'])) out.push({ k: 'nomax', st });
      else return 'statique ' + st.Mode;
    }
    return out;
  }
  const fgNoRem = (spec) => String(spec).split(',').map((a) => a.trim().replace(/\+?IsRemembered\b/, '').replace(/\.\+/, '.').replace(/\.$/, '')).join(',');
  function fgWhy(sc, ref) {
    const api0 = (p) => fgApi(p) + '.' + p.Cost;
    const seen = new Set(); if (!fgNode(sc, ref)) return 'noeud ' + ref;
    for (let p = fgNode(sc, ref); p; p = p.SubAbility ? fgNode(sc, p.SubAbility) : null) {
      if (seen.has(p) || seen.size > 12) return 'r0'; seen.add(p);
      if (p.Cost && !(seen.size === 1 && /^A#/.test(ref)) && !(seen.size === 1 && ((/^PayLife<\w+>$/.test(p.Cost) && fgAmountOk(sc, p.Cost.slice(8, -1))) || /^\d+$/.test(p.Cost)))) return 'cout ' + api0(p); // coût payé pendant la résolution (« you may pay … If you do »)
      const api = fgApi(p); const extra = FG_API[api]; if (!extra) return 'api ' + api;
      if (p.Activation && !/^(Threshold|Metalcraft|Hellbent)$/.test(p.Activation)) return 'activation ' + p.Activation;
      // ReplacementEffects n'est honoré que si la règle est reconnue (sinon on laisse le chemin texte faire le travail)
      if (p.ReplacementEffects && !fgRepl(sc, fgParams(sc.svar[p.ReplacementEffects] || ''), true)) return 'param ' + api + '.ReplacementEffects';
      if (Object.keys(p).some((k) => !['DB', 'SP', 'AB'].includes(k) && !FG_BASE.includes(k) && !extra.includes(k))) return 'param ' + api + '.' + Object.keys(p).find((k) => !['DB', 'SP', 'AB'].includes(k) && !FG_BASE.includes(k) && !extra.includes(k));
      if ((api === 'ControlSpell' && p.Mode !== 'Gain') || (api === 'DayTime' && !/^(Day|Night|Switch)$/.test(p.Value || '')) || (api === 'GainControlVariant' && !/^(CardOwner|NextPlayerInChosenDirection)$/.test(p.ChangeController || ''))) return 'mode ' + api;
      if (p.DefinedPlayer && !(api === 'ChangeZoneAll' && /^(TriggeredPlayer|Player|You|Opponent)$/.test(p.DefinedPlayer)) && !(p.DefinedPlayer === 'TriggeredPlayer' && api === 'ChangeZone' && p.Origin === 'Hand' && !p.Defined && !p.ValidTgts) && !(api === 'ChangeZone' && p.Origin === 'Library' && !p.Defined && !p.ValidTgts && /^(Player|Opponent|You|TargetedController)$/.test(p.DefinedPlayer)) && !(api === 'ChangeZone' && p.DefinedPlayer === 'TriggeredDefendingPlayer' && p.Origin === 'Hand' && p.Destination === 'Battlefield' && p.GainControl === 'True')) return 'param DefinedPlayer';
      if (p.SubAbility && !sc.svar[p.SubAbility]) return 'r4';
      if (p.Defined && !(p.Defined === 'Parent' && api === 'ChangeZone' && p.Origin === 'Stack' && p.Destination === 'Library') && !String(p.Defined).split(' & ').every((x) => FG_DEF.test(x.trim()) || (/^Valid(Graveyard|Hand|Exile)? /.test(x.trim()) && fgKnown(x.trim().replace(/^\w+ /, ''))))) return 'def ' + p.Defined;
      for (const k of ['ValidTgts', 'ValidCards', 'ChangeType', 'SacValid']) if (p[k] != null && !fgKnown(k === 'ChangeType' && ((api === 'ChangeZone' && p.Origin === 'Graveyard') || (api === 'ChangeZoneAll' && p.Origin === 'Exile' && p.Destination === 'Library')) && /IsRemembered/.test(p[k]) ? fgNoRem(p[k]) : p[k])) return 'filtre ' + p[k];
      if (p.TargetType && p.TargetType !== 'Spell') return 'r7';
      for (const k of ['NumCards', 'NumDmg', 'LifeAmount', 'NumAtt', 'NumDef', 'CounterNum', 'TokenAmount', 'Amount', 'ChangeNum', 'TargetMax', 'TargetMin']) if (p[k] !== 'All' && p[k] !== 'Any' && !fgAmountOk(sc, p[k])) return 'qte ' + (sc.svar[p[k]] || p[k]);
      if (p.KW && !String(p.KW).split(' & ').every((k) => KW.includes(k.trim().toLowerCase()) || HIDDEN_KW[k.trim().toLowerCase()] || fgKwKey(k) || /^HIDDEN /i.test(k.trim()))) return 'r9';
      if (p.RemoveKeywords && !String(p.RemoveKeywords).split(' & ').every((k) => fgKwKey(k))) return 'r9';
      if (p.CounterType && !String(p.CounterType).split(',').every((x) => FG_CTR[x.trim()] || /^[A-Za-z0-9]+$/.test(x.trim()) || KW.includes(x.trim().toLowerCase()))) return 'r10'; // marqueurs mot-clé (Indestructible, Flying…)
      if (api === 'Token' && (!fgToken(p.TokenScript) || (p.TokenOwner && !FG_DEF.test(p.TokenOwner)))) return 'jeton ' + p.TokenScript;
      if (api === 'ChangeZone' || api === 'ChangeZoneAll') {
        const Z = /^(Battlefield|Graveyard|Hand|Library|Exile|Command|Stack)$/;
        const multiO = api === 'ChangeZone' && (/^(Hand|Graveyard)(,(Hand|Graveyard))+$/.test(p.Origin || '') || p.Origin === 'Command') && /^(Battlefield|Hand)$/.test(p.Destination || '') && p.ChangeType && !p.Defined && !p.ValidTgts; // « from your hand and/or graveyard » (Worldsoul's Rage, Dread Tiller)
        if (!(multiO || Z.test(p.Origin || '') || (api === 'ChangeZone' && p.Defined === 'Parent' && p.Origin === 'Stack' && p.Destination === 'Library') || (api === 'ChangeZone' && p.Defined && (!p.Origin || p.Origin === 'All' || String(p.Origin || '').split(',').every((z) => Z.test(z.trim()))))) || !Z.test(p.Destination || '')) return 'r12';
        // Recherche (zone cachée) : seulement bibliothèque → main / champ de bataille / cimetière, avec ChangeType
        const hid = (p.Origin === 'Library' && (p.Destination !== 'Library' || p.RememberChanged)) || (p.Origin === 'Hand' && p.Destination === 'Exile' && p.RememberChanged) || (p.Origin === 'Hand' && p.Destination === 'Battlefield') || (p.Origin === 'Graveyard' && /^(Hand|Battlefield)$/.test(p.Destination)) || (p.Origin === 'Hand' && p.Destination === 'Library' && p.LibraryPosition === '-1');
        if (api === 'ChangeZone' && !multiO && !p.Defined && !p.ValidTgts && p.Origin !== 'Battlefield' && p.Origin !== 'Stack' && (!hid || !p.ChangeType)) return 'r13';
        // cibles dans son propre cimetière : choisies à la résolution (fenêtre du cimetière) ; autres zones / cimetières adverses : non
        if (p.ValidTgts && p.Origin !== 'Battlefield' && !(api === 'ChangeZone' && p.Origin === 'Graveyard' && /^(Hand|Battlefield|Library|Exile)$/.test(p.Destination))) return 'cible hors jeu ' + p.Origin;
      }
      if (api === 'Dig' && p.LibraryPosition && p.DestinationZone === 'Library' && p.LibraryPosition !== '-1') return 'r15';
      if (api === 'Discard' && p.Mode && !/^(TgtChoose|Random|Hand|RevealYouChoose)$/.test(p.Mode)) return 'r15';
      if (api === 'Discard' && (p.DiscardValid || p.Mode === 'RevealYouChoose') && (p.Mode !== 'RevealYouChoose' || (p.NumCards && p.NumCards !== '1') || p.RememberDiscarded || (p.DiscardValid && !fgKnown(p.DiscardValid)))) return 'r15';
      for (const k of ['CheckSVar', 'ConditionCheckSVar']) if (p[k] != null && !fgAmountOk(sc, p[k])) return 'condition ' + p[k];
      for (const k of ['SVarCompare', 'ConditionSVarCompare', 'PresentCompare', 'ConditionCompare']) if (p[k] != null && !(/^(GE|LE|EQ|GT|LT|NE)(\d+|[A-Za-z]\w*)$/.test(p[k]) && (/\d$/.test(p[k]) || fgAmountOk(sc, p[k].slice(2))))) return 'comparaison ' + p[k];
      for (const k of ['IsPresent', 'ConditionPresent', 'ValidPlayers']) if (p[k] != null && !fgKnown(p[k])) return 'filtre ' + p[k];
      for (const k of ['PresentZone', 'ConditionZone']) if (p[k] != null && !/^(Battlefield|Graveyard|Hand|Exile)$/.test(p[k])) return 'zone ' + p[k];
      if (p.ChangeValid != null && !fgKnown(p.ChangeValid)) return 'filtre ' + p.ChangeValid;
      for (const k of ['DigNum', 'Num', 'ScryNum', 'Multiplier', 'WithCountersAmount']) if (!fgAmountOk(sc, p[k])) return 'qte ' + p[k];
      if (api === 'Charm') { const ch = String(p.Choices || '').split(',').map((x) => x.trim()).filter(Boolean); if (ch.length < 2) return 'charm'; for (const x of ch) { const w = fgWhy(sc, x); if (w) return 'mode: ' + w; } if (p.CharmNum && !/^\d+$/.test(p.CharmNum)) return 'charm num'; }
      if (api === 'TwoPiles') { if (p.Zone && p.Zone !== 'Battlefield') return 'tas ' + p.Zone; if (p.DefinedCards && !/^(Remembered|Top_\d+_OfLibrary)$/.test(p.DefinedCards)) return 'tas ' + p.DefinedCards; if (!/^(You|Opponent)?$/.test(p.Separator || '') || !/^(You)?$/.test(p.Chooser || '')) return 'tas: qui'; for (const x of [p.ChosenPile, p.UnchosenPile].filter(Boolean)) { if (!sc.svar[x]) return 'tas ' + x; const w = fgWhy(sc, x); if (w) return 'tas: ' + w; } }
      if (api === 'AlterAttribute' && !/^(Suspected|Solved|Prepared|Plotted)$/.test(p.Attributes || '')) return 'attribut ' + p.Attributes;
      if (api === 'Vote') for (const x of [...String(p.Choices || '').split(','), p.VoteSubAbility, p.VoteTiedAbility].map((y) => String(y || '').trim()).filter(Boolean)) { if (!sc.svar[x]) return 'vote ' + x; const w = fgWhy(sc, x); if (w) return 'vote: ' + w; }
      if (p.UnlessCost != null && (p.UnlessSwitched || p.UnlessResolveSubs || !(/^PayLife<\d+>$/.test(p.UnlessCost) || /^Discard<\d+\/Card>$/.test(p.UnlessCost) || /^Sac<\d+\/[^>]+>$/.test(p.UnlessCost) || /^\d+$/.test(p.UnlessCost) || (/^[A-Z]\w*$/.test(p.UnlessCost) && fgAmountOk(sc, p.UnlessCost)))
        || (p.UnlessPayer && !/^(You|TargetedController|Targeted|TargetedPlayer|TriggeredActivator|TriggeredPlayer|TriggeredCardController|TriggeredAttackerController|Opponent|Player|Remembered|RememberedPlayer)$/.test(p.UnlessPayer)))) return 'à moins de ' + p.UnlessCost;
      // Sous-chaînes nommées (pile de pièce, déclencheur immédiat) : vérifiées comme le reste
      for (const k of ['WinSubAbility', 'LoseSubAbility', 'Execute']) if (p[k] != null && api !== 'DelayedTrigger') {
        if (!sc.svar[p[k]]) return 'r4'; if (FG_EFF_D > 3) return 'récursion';
        FG_EFF_D++; let w; try { w = fgWhy(sc, p[k]); } finally { FG_EFF_D--; } if (w) return k + ': ' + w;
      }
      if (api === 'ChoosePlayer' && p.Choices && !fgKnown(p.Choices)) return 'filtre ' + p.Choices;
      if (api === 'ChooseCard' && (!fgKnown(p.Choices || 'Card') || !/^(Battlefield|Graveyard|Hand|Exile|Library)?$/.test(p.ChoiceZone || ''))) return 'choix ' + p.Choices;
      if (api === 'Play' && (!fgKnown(p.Valid || 'Card') || !/^(Exile|Graveyard|Hand|Library|Battlefield)?$/.test(p.ValidZone || '') || (p.Controller && p.Controller !== 'You') || (p.ReplaceGraveyard && p.ReplaceGraveyard !== 'Exile') || (!p.Defined && !p.Valid && !p.ValidTgts))) return 'play';
      if (api === 'SetState' && p.Mode !== 'Transform' && p.Mode !== 'TurnFaceUp') return 'état ' + p.Mode;
      if (api === 'AddPhase' && !(p.ExtraPhase === 'Combat' && (p.AfterPhase === 'EndCombat' || (p.AfterPhase === 'Main2' && p.FollowedBy === 'Main2') || (p.FollowedBy === 'Main2' && !p.AfterPhase) || (p.ConditionPhases && /^(Main1|Main2)(,(Main1|Main2))*$/.test(p.ConditionPhases))) && /^(Main2)?$/.test(p.FollowedBy || '') && fgAmountOk(sc, p.NumPhases))) return 'phase ' + p.ExtraPhase;
      if (api === 'ManifestDread' && p.Amount != null && p.Amount !== '1') return 'effroi ' + p.Amount;
      if ((api === 'Protection' || api === 'ProtectionAll') && (!/^(Permanent)?$/.test(p.Duration || '') || !(p.Gains === 'Choice' ? /^AnyColor(,colorless)?$/.test(p.Choices || '')
        : String(p.Gains || '').split(',').every((w) => PRO_W[w.trim().toLowerCase()])))) return 'protection ' + p.Gains;
      if (api === 'ExchangeLifeVariant' && p.Mode !== 'Toughness') return 'échange ' + p.Mode;
      if (api === 'Reveal' && ((p.RevealValid && !fgKnown(p.RevealValid)) || (p.RevealDefined && !FG_DEF.test(p.RevealDefined)) || (!p.RevealValid && !p.RevealDefined))) return 'révéler';
      if (api === 'SkipPhase' && (!(p.Step === 'Draw' || /^(BeginCombat|Main)$/.test(p.Phase || '')) || !/^(EndOfTurn)?$/.test(p.Duration || ''))) return 'sauter ' + (p.Phase || p.Step);
      if (api === 'PutCounter' && p.Monstrosity != null && (p.CounterType || !fgAmountOk(sc, p.Monstrosity))) return 'monstruosité';
      if (api === 'PeekAndReveal' && ((p.RevealValid && !fgKnown(p.RevealValid)) || !fgAmountOk(sc, p.PeekAmount))) return 'regard';
      if (api === 'CopySpellAbility' && p.Controller && p.Controller !== 'You') return 'copie contrôleur';
      if (api === 'StoreSVar' && !(p.Type === 'Number' ? /^-?\d+$/.test(p.Expression) : p.Type === 'Count' && fgBaseOk(sc, 'Count$' + p.Expression, 0))) return 'svar ' + p.Type;
      if (api === 'Repeat' && !fgAmountOk(sc, p.RepeatCount)) return 'qte ' + p.RepeatCount;
      if (api === 'EachDamage' && ((p.DefinedDamagers && !(/^Valid /.test(p.DefinedDamagers) ? fgKnown(p.DefinedDamagers.slice(6)) : FG_DEF.test(p.DefinedDamagers))) || (p.ValidCards && !fgKnown(p.ValidCards)))) return 'blessures ' + p.DefinedDamagers;
      if (api === 'Cloak' && p.Choices && !fgKnown(p.Choices)) return 'voiler ' + p.Choices;
      for (const r of api === 'GenericChoice' || api === 'VillainousChoice' ? String(p.Choices || '').split(',').map((x) => x.trim()) : api === 'Repeat' ? [p.RepeatSubAbility] : []) {
        if (!r || !sc.svar[r]) return 'r4'; if (FG_EFF_D > 3) return 'récursion';
        FG_EFF_D++; let w; try { w = fgWhy(sc, r); } finally { FG_EFF_D--; } if (w) return 'choix: ' + w;
      }
      for (const k of ['Min', 'Max', 'NumTurns']) if (!fgAmountOk(sc, p[k])) return 'qte ' + p[k];
      if (api === 'DelayedTrigger') {
        if (p.RememberObjects && !String(p.RememberObjects).split(' & ').every((x) => FG_DEF.test(x.trim()))) return 'def ' + p.RememberObjects;
        const tp = fgDelT(p); if (!tp.Execute || !fgTOk(sc, tp)) return 'différé ' + tp.Mode;
        if (FG_EFF_D > 3) return 'récursion'; FG_EFF_D++; let w; try { w = fgWhy(sc, tp.Execute); } finally { FG_EFF_D--; } if (w) return 'différé: ' + w;
      }
      if (api === 'Clone' && ((p.CloneTarget && p.CloneTarget !== 'Self') || (p.Duration && p.Duration !== 'UntilEndOfTurn') || p.TgtZone || (!p.ValidTgts && !p.Defined) || (p.AddKeywords && !String(p.AddKeywords).split(' & ').every((k) => KW.includes(k.trim().toLowerCase()))))) return 'clone';
      if (api === 'RollDice') {
        if (!/^\d+$/.test(p.Sides || '6') || !fgAmountOk(sc, p.Modifier) || (p.Amount && !/^\d+$/.test(p.Amount))) return 'dé';
        for (const e of String(p.ResultSubAbilities || '').split(',').filter(Boolean)) { const m = e.match(/^(?:\d+(?:-\d+)?|Else):(\w+)$/); if (!m) return 'dé résultat'; const w = fgWhy(sc, m[1]); if (w) return 'dé: ' + w; }
      }
      if (api === 'ChooseType' && (!/^(Creature|Card)$/.test(p.Type) || (p.Defined && p.Defined !== 'You'))) return 'type ' + p.Type;
      if (api === 'Effect') { const e = fgEff(sc, p); if (typeof e === 'string') return 'effet ' + e; }
      if (api === 'Dig' && (!/^(Hand|Battlefield|Exile)$/.test(p.DestinationZone || 'Hand') || !/^(Library|Graveyard)$/.test(p.DestinationZone2 || 'Library') || (p.ChangeNum && !/^(\d+|All)$/.test(p.ChangeNum) && !fgAmountOk(sc, p.ChangeNum)))) return 'dig zones';
      if (p.ConditionDefined && !String(p.ConditionDefined).split(' & ').every((x) => FG_DEF.test(x.trim()))) return 'def ' + p.ConditionDefined;
      if (p.OptionalDecider && p.OptionalDecider !== 'You') return 'optionnel ' + p.OptionalDecider;
      if (api === 'DigUntil' && (!fgKnown(p.Valid || 'Card') || !/^(Hand|Battlefield|Graveyard|Exile)$/.test(p.FoundDestination || 'Hand') || !/^(Library|Graveyard|Exile)$/.test(p.RevealedDestination || 'Graveyard') || (p.Defined && p.Defined !== 'You') || !fgAmountOk(sc, p.Amount))) return 'digUntil';
      if (api === 'Attach' && p.Object && !/^(Self|ParentTarget|TriggeredCard|TriggeredCardLKICopy|Remembered|Targeted|TargetedCard)$/.test(p.Object)) return 'attach ' + p.Object;
      if (api === 'Branch') { if (!fgAmountOk(sc, p.BranchConditionSVar) || (p.BranchConditionSVarCompare && !/^(GE|LE|EQ|GT|LT|NE)\d+$/.test(p.BranchConditionSVarCompare))) return 'branch'; for (const x of [p.TrueSubAbility, p.FalseSubAbility]) if (x) { const w = fgWhy(sc, x); if (w) return 'branche: ' + w; } }
      if (api === 'GainControl' && ((p.NewController && p.NewController !== 'You' && !/^(ParentTarget|TriggeredPlayer|TargetedPlayer)$/.test(p.NewController)) || (p.AddKWs && !String(p.AddKWs).split(' & ').every((k) => KW.includes(k.trim().toLowerCase()))))) return 'contrôle';
      if (/^Animate/.test(api) && ((p.Duration && p.Duration !== 'Permanent') || (p.Keywords && !String(p.Keywords).split(' & ').every((k) => KW.includes(k.trim().toLowerCase()) || /^Enchant:/i.test(k.trim()))) || !fgAmountOk(sc, p.Power) || !fgAmountOk(sc, p.Toughness))) return 'animate';
      if (api === 'Token' && ((p.PumpDuration && p.PumpDuration !== 'EOT') || (p.PumpKeywords && !String(p.PumpKeywords).split(' & ').every((k) => KW.includes(k.trim().toLowerCase()))) || !fgAmountOk(sc, p.TokenPower) || !fgAmountOk(sc, p.TokenToughness))) return 'jeton+';
      if (api === 'RepeatEach') { if (!p.RepeatSubAbility || (!p.RepeatPlayers === !p.RepeatCards)) return 'repeat'; if (p.RepeatPlayers && !/^(Player|Player.Opponent|Opponent|You|Player.Other)$/.test(p.RepeatPlayers)) return 'repeat ' + p.RepeatPlayers; if (p.RepeatCards && !fgKnown(p.RepeatCards)) return 'filtre ' + p.RepeatCards; const w = fgWhy(sc, p.RepeatSubAbility); if (w) return 'répété: ' + w; }
      if (api === 'CopyPermanent' && (!fgAmountOk(sc, p.NumCopies) || (p.PumpKeywords && !String(p.PumpKeywords).split(' & ').every((k) => KW.includes(k.trim().toLowerCase()))))) return 'copie';
      if (api === 'MoveCounter' && ((p.Source && !String(p.Source).split(' & ').every((x) => FG_DEF.test(x.trim()))) || (p.CounterNum && p.CounterNum !== 'All' && !fgAmountOk(sc, p.CounterNum)))) return 'marqueurs déplacés';
      if (api === 'Counter' && p.Destination && !/^(Exile|Hand|Library|Graveyard)$/.test(p.Destination)) return 'contresort zone';
      if (api === 'Pump' && p.Duration && !/^(Permanent|UntilYourNextTurn|UntilTheEndOfYourNextTurn|UntilEndOfTurn|EndOfTurn)$/.test(p.Duration)) return 'durée ' + p.Duration;
      if (api === 'Mana' && !/^([WUBRGC]( [WUBRGC])*|Any|Combo Any|Combo [WUBRG]( [WUBRG])+)$/.test(p.Produced || '')) return 'mana ' + p.Produced;
      if (api === 'Amass' && p.Type && !/^[A-Z][a-z]+$/.test(p.Type)) return 'amass';
      if (p.WithCountersType && !(FG_CTR[p.WithCountersType] || /^[A-Z0-9]+$/.test(p.WithCountersType))) return 'marqueurs';
    }
    return null;
  }
  // Entrée Forge d'un objet de la pile : capacité déclenchée / activée (SVar ou A#n), ou sort (première ligne SP).
  function fgEntry(s, it) {
    const c = it.kind === 'spell' ? s.cards[it.cardId] : s.cards[it.srcId];
    if (!c || !c.key) return null;
    const i = info(s.db, c); const sd = it.fgSrcKey && s.db[it.fgSrcKey]; const sc = sd ? fgScript(sd, sd.name) : fgScript(txtDb(s.db, c), i.name); if (!sc) return null;
    let ref = null, opt = false, desc = '';
    if (it.fgRef) { ref = it.fgRef; opt = !!it.fgOpt; desc = it.fgDesc || ''; } // déclencheur immédiat (ImmediateTrigger) : la sous-capacité Execute
    else if (it.kind === 'spell') { const k = sc.abil.findIndex((p) => p.SP); if (k >= 0 && !sc.abil.some((p, j) => p.SP && j !== k)) ref = 'A#' + k; }
    else if (it.trig) { const t = (c.fgTrig || i.trig).find((x) => x.eff === it.text && x.fgx); if (t) { ref = t.fgx; opt = !!t.fgOpt; desc = t.fgDesc || ''; } }
    else { const a = i.acts.find((x) => x.effect === it.text && x.fgx); if (a) ref = a.fgx; }
    // Carte qui « se souvient » (Fiend Hunter : exile, puis rend la carte exilée) : toutes ses capacités passent par Forge
    const mem = Object.values(sc.svar).some((v) => /Remember/.test(v)) || sc.abil.some((p) => Object.keys(p).some((k) => /Remember/.test(k)));
    return ref && fgChainOk(sc, ref) ? { sc, ref, opt, desc, mem, card: c } : null;
  }
  // Parties du texte Oracle non comprises que la chaîne Forge ne décrit pas non plus (coût alternatif, tempête, cumul…)
  function fgLeft(sc, ref, desc, items) {
    let all = String(desc || '');
    const seen = new Set(); const walk = (r) => { const p = r && !seen.has(r) && seen.size < 30 && fgNode(sc, r); if (!p) return; seen.add(r); all += ' ' + (p.SpellDescription || '') + ' ' + (p.AdditionalDescription || '') + ' ' + (p.TriggerDescription || '');
      [p.SubAbility, p.TrueSubAbility, p.FalseSubAbility, p.ExtraPhaseDelayedTrigger, p.ExtraPhaseDelayedTriggerExcute, ...String(p.Choices || '').split(','), ...String(p.ResultSubAbilities || '').split(',').map((e) => e.split(':')[1])].forEach((x) => x && walk(x.trim())); };
    walk(ref);
    const choice = (t) => t.replace(/ of (?:their|his or her|your) choice/g, ''); // « sacrifices a creature of their choice » (Oracle récent) = « sacrifices a creature » (Forge)
    let A = choice(fgNorm(all.replace(/ VERT /g, ' ')));
    // Différences de formulation entre Oracle et scripts Forge (vérifiées à la main)
    A = A.replace(/that could be attached to [a-z ]+? from/g, 'from')      // Mantle : rappel de légalité de l'aura
      .replace(/\bwhere is the number\b/g, 'where x is the number')       // Sunfall : « where is » (coquille Forge)
      .replace(/choose one\s*[—-]?\s*/g, 'ability');                      // Jin Sakai : « choose one — » vs ABILITY
    // « can't attack Jaces you control » : le texte Oracle lu a « CARDNAMEs » à la place du nom au pluriel
    return items.filter((x) => { const n = choice(fgNorm(x)).replace(/choose one\s*[—-]?\s*/g, 'ability'); return !A.includes(n) && !(/cardnames/.test(n) && new RegExp(fgEsc(n).replace(/cardnames/g, '\\w+s')).test(A)); });
  }
  // Résolution d'un objet de la pile : texte Oracle s'il est entièrement compris, sinon script Forge s'il l'est, sinon texte Oracle (avec ✋).
  // Braids, Arisen Nightmare : « you may sacrifice an artifact, creature, enchantment, land, or planeswalker. If you do, each opponent
  // may sacrifice a permanent that shares a card type with it. For each opponent who doesn't, that player loses 2 life and you draw a card. »
  const BRAIDS_RE = /^you may sacrifice an artifact, creature, enchantment, land, or planeswalker\. If you do, each opponent may sacrifice a permanent (?:of their choice )?that shares a card type with it\. For each opponent who doesn't, that player loses (\d+) life and you draw a card\.?$/i;
  const CTYPES = ['artifact', 'creature', 'enchantment', 'land', 'planeswalker', 'battle'];
  function braidsNext(s, b, got) {
    if (b.step === 'me') {
      const c = got && got[0] && s.cards[got[0]]; if (!c) return;
      const ty = CTYPES.filter((t) => new RegExp('\\b' + t + '\\b', 'i').test(info(s.db, c).type));
      for (const q of living(s).filter((x) => x !== b.ctrl)) {
        const f = ty.join(' or '); const has = bfCards(s).some((o) => o.ctrl === q && ty.some((t) => isType(s.db, o, t.charAt(0).toUpperCase() + t.slice(1))));
        if (!has) { braidsNext(s, Object.assign({}, b, { step: 'no', q }), null); continue; }
        addAsk(s, q, `${St().cardName(s, { key: b.key })} : sacrifier un permanent ${f.replace(/ or /g, ' ou ')} ? Sinon tu perds ${b.n} PV et ${pn(s, b.ctrl)} pioche une carte.`, { op: 'braidsOpp', b: Object.assign({}, b, { step: 'opp', q, f }) }, b.key);
      }
    } else if (b.step === 'no') {
      const p = s.players[b.q]; if (!p) return; loseLife(s, b.q, b.n);
      L(s, b.q, `${pn(s, b.q)} ne sacrifie rien : perd ${b.n} PV, ${pn(s, b.ctrl)} pioche une carte (§0).`, [b.key], 'life');
      St().draw(s, b.ctrl, 1);
    }
  }
  const GIFT_RE = /^Gift (a card|a Food|a tapped Fish|an extra turn|a Treasure|an Octopus|a Clue)(?: \(.*)?$/m;
  function giftText(text, yes) { return String(text).split('\n').filter((l) => !GIFT_RE.test(l)).map((l) => {
      let x = l; if (yes) x = x.replace(/([^.]*\.)\s*If the gift was promised, instead ([^.]*\.)/g, (_, a, b) => b.charAt(0).toUpperCase() + b.slice(1)).replace(/If the gift was promised, ([^.]*\.)/g, (_, b) => b.charAt(0).toUpperCase() + b.slice(1)).replace(/\s*If the gift wasn't promised, [^.]*\./g, '');
      else x = x.replace(/\s*If the gift was promised, [^.]*\./g, '').replace(/If the gift wasn't promised, ([^.]*\.)/g, (_, b) => b.charAt(0).toUpperCase() + b.slice(1));
      return x.trim(); }).filter(Boolean).join('\n'); }
  function giftRun(s, o, q) { giftGive(s, o.it.ctrl, o.gift, q, o.it.key);
    const it = Object.assign({}, o.it, { giftDone: true, gift: !!q }); runEffects(s, it, giftText(o.text, !!q), o.srcId ? s.cards[o.srcId] : null); }
  function giftGive(s, pid, g, q, key) {
    if (q) { L(s, pid, `🎁 ${pn(s, pid)} offre « ${g} » à ${pn(s, q)}.`, [key]);
      if (g === 'a card') St().draw(s, q, 1); else if (g === 'an extra turn') { (s.extraTurns = s.extraTurns || []).push(q); }
      else { const nm = { 'a Food': 'food', 'a Treasure': 'treasure', 'a Clue': 'clue' }[g]; if (nm) makeTokens(s, q, Object.assign({ key: 'tok:named:' + nm }, NAMED_TOKENS[nm]), 1, false);
        else if (g === 'a tapped Fish') makeTokens(s, q, tokenData('Fish', 1, 1, 'U'), 1, true); else if (g === 'an Octopus') makeTokens(s, q, tokenData('Octopus', 8, 8, 'U'), 1, false); } } }
  // permanent : « When … enters, if the gift was promised, … » selon la promesse faite au lancement
  function giftPerm(text, yes) { return String(text).split('\n').filter((l) => !GIFT_RE.test(l) && !(yes ? /,? if the gift wasn't promised,/i : /,? if the gift was promised,/i).test(l))
    .map((l) => l.replace(yes ? /,? if the gift was promised,/gi : /,? if the gift wasn't promised,/gi, ',')).join('\n'); }
  function runEffects(s, it, text, src) {
    { const gm = !it.giftDone && !it.dry && String(text || '').match(GIFT_RE);
      if (gm && it.giftAsk) return giftRun(s, { it, text, srcId: src ? src.id : null, gift: gm[1] }, it.giftTo && s.players[it.giftTo] && !s.players[it.giftTo].lost ? it.giftTo : null); // promesse faite au lancement
      if (gm) return addAsk(s, it.ctrl, `${St().cardName(s, src || { key: it.key })} : promettre « ${gm[1]} » à un adversaire ?`, { op: 'gift', it, text, srcId: src ? src.id : null, gift: gm[1] }, it.key); }
    const bm = String(text || '').trim().match(BRAIDS_RE);
    if (bm) return addAsk(s, it.ctrl, `${St().cardName(s, src || { key: it.key })} : sacrifier un artefact, une créature, un enchantement, un terrain ou un planeswalker ?`, { op: 'braidsMe', b: { ctrl: it.ctrl, key: it.key, n: +bm[1], step: 'me' } }, it.key);
    // Shelob : le script Forge (CopyPermanent + AddTypes/RemoveCardTypes) n'est pas encore exécutable ;
    // on traite le texte directement, jeton copie « artefact Food » qui perd ses autres types.
    if (!it.dry && it.ctxId && /create a token that['’]s a copy of that creature, except it['’]s a Food artifact/i.test(String(text || ''))) {
      const o = s.cards[it.ctxId];
      if (o) { const ids = copyToken(s, it.ctrl, o, 1, "it's a Food artifact and it loses all other card types"); if (ids.length) L(s, it.ctrl, `Jeton copie de §0, artefact Food (Shelob).`, [o.key]); }
      return;
    }
    const fe = fgEntry(s, it);
    if (fe) {
      const dry = { ctrl: it.ctrl, targets: [], key: it.key, x: it.x || 0, dry: true, dryOut: [] };
      try { applyEffects(s, dry, text, src); } catch (e) { dry.dryOut.push('?'); }
      if (dry.dryOut.length || fe.mem) {
        const lki = (it.targets || []).map((x) => { const c = x.id && s.cards[x.id]; return c ? { id: c.id, ctrl: c.ctrl, owner: c.owner, pow: pt(s, c).p, tou: pt(s, c).t, mv: (s.db[c.key] || {}).cmc || 0 } : x; });
        const rest = fgLeft(fe.sc, fe.ref, fe.desc, dry.dryOut).filter((x) => !Object.keys(parseKw(x)).length && !/^(when|whenever|at)\b/i.test(x) && !/^(devoid|dredge|flashback|cycling|kicker|buyback|retrace|escape)\b/i.test(x));
        if (rest.length) L(s, it.ctrl, `✋ À faire à la main pour §0 : « ${rest.join(' · ').slice(0, 300)} »`, [it.key], 'manual');
        return forgeRun(s, it, fe.sc, fe.ref, { me: fe.card, src: src || fe.card, lki, ti: 0, opt: fe.opt });
      }
    }
    applyEffects(s, it, text, src);
  }
  // La suite de la chaîne (g.ref) attend les choix des joueurs (sacrifier / défausser) ; g.mem : retenir les cartes choisies
  function fgWait(s, pids, mk, g) {
    if (!g.ref && !g.mem) { for (const q of pids) mk(q, null); return false; }
    s.fgGrp = s.fgGrp || {}; const gid = 'g' + (s.fgGid = (s.fgGid || 0) + 1); s.fgGrp[gid] = Object.assign({ left: 0 }, g);
    for (const q of pids) { const n0 = (s.choices || []).length; mk(q, { op: 'fgRest', g: gid }); if ((s.choices || []).length > n0) s.fgGrp[gid].left++; }
    if (!s.fgGrp[gid].left) { delete s.fgGrp[gid]; return false; }
    return true;
  }
  function fgDone(s, gid, got) {
    const g = (s.fgGrp || {})[gid]; if (!g) return;
    const me = s.cards[g.srcId];
    if (g.mem && me) me.fgMem = (me.fgMem || []).concat(got);
    if (--g.left > 0) return;
    delete s.fgGrp[gid];
    const fe = me && fgEntry(s, g.it);
    if (fe && g.ref) forgeRun(s, g.it, fe.sc, g.ref, { me, src: me, lki: g.lki || [], ti: g.ti || 0, last: g.last });
  }
  function forgeRun(s, it, sc, ref, ctx) {
    const ctrl = it.ctrl; const me = ctx.me;
    if (!ctx.resK && me && s.cards[me.id]) { const cc = s.cards[me.id]; if (!cc.resT || cc.resT.n !== s.turn.n) cc.resT = { n: s.turn.n }; ctx.resK = cc.resT[ref] = (cc.resT[ref] || 0) + 1; } // Count$ResolvedThisTurn
    const opps = living(s).filter((q) => q !== ctrl);
    const cardOf = (id) => (id && s.cards[id] ? s.cards[id] : null);
    const onBf = (c) => c && zoneOf(s, c.id) === 'battlefield';
    for (let p = fgNode(sc, ref), name = ref; p; name = p.SubAbility, p = p.SubAbility ? fgNode(sc, p.SubAbility) : null) {
      // « You may … » (Optional, ou OptionalDecider du déclencheur pour le premier effet)
      if ((p.Optional === 'True' || p.OptionalDecider === 'You' || (ctx.opt && name === ref)) && !ctx.ok) {
        const q = `${St().cardName(s, me)} : « ${String(p.SpellDescription || (it.text || '')).replace(/CARDNAME/g, '~').slice(0, 160)} » — le faire ?`;
        addAsk(s, ctrl, q, { op: 'fgMay', it, ref: name, srcId: me.id, lki: ctx.lki, ti: ctx.ti }, it.key);
        return;
      }
      ctx.ok = false;
      // « you may pay N life / any amount of life. If you do, … » : coût payé à la résolution d'une capacité déclenchée (Necrodominance, Niv-Mizzet, Ghost Counsel)
      if (p.Cost && !(/^A#/.test(ref) && name === ref) && ctx.cpaid !== name) {
        const lc = /^PayLife<(\w+)>$/.exec(p.Cost); const P = s.players[ctrl]; if (!P) return;
        const desc = String(p.SpellDescription || it.fgDesc || it.text || '').replace(/CARDNAME/g, '~').slice(0, 140); const o0 = { op: 'fgCost', it, ref: name, srcId: me.id, lki: ctx.lki, ti: ctx.ti };
        if (!lc) { const cost = '{' + p.Cost + '}'; if (/^\d+$/.test(p.Cost) && planPay(s, ctrl, cost, 0, 0).ok) addAsk(s, ctrl, `${St().cardName(s, me)} : payer ${cost} ? (« ${desc} »)`, Object.assign(o0, { cost }), it.key); return; }
        if (sc.svar[lc[1]] === 'Count$xPaid') { addPick(s, ctrl, `${St().cardName(s, me)} : payer combien de points de vie ? (« ${desc} »)`, Array.from({ length: Math.max(0, P.life) + 1 }, (_, k) => String(k)), Object.assign(o0, { xLife: true }), it.key); return; }
        const n = /^\d+$/.test(lc[1]) ? +lc[1] : fgAmount(s, it, sc, lc[1], ctx);
        if (n > 0 && P.life >= n) addAsk(s, ctrl, `${St().cardName(s, me)} : payer ${n} PV ? (« ${desc} »)`, Object.assign(o0, { life: n }), it.key);
        return;
      }
      const api = fgApi(p);
      // Cibles de ce nœud : les suivantes parmi celles choisies au lancement
      let tg = []; const ti0 = ctx.ti;
      const gyT = api === 'ChangeZone' && p.ValidTgts && p.Origin === 'Graveyard'; // cible dans son cimetière : choisie à la résolution
      if (p.ValidTgts && !gyT) {
        const max = p.TargetMax ? Math.max(1, fgAmount(s, it, sc, p.TargetMax, ctx)) : 1;
        tg = ctx.lki.slice(ctx.ti, ctx.ti + max); ctx.ti += tg.length; ctx.prevLast = ctx.last; ctx.last = tg;
        tg = tg.filter((t) => t.sid || (t.pid ? fgValid(s, me, p.ValidTgts, { pid: t.pid }) : cardOf(t.id) && fgValid(s, me, p.ValidTgts, { card: cardOf(t.id) })));
      }
      const defd = (def, dflt) => {
        const out = [];
        for (const d0 of String(def || dflt).split(' & ').map((x) => x.trim())) {
          const add = (o) => { if (o) out.push(o); };
          const tc = it.ctxId && s.cards[it.ctxId];
          switch (d0) {
            case 'You': add({ pid: ctrl }); break;
            case 'ChosenCard': ((cardOf(me.id) || me).chosenCards || []).forEach((id) => add(cardOf(id) ? { card: cardOf(id) } : null)); break;
            case 'TriggeredSpellAbility': add(it.ctxSid && s.stack.some((y) => y.sid === it.ctxSid) ? { sid: it.ctxSid } : null); break;
            case 'ChosenPlayer': { const cp = (cardOf(me.id) || me).chosenPlayer; add(cp && s.players[cp] ? { pid: cp } : null); break; }
            case 'Player': living(s).forEach((q) => add({ pid: q })); break;
            case 'Opponent': case 'Player.Opponent': opps.forEach((q) => add({ pid: q })); break;
            case 'Self': add({ card: cardOf(me.selfId || me.id) }); break;
            // sans cible propre, « Targeted » désigne les cibles de la capacité parente (Sign in Blood : « … and loses 2 life »)
            case 'Targeted': (tg.length ? tg : ctx.last || []).forEach((t) => add(t.pid ? { pid: t.pid } : t.sid ? { sid: t.sid } : { card: cardOf(t.id) })); break;
            case 'ParentTarget': ((tg.length ? ctx.prevLast : ctx.last) || []).forEach((t) => add(t.pid ? { pid: t.pid } : { card: cardOf(t.id) })); break;
            case 'TargetedPlayer': (tg.length ? tg : ctx.last || []).filter((t) => t.pid).forEach((t) => add({ pid: t.pid })); break;
            case 'TargetedController': (tg.length ? tg : ctx.last || []).forEach((t) => add(t.id ? { pid: t.ctrl } : t.sid ? { pid: (s.stack.find((y) => y.sid === t.sid) || {}).ctrl } : null)); break;
            case 'RememberedOwner': case 'RememberedController': (me.fgMem || []).map((id) => cardOf(id) || s.cards[id]).filter(Boolean).forEach((c) => add({ pid: d0 === 'RememberedOwner' ? c.owner : c.ctrl })); break;
            case 'TargetedOwner': (tg.length ? tg : ctx.last || []).filter((t) => t.id).forEach((t) => add({ pid: t.owner })); break;
            case 'TriggeredCard': case 'TriggeredCardLKICopy': case 'TriggeredNewCardLKICopy': case 'TriggeredSource': case 'TriggeredSourceLKICopy': case 'TriggeredAttacker': case 'TriggeredAttackerLKICopy': add(tc ? { card: tc } : null); break;
            case 'TriggeredAttackers': ((it.ctxIds || []).forEach((id) => add(s.cards[id] ? { card: cardOf(id) } : null))); break;
            case 'TriggeredBlocker': case 'TriggeredBlockerLKICopy': add(it.ctxOtherId && s.cards[it.ctxOtherId] ? { card: s.cards[it.ctxOtherId] } : null); break;
            case 'TriggeredCardOwner': add(tc ? { pid: tc.owner } : null); break;
            case 'TriggeredAttackerController': add(tc ? { pid: tc.ctrl } : null); break;
            case 'TopOfLibrary': { const t0 = s.players[ctrl].zones.library[0]; add(t0 && s.cards[t0] ? { card: s.cards[t0] } : null); break; }
            case 'TriggeredDefendingPlayer': { const dq = tc && s.combat && s.combat.attackers ? s.combat.attackers[tc.id] : null; add(dq && s.players[dq] ? { pid: dq } : null); break; } // joueur attaqué par la créature déclencheuse
            case 'TargetedAndYou': (tg.length ? tg : ctx.last || []).forEach((t) => add(t.pid ? { pid: t.pid } : { card: cardOf(t.id) })); add({ pid: ctrl }); break;
            case 'Player.Other': opps.forEach((q) => add({ pid: q })); break;
            case 'Player.IsRemembered': if (ctx.remP) add({ pid: ctx.remP }); break;
            case 'TriggeredCardController': add(tc ? { pid: tc.ctrl } : null); break;
            case 'TriggeredOpponentVotedDiff': { const vs = it.votes || []; const mine = new Set(vs.filter(([q]) => q === ctrl).map(([, x]) => x)); opps.forEach((q) => { if (vs.some(([q2, x]) => q2 === q && !mine.has(x))) add({ pid: q }); }); break; } // Grudge Keeper
            case 'ReplacedPlayer': case 'TriggeredPlayer': case 'TriggeredActivator': add(it.ctxPid ? { pid: it.ctxPid } : null); break;
            case 'TriggeredTargetLKICopy': case 'TriggeredTarget': add(it.ctxOtherId && s.cards[it.ctxOtherId] ? { card: s.cards[it.ctxOtherId] } : it.ctxPid ? { pid: it.ctxPid } : null); break;
            case 'DelayTriggerRemembered': case 'DelayTriggerRememberedLKI': (me.fgMem || []).forEach((id) => add({ card: cardOf(id) })); break;
            case 'Remembered': case 'RememberedCard': case 'RememberedLKI': case 'DirectRemembered': if (ctx.remP) add({ pid: ctx.remP }); else if (ctx.remC) add({ card: cardOf(ctx.remC) }); else (me.fgMem || []).forEach((id) => add({ card: cardOf(id) })); break;
            case 'Enchanted': case 'Equipped': add(me.attachedTo ? { card: cardOf(me.attachedTo) } : null); break;
            default: { const vm = d0.match(/^Valid(Graveyard|Hand|Exile)? (.+)$/); if (!vm) break; // « ValidGraveyard Creature.YouOwn » : tous les objets correspondants
              const z = { Graveyard: 'graveyard', Hand: 'hand', Exile: 'exile' }[vm[1]];
              (z ? [].concat(...s.order.map((q) => s.players[q].zones[z])).map((id) => s.cards[id]) : bfCards(s)).filter((c) => c && fgValid(s, me, vm[2], { card: c })).forEach((c) => add({ card: c })); }
          }
        }
        return out.filter((o) => o.pid ? s.players[o.pid] : o.card || o.sid);
      };
      // Condition de l'effet (« If you control … », « if it's a Vampire ») : sinon on passe à la suite de la chaîne
      if (!fgCond(s, me, sc, p, it, ctx, '') || !fgCond(s, me, sc, p, it, ctx, 'Condition', (d) => defd(d))) continue;
      // « … unless its controller pays {N} / 3 life » : le joueur choisit ; s'il paie, l'effet de ce nœud n'a pas lieu
      if (p.UnlessCost != null && ctx.unl !== name) {
        const lc = /^PayLife<(\d+)>$/.exec(p.UnlessCost); const dc = /^Discard<(\d+)\/Card>$/.exec(p.UnlessCost); const n = lc ? +lc[1] : dc ? +dc[1] : /^\d+$/.test(p.UnlessCost) ? +p.UnlessCost : fgAmount(s, it, sc, p.UnlessCost, ctx);
        const payer = (defd(p.UnlessPayer || 'TargetedController')[0] || {}).pid; const cost = lc || dc ? null : '{' + n + '}';
        if (payer && s.players[payer] && (lc ? s.players[payer].life >= n : dc ? s.players[payer].zones.hand.length >= n : planPay(s, payer, cost, 0, 0).ok)) {
          addAsk(s, payer, `${dc ? 'Défausser ' + n + ' carte(s)' : 'Payer ' + (lc ? n + ' PV' : cost)} pour empêcher l’effet de ${St().cardName(s, me)} (« ${String(p.SpellDescription || it.text || '').replace(/CARDNAME/g, '~').slice(0, 140)} ») ?`,
            { op: 'fgUnless', it, ref: name, srcId: me.id, lki: ctx.lki, ti: ti0, cost, life: lc ? n : 0, disc: dc ? n : 0, payer, nT: p.ValidTgts ? 1 : 0 }, it.key);
          return;
        }
        // « … unless that player sacrifices a permanent » (Torment of Hailfire) : le joueur choisit lequel sacrifier
        const scx = /^Sac<(\d+)\/([^/>]+)(?:\/([^>]*))?>$/.exec(p.UnlessCost || '');
        if (!lc && !dc && scx && payer && s.players[payer]) {
          const need = +scx[1], spec = scx[2];
          const cand = bfCards(s).filter((cc) => cc.ctrl === payer && fgValid(s, me, spec, { card: cc }));
          if (cand.length >= need) {
            addPick(s, payer, `Sacrifier ${spec.replace(/\./g, ' ').toLowerCase()} pour empêcher l'effet de ${St().cardName(s, me)} ?`,
              cand.map((cc) => cc.id).concat(['__none']), { op: 'fgUnlessSac', it, ref: name, srcId: me.id, lki: ctx.lki, ti: ti0, need }, it.key, 0,
              cand.map((cc) => St().cardName(s, cc)).concat(['Ne rien sacrifier']));
            return;
          }
        }
        if (payer) L(s, payer, `${pn(s, payer)} ne peut pas payer ${lc ? n + ' PV' : cost}.`, [], 'sys');
      }
      const objs = (dflt) => (p.ValidTgts && !p.Defined ? defd('Targeted') : defd(p.Defined, dflt));
      const players = (dflt) => objs(dflt).map((o) => o.pid || (o.card && o.card.ctrl)).filter(Boolean);
      const cards = (dflt) => objs(dflt).map((o) => o.card).filter(Boolean);
      const amt = (k) => fgAmount(s, it, sc, p[k], ctx);
      // le joueur défendu du déclencheur, pour les filtres « ControlledBy TriggeredDefendingPlayer » (Silumgar)
      const dpT = (it && it.ctxTgt) || (it && it.ctxId && s.combat && s.combat.attackers ? s.combat.attackers[it.ctxId] : null) || null;
      const all = (spec) => bfCards(s).filter((c) => fgValid(s, me, spec, { card: c, dp: dpT }));
      const ZN = { Battlefield: 'battlefield', Graveyard: 'graveyard', Hand: 'hand', Library: 'library', Exile: 'exile', Command: 'command' };
      switch (api) {
        case 'Draw': for (const q of players('You')) { const n = St().draw(s, q, amt('NumCards')); if (n) L(s, q, `${pn(s, q)} pioche ${n} carte(s) (§0).`, [me.key]); } break;
        case 'DealDamage': {
          const n = amt('NumDmg'); const from = p.DamageSource ? (defd(p.DamageSource)[0] || {}).card : cardOf(me.id) || me;
          for (const o of objs('Self')) { dealDamage(s, from, ctrl, o.pid ? { pid: o.pid } : { id: o.card.id }, n); L(s, ctrl, `§0 inflige ${n} blessure(s) à ${o.pid ? pn(s, o.pid) : '§1'}.`, o.pid ? [me.key] : [me.key, o.card.key]); }
          break;
        }
        case 'GainLife': for (const q of players('You')) { const n = gainLife(s, q, amt('LifeAmount')); if (n) L(s, q, `${pn(s, q)} gagne ${n} PV (§0).`, [me.key], 'life'); } break;
        case 'LoseLife': for (const q of players('You')) { const n = amt('LifeAmount'); loseLife(s, q, n); L(s, q, `${pn(s, q)} perd ${n} PV (§0).`, [me.key], 'life'); } break;
        case 'Mill': for (const q of players('You')) { const n = amt('NumCards'); const top = s.players[q].zones.library.slice(0, n); mill(s, q, n); if (p.RememberMilled) me.fgMem = (me.fgMem || []).concat(top.filter((id) => zoneOf(s, id) === 'graveyard')); } break;
        case 'Pump': case 'PumpAll': {
          const list = api === 'PumpAll' ? all(p.ValidCards) : cards('Self').filter(onBf);
          const a = p.NumAtt ? amt('NumAtt') : 0, d = p.NumDef ? amt('NumDef') : 0;
          const pdu = FG_EDUR[p.Duration || '']; const long = api === 'Pump' && p.Duration && pdu !== 'turn'; // « until your next turn » / permanent : c.lmods
          for (const c of list) {
            // mot-clé caché « HIDDEN This card doesn't untap during your next untap step. » (Mur de givre)
            if (p.KW && /doesn't untap during (?:your|its controller['’]s) next untap step/i.test(String(p.KW))) c.skipUntap = (c.skipUntap || 0) + 1;
            if (long) { c.lmods = (c.lmods || []).concat({ p: a, t: d, kw: p.KW ? fgKwArr(p.KW) : [], pid: ctrl, until: pdu, n: s.turn ? s.turn.n : 0 }); continue; }
            if (a || d) c.mods = (c.mods || []).concat({ p: a, t: d }); if (p.KW) { c.kwTemp = c.kwTemp || {}; for (const k of fgKwArr(p.KW)) c.kwTemp[k] = true; }
          }
          if (list.length && (a || d || p.KW)) L(s, ctrl, `${list.length > 1 ? list.length + ' créatures gagnent' : '§1 gagne'} ${a || d ? (a < 0 ? '' : '+') + a + '/' + (d < 0 ? '' : '+') + d : ''}${p.KW ? ' ' + String(p.KW).toLowerCase() : ''} ${!long ? "jusqu'à la fin du tour" : pdu === 'yourTurn' ? 'jusqu’à son prochain tour' : pdu === 'next' ? 'jusqu’à la fin de son prochain tour' : 'définitivement'} (§0).`, [me.key, list[0].key]);
          break;
        }
        case 'PutCounter': case 'PutCounterAll': {
          if (p.Monstrosity != null) { // Monstruosité N : une seule fois par permanent
            for (const c of cards('Self').filter(onBf)) { if (c.monstrous) continue; const got = addCtr(s, c, '+1/+1', amt('Monstrosity')); c.monstrous = true;
              L(s, ctrl, `§1 devient monstrueux/monstrueuse : ${got} marqueur(s) +1/+1 (§0).`, [me.key, c.key]); fire(s, 'F:BecomeMonstrous', { card: c, pid: c.ctrl }); }
            break;
          }
          const list = api === 'PutCounterAll' ? all(p.ValidCards) : cards('Self').filter(onBf);
          // « CounterType$ EachFromSource | EachFromSource$ TriggeredCardLKICopy » (The Ozolith) :
          // on reprend chaque type de marqueur que la carte du déclencheur avait en quittant le champ
          if (p.CounterType === 'EachFromSource') {
            const lk = (it.ctxId && s.cards[it.ctxId]) || null;
            const fromCtr = (lk && (lk.lastCounters || lk.lkiCounters || lk.counters)) || {};
            for (const c of list) for (const kk of Object.keys(fromCtr)) { const nn = fromCtr[kk]; if (nn > 0) addCtr(s, c, kk, nn); }
            if (lk) L(s, ctrl, `Marqueurs de §0 transférés sur §1 (Ozolith).`, [lk.key, (list[0] || me).key]);
            break;
          }
          const ks = String(p.CounterType).split(',').map((x) => FG_CTR[x.trim()] || x.trim().toLowerCase()); const n = p.CounterNum ? amt('CounterNum') : 1;
          for (const c of list) { const k = ks.length < 2 ? ks[0] : (ks.find((x) => (x === '+1/+1' && isCreature(s.db, c)) || (x === 'loyauté' && /Planeswalker/.test(info(s.db, c).type))) || ks[0]); const got = addCtr(s, c, k, n); L(s, ctrl, `§0 : ${got} marqueur(s) ${k} sur §1.`, [me.key, c.key]); }
          break;
        }
        case 'Token': {
          let data = fgToken(p.TokenScript); const n = p.TokenAmount ? amt('TokenAmount') : 1;
          if (p.TokenPower || data.power === 'x') { const pw = p.TokenPower ? amt('TokenPower') : 0, tw = p.TokenToughness ? amt('TokenToughness') : pw; data = Object.assign({}, data, { key: data.key + ':' + pw + '/' + tw, power: String(pw), toughness: String(tw) }); }
          const before = new Set(Object.keys(s.cards));
          for (const q of (p.TokenOwner ? defd(p.TokenOwner).map((o) => o.pid || (o.card && o.card.ctrl)).filter(Boolean) : [ctrl])) makeTokens(s, q, data, n, p.TokenTapped === 'True');
          const made = Object.keys(s.cards).filter((id) => !before.has(id) && s.cards[id].token);
          if (p.AttachedTo) { // jeton-aura : il arrive attaché à la cible (« AttachedTo$ Targeted »)
            const h = (defd(p.AttachedTo)[0] || {}); const hid = h.card ? h.card.id : h.id;
            if (hid) for (const id of made) s.cards[id].attachedTo = hid;
          }
          if (p.RememberTokens) me.fgMem = (me.fgMem || []).concat(made);
          if (p.PumpKeywords) for (const id of made) grantKw(s.cards[id], String(p.PumpKeywords).split(' & ').join(', ').toLowerCase());
          break;
        }
        case 'TargetOnly': break; // « Target creature you control deals damage … » : la cible sert aux effets suivants (ParentTarget)
        case 'Empower': { // « empower Jace N » : N marqueurs loyauté sur un jeton Jace qu'on contrôle, créé d'abord si besoin (Way of the Healer)
          if (p.Type !== 'Jace') break; const N = amt('Num');
          const mine = () => s.players[ctrl].zones.battlefield.map((id) => s.cards[id]).filter((c) => c && c.token && c.ctrl === ctrl && /\bPlaneswalker\b/.test(info(s.db, c).type) && /\bJace\b/.test(info(s.db, c).type));
          if (!mine().length) makeTokens(s, ctrl, { key: 'tok:empower:jace', name: 'Jace', nameFr: 'Jace', colors: 'U', type: 'Token Legendary Planeswalker — Jace', typeFr: 'Jeton planeswalker légendaire — Jace', text: '[−1]: Surveil 1.\n[−3]: Draw a card.', loyalty: '0', img: null }, 1);
          const j = mine()[0]; if (j) { const got = addCtr(s, j, FG_CTR.LOYALTY, N); L(s, ctrl, `§0 reçoit ${got} marqueur(s) loyauté (renforcement).`, [j.key]); }
          break;
        }
        case 'Destroy': { const seenC = new Set(); for (const c of cards('Self').filter(onBf)) { if (p.TargetsForEachPlayer === 'True') { if (seenC.has(c.ctrl)) continue; seenC.add(c.ctrl); } destroy(s, c.id, ctrl); } break; } // TargetsForEachPlayer : une cible par joueur
        case 'DestroyAll': { const l = all(p.ValidCards); for (const c of l) destroy(s, c.id, ctrl); if (p.RememberDestroyed) me.fgMem = (me.fgMem || []).concat(l.filter((c) => zoneOf(s, c.id) !== 'battlefield').map((c) => c.id)); break; }
        case 'Untap':         if (p.UntapType) { // « untap a creature you control » : le joueur choisit (exactement N si UntapExactly)
          const n = p.Amount ? amt('Amount') : 1; const cands = all(p.UntapType).filter(onBf); if (!cands.length) break;
          addMulti(s, ctrl, `${St().cardName(s, me)} : choisis ${p.UntapExactly === 'True' ? n : 'jusqu’à ' + n} permanent(s) à dégager.`, cands.map((c, j) => ({ v: c.id, key: c.key, label: St().cardName(s, c) + (c.tapped ? ' (engagé)' : ''), sel: j < n && c.tapped })),
            { op: 'fgCard', n, untap: true, mand: p.UntapExactly === 'True', mem: false, it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key);
          return; }
        // fallthrough
        case 'Tap': for (const c of cards('Self').filter(onBf)) { tapSet(s, c, api === 'Tap'); L(s, ctrl, `§1 est ${api === 'Tap' ? 'engagé(e)' : 'dégagé(e)'} (§0).`, [me.key, c.key]); } break;
        case 'TapAll': case 'UntapAll': for (const c of all(p.ValidCards)) tapSet(s, c, api === 'TapAll'); break;
        case 'Sacrifice': {
          const sv = p.SacValid || 'Self';
          if (sv === 'Self' || sv === 'Card.Self') { const c = cardOf(me.id); if (onBf(c) && !fgStat(s, 'CantSacrifice', { card: c, trig: !!it.trig, trigCtrl: it.ctrl })) { St().moveCard(s, ctrl, c.id, { zone: 'graveyard' }, true); L(s, ctrl, `${pn(s, ctrl)} sacrifie §0.`, [c.key]); fire(s, 'F:Sacrificed', { pid: ctrl, card: c }); if (p.RememberSacrificed) me.fgMem = (me.fgMem || []).concat(c.id); } break; }
          // Le choix du site prend un filtre en anglais : on traduit le type principal (« Creature.nonToken » → « nontoken creature » non géré : creature)
          const tys = String(sv).split(',').map((x) => x.split('.')[0].toLowerCase()); const f = tys.some((ty) => ty === 'card' || ty === 'permanent') ? 'permanent' : tys.join(' or ');
          if (fgWait(s, players('You'), (q, then) => addChoice(s, q, 'sacrifice', p.Amount ? amt('Amount') : 1, f, `effet de ${St().cardName(s, me)}`, then), { it, ref: p.SubAbility, srcId: me.id, lki: ctx.lki, ti: ctx.ti, last: ctx.last, mem: !!p.RememberSacrificed })) return;
          break;
        }
        case 'Discard': {
          const n = p.NumCards ? amt('NumCards') : 1;
          for (const q of players('You')) {
            const before = s.players[q].zones.graveyard.slice();
            if (p.Mode === 'RevealYouChoose') { const hand = s.players[q].zones.hand.slice(); const cands = hand.filter((id) => s.cards[id] && (!p.DiscardValid || fgValid(s, me, p.DiscardValid, { card: s.cards[id] })));
              L(s, q, `${pn(s, q)} révèle sa main${hand.length ? ' : ' + hand.map((_, k) => '§' + k).join(', ') : ' (vide)'}.`, hand.map((id) => s.cards[id].key));
              if (cands.length) addPick(s, ctrl, `${St().cardName(s, me)} : choisis la carte que ${pn(s, q)} défausse`, cands, { op: 'fgDisc', q }, me.key, null, cands.map((id) => St().cardName(s, s.cards[id])));
              continue; }
            if (p.Mode === 'Random') randomDiscard(s, q, n);
            else if (p.Mode === 'Hand') { for (const id of s.players[q].zones.hand.slice()) { const c = s.cards[id]; St().moveCard(s, q, id, { zone: 'graveyard' }, true); fire(s, 'oppdiscard', { pid: q, card: c }); } L(s, q, `${pn(s, q)} défausse sa main (§0).`, [me.key]); }
            else if (p.SubAbility || p.RememberDiscarded) { if (fgWait(s, [q], (q2, then) => addChoice(s, q2, 'discard', n, null, `effet de ${St().cardName(s, me)}`, then), { it, ref: p.SubAbility, srcId: me.id, lki: ctx.lki, ti: ctx.ti, last: ctx.last, mem: !!p.RememberDiscarded })) return; }
            else addChoice(s, q, 'discard', n, null, `effet de ${St().cardName(s, me)}`);
            if (p.RememberDiscarded && p.Mode) me.fgMem = (me.fgMem || []).concat(s.players[q].zones.graveyard.filter((id) => !before.includes(id)));
          }
          break;
        }
        case 'Counter': for (const t of tg.filter((x) => x.sid)) {
          const k = s.stack.findIndex((x) => x.sid === t.sid); if (k < 0) continue;
          const tc = s.stack[k].kind === 'spell' && s.cards[s.stack[k].cardId];
          if (tc && (kwOf(s, tc).uncounterable || fgNoCtr(s, tc) || ruleMods(s, s.stack[k].ctrl).noCounter.some((f) => matchF(s, tc, f)))) { L(s, ctrl, `§0 ne peut pas être contrecarré(e).`, [tc.key]); continue; }
          const x = s.stack.splice(k, 1)[0]; const dz = { Exile: 'exile', Hand: 'hand', Library: 'library' }[p.Destination] || 'graveyard';
          if (x.kind === 'spell') { St().placeCard(s, x.cardId, s.cards[x.cardId].owner, dz); if (dz === 'library' && p.LibraryPosition === '-1') { const lib = s.players[s.cards[x.cardId].owner].zones.library; const j = lib.indexOf(x.cardId); if (j >= 0) { lib.splice(j, 1); lib.push(x.cardId); } } }
          L(s, ctrl, `§0 est contrecarré(e).`, [x.key]);
          // RememberCountered$ True (Kheru Spellsnatcher) : la carte contrecarrée est mémorisée pour la suite de la chaîne
          if (p.RememberCountered === 'True' && x.cardId) me.fgMem = (me.fgMem || []).concat([x.cardId]);
          if (x.cardId) s.lastCountered = { pid: ctrl, cardId: x.cardId };
          fire(s, 'F:Countered', { card: s.cards[x.cardId || x.srcId], pid: ctrl, spell: x.kind === 'spell' });
        } break;
        case 'Cleanup':
          if (p.ClearRemembered) me.fgMem = [];
          if (p.ClearChosenCard === 'True') { (cardOf(me.id) || me).chosenCards = []; } // Kamiz : la carte choisie n'est plus retenue
          break;
        case 'ChangeZone': case 'ChangeZoneAll': {
          const from = ZN[p.Origin], to = ZN[p.Destination];
          // « Exile CARDNAME » écrit comme un déplacement depuis la pile (Teferi's Protection)
          if (api === 'ChangeZone' && p.Origin === 'Stack' && !p.Defined && !p.ValidTgts && to) {
            const it2 = (s.stack || []).find((x) => x.sid === it.sid); const cid = (it2 && it2.cardId) || (me && me.id); const cc = cid && s.cards[cid];
            if (cc) { const ow = cc.owner || ctrl; St().moveCard(s, ow, cc.id, { zone: to }, true); L(s, ow, `§0 est exilé(e) en se résolvant.`, [cc.key], 'sys'); }
            break;
          }
          // « exile target … until CARDNAME leaves the battlefield » (Banishing Light, Ossification, Grasp of Fate)
          if (api === 'ChangeZone' && p.Duration === 'UntilHostLeavesPlay' && to === 'exile' && (it.targets || []).length) {
            const tg = (it.targets || []).map((x) => s.cards[x.id]).filter((c) => c && zoneOf(s, c.id) === 'battlefield');
            for (const c of tg) { St().moveCard(s, ctrl, c.id, { zone: 'exile' }, true); (me.linkedExile = me.linkedExile || []).push(c.id); L(s, ctrl, `§0 est exilé(e) jusqu’au départ de §1 du champ de bataille.`, [c.key, me.key]); }
            if (tg.length) break;
          }
          // « Put target creature card from a graveyard onto the battlefield under your control » (Necromancy)
          if (api === 'ChangeZone' && p.ValidTgts && (it.targets || []).length && to && !p.Duration) {
            const FR2 = { battlefield: 'arrive sur le champ de bataille', hand: 'retourne en main', graveyard: 'va au cimetière', exile: 'est exilé(e)', library: 'va dans la bibliothèque' };
            for (const t of it.targets) {
              const c = t && t.id && s.cards[t.id]; if (!c) continue;
              const z = zoneOf(s, c.id); if (p.Origin && p.Origin !== 'All' && ZN[p.Origin] && z !== ZN[p.Origin]) continue;
              const pid2 = p.GainControl === 'True' ? ctrl : c.owner;
              St().moveCard(s, ctrl, c.id, to === 'battlefield' ? { zone: 'battlefield', pid: pid2 } : { zone: to }, true);
              if (p.Tapped === 'True') c.tapped = true;
              if (p.RememberChanged === 'True') me.fgMem = (me.fgMem || []).concat(c.id);
              // « … to the battlefield attached to enchanted creature » (Mantle of the Ancients)
              if (/^Valid /i.test(String(p.AttachedTo || '')) && to === 'battlefield') { const host = me.attachedTo && s.cards[me.attachedTo]; if (host) { c.attachedTo = host.id; fire(s, 'F:Attached', { card: c, other: host }); } }
              L(s, ctrl, `§0 ${FR2[to] || 'change de zone'}${to === 'battlefield' && p.GainControl === 'True' ? ' sous ton contrôle' : ''}${c.attachedTo ? ' et s’attache' : ''}.`, [c.key]);
            }
            break;
          }
          // « Defined$ TriggeredCard » : la carte du déclencheur (Tergrid : un permanent adverse sacrifié qui revient sous ton contrôle)
          if (api === 'ChangeZone' && /^TriggeredCard/.test(String(p.Defined || '')) && to === 'battlefield' && it.ctxId && s.cards[it.ctxId]) {
            const cc = s.cards[it.ctxId];
            if (zoneOf(s, cc.id) === 'graveyard') {
              addAsk(s, ctrl, `Mettre ${St().cardName(s, cc)} sur le champ de bataille sous ton contrôle (${St().cardName(s, me)}) ?`, { op: 'tergrid', id: cc.id }, me.key);
              break;
            }
          }
          { const subX = (v) => v && String(v).replace(/(power|toughness|cmc)(GE|LE|EQ|GT|LT)X\b/g, (_, a, b) => a + b + Math.max(0, amt('X'))); if (/(GE|LE|EQ|GT|LT)X\b/.test((p.ChangeType || '') + (p.ValidTgts || ''))) p = Object.assign({}, p, { ChangeType: subX(p.ChangeType), ValidTgts: p.ValidTgts }); }
          if (api === 'ChangeZoneAll' && from === 'exile' && to === 'library' && /IsRemembered/.test(p.ChangeType || '')) { // « put them on top of your library in any order » (Scroll Rack)
            const ids = ((me && me.fgMem) || []).filter((id) => s.cards[id] && zoneOf(s, id) === 'exile' && fgValid(s, me, fgNoRem(p.ChangeType), { card: s.cards[id] }));
            const byO = {}; for (const id of ids) (byO[s.cards[id].owner] = byO[s.cards[id].owner] || []).push(id);
            const os = Object.keys(byO); if (!os.length) break;
            for (const q of os) for (const id of byO[q].slice().reverse()) { St().moveCard(s, q, id, { zone: 'library' }, true); const lib = s.players[q].zones.library; const k = lib.indexOf(id); if (k > 0) { lib.splice(k, 1); lib.unshift(id); } }
            const q = os[0]; if (byO[q].length < 2) break; // une seule carte : pas d'ordre à choisir
            startDig(s, q, s.players[q].zones.library.slice(0, byO[q].length), { what: 'card', n: byO[q].length, dest: 'top', rest: null, fgThen: { it, srcId: me.id, ref: p.SubAbility || null, lki: ctx.lki, ti: ctx.ti } }, it);
            return;
          }
          const attTo = !p.AttachedTo ? null : p.AttachedTo === 'Self' ? me.id : /(EnchantedBy|EquippedBy)$/.test(p.AttachedTo) ? (cardOf(me.id) || me).attachedTo : ((defd(p.AttachedTo)[0] || {}).card || {}).id; // « … attached to enchanted creature / to CARDNAME »
          if (api === 'ChangeZone' && p.Defined === 'Parent') { const c = cardOf(me.id); if (!c) break; const l = St().locate(s, c.id); if (l) s.players[l.pid].zones[l.zone].splice(l.i, 1);
            s.players[c.owner].zones.library.push(c.id); if (p.Shuffle === 'True') St().shuffleLib(s, c.owner); L(s, ctrl, `§0 est ${p.Shuffle === 'True' ? 'mélangé(e) dans' : 'mis(e) au-dessous de'} la bibliothèque de son propriétaire.`, [c.key]); break; }
          if (api === 'ChangeZone' && from === 'battlefield' && !p.Defined && !p.ValidTgts) p = Object.assign({}, p, { Defined: 'Self' }); // « Exile this Saga, then return it transformed »
          if (api === 'ChangeZone' && from === 'graveyard' && /IsRemembered/.test(p.ChangeType || '')) { // « Return a creature card put into a graveyard this way » (Danse Macabre) : choix parmi les cartes retenues
            const n = p.ChangeNum ? amt('ChangeNum') : 1; const spec = fgNoRem(p.ChangeType);
            const ids = ((me && me.fgMem) || []).filter((id) => s.cards[id] && zoneOf(s, id) === 'graveyard' && fgValid(s, me, spec, { card: s.cards[id] }));
            if (!ids.length) { L(s, ctrl, `Aucune carte à renvoyer (§0).`, [me.key], 'sys'); break; }
            const items = ids.map((id, j) => ({ v: id, key: s.cards[id].key, label: `${St().cardName(s, s.cards[id])} (cimetière de ${pn(s, s.cards[id].owner)})`, sel: j < n }));
            if (ids.length <= n && p.Mandatory === 'True') { answerMulti(s, { pid: ctrl, items, op: { op: 'fgRemPick', n, to, tapped: p.Tapped === 'True', ctrl } }, ids); break; }
            addMulti(s, ctrl, `${St().cardName(s, me)} : choisis ${n > 1 ? 'jusqu’à ' + n + ' cartes' : 'une carte'} à mettre ${to === 'hand' ? 'dans ta main' : 'sur le champ de bataille sous ton contrôle'}.`, items, { op: 'fgRemPick', n, to, tapped: p.Tapped === 'True', ctrl }, me.key);
            break;
          }
          if (api === 'ChangeZone' && !p.Defined && !p.ValidTgts && (/,/.test(p.Origin || '') || p.Origin === 'Command')) { // Command : Hellkite Courser // plusieurs zones d'origine (main et/ou cimetière)
            const zs = p.Origin.split(',').map((z) => z.trim().toLowerCase()); const n = p.ChangeNum ? amt('ChangeNum') : 1;
            const ids = [].concat(...zs.map((z) => s.players[ctrl].zones[z] || [])).filter((id) => s.cards[id] && fgValid(s, me, p.ChangeType, { card: s.cards[id] }));
            if (!ids.length || n <= 0) break;
            addMulti(s, ctrl, `${St().cardName(s, me)} : choisis jusqu’à ${n} carte(s) (${p.ChangeTypeDesc || p.ChangeType}).`, ids.map((id) => ({ v: id, key: s.cards[id].key, label: `${St().cardName(s, s.cards[id])} (${{ hand: 'main', graveyard: 'cimetière', command: 'zone de commandement' }[zoneOf(s, id)]})`, sel: p.Mandatory === 'True' && n >= ids.length })), { op: 'fgRemPick', n, to: p.Destination.toLowerCase(), tapped: p.Tapped === 'True', ctrl, zones: zs, mem: p.RememberChanged ? me.id : null, it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key);
            return;
          }
          // « look at defending player's hand. You may put a creature card from it onto the battlefield under
          // your control tapped and attacking » (Zara, Renegade Recruiter)
          if (api === 'ChangeZone' && /^TriggeredDefendingPlayer$/.test(String(p.DefinedPlayer || '')) && from === 'hand' && to === 'battlefield' && p.GainControl === 'True') {
            const def = it.ctxTgt || (it.ctx && it.ctx.tgt) || null;
            if (!def || !s.players[def]) break;
            const ids = s.players[def].zones.hand.filter((id) => s.cards[id] && fgValid(s, me, p.ChangeType || 'Card', { card: s.cards[id] }));
            if (!ids.length) { L(s, ctrl, `${pn(s, def)} n’a aucune carte de créature en main.`, [], 'sys'); break; }
            addMulti(s, ctrl, `${St().cardName(s, me)} : tu peux mettre une carte de créature de la main de ${pn(s, def)} sur le champ de bataille, engagée et attaquant ${pn(s, def)}.`, ids.map((id) => ({ v: id, key: s.cards[id].key, label: St().cardName(s, s.cards[id]), sel: false })), { op: 'fgRemPick', n: 1, to: 'battlefield', tapped: true, ctrl, zones: ['hand'], gain: true, def, eot: true }, me.key);
            break;
          }
          if (api === 'ChangeZone' && !p.Defined && !p.ValidTgts && from !== 'library') { // « put a creature card from your hand onto the battlefield »
            const who = p.DefinedPlayer === 'TriggeredPlayer' && it.ctxPid && s.players[it.ctxPid] ? it.ctxPid : ctrl; // Braids, Conjurer Adept : le joueur de l'entretien
            const wait = !!p.RememberChanged; // Scroll Rack : cartes exilées retenues, la suite attend le choix
            startZonePick(s, who, { what: 'card', n: p.ChangeNum ? amt('ChangeNum') : 1, dest: to === 'hand' ? 'hand' : to === 'library' ? 'bottom' : to === 'exile' ? 'ex' : p.Tapped === 'True' ? 'bft' : 'bf', optional: p.Mandatory !== 'True', zone: from, fg: p.ChangeType, fgSrc: { id: me.id, ctrl: who }, mem: wait ? me.id : null, fgThen: wait ? { it, srcId: me.id, ref: p.SubAbility || null, lki: ctx.lki, ti: ctx.ti } : null }, it);
            if (wait) return;
            break;
          }
          if (api === 'ChangeZone' && !p.Defined && !p.ValidTgts) { // recherche dans la bibliothèque
            const n = p.ChangeNum ? amt('ChangeNum') : 1; // DefinedPlayer Player/Opponent : chaque joueur cherche (Field of Ruin)
            for (const ctrl of (p.DefinedPlayer === 'TargetedController' ? [...new Set((ctx.last || []).map((x) => x.id && s.cards[x.id] ? s.cards[x.id].ctrl : x.pid).filter(Boolean))] : p.DefinedPlayer === 'Player' ? s.order : p.DefinedPlayer === 'Opponent' ? s.order.filter((q) => q !== it.ctrl) : [it.ctrl]).filter((q) => !s.players[q].lost)) { const pl = s.players[ctrl];
            const mark = to === 'library' && p.RememberChanged; // carte trouvée laissée en place mais retenue (« search … Put both cards onto the battlefield »)
            const dest = mark ? 'mark' : to === 'battlefield' ? (p.Tapped === 'True' ? 'bft' : 'bf') : to === 'graveyard' ? 'gy' : 'hand';
            pl.searching = true; pl.peek = []; fire(s, 'F:SearchedLibrary', { pid: ctrl });
            pl.search = { attachTo: attTo, n, filter: '', fg: p.ChangeType, fgSrc: { id: me.id, ctrl }, name: null, mv: null, dests: [dest], picked: 0, reveal: dest !== 'hand', key: it.key, toTop: [], optional: true };
            pl.search.label = `${n > 1 ? n + ' cartes' : 'une carte'} « ${p.ChangeTypeDesc || p.ChangeType} » → ${dest === 'hand' ? 'dans ta main' : dest === 'gy' ? 'au cimetière' : 'sur le champ de bataille' + (dest === 'bft' ? ' engagée' : '')}`;
            if (mark) Object.assign(pl.search, { reveal: true, mem: me.id, fgThen: { it, srcId: me.id, ref: p.SubAbility || null, lki: ctx.lki, ti: ctx.ti }, label: `une carte « ${p.ChangeTypeDesc || p.ChangeType} »` });
            L(s, ctrl, `🔎 ${pn(s, ctrl)} cherche dans sa bibliothèque : ${pl.search.label}.`, [], 'sys'); if (mark) return; }
            break;
          }
          if (gyT && (to === 'exile' || (to === 'library' && p.LibraryPosition === '-1') || !String(p.ValidTgts).split(',').every((x) => /\b(YouCtrl|YouOwn)\b/.test(x)))) { // cible dans n'importe quel cimetière (Scavenging Ooze, Klothys…) : liste de choix, la chaîne reprend après
            const n = p.TargetMax ? Math.max(1, amt('TargetMax')) : 1;
            const ids = [].concat(...s.order.map((q) => s.players[q].zones.graveyard)).filter((id) => s.cards[id] && fgValid(s, me, p.ValidTgts, { card: s.cards[id] }));
            if (!ids.length) { L(s, ctrl, `Aucune carte valide dans les cimetières (§0).`, [me.key], 'sys'); ctx.last = []; break; }
            const items = ids.map((id) => ({ v: id, key: s.cards[id].key, label: `${St().cardName(s, s.cards[id])} (cimetière de ${pn(s, s.cards[id].owner)})`, sel: false }));
            addMulti(s, ctrl, `${St().cardName(s, me)} : choisis ${n > 1 ? 'jusqu’à ' + n + ' cartes' : 'une carte'} dans un cimetière (${to === 'exile' ? 'exilée' : to === 'hand' ? 'mise en main' : to === 'library' ? 'mise sur la bibliothèque' : 'mise sur le champ de bataille'}).`, items,
              { op: 'fgGyT', n, to, it, ref: name, srcId: me.id, lki: ctx.lki, ti: ctx.ti, gain: p.GainControl === 'True', tapped: p.Tapped === 'True', bottom: p.LibraryPosition === '-1', remember: p.RememberChanged === 'True' }, me.key);
            return;
          }
          if (gyT) { // « Return target creature card from your graveyard to your hand » : choix dans la fenêtre du cimetière
            const n = p.TargetMax ? Math.max(1, amt('TargetMax')) : 1;
            startZonePick(s, ctrl, { what: 'card', n, dest: to === 'hand' ? 'hand' : to === 'library' ? 'top' : p.Tapped === 'True' ? 'bft' : 'bf', optional: p.TargetMin === '0', fg: p.ValidTgts, fgSrc: { id: me.id, ctrl }, attachTo: attTo }, it);
            break;
          }
          let list;
          if (api === 'ChangeZoneAll') list = [].concat(...s.order.map((q) => s.players[q].zones[from].map((id) => s.cards[id]))).filter((c) => c && (from === 'battlefield' ? !c.phased : true) && fgValid(s, me, p.ChangeType || 'Card', { card: c }));
          else list = cards('Self').filter((c) => !p.Origin || p.Origin === 'All' ? zoneOf(s, c.id) !== 'stack' : String(p.Origin).split(',').some((z) => ZN[z.trim()] === zoneOf(s, c.id))); // Origin$ All / Graveyard,Exile
          if (p.RememberTargets === 'True') me.fgMem = (p.ForgetOtherTargets === 'True' ? [] : me.fgMem || []).concat(list.map((c) => c.id));
          if (p.ForgetOtherRemembered === 'True' || p.RememberChanged === 'True') me.fgMem = p.ForgetOtherRemembered === 'True' ? [] : me.fgMem || [];
          for (const c of list) {
            if (to === 'battlefield') {
              St().moveCard(s, ctrl, c.id, { zone: 'battlefield', pid: p.GainControl === 'True' ? ctrl : c.owner, back: p.Transformed === 'True' && ((s.db[c.key] || {}).faces || []).length > 1 }, true); if (p.Tapped === 'True') c.tapped = true;
              // « return it to the battlefield face down … It's a Forest land » (Yedora)
              if (p.FaceDown === 'True') { c.faceDown = true; const ft = String(p.FaceDownSetType || '');
                if (/\bForest\b/i.test(ft)) c.fdForest = true;
                else if (/\bCreature\b/i.test(ft)) c.fdForest = false; }
              if (p.WithCountersType) addCtr(s, c, FG_CTR[p.WithCountersType] || p.WithCountersType.toLowerCase(), p.WithCountersAmount ? amt('WithCountersAmount') : 1);
            }
            else if (to === 'library') { St().moveCard(s, ctrl, c.id, { zone: 'library', pos: p.LibraryPosition === '-1' ? 'bottom' : null }, true); if (p.Shuffle === 'True' && api === 'ChangeZone') St().shuffleLib(s, c.owner); }
            else {
              St().moveCard(s, ctrl, c.id, { zone: to }, true); if (to === 'exile' && p.ExileFaceDown === 'True') c.faceDown = true;
              // « … until CARDNAME leaves the battlefield » (Banishing Light, Ossification) : la carte exilée revient au départ de la source
              if (to === 'exile' && p.Duration === 'UntilHostLeavesPlay' && me && zoneOf(s, me.id) === 'battlefield') (me.linkedExile = me.linkedExile || []).push(c.id);
            }
            if (p.RememberChanged === 'True') me.fgMem = (me.fgMem || []).concat(c.id);
            const FR = { battlefield: 'arrive sur le champ de bataille', graveyard: 'va au cimetière', hand: 'retourne dans la main de son propriétaire', library: 'va dans la bibliothèque de son propriétaire', exile: 'est exilé(e)' };
            L(s, ctrl, `§1 ${FR[to]} (§0).`, [me.key, c.key]);
          }
          if (api === 'ChangeZoneAll' && to === 'library' && p.Shuffle === 'True') for (const q of new Set(list.map((c) => c.owner))) St().shuffleLib(s, q);
          break;
        }
        case 'DigUntil': { // « Reveal cards from the top of your library until you reveal a land card… »
          const P = s.players[ctrl]; const want = p.Amount ? amt('Amount') : 1; const found = [], shown = [];
          // « until you exile cards with total mana value 4 or greater » (Improvisation Capstone)
          const minTot = p.MinTotalCMC ? amt('MinTotalCMC') : 0; let tot = 0;
          for (const id of P.zones.library) {
            if (minTot ? tot >= minTot : found.length >= want) break;
            if (fgValid(s, me, p.Valid || 'Card', { card: s.cards[id] })) { found.push(id); tot += (s.db[s.cards[id].key] || {}).cmc || 0; } else shown.push(id);
          }
          const ZD = { Hand: 'hand', Battlefield: 'battlefield', Graveyard: 'graveyard', Exile: 'exile', Library: 'library' };
          const keys = found.map((id) => s.cards[id].key);
          for (const id of found) { const to = ZD[p.FoundDestination || 'Hand']; St().moveCard(s, ctrl, id, to === 'battlefield' ? { zone: to, pid: ctrl } : { zone: to }, true); if (to === 'battlefield' && p.Tapped === 'True') s.cards[id].tapped = true; }
          const rd = ZD[p.RevealedDestination || 'Graveyard'];
          if (rd === 'library') { P.zones.library = P.zones.library.filter((id) => !shown.includes(id)); const o = shown.slice(); if (p.RevealRandomOrder === 'True') o.sort(() => Math.random() - 0.5); if (p.RevealedLibraryPosition === '0') P.zones.library.unshift(...o); else P.zones.library.push(...o); }
          else for (const id of shown) St().moveCard(s, ctrl, id, { zone: rd }, true);
          // Une aura qui arrive sur le champ de bataille doit enchâter quelque chose (règle 303.4f) :
          // un seul hôte possible → on l'attache ; plusieurs → le joueur choisit.
          for (const id of found) {
            const c = s.cards[id]; if (!c || c.attachedTo || zoneOf(s, id) !== 'battlefield') continue;
            if (!/\bAura\b/.test(String(info(s.db, c).type || ''))) continue;
            const hosts = bfCards(s).filter((h) => h.id !== c.id && isCreature(s.db, h));
            if (hosts.length === 1) { c.attachedTo = hosts[0].id; L(s, ctrl, `§0 enchante §1.`, [c.key, hosts[0].key]); }
            else if (hosts.length > 1) addPick(s, ctrl, `§0 : choisis ce qu'elle enchante`, hosts.map((h) => h.id), { op: 'fgAttach', card: c.id }, c.key, null, hosts.map((h) => St().cardName(s, h)));
          }
          if (p.RememberFound === 'True') me.fgMem = (me.fgMem || []).concat(found);
          if (p.Shuffle === 'True') St().shuffleLib(s, ctrl);
          L(s, ctrl, `${pn(s, ctrl)} révèle ${found.length + shown.length} carte(s)${found.length ? ' : ' + keys.map((_, k) => '§' + k).join(', ') + ' → ' + ({ Hand: 'main', Battlefield: 'champ de bataille', Graveyard: 'cimetière', Exile: 'exil' })[p.FoundDestination || 'Hand'] : ' (aucune carte trouvée)'} ; les autres → ${({ library: 'dessous de la bibliothèque', graveyard: 'cimetière', exile: 'exil' })[rd]}.`, keys);
          break;
        }
        case 'Attach': { const e = p.Object === 'ParentTarget' && p.ValidTgts ? (ctx.prevLast || []).map((t) => cardOf(t.id)).filter(Boolean)[0] : p.Object && p.Object !== 'Self' ? defd(p.Object).map((o) => o.card).filter(Boolean)[0] : cardOf(me.id); const c = e && cards('Self').filter(onBf).find((x) => x.id !== e.id); if (onBf(e) && c) { e.attachedTo = c.id; e.x = Math.min(0.94, c.x + 0.015); e.y = Math.max(0, c.y - 0.06); L(s, ctrl, `§0 est attaché(e) à §1.`, [e.key, c.key]); } break; }
        case 'Branch': {
          const m = String(p.BranchConditionSVarCompare || 'GE1').match(/^(GE|LE|EQ|GT|LT|NE)(\d+)$/);
          const sub = fgCmp(fgAmount(s, it, sc, p.BranchConditionSVar, ctx), m[1], +m[2]) ? p.TrueSubAbility : p.FalseSubAbility;
          if (sub) { const cx = Object.assign({}, ctx, { ok: false, opt: false }); forgeRun(s, it, sc, sub, cx); ctx.ti = cx.ti; }
          break;
        }
        case 'GainControl': { const nc = !p.NewController || p.NewController === 'You' ? ctrl : ((defd(p.NewController).find((o) => o.pid && s.players[o.pid]) || {}).pid || ctrl); for (const c of (p.AllValid ? all(p.AllValid) : cards('Self')).filter(onBf)) { if (p.LoseControl) { const lc = String(p.LoseControl).split(','); c.ctrlTmp = (c.ctrlTmp || []).concat({ by: nc, prev: c.ctrl, src: me.id, eot: lc.includes('EOT'), leaves: lc.includes('LeavesPlay'), lose: lc.includes('LoseControl'), next: lc.includes('UntilTheEndOfYourNextTurn'), n: s.turn ? s.turn.n : 0 }); } c.ctrl = nc; if (p.Untap === 'True') c.tapped = false; if (p.AddKWs) grantKw(c, String(p.AddKWs).split(' & ').join(', ').toLowerCase()); L(s, nc, `${pn(s, nc)} prend le contrôle de §1 (§0).`, [me.key, c.key]); } break; }
        case 'SacrificeAll': for (const c of all(p.ValidCards || 'Card').filter((x) => !fgStat(s, 'CantSacrifice', { card: x }))) { St().moveCard(s, c.ctrl, c.id, { zone: 'graveyard' }, true); L(s, c.ctrl, `${pn(s, c.ctrl)} sacrifie §0.`, [c.key]); fire(s, 'F:Sacrificed', { pid: c.ctrl, card: c }); if (p.RememberSacrificed) me.fgMem = (me.fgMem || []).concat(c.id); } break;
        case 'WinsGame': for (const q of players('You').slice(0, 1)) { if (fgRepls(s, 'win').some(([o, rp]) => fgValid(s, o, rp.ValidPlayer, { pid: q }))) { L(s, q, `${pn(s, q)} ne peut pas gagner la partie.`, [me.key], 'sys'); continue; } for (const o of living(s)) if (o !== q) s.players[o].lost = true; L(s, q, `🏆 ${pn(s, q)} gagne la partie (§0).`, [me.key], 'sys'); } break;
        case 'Animate': case 'AnimateAll': {
          const list = api === 'AnimateAll' ? all(p.ValidCards) : cards('Self').filter(onBf);
          const pw = p.Power != null ? amt('Power') : null, tw = p.Toughness != null ? amt('Toughness') : null;
          for (const c of list) {
            c.anim = { types: String(p.Types || ''), p: pw, t: tw, eot: p.Duration !== 'Permanent', replace: p.RemoveCardTypes === 'True' };
            if (p.Keywords) { // « Enchant:Creature.IsRemembered:… » : la carte devient une aura (Necromancy)
              for (const k0 of String(p.Keywords).split(' & ')) { const k = k0.trim();
                if (/^Enchant:/i.test(k)) { c.asAura = true; c.auraType = String(p.Types || '').includes('Aura') ? c.auraType : c.auraType; continue; }
                grantKw(c, k.toLowerCase());
              }
            }
            if (p.RemoveKeywords) { c.kwTemp = c.kwTemp || {}; for (const k of fgKwArr(p.RemoveKeywords)) c.kwTemp[k] = false; } // perd ces mots-clés jusqu'à la fin du tour
            L(s, ctrl, `§1 devient ${pw != null ? pw + '/' + tw + ' ' : ''}${String(p.Types || '').replace(/,/g, ' ')}${p.Duration === 'Permanent' ? '' : ' jusqu\'à la fin du tour'} (§0).`, [me.key, c.key]);
          }
          break;
        }
        case 'Earthbend': { // « Target land you control becomes a 0/0 creature with haste… put N +1/+1 counters on it »
          fire(s, 'F:ElementalBend', { pid: ctrl });
          const lands = bfCards(s).filter((c) => c.ctrl === ctrl && /\bLand\b/.test(info(s.db, c).type));
          if (!lands.length) break;
          addPick(s, ctrl, `${St().cardName(s, me)} : terrabattre ${amt('Num')} — choisis un terrain`, lands.map((c) => c.id), { op: 'fgEarth', n: amt('Num'), srcId: me.id }, it.key, null, lands.map((c) => St().cardName(s, c)));
          break;
        }
        case 'RepeatEach': { // « For each opponent, … » : la sous-capacité est jouée une fois par joueur (ou carte), « Remembered » = celui-ci
          if (p.ClearRememberedBeforeLoop === 'True') me.fgMem = [];
          const each = p.RepeatPlayers ? defd(p.RepeatPlayers).filter((o) => o.pid).map((o) => ({ remP: o.pid })) : bfCards(s).filter((c) => fgValid(s, me, p.RepeatCards, { card: c })).map((c) => ({ remC: c.id }));
          for (const e of each) { const cx = Object.assign({}, ctx, e, { ok: false, opt: false }); forgeRun(s, it, sc, p.RepeatSubAbility, cx); }
          if (p.ClearRemembered === 'True') me.fgMem = [];
          break;
        }
        case 'CopyPermanent': {
          const n = p.NumCopies ? amt('NumCopies') : 1;
          // Defined$ TriggeredCard / TriggeredCardLKICopy : la carte du déclencheur (Shelob : la créature morte)
          const fromTrig = p.Defined && /TriggeredCard/i.test(p.Defined);
          const trigCard = fromTrig ? ((it.ctxId && s.cards[it.ctxId]) || (lki && lki[0] && lki[0].id ? s.cards[lki[0].id] : null)) : null;
          for (const c of (fromTrig ? [trigCard].filter(Boolean) : cards('Self').filter((x) => x && zoneOf(s, x.id) === 'battlefield'))) {
            const before = new Set(Object.keys(s.cards));
            copyToken(s, ctrl, c, n, p.NonLegendary === 'True' ? "it isn't legendary" : '');
            const made = Object.keys(s.cards).filter((id) => !before.has(id));
            // TokenAttacking$ True : le jeton arrive engagé et attaquant, sur le même défenseur que la copie
            if (p.TokenAttacking === 'True' && s.combat && s.combat.attackers) {
              const def = s.combat.attackers[c.id] || null;
              for (const id of made) { if (def) s.combat.attackers[id] = def; s.cards[id].tapped = true; }
            }
            for (const id of made) {
              // AddTypes$ / RemoveCardTypes$ / RemoveSubTypes$ / AddAbilities$ (Shelob : « artefact Food, perd ses autres types »)
              if (p.AtEOT === 'Exile') s.cards[id].eotExile = true; // « exile it at the beginning of the next end step » (Molten Echoes)
              if (p.SetPower != null) s.cards[id].setP = +p.SetPower; // « c'est un 1/1 » (Nightmare Shepherd)
              if (p.SetToughness != null) s.cards[id].setT = +p.SetToughness;
              if (p.AddTypes || p.RemoveCardTypes === 'True' || p.RemoveSubTypes === 'True') {
                const d = s.db[s.cards[id].key] || (s.db[s.cards[id].key] = { type: '' });
                const add = String(p.AddTypes || '').split(' & ').map((x) => x.trim()).filter(Boolean);
                if (p.RemoveCardTypes === 'True') d.type = 'Token ' + add.join(' ');
                else for (const a of add) if (!new RegExp('\\b' + a + '\\b').test(String(d.type || ''))) d.type = String(d.type || '').trim() + ' ' + a;
                if (p.RemoveSubTypes === 'True') d.type = String(d.type || '').split(' ').filter((w) => /^Token$/.test(w) || add.includes(w)).join(' ');
              }
              if (p.AddAbilities) for (const an of String(p.AddAbilities).split(' & ')) {
                const sv = sc['SVar:' + an] || '';
                const life = (sv.match(/LifeAmount\$ (-?\d+)/) || [])[1];
                const cost = (sv.match(/Cost\$ ([^|]+)/) || [])[1];
                if (/GainLife/.test(sv) && life) {
                  const d = s.db[s.cards[id].key] || (s.db[s.cards[id].key] = { type: '' });
                  const c2 = (cost || '').replace(/\bT\b/, '{T}').replace(/^2\s/, '{2}, ').replace(/Sac<1\/CARDNAME\/this creature>/i, 'Sacrifice this artifact');
                  d.text = String(d.text || '').trim() + '\n' + `{${(cost || '').match(/^2/) ? '2' : '0'}}, {T}, Sacrifice this artifact: You gain ${life} life.`;
                }
              }
              if (p.TokenTapped === 'True') s.cards[id].tapped = true; if (p.PumpKeywords) grantKw(s.cards[id], String(p.PumpKeywords).split(' & ').join(', ').toLowerCase()); }
            if (p.RememberTokens) me.fgMem = (me.fgMem || []).concat(made);
          }
          break;
        }
        case 'MoveCounter': {
          const k = FG_CTR[p.CounterType] || String(p.CounterType || 'P1P1').toLowerCase();
          const from = p.Source ? (defd(p.Source)[0] || {}).card : cardOf(me.id);
          const to = cards('Self').filter(onBf).find((c) => !from || c.id !== from.id);
          if (!onBf(from) || !to) break;
          const have = (from.counters || {})[k] || 0; const n = Math.min(have, p.CounterNum === 'All' ? have : p.CounterNum ? amt('CounterNum') : 1);
          if (n > 0) { from.counters[k] -= n; addCtr(s, to, k, n); L(s, ctrl, `${n} marqueur(s) ${k} passent de §0 à §1.`, [from.key, to.key]); }
          break;
        }
        case 'DelayedTrigger': { // « … at the beginning of the next end step » : pseudo-carte qui se déclenche une fois
          const tp = fgDelT(p); const id = 'c' + s.nextId++; const n0 = s.turn ? s.turn.n : 0;
          const mem = p.RememberObjects ? defd(p.RememberObjects).map((o) => o.card && o.card.id).filter(Boolean) : [];
          const tr = { ev: 'F:' + tp.Mode, fg: tp, f: {}, cond: '', eff: tp.TriggerDescription, text: tp.TriggerDescription, fgx: tp.Execute, fgOpt: !!tp.OptionalDecider, fgDesc: tp.TriggerDescription };
          s.cards[id] = { id, key: me.key, owner: ctrl, ctrl, emblem: { until: p.ThisTurn === 'True' ? 'turn' : null, n: n0, once: true, from: p.NextTurn === 'True' ? n0 + 1 : 0 }, fgTrig: [tr], fgMem: mem, selfId: me.selfId || me.id, counters: {}, mods: [], kwTemp: {} };
          s.fgEmb = (s.fgEmb || []).concat(id);
          break;
        }
        case 'Clone': { // « CARDNAME becomes a copy of target … (until end of turn) »
          const me2 = cardOf(me.id); const from = cards()[0]; if (!onBf(me2) || !from || !from.key) break;
          me2.copyOf = from.copyOf || from.key; me2.cloneEot = p.Duration === 'UntilEndOfTurn';
          if (p.AddKeywords) { const ks = String(p.AddKeywords).split(' & ').map((k) => k.trim().toLowerCase()); if (me2.cloneEot) grantKw(me2, ks.join(', ')); else { me2.permKw = Object.assign({}, me2.permKw); for (const k of ks) me2.permKw[k] = true; } }
          L(s, ctrl, `§0 devient une copie de §1${me2.cloneEot ? " jusqu'à la fin du tour" : ''}.`, [me.key, me2.copyOf]);
          break;
        }
        case 'RollDice': { // « Roll a d20. 1-9 | … 10-19 | … 20 | … »
          const sides = +(p.Sides || 6), k = +(p.Amount || 1); const rolls = []; for (let j = 0; j < k; j++) rolls.push(1 + Math.floor(Math.random() * sides));
          const exD = fgRepls(s, 'roll').filter(([o]) => o.ctrl === ctrl).length; // dé(s) en plus, on ignore le(s) plus faible(s)
          if (exD) { for (let j = 0; j < exD; j++) rolls.push(1 + Math.floor(Math.random() * sides)); rolls.sort((a, b) => b - a); const ig = rolls.splice(k); L(s, ctrl, `🎲 Dé(s) en plus : ${ig.join(', ')} ignoré(s) (le plus faible).`, []); }
          const md = p.Modifier ? amt('Modifier') : 0;
          if (dieModCan(s, ctrl)) { dieModAsk(s, ctrl, rolls, sides, { fg: true, it, p, md, srcId: me.id, lki: ctx.lki, ti: ctx.ti }, me.key); return; }
          rollFinFg(s, it, sc, p, ctrl, rolls, md, me, ctx);
          break;
        }
        case 'ChooseType': { // « Choose a creature type. … » : la suite de la chaîne attend le choix
          if (p.Type === 'Card') { // « As CARDNAME enters, choose a card type » (Serra's Emissary)
            const T = [['Artifact', 'artefact'], ['Battle', 'bataille'], ['Creature', 'créature'], ['Enchantment', 'enchantement'],
              ['Instant', 'éphémère'], ['Land', 'terrain'], ['Planeswalker', 'planeswalker'], ['Sorcery', 'rituel']];
            addPick(s, ctrl, `${St().cardName(s, me)} : choisis un type de carte`, T.map((x) => x[0]),
              { op: 'fgType', it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key, null, T.map((x) => x[1]));
            return;
          }
          const sug = typeSuggestions(s, ctrl);
          addPick(s, ctrl, `${St().cardName(s, me)} : choisis un type de créature`, sug.all, { op: 'fgType', it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key, sug.mine.length);
          return;
        }
        case 'Charm': { // modes choisis au lancement (it.modeSel), sinon à la résolution (les cibles des modes non choisis sont sautées)
          const ch = String(p.Choices).split(',').map((x) => x.trim());
          if (p.Random === 'True') { const n = +(p.CharmNum || 1); const ix = ch.map((_, k) => k).sort(() => Math.random() - 0.5).slice(0, n).sort((a, b) => a - b);
            L(s, ctrl, `🎲 Mode(s) tiré(s) au hasard pour §0 : ${ix.map((k) => String((fgNode(sc, ch[k]) || {}).SpellDescription || ch[k]).replace(/CARDNAME/g, '~')).join(' + ')}.`, [me.key]);
            for (const k of ix) { const cx = Object.assign({}, ctx); forgeRun(s, it, sc, ch[k], cx); ctx.ti = cx.ti; } break; }
          if (it.modeSel && it.modeSel.every((k) => ch[k])) { for (const k of it.modeSel) { const cx = Object.assign({}, ctx); forgeRun(s, it, sc, ch[k], cx); ctx.ti = cx.ti; } break; }
          const n = +(p.CharmNum || 1), min = p.MinCharmNum != null ? +p.MinCharmNum : n;
          const sets = [];
          for (let mask = 1; mask < (1 << ch.length) && ch.length <= 6; mask++) { const ix = []; for (let k = 0; k < ch.length; k++) if ((mask >> k) & 1) ix.push(k); if (ix.length >= Math.max(1, min) && ix.length <= n) sets.push(ix); }
          const lab = (k) => String((fgNode(sc, ch[k]) || {}).SpellDescription || ch[k]).replace(/CARDNAME/g, '~');
          addPick(s, ctrl, `${St().cardName(s, me)} : choisis ${n > 1 ? (min < n ? 'jusqu’à ' : '') + n + ' modes' : 'un mode'}`, sets.map((x) => x.join(',')),
            { op: 'fgMode', it, ch, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key, null, sets.map((x) => x.map(lab).join('  +  ')));
          return;
        }
        case 'Dig': { // « Look at the top N cards… put up to M [filtre] into your hand… the rest on the bottom / into your graveyard »
          for (const q of players('You').slice(0, 1)) {
            const n = amt('DigNum'); const top = s.players[q].zones.library.slice(0, n); if (!top.length) break;
            const m = p.ChangeNum === 'All' ? top.length : p.ChangeNum ? amt('ChangeNum') : 1;
            const rest = p.DestinationZone2 === 'Graveyard' ? 'gy' : p.LibraryPosition2 === '0' ? null : 'bottom';
            if (p.ChangeNum === 'All') {
              const got = top.filter((id) => fgValid(s, me, p.ChangeValid || 'Card', { card: s.cards[id] })); const keys = got.map((id) => s.cards[id].key);
              for (const id of got) St().moveCard(s, q, id, p.DestinationZone === 'Battlefield' ? { zone: 'battlefield', pid: q } : p.DestinationZone === 'Exile' ? { zone: 'exile' } : { zone: 'hand' }, true);
              if (p.RememberChanged) me.fgMem = (me.fgMem || []).concat(got);
              L(s, q, `${pn(s, q)} ${p.DestinationZone === 'Exile' ? 'exile' : 'révèle'} les ${top.length} cartes du dessus${got.length && p.DestinationZone !== 'Exile' ? ' et prend ' + keys.map((_, k) => '§' + k).join(', ') : p.DestinationZone === 'Exile' ? '' : ' (aucune carte prise)'}.`, keys);
              digRest(s, q, top, rest); continue;
            }
            const wait = !!p.RememberChanged; // la suite de la chaîne (Play, Attach…) attend le choix : cartes prises retenues (The Key to the Vault, Armored Skyhunter)
            startDig(s, q, top, { what: 'card', n: m, dest: p.DestinationZone === 'Battlefield' ? 'bf' : p.DestinationZone === 'Exile' ? 'ex' : 'hand', rest, fg: p.ChangeValid || null, fgSrc: { id: me.id, ctrl }, mem: wait ? me.id : null, fgThen: wait ? { it, ref: p.SubAbility || null, lki: ctx.lki, ti: ctx.ti } : null }, it);
            if (wait) return;
          }
          break;
        }
        case 'Effect': {
          if (p.ReplacementEffects) { // règle de remplacement portée par l'effet (Inkshield, Walk-In Closet)
            const rs = String(sc.svar[p.ReplacementEffects] || ''); const rp = fgParams(rs); const b = sc.svar[rp.ReplaceWith] ? fgParams(sc.svar[rp.ReplaceWith]) : null;
            if (!p.StaticAbilities && !p.Triggers && rp.Event === 'DamageDone' && rp.PreventionEffect === 'True' && /ChosenCard/.test(rp.ValidSource || '') && rp.ValidTarget === 'You') { // Deflecting Palm
              const ch = ((cardOf(me.id) || me).chosenCards || [])[0]; if (ch) srcShield(s, ctrl, ch, me.id, !!(b && b.DB === 'DealDamage' && b.Defined === 'ChosenCardController')); break; }
            const rr = fgRepl(sc, rp, true);
            if (rr) {
              const id = 'c' + s.nextId++; const n0 = s.turn ? s.turn.n : 0;
              s.cards[id] = { id, key: me.key, owner: ctrl, ctrl, emblem: { until: /EndOfTurn|UntilEndOfTurn/.test(p.Duration || '') ? 'turn' : null, n: n0 }, fgRepl: [{ fg: rp, rp: rr }], counters: {}, mods: [], kwTemp: {} };
              s.fgEmb = (s.fgEmb || []).concat(id);
            }
          }
          const ef = fgEff(sc, p); if (typeof ef === 'string') break;
          const du = FG_EDUR[p.Duration || '']; const n0 = s.turn ? s.turn.n : 0;
          const until = du === 'endStep' ? (s.turn && s.turn.pid === ctrl ? 'turn' : 'next') : du;
          const rem = p.RememberObjects ? defd(p.RememberObjects).map((o) => o.card).filter(Boolean) : [];
          const DUR = { turn: 'ce tour-ci', next: "jusqu'à la fin de son prochain tour", yourTurn: "jusqu'à son prochain tour" };
          for (const { k, st: st0, tp } of ef) { const st = st0 || { tp };
            if (k === 'gyPlay') { const P2 = s.players[ctrl]; if (P2) { P2.gyCastTmp = { n: s.turn ? s.turn.n : 0, until }; L(s, ctrl, `${pn(s, ctrl)} peut lancer des sorts depuis son cimetière ce tour-ci.`, [], 'sys'); } continue; }
            if (k === 'nomax') { for (const q of st.Affected === 'You' ? [ctrl] : st.Affected === 'Opponent' ? opps : living(s)) s.players[q].noMax = true; L(s, ctrl, `${st.Affected === 'You' ? pn(s, ctrl) + ' n’a' : 'Les joueurs n’ont'} plus de taille maximale de main pour le reste de la partie.`, [], 'sys'); }
            if (k === 'may') for (const c of rem) {
              if (zoneOf(s, c.id) !== (st.AffectedZone || 'Exile').toLowerCase() || (/nonLand/.test(st.Affected) && isType(s.db, c, 'Land'))) continue;
              c.mayPlay = { pid: ctrl, until, n: n0, land: !/nonLand/.test(st.Affected), free: st.MayPlayWithoutManaCost === 'True', anyMana: st.MayPlayIgnoreType === 'True' || st.MayPlayIgnoreColor === 'True' };
              L(s, ctrl, `${pn(s, ctrl)} peut jouer §1 ${until ? DUR[until] : 'tant que la carte reste là'} (§0).`, [me.key, c.key]);
            }
            if (k === 'noAtk') for (const o of defd(p.RememberObjects).filter((x) => x.pid)) {
              s.fgEff = (s.fgEff || []).concat({ k: 'noAtk', pid: o.pid, tgt: st.Target, ctrl, srcId: me.id, until: 'turn', n: n0 });
              L(s, ctrl, `${pn(s, o.pid)} ne paie pas : ses créatures ne peuvent pas attaquer ce que protège §0 ce tour-ci.`, [me.key]);
            }
            if (k === 'mustBlk') for (const c of rem.filter(onBf)) { c.mustBlockT = s.turn ? s.turn.n : 0; L(s, ctrl, `§1 bloque ce tour-ci si possible (§0).`, [me.key, c.key]); }
            if (k === 'unb') for (const c of rem.filter(onBf)) { c.kwTemp = c.kwTemp || {}; c.kwTemp.unblockable = true; L(s, ctrl, `§1 ne peut pas être bloqué(e) ce tour-ci (§0).`, [me.key, c.key]); }
            if (k === 'pump') for (const c of rem.filter(onBf)) {
              const a = +(st.AddPower || 0), d = +(st.AddToughness || 0); if (a || d) c.mods = (c.mods || []).concat({ p: a, t: d });
              if (st.AddKeyword) grantKw(c, String(st.AddKeyword).split(' & ').join(', ').toLowerCase());
              L(s, ctrl, `§1 gagne ${a || d ? (a < 0 ? '' : '+') + a + '/' + (d < 0 ? '' : '+') + d : ''}${st.AddKeyword ? ' ' + String(st.AddKeyword).toLowerCase() : ''} jusqu'à la fin du tour (§0).`, [me.key, c.key]);
            }
            if (k === 'trig') {
              const id = 'c' + s.nextId++; const m = String(st.tp.TriggerDescription).match(/^((?:When|Whenever|At)\b[^,]*?),\s*([\s\S]+)$/i);
              const tr = { ev: 'F:' + (st.tp.Mode === 'SpellCast' && st.tp.TargetsValid ? 'SpellCastT' : st.tp.Mode), fg: st.tp, f: {}, cond: m[1], eff: m[2], text: st.tp.TriggerDescription, fgx: st.tp.Execute, fgOpt: !!st.tp.OptionalDecider, fgDesc: st.tp.TriggerDescription };
              s.cards[id] = { id, key: me.key, owner: ctrl, ctrl, emblem: { until, n: n0 }, fgTrig: [tr], counters: {}, mods: [], kwTemp: {} };
              s.fgEmb = (s.fgEmb || []).concat(id);
              L(s, ctrl, `${pn(s, ctrl)} obtient ${until ? 'un effet' : 'un emblème'} : « ${tr.text.replace(/CARDNAME|NICKNAME/g, '~')} » (§0).`, [me.key]);
            }
            if (k === 'cont') {
              const id = 'c' + s.nextId++;
              s.cards[id] = { id, key: me.key, owner: ctrl, ctrl, emblem: { until, n: n0 }, fgTrig: [], fgCont: [st], counters: {}, mods: [], kwTemp: {} };
              s.fgEmb = (s.fgEmb || []).concat(id);
              L(s, ctrl, `${pn(s, ctrl)} obtient ${until ? 'un effet' : 'un emblème'} : « ${String(st.Description || '').replace(/CARDNAME|NICKNAME/g, '~')} » (§0).`, [me.key]);
            }
            if (k === 'flash') { s.fgEff = (s.fgEff || []).concat({ k: 'flash', pid: ctrl, fg: st.ValidCard || 'Card', srcId: me.id, until, n: n0 }); L(s, ctrl, `${pn(s, ctrl)} peut lancer des sorts comme s'ils avaient le flash ${DUR[until] || ''} (§0).`, [me.key]); }
          }
          break;
        }
        case 'DamageAll': {
          const n = amt('NumDmg'); const from = p.DamageSource ? (defd(p.DamageSource)[0] || {}).card : cardOf(me.id) || me;
          const cs = p.ValidCards ? all(p.ValidCards) : []; const ps = p.ValidPlayers ? living(s).filter((q) => fgValid(s, me, p.ValidPlayers, { pid: q })) : [];
          for (const c of cs) dealDamage(s, from, ctrl, { id: c.id }, n);
          for (const q of ps) dealDamage(s, from, ctrl, { pid: q }, n);
          L(s, ctrl, `§0 inflige ${n} blessure(s) à ${[cs.length ? cs.length + ' permanent(s)' : '', ps.length ? ps.map((q) => pn(s, q)).join(', ') : ''].filter(Boolean).join(' et ') || 'personne'}.`, [me.key]);
          break;
        }
        case 'RemoveCounter': {
          const k = FG_CTR[p.CounterType] || String(p.CounterType || '').toLowerCase();
          // « Defined$ ReplacedTarget / Self » : on retire sur les permanents désignés (pas seulement la source)
          // « Remove any number of counters from among permanents » (Eventide's Shadow) : le joueur choisit
          const anyN = String(p.CounterNum || '') === 'Any';
          if (anyN && p.Choices) {
            const cands = all(p.Choices).filter((c) => Object.values(c.counters || {}).some((v) => v > 0));
            if (!cands.length) break;
            addPick(s, ctrl, `${St().cardName(s, me)} : de quel permanent retirer des marqueurs ?`, cands.map((c) => c.id),
              { op: 'fgCtrWhich', it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, me.key, null, cands.map((c) => St().cardName(s, c)));
            return;
          }
          const srcs = p.Defined ? defd(p.Defined).map((o) => (o.card ? cardOf(o.card.id) : null)).filter(Boolean) : cards('Self').filter(onBf);
          for (const c of srcs.filter(onBf)) {
            if (ctrLocked(s, c, k)) continue;
            const cur = (c.counters || {})[k] || 0; const n = Math.min(cur, p.CounterNum === 'All' ? cur : p.CounterNum ? amt('CounterNum') : 1); if (!n) continue;
            c.counters[k] = cur - n; if (!c.counters[k]) delete c.counters[k];
            if (p.RememberRemoved) ctx.removed = (ctx.removed || 0) + n;
            if (p.RememberAmount === 'True') { // « RememberAmount$ True » puis « Count$RememberedNumber »
              me.fgSv = Object.assign({}, me.fgSv, { RememberedNumber: ((me.fgSv || {}).RememberedNumber || 0) + n });
            }
            L(s, ctrl, `§0 : ${n} marqueur(s) ${k} retiré(s) de §1.`, [me.key, c.key]);
          }
          break;
        }
        case 'Shuffle': for (const q of players('You')) { St().shuffleLib(s, q); L(s, q, `${pn(s, q)} mélange sa bibliothèque (§0).`, [me.key]); } break;
        case 'LosesGame': for (const q of players('You')) { if (fgRepls(s, 'loss').some(([o, rp, r]) => !r.life && fgValid(s, o, rp.ValidPlayer, { pid: q }))) { L(s, q, `${pn(s, q)} ne peut pas perdre la partie.`, [me.key], 'sys'); continue; } s.players[q].lost = true; L(s, q, `☠ ${pn(s, q)} perd la partie (§0).`, [me.key], 'sys'); } break;
        case 'SetLife': for (const q of players('You')) { const n = amt('LifeAmount'); s.players[q].life = n; L(s, q, `${pn(s, q)} a maintenant ${n} PV (§0).`, [me.key], 'life'); } break;
        case 'ExchangeTextBox': { const cs = cards('Targeted').filter(onBf); if (cs.length !== 2) break; const [a, b] = cs; const ka = a.txtKey || a.copyOf || a.key, kb = b.txtKey || b.copyOf || b.key;
          a.txtKey = kb; b.txtKey = ka; if (p.Duration === 'AsLongAsInPlay') { a.txtBy = me.id; b.txtBy = me.id; } else { a.txtBy = null; b.txtBy = null; }
          L(s, ctrl, `Les boîtes de texte de §0 et §1 sont échangées${p.Duration === 'AsLongAsInPlay' ? ' tant que §2 reste sur le champ de bataille' : ''}.`, [a.key, b.key, me.key]); break; }
        case 'ChangeText': { const m = String(p.ChangeTypeWord || '').match(/^ChooseCreatureType (\w+)$/); if (!m) break; const tg = cards('Targeted').filter(onBf);
          if (tg.length) { addPick(s, ctrl, `${St().cardName(s, me)} : quel type de créature remplacer par « ${m[1]} » ?`, typeSuggestions(s, ctrl).all, { op: 'chText', ids: tg.map((x) => x.id), to: m[1], it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key, 0); return; } break; }
        case 'Meld': meldDo(s, ctrl, me, p.Name, p.Primary, p.Secondary, p.Tapped === 'True', p.Attacking === 'True'); break;
        case 'ChooseSource': { const ids = srcCands(s, me, p.Choices || 'Card', null);
          if (srcPick(s, ctrl, me, ids, { op: 'fgSrc', it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null })) return; break; }
        case 'ControlPlayer': for (const q of players('Targeted')) mindAdd(s, ctrl, q, p.Combat === 'True' ? 'combat' : 'turn', me.key); break;
        case 'AddTurn': for (const q of players('You')) { const n = p.NumTurns ? amt('NumTurns') : 1; for (let j = 0; j < n; j++) s.extraTurns = (s.extraTurns || []).concat(q); L(s, q, `${pn(s, q)} jouera ${n} tour(s) supplémentaire(s) après celui-ci (§0).`, [me.key]); } break;
        case 'FlipCoin': {
          const win = Math.random() < 0.5; // le joueur annonce pile ou face : une chance sur deux de gagner
          L(s, ctrl, `🪙 ${pn(s, ctrl)} lance une pièce et ${win ? 'gagne' : 'perd'} (§0).`, [me.key], 'roll');
          const sub = win ? p.WinSubAbility : p.LoseSubAbility;
          if (sub) { const cx = Object.assign({}, ctx, { ok: false, opt: false }); forgeRun(s, it, sc, sub, cx); ctx.ti = cx.ti; }
          break;
        }
        case 'ChooseColor': {
          const q = players('You')[0] || ctrl;
          addPick(s, q, `${St().cardName(s, me)} : choisis une couleur`, ['White', 'Blue', 'Black', 'Red', 'Green'], { op: 'fgPick', what: 'color', it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key);
          return;
        }
        case 'ChoosePlayer': {
          const cands = living(s).filter((q) => !p.Choices || fgValid(s, me, p.Choices, { pid: q })); if (!cands.length) break;
          addPick(s, players('You')[0] || ctrl, `${St().cardName(s, me)} : ${p.ChoiceTitle || 'choisis un joueur'}`, cands, { op: 'fgPick', what: 'player', it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key, 0, cands.map((q) => pn(s, q)));
          return;
        }
        case 'ChooseNumber': {
          const lo = p.Min ? amt('Min') : 0, hi = p.Max ? amt('Max') : 20; const opts2 = []; for (let j = lo; j <= hi; j++) opts2.push(String(j));
          addPick(s, players('You')[0] || ctrl, `${St().cardName(s, me)} : ${p.ListTitle || 'choisis un nombre'}`, opts2, { op: 'fgPick', what: 'number', it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key);
          return;
        }
        case 'ImmediateTrigger': { // capacité réflexive (« When you do, … ») : nouvelle capacité sur la pile, cibles choisies maintenant
          const ex = fgNode(sc, p.Execute); const nT = ex && ex.ValidTgts ? (ex.TargetMax ? Math.max(1, fgAmount(s, it, sc, ex.TargetMax, ctx)) : 1) : 0;
          const tx = String(p.TriggerDescription || ex.SpellDescription || '').replace(/CARDNAME/g, St().cardName(s, me));
          pushItem(s, { kind: 'ability', trig: true, srcId: me.id, key: me.key, ctrl, text: tx, fgRef: p.Execute, cond: 'quand vous faites ainsi', needT: nT > 0, nT, targets: [] });
          L(s, ctrl, `⚡ Capacité réflexive de §0 : « ${tx} ».`, [me.key]);
          break;
        }
        case 'Play': { // lancer / jouer une carte depuis une zone (gratuitement si WithoutManaCost)
          const zn = ZN[p.ValidZone || 'Exile'];
          const cands = p.Defined || p.ValidTgts ? cards() : [].concat(...s.order.map((q) => s.players[q].zones[zn] || [])).map((id) => s.cards[id]).filter((c) => c && fgValid(s, me, p.Valid, { card: c }));
          if (p.ValidSA) { const rest = String(p.ValidSA).replace(/^Spell\.?/, ''); for (let j = cands.length - 1; j >= 0; j--) if (isType(s.db, cands[j], 'Land') || (rest && !fgValid(s, me, 'Card.' + rest, { card: cands[j] }))) cands.splice(j, 1); }
          if (!cands.length) break;
          const n = p.Amount === 'All' ? cands.length : p.Amount ? amt('Amount') : 1;
          const o = { op: 'fgPlay', free: p.WithoutManaCost === 'True', exile: p.ReplaceGraveyard === 'Exile', mem: !!p.RememberPlayed, srcId: me.id, n };
          if (cands.length === 1 && n >= 1) { fgPlay(s, ctrl, [cands[0].id], o); break; }
          addMulti(s, ctrl, `${St().cardName(s, me)} : choisis ${n > 1 ? "jusqu'à " + n + ' cartes' : 'la carte'} à ${o.free ? 'lancer sans payer son coût' : 'jouer'}.`,
            cands.map((c) => ({ v: c.id, key: c.key, label: St().cardName(s, c), sel: false })), o, me.key);
          break;
        }
        case 'ChooseCard': {
          const zn = ZN[p.ChoiceZone || 'Battlefield']; const chooser = players('You')[0] || ctrl;
          const pool = zn === 'battlefield' ? bfCards(s) : [].concat(...s.order.map((q) => s.players[q].zones[zn] || [])).map((id) => s.cards[id]);
          const cands = pool.filter((c) => c && fgValid(s, me, p.Choices || 'Card', { card: c })); const n = p.Amount === 'All' ? cands.length : p.Amount ? amt('Amount') : 1;
          if (!cands.length) { (cardOf(me.id) || me).chosenCards = []; break; }
          addMulti(s, chooser, `${St().cardName(s, me)} : ${p.ChoiceTitle || 'choisis ' + n + ' carte(s)'}`, cands.map((c, j) => ({ v: c.id, key: c.key, label: St().cardName(s, c) + (zn === 'battlefield' ? ' (' + pn(s, c.ctrl) + ')' : ''), sel: p.Mandatory === 'True' && j < n })),
            { op: 'fgCard', n, mand: p.Mandatory === 'True', mem: !!p.RememberChosen, it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key);
          return;
        }
        case 'Reveal': {
          if (p.RevealDefined) { const cs = defd(p.RevealDefined).map((o) => o.card).filter(Boolean); L(s, ctrl, `👁 ${pn(s, ctrl)} révèle ${cs.map((_, j) => '§' + (j + 1)).join(', ') || 'rien'} (§0).`, [me.key].concat(cs.map((c) => c.key)));
            if (p.RememberRevealed) me.fgMem = (me.fgMem || []).concat(cs.map((c) => c.id)); break; }
          const q = players('You')[0] || ctrl; const cands = s.players[q].zones.hand.map((id) => s.cards[id]).filter((c) => c && fgValid(s, me, p.RevealValid, { card: c }));
          if (!cands.length) { (cardOf(me.id) || me).chosenCards = []; break; }
          addMulti(s, q, `${St().cardName(s, me)} : révéler une carte de ta main${p.Optional === 'True' ? ' (facultatif)' : ''}`, cands.map((c, j) => ({ v: c.id, key: c.key, label: St().cardName(s, c), sel: p.Optional !== 'True' && !j })),
            { op: 'fgCard', n: 1, mand: p.Optional !== 'True', mem: !!p.RememberRevealed, it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key);
          return;
        }
        case 'SkipPhase': for (const q of players('You')) { // « skips their next combat phase » ; Duration EndOfTurn : chaque occurrence ce tour-ci (Fatespinner)
          const k = p.Step === 'Draw' ? 'draw' : p.Phase === 'BeginCombat' ? 'bcombat' : 'main'; const P = s.players[q]; P.skip = P.skip || {};
          P.skip[k] = p.Duration === 'EndOfTurn' ? { turn: s.turn.n } : { n: ((P.skip[k] || {}).n || 0) + 1 };
          L(s, q, `${pn(s, q)} passe ${p.Duration === 'EndOfTurn' ? 'ce tour-ci' : 'sa prochaine'} ${k === 'draw' ? 'étape de pioche' : k === 'main' ? 'phase principale' : 'phase de combat'} (§0).`, [me.key]);
        } break;
        case 'Protection': case 'ProtectionAll': { // protection contre une couleur (jusqu'à la fin du tour, ou permanente)
          const list = (api === 'ProtectionAll' ? all(p.ValidCards) : cards('Self')).filter(onBf); if (!list.length) break;
          if (p.Gains === 'Choice') {
            addPick(s, players('You')[0] || ctrl, `${St().cardName(s, me)} : protection contre quelle couleur ?`, ['White', 'Blue', 'Black', 'Red', 'Green'].concat(/colorless/.test(p.Choices) ? ['colorless'] : []),
              { op: 'fgPick', what: 'prot', ids: list.map((c) => c.id), perm: p.Duration === 'Permanent', it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key);
            return;
          }
          for (const c of list) giveProt(c, String(p.Gains).split(',').map((w) => PRO_W[w.trim().toLowerCase()]), p.Duration === 'Permanent');
          L(s, ctrl, `${list.map((_, j) => '§' + (j + 1)).join(', ')} : protection contre ${p.Gains} (§0).`, [me.key].concat(list.map((c) => c.key)));
          break;
        }
        case 'Unattach': for (const c of cards('Self')) if (c.attachedTo) { c.attachedTo = null; L(s, ctrl, `§1 n'est plus attaché(e) (§0).`, [me.key, c.key]); } break;
        case 'ExchangeLifeVariant': { const c = cardOf(me.id); const q = players('You')[0]; if (!c || !onBf(c) || !q) break; // Arbre de la rédemption / de la perdition
          const life = s.players[q].life, tg = pt(s, c).t; s.players[q].life = tg; c.setT = life;
          L(s, q, `${pn(s, q)} échange ses points de vie (${life}) avec l'endurance de §0 (${tg}).`, [c.key], 'life'); break; }
        case 'PreventDamage': { const n = amt('Amount'); // bouclier « prevent the next N damage … this turn » (dealDamage, remis à 0 au nettoyage)
          for (const o of objs('Targeted')) { const x = o.pid ? s.players[o.pid] : o.card; if (!x) continue; x.prevShield = (x.prevShield || 0) + n;
            L(s, ctrl, `Les ${n} prochaines blessures infligées à ${o.pid ? pn(s, o.pid) : '§1'} ce tour-ci seront prévenues (§0).`, o.pid ? [me.key] : [me.key, o.card.key]); }
          break; }
        case 'VillainousChoice': { // choix crapuleux : un adversaire choisit l'option
          const q = players('Opponent')[0]; if (!q) break; const ch = String(p.Choices).split(',').map((x) => x.trim()); const lab = (r) => String((fgNode(sc, r) || {}).SpellDescription || r).replace(/CARDNAME/g, St().cardName(s, me));
          addPick(s, q, `${St().cardName(s, me)} : choix crapuleux — choisis`, ch, { op: 'fgChoice', it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key, 0, ch.map(lab));
          return;
        }
        case 'Cloak': { // voiler : manifester avec la protection (ward) {2}
          if (p.Choices) { const cands = s.players[ctrl].zones.hand.map((id) => s.cards[id]).filter((c) => c && fgValid(s, me, p.Choices, { card: c })); if (!cands.length) break;
            addMulti(s, ctrl, `${St().cardName(s, me)} : voiler une carte de ta main`, cands.map((c, j) => ({ v: c.id, key: c.key, label: St().cardName(s, c), sel: !j })),
              { op: 'fgCloak', it, srcId: me.id, mem: !!p.RememberCloaked, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key);
            return; }
          for (const id of s.players[ctrl].zones.library.slice(0, p.Amount ? amt('Amount') : 1)) { cloak(s, ctrl, id, me); if (p.RememberCloaked) me.fgMem = (me.fgMem || []).concat(id); }
          break;
        }
        case 'RearrangeTopOfLibrary': for (const q of players('You')) { // remettre dans l'ordre choisi ; MayShuffle : « you may shuffle instead »
          const top = s.players[q].zones.library.slice(0, amt('NumCards'));
          if (p.MayShuffle === 'True') addAsk(s, q, `${St().cardName(s, me)} : mélanger ta bibliothèque au lieu de réordonner ces ${top.length} cartes ?`, { op: 'fgShufOrDig', top, it }, it.key);
          else if (top.length > 1) startDig(s, q, top, { dest: 'top', n: top.length }, it);
        } break;
        case 'NameCard': { const q = players('You')[0] || ctrl; // nommer une carte : parmi les cartes de la partie
          const names = [...new Set(Object.values(s.cards).filter((c) => c && c.key && !/^tok:/.test(c.key)).map((c) => info(s.db, c).name).filter(Boolean))].sort();
          addPick(s, q, `${St().cardName(s, me)} : nomme une carte`, names, { op: 'fgPick', what: 'name', it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key);
          return; }
        case 'PermanentCreature': break; // le sort de créature arrive normalement ; ManaRestriction vérifiée au lancement (castCheck)
        case 'EachDamage': { // chaque « damager » inflige ses blessures (Count$CardPower = sa force)
          const dm = (p.DefinedDamagers ? defd(p.DefinedDamagers).map((o) => o.card).filter(Boolean) : all(p.ValidCards || 'Creature')).filter(onBf);
          const tg = p.EachToItself === 'True' ? null : objs('Targeted');
          for (const d of dm) { const n = fgAmount(s, it, sc, p.NumDmg, Object.assign({}, ctx, { src: d })); if (n > 0) for (const o of tg || [{ card: d }]) dealDamage(s, d, d.ctrl, o.pid ? { pid: o.pid } : { id: o.card.id }, n); }
          break; }
        case 'ChooseDirection': addPick(s, players('You')[0] || ctrl, `${St().cardName(s, me)} : choisis une direction`, ['Left', 'Right'], { op: 'fgPick', what: 'dir', it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key, 0, ['Gauche', 'Droite']); return;
        case 'Detain': for (const c of cards('Self').filter(onBf)) { c.detained = { by: ctrl }; L(s, ctrl, `§1 est détenu(e) jusqu'au prochain tour de ${pn(s, ctrl)} (§0).`, [me.key, c.key]); } break;
        case 'SetState': if (p.Mode === 'TurnFaceUp') { // « turn a face-down permanent you control face up » (Zimone, Ugin's Mastery)
          const up = (c) => { c.faceDown = false; c.cloaked = false; c.manifested = false; L(s, ctrl, `§1 est retourné(e) face visible (§0).`, [me.key, c.key]); MT.Rules.onFaceUp(s, c, c.ctrl); };
          if (!p.Choices) { for (const c of cards('Self').filter(onBf).filter((c) => c.faceDown)) up(c); break; }
          const cands = bfCards(s).filter((c) => c.faceDown && fgValid(s, me, p.Choices, { card: c })); if (!cands.length) break;
          addMulti(s, ctrl, `${St().cardName(s, me)} : ${p.ChoiceTitle || 'choisis un permanent face cachée'}${p.Optional === 'True' ? ' (facultatif)' : ''}`, cands.map((c, j) => ({ v: c.id, key: c.key, label: 'Carte face cachée n°' + (j + 1), sel: p.Optional !== 'True' && !j })),
            { op: 'fgCard', n: 1, up: true, mand: p.Optional !== 'True', mem: false, it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key);
          return;
        }
        for (const c of cards('Self').filter(onBf).filter((c) => !fgStat(s, 'CantTransform', { card: c }))) { c.back = !c.back; L(s, ctrl, `§1 se transforme (§0).`, [me.key, c.key]); fire(s, 'F:Transformed', { card: c, pid: c.ctrl }); } break;
        case 'GenericChoice': {
          const ch = String(p.Choices).split(',').map((x) => x.trim()); const lab = (r) => String((fgNode(sc, r) || {}).SpellDescription || r).replace(/CARDNAME/g, St().cardName(s, me));
          // « Defined$ Opponent » : c'est l'adversaire qui choisit (Torment of Hailfire), pas le contrôleur
          addPick(s, /Opponent/i.test(String(p.Defined || '')) ? (opps[0] || ctrl) : (players('You')[0] || ctrl), `${St().cardName(s, me)} : choisis`, ch, { op: 'fgChoice', it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key, 0, ch.map(lab));
          return;
        }
        case 'CopySpellAbility': {
          const n = p.Amount ? amt('Amount') : 1;
          for (const o of (p.Defined ? defd(p.Defined) : defd('Targeted'))) { const src = o.sid && s.stack.find((y) => y.sid === o.sid); if (src) copySpell(s, ctrl, src, n); }
          break;
        }
        case 'Repeat': {
          if (p.RepeatOptional === 'True') { // « you may repeat this process any number of times » (Ad Nauseam)
            addAsk(s, ctrl, `${St().cardName(s, me)} : répéter le processus ?`, { op: 'fgRepeat', srcId: me.id, ref: p.RepeatSubAbility, sub: p.SubAbility || null, it }, me.key);
            break;
          }
          const n = p.RepeatCount ? amt('RepeatCount') : amt('MaxRepeat'); for (let j = 0; j < n; j++) { const cx = Object.assign({}, ctx, { ok: false, opt: false }); forgeRun(s, it, sc, p.RepeatSubAbility, cx); } break; }
        case 'AddPhase': {
          const n = p.NumPhases ? amt('NumPhases') : 1; const t = s.turn;
          for (let j = 0; j < n; j++) {
            if (p.AfterPhase === 'Main2') t.extraCombatMain = (t.extraCombatMain || 0) + 1;
            else {
              t.extraCombat = (t.extraCombat || 0) + 1; if (p.FollowedBy === 'Main2') t.extraMain = (t.extraMain || 0) + 1;
              // « At the beginning of that combat, … » (Moraug) : le déclencheur différé du script Forge
              if (p.ExtraPhaseDelayedTriggerExcute) { t.extraCombatDelayed = (t.extraCombatDelayed || []).concat([{ srcId: me.id, ctrl, ref: p.ExtraPhaseDelayedTriggerExcute }]); }
            }
          }
          L(s, ctrl, `${n > 1 ? n + ' phases' : 'Une phase'} de combat supplémentaire(s)${p.FollowedBy ? ', suivie(s) d’une phase principale,' : ''} ce tour-ci (§0).`, [me.key]);
          break;
        }
        case 'PeekAndReveal': {
          const q = players('You')[0] || ctrl; const top = s.players[q].zones.library.slice(0, p.PeekAmount ? amt('PeekAmount') : 1); if (!top.length) break;
          if (p.NoPeek !== 'True') { s.players[ctrl].peek = [...new Set((s.players[ctrl].peek || []).concat(top))]; L(s, ctrl, `${pn(s, ctrl)} regarde ${top.length} carte(s) du dessus de la bibliothèque de ${pn(s, q)} (§0).`, [me.key]); }
          if (p.RememberPeeked) me.fgMem = (me.fgMem || []).concat(top);
          const rv = p.NoReveal === 'True' ? [] : top.filter((id) => fgValid(s, me, p.RevealValid || 'Card', { card: s.cards[id] }));
          if (rv.length && p.RevealOptional === 'True') { addAsk(s, ctrl, `${St().cardName(s, me)} : révéler ${rv.map((id) => St().cardName(s, s.cards[id])).join(', ')} ?`, { op: 'fgPeekRev', rv, mem: !!p.RememberRevealed, it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key); return; }
          if (rv.length) { L(s, ctrl, `👁 ${pn(s, ctrl)} révèle ${rv.map((_, j) => '§' + j).join(', ')}.`, rv.map((id) => s.cards[id].key)); if (p.RememberRevealed) me.fgMem = (me.fgMem || []).concat(rv); }
          break;
        }
        case 'Radiation': for (const q of players('You')) { const n = amt('Num'); s.players[q].rad = (s.players[q].rad || 0) + n; L(s, q, `☢ ${pn(s, q)} reçoit ${n} marqueur(s) rad (§0).`, [me.key], 'life'); } break;
        case 'Manifest': for (const q of players('You')) { const n = p.Amount ? amt('Amount') : 1; for (let j = 0; j < n; j++) { const id = s.players[q].zones.library[0]; if (!id) break; manifest(s, q, id, me); if (p.RememberManifested) me.fgMem = (me.fgMem || []).concat(id); } } break;
        case 'ManifestDread': {
          const q = ctrl; const top = s.players[q].zones.library.slice(0, 2); if (!top.length) break;
          if (top.length === 1) { manifest(s, q, top[0], me); if (p.RememberManifested) me.fgMem = (me.fgMem || []).concat(top[0]); fire(s, 'F:ManifestDread', { pid: q, card: s.cards[top[0]], ids: [] }); break; }
          addPick(s, q, `${St().cardName(s, me)} : manifester l'effroi — quelle carte manifester ? (l'autre va au cimetière)`, top, { op: 'dread', top, mem: !!p.RememberManifested, it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key, 0, top.map((id) => St().cardName(s, s.cards[id])));
          return;
        }
        case 'Goad': for (const c of cards('Self').filter(onBf)) { c.goads = (c.goads || []).filter((g) => g.by !== ctrl).concat({ by: ctrl, n: s.turn ? s.turn.n : 0 }); L(s, ctrl, `§1 est provoqué(e) par ${pn(s, ctrl)} (§0).`, [me.key, c.key]); } break;
        case 'RemoveFromCombat': for (const c of cards('Self').filter(onBf)) if (s.combat) { delete s.combat.attackers[c.id]; delete s.combat.blockers[c.id]; for (const b in s.combat.blockers) if (s.combat.blockers[b] === c.id) delete s.combat.blockers[b]; L(s, ctrl, `§1 est retiré(e) du combat (§0).`, [me.key, c.key]); } break;
        case 'ExchangeControl': {
          const cs = [...(p.Defined ? defd(p.Defined) : []), ...(p.ValidTgts ? defd('Targeted') : [])].map((o) => o.card).filter(onBf);
          if (cs.length < 2) break; const [a, b] = cs; const ca = a.ctrl; a.ctrl = b.ctrl; b.ctrl = ca;
          L(s, ctrl, `§0 et §1 échangent de contrôleur.`, [a.key, b.key]); break;
        }
        case 'StoreSVar': { const c0 = cardOf(me.id) || me; c0.fgSv = Object.assign({}, c0.fgSv); if (p.Type === 'Number') c0.fgSv[p.SVar] = +p.Expression; else { sc.svar.__store = 'Count$' + p.Expression; c0.fgSv[p.SVar] = fgAmount(s, it, sc, '__store', ctx); } break; }
        case 'UnlockDoor': { const rooms = (p.Choices ? bfCards(s).filter((x) => fgValid(s, me, p.Choices, { card: x })) : cards('Targeted').filter(onBf)).filter((x) => x.doors);
          if (!rooms.length) break; const lock = p.Mode === 'LockOrUnlock';
          const opts = [], labels = []; for (const r of rooms.slice(0, p.Choices ? rooms.length : 1)) [0, 1].forEach((i) => { const fc = ((s.db[r.key] || {}).faces || [])[i] || {}; if (!r.doors[i]) { opts.push(r.id + '|u' + i); labels.push(`Déverrouiller « ${fc.name} »`); } else if (lock) { opts.push(r.id + '|l' + i); labels.push(`Verrouiller « ${fc.name} »`); } });
          if (!opts.length) break;
          if (opts.length === 1) { doorOp(s, ctrl, opts[0]); break; }
          addPick(s, ctrl, `${St().cardName(s, me)} : quelle porte ?`, opts, { op: 'fgPick', what: 'door', it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key, 0, labels);
          return; }
        case 'TwoPiles': { // Fact or Fiction, Liliana of the Veil, Sauron's Ransom
          const tp = players('Targeted')[0]; let pool;
          const top = /^Top_(\d+)_OfLibrary$/.exec(p.DefinedCards || '');
          if (top) pool = s.players[ctrl].zones.library.slice(0, +top[1]);
          else if (p.DefinedCards) pool = defd(p.DefinedCards).map((o) => o.card && o.card.id).filter(Boolean);
          else pool = bfCards(s).filter((c) => c.ctrl === (tp || ctrl) && fgValid(s, me, p.ValidCards || 'Card', { card: c })).map((c) => c.id);
          const chooser = p.Chooser === 'You' ? ctrl : p.Defined ? players('You')[0] : tp || ctrl;
          const seps = p.Separator === 'Opponent' ? opps : [ctrl];
          if (!pool.length || !seps.length) break;
          const st = { pool, chooser, sep: seps.length === 1 ? seps[0] : null, seps, chosen: p.ChosenPile || null, unchosen: p.UnchosenPile || null, faceDown: p.FaceDown === 'One', it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null, ctrl };
          pilesNext(s, st); return; }
        case 'Incubate': { const n = p.Amount ? amt('Amount') : 1; const times = p.Times ? amt('Times') : 1;
          for (let j = 0; j < times; j++) { const before = new Set(Object.keys(s.cards)); makeTokens(s, ctrl, INCUBATOR, 1, false);
            for (const id of Object.keys(s.cards)) if (!before.has(id) && s.cards[id].token && n > 0) addCtr(s, s.cards[id], '+1/+1', n); }
          L(s, ctrl, `${pn(s, ctrl)} incube ${n} (§0).`, [me.key]); break; }
        case 'AlterAttribute': { const at = p.Attributes; const on = p.Activate !== 'False';
          for (const c of cards(p.ValidTgts ? 'Targeted' : 'Self')) {
            if (at === 'Suspected' && onBf(c)) { c.suspected = on; if (on) c.permKw = Object.assign({}, c.permKw, { menace: true, cantBlock: true }); else if (c.permKw) { c.permKw = Object.assign({}, c.permKw); delete c.permKw.menace; delete c.permKw.cantBlock; } }
            else if (at === 'Solved') c.solved = on;
            else if (at === 'Prepared') c.prepared = on;
            else if (at === 'Plotted') { if (zoneOf(s, c.id) !== 'exile') continue; c.plotted = on ? s.turn.n : 0; }
            L(s, ctrl, `§0 : ${{ Suspected: on ? 'devient suspect(e)' : 'n’est plus suspect(e)', Solved: 'affaire résolue', Prepared: on ? 'devient prêt(e)' : 'n’est plus prêt(e)', Plotted: 'est préparé(e) (plot)' }[at]}.`, [c.key]); }
          break; }
        case 'DayTime': setDay(s, p.Value === 'Switch' ? (s.dayTime === 'Night' ? 'Day' : 'Night') : p.Value); break;
        case 'ChangeX': { const o = s.stack.find((x) => x.sid === it.ctxSid); if (o && o.x) { o.x *= 2; L(s, ctrl, `§0 double X : X = ${o.x}.`, [me.key]); } break; } // Unbound Flourishing
        case 'Airbend': { let k = 0; // « airbend » : exilé, son propriétaire peut le lancer pour {2} tant qu'il reste exilé
          for (const c of cards('Targeted').filter(onBf)) { if (isType(s.db, c, 'Land')) continue; const own = c.owner; St().moveCard(s, ctrl, c.id, { zone: 'exile' }, true); k++;
            if (s.cards[c.id] && zoneOf(s, c.id) === 'exile') s.cards[c.id].mayPlay = { pid: own, n: s.turn ? s.turn.n : 0, cost: '{2}' };
            L(s, ctrl, `🌬 §1 est maîtrisé(e) par l'air : exilé(e), son propriétaire peut le/la lancer pour {2} (§0).`, [me.key, c.key]); }
          if (k) fire(s, 'F:ElementalBend', { pid: ctrl }); break; }
        case 'ChangeCombatants': { const c = cards('Targeted').find((x) => onBf(x) && s.combat && s.combat.attackers[x.id]); if (!c) break; // Misleading Signpost
          const opts = [], labels = []; for (const q of living(s)) if (q !== c.ctrl) { opts.push(q); labels.push(pn(s, q)); for (const w of bfCards(s)) if (w.ctrl === q && isType(s.db, w, 'Planeswalker')) { opts.push(w.id); labels.push(St().cardName(s, w)); } }
          addPick(s, ctrl, `${St().cardName(s, me)} : qui ${St().cardName(s, c)} attaque-t-elle ?`, opts, { op: 'fgPick', what: 'reatk', id: c.id, it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key, 0, labels);
          return; }
        case 'ChangeTargets': for (const tt of tg.filter((x) => x.sid)) { const o = s.stack.find((x) => x.sid === tt.sid); if (!o) continue;
            if (p.DefinedMagnet === 'Self') { const nt = { id: me.id }; if ((o.targets || []).length === 1 && targetLegal(s, o.text, nt)) { o.targets = [nt]; L(s, ctrl, `🎯 La cible de §1 devient §0.`, [me.key, o.key]); } continue; }
            o.retarget = ctrl; o.needT = true; o.nT = o.nT || 1; L(s, ctrl, `🎯 ${pn(s, ctrl)} choisit de nouvelles cibles pour §0 (bouton « Choisir les cibles » sur la pile).`, [o.key], 'sys'); }
          break;
        case 'ControlSpell': for (const tt of tg.filter((x) => x.sid)) { const o = s.stack.find((x) => x.sid === tt.sid); if (!o) continue; o.ctrl = ctrl; if (s.cards[o.cardId]) s.cards[o.cardId].ctrl = ctrl; L(s, ctrl, `${pn(s, ctrl)} prend le contrôle de §0.`, [o.key]); } break;
        case 'DigMultiple': { const n = amt('DigNum'); const parts = String(p.ChangeValid || 'Card').split(',').map((x) => x.trim()); // Kaalia : une carte par filtre
          const dest = p.DestinationZone === 'Battlefield' ? 'battlefield' : 'hand'; const rest = p.DestinationZone2 === 'Graveyard' ? 'gy' : 'bottom'; let made = 0;
          for (const q of players('You')) { const top = s.players[q].zones.library.slice(0, n); if (!top.length) continue;
            const items = top.map((id) => ({ v: id, key: s.cards[id].key, label: St().cardName(s, s.cards[id]), sel: false }));
            addMulti(s, q, `${St().cardName(s, me)} : prends au plus une carte par catégorie (${parts.join(' / ')}) parmi les ${top.length} du dessus`, items, { op: 'fgDigMulti', top, parts, dest, rest, rnd: p.RestRandomOrder === 'True', reveal: p.Reveal === 'True', it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest2: null }, it.key); made++; }
          if (made) { if (p.SubAbility) s.choices[s.choices.length - 1].op.rest2 = p.SubAbility; return; }
          break; }
        case 'Vote': { const ord = living(s); const i0 = ord.indexOf(ctrl); const rk = (q) => (ord.indexOf(q) - i0 + ord.length) % ord.length;
          const voters = players('Player').slice().sort((a, b) => rk(a) - rk(b));
          const opts = p.Choices ? String(p.Choices).split(',').map((x) => x.trim()) : bfCards(s).filter((c) => fgValid(s, me, p.VoteCard, { card: c })).map((c) => c.id);
          if (!opts.length || !voters.length) break;
          const labels = p.Choices ? opts.map((x) => String((fgNode(sc, x) || {}).SpellDescription || x).replace(/CARDNAME/g, '~')) : opts.map((id) => St().cardName(s, s.cards[id]));
          voteNext(s, { voters, i: 0, votes: [], opts, labels, cards: !p.Choices, sub: p.VoteSubAbility || null, tied: p.VoteTiedAbility || null, it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null, msg: p.VoteMessage || '', num: p.StoreVoteNum === 'True' });
          return; }
        case 'DamageResolve': break; // les blessures sont infligées tout de suite (pas de carte de blessures différées)
        case 'RingTemptsYou': { const q = ctrl; const P = s.players[q]; P.ring = Math.min(4, (P.ring || 0) + 1); P.ringN = (P.ringN || 0) + 1;
          L(s, q, `💍 L'Anneau tente ${pn(s, q)} (niveau ${P.ring}).`, [me.key]);
          const cre = bfCards(s).filter((x) => x.ctrl === q && isCreature(s.db, x));
          if (cre.length < 2) { ringBear(s, q, cre[0] ? cre[0].id : null); break; }
          addPick(s, q, "L'Anneau te tente : choisis ton porteur de l'Anneau", cre.map((x) => x.id), { op: 'fgPick', what: 'ring', it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key, 0, cre.map((x) => St().cardName(s, x)));
          return; }
        case 'Blight': { const n = p.Num ? amt('Num') : 1; const qs = players('You'); let last = null; // « blight N » : N marqueurs -1/-1 sur une créature qu'on contrôle
          for (const q of qs) { const cre = bfCards(s).filter((x) => x.ctrl === q && isCreature(s.db, x)); if (!cre.length) continue;
            if (cre.length === 1) { const got = addCtr(s, cre[0], '-1/-1', n); L(s, q, `${pn(s, q)} : ${got} marqueur(s) -1/-1 sur §1 (§0).`, [me.key, cre[0].key]); continue; }
            last = addPick(s, q, `${St().cardName(s, me)} : mets ${n} marqueur(s) -1/-1 sur une de tes créatures`, cre.map((x) => x.id), { op: 'fgPick', what: 'blight', n, it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: null }, it.key, 0, cre.map((x) => St().cardName(s, x))) || true; }
          if (last && p.SubAbility) { const ch = s.choices[s.choices.length - 1]; ch.op.rest = p.SubAbility; return; }
          if (last) return; break; }
        case 'AddOrRemoveCounter': { const n = p.CounterNum ? amt('CounterNum') : 1;
          const c = cards('Targeted').find((x) => x && s.cards[x.id]); if (!c) break;
          const ks = p.CounterType ? [FG_CTR[p.CounterType] || String(p.CounterType).toLowerCase()] : Object.keys(c.counters || {}).filter((k) => c.counters[k] > 0); if (!ks.length) break;
          const opts = []; for (const k of ks) { opts.push('+' + k); if (((c.counters || {})[k] || 0) > 0 && !ctrLocked(s, c, k)) opts.push('-' + k); }
          addPick(s, ctrl, `${St().cardName(s, me)} : ajouter ou retirer ${n} marqueur(s) sur ${St().cardName(s, c)}`, opts, { op: 'fgPick', what: 'aorc', id: c.id, n, it, srcId: me.id, lki: ctx.lki, ti: ctx.ti, rest: p.SubAbility || null }, it.key, 0, opts.map((x) => (x[0] === '+' ? 'Ajouter ' : 'Retirer ') + n + ' ' + x.slice(1)));
          return; }
        case 'MustBlock': { const att = defd(p.DefinedAttacker || 'Self').map((o) => o.card).find(Boolean) || cardOf(me.id); if (!att) break;
          for (const c of cards('Targeted').filter(onBf)) { c.mustBlock = { att: att.id, turn: s.turn ? s.turn.n : 0 }; L(s, ctrl, `§1 doit bloquer §2 ce combat si possible (§0).`, [me.key, c.key, att.key]); } break; }
        case 'GainControlVariant': { const dirC = cardOf(me.id) || me; // Homeward Path (propriétaire), Aminatou (joueur suivant dans le sens choisi)
          for (const c of all(p.AllValid)) { let to = null;
            if (p.ChangeController === 'CardOwner') to = c.owner;
            else if (p.ChangeController === 'NextPlayerInChosenDirection' && dirC.chosenDirection) { const ord = living(s); const i = ord.indexOf(c.ctrl); if (i >= 0) to = ord[(i + (dirC.chosenDirection === 'Left' ? 1 : ord.length - 1)) % ord.length]; }
            if (!to || to === c.ctrl || !s.players[to]) continue; c.ctrl = to; L(s, to, `${pn(s, to)} prend le contrôle de §1 (§0).`, [me.key, c.key]); }
          break; }
        case 'ManaReflected': { if (p.ReflectProperty !== 'Produced') break; const col = (it.produced || [])[0]; if (!col) break; // Mana Flare, Vorinclex
          for (const q of players('You')) applyEffects(s, Object.assign({}, it, { targets: [], ctrl: q }), 'Add {' + col + '}.', me);
          break; }
        case 'Explore': for (const c of cards('Self').filter(onBf)) explore(s, c.ctrl, c); break;
        case 'Connive': for (const c of cards('Self').filter(onBf)) connive(s, c.ctrl, c, p.ConniveNum ? amt('ConniveNum') : 1); break;
        case 'Discover': revealUntil(s, players('You')[0] || ctrl, amt('Num'), me.key, 'discover'); break;
        case 'RevealHand': for (const q of players('You')) { const h = s.players[q].zones.hand; L(s, q, `👁 ${pn(s, q)} révèle sa main (§0) : ${h.map((_, j) => '§' + (j + 1)).join(', ') || 'vide'}.`, [me.key].concat(h.map((id) => s.cards[id].key))); } break;
        case 'TapOrUntap': for (const c of cards('Self').filter(onBf)) addAsk(s, ctrl, `${St().cardName(s, me)} : engager ${St().cardName(s, c)} ? (Non → le dégager)`, { op: 'fgTapUntap', id: c.id }, c.key); break;
        case 'BecomeMonarch': setMonarch(s, players('You')[0]); break;
        case 'TakeInitiative': takeInitiative(s, players('You')[0]); break;
        case 'Venture': venture(s, players('You')[0]); break;
        case 'Proliferate': startProliferate(s, ctrl, it.key); break;
        case 'Poison': for (const q of players('You')) { const n = fgPcN(s, q, 'POISON', amt('Num')); s.players[q].poison = (s.players[q].poison || 0) + n; pctr(s, q, n); L(s, q, `${pn(s, q)} reçoit ${n} marqueur(s) poison (§0).`, [me.key], 'life'); } break;
        case 'Scry': case 'Surveil': case 'Investigate': {
          const n = api === 'Scry' ? amt('ScryNum') : amt(api === 'Surveil' ? 'Amount' : 'Num');
          applyEffects(s, Object.assign({}, it, { targets: [] }), api === 'Investigate' ? Array(Math.max(1, n)).fill('Investigate.').join(' ') : `${api} ${n}.`, me);
          break;
        }
        case 'Mana': {
          const n = p.Amount ? amt('Amount') : 1;
          const cmb = String(p.Produced).match(/^Combo ([WUBRG](?: [WUBRG])+)$/); // « Add {R} or {G} »
          const txt = cmb ? Array(n).fill('Add ' + cmb[1].split(' ').map((x) => '{' + x + '}').join(' or ') + '.').join(' ') : /Any/.test(p.Produced) ? Array(n).fill('Add one mana of any color.').join(' ') : 'Add ' + Array(n).fill(String(p.Produced).split(' ').map((x) => '{' + x + '}').join('')).join('') + '.';
          applyEffects(s, Object.assign({}, it, { targets: [] }), txt, me);
          break;
        }
        case 'Fight': {
          const fs2 = [...(p.Defined ? defd(p.Defined) : []), ...(p.ValidTgts ? defd('Targeted') : [])].map((o) => o.card).filter((c) => onBf(c) && isCreature(s.db, c));
          if (fs2.length < 2 && !p.Defined && onBf(cardOf(me.id)) && fs2[0] && fs2[0].id !== me.id) fs2.unshift(cardOf(me.id));
          if (fs2.length < 2) break;
          const [a, b] = fs2; const pa = pt(s, a).p, pb = pt(s, b).p;
          dealDamage(s, a, a.ctrl, { id: b.id }, pa); dealDamage(s, b, b.ctrl, { id: a.id }, pb);
          L(s, ctrl, `§0 et §1 se battent (${pa} / ${pb}).`, [a.key, b.key]);
          break;
        }
        case 'Regenerate': for (const c of cards('Self').filter(onBf)) { c.regen = (c.regen || 0) + 1; L(s, ctrl, `§0 a un bouclier de régénération ce tour-ci.`, [c.key]); } break;
        case 'Fog': s.fog = s.turn.n; L(s, ctrl, `🛡 Les blessures de combat de ce tour seront prévenues (§0).`, [me.key]); break;
        case 'Phases': for (const c of cards('Self').filter(onBf)) { c.phased = true; if (s.combat) { delete s.combat.attackers[c.id]; delete s.combat.blockers[c.id]; } L(s, ctrl, `§1 est hors phase (§0).`, [me.key, c.key]); } break;
        case 'MultiplyCounter': {
          const k = FG_CTR[p.CounterType] || String(p.CounterType || 'P1P1').toLowerCase(); const mult = p.Multiplier ? amt('Multiplier') : 2;
          for (const c of cards('Self').filter(onBf)) { const cur = (c.counters || {})[k] || 0; if (cur) { addCtr(s, c, k, cur * (mult - 1)); L(s, ctrl, `Marqueurs ${k} de §1 multipliés par ${mult} (§0).`, [me.key, c.key]); } }
          break;
        }
        case 'Amass': { // « Amass Orcs N » : armée existante, sinon jeton 0/0 Armée ; N marqueurs +1/+1
          const ty = p.Type || 'Zombies'; const sing = ty.replace(/s$/, ''); const n = amt('Num');
          let army = bfCards(s).find((c) => c.ctrl === ctrl && /\bArmy\b/.test(info(s.db, c).type));
          if (!army) { makeTokens(s, ctrl, { key: 'tok:army:' + sing, name: sing + ' Army', nameFr: 'Armée ' + sing, colors: 'B', type: 'Token Creature — ' + sing + ' Army', typeFr: 'Jeton créature — ' + sing + ' Armée', text: '', power: '0', toughness: '0', img: null }, 1); army = bfCards(s).find((c) => c.ctrl === ctrl && /\bArmy\b/.test(info(s.db, c).type)); }
          if (army) { addCtr(s, army, '+1/+1', n); L(s, ctrl, `${pn(s, ctrl)} amasse ${n} (§1).`, [me.key, army.key]); }
          break;
        }

      }
    }
  }

  function applyEffects(s, it, text, src) {
    const ctrl = it.ctrl;
    const opps = living(s).filter((q) => q !== ctrl);
    let ti = 0;
    const nextT = () => it.targets[ti++];
    let lastC = null, lastPow = null; // dernière cible (« its controller », « its power »)
    let lastEx = null; // cartes exilées par la phrase précédente (« you may play those cards »)
    let lastTok = null; // jetons créés par la phrase précédente (« That token gains haste »)
    let warpOwner = null, lastRev = null, lastLook = it.look || null; // Chaos Warp : propriétaire du permanent mélangé, carte révélée
    let stop = false; // coût non payé (« pay {3} ») : on arrête
    let lifeLost = 0; // « You gain life equal to the life lost this way »
    const tCard = () => { const t = nextT(); const c = t && t.id && zoneOf(s, t.id) === 'battlefield' ? s.cards[t.id] : null; if (c) { lastC = c; lastPow = pt(s, c).p; } return c; };
    const itCard = () => lastC || (it.ctxId && zoneOf(s, it.ctxId) === 'battlefield' ? s.cards[it.ctxId] : null);
    // Carte désignée par « it / that creature » : cible déjà choisie si « la dernière cible » n'est pas posée
    const refCard = () => itCard() || ((it.targets || []).find((x) => x.id) ? s.cards[(it.targets || []).find((x) => x.id).id] : null) || null;
    if (it.dry && it.lastRoll == null) it.lastRoll = 1;
    const tPlayer = () => { const t = nextT(); return t && t.pid && s.players[t.pid] ? t.pid : null; };
    const manual = [];
    const sentences = String(text || '').split(/(?<=\.)\s+|\n/).map((x) => x.trim()).filter(Boolean);
    const creaturesOf = (pid) => bfCards(s).filter((c) => isCreature(s.db, c) && (!pid || c.ctrl === pid));
    const self = () => (src && zoneOf(s, src.id) === 'battlefield' ? src : null);
    const reason = `effet de ${St().cardName(s, src || { key: it.key })}`;
    // Expressive Iteration : une carte en main, une au-dessous, une en exil
    if (!it.dry && /^look at the top three cards of your library\. put one of them into your hand, put one of them on the bottom of your library, and exile one of them/i.test(String(text || ''))) {
      const lib = s.players[ctrl].zones.library.slice(0, 3);
      if (!lib.length) return;
      addPick(s, ctrl, `Regarde les 3 cartes du dessus de ta bibliothèque : laquelle prends-tu en main ?`, lib.slice(),
        { op: 'eiHand', ids: lib.slice() }, src ? src.key : null, 0, lib.map((id) => St().cardName(s, s.cards[id])));
      return;
    }
    // « if you cast it, search your library for … » (Tiamat) : recherche avec filtre
    { const sc2 = String(text || '').match(/^if you cast it, (search your library for [\s\S]+)$/i);
      if (sc2) { if (it.dry) return; startSearch(s, ctrl, sc2[1], it); return; } }
    // « look at the top N cards … reveal any number of <type> cards … put them into your hand » (Karumonix)
    { const km = String(text || '').match(/^look at the top (\d+|one|two|three|four|five) cards? of your library\. you may reveal any number of ([A-Z][a-z]+) cards? from among them/i);
      if (km) {
        if (it.dry) return;
        const n = N(km[1], it); const top = s.players[ctrl].zones.library.slice(0, n);
        const pat = new RegExp('\\b' + km[2] + '\\b', 'i');
        const cands = top.filter((id) => s.cards[id] && pat.test(String(info(s.db, s.cards[id]).type || '')));
        if (!cands.length) { L(s, ctrl, `Aucune carte « ${km[2]} » parmi les ${n} du dessus.`, [], 'sys'); return; }
        addMulti(s, ctrl, `Parmi les ${n} cartes du dessus, choisis les cartes « ${km[2]} » à mettre en main (le reste ira au-dessous).`,
          cands.map((id) => ({ v: id, key: s.cards[id].key, label: St().cardName(s, s.cards[id]), sel: false })), { op: 'revealDig', top }, src ? src.key : null);
        return;
      } }
    // Blight facultatif : « you may blight N. If you do, create a Treasure token » (Scuzzback Scrounger)
    { const bm = String(text || '').match(/^you may blight (\d+)\.[\s\S]*?create (?:a|an|two|three) ([A-Za-z]+) tokens?/i);
      if (bm) {
        if (it.dry) return;
        addAsk(s, ctrl, `Blight ${bm[1]} (mettre ${bm[1]} marqueur(s) -1/-1 sur une de tes créatures) pour créer un jeton ${(NAMED_TOKENS[bm[2].toLowerCase()] && (NAMED_TOKENS[bm[2].toLowerCase()].nameFr || NAMED_TOKENS[bm[2].toLowerCase()].name)) || bm[2]} ?`, { op: 'blightAsk', n: +bm[1], tok: bm[2].toLowerCase() }, src ? src.key : null);
        return;
      } }
    // « … deals N damage divided as you choose among any number of target creatures and/or planeswalkers » (Fury)
    { const md = String(text || '').trim().match(/^(?:it|CARDNAME) deals (\d+|X) damage divided as you choose among any number of target creatures and\/or planeswalkers\.?$/i);
      if (md) {
        if (it.dry) return;
        const total = N(md[1], it);
        const cands = bfCards(s).filter((c) => isCreature(s.db, c) || isType(s.db, c, 'Planeswalker'));
        if (!cands.length || total <= 0) return;
        addMulti(s, ctrl, `Répartis ${total} blessures : choisis les cibles (le partage est demandé ensuite).`,
          cands.map((c) => ({ v: c.id, key: c.key, label: St().cardName(s, c), sel: false })), { op: 'divide', total, srcId: src ? src.id : null }, src ? src.key : null);
        return;
      } }
    // Captain America — « Throw » : dégâts = valeur de mana de l'équipement détaché, répartis sur 1 à 3 cibles
    if (/deals damage equal to that Equipment['’]s mana value divided as you choose among one, two, or three targets/i.test(String(text || ''))) {
      if (it.dry) return;
      const total = it.x || 0;
      const items = bfCards(s).filter((c) => isCreature(s.db, c) || isType(s.db, c, 'Planeswalker'))
        .map((c) => ({ v: c.id, key: c.key, label: St().cardName(s, c), sel: false }))
        .concat(living(s).map((q) => ({ v: 'p:' + q, label: pn(s, q), sel: false })));
      if (total <= 0 || !items.length) return;
      addMulti(s, ctrl, `Répartis ${total} blessures sur une à trois cibles (le partage est demandé ensuite).`, items, { op: 'divideAny', total, srcId: src ? src.id : null }, src ? src.key : null);
      return;
    }
    // Planetary Annihilation : chaque joueur garde six terrains, sacrifie les autres, puis 6 blessures à chaque créature
    if (/^each player chooses six lands they control,? then sacrifices the rest/i.test(String(text || '').replace(/\s*·\s*/g, ' then ').trim())) {
      for (const q of s.order) {
        if (it.dry) return; const lands = bfCards(s).filter((c) => c.ctrl === q && isType(s.db, c, 'Land'));
        if (lands.length <= 6) continue;
        addMulti(s, q, `Choisis six terrains à garder : les autres seront sacrifiés.`,
          lands.map((c) => ({ v: c.id, key: c.key, label: St().cardName(s, c), sel: false })), { op: 'annihilate', n: 6 }, src ? src.key : null);
      }
      for (const cc of bfCards(s).filter((c) => isCreature(s.db, c))) dealDamage(s, src, ctrl, { id: cc.id }, 6);
      L(s, ctrl, `${St().cardName(s, src || { key: it.key })} : 6 blessures à chaque créature.`, src ? [src.key] : []);
      return;
    }
    // Slaughter the Strong : chaque joueur garde des créatures pour une force totale ≤ 4, puis sacrifie les autres
    if (/^each player chooses any number of creatures they control with total power 4 or less, then sacrifices all other creatures they control\.?$/i.test(String(text || '').trim())) {
      for (const q of s.order) {
        if (it.dry) return; const cre = bfCards(s).filter((c) => c.ctrl === q && isCreature(s.db, c));
        if (!cre.length) continue;
        addMulti(s, q, `Force totale ≤ 4 : garde les créatures de ton choix, les autres seront sacrifiées.`,
          cre.map((c) => ({ v: c.id, key: c.key, label: St().cardName(s, c), sel: false })), { op: 'slaughter' }, ctrl && (src ? src.key : null));
      }
      return;
    }
    // Patriarch's Bidding : chaque joueur choisit un type de créature, puis récupère ses cartes de ce type
    if (/^each player chooses a creature type\./i.test(String(text || '').trim()) && /of a type chosen this way from their graveyard/i.test(String(text || ''))) {
      for (const q of s.order) {
        const gy = s.players[q].zones.graveyard.filter((id) => s.cards[id] && isCreature(s.db, s.cards[id]));
        const types = [...new Set(gy.flatMap((id) => String(info(s.db, s.cards[id]).type || '').split(/\s+—\s+/)[1] ? String(info(s.db, s.cards[id]).type).split(/\s+—\s+/)[1].split(/\s+/).filter((x) => /^[A-Z]/.test(x)) : []))];
        if (!types.length) continue;
        addPick(s, q, `Choisis un type de créature : tes cartes de créature de ce type dans ton cimetière reviendront sur le champ de bataille.`, types, { op: 'bidding' }, src ? src.key : null, 0, types);
      }
      return;
    }
    // Tergrid : « … , you may put that card from a graveyard onto the battlefield under your control » — la carte du déclencheur
    if (/^you may put that card from a graveyard onto the battlefield under your control\.?\s*$/i.test(String(text || '').trim())) {
      if (it.dry) return;
      const cc = it.ctxId ? s.cards[it.ctxId] : null;
      if (cc && zoneOf(s, cc.id) === 'graveyard') { addAsk(s, ctrl, `Mettre ${St().cardName(s, cc)} sur le champ de bataille sous ton contrôle (${St().cardName(s, src || { key: it.key })}) ?`, { op: 'tergrid', id: cc.id }, cc.key); return; }
    }

    // « Ce joueur peut payer {2}. S'il ne le fait pas, … » / « … à moins que ce joueur ne paie {1} »
    const full = String(text || '').trim().replace(/\.$/, '')
      .replace(/\{X\}, where X is CARDNAME's power$/i, () => `{${src && s.cards[src.id] ? Math.max(0, pt(s, s.cards[src.id]).p) : 0}}`); // Sentinelle d'Esper
    let pm = full.match(/^(that player|target opponent|target player|each opponent|its controller) may pay ((?:\{[^}]+\})+)\.\s*If (?:they|that player|the player|he or she|its controller) (?:don't|doesn't|do not|does not), (.+)$/i);
    let um = !pm && full.match(/^(?:you may )?(.+?),? unless (that player|its controller|they|target opponent|target player|any player|an opponent) pays? ((?:\{[^}]+\})+)$/i);
    if (pm || um) {
      if (it.dry) return;
      const who = (pm ? pm[1] : um[2]).toLowerCase();
      const cost = pm ? pm[2] : um[3];
      const eff = pm ? pm[3] : um[1];
      let payers = [];
      if (who === 'that player' || who === 'they') payers = [it.ctxPid || s.turn.pid];
      else if (who === 'each opponent' || who === 'any player' || who === 'an opponent') payers = opps.slice(0, who === 'each opponent' ? 99 : 1);
      else if (who === 'its controller') { const t = it.targets.find((x) => x.sid || x.id); const o = t && (t.sid ? s.stack.find((y) => y.sid === t.sid) : s.cards[t.id]); payers = [o ? o.ctrl : null].filter(Boolean); }
      else { const t = it.targets.find((x) => x.pid); payers = [t ? t.pid : opps[0]].filter(Boolean); }
      if (!payers.length) { applyEffects(s, Object.assign({}, it, { text: eff }), eff, src); return; }
      for (const payer of payers) {
        const can = planPay(s, payer, cost, 0, 0).ok;
        const sub = { ctrl, targets: it.targets, x: it.x, key: it.key, ctxPid: payer };
        if (!can) { L(s, payer, `${pn(s, payer)} ne peut pas payer ${cost} (${reason}).`, [], 'sys'); applyEffects(s, sub, eff, src); continue; }
        addAsk(s, payer, `Payer ${cost} pour empêcher l’effet de ${St().cardName(s, src || { key: it.key })} (« ${eff.replace(/CARDNAME/g, '~')} ») ?`, { op: 'payOrDo', cost, payer, sub, eff, srcId: src ? src.id : null }, it.key);
      }
      return;
    }

    // « [If you have the city's blessing,] reveal the top card of your library and put it into your hand.
    //   Each opponent loses X life and you gain X life, where X is that card's mana value. » (Prophète du crépuscule…)
    const tp = full.match(/^(if you have the city's blessing, )?reveal the top card of your library and put it into your hand\.?\s*(?:(each opponent loses X life and you gain X life|you gain X life|each opponent loses X life), where X is that card's mana value)?$/i);
    if (tp) {
      if (it.dry) return;
      if (tp[1] && !s.players[ctrl].blessing) { L(s, ctrl, `Pas de bénédiction de la cité : ${reason} ne fait rien.`, [], 'sys'); return; }
      const p = s.players[ctrl]; const topId = p.zones.library[0]; const top = topId && s.cards[topId];
      if (!top) return;
      const mv = (s.db[top.key] || {}).cmc || 0;
      St().moveCard(s, ctrl, topId, { zone: 'hand' }, true);
      L(s, ctrl, `${pn(s, ctrl)} révèle §0 (valeur de mana ${mv}) et la met dans sa main.`, [top.key]);
      const ex = (tp[2] || '').toLowerCase();
      if (mv && /each opponent loses/.test(ex)) for (const q of opps) { loseLife(s, q, mv); }
      if (mv && /you gain/.test(ex)) gainLife(s, ctrl, mv);
      if (mv && ex) L(s, ctrl, `${/each opponent/.test(ex) ? 'Chaque adversaire perd ' + mv + ' PV' : ''}${/each opponent/.test(ex) && /you gain/.test(ex) ? ' et ' : ''}${/you gain/.test(ex) ? pn(s, ctrl) + ' gagne ' + mv + ' PV' : ''}.`, [], 'life');
      return;
    }
    // « Look at the top card of your library. If it's a creature card of the chosen type, you may reveal it and put it into your hand. » (Cor du héraut…)
    const lk = full.match(/^look at the top card of your library\.\s*if it's an? (.+?) card( of the chosen type)?, you may reveal it and put it into your hand$/i);
    if (lk) {
      if (it.dry) return;
      const p = s.players[ctrl]; const topId = p.zones.library[0]; const top = topId && s.cards[topId];
      if (!top) return;
      let f = lk[1];
      if (lk[2]) f = src && src.chosenType ? f + ' ' + src.chosenType : null;
      const what = (FILTER_FR(lk[1]) + (lk[2] ? ' ' + (src && src.chosenType ? src.chosenType : '(type non choisi)') : '')).trim();
      if (f && matchF(s, top, f)) {
        addAsk(s, ctrl, `Carte du dessus : ${St().cardName(s, top)} (${what}). La révéler et la mettre dans ta main ?`, { op: 'revealToHand', id: topId }, top.key);
      } else {
        p.peek = [topId];
        L(s, ctrl, `${pn(s, ctrl)} regarde la carte du dessus de sa bibliothèque : ce n’est pas une carte ${what}, elle reste dessus.`, [], 'sys');
      }
      return;
    }

    // « Choose a number between 0 and 10. Destroy all creatures with power … the chosen number » (Expulsion des intrus)
    {
      const nm = String(text || '').match(/^([\s\S]*?)choose a number between (\d+) and (\d+)\.\s*([\s\S]*)$/i);
      if (nm) {
        if (it.dry) { applyEffects(s, it, nm[4].replace(/the chosen number/gi, '1'), src); return; }
        if (nm[1].trim()) applyEffects(s, it, nm[1], src);
        const opts = []; for (let k = +nm[2]; k <= +nm[3] && opts.length < 31; k++) opts.push(String(k));
        addPick(s, ctrl, `${St().cardName(s, src || { key: it.key })} : choisis un nombre entre ${nm[2]} et ${nm[3]}`, opts,
          { op: 'number', sub: Object.assign({}, it), rest: nm[4], srcId: src ? src.id : null }, it.key, null, opts);
        return;
      }
    }
    // Sorts / capacités modaux : « Choose one — • … • … » → modes choisis au lancement (it.modeSel) ; sinon (texte venu d'ailleurs) à la résolution.
    {
      const ms = !it.mode && modeSpec(text);
      if (ms && it.modeSel) { applyEffects(s, Object.assign({}, it, { mode: true }), it.modeSel.map((k) => ms.bullets[k]).filter(Boolean).join('\n'), src); return; }
      if (ms) {
        const { bullets, mcost, esc, how } = ms;
        if (it.dry) { for (const b of bullets) applyEffects(s, it, b, src); return; }
        const n = bullets.length; let sets = ms.sets;
        const setCost = (x) => modeCost(ms, x);
        if (mcost.length || esc) { sets = sets.filter((x) => !setCost(x) || planPay(s, ctrl, setCost(x), 0, 0).ok); if (!sets.length) { L(s, ctrl, `Aucun mode payable pour §0.`, [it.key], 'warn'); return; } }
        const d = s.db[it.key] || (src && s.db[src.key]) || {};
        const frB = String(d.textFr || '').split('\n').map((l) => l.trim()).filter((l) => /^•/.test(l)).map((l) => l.replace(/^•\s*/, ''));
        const lab = (k) => (frB.length === n ? frB[k] : bullets[k].replace(/CARDNAME/g, '~'));
        const howFr = { one: 'un mode', two: 'deux modes', three: 'trois modes', 'one or both': 'un mode ou les deux', 'one or more': 'un ou plusieurs modes', 'any number': 'les modes voulus', 'up to one': 'au plus un mode', 'up to two': 'jusqu’à deux modes' }[how];
        addPick(s, ctrl, `${St().cardName(s, src || { key: it.key })} : choisis ${howFr}`, sets.map((x) => x.join(',')),
          { op: 'mode', sub: Object.assign({}, it, { mode: true }), bullets, srcId: src ? src.id : null, costs: sets.map(setCost) }, it.key, null, sets.map((x) => x.map(lab).join('  +  ') + (setCost(x) ? ' (' + setCost(x) + ')' : '')));
        return;
      }
    }

    const P = [
      [/^its controller gains NW life$/, (m) => { if (!lastC) return false; gainLife(s, lastC.ctrl, N(m[1], it)); }],
      // Décalage de réalité : « Its controller manifests the top card of their library. »
      [/^its controller manifests the top card of (?:their|his or her) library$/, () => {
        const q = lastC ? lastC.ctrl : (it.targets.find((x) => x.id) && s.cards[it.targets.find((x) => x.id).id] || {}).ctrl;
        if (!q || !s.players[q]) return false;
        const id = s.players[q].zones.library[0]; if (!id) return false;
        manifest(s, q, id, src);
      }],
      // « return CARDNAME from your graveyard to your hand » (Spit Flame)
      [/^return CARDNAME from your graveyard to your hand$/, () => {
        const c = (src && zoneOf(s, src.id) === 'graveyard' && src) || self() || itCard(); if (!c || zoneOf(s, c.id) !== 'graveyard') return false;
        St().moveCard(s, c.owner, c.id, { zone: 'hand' }, true); L(s, c.owner, `§0 revient dans la main.`, [c.key]);
      }],
      // « destroy all creatures that aren't enchanted » (Winds of Rath)
      [/^destroy all creatures that aren't enchanted$/, () => {
        let n = 0;
        for (const o of bfCards(s).slice()) if (isCreature(s.db, o) && !bfCards(s).some((e) => e.attachedTo === o.id && /\bAura\b/.test(info(s.db, e).type))) { destroy(s, o.id, ctrl); n++; }
        L(s, ctrl, `${n} créature(s) non enchantée(s) détruite(s).`, []);
      }],
      // Cimetière : « Return target Dragon creature card from your graveyard to your hand » (choix dans une fenêtre filtrée)
      [/^(?:return|put) (?!all )(up to (?:one|two|three|\d+) )?(?:another )?(?:target )?(?:a |an |one |two |three )?((?:[a-z-]+ )*?cards?(?: with [^,]+?)?|[a-z ]+? card or [a-z ]+? card) from (?:your|a) graveyard (?:to|onto) (your hand|the battlefield(?: tapped)?)(?: under your control)?$/, (m) => {
        startZonePick(s, ctrl, { what: m[2], n: m[1] ? N(m[1].replace(/^up to /, '').trim(), it) : 1, dest: /hand/.test(m[3]) ? 'hand' : /tapped/.test(m[3]) ? 'bft' : 'bf', optional: !!m[1] }, it);
      }],
      [/^return all ((?:[a-z-]+ )*?cards?(?: with [^,]+?)?) from your graveyard to (your hand|the battlefield)( tapped)?$/, (m) => {
        const spec = cardSpec(m[1]); const ids = s.players[ctrl].zones.graveyard.filter((id) => matchSearch(s, s.cards[id], spec));
        const keys = ids.map((id) => s.cards[id].key);
        for (const id of ids) { St().moveCard(s, ctrl, id, /hand/.test(m[2]) ? { zone: 'hand' } : { zone: 'battlefield', pid: ctrl }, true); if (m[3] && /battlefield/.test(m[2]) && s.cards[id]) s.cards[id].tapped = true; }
        L(s, ctrl, `${pn(s, ctrl)} renvoie ${ids.length} carte(s) de son cimetière ${/hand/.test(m[2]) ? 'dans sa main' : 'sur le champ de bataille'}${m[3] ? ' engagée(s)' : ''}${ids.length ? ' : ' + keys.map((_, k) => '§' + k).join(', ') : ''}.`, keys);
      }],
      // « Destroy all creatures with power 3 or greater », « … greater than or equal to the chosen number »
      [/^destroy all creatures with power (?:(greater than or equal to|less than or equal to|greater than|less than) )?(\d+)(?: or (greater|less))?$/, (m) => {
        const n = +m[2], op = m[1] || m[3] || 'equal';
        for (const c of creaturesOf()) { const p = pt(s, c).p; if (/greater than or equal|^greater$/.test(op) ? p >= n : /less than or equal|^less$/.test(op) ? p <= n : op === 'greater than' ? p > n : op === 'less than' ? p < n : p === n) destroy(s, c.id, ctrl); }
      }],
      [/^destroy all creatures with power greater than target creature's power$/, () => { const t = tCard(); if (!t) return false; const n = pt(s, t).p; for (const c of creaturesOf()) if (pt(s, c).p > n) destroy(s, c.id, ctrl); }],
      // « Exchange your life total with CARDNAME's toughness » (Arbre de la rédemption)
      [/^exchange your life total with CARDNAME's toughness$/, () => {
        const c = self(); if (!c) return false; const life = s.players[ctrl].life, t = pt(s, c).t;
        s.players[ctrl].life = t; c.setT = life - (pt(s, c).t - (c.setT != null ? c.setT : num(info(s.db, c).toughness)));
        L(s, ctrl, `${pn(s, ctrl)} échange ses points de vie (${life}) avec l'endurance de §0 (${t}) : ${pn(s, ctrl)} a ${t} PV, §0 a ${pt(s, c).t} d'endurance.`, [c.key]);
      }],
      // « … doesn't untap during its controller's next untap step » (Mur de glace, Gel…)
      [/^(it|that creature|target creature|CARDNAME|that permanent) doesn't untap during its controller's next untap step$/, (m) => {
        const c = m[1] === 'target creature' ? tCard() : m[1] === 'CARDNAME' ? self() : m[1] === 'that creature' ? (it.ctxOtherId && s.cards[it.ctxOtherId]) || itCard() : itCard();
        if (!c) return false; c.skipUntap = (c.skipUntap || 0) + 1;
        L(s, ctrl, `§0 ne se dégagera pas lors de la prochaine étape de dégagement de son contrôleur.`, [c.key]);
      }],
      // Copies : « create a token that's a copy of it / target creature, except it isn't legendary »
      [/^(?:you )?create (a|one|two|three|NW) tokens? that(?:'s| are) (?:a )?cop(?:y|ies) of (it|that creature|CARDNAME|target [a-z ]+?|equipped creature|enchanted creature)(?:, except (.+))?$/, (m) => {
        const who = m[m.length - 2], except = m[m.length - 1] || ''; // (NW contient lui-même un groupe)
        const host = () => { const e = src && s.cards[src.id]; return e && e.attachedTo && zoneOf(s, e.attachedTo) === 'battlefield' ? s.cards[e.attachedTo] : null; };
        const c = who === 'CARDNAME' ? (src && s.cards[src.id]) : /^target/.test(who) ? tCard() : /^(equipped|enchanted)/.test(who) ? host() : who === 'that creature' ? ((it.ctxOtherId && s.cards[it.ctxOtherId]) || itCard()) : itCard();
        if (!c) return false;
        lastTok = copyToken(s, ctrl, c, N(m[1], it), except);
      }],
      // Classes : « {cost}: Level N »
      [/^level (\d+)$/, (m) => {
        const c = self(); if (!c) return false; const n = +m[1];
        if ((c.level || 1) !== n - 1) { L(s, ctrl, `§0 doit d'abord être au niveau ${n - 1}.`, [c.key], 'warn'); return; }
        c.level = n; L(s, ctrl, `§0 passe au niveau ${n}.`, [c.key]);
        // « When this Class becomes level N, … » : capacité déclenchée sur la pile
        const full = clean((s.db[c.key] || {}).text || '', (s.db[c.key] || {}).name || '');
        const tm = full.match(new RegExp('^When this Class becomes level ' + n + ', (.+)$', 'im'));
        if (tm) { const nT = countTargets(tm[1]); pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl, text: tm[1], cond: 'niveau ' + n, needT: nT > 0, nT }); }
      }],
      // Marqueurs du joueur : expérience, énergie, rad
      [/^you get (NW|an?) experience counters?$/, (m) => { const p = s.players[ctrl]; p.pc = p.pc || {}; const n = fgPcN(s, ctrl, 'EXPERIENCE', /^an?$/.test(m[1]) ? 1 : N(m[1], it)); p.pc.xp = (p.pc.xp || 0) + n; pctr(s, ctrl, n); L(s, ctrl, `${pn(s, ctrl)} reçoit ${n} marqueur(s) expérience (total ${p.pc.xp}).`, [], 'sys'); }],
      [/^(?:you )?get ((?:\{E\})+)(?: \(.*\))?$/, (m) => { const p = s.players[ctrl]; p.pc = p.pc || {}; const n = fgPcN(s, ctrl, 'ENERGY', m[1].length / 3); p.pc.energy = (p.pc.energy || 0) + n; pctr(s, ctrl, n); L(s, ctrl, `${pn(s, ctrl)} reçoit ${n} énergie (total ${p.pc.energy}).`, [], 'sys'); }],
      [/^(you|each opponent|each player|target player|target opponent) gets? (NW|an?) rad counters?$/, (m) => {
        const who = m[1] === 'you' ? [ctrl] : m[1] === 'each opponent' ? opps : m[1] === 'each player' ? living(s) : [tPlayer()].filter(Boolean);
        if (!who.length) return false; const n = /^an?$/.test(m[2]) ? 1 : N(m[2], it);
        for (const q of who) { const p = s.players[q]; p.pc = p.pc || {}; const n2 = fgPcN(s, q, 'RAD', n); p.pc.rad = (p.pc.rad || 0) + n2; pctr(s, q, n2); L(s, q, `${pn(s, q)} reçoit ${n2} marqueur(s) rad (total ${p.pc.rad}).`, [], 'sys'); }
      }],
      // Distorsion chaotique : « The owner of target permanent shuffles it into their library, then reveals the top card of their library. If it's a permanent card, they put it onto the battlefield. »
      [/^the owner of target permanent shuffles it into their library$/, () => {
        const c = tCard(); if (!c) return false;
        const l = St().locate(s, c.id); if (l) s.players[l.pid].zones[l.zone].splice(l.i, 1);
        if (St().onLeave) St().onLeave(s, c);
        s.players[c.owner].zones.library.push(c.id); c.ctrl = c.owner; c.tapped = false; c.counters = {}; c.mods = []; c.attachedTo = null;
        St().shuffleLib(s, c.owner); warpOwner = c.owner;
        L(s, ctrl, `§0 est mélangé(e) dans la bibliothèque de ${pn(s, c.owner)}.`, [c.key]);
      }],
      [/^(?:they |that player |its owner )?reveals? the top card of (?:their|his or her|your) library$/, () => {
        const q = warpOwner || it.ctxPid || ctrl; const top = s.players[q].zones.library[0]; if (!top) return;
        lastRev = top; L(s, q, `${pn(s, q)} révèle §0.`, [s.cards[top].key]);
      }],
      [/^if it's a permanent card, (?:they|you) (?:may )?put it onto the battlefield$/, () => {
        if (!lastRev) return; const c = s.cards[lastRev]; const q = warpOwner || ctrl;
        if (isType(s.db, c, 'Instant') || isType(s.db, c, 'Sorcery')) { L(s, q, `§0 n'est pas un permanent : elle reste sur la bibliothèque.`, [c.key]); return; }
        St().moveCard(s, q, c.id, { zone: 'battlefield' }, true); L(s, q, `§0 arrive sur le champ de bataille.`, [c.key]);
      }],
      // Mana « pour chaque couleur » : produit par manaUnits quand on engage la carte
      [/^for each color among permanents you control, add one mana of that color$/, () => {
        const c = self(); if (!c) return; const u = manaUnits(s, c); if (u) addMana(s, ctrl, u);
      }],
      // « Return CARDNAME from your graveyard to the battlefield (tapped) » (Squelette réassemblé…)
      [/^return CARDNAME from your graveyard to the battlefield( tapped)?$/, (m) => {
        const c = src && s.cards[src.id]; if (!c || zoneOf(s, c.id) !== 'graveyard') return false;
        St().moveCard(s, ctrl, c.id, { zone: 'battlefield' }, true); if (m[1]) c.tapped = true;
        L(s, ctrl, `§0 revient du cimetière sur le champ de bataille${m[1] ? ' engagé(e)' : ''}.`, [c.key]);
      }],
      // Protection de Teferi
      [/^until your next turn, your life total can't change$/, () => { const p = s.players[ctrl]; p.lifeLock = { life: p.life }; L(s, ctrl, `Jusqu'à son prochain tour, les points de vie de ${pn(s, ctrl)} ne peuvent pas changer.`, [], 'sys'); }],
      [/^(?:until your next turn, )?you gain protection from everything$/, () => { s.players[ctrl].protAll = true; L(s, ctrl, `${pn(s, ctrl)} a la protection contre tout jusqu'à son prochain tour (ne peut pas être ciblé(e) ni blessé(e)).`, [], 'sys'); }],
      [/^all permanents you control phase out$/, () => {
        const list = bfCards(s).filter((c) => c.ctrl === ctrl);
        for (const c of list) { c.phased = true; if (s.combat) { delete s.combat.attackers[c.id]; delete s.combat.blockers[c.id]; } }
        L(s, ctrl, `${list.length} permanent(s) de ${pn(s, ctrl)} sont hors phase jusqu'à son prochain tour.`, [], 'sys');
      }],
      [/^adapt NW$/, (m) => { const c = self(); if (!c) return false; if (((c.counters || {})['+1/+1'] || 0) > 0) { L(s, ctrl, `§0 a déjà un marqueur +1/+1 : adaptation sans effet.`, [c.key]); return; } addCtr(s, c, '+1/+1', N(m[1], it)); L(s, ctrl, `§0 s'adapte (${N(m[1], it)} marqueur(s) +1/+1).`, [c.key]); }],
      // Amasser : armée existante, sinon jeton 0/0 Armée, puis N marqueurs +1/+1
      [/^amass ([A-Za-z]+) NW$/, (m) => {
        if (it.dry) return;
        const sing = m[1].charAt(0).toUpperCase() + m[1].slice(1).replace(/s$/, ''); const n = N(m[2], it);
        let army = bfCards(s).find((c) => c.ctrl === ctrl && /\bArmy\b/.test(info(s.db, c).type));
        if (!army) { makeTokens(s, ctrl, { key: 'tok:army:' + sing, name: sing + ' Army', nameFr: 'Armée ' + sing, colors: 'B', type: 'Token Creature — ' + sing + ' Army', typeFr: 'Jeton créature — ' + sing + ' Armée', text: '', power: '0', toughness: '0', img: null }, 1); army = bfCards(s).find((c) => c.ctrl === ctrl && /\bArmy\b/.test(info(s.db, c).type)); }
        if (army) { addCtr(s, army, '+1/+1', n); L(s, ctrl, `${pn(s, ctrl)} amasse ${n} (§0).`, [army.key]); }
      }],
      [/^(each opponent|target player|target opponent|that player|defending player) gets? NW poison counters?$/, (m) => {
        const who = m[1] === 'each opponent' ? opps : /^target/.test(m[1]) ? [tPlayer()] : [it.ctxPid];
        if (!who[0]) return false;
        for (const q of who) { const n = fgPcN(s, q, 'POISON', N(m[2], it)); s.players[q].poison = (s.players[q].poison || 0) + n; pctr(s, q, n); L(s, q, `${pn(s, q)} reçoit ${n} marqueur(s) poison.`, [], 'life'); }
      }],
      // Combat : « Target creature you control fights target creature you don't control »
      [/^(target creature you control|CARDNAME|it|that creature) fights (?:another |up to one )?(target creature(?: you don't control| an opponent controls)?|it|that creature)$/, (m) => {
        const a = m[1] === 'target creature you control' ? tCard() : m[1] === 'CARDNAME' ? self() : itCard();
        const b = /^target/.test(m[2]) ? tCard() : itCard();
        if (!a || !b || a.id === b.id) return false;
        const pa = pt(s, a).p, pb = pt(s, b).p;
        dealDamage(s, a, a.ctrl, { id: b.id }, pa); dealDamage(s, b, b.ctrl, { id: a.id }, pb);
        L(s, ctrl, `§0 et §1 se battent (${pa} / ${pb}).`, [a.key, b.key]);
      }],
      [/^(target (?:creature|permanent|nonland permanent|artifact)(?: you control| you don't control)?|CARDNAME) phases out$/, (m) => {
        const c = m[1] === 'CARDNAME' ? self() : tCard(); if (!c) return false;
        c.phased = true; if (s.combat) { delete s.combat.attackers[c.id]; delete s.combat.blockers[c.id]; }
        L(s, ctrl, `§0 est hors phase jusqu'au prochain tour de son contrôleur.`, [c.key]);
      }],
      [/^prevent all combat damage that would be dealt this turn$/, () => { s.fog = s.turn.n; L(s, ctrl, '🛡 Les blessures de combat de ce tour seront prévenues.', [], 'sys'); }],
      // Bouclier d'encre : prévention des blessures de combat dirigées vers un joueur
      [/^prevent all combat damage that would be dealt to (you|target player|that player) this turn$/, (m) => {
        const q = m[1] === 'you' ? ctrl : (m[1] === 'that player' ? (it.ctxPid || lastC && lastC.ctrl) : tPlayer());
        if (!q || !s.players[q]) return false;
        s.fogP = { n: s.turn.n, pid: q, make: null }; L(s, q, `🛡 Les blessures de combat dirigées vers ${pn(s, q)} seront prévenues ce tour-ci.`, [], 'sys');
      }],
      // Arachnogenèse : « … by non-Spider creatures »
      [/^prevent all combat damage that would be dealt this turn by non-([A-Za-z]+) creatures$/, (m) => {
        s.fogF = { n: s.turn.n, notType: m[1].replace(/^\w/, (x) => x.toUpperCase()) };
        L(s, ctrl, `🛡 Les blessures de combat des créatures qui ne sont pas des ${s.fogF.notType}s sont prévenues ce tour-ci.`, [], 'sys');
      }],
      // Bouclier d'encre : un jeton par blessure prévenue (créés au moment de la prévention)
      [/^for each 1 damage prevented this way, create NW (\d+)\/(\d+) ([a-z ]+?) creature tokens?(?: with (.+?))?$/, (m) => {
        const data = tokenData(N(m[1], it), m[2], m[3], m[4], m[5] && 'with ' + m[5]);
        if (s.fogP && s.fogP.n === s.turn.n) { s.fogP.make = { ctrl, data }; return; }
        const n = it.prevented || 0; if (!n) return;
        makeTokens(s, ctrl, data, n);
      }],
      // Glissa : « Remove up to three counters from target permanent »
      [/^remove up to NW counters? from (target permanent|target creature|target artifact|it|CARDNAME)$/, (m) => {
        const n = N(m[1], it);
        const c = /^target/.test(m[2]) ? tCard() : m[2] === 'CARDNAME' ? self() : itCard();
        if (!c) return false;
        const types = Object.keys(c.counters || {}).filter((k) => (c.counters[k] || 0) > 0);
        if (!types.length) { L(s, ctrl, `Aucun marqueur à retirer de §0.`, [c.key], 'sys'); return; }
        if (types.length === 1) { const k = types[0]; const d = Math.min(n, c.counters[k]); c.counters[k] -= d; if (!c.counters[k]) delete c.counters[k]; L(s, ctrl, `${d} marqueur(s) ${k} retiré(s) de §0.`, [c.key]); return; }
        addPick(s, ctrl, `Quel marqueur retirer de §0 ?`, types, { op: 'ctrRemove', id: c.id, n }, it.key, null, types.map((k) => k + ' (' + c.counters[k] + ')'));
      }],
      [/^double the number of ([+-]1\/[+-]1|[a-z]+) counters on (CARDNAME|target creature|it|each creature you control)$/, (m) => {
        const list = m[2] === 'CARDNAME' ? [self()] : m[2] === 'target creature' ? [tCard()] : m[2].startsWith('each') ? creaturesOf(ctrl) : [itCard()];
        if (!list[0]) return false;
        for (const c of list) { const cur = (c.counters || {})[m[1]] || 0; if (cur) addCtr(s, c, m[1], cur); }
      }],
      // Régénération : bouclier jusqu'à la fin du tour
      [/^regenerate (CARDNAME|target creature|it|that creature|each creature you control)$/, (m) => {
        const list = m[1] === 'CARDNAME' ? [self()] : m[1] === 'target creature' ? [tCard()] : m[1].startsWith('each') ? creaturesOf(ctrl) : [itCard()];
        if (!list[0]) return false;
        for (const c of list) { c.regen = (c.regen || 0) + 1; L(s, ctrl, `§0 a un bouclier de régénération ce tour-ci.`, [c.key]); }
      }],
      // « Create a Food token or a Treasure token » (Ravitailleur infatigable) : au choix
      [/^(?:you )?create (?:a|an) (food|treasure|clue|blood) token or (?:a|an) (food|treasure|clue|blood) token$/, (m) => {
        addAsk(s, ctrl, `${St().cardName(s, src || { key: it.key })} : créer un ${TOKFR[m[2]]} ? (Non → un ${TOKFR[m[1]]})`, { op: 'tokChoice', a: m[2], b: m[1] }, it.key);
      }],
      // Coursier escouflenfer : « put a commander you own from the command zone onto the battlefield. It gains haste. Return it to the command zone at the beginning of the next end step. »
      [/^put a commander you own from the command zone onto the battlefield$/, () => {
        const cz = s.players[ctrl].zones.command.filter((id) => s.cards[id] && s.cards[id].owner === ctrl && (s.cards[id].isCmd || isCreature(s.db, s.cards[id])));
        if (!cz.length) { L(s, ctrl, `${pn(s, ctrl)} n'a pas de commandant dans la zone de commandement.`, [], 'sys'); lastTok = []; return; }
        const id = cz[0]; St().moveCard(s, ctrl, id, { zone: 'battlefield' }, true);
        L(s, ctrl, `${pn(s, ctrl)} met son commandant §0 sur le champ de bataille depuis la zone de commandement.`, [s.cards[id].key]);
        lastTok = [id];
      }],
      [/^return (?:it|that creature|that card|them) to (the command zone|its owner's hand|the battlefield under its owner's control) at the beginning of the next end step$/, (m) => {
        if (!lastTok || !lastTok.length) return false;
        const to = /command/.test(m[1]) ? 'command' : /hand/.test(m[1]) ? 'hand' : 'battlefield';
        for (const id of lastTok) s.delayed = (s.delayed || []).concat({ end: true, id, from: to === 'battlefield' ? 'exile' : 'battlefield', to, key: it.key });
      }],
      [/^sacrifice (?:it|them|that token|those tokens|the tokens?) at the beginning of the next end step$/, () => {
        if (!lastTok || !lastTok.length) return false;
        for (const id of lastTok) s.delayed = (s.delayed || []).concat({ end: true, id, from: 'battlefield', to: 'graveyard', key: it.key });
      }],
      [/^remove (a|an|one|two|three|NW) ([a-z]+) counters? from CARDNAME$/, (m) => { const c = self(); if (!c) return false; c.counters[m[2]] = Math.max(0, (c.counters[m[2]] || 0) - N(m[1], it)); L(s, ctrl, `§0 perd ${N(m[1], it)} marqueur(s) ${m[2]} (reste ${c.counters[m[2]]}).`, [c.key]); }],
      [/^if there are no ([a-z]+) counters on (?:it|CARDNAME), sacrifice (?:it|CARDNAME)$/, (m) => { const c = self(); if (!c || zoneOf(s, c.id) !== 'battlefield' || (c.counters[m[1]] || 0) > 0) return; St().moveCard(s, ctrl, c.id, { zone: 'graveyard' }); L(s, ctrl, `§0 n'a plus de marqueur ${m[1]} : il est sacrifié.`, [c.key]); }],
      [/^do this only once each turn$/, () => {}], // compté quand c'est fait (onceDone)
      // Animate Dead / Necromancy : « if it's on the battlefield, it loses "enchant creature card in a graveyard" … Return enchanted creature card to the battlefield under your control and attach CARDNAME to it »
      [/^if it's on the battlefield, it loses "enchant creature card in a graveyard".*return enchanted creature card to the battlefield under your control and attach CARDNAME to it$/, () => {
        const a = self(); if (!a) { L(s, ctrl, `§0 n'est plus sur le champ de bataille : rien ne revient.`, [it.key]); return; }
        const t = a.attachedTo && s.cards[a.attachedTo];
        if (!t || zoneOf(s, t.id) !== 'graveyard') { L(s, ctrl, `La carte enchantée n'est plus dans un cimetière.`, [it.key]); return; }
        St().moveCard(s, ctrl, t.id, { zone: 'battlefield', pid: ctrl }, true);
        a.attachedTo = t.id; a.reanim = t.id; a.x = Math.min(0.94, t.x + 0.015); a.y = Math.max(0, t.y - 0.06);
        L(s, ctrl, `§1 revient sur le champ de bataille sous le contrôle de ${pn(s, ctrl)}, enchanté(e) par §0.`, [a.key, t.key]);
      }],
      [/^when CARDNAME leaves the battlefield, that creature's controller sacrifices it$/, () => {}], // voir onMove (a.reanim)
      // « … , you may put that card from a graveyard onto the battlefield under your control » (Tergrid)
      [/^you may put that card from a graveyard onto the battlefield under your control\.?$/i, () => { const id = it.ctxId; const c = id && s.cards[id]; if (!c) return false;
        addAsk(s, ctrl, `Mettre ${St().cardName(s, c)} sur le champ de bataille sous ton contrôle (Tergrid) ?`, { op: 'tergrid', id: c.id }, c.key); }],
      // « … , CARDNAME deals 3 damage to that player » (Thunderbreak Regent)
      [/^(?:it|CARDNAME) deals NW damage to that player$/, (m) => { const q = it.ctxPid; const c = self() || itCard(); if (!q || !c) return false; const n = N(m[1], it); dealDamage(s, c, c.ctrl, { pid: q }, n); L(s, c.ctrl, `§0 inflige ${n} blessure(s) à ${pn(s, q)}.`, [c.key]); }],
      // « … , gain control of that creature for as long as you control CARDNAME » (Willbreaker)
      [/^(?:you )?gain control of (?:that creature|it)(?: for as long as you control CARDNAME)?$/, () => { const c = itCard() || refCard(); if (!c) return false; c.ctrl = ctrl; L(s, ctrl, `${pn(s, ctrl)} prend le contrôle de §0.`, [c.key]); }],
      [/^(?:it|CARDNAME) deals NW damage to you$/, (m) => { const c = self(); const n = N(m[1], it); dealDamage(s, c, ctrl, { pid: ctrl }, n); L(s, ctrl, `§0 inflige ${n} blessure(s) à ${pn(s, ctrl)}.`, [it.key]); }],
      [/^goad (target creature(?: an opponent controls| you don't control| that player controls)?|it|that creature|each creature (?:your opponents control|target player controls|that player controls))$/, (m) => {
        let list;
        if (/^each/.test(m[1])) {
          const q = /that player controls/.test(m[1]) ? (it.ctxPid || (s.turn && s.turn.pid)) : /target player/.test(m[1]) ? tPlayer() : null;
          list = bfCards(s).filter((o) => isCreature(s.db, o) && (q ? o.ctrl === q : o.ctrl !== ctrl));
        } else list = [/^target/.test(m[1]) ? tCard() : itCard()].filter(Boolean);
        if (!list.length) return false;
        for (const c of list) c.goads = (c.goads || []).filter((g) => g.by !== ctrl).concat({ by: ctrl, n: s.turn ? s.turn.n : 0 });
        L(s, ctrl, `${list.length > 1 ? list.length + ' créatures sont provoquées' : '§0 est provoqué(e)'} par ${pn(s, ctrl)}.`, [list[0].key]);
      }],
      [/^(CARDNAME|it|target creature you control|that creature) (explores|connives)$/, (m) => {
        const c = m[1] === 'CARDNAME' ? self() : m[1] === 'it' || m[1] === 'that creature' ? itCard() : tCard(); if (!c) return false;
        if (m[2] === 'explores') explore(s, c.ctrl, c); else connive(s, c.ctrl, c, 1);
      }],
      [/^(?:(?:you|target player) )?takes? an extra turn after this one$/, (m) => { const q = /^target/.test(m[0]) ? tPlayer() : ctrl; if (!q) return false; s.extraTurns = (s.extraTurns || []).concat(q); L(s, q, `${pn(s, q)} jouera un tour supplémentaire après celui-ci.`, [it.key]); }],
      [/^after this (?:phase|main phase), there is an additional combat phase(?: followed by an additional main phase)?$/, () => { s.turn.extraCombat = (s.turn.extraCombat || 0) + 1; L(s, ctrl, `Il y aura une phase de combat supplémentaire.`, [], 'combat'); }],
      // Moraug / Assaut général : « if it's your main phase, there's an additional combat phase after this phase »
      [/^if it's your main phase, (?:there's|there is) an additional combat phase after this phase( followed by an additional main phase)?$/, (m) => {
        const step = s.turn && s.turn.step;
        if (step !== 'main1' && step !== 'main2') return; // seulement pendant une phase principale
        s.turn.extraCombat = (s.turn.extraCombat || 0) + 1;
        if (m[1]) s.turn.extraMain = (s.turn.extraMain || 0) + 1;
        // « At the beginning of that combat, … » : déclencheur différé déclaré par le script Forge (Moraug)
        { const fgTxt = String((s.db[src && src.key] || {}).forge || '');
          const dm = fgTxt.match(/ExtraPhaseDelayedTriggerExcute\$ (\w+)/);
          if (dm && src) s.turn.extraCombatDelayed = (s.turn.extraCombatDelayed || []).concat([{ srcId: src.id, ctrl, ref: dm[1] }]); }
        L(s, ctrl, `⚔ Une phase de combat supplémentaire${m[1] ? ' suivie d’une phase principale' : ''}.`, [], 'combat');
      }],
      // Effet différé : « exile it at the beginning of the next end step » (Échos de fonte)
      // Lasting Tarfire : 2 blessures à chaque adversaire si tu as posé un marqueur sur une créature ce tour-ci
      [/^if you put a counter on a creature this turn, (?:it|CARDNAME) deals (\d+|X) damage to each opponent\.?$/i, (m) => {
        const okCtr = !!(s.ctrOn && s.ctrOn[s.turn.n] && s.ctrOn[s.turn.n][ctrl]);
        if (!okCtr) return;
        const n = N(m[1], it); const srcc = self() || (src && s.cards[src.id]);
        for (const q of living(s).filter((x) => x !== ctrl)) { dealDamage(s, srcc, ctrl, { pid: q }, n); L(s, ctrl, `${n} blessure(s) à ${pn(s, q)} (marqueur posé ce tour).`, [it.key]); }
      }],
      // Saw in Half : la créature détruite laisse deux jetons copies, force et endurance réduites de moitié
      [/^if that creature dies this way, its controller creates two tokens that are copies of that creature, except their power is half that creature['’]s power and their toughness is half that creature['’]s toughness/i, () => {
        const c = lastC || itCard() || ((it.targets || []).find((x) => x.id) ? s.cards[(it.targets || []).find((x) => x.id).id] : null);
        if (!c || zoneOf(s, c.id) !== 'graveyard') return false;
        const q = c.ctrl || c.owner;
        copyToken(s, q, c, 2, 'its power is half its power and its toughness is half its toughness');
        L(s, q, `${pn(s, q)} crée deux jetons copies de §0, de force et d'endurance réduites de moitié.`, [c.key]);
      }],
      [/^round up each time\.?$/i, () => {}],
      // Oft-Nabbed Goat : condition + pioche dans la même phrase
      [/^if it had one or more -1\/-1 counters on it, its owner draws that many cards\.?$/i, () => {
        const c = itCard() || refCard(); const n = ((c && c.counters) || {})['-1/-1'] || 0; if (!(n > 0)) return;
        const q = (c && c.owner) || ctrl;
        for (let j = 0; j < n; j++) St().draw(s, q, 1);
        L(s, q, `${pn(s, q)} pioche ${n} carte(s) (marqueurs -1/-1 de §0).`, [c ? c.key : it.key]);
      }],
      // Oft-Nabbed Goat, déclencheur de mort : « its owner draws that many cards » / « each other player loses that much life »
      [/^its owner draws that many cards\.?$/i, () => {
        const c = itCard() || refCard(); const n = ((c && c.counters) || {})['-1/-1'] || 0; if (!(n > 0)) return;
        const q = (c && c.owner) || ctrl; const p2 = s.players[q];
        for (let j = 0; j < n; j++) St().draw(s, q, 1);
        L(s, q, `${pn(s, q)} pioche ${n} carte(s) (marqueurs -1/-1 de §0).`, [c ? c.key : it.key]);
      }],
      [/^each other player loses that much life\.?$/i, () => {
        const c = itCard() || refCard(); const n = ((c && c.counters) || {})['-1/-1'] || 0; if (!(n > 0)) return;
        for (const q of living(s).filter((x) => x !== ((c && c.owner) || ctrl))) { loseLife(s, q, n); L(s, q, `${pn(s, q)} perd ${n} PV.`, [c ? c.key : it.key], 'life'); }
      }],
      // Breena : phrase complète (condition + pioche + deux marqueurs dans la même phrase)
      [/^if that opponent has more life than another of your opponents, that attacking player draws a card and you put (two|three|\d+) \+1\/\+1 counters? on a creature you control\.?$/i, (m) => {
        const def = it.ctxPid; const autres = living(s).filter((q) => q !== ctrl && q !== def);
        if (!def || !autres.length || !autres.some((q) => (s.players[def].life || 0) > (s.players[q].life || 0))) return;
        const atk = it.ctxId ? s.cards[it.ctxId] : null; const q = atk ? atk.ctrl : null;
        if (q) { St().draw(s, q, 1); L(s, q, `${pn(s, q)} pioche une carte (Breena).`, [it.key]); }
        const n0 = N(m[1], it);
        const cre0 = bfCards(s).filter((c) => c.ctrl === ctrl && isCreature(s.db, c));
        if (cre0.length) addPick(s, ctrl, `Mets ${n0} marqueur(s) +1/+1 sur une de tes créatures (Breena).`, cre0.map((c) => c.id), { op: 'breena', n: n0 }, it.key, 0, cre0.map((c) => St().cardName(s, c)));
      }],
      // Breena : le joueur attaquant pioche (condition : le défenseur a plus de vies qu'un autre adversaire)
      [/^if that opponent has more life than another of your opponents, that attacking player draws a card\.?$/i, () => {
        const def = it.ctxPid; const autres = living(s).filter((q) => q !== ctrl && q !== def);
        if (!def || !autres.length || !autres.some((q) => (s.players[def].life || 0) > (s.players[q].life || 0))) return;
        const atk = it.ctxId ? s.cards[it.ctxId] : null; const q = atk ? atk.ctrl : null;
        if (q) { St().draw(s, q, 1); L(s, q, `${pn(s, q)} pioche une carte (Breena).`, [it.key]); }
      }],
      // Breena : deux +1/+1 sur une créature que tu contrôles
      [/^(?:and )?you put (two|three|\d+) \+1\/\+1 counters? on a creature you control\.?$/i, (m) => {
        const n = N(m[1], it);
        const cre = bfCards(s).filter((c) => c.ctrl === ctrl && isCreature(s.db, c));
        if (!cre.length) return;
        addPick(s, ctrl, `Mets ${n} marqueur(s) +1/+1 sur une de tes créatures (Breena).`, cre.map((c) => c.id), { op: 'breena', n }, it.key, 0, cre.map((c) => St().cardName(s, c)));
      }],
      // Kheru Spellsnatcher : « cast that card without paying its mana cost for as long as it remains exiled »
      [/^(?:you may )?cast that card without paying its mana cost for as long as it remains exiled\.?$/i, () => {
        if (it.dry) return;
        const lc = s.lastCountered;
        const cc = (lc && s.cards[lc.cardId]) || null;
        if (!cc) return;
        cc.mayPlay = Object.assign({ pid: ctrl, until: 'forever', n: 0, land: true, free: true }, cc.mayPlay || {});
        L(s, ctrl, `§0 (exilée) peut être lancée sans payer son coût, tant qu'elle reste en exil.`, [cc.key]);
      }],
      // The Key to the Vault : regarder les N cartes du dessus, exiler un non-terrain, le lancer gratuitement
      [/^look at that many cards from the top of your library\.?$/i, () => {
        if (it.dry) return;
        const n0 = Math.max(0, it.dmg || it.x || (it.ctx && (it.ctx.dmg || it.ctx.n)) || 0);
        const lib = s.players[ctrl].zones.library || [];
        const take = lib.slice(0, n0).filter((id) => s.cards[id]);
        s.topLook = Object.assign({}, s.topLook || {}, { [ctrl]: take });
        L(s, ctrl, `Tu regardes les ${take.length} carte(s) du dessus de ta bibliothèque.`, take.map((id) => s.cards[id].key));
        const nonland = take.filter((id) => !isType(s.db, s.cards[id], 'Land'));
        if (!nonland.length) { L(s, ctrl, `Aucune carte non-terrain à exiler.`); return; }
        addPick(s, ctrl, 'Exiler une carte non-terrain parmi celles regardées ? (tu pourras la lancer gratuitement)', nonland, { op: 'keyVaultExile' }, it.key, 0, nonland.map((id) => St().cardName(s, s.cards[id])));
      }],
      [/^exile a nonland card from among them\.?$/i, () => {}], // traité par le choix ci-dessus
      [/^(?:you may )?cast the exiled card without paying its mana cost\.?$/i, () => {}], // idem (mayPlay posé à l'exil)
      // Zara, Renegade Recruiter : regarder la main du joueur défenseur
      [/^look at defending player['’]s hand\.?$/i, () => {
        if (it.dry) return;
        const q = it.ctxPid || (living(s).find((x) => x !== ctrl));
        if (!q || !s.players[q]) return;
        const hand = (s.players[q].zones.hand || []).filter((id) => s.cards[id]);
        s.lookHand = Object.assign({}, s.lookHand || {}, { [ctrl]: { who: q, ids: hand } });
        L(s, ctrl, `Tu regardes la main de ${pn(s, q)} : ${hand.map((id) => '§' + hand.indexOf(id)).join(', ') || 'vide'}.`, hand.map((id) => s.cards[id].key));
      }],
      // Zara : mettre une carte de créature de cette main sur le champ de bataille, engagée et attaquante
      [/^put a creature card from it onto the battlefield under your control tapped and attacking (?:that player|defending player)(?: or a planeswalker they control)?\.?$/i, () => {
        if (it.dry) return;
        const lh = (s.lookHand || {})[ctrl]; const q = lh && lh.who;
        const ids = ((lh && lh.ids) || []).filter((id) => s.cards[id] && zoneOf(s, id) === 'hand' && isCreature(s.db, s.cards[id]));
        if (!q || !ids.length) return;
        addPick(s, ctrl, `Quelle créature de la main de ${pn(s, q)} mets-tu en jeu, engagée et attaquante ?`, ids, { op: 'zaraPlay', who: q }, it.key, 0, ids.map((id) => St().cardName(s, s.cards[id])));
      }],
      // Promise of Loyalty : chaque joueur met un marqueur « vow » sur une créature, sacrifie les autres
      [/^each player puts a vow counter on a creature they control and sacrifices the rest\.?$/i, () => {
        for (const q of living(s)) {
          const cre = bfCards(s).filter((c) => c.ctrl === q && isCreature(s.db, c));
          if (!cre.length) continue;
          addPick(s, q, 'Sur quelle créature mets-tu un marqueur « vow » ? (toutes les autres seront sacrifiées)', cre.map((c) => c.id),
            { op: 'vowPick', who: q, srcCtrl: ctrl }, it.key, 0, cre.map((c) => St().cardName(s, c)));
        }
      }],
      // Promise of Loyalty : restriction d'attaque (appliquée dans l'action « attack »)
      [/^each of those creatures can't attack you or planeswalkers you control for as long as it has a vow counter on it\.?$/i, () => {}],
      // « Activate only if five or more creatures died this turn » (Lagomos) : la condition est vérifiée à l'activation
      [/^activate only if (\w+) or more creatures died this turn\.?$/i, () => {}],
      [/^as cardname enters, choose a player\.?$/i, () => {}], // Stuffy Doll : traité à l'arrivée (onEnter)
      // Kamiz : choisir une autre créature attaquante de force inférieure (elle gagne double initiative)
      [/^choose another attacking creature with lesser power\.?$/i, () => {
        if (it.dry) return;
        const me0 = self(); const cb0 = s.combat || {};
        const foes = Object.keys(cb0.attackers || {}).map((id) => s.cards[id]).filter((c) => c && (!me0 || c.id !== me0.id));
        const mine = me0 ? (pt(s, me0).p || 0) : 0;
        const cand = foes.filter((c) => (pt(s, c).p || 0) < (mine || 99));
        if (!cand.length) return;
        addPick(s, ctrl, 'Quelle autre créature attaquante (force inférieure) gagne double initiative ?', cand.map((c) => c.id),
          { op: 'kamizDs', src: me0 ? me0.id : null }, it.key, 0, cand.map((c) => St().cardName(s, c) + ' (' + pt(s, c).p + ')'));
      }],
      // Sarkhan : devient une copie d'une créature jusqu'à la fin du tour (garde son nom, reste légendaire)
      [/^have cardname become a copy of it until end of turn, except its name is cardname and it['’]s legendary in addition to its other types\.?$/i, () => {
        if (it.dry) return;
        const me0 = self(); const tg = (it.targets && it.targets[0] && s.cards[it.targets[0].id]) || (it.ctxId ? s.cards[it.ctxId] : null);
        if (!me0 || !tg) return false;
        me0.copyOf = tg.copyOf || tg.key; me0.cloneEot = true;
        L(s, ctrl, `§0 devient une copie de ${St().cardName(s, tg)} jusqu'à la fin du tour.`, [me0.key]);
      }],
      // Likeness Looter : devient une copie d'une carte de créature du cimetière, avec le vol et ses capacités
      [/^cardname becomes a copy of target creature card in your graveyard with mana value x, except it has flying and (?:this|its) ability/i, () => {
        if (it.dry) return;
        const me0 = self(); const tg = (it.targets && it.targets[0] && s.cards[it.targets[0].id]) || null;
        if (!me0 || !tg) return false;
        me0.copyOf = tg.copyOf || tg.key;
        me0.kwTemp = Object.assign({}, me0.kwTemp, { flying: true });
        L(s, ctrl, `§0 devient une copie de ${St().cardName(s, tg)} (elle garde le vol et ses capacités).`, [me0.key]);
      }],
      // The Gitrog Monster : « sacrifice CARDNAME unless you sacrifice a land »
      [/^sacrifice cardname unless you sacrifice a land\.?$/i, () => {
        if (it.dry) return;
        const me0 = self(); if (!me0) return false;
        const lands = bfCards(s).filter((c) => c.ctrl === ctrl && isType(s.db, c, 'Land') && c.id !== me0.id);
        if (!lands.length) {
          St().moveCard(s, me0.owner, me0.id, { zone: 'graveyard' }, true);
          fire(s, 'F:Sacrificed', { pid: ctrl, card: me0 });
          L(s, ctrl, `Aucun terrain à sacrifier : §0 est sacrifié.`, [me0.key]);
          return;
        }
        addPick(s, ctrl, `Sacrifier un terrain (sinon ${St().cardName(s, me0)} est sacrifié) ?`, lands.map((c) => c.id).concat(['__none']),
          { op: 'gitrogLand', card: me0.id }, it.key, 0, lands.map((c) => St().cardName(s, c)).concat(['Ne pas sacrifier de terrain']));
      }],
      // Ink-Eyes : ramener une carte de créature du cimetière du joueur défenseur sous ton contrôle
      [/^put target creature card from that player['’]s graveyard onto the battlefield under your control\.?$/i, () => {
        if (it.dry) return;
        const tg = (it.targets && it.targets[0] && s.cards[it.targets[0].id]) || tCard(); if (!tg) return false;
        St().moveCard(s, ctrl, tg.id, { zone: 'battlefield', pid: ctrl }, true);
        const now = s.cards[tg.id]; if (now) now.ctrl = ctrl;
        L(s, ctrl, `§0 revient du cimetière sous ton contrôle (Ink-Eyes).`, [tg.key]);
      }],
      // Light-Paws : chercher une Aura de valeur de mana ≤ celle de l'aura arrivée, nom différent, l'attacher au même permanent
      [/^if you cast it, you may search your library for an Aura card/i, () => {
        if (it.dry) return;
        const aura = (it.ctxId && s.cards[it.ctxId]) || (s.lastAura && s.cards[s.lastAura]) || null;
        if (!aura) { L(s, ctrl, `Light-Paws : aura déclencheuse introuvable.`); return; }
        const mvMax = (s.db[aura.key] || {}).cmc || 0;
        const noms = new Set(bfCards(s).filter((c) => c.ctrl === ctrl && /Aura/.test(info(s.db, c).type)).map((c) => info(s.db, c).name));
        const lib = (s.players[ctrl].zones.library || []).filter((id) => {
          const c = s.cards[id]; if (!c) return false; const i = info(s.db, c);
          return /Aura/.test(i.type) && ((s.db[c.key] || {}).cmc || 0) <= mvMax && !noms.has(i.name);
        });
        if (!lib.length) { L(s, ctrl, `Light-Paws : aucune Aura éligible dans la bibliothèque.`); return; }
        addPick(s, ctrl, `Chercher quelle Aura ? (valeur de mana ≤ ${mvMax}, nom différent)`, lib, { op: 'lpAura', host: aura.attachedTo || null }, it.key, 0, lib.map((id) => St().cardName(s, s.cards[id])));
      }],
      // Lozhan : blessures égales à la valeur de mana du sort lancé
      [/^(?:CARDNAME|it) deals damage equal to (?:that spell|the spell)['’]s mana value(?: to any target(?: that isn['’]t a commander)?)?\.?$/i, () => {
        if (it.dry) return;
        const me0 = self(); const sp0 = it.ctxId ? s.cards[it.ctxId] : (s.lastCast && s.cards[s.lastCast]);
        const tg = tCard();
        const n = sp0 ? (((s.db[sp0.key] || {}).cmc) || info(s.db, sp0).cmc || 0) : 0;
        if (!me0 || !tg || !(n > 0) || tg.isCmd) return; // « that isn't a commander »
        dealDamage(s, me0, ctrl, { id: tg.id }, n);
        L(s, ctrl, `§0 inflige ${n} blessure(s) à §1 (valeur de mana de ${St().cardName(s, sp0)}).`, [me0.key, tg.key]);
      }],
      // Ram Through : si la créature a le piétinement, l'excédent part sur le contrôleur de la cible
      [/^if the creature you control has trample, excess damage is dealt to that creature['’]s controller instead\.?$/i, () => {
        if (it.dry) return;
        const tg = (it.targets || []).map((x) => x && x.id).filter((id) => id && s.cards[id]);
        if (tg.length < 2) return false;
        const mine = s.cards[tg[0]], foe = s.cards[tg[1]];
        if (!mine || !foe) return false;
        if (!kwOf(s, mine).trample) return;
        // excédent = force de ma créature au-delà de l'endurance de la cible (elle est généralement détruite)
        const dmg = pt(s, mine).p || parseInt(String(info(s.db, mine).power), 10) || 0;
        let end = 0; try { end = pt(s, foe).t; } catch (e) { end = 0; }
        if (!end) end = parseInt(String(info(s.db, foe).toughness), 10) || 0;
        const exc = Math.max(0, dmg - end);
        if (exc > 0 && foe.ctrl) { loseLife(s, foe.ctrl, exc); L(s, ctrl, `Piétinement : ${exc} blessure(s) excédentaire(s) à ${pn(s, foe.ctrl)} (Ram Through).`, [mine.key], 'life'); }
      }],
      // Pain for All : la créature enchantée inflige sa force à une autre cible
      [/^enchanted creature deals (?:damage equal to its power|(\d+) damage) to any other target\.?$/i, (m) => {
        if (it.dry) return;
        const a = self(); const ec = a && a.attachedTo && s.cards[a.attachedTo];
        const tg = tCard();
        if (!ec || !tg) return false;
        const base = pt(s, ec).p;
        // le texte est normalisé avant le match (« damage equal to its power » → « 0 damage ») : on tranche sur le texte de la carte
        const parForce = /damage equal to its power/i.test(String(info(s.db, a).text || ''));
        const n = parForce ? base : ((m && m[1] != null) ? +m[1] : base);
        if (n > 0) dealDamage(s, ec, ec.ctrl, { id: tg.id }, n);
        L(s, ctrl, `§0 inflige ${n} blessure(s) à §1 (Pain for All).`, [ec.key, tg.key]);
      }],
      // Triskaidekaphile : exactement treize cartes en main → tu gagnes la partie
      [/^if you have exactly (\w+) cards in your hand, you win the game\.?$/i, (m) => {
        const n = ({ one: 1, seven: 7, ten: 10, thirteen: 13 })[m[1].toLowerCase()] || +m[1];
        if ((s.players[ctrl].zones.hand || []).length !== n) return;
        for (const q of living(s)) if (q !== ctrl) s.players[q].lost = true;
        L(s, ctrl, `🏆 ${pn(s, ctrl)} gagne la partie (${n} cartes en main).`);
      }],
      // Kiora : sept cartes ou plus au cimetière → Scion of the Deep (facultatif)
      [/^if there are (\w+) or more cards in your graveyard, you may create (.+?), a legendary (\d+)\/(\d+) (blue|black|red|green|white) ([a-z]+) creature token/i, (m) => {
        const need = ({ seven: 7, five: 5, ten: 10 })[m[1].toLowerCase()] || +m[1];
        if ((s.players[ctrl].zones.graveyard || []).length < need) return;
        const key = 'tok:named:' + String(m[2]).toLowerCase().replace(/[^a-z0-9]+/g, '-');
        if (!s.db[key]) s.db[key] = { key, name: m[2], type: 'Token Legendary Creature — ' + m[6], power: m[3], toughness: m[4] };
        addAsk(s, ctrl, 'Créer ' + m[2] + ' ?', { op: 'makeNamed', key }, it.key);
      }],
      // Nesting Grounds : déplacer un marqueur d'un permanent vers un autre (deux cibles)
      [/^move a counter from target permanent you control onto a second target permanent\.?$/i, () => {
        const tg = (it.targets || []).map((x) => x && x.id).filter((id) => id && s.cards[id]);
        if (tg.length < 2) return false;
        const from = s.cards[tg[0]], to = s.cards[tg[1]];
        const ks = Object.keys(from.counters || {}).filter((k) => (from.counters[k] || 0) > 0);
        if (!ks.length) { L(s, ctrl, `§0 n'a aucun marqueur à déplacer.`, [from.key]); return; }
        if (ks.length === 1) { from.counters[ks[0]]--; if (!from.counters[ks[0]]) delete from.counters[ks[0]]; addCtr(s, to, ks[0], 1); L(s, ctrl, `1 marqueur ${ks[0]} passe de §0 à §1 (Nesting Grounds).`, [from.key, to.key]); return; }
        addPick(s, ctrl, `Quel marqueur déplacer de ${St().cardName(s, from)} ?`, ks, { op: 'moveCtrPick', from: from.id, to: to.id }, it.key, 0, ks);
      }],
      // Conduit of Worlds : lancer depuis le cimetière si aucun sort n'a été lancé ce tour
      [/^choose target nonland permanent card in your graveyard\.?$/i, () => {}], // la cible est choisie par l'action
      [/^if you haven't cast a spell this turn, you may cast that card\.?$/i, () => {
        if (it.dry) return;
        const tn = s.turn ? s.turn.n : 0;
        const PC = s.players[ctrl];
        if (PC && PC.castT && PC.castT.n === tn && PC.castT.k > 0) { L(s, ctrl, `Tu as déjà lancé un sort ce tour : Conduit of Worlds ne permet pas de lancer cette carte.`); return; }
        const tg = (it.targets && it.targets[0] && s.cards[it.targets[0].id]) || null;
        if (!tg) return;
        tg.mayPlay = Object.assign({ pid: ctrl, until: 'turn', n: tn, land: false, free: false }, tg.mayPlay || {});
        L(s, ctrl, `Tu peux lancer §0 depuis ton cimetière ce tour-ci (Conduit of Worlds).`, [tg.key]);
      }],
      // « manifest a card from your hand » (Scroll of Fate) : le joueur choisit la carte
      [/^manifest a card from your hand\.?$/i, () => {
        const hand = (s.players[ctrl].zones.hand || []).filter((id) => s.cards[id]);
        if (!hand.length) { L(s, ctrl, `Aucune carte en main à manifester.`); return; }
        addPick(s, ctrl, 'Quelle carte de ta main veux-tu manifester (2/2 face cachée) ?', hand, { op: 'manifestHand' }, it.key, 0, hand.map((id) => St().cardName(s, s.cards[id])));
      }],
      // Liliana of the Veil −6 : répartir les permanents du joueur ciblé en deux piles
      [/^separate all permanents target player controls into two piles\.?$/i, () => {
        const q = tPlayer(); if (!q) return false;
        const perms = bfCards(s).filter((c) => c.ctrl === q);
        if (!perms.length) { L(s, q, `${pn(s, q)} n'a aucun permanent à répartir.`); return; }
        addMulti(s, q, 'Pile 1 : sélectionne les permanents à y placer (le reste formera la pile 2).', 
          perms.map((c) => ({ v: c.id, key: c.key, label: St().cardName(s, c), sel: false })), { op: 'piles', who: q }, it.key);
      }],
      // Liliana −6, seconde phrase : traitée par le flux de choix ci-dessus
      [/^that player sacrifices all permanents in the pile of their choice\.?$/i, () => {}],
      // Ripples of Undeath : payer {1} et 3 vies, puis une carte meulée en main
      [/^(?:then )?you may pay (\{[^}]+\}(?:\{[^}]+\})?) and (\d+) life\.?$/i, (m) => {
        const cost = (m[1].match(/\{([^}]+)\}/g) || []).reduce((a, x) => a + (parseInt(x.slice(1, -1), 10) || 0), 0);
        const life = N(m[2], it);
        addAsk(s, ctrl, `Payer {${cost}} et ${life} points de vie pour prendre une des cartes meulées ?`, { op: 'ripples', cost, life }, it.key);
      }],
      [/^put a card from among those cards into your hand\.?$/i, () => {
        if (!s.pendingRipples || s.pendingRipples !== ctrl) return;
        s.pendingRipples = null;
        const ids = ((s.lastMill || {})[ctrl] || []).filter((id) => s.cards[id] && zoneOf(s, id) === 'graveyard');
        if (!ids.length) return;
        addPick(s, ctrl, 'Quelle carte meulée mets-tu dans ta main ?', ids, { op: 'millToHand' }, it.key, 0, ids.map((id) => St().cardName(s, s.cards[id])));
      }],
      // Shelob : « create a token that's a copy of that creature, except it's a Food artifact »
      [/^(?:and )?it loses all other card types\.?$/i, () => {}], // Shelob : déjà appliqué lors de la création du jeton copie
      [/create a token that['’]s a copy of that creature, except it['’]s a Food artifact/i, () => {
        if (it.dry) return; // en mode vérification, la carte mourante n'existe pas encore
        const o = it.ctxId ? s.cards[it.ctxId] : null; if (!o) return false;
        const ids = copyToken(s, ctrl, o, 1, "it's a Food artifact and it loses all other card types");
        if (ids.length) L(s, ctrl, `Jeton copie de §0, artefact Food (Shelob).`, [o.key]);
      }],
      // restriction d'activation (appliquée au moment d'activer) : reconnue ici pour la mesure
      [/^only your opponents may activate this ability(?: and only as a sorcery)?\.?$/i, () => {}],
      // « put a -1/-1 counter on it » (Oft-Nabbed Goat) : marqueur sur la carte du déclencheur / la cible
      [/^put (?:a|an|one|\d+) ([+-]\d+\/[+-]\d+) counters? on it\.?$/i, (m) => {
        const c = itCard() || refCard(); if (!c) return false;
        const got = addCtr(s, c, m[1], 1); L(s, ctrl, `${got} marqueur(s) ${m[1]} sur §0.`, [c.key]);
      }],
      // « gain control of CARDNAME » (Oft-Nabbed Goat)
      [/^(?:you )?gain control of CARDNAME\.?$/i, () => {
        const c = self(); if (!c) return false;
        const old = c.ctrl;
        if (old && old !== ctrl) fire(s, 'ctrlLost', { card: c, pid: old }); // Khârn the Betrayer : déclenché AVANT le changement de contrôle
        c.ctrl = ctrl; L(s, ctrl, `${pn(s, ctrl)} prend le contrôle de §0.`, [c.key]);
      }],
      // Ravenloft Adventurer : le joueur défenseur perd 1 PV par carte qu'il possède en exil avec un marqueur « hit »
      [/^if you['’]ve completed a dungeon, defending player loses (\d+) life for each card they own in exile with a hit counter on it\.?$/i, (m) => {
        const q = it.ctxPid || living(s).find((x) => x !== ctrl);
        if (!q) return false;
        const cnt = Object.keys(s.cards).filter((id) => s.cards[id] && s.cards[id].owner === q && zoneOf(s, id) === 'exile' && ((s.cards[id].counters || {}).hit || 0) > 0).length;
        const n = cnt * N(m[1], it);
        if (n > 0) { loseLife(s, q, n); L(s, ctrl, `${pn(s, q)} perd ${n} PV (${cnt} carte(s) exilée(s) avec un marqueur « hit »).`, [it.key], 'life'); }
      }],
      // Vraska −9 : poison jusqu'à neuf
      [/^if target player has fewer than nine poison counters, they get a number of poison counters equal to the difference\.?$/i, () => {
        const q = tPlayer(); if (!q) return false;
        const cur = s.players[q].poison || 0; if (cur >= 9) return;
        const add = 9 - cur; s.players[q].poison = 9;
        L(s, ctrl, `${pn(s, q)} reçoit ${add} marqueur(s) de poison (total 9).`, []);
      }],
      // Vraska −2 : la créature devient un artefact Trésor et perd ses autres types et capacités
      [/^target creature becomes a Treasure artifact with "[^"]*" and loses all other card types and abilities\.?$/i, () => {
        const c = tCard(); if (!c) return false;
        c.anim = { types: 'Artifact', replace: true };
        if (!s.db['tok:named:treasure']) s.db['tok:named:treasure'] = Object.assign({ key: 'tok:named:treasure' }, NAMED_TOKENS.treasure);
        c.txtKey = 'tok:named:treasure';
        L(s, ctrl, `§0 devient un artefact Trésor (plus une créature, sans ses autres capacités).`, [c.key]);
      }],
      // « Put a +1/+1 counter on target creature [you control]. » (très courant, absent jusqu'ici)
      [/^(?:put|you put) (a|an|one|two|three|four|five|x|\d+) ([+-]\d+\/[+-]\d+) counters? on (?:up to (?:one|two) )?target (?:creature|permanent)(?: you control| an opponent controls)?\.?$/i, (m) => {
        const c = tCard(); if (!c) return false;
        const n = N(m[1], it); if (!(n > 0)) return;
        const got = addCtr(s, c, m[2], n);
        L(s, ctrl, `${got} marqueur(s) ${m[2]} sur §0.`, [c.key]);
      }],
      // Persistent Constrictor : l'adversaire perd 1 PV et tu poses un marqueur -1/-1 sur une de ses créatures
      [/^(?:they lose (\d+) life and )?you put a (?:-1\/-1 )?counter on up to one target creature they control\.?$/i, (m) => {
        const q = it.ctxPid; if (!q) return false;
        if (m[1]) { loseLife(s, q, N(m[1], it)); L(s, q, `${pn(s, q)} perd ${N(m[1], it)} point(s) de vie.`, [], 'life'); }
        const cre = bfCards(s).filter((c) => c.ctrl === q && isCreature(s.db, c));
        if (!cre.length) return;
        const opts = ['none'].concat(cre.map((c) => c.id));
        addPick(s, ctrl, `Marqueur -1/-1 sur une créature de ${pn(s, q)} ? (facultatif)`, opts, { op: 'constrictor' }, it.key, 0,
          ['Aucune'].concat(cre.map((c) => St().cardName(s, c))));
      }],
      // Puppeteer Clique : ramener une carte de créature du cimetière adverse, puis l'exiler à la fin
      [/^put target creature card from an opponent['’]s graveyard onto the battlefield under your control$/, () => {
        const ids = s.order.filter((q) => q !== ctrl).flatMap((q) => s.players[q].zones.graveyard).filter((id) => s.cards[id] && isCreature(s.db, s.cards[id]));
        if (!ids.length) return false;
        addPick(s, ctrl, `Choisis une carte de créature dans le cimetière d'un adversaire (elle arrivera en jeu sous ton contrôle).`, ids.slice(), { op: 'clique' }, it.key, 0, ids.map((id) => St().cardName(s, s.cards[id])));
      }],
      // « At the beginning of your next end step, exile it » (Puppeteer Clique)
      [/^at the beginning of your next end step, exile it\.?$/i, () => {
        const t = (it.targets || []).find((x) => x.id);
        const c = lastC || itCard() || (t && s.cards[t.id]) || (it.ctxId && s.cards[it.ctxId]);
        if (!c) return false;
        s.delayed = (s.delayed || []).concat({ end: true, id: c.id, from: 'battlefield', to: 'exile', key: c.key });
        L(s, ctrl, `§0 sera exilée au début de ta prochaine étape de fin.`, [c.key], 'sys');
      }],
      [/^exile it at the beginning of the next end step$/, () => {
        const t = (it.targets || []).find((x) => x.id);
        const c = itCard() || (t && s.cards[t.id]) || (it.ctxId && s.cards[it.ctxId]);
        if (!c) return false;
        s.delayed = (s.delayed || []).concat({ end: true, id: c.id, from: 'battlefield', to: 'exile', key: c.key });
        L(s, ctrl, `§0 sera exilée au début de la prochaine étape de fin.`, [c.key], 'sys');
      }],
      // Effet différé : « at the beginning of the next end step, untap up to two lands »
      [/^at the beginning of the next end step, untap up to NW lands$/, (m) => {
        s.delayed = (s.delayed || []).concat({ end: true, untap: N(m[1], it), pid: ctrl, key: it.key });
        L(s, ctrl, `Jusqu’à ${N(m[1], it)} terrain(s) seront dégagés au début de la prochaine étape de fin.`, [], 'sys');
      }],
      // Rejeton éldrazi : « It has "Sacrifice CARDNAME: Add {C}." »
      [/^(?:it|they) (?:has|have) "sacrifice (?:CARDNAME|this creature|this token): add \{c\}\.?"$/, () => {
        if (!lastTok || !lastTok.length) return false;
        for (const k of new Set(lastTok.map((id) => s.cards[id] && s.cards[id].key).filter(Boolean))) if (!/Add \{C\}/.test(s.db[k].text || '')) { s.db[k] = Object.assign({}, s.db[k], { text: ((s.db[k].text || '') + '\nSacrifice this creature: Add {C}.').trim() }); s.dbRev++; }
      }],
      // Convergence (Painful Truths) : X = nombre de couleurs de mana dépensées (calculé au lancement → c.sunN)
      [/^converge — you draw (x|NW) cards?$/, (m) => {
        const cc = (it.cardId && s.cards[it.cardId]) || src;
        const n = /^x$/i.test(m[1]) ? ((cc && cc.sunN) || 0) : N(m[1], it);
        if (n > 0) St().draw(s, ctrl, n);
        L(s, ctrl, `Convergence de §0 : ${n} couleur(s) de mana dépensée(s).`, [it.key], 'draw');
      }],
      [/^lose (x|NW) life, where x is the number of colors of mana spent to cast CARDNAME$/, (m) => {
        const cc = (it.cardId && s.cards[it.cardId]) || src;
        const n = /^x$/i.test(m[1]) ? ((cc && cc.sunN) || 0) : N(m[1], it);
        if (n > 0) loseLife(s, ctrl, n);
      }],
      // « spend mana as though it were mana of any color to cast that spell » (Grenzo, Havoc Raiser)
      [/^spend mana as though it were mana of any color to (?:cast|play) (?:that spell|that card|them|those spells)$/, () => {
        const ids = (it.lastEx || []).filter((id) => s.cards[id]);
        if (!ids.length) return false;
        for (const id of ids) {
          const c = s.cards[id];
          c.mayPlay = Object.assign({ pid: ctrl, until: 'turn', n: s.turn ? s.turn.n : 0, land: false }, c.mayPlay || {}, { anyMana: true });
        }
        L(s, ctrl, `${pn(s, ctrl)} peut payer ce mana comme s'il était de n'importe quelle couleur.`, ids.map((id) => s.cards[id].key));
      }],
      // « at the beginning of your next main phase, add an amount of {C} equal to that spell's mana value » (Mana Drain)
      [/^at the beginning of your next main phase, add an amount of \{C\} equal to that spell's mana value$/, () => {
        const sp = (it.ctxId && s.cards[it.ctxId]) || null;
        const n = sp ? mvOf(s, sp) : 0;
        if (!n) return false;
        s.delayed = (s.delayed || []).concat({ main1: true, pid: ctrl, mana: n, key: it.key });
        L(s, ctrl, `${n} mana incolore ajouté à ta prochaine phase principale.`, [it.key]);
      }],
      // « if CARDNAME was cast from your hand and you've cast another spell named CARDNAME this game, you win the game » (Approach of the Second Sun)
      [/^if CARDNAME was cast from your hand and you've cast another spell named CARDNAME this game, you win the game$/, () => {
        const c = self() || (src && s.cards[src.id]);
        const nm = c ? (s.db[c.key] || {}).name : null;
        if (!nm || ((s.castNames || {})[nm] || 0) < 2) return false;
        for (const q of living(s)) if (q !== ctrl) s.players[q].lost = true;
        L(s, ctrl, `🏆 ${pn(s, ctrl)} gagne la partie (Approche du second soleil lancée deux fois).`, [c.key], 'sys');
      }],
      // « return CARDNAME from your graveyard to the battlefield face up or face down » (Deathmist Raptor)
      [/^return CARDNAME from your graveyard to the battlefield face up or face down$/, () => {
        const c = (src && zoneOf(s, src.id) === 'graveyard' && src) || null;
        if (!c) return false;
        addPick(s, ctrl, `${St().cardName(s, c)} : revenir face visible ou face cachée ?`, ['up', 'down'], { op: 'gyFace', id: c.id }, c.key, 0, ['Face visible', 'Face cachée']);
      }],
      // « when you next attack this turn, untap each creature you control » (All-Out Assault)
      [/^when you next attack this turn, untap each creature you control$/, () => {
        s.delayed = (s.delayed || []).concat({ attack: true, pid: ctrl, untapAll: true, key: it.key });
        L(s, ctrl, `Prochaine attaque : tes créatures seront dégagées.`, [it.key]);
      }],
      // « attach up to one target Equipment you control to CARDNAME » (Captain America, First Avenger)
      [/^attach up to one target Equipment you control to CARDNAME$/, () => {
        const c = self(); const t = tCard();
        if (!c || !t || zoneOf(s, c.id) !== 'battlefield') return false;
        t.attachedTo = c.id; t.x = Math.min(0.94, c.x + 0.015); t.y = Math.max(0, c.y - 0.06);
        L(s, ctrl, `§0 est attaché(e) à §1.`, [t.key, c.key]);
      }],
      // « for each Aura and Equipment you control, you may attach it to a creature you control » (Inventory Management)
      [/^for each Aura and Equipment you control, you may attach it to a creature you control$/, () => {
        const host = tCard(); if (!host) return false;
        const list = bfCards(s).filter((o) => o.ctrl === ctrl && o.id !== host.id && /\b(Aura|Equipment)\b/.test(info(s.db, o).type));
        if (!list.length) return false;
        for (const o of list) { o.attachedTo = host.id; o.x = Math.min(0.94, host.x + 0.015); o.y = Math.max(0, host.y - 0.06); }
        L(s, ctrl, `${list.length} aura(s)/équipement(s) attaché(s) à §0.`, [host.key]);
      }],
      // « for each opponent, you create a 2/2 black Zombie creature token unless that player sacrifices a creature of their choice » (Acererak)
      [/^for each opponent, you create a 2\/2 black Zombie creature token unless that player sacrifices a creature of their choice$/, () => {
        const tok = { key: 'tok:zombie22', name: 'Zombie', nameFr: 'Zombie', type: 'Token Creature — Zombie', typeFr: 'Jeton créature — Zombie', text: '', cost: '', cmc: 0, power: '2', toughness: '2', colors: 'B', faces: null };
        let n = 0;
        for (const q of opps) {
          const cre = bfCards(s).filter((o) => o.ctrl === q && isCreature(s.db, o));
          if (!cre.length) { makeTokens(s, ctrl, tok, 1); n++; continue; }
          addAsk(s, q, `${pn(s, q)} : sacrifier une créature pour empêcher le jeton Zombie de ${pn(s, ctrl)} ?`, { op: 'sacrificeOr', pid: q, ctrl, tok }, it.key);
        }
        if (n) L(s, ctrl, `${n} jeton(s) Zombie 2/2 créé(s) (adversaire(s) sans créature).`, []);
      }],
      // Moraug : le dégagement au début du combat supplémentaire est fait par le déclencheur différé
      [/^at the beginning of that combat, untap all creatures you control\.?$/i, () => {}],
      // Expressive Iteration : les trois destinations sont gérées par le bloc dédié ; ces phrases le confirment
      [/^put one of them into your hand, put one of them on the bottom of your library\.?$/i, () => {}],
      [/^exile one of them\.?$/i, () => {}],
      // Rappels de mot-clé (la mécanique elle-même est gérée ailleurs) : Paradigm, Fuse
      // (le texte est découpé aux points : la parenthèse peut être coupée)
      [/^(?:paradigm|fuse)(?:\s*\(.*)?$/i, () => {}],
      [/^\)\s*\.?$/, () => {}],
      // « for each other opponent, create a token that's a copy of CARDNAME tapped and attacking that player,
      // except it isn't legendary » + « sacrifice those tokens at end of combat » (Shredder, Shadow Master)
      [/^for each other opponent, create a token that(?:'s| is) a copy of CARDNAME tapped and attacking that player, except it isn['’]t legendary\.?$/i, () => {
        const me0 = self(); if (!me0 || !s.combat) return false;
        const attacked = it.ctxTgt || (s.combat.attackers || {})[me0.id] || null;
        const others = living(s).filter((q) => q !== ctrl && q !== attacked);
        const before = new Set(Object.keys(s.cards));
        for (const q of others) copyToken(s, ctrl, me0, 1, "it isn't legendary");
        const made = Object.keys(s.cards).filter((id) => !before.has(id));
        let k = 0;
        for (const id of made) { const q = others[Math.min(k++, others.length - 1)]; s.cards[id].tapped = true; s.cards[id].nonLeg = true;
          if (q) { s.combat.attackers = s.combat.attackers || {}; s.combat.attackers[id] = q; }
          s.combat.myriad = (s.combat.myriad || []).concat(id); } // sacrifiés à la fin du combat
        if (made.length) L(s, ctrl, `${made.length} jeton(s) copie de §0, engagé(s) et attaquant, sacrifié(s) à la fin du combat.`, [me0.key]);
      }],
      [/^sacrifice those tokens at end of combat\.?$/i, () => {}],
      // « for each opponent, exile up to one target nonland permanent that player controls until CARDNAME leaves the battlefield » (Grasp of Fate)
      [/^for each opponent, exile up to one target nonland permanent that player controls until CARDNAME leaves the battlefield$/, () => {
        const src0 = self() || (src && s.cards[src.id]);
        const list = bfCards(s).filter((o) => o.ctrl !== ctrl && !isType(s.db, o, 'Land'));
        const nOpp = living(s).filter((q) => q !== ctrl).length;
        if (!list.length) return false;
        addMulti(s, ctrl, `Exiler jusqu'à un permanent non-terrain par adversaire (${
          nOpp} adversaire(s)) — ils reviendront quand ${src0 ? St().cardName(s, src0) : 'la carte'} quittera le champ de bataille.`,
          list.map((o) => ({ v: o.id, key: o.key, label: `${St().cardName(s, o)} (${pn(s, o.ctrl)})`, sel: false })),
          { op: 'linkedExile', id: src0 ? src0.id : null }, it.key);
      }],
      // « cast a spell from among those cards without paying its mana cost » (Silent-Blade Oni)
      [/^cast a spell from among those cards without paying its mana cost$/, () => {
        const ids = (it.lastEx || []).filter((id) => s.cards[id]);
        if (!ids.length) return false;
        for (const id of ids) s.cards[id].mayPlay = Object.assign({ pid: ctrl, until: 'turn', n: s.turn ? s.turn.n : 0, land: false }, s.cards[id].mayPlay || {}, { free: true });
        L(s, ctrl, `§0 peut être lancée sans payer son coût (depuis l'exil).`, ids.map((id) => s.cards[id].key));
      }],
      // « if you cast a spell this way, pay life equal to its mana value rather than paying its mana cost » (Nashi)
      [/^if you cast a spell this way, pay life equal to its mana value rather than paying its mana cost$/, () => {
        const ids = (it.lastEx || []).filter((id) => s.cards[id]);
        if (!ids.length) return false;
        for (const id of ids) s.cards[id].mayPlay = Object.assign({ pid: ctrl, until: 'turn', n: s.turn ? s.turn.n : 0, land: false }, s.cards[id].mayPlay || {}, { lifeMV: true });
        L(s, ctrl, `§0 se lance en payant des PV égaux à sa valeur de mana.`, ids.map((id) => s.cards[id].key));
      }],
      // « exile a nonartifact, nonland card from your hand » (Chrome Mox, empreinte)
      [/^exile a nonartifact, nonland card from your hand$/, () => {
        const P = s.players[ctrl]; if (!P) return false;
        const cands = P.zones.hand.filter((id) => s.cards[id] && !isType(s.db, s.cards[id], 'Artifact') && !isType(s.db, s.cards[id], 'Land'));
        if (!cands.length) return false;
        addPick(s, ctrl, `Exiler une carte non-artefact et non-terrain de ta main ?`, cands.concat('none'), { op: 'exileHandPick' },
          it.key, 0, cands.map((id) => St().cardName(s, s.cards[id])).concat('Non, ne rien exiler'));
      }],
      // « Each opponent attacking that player does the same » (Curse of Opulence) : un jeton Or pour chaque attaquant adverse
      [/^each opponent attacking that player does the same$/, () => {
        const q = it.ctxPid; const who = (it.attackers || []).map((id) => s.cards[id] && s.cards[id].ctrl).filter((x) => x && x !== ctrl && x !== q);
        const uniq = [...new Set(who)];
        for (const x of uniq) { makeTokens(s, x, Object.assign({ key: 'tok:gold', power: null, toughness: null, img: null }, (typeof NAMED_TOKENS !== 'undefined' && NAMED_TOKENS.gold) || {}), 1); L(s, x, `${pn(s, x)} crée un jeton Or (attaque du joueur enchanté).`, []); }
      }],
      // « if you're the defending player, … » (Kazuul) : déjà garanti par le déclencheur
      [/^if you(?:['’]| a)re the defending player, (.+)$/, (m) => { applyEffects(s, it, m[1], src); }],
      // « create … unless that creature's controller pays {N} » (Kazuul, tyran des Falaises) : choix proposé à l'attaquant
      [/^create (.+?) unless that creature's controller pays (\{[^}]+\})\.?$/, (m) => {
        const atk = (it.ctxId && s.cards[it.ctxId]) || null;
        const payer = atk && atk.ctrl;
        if (!payer || !s.players[payer]) { applyEffects(s, it, 'create ' + m[1], src); return; }
        addPick(s, payer, `${pn(s, payer)} : payer ${m[2]} pour éviter « ${m[1]} » ?`, ['pay', 'none'],
          { op: 'payUnless', pid: payer, cost: m[2], els: 'create ' + m[1], sub: Object.assign({}, it, { targets: (it.targets || []).slice(ti) }) },
          it.key, 0, [`Payer ${m[2]}`, 'Laisser faire']);
      }],
      // « it gains "When CARDNAME dies, exile it." » (Rivaz of the Claw)
      [/^it gains "when CARDNAME dies, exile it\."$/, () => {
        const c = refCard() || lastC; if (!c) return false;
        c.diesExile = true;
        L(s, ctrl, `§0 : quand elle meurt, elle est exilée.`, [c.key]);
      }],
      // « CARDNAME escapes with three +1/+1 counters on it » (Chainweb Aracnir)
      [/^CARDNAME escapes with (NW) \+1\/\+1 counters? on it$/, (m) => {
        const c = self() || (src && s.cards[src.id]); if (!c) return false;
        c.escCtr = N(m[1], it);
      }],
      // « you lose life equal to its mana value » (Ad Nauseam)
      [/^you lose life equal to its mana value$/, () => {
        const c = refCard() || lastC || (it.ctxId && s.cards[it.ctxId]);
        if (!c) return false;
        const n = mvOf(s, c); loseLife(s, ctrl, n);
        L(s, ctrl, `${pn(s, ctrl)} perd ${n} PV (valeur de mana de §0).`, [c.key], 'life');
      }],
      // « the next spell you cast this turn has improvise » (Archway of Innovation)
      [/^the next spell you cast this turn has improvise$/, () => {
        const P3 = s.players[ctrl]; if (!P3 || !s.turn) return false;
        P3.improviseT = s.turn.n;
        L(s, ctrl, `${pn(s, ctrl)} : le prochain sort de ce tour a improvise (les artefacts paient {1}).`, [it.key], 'sys');
      }],
      // « CARDNAME becomes a 2/3 white and blue Bird creature with flying until end of turn » (Restless Anchorage)
      [/^CARDNAME becomes an? (\d+)\/(\d+) (.+?) creature with ([a-z ,]+?) until end of turn$/, (m) => {
        const c = self(); if (!c) return false;
        const words = m[3].trim().split(/\s+/); const sub = words.length > 1 ? words[words.length - 1] : null;
        c.anim = { replace: true, types: 'Creature' + (sub ? ',' + sub : ''), p: +m[1], t: +m[2] };
        c.animT = true; // animation temporaire : retirée à la fin du tour
        for (const k of m[4].split(/,\s*| and /).map((x) => x.trim()).filter(Boolean)) grantKw(c, k);
        L(s, ctrl, `§0 devient une créature ${m[1]}/${m[2]} avec ${m[4]} jusqu'à la fin du tour.`, [c.key]);
      }],
      // « that creature's owner can't cast spells with the same name as that creature until your next turn » (Reflector Mage)
      [/^that creature's owner can't cast spells with the same name as that creature until your next turn$/, () => {
        const c = refCard() || lastC; if (!c) return false;
        const nm = (s.db[c.key] || {}).name || '';
        s.castLock = (s.castLock || []).concat({ pid: c.owner, name: nm, untilPid: ctrl, turnN: s.turn ? s.turn.n : 0 });
        L(s, ctrl, `${pn(s, c.owner)} ne peut plus lancer de sorts nommés « ${nm} » jusqu'à ton prochain tour.`, [c.key], 'sys');
      }],
      // « CARDNAME becomes a copy of another target creature you control » (Silent Hallcreeper)
      [/^CARDNAME becomes a copy of (?:another )?target creature( you control)?$/, (m) => {
        const c = self(); const t = tCard();
        if (!c || !t || t.id === c.id || (m[1] && t.ctrl !== ctrl)) return false;
        c.copyOf = t.copyOf || t.key;
        L(s, ctrl, `§0 devient une copie de §1.`, [c.key, t.key]);
      }],
      // « for as long as that card remains exiled, you may play it » (Hoarding Broodlord)
      [/^for as long as that card remains exiled, you may play it$/, () => {
        const ids = (it.lastEx || []).filter((id) => s.cards[id]);
        if (!ids.length) return false;
        for (const id of ids) s.cards[id].mayPlay = { pid: ctrl, until: null, land: true };
        L(s, ctrl, `§0 reste jouable depuis l'exil tant qu'elle y reste.`, ids.map((id) => s.cards[id].key));
      }],
      // Conditions simples en tête de phrase (Ob Nixilis, the Ascended ; Caduceus…)
      [/^if you gained life this turn, (.+)$/, (m) => {
        if (((pst(s, ctrl) || {}).gained || 0) > 0) applyEffects(s, it, m[1], src);
        else L(s, ctrl, `Aucun point de vie gagné ce tour : rien ne se passe.`, [it.key], 'sys');
      }],
      [/^if you have (NW) or more life, (.+)$/, (m) => {
        if (s.players[ctrl].life >= N(m[1], it)) applyEffects(s, it, m[2], src);
        else L(s, ctrl, `Condition de vie non remplie (${s.players[ctrl].life} PV).`, [it.key], 'sys');
      }],
      // « it deals N damage to target creature it's blocking » (Tinder Wall)
      [/^(?:it|CARDNAME) deals (NW) damage to target creature (?:it's blocking|blocking it)$/, (m) => {
        const t = tCard(); if (!t) return false;
        dealDamage(s, src, ctrl, { id: t.id }, N(m[1], it));
      }],
      // « one or two target creatures can't block this turn » (Untimely Malfunction)
      [/^(?:one or two )?target creatures? can't block this turn$/, () => {
        const list = (it.targets || []).map((t) => t && t.id && s.cards[t.id] && zoneOf(s, t.id) === 'battlefield' ? s.cards[t.id] : null).filter(Boolean);
        if (!list.length) return false;
        for (const c of list) c.kwTemp = Object.assign({}, c.kwTemp, { cantBlock: true });
        L(s, ctrl, `${list.length} créature(s) ne peuvent pas bloquer ce tour.`, list.map((c) => c.key));
      }],
      // « creatures without flying can't block this turn » (Sundering Eruption)
      [/^creatures without flying can't block this turn$/, () => {
        let n = 0; for (const c of bfCards(s)) if (isCreature(s.db, c) && !kwOf(s, c).flying) { c.kwTemp = Object.assign({}, c.kwTemp, { cantBlock: true }); n++; }
        L(s, ctrl, `${n} créature(s) sans le vol ne peuvent pas bloquer ce tour.`, []);
      }],
      // « each opponent with no cards in hand loses N life » (Tinybones, Trinket Thief)
      [/^(?:each opponent|each player) with no cards in hand loses (NW) life$/, (m) => {
        const who = /each player/.test(m[0]) ? living(s) : opps;
        let n = 0;
        for (const q of who) if (!s.players[q].zones.hand.length) { loseLife(s, q, N(m[1], it)); n++; }
        L(s, ctrl, `${n} joueur(s) sans carte en main perdent ${N(m[1], it)} PV.`, [], 'life');
      }],
      // « they lose half their life, rounded up » (Unstoppable Slasher)
      [/^(?:they|that player) loses? half (?:their|his or her) life,? rounded up$/, () => {
        const q = it.ctxPid || (lastC && lastC.ctrl); if (!q || !s.players[q]) return false;
        const n = Math.ceil(s.players[q].life / 2); loseLife(s, q, n);
        L(s, q, `${pn(s, q)} perd la moitié de ses PV (${n}).`, [], 'life');
      }],
      // « it deals that much damage to each other opponent » (Super State)
      [/^it deals that much damage to each other opponent$/, () => {
        const n = it.dmg; if (!n) return false;
        for (const q of opps) dealDamage(s, src, ctrl, { pid: q }, n);
      }],
      // Cour de l'ambition : « each opponent loses N life unless they discard a card »
      [/^(?:each opponent|that player|target opponent) loses? NW life unless (?:they|that player) discards? (a card|NW cards?)$/, (m) => {
        const n = N(m[1], it);
        const who = /^each opponent/.test(m[0]) ? opps : [it.ctxPid || s.turn.pid].filter(Boolean);
        for (const q of who) {
          if (s.players[q].zones.hand.length) addAsk(s, q, `${pn(s, q)} : défausser ${/^a card$/i.test(m[2]) ? 'une carte' : N(m[2].replace(/ cards?$/i, ''), it) + ' carte(s)'} pour éviter ${n} PV perdus ?`, { op: 'discardOr', pid: q, n, nc: /^a card$/i.test(m[2]) ? 1 : N(m[2].replace(/ cards?$/i, ''), it) }, it.key);
          else { loseLife(s, q, n); L(s, q, `${pn(s, q)} perd ${n} PV (aucune carte à défausser).`, [], 'life'); }
        }
      }],
      // Ardenn : « attach any number of Auras and Equipment you control to target permanent or player »
      [/^attach any number of (auras? and equipment|equipment and auras?|auras?|equipment) you control to target (?:permanent(?: or player)?|creature|player)$/i, (m) => {
        const wantA = /aura/i.test(m[1]), wantE = /equipment/i.test(m[1]);
        const list = bfCards(s).filter((o) => {
          if (o.ctrl !== ctrl) return false;
          const ty = info(s.db, o).type;
          return (wantA && /\bAura\b/.test(ty)) || (wantE && /\bEquipment\b/.test(ty));
        });
        const t = nextT(); if (!t) return false;
        const host = t.id ? s.cards[t.id] : null;
        if (host) { for (const o of list) o.attachedTo = host.id; L(s, ctrl, `${list.length} aura(s)/équipement(s) attaché(s) à §0.`, [host.key]); }
        else L(s, ctrl, `Attachement à un joueur impossible : aucune cible valide.`, [], 'warn');
      }],
      // Famished Worldsire : « put any number of land cards from among them onto the battlefield tapped »
      [/^put any number of land cards from among them onto the battlefield tapped$/, () => {
        if (!lastEx || !lastEx.length) return false;
        let k = 0;
        for (const id of lastEx.slice()) { const c = s.cards[id]; if (c && isType(s.db, c, 'Land')) { St().moveCard(s, ctrl, id, { zone: 'battlefield', pid: ctrl }, true); c.tapped = true; k++; } }
        L(s, ctrl, `${k} terrain(s) mis(es) sur le champ de bataille engagé(s).`, []);
      }],
      // « draw a card if you control that creature » / « If you don't control it, its controller loses 1 life »
      [/^draw a card if you control that creature$/, () => {
        const c0 = (it.ctxId && s.cards[it.ctxId]) || (it.targets || []).map((x) => s.cards[x.id]).filter(Boolean)[0];
        if (!c0) return false;
        if (c0.ctrl !== ctrl) return true; // c'est l'autre phrase qui s'applique
        St().draw(s, ctrl, 1); L(s, ctrl, `§0 pioche une carte (tu contrôles la créature).`, [c0.key], 'draw');
      }],
      [/^if you don't control it, its controller loses? NW life$/, (m) => {
        const n = N(m[1], it);
        const c0 = (it.ctxId && s.cards[it.ctxId]) || (it.targets || []).map((x) => s.cards[x.id]).filter(Boolean)[0];
        if (!c0 || c0.ctrl === ctrl) return true;
        loseLife(s, c0.ctrl, n); L(s, c0.ctrl, `${pn(s, c0.ctrl)} perd ${n} PV (créature marquée).`, [c0.key], 'life');
      }],
      // « each opponent who can't loses N life » (Entropic Battlecruiser)
      [/^each opponent who can't loses? NW life$/, (m) => {
        const n = N(m[1], it);
        for (const q of opps) if (!s.players[q].zones.hand.length) { loseLife(s, q, n); L(s, q, `${pn(s, q)} ne peut pas défausser : ${n} PV perdus.`, [], 'life'); }
      }],
      // Braids : « each opponent may sacrifice a permanent of their choice that shares a card type with it »
      [/^each opponent may sacrifice a permanent of their choice that shares a card type with it$/, () => {
        const t = itCard() || (it.ctxId ? s.cards[it.ctxId] : null) || (it.targets || []).map((x) => s.cards[x.id]).filter(Boolean)[0];
        if (!t) return false;
        const TYPES = ['artifact', 'creature', 'enchantment', 'land', 'planeswalker', 'battle', 'instant', 'sorcery', 'kindred', 'tribal'];
        const words = (ty) => String(ty || '').toLowerCase().split(/[^a-z]+/).filter((w) => TYPES.includes(w));
        const ty = words(info(s.db, t).type);
        s.braidsNo = s.braidsNo || [];
        for (const q of opps) {
          const cands = bfCards(s).filter((o) => o.ctrl === q && words(info(s.db, o).type).some((w) => ty.includes(w)));
          if (!cands.length) { s.braidsNo.push(q); continue; }
          addAsk(s, q, `${pn(s, q)} : sacrifier un permanent partageant un type avec ${St().cardName(s, t)} ? (sinon 2 PV et un carte pour ${pn(s, ctrl)})`, { op: 'braidsSac', pid: q, ty, n: 2, ctrl }, t.key);
        }
      }],
      // Braids : « for each opponent who doesn't, that player loses 2 life and you draw a card »
      // (la phrase est coupée par le séparateur à « and you draw a card » : la pioche du 1er cas est faite par le motif générique)
      [/^for each opponent who doesn't, that player loses 2 life$/, () => {
        const list = s.braidsNo || []; s.braidsNo = [];
        for (const q of list) { loseLife(s, q, 2); L(s, q, `${pn(s, q)} ne peut pas sacrifier : 2 PV perdus.`, [], 'life'); }
        if (list.length > 1) { St().draw(s, ctrl, list.length - 1); L(s, ctrl, `§0 pioche ${list.length - 1} carte(s) de plus.`, []); }
      }],
      // « CARDNAME deals damage to each opponent equal to the number of tapped creatures that opponent controls »
      [/^(?:CARDNAME|it) deals damage to each opponent equal to the number of tapped creatures that opponent controls$/, () => {
        for (const q of opps) {
          const n = bfCards(s).filter((o) => o.ctrl === q && o.tapped && !o.phased && /\bCreature\b/.test(info(s.db, o).type)).length;
          if (n > 0) { dealDamage(s, src, ctrl, { pid: q }, n); L(s, q, `${pn(s, q)} contrôle ${n} créature(s) engagée(s) : ${n} blessure(s).`, [], 'damage'); }
        }
      }],
      // Tout ne sera qu'un : « deals that much damage to target opponent, creature an opponent controls, or planeswalker… »
      [/^(?:CARDNAME|it) deals that much damage to target opponent, creature an opponent controls, or planeswalker an opponent controls$/, () => {
        const n = it.dmg; if (!n) return false;
        const t = nextT(); if (!t) return false;
        if (t.pid) dealDamage(s, src, ctrl, { pid: t.pid }, n);
        else if (t.id) dealDamage(s, src, ctrl, { id: t.id }, n);
        else return false;
        L(s, ctrl, `§0 inflige ${n} blessure(s) (marqueurs posés).`, [src ? src.key : it.key]);
      }],
      // Drakuseth : « deals 4 damage to any target and 3 damage to each of up to two other targets »
      [/^(?:CARDNAME|it) deals NW damage to any target and NW damage to each of up to (one|two|three) other targets$/, (m) => {
        const n1 = N(m[1], it), n2 = N(m[2], it), k = N(m[3], it) || 1;
        const t1 = nextT(); if (!t1) return false;
        dealDamage(s, src, ctrl, t1, n1);
        for (let j = 0; j < k; j++) { const t = nextT(); if (!t || (!t.id && !t.pid)) break; dealDamage(s, src, ctrl, t, n2); }
        L(s, ctrl, `§0 inflige ${n1} puis ${n2} blessure(s) à ${1 + k} cible(s).`, [src ? src.key : it.key]);
      }],
      // Eldritch Evolution / Nissa : « put that card onto the battlefield » (carte exilée par la phrase précédente)
      [/^put that card onto the battlefield$/, () => {
        const id = (lastEx || [])[0]; if (!id) return false;
        const c = s.cards[id]; if (!c) return false;
        St().moveCard(s, ctrl, id, { zone: 'battlefield', pid: it.ctxPid || ctrl }, true);
        L(s, ctrl, `§0 arrive sur le champ de bataille.`, [c.key]);
      }],
      // Dragon de feu de bûcher : « it deals that much damage to each creature that player controls »
      [/^(?:it|CARDNAME) deals that much damage to each creature (?:that player|they|target player) controls$/, () => {
        const n = it.dmg; const q = it.ctxPid;
        if (!n || !q) return false;
        let k = 0;
        for (const c of creaturesOf(q)) { dealDamage(s, src, ctrl, { id: c.id }, n); k++; }
        L(s, ctrl, `§0 inflige ${n} blessure(s) à ${k} créature(s) de ${pn(s, q)}.`, [src ? src.key : it.key]);
      }],
      // Aracnir de toile de chaîne : « it deals N damage to target creature with flying an opponent controls »
      [/^(?:it|CARDNAME) deals NW damage to target creature with ([a-z ]+) an opponent controls$/, (m) => {
        const n = N(m[1], it); const c = tCard(); if (!c) return false;
        const filt = m[2].trim().toLowerCase();
        const okF = KW.includes(filt) ? !!kwOf(s, c)[filt] : matchF(s, c, m[2]);
        if (!okF) { L(s, ctrl, `§0 n’a pas « ${m[2]} » : aucune blessure.`, [c.key], 'warn'); return; }
        dealDamage(s, src, ctrl, { id: c.id }, n);
        L(s, ctrl, `§0 inflige ${n} blessure(s) à §1.`, [src ? src.key : it.key, c.key]);
      }],
      // Maître d'armes (Fighter Class) : « up to one target creature blocks it this combat if able »
      [/^up to one target creature blocks it this combat if able$/, () => {
        const c = tCard(); if (!c) return false;
        c.mustBlockT = it.ctxId || (src && src.id) || null;
        L(s, ctrl, `§0 doit bloquer ce combat si possible.`, [c.key]);
      }],
      // Chevalier de la fleur blanche : « if an opponent controls more lands than you, you may search … »
      [/^if an opponent controls more lands than you, you may search your library for (?:a|an) (.+?) card, put it onto the battlefield( tapped)?$/, (m) => {
        const mineL = s.players[ctrl].zones.battlefield.filter((id) => s.cards[id] && isType(s.db, s.cards[id], 'Land')).length;
        const more = living(s).some((q) => q !== ctrl && s.players[q].zones.battlefield.filter((id) => s.cards[id] && isType(s.db, s.cards[id], 'Land')).length > mineL);
        if (!more) { L(s, ctrl, `Aucun adversaire ne contrôle plus de terrains : pas de recherche.`, [], 'sys'); return; }
        startSearch(s, ctrl, `you may search your library for a ${m[1]} card, put it onto the battlefield${m[2] ? ' tapped' : ''}`, it);
      }],
      // « It / target attacking creature can't be blocked this turn » (Jin Sakai, Kamiz)
      [/^(?:it|that creature|target attacking creature|target creature) can't be blocked this turn$/, (m) => {
        const c = /^target/.test(m[0]) ? tCard() : refCard();
        if (!c) return false;
        c.kwTemp = Object.assign({}, c.kwTemp, { unblockable: true });
        L(s, ctrl, `§0 ne peut pas être bloquée ce tour-ci.`, [c.key]);
      }],
      // Ninja de la lame silencieuse / Shinobi déchu : regarder la main d'un joueur, il exile le dessus de sa bibliothèque
      [/^look at (?:that player's|target player's|their) hand$/, () => {
        const q = it.ctxPid || tPlayer(); if (!q || !s.players[q]) return false;
        s.players[ctrl].peek = s.players[q].zones.hand.slice();
        L(s, ctrl, `${pn(s, ctrl)} regarde la main de ${pn(s, q)} (${s.players[q].zones.hand.length} carte(s)).`, [], 'sys');
      }],
      [/^(?:that player|they|target player) exiles? the top NW cards? of (?:their|his or her) library$/, (m) => {
        const q = it.ctxPid || tPlayer(); if (!q) return false;
        const n = N(m[1], it); lastEx = [];
        for (let k = 0; k < n && s.players[q].zones.library.length; k++) { const id = s.players[q].zones.library[0]; St().moveCard(s, ctrl, id, { zone: 'exile' }, true); lastEx.push(id); }
        if (lastEx.length) L(s, ctrl, `${pn(s, q)} exile ${lastEx.length} carte(s) du dessus de sa bibliothèque${lastEx.length ? ' : ' + lastEx.map((_, k) => '§' + k).join(', ') : ''}.`, lastEx.map((id) => s.cards[id].key));
      }],
      // « Until end of turn, you may play those cards without paying their mana costs » (Shinobi déchu)
      [/^(?:until end of turn, )?you may (?:play|cast) (?:it|them|that card|those cards|the exiled cards?) without paying (?:their|its) mana costs?(?: until end of turn)?$/, () => {
        if (!lastEx || !lastEx.length) return false;
        for (const id of lastEx) { const c = s.cards[id]; if (c) c.mayPlay = { pid: ctrl, until: 'turn', n: s.turn ? s.turn.n : 0, free: true, land: true }; }
        L(s, ctrl, `${pn(s, ctrl)} peut jouer ${lastEx.length > 1 ? 'ces cartes' : 'cette carte'} sans payer leur coût ce tour-ci (affichée à côté de sa main).`, [], 'sys');
      }],
      // Akiri : « Unattach an Equipment from a creature you control »
      [/^unattach an equipment from a creature you control$/, () => {
        const eq = bfCards(s).filter((o) => o.ctrl === ctrl && o.attachedTo && s.cards[o.attachedTo] && isCreature(s.db, s.cards[o.attachedTo]));
        if (!eq.length) { L(s, ctrl, `Aucun équipement attaché à une de tes créatures.`, [], 'warn'); return; }
        if (eq.length === 1) { ldetach(s, ctrl, eq[0]); return; }
        addPick(s, ctrl, `Quel équipement détacher ?`, eq.map((o) => o.id), { op: 'detach' }, it.key, null, eq.map((o) => St().cardName(s, o)));
      }],
      // Filou serviable : « target opponent gains control of CARDNAME »
      [/^target opponent gains control of CARDNAME$/, () => {
        const q = tPlayer() || opps[0]; const c = self(); if (!q || !c) return false;
        c.ctrl = q;
        L(s, ctrl, `§0 passe sous le contrôle de ${pn(s, q)}.`, [c.key]);
      }],
      // Hurleur de bois hanté : révéler un permanent face cachée, puis le retourner si c'est une créature
      [/^reveal target face-down permanent$/, () => {
        const c = tCard(); if (!c) return false;
        L(s, ctrl, `§0 est révélée (elle était face cachée).`, [c.key]);
      }],
      // « turn CARDNAME face down » (Quénar espiègle) : la créature redevient une 2/2 face cachée
      [/^turn cardname face down\.?$/i, () => {
        const c0 = self(); if (!c0) return false;
        c0.faceDown = true; c0.manifested = false; c0.cloaked = false;
        L(s, ctrl, `§0 est retournée face cachée (2/2 sans nom).`, [c0.key]);
      }],
      [/^if it's a creature card, you may turn it face up$/, () => {
        const c = itCard(); if (!c) return false;
        if (!c.faceDown) return;
        if (!isCreature(s.db, c)) { L(s, ctrl, `§0 n’est pas une carte de créature : elle reste face cachée.`, [c.key], 'sys'); return; }
        addAsk(s, ctrl, `${St().cardName(s, src || { key: it.key })} : retourner §0 face visible ?`, { op: 'turnUp', id: c.id }, c.key);
      }],
      // « target attacking Rat you control gains deathtouch until end of turn » (Totentanz, Swarm Piper)
      [/^(?:another )?target (?:attacking )?(?:[a-z]+ )?you control gains? ([a-z ,' -]+?) until end of turn$/, (m) => {
        const c = tCard(); if (!c) return false;
        const ks = m[1].toLowerCase().replace(/ and /g, ',').split(/,\s*/).filter(Boolean);
        grantKw(c, ks.join(', ')); L(s, ctrl, `§0 gagne ${m[1]} jusqu'à la fin du tour.`, [c.key]);
      }],
      [/^(?:it|that creature|CARDNAME|that token) gains? ([a-z' -]+?)(?: until end of turn)?$/, (m) => {
        const c = refCard() || self(); if (!c) return false;
        const kw = {};
        for (const w of m[1].split(/,? and |, /).map((x) => x.trim())) {
          const k = KW.find((x) => x === w || w.startsWith(x + ' '));
          if (!k) return false;
          kw[k] = true;
        }
        c.kwTemp = Object.assign({}, c.kwTemp, kw);
        L(s, ctrl, `§0 gagne ${m[1]}${/until end/i.test(m[0]) ? ' jusqu’à la fin du tour' : ''}.`, [c.key]);
      }],
      // Rev, extracteur de dîme : regarder le dessus de la bibliothèque d'un adversaire, puis l'exiler face cachée
      [/^look at the top card of (?:that player's|an opponent's|their) library$/, () => {
        const q = it.ctxPid || opps[0]; if (!q || !s.players[q]) return false;
        const id = s.players[q].zones.library[0]; if (!id) return false;
        s.players[ctrl].peek = [id];
        L(s, ctrl, `${pn(s, ctrl)} regarde la carte du dessus de la bibliothèque de ${pn(s, q)}.`, [], 'sys');
      }],
      [/^exile it face down$/, () => {
        const id = ((s.players[ctrl].peek || [])[0]);
        if (!id || !s.cards[id]) return false;
        St().moveCard(s, ctrl, id, { zone: 'exile' }, true);
        s.cards[id].faceDown = true; s.players[ctrl].peek = [];
        L(s, ctrl, `§0 est exilée face cachée.`, [s.cards[id].key]);
      }],
      // Rempart martial : « destroy all other creatures »
      [/^destroy all other creatures$/, () => {
        let n = 0;
        for (const c of creaturesOf()) if (!src || c.id !== src.id) { destroy(s, c.id, ctrl); n++; }
        it.destroyed = (it.destroyed || 0) + n;
      }],
      // Ob Nixilis : « you gain 1 life for each creature destroyed this way »
      [/^you gain NW life for each creature destroyed this way$/, (m) => {
        const k = N(m[1], it) * (it.destroyed || 0);
        if (!k) { L(s, ctrl, `Aucune créature détruite : aucun PV gagné.`, [], 'sys'); return; }
        gainLife(s, ctrl, k); L(s, ctrl, `${pn(s, ctrl)} gagne ${k} PV (${it.destroyed} créature(s) détruite(s)).`, [], 'life');
      }],
      [/^untap all creatures you control$/,() => { for (const o of bfCards(s)) if (o.ctrl === ctrl && isCreature(s.db, o)) o.tapped = false; L(s, ctrl, `${pn(s, ctrl)} dégage ses créatures.`); }],
      [/^(?:you )?discover (NW|x)$/, (m) => revealUntil(s, ctrl, N(m[1], it), it.key, 'discover')],
      [/^(?:that token|those tokens|the tokens?) gains? ([a-z ,]+?)(?: until end of turn)?$/, (m) => {
        if (!lastTok || !lastTok.length) return false;
        for (const id of lastTok) { const t = s.cards[id]; if (!t) continue; if (/until end of turn/i.test(m[0])) grantKw(t, m[1]); else { t.permKw = Object.assign({}, t.permKw); for (const k of kwList(m[1])) t.permKw[k] = true; } }
      }],
      [/^its controller creates NW (\d+)\/(\d+) ([a-z ]+?) (?:artifact )?creature tokens?(?: with (.+?))?$/, (m) => {
        if (!lastC) return false; makeTokens(s, lastC.ctrl, tokenData(N(m[1], it), m[2], m[3], m[4], m[5] && 'with ' + m[5]), N(m[1], it));
      }],
      [/^(target creature|CARDNAME)(?: with [a-z0-9 ]+?)? can't be blocked this turn$/, (m) => { const c = m[1] === 'CARDNAME' ? self() : tCard(); if (!c) return false; c.kwTemp = c.kwTemp || {}; c.kwTemp.unblockable = true; }],
      // « Until end of turn, target creature with defender gains haste, can attack as though it didn't have defender, and assigns combat damage equal to its toughness… »
      [/^(?:until end of turn, )?(target creature|CARDNAME)(?: with [a-z]+)? ((?:gets [+-]\d+\/[+-]\d+|gains [a-z ]+?|can attack (?:this turn )?as though it didn't have defender|assigns combat damage equal to its toughness rather than its power)(?:,? (?:and )?(?:gets [+-]\d+\/[+-]\d+|gains [a-z ]+?|can attack (?:this turn )?as though it didn't have defender|assigns combat damage equal to its toughness rather than its power))*)(?: until end of turn| this turn)?$/, (m) => {
        const c = m[1] === 'CARDNAME' ? self() : tCard(); if (!c) return false; c.kwTemp = c.kwTemp || {};
        let g;
        if ((g = m[2].match(/gets ([+-]\d+)\/([+-]\d+)/))) c.mods = (c.mods || []).concat({ p: +g[1], t: +g[2] });
        if ((g = m[2].match(/gains ([a-z ]+?)(?:,|$| and )/))) grantKw(c, g[1]);
        if (/can attack/.test(m[2])) c.kwTemp.attackDef = true;
        if (/assigns combat damage/.test(m[2])) c.kwTemp.toughDmg = true;
      }],
      // « face-up nontoken creatures you control gain "…" until end of turn » (Whisperwood Elemental)
      [/^(face-up )?(nontoken )?creatures you control gain (.+?) until end of turn$/, (m) => {
        const txt = (String(m[3]).match(/"([^"]+)"/g) || []).map((x) => x.slice(1, -1));
        if (!txt.length) return false;
        const cs = bfCards(s).filter((c) => c.ctrl === ctrl && isCreature(s.db, c) && (!m[1] || !c.faceDown) && (!m[2] || !(c.token || c.isToken)));
        for (const c of cs) c.grantTmp = (c.grantTmp || []).concat(txt);
        if (cs.length) L(s, ctrl, `${cs.length === 1 ? 'Une créature gagne' : cs.length + ' créatures gagnent'} la capacité citée jusqu'à la fin du tour.`, cs.map((c) => c.key));
      }],
      // « target creature you control gets +1/+0, gains "…" and can attack as though it didn't have defender until end of turn » (The Pride of Hull Clade)
      [/^target creature you control gets ([+-]\d+)\/([+-]\d+), gains "(.+?),?" and can attack as though it didn['’]t have defender until end of turn$/, (m) => {
        const c = tCard(); if (!c) return false;
        c.mods = (c.mods || []).concat({ p: +m[1], t: +m[2] });
        c.grantTmp = (c.grantTmp || []).concat([m[3]]);
        c.kwTemp = Object.assign({}, c.kwTemp, { attackDef: true });
        L(s, ctrl, `§0 gagne ${m[1]}/${m[2]}, la capacité citée et peut attaquer malgré le défenseur jusqu'à la fin du tour.`, [c.key]);
      }],
      [/^it (?:gains ([a-z ,]+?)|gets ([+-]\d+)\/([+-]\d+)) until end of turn$/, (m) => {
        const c = itCard(); if (!c) return false;
        if (m[1]) grantKw(c, m[1]); else c.mods = (c.mods || []).concat({ p: +m[2], t: +m[3] });
      }],
      [/^it deals NW damage to (?:any target|target (?:creature|player|opponent|planeswalker)(?: or (?:creature|player|planeswalker))*)$/, (m) => {
        const c = itCard() || src; const t = nextT(); if (!t) return false; dealDamage(s, c, ctrl, t, N(m[1], it));
      }],
      [/^put (a|an|one|two|three|\d+) ([a-z]+) counters? on CARDNAME$/, (m) => { const c = self(); if (!c) return false; c.counters[m[2]] = (c.counters[m[2]] || 0) + N(m[1], it); }],
      [/^(?:you )?draw that many cards$/, () => { const n = it.ctxN != null ? it.ctxN : it.dmg; if (n == null) return false; St().draw(s, ctrl, n); }],
      [/^(?:you )?create that many (treasure|food|clue|blood) tokens$/, (m) => {
        const n = it.dmg != null ? it.dmg : it.ctxN; if (n == null) return false;
        makeTokens(s, ctrl, Object.assign({ key: 'tok:named:' + m[1].toLowerCase(), power: null, toughness: null, img: null }, NAMED_TOKENS[m[1].toLowerCase()]), n);
      }],
      [/^(other )?(creatures|permanents) you control gain ([a-z ,]+?) until end of turn$/, (m) => {
        for (const c of bfCards(s)) if (c.ctrl === ctrl && !(m[1] && c === src) && (m[2] === 'permanents' || isCreature(s.db, c))) grantKw(c, m[3]);
      }],
      [/^creatures (?:defending player|your opponents|target (?:player|opponent)) controls? get ([+-]\d+)\/([+-]\d+) until end of turn$/, (m) => {
        for (const c of creaturesOf()) if (c.ctrl !== ctrl) c.mods = (c.mods || []).concat({ p: +m[1], t: +m[2] });
      }],
      [/^destroy all (non-?)?([a-z]+) creatures$/, (m) => { for (const c of creaturesOf()) if (matchF(s, c, (m[1] ? 'non' : '') + m[2]) || (m[1] && !matchF(s, c, m[2]))) destroy(s, c.id, ctrl); }],
      [/^spend this mana only .+$/, () => {}],
      // Klauth : le mana produit ne se vide pas à la fin des étapes et des phases
      [/^(?:until end of turn, )?you don['’]t lose this mana .+?(?: until end of turn)?$/, () => {
        const pp = s.players[ctrl]; if (!pp || !s.turn) return false;
        pp.keepMana = s.turn.n; L(s, ctrl, `${pn(s, ctrl)} garde son mana non dépensé jusqu'à la fin du tour.`);
      }],
      [/^(?:you )?become the monarch$/, () => setMonarch(s, ctrl)],
      [/^target (?:player|opponent) becomes the monarch$/, () => { const t = tPlayer(); if (!t) return false; setMonarch(s, t); }],
      [/^(?:you )?take the initiative$/, () => takeInitiative(s, ctrl)],
      // « if you haven't completed Tomb of Annihilation, … » (Acererak the Archlich)
      [/^if you haven't completed ([a-z'’ ]+?), (.+)$/, (m) => {
        const k = dungeonBy(m[1]);
        if (!k) return false;
        if ((s.players[ctrl].doneKeys || {})[k]) L(s, ctrl, `${DUNGEONS[k].name} est déjà terminé : rien ne se passe.`, [it.key], 'sys');
        else applyEffects(s, it, m[2], src);
      }],
      [/^return CARDNAME to (?:its|their) owner's hand(?: and (.+))?$/, (m) => {
        const c = self() || (src && s.cards[src.id]); if (!c) return false;
        St().moveCard(s, c.owner, c.id, { zone: 'hand' }, true);
        L(s, c.owner, `§0 revient dans la main de son propriétaire.`, [c.key]);
        if (m[1]) applyEffects(s, it, m[1], src); // la suite est restée collée (même phrase)
      }],
      [/^(?:you )?venture into the dungeon(?: NW times?)?$/, (m) => { for (let k = 0; k < (m[1] ? N(m[1], it) : 1); k++) venture(s, ctrl); }],
      [/^(?:you )?venture into undercity$/, () => venture(s, ctrl, 'undercity')],
      [/^(?:you )?get the city's blessing$/, () => checkAscend(s, ctrl, true)],
      [/^(?:you )?draws? NW cards?$/, (m) => { St().draw(s, ctrl, N(m[1], it)); }],
      [/^target (?:player|opponent) draws NW cards?$/, (m) => { const t = tPlayer(); if (!t) return false; St().draw(s, t, N(m[1], it)); }],
      [/^each player draws NW cards?$/, (m) => { for (const q of living(s)) St().draw(s, q, N(m[1], it)); }],
      [/^(?:you )?gain NW life$/, (m) => gainLife(s, ctrl, N(m[1], it))],
      [/^target player gains NW life$/, (m) => { const t = tPlayer(); if (!t) return false; gainLife(s, t, N(m[1], it)); }],
      [/^(?:you )?lose NW life$/, (m) => { loseLife(s, ctrl, N(m[1], it)); }],
      [/^each opponent loses NW life$/, (m) => { for (const q of opps) { loseLife(s, q, N(m[1], it)); lifeLost += N(m[1], it); } }],
      // Archifende du désespoir : « each opponent loses life equal to the life that player lost this turn »
      [/^each opponent loses life equal to the life (?:that player|they) lost this turn$/, () => {
        for (const q of opps) { const k = (pst(s, q).lost || 0); if (k > 0) { loseLife(s, q, k); L(s, q, `${pn(s, q)} perd ${k} PV (vie perdue ce tour-ci).`, [], 'life'); } }
      }],
      [/^(?:that player|they|that opponent|defending player) loses? NW life$/, (m) => { const q = it.ctxPid || (lastC && lastC.ctrl); if (!q || !s.players[q]) return false; loseLife(s, q, N(m[1], it)); lifeLost += N(m[1], it); L(s, ctrl, `${pn(s, q)} perd ${N(m[1], it)} PV.`, [], 'life'); }],
      // « Pay {3} » (après un « you may … ») : on paie, sinon le reste ne se fait pas
      [/^pay ((?:\{[^}]+\})+)$/, (m) => {
        const plan = planPay(s, ctrl, m[1], 0, 0);
        if (!plan.ok) { L(s, ctrl, `${pn(s, ctrl)} ne peut pas payer ${m[1]} : l'effet ne se fait pas.`, [], 'sys'); stop = true; return; }
        const paid = execPay(s, ctrl, plan); L(s, ctrl, `${pn(s, ctrl)} paie ${m[1]}${paid && paid.length ? ' — engage : ' + paid.join(', ') : ''}.`);
      }],
      [/^pay (\d+) life$/, (m) => { loseLife(s, ctrl, +m[1]); paidLife(s, ctrl, +m[1]); L(s, ctrl, `${pn(s, ctrl)} paie ${m[1]} PV.`, [], 'life'); }],
      // « All creatures get -X/-X until end of turn » (Déluge toxique)
      [/^all (other )?creatures get ([+-](?:\d+|X))\/([+-](?:\d+|X)) until end of turn$/, (m) => {
        const v = (x) => (/X/.test(x) ? (x[0] === '-' ? -1 : 1) * (it.x || 0) : +x);
        for (const c of creaturesOf()) if (!(m[1] && src && c.id === src.id)) c.mods = (c.mods || []).concat({ p: v(m[2]), t: v(m[3]) });
      }],
      // « Put two cards from your hand on top of your library in any order » (Brainstorm) : la dernière choisie finit au-dessus
      [/^(?:then )?put (a|one|two|three|NW) cards? from your hand on top of your library(?: in any order)?$/, (m) => {
        const n = Math.min(N(m[1] === 'a' ? 'one' : m[1], it), s.players[ctrl].zones.hand.length); if (n > 0) startZonePick(s, ctrl, { what: 'card', n, dest: 'top', zone: 'hand' }, it);
      }],
      // « Each non-Vampire creature gets -X/-X until end of turn » (Olivia's Wrath) / « Each Goblin creature gets +1/+0 … »
      [/^each (non-)?([a-z]+ )?creature gets ([+-]\d+)\/([+-]\d+) until end of turn$/, (m) => {
        for (const c of creaturesOf()) if (!m[2] || matchF(s, c, m[2].trim()) === !m[1]) c.mods = (c.mods || []).concat({ p: +m[3], t: +m[4] });
      }],
      // « Untap up to three lands » (Recherche frénétique…)
      [/^untap (?:up to )?(NW) (lands|creatures|permanents|artifacts)(?: you control)?$/, (m) => {
        const T = { lands: 'Land', creatures: 'Creature', artifacts: 'Artifact' }[m[m.length - 1]]; const n = N(m[1], it);
        const cands = bfCards(s).filter((c) => c.ctrl === ctrl && c.tapped && (!T || isType(s.db, c, T)));
        if (!cands.length) { L(s, ctrl, `Aucun permanent engagé à dégager.`, [], 'sys'); return; }
        // « jusqu'à N » : le joueur choisit lesquels (le jeu ne choisit pas à sa place)
        if (cands.length <= n) { for (const c of cands) c.tapped = false; L(s, ctrl, `${pn(s, ctrl)} dégage ${cands.length} ${m[m.length - 1] === 'lands' ? 'terrain(s)' : 'permanent(s)'}.`); return; }
        addMulti(s, ctrl, `${St().cardName(s, src || { key: m[0] })} : choisis jusqu’à ${n} ${m[m.length - 1] === 'lands' ? 'terrain(s)' : 'permanent(s)'} à dégager.`,
          cands.map((c) => ({ v: c.id, key: c.key, label: St().cardName(s, c), sel: false })),
          { op: 'fgCard', n, untap: true, mand: false, mem: false, it, srcId: src ? src.id : null }, src ? src.key : null);
      }],
      [/^\/\/$/, () => {}],
      // Réanimation, Nourrir l'essaim : « You lose life equal to that card's / that permanent's mana value »
      // Imposture de l'imp : « that spell's mana value » (le sort ciblé sur la pile)
      [/^you lose life equal to (?:that|the exiled|the destroyed) (?:card|permanent|creature|spell)'s mana value$/, () => {
        const p = s.players[ctrl];
        if (p.search && p.search.zone) { p.search.loseMV = true; return; }
        let key = lastC && lastC.key ? lastC.key : null;
        if (!key) { // cible = sort sur la pile
          const t = it.targets.find((x) => x.sid);
          const sp = t && s.stack.find((y) => y.sid === t.sid);
          key = sp ? sp.key : null;
        }
        if (!key) return false;
        const mv = (s.db[key] || {}).cmc || 0; loseLife(s, ctrl, mv); L(s, ctrl, `${pn(s, ctrl)} perd ${mv} PV (valeur de mana de §0).`, [key], 'life');
      }],
      // « Destroy all nonland permanents your opponents control »
      [/^destroy all (nonland permanents|creatures|artifacts|enchantments|permanents) (?:your opponents control|you don't control)$/, (m) => {
        const T = { creatures: 'Creature', artifacts: 'Artifact', enchantments: 'Enchantment' }[m[1]];
        for (const c of bfCards(s)) if (c.ctrl !== ctrl && (T ? isType(s.db, c, T) : m[1] === 'permanents' || !isType(s.db, c, 'Land'))) destroy(s, c.id, ctrl);
      }],
      [/^(?:a creature destroyed this way|they|it) can't be regenerated$/, () => {}],
      // « Each player discards their hand » (Moulin à vent…)
      [/^(each player|each opponent|you|target player) discards? (?:their|your|his or her) hand$/, (m) => {
        const w = m[1].toLowerCase();
        const who = w === 'each player' ? living(s) : w === 'each opponent' ? opps : w === 'you' ? [ctrl] : [tPlayer()].filter(Boolean);
        it.discMax = 0; it.discBy = {};
        for (const q of who) { const h = s.players[q].zones.hand.slice(); it.discMax = Math.max(it.discMax, h.length); it.discBy[q] = h.length; for (const id of h) { St().moveCard(s, q, id, { zone: 'graveyard' }, true); fire(s, 'oppdiscard', { pid: q, card: s.cards[id] }); } L(s, q, `${pn(s, q)} défausse sa main (${h.length} carte(s)).`); }
      }],
      // Windfall : « each player draws cards equal to the greatest number of cards a player discarded this way »
      [/^(?:then )?(?:each player )?draws? cards equal to the greatest number of cards a player discarded this way$/, () => { if (it.discMax == null) return false; for (const q of living(s)) St().draw(s, q, it.discMax); L(s, ctrl, `Chaque joueur pioche ${it.discMax} carte(s).`); }],
      // Sombre marché : « each player draws that many cards minus one » (chacun selon SA défausse)
      [/^(?:then )?each player draws that many cards minus one$/, () => {
        if (!it.discBy) return false;
        for (const q of living(s)) { const n = Math.max(0, (it.discBy[q] || 0) - 1); if (n) St().draw(s, q, n); }
        L(s, ctrl, `Chaque joueur pioche une carte de moins qu'il n'en a défaussé.`);
      }],
      [/^each opponent draws NW cards?$/, (m) => { for (const q of opps) St().draw(s, q, N(m[1], it)); }],
      // Mortuary Mire : « put target creature card from your graveyard on top of your library »
      [/^put (?:up to one )?target ((?:[a-z-]+ )*?)card from your graveyard on top of your library$/, (m) => {
        startZonePick(s, ctrl, { what: m[1].trim() || 'creature', n: 1, dest: 'top' }, it);
      }],
      // Rakdos Charm : « each creature deals 1 damage to its controller »
      [/^each creature deals NW damage to its controller$/, (m) => {
        const n = N(m[1], it);
        for (const c of creaturesOf()) dealDamage(s, c, c.ctrl, { pid: c.ctrl }, n);
      }],
      // Mobilisation (Mob Rule) : « untap those creatures »
      [/^(?:then )?untap those creatures$/, () => {
        const ids = (lastEx && lastEx.length ? lastEx : []).concat((it.targets || []).filter((t) => t.id).map((t) => t.id));
        let k = 0;
        for (const id of ids) { const c = s.cards[id]; if (c && zoneOf(s, id) === 'battlefield') { c.tapped = false; k++; } }
        if (!k) { for (const c of bfCards(s)) if (c.ctrl === ctrl) c.tapped = false; }
        L(s, ctrl, `Les créatures sont dégagées${k ? '' : ' (les tiennes)'}.`, []);
      }],
      [/^(?:put|return) (target (?:creature|permanent|nonland permanent|artifact|enchantment|land)|it|that creature) (?:on the bottom of|into) (?:its|their) owner's library$/, (m) => {
        const c = /^target/.test(m[1]) ? tCard() : itCard(); if (!c) return false;
        St().moveCard(s, c.ctrl, c.id, { zone: 'library', pos: 'bottom' }, true);
        L(s, ctrl, `§0 est mis(e) au-dessous de la bibliothèque de son propriétaire.`, [c.key]);
      }],
      // « Put CARDNAME into its owner's library seventh from the top » (Approche du second soleil, Bontu)
      [/^(?:otherwise, )?put (?:CARDNAME|it|her|him|them) into (?:its|her|his|their) owner's library (second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth) from the top$/, (m) => {
        const ord = { second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 }[m[1].toLowerCase()] || 0;
        const c = self() || itCard(); if (!c || !ord) return false;
        St().moveCard(s, c.ctrl, c.id, { zone: 'library', pos: ord - 1 }, true);
        L(s, ctrl, `§0 est placé(e) en ${ord}ᵉ position depuis le dessus de la bibliothèque de son propriétaire.`, [c.key]);
      }],
      // « Shuffle CARDNAME into its owner's library » (Zéniths)
      [/^shuffle CARDNAME into its owner's library$/, () => {
        const c = src && s.cards[src.id]; if (!c) return false;
        const done = () => { const l = St().locate(s, c.id); if (l) s.players[l.pid].zones[l.zone].splice(l.i, 1); s.players[c.owner].zones.library.push(c.id); St().shuffleLib(s, c.owner); };
        if (St().locate(s, c.id)) done(); else { s.players[c.owner].zones.library.push(c.id); St().shuffleLib(s, c.owner); }
        L(s, ctrl, `§0 est mélangé(e) dans la bibliothèque de son propriétaire.`, [c.key]);
      }],
      // « sacrifice another creature » (déclencheurs)
      [/^sacrifice (?:another|a|an) (creature|artifact|enchantment|land|permanent|nonland permanent)(?: you control)?$/, (m) => addChoice(s, ctrl, 'sacrifice', 1, m[1], reason)],
      // Arcane Denial : pioches retardées
      [/^(?:its controller|that player) may draw up to (NW) cards? at the beginning of the next turn's upkeep$/, (m) => { const q = it.ctxPid || (lastC && lastC.ctrl) || ctrl; s.delayed = (s.delayed || []).concat({ upkeep: true, draw: N(m[1], it), pid: q, key: it.key }); }],
      [/^(?:you )?draw (NW) cards? at the beginning of the next turn's upkeep$/, (m) => { s.delayed = (s.delayed || []).concat({ upkeep: true, draw: N(m[1], it), pid: ctrl, key: it.key }); }],
      [/^you may sacrifice a creature$/, () => { const cre = bfCards(s).filter((x) => x.ctrl === ctrl && isCreature(s.db, x)); if (!cre.length) return;
        addPick(s, ctrl, 'Sacrifier une créature ? (ou « Non »)', [...cre.map((x) => x.id), 'none'], { op: 'fgExploit', src: it.exploit ? it.srcId : null }, it.key, 0, [...cre.map((x) => St().cardName(s, x)), 'Non']); }],
      [/^each player loses NW life$/, (m) => { for (const q of living(s)) loseLife(s, q, N(m[1], it)); }],
      [/^target (?:player|opponent) loses NW life$/, (m) => { const t = tPlayer(); if (!t) return false; loseLife(s, t, N(m[1], it)); }],
      [/^(?:CARDNAME )?deals? NW damage to (?:any target|target (?:creature|player|opponent|planeswalker|battle)(?: or (?:creature|player|planeswalker|battle))*)$/, (m) => {
        const t = nextT(); if (!t) return false; dealDamage(s, src, ctrl, t, N(m[1], it));
      }],
      [/^(?:CARDNAME |this Class |it )?deals? NW damage to each opponent$/, (m) => { for (const q of opps) dealDamage(s, src, ctrl, { pid: q }, N(m[1], it)); }],
      // « Whenever an opponent draws a card, ~ deals 1 damage to them » (Razorkin Needlehead) : le joueur du déclencheur
      [/^(?:CARDNAME )?deals? NW damage to (?:them|that player)$/, (m) => { const q = it.ctxPid; if (!q || !s.players[q]) return false; dealDamage(s, src, ctrl, { pid: q }, N(m[1], it)); }],
      [/^(?:CARDNAME )?deals? NW damage to each player$/, (m) => { for (const q of living(s)) dealDamage(s, src, ctrl, { pid: q }, N(m[1], it)); }],
      // Way of the Necromancer : « empower Jace 2 » (texte Oracle seul) — jeton Jace créé au besoin
      [/^empower Jace (\d+)$/i, (m) => {
        const N = +m[1];
        const mine = () => bfCards(s).filter((c) => c.ctrl === ctrl && c.token && /\bPlaneswalker\b/.test(info(s.db, c).type) && /\bJace\b/.test(info(s.db, c).type));
        if (!mine().length) makeTokens(s, ctrl, { key: 'tok:empower:jace', name: 'Jace', nameFr: 'Jace', colors: 'U', type: 'Token Legendary Planeswalker — Jace', typeFr: 'Jeton planeswalker légendaire — Jace', text: '[-1]: Surveil 1.\n[-3]: Draw a card.', loyalty: '3' }, 1, false);
        const j = mine()[0];
        if (j) { const got = addCtr(s, j, FG_CTR.LOYALTY, N); L(s, ctrl, `§0 reçoit ${got} marqueur(s) loyauté (empower).`, [j.key]); }
      }],
      // Way of the Necromancer : « put a loyalty counter on each planeswalker you control »
      [/^put a loyalty counter on each planeswalker you control$/, () => {
        const pw = bfCards(s).filter((c) => c.ctrl === ctrl && /\bPlaneswalker\b/.test(info(s.db, c).type));
        for (const c of pw) addCtr(s, c, FG_CTR.LOYALTY, 1);
        if (pw.length) L(s, ctrl, `Un marqueur loyauté sur ${pw.length} planeswalker(s) (§0).`, [src ? src.key : null]);
      }],
      // Nissa, Leyline Tamer : « Then if this is the first time this ability has resolved this turn,
      // reveal … until you reveal a creature card » (une fois par tour)
      [/^if this is the first time this ability has resolved this turn, reveal cards from the top of your library until you reveal a creature card\.?$/i, () => {
        const src0 = src && s.cards[src.id]; const tn = s.turn ? s.turn.n : 0;
        if (!src0 || src0.landfallT === tn) return;
        src0.landfallT = tn;
        const P = s.players[ctrl]; const lib = P.zones.library.slice();
        const idx = lib.findIndex((id) => s.cards[id] && /\bCreature\b/.test(info(s.db, s.cards[id]).type));
        if (idx < 0) return;
        const found = lib[idx];
        St().moveCard(s, ctrl, found, { zone: 'battlefield', pid: ctrl }, true); // d'abord la mettre en jeu
        P.zones.library = lib.filter((x) => x !== found); // le reste au fond de la bibliothèque
        L(s, ctrl, `Nissa révèle jusqu’à §0 et la met sur le champ de bataille ; le reste au fond de la bibliothèque.`, [s.cards[found].key]);
      }],
      // phrase de conclusion de la même capacité : décrit ce qui vient d'être fait
      [/^put that card onto the battlefield and the rest on the bottom of your library in a random order\.?$/i, () => {}],
      // Crypt Rats : « CARDNAME deals X damage to each creature and each player. » (le texte continue par
      // « Spend only black mana on X. » — d'où la fin ouverte). Marquer l'effet comme compris suffit :
      // le script Forge (DamageAll) prend ensuite la main.
      [/^(?:CARDNAME )?deals? (X|NW) damage to each creature and each player\b/i, (m) => {
        const n = /^x$/i.test(String(m[1] || '')) ? (it.x || 0) : N(m[1], it);
        for (const c of creaturesOf()) dealDamage(s, src, ctrl, { id: c.id }, n);
        for (const q of living(s)) dealDamage(s, src, ctrl, { pid: q }, n);
        L(s, ctrl, `${n} blessure(s) à chaque créature et à chaque joueur (§0).`, [src ? src.key : null]);
      }],
      [/^(?:CARDNAME )?deals? NW damage to each (other )?creature( and each player)?$/, (m) => {
        for (const c of creaturesOf()) if (!(m[2] && c === src)) dealDamage(s, src, ctrl, { id: c.id }, N(m[1], it));
        if (m[3]) for (const q of living(s)) dealDamage(s, src, ctrl, { pid: q }, N(m[1], it));
      }],
      [/^(?:CARDNAME )?deals? NW damage to each creature (?:your opponents control|you don't control)$/, (m) => { for (const c of creaturesOf()) if (c.ctrl !== ctrl) dealDamage(s, src, ctrl, { id: c.id }, N(m[1], it)); }],
      // Ajani : « CARDNAME deals 4 damage to each creature except for tokens you control »
      [/^(?:CARDNAME )?deals? NW damage to each creature except (?:for )?(tokens|creatures) you control$/, (m) => {
        const n = N(m[1], it), tok = m[2] === 'tokens';
        for (const c of creaturesOf()) if (!(c.ctrl === ctrl && !!c.token === tok)) dealDamage(s, src, ctrl, { id: c.id }, n);
      }],
      // Aclazotz : « for each opponent who can't, you draw a card »
      [/^for each opponent who can't, you draw a card$/, () => {
        let k = 0;
        for (const q of opps) {
          const has = bfCards(s).some((o) => o.ctrl === q && (isCreature(s.db, o) || isType(s.db, o, 'Planeswalker')));
          if (!has) k++;
        }
        if (!k) { L(s, ctrl, `Tous les adversaires ont pu sacrifier : aucune pioche.`, [], 'sys'); return; }
        St().draw(s, ctrl, k); L(s, ctrl, `${pn(s, ctrl)} pioche ${k} carte(s) (adversaires qui n’ont pas pu sacrifier).`, []);
      }],
      // Puits des mondes : « you can't cast additional spells this turn »
      [/^you can't cast additional spells this turn$/, () => { s.players[ctrl].noMoreSpellT = s.turn ? s.turn.n : null; L(s, ctrl, `${pn(s, ctrl)} ne peut plus lancer de sorts ce tour-ci.`, [], 'sys'); }],
      // « destroy up to X target artifacts and/or enchantments » (Infestation de nuisibles)
      [/^destroy up to (?:x|NW) target artifacts? and\/or enchantments?$/, (m) => {
        const n = m[1] ? N(m[1], it) : (it.x || 0);
        let k = 0;
        for (const t of (it.targets || [])) {
          if (k >= n) break;
          const c = t.id && s.cards[t.id];
          if (c && zoneOf(s, c.id) === 'battlefield') { destroy(s, c.id, ctrl); k++; }
        }
        L(s, ctrl, `${k} artefact(s)/enchantement(s) détruit(s).`, []);
      }],
      // Infestation de nuisibles : « create twice X 1/1 … tokens »
      [/^(?:you )?create twice x (\d+)\/(\d+) ([a-z and]+?) creature tokens?(?: with (.+?))?$/, (m) => {
        const n = 2 * (it.x || 0); if (!n) return;
        makeTokens(s, ctrl, tokenData(n, m[1], m[2], m[3], m[4] && 'with ' + m[4]), n);
      }],
      // Morsure : « target creature you control deals 1 damage to target creature or planeswalker you don't control »
      [/^(target creature you control|CARDNAME|it) deals NW damage to target (?:creature|planeswalker)(?: or planeswalker)? you don't control$/, (m) => {
        const a = /^target/.test(m[1]) ? tCard() : m[1] === 'CARDNAME' ? self() : itCard();
        if (!a) return false;
        const n = N(m[2], it); const b = tCard(); if (!b) return false;
        dealDamage(s, a, ctrl, { id: b.id }, n);
        L(s, ctrl, `§0 inflige ${n} blessure(s) à §1.`, [a.key, b.key]);
      }],
      [/^destroy target .+$/, () => { const c = tCard(); if (!c) return false; destroy(s, c.id, ctrl); }],
      [/^destroy all (creatures|artifacts|enchantments|lands|nonland permanents|permanents|planeswalkers)$/, (m) => {
        const T = { creatures: 'Creature', artifacts: 'Artifact', enchantments: 'Enchantment', lands: 'Land', planeswalkers: 'Planeswalker' }[m[1]];
        for (const c of bfCards(s)) if (T ? isType(s.db, c, T) : m[1] === 'permanents' || !isType(s.db, c, 'Land')) destroy(s, c.id, ctrl);
      }],
      [/^exile (?:another )?target .+$/, () => {
        const c = tCard(); if (!c) return false;
        St().moveCard(s, ctrl, c.id, { zone: 'exile' }); lastEx = [c.id];
        // « … until CARDNAME leaves the battlefield » (Banishing Light, Ossification) : la carte revient au départ de la source
        if (/until (?:CARDNAME|this \w+) leaves the battlefield/i.test(String(text || ''))) { const sr = self() || (src && s.cards[src.id]); if (sr) (sr.linkedExile = sr.linkedExile || []).push(c.id); }
      }],
      // « Exile the top card of your library / of that player's library » (Ragavan, Prosper, Siège de l'avant-poste…)
      [/^exile the top (card|NW cards) of (your|that player's|target player's|target opponent's|each player's|each opponent's|defending player's|their) library(?: face down)?$/, (m) => {
        const who = m[m.length - 1]; const n = m[1] === 'card' ? 1 : N(m[2], it);
        let pids = [ctrl];
        if (who === "that player's" || who === "defending player's" || who === 'their') pids = [it.ctxPid || opps[0]].filter(Boolean);
        else if (/^target/.test(who)) { const t = tPlayer(); if (!t) return false; pids = [t]; }
        else if (who === "each player's") pids = living(s);
        else if (who === "each opponent's") pids = opps;
        lastEx = [];
        for (const q of pids) for (let k = 0; k < n && s.players[q].zones.library.length; k++) { const id = s.players[q].zones.library[0]; St().moveCard(s, ctrl, id, { zone: 'exile' }, true); lastEx.push(id); }
        if (lastEx.length) L(s, ctrl, `${pn(s, ctrl)} exile ${lastEx.map((_, k) => '§' + k).join(', ')}.`, lastEx.map((id) => s.cards[id].key));
      }],
      // « Until the end of your next turn, you may play those cards » / « You may cast that card for as long as it remains exiled,
      //   and mana of any type can be spent to cast that spell » → les cartes apparaissent à côté de la main.
      [MAYPLAY_RE, (m) => {
        if (!lastEx || !lastEx.length) return false;
        const t = m[0];
        const until = /for as long as/i.test(t) ? null : /next turn|next end step/i.test(t) ? 'next' : 'turn';
        for (const id of lastEx) { const c = s.cards[id]; if (c) c.mayPlay = { pid: ctrl, until, n: s.turn ? s.turn.n : 0, land: /\bplay\b/i.test(m[1] || t), anyMana: /any (?:type|color)/i.test(t) }; }
        L(s, ctrl, `${pn(s, ctrl)} peut ${/\bplay\b/i.test(t) ? 'jouer' : 'lancer'} ${lastEx.length > 1 ? 'ces cartes' : 'cette carte'} ${until === 'turn' ? 'ce tour-ci' : until === 'next' ? 'jusqu’à la fin de son prochain tour' : 'tant qu’elle reste exilée'} (affichée à côté de sa main).`, [], 'sys');
      }],
      // « then you may cast any number of spells from among those cards without paying their mana costs » (Etali)
      [/^(?:you may )?cast any number of spells from among (?:them|those cards|the exiled cards)( without paying their mana costs)?$/, (m) => {
        if (!lastEx || !lastEx.length) return false;
        for (const id of lastEx) { const c = s.cards[id]; if (c && !isType(s.db, c, 'Land')) c.mayPlay = { pid: ctrl, until: 'turn', n: s.turn ? s.turn.n : 0, free: !!m[1], anyTime: true }; }
        L(s, ctrl, `${pn(s, ctrl)} peut lancer les sorts exilés${m[1] ? ' sans payer leur coût' : ''} (affichés à côté de sa main).`, [], 'sys');
      }],
      // « Target instant or sorcery card in your graveyard gains flashback until end of turn » (Mage de Snapcaster)
      [/^target ([a-z ]+?) card in your graveyard gains flashback until end of turn$/, (m) => { startZonePick(s, ctrl, { what: m[1] + ' card', n: 1, dest: 'fb' }, it); }],
      [/^return target .+? to (?:its|their) owner's hand$/, () => { const c = tCard(); if (!c) return false; St().moveCard(s, ctrl, c.id, { zone: 'hand' }); }],
      [/^return CARDNAME to (?:its owner's|your) hand$/, () => { const c = self(); if (c) St().moveCard(s, ctrl, c.id, { zone: 'hand' }); }],
      // Deflecting Swat, Bolt Bend… : le contrôleur de ce sort choisit les nouvelles cibles (bouton 🎯 sur la pile)
      [/^(?:you may )?(?:choose new targets for|change the targets? of) target (?:instant or sorcery )?(?:spell or ability|spell|ability|activated or triggered ability)(?: with a single target)?$/, () => {
        const t = nextT(); if (!t || !t.sid) return false;
        const o = s.stack.find((x) => x.sid === t.sid); if (!o) return;
        o.retarget = ctrl; o.needT = true; o.nT = o.nT || 1;
        L(s, ctrl, `🎯 ${pn(s, ctrl)} choisit de nouvelles cibles pour §0 (bouton « Choisir les cibles » sur la pile).`, [o.key], 'sys');
      }],
      // « You may cast a spell with mana value X or less from your hand without paying its mana cost » (Electrodominance…) : choix dans la main, lancé aussitôt
      [/^(?:you may )?cast (?:a|an|up to one) ((?:[a-z]+ (?:or [a-z]+ )?)?)spell with mana value (NW|x) or less from your hand without paying its mana cost$/, (m) => {
        const n = N(m[2], it); startZonePick(s, ctrl, { what: (m[1].trim() || 'nonland') + ' card with mana value ' + n + ' or less', n: 1, dest: 'cast', zone: 'hand', optional: true }, it);
      }],
      // Villainous Wealth : « target opponent exiles the top X cards of their library » puis « cast any number of spells … from among them … »
      [/^target opponent exiles the top (NW|x) cards of their library$/, (m) => {
        const t = tPlayer(); if (!t) return false; const lib = s.players[t].zones.library.slice(0, N(m[1], it)); it.lastEx = lib;
        for (const id of lib) St().moveCard(s, t, id, { zone: 'exile' }, true);
        L(s, ctrl, `${pn(s, t)} exile les ${lib.length} cartes du dessus de sa bibliothèque.`, []);
      }],
      [/^(?:you may )?cast any number of ((?:[a-z]+ )?)spells with mana value (NW|x) or less from among them without paying their mana costs$/, () => {}], // fait dans la boucle des phrases (op castAmong)
      // « manifest dread » / « manifest dread twice » (They Came from the Pipes)
      [/^manifest dread( twice)?$/, (m) => { manifestDread(s, ctrl, src); if (m[1]) manifestDread(s, ctrl, src); }],
      // « add one mana of any color » (Cobra de lotus) : le joueur choisit la couleur
      [/^(?:you )?add one mana of any colou?r\.?$/i, () => {
        const cols = ['W', 'U', 'B', 'R', 'G'];
        addPick(s, ctrl, 'Quelle couleur de mana ajouter à ta réserve ?', cols, { op: 'manaAny' }, it.key, 0,
          ['blanc', 'bleu', 'noir', 'rouge', 'vert']);
      }],
      // « exile the top card of your library » (Rasebroussailles d'Évendo) : on mémorise le lien avec la source
      [/^exile the top card of your library\.?$/i, () => {
        const lib = s.players[ctrl] && s.players[ctrl].zones.library; if (!lib || !lib.length) return false;
        const id = lib[0]; St().moveCard(s, ctrl, id, { zone: 'exile' }, true);
        const src2 = self(); if (src2) src2.linkedExile = (src2.linkedExile || []).concat([id]);
        L(s, ctrl, `${pn(s, ctrl)} exile §0 du dessus de sa bibliothèque${src2 ? ' (§1)' : ''}.`, src2 ? [id, src2.key] : [id]);
      }],
      // « Put a +1/+1 counter on each colorless creature you control » (Vannifar, énigme évoluée)
      [/^put a \+1\/\+1 counter on each colorless creature you control\.?$/i, () => {
        const cs = bfCards(s).filter((o) => o.ctrl === ctrl && isCreature(s.db, o) && permColors(s, o).length === 0);
        for (const o of cs) addCtr(s, o, '+1/+1', 1);
        if (cs.length) L(s, ctrl, `${cs.length} créature(s) incolore(s) reçoivent un marqueur +1/+1 (§0).`, [it.key]);
      }],
      // Rith : dragon 4/4 volant si un adversaire a subi des blessures en trop ce tour
      [/^if a creature or planeswalker an opponent controlled was dealt excess damage this turn, create a 4\/4 red Dragon creature token with flying$/, () => {
        const x = s.excessT; if (!x || !s.turn || x.n !== s.turn.n || (x.by && x.by !== ctrl)) return false;
        const key = 'tok:dragon44';
        if (!s.db[key]) s.db[key] = { key, name: 'Dragon', nameFr: 'Dragon', colors: 'R', type: 'Token Creature — Dragon', typeFr: 'Jeton créature — Dragon', power: '4', toughness: '4', kw: { flying: true }, text: 'Flying', textFr: 'Vol' };
        makeTokens(s, ctrl, { key, name: 'Dragon', nameFr: 'Dragon', colors: 'R', type: 'Token Creature — Dragon', typeFr: 'Jeton créature — Dragon', power: '4', toughness: '4', kw: { flying: true } }, 1);
        L(s, ctrl, `${pn(s, ctrl)} crée un jeton Dragon 4/4 rouge avec le vol (Rith).`);
      }],
      // « copy target triggered ability you control » (Strionic Resonator) : la copie a les mêmes cibles
      [/^copy target triggered ability you control$/, () => {
        const cands = (s.stack || []).filter((x) => x.kind === 'ability' && x.ctrl === ctrl && !x.sidTrg);
        if (!cands.length) return false;
        addPick(s, ctrl, 'Quelle capacité déclenchée copier ?', cands.map((x) => x.sid), { op: 'copyTrig' }, it.key, 0);
      }],
      // Copier un sort : « copy target instant or sorcery spell (you control) », « copy that spell » (déclencheur de lancement)
      [/^copy target (?:instant or sorcery |instant |sorcery )?spell(?: you control| an opponent controls)?\.?(?: You may choose new targets for (?:that|the) copy\.?)?$/, () => {
        const t = nextT(); if (!t || !t.sid) return false; copySpell(s, ctrl, s.stack.find((x) => x.sid === t.sid));
      }],
      [/^copy (?:that spell|it)(?: (NW) times)?$/, (m) => {
        const sp = s.stack.find((x) => x.kind === 'spell' && ((it.ctxSid && x.sid === it.ctxSid) || (it.ctxId && x.cardId === it.ctxId))); if (!sp) return false;
        copySpell(s, ctrl, sp, m[1] ? N(m[1], it) : 1);
      }],
      [/^(?:you may )?choose new targets for (?:the|that|those) cop(?:y|ies)$/, () => {}],
      [/^storm$/, () => {}], // géré au lancement (cast)
      [/^counter target .*spell$/, () => {
        const t = nextT(); if (!t || !t.sid) return false;
        const k = s.stack.findIndex((x) => x.sid === t.sid); if (k < 0) return;
        const tc = s.stack[k].kind === 'spell' && s.cards[s.stack[k].cardId];
        if (tc && (kwOf(s, tc).uncounterable || fgNoCtr(s, tc) || ruleMods(s, s.stack[k].ctrl).noCounter.some((f) => matchF(s, tc, f)))) { L(s, ctrl, `§0 ne peut pas être contrecarré(e).`, [tc.key]); return; }
        const x = s.stack.splice(k, 1)[0];
        lastC = { id: null, ctrl: x.ctrl, owner: x.ctrl, key: x.key };
        if (x.kind === 'spell') St().placeCard(s, x.cardId, s.cards[x.cardId].owner, 'graveyard');
        L(s, ctrl, `§0 est contrecarré(e).`, [x.key]);
        fire(s, 'F:Countered', { card: s.cards[x.cardId || x.srcId], pid: ctrl, spell: x.kind === 'spell' });
      }],
      [/^(target creature|CARDNAME) gets ([+-]\d+|[+-]X)\/([+-]\d+|[+-]X)(?: and gains ([a-z ,]+?))? until end of turn$/, (m) => {
        const c = m[1] === 'CARDNAME' ? self() : tCard(); if (!c) return false;
        const v = (x) => (/X/.test(x) ? (x[0] === '-' ? -1 : 1) * (it.x || 0) : +x);
        c.mods = (c.mods || []).concat({ p: v(m[2]), t: v(m[3]) });
        if (m[4]) grantKw(c, m[4]);
      }],
      [/^(target creature|CARDNAME) gains ([a-z ,]+?) until end of turn$/, (m) => { const c = m[1] === 'CARDNAME' ? self() : tCard(); if (!c) return false; grantKw(c, m[2]); }],
      // « other Rats you control get +X/+X until end of turn, where X is the number of Rats you control » (Ashcoat of the Shadow Swarm)
      [/^(other )?([a-z]+)s you control get \+(x|NW)\/\+(x|NW) until end of turn$/, (m) => {
        const only = !!m[1];
        const all = bfCards(s).filter((o) => o.ctrl === ctrl && isCreature(s.db, o) && matchF(s, o, m[2]));
        const n = /^x$/i.test(m[3]) ? all.length : N(m[3], it); // X = nombre de <sous-type>s que tu contrôles
        const tt = /^x$/i.test(m[4]) ? n : N(m[4], it);
        if (!n && !tt) return false;
        for (const o of all) { if (only && src && o.id === src.id) continue; o.mods = (o.mods || []).concat({ p: n, t: tt }); }
        L(s, ctrl, `${all.length} ${m[2]}(s) sous ton contrôle : +${n}/+${tt} jusqu'à la fin du tour.`, [it.key]);
      }],
      [/^(other )?creatures you control get ([+-]\d+)\/([+-]\d+)(?: and gain ([a-z ,]+?))? until end of turn$/, (m) => {
        for (const c of creaturesOf(ctrl)) { if (m[1] && c === src) continue; c.mods = (c.mods || []).concat({ p: +m[2], t: +m[3] }); if (m[4]) grantKw(c, m[4]); }
      }],
      [/^put NW ([+-]1\/[+-]1) counters? on (another target creature|target creature|CARDNAME|each creature you control|each other creature you control)$/, (m) => {
        const n = N(m[1], it); const k = m[2] === '+1/+1' ? '+1/+1' : '-1/-1';
        const list = /target creature$/.test(m[3]) ? [tCard()] : m[3] === 'CARDNAME' ? [self()] : creaturesOf(ctrl).filter((c) => !(m[3].includes('other') && c === src));
        if (!list[0]) return false;
        for (const c of list) addCtr(s, c, k, n);
      }],
      // Phare des Arcanes : « creatures your opponents control lose hexproof and shroud and can't have hexproof or shroud »
      [/^(?:all )?creatures (you control|your opponents control|target player controls) lose ([a-z ,]+?)(?: and can't have ([a-z ,]+))? until end of turn$/, (m) => {
        const q = m[1] === 'target player controls' ? tPlayer() : null;
        const list = bfCards(s).filter((o) => isCreature(s.db, o) && (m[1] === 'you control' ? o.ctrl === ctrl : q ? o.ctrl === q : o.ctrl !== ctrl));
        const ks = kwList(m[2]).concat(m[3] ? kwList(m[3]) : []);
        for (const c of list) { const kw = {}; for (const k of ks) kw[k] = false; c.kwTemp = Object.assign({}, c.kwTemp, kw); }
        L(s, ctrl, `${list.length} créature(s) perdent ${m[2]} jusqu’à la fin du tour.`, []);
      }],
      // « Until end of turn, creatures you control get +X/+Y and gain <mot-clé> » : voir plus bas
      [/^tap (that creature|it)$/, () => { const c = refCard() || tCard(); if (!c) return false; tapSet(s, c, true); }],
      [/^tap target .+$/, () => { const c = tCard(); if (!c) return false; tapSet(s, c, true); }],
      [/^untap target .+$/, () => { const c = tCard(); if (!c) return false; tapSet(s, c, false); }],
      [/^untap CARDNAME$/, () => { const c = self(); if (c) tapSet(s, c, false); }],
      [/^untap all (lands|creatures|permanents) you control$/, (m) => {
        for (const c of bfCards(s)) if (c.ctrl === ctrl && (m[1] === 'permanents' || isType(s.db, c, m[1] === 'lands' ? 'Land' : 'Creature'))) c.tapped = false;
      }],
      // Soutien N (702.112) : un marqueur +1/+1 par créature choisie parmi jusqu'à N
      [/^support (NW)$/, (m) => {
        const n = N(m[1], it);
        const cands = bfCards(s).filter((c) => isCreature(s.db, c));
        if (!cands.length) return;
        addMulti(s, ctrl, `${St().cardName(s, src || { key: it.key })} : soutien ${n} — choisis jusqu’à ${n} créature(s) (+1/+1)`,
          cands.map((c) => ({ v: c.id, key: c.key, label: St().cardName(s, c), sel: false })), { op: 'support', n }, it.key);
      }],
      // Jeton nommé : « create a 0/1 red Kobold creature token named Kobolds of Kher Keep » (Repaire de Kher)
      [/^(?:you )?create NW (\d+)\/(\d+) ([a-z ]+?) creature tokens? named ([^,]+?)$/, (m) => {
        const d = tokenData(N(m[1], it), m[2], m[3], m[4], null);
        d.name = m[5].trim(); d.nameFr = d.name;
        makeTokens(s, ctrl, d, N(m[1], it));
      }],
      [/^(?:you )?create NW (tapped )?(\d+)\/(\d+) ([a-z ]+?) (?:artifact )?creature tokens?(?: with (.+?))?(?: that'?s? .+)?$/, (m) => {
        const atk = /that are tapped and attacking$/.test(m[0]); const n0 = s.nextId;
        makeTokens(s, ctrl, tokenData(N(m[1], it), m[3], m[4], m[5], m[6] && 'with ' + m[6]), N(m[1], it), !!m[2] || atk);
        // « … that are tapped and attacking » : ils attaquent le même joueur que la créature qui déclenche (sinon le 1er adversaire)
        if (atk && s.combat && s.combat.attackers) { const def = it.ctxPid || (it.ctxId && s.combat.attackers[it.ctxId]) || opps[0]; for (const o of bfCards(s)) if (o.token && +o.id.slice(1) >= n0) { o.tapped = true; s.combat.attackers[o.id] = def; } }
      }],
      [/^(?:you )?create NW (tapped )?(treasure|food|clue|blood|map|powerstone|gold) tokens?$/, (m) => {
        const d = NAMED_TOKENS[m[3].toLowerCase()]; makeTokens(s, ctrl, Object.assign({ key: 'tok:named:' + m[3].toLowerCase(), power: null, toughness: null, img: null }, d), N(m[1], it), !!m[2]);
      }],
      [/^the next time an? (?:(white|blue|black|red|green|colorless) )?source of your choice would deal damage to you this turn, prevent that damage$/, (m) => {
        const col = m[1] ? ({ white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G', colorless: '' })[m[1]] : null; const me2 = src || { id: null, key: it.key, ctrl };
        let ids = srcCands(s, me2, null, col || null); if (m[1] === 'colorless') ids = ids.filter((x) => !permColors(s, s.cards[x]).length);
        srcPick(s, ctrl, me2, ids, { op: 'srcShield', pid: ctrl, from: src ? src.id : null, reflect: /If damage is prevented this way, (?:CARDNAME|~) deals that much damage to that source's controller/i.test(it.text || '') }); }],
      [/^if damage is prevented this way, CARDNAME deals that much damage to that source's controller$/, () => {}], // fait par le bouclier
      [/^(?:you )?(?:gain )?control (?:of )?target (?:opponent|player) during (?:their|that player's) next (turn|combat phase)$/, (m) => { const q = tPlayer(); if (!q) return false; mindAdd(s, ctrl, q, m[1] === 'turn' ? 'turn' : 'combat', it.key); }],
      [/^(?:you )?investigate(?: NW times?)?$/, (m) => { makeTokens(s, ctrl, Object.assign({ key: 'tok:named:clue', power: null, toughness: null, img: null }, NAMED_TOKENS.clue), m[1] ? N(m[1], it) : 1); }],
      // Dés : « roll a d20 » (le résultat sert ensuite : « equal to the result », tables « 1—9 | … »)
      [/^(?:you )?roll (?:a|one) d(\d+)$/, (m) => {
        const r = 1 + Math.floor(Math.random() * +m[1]); it.lastRoll = r;
        L(s, ctrl, `🎲 ${pn(s, ctrl)} lance un d${m[1]} : ${r}.`, [], 'roll');
        if (!it.dry && dieModCan(s, ctrl)) { s.players[ctrl].rollHold = { pending: true }; dieModAsk(s, ctrl, [r], +m[1], { fg: false }, it.key); return; }
        fire(s, 'F:RolledDie', { pid: ctrl, dmg: r }); fire(s, 'F:RolledDieOnce', { pid: ctrl, dmg: r });
      }],
      [/^(?:you )?roll (two|2) d(\d+) and choose one result$/, (m) => {
        const a = 1 + Math.floor(Math.random() * +m[2]), b = 1 + Math.floor(Math.random() * +m[2]); it.lastRoll = Math.max(a, b);
        L(s, ctrl, `🎲 ${pn(s, ctrl)} lance deux d${m[2]} : ${a} et ${b} (garde ${it.lastRoll}).`, [], 'roll');
      }],
      [/^(?:then )?(?:you )?proliferate(?: (twice|NW times))?$/, (m) => {
        const n = m[1] === 'twice' ? 2 : m[2] ? N(m[2], it) : 1;
        for (let k = 0; k < n; k++) startProliferate(s, ctrl, it.key);
      }],
      [/^exile CARDNAME$/, () => { const c = self(); if (c) St().moveCard(s, ctrl, c.id, { zone: 'exile' }); }],
      [/^(?:you )?gain control of target (?!.*until end of turn).+$/, () => { const c = tCard(); if (!c) return false; c.ctrl = ctrl; L(s, ctrl, `${pn(s, ctrl)} prend le contrôle de §0.`, [c.key]); }],
      [/^(?:you )?return CARDNAME to the battlefield.*$/, () => { const c = src && s.cards[src.id]; if (!c) return false; St().moveCard(s, ctrl, c.id, { zone: 'battlefield' }); }],
      [/^(?:that player|they) (?:creates?|gets?) NW (treasure|food|clue) tokens?$/, (m) => {
        const d = NAMED_TOKENS[m[2].toLowerCase()]; makeTokens(s, it.ctxPid || ctrl, Object.assign({ key: 'tok:named:' + m[2].toLowerCase(), power: null, toughness: null, img: null }, d), N(m[1], it));
      }],
      [/^(?:scry|surveil) NW$/, (m) => { const p = s.players[ctrl]; p.peek = p.zones.library.slice(0, N(m[1], it) + (/^surveil/.test(m[0]) ? fgForPid(s, 'SurveilNum', ctrl).reduce((a, [, q]) => a + +q.Num, 0) : 0)); fire(s, /^scry/.test(m[0]) ? 'F:Scry' : 'F:Surveil', { pid: ctrl }); }],
      [/^look at the top NW cards of your library(.*)$/, (m) => {
        const p = s.players[ctrl]; p.peek = p.zones.library.slice(0, N(m[1], it)); lastLook = it.look = { pid: ctrl, top: p.peek.slice() };
        if (/^,? then put them back in any order$/.test(m[2])) { if (lastLook.top.length > 1) { startDig(s, ctrl, lastLook.top, { what: 'card', n: lastLook.top.length, dest: 'top' }, it); s.players[ctrl].search.hold = true; } }
        else if (m[2].trim()) manual.push(m[0]);
      }],
      [/^(?:then )?put them back in any order$/, () => { if (!lastLook || lastLook.pid !== ctrl) return false; if (lastLook.top.length > 1) { startDig(s, ctrl, lastLook.top, { what: 'card', n: lastLook.top.length, dest: 'top' }, it); s.players[ctrl].search.hold = true; } }],
      [/^reveal the top NW cards of your library$/, (m) => {
        const p = s.players[ctrl]; const top = p.zones.library.slice(0, N(m[1], it)); lastLook = it.look = { pid: ctrl, top };
        L(s, ctrl, `${pn(s, ctrl)} révèle ${top.map((_, k) => '§' + k).join(', ')}.`, top.map((id) => s.cards[id].key));
      }],
      // « You may put a Dragon creature card from among them onto the battlefield », « reveal a creature card from among them
      // and put it into your hand » : choix parmi les cartes regardées (fenêtre de recherche limitée à ces cartes)
      [/^(?:you may )?(?:reveal |put )?(a|an|one|up to one|up to two|up to three|two|three) ([a-z ,/-]+?) cards? from among them(?: and put (?:it|them|that card))? (into your hand|onto the battlefield(?: tapped)?)(?:,? and (?:put )?the rest (on the bottom of your library(?: in (?:a random|any) order)?|into your graveyard))?$/, (m) => {
        if (!lastLook || lastLook.pid !== ctrl) return false;
        const k = /three/.test(m[1]) ? 3 : /two/.test(m[1]) ? 2 : 1;
        startDig(s, ctrl, lastLook.top, { what: m[2] + ' card', n: k, dest: /hand/.test(m[3]) ? 'hand' : /tapped/.test(m[3]) ? 'bft' : 'bf', rest: m[4] ? (/graveyard/.test(m[4]) ? 'gy' : 'bottom') : null }, it);
      }],
      // Sanguine Bond, Vito : « Whenever you gain life, target opponent loses that much life »
      [/^(target opponent|each opponent|target player) loses? that much life$/, (m) => {
        const n = it.dmg || 0; if (!n) return false;
        const qs = /^each/.test(m[1]) ? opps : [tPlayer()].filter(Boolean); if (!qs.length) return false;
        for (const q of qs) { loseLife(s, q, n); L(s, q, pn(s, q) + ' perd ' + n + ' PV.', [], 'life'); }
      }],
      // Dissimulation (Hideaway) : « Exile one of them face down » → choix parmi les cartes regardées
      [/^exile one of them face down$/i, () => {
        if (!lastLook || lastLook.pid !== ctrl) return false;
        startDig(s, ctrl, lastLook.top, { what: 'card', n: 1, dest: 'hide' }, it);
        const sp = s.players[ctrl].search; if (sp) { sp.optional = false; sp.reveal = false; sp.hideSrc = src ? src.id : null; sp.label = sp.label.replace(/→ .*$/, '→ exilée face cachée (Dissimulation)'); }
      }],
      // « You may play the exiled card without paying its mana cost if … » (terrains Dissimulation)
      [/^(?:you may )?play the exiled card without paying its mana cost(?: if (.+))?$/i, (m) => {
        const c0 = src && s.cards[src.id]; const h = c0 && c0.hideId && s.cards[c0.hideId];
        if (!h || zoneOf(s, h.id) !== 'exile') { L(s, ctrl, `Il n’y a plus de carte exilée par §0.`, [c0 ? c0.key : it.key], 'sys'); return; }
        let ok = true, why = '';
        if (m[1]) {
          const pw = m[1].match(/^creatures you control have total power (\d+) or greater$/i);
          if (pw) { const tot = bfCards(s).filter((o) => o.ctrl === ctrl && isCreature(s.db, o)).reduce((t, o) => t + Math.max(0, pt(s, o).p), 0); ok = tot >= +pw[1]; why = `force totale ${tot}/${pw[1]}`; }
          else why = 'condition à vérifier : « ' + m[1] + ' »';
        }
        if (!ok) { L(s, ctrl, `Condition non remplie pour jouer la carte cachée de §0 (${why}).`, [c0.key], 'warn'); return; }
        h.faceDown = false;
        h.mayPlay = { pid: ctrl, until: 'turn', n: s.turn ? s.turn.n : 0, free: true, land: true, anyTime: false };
        L(s, ctrl, `${pn(s, ctrl)} peut jouer §0 gratuitement ce tour-ci (affichée à côté de la main)${why && !/^force/.test(why) ? ' — ' + why : ''}.`, [h.key]);
      }],
      // Blink : « Exile target creature you control, then return it to the battlefield under its owner's control »
      // (Éphémère, Placard du conjurateur, Flickerwisp) — les cartes exilées par la phrase précédente reviennent.
      [/^return (?:it|that card|those cards|the exiled card) to the battlefield under (?:(?:its|their) owner's|your) control$/, (m) => {
        const own = /your control$/.test(m[0]) ? ctrl : null;
        const ids = (lastEx && lastEx.length) ? lastEx.slice() : (it.ctxId ? [it.ctxId] : []);
        if (!ids.length) return false;
        for (const id of ids) { const c = s.cards[id]; if (!c) continue; St().moveCard(s, own || c.ctrl, id, { zone: 'battlefield', pid: own || c.owner }, true); }
        L(s, ctrl, `${ids.length > 1 ? ids.length + ' cartes reviennent' : '§0 revient'} sur le champ de bataille${own ? ' sous ton contrôle' : ' sous le contrôle de son propriétaire'}.`, ids.map((id) => (s.cards[id] || {}).key || '').filter(Boolean));
        lastEx = null;
      }],
      // Cycle Enduring :« if it was a creature, return it to the battlefield under its owner's control. It's an enchantment. »
      [/^target player draws x cards and loses x life, where x is the number of (.+?) they control$/i, (m) => { // Pact of the Serpent
        const q = tPlayer(); if (!q) return false; const fl = m[1].replace(/s$/, '');
        const n = bfCards(s).filter((o) => o.ctrl === q && matchF(s, o, fl)).length;
        if (n) St().draw(s, q, n); loseLife(s, q, n);
        L(s, q, pn(s, q) + ' pioche ' + n + ' carte(s) et perd ' + n + ' PV.', [], 'life');
      }],
      [/^if it was a creature, return it to the battlefield under its owner's control$/i, () => {
        const c = src && s.cards[src.id]; if (!c) return false;
        if (c.notCre) { c.notCre = false; return; } // c'était déjà un enchantement non-créature
        if (zoneOf(s, c.id) !== 'graveyard') return;
        St().moveCard(s, c.owner, c.id, { zone: 'battlefield', pid: c.owner }, true); c.notCre = true;
        L(s, c.owner, `§0 revient sur le champ de bataille : c’est un enchantement (pas une créature).`, [c.key]);
      }],
      [/^it's an enchantment(?: \(it's not a creature\))?\.?$/i, () => {}],
      // Kindred Summons :« reveal cards … until you reveal X Elf creature cards, where X is the number of Elf creatures you control »
      [/^reveal cards from the top of your library until you reveal (x|\d+) (.+?) cards?(?:, where x is the number of (.+?) you control)?$/i, (m) => {
        const p = s.players[ctrl]; const f = m[2].trim(); const fc = (m[3] || '').replace(/s$/, '').trim();
        const X = /^x$/i.test(m[1]) ? bfCards(s).filter((o) => o.ctrl === ctrl && matchF(s, o, fc)).length : +m[1];
        const hits = [], seen = [];
        for (const id of p.zones.library.slice()) { if (hits.length >= X) break; seen.push(id); if (matchF(s, s.cards[id], f)) hits.push(id); }
        it.revHits = hits; it.revRest = seen.filter((x) => !hits.includes(x));
        L(s, ctrl, `${pn(s, ctrl)} révèle ${seen.length} carte(s) : ${hits.length}/${X} « ${FILTER_FR(f)} » trouvée(s)${hits.length ? ' (' + hits.map((_, k) => '§' + k).join(', ') + ')' : ''}.`, hits.map((id) => s.cards[id].key));
      }],
      [/^put those cards onto the battlefield(?:, then shuffle the rest of the revealed cards into your library)?$/i, () => {
        if (!it.revHits) return false;
        for (const id of it.revHits) St().moveCard(s, ctrl, id, { zone: 'battlefield', pid: ctrl }, true);
        if (it.revHits.length) L(s, ctrl, `${pn(s, ctrl)} met ${it.revHits.map((_, k) => '§' + k).join(', ')} sur le champ de bataille.`, it.revHits.map((id) => s.cards[id].key));
        St().shuffleLib(s, ctrl);
      }],
      [/^(?:then )?shuffle the rest of the revealed cards into your library$/i, () => { if (!it.revHits) return false; St().shuffleLib(s, ctrl); }],
      // Call the Spirit Dragons :« for each color, put a +1/+1 counter on a Dragon you control of that color »
      // (répartition qui touche le plus de Dragons différents) · « If you put +1/+1 counters on five Dragons this way, you win the game »
      [/^for each color, put a \+1\/\+1 counter on a dragon you control of that color$/i, () => {
        const drs = bfCards(s).filter((c) => c.ctrl === ctrl && /\bDragon\b/.test(info(s.db, c).type));
        const cols = { }; for (const d of drs) cols[d.id] = new Set(permColors(s, d));
        const match = {}; // dragon id → couleur
        const tryCol = (col, seen) => {
          for (const d of drs) {
            if (!cols[d.id].has(col) || seen.has(d.id)) continue; seen.add(d.id);
            if (!match[d.id] || tryCol(match[d.id], seen)) { match[d.id] = col; return true; }
          }
          return false;
        };
        const done = new Set();
        for (const col of 'WUBRG') if (tryCol(col, new Set())) done.add(col);
        const put = Object.keys(match).map((id) => s.cards[id]);
        for (const col of 'WUBRG') if (!done.has(col)) { const d = drs.find((x) => cols[x.id].has(col)); if (d) put.push(d); }
        for (const d of put) addCtr(s, d, '+1/+1', 1);
        it.spiritN = Object.keys(match).length;
        L(s, ctrl, put.length ? `${pn(s, ctrl)} met un marqueur +1/+1 par couleur : ${put.map((d) => St().cardName(s, d)).join(', ')} (${it.spiritN} Dragon(s) différent(s)).` : `${pn(s, ctrl)} n’a aucun Dragon de couleur.`, []);
      }],
      [/^if you put \+1\/\+1 counters on five dragons this way, you win the game$/i, () => {
        if ((it.spiritN || 0) >= 5) { for (const q of opps) { s.players[q].lost = true; } L(s, ctrl, `🏆 ${pn(s, ctrl)} a mis des marqueurs sur cinq Dragons et gagne la partie !`, [it.key], 'sys'); sba(s); }
      }],
      // Fabled Passage :« Then if you control four or more lands, untap that land » (après le choix dans la bibliothèque)
      [/^(?:then )?if you control four or more lands, untap that land$/, () => { const p = s.players[ctrl]; if (!p.search) return false; p.search.untap4 = true; }],
      // Victimize : « Choose two target creature cards in your graveyard » · « return the chosen cards to the battlefield tapped »
      [/^choose (one|two|three) target creature cards? in your graveyard$/, () => {}],
      [/^(?:if you do, )?return the chosen cards? to the battlefield( tapped)?$/, (m) => {
        const n = (String(it.text || '').match(/choose (one|two|three) target creature cards? in your graveyard/i) || [])[1];
        startZonePick(s, ctrl, { what: 'creature card', n: n === 'three' ? 3 : n === 'two' ? 2 : 1, dest: m[1] ? 'bft' : 'bf' }, it);
      }],
      // « reveal an Elemental card from among them · put it into your hand » (proposition coupée au « and »)
      [/^(?:you may )?reveal (a|an|one|up to one|up to two|up to three|two|three|any number of) ([a-z ,/-]+?) cards? from among them$/, (m) => {
        if (!lastLook || lastLook.pid !== ctrl) return false;
        const k = /any number/.test(m[1]) ? lastLook.top.length : /three/.test(m[1]) ? 3 : /two/.test(m[1]) ? 2 : 1;
        startDig(s, ctrl, lastLook.top, { what: m[2] + ' card', n: k, dest: 'hand' }, it);
      }],
      [/^put (?:it|them|that card|those cards) into your hand$/, () => { const p = s.players[ctrl]; if (!(p.search && p.search.top)) return false; }],
      [/^(?:then )?put (?:the rest|all other cards revealed this way|the other cards?|those cards) (on the bottom of your library(?: in (?:a random|any) order)?|into your graveyard)$/, (m) => {
        if (!lastLook || lastLook.pid !== ctrl) return false;
        const p = s.players[ctrl]; const rest = /graveyard/.test(m[1]) ? 'gy' : 'bottom';
        if (p.search && p.search.top) { p.search.rest = rest; return; }
        digRest(s, ctrl, lastLook.top, rest);
      }],
      [/^(?:you )?mills? NW cards?$/, (m) => { mill(s, ctrl, N(m[1], it)); }],
      [/^each opponent mills NW cards?$/, (m) => { for (const q of opps) mill(s, q, N(m[1], it)); }],
      [/^target (?:player|opponent) mills NW cards?$/, (m) => { const t = tPlayer(); if (!t) return false; mill(s, t, N(m[1], it)); }],
      [/^search your library for .+$/, (m) => { startSearch(s, ctrl, m[0], it); }],
      [/^(?:then )?shuffle\.?$/, () => {}],
      [/^flashback\b.*$/, () => {}],
      // Lignes de mots-clés de lancement (gérées au lancement, pas à la résolution)
      [/^(spectacle|escape|jump-start|retrace|disturb|foretell|plot|harmonize|unearth|madness|dash|evoke|buyback|surge|prowl|miracle|emerge|blitz|entwine|replicate|overload|encore|embalm|eternalize|bestow|cycling|[a-z]+cycling|morph|megamorph|disguise|offspring|impending|prototype|squad|casualty|bargain|channel|station|kicker|multikicker|cleave|ninjutsu|aftermath|adventure|convoke|exalted|changeling|ward|persist|undying|suspend|cascade|delve|improvise|affinity for [a-z]+|fabricate|evolve|annihilator|mobilize|vanishing|fear|intimidate)\b.*$/, () => {}],
      // « (you may) put a land card from your hand onto the battlefield (tapped) » (Uro, Explorer…) → choix dans la main
      [/^put (a|an|one|up to one|up to two|two|three) ([a-z ]+?) cards? from your hand onto the battlefield( tapped)?$/, (m) => {
        const n = /two/.test(m[1]) ? 2 : /three/.test(m[1]) ? 3 : 1;
        startZonePick(s, ctrl, { what: m[2] + ' card', n, dest: m[3] ? 'bft' : 'bf', zone: 'hand', optional: true }, it);
      }],
      [/^the flashback cost is equal to its mana cost$/, () => {}],
      // ----- Formulations fréquentes dans les decks EDHREC -----
      // Chemin vers l'exil, Trophée de l'assassin : « Its controller may search their library for a basic land card… »
      [/^(?:its controller|that player|they) may search (?:their|his or her) library for (.+)$/, (m) => {
        const q = lastC ? lastC.owner : it.ctxPid; if (!q || !s.players[q]) return false;
        startSearch(s, q, 'you may search your library for ' + m[1], it);
      }],
      // « Shuffle CARDNAME into its owner's library » (Zéniths) / « Each player shuffles » (Champ de ruine)
      [/^(?:then )?each player shuffles?(?: (?:their|his or her) librar(?:y|ies))?$/i, () => { for (const q of living(s)) St().shuffleLib(s, q); }],
      [/^(?:then )?(?:that player|they|its controller|its owner) shuffles?(?: (?:their|his or her) library)?$/, () => {}],
      [/^(?:CARDNAME|this spell) costs .+ less to cast.*$/, () => {}],
      [/^(?:CARDNAME|this spell) can't be countered(?: by .+)?$/, () => {}],
      [/^as an additional cost to cast CARDNAME, .+$/, () => {}],
      [/^this ability triggers only once each turn$/, () => {}],
      [/^this ability costs \{\d+\} less to activate for each .+ you control$/, () => {}],
      [/^if you control a commander, you may cast CARDNAME without paying its mana cost$/, () => {}],
      // « Its controller creates two Treasure tokens » (Offre que vous ne pouvez refuser)
      [/^(?:its controller|that player|its owner) creates? NW (treasure|food|clue|blood|map) tokens?$/, (m) => {
        const q = lastC ? lastC.ctrl : it.ctxPid; if (!q) return false;
        makeTokens(s, q, Object.assign({ key: 'tok:named:' + m[2].toLowerCase(), power: null, toughness: null, img: null }, NAMED_TOKENS[m[2].toLowerCase()]), N(m[1], it));
      }],
      // « put a +1/+1 counter on it / that creature / each creature you control »
      [/^put (a|an|one|two|three|NW) ([+-]1\/[+-]1|[a-z]+) counters? on (it|that creature|target creature you control|target creature|each other creature you control|each creature you control)$/, (m) => {
        const n = N(m[1], it); const k = m[m.length - 2]; const who = m[m.length - 1];
        const list = /^each/.test(who) ? creaturesOf(ctrl).filter((c) => !(/other/.test(who) && src && c.id === src.id)) : /^target/.test(who) ? [tCard()] : [who === 'that creature' ? ((it.ctxOtherId && s.cards[it.ctxOtherId]) || itCard()) : itCard()];
        if (!list.length || !list[0]) return false;
        let got = n; for (const c of list) got = addCtr(s, c, k, n);
        L(s, ctrl, `${list.length > 1 ? list.length + ' créatures reçoivent' : '§0 reçoit'} ${got} marqueur(s) ${k}${got !== n ? (got === 2 * n ? ' (doublés)' : ' (modifiés)') : ''}.`, [list[0].key]);
      }],
      // « All creatures get -X/-X until end of turn » (Déluge toxique), « Creatures your opponents control get -1/-1 »
      [/^all creatures get ([+-]\d+)\/([+-]\d+) until end of turn$/, (m) => { for (const c of creaturesOf()) c.mods = (c.mods || []).concat({ p: +m[1], t: +m[2] }); }],
      [/^creatures your opponents control get ([+-]\d+)\/([+-]\d+) until end of turn$/, (m) => { for (const c of creaturesOf()) if (c.ctrl !== ctrl) c.mods = (c.mods || []).concat({ p: +m[1], t: +m[2] }); }],
      // Terrains « karoo » : « return a land you control to its owner's hand »
      [/^return (a|an|one|two) (land|creature|artifact|enchantment|permanent|nonland permanent)s? you control to (?:its|their) owner's hand$/, (m) => addChoice(s, ctrl, 'bounce', N(m[1], it), m[2], reason)],
      // « Transform CARDNAME »
      [/^transform CARDNAME$/, () => { const c = self(); if (!c) return false; c.back = !c.back; L(s, ctrl, `§0 se transforme.`, [c.key]); }],
      // « you lose life equal to … » déjà réécrit ; « target player / each opponent gains/loses » couverts plus bas
      // « exile it from their graveyard with a stash counter on it » (Tinybones)
      [/^exile (?:it|that card) from (?:their|its owner's|that player's|your) graveyard(?: with an? (\w+) counter on it)?$/, (m) => {
        const c = it.ctxId && s.cards[it.ctxId]; if (!c || zoneOf(s, c.id) !== 'graveyard') return false;
        St().moveCard(s, ctrl, c.id, { zone: 'exile' }, true);
        if (m[1]) c.counters[m[1].toLowerCase()] = 1;
        L(s, ctrl, `§0 est exilé(e)${m[1] ? ' avec un marqueur ' + m[1] : ''}.`, [c.key]);
      }],
      // « When ~ dies, you may exile it. » (The Balrog of Moria) : la carte elle-même, depuis le cimetière
      [/^exile (?:it|CARDNAME)$/, () => {
        const c = (it.ctxId && s.cards[it.ctxId]) || (src && s.cards[src.id]); if (!c || zoneOf(s, c.id) !== 'graveyard') return false;
        St().moveCard(s, ctrl, c.id, { zone: 'exile' }, true); L(s, ctrl, `§0 est exilé(e) du cimetière.`, [c.key]);
      }],
      [/^sacrifice (?:it|CARDNAME) unless it escaped$/,() => { const c = self(); if (!c) return; if (c.escaped) { L(s, ctrl, `§0 a été lancé avec évasion : il reste en jeu.`, [c.key]); return; } St().moveCard(s, ctrl, c.id, { zone: 'graveyard' }); L(s, ctrl, `§0 n'a pas été lancé avec évasion : il est sacrifié.`, [c.key]); }],
      [/^(?:play|put) (an|one|two|three) additional lands? (?:onto the battlefield )?this turn$/, (m) => {
        const p = s.players[ctrl]; p.extraLands = (p.extraLands || 0) + N(m[1], it); p.extraLandsKey = src ? src.key : it.key;
        L(s, ctrl, `${pn(s, ctrl)} peut jouer ${N(m[1], it)} terrain(s) de plus ce tour-ci.`, [], 'sys');
      }],
      [/^play up to (one|two|three) additional lands? this turn$/, (m) => {
        const p = s.players[ctrl]; p.extraLands = (p.extraLands || 0) + N(m[1], it); p.extraLandsKey = src ? src.key : it.key;
        L(s, ctrl, `${pn(s, ctrl)} peut jouer ${N(m[1], it)} terrain(s) de plus ce tour-ci.`, [], 'sys');
      }],
      [/^(?:that player|he or she|they) draws? (an|one|two|three) additional cards?$/, (m) => { St().draw(s, it.ctxPid || s.turn.pid, N(m[1], it)); }],
      [/^(?:you )?draws? (an|one|two|three) additional cards?$/, (m) => { St().draw(s, ctrl, N(m[1], it)); }],
      [/^(?:they|it) can't be regenerated$/, () => {}],
      [/^add (.+)$/, (m) => { const u = parseManaEffect('Add ' + m[1]); if (!u) return false; L(s, ctrl, `${pn(s, ctrl)} ajoute ${addMana(s, ctrl, u)} à sa réserve.`); }],
      [/^sacrifice CARDNAME$/, () => { const c = self(); if (c) { St().moveCard(s, ctrl, c.id, { zone: 'graveyard' }); fire(s, 'F:Sacrificed', { pid: ctrl, card: c }); } }],
      [/^firebend (\d+)$/, (m) => { const P = s.players[ctrl]; const n = +m[1]; P.pool = Object.assign(emptyPool(), P.pool || {}); P.pool.R += n; P.fbKeep = (P.fbKeep || 0) + n;
        L(s, ctrl, `🔥 Maîtrise du feu : ${pn(s, ctrl)} ajoute ${'{R}'.repeat(n)} (gardé jusqu'à la fin du combat).`, src ? [src.key] : []); }],
      [/^unattach CARDNAME$/, () => { const e = src && s.cards[src.id]; if (!e || !e.attachedTo) return false; e.attachedTo = null; L(s, ctrl, `§0 n'est plus attaché(e).`, [e.key]); }],
      [/^give CARDNAME's backup abilities to that creature until end of turn$/, () => { const c = itCard(); const e = self(); if (!c || !e || c.id === e.id || zoneOf(s, c.id) !== 'battlefield') return; // « If that's another creature »
        const ls = lines2(info(s.db, e).text); const k = ls.findIndex((l) => /^Backup \d+/.test(l)); const ab = k >= 0 ? ls.slice(k + 1).filter((l) => l.trim()).join('\n') : '';
        if (!ab) return; c.bkTxt = (c.bkTxt ? c.bkTxt + '\n' : '') + ab; L(s, ctrl, `§0 gagne les capacités de renfort de §1 jusqu'à la fin du tour.`, [c.key, e.key]); }],
      [/^attach CARDNAME to that token$/, () => {
        const c = lastTok && lastTok.length && s.cards[lastTok[lastTok.length - 1]]; const e = src && s.cards[src.id];
        if (!c || !e || zoneOf(s, e.id) !== 'battlefield' || zoneOf(s, c.id) !== 'battlefield') return false;
        e.attachedTo = c.id; e.x = Math.min(0.94, c.x + 0.015); e.y = Math.max(0, c.y - 0.06); L(s, ctrl, `§0 est attaché(e) à §1.`, [e.key, c.key]);
      }],
      [/^attach CARDNAME to target creature(?: you control)?$/, () => {
        const c = tCard(); const e = src && s.cards[src.id];
        if (!c || !e || zoneOf(s, e.id) !== 'battlefield') return false;
        e.attachedTo = c.id; e.x = Math.min(0.94, c.x + 0.015); e.y = Math.max(0, c.y - 0.06);
        L(s, ctrl, `§0 est attaché(e) à §1.`, [e.key, c.key]);
      }],
      // Défausses et sacrifices
      [/^(?:then )?discard your hand$/, () => {
        const h = s.players[ctrl].zones.hand.slice();
        for (const id of h) { St().moveCard(s, ctrl, id, { zone: 'graveyard' }, true); fire(s, 'oppdiscard', { pid: ctrl, card: s.cards[id] }); }
        L(s, ctrl, `${pn(s, ctrl)} défausse sa main (${h.length} carte(s)).`, []);
      }],
      [/^(?:you )?discard NW cards?$/, (m) => addChoice(s, ctrl, 'discard', N(m[1], it), null, reason)],
      // Flagelleur : « each player who can't discards a card » (ceux qui n'ont rien pu sacrifier)
      [/^each (player|opponent) who can't discards? a card$/, (m) => {
        for (const q of m[1] === 'player' ? living(s) : opps) {
          const has = bfCards(s).some((o) => o.ctrl === q && (isCreature(s.db, o) || isType(s.db, o, 'Planeswalker')));
          if (!has) addChoice(s, q, 'discard', 1, null, reason);
        }
      }],
      // « Discard a card unless CARDNAME entered this turn » (Hacker du circuit lunaire)
      [/^(?:you )?discard (?:a|NW) cards? unless (?:CARDNAME|it) entered(?: the battlefield)? this turn$/, (m) => {
        const c = self() || itCard();
        if (c && s.turn && c.zT === s.turn.n) { L(s, ctrl, `§0 est arrivée ce tour-ci : rien n'est défaussé.`, [c.key], 'sys'); return; }
        addChoice(s, ctrl, 'discard', m[1] ? N(m[1], it) : 1, null, reason);
      }],
      // Ob Nixilis : « destroy all tapped creatures your opponents control »
      [/^destroy all tapped creatures your opponents control$/, () => {
        let n = 0;
        for (const c of creaturesOf()) if (c.ctrl !== ctrl && c.tapped) { destroy(s, c.id, ctrl); n++; }
        it.destroyed = (it.destroyed || 0) + n;
        L(s, ctrl, `${n} créature(s) engagée(s) adverse(s) détruite(s).`, []);
      }],
      [/^(?:you )?discard (?:a|NW) cards? unless you attacked this turn$/, (m) => {
        if (s.turn && s.players[ctrl] && s.players[ctrl].atkTurn === s.turn.n) { L(s, ctrl, `${pn(s, ctrl)} a attaqué ce tour : rien n'est défaussé.`, [], 'sys'); return; }
        addChoice(s, ctrl, 'discard', m[1] ? N(m[1], it) : 1, null, reason);
      }],
      [/^(?:then )?(?:you )?discard NW cards? at random$/, (m) => randomDiscard(s, ctrl, N(m[1], it))],
      [/^each (player|opponent) discards NW cards?$/, (m) => { for (const q of m[1] === 'player' ? living(s) : opps) addChoice(s, q, 'discard', N(m[2], it), null, reason); }],
      [/^target (?:player|opponent) discards NW cards?$/, (m) => { const t = tPlayer(); if (!t) return false; addChoice(s, t, 'discard', N(m[1], it), null, reason); }],
      [/^target (?:player|opponent) discards NW cards? at random$/, (m) => { const t = tPlayer(); if (!t) return false; randomDiscard(s, t, N(m[1], it)); }],
      [new RegExp('^(?:you )?sacrifice NW ' + PERM + '$'), (m) => addChoice(s, ctrl, 'sacrifice', N(m[1], it), m[2], reason)],
      [new RegExp('^each (player|opponent) sacrifices NW ' + PERM + '$'), (m) => { for (const q of m[1] === 'player' ? living(s) : opps) addChoice(s, q, 'sacrifice', N(m[2], it), m[3], reason); }],
      // Décret craquant : « each opponent sacrifices a creature with the greatest power among creatures that player controls »
      // « If that land is a Mountain, add {R} » (Koth, the Geomancer)
      [/^if that land is (?:a|an) ([a-z]+), add (\{[^}]+\})$/, (m) => {
        const c = (it.ctxId && s.cards[it.ctxId]) || refCard() || lastC;
        if (!c || !isType(s.db, c, m[1])) return false;
        addMana(s, ctrl, [m[2].slice(1, -1)], null);
        L(s, ctrl, `§0 est bien ${m[1]} : ajout de ${m[2]}.`, [c.key]);
      }],
      // « each opponent sacrifices a creature or planeswalker with the greatest mana value among … » (Soul Shatter)
      [/^each opponent sacrifices a creature or planeswalker with the greatest mana value among creatures and planeswalkers they control$/, () => {
        for (const q of opps) {
          const list = bfCards(s).filter((o) => o.ctrl === q && (isCreature(s.db, o) || isType(s.db, o, 'Planeswalker')));
          if (!list.length) continue;
          const max = Math.max(...list.map((o) => mvOf(s, o)));
          const pickC = list.filter((o) => mvOf(s, o) === max)[0];
          if (pickC) { St().moveCard(s, q, pickC.id, { zone: 'graveyard' }, true); L(s, q, `${pn(s, q)} sacrifie §0 (valeur de mana la plus élevée).`, [pickC.key]); fire(s, 'F:Sacrificed', { pid: q, card: pickC }); }
        }
      }],
      [/^each opponent sacrifices a creature with the greatest power among creatures (?:that player|they) controls?$/, () => {
        for (const q of opps) {
          const list = bfCards(s).filter((o) => o.ctrl === q && isCreature(s.db, o));
          if (!list.length) continue;
          const max = Math.max(...list.map((o) => pt(s, o).p));
          const pickC = list.filter((o) => pt(s, o).p === max)[0];
          if (pickC) { St().moveCard(s, q, pickC.id, { zone: 'graveyard' }, true); L(s, q, `${pn(s, q)} sacrifie §0 (la plus grande force).`, [pickC.key]); fire(s, 'F:Sacrificed', { pid: q, card: pickC }); }
        }
      }],
      [new RegExp('^defending player sacrifices NW ' + PERM + '$'), (m) => { const q = it.ctxPid; if (!q || !s.players[q]) return false; addChoice(s, q, 'sacrifice', N(m[1], it), m[2], reason); }],
      [new RegExp('^target (?:player|opponent) sacrifices NW ' + PERM + '$'),(m) => { const t = tPlayer(); if (!t) return false; addChoice(s, t, 'sacrifice', N(m[1], it), m[2], reason); }],
    ];
    const compiled = P.map(([re, fn]) => [new RegExp(re.source.replace(/NW/g, NW), 'i'), fn]);

    // Quantités calculées : « equal to the result », « where X is the number of … », « its power »…
    function qtyOf(ph) {
      ph = String(ph || '').trim().replace(/\.$/, '').toLowerCase();
      let m;
      if (/^(?:the )?result$|^the result of (?:the|that) roll$/.test(ph)) return it.lastRoll != null ? it.lastRoll : null;
      if ((m = ph.match(/^the number of (other )?(.+?) you control$/))) {
        const f = m[2].replace(/s$/, '');
        return bfCards(s).filter((c) => c.ctrl === ctrl && !(m[1] && src && c.id === src.id) && (/^permanent$/.test(f) || matchF(s, c, f))).length;
      }
      if ((m = ph.match(/^the number of (.+?) on the battlefield$/))) return bfCards(s).filter((c) => matchF(s, c, m[1].replace(/s$/, ''))).length;
      if (/^the number of cards in your hand$/.test(ph)) return s.players[ctrl].zones.hand.length;
      if (/^the number of cards in your graveyard$/.test(ph)) return s.players[ctrl].zones.graveyard.length;
      if ((m = ph.match(/^the number of (.+?) cards? in your graveyard$/))) return s.players[ctrl].zones.graveyard.filter((id) => s.cards[id] && matchF(s, s.cards[id], m[1])).length;
      if (/^the number of opponents you have$/.test(ph)) return opps.length;
      if (/^the number of experience counters you have$/.test(ph)) return (s.players[ctrl].pc || {}).xp || 0;
      if ((m = ph.match(/^its (power|toughness)$/)) && (lastC || it.dry)) return it.dry ? 1 : m[1] === 'power' ? lastPow : pt(s, lastC).t;
      if ((m = ph.match(/^that creature's (power|toughness)$/))) { if (it.dry) return 1; const c = it.ctxId && s.cards[it.ctxId]; if (!c) return null; const v = pt(s, c); return m[1] === 'power' ? v.p : v.t; }
      if ((m = ph.match(/^(?:its|cardname's|CARDNAME's) (power|toughness)$/i))) { const c = src && s.cards[src.id]; if (!c) return null; const v = pt(s, c); return m[1] === 'power' ? v.p : v.t; }
      if ((m = ph.match(/^the greatest power among (.+?) you control$/))) return Math.max(0, ...bfCards(s).filter((c) => c.ctrl === ctrl && isCreature(s.db, c)).map((c) => pt(s, c).p));
      if ((m = ph.match(/^your devotion to (\w+)(?: and (\w+))?$/))) {
        const cols = [m[1], m[2]].filter(Boolean).map((w) => COLW[w]).filter(Boolean); if (!cols.length) return null;
        let n = 0; for (const c of bfCards(s)) if (c.ctrl === ctrl) for (const sym of String(info(s.db, c).cost || '').matchAll(/\{([^}]+)\}/g)) if (cols.some((x) => sym[1].toUpperCase().includes(x))) n++;
        return n + fgForPid(s, 'Devotion', ctrl).length;
      }
      if (/^the (?:total )?life lost this way$/.test(ph)) return it.dry ? 1 : lifeLost;
      if ((m = ph.match(/^the sacrificed (?:creature|artifact|permanent)'s (power|toughness|mana value)$/i))) return it.dry ? 1 : m[1] === 'power' ? (it.sacPow || 0) : m[1] === 'toughness' ? (it.sacTough || 0) : (it.sacMV || 0);
      if (/^the number of cards in (?:target opponent's|that player's) hand$/.test(ph)) return it.dry ? 1 : null;
      if (/^your life total$/.test(ph)) return s.players[ctrl].life;
      if (/^that much$|^the damage dealt$/.test(ph)) return it.dmg != null ? it.dmg : null;
      if (/^\d+$/.test(ph)) return +ph;
      return null;
    }
    function qtyRewrite(t) {
      let m, v;
      // « …, where X is … » → remplace X
      if ((m = t.match(/^(.*?),? where X is (.+?)\.?$/i)) && (v = qtyOf(m[2])) != null) t = m[1].replace(/\bX\b/g, String(v)).replace(/\+X\b/g, '+' + v).replace(/-X\b/g, '-' + v);
      // « a number of Treasure tokens equal to the result »
      if ((m = t.match(/^(.*?)a number of (.+?) equal to (.+?)\.?$/i)) && (v = qtyOf(m[3])) != null) t = `${m[1]}${v} ${m[2]}`;
      // « draw cards equal to … », « gain life equal to … », « deals damage equal to … to … »
      if ((m = t.match(/^(.*?\b(?:draws?))\s+cards equal to (.+?)\.?$/i)) && (v = qtyOf(m[2])) != null) t = `${m[1]} ${v} cards`;
      if ((m = t.match(/^(.*?\b(?:gains?|loses?)) life equal to (.+?)\.?$/i)) && (v = qtyOf(m[2])) != null) t = `${m[1]} ${v} life`;
      if ((m = t.match(/^(.*?\bdeals?) damage equal to (.+?) to (.+?)\.?$/i)) && (v = qtyOf(m[2])) != null) t = `${m[1]} ${v} damage to ${m[3]}`;
      if ((m = t.match(/^(.*?)\bmills? cards equal to (.+?)\.?$/i)) && (v = qtyOf(m[2])) != null) t = `${m[1]}mills ${v} cards`; // bug : le verbe « mills » disparaissait (Altar of Dementia)
      // « Draw a card for each creature you control » (Ajani) → « Draw N cards »
      if ((m = t.match(/^(.*?)\b(?:a|one|two|three) (\w+) for each (.+?)\.?$/i)) && (v = countEach(s, ctrl, m[3], src)) != null) {
        const one = /^(a|one)$/i.test(m[2]) ? 1 : NUM[m[2].toLowerCase()] || 1;
        t = `${m[1]}${v * one} ${/\b(?:card|token|creature|life|permanent|counter)$/i.test(m[2]) ? m[2].replace(/s$/, '') : m[2]}${v * one === 1 ? '' : 's'}`;
      }
      return t;
    }

    // Ascend sur un éphémère / rituel : vérifié à la résolution.
    if (!it.dry && src && /\bAscend\b/.test(info(s.db, src).text)) checkAscend(s, ctrl, true);
    const ctrlCond = (x) => {
      const ifc = x.match(/^if you control (a|an|another|no|(?:one|two|three|four|five|six|seven|\d+) or (?:more|fewer)) (.+?), (.+)$/i); if (!ifc) return false;
      let fl = ifc[2].replace(/s$/, '');
      const have = bfCards(s).filter((o) => o.ctrl === ctrl && !(ifc[1] === 'another' && src && o.id === src.id) && (/^permanent$/i.test(fl) || matchF(s, o, fl))).length;
      const q = ifc[1].toLowerCase(); const k = parseInt(q, 10) || NUM[q.split(' ')[0]] || 1;
      return q === 'no' ? have === 0 : /fewer/.test(q) ? have <= k : have >= k;
    };
    let kSkip = null;
    for (const sent0 of sentences) {
      if (stop) break;
      // Ordre des cartes à choisir (Ponder) : la suite du texte attend la fin du choix (finishSearch)
      { const ps = s.players[ctrl]; if (!it.dry && ps && ps.rollHold && ps.rollHold.pending && !ps.rollHold.then) { ps.rollHold.then = { it: Object.assign({}, it, { targets: (it.targets || []).slice(ti) }), text: sentences.slice(sentences.indexOf(sent0)).join('. '), srcId: src ? src.id : null }; break; } }
      { const ps = s.players[ctrl]; if (!it.dry && ps && ps.search && ps.search.hold) { ps.search.hold = false; ps.search.then = { it: Object.assign({}, it, { targets: (it.targets || []).slice(ti) }), text: sentences.slice(sentences.indexOf(sent0)).join('. '), srcId: src ? src.id : null }; break; } }
      let sent = sent0;
      // « … unless they discard a card. If you're the monarch, instead … » (Court of Ambition) : la variante remplace la phrase
      { const k0m = sentences.indexOf(sent0); const nxm = sentences[k0m + 1];
        const altm = nxm && nxm.match(/^if you(?:['’]| a)re the monarch, instead (.+)$/i);
        if (altm) { if (s.monarch === ctrl) { sentences[k0m + 1] = altm[1]; continue; } sentences[k0m + 1] = ''; } }
      if (/^Ascend\b/i.test(sent)) continue;
      // « You may pay {2}/3 life. If you do, X. » : le joueur choisit (op mayPay) ; la suite du texte reprend après la réponse
      { const k0 = sentences.indexOf(sent0); const mp = sent.match(/^you may pay ((?:\{[^}]+\})+|\d+ life)\.?$/i); const nx2 = sentences[k0 + 1]; const ido = nx2 && nx2.match(/^if you do, (.+?)\.?$/i);
        if (mp && ido) {
          if (it.dry) { sentences[k0 + 1] = ido[1]; continue; }
          const rest = sentences.slice(k0 + 2).join('. ');
          const life = /life/i.test(mp[1]) ? parseInt(mp[1], 10) : 0; const cost = life ? null : mp[1];
          const can = life ? s.players[ctrl].life >= life : planPay(s, ctrl, cost, 0, 0).ok;
          if (can) addAsk(s, ctrl, `Payer ${life ? life + ' PV' : cost} pour : « ${ido[1]} » (${St().cardName(s, src || { key: it.key })}) ?`, { op: 'mayPay', it: Object.assign({}, it, { targets: (it.targets || []).slice(ti) }), srcId: src ? src.id : null, life, cost, yes: ido[1] + (rest ? '. ' + rest : ''), no: rest }, it.key);
          else { L(s, ctrl, `${pn(s, ctrl)} ne peut pas payer ${life ? life + ' PV' : cost}.`, [], 'sys'); if (rest) applyEffects(s, Object.assign({}, it, { targets: (it.targets || []).slice(ti) }), rest, src); }
          stop = true; continue;
        }
      }
      // « You may cast any number of … spells with mana value N or less from among them … » : lancés pendant la résolution (op castAmong),
      // la suite du texte (« Then put … that weren't cast … ») reprend après le choix
      { const ca = !it.dry && sent.match(/^(?:you may )?cast any number of ((?:[a-z]+ )?)spells(?: with mana value (\w+) or less)? from among them without paying their mana costs\.?$/i);
        if (ca) {
          const n = ca[2] ? N(ca[2], it) : Infinity, f = ca[1].trim().toLowerCase();
          const ids = (it.lastEx || []).filter((id) => { const c = s.cards[id]; return c && zoneOf(s, id) === 'exile' && !isType(s.db, c, 'Land') && mvOf(s, c) <= n && (!f || matchF(s, c, f)); });
          if (ids.length) {
            const rest = sentences.slice(sentences.indexOf(sent0) + 1).join('. ');
            addMulti(s, ctrl, `${St().cardName(s, src || { key: it.key })} : choisis les sorts à lancer sans payer leur coût (lancés dans l'ordre de la liste).`,
              ids.map((x) => ({ v: x, key: s.cards[x].key, label: St().cardName(s, s.cards[x]), sel: false })), { op: 'castAmong', it: Object.assign({}, it, { targets: (it.targets || []).slice(ti) }), srcId: src ? src.id : null, rest }, it.key);
            stop = true;
          }
          continue;
        }
      }
      // « When you do, … » (capacité réflexive, après un « you may pay … ») : nouvelle capacité sur la pile, avec les cibles déjà choisies
      const wy = sent.match(/^when you do, (.+?)\.?$/i);
      if (wy) {
        if (it.dry) continue;
        const per = wy[1].match(/^for each opponent, (.+?) that player controls$/i);
        // « pour chaque adversaire » : une capacité par adversaire, dont la cible doit être contrôlée par cet adversaire (tOwner)
        (per ? opps : [null]).forEach((q, k) => {
          const tx = (per ? per[1] + ' an opponent controls' : wy[1]).replace(/\bup to one target\b/i, 'target');
          const tg = (it.targets || []).slice(ti + k, ti + k + 1).filter((t) => !q || ownerTOk(s, { tOwner: q }, t)); const nT = countTargets(tx);
          pushItem(s, { kind: 'ability', trig: true, srcId: src ? src.id : it.srcId || null, key: it.key, ctrl, text: tx, cond: 'quand vous faites ainsi', needT: nT > tg.length, nT, targets: tg, ctxPid: q, tOwner: q || undefined });
          L(s, ctrl, `⚡ Capacité réflexive de §0 : « ${tx} »${q ? ' (permanent de ' + pn(s, q) + ')' : ''}.`, [it.key]);
        });
        continue;
      }
      // « X. If you control six or more lands, Y instead. » (Scute Swarm) : si la condition est remplie, X est remplacé par Y
      const nx = sentences[sentences.indexOf(sent0) + 1];
      if (!it.dry && nx && /^if you control .+, .+ instead\.?$/i.test(nx) && ctrlCond(nx)) continue;
      if (/^if you control .+, .+ instead\.?$/i.test(sent)) sent = sent.replace(/ instead\.?$/i, '');
      // Kicker : « If this spell was kicked, … » / « When ~ enters, if it was kicked, … » (« … instead » remplace la phrase d'avant)
      {
        const kicked = !!(it.kicked || it.optPaid || (src && src.kicked));
        const KRE = /^if (?:(?:this spell|CARDNAME|it|~) was kicked(?: with its [^,]+ kicker)?|this spell's additional cost was paid), (?:instead )?(.+)$/i;
        if (kSkip && sent0 === kSkip) { kSkip = null; continue; }
        if (!it.dry && nx && KRE.test(nx) && / instead\.?$/i.test(nx) && kicked) {
          // « It deals 4 damage instead » : même phrase, nouveau montant (Burst Lightning)
          const rep = nx.match(KRE)[1].replace(/ instead\.?$/i, '');
          const dm = rep.match(/^(?:it|CARDNAME|~) deals (\S+) damage(?: to (?:that [^,.]+|them|it))?$/i);
          if (dm && /deals \S+ damage/i.test(sent)) { sent = sent.replace(/deals \S+ damage/i, `deals ${dm[1]} damage`); kSkip = nx; }
          else continue;
        }
        const kk = sent.match(KRE);
        if (kk) { if (!it.dry && !kicked) continue; sent = kk[1].replace(/ instead\.?$/i, '').replace(/^(?:it|~) (deals|gets|gains|has)\b/i, 'CARDNAME $1'); }
      }
      // « If you control a creature with power 4 or greater, draw a card » / « If you control three or more artifacts, … »
      const ifc = sent.match(/^if you control (a|an|another|no|(?:one|two|three|four|five|six|seven|\d+) or (?:more|fewer)) (.+?), (.+)$/i);
      if (ifc && !/^if you control a commander/i.test(sent)) {
        if (it.dry) sent = ifc[3];
        else {
          let fl = ifc[2].replace(/s$/, ''); let minP = null, mm, diffNames = false;
          if (/ with different names?$/i.test(fl)) { diffNames = true; fl = fl.replace(/ with different names?$/i, ''); } // Champ des morts (le « s » final a déjà été retiré)
          if ((mm = fl.match(/^(.+?) with power (\d+) or greater$/i))) { fl = mm[1]; minP = +mm[2]; }
          const pool = bfCards(s).filter((o) => o.ctrl === ctrl && !(ifc[1] === 'another' && src && o.id === src.id) && (/^permanent$/i.test(fl) || matchF(s, o, fl)) && (minP == null || pt(s, o).p >= minP));
          const have = diffNames ? new Set(pool.map((o) => (s.db[o.key] || {}).name)).size : pool.length;
          const q = ifc[1].toLowerCase(); const k = parseInt(q, 10) || NUM[q.split(' ')[0]] || 1;
          const ok = q === 'no' ? have === 0 : /fewer/.test(q) ? have <= k : have >= k;
          if (!ok) continue;
          sent = ifc[3];
        }
      }
      // Table de dé : « 1—9 | effet » / « 20 | effet » (selon le dernier lancer)
      const tbl = sent.match(/^(\d+)(?:\s*[—–-]\s*(\d+))?\s*\|\s*(.+)$/);
      if (tbl && it.dry) sent = tbl[3];
      else if (tbl) {
        if (it.lastRoll == null) { manual.push(sent); continue; }
        const lo = +tbl[1], hi = tbl[2] ? +tbl[2] : lo;
        if (it.lastRoll < lo || it.lastRoll > hi) continue;
        sent = tbl[3];
      }
      if (it.chosenType) { // type choisi par le sort : « creatures that aren't of the chosen type » → « non-Elf creatures »
        const T = it.chosenType;
        sent = sent.replace(/creatures that aren't of the chosen type/gi, 'non-' + T + ' creatures')
          .replace(/(\w+ )?creature cards of the chosen type/gi, (m0, a) => (a || '') + T + ' creature cards')
          .replace(/creatures (you|they|that player) controls? of (?:the chosen|that) type/gi, T + ' creatures $1 control')
          .replace(/creature spells of the chosen type/gi, T + ' creature spells')
          .replace(/creatures of the chosen type/gi, T + ' creatures');
      }
      // « put a +1/+1 counter on it, then create … equal to its power » (Krenko) : la quantité se lit après la première partie
      if (!/,? then .*\bequal to\b/i.test(sent)) sent = qtyRewrite(sent);
      const emi = sent.match(/^if CARDNAME is in the command zone or on the battlefield, (.+)$/i);
      if (emi && it.dry) sent = emi[1]; else if (emi) { const z = src && zoneOf(s, src.id); if (z !== 'command' && z !== 'battlefield') continue; sent = emi[1]; }
      const bless = sent.match(/^if you have the city's blessing, (.+)$/i);
      if (bless) { if (!it.dry && !s.players[ctrl].blessing) continue; sent = bless[1]; }
      const cond = sent.match(/^if CARDNAME is (un)?tapped, (.+)$/i);
      if (cond && it.dry) sent = cond[2];
      else if (cond) {
        const me2 = src && s.cards[src.id];
        if (!me2 || !!me2.tapped !== !cond[1]) continue;
        sent = cond[2];
      }
      // « If X is 5 or more, … » (Rempart martial)
      const xc = sent.match(/^if x is (\d+) or (more|less), (.+)$/i);
      if (xc && it.dry) sent = xc[3];
      else if (xc) {
        const v = it.x || 0;
        if (/more/.test(xc[2]) ? v < +xc[1] : v > +xc[1]) continue;
        sent = xc[3];
      }
      if (/^(?:you may )?search your library for /i.test(sent)) { if (!it.dry) startSearch(s, ctrl, sent, it); continue; }
      // Sorts « Choose a creature type / a color. … » : on demande, puis la suite est appliquée avec le choix
      const chT = sent.match(/^choose a (creature type|color)\.?$/i);
      if (chT && it.dry) { if (/type/i.test(chT[1])) it.chosenType = 'Elf'; else it.chosenColor = 'W'; continue; } // analyse : type fictif pour lire la suite
      if (chT && !it.chosenType && !it.chosenColor) {
        const rest = sentences.slice(sentences.indexOf(sent0) + 1).join(' ');
        const sub = Object.assign({}, it, { targets: (it.targets || []).slice(ti) });
        if (/type/i.test(chT[1])) { const sug = typeSuggestions(s, ctrl); addPick(s, ctrl, `${St().cardName(s, src || { key: it.key })} : choisis un type de créature`, sug.all, { op: 'ctypeSpell', sub, rest, srcId: src ? src.id : null }, it.key, sug.mine.length); }
        else addPick(s, ctrl, `${St().cardName(s, src || { key: it.key })} : choisis une couleur`, ['W', 'U', 'B', 'R', 'G'], { op: 'colorSpell', sub, rest, srcId: src ? src.id : null }, it.key, 5, ['Blanc', 'Bleu', 'Noir', 'Rouge', 'Vert']);
        break;
      }
      // « You may … » : le joueur choisit (oui → l'effet et ses « If you do, … » ; non → on les saute).
      if (/^you may /i.test(sent) && !it.mayOk && !it.dry && !MAYPLAY_RE.test(sent) && !/^you may cast any number of spells from among/i.test(sent) && !/ from among them\b/i.test(sent)) {
        const si = sentences.indexOf(sent0);
        const after = sentences.slice(si + 1);
        let k = 0; while (k < after.length && /^(if|when) you do\b/i.test(after[k])) k++;
        const sub = Object.assign({}, it, { targets: (it.targets || []).slice(ti), mayOk: true });
        addAsk(s, ctrl, `${St().cardName(s, src || { key: it.key })} : « ${frSentence(s, (src && src.key) || it.key, sent) || sent.replace(/CARDNAME/g, '~')} » — le faire ?`,
          { op: 'mayDo', sub, yes: [sent.replace(/^you may /i, '')].concat(after.slice(0, k)).join(' '), rest: after.slice(k).join(' '), srcId: src ? src.id : null }, it.key);
        break;
      }
      const clauses = sent.replace(/\.$/, '').replace(/\b(gets? [+-]\w+\/[+-]\w+) and (gains?) /gi, '$1 AND_$2 ')
        .replace(/\b(gains?) ([a-z ,' -]+?) and (gets? [+-]\w+\/[+-]\w+)/gi, '$3 AND_$1 $2') // « gain trample and get +X/+X » (Charge écrasante)
        // « … damage to each creature and each player » (Crypt Rats) : ne pas couper à « and each »,
        // sinon la phrase se scinde en deux moitiés qu'aucun motif ne reconnaît
        .replace(/damage to each creature and each player/gi, 'damage to each creature AND_each player')
        .replace(/, can attack as though it didn't have defender, and assigns/gi, ', can attack as though it didn\'t have defender, AND_assigns').replace(/^you may /i, '').replace(/^if you do, /i, '').split(/,? and (?=(?:you |each |target |CARDNAME |it |add |amass |choose |connive |counter |destroy |detain |distribute |discard |draw |exile |explore |fight |gain |goad |incubate |investigate |lose |manifest |mill |proliferate |put |regenerate |return |reveal |roll |sacrifice |scry |shuffle |surveil |suspect |tap |transform |untap |venture ))|,? then /i);
      let prevVerb = null, prevSubj = null;
      for (let cl of clauses) {
        if (stop) break;
        cl = qtyRewrite(cl.trim().replace(/AND_/g, 'and ').replace(/^you may /i, '').replace(/^then /i, ''));
        // « Until end of turn, creatures you control get +2/+2 » : les motifs attendent la durée en fin de phrase
        if (/^until end of turn, /i.test(cl)) cl = cl.replace(/^until end of turn, /i, '').replace(/\.?$/, '') + ' until end of turn';
        if (!cl) continue;
        cl = cl.replace(/^([A-Z])(?=[a-z])/, (x) => x.toLowerCase()); // « Each player… » → comparaisons en minuscules
        if (lastTok && lastTok.length && /^it gains /.test(cl)) cl = cl.replace(/^it gains /, 'that token gains '); // « It gains haste » après une mise en jeu
        if (/^target /i.test(cl) && prevVerb) cl = prevVerb + ' ' + cl; // « Destroy target artifact and target enchantment »
        // « Each player discards their hand, then draws seven cards » : le sujet continue
        if (prevSubj && /^(draws|discards|loses|gains|sacrifices|mills|creates|shuffles|returns|puts)\b/i.test(cl)) cl = prevSubj + ' ' + cl;
        const sj = cl.match(/^(each player|each opponent)\b/i); if (sj) prevSubj = sj[1];
        const vb = cl.match(/^(destroy|exile|tap|untap)\b/i); prevVerb = vb ? vb[1] : null;
        let done = false;
        for (const [re, fn] of compiled) {
          const m = cl.match(re);
          if (m) {
            const n0 = it.dry ? 0 : s.nextId; const r = it.dry ? true : fn(m); done = r !== false;
            // jetons créés par cette phrase → « Sacrifice them / That token gains … » dans la suivante
            if (!it.dry && s.nextId !== n0) { const nt = bfCards(s).filter((o) => o.token && +o.id.slice(1) >= n0).map((o) => o.id); if (nt.length) lastTok = nt; }
            break;
          }
        }
        if (!done) manual.push(cl);
      }
    }
    const nameKey = src ? src.key : it.key;
    if (manual.length && it.dry) { it.dryOut.push(...manual); return; }
    if (manual.length) L(s, ctrl, `✋ À faire à la main pour §0 : « ${manual.join(' · ').slice(0, 300)} »`, [nameKey], 'manual');
  }
  // Phrase française correspondant à une phrase anglaise du texte Oracle : même ligne (les textes FR / EN ont en général
  // les mêmes paragraphes), puis la phrase française de même rang dans la ligne ; sinon la ligne entière.
  function frSentence(s, key, sent) {
    const d = s.db && s.db[key]; if (!d || !d.textFr || !d.text) return null;
    const strip = (t) => t.replace(/\([^)]*\)/g, '').trim();
    const en = d.text.split('\n').map(strip), fr = d.textFr.split('\n').map(strip);
    if (en.length !== fr.length) return null;
    const nm = d.name ? d.name.split(' // ')[0] : '';
    const nrm = (t) => t.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    const target = nrm(sent.replace(/CARDNAME/g, nm));
    for (let i = 0; i < en.length; i++) {
      const ss = en[i].split(/(?<=\.)\s+/); const j = ss.findIndex((x) => { const a = nrm(x); return a && (a.includes(target) || target.includes(a)); });
      if (j < 0) continue;
      const fs = fr[i].split(/(?<=\.)\s+/);
      let out = fs.length === ss.length ? fs[j] : fr[i];
      // « Quand … arrive, vous pouvez … » : on garde l'effet si la phrase anglaise demandée ne contient pas le déclencheur
      if (!/^(when|whenever|at)\b/i.test(sent)) out = out.replace(/^(?:Quand|Lorsque|Chaque fois que?|À chaque fois que?|Au début)[^,]*,\s*/i, '');
      return out.replace(/\.$/, '').replace(/^./, (x) => x.toUpperCase());
    }
    return null;
  }
  // ---------- Recherche dans la bibliothèque ----------
  const FILTER_FR = (f) => String(f || '').replace(/\bbasic land\b/i, 'terrain de base').replace(/\bland\b/i, 'terrain').replace(/\bcreature\b/i, 'créature')
    .replace(/\bartifact\b/i, 'artefact').replace(/\benchantment\b/i, 'enchantement').replace(/\binstant\b/i, 'éphémère').replace(/\bsorcery\b/i, 'rituel')
    .replace(/\bplaneswalker\b/i, 'planeswalker').replace(/\blegendary\b/i, 'légendaire').replace(/\bor\b/gi, 'ou').replace(/\band\b/gi, 'et');
  function startSearch(s, pid, sent, it) {
    const p = s.players[pid];
    const body = sent.replace(/^(?:you may )?search your library for /i, '');
    const m = body.match(/^(?:up to )?(a|an|one|two|three|four|five|x|\d+) (.*?)\bcards?\b(.*)$/i);
    const n = m ? N(m[1], it) : 1;
    let filter = m ? m[2].trim() : '';
    let rest = m ? m[3] : body;
    let name = null, mv = null, mm;
    if ((mm = rest.match(/^ named ([^,]+)/i))) name = mm[1].trim();
    if ((mm = rest.match(/with (?:mana value|converted mana cost) (\d+|x) or (less|greater)/i))) mv = { n: mm[1].toLowerCase() === 'x' ? (it.x || 0) : +mm[1], op: mm[2].toLowerCase() };
    else if ((mm = rest.match(/with (?:mana value|converted mana cost) (?:equal to )?(\d+)\b/i))) mv = { n: +mm[1], op: 'eq' };
    else if (/with the same mana value as CARDNAME/i.test(rest)) mv = { n: (s.db[it.key] || {}).cmc || 0, op: 'eq' }; // Transfigure
    let dests;
    if (/put one onto the battlefield tapped and the other into your hand/i.test(rest)) dests = ['bft', 'hand'];
    else if (/onto the battlefield tapped/i.test(rest)) dests = ['bft'];
    else if (/onto the battlefield/i.test(rest)) dests = ['bf'];
    else if (/into your hand/i.test(rest)) dests = ['hand'];
    else if (/on top/i.test(rest)) dests = ['top'];
    else if (/into your graveyard/i.test(rest)) dests = ['gy'];
    else if (/exile (?:it|that card|them)/i.test(rest)) dests = ['exile'];
    else dests = ['hand'];
    p.searching = true; p.peek = []; fire(s, 'F:SearchedLibrary', { pid });
    p.search = { n, filter, name, mv, dests, picked: 0, reveal: /reveal/i.test(rest) || dests[0] !== 'hand', key: it.key, toTop: [], optional: /^you may/i.test(sent) || /up to/i.test(body) };
    const DFR = { hand: 'dans ta main', bf: 'sur le champ de bataille', bft: 'sur le champ de bataille engagée', top: 'sur le dessus de ta bibliothèque', gy: 'au cimetière', exile: 'en exil' };
    p.search.label = `${n > 1 ? n + ' cartes' : 'une carte'}${filter ? ' « ' + FILTER_FR(filter) + ' »' : ''}${name ? ' nommée ' + name : ''}${mv ? ` (valeur de mana ${mv.op === 'less' ? '≤' : mv.op === 'greater' ? '≥' : '='} ${mv.n})` : ''} → ${dests.map((d) => DFR[d]).join(' puis ')}`;
    L(s, pid, `🔎 ${pn(s, pid)} cherche dans sa bibliothèque : ${p.search.label}.`, [], 'sys');
  }
  function matchSearch(s, c, spec) {
    if (!spec || !c || !c.key) return !!(c && c.key);
    if (spec.fg) return fgValid(s, spec.fgSrc, spec.fg, { card: c }); // recherche d'un script Forge (« Land.Basic »)
    const d = s.db[c.key] || {};
    if (spec.name && !new RegExp('^' + spec.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(d.name || '')) return false;
    const f = String(spec.filter || '').replace(/\b(a|an)\b/gi, '').trim();
    if (f && !matchF(s, c, f)) return false;
    if (spec.mv) { const v = d.cmc || 0; if (spec.mv.op === 'less' ? v > spec.mv.n : spec.mv.op === 'greater' ? v < spec.mv.n : v !== spec.mv.n) return false; }
    if (spec.pw) { const v = parseInt(d.power, 10) || 0; if (spec.pw.op === 'less' ? v > spec.pw.n : v < spec.pw.n) return false; }
    return true;
  }
  // « Return target Dragon creature card from your graveyard to your hand » : même fenêtre que la recherche
  // (cartes valides surlignées, filtre « Valides » / « Tout »), mais dans le cimetière.
  function cardSpec(body) {
    let mv = null, mm;
    if ((mm = body.match(/with (?:mana value|converted mana cost) (\d+|x) or (less|greater)/i))) mv = { n: +mm[1] || 0, op: mm[2].toLowerCase() };
    let pw = null;
    if ((mm = body.match(/with power (\d+) or (less|greater)/i))) pw = { n: +mm[1], op: mm[2].toLowerCase() };
    const filter = body.replace(/\bwith .*$/i, '').replace(/\bcards?\b/gi, '').replace(/\b(another|target|up to (?:one|two|three|\d+))\b/gi, '').replace(/\s+/g, ' ').trim();
    return { filter, mv, pw };
  }
  function startZonePick(s, pid, o, it) {
    const p = s.players[pid];
    const spec = cardSpec(o.what);
    p.searching = true; p.peek = [];
    p.search = Object.assign({ n: o.n || 1, name: null, dests: [o.dest], picked: 0, reveal: true, key: it.key, toTop: [], optional: !!o.optional, zone: o.zone || 'graveyard' }, spec);
    if (o.dest === 'bottom' || (o.dest === 'top' && o.zone === 'hand')) p.search.reveal = false; // carte cachée : pas révélée
    if (o.fg) Object.assign(p.search, { fg: o.fg, fgSrc: o.fgSrc }); // filtre Forge (« Creature.YouCtrl »)
    if (o.attachTo) p.search.attachTo = o.attachTo;                       // la carte choisie arrive attachée
    if (o.mem || o.fgThen) Object.assign(p.search, { mem: o.mem || null, fgThen: o.fgThen || null });
    const DFR = { ex: 'exilée', hand: 'dans ta main', bf: 'sur le champ de bataille', bft: 'sur le champ de bataille engagée', top: 'sur le dessus de ta bibliothèque', bottom: 'au-dessous de ta bibliothèque', fb: 'gagne flashback ce tour-ci', cast: 'lancée sans payer son coût' };
    p.search.label = `${p.search.n > 1 ? p.search.n + ' cartes' : 'une carte'}${spec.filter ? ' « ' + FILTER_FR(spec.filter) + ' »' : ''}${spec.mv ? ` (valeur de mana ${spec.mv.op === 'less' ? '≤' : '≥'} ${spec.mv.n})` : ''} de ton cimetière → ${DFR[o.dest]}`;
    const ZN = p.search.zone === 'hand' ? 'ta main' : 'ton cimetière';
    p.search.label = p.search.label.replace('de ton cimetière', 'de ' + ZN);
    const any = p.zones[p.search.zone].some((id) => matchSearch(s, s.cards[id], p.search));
    if (!any) { L(s, pid, `Aucune carte valide dans le cimetière de ${pn(s, pid)} (${p.search.label}).`, [], 'sys'); p.search = null; p.searching = false; return; }
    L(s, pid, `${p.search.zone === 'hand' ? '✋' : '🪦'} ${pn(s, pid)} choisit dans ${p.search.zone === 'hand' ? 'sa main' : 'son cimetière'} : ${p.search.label}.`, [], 'sys');
  }
  // « Look at the top N cards… you may put a X card from among them … » : recherche limitée aux cartes regardées.
  function startDig(s, pid, top, o, it) {
    const p = s.players[pid];
    const spec = cardSpec(o.what);
    p.searching = true; p.peek = top.slice();
    p.search = Object.assign({ n: o.n || 1, name: null, dests: [o.dest], picked: 0, reveal: true, key: it.key, toTop: [], optional: true, top: top.slice(), rest: o.rest || null }, spec);
    if (o.fg) Object.assign(p.search, { fg: o.fg, fgSrc: o.fgSrc }); // filtre Forge (« Creature.YouCtrl »)
    if (o.mem || o.fgThen) Object.assign(p.search, { mem: o.mem || null, fgThen: o.fgThen || null });
    const DFR = { ex: 'en exil', hand: 'dans ta main', bf: 'sur le champ de bataille', bft: 'sur le champ de bataille engagée', hide: 'exilée face cachée (Dissimulation)', top: 'sur le dessus, dans l’ordre (la 1re choisie au-dessus)' };
    if (o.dest === 'top') p.search.reveal = false;
    p.search.label = `${p.search.n > 1 ? 'jusqu’à ' + p.search.n + ' cartes' : 'une carte'}${spec.filter ? ' « ' + FILTER_FR(spec.filter) + ' »' : ''} parmi les ${top.length} du dessus → ${DFR[o.dest]}`;
    const any = top.some((id) => matchSearch(s, s.cards[id], p.search));
    L(s, pid, `🔎 ${pn(s, pid)} regarde les ${top.length} cartes du dessus de sa bibliothèque : ${p.search.label}${any ? '' : ' (aucune carte valide)'}.`, [], 'sys');
  }
  function digRest(s, pid, top, rest) {
    const p = s.players[pid];
    const left = top.filter((id) => p.zones.library.includes(id));
    if (!left.length || !rest) return;
    p.zones.library = p.zones.library.filter((id) => !left.includes(id));
    if (rest === 'gy') { p.zones.library.unshift(...left); for (const id of left) St().moveCard(s, pid, id, { zone: 'graveyard' }, true); L(s, pid, `${pn(s, pid)} met les ${left.length} autre(s) carte(s) au cimetière.`); return; }
    for (let i = left.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [left[i], left[j]] = [left[j], left[i]]; }
    p.zones.library.push(...left);
    L(s, pid, `${pn(s, pid)} met les ${left.length} autre(s) carte(s) au-dessous de sa bibliothèque, dans un ordre aléatoire.`);
  }
  // Opposition Agent : « You control your opponents while they're searching their libraries »
  function oaCtrl(s) {
    if (!s || !s.db) return null;
    for (const o of bfCards(s)) {
      const t = (info(s.db, o).text || '');
      if (/You control your opponents while they['’]re searching their libraries/i.test(t)) return o.ctrl;
    }
    return null;
  }
  function searchPick(s, pid, id) {
    const p = s.players[pid]; const sp = p.search; const c = s.cards[id];
    if (!sp || !c) return;
    const loc = St().locate(s, id);
    if (!loc || loc.pid !== pid || loc.zone !== (sp.zone || 'library')) return;
    if (sp.top && !sp.top.includes(id)) return;
    if (!matchSearch(s, c, sp)) { warn(s, pid, `Cette carte ne correspond pas à la recherche (${sp.label}).`); return; }
    { // Opposition Agent : la carte trouvée est exilée, et son contrôleur peut la jouer
      const oa = oaCtrl(s);
      if (oa && oa !== pid) {
        sp.picked++;
        St().moveCard(s, pid, id, { zone: 'exile' }, true);
        c.mayPlay = Object.assign({}, c.mayPlay || {}, { pid: oa, until: null, anyMana: true });
        L(s, oa, `${pn(s, pid)} cherche dans sa bibliothèque : §0 est exilée. ${pn(s, oa)} peut la jouer (mana de n'importe quelle couleur).`, [c.key], 'sys');
        return;
      }
    }
    const dest = sp.dests[Math.min(sp.picked, sp.dests.length - 1)];
    sp.picked++;
    if (sp.reveal) L(s, pid, `${pn(s, pid)} révèle §0.`, [c.key]);
    if (sp.loseMV && dest !== 'fb') { const mv = (s.db[c.key] || {}).cmc || 0; loseLife(s, pid, mv); L(s, pid, pn(s, pid) + ' perd ' + mv + ' PV (valeur de mana de §0).', [c.key], 'life'); }
    if (dest === 'fb') { c.mayPlay = { pid, until: 'turn', n: s.turn ? s.turn.n : 0, flashback: true, cost: (s.db[c.key] || {}).cost || '' }; L(s, pid, `§0 gagne flashback jusqu'à la fin du tour (affichée à côté de la main).`, [c.key]); }
    else if (dest === 'cast') { p.search = null; p.searching = false; cast(s, pid, id, { free: true, force: true, byEffect: true }); return; }
    else if (dest === 'top' && sp.zone === 'hand') { St().moveCard(s, pid, id, { zone: 'library' }, true); L(s, pid, `${pn(s, pid)} met une carte de sa main sur le dessus de sa bibliothèque.`); }
    else if (dest === 'top') { p.zones.library.splice(loc.i, 1); sp.toTop.push(id); }
    else if (dest === 'bottom') { St().moveCard(s, pid, id, { zone: 'library', pos: 'bottom' }, true); L(s, pid, `${pn(s, pid)} met une carte de sa main au-dessous de sa bibliothèque.`); }
    else if (dest === 'bf' || dest === 'bft') { St().moveCard(s, pid, id, { zone: 'battlefield', pid }, true); if (sp.attachTo && s.cards[sp.attachTo] && zoneOf(s, sp.attachTo) === 'battlefield') { c.attachedTo = sp.attachTo; L(s, pid, `§0 arrive attaché(e) à §1.`, [c.key, s.cards[sp.attachTo].key]); } if (dest === 'bft') c.tapped = !(sp.untap4 && p.zones.battlefield.filter((x) => s.cards[x] && isType(s.db, s.cards[x], 'Land')).length >= 4); L(s, pid, `${pn(s, pid)} met §0 sur le champ de bataille${c.tapped ? ' engagé(e)' : ''}.`, [c.key]); }
    else if (dest === 'hide') { St().moveCard(s, pid, id, { zone: 'exile' }, true); c.faceDown = true; const hs = sp.hideSrc && s.cards[sp.hideSrc]; if (hs) hs.hideId = id; L(s, pid, `${pn(s, pid)} exile une carte face cachée (Dissimulation).`); }
    else if (dest === 'mark') { /* reste dans la bibliothèque, retenue (sp.mem) */ }
    else if (dest === 'hand') { St().moveCard(s, pid, id, { zone: 'hand' }, true); if (!sp.reveal) L(s, pid, `${pn(s, pid)} prend une carte dans sa bibliothèque.`); else L(s, pid, `${pn(s, pid)} met §0 dans sa main.`, [c.key]); }
    else St().moveCard(s, pid, id, { zone: dest === 'gy' ? 'graveyard' : 'exile' });
    if (sp.mem && s.cards[sp.mem]) s.cards[sp.mem].fgMem = (s.cards[sp.mem].fgMem || []).concat(id);
    if (sp.picked >= (sp.n || 1)) finishSearch(s, pid); // n absent = une seule carte : sinon la fenêtre reste ouverte
  }
  function finishSearch(s, pid) {
    const p = s.players[pid]; const sp = p.search; if (!sp) return;
    p.search = null; p.searching = false; p.peek = [];
    if (sp.top) {
      const kt = sp.toTop.filter((id) => s.cards[id]); for (const id of kt.slice().reverse()) p.zones.library.unshift(id); // remis dessus dans l'ordre choisi
      if (kt.length) L(s, pid, `${pn(s, pid)} remet ${kt.length} carte(s) sur sa bibliothèque dans l’ordre choisi.`);
      else if (!sp.picked) L(s, pid, `${pn(s, pid)} ne prend rien.`, [], 'sys');
      digRest(s, pid, sp.top, sp.rest);
      if (sp.then) applyEffects(s, sp.then.it, sp.then.text, s.cards[sp.then.srcId] || null);
      if (sp.fgThen && sp.fgThen.ref) { const me = s.cards[sp.fgThen.srcId || sp.mem]; const fe = fgEntry(s, sp.fgThen.it); if (me && fe) forgeRun(s, sp.fgThen.it, fe.sc, sp.fgThen.ref, { me, src: me, lki: sp.fgThen.lki || [], ti: sp.fgThen.ti || 0 }); }
      return;
    }
    const fgNext = () => { if (sp.fgThen && sp.fgThen.ref) { const me = s.cards[sp.fgThen.srcId || sp.mem]; const fe = fgEntry(s, sp.fgThen.it); if (me && fe) forgeRun(s, sp.fgThen.it, fe.sc, sp.fgThen.ref, { me, src: me, lki: sp.fgThen.lki || [], ti: sp.fgThen.ti || 0 }); } };
    if (sp.zone === 'graveyard' || sp.zone === 'hand') { if (!sp.picked) L(s, pid, `${pn(s, pid)} ne prend rien dans ${sp.zone === 'hand' ? 'sa main' : 'son cimetière'}.`, [], 'sys'); fgNext(); return; }
    const keep = sp.toTop.filter((id) => s.cards[id]);
    St().shuffleLib(s, pid);
    for (const id of keep.reverse()) p.zones.library.unshift(id);
    if (keep.length) L(s, pid, `${pn(s, pid)} mélange et met la carte sur le dessus de sa bibliothèque.`);
    else L(s, pid, `${pn(s, pid)} ${sp.picked ? 'mélange sa bibliothèque' : 'ne prend rien et mélange sa bibliothèque'}.`);
    fgNext();
  }

  // « A & B » de Forge → clés de mots-clés (texte compris, sinon forme Forge)
  const fgKwArr = (str) => [].concat(...String(str || '').split(' & ').map((k) => { const a = kwList(k); if (a.length) return a; const x = fgKwKey(k); return x ? [x] : []; }));
  function grantKw(c, list) { c.kwTemp = c.kwTemp || {}; for (const k of kwList(list)) c.kwTemp[k] = true; }
  function mill(s, pid, n) {
    n = fgApplyN(n, fgRepls(s, 'mill').filter(([o, q]) => fgValid(s, o, q.ValidPlayer, { pid })));
    const p = s.players[pid]; const keys = [], ids = [];
    for (let k = 0; k < n && p.zones.library.length; k++) { const id = p.zones.library[0]; keys.push(s.cards[id].key); ids.push(id); St().moveCard(s, pid, id, { zone: 'graveyard' }, true); if (s.turn && s.cards[id]) s.cards[id].millT = s.turn.n; }
    s.lastMill = s.lastMill || {}; s.lastMill[pid] = ids.slice();
    if (keys.length) L(s, pid, `${p.name} meule ${keys.length} carte(s) : ${keys.map((_, i) => '§' + i).join(', ')}.`, keys);
    for (const id of ids) { fire(s, 'F:Milled', { pid, card: s.cards[id] }); fire(s, 'F:MilledAll', { pid, card: s.cards[id] }); fire(s, 'F:MilledOnce', { pid, card: s.cards[id] }); }
  }
  function loseLife(s, pid, n) { const p = s.players[pid]; n = +n || 0; if (!p || n <= 0) return 0;
    const dbl = fgRepls(s, 'lifered').filter(([o, q]) => s.turn && s.turn.pid === o.ctrl && fgValid(s, o, q.ValidPlayer, { pid })).length;
    if (dbl) { const ex = n * (2 ** dbl - 1); L(s, pid, `${pn(s, pid)} perd ${ex} PV de plus (perte doublée).`, [], 'life'); n += ex; }
    p.life -= n; pstAdd(s, pid, 'lost', n);
    if (s.turn && pid !== s.turn.pid) { const tp = s.players[s.turn.pid]; if (tp && tp.speed > 0 && tp.speed < 4 && tp.spdT !== s.turn.n) { tp.speed++; tp.spdT = s.turn.n; L(s, s.turn.pid, `🏁 Vitesse de ${pn(s, s.turn.pid)} : ${tp.speed}${tp.speed === 4 ? ' (maximum)' : ''}.`, [], 'sys'); } }
    return n; }
  function paidLife(s, pid, n) { if (n > 0) fire(s, 'F:PayLife', { pid, dmg: n }); } // Forge PayLife : chaque paiement de PV

  // ---------- Capacités déclenchées ----------
  function apnapIndex(s, pid) { const a = s.order.indexOf(s.turn ? s.turn.pid : s.order[0]); return (s.order.indexOf(pid) - a + s.order.length) % s.order.length; }
  // L'Anneau te tente (Forge RingTemptsYou) : p.ring = niveau (max 4), p.ringB = porteur (card.ringB)
  const ringLvl = (s, c) => (c && c.ringB && s.players[c.ctrl] && s.players[c.ctrl].ringB === c.id && zoneOf(s, c.id) === 'battlefield' ? s.players[c.ctrl].ring || 0 : 0);
  function ringTrig(s, c, text) { pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: c.ctrl, text, targets: [] }); L(s, c.ctrl, `⚡ L'Anneau (§0) : « ${text} »`, [c.key], 'trigger'); }
  function ringBear(s, q, id) {
    const P = s.players[q]; const c = s.cards[id]; if (P.ringB && s.cards[P.ringB]) s.cards[P.ringB].ringB = false;
    P.ringB = c ? id : null; if (c) { c.ringB = true; L(s, q, `💍 ${pn(s, q)} choisit §0 comme porteur de l'Anneau.`, [c.key]); }
    fire(s, 'F:RingTemptsYou', { pid: q, card: c || null });
  }
  // « tant que CARDNAME est équipée, ses capacités déclenchées (et celles de l'équipement) se déclenchent une fois de plus »
  function extraTrigFor(s, c) {
    if (!c || !s.players) return false;
    for (const p of bfCards(s)) {
      if (!info(s.db, p).statics.some((x) => x.extraTrig)) continue;
      const eq = bfCards(s).filter((e) => e.attachedTo === p.id && /\bEquipment\b/.test(info(s.db, e).type));
      if (!eq.length) continue;
      if (c.id === p.id || eq.some((e) => e.id === c.id)) return true;
    }
    return false;
  }
  function fire(s, ev, ctx) {
    if (s.phase !== 'game' || !s.turn || s.turn.step === 'mulligan') return;
    if (ev === 'oppdiscard') { fire(s, 'F:Discarded', ctx); fire(s, 'F:DiscardedAll', ctx); }
    if (ev === 'targeted') { fire(s, 'F:BecomesTarget', ctx); fire(s, 'F:BecomesTargetOnce', ctx); }
    if (ev === 'F:Sacrificed') { const P = s.players[ctx.pid]; if (P && s.turn) { if (P.sacTn !== s.turn.n) { P.sacTn = s.turn.n; P.sacN = 0; } P.sacN++;
        if (!ctx.card || !(ctx.card.token || ctx.card.isToken)) { P.sacNTn = s.turn.n; P.sacNTN = (P.sacNTN || 0) + 1; } // Evendo : permanent non-jeton
        } fire(s, 'F:SacrificedOnce', ctx); fire(s, 'selfSac', ctx); fire(s, 'oppSacrifice', ctx); }
    if (ev === 'F:CounterAdded') fire(s, 'counterOnAny', ctx);
    if (ev === 'oppdiscard') fire(s, 'selfDiscard', ctx);
    if (ev === 'F:Attacks' && ringLvl(s, ctx.card) >= 2) ringTrig(s, ctx.card, 'Draw a card, then discard a card.');
    if (ev === 'F:AttackerBlockedByCreature' && ringLvl(s, ctx.card) >= 3 && s.combat && ctx.other) { pushItem(s, { kind: 'ability', trig: true, srcId: ctx.card.id, key: ctx.card.key, ctrl: ctx.card.ctrl, text: `L'Anneau : ${St().cardName(s, ctx.other)} sera sacrifié(e) à la fin du combat.`, cond: 'l’Anneau', op: 'ringSac', oid: ctx.other.id, needT: false, nT: 0 }); L(s, ctx.card.ctrl, `⚡ Capacité déclenchée de l'Anneau.`, [ctx.card.key], 'trigger'); }
    if (ev === 'F:DamageDone' && ctx.combat && ctx.pid && ringLvl(s, ctx.card) >= 4) ringTrig(s, ctx.card, 'Each opponent loses 3 life.');
    if (ev === 'oppdiscard' && ctx.card && s.turn) { ctx.card.discT = s.turn.n; pstAdd(s, ctx.card.owner, 'disc'); } // Mayhem
    if (ev === 'attacks' && ctx.card && s.combat) kwAttack(s, ctx.card, ctx.pid);
    if (ev === 'F:SpellCast' || ev === 'F:SpellCopy') fire(s, 'F:SpellCastOrCopy', ctx);
    if (ev === 'F:SpellCast') fire(s, 'F:SpellAbilityCast', Object.assign({}, ctx, { hasX: !!(ctx.card && /\{X\}/.test(spellCost(s, ctx.card))) }));
    if (ev === 'F:AbilityCast') fire(s, 'F:SpellAbilityCast', Object.assign({}, ctx, { ability: true }));
    if (ev === 'F:DamageDoneOnce') fire(s, 'F:DamageAll', ctx);
    if (ev === 'F:ChangesZone' && ctx.to === 'exile') fire(s, 'F:Exiled', ctx);
    if (ev === 'youAttack' && s.combat) { const by = {}; for (const id of ctx.ids || []) { const tg = (s.combat.pw && s.combat.pw[id]) || s.combat.attackers[id]; (by[tg] = by[tg] || []).push(id); }
      for (const tg in by) fire(s, 'F:AttackersDeclaredOneTarget', { pid: ctx.pid, ids: by[tg], tgt: tg }); }
    if (ev === 'youAttack') fire(s, 'F:AttackersDeclared', ctx);
    const SELF = { etb: 1, dies: 1, attacks: 1, blocks: 1, blocked: 1, mutates: 1, cdmg: 1, targeted: 1 };
    let cands = SELF[ev] ? (ctx.card ? [ctx.card] : []) : bfCards(s);
    if ((ev === 'attacks' || ev === 'blocks' || ev === 'dies') && ctx.card) for (const o of bfCards(s)) {
      if (o === ctx.card || cands.includes(o)) continue;
      if (info(s.db, o).trig.some((t) => t.ev === ev && t.f && (t.f.oppCtl || t.f.breena || t.f.shelob))) cands = cands.concat([o]);
    }
    // « Whenever a Dragon you control / a creature an opponent controls becomes the target … » : le porteur du déclencheur n'est pas la cible
    if (ev === 'targeted' && ctx.card) for (const o of bfCards(s)) {
      if (o === ctx.card || cands.includes(o)) continue;
      if (info(s.db, o).trig.some((t) => t.ev === 'targeted' && t.f && (t.f.allyType || t.f.oppCreature))) cands = cands.concat([o]);
    }
    if (/^F:/.test(ev)) for (const x of [ctx.card, ctx.other]) if (x && x.key && !cands.includes(x)) cands = cands.concat([x]);
    // Éminence : les capacités « …in the command zone or on the battlefield… » marchent aussi depuis la zone de commandement.
    if (!SELF[ev]) for (const pid of s.order) for (const id of s.players[pid].zones.command || []) {
      const c = s.cards[id]; if (c && c.key && info(s.db, c).trig.some((t) => t.ev === ev && /command zone/i.test(t.text))) cands = cands.concat([c]);
    }
    if (s.fgEmb && !SELF[ev]) cands = cands.concat(s.fgEmb.map((id) => s.cards[id]).filter(Boolean));
    const found = [];
    // DisableTriggers : une arrivée / mort qui ne déclenche rien
    const dis = ctx.card && /^(etb|creatureEtb|dies|F:ChangesZone|F:ChangesZoneAll)$/.test(ev) ? [].concat(...bfCards(s).map((o) => info(s.db, o).statics.filter((st) => st.scope === 'fg:DisableTriggers').map((st) => [o, st.fg]))) : [];
    const to = /etb|Etb/.test(ev) ? 'battlefield' : ev === 'dies' ? 'graveyard' : ctx.to, from = ev === 'dies' ? 'battlefield' : ctx.from;
    const cut = (c) => dis.some(([o, p]) => FG_ZONE[to] === p.Destination && (!p.Origin || FG_ZONE[from] === p.Origin) && fgValid(s, o, p.ValidCause || 'Card', { card: ctx.card }) && (!p.ValidCard || fgValid(s, o, p.ValidCard, { card: c })));
    const gst = []; for (const o of bfCards(s)) for (const st of info(s.db, o).statics) if (st.scope === 'fgtrig') gst.push([o, st]);
    const granted = (c) => { if (!gst.length || c.emblem) return []; const out = []; for (const [o, st] of gst) {
      if (!st.trs.some((x) => x.ev === ev) || !fgValid(s, o, st.fg.Affected, { card: c }) || !fgCond(s, o, st.sc, st.fg, { ctrl: o.ctrl }, { me: o, src: o, lki: [] })) continue;
      for (const x of st.trs) out.push(x.kwT ? x : Object.assign({}, x, { fgGrant: o.key })); } return out; };
    for (const c of cands) {
      if (!c || c.faceDown || (dis.length && cut(c))) continue;
      for (const t of c.fgTrig || info(s.db, c).trig.concat(granted(c))) {
        if (t.ev !== ev || !match(s, c, t, ctx)) continue;
        // « This ability triggers only once each turn »
        // « Do this only once each turn » (Forge ResolvedLimit) : compté seulement quand le joueur le fait vraiment (onceDone)
        const doOnce = /do this only once each turn/i.test(t.text) || (t.fg && t.fg.ResolvedLimit === '1');
        const onceK = ev + '|' + t.cond;
        if (doOnce) { if ((c.onceT || {})[onceK] === s.turn.n) continue; }
        else if (/triggers only once each turn|for the first time each turn/i.test(t.text)) { c.onceT = c.onceT || {}; if (c.onceT[onceK] === s.turn.n) continue; c.onceT[onceK] = s.turn.n; }
        const once = doOnce ? { id: c.id, k: onceK, may: !!t.fgOpt || /\byou may\b/i.test(t.text) } : null;
        found.push({ c, t, once });
        if (!c.emblem) for (let k = fgHarm(s, c, t, ev, ctx); k > 0; k--) found.push({ c, t, once });
        if (c.emblem && c.emblem.once) { s.fgEmb = (s.fgEmb || []).filter((x) => x !== c.id); break; }
      }
    }
    found.sort((a, b) => apnapIndex(s, a.c.ctrl) - apnapIndex(s, b.c.ctrl));
    const byCtrl = {};
    for (const { c, t, once } of found) {
      const nT = countTargets(t.eff);
      // Déclencheur de mana Forge (Static$ True, « Whenever you tap … for mana, add … ») : résolu tout de suite, sans la pile
      if (t.fg && t.fg.Static === 'True' && !nT) {
        runEffects(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: c.ctrl, text: t.eff, targets: [], ctxPid: ctx.pid || null, ctxId: ctx.card ? ctx.card.id : null, ctxTgt: ctx.tgt || null, produced: ctx.produced }, t.eff, c);
        continue;
      }
      const item = pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: c.ctrl, text: t.eff, cond: t.cond, needT: nT > 0, nT, ctxPid: ctx.pid || null, ctxTgt: ctx.tgt || null, once: once || undefined,
        ctxId: ctx.card ? ctx.card.id : null, ctxOtherId: ctx.other ? ctx.other.id : null, dmg: ctx.dmg != null ? ctx.dmg : undefined, ctxSid: ctx.item ? ctx.item.sid : undefined, votes: ctx.votes || undefined,
        fgRef: t.fgGrant ? t.fgx : undefined, fgSrcKey: t.fgGrant || undefined, fgOpt: t.fgGrant ? !!t.fgOpt : undefined, fgDesc: t.fgGrant ? t.fgDesc : undefined,
        ctxN: ctx.ids ? ctx.ids.filter((id) => s.cards[id] && (!(t.f || {}).filter || matchF(s, s.cards[id], t.f.filter))).length : undefined,
        ctxIds: ctx.ids || undefined,
        // Permanents attachés à la carte déclencheuse au moment du déclenchement (auras, équipements)
        ctxAttached: ctx.card ? [].concat(bfCards(s), ...s.order.map((q) => (s.players[q].zones.graveyard || []).map((id) => s.cards[id]))).filter((a) => a && a.attachedTo === ctx.card.id).map((a) => a.id) : undefined });
      L(s, c.ctrl, `⚡ Capacité déclenchée de §0 : « ${t.text.replace(/CARDNAME/g, '~')} »`, [c.key], 'trigger');
      // « … that ability triggers an additional time » (Cloud, mercenaire de Midgar)
      if (item && ev !== 'F:AbilityTriggered' && extraTrigFor(s, c)) {
        const dup = pushItem(s, Object.assign({}, item, { sid: undefined, targets: (item.targets || []).slice() }));
        if (dup) { L(s, c.ctrl, `↺ La capacité de §0 se déclenche une fois de plus.`, [c.key], 'trigger'); (byCtrl[c.ctrl] = byCtrl[c.ctrl] || []).push(dup); }
      }
      if (item) (byCtrl[c.ctrl] = byCtrl[c.ctrl] || []).push(item);
      if (item && ev !== 'F:AbilityTriggered' && /^F:/.test(ev)) fire(s, 'F:AbilityTriggered', { card: c, mode: ev.slice(2), to: ctx.to });
    }
    // Plusieurs capacités d'un même joueur en même temps : il choisit l'ordre (si elles sont différentes).
    for (const pid in byCtrl) {
      const its = byCtrl[pid];
      if (its.length < 2 || new Set(its.map((x) => x.key + '|' + x.text)).size < 2) continue;
      s.choices = s.choices || []; s.nextCid = (s.nextCid || 0) + 1;
      s.choices.push({ cid: 'h' + s.nextCid, pid, kind: 'order', n: its.length, sids: its.map((x) => x.sid), picked: [],
        items: its.map((x) => ({ sid: x.sid, key: x.key, text: String(x.cond ? x.cond + ', ' : '') + x.text })) });
    }
    if (found.length && s.prio) startPrio(s, s.turn.pid);
  }
  // Nombre de déclenchements supplémentaires (statiques Forge Panharmonicon)
  const HARM_EV = { etb: 'ChangesZone', creatureEtb: 'ChangesZone', landfall: 'ChangesZone', dies: 'ChangesZone', creatureDies: 'ChangesZone', attacks: 'Attacks', allyAttacks: 'Attacks', youAttack: 'AttackersDeclared', cast: 'SpellCast', oppcast: 'SpellCast' };
  function fgHarm(s, c, t, ev, ctx) {
    let n = 0;
    for (const o of bfCards(s)) for (const st of info(s.db, o).statics) {
      if (st.scope !== 'fgharm') continue; const p = st.fg;
      if (!fgValid(s, o, p.ValidCard, { card: c })) continue;
      const mode = t.fg ? t.fg.Mode : HARM_EV[ev] || ev;
      if (p.ValidMode && !String(p.ValidMode).split(',').map((x) => x.trim()).includes(mode)) continue;
      const to = t.fg ? t.fg.Destination : /^(dies|creatureDies)$/.test(ev) ? 'Graveyard' : /^(etb|creatureEtb|landfall)$/.test(ev) ? 'Battlefield' : null;
      const from = t.fg ? t.fg.Origin : /^(dies|creatureDies)$/.test(ev) ? 'Battlefield' : null;
      if ((p.Destination && to !== p.Destination) || (p.Origin && from !== p.Origin)) continue;
      if (p.ValidCause && !(ctx.card && fgValid(s, o, p.ValidCause, { card: ctx.card }))) continue;
      if (!fgCond(s, o, st.sc, p, { ctrl: o.ctrl }, { me: o, src: o, lki: [] })) continue;
      n++;
    }
    return n;
  }
  function match(s, c, t, ctx) {
    const f = t.f || {}; const act = s.turn.pid;
    if (t.fg) return fgMatch(s, c, t, ctx);
    switch (t.ev) {
      case 'upkeep': case 'draw': case 'main1': case 'combat': case 'end':
        return f.who === 'you' ? c.ctrl === act : f.who === 'opp' ? c.ctrl !== act : true;
      case 'creatureEtb': case 'creatureDies': {
        const o = ctx.card; if (!o || (!ctx.wasCreature && !f.anyType)) return false;
        if (f.equipped) return c.attachedTo === o.id; // Skullclamp : « Whenever equipped creature dies »
        if (f.filter && !matchF(s, o, f.filter)) return false;
        if (f.withKw && !kwOf(s, o)[f.withKw]) return false;
        if (f.another && o === c) return false;
        if (f.minPow && pt(s, o).p < f.minPow) return false;
        if (f.maxPow != null && pt(s, o).p > f.maxPow) return false;
        if (f.you && o.ctrl !== c.ctrl) return false;
        if (f.nontoken && o.token) return false;
        return true;
      }
      case 'allyBlocks': { const o = ctx.card; return !!o && o.ctrl === c.ctrl && !(f.withKw && !kwOf(s, o)[f.withKw]); }
      case 'allyCdmg': { const o = ctx.card; return !!o && o.ctrl === c.ctrl && !(f.another && o === c) && (!f.filter || matchF(s, o, f.filter)); }
      case 'landfall': return ctx.card && ctx.card.ctrl === c.ctrl && isType(s.db, ctx.card, 'Land');
      case 'loyaltyAct': return !!ctx.card && ctx.card.ctrl === c.ctrl;
      case 'selfSac': return !!ctx.card && ctx.card.ctrl === c.ctrl && (!f.filter || matchF(s, ctx.card, f.filter));
      case 'counterOnAny': return !!ctx.card;
      case 'selfDiscard': return !!ctx.pid && ctx.pid === c.ctrl;
      case 'attackedP': return !!(c.enchPlayer && ctx.pid && c.enchPlayer === ctx.pid);
      case 'leavesBf': {
        const o = ctx.card; if (!o || o.id === c.id || o.ctrl !== c.ctrl) return false;
        return !!(o.lkiCounters && Object.keys(o.lkiCounters).length);
      }
      case 'dies': {
        if (!f.shelob) return true; // comportement inchangé pour les déclencheurs « quand il meurt »
        const o = ctx.card; if (!o || o.id === c.id) return false; // « another creature »
        return (o.dmgBy || []).some((e) => e.spider && e.ctrl === c.ctrl && (!s.turn || e.turn === s.turn.n));
      }
      case 'ctrlLost': return !ctx.pid || ctx.pid === c.ctrl;
      case 'attacks': { // « Whenever a creature an opponent controls attacks … if you're the defending player » (Kazuul)
        const o = ctx.card;
        if (f.breena) { // Breena : un joueur attaque l'un de MES adversaires, plus riche qu'un autre de mes adversaires
          const def = ctx.pid;
          if (!def || def === c.ctrl) return false;
          const autres = living(s).filter((q) => q !== c.ctrl && q !== def);
          if (!autres.length) return false; // à deux joueurs, la condition ne peut pas être remplie
          if (!autres.some((q) => (s.players[def].life || 0) > (s.players[q].life || 0))) return false;
          return true;
        }
        if (f.oppCtl && (!o || o.ctrl === c.ctrl)) return false;
        if (ctx.pid && ctx.pid !== c.ctrl) return false;
        return true;
      }
      case 'allyAttacks': {
        const o = ctx.card; if (!o || o.ctrl !== c.ctrl) return false;
        if (f.another && o === c) return false;
        if (f.minPow && pt(s, o).p < f.minPow) return false;
        if (f.maxPow != null && pt(s, o).p > f.maxPow) return false;
        if (f.nontoken && o.token) return false;
        if (f.withKw && !kwOf(s, o)[f.withKw]) return false;
        return f.filter ? matchF(s, o, f.filter) : true;
      }
      case 'youAttack': return ctx.pid === c.ctrl && (!f.filter || (ctx.ids || []).some((id) => s.cards[id] && matchF(s, s.cards[id], f.filter)));
      case 'cast': {
        if (ctx.pid !== c.ctrl) return false;
        let fl = f.filter || '';
        if (/^another\b/.test(fl)) { if (ctx.item && ctx.item.cardId === c.id) return false; fl = fl.replace(/^another\s*/, ''); }
        // Filtre de type de créature / de couleur (« Vampire spell », « red spell »…)
        if (fl && ctx.item && ctx.item.cardId && s.cards[ctx.item.cardId] && !/^(noncreature|creature|instant|sorcery|artifact|enchantment|planeswalker|first|second)/.test(fl)) return matchF(s, s.cards[ctx.item.cardId], fl);
        if (/^noncreature/.test(fl)) return !/Creature/.test(ctx.type);
        if (/^creature/.test(fl)) return /Creature/.test(ctx.type);
        if (/instant or sorcery/.test(fl)) return /Instant|Sorcery/.test(ctx.type);
        if (/^(artifact|enchantment|instant|sorcery|planeswalker)/.test(fl)) return new RegExp(fl.split(' ')[0], 'i').test(ctx.type);
        return true;
      }
      case 'oppcast': case 'oppdraw': case 'oppdiscard': return ctx.pid !== c.ctrl;
      case 'oppSacrifice': return !!ctx.card && ctx.pid !== c.ctrl && !ctx.card.token && (!f.filter || matchF(s, ctx.card, f.filter));
      case 'oppPermDiscard': return !!ctx.card && ctx.pid !== c.ctrl && !ctx.card.token;
      case 'playExile': return ctx.pid === c.ctrl;
      case 'youdraw': return ctx.pid === c.ctrl;
      case 'anydraw': return true;
      case 'gainlife': return ctx.pid === c.ctrl;
      case 'targeted': {
        if (!(ctx.spell ? f.spell : f.ability)) return false;
        if (f.opp && !(ctx.pid !== c.ctrl)) return false;
        if (f.mine && !(ctx.other && ctx.other.ctrl === c.ctrl)) return false;
        if (f.oppCreature && (!ctx.card || ctx.card.ctrl === c.ctrl || !isCreature(s.db, ctx.card))) return false;
        if (f.allyType && (!ctx.card || ctx.card.ctrl !== c.ctrl || !new RegExp('\\b' + f.allyType + '\\b', 'i').test(info(s.db, ctx.card).type))) return false;
        return true;
      }
      default: return true;
    }
  }

  // Appelé quand une carte arrive sur le champ de bataille.
  function onEnter(s, c, from) {
    // Stuffy Doll : « As CARDNAME enters, choose a player »
    if (s.phase === 'game' && c.ctrl && /^as cardname enters, choose a player\.?$/im.test(info(s.db, c).text || '') && !c.chosenPlayer) {
      addPick(s, c.ctrl, `${St().cardName(s, c)} : choisis un joueur.`, living(s), { op: 'choosePlayerOnEnter', card: c.id }, c.key, 0, living(s).map((q) => pn(s, q)));
    }
    // « As CARDNAME enters, choose … » : remplacement d'arrivée Forge (K:ETBReplacement:Other:<SVar>)
    if (s.phase === 'game' && c.ctrl && !c.etbDone) {
      const fm = /^K:ETBReplacement:Other:(\w+)$/m.exec(String((s.db[c.key] || {}).forge || ''));
      if (fm) {
        const sc2 = fgScript(s.db[c.key], (s.db[c.key] || {}).name);
        if (sc2 && sc2.svar[fm[1]] && fgChainOk(sc2, fm[1])) {
          c.etbDone = true;
          forgeRun(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: c.ctrl, targets: [], text: '', fgRef: fm[1] }, sc2, fm[1], { me: c, src: c, lki: [], ti: 0 });
        }
      }
    }
    if (s.phase === 'game' && /^Exploit\b/m.test(info(s.db, c).text || '')) { pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: c.ctrl, text: 'You may sacrifice a creature.', exploit: true, targets: [] }); L(s, c.ctrl, '⚡ Capacité déclenchée de §0 : « Exploiter »', [c.key], 'trigger'); }
    const etbTap = s.phase === 'game' && fgRepls(s, 'etbTap').some(([o, p]) => o !== c && fgValid(s, o, p.ValidCard, { card: c }));
    c.damage = 0; c.dt = false; c.mods = []; c.lmods = null; c.kwTemp = {}; c.bkTxt = null; c.attachedTo = c.attachedTo && from === 'stack' ? c.attachedTo : null;
    c.sick = true; c.copyOf = c.meldPend || null; c.meldK = !!c.meldPend; c.meldPend = null; c.setT = null; c.setP = null; c.anim = null; c.tyMod = null; c.skipUntap = 0; const h0 = c.half; c.half = null; { const dd = s.db[c.key] || {}; c.doors = /\bRoom\b/.test(dd.type || '') && (dd.faces || []).length > 1 ? (from === 'stack' && h0 != null ? [h0 === 0, h0 === 1] : [false, false]) : null; } // Room : la porte lancée est déverrouillée c.nonLeg = false; c.unearthed = false; if (from !== 'stack') c.escaped = false; if (!c.token) c.permKw = null;
    // Lancée par suspension : la créature a la célérité (702.62a)
    if (c.suspHaste) { c.suspHaste = false; if (from === 'stack') c.permKw = Object.assign({}, c.permKw, { haste: true }); }
    const i = info(s.db, c);
    { // « You may have CARDNAME enter as a copy of … » par le script Forge (K:ETBReplacement:Copy:<SVar>:Optional)
      const fcp = s.phase === 'game' && !c.copyPending ? /^K:ETBReplacement:Copy:(\w+)(?::(\w+))?$/m.exec(String((s.db[c.key] || {}).forge || '')) : null;
      if (fcp) {
        const sc2 = fgScript(s.db[c.copyOf || c.key], i.name);
        const b = sc2 && sc2.svar[fcp[1]] ? fgParams(sc2.svar[fcp[1]]) : null;
        const cands = b && b.Choices ? bfCards(s).filter((o) => o.id !== c.id && fgValid(s, c, b.Choices, { card: o })) : [];
        if (cands.length) {
          c.copyPending = true;
          const ex = [];
          if (b.NonLegendary === 'True') ex.push("it isn't legendary");
          if (b.AddKeywords) ex.push('it has ' + String(b.AddKeywords).split(' & ').join(' and ').toLowerCase());
          if (b.Duration === 'UntilEndOfTurn') ex.push('until end of turn');
          addPick(s, c.ctrl, `${St().cardName(s, c)} : copier quel permanent ?`, cands.map((o) => o.id).concat('none'),
            { op: 'copyEnter', id: c.id, except: ex.join(', '), extra: '', addTypes: b.AddTypes || '' }, c.key, null,
            cands.map((o) => `${St().cardName(s, o)} (${pn(s, o.ctrl)})`).concat('Ne rien copier'));
        }
      }
    }
    // « You may have CARDNAME enter as a copy of any creature on the battlefield[, except …] » (Clone, Mur d'identité volée…)
    // « … as a copy of a creature or planeswalker you control, except … and it isn't legendary » (Spark Double)
    const cp = s.phase === 'game' && i.text.match(/You may have CARDNAME enter(?: the battlefield)? as a copy of (?:any|an?) (creature|artifact|enchantment|permanent|land|planeswalker)((?: or (?:an? )?(?:creature|artifact|enchantment|land|planeswalker))*)(?: [a-z ]+?)?( you control| an opponent controls| your opponents control)?(?: on the battlefield)?(?:, except ([^.]+))?\.\s*(When you do, [^.]+\.)?/i);
    if (cp) {
      const types = [cp[1]].concat((cp[2] || '').split(/ or (?:an? )?/).filter(Boolean)).map((x) => x.trim());
      const whose = (cp[3] || '').trim();
      const cands = bfCards(s).filter((o) => o.id !== c.id && (whose === 'you control' ? o.ctrl === c.ctrl : whose ? o.ctrl !== c.ctrl : true)
        && types.some((ty) => ty === 'permanent' || isType(s.db, o, ty.charAt(0).toUpperCase() + ty.slice(1))));
      cp[2] = cp[4]; cp[3] = cp[5];
      if (cands.length) c.copyPending = true;
      if (cands.length) addPick(s, c.ctrl, `${St().cardName(s, c)} : copier quelle ${cp[1] === 'creature' ? 'créature' : 'carte'} ?`, cands.map((o) => o.id).concat('none'),
        { op: 'copyEnter', id: c.id, except: cp[2] || '', extra: cp[3] || '' }, c.key, null, cands.map((o) => `${St().cardName(s, o)} (${pn(s, o.ctrl)})`).concat('Ne rien copier'));
    }
    { // « As CARDNAME enters, you may have it become a copy of any creature … until end of turn, except it has haste » (Cursed Mirror)
      const cp2 = s.phase === 'game' && !c.copyPending && i.text.match(/As (?:CARDNAME|this [a-z]+) enters?, you may have it become a copy of any ([a-z]+)(?: on the battlefield)?(?: until end of turn)?,? except ([^.]*)\.?/i);
      if (cp2) {
        const ty = cp2[1].charAt(0).toUpperCase() + cp2[1].slice(1);
        const cands = bfCards(s).filter((o) => o.id !== c.id && isType(s.db, o, ty));
        if (cands.length) {
          c.copyPending = true;
          const except = cp2[2] + (/until end of turn/i.test(cp2[0]) ? ' until end of turn' : '');
          addPick(s, c.ctrl, `${St().cardName(s, c)} : copier quelle ${cp2[1]} ?`, cands.map((o) => o.id).concat('none'),
            { op: 'copyEnter', id: c.id, except }, c.key, null, cands.map((o) => `${St().cardName(s, o)} (${pn(s, o.ctrl)})`).concat('Ne rien copier'));
        }
      }
    }
    { // « As CARDNAME enters, it becomes your choice of a 3/3 … / a 2/5 … / a 0/12 … » (Corrupted Shapeshifter)
      const cs = s.phase === 'game' && i.text.match(/^As CARDNAME enters, it becomes your choice of (.+)$/im);
      if (cs) {
        const forms = cs[1].replace(/\.$/, '').split(/,\s*(?:or\s+)?| or /).map((x) => x.trim()).filter((x) => /^a \d+\/\d+/.test(x));
        if (forms.length) {
          const parse = (f) => { const m2 = f.match(/^a (\d+)\/(\d+)([^]*?)(?: with (.+))?$/i); return { p: +m2[1], t: +m2[2], kw: (m2[4] || '').split(/,\s*| and /).map((x) => x.trim()).filter(Boolean) }; };
          addPick(s, c.ctrl, `${St().cardName(s, c)} : quelle forme ?`, forms.map((_, k) => String(k)), { op: 'shapePick', id: c.id, forms }, c.key, 0, forms);
        }
      }
    }
    { // « If CARDNAME would enter, you may discard a land card instead … » (Mox Diamond)
      const mx = s.phase === 'game' && /^If CARDNAME would enter, you may discard a land card instead/im.test(i.text);
      if (mx) {
        const lands = (s.players[c.ctrl].zones.hand || []).filter((id) => s.cards[id] && isType(s.db, s.cards[id], 'Land'));
        if (!lands.length) { St().moveCard(s, c.owner, c.id, { zone: 'graveyard' }, true); L(s, c.owner, `§0 va au cimetière (aucun terrain à défausser).`, [c.key]); }
        else addPick(s, c.ctrl, `${St().cardName(s, c)} : défausser un terrain pour le garder ?`, lands.concat('none'), { op: 'moxDiscard', id: c.id },
          c.key, 0, lands.map((id) => St().cardName(s, s.cards[id])).concat('Non, l’envoyer au cimetière'));
      }
    }
    if (/CARDNAME enters(?: the battlefield)? tapped\.?$/im.test(i.text)) c.tapped = true;
    enterTappedUnless(s, c, i);
    const ec = i.text.match(/CARDNAME enters(?: the battlefield)? with (a|an|one|two|three|four|five|six|X|\d+) ([+-]1\/[+-]1) counters? on it\.?$/im);
    if (ec) addCtr(s, c, ec[2], N(ec[1], { x: from === 'stack' ? c.castX || 0 : 0 }));
    // Multikicker : « enters with a charge counter on it for each time it was kicked » (Everflowing Chalice)
    { const km = i.text.match(/CARDNAME enters(?: the battlefield)? with an? ([a-z+\/1-]+) counter on it for each time it was kicked/i); if (km && c.kickN && from === 'stack') addCtr(s, c, km[1], c.kickN); }
    // « Each Dragon you control enters with an additional +1/+1 counter on it » (Globe de tempête draconique)
    if (s.phase === 'game') for (const o of bfCards(s)) {
      if (!o || o.id === c.id || !o.key) continue;
      for (const st of info(s.db, o).statics) {
        if (!st.etbCtr || o.ctrl !== c.ctrl) continue;
        if (st.etbSub && !new RegExp('\\b' + st.etbSub + '\\b', 'i').test(info(s.db, c).type)) continue;
        addCtr(s, c, st.etbCtr, 1);
      }
    }
    // Progéniture (offspring) payée : un jeton copie 1/1
    if (s.phase === 'game' && from === 'stack' && c.kicked && /^Offspring \{/m.test(i.text) && !c.token) { for (const tid of copyToken(s, c.ctrl, c, 1, '')) { const t = s.cards[tid]; t.setP = 1; t.setT = 1; } L(s, c.ctrl, `Progéniture : un jeton copie 1/1 de §0.`, [c.key]); }
    // Émeute (riot) : marqueur +1/+1 ou célérité (Rythme de la nature pour toutes les créatures non-jetons)
    if (s.phase === 'game' && isCreature(s.db, c) && (i.rmods.some((m) => m.k === 'riot') || (!c.token && !/^tok:/.test(c.key) && ruleMods(s, c.ctrl).riotAll)))
      addAsk(s, c.ctrl, `${St().cardName(s, c)} (émeute) : un marqueur +1/+1 ? (Non → la célérité)`, { op: 'riot', id: c.id }, c.key);
    // « Creatures your opponents control enter tapped » (Autorité des consuls)
    if (s.phase === 'game' && isCreature(s.db, c) && bfCards(s).some((o) => o.ctrl !== c.ctrl && info(s.db, o).rmods.some((m) => m.k === 'oppEnterTapped'))) c.tapped = true;
    if (etbTap) c.tapped = true;
    if (c.tapped && /\bLand\b/.test(i.type) && ruleMods(s, c.ctrl).landsUntapped) c.tapped = false; // « Lands you control enter untapped »
    // Fabrication N : N marqueurs +1/+1, ou N Servos 1/1
    { const fb = s.phase === 'game' && i.rmods.find((m) => m.k === 'fabricate'); if (fb) addAsk(s, c.ctrl, `${St().cardName(s, c)} (fabrication ${fb.n}) : ${fb.n} marqueur(s) +1/+1 ? (Non → ${fb.n} Servo(s) 1/1)`, { op: 'fabricate', id: c.id, n: fb.n }, c.key); }
    // Évolution : une autre créature plus grande arrive sous ton contrôle → un marqueur +1/+1
    if (s.phase === 'game' && isCreature(s.db, c)) { const q = pt(s, c); for (const o of bfCards(s)) if (o.id !== c.id && o.ctrl === c.ctrl && isCreature(s.db, o) && info(s.db, o).rmods.some((m) => m.k === 'evolve')) { const w = pt(s, o); if (q.p > w.p || q.t > w.t) { addCtr(s, o, '+1/+1', 1); L(s, o.ctrl, `Évolution : §0 reçoit un marqueur +1/+1 (§1 est plus grande).`, [o.key, c.key]); } } }
    if (/Planeswalker/.test(i.type) && i.loyalty != null && !c.counters['loyauté']) c.counters['loyauté'] = num(i.loyalty);
    if (/Planeswalker/.test(i.type)) c.pw = true;
    c.prepared = /\benters prepared\b/i.test(i.text); // « This creature enters prepared »
    c.echoDue = /^Echo\b/m.test(i.text) && s.phase === 'game';
    if (s.phase === 'game' && /^Sunburst\b/m.test(i.text) && c.sunN > 0) addCtr(s, c, isCreature(s.db, c) ? '+1/+1' : 'charge', c.sunN); c.sunN = 0; // 702.44
    if (s.phase === 'game' && /^Start your engines!?/m.test(i.text) && s.players[c.ctrl] && !(s.players[c.ctrl].speed > 0)) { s.players[c.ctrl].speed = 1; L(s, c.ctrl, `🏁 ${pn(s, c.ctrl)} a maintenant une vitesse de 1.`, [c.key]); }
    if (s.phase === 'game' && isCreature(s.db, c)) { const un = (o) => isCreature(s.db, o) && o.ctrl === c.ctrl && !(o.pair && s.cards[o.pair] && zoneOf(s, o.pair) === 'battlefield');
      const others = bfCards(s).filter((o) => o.id !== c.id && un(o));
      if (/^Soulbond\b/m.test(i.text) && others.length) addPick(s, c.ctrl, `Engagement d'âme (${St().cardName(s, c)}) : associer à une autre créature ?`, others.map((o) => o.id).concat('none'), { op: 'pair', id: c.id }, c.key, 0, others.map((o) => St().cardName(s, o)).concat('Non'));
      else for (const o of others) if (/^Soulbond\b/m.test(info(s.db, o).text)) { addPick(s, c.ctrl, `Engagement d'âme (${St().cardName(s, o)}) : l'associer à ${St().cardName(s, c)} ?`, [c.id, 'none'], { op: 'pair', id: o.id }, o.key, 0, [St().cardName(s, c), 'Non']); break; } }
    { const bt = s.phase === 'game' && i.text.match(/^Bloodthirst (\d+)(?: \(|$)/m); if (bt && living(s).some((q) => q !== c.ctrl && s.players[q].dmgT === s.turn.n)) addCtr(s, c, '+1/+1', +bt[1]); } // 702.54
    if (s.phase === 'game' && /^Ravenous(?: \(|$)/m.test(i.text)) { const x = c.castX || 0; if (x > 0) addCtr(s, c, '+1/+1', x);
      if (x >= 5) pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: c.ctrl, text: 'Draw a card.', cond: 'vorace (X ≥ 5)', needT: false, nT: 0 }); }
    { const dv = s.phase === 'game' && i.text.match(/^Devour (land )?(\d+)(?: \(|$)/m); const dvLand = !!(dv && dv[1]);
      const dvN = dv ? +(dv[2] || dv[1]) : 0;
      const others = dv ? bfCards(s).filter((o) => o.id !== c.id && o.ctrl === c.ctrl && (dvLand ? isType(s.db, o, 'Land') : isCreature(s.db, o))) : [];
      if (others.length) addMulti(s, c.ctrl, `Dévorer ${dvN} (${St().cardName(s, c)}) : sacrifie autant de ${dvLand ? 'terrains' : 'créatures'} que tu veux (${dvN} marqueur(s) +1/+1 chacun).`, others.map((o) => ({ v: o.id, key: o.key, label: St().cardName(s, o), sel: false })), { op: 'devour', id: c.id, n: dvN }, c.key); }
    c.castX = 0;
    { const sg = s.phase === 'game' && sagaSc(s, c); // Saga : arrive avec un marqueur de lore (Read ahead : avec le nombre choisi)
      if (sg && sg.readAhead) addPick(s, c.ctrl, `${St().cardName(s, c)} : commencer à quel chapitre ? (lecture anticipée)`, ROMAN.slice(0, sg.chap.n).map((x, j) => String(j + 1)), { op: 'fgPick', what: 'readahead', srcId: c.id, it: { kind: 'ability', srcId: c.id, key: c.key, ctrl: c.ctrl } }, c.key, 0, ROMAN.slice(0, sg.chap.n).map((x) => 'Chapitre ' + x));
      else if (sg) addCtr(s, c, 'lore', 1); }
    // « As CARDNAME enters, choose a creature type / a color » (Incubateur d'Urza, Ancienne de la cabale…)
    if (s.phase === 'game' && new RegExp('As CARDNAME enters(?: the battlefield)?,(?: you)? choose a creature type', 'i').test(i.text)) {
      c.chosenType = null;
      const sug = typeSuggestions(s, c.ctrl);
      addPick(s, c.ctrl, `Choisis un type de créature pour ${St().cardName(s, c)}`, sug.all, { op: 'ctype', id: c.id }, c.key, sug.mine.length);
    } else if (s.phase === 'game' && /As CARDNAME enters(?: the battlefield)?, choose ([A-Z][A-Za-z]*) or ([A-Z][A-Za-z]*)\./.test(i.text)) { // Sièges, Mirrodin Besieged…
      const mm = i.text.match(/As CARDNAME enters(?: the battlefield)?, choose ([A-Z][A-Za-z]*) or ([A-Z][A-Za-z]*)\./); c.chosenMode = null;
      addPick(s, c.ctrl, `${St().cardName(s, c)} : choisis un mode`, [mm[1], mm[2]], { op: 'cmode', id: c.id }, c.key);
    } else if (s.phase === 'game' && new RegExp('As CARDNAME enters(?: the battlefield)?,(?: you)? choose a colou?r', 'i').test(i.text)) {
      c.chosenColor = null;
      addPick(s, c.ctrl, `Choisis une couleur pour ${St().cardName(s, c)}`, ['White', 'Blue', 'Black', 'Red', 'Green'], { op: 'color', id: c.id }, c.key);
    }
    const wasCreature = isCreature(s.db, c);
    fire(s, 'etb', { card: c });
    fire(s, 'creatureEtb', { card: c, wasCreature });
    fire(s, 'landfall', { card: c });
    fire(s, 'F:ChangesZone', { card: c, from, to: 'battlefield' }); fire(s, 'F:ChangesZoneAll', { card: c, from, to: 'battlefield' });
  }
  // Terrains qui arrivent engagés « sauf si… » (chocs, terrains à vérification, rapides, lents…)
  // « CARDNAME enters tapped [unless …] » d'après le script Forge (R:Event$ Moved | ValidCard$ Card.Self → DB$ Tap | ETB$ True) : true si traité
  function fgEtbTap(s, c, i) {
    const sc = fgScript(s.db[c.copyOf || c.key], i.name); if (!sc) return false;
    const p = (sc.repl || []).find((q) => fgEtbTapOk(sc, q)); if (!p) return false;
    const b = fgParams(sc.svar[p.ReplaceWith]); const name = St().cardName(s, c);
    if (!fgCond(s, c, sc, b, { ctrl: c.ctrl }, { me: c, src: c, lki: [] }, 'Condition')) { if (b.ConditionPresent || b.ConditionCheckSVar) L(s, c.ctrl, `§0 arrive dégagé(e) (condition remplie).`, [c.key], 'sys'); return true; }
    let m;
    if (b.UnlessCost && (m = b.UnlessCost.match(/^PayLife<(\d+)>$/))) { c.tapped = true; addAsk(s, c.ctrl, `Payer ${m[1]} PV pour que ${name} arrive dégagé(e) ? (sinon il arrive engagé)`, { op: 'payLifeUntap', id: c.id, n: +m[1] }, c.key); return true; }
    if (b.UnlessCost && (m = b.UnlessCost.match(/^Reveal<1\/([^/>]+)(?:\/([^>]*))?>$/))) {
      c.tapped = true; const hand = s.players[c.ctrl].zones.hand.map((id) => s.cards[id]).filter((x) => x && x.key && x.id !== c.id && m[1].split(';').some((f) => fgValid(s, c, f, { card: x })));
      if (!hand.length) { L(s, c.ctrl, `§0 arrive engagé(e) (aucune carte ${m[2] || m[1]} à révéler).`, [c.key], 'sys'); return true; }
      addPick(s, c.ctrl, `${name} : révéler une carte (${m[2] || m[1].replace(/;/g, ' ou ')}) pour qu'il arrive dégagé ?`, ['—', ...hand.map((x) => x.id)], { op: 'fgRevUntap', id: c.id }, c.key, null, ['Ne rien révéler (arrive engagé)', ...hand.map((x) => St().cardName(s, x))]);
      return true;
    }
    c.tapped = true; if (b.ConditionPresent || b.ConditionCheckSVar) L(s, c.ctrl, `§0 arrive engagé(e).`, [c.key], 'sys'); return true;
  }
  function fgEtbTapOk(sc, q) {
    if (q.Event !== 'Moved' || q.Destination !== 'Battlefield' || q.ValidCard !== 'Card.Self' || q.ActiveZones || !sc.svar[q.ReplaceWith]) return false;
    if (Object.keys(q).some((k) => !['Event', 'ValidCard', 'Destination', 'ReplacementResult', 'ReplaceWith', 'Description'].includes(k))) return false;
    const b = fgParams(sc.svar[q.ReplaceWith]);
    if (b.DB !== 'Tap' || b.ETB !== 'True' || (b.Defined && b.Defined !== 'Self') || Object.keys(b).some((k) => !['DB', 'Defined', 'ETB', 'ConditionPresent', 'ConditionCompare', 'ConditionCheckSVar', 'ConditionSVarCompare', 'ConditionZone', 'UnlessCost', 'UnlessPayer', 'StackDescription'].includes(k))) return false;
    if (b.ConditionPresent && !fgKnown(b.ConditionPresent)) return false;
    if (b.ConditionCheckSVar && !fgAmountOk(sc, b.ConditionCheckSVar)) return false;
    for (const k of ['ConditionCompare', 'ConditionSVarCompare']) if (b[k] && !(/^(GE|LE|EQ|GT|LT|NE)(\d+|[A-Za-z]\w*)$/.test(b[k]) && (/\d$/.test(b[k]) || fgAmountOk(sc, b[k].slice(2))))) return false;
    if (b.ConditionZone && !/^(Battlefield|Graveyard|Hand|Exile)$/.test(b.ConditionZone)) return false;
    if (b.UnlessCost && !(/^PayLife<\d+>$/.test(b.UnlessCost) || (/^Reveal<1\/([^/>]+)(?:\/[^>]*)?>$/.test(b.UnlessCost) && RegExp.$1.split(';').every((f) => fgKnown(f))))) return false;
    if (b.UnlessPayer && b.UnlessPayer !== 'You') return false;
    return true;
  }
  function enterTappedUnless(s, c, i) {
    if (s.phase !== 'game') return;
    // « … enter untapped » : remplace « arrive engagé » (le contrôleur choisit l'ordre, 616.1 ; dégagé est toujours à son avantage)
    if (fgRepls(s, 'etbUntap').some(([o, p]) => fgValid(s, o, p.ValidCard, { card: c }))) { if (c.tapped) L(s, c.ctrl, `§0 arrive dégagé(e).`, [c.key], 'sys'); c.tapped = false; return; }
    if (fgEtbTap(s, c, i)) return;
    const t = i.text; let m;
    const ET = 'enters(?: the battlefield)?';
    const others = () => bfCards(s).filter((o) => o.ctrl === c.ctrl && o.id !== c.id);
    const nLands = () => others().filter((o) => isType(s.db, o, 'Land')).length;
    const name = St().cardName(s, c);
    const decide = (tapped, why) => { c.tapped = tapped; L(s, c.ctrl, `§0 arrive ${tapped ? 'engagé(e)' : 'dégagé(e)'} (${why}).`, [c.key], 'sys'); };
    // Chocs : payer N points de vie
    if ((m = t.match(new RegExp(`As CARDNAME ${ET}, you may pay (\\d+) life\\. If you don't, (?:it|CARDNAME) ${ET} tapped`, 'i')))) {
      c.tapped = true;
      addAsk(s, c.ctrl, `Payer ${m[1]} PV pour que ${name} arrive dégagé(e) ? (sinon il arrive engagé)`, { op: 'payLifeUntap', id: c.id, n: +m[1] }, c.key);
      return;
    }
    // Révéler une carte de sa main
    if ((m = t.match(new RegExp(`As CARDNAME ${ET}, you may reveal an? (.+?) card from your hand\\. If you don't, (?:it|CARDNAME) ${ET} tapped`, 'i')))) {
      const hand = s.players[c.ctrl].zones.hand.map((id) => s.cards[id]).filter((x) => x && x.key);
      const hit = hand.find((x) => m[1].split(/ or /i).some((f) => matchF(s, x, f.replace(/^an? /i, ''))));
      if (hit) decide(false, `révèle ${St().cardName(s, hit)}`); else decide(true, `pas de carte ${m[1]} en main`);
      return;
    }
    if ((m = t.match(new RegExp(`(?:CARDNAME ${ET} tapped unless you control (two|three) or (fewer|more) other lands|If you control (two|three) or (more|fewer) other lands, CARDNAME ${ET} tapped)`, 'i')))) {
      const k = N(m[1] || m[3], {}); const n = nLands();
      const tapped = m[1] ? (m[2].toLowerCase() === 'fewer' ? n > k : n < k) : (m[4].toLowerCase() === 'more' ? n >= k : n <= k);
      decide(tapped, `tu contrôles ${n} autre(s) terrain(s)`);
      return;
    }
    if ((m = t.match(new RegExp(`CARDNAME ${ET} tapped unless you have two or more opponents`, 'i')))) { decide(living(s).length < 3, 'nombre d’adversaires'); return; }
    if ((m = t.match(new RegExp(`CARDNAME ${ET} tapped unless a player has (\\d+) or less life`, 'i')))) { decide(!living(s).some((q) => s.players[q].life <= +m[1]), `un joueur à ${m[1]} PV ou moins ?`); return; }
    if ((m = t.match(new RegExp(`CARDNAME ${ET} tapped unless you control (.+?)\\.?$`, 'im')))) {
      const parts = m[1].split(/,? or /i).map((x) => x.replace(/^(an?|another) /i, '').trim());
      const ok = others().some((o) => parts.some((f) => matchF(s, o, f)));
      decide(!ok, ok ? `tu contrôles ${m[1].replace(/\ban?\b/gi, 'un').toLowerCase()}` : `tu ne contrôles pas ${m[1].toLowerCase()}`);
    }
  }
  function addAsk(s, pid, q, op, key) {
    s.choices = s.choices || [];
    s.nextCid = (s.nextCid || 0) + 1;
    s.choices.push({ cid: 'h' + s.nextCid, pid, kind: 'ask', q, op, key, n: 1 });
  }
  // Choix dans une liste (type de créature, couleur…) ; options = suggestions, on peut aussi taper autre chose.
  function addPick(s, pid, q, options, op, key, nMine, labels) {
    s.choices = s.choices || [];
    s.nextCid = (s.nextCid || 0) + 1;
    s.choices.push({ cid: 'h' + s.nextCid, pid, kind: 'pick', q, options, labels: labels || null, strict: !!labels, nMine: nMine == null ? options.length : nMine, op, key, n: 1 });
  }
  // Types de créature du deck du joueur (les plus fréquents d'abord), puis les plus courants.
  function typeSuggestions(s, pid) {
    const cnt = {};
    const ids = Object.keys(s.cards).filter((id) => s.cards[id].owner === pid);
    for (const id of ids) {
      const c = s.cards[id]; if (!c || !c.key) continue;
      const t = info(s.db, c).type || ''; if (!/\b(Creature|Kindred|Tribal)\b/.test(t)) continue;
      const sub = t.split(/\s+\/\/\s+/).flatMap((f) => (f.split(/\s+[—-]\s+/)[1] || '').split(/\s+/)).filter((x) => /^[A-Z][A-Za-z'-]+$/.test(x));
      for (const x of sub) cnt[x] = (cnt[x] || 0) + 1;
    }
    const mine = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
    const common = ['Human', 'Elf', 'Goblin', 'Zombie', 'Vampire', 'Dragon', 'Angel', 'Merfolk', 'Wizard', 'Soldier', 'Warrior', 'Knight', 'Cleric', 'Rogue', 'Spirit', 'Beast', 'Dinosaur', 'Cat', 'Elemental', 'Sliver', 'Demon', 'Faerie', 'Pirate', 'Squirrel', 'Rat', 'Snake', 'Sphinx', 'Hydra', 'Eldrazi', 'Phyrexian'];
    return { mine, all: [...new Set([...mine, ...common])] };
  }
  // Choix multiple (cases à cocher) : prolifération…
  function escExile(s, pid, ids) {
    for (const x of ids) St().moveCard(s, pid, x, { zone: 'exile' }, true);
    if (ids.length) L(s, pid, `${pn(s, pid)} exile ${ids.length} carte(s) de son cimetière pour l'évasion : ${ids.map((_, k) => '§' + k).join(', ')}.`, ids.map((x) => s.cards[x].key));
  }
  function addMulti(s, pid, q, items, op, key) {
    s.choices = s.choices || [];
    s.nextCid = (s.nextCid || 0) + 1;
    s.choices.push({ cid: 'h' + s.nextCid, pid, kind: 'multi', q, items, op, key, n: 1 });
  }
  const PCTR_FR2 = { xp: 'expérience', energy: 'énergie', rad: 'rad', ticket: 'ticket' };
  // Prolifération : candidats = permanents avec des marqueurs et joueurs avec poison / marqueurs de joueur
  function startProliferate(s, pid, key) { const k = 2 ** fgRepls(s, 'prolif').filter(([o]) => o.ctrl === pid).length; for (let j = 0; j < k; j++) proliferate1(s, pid, key); }
  function proliferate1(s, pid, key) {
    fire(s, 'F:Proliferate', { pid });
    const items = [];
    for (const c of bfCards(s)) {
      const ks = Object.keys(c.counters || {}).filter((k) => c.counters[k] > 0); if (!ks.length) continue;
      const mine = c.ctrl === pid;
      const sel = mine ? ks.some((k) => k !== '-1/-1') : ks.every((k) => k === '-1/-1' || k === 'âge');
      items.push({ v: c.id, key: c.key, label: `${St().cardName(s, c)}${mine ? '' : ' (' + pn(s, c.ctrl) + ')'} — ${ks.map((k) => k + ' ×' + c.counters[k]).join(', ')}`, sel });
    }
    for (const q of living(s)) {
      const P = s.players[q]; const parts = [];
      if (P.poison > 0) parts.push('poison ×' + P.poison);
      for (const k in (P.pc || {})) if (P.pc[k] > 0) parts.push((PCTR_FR2[k] || k) + ' ×' + P.pc[k]);
      if (!parts.length) continue;
      const sel = q === pid ? !P.poison && !(P.pc || {}).rad : !!(P.poison || (P.pc || {}).rad);
      items.push({ v: 'p:' + q, label: `👤 ${pn(s, q)} — ${parts.join(', ')}`, sel });
    }
    if (!items.length) { L(s, pid, `${pn(s, pid)} prolifère, mais rien n’a de marqueur.`, [], 'sys'); return; }
    addMulti(s, pid, 'Prolifération : choisis les permanents et joueurs qui reçoivent un marqueur de chaque type qu’ils ont déjà.', items, { op: 'prolif' }, key);
  }
  // Répartition de blessures : on demande la quantité pour chaque cible, l'une après l'autre
  function divideAsk(s, pid, left, ids, srcId) {
    const id = ids[0];
    const pl = /^p:/.test(String(id || '')) ? String(id).slice(2) : null; // « any target » : un joueur aussi
    const c = !pl && id && s.cards[id];
    if ((!c && !pl) || left <= 0) return;
    const opts = []; for (let j = 0; j <= left; j++) opts.push(String(j));
    const who = pl ? pn(s, pl) : St().cardName(s, c);
    addPick(s, pid, `Combien de blessures sur ${who} ? (${left} à répartir)`, opts, { op: 'divideAmt', left, ids: ids.slice(1), srcId, id: pl ? null : c.id, pl }, null, 1, opts);
  }
  function answerMulti(s, ch, values) {
    if (ch.op && ch.op.op === 'linkedExile') { // Grasp of Fate : exil lié au départ de la source
      const src0 = ch.op.id ? s.cards[ch.op.id] : null;
      const ids = (values || []).filter((v) => s.cards[v]);
      let n = 0;
      for (const id of ids) { St().moveCard(s, ch.pid, id, { zone: 'exile' }, true); n++; }
      if (src0 && ids.length) { src0.linkedExile = (src0.linkedExile || []).concat(ids); L(s, ch.pid, `${n} permanent(s) exilé(s) jusqu'au départ de §0.`, [src0.key]); }
      return;
    }
    const o = ch.op || {};
    if (o.op === 'piles') { // Liliana of the Veil : deux piles, puis le joueur sacrifie celle qu'il choisit
      const who = o.who || ch.pid;
      const p1 = (values || []).filter((v) => s.cards[v] && zoneOf(s, v) === 'battlefield');
      const p2 = bfCards(s).filter((c) => c.ctrl === who && !p1.includes(c.id)).map((c) => c.id);
      if (!p1.length || !p2.length) { L(s, who, `Liliana : une pile est vide, aucun sacrifice.`); return; }
      addPick(s, who, `Tu as ${p1.length} permanent(s) en pile 1 et ${p2.length} en pile 2. Quelle pile sacrifies-tu ?`, ['pile1', 'pile2'], { op: 'pilesPick', who, p1, p2 }, ch.key, 0, ['Pile 1', 'Pile 2']);
      return;
    }
    if (o.op === 'slaughter') { // Slaughter the Strong : garder des créatures (force totale ≤ 4), sacrifier les autres
      const keep = new Set((values || []).filter((v) => s.cards[v]));
      let tot = 0; for (const id of keep) { const cc = s.cards[id]; if (cc && cc.ctrl === ch.pid && isCreature(s.db, cc)) tot += pt(s, cc).p; }
      if (tot > 4) {
        warn(s, ch.pid, `Force totale ${tot} : il faut 4 ou moins.`, []);
        addMulti(s, ch.pid, ch.q, ch.items.map((x) => Object.assign({}, x, { sel: false })), ch.op, ch.key);
        return;
      }
      const gone = bfCards(s).filter((cc) => cc.ctrl === ch.pid && isCreature(s.db, cc) && !keep.has(cc.id));
      for (const cc of gone) { St().moveCard(s, ch.pid, cc.id, { zone: 'graveyard' }, true); L(s, ch.pid, `${pn(s, ch.pid)} sacrifie §0.`, [cc.key]); }
      if (!gone.length) L(s, ch.pid, `${pn(s, ch.pid)} ne sacrifie aucune créature.`, []);
      return;
    }
    if (o.op === 'revealDig') { // les cartes choisies vont en main, le reste au-dessous de la bibliothèque
      const take = new Set((values || []).filter((v) => s.cards[v]));
      for (const id of take) { St().moveCard(s, ch.pid, id, { zone: 'hand' }, true); L(s, ch.pid, `${pn(s, ch.pid)} met §0 dans sa main.`, [s.cards[id].key]); }
      const rest = (o.top || []).filter((id) => !take.has(id) && s.cards[id]);
      rest.sort(() => Math.random() - 0.5);
      for (const id of rest) St().moveCard(s, ch.pid, id, { zone: 'bottom' }, true);
      if (rest.length) L(s, ch.pid, `${rest.length} carte(s) au-dessous de la bibliothèque.`, [], 'sys');
      return;
    }
    if (o.op === 'divideAny') { // « any target » : créatures, planeswalkers et joueurs, trois cibles au maximum
      const ids = (values || []).filter((v) => /^p:/.test(v) || s.cards[v]);
      if (!ids.length) return;
      if (ids.length > 3) { warn(s, ch.pid, `Trois cibles au maximum.`, []); return; }
      divideAsk(s, ch.pid, o.total, ids, o.srcId);
      return;
    }
    if (o.op === 'divide') { // répartition de blessures (Fury) : on demande le montant cible par cible
      const ids = (values || []).filter((v) => s.cards[v]);
      if (!ids.length) return;
      divideAsk(s, ch.pid, o.total, ids, o.srcId);
      return;
    }
    if (o.op === 'annihilate') { // Planetary Annihilation : six terrains gardés, les autres sacrifiés
      const keep = new Set((values || []).filter((v) => s.cards[v] && s.cards[v].ctrl === ch.pid && isType(s.db, s.cards[v], 'Land')));
      if (keep.size > (o.n || 6)) { warn(s, ch.pid, `Six terrains au maximum.`, []); addMulti(s, ch.pid, ch.q, ch.items.map((x) => Object.assign({}, x, { sel: false })), ch.op, ch.key); return; }
      const gone = bfCards(s).filter((cc) => cc.ctrl === ch.pid && isType(s.db, cc, 'Land') && !keep.has(cc.id));
      for (const cc of gone) { St().moveCard(s, ch.pid, cc.id, { zone: 'graveyard' }, true); L(s, ch.pid, `${pn(s, ch.pid)} sacrifie §0.`, [cc.key]); }
      return;
    }
    if (o.op === 'support') { // Soutien N : un marqueur +1/+1 par créature choisie
      const picked = values.filter((x) => ch.items.some((y) => y.v === x)).slice(0, o.n);
      for (const v of picked) { const c = s.cards[v]; if (c && isCreature(s.db, c)) { addCtr(s, c, '+1/+1', 1); L(s, ch.pid, `${pn(s, ch.pid)} met un marqueur +1/+1 sur §0 (soutien).`, [c.key]); } }
      return;
    }
    if (o.op === 'fgGyT') { // cible choisie dans un cimetière (fgGyT) : déplacement, puis suite de la chaîne Forge
      const me = s.cards[o.srcId] || null; const fe = fgEntry(s, o.it); if (!fe || !me) return;
      const picked = values.filter((x) => ch.items.some((y) => y.v === x) && zoneOf(s, x) === 'graveyard').slice(0, o.n);
      for (const v of picked) {
        const c = s.cards[v];
        if (o.to === 'battlefield') { St().moveCard(s, o.gain ? o.it.ctrl : c.owner, v, { zone: 'battlefield', pid: o.gain ? o.it.ctrl : c.owner }, true); if (o.tapped) c.tapped = true; }
        else St().moveCard(s, c.owner, v, { zone: o.to, pos: o.to === 'library' && o.bottom ? 'bottom' : null }, true);
        L(s, o.it.ctrl, `§0 ${o.to === 'exile' ? 'est exilé(e)' : o.to === 'hand' ? 'retourne en main' : o.to === 'library' ? 'est mis(e) sur la bibliothèque' : 'arrive sur le champ de bataille'} (§1).`, [c.key, me.key]);
        if (o.remember) me.fgMem = (me.fgMem || []).concat(v);
      }
      const nx = (fgNode(fe.sc, o.ref) || {}).SubAbility;
      if (nx) forgeRun(s, o.it, fe.sc, nx, { me, src: me, lki: o.lki || [], ti: o.ti || 0, last: picked.map((id) => ({ id })) });
      return;
    }
    if (o.op === 'gyAuraT') {
      const it = s.stack.find((x) => x.sid === o.sid); const v = values.find((x) => ch.items.some((y) => y.v === x)) || (ch.items[0] || {}).v;
      if (it && v && s.cards[v]) { it.targets = [{ id: v }]; L(s, ch.pid, `🎯 Cible de §0 : §1 (cimetière).`, [it.key, s.cards[v].key]); }
      return;
    }
    if (o.op === 'fgPlay') { fgPlay(s, ch.pid, values.filter((x) => ch.items.some((y) => y.v === x)).slice(0, o.n), o); return; }
    if (o.op === 'fgCloak') { const me = s.cards[o.srcId]; const id = values.find((x) => ch.items.some((y) => y.v === x)) || (ch.items[0] || {}).v; if (!me) return;
      if (id && s.cards[id]) { cloak(s, ch.pid, id, me); if (o.mem) me.fgMem = (me.fgMem || []).concat(id); }
      const fe = fgEntry(s, o.it); if (o.rest && fe) forgeRun(s, o.it, fe.sc, o.rest, { me, src: me, lki: o.lki || [], ti: o.ti || 0 }); return; }
    if (o.op === 'fgPiles') { const st = o.st; const me = s.cards[st.srcId]; if (!me) return; st.p1 = st.pool.filter((x) => values.includes(x)); st.p2 = st.pool.filter((x) => !values.includes(x));
      const nm = (l) => l.map((x) => St().cardName(s, s.cards[x])).join(', ') || '(vide)';
      L(s, ch.pid, `${pn(s, ch.pid)} sépare en deux tas : ${st.faceDown ? st.p1.length + ' carte(s) face cachée' : nm(st.p1)} / ${nm(st.p2)}.`, [], 'sys');
      addPick(s, st.chooser, `${St().cardName(s, me)} : quel tas choisis-tu ?`, ['1', '2'], { op: 'fgPick', what: 'pile', st, it: st.it, srcId: st.srcId, lki: st.lki, ti: st.ti, rest: st.rest }, st.it.key, 0, [st.faceDown ? `Tas 1 : ${st.p1.length} carte(s) face cachée` : 'Tas 1 : ' + nm(st.p1), 'Tas 2 : ' + nm(st.p2)]);
      return; }
    if (o.op === 'devour') { const c = s.cards[o.id]; if (!c || zoneOf(s, c.id) !== 'battlefield') return; let k = 0;
      for (const id of values) { const x = s.cards[id]; if (!x || id === c.id || zoneOf(s, id) !== 'battlefield' || x.ctrl !== ch.pid || !isCreature(s.db, x) || fgStat(s, 'CantSacrifice', { card: x })) continue; St().moveCard(s, ch.pid, id, { zone: 'graveyard' }, true); k++; }
      c.devoured = k; if (k) { const got = addCtr(s, c, '+1/+1', k * o.n); L(s, ch.pid, `${pn(s, ch.pid)} dévore ${k} créature(s) : ${got} marqueur(s) +1/+1 sur §0.`, [c.key]); } return; }
    if (o.op === 'myriad') { const c = s.cards[o.id]; const cb = s.combat; if (!c || !cb) return;
      for (const q of values) { if (!s.players[q] || s.players[q].lost) continue; const ids = copyToken(s, ch.pid, c, 1, '') || [];
        for (const id of ids) { const x = s.cards[id]; if (!x) continue; x.tapped = true; cb.attackers[id] = q; x.atkC = (x.atkTurn === s.turn.n ? (x.atkC || 0) : 0) + 1; x.atkTurn = s.turn.n; (cb.myriad = cb.myriad || []).push(id); }
        if (ids.length) L(s, ch.pid, `Myriade : une copie de §0 attaque ${pn(s, q)}.`, [c.key], 'combat'); } return; }
    if (o.op === 'fgDigMulti') { const me = s.cards[o.srcId]; const P = s.players[ch.pid];
      const sel = values.filter((x) => o.top.includes(x) && P.zones.library.includes(x));
      const okFor = (id, part) => !!me && fgValid(s, me, part, { card: s.cards[id] });
      const fit = (list) => { const asg = []; const go = (k) => { if (k === list.length) return true; for (let j = 0; j < o.parts.length; j++) if (!asg.slice(0, k).includes(j) && okFor(list[k], o.parts[j])) { asg[k] = j; if (go(k + 1)) return true; } return false; }; return go(0); };
      const take = []; for (const id of sel) if (fit(take.concat(id))) take.push(id); // chaque carte prise a sa propre catégorie
      for (const id of take) St().moveCard(s, ch.pid, id, o.dest === 'battlefield' ? { zone: 'battlefield', pid: ch.pid } : { zone: 'hand' }, true);
      if (take.length) L(s, ch.pid, `${pn(s, ch.pid)} ${o.reveal || o.dest === 'battlefield' ? 'révèle et ' : ''}prend ${take.map((_, j) => '§' + j).join(', ')}.`, take.map((x) => s.cards[x].key));
      let left = o.top.filter((id) => !take.includes(id)); if (o.rnd) left = left.sort(() => Math.random() - 0.5);
      digRest(s, ch.pid, left, o.rest);
      const fe = me && fgEntry(s, o.it); if (o.rest2 && fe) forgeRun(s, o.it, fe.sc, o.rest2, { me, src: me, lki: o.lki || [], ti: o.ti || 0 });
      return; }
    if (o.op === 'fgCard') { // ChooseCard : cartes choisies (complétées si obligatoire), puis suite de la chaîne
      const pick = values.filter((x) => ch.items.some((y) => y.v === x)).slice(0, o.n);
      if (o.mand) for (const y of ch.items) if (pick.length < Math.min(o.n, ch.items.length) && !pick.includes(y.v)) pick.push(y.v);
      const me = s.cards[o.srcId]; if (!me) return; me.chosenCards = pick; if (o.mem) me.fgMem = (me.fgMem || []).concat(pick);
      if (o.untap) for (const x of pick) { const c = s.cards[x]; if (c && zoneOf(s, x) === 'battlefield') { tapSet(s, c, false); L(s, ch.pid, `§0 est dégagé(e).`, [c.key]); } }
      if (o.up) for (const x of pick) { const c = s.cards[x]; if (c && c.faceDown) { c.faceDown = false; c.cloaked = false; c.manifested = false; L(s, ch.pid, `§0 est retourné(e) face visible.`, [c.key]); MT.Rules.onFaceUp(s, c, c.ctrl); } }
      if (pick.length && !o.up) L(s, ch.pid, `${pn(s, ch.pid)} choisit ${pick.map((_, j) => '§' + j).join(', ')}.`, pick.map((x) => s.cards[x].key));
      const fe = fgEntry(s, o.it); if (o.rest && fe) forgeRun(s, o.it, fe.sc, o.rest, { me, src: me, lki: o.lki || [], ti: o.ti || 0 });
      return;
    }
    if (o.op === 'castAmong') { // sorts choisis lancés gratuitement pendant la résolution, puis suite du texte
      for (const v of values.filter((x) => ch.items.some((y) => y.v === x))) if (s.cards[v] && zoneOf(s, v) === 'exile') cast(s, ch.pid, v, { free: true, force: true, byEffect: true });
      if (o.rest) applyEffects(s, o.it, o.rest, (o.srcId && s.cards[o.srcId]) || null);
      return;
    }
    if (o.op === 'delve') { // entre min et max cartes (complété / tronqué dans l'ordre affiché), puis paiement du reste
      const gy = s.players[ch.pid].zones.graveyard;
      const pick = values.filter((x) => ch.items.some((y) => y.v === x) && gy.includes(x)).slice(0, o.max);
      for (const y of ch.items) if (pick.length < o.min && !pick.includes(y.v) && gy.includes(y.v)) pick.push(y.v);
      for (const x of pick) St().moveCard(s, ch.pid, x, { zone: 'exile' }, true);
      if (pick.length) L(s, ch.pid, `${pn(s, ch.pid)} exile ${pick.length} carte(s) de son cimetière (fouille) : ${pick.map((_, k) => '§' + k).join(', ')}.`, pick.map((x) => s.cards[x].key));
      const plan = planPay(s, ch.pid, o.cost, o.x, o.extra - pick.length);
      if (plan.ok) { const paid = execPay(s, ch.pid, plan); expend(s, ch.pid, plan.spent); if (paid.length) L(s, ch.pid, `${pn(s, ch.pid)} paie le reste de §0 — engage : ${paid.join(', ')}.`, [o.key]); }
      else warn(s, ch.pid, 'Plus assez de mana pour payer le reste de §0.', [o.key]);
      return;
    }
    if (o.op === 'escExile') { // exactement N cartes : complété / tronqué dans l'ordre affiché
      const gy = s.players[ch.pid].zones.graveyard;
      const pick = values.filter((x) => ch.items.some((y) => y.v === x) && gy.includes(x)).slice(0, o.n);
      for (const y of ch.items) if (pick.length < o.n && !pick.includes(y.v) && gy.includes(y.v)) pick.push(y.v);
      escExile(s, ch.pid, pick);
      return;
    }
    if (o.op === 'fgRemPick') { // cartes retenues (Danse Macabre) → champ de bataille / main
      const got = values.filter((x) => ch.items.some((y) => y.v === x)).slice(0, o.n);
      if (o.mem && s.cards[o.mem]) s.cards[o.mem].fgMem = (s.cards[o.mem].fgMem || []).concat(got);
      for (const v of got) {
        const c = s.cards[v]; if (!c || !(o.zones || ['graveyard']).includes(zoneOf(s, v))) continue;
        if (o.to === 'battlefield') {
          St().moveCard(s, o.ctrl, v, { zone: 'battlefield', pid: o.gain ? o.ctrl : (c.owner || o.ctrl) }, true);
          if (o.tapped) c.tapped = true;
          if (o.def && s.combat) { s.combat.attackers = s.combat.attackers || {}; s.combat.attackers[v] = o.def; }
          if (o.eot) c.eotHome = c.owner; // retour en main au début de la prochaine étape de fin
          L(s, o.ctrl, `§0 arrive sur le champ de bataille sous le contrôle de ${pn(s, o.ctrl)}${o.tapped ? ', engagée' : ''}${o.def ? ', attaquante' : ''}.`, [c.key]);
        }
        else { St().moveCard(s, o.ctrl, v, { zone: 'hand' }, true); L(s, o.ctrl, `§0 retourne dans la main de ${pn(s, c.owner)}.`, [c.key]); }
      }
      if (o.rest && o.it) { const me = s.cards[o.srcId]; const fe = fgEntry(s, o.it); if (me && fe) forgeRun(s, o.it, fe.sc, o.rest, { me, src: me, lki: o.lki || [], ti: o.ti || 0 }); }
      return;
    }
    if (o.op !== 'prolif') return;
    const got = [];
    for (const v of values) {
      if (!ch.items.some((x) => x.v === v)) continue;
      if (/^p:/.test(v)) {
        const P = s.players[v.slice(2)]; if (!P) continue;
        if (P.poison > 0) P.poison++;
        for (const k in (P.pc || {})) if (P.pc[k] > 0) P.pc[k]++;
        got.push(P.name);
      } else {
        const c = s.cards[v]; if (!c || zoneOf(s, c.id) !== 'battlefield') continue;
        for (const k of Object.keys(c.counters || {})) if (c.counters[k] > 0) addCtr(s, c, k, 1);
        got.push(St().cardName(s, c));
      }
    }
    L(s, ch.pid, got.length ? `${pn(s, ch.pid)} prolifère : ${got.join(', ')}.` : `${pn(s, ch.pid)} prolifère sans rien choisir.`, [ch.key]);
    sba(s);
  }
  function answerPick(s, ch, value) {
    const o = ch.op || {}; const c = s.cards[o.id];
    if (o.op === 'blightPick') { // marqueurs puis jeton
      const cc = value ? s.cards[value] : null;
      if (cc) { const got = addCtr(s, cc, '-1/-1', o.n || 1); L(s, ch.pid, `${pn(s, ch.pid)} blight : ${got} marqueur(s) -1/-1 sur §0.`, [cc.key]); }
      const nk = o.tok && NAMED_TOKENS[o.tok] ? o.tok : null;
      if (nk) { makeTokens(s, ch.pid, Object.assign({ key: 'tok:named:' + nk, power: null, toughness: null, img: null }, NAMED_TOKENS[nk]), 1); L(s, ch.pid, `${pn(s, ch.pid)} crée un jeton ${(NAMED_TOKENS[nk] && (NAMED_TOKENS[nk].nameFr || NAMED_TOKENS[nk].name)) || nk}.`, []); }
      return true;
    }
    if (o.op === 'wardBlight') { // paiement du ward par blight : N marqueurs -1/-1 sur la créature choisie
      const cc = value ? s.cards[value] : null;
      if (cc) { const got = addCtr(s, cc, '-1/-1', o.n || 1); L(s, ch.pid, `${pn(s, ch.pid)} blight : ${got} marqueur(s) -1/-1 sur §0 (protection payée).`, [cc.key]); }
      return true;
    }
    if (o.op === 'zaraPlay') { // Zara : la créature arrive engagée, contrôlée par toi, et attaque le défenseur
      const cc = value ? s.cards[value] : null;
      if (cc) {
        St().moveCard(s, ch.pid, cc.id, { zone: 'battlefield', pid: ch.pid }, true);
        cc.ctrl = ch.pid; cc.tapped = true; cc.sick = false;
        if (s.combat) { s.combat.attackers[cc.id] = o.who; }
        L(s, ch.pid, `§0 arrive engagée et attaque ${pn(s, o.who)} (Zara).`, [cc.key]);
      }
      return true;
    }
    if (o.op === 'kamizDs') { // Kamiz : la créature choisie gagne double initiative
      const cc = value ? s.cards[value] : null;
      if (cc) { cc.kwTemp = Object.assign({}, cc.kwTemp, { 'double strike': true }); L(s, ch.pid, `§0 gagne la double initiative (Kamiz).`, [cc.key]); }
      return true;
    }
    if (o.op === 'gitrogLand') { // Gitrog : terrain sacrifié, sinon le monstre l'est
      const cc = o.card ? s.cards[o.card] : null;
      if (value && value !== '__none' && s.cards[value]) {
        const ld = s.cards[value]; St().moveCard(s, ld.owner, ld.id, { zone: 'graveyard' }, true); fire(s, 'F:Sacrificed', { pid: ch.pid, card: ld });
        L(s, ch.pid, `§0 est sacrifié : le monstre est épargné.`, [ld.key]);
      } else if (cc) {
        St().moveCard(s, cc.owner, cc.id, { zone: 'graveyard' }, true); fire(s, 'F:Sacrificed', { pid: ch.pid, card: cc });
        L(s, ch.pid, `§0 est sacrifié (pas de terrain sacrifié).`, [cc.key]);
      }
      return true;
    }
    if (o.op === 'lpAura') { // Light-Paws : l'Aura choisie arrive attachée au même permanent
      const cc = value ? s.cards[value] : null;
      if (cc) {
        St().moveCard(s, ch.pid, cc.id, { zone: 'battlefield', pid: ch.pid }, true);
        if (o.host && s.cards[o.host]) cc.attachedTo = o.host;
        L(s, ch.pid, `§0 arrive attachée (Light-Paws).`, [cc.key]);
      }
      return true;
    }
    if (o.op === 'moveCtrPick') { // Nesting Grounds : le type de marqueur choisi est déplacé
      const from = s.cards[o.from], to = s.cards[o.to];
      if (from && to && value && (from.counters || {})[value] > 0) {
        from.counters[value]--; if (!from.counters[value]) delete from.counters[value];
        addCtr(s, to, value, 1); L(s, ch.pid, `1 marqueur ${value} passe de §0 à §1.`, [from.key, to.key]);
      }
      return true;
    }
    if (o.op === 'choosePlayerOnEnter') { // Stuffy Doll : joueur choisi à l'arrivée
      const cc = s.cards[o.card]; if (cc && s.players[value]) { cc.chosenPlayer = value; L(s, ch.pid, `§0 a choisi ${pn(s, value)}.`, [cc.key]); }
      return true;
    }
    if (o.op === 'vowPick') { // Promise of Loyalty : marqueur vow + sacrifice des autres créatures
      const cc = value ? s.cards[value] : null;
      if (cc) { cc.counters = Object.assign({}, cc.counters, { vow: 1 }); cc.vowBy = o.srcCtrl; L(s, ch.pid, `Marqueur « vow » sur §0 : elle ne pourra pas attaquer §1.`, [cc.key, (s.cards[o.srcCtrl] || {}).key || 'toi']); }
      for (const x of bfCards(s).filter((c) => c.ctrl === ch.pid && isCreature(s.db, c) && (!cc || c.id !== cc.id))) {
        St().moveCard(s, x.owner, x.id, { zone: 'graveyard' }, true); fire(s, 'F:Sacrificed', { pid: ch.pid, card: x });
      }
      return true;
    }
    if (o.op === 'manifestHand') { // Scroll of Fate : la carte choisie est manifestée
      const cc = value ? s.cards[value] : null;
      if (cc && zoneOf(s, cc.id) === 'hand') manifest(s, ch.pid, cc.id, s.cards[o.srcId] || null);
      return true;
    }
    if (o.op === 'keyVaultExile') { // Key to the Vault : exil + autorisation de lancer gratuitement
      const cc = value ? s.cards[value] : null;
      if (cc) { St().moveCard(s, cc.owner, cc.id, { zone: 'exile' }, true); cc.mayPlay = Object.assign({ pid: ch.pid, until: 'forever', n: 0, land: false, free: true }, cc.mayPlay || {}); L(s, ch.pid, `§0 est exilée : tu peux la lancer gratuitement.`, [cc.key]); }
      return true;
    }
    if (o.op === 'pilesPick') { // Liliana : sacrifice de la pile choisie
      const who = o.who || ch.pid;
      const ids = (value === 'pile1' ? o.p1 : o.p2) || [];
      let n = 0;
      for (const id of ids) { const c = s.cards[id]; if (!c || zoneOf(s, id) !== 'battlefield') continue; St().moveCard(s, c.owner, id, { zone: 'graveyard' }, true); fire(s, 'F:Sacrificed', { pid: who, card: c }); n++; }
      L(s, who, `Liliana : ${pn(s, who)} sacrifie ${n} permanent(s) de la pile choisie.`);
      return true;
    }
    if (o.op === 'millToHand') { // Ripples : la carte meulée choisie va en main
      const cc = value ? s.cards[value] : null;
      if (cc) { St().moveCard(s, cc.owner, cc.id, { zone: 'hand', pid: ch.pid }, true); L(s, ch.pid, `§0 est mise en main (Ripples of Undeath).`, [cc.key]); }
      return true;
    }
    if (o.op === 'kharnGive') { // Khârn : l'adversaire choisi en prend le contrôle
      const cc = s.cards[o.card]; const q = value;
      if (cc && q && s.players[q]) { const old = cc.ctrl; if (old && old !== q) fire(s, 'ctrlLost', { card: cc, pid: old }); cc.ctrl = q; L(s, q, `${pn(s, q)} prend le contrôle de §0 (Khârn).`, [cc.key]); }
      return true;
    }
    if (o.op === 'breena') { // deux marqueurs +1/+1 sur la créature choisie
      const cc = value ? s.cards[value] : null;
      if (cc) { const got = addCtr(s, cc, '+1/+1', o.n || 2); L(s, ch.pid, `${got} marqueur(s) +1/+1 sur §0 (Breena).`, [cc.key]); }
      return true;
    }
    if (o.op === 'constrictor') { // Persistent Constrictor : -1/-1 sur la créature choisie
      const cc = value && value !== 'none' ? s.cards[value] : null;
      if (cc) { const got = addCtr(s, cc, '-1/-1', 1); L(s, ch.pid, `${got} marqueur(s) -1/-1 sur §0 (Persistent Constrictor).`, [cc.key]); }
      return true;
    }
    if (o.op === 'clique') { // Puppeteer Clique : la carte revient en jeu sous ton contrôle, avec la célérité, exilée à la fin
      const id = value; const cc = s.cards[id]; if (!cc) return true;
      St().moveCard(s, ch.pid, cc.id, { zone: 'battlefield' }, true);
      cc.ctrl = ch.pid; cc.permKw = Object.assign({}, cc.permKw, { haste: true }); cc.tapped = false;
      s.delayed = (s.delayed || []).concat({ end: true, id: cc.id, from: 'battlefield', to: 'exile', key: cc.key });
      L(s, ch.pid, `${pn(s, ch.pid)} remet §0 en jeu sous son contrôle (célérité) ; elle sera exilée à la fin de son tour.`, [cc.key]);
      return true;
    }
    if (o.op === 'eiHand') { // Expressive Iteration : la carte choisie va en main, puis choix de celle du dessous
      const id = value; if (!s.cards[id]) return true;
      St().moveCard(s, ch.pid, id, { zone: 'hand' }, true); L(s, ch.pid, `${pn(s, ch.pid)} met §0 dans sa main.`, [s.cards[id].key]);
      const rest = (o.ids || []).filter((x) => x !== id && s.cards[x]);
      if (rest.length > 1) addPick(s, ch.pid, `Laquelle mets-tu au-dessous de ta bibliothèque ?`, rest.slice(), { op: 'eiBottom', ids: rest }, null, 0, rest.map((x) => St().cardName(s, s.cards[x])));
      else if (rest.length === 1) { St().moveCard(s, ch.pid, rest[0], { zone: 'exile' }, true); s.cards[rest[0]].mayPlay = { pid: ch.pid, until: 'turn', n: s.turn ? s.turn.n : 0, free: false, land: false }; L(s, ch.pid, `§0 est exilée : tu peux la jouer ce tour-ci.`, [s.cards[rest[0]].key]); }
      return true;
    }
    if (o.op === 'eiBottom') { // la carte choisie va au-dessous, l'autre part en exil
      const id = value; if (!s.cards[id]) return true;
      St().moveCard(s, ch.pid, id, { zone: 'bottom' }, true); L(s, ch.pid, `§0 est mise au-dessous de la bibliothèque.`, [s.cards[id].key]);
      const rest = (o.ids || []).filter((x) => x !== id && s.cards[x]);
      for (const x of rest) { St().moveCard(s, ch.pid, x, { zone: 'exile' }, true); s.cards[x].mayPlay = { pid: ch.pid, until: 'turn', n: s.turn ? s.turn.n : 0, free: false, land: false }; L(s, ch.pid, `§0 est exilée : tu peux la jouer ce tour-ci.`, [s.cards[x].key]); }
      return true;
    }
    if (o.op === 'divideAmt') { // montant de blessures sur une cible de la répartition
      const n = Math.max(0, Math.min(o.left, parseInt(value, 10) || 0)); if (o.done) return; o.done = true;
      const c = o.pl ? null : s.cards[o.id]; const src = o.srcId ? s.cards[o.srcId] : null;
      if (o.pl && n > 0) { dealDamage(s, src, ch.pid, { pid: o.pl }, n); L(s, ch.pid, `${n} blessure(s) sur ${pn(s, o.pl)}.`, []); }
      else if (c && n > 0) { dealDamage(s, src, ch.pid, { id: c.id }, n); L(s, ch.pid, `${n} blessure(s) sur §0.`, [c.key]); }
      if (o.ids && o.ids.length) divideAsk(s, ch.pid, o.left - n, o.ids, o.srcId);
      else if (o.left - n > 0) { if (o.pl) { dealDamage(s, src, ch.pid, { pid: o.pl }, o.left - n); L(s, ch.pid, `${o.left - n} blessure(s) sur ${pn(s, o.pl)}.`, []); } else if (c) { dealDamage(s, src, ch.pid, { id: c.id }, o.left - n); L(s, ch.pid, `${o.left - n} blessure(s) sur §0.`, [c.key]); } }
      return true;
    }
    if (o.op === 'bidding') { // Patriarch's Bidding : le type choisi revient du cimetière
      const ty = String(value || '');
      const gy = s.players[ch.pid].zones.graveyard.filter((id) => s.cards[id] && isCreature(s.db, s.cards[id])
        && new RegExp('\\b' + ty.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(String(info(s.db, s.cards[id]).type || '')));
      for (const id of gy) { St().moveCard(s, ch.pid, id, { zone: 'battlefield' }, true); }
      L(s, ch.pid, `${pn(s, ch.pid)} choisit « ${ty} »${gy.length ? ' : ' + gy.length + ' carte(s) reviennent du cimetière' : ' (aucune carte de ce type)'}.`, gy.map((id) => s.cards[id].key));
      return true;
    }
    if (o.op === 'sacrificeOr') { // Acererak : sacrifier une créature, sinon jeton Zombie pour l'adversaire
      if (yes) addChoice(s, o.pid, 'sacrifice', 1, null, 'créature à sacrifier pour éviter le jeton Zombie');
      else { makeTokens(s, o.ctrl, o.tok, 1); L(s, o.ctrl, `${pn(s, o.pid)} ne sacrifie rien : jeton Zombie 2/2 pour ${pn(s, o.ctrl)}.`, []); }
      return;
    }
    if (o.op === 'shapePick') { // Corrupted Shapeshifter : la forme choisie devient la caractéristique
      const card = s.cards[o.id]; const f = (o.forms || [])[+value];
      if (!card || !f) return false;
      const m2 = f.match(/^a (\d+)\/(\d+)(?:[^]*?)with (.+)$/i) || f.match(/^a (\d+)\/(\d+)/i);
      const pp = +m2[1], tt = +m2[2];
      const kws = (m2[3] || '').split(/,\s*| and /).map((x) => x.trim()).filter(Boolean);
      card.anim = { replace: true, types: 'Creature', p: pp, t: tt };
      card.animT = false; // permanent : la forme reste tant que la carte est en jeu
      for (const k of kws) grantKw(card, k);
      L(s, ch.pid, `§0 devient une créature ${pp}/${tt}${kws.length ? ' avec ' + kws.join(', ') : ''}.`, [card.key]);
      return true;
    }
    if (o.op === 'gyFace') { // Deathmist Raptor : revenir face visible ou face cachée
      const card = s.cards[o.id];
      if (!card || zoneOf(s, card.id) !== 'graveyard') return false;
      St().moveCard(s, card.owner, card.id, { zone: 'battlefield', pid: card.owner }, true);
      if (value === 'down') { card.faceDown = true; L(s, card.owner, `§0 revient face cachée (créature 2/2 sans texte).`, [card.key]); }
      else L(s, card.owner, `§0 revient face visible.`, [card.key]);
      return true;
    }
    if (o.op === 'gemstoneExile') { // exil de la carte choisie
      const card = s.cards[value];
      if (!card) return false;
      St().moveCard(s, ch.pid, card.id, { zone: 'exile' }, true);
      L(s, ch.pid, `${pn(s, ch.pid)} exile §0 (Gemstone Caverns).`, [card.key]);
      return true;
    }
    if (o.op === 'moxDiscard') { // Mox Diamond : défausser un terrain pour rester en jeu
      const mox = s.cards[o.id];
      if (value === 'none') { if (mox) { St().moveCard(s, mox.owner, mox.id, { zone: 'graveyard' }, true); L(s, ch.pid, `§0 va au cimetière.`, [mox.key]); } return true; }
      const land = s.cards[value];
      if (!land || !mox) return false;
      St().moveCard(s, ch.pid, land.id, { zone: 'graveyard' }, true);
      L(s, ch.pid, `${pn(s, ch.pid)} défausse §1 et garde §0.`, [mox.key, land.key]);
      return true;
    }
    if (o.op === 'exileHandPick') { // « exile a nonartifact, nonland card from your hand »
      if (value === 'none') return true;
      const card = s.cards[value];
      if (!card) return false;
      St().moveCard(s, ch.pid, card.id, { zone: 'exile' }, true);
      L(s, ch.pid, `§0 est exilée de la main.`, [card.key]);
      return true;
    }
    if (o.op === 'payUnless') { // choix : payer le coût, ou laisser l'effet avoir lieu
      let paid = false;
      if (value === 'pay') {
        const plan = planPay(s, o.pid, o.cost, 0, 0);
        if (plan.ok) { const p2 = execPay(s, o.pid, plan); L(s, o.pid, `${pn(s, o.pid)} paie ${o.cost}${p2 && p2.length ? ' — engage : ' + p2.join(', ') : ''}.`, [ch.key]); paid = true; }
        else L(s, o.pid, `${pn(s, o.pid)} ne peut pas payer ${o.cost}.`, [], 'warn');
      }
      if (!paid) { const sub = o.sub || {}; applyEffects(s, sub, o.els || '', sub.srcId ? s.cards[sub.srcId] : null); }
      return true;
    }
    if (o.op === 'dredge') { // choix Dredge : meuler et reprendre la carte, ou piocher normalement
      const P2 = s.players[ch.pid]; if (P2) P2.dredgeAsk = false;
      if (value === 'none') { if (P2) P2.noDredgeOnce = true; St().draw(s, ch.pid, 1); return true; }
      const card = s.cards[value];
      const rm = card && info(s.db, card).rmods.find((m) => m.k === 'dredge');
      if (!card || !rm) return false;
      mill(s, ch.pid, rm.n);
      St().moveCard(s, card.owner, card.id, { zone: 'hand' }, true);
      L(s, ch.pid, `Dredge ${rm.n} : ${pn(s, ch.pid)} meule ${rm.n} carte(s) et renvoie §0 dans sa main.`, [card.key]);
      return true;
    }
    if (o.op === 'detach') { const card = s.cards[value]; if (card) ldetach(s, ch.pid, card); return true; }
    if (o.op === 'ctrRemove') { // « retire jusqu'à N marqueurs » : type choisi
      const card = s.cards[o.id]; const k = String(value);
      if (!card || !card.counters || !card.counters[k]) return false;
      const d = Math.min(o.n || 1, card.counters[k]);
      card.counters[k] -= d; if (!card.counters[k]) delete card.counters[k];
      L(s, ch.pid, `${d} marqueur(s) ${k} retiré(s) de §0.`, [card.key]);
      return true;
    }
    if (o.op === 'number') {
      if (!(ch.options || []).includes(String(value))) return false;
      L(s, ch.pid, `${pn(s, ch.pid)} choisit le nombre ${value} (§0).`, [ch.key]);
      applyEffects(s, o.sub, String(o.rest).replace(/the chosen number/gi, String(value)), o.srcId ? s.cards[o.srcId] : null);
      return true;
    }
    if (o.op === 'ctypeSpell' || o.op === 'colorSpell') {
      const v = String(value || '').trim(); if (!v) return false;
      if (o.op === 'colorSpell' && !'WUBRG'.includes(v)) return false;
      const T = o.op === 'ctypeSpell' ? v.charAt(0).toUpperCase() + v.slice(1) : v;
      L(s, ch.pid, `${pn(s, ch.pid)} choisit ${o.op === 'ctypeSpell' ? 'le type « ' + T + ' »' : 'la couleur ' + ({ W: 'blanc', U: 'bleu', B: 'noir', R: 'rouge', G: 'vert' })[v]} (§0).`, [ch.key]);
      const sub = Object.assign({}, o.sub, o.op === 'ctypeSpell' ? { chosenType: T } : { chosenColor: v });
      if (o.rest) applyEffects(s, sub, o.rest, o.srcId ? s.cards[o.srcId] : null);
      return true;
    }
    if (o.op === 'fgCost') {
      const me = s.cards[o.srcId]; const fe = me && fgEntry(s, o.it); if (!fe) return;
      const n = parseInt(value, 10) || 0; const P = s.players[ch.pid];
      if (!(n > 0) || !P || P.life < n) { L(s, ch.pid, `${pn(s, ch.pid)} ne paie pas de points de vie (§0).`, [ch.key]); return; }
      loseLife(s, ch.pid, n); paidLife(s, ch.pid, n); L(s, ch.pid, `${pn(s, ch.pid)} paie ${n} PV (§0).`, [ch.key], 'life');
      forgeRun(s, o.xLife ? Object.assign({}, o.it, { x: n }) : o.it, fe.sc, o.ref, { me, src: me, lki: o.lki || [], ti: o.ti || 0, cpaid: o.ref }); return;
    }
    if (o.op === 'fgRevUntap') { // « As ~ enters, you may reveal … If you don't, it enters tapped »
      if (!(ch.options || []).includes(String(value))) return false;
      const lc = s.cards[o.id]; const r = value !== '—' && s.cards[value] && s.players[ch.pid].zones.hand.includes(value) ? s.cards[value] : null;
      if (lc && r) { lc.tapped = false; L(s, ch.pid, `${pn(s, ch.pid)} révèle §1 : §0 arrive dégagé(e).`, [lc.key, r.key]); }
      else if (lc) L(s, ch.pid, `§0 arrive engagé(e).`, [lc.key]);
      return true;
    }
    if (o.op === 'copyEnter') {
      if (c) c.copyPending = false;
      if (!c || zoneOf(s, c.id) !== 'battlefield') return true;
      if (value === 'none') sba(s);
      if (value === 'none') { L(s, ch.pid, `§0 n'en copie aucune.`, [c.key]); return true; }
      const t = s.cards[value]; if (!t || zoneOf(s, t.id) !== 'battlefield') return false;
      c.copyOf = t.copyOf || t.key;
      if (o.addTypes) c.copyTypes = String(o.addTypes).split(' & ').join(' '); // « c'est aussi un artefact »
      if (/has defender/i.test(o.except || '')) c.permKw = Object.assign({}, c.permKw, { defender: true });
      if (/isn't legendary|not legendary/i.test(o.except || '')) c.nonLeg = true;
      if (/\bhas haste\b/i.test(o.except || '')) c.permKw = Object.assign({}, c.permKw, { haste: true });
      if (/until end of turn/i.test(o.except || '')) c.cloneEot = true;
      const isCre = isCreature(s.db, c);
      if (/additional \+1\/\+1 counter/i.test(o.except || '') && (isCre || !/if it's a creature/i.test(o.except))) c.counters['+1/+1'] = (c.counters['+1/+1'] || 0) + 1;
      if (isType(s.db, c, 'Planeswalker') && !c.counters['loyauté']) { c.counters['loyauté'] = num(info(s.db, c).loyalty) + (/additional loyalty/i.test(o.except || '') ? 1 : 0); c.pw = true; }
      L(s, ch.pid, `§0 arrive comme une copie de §1${c.nonLeg ? ' (non légendaire)' : ''}.`, [c.key, c.copyOf]);
      if (/tap the copied creature/i.test(o.extra || '')) {
        t.tapped = true;
        if (/doesn't untap .* for as long as you control/i.test(o.extra)) t.lockedBy = c.id;
        L(s, ch.pid, `§0 est engagé(e)${t.lockedBy ? ' et ne se dégagera pas tant que ' + pn(s, ch.pid) + ' contrôle la copie' : ''}.`, [t.key]);
      }
      fire(s, 'etb', { card: c });
      sba(s);
      return true;
    }
    if (o.op === 'castMode') { const it = s.stack.find((x) => x.sid === o.sid); if (!it) return true; const v = String(value); const k = (ch.options || []).indexOf(v); if (k < 0) return false;
      const cost = (o.costs || [])[k]; if (cost) { const plan = planPay(s, ch.pid, cost, 0, 0); if (!plan.ok) { warn(s, ch.pid, `Pas assez de mana pour ${cost}.`); return false; } const paid = execPay(s, ch.pid, plan); L(s, ch.pid, `${pn(s, ch.pid)} paie ${cost} pour les modes de §0${paid && paid.length ? ' — engage : ' + paid.join(', ') : ''}.`, [it.key]); }
      const ms = modeSpec(it.text); const idx = v.split(',').map(Number).filter((j) => ms && ms.bullets[j] != null);
      it.modeSel = idx; it.tText = idx.map((j) => ms.bullets[j]).join('\n'); it.nT = countTargets(it.tText); it.needT = it.nT > 0; delete it.modePend;
      L(s, ch.pid, `${pn(s, ch.pid)} choisit : « ${(ch.labels || [])[k] || v} » (§0).`, [it.key]); return true; }
    if (o.op === 'mode') {
      if (!(ch.options || []).includes(String(value))) return false;
      const idx = String(value).split(',').map(Number).filter((k) => o.bullets[k] != null);
      { const cost = (o.costs || [])[ch.options.indexOf(String(value))]; if (cost) { const plan = planPay(s, ch.pid, cost, 0, 0); if (!plan.ok) { warn(s, ch.pid, `Pas assez de mana pour ${cost}.`); return false; } const paid = execPay(s, ch.pid, plan); expend(s, ch.pid, plan.spent); L(s, ch.pid, `${pn(s, ch.pid)} paie ${cost} pour les modes${paid && paid.length ? ' — engage : ' + paid.join(', ') : ''}.`, [ch.key]); } }
      L(s, ch.pid, `${pn(s, ch.pid)} choisit : « ${(ch.labels || [])[ch.options.indexOf(String(value))] || idx.join(', ')} » (§0).`, [ch.key]);
      applyEffects(s, o.sub, idx.map((k) => o.bullets[k]).join('\n'), o.srcId ? s.cards[o.srcId] : null);
      return true;
    }
    if (o.op === 'ctrCostCast') { // coût supplémentaire : retirer N marqueurs d'une créature (Dawnhand)
      const cr = s.cards[value]; if (!cr) return false;
      let need = o.n; for (const k of Object.keys(cr.counters || {})) { while (need > 0 && (cr.counters[k] || 0) > 0) { cr.counters[k]--; need--; } }
      L(s, ch.pid, `§0 : ${o.n} marqueur(s) retiré(s) pour lancer un sort depuis l’exil.`, [cr.key]);
      return true;
    }
    if (o.op === 'fgCtrWhich') { // quel permanent, puis combien de marqueurs
      const c = s.cards[value]; if (!c) return false;
      const ks = Object.keys(c.counters || {}).filter((x) => (c.counters[x] || 0) > 0);
      if (!ks.length) return false;
      const k0 = ks[0];
      const opts = Array.from({ length: c.counters[k0] }, (_, i) => String(i + 1));
      addPick(s, ch.pid, `Combien de marqueurs ${k0} retirer de §0 ?`, opts,
        { op: 'fgCtrHowMany', card: c.id, k: k0, it: o.it, srcId: o.srcId, lki: o.lki, ti: o.ti, rest: o.rest }, ch.key, null);
      return true;
    }
    if (o.op === 'fgCtrHowMany') { // retirer N marqueurs, mémoriser, puis continuer (ou redemander)
      const c = s.cards[o.card]; const n = +value;
      if (!c || !(n > 0) || (c.counters[o.k] || 0) < n) return false;
      c.counters[o.k] -= n; if (!c.counters[o.k]) delete c.counters[o.k];
      const me = s.cards[o.srcId];
      if (me) me.fgSv = Object.assign({}, me.fgSv, { RememberedNumber: ((me.fgSv || {}).RememberedNumber || 0) + n });
      L(s, ch.pid, `${n} marqueur(s) ${o.k} retiré(s) de §0.`, [c.key]);
      const rest = bfCards(s).filter((x) => x.id !== c.id && Object.values(x.counters || {}).some((v) => v > 0));
      if (rest.length) { // encore des marqueurs : le joueur peut continuer ou s'arrêter
        addPick(s, ch.pid, `${St().cardName(s, me)} : retirer d'autres marqueurs ?`, ['0'].concat(rest.map((x) => x.id)),
          { op: 'fgCtrWhich', it: o.it, srcId: o.srcId, lki: o.lki, ti: o.ti, rest: o.rest }, ch.key, null,
          ['Terminer'].concat(rest.map((x) => St().cardName(s, x))));
        return true;
      }
      const fe = me && fgEntry(s, o.it); if (o.rest && fe) forgeRun(s, o.it, fe.sc, o.rest, { me, src: me, lki: o.lki || [], ti: o.ti || 0 });
      return true;
    }
    if (o.op === 'fgAttach') { // aura arrivée sur le champ de bataille : choix de ce qu'elle enchante
      const c = s.cards[o.card], h = s.cards[value];
      if (!c || !h || zoneOf(s, h.id) !== 'battlefield') return false;
      c.attachedTo = h.id;
      L(s, ch.pid, `§0 enchante §1.`, [c.key, h.key]);
      return true;
    }
    if (o.op === 'fgEarth') {
      const c = s.cards[value]; if (!c || !(ch.options || []).includes(String(value)) || zoneOf(s, c.id) !== 'battlefield') return false;
      c.anim = { types: 'Creature', p: 0, t: 0, eot: false }; c.earthRet = true; grantKw(c, 'haste'); addCtr(s, c, '+1/+1', o.n);
      L(s, ch.pid, `§0 devient une créature 0/0 avec la célérité et reçoit ${o.n} marqueur(s) +1/+1 (terrabattement).`, [c.key]);
      return true;
    }
    if (o.op === 'dread') { // ManifestDread : la carte choisie est manifestée, l'autre va au cimetière
      const me = s.cards[o.srcId]; if (!o.top.includes(value)) return false;
      manifest(s, ch.pid, value, me); if (o.mem && me) me.fgMem = (me.fgMem || []).concat(value);
      for (const id of o.top) if (id !== value && zoneOf(s, id) === 'library') { St().moveCard(s, ch.pid, id, { zone: 'graveyard' }, true); L(s, ch.pid, `§0 va au cimetière.`, [s.cards[id].key]); }
      fire(s, 'F:ManifestDread', { pid: ch.pid, card: s.cards[value], ids: o.top.filter((id) => id !== value) });
      const fe = me && fgEntry(s, o.it); if (o.rest && fe) forgeRun(s, o.it, fe.sc, o.rest, { me, src: me, lki: o.lki || [], ti: o.ti || 0 });
      return true;
    }
    if (o.op === 'fgChoice') { // GenericChoice : la sous-capacité choisie, puis la suite
      const me = s.cards[o.srcId]; const fe = me && fgEntry(s, o.it); if (!fe || !fe.sc.svar[value]) return false;
      L(s, ch.pid, `${pn(s, ch.pid)} choisit : « ${String((fgNode(fe.sc, value) || {}).SpellDescription || value).replace(/CARDNAME/g, '~')} » (§0).`, [ch.key]);
      const cx = { me, src: me, lki: o.lki || [], ti: o.ti || 0 }; forgeRun(s, o.it, fe.sc, value, cx);
      if (o.rest) forgeRun(s, o.it, fe.sc, o.rest, Object.assign(cx, { ok: false, opt: false }));
      return true;
    }
    if (o.op === 'fgExploit') { if (value === 'none') return true; const c = s.cards[value]; if (!c || zoneOf(s, value) !== 'battlefield' || c.ctrl !== ch.pid || fgStat(s, 'CantSacrifice', { card: c })) return false;
      St().moveCard(s, ch.pid, c.id, { zone: 'graveyard' }, true); L(s, ch.pid, `${pn(s, ch.pid)} sacrifie §0.`, [c.key]); fire(s, 'F:Sacrificed', { pid: ch.pid, card: c });
      if (o.src) fire(s, 'F:Exploited', { card: c, other: s.cards[o.src] || null, pid: ch.pid }); return true; }
    if (o.op === 'mentor') { const t = s.cards[value]; if (!t || zoneOf(s, t.id) !== 'battlefield') return false; addCtr(s, t, '+1/+1', 1); L(s, ch.pid, `Mentor : §0 reçoit un marqueur +1/+1.`, [t.key]); return true; }
    if (o.op === 'enlist') { if (value === 'none') return true; const t = s.cards[value], c = s.cards[o.id]; if (!t || !c || t.tapped || zoneOf(s, t.id) !== 'battlefield') return false; tapSet(s, t, true); L(s, ch.pid, `${pn(s, ch.pid)} enrôle §1.`, [c.key, t.key]);
      pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: ch.pid, text: `CARDNAME gets +X/+0 until end of turn, where X is ${St().cardName(s, t)}'s power.`, cond: 'enrôler', op: 'enlist', tid: t.id, needT: false, nT: 0 }); if (s.prio) startPrio(s, s.turn.pid); return true; }
    if (o.op === 'pair') { if (value === 'none') return true; const a = s.cards[o.id], b = s.cards[value]; if (!a || !b || zoneOf(s, a.id) !== 'battlefield' || zoneOf(s, b.id) !== 'battlefield' || a.pair || b.pair) return false; a.pair = b.id; b.pair = a.id; L(s, ch.pid, `§0 et §1 sont associé(e)s (engagement d'âme).`, [a.key, b.key]); return true; }
    if (o.op === 'mutate') { const c = s.cards[o.id], T = s.cards[o.tgt]; if (!c) return;
      if (!T || zoneOf(s, T.id) !== 'battlefield') { St().placeCard(s, c.id, ch.pid, 'battlefield'); L(s, ch.pid, `§0 arrive comme une créature.`, [c.key]); return; }
      const P = s.players[T.ctrl].zones.battlefield;
      if (value === 'under') { T.mutU = (T.mutU || []).concat(c.id); T.mutK = (T.mutK || []).concat(c.key); c.ctrl = T.ctrl; L(s, ch.pid, `§0 mute sous §1.`, [c.key, T.key]); fire(s, 'mutates', { card: T, pid: T.ctrl }); fire(s, 'F:Mutates', { card: T }); return; }
      for (const k of ['tapped', 'counters', 'damage', 'dt', 'sick', 'mods', 'atkTurn', 'x', 'y', 'ctrl', 'goads', 'phased', 'regen']) c[k] = T[k];
      c.mutU = [T.id].concat(T.mutU || []); c.mutK = [T.key].concat(T.mutK || []); T.mutU = null; T.mutK = null; P[P.indexOf(T.id)] = c.id; // même objet : rien ne quitte ni n'arrive sur le champ
      for (const o of bfCards(s)) if (o.attachedTo === T.id) o.attachedTo = c.id;
      if (s.combat && s.combat.attackers && s.combat.attackers[T.id] != null) { s.combat.attackers[c.id] = s.combat.attackers[T.id]; delete s.combat.attackers[T.id]; }
      L(s, ch.pid, `§0 mute sur §1.`, [c.key, T.key]); fire(s, 'mutates', { card: c, pid: c.ctrl }); fire(s, 'F:Mutates', { card: c }); return; }
    if (o.op === 'cipher') { const e = s.cards[o.id]; if (!e || zoneOf(s, e.id) !== 'exile') return true; if (value === 'none' || !s.cards[value]) { St().moveCard(s, ch.pid, e.id, { zone: 'graveyard' }, true); return true; } e.cipherOn = value; L(s, ch.pid, `🔐 §0 est encodé sur §1.`, [e.key, s.cards[value].key]); return true; }
    if (o.op === 'giftCastTo') { const it = s.stack.find((x) => x.sid === o.sid); if (!s.players[value]) return false; if (it) { it.giftTo = value; L(s, ch.pid, `🎁 ${pn(s, ch.pid)} promet « ${o.gift} » à ${pn(s, value)}.`, [it.key]); } return true; }
    if (o.op === 'giftTo') { const q = value; if (!s.players[q]) return false; giftRun(s, o, q); return true; }
    if (o.op === 'demoOpp') { const it = s.stack.find((x) => x.sid === o.sid); if (it && s.players[value]) copySpell(s, value, it, 1); return true; }
    if (o.op === 'fgVote') { const v = o.v; const val = v.opts.find((x) => String(x) === String(value)); if (val == null) return false;
      v.votes.push([ch.pid, val]); L(s, ch.pid, `🗳 ${pn(s, ch.pid)} vote pour « ${v.labels[v.opts.indexOf(val)]} ».`, [], 'sys'); v.i++; voteNext(s, v); return true; }
    if (o.op === 'cuStep') { const c = s.cards[o.id]; if (!c || !(ch.options || []).includes(String(value))) return false; const sp = o.sp;
      if (sp.unit === 'gy2') {
        if (o.gy === null) { const q = String(value); const ids = s.players[q].zones.graveyard.slice(); return addPick(s, ch.pid, `Entretien cumulatif : première carte du cimetière de ${pn(s, q)} à mettre au-dessous de sa bibliothèque`, ids, Object.assign({}, o, { gy: q, first: null }), c.key, 0, ids.map((x) => St().cardName(s, s.cards[x]))), true; }
        const pickB = (id) => { const x = s.cards[id]; if (!x) return; St().moveCard(s, ch.pid, id, { zone: 'library', pos: 'bottom' }, true); L(s, ch.pid, `§0 va au-dessous de la bibliothèque de son propriétaire.`, [x.key]); };
        if (o.first == null) { pickB(value); const ids = s.players[o.gy].zones.graveyard.slice(); return addPick(s, ch.pid, `Entretien cumulatif : deuxième carte du cimetière de ${pn(s, o.gy)}`, ids, Object.assign({}, o, { first: value }), c.key, 0, ids.map((x) => St().cardName(s, s.cards[x]))), true; }
        pickB(value); cuStep(s, ch.pid, c, sp, o.left - 1); return true; }
      cuUnit(s, ch.pid, c, sp, value); cuStep(s, ch.pid, c, sp, o.left - 1); return true; }
    if (o.op === 'dieMod') { const v = String(value); if (!(ch.options || []).includes(v)) return false; const rolls = o.rolls.slice(); const P = s.players[ch.pid];
      if (v !== 'none' && P) { const [j, d] = v.split(':').map(Number); P.dieModT = s.turn.n; loseLife(s, ch.pid, 1); paidLife(s, ch.pid, 1); rolls[j] += d; L(s, ch.pid, `🎲 ${pn(s, ch.pid)} paie 1 PV : le résultat devient ${rolls[j]}.`, [], 'roll'); }
      const th = o.then || {};
      if (th.fg) { const me = s.cards[th.srcId]; const fe = me && fgEntry(s, th.it); if (me && fe) rollFinFg(s, th.it, fe.sc, th.p, ch.pid, rolls, th.md || 0, me, { me, src: me, lki: th.lki || [], ti: th.ti || 0 }, true); return true; }
      const r = rolls[0]; fire(s, 'F:RolledDie', { pid: ch.pid, dmg: r }); fire(s, 'F:RolledDieOnce', { pid: ch.pid, dmg: r });
      const hd = P && P.rollHold; if (P) P.rollHold = null;
      if (hd && hd.then) { hd.then.it.lastRoll = r; applyEffects(s, hd.then.it, hd.then.text, s.cards[hd.then.srcId] || null); }
      return true; }
    if (o.op === 'chText') { const v = String(value || '').trim(); if (!/^[A-Z][A-Za-z-]+$/.test(v)) return false;
      for (const id of o.ids) { const x = s.cards[id]; if (!x || zoneOf(s, id) !== 'battlefield') continue; x.txtRep = (x.txtRep || []).filter((r) => r.from !== v).concat({ from: v, to: o.to }); L(s, ch.pid, `Le texte de §0 change : « ${v} » devient « ${o.to} ».`, [x.key]); }
      const me = s.cards[o.srcId]; const fe = me && fgEntry(s, o.it); if (fe && o.rest) forgeRun(s, o.it, fe.sc, o.rest, { me, src: me, lki: o.lki || [], ti: o.ti || 0 }); return true; }
    if (o.op === 'fgSrc') { const me = s.cards[o.srcId]; const fe = me && fgEntry(s, o.it); if (!me || !s.cards[value]) return false; me.chosenCards = [value];
      L(s, ch.pid, `${pn(s, ch.pid)} choisit la source §0.`, [s.cards[value].key]); if (fe && o.rest) forgeRun(s, o.it, fe.sc, o.rest, { me, src: me, lki: o.lki || [], ti: o.ti || 0 }); return true; }
    if (o.op === 'srcShield') { if (!s.cards[value]) return false; srcShield(s, o.pid, value, o.from, o.reflect); return true; }
    if (o.op === 'fgPick') { // ChooseColor / ChoosePlayer / ChooseNumber, puis suite de la chaîne Forge
      const me = s.cards[o.srcId]; const fe = me && fgEntry(s, o.it); if (value == null || value === '' || !me) return false;
      if (o.what === 'color') { me.chosenColor = value; L(s, ch.pid, `${pn(s, ch.pid)} choisit la couleur « ${value} » (§0).`, [ch.key]); }
      if (o.what === 'player') { if (!s.players[value]) return false; me.chosenPlayer = value; L(s, ch.pid, `${pn(s, ch.pid)} choisit ${pn(s, value)} (§0).`, [ch.key]); }
      if (o.what === 'prot') { const col = PRO_W[String(value).toLowerCase()]; for (const id of o.ids || []) if (s.cards[id] && zoneOf(s, id) === 'battlefield') giveProt(s.cards[id], [col], o.perm);
        L(s, ch.pid, `Protection contre « ${value} » (§0).`, [ch.key]); }
      if (o.what === 'name') { me.namedCard = value; L(s, ch.pid, `${pn(s, ch.pid)} nomme « ${value} » (§0).`, [ch.key]); }
      if (o.what === 'dir') { me.chosenDirection = value; L(s, ch.pid, `${pn(s, ch.pid)} choisit ${value === 'Left' ? 'la gauche' : 'la droite'} (§0).`, [ch.key]); }
      if (o.what === 'number') { me.chosenNumber = parseInt(value, 10) || 0; L(s, ch.pid, `${pn(s, ch.pid)} choisit le nombre ${me.chosenNumber} (§0).`, [ch.key]); }
      if (o.what === 'ring') { if (!s.cards[value] || zoneOf(s, value) !== 'battlefield') return false; ringBear(s, ch.pid, value); }
      if (o.what === 'door') { if (!doorOp(s, ch.pid, value)) return false; }
      if (o.what === 'readahead') { const k = parseInt(value, 10); if (!(k >= 1) || zoneOf(s, me.id) !== 'battlefield') return false; me.counters = me.counters || {}; me.counters.lore = (me.counters.lore || 0) + k - 1; addCtr(s, me, 'lore', 1); }
      if (o.what === 'pile') { const st = o.st; const ch1 = value === '1' ? st.p1 : st.p2, ch2 = value === '1' ? st.p2 : st.p1;
        L(s, ch.pid, `${pn(s, ch.pid)} choisit le tas ${value} (${ch1.length} carte(s)).`, ch1.map((x) => (s.cards[x] || {}).key).filter(Boolean));
        if (fe && st.chosen) { me.fgMem = ch1.slice(); forgeRun(s, o.it, fe.sc, st.chosen, { me, src: me, lki: o.lki || [], ti: o.ti || 0 }); }
        if (fe && st.unchosen) { me.fgMem = ch2.slice(); forgeRun(s, o.it, fe.sc, st.unchosen, { me, src: me, lki: o.lki || [], ti: o.ti || 0 }); }
        me.fgMem = []; }
      if (o.what === 'pilesep') { if (!s.players[value]) return false; o.st.sep = value; pilesNext(s, o.st); return true; }
      if (o.what === 'reatk') { const cb = s.combat; if (cb && cb.attackers[o.id]) { if (s.players[value]) { cb.attackers[o.id] = value; delete cb.pw[o.id]; } else if (s.cards[value]) { cb.attackers[o.id] = s.cards[value].ctrl; cb.pw[o.id] = value; } L(s, ch.pid, `§1 attaque maintenant ${s.players[value] ? pn(s, value) : St().cardName(s, s.cards[value])} (§0).`, [ch.key, s.cards[o.id].key]); } }
      if (o.what === 'blight') { const c = s.cards[value]; if (!c || zoneOf(s, value) !== 'battlefield' || c.ctrl !== ch.pid) return false; const got = addCtr(s, c, '-1/-1', o.n); L(s, ch.pid, `${pn(s, ch.pid)} : ${got} marqueur(s) -1/-1 sur §1 (§0).`, [ch.key, c.key]); }
      if (o.what === 'aorc') { const c = s.cards[o.id]; const k = String(value).slice(1); if (!c || !k) return false;
        if (value[0] === '+') { const got = addCtr(s, c, k, o.n); L(s, ch.pid, `§0 : ${got} marqueur(s) ${k} ajouté(s) sur §1.`, [ch.key, c.key]); }
        else if (!ctrLocked(s, c, k)) { const m = Math.min(o.n, (c.counters || {})[k] || 0); if (m) { c.counters[k] -= m; if (!c.counters[k]) delete c.counters[k]; fire(s, 'F:CounterRemoved', { card: c, ctr: k, dmg: m }); L(s, ch.pid, `§0 : ${m} marqueur(s) ${k} retiré(s) de §1.`, [ch.key, c.key]); } } }
      if (o.rest && fe) forgeRun(s, o.it, fe.sc, o.rest, { me, src: me, lki: o.lki || [], ti: o.ti || 0 });
      return true;
    }
    if (o.op === 'fgType') {
      const v = String(value || '').trim(); const me = s.cards[o.srcId]; const fe = me && fgEntry(s, o.it); if (!v || !fe) return false;
      me.chosenType = v.charAt(0).toUpperCase() + v.slice(1);
      L(s, ch.pid, `${pn(s, ch.pid)} choisit le type « ${me.chosenType} » (§0).`, [ch.key]);
      if (o.rest) forgeRun(s, o.it, fe.sc, o.rest, { me, src: me, lki: o.lki || [], ti: o.ti || 0 });
      return true;
    }
    if (o.op === 'fgMode') { // Charm Forge : chaque mode choisi, dans l'ordre ; les cibles des autres modes sont sautées
      if (!(ch.options || []).includes(String(value))) return false;
      const me = s.cards[o.srcId]; const fe = me && fgEntry(s, o.it); if (!fe) return false;
      const pick = String(value).split(',').map(Number);
      L(s, ch.pid, `${pn(s, ch.pid)} choisit : « ${(ch.labels || [])[ch.options.indexOf(String(value))] || value} » (§0).`, [ch.key]);
      let ti = o.ti || 0;
      o.ch.forEach((ref, k) => {
        if (pick.includes(k)) { const cx = { me, src: me, lki: o.lki || [], ti }; forgeRun(s, o.it, fe.sc, ref, cx); ti = cx.ti; return; }
        for (let p = fgNode(fe.sc, ref), n = 0; p && n < 13; p = p.SubAbility ? fgNode(fe.sc, p.SubAbility) : null, n++) if (p.ValidTgts && !(p.Origin === 'Graveyard')) ti += p.TargetMax ? 1 : 1;
      });
      if (o.rest) forgeRun(s, o.it, fe.sc, o.rest, { me, src: me, lki: o.lki || [], ti });
      return true;
    }
    if (o.op === 'venture') {
      if (!(ch.options || []).includes(String(value))) return false;
      if (o.kind === 'dungeon') enterRoom(s, ch.pid, String(value), 0);
      else enterRoom(s, ch.pid, s.players[ch.pid].dungeon.key, +value);
      return true;
    }
    // La saisie libre (type de créature, nom de carte) est nettoyée et capitalisée ; une valeur qui
    // correspond exactement à une option est laissée telle quelle (sinon « c2 » deviendrait « C »).
    if (!(ch.options || []).includes(value)) {
      value = String(value || '').trim().replace(/[^A-Za-zÀ-ÿ' -]/g, '').slice(0, 30);
      if (!value) return false;
      value = value.charAt(0).toUpperCase() + value.slice(1);
    }
    if (o.op === 'ctype' && c) { c.chosenType = value; L(s, ch.pid, `${pn(s, ch.pid)} choisit le type de créature « ${value} » pour §0.`, [c.key]); }
    if (o.op === 'fgDisc') { const dc = s.cards[value]; if (dc && zoneOf(s, value) === 'hand') { St().moveCard(s, o.q, value, { zone: 'graveyard' }, true); L(s, o.q, `${pn(s, o.q)} défausse §0.`, [dc.key]); fire(s, 'oppdiscard', { pid: o.q, card: dc }); } }
    if (o.op === 'dreadPick') { // Manifest dread : la carte choisie reste face cachée, l'autre au cimetière
      const keep = value ? String(value) : null;
      const src2 = o.srcId ? s.cards[o.srcId] : null;
      if (keep && s.cards[keep] && (ch.options || []).includes(keep)) { manifest(s, ch.pid, keep, src2);
        for (const other of ch.options || []) if (other !== keep && s.cards[other]) St().moveCard(s, ch.pid, other, { zone: 'graveyard' }, true); }
    }
    if (o.op === 'sacLandCast') { // terrain sacrifié comme coût supplémentaire
      const ld = s.cards[value] || s.cards[String(value || '')];
      if (ld && /\bLand\b/i.test(info(s.db, ld).type || '')) {
        St().moveCard(s, ld.owner, ld.id, { zone: 'graveyard' }, true);
        L(s, ch.pid, `${pn(s, ch.pid)} sacrifie §0 (coût supplémentaire).`, [ld.key]);
        sba(s);
      }
    }
    if (o.op === 'manaAny') { // couleur choisie : un mana de cette couleur dans la réserve
      const col = String(value || '').toUpperCase().charAt(0);
      const pp = s.players[ch.pid];
      if (pp && 'WUBRG'.includes(col)) {
        pp.pool = Object.assign({}, pp.pool || {});
        pp.pool[col] = (pp.pool[col] || 0) + 1;
        L(s, ch.pid, `${pn(s, ch.pid)} ajoute un mana {${col}} à sa réserve.`);
      }
    }
    if (o.op === 'station') { // la créature choisie est engagée pour la station
      const st0 = s.cards[o.id]; const cr = value ? s.cards[value] : null;
      if (st0 && cr && (ch.options || []).includes(String(value))) {
        tapSet(s, cr, true); const n = Math.max(0, pt(s, cr).p);
        if (n) addCtr(s, st0, 'charge', n);
        L(s, ch.pid, `${pn(s, ch.pid)} engage §1 pour la station de §0 : ${n} marqueur(s) charge (total ${st0.counters.charge || 0}).`, [st0.key, cr.key]);
        if (s.prio) startPrio(s, ch.pid);
      }
    }
    if (o.op === 'copyTrig') { // Strionic Resonator : copie d'une capacité déclenchée
      const src0 = (s.stack || []).find((x) => String(x.sid) === String(value));
      if (src0) { const cp = Object.assign({}, src0, { sidTrg: true }); pushItem(s, cp);
        L(s, ch.pid, `§0 copie la capacité déclenchée${src0.key ? ' de §1' : ''}.`, src0.key ? [ch.key, src0.key] : [ch.key]); }
    }
    if (o.op === 'ninja') { const a = s.cards[value], nj = s.cards[o.id]; // coût : l'attaquant non bloqué retourne en main ; l'effet va sur la pile
      if (a && nj && s.combat && s.combat.attackers[value] != null) { const def = s.combat.attackers[value]; delete s.combat.attackers[value]; St().moveCard(s, ch.pid, value, { zone: 'hand' }, true);
        L(s, ch.pid, `${pn(s, ch.pid)} active le ninjutsu de §0 en renvoyant §1 dans sa main.`, [nj.key, a.key], 'cast');
        pushItem(s, { kind: 'ability', srcId: nj.id, key: nj.key, ctrl: ch.pid, text: 'Ninjutsu : mettre cette carte sur le champ de bataille, engagée et attaquante', op: 'ninja', cid: nj.id, def, needT: false, nT: 0 }); if (s.prio) startPrio(s, ch.pid); } }
    if (o.op === 'cmode' && c) { c.chosenMode = value; L(s, ch.pid, `${pn(s, ch.pid)} choisit « ${value} » pour §0.`, [c.key]); }
    if (o.op === 'color' && c) { c.chosenColor = value; L(s, ch.pid, `${pn(s, ch.pid)} choisit la couleur « ${value} » pour §0.`, [c.key]); }
    return true;
  }
  function answerAsk(s, ch, yes) {
    if (ch.op && ch.op.op === 'makeNamed') { // Kiora : jeton nommé
      if (yes) { makeTokens(s, ch.pid, s.db[ch.op.key], 1); L(s, ch.pid, `Jeton créé : ${s.db[ch.op.key].name}.`); }
      return true;
    }
    // Ripples of Undeath : payer {1} et 3 vies, puis choisir une carte meulée
    if (ch.op && ch.op.op === 'ripples') {
      if (!yes) { L(s, ch.pid, `Ripples of Undeath : pas de paiement, rien n'est pris.`); return true; }
      const cost = ch.op.cost || 0, life = ch.op.life || 0;
      // Paiement du générique : on engage autant de terrains dégagés que nécessaire
      const lands = bfCards(s).filter((cc) => cc.ctrl === ch.pid && !cc.tapped && isType(s.db, cc, 'Land'));
      if (lands.length < cost) { warn(s, ch.pid, `Pas assez de terrains dégagés pour payer {${cost}}.`); return true; }
      for (let i = 0; i < cost; i++) tapSet(s, lands[i], true, {});
      if (life) loseLife(s, ch.pid, life);
      s.pendingRipples = ch.pid;
      L(s, ch.pid, `{${cost}} et ${life} points de vie payés (Ripples of Undeath).`);
      return true;
    }
    const o = ch.op || {}; const c = s.cards[o.id];
    if (o.op === 'blightAsk') { // blight facultatif accepté : on choisit la créature à affaiblir
      if (!yes) { L(s, ch.pid, `${pn(s, ch.pid)} renonce au blight.`, [], 'sys'); return true; }
      const cre = bfCards(s).filter((q) => q.ctrl === ch.pid && isCreature(s.db, q));
      if (!cre.length) { L(s, ch.pid, `${pn(s, ch.pid)} n'a aucune créature : pas de blight.`, [], 'sys'); return true; }
      addPick(s, ch.pid, `Blight ${o.n} : sur quelle créature ?`, cre.map((q) => q.id), { op: 'blightPick', n: o.n, tok: o.tok }, ch.key, 0, cre.map((q) => St().cardName(s, q)));
      return true;
    }
    if (o.op === 'tergrid') { if (!c) return false; if (yes) { St().moveCard(s, ch.pid, c.id, { zone: 'battlefield' }, true); L(s, ch.pid, `${pn(s, ch.pid)} met §0 sur le champ de bataille (Tergrid).`, [c.key]); } return true; }
    if (o.op === 'gemstone') { // Gemstone Caverns : départ en jeu + marqueur chance, puis exiler une carte
      const c = s.cards[o.id];
      if (!c) return false;
      if (!yes) { L(s, ch.pid, `§0 reste dans la main.`, [c.key]); return true; }
      St().moveCard(s, ch.pid, c.id, { zone: 'battlefield', pid: ch.pid }, true);
      c.counters = Object.assign({}, c.counters || {}, { luck: 1 });
      L(s, ch.pid, `§0 commence la partie en jeu, avec un marqueur « chance ».`, [c.key]);
      const main = s.players[ch.pid].zones.hand.filter((id) => s.cards[id]);
      if (!main.length) { L(s, ch.pid, `Aucune carte à exiler : rien n'est exilé.`, []); return true; }
      addPick(s, ch.pid, `Exile une carte de ta main (Gemstone Caverns).`, main, { op: 'gemstoneExile' }, c.key, 0, main.map((id) => St().cardName(s, s.cards[id])));
      return true;
    }

    if (o.op === 'cipherCast') { if (!yes || !c) return; const tx = info(s.db, c).text.split('\n').filter((l) => !/^Cipher\b/.test(l)).join('\n'); const nT = countTargets(tx);
      pushItem(s, { kind: 'spell', copy: true, cardId: null, key: c.key, ctrl: ch.pid, text: tx, x: 0, nT, needT: nT > 0, from: 'cipher' }); L(s, ch.pid, `🔐 Chiffrement : ${pn(s, ch.pid)} lance une copie de §0.`, [c.key]); fire(s, 'cast', { pid: ch.pid, item: s.stack[s.stack.length - 1], type: info(s.db, c).type }); if (s.prio) startPrio(s, ch.pid); return; }
    if (o.op === 'exert') { if (!yes || !c || zoneOf(s, c.id) !== 'battlefield') return; c.exertT = s.turn.n; c.skipUntap = (c.skipUntap || 0) + 1; L(s, ch.pid, `${pn(s, ch.pid)} épuise §0.`, [c.key]);
      const txt = o.then.replace(/^(?:it|CARDNAME) /i, 'CARDNAME '); const nT = countTargets(txt);
      pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: c.ctrl, text: txt, cond: 'épuisement', needT: nT > 0, nT, targets: [] }); fire(s, 'F:Exerted', { card: c }); return; }
    if (o.op === 'cmdZone') {
      if (!c || zoneOf(s, c.id) !== o.from) return;
      if (yes) { St().placeCard(s, c.id, c.owner, 'command'); L(s, c.owner, `§0 retourne dans la zone de commandement.`, [c.key]); }
      else L(s, c.owner, `${pn(s, c.owner)} laisse §0 ${o.from === 'exile' ? 'en exil' : 'au cimetière'}.`, [c.key]);
      return;
    }
    if (o.op === 'payOrDo') {
      const src = o.srcId ? s.cards[o.srcId] : null;
      if (yes) {
        const plan = planPay(s, o.payer, o.cost, 0, 0);
        if (plan.ok) { const paid = execPay(s, o.payer, plan); L(s, o.payer, `${pn(s, o.payer)} paie ${o.cost}${paid.length ? ' (engage : ' + paid.join(', ') + ')' : ''} : l'effet de §0 n'a pas lieu.`, [ch.key]); return; }
        L(s, o.payer, `${pn(s, o.payer)} ne peut finalement pas payer ${o.cost}.`, [], 'sys');
      } else L(s, o.payer, `${pn(s, o.payer)} ne paie pas ${o.cost}.`, []);
      applyEffects(s, o.sub, o.eff, src);
      return;
    }
    if (o.op === 'braidsSac') { // Braids : sacrifier un permanent de même type, sinon 2 PV + pioche pour le contrôleur
      const P = s.players[o.pid];
      if (yes && P) { addChoice(s, o.pid, 'sacrifice', 1, null, 'un permanent partageant un type avec ' + St().cardName(s, ch.key)); return; }
      if (P) { loseLife(s, o.pid, o.n); L(s, o.pid, `${pn(s, o.pid)} ne sacrifie rien : ${o.n} PV perdus.`, [], 'life'); }
      if (o.ctrl) { St().draw(s, o.ctrl, 1); L(s, o.ctrl, `${pn(s, o.ctrl)} pioche une carte.`, [], 'draw'); }
      return;
    }
    if (o.op === 'discardOr') { // « à moins de défausser une carte » (Cour de l'ambition)
      const P = s.players[o.pid];
      if (yes && P && P.zones.hand.length) { const nc = o.nc || 1; addChoice(s, o.pid, 'discard', nc, null, `à la place de ${o.n} point(s) de vie`); L(s, o.pid, `${pn(s, o.pid)} défausse ${nc} carte(s) au lieu de perdre ${o.n} PV.`, [], 'sys'); return; }
      if (P) { loseLife(s, o.pid, o.n); L(s, o.pid, `${pn(s, o.pid)} perd ${o.n} PV.`, [], 'life'); }
      return;
    }
    if (o.op === 'turnUp') { const card = s.cards[o.id]; if (!yes || !card || !card.faceDown) return; card.faceDown = false; fire(s, 'permFaceUp', { card, pid: ch.pid }); card.manifested = false; card.cloaked = false; L(s, ch.pid, `§0 est retournée face visible.`, [card.key]); MT.Rules.onFaceUp(s, card, card.ctrl); return; }
    if (o.op === 'ward') {
      const k = s.stack.findIndex((x) => x.sid === o.sid); if (k < 0) return;
      const x = s.stack[k];
      if (yes) {
        if (o.disc) { if (!s.players[ch.pid].zones.hand.length) { L(s, ch.pid, `${pn(s, ch.pid)} n'a aucune carte à défausser (ward).`, [], 'sys'); } else { addChoice(s, ch.pid, 'discard', o.disc, null, 'pour la protection (ward) de ' + St().cardName(s, ch.key)); return; } }
        if (o.sac) { const cands = bfCards(s).filter((q) => q.ctrl === ch.pid && isType(s.db, q, o.sac)); if (cands.length) { addChoice(s, ch.pid, 'sacrifice', 1, o.sac, 'pour la protection (ward) de ' + St().cardName(s, ch.key)); return; } L(s, ch.pid, `${pn(s, ch.pid)} n'a rien à sacrifier (ward).`, [], 'sys'); }
        if (o.life) { loseLife(s, ch.pid, o.life); paidLife(s, ch.pid, o.life); L(s, ch.pid, `${pn(s, ch.pid)} paie ${o.life} PV (protection de §0).`, [ch.key], 'life'); return; }
        if (o.blight) { // Ward—Blight N : N marqueurs -1/-1 sur une créature du joueur qui cible
          const cre = bfCards(s).filter((q) => q.ctrl === ch.pid && isCreature(s.db, q));
          if (cre.length) { addPick(s, ch.pid, `Blight ${o.blight} : mets ${o.blight} marqueur(s) -1/-1 sur une de tes créatures (protection de ${St().cardName(s, ch.key)}).`, cre.map((q) => q.id), { op: 'wardBlight', n: o.blight }, ch.key, 0, cre.map((q) => St().cardName(s, q))); return; }
          L(s, ch.pid, `${pn(s, ch.pid)} n'a aucune créature pour payer le blight (ward).`, [], 'sys');
        }
        if (o.cost) {
          const plan = planPay(s, ch.pid, o.cost, 0, 0);
          if (plan.ok) { const paid = execPay(s, ch.pid, plan); L(s, ch.pid, `${pn(s, ch.pid)} paie ${o.cost} pour la protection de §0${paid && paid.length ? ' — engage : ' + paid.join(', ') : ''}.`, [ch.key]); return; }
          L(s, ch.pid, `${pn(s, ch.pid)} ne peut pas payer ${o.cost}.`, [], 'sys');
        }
      }
      s.stack.splice(k, 1);
      if (x.kind === 'spell') St().placeCard(s, x.cardId, s.cards[x.cardId].owner, 'graveyard');
      L(s, ch.pid, `§0 est contrecarré(e) par la protection (ward) de §1.`, [x.key, ch.key]);
      if (s.cards[o.id]) fire(s, 'F:Countered', { card: s.cards[x.cardId || x.srcId], pid: s.cards[o.id].ctrl, spell: x.kind === 'spell' });
      return;
    }
    if (o.op === 'tokChoice') {
      const k = yes ? o.a : o.b;
      makeTokens(s, ch.pid, Object.assign({ key: 'tok:named:' + k, power: null, toughness: null, img: null }, NAMED_TOKENS[k]), 1);
      return;
    }
    if (o.op === 'fgPeekRev') { // PeekAndReveal facultatif, puis suite de la chaîne
      const me = s.cards[o.srcId];
      if (yes) { L(s, ch.pid, `👁 ${pn(s, ch.pid)} révèle ${o.rv.map((_, j) => '§' + j).join(', ')}.`, o.rv.map((id) => s.cards[id].key)); if (o.mem && me) me.fgMem = (me.fgMem || []).concat(o.rv); }
      const fe = me && fgEntry(s, o.it); if (o.rest && fe) forgeRun(s, o.it, fe.sc, o.rest, { me, src: me, lki: o.lki || [], ti: o.ti || 0 });
      return;
    }
    if (o.op === 'exploreGy') { const c = s.cards[o.id]; if (!c || zoneOf(s, c.id) !== 'library') { if (o.again > 0) explore(s, ch.pid, s.cards[o.cid], o.again - 1); return; } if (yes) { St().moveCard(s, ch.pid, c.id, { zone: 'graveyard' }, true); L(s, ch.pid, `§0 va au cimetière.`, [c.key]); } else L(s, ch.pid, `§0 reste sur le dessus de la bibliothèque.`, [c.key]); if (o.again > 0) explore(s, ch.pid, s.cards[o.cid], o.again - 1); return; }
    if (o.op === 'fgTapUntap') { const c = s.cards[o.id]; if (!c || zoneOf(s, c.id) !== 'battlefield') return; c.tapped = !!yes; L(s, ch.pid, `${pn(s, ch.pid)} ${yes ? 'engage' : 'dégage'} §0.`, [c.key], 'tap'); return; }
    if (o.op === 'revealCast') {
      const c = s.cards[o.id]; if (!c || zoneOf(s, c.id) !== 'exile') return;
      if (yes) { if (o.mode === 'suspend') c.suspHaste = true; cast(s, ch.pid, c.id, { free: true, force: true, byEffect: true }); return; }
      if (o.mode === 'suspend' || o.mode === 'rebound') { L(s, ch.pid, `§0 reste en exil.`, [c.key]); return; }
      St().moveCard(s, ch.pid, c.id, o.mode === 'cascade' ? { zone: 'library', pos: 'bottom' } : { zone: 'hand' }, true);
      L(s, ch.pid, o.mode === 'cascade' ? `§0 va sous la bibliothèque.` : `§0 va dans la main de ${pn(s, ch.pid)}.`, [c.key]);
      return;
    }
    if (o.op === 'fabricate') {
      const c = s.cards[o.id]; if (!c) return;
      if (yes && zoneOf(s, c.id) === 'battlefield') { const n = addCtr(s, c, '+1/+1', o.n); L(s, ch.pid, `§0 reçoit ${n} marqueur(s) +1/+1 (fabrication).`, [c.key]); }
      else { makeTokens(s, ch.pid, tokenData(o.n, 1, 1, 'colorless Servo artifact'), o.n); L(s, ch.pid, `Fabrication : ${o.n} Servo(s) 1/1 pour §0.`, [c.key]); }
      return;
    }
    if (o.op === 'riot') {
      const c = s.cards[o.id]; if (!c) return;
      if (yes) { const n = addCtr(s, c, '+1/+1', 1); L(s, ch.pid, `§0 arrive avec ${n} marqueur(s) +1/+1 (émeute).`, [c.key]); }
      else { c.permKw = Object.assign({}, c.permKw, { haste: true }); L(s, ch.pid, `§0 a la célérité (émeute).`, [c.key]); }
      return;
    }
    if (o.op === 'throwEq') { // Captain America : équipement détaché comme coût, puis l'aptitude repart avec X
      const e = s.cards[value]; if (!e) return false;
      e.attachedTo = null;
      L(s, ch.pid, `§0 est détaché (coût de l’aptitude).`, [e.key]);
      return action(s, ch.pid, { type: 'activate', id: o.id, idx: o.idx, x: (s.db[e.key] || {}).cmc || 0, force: true });
    }
    if (o.op === 'rippleCast') { // Ripple : lancer sans payer la carte révélée, sinon fond de bibliothèque
      const c = s.cards[o.id];
      if (c && yes && zoneOf(s, c.id) === 'library') { action(s, ch.pid, { type: 'cast', id: c.id, free: true }); return; }
      if (c) { St().moveCard(s, ch.pid, c.id, { zone: 'library' }, true); const lib = s.players[ch.pid].zones.library; const k2 = lib.indexOf(c.id); if (k2 >= 0) { lib.splice(k2, 1); lib.push(c.id); } }
      return;
    }
    if (o.op === 'demo') { const it = s.stack.find((x) => x.sid === o.sid); if (!yes || !it) return; copySpell(s, ch.pid, it, 1); const opps = living(s).filter((q) => q !== ch.pid);
      if (opps.length === 1) copySpell(s, opps[0], it, 1); else if (opps.length) addPick(s, ch.pid, 'Démonstration : quel adversaire copie aussi le sort ?', opps, { op: 'demoOpp', sid: o.sid }, ch.key, 0, opps.map((q) => pn(s, q))); return; }
    if (o.op === 'paradigm') { const c = s.cards[o.id]; if (!yes || !c || zoneOf(s, c.id) !== 'exile') return; const tx = info(s.db, c).text.split('\n').filter((l) => !/^Paradigm\b/.test(l)).join('\n'); const nT = countTargets(tx);
      pushItem(s, { kind: 'spell', copy: true, cardId: null, key: c.key, ctrl: ch.pid, text: tx, x: 0, nT, needT: nT > 0, from: 'paradigm' }); L(s, ch.pid, `${pn(s, ch.pid)} lance une copie de §0 (paradigme).`, [c.key]); return; }
    if (o.op === 'giftCast') { const it = s.stack.find((x) => x.sid === o.sid); if (!it || !yes) return; const opps = living(s).filter((q) => q !== it.ctrl);
      if (opps.length <= 1) { it.giftTo = opps[0] || null; if (it.giftTo) L(s, ch.pid, `🎁 ${pn(s, ch.pid)} promet « ${o.gift} » à ${pn(s, it.giftTo)}.`, [it.key]); return; }
      addPick(s, ch.pid, 'Cadeau : à quel adversaire ?', opps, { op: 'giftCastTo', sid: o.sid, gift: o.gift }, ch.key, 0, opps.map((q) => pn(s, q))); return; }
    if (o.op === 'gift') { if (!yes) return giftRun(s, o, null); const opps = living(s).filter((q) => q !== o.it.ctrl); if (opps.length <= 1) return giftRun(s, o, opps[0] || null);
      addPick(s, ch.pid, 'Cadeau : à quel adversaire ?', opps, Object.assign({}, o, { op: 'giftTo' }), ch.key, 0, opps.map((q) => pn(s, q))); return; }
    if (o.op === 'cumUpkeep') {
      const c = s.cards[o.id]; if (!c || zoneOf(s, c.id) !== 'battlefield') return;
      if (yes && o.sp) { const sp = o.sp, n = o.n || 1, why = `entretien cumulatif de ${St().cardName(s, c)}`;
        if (!cuCan(s, ch.pid, c, sp, n)) { L(s, ch.pid, `Impossible de payer l'${why} en entier.`, [c.key], 'warn'); }
        else {
          if (sp.mana) { const plan = planPay(s, ch.pid, sp.mana.repeat(n), 0, 0); const paid = execPay(s, ch.pid, plan); L(s, ch.pid, `${pn(s, ch.pid)} paie ${sp.mana.repeat(n)} (${why})${paid && paid.length ? ' — engage : ' + paid.join(', ') : ''}.`, [c.key]); }
          if (sp.life) { loseLife(s, ch.pid, sp.life * n); paidLife(s, ch.pid, sp.life * n); L(s, ch.pid, `${pn(s, ch.pid)} paie ${sp.life * n} PV (${why}).`, [c.key], 'life'); }
          if (sp.sac) addChoice(s, ch.pid, 'sacrifice', n, sp.sac, why);
          if (sp.disc !== undefined) addChoice(s, ch.pid, 'discard', n, sp.disc, why);
          if (sp.add) { for (let k = 0; k < n; k++) addMana(s, ch.pid, (sp.add.match(/\{([^}]+)\}/g) || []).map((x) => x.slice(1, -1)), null); L(s, ch.pid, `${pn(s, ch.pid)} ajoute ${sp.add.repeat(n)} (${why}).`, [c.key]); }
          if (sp.unit) cuStep(s, ch.pid, c, sp, n);
          return; } }
      if (yes && o.cost && !o.sp) {
        const plan = planPay(s, ch.pid, o.cost, 0, 0);
        if (plan.ok) { const paid = execPay(s, ch.pid, plan); L(s, ch.pid, `${pn(s, ch.pid)} paie ${o.lab || 'l’entretien cumulatif'} de §0 (${o.cost})${paid && paid.length ? ' — engage : ' + paid.join(', ') : ''}.`, [c.key]); return; }
        L(s, ch.pid, `Pas assez de mana pour l'entretien cumulatif de §0 (${o.cost}).`, [c.key], 'warn');
      }
      St().moveCard(s, ch.pid, c.id, { zone: 'graveyard' }, true);
      L(s, ch.pid, `${pn(s, ch.pid)} sacrifie §0 (entretien cumulatif non payé).`, [c.key]);
      return;
    }
    if (o.op === 'braidsMe') {
      if (!yes) { L(s, ch.pid, `${pn(s, ch.pid)} ne sacrifie rien (§0).`, [ch.key]); return; }
      addChoice(s, ch.pid, 'sacrifice', 1, 'artifact or creature or enchantment or land or planeswalker', `effet de ${St().cardName(s, { key: o.b.key })}`, { op: 'braids', b: o.b });
      return;
    }
    if (o.op === 'braidsOpp') {
      if (yes) addChoice(s, ch.pid, 'sacrifice', 1, o.b.f, `effet de ${St().cardName(s, { key: o.b.key })}`, { op: 'braids', b: Object.assign({}, o.b, { step: 'oppDone' }) });
      else braidsNext(s, Object.assign({}, o.b, { step: 'no' }), null);
      return;
    }
    if (o.op === 'mayPay') {
      let paid = false;
      if (yes) {
        if (o.life) { if (s.players[ch.pid].life >= o.life) { loseLife(s, ch.pid, o.life); paid = true; } }
        else { const plan = planPay(s, ch.pid, o.cost, 0, 0); if (plan.ok) { execPay(s, ch.pid, plan); paid = true; } }
      }
      L(s, ch.pid, `${pn(s, ch.pid)} ${paid ? 'paie' : 'ne paie pas'} ${o.life ? o.life + ' PV' : o.cost}.`, [], o.life ? 'life' : undefined);
      if (paid) onceDone(s, o.it);
      const tx = paid ? o.yes : o.no; if (tx) applyEffects(s, o.it, tx, (o.srcId && s.cards[o.srcId]) || null);
      return;
    }
    if (o.op === 'fgUnlessSac') { // Torment of Hailfire : sacrifice pour empêcher l'effet
      const me0 = s.cards[o.srcId];
      if (value && value !== '__none' && s.cards[value]) {
        const cc = s.cards[value];
        if (zoneOf(s, cc.id) === 'battlefield') { St().moveCard(s, cc.owner, cc.id, { zone: 'graveyard' }, true); fire(s, 'F:Sacrificed', { pid: ch.pid, card: cc }); }
        L(s, ch.pid, `${pn(s, ch.pid)} sacrifie §0 : l'effet est empêché.`, [cc.key]);
        return true;
      }
      // pas de sacrifice : l'effet du nœud s'applique
      const fe2 = me0 && fgEntry(s, o.it);
      if (fe2) forgeRun(s, o.it, fe2.sc, o.ref, { me: me0, src: me0, lki: o.lki || [], ti: o.ti || 0, opt: false, unl: o.ref, ctrl: ch.pid });
      L(s, ch.pid, `${pn(s, ch.pid)} ne sacrifie rien : l'effet s'applique.`);
      return true;
    }
    if (o.op === 'fgUnless') {
      const me = s.cards[o.srcId]; const fe = me && fgEntry(s, o.it); if (!fe) return;
      let paid = false;
      if (yes) {
        if (o.life) { if (s.players[o.payer].life >= o.life) { loseLife(s, o.payer, o.life); paid = true; } }
        else if (o.disc) { if (s.players[o.payer].zones.hand.length >= o.disc) { addChoice(s, o.payer, 'discard', o.disc, null, `pour empêcher l’effet de ${St().cardName(s, me)}`); paid = true; } }
        else { const plan = planPay(s, o.payer, o.cost, 0, 0); if (plan.ok) { execPay(s, o.payer, plan); paid = true; } }
      }
      L(s, o.payer, `${pn(s, o.payer)} ${paid ? 'paie' : 'ne paie pas'} ${o.life ? o.life + ' PV' : o.disc ? 'la défausse de ' + o.disc + ' carte(s)' : o.cost}${paid ? ' : l’effet de §0 n’a pas lieu' : ''}.`, [ch.key], o.life ? 'life' : undefined);
      if (!paid) { forgeRun(s, o.it, fe.sc, o.ref, { me, src: me, lki: o.lki || [], ti: o.ti || 0, unl: o.ref, ok: true }); return; }
      const nx = (fgNode(fe.sc, o.ref) || {}).SubAbility; if (nx) forgeRun(s, o.it, fe.sc, nx, { me, src: me, lki: o.lki || [], ti: (o.ti || 0) + o.nT });
      return;
    }
    if (o.op === 'fgCost') {
      const me = s.cards[o.srcId]; const fe = me && fgEntry(s, o.it); if (!fe) return;
      if (o.cost) { const plan = yes && planPay(s, ch.pid, o.cost, 0, 0); if (!plan || !plan.ok) { L(s, ch.pid, `${pn(s, ch.pid)} ne paie pas ${o.cost} (§0).`, [ch.key]); return; }
        execPay(s, ch.pid, plan); L(s, ch.pid, `${pn(s, ch.pid)} paie ${o.cost} (§0).`, [ch.key]); forgeRun(s, o.it, fe.sc, o.ref, { me, src: me, lki: o.lki || [], ti: o.ti || 0, cpaid: o.ref }); return; }
      const n = yes ? o.life : 0; const P = s.players[ch.pid];
      if (!(n > 0) || !P || P.life < n) { L(s, ch.pid, `${pn(s, ch.pid)} ne paie pas de points de vie (§0).`, [ch.key]); return; }
      loseLife(s, ch.pid, n); paidLife(s, ch.pid, n); L(s, ch.pid, `${pn(s, ch.pid)} paie ${n} PV (§0).`, [ch.key], 'life');
      forgeRun(s, o.xLife ? Object.assign({}, o.it, { x: n }) : o.it, fe.sc, o.ref, { me, src: me, lki: o.lki || [], ti: o.ti || 0, cpaid: o.ref }); return;
    }
    if (o.op === 'fgMay') {
      const me = s.cards[o.srcId]; const fe = me && fgEntry(s, o.it);
      if (!yes) { L(s, ch.pid, `${pn(s, ch.pid)} choisit de ne pas le faire (§0).`, [ch.key]); return; }
      onceDone(s, o.it);
      if (fe) forgeRun(s, o.it, fe.sc, o.ref, { me, src: me, lki: o.lki || [], ti: o.ti || 0, ok: true });
      return;
    }
    if (o.op === 'mayDo') {
      const src = o.srcId ? s.cards[o.srcId] : null;
      const sub = Object.assign({}, o.sub, { mayOk: false });
      // Oui : l'effet et la suite dans la même résolution (« It gains haste. Return it… » se rapporte à ce qui vient d'être fait)
      // Non : on saute les phrases qui parlent de ce qui n'a pas été fait (« It gains haste », « Return it … »)
      let rest = o.rest || '', linked = '';
      while (/^(?:it|that card|that creature|that token|return it|sacrifice it|exile it)\b[^.]*\.\s*/i.test(rest)) { const m1 = rest.match(/^[^.]*\.\s*/)[0]; linked += m1; rest = rest.slice(m1.length); }
      if (yes) onceDone(s, sub);
      if (yes) applyEffects(s, sub, o.yes + (linked ? ' ' + linked.trim() : ''), src);
      else L(s, ch.pid, `${pn(s, ch.pid)} choisit de ne pas le faire (§0).`, [ch.key]);
      if (rest) applyEffects(s, Object.assign({}, sub, { targets: [] }), rest, src);
      return;
    }
    if (o.op === 'revealToHand' && c) {
      const p = s.players[ch.pid];
      if (yes && p.zones.library[0] === o.id) { St().moveCard(s, ch.pid, o.id, { zone: 'hand' }, true); L(s, ch.pid, `${pn(s, ch.pid)} révèle §0 et la met dans sa main.`, [c.key]); }
      else L(s, ch.pid, `${pn(s, ch.pid)} laisse la carte sur le dessus de sa bibliothèque.`, [], 'sys');
      return;
    }
    if (o.op === 'fgAsUnbl') { const cb = s.combat; if (!cb || !cb.asUnbl) return; cb.asUnbl[o.key] = !!yes;
      if (!(s.choices || []).some((x) => x.op && x.op.op === 'fgAsUnbl')) { combatDamage(s, o.first); startPrio(s); } return; }
    if (o.op === 'fgShufOrDig') {
      if (yes) { St().shuffleLib(s, ch.pid); L(s, ch.pid, `${pn(s, ch.pid)} mélange sa bibliothèque.`, []); }
      else { const top = o.top.filter((id) => s.players[ch.pid].zones.library.includes(id)); if (top.length > 1) startDig(s, ch.pid, top, { dest: 'top', n: top.length }, o.it); }
      return;
    }
    if (o.op === 'fgRepeat') { // « répéter ce processus » : on redemande tant que le joueur dit oui
      const me2 = s.cards[o.srcId]; const fe = me2 && fgEntry(s, o.it);
      if (yes) {
        if (fe) forgeRun(s, o.it, fe.sc, o.ref, { me: me2, src: me2, lki: o.lki || [], ti: o.ti || 0 });
        addAsk(s, ch.pid, `${St().cardName(s, me2)} : répéter encore ?`, { op: 'fgRepeat', srcId: o.srcId, ref: o.ref, sub: o.sub, it: o.it }, me2 ? me2.key : null);
        return true;
      }
      if (o.sub && fe) forgeRun(s, o.it, fe.sc, o.sub, { me: me2, src: me2, lki: o.lki || [], ti: o.ti || 0 });
      return true;
    }
    if (o.op === 'payLifeUntap' && c) {
      if (yes) { loseLife(s, ch.pid, o.n); paidLife(s, ch.pid, o.n); c.tapped = false; L(s, ch.pid, `${pn(s, ch.pid)} paie ${o.n} PV : §0 arrive dégagé(e).`, [c.key]); }
      else { c.tapped = true; L(s, ch.pid, `§0 arrive engagé(e).`, [c.key]); }
    }
  }

  // Effets retardés « when you next attack this turn » (All-Out Assault)
  function resolveAttackDelayed(s, pid) {
    if (!s.delayed) return 0;
    const due = s.delayed.filter((d) => d.attack && d.pid === pid);
    if (!due.length) return 0;
    s.delayed = s.delayed.filter((d) => !due.includes(d));
    let n = 0;
    for (const d of due) if (d.untapAll) for (const o of bfCards(s)) if (o.ctrl === pid && isCreature(s.db, o) && o.tapped) { o.tapped = false; n++; }
    if (n) L(s, pid, `${n} créature(s) dégagée(s) (effet retardé de §0).`, due[0].key);
    return n;
  }
  function onDraw(s, pid) {
    if (!s.turn || s.turn.step === 'mulligan') return;
    fire(s, 'oppdraw', { pid }); fire(s, 'anydraw', { pid }); fire(s, 'youdraw', { pid });
    const P = s.players[pid]; if (!P.drawT || P.drawT.n !== s.turn.n) P.drawT = { n: s.turn.n, k: 0 }; P.drawT.k++;
    const dc = s.cards[P.zones.hand[P.zones.hand.length - 1]]; if (dc) fire(s, 'F:Drawn', { pid, card: dc, nth: P.drawT.k });
  }

  // Impending (Overlord of the Mistmoors) : « entre avec N marqueurs temps et n'est pas une créature jusqu'au dernier »
  function impendingEnter(s, c) {
    if (!c || !c.optImpending) return;
    const n = c.optImpending; c.optImpending = false;
    c.counters = Object.assign({}, c.counters, { time: n });
    c.impending = true; c.tyMod = Object.assign({}, c.tyMod || {}, { rm: 'Creature' });
    L(s, c.ctrl, `Impending : §0 arrive avec ${n} marqueur(s) temps et n'est pas une créature.`, [c.key]);
  }
  // Offspring (Starscape Cleric) : « when this creature enters, create a 1/1 token copy of it »
  function offspringToken(s, c) {
    if (!c || !c.optOffspring) return;
    c.optOffspring = false;
    const d = s.db[c.key] || {};
    makeTokens(s, c.ctrl, Object.assign({}, d, { key: 'tok:offspring:' + c.key, typeFr: null, faces: null, power: '1', toughness: '1' }), 1);
    L(s, c.ctrl, `Offspring : un jeton 1/1 copie de §0 arrive.`, [c.key]);
  }
  function onMove(s, c, from, to) {
    if (s.phase !== 'game') return;
    if (to === 'battlefield' && from !== 'battlefield') {
      onEnter(s, c, from); impendingEnter(s, c); offspringToken(s, c);
      // « escapes with N +1/+1 counters on it » (Chainweb Aracnir)
      if (c.escCtr && c.escaped) { c.counters = Object.assign({}, c.counters, { '+1/+1': (c.counters['+1/+1'] || 0) + c.escCtr }); L(s, c.ctrl, `§0 arrive avec ${c.escCtr} marqueur(s) +1/+1 (évasion).`, [c.key]); c.escCtr = 0; }
    }
    else if (to !== 'battlefield' && from !== to) {
      fire(s, 'F:ChangesZone', { card: c, from, to }); fire(s, 'F:ChangesZoneAll', { card: c, from, to });
      // The Ozolith : on garde une trace des marqueurs de la carte qui quitte le champ de bataille
      if (from === 'battlefield' && c && c.counters && Object.keys(c.counters).length) { c.lkiCounters = Object.assign({}, c.counters); fire(s, 'leavesBf', { card: c }); }
    }
    if (from === 'battlefield' && to !== 'battlefield' && c.linkedExile && c.linkedExile.length) { // Grasp of Fate : les cartes exilées reviennent
      const back = c.linkedExile.filter((id) => s.cards[id] && zoneOf(s, id) === 'exile');
      c.linkedExile = [];
      for (const id of back) { St().moveCard(s, s.cards[id].owner, id, { zone: 'battlefield', pid: s.cards[id].owner }, true); fire(s, 'F:ChangesZone', { card: s.cards[id], from: 'exile', to: 'battlefield' }); }
      if (back.length) L(s, c.owner, `${back.length} carte(s) exilée(s) reviennent sur le champ de bataille.`, back.map((id) => s.cards[id].key));
    }
    if (from === 'battlefield' && to !== 'battlefield') {
      const wasCreature = isCreature(s.db, c);
      c.damage = 0; c.dt = false; c.mods = []; c.lmods = null; c.kwTemp = {}; c.bkTxt = null; c.pw = false; c.attachedTo = null;
      // Animate Dead quitte le champ de bataille : déclencheur retardé « that creature's controller sacrifices it »
      if (c.reanim) { const r = c.reanim; c.reanim = null; pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: c.ctrl, text: 'Le contrôleur de la créature la sacrifie', cond: 'quitte le champ de bataille', op: 'reanimSac', rid: r, needT: false, nT: 0 }); if (s.prio) startPrio(s, s.turn.pid); }
      if (c.earthRet && (to === 'graveyard' || to === 'exile')) { c.earthRet = false; St().moveCard(s, c.owner, c.id, { zone: 'battlefield', pid: c.owner }, true); c.tapped = true; L(s, c.owner, `§0 revient sur le champ de bataille engagé(e) (terrabattement).`, [c.key]); return; }
      if (s.combat) { delete s.combat.attackers[c.id]; delete s.combat.blockers[c.id]; }
      if (to === 'graveyard' && c.diesExile) { // « When CARDNAME dies, exile it. » (accordé par Rivaz)
        c.diesExile = false;
        St().moveCard(s, c.owner, c.id, { zone: 'exile' }, true);
        L(s, c.owner, `§0 est exilée au lieu d'aller au cimetière.`, [c.key]);
        return;
      }
      if (to === 'graveyard') {
        // Ravenloft Adventurer : « If a creature an opponent controls would die, instead exile it and put a hit counter on it. »
        const raven = /\bCreature\b/.test(String((s.db[c.key] || {}).type || '')) ? bfCards(s).find((o) => o.id !== c.id && o.ctrl !== c.ctrl && info(s.db, o).rmods.some((m) => m.k === 'dieExile')) : null;
        if (raven) {
          St().moveCard(s, c.owner, c.id, { zone: 'exile' }, true);
          const ex = s.cards[c.id];
          if (ex) ex.counters = Object.assign({}, ex.counters || {}, { hit: ((ex.counters || {}).hit || 0) + 1 });
          L(s, raven.ctrl, `§0 est exilée au lieu d'aller au cimetière (marqueur « hit »).`, [c.key]);
          return;
        }
        { const tn = s.turn ? s.turn.n : 0; if (!s.diedT || s.diedT.n !== tn) s.diedT = { n: tn, c: 0 }; s.diedT.c++; } // « five or more creatures died this turn » (Lagomos)
        fire(s, 'dies', { card: c }); fire(s, 'creatureDies', { card: c, wasCreature });
      }
      // Persistance / Sans mort : revient avec un marqueur -1/-1 / +1/+1 s'il n'en avait pas
      if (to === 'graveyard' && wasCreature && !c.token && s.cards[c.id]) {
        const rm2 = info(s.db, c).rmods; const lc = c.lastCounters || {};
        let kk = {}; try { kk = kwOf(s, c) || {}; } catch (e) { kk = {}; } // sans mort / persistance accordés par une statique (Mikaeus)
        const k = (rm2.some((m) => m.k === 'persist') || kk.persist) && !(lc['-1/-1'] > 0) ? '-1/-1' : (rm2.some((m) => m.k === 'undying') || kk.undying) && !(lc['+1/+1'] > 0) ? '+1/+1' : null;
        if (k) {
          St().moveCard(s, c.owner, c.id, { zone: 'battlefield', pid: c.owner }, true);
          c.counters[k] = (c.counters[k] || 0) + 1;
          L(s, c.owner, `§0 revient sur le champ de bataille avec un marqueur ${k} (${k === '-1/-1' ? 'persistance' : 'sans mort'}).`, [c.key]);
        }
      }
    }
    // Le commandant retourne dans la zone de commandement
    // (règle 903.9a : son propriétaire choisit — zone de commandement, ou le laisser au cimetière / en exil)
    if (c.isCmd && (to === 'graveyard' || to === 'exile') && s.cards[c.id] && zoneOf(s, c.id) === to && s.players[c.owner] && !s.players[c.owner].lost) {
      if ((s.choices || []).some((x) => x.op && x.op.op === 'cmdZone' && x.op.id === c.id)) return;
      addAsk(s, c.owner, `Ton commandant ${St().cardName(s, c)} va ${to === 'exile' ? 'en exil' : 'au cimetière'}. Le remettre dans la zone de commandement ?`, { op: 'cmdZone', id: c.id, from: to }, c.key);
    }
  }

  // ---------- Actions basées sur l'état ----------
  // Ascend : 10 permanents ou plus → bénédiction de la cité (pour toute la partie).
  // « After you roll a die, you may pay 1 life. If you do, increase or decrease the result by 1. Do this only once each turn. »
  function rollFinFg(s, it, sc, p, ctrl, rolls, md, me, ctx, resume) { const k = rolls.length, sides = +(p.Sides || 6);
    const r = rolls.reduce((a, b) => a + b, 0) + md; it.lastRoll = r; for (const x of rolls) fire(s, 'F:RolledDie', { pid: ctrl, dmg: x + md }); fire(s, 'F:RolledDieOnce', { pid: ctrl, dmg: r });
    L(s, ctrl, `🎲 ${pn(s, ctrl)} lance ${k > 1 ? k + ' ' : 'un '}d${sides} : ${rolls.join(' + ')}${md ? ' ' + (md > 0 ? '+ ' : '− ') + Math.abs(md) : ''}${k > 1 || md ? ' = ' + r : ''} (§0).`, [me.key], 'roll');
    let hit = null, els = null;
    for (const e of String(p.ResultSubAbilities || '').split(',').filter(Boolean)) { const [rg, ref] = e.split(':'); if (rg === 'Else') { els = ref; continue; } const [a, b] = rg.split('-').map(Number); if (r >= a && r <= (b == null || isNaN(b) ? a : b)) hit = ref; }
    if (hit || els) forgeRun(s, it, sc, hit || els, Object.assign({}, ctx, { ok: false }));
    if (resume && p.SubAbility) forgeRun(s, it, sc, p.SubAbility, Object.assign({}, ctx, { ok: false })); } // reprise après le choix : la suite de la chaîne
  function dieModCan(s, pid) { const P = s.players[pid]; return !!(P && s.turn && P.dieModT !== s.turn.n && P.life >= 1 && P.zones.battlefield.some((id) => s.cards[id] && /^After you roll a die, you may pay 1 life/m.test(info(s.db, s.cards[id]).text))); }
  // Le joueur choisit : payer 1 PV pour +1 ou −1 sur un dé, ou rien ; o.then = suite (Forge ou texte Oracle)
  function dieModAsk(s, pid, rolls, sides, then, key) { const opts = ['none'], labs = ['Ne rien payer'];
    rolls.forEach((r, j) => { const w = rolls.length > 1 ? ` (dé ${j + 1})` : ''; if (r < sides) { opts.push(j + ':1'); labs.push(`Payer 1 PV : ${r} → ${r + 1}${w}`); } if (r > 1) { opts.push(j + ':-1'); labs.push(`Payer 1 PV : ${r} → ${r - 1}${w}`); } });
    addPick(s, pid, `🎲 Résultat : ${rolls.join(', ')}. Payer 1 PV pour l'augmenter ou le diminuer de 1 ?`, opts, { op: 'dieMod', rolls, sides, then }, key || null, 0, labs); }
  // Coût d'entretien cumulatif → description de paiement (mana, PV, sacrifice, défausse, unités à choisir une à une)
  function cuSpec(cost) { const c = String(cost).trim().replace(/\.$/, ''); let m;
    if (/^(\{[^}]+\})+$/.test(c)) return { mana: c };
    if ((m = c.match(/^\{([^}]+)\} or \{([^}]+)\}$/))) return { mana: '{' + m[1] + '/' + m[2] + '}' };
    if ((m = c.match(/^Pay (\d+) life$/i))) return { life: +m[1] };
    if ((m = c.match(/^Pay ((?:\{[^}]+\})+) and (\d+) life$/i))) return { mana: m[1], life: +m[2] };
    if ((m = c.match(/^Sacrifice an? ([a-z ]+)$/i))) return { sac: m[1].toLowerCase() };
    if ((m = c.match(/^Discard an? ([a-z ]*?)cards?$/i))) return { disc: /land/i.test(m[1]) ? 'land' : null };
    if ((m = c.match(/^Add ((?:\{[^}]+\})+)$/i))) return { add: m[1] };
    if (/^Draw a card$/i.test(c)) return { unit: 'draw' };
    if (/^Exile the top card of your library$/i.test(c)) return { unit: 'exTop' };
    if (/^Flip a coin$/i.test(c)) return { unit: 'coin' };
    if ((m = c.match(/^An opponent gains (\d+) life$/i))) return { unit: 'oppLife', k: +m[1] };
    if (/^Put a \+1\/\+1 counter on a creature an opponent controls$/i.test(c)) return { unit: 'oppCtr' };
    if (/^Put a -1\/-1 counter on (?:this creature|CARDNAME)$/i.test(c)) return { unit: 'selfM1' };
    if ((m = c.match(/^Have an opponent create an? (\d+)\/(\d+) ([a-z ]+?) creature token$/i))) return { unit: 'oppTok', p: +m[1], t: +m[2], desc: m[3] };
    if (/^Gain control of a land you don't control$/i.test(c)) return { unit: 'land' };
    if (/^Put two cards from a single graveyard on the bottom of their owner's library$/i.test(c)) return { unit: 'gy2' };
    if (/^Say "/.test(c)) return { unit: 'say', txt: c.replace(/^Say /, '') };
    return null; }
  // Peut-on payer n fois ? (un coût qu'on ne peut pas payer entièrement ne peut pas être payé : 118.3)
  function cuCan(s, pid, c, sp, n) { const P = s.players[pid]; const opp = living(s).filter((q) => q !== pid);
    if (sp.mana && !planPay(s, pid, sp.mana.repeat(n), 0, 0).ok) return false;
    if (sp.life && P.life < sp.life * n) return false;
    if (sp.sac) return candidates(s, { pid, kind: 'sacrifice', filter: sp.sac }).length >= n;
    if (sp.disc !== undefined) return candidates(s, { pid, kind: 'discard', filter: sp.disc }).length >= n;
    if (sp.unit === 'exTop') return P.zones.library.length >= n;
    if (sp.unit === 'oppLife' || sp.unit === 'oppTok') return opp.length > 0;
    if (sp.unit === 'oppCtr') return bfCards(s).some((o) => opp.includes(o.ctrl) && isCreature(s.db, o));
    if (sp.unit === 'land') return bfCards(s).filter((o) => o.ctrl !== pid && isType(s.db, o, 'Land')).length >= n;
    if (sp.unit === 'gy2') return s.order.reduce((a, q) => a + Math.floor(s.players[q].zones.graveyard.length / 2), 0) >= n;
    return true; }
  function cumUpAsk(s, pid, c, cost, age) { const sp = cuSpec(cost); const nm = St().cardName(s, c);
    if (!sp) { L(s, pid, `Entretien cumulatif de §0 : coût « ${cost} » non reconnu.`, [c.key], 'warn'); return; }
    const what = sp.mana && sp.life ? `${sp.mana.repeat(age)} et ${sp.life * age} PV` : sp.mana ? sp.mana.repeat(age) : sp.life ? `${sp.life * age} PV` : `« ${String(cost).replace(/\.$/, '')} » × ${age}`;
    addAsk(s, pid, `Entretien cumulatif de ${nm} (${age} marqueur(s) d'âge) : payer ${what} ? Sinon il est sacrifié.`, { op: 'cumUpkeep', id: c.id, cost: sp.mana && !sp.life ? sp.mana.repeat(age) : null, sp, n: age }, c.key); }
  // Paiement unité par unité (choix du joueur à chaque fois)
  function cuStep(s, pid, c, sp, left) { const nm = St().cardName(s, c); const opp = living(s).filter((q) => q !== pid);
    if (left <= 0 || !s.cards[c.id]) return;
    const o = { op: 'cuStep', id: c.id, sp, left };
    if (sp.unit === 'oppLife' || sp.unit === 'oppTok') { if (opp.length === 1) { cuUnit(s, pid, c, sp, opp[0]); return cuStep(s, pid, c, sp, left - 1); }
      return addPick(s, pid, `Entretien cumulatif de ${nm} (${left} restant(s)) : quel adversaire ?`, opp, o, c.key, 0, opp.map((q) => pn(s, q))); }
    if (sp.unit === 'oppCtr') { const ids = bfCards(s).filter((x) => opp.includes(x.ctrl) && isCreature(s.db, x)).map((x) => x.id);
      return addPick(s, pid, `Entretien cumulatif de ${nm} (${left} restant(s)) : quelle créature adverse reçoit un marqueur +1/+1 ?`, ids, o, c.key, 0, ids.map((x) => St().cardName(s, s.cards[x]))); }
    if (sp.unit === 'land') { const ids = bfCards(s).filter((x) => x.ctrl !== pid && isType(s.db, x, 'Land')).map((x) => x.id);
      return addPick(s, pid, `Entretien cumulatif de ${nm} (${left} restant(s)) : de quel terrain prendre le contrôle ?`, ids, o, c.key, 0, ids.map((x) => St().cardName(s, s.cards[x]) + ' (' + pn(s, s.cards[x].ctrl) + ')')); }
    if (sp.unit === 'gy2') { if (o.gy == null) { const qs = s.order.filter((q) => s.players[q].zones.graveyard.length >= 2);
        return addPick(s, pid, `Entretien cumulatif de ${nm} (${left} restant(s)) : quel cimetière ?`, qs, Object.assign(o, { gy: null }), c.key, 0, qs.map((q) => pn(s, q))); } }
    for (let k = 0; k < left; k++) cuUnit(s, pid, c, sp, null); }
  function cuUnit(s, pid, c, sp, v) { const P = s.players[pid];
    if (sp.unit === 'draw') St().draw(s, pid, 1);
    else if (sp.unit === 'exTop') { const id = P.zones.library[0]; if (id) { St().moveCard(s, pid, id, { zone: 'exile' }, true); L(s, pid, `${pn(s, pid)} exile la carte du dessus de sa bibliothèque : §0.`, [s.cards[id].key]); } }
    else if (sp.unit === 'coin') { const win = Math.random() < 0.5; L(s, pid, `🪙 ${pn(s, pid)} lance une pièce et ${win ? 'gagne' : 'perd'} (§0).`, [c.key], 'roll'); fire(s, 'F:FlippedCoin', { pid, win }); }
    else if (sp.unit === 'selfM1') { if (s.cards[c.id] && zoneOf(s, c.id) === 'battlefield') addCtr(s, c, '-1/-1', 1); }
    else if (sp.unit === 'say') L(s, pid, `🗣 ${pn(s, pid)} dit ${sp.txt} (§0).`, [c.key]);
    else if (sp.unit === 'oppLife') gainLife(s, v, sp.k);
    else if (sp.unit === 'oppTok') makeTokens(s, v, tokenData(sp.desc.replace(/^(white|blue|black|red|green|colorless) /i, ''), sp.p, sp.t, sp.desc), 1, false);
    else if (sp.unit === 'oppCtr') { const x = s.cards[v]; if (x) { addCtr(s, x, '+1/+1', 1); L(s, pid, `§0 reçoit un marqueur +1/+1 (entretien cumulatif de §1).`, [x.key, c.key]); } }
    else if (sp.unit === 'land') { const x = s.cards[v]; if (x) { x.ctrl = pid; L(s, pid, `${pn(s, pid)} prend le contrôle de §0.`, [x.key]); } } }
  function checkAscend(s, pid, force) {
    const p = s.players[pid]; if (!p || p.blessing) return;
    const perms = p.zones.battlefield.map((id) => s.cards[id]).filter((c) => c && c.key);
    if (perms.length < 10) return;
    if (!force && !perms.some((c) => /\bAscend\b/.test(info(s.db, c).text))) return;
    p.blessing = true;
    L(s, pid, `🏙 ${p.name} contrôle ${perms.length} permanents : il obtient la bénédiction de la cité (ascend).`, [], 'sys');
  }
  function setMonarch(s, pid) {
    if (!pid || s.monarch === pid) return;
    s.monarch = pid; L(s, pid, `👑 ${pn(s, pid)} devient le monarque (il piochera une carte à chaque étape de fin).`, [], 'sys');
  }
  function takeInitiative(s, pid) {
    if (!pid) return;
    const had = s.initiative === pid;
    s.initiative = pid;
    L(s, pid, had ? `⚔ ${pn(s, pid)} reprend l’initiative.` : `⚔ ${pn(s, pid)} prend l’initiative.`, [], 'sys');
    venture(s, pid, 'undercity');
  }

  // ---------- Donjons ----------
  const DUNGEONS = {
    phandelver: { name: 'Mine perdue de Phandelver', en: 'Lost Mine of Phandelver', rooms: [
      { n: 'Entrée de la caverne', t: 'Scry 1.', next: [1, 2] }, { n: 'Repaire des gobelins', t: 'Create a 1/1 red Goblin creature token.', next: [3, 4] },
      { n: 'Tunnels de la mine', t: 'Create a Treasure token.', next: [4, 5] }, { n: 'Réserve', t: 'Put a +1/+1 counter on target creature.', next: [6] },
      { n: 'Bassin sombre', t: 'Each opponent loses 1 life and you gain 1 life.', next: [6] }, { n: 'Caverne fongique', t: 'Target creature gets -4/-0 until your next turn.', next: [6] },
      { n: 'Temple de Dumathoin', t: 'Draw a card.', next: [] }] },
    madmage: { name: 'Donjon du Mage fou', en: 'Dungeon of the Mad Mage', rooms: [
      { n: 'Portail béant', t: 'You gain 1 life.', next: [1] }, { n: 'Niveau du donjon', t: 'Scry 1.', next: [2, 3] },
      { n: 'Bazar gobelin', t: 'Create a Treasure token.', next: [4] }, { n: 'Cavernes tortueuses', t: 'Target creature can\'t attack until your next turn.', next: [4] },
      { n: 'Niveau perdu', t: 'Scry 2.', next: [5, 6] }, { n: 'Cavernes runiques', t: 'Exile the top two cards of your library. You may play them.', next: [7] },
      { n: 'Cimetière de Muiral', t: 'Create two 1/1 black Skeleton creature tokens.', next: [7] }, { n: 'Mines profondes', t: 'Scry 3.', next: [8] },
      { n: 'Antre du Mage fou', t: 'Draw three cards and reveal them. You may cast one of them without paying its mana cost.', next: [] }] },
    tomb: { name: 'Tombe de l’annihilation', en: 'Tomb of Annihilation', rooms: [
      { n: 'Entrée piégée', t: 'Each player loses 1 life.', next: [1, 2] }, { n: 'Voiles de la peur', t: 'Each player loses 2 life unless they discard a card.', next: [3] },
      { n: 'Oubliette', t: 'Discard a card and sacrifice an artifact, a creature, and a land.', next: [4] }, { n: 'Cellule de sable', t: 'Each player loses 2 life unless they sacrifice an artifact, a creature, or a land.', next: [4] },
      { n: 'Berceau du dieu de la mort', t: 'Create a 4/4 black God Horror creature token with deathtouch.', next: [] }] },
    undercity: { name: 'Undercity', en: 'Undercity', rooms: [
      { n: 'Entrée secrète', t: 'Search your library for a basic land card, reveal it, put it into your hand, then shuffle.', next: [1, 2] },
      { n: 'Forge', t: 'Put two +1/+1 counters on target creature.', next: [3, 4] }, { n: 'Puits perdu', t: 'Scry 2.', next: [4, 5] },
      { n: 'Piège !', t: 'Target player loses 5 life.', next: [6, 7] }, { n: 'Arène', t: 'Goad target creature.', next: [6, 7] },
      { n: 'Cachette', t: 'Create a Treasure token.', next: [6, 7] }, { n: 'Archives', t: 'Draw a card.', next: [8] },
      { n: 'Catacombes', t: 'Create a 4/1 black Skeleton creature token with menace.', next: [8] },
      { n: 'Trône des trois morts', t: 'Reveal the top ten cards of your library. Put a creature card from among them onto the battlefield with three +1/+1 counters on it. It gains hexproof until your next turn. Then shuffle.', next: [] }] },
  };
  // Retrouve un donjon par son nom, en français (moteur) ou en anglais (texte Oracle)
  function dungeonBy(name) {
    const x = String(name || '').toLowerCase().trim().replace(/^the /, '');
    for (const k of Object.keys(DUNGEONS)) {
      const d = DUNGEONS[k];
      if (String(d.en || '').toLowerCase().replace(/^the /, '') === x || String(d.name).toLowerCase() === x) return k;
    }
    return null;
  }
  // S'aventurer dans le donjon : entrer dans un donjon (au choix, ou l'Undercity pour l'initiative) ou avancer d'une salle.
  function venture(s, pid, only) {
    const p = s.players[pid]; if (!p) return;
    if (!p.dungeon) {
      if (only) return enterRoom(s, pid, only, 0);
      const keys = ['phandelver', 'madmage', 'tomb'];
      addPick(s, pid, 'Choisis un donjon dans lequel t’aventurer', keys, { op: 'venture', kind: 'dungeon' }, null, keys.length, keys.map((k) => DUNGEONS[k].name));
      return;
    }
    const d = DUNGEONS[p.dungeon.key]; const next = d.rooms[p.dungeon.room].next;
    if (next.length === 1) return enterRoom(s, pid, p.dungeon.key, next[0]);
    addPick(s, pid, `${d.name} : choisis la prochaine salle`, next.map(String), { op: 'venture', kind: 'room' }, null, next.length,
      next.map((i) => `${d.rooms[i].n} — ${d.rooms[i].t}`));
  }
  function enterRoom(s, pid, key, idx) {
    const p = s.players[pid]; const d = DUNGEONS[key]; const r = d.rooms[idx];
    p.dungeon = { key, room: idx, name: d.name, roomName: r.n };
    L(s, pid, `🗺 ${pn(s, pid)} entre dans « ${r.n} » (${d.name}) : ${r.t}`, [], 'sys');
    applyEffects(s, { ctrl: pid, targets: [], key: null, x: 0 }, r.t, null);
    if (bfCards(s).some((o) => o.ctrl === pid && info(s.db, o).statics.some((x) => x.roomTrigExtra))) {
      L(s, pid, `🗺 Une capacité de salle se déclenche une fois de plus (${r.n}).`, [], 'sys');
      applyEffects(s, { ctrl: pid, targets: [], key: null, x: 0 }, r.t, null);
    }
    if (!r.next.length) {
      p.dungeon = null; p.dungeonsDone = (p.dungeonsDone || 0) + 1; p.doneKeys = Object.assign({}, p.doneKeys, { [key]: true }); fire(s, 'F:DungeonCompleted', { pid });
      L(s, pid, `🗺 ${pn(s, pid)} a terminé le donjon ${d.name} (${p.dungeonsDone} terminé(s)).`, [], 'sys');
    }
  }

  // Types changés par les statiques Forge (AddType / RemoveType) : recalculés à chaque vérification d'état
  // Mot-clé Forge → ligne de texte comprise par le moteur (%C = coût de mana de la carte)
  const fgMc = (x) => String(x).trim().split(/\s+/).map((y) => '{' + y + '}').join('');
  function zkwTxt(k) {
    const [n, a, b] = String(k).trim().split(':');
    if (/^(Convoke|Improvise|Cascade|Storm|Split second|Retrace|Delve|Deathtouch|Lifelink)$/.test(n) && a == null) return n;
    if (n === 'Affinity' && /^[A-Z][a-z]+$/.test(a || '') && b == null) return 'Affinity for ' + a.toLowerCase() + 's';
    if (/^(Flashback|Evoke|Cycling)$/.test(n) && b == null) { if (a == null || a === 'CardManaCost') return n === 'Flashback' ? n + ' %C' : null; return /^[0-9WUBRGCX ]+$/.test(a) ? n + ' ' + fgMc(a) : null; }
    return null; }
  const ZKW_Z = { hand: 'Hand', graveyard: 'Graveyard', exile: 'Exile', stack: 'Stack' };
  // « wasCast… » : pour une carte pas encore lancée (main, cimetière, exil), on vérifie comme si elle l'était
  const zkwSpec = (a, zone) => String(a).split(',').filter((x) => { const m = x.match(/\+wasCastFrom(Hand|Exile|Graveyard)/); return !m || zone === 'stack' || m[1].toLowerCase() === zone; }).map((x) => x.replace(/\+wasCastFrom(Hand|Exile|Graveyard)/g, '').replace(/\+wasCast(ByYou)?/g, zone === 'stack' ? '+wasCast$1' : '')).join(',');
  function fgZoneKw(s) {
    const src = []; for (const o of bfCards(s)) for (const st of info(s.db, o).statics) if (st.scope === 'fgzkw') src.push([o, st]);
    const zs = (q) => ['hand', 'graveyard', 'exile'].map((z) => [z, s.players[q].zones[z]]).concat([['stack', (s.stack || []).filter((it) => it.kind === 'spell' && it.cardId && s.cards[it.cardId] && s.cards[it.cardId].ctrl === q).map((it) => it.cardId)]]);
    for (const q of s.order || []) for (const [z, ids] of zs(q)) for (const id of ids) {
      const c = s.cards[id]; if (!c || !c.key) continue; const d = s.db[c.key] || {}; const out = [];
      for (const [o, st] of src) { const p = st.fg; if (p.AffectedZone !== ZKW_Z[z] || (p.Condition === 'PlayerTurn' && (!s.turn || s.turn.pid !== o.ctrl))) continue;
        const own = Object.assign({}, c, { ctrl: z === 'stack' ? c.ctrl : c.owner });
        const spec = zkwSpec(p.Affected, z); if (!spec || !fgValid(s, o, spec, { card: own }) || !fgCond(s, o, st.sc, p, { ctrl: o.ctrl }, { me: o, src: o, lki: [] })) continue;
        for (const k of String(p.AddKeyword).split(' & ')) { const l = zkwTxt(k); if (l) out.push(l.replace('%C', String(d.cost || '').split('//')[0].trim() || '{0}')); } }
      const v = out.length ? out : null; if (JSON.stringify(v) !== JSON.stringify(c.zKw || null)) c.zKw = v; }
  }
  function fgTypes(s) {
    const src = []; for (const o of bfCards(s)) for (const st of info(s.db, o).statics) if (st.scope === 'fgty') src.push([o, st]);
    let ch = false;
    for (const c of bfCards(s)) {
      if (!src.length && !c.tyMod) continue;
      const add = []; let rm = null, rmLand = false, rmCard = false, rmCre = false, noAb = false, col = null, sp = null, st2 = null; const kw = [];
      for (const [o, st] of src) {
        const p = st.fg;
        let affOk = fgValid(s, o, p.Affected || 'Card.Self', { card: c });
        if (!affOk) { // « Card.Self+counters_GE8_CHARGE » (vaisseaux Station) : condition sur les marqueurs
          const cm = String(p.Affected || '').match(/^(.*)counters_GE(\d+)_(\w+)$/i);
          if (cm) { const need = +cm[2]; const k = cm[3].toLowerCase() === 'charge' ? 'charge' : cm[3].toLowerCase();
            const have = (c.counters || {})[k] || 0;
            const base = String(p.Affected).replace(/\+counters_GE\d+_\w+/i, '');
            affOk = have >= need && (!base || base === 'Card.Self' ? true : fgValid(s, o, base, { card: c })); }
        }
        if (!affOk || !fgCond(s, o, st.sc, p, { ctrl: o.ctrl }, { me: o, src: o, lki: [] })) continue;
        for (const x of String(p.AddType || '').split(' & ').map((y) => y.trim()).filter(Boolean)) { const T = x === 'ChosenType' ? o.chosenType : x; if (T && !add.includes(T)) add.push(T); }
        if (p.RemoveType) rm = p.RemoveType; if (p.RemoveLandTypes === 'True') rmLand = true;
        if (p.RemoveCardTypes === 'True') rmCard = true; if (p.RemoveCreatureTypes === 'True') rmCre = true; if (p.RemoveAllAbilities === 'True') noAb = true;
        if (p.SetColor) col = String(p.SetColor).split(/ & |,/).map((x) => FG_COL[x.trim().toLowerCase()]).filter(Boolean).join('');
        if (p.SetPower != null) sp = +p.SetPower; if (p.SetToughness != null) st2 = +p.SetToughness; if (p.AddKeyword) for (const k of String(p.AddKeyword).split(' & ')) kw.push(k.trim());
      }
      const m = add.length || rm || rmLand || rmCard || rmCre || noAb || col != null || sp != null || st2 != null || kw.length ? { add: add.join(','), rm, rmLand, rmCard, rmCre, noAb, col, p: sp, t: st2, kw } : null;
      if (JSON.stringify(m) !== JSON.stringify(c.tyMod || null)) { c.tyMod = m; ch = true; }
    }
    return ch;
  }
  function sba(s) {
    if (s.tapBatch && s.tapBatch.length) { const ids = s.tapBatch; s.tapBatch = []; fire(s, 'F:TapAll', { ids }); } // « one or more … become tapped » (Forge TapAll)
    for (const c of bfCards(s)) if (c.ctrlTmp && c.ctrlTmp.length) { const keep = c.ctrlTmp.filter((x) => !((x.leaves && zoneOf(s, x.src) !== 'battlefield') || (x.lose && (!s.cards[x.src] || zoneOf(s, x.src) !== 'battlefield' || s.cards[x.src].ctrl !== x.by))));
      if (keep.length !== c.ctrlTmp.length) ctrlBack(s, c, keep); }
    for (const c of bfCards(s)) if (c.txtBy && zoneOf(s, c.txtBy) !== 'battlefield') { c.txtKey = null; c.txtBy = null; L(s, c.ctrl, `§0 retrouve sa boîte de texte.`, [c.key]); }
    if (s.pendAR && s.pendAR.length) { const keep = []; for (const x of s.pendAR) { if ((s.choices || []).length > x.n0) keep.push(x); else if (s.cards[x.id]) fire(s, 'F:AbilityResolves', { card: s.cards[x.id], pid: x.pid, last: x.last }); } s.pendAR = keep; }
    if (s.ctrBatch || s.ctrBatchP) { const b = s.ctrBatch || {}, bp = s.ctrBatchP || {}; s.ctrBatch = null; s.ctrBatchP = null; for (const q of new Set(Object.keys(b).concat(Object.keys(bp)))) fire(s, 'F:CounterPlayerAddedAll', { pid: q, ids: b[q] || [], pids: bp[q] || [] }); }
    s.resCtrl = null; s.resTrig = null; s.resSrc = null;
    if (!s.dayTime && s.phase === 'game' && bfCards(s).some((c) => isDaybound(s, c))) setDay(s, 'Day'); // un permanent jour-lié arrive : il fait jour
    fgGrant(s);
    for (let k = 0; k < 3 && fgTypes(s); k++);
    fgAttMod(s);
    fgZoneKw(s); // Blood Moon retire la capacité d'Urborg : on recalcule jusqu'à stabilité
    for (const pid of living(s)) { const p = s.players[pid]; if (p.lifeSeen != null && p.life < p.lifeSeen) {
      fire(s, 'F:LifeLost', { pid, dmg: p.lifeSeen - p.life }); fire(s, 'F:LifeLostAll', { pid, dmg: p.lifeSeen - p.life }); } p.lifeSeen = p.life; }
    for (const c of bfCards(s)) { const sg = c.counters && c.counters.lore && sagaSc(s, c); // 714.4 : dernier chapitre atteint et résolu → sacrifiée
      if (sg && c.counters.lore >= sg.chap.n && !s.stack.some((x) => x.srcId === c.id && x.chapter) && !fgStat(s, 'CantSacrifice', { card: c })) { St().moveCard(s, c.ctrl, c.id, { zone: 'graveyard' }, true); L(s, c.ctrl, `📜 ${pn(s, c.ctrl)} sacrifie §0 (dernier chapitre).`, [c.key]); } }
    for (const c of bfCards(s)) { const on = !!(s.turn && s.turn.pid === c.ctrl) && /^Living metal\b/m.test((s.db[c.copyOf || c.key] || {}).text || ''); if (!!c.lmOn !== on) c.lmOn = on; }
    for (const c of bfCards(s)) { let txt = null; const pr = c.pair && s.cards[c.pair];
      if (c.pair && (!pr || zoneOf(s, pr.id) !== 'battlefield' || pr.ctrl !== c.ctrl || pr.pair !== c.id)) c.pair = null;
      if (c.pair) { const g = []; for (const o of [c, pr]) { const d = s.db[o.copyOf || o.key] || {}; for (const l of clean(d.text || '', d.name || '').split('\n')) { const m = l.match(/^As long as CARDNAME is paired with another creature, (?:each of those creatures|both creatures) (?:has|have) (?:"(.+)"|([a-z ,]+))\.?$/i); if (m) g.push(m[1] ? m[1].replace(/\bthis creature\b/gi, 'CARDNAME') : m[2].charAt(0).toUpperCase() + m[2].slice(1)); } } txt = g.join('\n') || null; }
      if ((c.pairTxt || null) !== txt) c.pairTxt = txt;
      const ms = (s.players[c.ctrl] && s.players[c.ctrl].speed || 0) >= 4; if (!!c.maxSpd !== ms && /Max speed — /.test((s.db[c.key] || {}).text || '')) c.maxSpd = ms; // vitesse max
      if (/^Reconfigure\b/m.test((s.db[c.key] || {}).text || '')) { const on = !!(c.attachedTo && zoneOf(s, c.attachedTo) === 'battlefield'); if (!!c.notCre !== on) c.notCre = on; } } // reconfigurer : pas une créature tant qu'attachée
    fire(s, 'F:Always', {}); // déclencheurs d'état Forge (« When you control seven or more Thrulls… »)
    // Changement de contrôleur / marqueurs retirés : comparés à l'état vu au dernier passage (toutes les sources d'un coup)
    for (const c of bfCards(s)) {
      if (c.ctrlSeen != null && c.ctrlSeen !== c.ctrl) fire(s, 'F:ChangesController', { card: c, pid: c.ctrl, prev: c.ctrlSeen });
      c.ctrlSeen = c.ctrl;
      const cs = c.ctrSeen || {}; for (const k in cs) if (((c.counters || {})[k] || 0) < cs[k]) fire(s, 'F:CounterRemoved', { card: c, pid: c.ctrl, ctr: k });
      c.ctrSeen = Object.assign({}, c.counters || {});
    }
    for (const pid of living(s)) { checkAscend(s, pid); const P = s.players[pid];
      if (!P.story && P.zones.battlefield.some((id) => s.cards[id] && /^Storied\b/m.test(info(s.db, s.cards[id]).text)) && P.zones.battlefield.filter((id) => s.cards[id] && /\b(Artifact|Legendary|Saga)\b/.test(info(s.db, s.cards[id]).type)).length >= 3) { P.story = true; L(s, pid, `📖 ${P.name} a une histoire durable.`, [], 'sys'); } }
    // « Your life total can't change » (Protection de Teferi)
    for (const pid of living(s)) { const p = s.players[pid]; if (p.lifeLock && p.life !== p.lifeLock.life) { L(s, pid, `Les points de vie de ${pn(s, pid)} ne peuvent pas changer (${p.life} → ${p.lifeLock.life}).`, [], 'sys'); p.life = p.lifeLock.life; } }
    for (let guard = 0; guard < 20; guard++) {
      let changed = false;
      const all = bfCards(s);
      for (const c of all) {
        if (zoneOf(s, c.id) !== 'battlefield') continue;
        if (isCreature(s.db, c) && !c.copyPending) { // copyPending : « arrive comme une copie de » pas encore choisi (Spark Double 0/0)
          const { t } = pt(s, c);
          if (t <= 0) { L(s, c.ctrl, `§0 ${dieWord(s, c)} (endurance ${t}).`, [c.key]); St().moveCard(s, c.ctrl, c.id, { zone: 'graveyard' }, true); changed = true; continue; }
          if (((c.damage || 0) >= t || (c.dt && c.damage > 0)) && !kwOf(s, c).indestructible) {
            if (umbra(s, c)) { changed = true; continue; }
            L(s, c.ctrl, `§0 ${dieWord(s, c)} (blessures mortelles).`, [c.key]); St().moveCard(s, c.ctrl, c.id, { zone: 'graveyard' }, true); changed = true; continue;
          }
        }
        if (c.pw && isType(s.db, c, 'Planeswalker') && !(c.counters['loyauté'] > 0)) {
          St().moveCard(s, c.ctrl, c.id, { zone: 'graveyard' }, true); L(s, c.ctrl, `§0 n'a plus de loyauté et va au cimetière.`, [c.key]); changed = true; continue;
        }
        if (c.attachedTo) {
          const tg = s.cards[c.attachedTo];
          if (!tg || zoneOf(s, tg.id) !== 'battlefield') {
            if (tg && zoneOf(s, tg.id) === 'graveyard' && GY_AURA.test(info(s.db, c).text) && isCreature(s.db, tg)) { /* Animate Dead : enchante une carte du cimetière */ }
            else if (isType(s.db, c, 'Aura')) { St().moveCard(s, c.ctrl, c.id, { zone: 'graveyard' }, true); L(s, c.ctrl, `§0 n'enchante plus rien et va au cimetière.`, [c.key]); changed = true; }
            else c.attachedTo = null;
          }
        }
      }
      // Règle des légendes
      const leg = {};
      for (const c of bfCards(s)) if (/\bLegendary\b/.test(info(s.db, c).type)) (leg[c.ctrl + '|' + info(s.db, c).name] = leg[c.ctrl + '|' + info(s.db, c).name] || []).push(c);
      for (const k in leg) {
        const g = leg[k]; if (g.length < 2) continue;
        if (ruleMods(s, g[0].ctrl).noLegend || g.every((x) => fgStat(s, 'IgnoreLegendRule', { card: x }))) continue; // Boîte à miroirs
        for (const c of g.slice(0, -1)) { St().moveCard(s, c.ctrl, c.id, { zone: 'graveyard' }, true); L(s, c.ctrl, `Règle des légendes : §0 (le plus ancien) va au cimetière.`, [c.key]); }
        changed = true;
      }
      for (const pid of living(s)) {
        const p = s.players[pid];
        let why = null; const noLoss = (life) => fgRepls(s, 'loss').some(([o, rp, r]) => fgValid(s, o, rp.ValidPlayer, { pid }) && (!r.life || life));
        if (!cantLose(s, pid)) { // « You can't lose the game » (Ange d'acier noir)
          if (p.life <= 0 && !noLoss(true)) why = 'n’a plus de points de vie';
          else if (p.poison >= 10 && !noLoss(false)) why = 'a 10 marqueurs poison';
          else if ((Object.values(p.cmdBy || {}).some((v) => v >= 21) || (!p.cmdBy && Object.values(p.cmdDmg || {}).some((v) => v >= 21))) && !noLoss(false)) why = 'a reçu 21 blessures d’un même commandant';
          else if (p.drewEmpty && !noLoss(false)) why = 'a dû piocher dans une bibliothèque vide';
        }
        const lx = why && fgRepls(s, 'lossExile').find(([o]) => o.ctrl === pid);
        if (lx) { const [o, , r] = lx; St().moveCard(s, o.ctrl, o.id, { zone: 'exile' }, true); p.life = r.life; L(s, pid, `${p.name} ${why}, mais §0 est exilé à la place et ses points de vie deviennent ${r.life}.`, [o.key]); p.drewEmpty = false; changed = true; continue; } // The Golden Throne
        if (why) { p.lost = true; L(s, null, `☠ ${p.name} ${why} et perd la partie.`, [], 'sys'); changed = true; fire(s, 'F:LosesGame', { pid: p.id || Object.keys(s.players).find((q) => s.players[q] === p) }); }
      }
      if (!changed) break;
    }
    const alive = living(s);
    const decks = s.order.filter((pid) => s.players[pid].deck);
    if (decks.length > 1 && alive.length === 1 && !s.winner && !cantWin(s, alive[0])) { s.winner = alive[0]; L(s, null, `🏆 ${pn(s, alive[0])} gagne la partie !`, [], 'sys'); }
    if (s.choices) s.choices = s.choices.filter((ch) => !s.players[ch.pid].lost);
    if (s.turn && s.players[s.turn.pid] && s.players[s.turn.pid].lost && alive.length && s.turn.step !== 'mulligan') { s.stack = s.stack.filter((x) => x.ctrl !== s.turn.pid); newTurn(s); }
  }

  // ---------- Tour ----------
  function enter(s, step) {
    s.fgEvt = (s.fgEvt || 0) + 1;
    // « After this phase, there is an additional combat phase » (Aurelia…) : on repart en début de combat au lieu de la 2e phase principale
    if (step === 'main2' && s.turn.extraCombat > 0) { s.turn.extraCombat--; s.combat = null; L(s, s.turn.pid, '⚔ Phase de combat supplémentaire.', [], 'combat'); step = 'bcombat';
      // « At the beginning of that combat, … » (Moraug) : le déclencheur différé du script Forge
      const delayed = s.turn.extraCombatDelayed || []; s.turn.extraCombatDelayed = [];
      for (const d of delayed) { const srcCard = s.cards[d.srcId]; if (!srcCard) continue;
        const sc2 = fgScript(s.db[srcCard.key], (s.db[srcCard.key] || {}).name);
        if (sc2 && sc2.svar[d.ref]) forgeRun(s, { kind: 'ability', trig: true, srcId: srcCard.id, key: srcCard.key, ctrl: d.ctrl, targets: [], text: '', fgRef: d.ref }, sc2, d.ref, { me: srcCard, src: srcCard, lki: [], ti: 0 });
      }
    }
    // AddPhase « … followed by an additional main phase » : la phase principale en plus passe avant la fin du tour
    else if (step === 'end' && s.turn.extraMain > 0) { s.turn.extraMain--; L(s, s.turn.pid, 'Phase principale supplémentaire.', [], 'sys'); step = 'main2'; }
    // AddPhase après la 2e phase principale : combat (puis principale) en plus avant la fin du tour
    else if (step === 'end' && s.turn.extraCombatMain > 0) { s.turn.extraCombatMain--; s.combat = null; L(s, s.turn.pid, '⚔ Phase de combat supplémentaire.', [], 'combat'); step = 'bcombat'; }
    // Radiation (marqueurs rad) : au début de la 1re phase principale, meule autant ; 1 PV perdu et 1 marqueur retiré par carte non-terrain
    if (step === 'main1' && (s.players[s.turn.pid].rad || 0) > 0) {
      const q = s.turn.pid, P2 = s.players[q]; const top = P2.zones.library.slice(0, P2.rad); mill(s, q, P2.rad);
      const k = top.filter((id) => s.cards[id] && !isType(s.db, s.cards[id], 'Land')).length;
      if (k) { if (fgForPid(s, 'GainLifeRadiation', q).length) gainLife(s, q, k); else loseLife(s, q, k); P2.rad -= k; } L(s, q, `☢ Radiation : ${pn(s, q)} meule ${top.length} carte(s), perd ${k} PV et retire ${k} marqueur(s) rad (reste ${P2.rad}).`, [], 'life');
    }
    // SkipPhase : étape de pioche / phase principale / phase de combat sautée
    const sk = s.players[s.turn.pid].skip;
    const skipNow = (k) => { const o = sk && sk[k]; if (!o) return false; if (o.turn != null) return o.turn === s.turn.n; if (!(o.n > 0)) return false; if (!--o.n) delete sk[k]; return true; };
    const SKIP = { draw: ['draw', 'main1', 'étape de pioche'], main1: ['main', 'bcombat', 'phase principale'], main2: ['main', 'end', 'phase principale'], bcombat: ['bcombat', 'main2', 'phase de combat'] };
    if (step === 'draw' && fgRepls(s, 'skipph').some(([o, q]) => fgValid(s, o, q.ValidPlayer, { pid: s.turn.pid }))) { L(s, s.turn.pid, `${pn(s, s.turn.pid)} passe son étape de pioche.`, [], 'sys'); return enter(s, 'main1'); }
    if (SKIP[step] && skipNow(SKIP[step][0])) { L(s, s.turn.pid, `${pn(s, s.turn.pid)} passe sa ${SKIP[step][2]}.`, [], 'sys'); if (step === 'bcombat') s.combat = null; return enter(s, SKIP[step][1]); }
    for (const q in s.players) if (s.players[q].lifeSeen == null) s.players[q].lifeSeen = s.players[q].life;
    s.turn.step = step; s.prio = null;
    if (s.mind && s.mind.kind === 'combat' && !['bcombat', 'attackers', 'blockers', 'fsdamage', 'damage', 'ecombat'].includes(step)) mindEnd(s);
    if (step === 'bcombat' && !(s.mind && s.mind.q === s.turn.pid)) mindStart(s, 'combat');
    emptyPools(s);
    if (step !== 'upkeep') fire(s, 'F:Phase', { step, pid: s.turn.pid });
    if (step === 'ecombat' && s.combat && s.combat.myriad) { for (const id of s.combat.myriad) if (s.cards[id] && zoneOf(s, id) === 'battlefield' && !fgStat(s, 'CantExile', { card: s.cards[id], trig: true, trigCtrl: s.cards[id].ctrl })) St().moveCard(s, s.turn.pid, id, { zone: 'exile' }, true); s.combat.myriad = []; }
    if (step === 'main1') for (const c of bfCards(s)) if (c.ctrl === s.turn.pid && sagaSc(s, c)) addCtr(s, c, 'lore', 1); // 714.3b : après l'étape de pioche
    if (step === 'main1') for (const id of s.players[s.turn.pid].zones.exile) { const c = s.cards[id]; if (c && c.paradigm && c.owner === s.turn.pid) addAsk(s, s.turn.pid, `Paradigme : lancer une copie de ${St().cardName(s, c)} sans payer son coût ?`, { op: 'paradigm', id }, c.key); }
    const act = s.turn.pid; const p = s.players[act];
    switch (step) {
      case 'untap':
        p.landsPlayed = 0; p.extraLands = 0;
        {
          // « Creatures with power 3 or greater don't untap during their controllers' untap steps » (Pierre de Meek)
          const noUntapPow = bfCards(s).map((o) => (info(s.db, o).text.match(/Creatures with power (\d+) or greater don't untap during their controllers' untap steps/i) || [])[1]).filter(Boolean).map(Number);
          // « Players can't untap more than one nonbasic land during their untap steps » (Winter Moon)
          const oneNb = bfCards(s).some((o) => info(s.db, o).statics.some((st) => st.untapOneNonbasic)); let nbDone = 0;
          for (const id of p.zones.battlefield) {
            const c = s.cards[id]; c.sick = false;
            if (c.skipUntap > 0) { c.skipUntap--; if (c.tapped) L(s, act, `§0 ne se dégage pas (effet de carte).`, [c.key], 'sys'); continue; }
            if (c.lockedBy && zoneOf(s, c.lockedBy) === 'battlefield' && s.cards[c.lockedBy].ctrl !== c.ctrl) { if (c.tapped) L(s, act, `§0 ne se dégage pas (${St().cardName(s, s.cards[c.lockedBy])}).`, [c.key], 'sys'); continue; }
            if (c.tapped && noUntapPow.length && isCreature(s.db, c) && noUntapPow.some((n) => pt(s, c).p >= n)) { L(s, act, `§0 ne se dégage pas (force ${pt(s, c).p}).`, [c.key], 'sys'); continue; }
            if (c.tapped && fgRepls(s, 'untap').some(([o, rp]) => fgValid(s, o, rp.ValidCard || 'Card', { card: c }))) { L(s, act, `§0 ne se dégage pas pendant l'étape de dégagement.`, [c.key], 'sys'); continue; }
            if (c.tapped && info(s.db, c).rmods.some((m) => m.k === 'noUntap')) { L(s, act, `§0 ne se dégage pas pendant l'étape de dégagement (il faut une capacité).`, [c.key], 'sys'); continue; }
            if (c.tapped && oneNb && /\bLand\b/.test(info(s.db, c).type) && !/\bBasic\b/.test(info(s.db, c).type)) {
              if (nbDone >= 1) { L(s, act, `§0 reste engagé : un seul terrain non-base se dégage par étape (Winter Moon).`, [c.key], 'sys'); continue; }
              nbDone++;
            }
            tapSet(s, c, false);
          }
          // « Untap CARDNAME / all artifacts you control during each other player's untap step » (Seedborn Muse, Unwinding Clock…)
          for (const o of bfCards(s)) {
            if (o.ctrl === act || o.faceDown) continue;
            for (const m of info(s.db, o).rmods) if (m.k === 'otherUntap') for (const x of m.f ? bfCards(s).filter((y) => y.ctrl === o.ctrl && matchF(s, y, m.f)) : [o]) x.tapped = false;
          }
          // Forge UntapOtherPlayer : « Untap all permanents you control during each other player's untap step » (Seedborn Muse)
          for (const x of bfCards(s)) if (x.ctrl !== act && x.tapped && !x.faceDown && fgStat(s, 'UntapOtherPlayer', { card: x })) tapSet(s, x, false);
        }
        return enter(s, 'upkeep');
      case 'upkeep':
        if (s.delayed && s.delayed.length) { const due = s.delayed.filter((d) => d.upkeep); s.delayed = s.delayed.filter((d) => !d.upkeep); for (const d of due) if (d.draw && s.players[d.pid]) { St().draw(s, d.pid, d.draw); L(s, d.pid, pn(s, d.pid) + ' pioche ' + d.draw + ' carte(s) (effet retardé de §0).', [d.key]); } }
        fire(s, 'upkeep', {}); fire(s, 'F:Phase', { step, pid: s.turn.pid });
        // Entretien cumulatif : un marqueur d'âge, puis payer le coût autant de fois, sinon sacrifier
        for (const c of bfCards(s)) { if (c.ctrl !== act || !c.echoDue) continue; c.echoDue = false; const em = info(s.db, c).text.match(/^Echo (\{[^}]+\}(?:\{[^}]+\})*)/m); if (!em) continue; // 702.30 : capacité déclenchée d'entretien
          pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: act, text: `Écho : payer ${em[1]}, sinon sacrifier ${St().cardName(s, c)}.`, cond: 'écho', op: 'echo', cost: em[1], needT: false, nT: 0 }); L(s, act, `⚡ Capacité déclenchée de §0 (écho).`, [c.key], 'trigger'); }
        for (const c of bfCards(s)) {
          if (c.ctrl !== act || c.faceDown) continue;
          const cu = info(s.db, c).rmods.find((m) => m.k === 'cumUpkeep'); if (!cu) continue;
          pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: act, text: `Entretien cumulatif : un marqueur d'âge, puis payer « ${cu.cost} » par marqueur, sinon sacrifier ${St().cardName(s, c)}.`, cond: 'entretien cumulatif', op: 'cumUp', cost: cu.cost, needT: false, nT: 0 }); L(s, act, `⚡ Capacité déclenchée de §0 (entretien cumulatif).`, [c.key], 'trigger'); // 702.24
        }
        for (const id of s.players[act].zones.exile.slice()) { const c = s.cards[id]; if (!c || !c.rebound) continue; c.rebound = false; pushItem(s, { kind: 'ability', trig: true, srcId: null, key: c.key, ctrl: act, text: `Rebond : tu peux lancer ${St().cardName(s, c)} depuis l'exil sans payer son coût.`, cond: 'rebond', op: 'rebound', cid: id, needT: false, nT: 0 }); L(s, act, `⚡ Capacité déclenchée de §0 (rebond).`, [c.key], 'trigger'); } // 702.88 : capacité déclenchée retardée
        // Suspension : capacité déclenchée d'entretien (retirer un marqueur temps), sur la pile
        for (const id of p.zones.exile.slice()) {
          const c = s.cards[id]; if (!c || !c.suspended) continue;
          pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: act, text: 'Retirer un marqueur temps', cond: 'suspension', op: 'suspTick', needT: false, nT: 0 });
        }
        if (s.initiative === act) { L(s, act, `${p.name} a l’initiative : il s’aventure dans l’Undercity.`, [], 'sys'); venture(s, act, 'undercity'); }
        return startPrio(s);
      case 'draw': {
        const noDraw = s.firstNoDraw != null ? s.firstNoDraw : living(s).length === 2;
        if (s.turn.n === 1 && noDraw) L(s, act, `${p.name} ne pioche pas au premier tour (partie à 2 joueurs).`, [], 'sys');
        else { const k = St().draw(s, act, 1); if (k) L(s, act, `${p.name} pioche une carte (étape de pioche).`); }
        fire(s, 'draw', {});
        return startPrio(s);
      }
      case 'main1': {
        // effets retardés « at the beginning of your next main phase » (Mana Drain)
        if (s.delayed && s.delayed.some((d) => d.main1)) {
          const due = s.delayed.filter((d) => d.main1 && d.pid === s.turn.pid);
          if (due.length) { s.delayed = s.delayed.filter((d) => !due.includes(d));
            for (const d of due) { addMana(s, d.pid, Array(d.mana || 0).fill('C'), null); L(s, d.pid, `${d.mana} mana incolore ajouté (effet retardé de §0).`, [d.key]); } } }
        // Marqueurs rad : meule autant de cartes ; pour chaque carte non-terrain meulée, perd 1 PV et retire un marqueur rad
        const rp = s.players[act]; const rad = (rp.pc && rp.pc.rad) || 0;
        if (rad > 0) {
          const ids = rp.zones.library.slice(0, rad); mill(s, act, rad);
          const nl = ids.filter((id) => s.cards[id] && !isType(s.db, s.cards[id], 'Land')).length;
          loseLife(s, act, nl); rp.pc.rad = Math.max(0, rad - nl);
          L(s, act, `☢ ${pn(s, act)} meule ${ids.length} carte(s) (marqueurs rad) : ${nl} non-terrain(s) → perd ${nl} PV et retire ${nl} marqueur(s) rad (reste ${rp.pc.rad}).`, [], 'sys');
        }
        fire(s, 'main1', {}); return startPrio(s);
      }
      case 'bcombat': fire(s, 'combat', {}); return startPrio(s);
      case 'attackers': {
        s.combat = { attackers: {}, blockers: {}, pw: {}, declared: false, pending: [] };
        if (!p.zones.battlefield.some((id) => canAttack(s, s.cards[id]))) { s.combat = null; return enter(s, 'main2'); }
        // « Passer le tour » : pas d'attaque.
        if (p.skipTurn === s.turn.n) { L(s, act, `${p.name} n'attaque pas.`); s.combat = null; return enter(s, 'main2'); }
        return; // en attente de la déclaration
      }
      case 'blockers': {
        const defs = [...new Set(Object.values(s.combat.attackers))];
        if (!defs.length) return enter(s, 'ecombat');
        s.combat.pending = defs.filter((d) => s.players[d].zones.battlefield.some((id) => canBlockAny(s, s.cards[id], d)));
        if (!s.combat.pending.length) { L(s, null, 'Aucun bloqueur possible.', [], 'sys'); return startPrio(s); }
        return; // en attente des bloqueurs
      }
      case 'fsdamage':
        if (!s.combat || !combatants(s).some((c) => { const k = kwOf(s, c); return k['first strike'] || k['double strike']; })) return enter(s, 'damage');
        if (asUnblAsk(s, true)) return; combatDamage(s, true); return startPrio(s);
      case 'damage':
        if (!s.combat || !Object.keys(s.combat.attackers).length) return enter(s, 'ecombat');
        if (asUnblAsk(s, false)) return; combatDamage(s, false); return startPrio(s);
      case 'ecombat':
        for (const id of (s.combat && s.combat.ringSac) || []) { const b = s.cards[id]; if (!b || zoneOf(s, id) !== 'battlefield' || fgStat(s, 'CantSacrifice', { card: b })) continue; St().moveCard(s, b.ctrl, id, { zone: 'graveyard' }, true); L(s, b.ctrl, `${pn(s, b.ctrl)} sacrifie §0 (l'Anneau).`, [b.key]); fire(s, 'F:Sacrificed', { pid: b.ctrl, card: b }); }
        return startPrio(s);
      case 'main2': s.combat = null; return startPrio(s);
      case 'end':
        for (const c of bfCards(s).slice()) { // « exile it at the beginning of the next end step » (Molten Echoes)
          if (!c.eotExile) continue; const who = c.owner; c.eotExile = false;
          St().moveCard(s, who, c.id, { zone: 'exile' }, true);
          L(s, who, `§0 est exilé(e) à la fin du tour.`, [c.key], 'sys');
        }
        // « Return that creature to its owner's hand at the beginning of the next end step » (Zara)
        for (const c of bfCards(s).slice()) {
          if (!c.eotHome) continue;
          const who = c.eotHome; c.eotHome = null;
          St().moveCard(s, who, c.id, { zone: 'hand' }, true);
          L(s, who, `§0 retourne dans la main de son propriétaire (fin de tour).`, [c.key], 'sys');
        }
        fire(s, 'end', {});
        if (s.castLock) s.castLock = s.castLock.filter((x) => !(s.turn && s.turn.pid === x.untilPid && s.turn.n > x.turnN));
        // Impending : un marqueur temps en moins à chaque fin de tour ; au dernier, la carte redevient une créature
        for (const c of bfCards(s).slice()) {
          if (!c.impending || !s.cards[c.id]) continue;
          const n = Math.max(0, (c.counters.time || 0) - 1); c.counters.time = n;
          if (n === 0) { c.impending = false; c.tyMod = null; L(s, c.ctrl, `§0 n'a plus de marqueur temps : c'est de nouveau une créature.`, [c.key]); }
          else L(s, c.ctrl, `§0 perd un marqueur temps (${n} restant(s)).`, [c.key]);
        }
        // Effets retardés « at the beginning of the next end step » : renvoyer une carte (Coursier escouflenfer…)
        if (s.delayed && s.delayed.some((d) => d.end)) {
          const due = s.delayed.filter((d) => d.end); s.delayed = s.delayed.filter((d) => !d.end);
          for (const d of due) {
            if (d.untap) { // « au début de la prochaine étape de fin, dégage jusqu'à N terrains »
              const lands = s.players[d.pid].zones.battlefield.map((id) => s.cards[id]).filter((c) => c && c.ctrl === d.pid && c.tapped && isType(s.db, c, 'Land')).slice(0, d.untap);
              for (const c of lands) c.tapped = false;
              L(s, d.pid, `${lands.length} terrain(s) dégagé(s) (effet retardé de §0).`, [d.key]); continue;
            }
            const c = s.cards[d.id]; if (!c || zoneOf(s, d.id) !== d.from) continue;
            St().moveCard(s, c.owner, d.id, { zone: d.to }, true);
            if (d.to === 'graveyard') { L(s, c.owner, `§0 est sacrifié (effet retardé de §1).`, [c.key, d.key]); continue; }
            L(s, c.owner, `§0 retourne ${d.to === 'command' ? 'dans la zone de commandement' : d.to === 'hand' ? 'dans la main de son propriétaire' : d.to === 'battlefield' ? 'sur le champ de bataille' : 'en ' + d.to} (effet retardé de §1).`, [c.key, d.key]);
          }
        }
        if (s.monarch && s.players[s.monarch] && !s.players[s.monarch].lost) { const k = St().draw(s, s.monarch, 1); if (k) L(s, s.monarch, `👑 ${pn(s, s.monarch)} est le monarque : il pioche une carte.`, [], 'sys'); }
        return startPrio(s);
      case 'cleanup': {
        const rm = ruleMods(s, act);
        const over = rm.nomax ? 0 : p.zones.hand.length - rm.maxHand;
        if (over > 0) { addChoice(s, act, 'discard', over, null, `maximum ${rm.maxHand} cartes en main`, 'cleanup'); return; }
        return finishCleanup(s);
      }
    }
  }
  function finishCleanup(s) {
    for (const c of bfCards(s)) if (c.ctrlTmp && c.ctrlTmp.length) { const keep = c.ctrlTmp.filter((x) => !(x.eot || (x.next && s.turn.pid === x.by && s.turn.n > x.n))); if (keep.length !== c.ctrlTmp.length) ctrlBack(s, c, keep); }
    for (const c of bfCards(s)) { if (c.grantTmp) c.grantTmp = null; if (c.cloneEot) { c.cloneEot = false; c.copyOf = null; c.permKw = null; } if (c.animT) { c.animT = false; c.anim = null; c.permKw = null; } if (!fgStat(s, 'NoCleanupDamage', { card: c })) c.damage = 0; c.dt = false; c.mods = []; c.kwTemp = {}; c.crewed = false; c.bkTxt = null; c.regen = 0; c.prevShield = 0; if (c.anim && c.anim.eot) c.anim = null; if (c.cloneEot) { c.copyOf = null; c.cloneEot = false; } }
    for (const q of s.order) if (s.players[q]) { s.players[q].prevShield = 0; s.players[q].srcShields = []; }
    s.combat = null;
    newTurn(s);
  }
  // Jour / nuit (Forge DayTime) : s.dayTime ; jour-lié / nuit-lié = face avant / arrière
  const isDaybound = (s, c) => { const d = s.db[c.key] || {}; return /\bDaybound\b/.test(((d.faces || [])[0] || d).text || ''); };
  function setDay(s, v) {
    if (!v || s.dayTime === v) return; s.dayTime = v; L(s, null, v === 'Day' ? '☀ Il fait jour.' : '🌙 Il fait nuit.', [], 'sys');
    for (const c of bfCards(s)) if (isDaybound(s, c) && !!c.back !== (v === 'Night')) { c.back = v === 'Night'; fire(s, 'F:Transformed', { card: c, pid: c.ctrl }); }
    fire(s, 'F:DayTimeChanges', {});
  }
  // 722 : contrôler un autre joueur pendant son prochain tour (ou sa prochaine phase de combat)
  // Sources choisissables : permanents et sorts sur la pile (filtre de couleur facultatif)
  function srcCands(s, me, spec, col) { const out = [];
    for (const c of bfCards(s)) out.push(c); for (const it of s.stack || []) if (it.cardId && s.cards[it.cardId]) out.push(s.cards[it.cardId]);
    return out.filter((c) => (!col || permColors(s, c).includes(col)) && (!spec || fgValid(s, me, spec.replace(/,?Emblem[^,]*/g, '') || 'Card', { card: c }))).map((c) => c.id); }
  function srcPick(s, pid, me, ids, then) { if (!ids.length) { L(s, pid, `Aucune source à choisir (§0).`, [me.key]); return false; }
    addPick(s, pid, `${St().cardName(s, me)} : choisis une source`, ids, then, me.key, 0, ids.map((x) => St().cardName(s, s.cards[x]) + (zoneOf(s, x) === 'battlefield' ? '' : ' (pile)'))); return true; }
  // Bouclier : la prochaine fois que cette source infligerait des blessures à ce joueur ce tour-ci, elles sont prévenues (et éventuellement renvoyées)
  function srcShield(s, pid, srcId, from, reflect) { const P = s.players[pid]; if (!P || !s.cards[srcId]) return;
    P.srcShields = (P.srcShields || []).concat({ srcId, from, reflect: !!reflect, n: s.turn ? s.turn.n : 0 });
    L(s, pid, `🛡 La prochaine fois que §0 infligerait des blessures à ${pn(s, pid)} ce tour-ci, elles seront prévenues.`, [s.cards[srcId].key]); }
  // Fusion : exiler les deux cartes (qu'on possède et contrôle), puis elles reviennent ensemble comme la carte fusionnée
  function meldDo(s, pid, me, into, pName, sName, tapped, attacking) {
    const mine = (nm) => bfCards(s).find((o) => o.ctrl === pid && o.owner === pid && info(s.db, o).name === nm && !o.token);
    const A = mine(pName), B = mine(sName); if (!A || !B) return;
    const def = attacking && s.combat ? (s.combat.attackers[A.id] != null ? s.combat.attackers[A.id] : s.combat.attackers[B.id]) : null;
    St().moveCard(s, pid, A.id, { zone: 'exile' }, true); St().moveCard(s, pid, B.id, { zone: 'exile' }, true);
    L(s, pid, `${pn(s, pid)} exile §0 et §1 pour les fusionner.`, [A.key, B.key]);
    if (zoneOf(s, A.id) !== 'exile' || zoneOf(s, B.id) !== 'exile') return; // 701.42c : une des deux a quitté l'exil, pas de fusion
    const md = [A, B].map((o) => (s.db[o.key] || {}).meld).find((m) => m && m.name === into);
    if (!md) { L(s, pid, `Fusion en « ${into} » : les données de la carte fusionnée manquent (recharger le deck) ; les cartes restent en exil.`, [A.key, B.key], 'warn'); return; }
    const mk = 'meld:' + A.key; const alt = String((s.db[A.key] || {}).forge || '').split(/^ALTERNATE$/m)[1] || '';
    s.db[mk] = Object.assign({}, md.data, { key: mk, forge: alt.trim() || null, layout: 'normal', faces: null });
    const ex = s.players[B.owner].zones.exile; const j = ex.indexOf(B.id); if (j >= 0) ex.splice(j, 1);
    A.meldPend = mk; A.mutU = [B.id]; B.ctrl = pid;
    St().moveCard(s, pid, A.id, { zone: 'battlefield', pid }, true);
    if (tapped) A.tapped = true; if (attacking && s.combat && def != null) { s.combat.attackers[A.id] = def; A.atkTurn = s.turn.n; }
    L(s, pid, `§0 et §1 fusionnent en « ${into} ».`, [A.key, B.key]); }
  // Fin d'un contrôle temporaire : le dernier effet encore actif décide, sinon le propriétaire (613.1b, ordre chronologique)
  function ctrlBack(s, c, keep) { c.ctrlTmp = keep; const last = keep[keep.length - 1]; const q = last ? last.by : c.owner; if (c.ctrl !== q && s.players[q]) { c.ctrl = q; L(s, q, `${pn(s, q)} reprend le contrôle de §0.`, [c.key]); } }
  function mindAdd(s, by, q, kind, key) { if (!s.players[q] || q === by) return; (s.mindNext = s.mindNext || []).push({ q, by, kind });
    L(s, by, `🧠 ${pn(s, by)} contrôlera ${pn(s, q)} pendant ${kind === 'combat' ? 'sa prochaine phase de combat' : 'son prochain tour'}.`, key ? [key] : [], 'sys'); }
  function mindStart(s, kind) { const q = s.turn.pid; const k = (s.mindNext || []).map((x, j) => [x, j]).filter(([x]) => x.q === q && x.kind === kind).pop(); if (!k) return; // le dernier effet créé l'emporte (722.4)
    s.mindNext = s.mindNext.filter((x) => !(x.q === q && x.kind === kind)); if (!s.players[k[0].by] || s.players[k[0].by].lost) return;
    s.mind = { q, by: k[0].by, kind, active: true, tn: s.turn.n }; L(s, k[0].by, `🧠 ${pn(s, k[0].by)} contrôle ${pn(s, q)} ${kind === 'combat' ? 'pendant cette phase de combat' : 'pendant ce tour'}.`, [], 'sys'); }
  function mindEnd(s) { if (!s.mind) return; L(s, s.mind.by, `🧠 ${pn(s, s.mind.q)} reprend le contrôle de ses décisions.`, [], 'sys'); s.mind = null; }
  function newTurn(s) {
    const L2 = living(s); if (!L2.length) { s.prio = null; return; }
    // Tours supplémentaires : le dernier ajouté est joué en premier
    const noXT = (q) => fgRepls(s, 'xturn').some(([o, rp]) => fgValid(s, o, rp.ValidPlayer, { pid: q }));
    while ((s.extraTurns || []).length && (!L2.includes(s.extraTurns[s.extraTurns.length - 1]) || noXT(s.extraTurns[s.extraTurns.length - 1]))) { const q = s.extraTurns.pop(); if (L2.includes(q)) L(s, q, `${pn(s, q)} ne peut pas jouer de tour supplémentaire.`, [], 'sys'); }
    if (s.dayTime && s.turn) { const P0 = s.players[s.turn.pid]; const k0 = P0 && P0.castT && P0.castT.n === s.turn.n ? P0.castT.k : 0; if (s.dayTime === 'Day' && !k0) setDay(s, 'Night'); else if (s.dayTime === 'Night' && k0 >= 2) setDay(s, 'Day'); }
    const next = (s.extraTurns || []).length ? s.extraTurns.pop() : nextLiving(s, s.turn.pid);
    for (const pid of s.order) if (s.players[pid].skipTurn) s.players[pid].skipTurn = 0;
    for (const c of bfCards(s)) if (c.unearthed) { St().moveCard(s, c.ctrl, c.id, { zone: 'exile' }, true); L(s, c.ctrl, `§0 (exhumé) est exilé.`, [c.key]); }
    // Fin des permissions « ce tour-ci » / « jusqu'à la fin de ton prochain tour »
    const old = s.turn;
    for (const id in s.cards) {
      const mp = s.cards[id] && s.cards[id].mayPlay; if (!mp || mp.until == null) continue;
      if ((mp.until === 'turn' && old.n >= mp.n) || (mp.until === 'next' && old.pid === mp.pid && old.n > mp.n) || (mp.until === 'yourTurn' && next === mp.pid)) s.cards[id].mayPlay = null;
    }
    if (s.fgEmb) s.fgEmb = s.fgEmb.filter((id) => { const e = s.cards[id] && s.cards[id].emblem; return e && !((e.until === 'turn' && old.n >= e.n) || (e.until === 'next' && old.pid === s.cards[id].ctrl && old.n > e.n) || (e.until === 'yourTurn' && next === s.cards[id].ctrl)); });
    if (s.fgEff) s.fgEff = s.fgEff.filter((e) => !(e.until === 'turn' && old.n >= e.n) && !(e.until === 'next' && old.pid === e.pid && old.n > e.n) && !(e.until === 'yourTurn' && next === e.pid));
    for (const c of bfCards(s)) if (c.lmods) { c.lmods = c.lmods.filter((e) => !(e.until === 'next' && old.pid === e.pid && old.n > e.n) && !(e.until === 'yourTurn' && next === e.pid)); if (!c.lmods.length) c.lmods = null; }
    if (s.mind) mindEnd(s);
    s.turn = { pid: next, n: s.turn.n + 1, step: 'untap' };
    mindStart(s, 'turn');
    L(s, null, `— Tour ${s.turn.n} : ${pn(s, next)} —`, [], 'turn');
    fire(s, 'F:TurnBegin', { pid: next });
    for (const c of bfCards(s)) { if ((c.goads || []).length) c.goads = c.goads.filter((g) => g.by !== next); if (c.detained && c.detained.by === next) c.detained = null; } // provocation : jusqu'au prochain tour de celui qui provoque
    // Protection de Teferi : fin au début du tour suivant du joueur ; ses permanents reviennent (phasing)
    const np = s.players[next];
    if (np.lifeLock || np.protAll) { np.lifeLock = null; np.protAll = false; L(s, next, `La protection de ${pn(s, next)} prend fin.`, [], 'sys'); }
    const back = np.zones.battlefield.filter((id) => s.cards[id] && s.cards[id].phased);
    if (back.length) { for (const id of back) s.cards[id].phased = false; L(s, next, `${back.length} permanent(s) de ${pn(s, next)} reviennent (phasing).`, [], 'sys'); }
    enter(s, 'untap');
  }
  function advance(s) {
    const i = STEPS.indexOf(s.turn.step);
    if (i < 0 || s.turn.step === 'cleanup') return enter(s, 'cleanup');
    enter(s, STEPS[i + 1]);
  }

  function pass(s, pid) {
    if (!s.prio || s.prio.pid !== pid || pending(s)) return;
    const L2 = living(s);
    if (!s.prio.passed.includes(pid)) s.prio.passed.push(pid);
    if (L2.every((q) => s.prio.passed.includes(q))) {
      if (s.stack.length) { resolveTop(s); sba(s); startPrio(s); }
      else advance(s);
    } else s.prio.pid = nextLiving(s, pid);
  }

  function shouldAutoPass(s, pid) {
    const p = s.players[pid];
    if (!p || p.lost || !p.deck) return true;
    if (s.stack.some((x) => x.ctrl === pid && x.needT)) return false;
    const mode = p.pmode || 'auto';
    // « Ne pas m'arrêter quand un adversaire joue » : ce que jouent les adversaires se résout sans rien me demander
    // « Partout » : on s'arrête à chaque changement de priorité
    if (mode === 'full') return s.stack.length ? false : p.skipTurn === s.turn.n;
    // « Auto » : on ne s'arrête que si on peut faire quelque chose
    if (s.stack.length) {
      const top = s.stack[s.stack.length - 1];
      if (top.ctrl === pid) return true; // son propre sort : on le laisse se résoudre
      return !canDoSomething(s, pid); // un sort adverse : arrêt si on peut répondre
    }
    if (p.skipTurn === s.turn.n) return true;
    // Pile vide : aux moments utiles seulement (phases principales et après les bloqueurs pour le joueur actif,
    // après les bloqueurs et à l'étape de fin pour les autres), et seulement si on a quelque chose de jouable.
    const at = pid === s.turn.pid ? ['main1', 'main2', 'blockers'] : ['blockers', 'end'];
    if (!at.includes(s.turn.step)) return true;
    if (pid === s.turn.pid && /^main[12]$/.test(s.turn.step)) return false; // son propre tour ne se termine jamais tout seul : arrêt aux phases principales même sans rien de jouable
    return !canDoSomething(s, pid);
  }
  // Mode « auto » : le joueur a-t-il quelque chose à faire maintenant (sort, terrain, capacité hors mana, carte hors main) ?
  function canDoSomething(s, pid) {
    const p = s.players[pid]; if (!p) return false;
    try {
      for (const id of p.zones.hand) if (castCheck(s, pid, id, {}).ok) return true;
      for (const id of p.zones.command || []) if (castCheck(s, pid, id, {}).ok) return true;
      for (const id of p.zones.battlefield) {
        const c = s.cards[id]; if (!c || c.ctrl !== pid || c.faceDown) continue;
        const acts = info(s.db, c).acts;
        for (let i = 0; i < acts.length; i++) if (!acts[i].mana && activateCheck(s, pid, id, i, {}).ok) return true;
      }
      for (const a of altPlays(s, pid)) for (const w of a.ways) if (w.special ? specialCheck(s, pid, a.id, w.alt).ok : castCheck(s, pid, a.id, { alt: w.alt, half: w.half }).ok) return true;
    } catch (e) { return true; } // dans le doute, on s'arrête
    return false;
  }
  function autoLoop(s) {
    for (let k = 0; k < 400; k++) {
      if (!s.prio || pending(s)) return;
      const h = s.prio.pid;
      if (!shouldAutoPass(s, h)) return;
      pass(s, h);
      sba(s);
    }
  }

  // ---------- Combat ----------
  function canAttack(s, c) {
    if (!c || !c.key || !isCreature(s.db, c) || c.tapped) return false;
    const k = kwOf(s, c);
    if (k.defender && !k.attackDef && !fgStat(s, 'CanAttackDefender', { card: c })) return false;
    if (c.sick && !k.haste) return false;
    if (c.detained || fgStat(s, 'CantAttack', { card: c })) return false;
    return true;
  }
  function canBlockAny(s, c, pid) { return c && c.key && c.ctrl === pid && isCreature(s.db, c) && !c.tapped && !kwOf(s, c).cantBlock && !c.detained && !fgStat(s, 'CantBlock', { card: c }); }
  // Ce bloqueur peut-il bloquer cet attaquant (vol / portée, imblocable) ?
  const splitSec = (s) => (s.stack || []).some((x) => x.kind === 'spell' && x.cardId && s.cards[x.cardId] && kwOf(s, s.cards[x.cardId])['split second']); // 702.61
  function canBlockAtt(s, b, at) {
    const ak = kwOf(s, at), bk = kwOf(s, b); const art = () => isType(s.db, b, 'Artifact'), bc = () => permColors(s, b);
    if (ak.fear && !(art() || bc().includes('B'))) return false; // peur : bloquée seulement par des créatures artefacts et/ou noires
    if (ak.intimidate && !(art() || permColors(s, at).some((x) => bc().includes(x)))) return false;
    if (ringLvl(s, at) >= 1 && pt(s, b).p > pt(s, at).p) return false; // porteur de l'Anneau
    if (ak.skulk && pt(s, b).p > pt(s, at).p) return false; // furtivité (702.118)
    if (!!ak.shadow !== !!bk.shadow) return false; // ombre (702.28)
    if (ak.horsemanship && !bk.horsemanship) return false; // équitation (702.31)
    for (const k in ak) { const w = k.startsWith('walk:') && k.slice(5); if (!w) continue; // traversée : le défenseur contrôle un tel terrain
      if (bfCards(s).some((o) => o.ctrl === b.ctrl && isType(s.db, o, 'Land') && (/ land$/.test(w) ? isType(s.db, o, w.split(' ')[0] === 'nonbasic' ? 'Land' : w.split(' ')[0][0].toUpperCase() + w.split(' ')[0].slice(1)) && (w !== 'nonbasic land' || !isType(s.db, o, 'Basic')) : isType(s.db, o, w[0].toUpperCase() + w.slice(1))))) return false; }
    return !ak.unblockable && !(ak.flying && !(bk.flying || bk.reach)) && !fgNoBlock(s, b, at) && !protects(s, at, b);
  }
  // Statiques Forge CantBlockBy : « … can't be blocked by creatures with power 3 or greater »
  function fgNoBlock(s, b, at) {
    for (const o of bfCards(s)) for (const st of info(s.db, o).statics) {
      if (st.scope !== 'fgcb') continue; const p = st.fg;
      if (fgValid(s, o, p.ValidAttacker, { card: at }) && (!p.ValidBlocker || fgValid(s, o, p.ValidBlocker, { card: b })) && fgCond(s, o, st.sc, p, { ctrl: o.ctrl }, { me: o, src: o, lki: [] })) return true;
    }
    return false;
  }
  function combatants(s) {
    if (!s.combat) return [];
    return [...Object.keys(s.combat.attackers), ...Object.keys(s.combat.blockers)].map((id) => s.cards[id]).filter((c) => c && zoneOf(s, c.id) === 'battlefield');
  }
  // Nombre de créatures qu'un bloqueur peut bloquer (Wall of Glare : « any number », « an additional creature »)
  function blockCap(s, b) {
    const t = (b && b.key && info(s.db, b).text) || '';
    const fs = b && b.key ? fgAff(s, 'fgblk', b) : []; // statiques Forge CanBlockAny / CanBlockAmount (509.1a : les capacités s'additionnent)
    if (/can block any number of creatures/i.test(t) || fs.some(([, st]) => st.fg.CanBlockAny === 'True')) return 99;
    const m = t.match(/can block an additional (?:(one|two|three|four|five|six|seven|eight|nine|ten|\d+) )?creatures?/i);
    const own = m && !fs.some(([o]) => o.id === b.id) ? (m[1] ? (NUM[m[1].toLowerCase()] || parseInt(m[1], 10) || 1) : 1) : 0;
    return 1 + own + fs.reduce((a, [, st]) => a + (+st.fg.CanBlockAmount || 0), 0);
  }
  // Attaquants bloqués par ce bloqueur (le 1er dans blockers, les suivants dans extra)
  function blockedBy(s, bid) { const cb = s.combat; return cb && cb.blockers[bid] ? [cb.blockers[bid], ...((cb.extra || {})[bid] || [])] : []; }
  function blockersOf(s, aid) { return Object.keys(s.combat.blockers).filter((b) => blockedBy(s, b).includes(aid)); }

  // Forge AssignCombatDamageAsUnblocked (Thorn Elemental, Indomitable Might) : choix demandé avant les blessures (Optional)
  function asUnblAsk(s, first) {
    const cb = s.combat; const st = fgStatsAll(s, 'AssignCombatDamageAsUnblocked'); if (!cb || !st.length) return false; cb.asUnbl = cb.asUnbl || {}; let n = 0;
    for (const aid of Object.keys(cb.attackers)) {
      const a = s.cards[aid]; const key = (first ? 'f' : 'r') + aid; if (!a || key in cb.asUnbl || !cb.blocked || !cb.blocked[aid] || zoneOf(s, aid) !== 'battlefield') continue;
      const k = kwOf(s, a); if (first ? !(k['first strike'] || k['double strike']) : (k['first strike'] && !k['double strike'])) continue;
      const hit = st.filter(([o, p]) => fgValid(s, o, p.ValidCard, { card: a })); if (!hit.length) continue;
      if (hit.some(([, p]) => p.Optional !== 'True')) { cb.asUnbl[key] = true; continue; }
      cb.asUnbl[key] = null; n++;
      addAsk(s, a.ctrl, `${St().cardName(s, a)} : attribuer ses blessures de combat comme si elle n'était pas bloquée ?`, { op: 'fgAsUnbl', key, first }, a.key);
    }
    return n > 0;
  }
  function combatDamage(s, first) {
    const cb = s.combat; const hits = [];
    const deals = (c) => {
      const k = kwOf(s, c);
      if (first) return k['first strike'] || k['double strike'];
      return !(k['first strike'] && !k['double strike']) || !cb.fsDone;
    };
    for (const aid of Object.keys(cb.attackers)) {
      const a = s.cards[aid]; if (!a || zoneOf(s, aid) !== 'battlefield' || !deals(a)) continue;
      const k = kwOf(s, a);
      const dmgOf = (c) => { const v = pt(s, c); return Math.max(0, kwOf(s, c).toughDmg || toughDmgStatic(s, c) || fgStat(s, 'CombatDamageToughness', { card: c }) ? v.t : v.p); };
      let dmg = dmgOf(a);
      const pwId = cb.pw && cb.pw[aid];
      const defT = pwId && zoneOf(s, pwId) === 'battlefield' ? { id: pwId } : { pid: cb.attackers[aid] };
      if (pwId && !defT.pid && false) continue;
      const bl = blockersOf(s, aid).map((id) => s.cards[id]).filter((b) => b && zoneOf(s, b.id) === 'battlefield');
      if (!cb.blocked || !cb.blocked[aid] || (cb.asUnbl && cb.asUnbl[(first ? 'f' : 'r') + aid])) { if (!(pwId && !defT.id)) hits.push([a, defT, dmg]); continue; }
      if (!bl.length) { if (k.trample) hits.push([a, defT, dmg]); continue; }
      for (let j = 0; j < bl.length && dmg > 0; j++) {
        const b = bl[j];
        const lethal = k.deathtouch ? 1 : Math.max(0, pt(s, b).t - (b.damage || 0));
        const last = j === bl.length - 1;
        const give = last && !k.trample ? dmg : Math.min(dmg, lethal);
        if (give > 0) hits.push([a, { id: b.id }, give]);
        dmg -= give;
      }
      if (dmg > 0 && k.trample) hits.push([a, defT, dmg]);
    }
    for (const bid of Object.keys(cb.blockers)) {
      const b = s.cards[bid];
      if (!b || zoneOf(s, bid) !== 'battlefield' || !deals(b)) continue;
      const as = blockedBy(s, bid).map((id) => s.cards[id]).filter((a) => a && zoneOf(s, a.id) === 'battlefield');
      let dmg = Math.max(0, kwOf(s, b).toughDmg || toughDmgStatic(s, b) || fgStat(s, 'CombatDamageToughness', { card: b }) ? pt(s, b).t : pt(s, b).p);
      // Plusieurs attaquants bloqués : blessures mortelles à chacun dans l'ordre, le reste au dernier
      for (let j = 0; j < as.length && dmg > 0; j++) {
        const a = as[j]; const lethal = kwOf(s, b).deathtouch ? 1 : Math.max(0, pt(s, a).t - (a.damage || 0));
        const give = j === as.length - 1 ? dmg : Math.min(dmg, lethal);
        if (give > 0) hits.push([b, { id: a.id }, give]);
        dmg -= give;
      }
    }
    const toPlayer = [];
    // Journal : une ligne par attaquant (ses blessures + celles que ses bloqueurs lui infligent)
    const fmt = (src, tgt, n, R) => { R.push(src.key); const a = '§' + (R.length - 1); if (tgt.pid) return `${a} → ${pn(s, tgt.pid)} : ${n}`; R.push(s.cards[tgt.id] ? s.cards[tgt.id].key : ''); return `${a} → §${R.length - 1} : ${n}`; };
    const lines = []; const used = new Set();
    for (const aid of Object.keys(cb.attackers)) {
      const R = []; const ps = [];
      hits.forEach((h, i) => { if (used.has(i) || h[2] <= 0 || (h[0].id !== aid && h[1].id !== aid)) return; used.add(i); ps.push(fmt(h[0], h[1], h[2], R)); });
      if (ps.length) lines.push([ps.join(' · '), R]);
    }
    hits.forEach((h, i) => { if (!used.has(i) && h[2] > 0) { const R = []; lines.push([fmt(h[0], h[1], h[2], R), R]); } });
    // Détail des points de vie : blessures reçues et lien de vie
    const lifeBefore = {}; for (const pid of Object.keys(s.players)) lifeBefore[pid] = s.players[pid].life;
    const delta = {};
    for (const [src, tgt, n] of hits) {
      if (n <= 0) continue; const k = kwOf(s, src);
      if (tgt.pid) { toPlayer.push(src); if (!k.infect) (delta[tgt.pid] = delta[tgt.pid] || []).push({ n: -n, key: src.key }); }
      if (k.lifelink) (delta[src.ctrl] = delta[src.ctrl] || []).push({ n, key: src.key, ll: true });
    }
    if (s.fog === s.turn.n) { hits.length = 0; L(s, null, '🛡 Toutes les blessures de combat sont prévenues ce tour-ci.', [], 'combat'); }
    // « Prevent all combat damage that would be dealt to you this turn » (Bouclier d'encre) : prévention par joueur
    if (s.fogP && s.fogP.n === s.turn.n && hits.length) {
      let prev = 0; const keep = [];
      for (const h of hits) { const [src, tgt, n] = h; if (n > 0 && tgt.pid && tgt.pid === s.fogP.pid) { prev += n; continue; } keep.push(h); }
      hits.length = 0; hits.push(...keep);
      if (prev) {
        L(s, s.fogP.pid, `🛡 ${prev} blessure(s) de combat prévenue(s) pour ${pn(s, s.fogP.pid)}.`, [], 'combat');
        if (s.fogP.make) { makeTokens(s, s.fogP.make.ctrl, s.fogP.make.data, prev); L(s, s.fogP.make.ctrl, `${prev} jeton(s) créé(s) par les blessures prévenues.`, [], 'sys'); }
      }
    }
    // « … by non-Spider creatures » (Arachnogenèse) : seules les créatures du type gardent leurs blessures
    if (s.fogF && s.fogF.n === s.turn.n && hits.length) {
      const keep = hits.filter(([src]) => isType(s.db, src, s.fogF.notType));
      if (keep.length !== hits.length) { hits.length = 0; hits.push(...keep); L(s, null, `🛡 Blessures de combat des créatures autres que ${s.fogF.notType} prévenues ce tour-ci.`, [], 'combat'); }
    }
    for (const [src, tgt, n] of hits) if (n > 0) dealDamage(s, src, src.ctrl, tgt, n, true);
    // « Whenever one or more creatures deal combat damage to a player / to CARDNAME » : une fois par cible
    { const by = new Map(); for (const [src, tgt, n] of hits) { if (n <= 0) continue; const k = tgt.pid ? 'p:' + tgt.pid : tgt.id; if (!by.has(k)) by.set(k, { tgt, srcs: [], n: 0 }); by.get(k).srcs.push(src); by.get(k).n += n; }
      const bs = new Map(); for (const [src, , n] of hits) if (n > 0) bs.set(src, (bs.get(src) || 0) + n);
      for (const [src, n] of bs) fire(s, 'F:DamageDealtOnce', { card: src, dmg: n, combat: true });
      for (const { tgt, srcs, n } of by.values()) fire(s, 'F:DamageDoneOnce', { card: srcs[0], srcs, other: tgt.id ? s.cards[tgt.id] : null, pid: tgt.pid || null, dmg: n, combat: true }); }
    // Blessures de combat au monarque / au joueur qui a l'initiative : on les lui prend.
    for (const [src, tgt, n] of hits) {
      if (n <= 0 || !tgt.pid || src.ctrl === tgt.pid) continue;
      if (s.monarch === tgt.pid) setMonarch(s, src.ctrl);
      if (s.initiative === tgt.pid) takeInitiative(s, src.ctrl);
    }
    if (first) cb.fsDone = true;
    if (!lines.length) L(s, null, `⚔ Blessures de combat${first ? ' (initiative)' : ''} : aucune.`, [], 'combat');
    else {
      L(s, null, `⚔ Blessures de combat${first ? ' (initiative)' : ''} :`, [], 'combat');
      for (const [msg, R] of lines) L(s, null, `• ${msg}`, R, 'combat');
    }
    for (const pid of living(s)) {
      const p = s.players[pid]; const ds = delta[pid] || []; const pois = p.poison ? `, ${p.poison} poison` : '';
      if (!ds.length) { L(s, null, `${p.name} : ${p.life} PV${pois}.`, [], 'life'); continue; }
      const R = []; let sum = lifeBefore[pid];
      const terms = ds.map((d) => { sum += d.n; R.push(d.key); return `${d.n < 0 ? '−' : '+'} ${Math.abs(d.n)} (§${R.length - 1}${d.ll ? ', lien de vie' : ''})`; });
      L(s, null, `${p.name} : ${lifeBefore[pid]} ${terms.join(' ')} = ${sum} PV${sum !== p.life ? ` → ${p.life} PV (autres effets)` : ''}${pois}.`, R, 'life');
    }
    sba(s);
    for (const src of [...new Set(toPlayer)]) fire(s, 'cdmg', { card: src });
    for (const [src, tgt, n] of hits) if (n > 0 && tgt.pid) fire(s, 'allyCdmg', { card: src, dmg: n, pid: tgt.pid });
  }

  // Vérifie qu'une capacité activée peut être activée maintenant. opts: {x, force, free}
  function activateCheck(s, pid, id, idx, opts) {
    { // Lagomos : « Activate only if five or more creatures died this turn »
      const ab0 = info(s.db, s.cards[id]).acts && info(s.db, s.cards[id]).acts[idx];
      const mm = ab0 && String(ab0.effect || '').match(/activate only if (\w+) or more creatures died this turn/i);
      if (mm) { const need = ({ two: 2, three: 3, four: 4, five: 5, six: 6 })[mm[1].toLowerCase()] || +mm[1] || 1; const have = (s.diedT && s.turn && s.diedT.n === s.turn.n) ? s.diedT.c : 0;
        if (have < need) return { ok: false, why: `§0 ne peut être activée que si ${need} créatures sont mortes ce tour-ci (${have} pour l'instant).` }; }
    }
    opts = opts || {};
    const c = s.cards[id]; const t = s.turn;
    const zn = c && zoneOf(s, id);
    const ab0 = c && info(s.db, c).acts[idx];
    // Capacités « Discard CARDNAME » (canalisation…) : s'activent depuis la main
    const fromGy = zn === 'graveyard' && ab0 && c.owner === pid && /\b(?:Exile|Return) (?:CARDNAME|this card|~) from your graveyard\b/i.test(ab0.cost + ' ' + ab0.effect); // capacités activées depuis le cimetière (Bloodsoaked Champion, Seasoned Pyromancer)
    const fromHand = zn === 'hand' && ab0 && /\bDiscard CARDNAME\b/i.test(ab0.cost) && c.owner === pid;
    if (!c || (!fromHand && !fromGy && (c.ctrl !== pid || zn !== 'battlefield')) || !t) return { ok: false, why: 'Indisponible.' };
    if (zn === 'battlefield' && ab0 && /\bDiscard CARDNAME\b/i.test(ab0.cost)) return { ok: false, why: 'Cette capacité s’active depuis la main.' };
    const ab = ab0; if (!ab) return { ok: false, why: 'Capacité inconnue.' };
    if (zn === 'battlefield' && /\b(?:Exile|Return) (?:CARDNAME|this card|~) from your graveyard\b/i.test(ab.cost + ' ' + ab.effect)) return { ok: false, why: 'Cette capacité s’active depuis le cimetière.' };
    if (zn === 'battlefield' && (c.detained || fgStat(s, 'CantBeActivated', { card: c, pid }))) return { ok: false, why: c.detained ? '§0 est détenu(e) : ses capacités ne peuvent pas être activées.' : 'Les capacités de §0 ne peuvent pas être activées.' };
    if (ab.sacSelf && fgStat(s, 'CantSacrifice', { card: c, cost: true })) return { ok: false, why: '§0 ne peut pas être sacrifié(e).' };
    // « Unattach an Equipment from CARDNAME » : il faut un équipement attaché
    if (/unattach an equipment/i.test(ab.cost || '') && !bfCards(s).some((o) => o.attachedTo === id && /\bEquipment\b/.test(info(s.db, o).type || '')))
      return { ok: false, why: '§0 doit avoir un équipement attaché pour payer ce coût.' };
    const scm = !ab.sacSelf && ab.cost.match(/\bsacrifice (?:an?|another|one) ((?:non[a-z]+ )?(?:creature|artifact|enchantment|land|permanent|[A-Z][a-z]+))\b/i);
    if (scm && !opts.force && !bfCards(s).some((o) => o.ctrl === pid && (!/another/i.test(ab.cost) || o.id !== id) && (/^permanent$/i.test(scm[1]) || matchF(s, o, scm[1].toLowerCase())))) return { ok: false, why: `Il faut un(e) ${scm[1].toLowerCase()} à sacrifier.` };
    if (!opts.force) {
      if (t.step === 'mulligan') return { ok: false, why: 'Attends la fin des mulligans.' };
      if (!ab.mana && (!s.prio || s.prio.pid !== pid || pending(s))) return { ok: false, why: 'Tu n’as pas la priorité.' };
      if (!ab.mana && splitSec(s)) return { ok: false, why: 'Un sort à « split second » est sur la pile : seules les capacités de mana sont possibles.' };
      // « During your turn, you may activate equip abilities any time you could cast an instant » (Léonine… / Cranial Plating)
      const fastEquip = ab.equip && s.turn && s.turn.pid === pid && bfCards(s).some((o) => o.ctrl === pid && info(s.db, o).statics.some((x) => x.equipInstant));
      if (ab.sorcery && !fastEquip && !sorceryTime(s, pid)) return { ok: false, why: 'Cette capacité s’active seulement pendant ta phase principale, pile vide.' };
      if (ab.myTurn && (!s.turn || s.turn.pid !== pid)) return { ok: false, why: 'Cette capacité s’active seulement pendant ton tour.' };
      if (ab.actIf && !fgCondKw(s, pid, ab.actIf)) return { ok: false, why: { Threshold: 'Seuil : il faut au moins sept cartes dans ton cimetière.', Metalcraft: 'Métallurgie : il faut contrôler au moins trois artefacts.', Hellbent: 'Il faut n’avoir aucune carte en main.' }[ab.actIf] };
      if (ab.loyalty !== undefined && c.loyTurn === t.n && (c.loyN || 1) >= (fgStat(s, 'NumLoyaltyAct', { card: c }) ? 2 : 1)) return { ok: false, why: 'Une seule capacité de loyauté par tour et par planeswalker.' };
    }
    if (ab.tap) {
      if (c.tapped) return { ok: false, why: '§0 est déjà engagé(e).' };
      if (c.sick && isCreature(s.db, c) && !kwOf(s, c).haste && !fgStat(s, 'ActivateAbilityAsIfHaste', { card: c }) && !opts.force) return { ok: false, why: '§0 a le mal d’invocation.' };
    }
    const loyD = ab.loyalty != null ? ab.loyalty : ab.loyX ? -(opts.x || 0) : 0;
    if ((ab.loyalty !== undefined || ab.loyX) && (c.counters['loyauté'] || 0) + loyD < 0) return { ok: false, why: 'Pas assez de loyauté sur §0.' };
    let manaPart = (ab.cost.match(/\{[^}]+\}/g) || []).filter((x) => x !== '{T}' && x !== '{Q}').join('');
    // « Equipment you control have equip {0} as long as you control three or more artifacts » (Puresteel Paladin)
    let freeEquip = false;
    if (ab.equip) {
      // « You may pay {0} rather than pay the equip cost of the first equip ability you activate each turn »
      const me = s.players[pid];
      if (s.turn && s.turn.pid === pid && me && me.freeEqTurn !== s.turn.n && bfCards(s).some((o) => o.ctrl === pid && info(s.db, o).statics.some((x) => x.firstEquipFree))) { manaPart = '{0}'; freeEquip = true; }
      const arts = bfCards(s).filter((o) => o.ctrl === pid && /\bArtifact\b/.test(info(s.db, o).type)).length;
      for (const o of bfCards(s)) {
        if (o.ctrl !== pid) continue;
        for (const st of info(s.db, o).statics) if (st.equipOverride != null && (st.needArtifacts == null || arts >= st.needArtifacts)) manaPart = `{${st.equipOverride}}`;
      }
    }
    let plan = null;
    // « This ability costs {1} less to activate for each legendary creature you control » (Boseiju, Otawara…)
    let red = 0; const rm = ab.effect.match(/This ability costs \{(\d+)\} less to activate for each (.+?) you control/i);
    if (rm) red = +rm[1] * bfCards(s).filter((o) => o.ctrl === pid && matchF(s, o, rm[2])).length;
    // « Activated abilities of creatures you control cost {N} less to activate » (Training Grounds)
    if (c.ctrl === pid && isCreature(s.db, c)) for (const o of bfCards(s)) if (o.ctrl === pid) for (const st of info(s.db, o).statics) if (st.actReduce) red += st.actReduce;
    if (manaPart && !opts.free) {
      plan = planPay(s, pid, fgConv(s, pid, c, 'Activated') ? manaPart.replace(/\{[WUBRG](?:\/[WUBRGP])?\}/gi, '{1}') : manaPart, opts.x || 0, -red, ab.tap ? c.id : null);
      if (!plan.ok) return { ok: false, why: `Pas assez de mana pour activer §0 (coût ${manaPart}).` };
    }
    return { ok: true, plan, loyD, ab, freeEquip };
  }

  // ---------- Actions des joueurs (appelées depuis State.apply) ----------
  function action(s, pid, a, hostPid) {
    s.fgEvt = (s.fgEvt || 0) + 1;
    for (const q in s.players) if (s.players[q].lifeSeen == null) s.players[q].lifeSeen = s.players[q].life;
    const t = s.turn; if (!t) return false;
    const p = s.players[pid];
    switch (a.type) {
      case 'keep': {
        if (t.step !== 'mulligan') return true;
        s.keep = s.keep || [];
        if (!s.keep.includes(pid)) { s.keep.push(pid); const nb = MT.State.mullCost(s, p.mulls || 0); L(s, pid, `${p.name} garde sa main de ${p.zones.hand.length} cartes${p.mulls ? (nb ? ' (après avoir mis ' + nb + ' carte(s) en dessous)' : ' (mulligan gratuit)') : ''}.`); }
        if (living(s).every((q) => s.keep.includes(q))) {
          // Leylines : commencent la partie sur le champ de bataille si elles sont dans la main de départ
          for (const q of living(s)) for (const id of s.players[q].zones.hand.slice()) {
            const c = s.cards[id]; if (!c || !info(s.db, c).rmods.some((m) => m.k === 'leyline')) continue;
            St().moveCard(s, q, id, { zone: 'battlefield' }, true); L(s, q, `${pn(s, q)} commence la partie avec §0 sur le champ de bataille (main de départ).`, [c.key]);
          }
          // Gemstone Caverns : « If CARDNAME is in your opening hand and you're not the starting player, you may begin the game with it on the battlefield with a luck counter on it. If you do, exile a card from your hand. »
          for (const q of living(s)) {
            if (q === t.pid) continue; // le premier joueur ne peut pas en profiter
            const id = s.players[q].zones.hand.find((x) => s.cards[x] && /^Gemstone Caverns$/i.test((s.db[s.cards[x].key] || {}).name || ''));
            if (!id) continue;
            addAsk(s, q, `${St().cardName(s, s.cards[id])} est dans ta main de départ et tu ne commences pas : commencer la partie avec elle en jeu, un marqueur « chance » dessus, et exiler une carte de ta main ?`, { op: 'gemstone', id }, s.cards[id].key);
          }
          L(s, null, `— Tour 1 : ${pn(s, t.pid)} —`, [], 'turn'); enter(s, 'untap');
        }
        return true;
      }
      case 'pass': {
        const rt = (s.stack || []).find((x) => x.retarget);
        if (rt && !a.manual) { warn(s, pid, rt.retarget === pid ? 'Choisis d’abord les nouvelles cibles de §0 (bouton sur la pile).' : `${pn(s, rt.retarget)} doit d’abord choisir les nouvelles cibles de §0.`, [rt.key]); return true; }
        pass(s, pid); return true;
      }
      case 'pmode': p.pmode = ['auto', 'full'].includes(a.mode) ? a.mode : 'auto'; return true;
      case 'autoOpp': p.autoOpp = !!a.on; return true;
      case 'skipTurn': {
        p.skipTurn = t.n;
        // Déjà à la déclaration des attaquants : on n'attaque pas.
        if (t.step === 'attackers' && t.pid === pid && s.combat && !s.combat.declared) { s.combat.attackers = {}; s.combat.pw = {}; return action(s, pid, { type: 'confirmAttack' }, hostPid); }
        if (s.prio && s.prio.pid === pid) pass(s, pid);
        return true;
      }
      case 'cast': {
        // Terror of the Peaks : « Spells your opponents cast that target CARDNAME cost an additional 3 life »
        for (const tg of (a.targets || [])) {
          const tc = tg && tg.id && s.cards[tg.id]; if (!tc) continue;
          const mod = info(s.db, tc).rmods.find((m) => m.k === 'taxTarget');
          if (!mod || tc.ctrl === pid) continue;
          const n = mod.n || 3;
          if ((s.players[pid].life || 0) < n) { warn(s, pid, `Cibler §0 coûte ${n} points de vie de plus : tu n'en as pas assez.`, [tc.key]); return true; }
          loseLife(s, pid, n); L(s, pid, `${n} points de vie payés pour cibler §0 (Terror of the Peaks).`, [tc.key]);
        }
        cast(s, pid, a.id, a); return true;
      }
      case 'special': specialAct(s, pid, a.id, a.kind, a.x); return true;
      case 'searchDone': { // fin de recherche (y compris « ne rien trouver » pour l'Opposition Agent)
        const oa = oaCtrl(s);
        let who = pid;
        if (oa && oa === pid) { const q = Object.keys(s.players).find((x) => x !== oa && s.players[x] && s.players[x].searching && s.players[x].search); if (q) who = q; }
        const p2 = s.players[who]; if (!p2 || !p2.searching) return true;
        p2.searching = false; p2.search = null; p2.peek = [];
        L(s, who, `${pn(s, who)} ne trouve rien et arrête de chercher.`, [], 'sys');
        return true;
      }
      case 'searchPick': { // Opposition Agent : c'est le contrôleur de l'Agent qui choisit
        const oa = oaCtrl(s);
        if (oa) {
          const chercheur = Object.keys(s.players).find((x) => x !== oa && s.players[x] && s.players[x].searching && s.players[x].search);
          if (chercheur) {
            if (pid === oa) searchPick(s, chercheur, a.id);
            else if (pid === chercheur) warn(s, pid, `${pn(s, oa)} contrôle ta recherche (Opposition Agent) : c'est lui qui choisit.`);
            else searchPick(s, pid, a.id);
            return true;
          }
        }
        searchPick(s, pid, a.id); return true;
      }
      case 'endLook': if (p.search) { finishSearch(s, pid); return true; } return false;
      case 'choose': {
        const ch = (s.choices || []).find((x) => x.cid === a.cid);
        if (ch && ch.kind === 'ask') { if (ch.pid !== pid) return true; s.choices = s.choices.filter((x) => x !== ch); answerAsk(s, ch, !!a.answer); return true; }
        if (ch && ch.kind === 'order') {
          if (ch.pid !== pid || !ch.sids.includes(a.sid) || ch.picked.includes(a.sid)) return true;
          ch.picked.push(a.sid);
          if (ch.picked.length >= ch.sids.length - 1) {
            const order = ch.picked.concat(ch.sids.filter((x) => !ch.picked.includes(x))); // [résout en 1er, 2e, …]
            const group = s.stack.filter((x) => ch.sids.includes(x.sid));
            const rest = s.stack.filter((x) => !ch.sids.includes(x.sid));
            const byId = Object.fromEntries(group.map((x) => [x.sid, x]));
            // Le haut de la pile (fin du tableau) se résout en premier.
            const at = s.stack.findIndex((x) => ch.sids.includes(x.sid));
            const reordered = order.slice().reverse().map((sid) => byId[sid]).filter(Boolean);
            s.stack = rest.slice(0, at).concat(reordered, rest.slice(at));
            s.choices = s.choices.filter((x) => x !== ch);
            L(s, pid, `${p.name} ordonne ses capacités : ${order.map((sid, i) => (i + 1) + '. §' + i).join(', ')}.`, order.map((sid) => byId[sid] ? byId[sid].key : ''));
          }
          return true;
        }
        if (ch && ch.kind === 'pick') { if (ch.pid !== pid) return true; if (answerPick(s, ch, a.value)) s.choices = s.choices.filter((x) => x !== ch); return true; }
        if (ch && ch.kind === 'multi') { if (ch.pid !== pid) return true; s.choices = s.choices.filter((x) => x !== ch); answerMulti(s, ch, Array.isArray(a.values) ? a.values : []); return true; }
        choose(s, pid, a.cid, a.id); return true;
      }
      case 'tapMana': {
        const c = s.cards[a.id]; if (!c || c.ctrl !== pid || zoneOf(s, a.id) !== 'battlefield') return true;
        if (c.tapped) { warn(s, pid, '§0 est déjà engagé(e).', [c.key]); return true; }
        if (!canTapForMana(s, c)) { warn(s, pid, '§0 ne peut pas produire de mana maintenant (mal d’invocation ?).', [c.key]); return true; }
        tapSet(s, c, true);
        const mu = manaUnits(s, c);
        const got = addMana(s, pid, mu, a.color);
        L(s, pid, `${p.name} engage §0 : ${got}.`, [c.key], 'tap');
        { const cols = mu.map((u) => [a.color && u.includes(a.color) ? a.color : u[0]]); manaRider(s, pid, c, cols); manaMore(s, pid, c, cols.map((x) => x[0])); fire(s, 'F:TapsForMana', { card: c, pid, produced: cols.map((x) => x[0]) }); }
        return true;
      }
      case 'setTargets': {
        const it = s.stack.find((x) => x.sid === a.sid); if (!it || (it.ctrl !== pid && it.retarget !== pid)) return true;
        delete it.retarget;
        const list = (a.targets || []).slice(0, 10).filter((x) => {
          if (!a.manual && !(it.mutT && x.id === it.mutT) && (x.id || x.pid) && !targetLegal(s, it.tText || it.text, x)) {
            if (x.pid) warn(s, pid, `${pn(s, x.pid)} n'est pas une cible légale pour §0.`, [it.key]);
            else if (s.cards[x.id]) warn(s, pid, `§0 n'est pas une cible légale pour §1.`, [s.cards[x.id].key, it.key]);
            return false;
          }
          if (!a.manual && it.op === 'mentor' && x.id && !mentorOk(s, s.cards[it.srcId], s.cards[x.id])) { warn(s, pid, 'Mentor : il faut une créature attaquante de force inférieure.', [it.key]); return false; }
          if (!a.manual && !ownerTOk(s, it, x)) { warn(s, pid, `Il faut cibler un permanent de ${pn(s, it.tOwner)} pour §0.`, [it.key]); return false; }
          if (!x.id) return true;
          const c = s.cards[x.id]; if (!c) return false;
          const k = kwOf(s, c);
          if (k.shroud || (k.hexproof && c.ctrl !== pid)) { warn(s, pid, `§0 ne peut pas être ciblé(e) (${k.shroud ? 'linceul' : 'défense talismanique'}).`, [c.key]); return false; }
          if (protects(s, c, s.cards[it.cardId || it.srcId])) { warn(s, pid, `§0 a la protection contre §1 : pas une cible légale.`, [c.key, it.key]); return false; }
          return true;
        });
        if (!list.length && (a.targets || []).length) return true; // toutes refusées : on garde le choix des cibles ouvert
        it.targets = list; it.needT = false;
        { const sc0 = it.kind === 'spell' && !it.copy && s.cards[it.cardId] && info(s.db, s.cards[it.cardId]).text.match(/^Strive — This spell costs ((?:\{[^}]+\})+) more to cast for each target beyond the first/m); if (sc0 && list.length > 1) { const cost = sc0[1].repeat(list.length - 1); const plan = planPay(s, pid, cost, 0, 0); // 601.2f : coût total fixé une fois les cibles choisies
          if (plan.ok) { const paid = execPay(s, pid, plan); L(s, pid, `${pn(s, pid)} paie ${cost} (effort, ${list.length} cibles)${paid && paid.length ? ' — engage : ' + paid.join(', ') : ''}.`, [it.key]); } else { warn(s, pid, `Effort : il faut ${cost} pour ${list.length} cibles.`); it.targets = []; it.needT = true; return false; } } }
        const refs = []; const names = it.targets.map((x) => { if (x.pid) return pn(s, x.pid); if (x.id && s.cards[x.id]) { refs.push(s.cards[x.id].key); return '§' + (refs.length - 1); } if (x.sid) { const o = s.stack.find((y) => y.sid === x.sid); if (o) { refs.push(o.key); return '§' + (refs.length - 1) + ' (pile)'; } } return '?'; });
        refs.push(it.key);
        L(s, pid, `🎯 Cibles de §${refs.length - 1} : ${names.join(', ') || 'aucune'}.`, refs);
        // Crime : cibler un adversaire, un de ses permanents / sorts, ou une carte de son cimetière (Forge CommitCrime)
        const foe = (x) => { if (x.pid) return x.pid !== it.ctrl; if (x.sid) { const o2 = s.stack.find((y) => y.sid === x.sid); return !!o2 && o2.ctrl !== it.ctrl; }
          const tc = x.id && s.cards[x.id]; const z = tc && zoneOf(s, x.id); return z === 'battlefield' ? tc.ctrl !== it.ctrl : z === 'graveyard' ? tc.owner !== it.ctrl : false; };
        if (!it.crime && it.targets.some(foe)) { it.crime = true; fire(s, 'F:CommitCrime', { pid: it.ctrl }); }
        // « Chaque fois que ~ devient la cible d'un sort / d'une capacité » (Dragon d'Orpont…)
        it.firedT = it.firedT || [];
        for (const x of it.targets) {
          if (!x.id || it.firedT.includes(x.id) || !s.cards[x.id] || zoneOf(s, x.id) !== 'battlefield') continue;
          it.firedT.push(x.id);
          fire(s, 'targeted', { card: s.cards[x.id], spell: it.kind === 'spell', pid: it.ctrl, other: s.cards[it.cardId] || (it.srcId && s.cards[it.srcId]) || null });
          if (it.kind === 'spell' && !it.firedHero) { it.firedHero = true; fire(s, 'F:SpellCastT', { pid: it.ctrl, item: it, card: s.cards[it.cardId], tids: it.targets.map((y) => y.id).filter(Boolean) }); }
          // Protection (ward) : payer, sinon le sort / la capacité est contrecarré(e)
          const tc = s.cards[x.id];          const wd = tc.ctrl !== it.ctrl && (info(s.db, tc).rmods.find((m) => m.k === 'ward') || fgWard(s, tc));
          if (wd) { const wl = wd.life ? wd.life + ' PV' : wd.disc ? 'défausser ' + wd.disc + ' carte(s)' : wd.sac ? 'sacrifier un ' + wd.sac : wd.blight ? 'blight ' + wd.blight : wd.cost; addAsk(s, it.ctrl, `${St().cardName(s, tc)} a la protection (ward ${wl}) : accepter de ${wl} ? Sinon ${it.kind === 'spell' ? 'ton sort' : 'ta capacité'} est contrecarré(e).`, { op: 'ward', sid: it.sid, cost: wd.cost, life: wd.life, disc: wd.disc, sac: wd.sac, blight: wd.blight, id: tc.id }, tc.key); }
        }
        return true;
      }
      case 'unstack': {
        const k = s.stack.findIndex((x) => x.sid === a.sid); if (k < 0) return true;
        const it = s.stack[k]; if (it.ctrl !== pid && pid !== hostPid) return true;
        s.stack.splice(k, 1);
        if (it.kind === 'spell') { St().placeCard(s, it.cardId, s.cards[it.cardId].owner, it.from === 'command' ? 'command' : 'hand'); if (it.from === 'command') s.cards[it.cardId].casts--; }
        L(s, pid, it.kind === 'spell' ? `${p.name} annule le lancement de §0 (le mana payé n'est pas rendu).` : `${p.name} retire la capacité de §0 de la pile.`, [it.key]);
        if (s.prio) startPrio(s, s.prio.pid);
        return true;
      }
      case 'activate': {
        const c = s.cards[a.id]; if (!c) return true;
        const ab = info(s.db, c).acts[a.idx]; if (!ab) return true;
        // « Spend only black mana on X » (Crypt Rats) : X ne peut venir que du mana de cette couleur
        { const mm = String(info(s.db, c).text || '').match(/spend only (\w+) mana on x\b/i);
          if (mm) { const COL = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' }[mm[1].toLowerCase()];
            const have = COL ? ((s.players[pid].pool || {})[COL] || 0) : 0;
            if (COL && a.x != null && +a.x > have) { warn(s, pid, `X ne peut être payé qu'avec du mana ${mm[1]} : tu n'en as que ${have}.`, [c.key]); return true; } } }
        // « Only your opponents may activate this ability » (Oft-Nabbed Goat) : le contrôleur ne peut pas l'activer
        if ((info(s.db, c).rmods.some((m) => m.k === 'oppOnly') || /only your opponents may activate this ability/i.test(info(s.db, c).text || '')) && pid === c.ctrl) {
          warn(s, pid, `Seuls tes adversaires peuvent activer cette capacité de §0.`, [c.key]); return true;
        }
        const chk = activateCheck(s, pid, a.id, a.idx, a);
        if (!chk.ok) { warn(s, pid, chk.why, [c.key]); return true; }
        if (chk.freeEquip) { p.freeEqTurn = s.turn.n; L(s, pid, `Équiper §0 ne coûte rien (première fois ce tour).`, [c.key]); }
        if (zoneOf(s, a.id) === 'hand') { // coût « Discard CARDNAME »
          if (chk.plan) execPay(s, pid, chk.plan);
          St().moveCard(s, pid, c.id, { zone: 'graveyard' }, true);
          fire(s, 'oppdiscard', { pid, card: c });
          const nT = countTargets(ab.effect);
          pushItem(s, { kind: 'ability', srcId: c.id, key: c.key, ctrl: pid, text: ab.effect, cond: ab.cost, needT: nT > 0, nT, x: a.x });
          L(s, pid, `${p.name} défausse §0 pour activer : « ${ab.effect.replace(/CARDNAME/g, '~')} »`, [c.key], 'cast');
          if (s.prio) startPrio(s, pid);
          return true;
        }
        const loyD = chk.loyD;
        if (ab.payLife && fgStat(s, 'CantPayLife', { pid })) { warn(s, pid, `Tu ne peux pas payer de points de vie (effet de carte).`, [c.key]); return true; }
        if (ab.payLife && p.life < ab.payLife) { warn(s, pid, `Il faut au moins ${ab.payLife} PV pour activer §0.`, [c.key]); return true; }
        let paid = [];
        if (chk.plan) paid = execPay(s, pid, chk.plan);
        if (ab.tap) tapSet(s, c, true);
        if (ab.payLife) { loseLife(s, pid, ab.payLife); paidLife(s, pid, ab.payLife); paid.push(ab.payLife + ' PV payés'); }
        if (ab.loyalty !== undefined || ab.loyX) { c.counters['loyauté'] = (c.counters['loyauté'] || 0) + loyD; c.loyN = c.loyTurn === t.n ? (c.loyN || 1) + 1 : 1; c.loyTurn = t.n; fire(s, 'loyaltyAct', { card: c, pid }); }
        // « Choose a color. Add … of that color equal to your devotion / for each charge counter » (Nykthos, Queen's Diamond…)
        const chc = ab.mana && ab.effect.match(/^Choose a color\. Add (?:an amount of mana of that color equal to your devotion to that color|one mana of that color for each (\w+) counter on CARDNAME)/i);
        if (chc) {
          const col = 'WUBRG'.includes(a.color) ? a.color : 'G';
          let n = 0;
          if (chc[1]) n = (c.counters || {})[chc[1].toLowerCase()] || 0;
          else for (const o of bfCards(s)) if (o.ctrl === pid) for (const sym of String(info(s.db, o).cost || '').matchAll(/\{([^}]+)\}/g)) if (sym[1].toUpperCase().includes(col)) n++;
          p.pool[col] = (p.pool[col] || 0) + n;
          L(s, pid, `${p.name} active §0 : ${n} mana {${col}}${chc[1] ? '' : ' (dévotion)'}.`, [c.key], 'tap');
          return true;
        }
        if (ab.mana) {
          let u = parseManaEffect(ab.effect);
          // Capacité accordée plus forte (Goldspan Dragon : deux mana d'une même couleur) : le joueur prend toujours la meilleure
          if (ab.sacSelf && /^Add one mana of any color\.?$/i.test(ab.effect)) {
            const n = Math.max(1, ...bfCards(s).map((o) => Math.max(0, ...info(s.db, o).statics.filter((st) => st.scope === 'fgSacMana' && fgValid(s, o, st.fg.Affected, { card: c })).map((st) => st.n))));
            if (n > 1) u = Array(n).fill(['W', 'U', 'B', 'R', 'G']);
          }
          const got = u ? addMana(s, pid, u, a.color || 'W') : '';
          L(s, pid, `${p.name} active §0${got ? ' : ' + got : ''}${ab.payLife ? ' (paie ' + ab.payLife + ' PV)' : ''}.`, [c.key], 'tap');
          if (ab.sacSelf) { St().moveCard(s, pid, c.id, { zone: 'graveyard' }, true); fire(s, 'F:Sacrificed', { pid, card: c }); }
          if (!u) L(s, pid, `✋ Mana à ajouter à la main : « ${ab.effect} »`, [], 'manual');
          return true;
        }
        const nT = countTargets(ab.effect);
        // Coût « Unattach<Equipment.Attached+cmcEQX> » (Captain America — Throw) : détacher un équipement,
        // X = sa valeur de mana. Plusieurs équipements attachés → c'est le joueur qui choisit.
        if (/unattach an equipment/i.test(ab.cost || '') && a.x == null) {
          const eqs = bfCards(s).filter((o) => o.attachedTo === c.id && /\bEquipment\b/.test(info(s.db, o).type || ''));
          if (!eqs.length) { warn(s, pid, `§0 doit avoir un équipement attaché pour payer ce coût.`, [c.key]); return true; }
          if (eqs.length > 1) { addPick(s, pid, `${St().cardName(s, c)} : quel équipement détacher (coût) ?`, eqs.map((o) => o.id), { op: 'throwEq', id: c.id, idx: a.idx }, c.key, 0, eqs.map((o) => St().cardName(s, o))); return true; }
          const e0 = eqs[0]; e0.attachedTo = null; a.x = (s.db[e0.key] || {}).cmc || 0;
          L(s, pid, `§0 est détaché (coût de l’aptitude).`, [e0.key]);
        }
        // Coût « Sacrifice a creature » (Greater Good, Ashnod's Altar…) : le joueur choisit, puis la capacité va sur la pile
        const sc = ab.cost.match(/\bsacrifice (an?|another|one|two|three|four|five|six|seven|eight|nine|ten) ((?:non[a-z]+ )?(?:creature|artifact|enchantment|land|permanent|[A-Z][a-z]+))s?\b/i);
        if (sc && !ab.sacSelf) {
          const item = { kind: 'ability', srcId: c.id, key: c.key, ctrl: pid, text: ab.effect, cond: ab.cost, needT: nT > 0, nT, x: a.x };
          L(s, pid, `${p.name} active §0 : « ${ab.cost}: ${ab.effect.replace(/CARDNAME/g, '~')} »${paid.length ? ' — paie : ' + paid.join(', ') : ''}`, [c.key], 'cast');
          addChoice(s, pid, 'sacrifice', N(sc[1].replace(/another/i, 'one'), {}), sc[2].toLowerCase(), `coût de ${St().cardName(s, c)}`, { op: 'abSac', item, self: /another/i.test(sc[1]) ? c.id : null });
          fire(s, 'F:AbilityCast', { card: c, pid, hasX: /\{X\}/.test(ab.cost || '') });
          return true;
        }
        pushItem(s, { kind: 'ability', srcId: c.id, key: c.key, ctrl: pid, text: ab.effect, cond: ab.cost, needT: nT > 0, nT, x: a.x });
        L(s, pid, `${p.name} active §0 : « ${ab.cost}: ${ab.effect.replace(/CARDNAME/g, '~')} »${paid.length ? ' — paie : ' + paid.join(', ') : ''}`, [c.key], 'cast');
        if (ab.sacSelf) { St().moveCard(s, pid, c.id, { zone: 'graveyard' }); fire(s, 'F:Sacrificed', { pid, card: c }); }
        if (/\bexile (?:CARDNAME|this card|~) from your graveyard\b/i.test(ab.cost) && zoneOf(s, c.id) === 'graveyard') St().moveCard(s, pid, c.id, { zone: 'exile' });
        fire(s, 'F:AbilityCast', { card: c, pid, hasX: /\{X\}/.test(ab.cost || '') });
        if (s.prio) startPrio(s, pid);
        return true;
      }
      case 'attack': {
        const cb = s.combat;
        if (t.step !== 'attackers' || !cb || cb.declared || pid !== t.pid) return true;
        const c = s.cards[a.id]; if (!c || c.ctrl !== pid) return true;
        if (cb.attackers[a.id] && !a.def) { delete cb.attackers[a.id]; delete cb.pw[a.id]; return true; }
        if (enchAuraNoAtk(s, c, a.def)) { warn(s, pid, '§0 est enchantée par une aura de ce joueur (Eriette) : elle ne peut pas l’attaquer.', [c.key]); return true; }
        if (c.counters && c.counters.vow && c.vowBy && a.def === c.vowBy) { warn(s, pid, '§0 a un marqueur « vow » : elle ne peut pas attaquer ce joueur (Promise of Loyalty).', [c.key]); return true; }
        if (a.def && a.def === c.owner && info(s.db, c).rmods.some((mm) => mm.k === 'noAtkOwner')) { warn(s, pid, '§0 ne peut pas attaquer son propriétaire.', [c.key]); return true; }
        if (!canAttack(s, c)) { warn(s, pid, '§0 ne peut pas attaquer (engagé·e, mal d’invocation ou défenseur).', [c.key]); return true; }
        let def = a.def && s.players[a.def] && a.def !== pid ? a.def : null;
        if (a.def && /^pw:/.test(a.def)) {
          const pw = s.cards[a.def.slice(3)];
          if (pw && zoneOf(s, pw.id) === 'battlefield' && pw.ctrl !== pid) {
            const no = (s.fgEff || []).find((e) => e.k === 'noAtk' && e.pid === pid && fgValid(s, { id: e.srcId, ctrl: e.ctrl }, e.tgt, { card: pw }));
            if (no) { warn(s, pid, '§0 ne peut pas être attaqué(e) par tes créatures ce tour-ci (§1).', [pw.key, (s.cards[no.srcId] || pw).key]); return true; }
            def = pw.ctrl; cb.pw[a.id] = pw.id;
          }
        } else delete cb.pw[a.id];
        cb.attackers[a.id] = def || nextLiving(s, pid);
        return true;
      }
      case 'confirmAttack': {
        const cb = s.combat;
        if (t.step !== 'attackers' || !cb || cb.declared || pid !== t.pid) return true;
        const ids = Object.keys(cb.attackers);
        // « attacks each combat if able » / provoquée (goad) : doit attaquer si elle le peut ; provoquée : un autre joueur que celui qui l'a provoquée si possible
        if (!a.manual) {
          const must = bfCards(s).filter((c) => c.ctrl === pid && isCreature(s.db, c) && !c.tapped && canAttack(s, c) && (info(s.db, c).rmods.some((m) => m.k === 'mustAttack') || goadsOf(s, c).length || fgStat(s, 'MustAttack', { card: c })));
          const miss = must.find((c) => !cb.attackers[c.id]);
          if (miss) { warn(s, pid, '§0 doit attaquer ce combat (s’il le peut).', [miss.key]); return true; }
          const others = (c) => living(s).filter((q) => q !== pid && !goadsOf(s, c).some((g) => g.by === q));
          const bad = ids.map((x) => s.cards[x]).find((c) => c && goadsOf(s, c).some((g) => g.by === cb.attackers[c.id]) && others(c).length);
          // AttackRestrict (Silent Arbiter, Crawlspace…) / AttackRequirement (War's Toll)
          for (const [o, q] of fgStatsAll(s, 'AttackRestrict')) {
            const n = ids.filter((x) => !q.ValidDefender || (q.ValidDefender === 'You' ? cb.attackers[x] === o.ctrl && !(cb.pw && cb.pw[x]) : cb.pw && cb.pw[x] === o.id)).length;
            if (n > +q.MaxAttackers) { warn(s, pid, `Au plus ${q.MaxAttackers} créature(s) peuvent attaquer${q.ValidDefender ? (q.ValidDefender === 'You' ? ' ' + pn(s, o.ctrl) : ' §0') : ''} ce combat (§0).`, [o.key]); return true; }
          }
          if (ids.length) for (const [o, q] of fgStatsAll(s, 'AttackRequirement')) {
            const miss2 = bfCards(s).find((c) => c.ctrl === pid && isCreature(s.db, c) && canAttack(s, c) && !cb.attackers[c.id] && fgValid(s, o, q.ValidCard || 'Creature', { card: c }));
            if (miss2) { warn(s, pid, 'Si une créature attaque, toutes doivent attaquer (§1) : §0 aussi.', [miss2.key, o.key]); return true; }
          }
          if (bad) { warn(s, pid, '§0 est provoqué(e) : il doit attaquer un autre joueur que celui qui l’a provoqué(e).', [bad.key]); return true; }
        }
        { const lone = ids.find((id) => s.cards[id] && /CARDNAME can only attack alone/i.test(info(s.db, s.cards[id]).text)); if (lone && ids.length > 1) { warn(s, pid, '§0 ne peut attaquer que seul(e).', [s.cards[lone].key]); return true; } }
        // Prison fantomatique / Propagande : payer {N} par créature qui attaque ce joueur
        let taxTot = 0; const taxBy = [];
        for (const q of new Set(ids.map((x) => cb.attackers[x]))) {
          const n = ruleMods(s, q).atkTax || 0; if (!n) continue;
          const k = ids.filter((x) => cb.attackers[x] === q && !cb.pw[x]).length; if (!k) continue;
          taxTot += n * k; taxBy.push(`${pn(s, q)} : {${n * k}}`);
        }
        for (const id of ids) { // Forge CantAttackUnless (Ghostly Prison, Sphere of Safety, Archangel of Tithes…)
          const c = s.cards[id]; const q = cb.attackers[id]; const pw = cb.pw[id] && s.cards[cb.pw[id]];
          for (const [o, f, sc2] of fgStatsAll(s, 'CantAttackUnless')) { if (!fgValid(s, o, f.ValidCard || 'Creature', { card: c })) continue;
            const T = String(f.Target || 'You').split(',').map((x) => x.trim()); if (!(pw ? T.includes('Planeswalker.YouCtrl') && pw.ctrl === o.ctrl : T.includes('You') && q === o.ctrl)) continue;
            const n = /^\d+$/.test(f.Cost) ? +f.Cost : Math.max(0, fgAmount(s, o, sc2, f.Cost, { me: o, src: o, lki: [] })); if (n) { taxTot += n; taxBy.push(`${St().cardName(s, o)} : {${n}}`); } } }
        if (taxTot && !a.manual) {
          const plan = planPay(s, pid, '', 0, taxTot, ids);
          if (!plan.ok) { warn(s, pid, `Attaquer coûte {${taxTot}} (${taxBy.join(', ')}) : pas assez de mana. Retire des attaquants.`); return true; }
          const paid = execPay(s, pid, plan);
          L(s, pid, `${p.name} paie {${taxTot}} pour attaquer (${taxBy.join(', ')})${paid && paid.length ? ' — engage : ' + paid.join(', ') : ''}.`, [], 'combat');
        }
        cb.declared = true; for (const id of Object.keys(cb.attackers)) if (s.cards[id]) { s.cards[id].atkTurn = s.turn.n; const ap = s.cards[id].ctrl; if (s.players[ap]) s.players[ap].atkTurn = s.turn.n; } // « attackedThisTurn » (Kratos) + « unless you attacked this turn »
        if (!ids.length) { L(s, pid, `${p.name} n'attaque pas.`); s.combat = null; enter(s, 'main2'); return true; }
        const refs = []; const parts = [];
        for (const id of ids) {
          const c = s.cards[id]; if (!kwOf(s, c).vigilance) tapSet(s, c, true, { attacker: true });
          refs.push(c.key); let tg = pn(s, cb.attackers[id]);
          if (cb.pw[id]) { refs.push(s.cards[cb.pw[id]].key); tg = '§' + (refs.length - 1); }
          parts.push('§' + (refs.length - 1 - (cb.pw[id] ? 1 : 0)) + ' → ' + tg);
        }
        L(s, pid, `⚔ ${p.name} attaque : ${parts.join(', ')}.`, refs, 'combat');
        startPrio(s);
        resolveAttackDelayed(s, s.turn.pid);
        for (const id of ids) fire(s, 'attacks', { card: s.cards[id], pid: cb.attackers[id] }); // pid = joueur défenseur (annihilateur)
        { const dp = new Set(ids.map((id) => cb.attackers[id])); // « whenever enchanted player is attacked » (Curse of Opulence)
          for (const q of dp) if (q) fire(s, 'attackedP', { pid: q, attackers: ids.filter((id) => cb.attackers[id] === q) }); }
        for (const id of ids) { const x = s.cards[id]; const em = x && info(s.db, x).text.match(/^(If CARDNAME hasn't been exerted this turn, )?you may exert (?:CARDNAME|it) as it attacks\. When you do, (.+?)(?: \(An exerted [^)]*\))?$/im);
          if (em && !(em[1] && x.exertT === s.turn.n)) addAsk(s, x.ctrl, `Épuiser ${St().cardName(s, x)} en attaquant ? (Il ne se dégagera pas lors de ton prochain dégagement.)`, { op: 'exert', id, then: em[2] }, x.key); }
        for (const id of ids) fire(s, 'allyAttacks', { card: s.cards[id] });
        s.turn.nAtk = (s.turn.nAtk || 0) + 1; // « first combat phase of the turn »
        for (const id of ids) fire(s, 'F:Attacks', { card: s.cards[id], tgt: cb.pw[id] || cb.attackers[id] });
        fire(s, 'youAttack', { pid, ids });
        // Exaltation : une créature qui attaque seule gagne +1/+1 par instance
        if (ids.length === 1) {
          const ex = bfCards(s).filter((o) => o.ctrl === pid && (info(s.db, o).rmods.some((m) => m.k === 'exalted') || (o.kwTemp && o.kwTemp.exalted))).length; // exaltation accordée (Rammas Echor)
          if (ex) { const a = s.cards[ids[0]]; a.mods = (a.mods || []).concat({ p: ex, t: ex }); L(s, pid, `Exaltation : §0 attaque seul(e) et gagne +${ex}/+${ex}.`, [a.key]); }
        }
        return true;
      }
      case 'block': {
        const cb = s.combat;
        if (t.step !== 'blockers' || !cb || !cb.pending.includes(pid)) return true;
        const b = s.cards[a.id]; if (!b || b.ctrl !== pid) return true;
        const cur = blockedBy(s, a.id);
        const setBlk = (list) => { if (list.length) { cb.blockers[a.id] = list[0]; (cb.extra = cb.extra || {})[a.id] = list.slice(1); } else { delete cb.blockers[a.id]; if (cb.extra) delete cb.extra[a.id]; } };
        if (!a.att) { setBlk([]); return true; }
        if (cur.includes(a.att)) { setBlk(cur.filter((x) => x !== a.att)); return true; }
        const at = s.cards[a.att];
        if (!at || cb.attackers[a.att] !== pid) { warn(s, pid, 'Cette créature ne t’attaque pas.'); return true; }
        if (!canBlockAny(s, b, pid)) { warn(s, pid, '§0 ne peut pas bloquer.', [b.key]); return true; }
        const ak = kwOf(s, at), bk = kwOf(s, b);
        if (ak.flying && !(bk.flying || bk.reach)) { warn(s, pid, '§0 a le vol : il faut le vol ou la portée pour la bloquer.', [at.key]); return true; }
        if (ak.unblockable || fgNoBlock(s, b, at)) { warn(s, pid, '§0 ne peut pas être bloqué(e)' + (ak.unblockable ? '' : ' par §1') + '.', [at.key, b.key]); return true; }
        // Wall of Glare & co : on ajoute l'attaquant à ceux déjà bloqués tant que la limite le permet
        setBlk(cur.length && cur.length < blockCap(s, b) ? cur.concat(a.att) : [a.att]);
        return true;
      }
      case 'confirmBlock': {
        const cb = s.combat;
        if (t.step !== 'blockers' || !cb || !cb.pending.includes(pid)) return true;
        for (const aid of Object.keys(cb.attackers)) {
          const n = blockersOf(s, aid).filter((b) => s.cards[b].ctrl === pid).length;
          if (n === 1 && kwOf(s, s.cards[aid]).menace) { warn(s, pid, '§0 a la menace : il faut au moins deux bloqueurs.', [s.cards[aid].key]); return true; }
          for (const [o, q] of fgStatsAll(s, 'MinMaxBlocker')) if (n && fgValid(s, o, q.ValidCard, { card: s.cards[aid] })) { // Pathrazer (3 bloqueurs ou plus), Hungering Hydra (un seul)
            if (q.Min && n < +q.Min) { warn(s, pid, `§0 ne peut être bloqué(e) que par ${q.Min} créatures ou plus.`, [s.cards[aid].key]); return true; }
            if (q.Max && n > +q.Max) { warn(s, pid, `§0 ne peut pas être bloqué(e) par plus de ${q.Max} créature(s).`, [s.cards[aid].key]); return true; }
          }
        }
        for (const id of p.zones.battlefield) { // Forge MustBlock : effet (Tolsimir, Fighter Class) et statique (Khârn the Betrayer)
          const b = s.cards[id]; if (!b || b.tapped || !isCreature(s.db, b)) continue;
          const mb = b.mustBlock && s.turn && b.mustBlock.turn === s.turn.n && s.cards[b.mustBlock.att] && cb.attackers[b.mustBlock.att] ? s.cards[b.mustBlock.att] : null;
          if (mb && !blockedBy(s, id).includes(mb.id) && (cb.attackers[mb.id] === pid || (cb.pw[mb.id] && (s.cards[cb.pw[mb.id]] || {}).ctrl === pid)) && canBlockAtt(s, b, mb)) { warn(s, pid, '§0 doit bloquer §1 si possible.', [b.key, mb.key]); return true; }
          { const lure = Object.keys(cb.attackers).map((x) => s.cards[x]).filter((a) => a && cb.attackers[a.id] === pid && /All creatures able to block CARDNAME do so/i.test(info(s.db, a).text) && canBlockAtt(s, b, a));
            if (lure.length && canBlockAny(s, b, pid) && !lure.some((a) => blockedBy(s, id).includes(a.id))) { warn(s, pid, '§0 doit bloquer §1 (toutes les créatures capables de la bloquer le font).', [b.key, lure[0].key]); return true; } }
          if (!cb.blockers[id] && (fgStat(s, 'MustBlock', { card: b }) || (s.turn && b.mustBlockT === s.turn.n)) && canBlockAny(s, b, pid)) { warn(s, pid, '§0 bloque à chaque combat si possible.', [b.key]); return true; }
        }
        for (const [o, q] of fgStatsAll(s, 'BlockRestrict')) if (Object.keys(cb.blockers).length > +q.MaxBlockers) { warn(s, pid, `Au plus ${q.MaxBlockers} créature(s) peuvent bloquer ce combat (§0).`, [o.key]); return true; }
        { let bt = 0; const myB = Object.keys(cb.blockers).filter((b) => s.cards[b] && s.cards[b].ctrl === pid); // Forge CantBlockUnless (Archangel of Tithes)
          for (const b of myB) for (const [o, f] of fgStatsAll(s, 'CantBlockUnless')) if (fgValid(s, o, f.ValidCard || 'Creature', { card: s.cards[b] })) bt += +f.Cost;
          if (bt && !a.manual) { const plan = planPay(s, pid, '', 0, bt, myB); if (!plan.ok) { warn(s, pid, `Bloquer coûte {${bt}} : pas assez de mana. Retire des bloqueurs.`); return true; }
            const paid = execPay(s, pid, plan); L(s, pid, `${p.name} paie {${bt}} pour bloquer${paid && paid.length ? ' — engage : ' + paid.join(', ') : ''}.`, [], 'combat'); } }
        cb.pending = cb.pending.filter((q) => q !== pid);
        const mine = Object.keys(cb.blockers).filter((b) => s.cards[b].ctrl === pid);
        const refs = []; const parts = mine.map((b) => { refs.push(s.cards[b].key); const i = refs.length - 1; const ats = blockedBy(s, b).filter((x) => s.cards[x]).map((x) => { refs.push(s.cards[x].key); return '§' + (refs.length - 1); }); return `§${i} bloque ${ats.join(' et ')}`; });
        L(s, pid, mine.length ? `🛡 ${p.name} : ${parts.join(', ')}.` : `${p.name} ne bloque pas.`, refs, 'combat');
        if (!cb.pending.length) {
          cb.blocked = {};
          for (const b of Object.keys(cb.blockers)) for (const x of blockedBy(s, b)) cb.blocked[x] = true;
          startPrio(s);
          for (const b of Object.keys(cb.blockers)) { fire(s, 'blocks', { card: s.cards[b], other: s.cards[cb.blockers[b]] }); fire(s, 'allyBlocks', { card: s.cards[b], other: s.cards[cb.blockers[b]] }); }
          for (const b of Object.keys(cb.blockers)) for (const x of blockedBy(s, b)) fire(s, 'F:Blocks', { card: s.cards[b], other: s.cards[x] });
          for (const x of Object.keys(cb.attackers)) {
            if (!s.cards[x]) continue;
            if (!cb.blocked[x]) { fire(s, 'F:AttackerUnblocked', { card: s.cards[x] }); continue; }
            fire(s, 'F:AttackerBlocked', { card: s.cards[x] }); fire(s, 'blocked', { card: s.cards[x], pid: cb.attackers[x] }); // pid = joueur défenseur (afflict)
            for (const b of blockersOf(s, x)) fire(s, 'F:AttackerBlockedByCreature', { card: s.cards[x], other: s.cards[b] });
            if (kwOf(s, s.cards[x]).flanking) for (const b of blockersOf(s, x)) if (s.cards[b] && !kwOf(s, s.cards[b]).flanking) { const a = s.cards[x]; // 702.25 Flanking
              pushItem(s, { kind: 'ability', trig: true, srcId: a.id, key: a.key, ctrl: a.ctrl, text: 'Target creature gets -1/-1 until end of turn.', cond: 'flanquement', needT: false, nT: 1, targets: [{ id: b }] }); L(s, a.ctrl, `⚡ Flanquement de §0 : §1 prend -1/-1.`, [a.key, s.cards[b].key], 'trigger'); }
          }
        }
        return true;
      }
      case 'damageCard': {
        const c = s.cards[a.id]; if (!c) return true;
        dealDamage(s, null, null, { id: a.id }, a.n);
        L(s, pid, `${p.name} inflige ${a.n} blessure(s) à §0.`, [c.key]);
        return true;
      }
      case 'pump': {
        const c = s.cards[a.id]; if (!c) return true;
        c.mods = (c.mods || []).concat({ p: a.p, t: a.t });
        L(s, pid, `§0 gagne ${a.p >= 0 ? '+' : ''}${a.p}/${a.t >= 0 ? '+' : ''}${a.t} jusqu'à la fin du tour.`, [c.key]);
        return true;
      }
      case 'addMana': {
        const col = String(a.color || '').toUpperCase(); if (!ALL5.concat('C').includes(col)) return true;
        p.pool = Object.assign(emptyPool(), p.pool || {}); p.pool[col] += Math.max(1, Math.min(20, a.n || 1));
        L(s, pid, `${p.name} ajoute {${col}}×${a.n || 1} à sa réserve (manuel).`, [], 'warn');
        return true;
      }
      case 'forceEnd': {
        if (pid !== t.pid && pid !== hostPid) return true;
        s.stack = []; s.combat = null; s.choices = [];
        L(s, pid, `${p.name} termine le tour.`, [], 'sys');
        finishCleanup(s);
        return true;
      }
    }
    return false;
  }

  function after(s) {
    if (s.phase !== 'game' || !s.turn || s.turn.step === 'mulligan') return;
    sba(s);
    autoLoop(s);
  }

  function begin(s) {
    s.stack = []; s.prio = null; s.combat = null; s.keep = []; s.winner = null; s.choices = []; s.monarch = null; s.initiative = null;
    for (const pid of s.order) {
      const p = s.players[pid]; p.lost = false; p.blessing = false; p.story = false; p.dungeon = null; p.dungeonsDone = 0; p.landsPlayed = 0; p.extraLands = 0; p.skipTurn = 0; p.pool = emptyPool(); p.drewEmpty = false;
      for (const id of p.zones.command) s.cards[id].isCmd = true;
    }
    s.turn.step = 'mulligan';
  }

  // Outil d'analyse : ce que le moteur ne sait pas encore faire pour une carte (sans jouer de partie).
  function coverage(db, key) {
    const z = () => ({ library: [], hand: [], graveyard: [], battlefield: [], exile: [], command: [] });
    const s = { db, cards: {}, stack: [], order: ['a', 'b'], turn: { pid: 'a' }, log: [], players: { a: { name: 'A', life: 40, zones: z() }, b: { name: 'B', life: 40, zones: z() } } };
    const i = info(db, { key, level: 99, counters: { charge: 99 } }); // Classes : on vérifie les capacités de tous les niveaux
    const out = { name: i.name, manual: [], trigUnknown: [], other: [] };
    const dry = (text) => { const it = { ctrl: 'a', targets: [], key, x: 0, dry: true, dryOut: [] }; try { applyEffects(s, it, text, null); } catch (e) { it.dryOut.push('(erreur) ' + text); } return it.dryOut; };
    // Effet compris par le script Forge : pas « à la main »
    const sc = fgScript(db[key], i.name); const fgOk = (ref) => !!(sc && ref && fgChainOk(sc, ref));
    const spRef = sc && sc.abil.filter((p) => p.SP).length === 1 ? 'A#' + sc.abil.findIndex((p) => p.SP) : null;
    // ce que Forge ne décrit pas (coût alternatif, tempête…) reste « à la main »
    const left = (ref, desc, items) => (fgOk(ref) ? fgLeft(sc, ref, desc, items) : items);
    // Carte entièrement pilotée par son script Forge (tous ses déclencheurs et capacités acceptés) :
    // le texte Oracle n'est jamais lu, ses fragments ne sont donc pas des manques.
    const fgDriven = sc && (i.trig.length + i.acts.length > 0
      ? i.trig.every((t) => t.fgx && fgOk(t.fgx)) && i.acts.every((a) => a.fgx && fgOk(a.fgx))
      : !!(spRef && fgOk(spRef)));
    if (fgDriven) return out;
    if (/\b(Instant|Sorcery)\b/.test(i.type)) {
      const body = i.text.split('\n').filter((l) => !/^(When|Whenever|At)\b/i.test(l) && !/^[^:"]{1,90}:/.test(l) && !Object.keys(parseKw(l)).length && !parseRuleMods(l).length).join('\n');
      out.manual.push(...left(spRef, '', dry(body)));
    }
    // Comparaison normalisée : « this creature » / « CARDNAME » / le nom de la carte désignent la même chose
    const nrmT = (x) => { let y = String(x).toLowerCase().replace(/\bthis (?:creature|permanent|artifact|enchantment|land|card|spell|token)\b/g, '§').replace(/\bcardname\b/g, '§');
      if (i.name) y = y.split(String(i.name).toLowerCase()).join('§');
      return y.replace(/\s+/g, ' ').trim(); };
    const trigLines = new Set(i.trig.map((t) => t.text));
    const trigNorm = new Set(i.trig.map((t) => nrmT(t.text)));
    // Un déclencheur lu par le texte peut être décrit par un AUTRE déclencheur Forge de la carte
    // (Moraug : landfall lu par le texte, effet décrit par le déclencheur ChangesZone du script).
    const fgTrigAlt = (i.trig.find((x) => x.fgx && fgOk(x.fgx)) || {}).fgx || null;
    for (const t of i.trig) out.manual.push(...left(t.fgx || fgTrigAlt, t.fgDesc, dry(t.eff)).map((x) => '[déclencheur] ' + x));
    for (const a of i.acts) if (!a.mana) out.manual.push(...left(a.fgx, '', dry(a.effect)).map((x) => '[capacité] ' + x));
    for (let l of lines2(i.text)) {
      if (!l.trim()) continue;
      const l2 = l.replace(/^(?:\.{1,3}\s*)?[A-Z][\w' -]{2,30} — /, ''); // « . . . Catch — … » (Captain America)
      // « When this Class becomes level N, … » : poussé dynamiquement à la montée de niveau (motif « level N »), pas dans i.trig
      const lc = l2.match(/^When this Class becomes level \d+, (.+)$/i);
      if (lc) { out.manual.push(...left(null, '', dry(lc[1])).map((x) => '[niveau] ' + x)); continue; }
      if (/^(When|Whenever|At)\b[^,]*,/.test(l2)) { if (!trigLines.has(l2) && !trigNorm.has(nrmT(l2)) && !parseRuleMods(l2).length) out.trigUnknown.push(l2); continue; }
      if (/\b(Instant|Sorcery)\b/.test(i.type)) continue;
      if (/enter(?: the battlefield)? as a copy of|don't untap during their controllers' untap steps|^Aftermath$|^Devoid$|^Soulbond\b|^Reconfigure\b|^(?:Multikicker|Kicker|Offspring|Bestow) \{|^\/\/$|enters(?: the battlefield)? tapped|choose a (creature type|colou?r)|^Enchant\b|^Partner\b|^Companion\b|^Changeling\b|^Ascend\b|^Convoke\b|^Exalted\b|^Hideaway\b|^Station\b|enters(?: the battlefield)? with (?:X|a|an|one|two|three|four|five|six|\d+) [+-]1\/[+-]1 counters? on it|gets [+-]1\/[+-]1 for each unspent mana you have|If you would lose unspent mana, that mana becomes colorless instead|^You may cast CARDNAME as though it had flash|^As long as CARDNAME is paired with another creature|choose a card type|^Echo\b|^Dash \{|^Daybound\b|^A deck can have any number of cards named/i.test(l)) continue;
      if ((i.fgCov || []).includes(l)) continue;
      // Saga : les chapitres « I — … » sont déjà pilotés par le script Forge (K:Chapter), pas par le texte Oracle
      if (/^[IVX]+(?:, ?[IVX]+)* — /.test(l) && /\bSaga\b/.test(i.type) && /K:Chapter:/.test(String((db[key] || {}).forge || ''))) continue;
      if (/^[^:"]{1,90}:/.test(l) || Object.keys(parseKw(l)).length || parseStatics(l).length || parseRuleMods(l).length || /^\(.*\)$/.test(l) || /^Equip\b/i.test(l)) continue;
      out.other.push(l);
    }
    return out;
  }

  // Remplacement « exilez-la au lieu de la mettre au cimetière » : { pid, ctr } du permanent qui le crée, ou null
  // Effet en plus du remplacement (Kalitas : « … and create a 2/2 black Zombie token »)
  function gyReplSub(s, r) { if (r.sub && r.sc) forgeRun(s, { ctrl: r.src.ctrl, key: r.src.key, srcId: r.src.id, targets: [] }, r.sc, r.sub, { me: r.src, src: r.src, lki: [], ti: 0 }); }
  const dieWord = (s, c) => (!c.token && gyRepl(s, c, 'battlefield') ? 'est détruite' : 'meurt'); // exilée à la place : elle ne meurt pas
  function gyRepl(s, c, fromZone) {
    const own = info(s.db, c).statics.filter((st) => st.scope === 'fgrep' && st.rp.k === 'gy' && /\bSelf\b/.test(st.fg.ValidCard || '')).map((st) => [c, st.fg, st.rp]);
    for (const [o, p, r] of own.concat(fgRepls(s, 'gy'))) {
      if (p.Origin === 'Battlefield' && fromZone !== 'battlefield') continue;
      if (o !== c && /\bSelf\b/.test(p.ValidCard || '')) continue;
      if ((p.ValidCard && !fgValid(s, o, p.ValidCard, { card: c })) || (p.ValidLKI && !fgValid(s, o, p.ValidLKI, { card: c }))) continue;
      return { src: o, playMV: o !== c && /you may play cards exiled with/i.test(info(s.db, o).text), ctr: r.ctr, zone: r.zone || 'exile', shuffle: r.shuffle, sub: r.sub, sc: p && r.sub ? fgScript(s.db[o.key], info(s.db, o).name) : null };
    }
    return null;
  }
  MT.Rules = { sba, drawMore: (s, pid) => { const P = s.players[pid]; const ds = s.turn && s.turn.step === 'draw' && s.turn.pid === pid; const first = ds && P.dsFirst !== s.turn.n; if (ds) P.dsFirst = s.turn.n;
      const k = fgRepls(s, 'draw').filter(([o, , rp]) => rp.more && o.ctrl === pid && !(rp.nf && first)).length; return k ? 2 ** k - 1 : 0; },
    drawRep: (s, pid) => { // 614.11 : la pioche est remplacée (le joueur choisirait l'ordre ; le premier remplacement s'applique)
      // Dredge : « if you would draw a card, you may mill N cards instead… » (Dakmor Salvage)
      { const P = s.players[pid];
        if (P && s.turn && s.turn.step !== 'mulligan') {
          if (P.noDredgeOnce) P.noDredgeOnce = false;
          else {
            const cands = (P.zones.graveyard || []).filter((id) => s.cards[id] && info(s.db, s.cards[id]).rmods.some((m) => m.k === 'dredge'));
            if (cands.length && !P.dredgeAsk) {
              P.dredgeAsk = true;
              addPick(s, pid, 'Dredge : meuler à la place de piocher ?', cands.concat('none'), { op: 'dredge' }, null, 0,
                cands.map((id) => `${St().cardName(s, s.cards[id])} — meuler ${info(s.db, s.cards[id]).rmods.find((m) => m.k === 'dredge').n}`).concat('Non, piocher normalement'));
              return true; // la pioche est suspendue jusqu'au choix
            }
          }
        } }
      const r = fgRepls(s, 'drawRep').find(([o, p]) => fgValid(s, o, p.ValidPlayer, { pid })); if (!r) return false;
      const [o, , rp] = r; const sc = fgScript(s.db[o.copyOf || o.key], info(s.db, o).name); if (!sc) return false;
      L(s, pid, `${pn(s, pid)} ne pioche pas : effet de remplacement de §0.`, [o.key]);
      forgeRun(s, { ctrl: o.ctrl, key: o.key, srcId: o.id, ctxPid: pid, text: '' }, sc, rp.ref, { me: o, lki: [], ti: 0 }); return true; },
    drawWin: (s, pid) => { if (!fgRepls(s, 'draw').some(([o, , rp]) => rp.win && o.ctrl === pid) || fgRepls(s, 'win').some(([o, rp]) => fgValid(s, o, rp.ValidPlayer, { pid }))) return false;
      for (const o of living(s)) if (o !== pid) s.players[o].lost = true; L(s, pid, `🏆 ${pn(s, pid)} gagne la partie (pioche avec une bibliothèque vide).`, [], 'sys'); return true; },
    onFaceUp: (s, c, pid) => { for (const [o, , rp] of fgRepls(s, 'faceup')) if (o.id === c.id) { const got = addCtr(s, c, rp.ctr, rp.n); L(s, c.ctrl, `§0 est retourné(e) face visible avec ${got} marqueur(s) ${rp.ctr}.`, [c.key]); } fire(s, 'F:TurnFaceUp', { card: c, pid }); },    cantGyEnter: (s, c) => bfCards(s).some((o) => info(s.db, o).statics.some((st) => st.noGyEnter)),
    // « … cards in graveyards (and libraries) can't enter the battlefield » (Soulless Jailer, Grafdigger's Cage, Weathered Runestone)
    cantGyEnter: (s, c, fromZone) => { if (!c || !c.key) return false; const ty = info(s.db, c).type || '';
      for (const o of bfCards(s)) for (const st of info(s.db, o).statics) {
        if (!st.noGyEnter && !st.noGyLibEnter) continue;
        const lib = fromZone === 'library';
        if (lib && !st.noGyLibEnter) continue;              // Soulless Jailer : cimetières seulement
        if (st.creatureOnly && !/\bCreature\b/.test(ty)) continue;
        if (st.nonland && /\bLand\b/.test(ty)) continue;
        return true; }
      return false; },
    protects: (s, a, b) => protects(s, a, b), // exposé pour les tests (protection contre un type choisi)
    emptyPools: (s) => emptyPools(s),         // exposé pour les tests (mana non dépensé)
    cantDraw: (s, pid) => { const d = s.players[pid].drawT; return !!fgStat(s, 'CantDraw', { pid, drawn: d && s.turn && d.n === s.turn.n ? d.k : 0 }); }, handAlts, gyRepl, gyReplSub, _combatDamage: combatDamage, coverage, _fg: { fgScript, fgWhy, fgParams, fgTOk, fgChainOk, FG_MODES, FG_PARAMS, fgKnown, forgeStatics, fgRepl, FG_API, clean, parseStatics, parseKw, parseRuleMods, fgNorm, parseTriggers, parseActs, fgAmountOk, fire, extraTrigFor, enter, enterRoom, resolveAttackDelayed, oaCtrl, manaUnits, addCtr, fire, fgWhy, fgScript, fgEntry, kwOf }, _apply: applyEffects, _answerPick: answerPick, _info: info, _onEnter: onEnter, STEPS, STEP_FR, KW_FR, info, pt, faceDownPT, kwOf, isCreature, canAttack, canBlockAny, canBlockAtt, blockCap, action, after, begin, onMove, onDraw, castCheck, optCosts, cantExile, altPlays,    tgtCands,
    setCards,
    fillTypes,
    missingTypes,
    cardTypes: (s, c) => {
      const ty = typeOfCard(s.db, c);
      return PTYPES.filter((t) => new RegExp('\\b' + t + '\\b').test(ty)).join(' ') || normTy(ty);
    },
    tgtDbg: (s, pid, sid) => {
      const it = (s.stack || []).find((x) => x.sid === sid); if (!it) return ['objet absent'];
      const txt = it.tText || it.text; const src = s.cards[it.cardId || it.srcId]; const out = ['texte=' + String(txt).slice(0, 60)];
      for (const c of bfCards(s)) out.push(`${c.key.slice(0, 12)} type=${c.faceDown ? 'creature' : PTYPES.filter((t) => isType(s.db, c, t)).join(' ')} legal=${targetLegal(s, txt, { id: c.id })} champs=${Object.keys((s.db[c.key] || {})).join(',')}`);
      return out.slice(0, 6);
    }, specialCheck, activateCheck, ruleMods, matchF, matchSearch, manaUnits, canTapForMana, planPay, parseCost };
})();
