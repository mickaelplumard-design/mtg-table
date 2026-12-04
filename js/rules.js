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
    'haste', 'defender', 'infect', 'hexproof', 'shroud', 'flash', 'wither', 'prowess'];
  const KW_FR = { flying: 'vol', reach: 'portée', vigilance: 'vigilance', trample: 'piétinement', deathtouch: 'contact mortel', lifelink: 'lien de vie',
    'first strike': 'initiative', 'double strike': 'double initiative', menace: 'menace', indestructible: 'indestructible', haste: 'célérité',
    defender: 'défenseur', infect: 'infection', hexproof: 'défense talismanique', shroud: 'linceul', flash: 'flash', wither: 'flétrissure', prowess: 'prouesse' };
  const ALL5 = ['W', 'U', 'B', 'R', 'G'];

  // ---------- Lecture des cartes ----------
  const cache = {};
  const EMPTY = { type: '', name: '', text: '', kw: {}, trig: [], acts: [], statics: [], rmods: [] };
  function faceData(db, c) {
    const d = db[c.copyOf || c.key] || {};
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
      const f = d.faces[c.back ? 1 : 0] || d.faces[0];
      return { name: f.name || '', type: f.type || '', text: f.text || '', power: f.power, toughness: f.toughness, loyalty: c.back ? null : d.loyalty, cost: f.cost != null ? f.cost : d.cost };
    }
    return { name: d.name || '', type: d.type || '', text: d.text || '', power: d.power, toughness: d.toughness, loyalty: d.loyalty, cost: d.cost };
  }
  function clean(text, name) {
    let t = String(text || '').replace(/\([^)]*\)/g, '').replace(/[ \t]+/g, ' ');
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
  function kwList(str) { return String(str).toLowerCase().split(/,\s*(?:and\s+)?|\s+and\s+/).map((k) => k.trim()).filter((k) => KW.includes(k)); }
  function parseKw(text) {
    const kw = {};
    for (const line of text.split('\n')) {
      const parts = line.toLowerCase().replace(/\.$/, '').split(/,\s*|;\s*/).map((p) => p.trim()).filter(Boolean);
      const isKw = (p) => KW.some((k) => p === k || p.startsWith(k + ' ')) || /^(ward|protection|equip|enchant|.*walk$|cumulative|kicker|flashback|cycling|cascade)/.test(p);
      if (parts.length && parts.every(isKw)) for (const p of parts) { const k = KW.find((k) => p === k || p.startsWith(k + ' ')); if (k) kw[k] = true; }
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
  function parseTriggers(text) {
    const out = [];
    for (let line of lines2(text)) {
      line = line.replace(/^[A-Z][\w' -]{2,30} — /, '');
      const hide = line.match(/^Hideaway (\d+)/i); // Dissimulation : capacité d'arrivée (texte de rappel)
      if (hide) { out.push({ ev: 'etb', f: {}, cond: 'When CARDNAME enters', eff: `Look at the top ${hide[1]} cards of your library. Exile one of them face down. Put the rest on the bottom of your library in a random order.`, text: line }); continue; }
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
      if (self && (/\bdies\b/.test(cond) || /put into a graveyard from the battlefield/.test(cond))) evs.push('dies');
      if (self && /deals combat damage to a player/.test(cond)) evs.push('cdmg');
      let w;
      if (self && (w = cond.match(/becomes the target of (a spell or ability|a spell|an ability)( an opponent controls)?/))) {
        evs.push('targeted'); f.spell = /spell/.test(w[1]); f.ability = /ability/.test(w[1]); f.opp = !!w[2];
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
      if (/^whenever (a|an|another|one or more)( other)?( nontoken)? creatures?( you control)? dies?/.test(cond)) {
        evs.push('creatureDies'); f.another = /another|other/.test(cond); f.you = /you control/.test(cond); f.nontoken = /nontoken/.test(cond);
      }
      // « Whenever a Dragon you control attacks », « Whenever one or more creatures you control attack », « Whenever you attack »
      if (!self && (w = cond.match(/^whenever (a|an|another|one or more) (other )?(nontoken )?(.*?)\s*you control attacks?\b/))) {
        const fl = w[4].replace(/\bcreatures?\b/, '').trim();
        if (w[1] === 'one or more') { evs.push('youAttack'); f.filter = fl; }
        else { evs.push('allyAttacks'); f.filter = fl; f.another = /another|other/.test(w[1] + (w[2] || '')); f.nontoken = !!w[3]; }
      } else if (/^whenever you attack\b/.test(cond)) evs.push('youAttack');
      if ((w = cond.match(/^whenever you cast (?:(?:a|an|your first|your second|your) )?(.*?)spell/))) { evs.push('cast'); f.filter = w[1].trim(); }
      if (/^whenever an opponent casts/.test(cond)) evs.push('oppcast');
      if (/^whenever an opponent draws (a|one or more) cards?/.test(cond)) evs.push('oppdraw');
      else if (/^whenever (a|each) player draws (a|one or more) cards?/.test(cond)) evs.push('anydraw');
      else if (/^whenever you draw (a|one or more) cards?/.test(cond)) evs.push('youdraw');
      if (/^whenever you gain life/.test(cond)) evs.push('gainlife');
      if (/^whenever an opponent discards a card/.test(cond)) evs.push('oppdiscard');
      if (/^whenever (equipped|enchanted) creature dies/.test(cond)) { evs.push('creatureDies'); f.equipped = true; }
      if (/^whenever you play a card from exile|^whenever you cast a spell from exile/.test(cond)) evs.push('playExile');
      for (const ev of evs) out.push({ ev, f, cond: m[1] + m[2], eff, text: line });
    }
    return out;
  }
  function who(w) { return w === 'your' ? 'you' : w === "each opponent's" ? 'opp' : 'any'; }
  function parseActs(text) {
    const out = [];
    for (const line of lines2(text)) {
      const eq = line.match(/^Equip (\{[^}]+\}(?:\{[^}]+\})*)\.?$/i);
      if (eq) { out.push({ cost: eq[1], effect: 'Attach CARDNAME to target creature you control.', equip: true, sorcery: true, tap: false, mana: false }); continue; }
      const m = line.match(/^([^:"]{1,90}):\s*([\s\S]+)$/);
      if (!m) continue;
      const cost = m[1].trim();
      const loy = cost.match(/^([+−-]?)(\d+|X)$/);
      if (!(cost.includes('{') || loy || /^(sacrifice|discard|pay|remove|exile|tap|return|put)/i.test(cost))) continue;
      let effect = m[2].trim();
      const sorcery = /Activate only as a sorcery/i.test(effect) || !!loy;
      effect = effect.replace(/\s*Activate only (as a sorcery|once each turn)[^.]*\.?/gi, '').trim();
      out.push({
        cost, effect, tap: /\{T\}/.test(cost), mana: /^(?:choose a color\. )?add\b/i.test(effect), sorcery,
        loyalty: loy ? (loy[2] === 'X' ? null : (loy[1] === '-' || loy[1] === '−' ? -1 : 1) * +loy[2]) : undefined,
        loyX: !!(loy && loy[2] === 'X'),
        sacSelf: /sacrifice CARDNAME/i.test(cost),
        payLife: +((cost.match(/pay (\d+) life/i) || [])[1] || 0),
      });
    }
    return out;
  }
  function parseStatics(text) {
    const out = [];
    for (let l of text.split('\n')) {
      l = l.replace(/\.$/, '');
      let m;
      if ((m = l.match(/^Each creature you control(?: with (\w+))? assigns combat damage equal to its toughness rather than its power( and can attack as though it didn't have \w+)?$/i))) {
        out.push({ scope: 'you', withKw: m[1] ? m[1].toLowerCase() : null, p: 0, t: 0, kw: m[2] ? ['toughDmg', 'attackDef'] : ['toughDmg'] }); continue;
      }
      if ((m = l.match(/^Creatures you control(?: with (\w+))? can attack as though they didn't have defender$/i))) { out.push({ scope: 'you', withKw: m[1] ? m[1].toLowerCase() : null, p: 0, t: 0, kw: ['attackDef'] }); continue; }
      if ((m = l.match(/^Each (legendary|token) creature you control gets ([+-]\d+)\/([+-]\d+)$/i))) { out.push({ scope: 'you', sub: m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase(), p: +m[2], t: +m[3], kw: [] }); continue; }
      if ((m = l.match(/^(Other )?creatures you control with (\w+) get ([+-]\d+)\/([+-]\d+)$/i))) { out.push({ scope: 'you', other: !!m[1], withKw: m[2].toLowerCase(), p: +m[3], t: +m[4], kw: [] }); continue; }
      const color = (w) => /^(white|blue|black|red|green|colorless|multicolored|nontoken|token|attacking|blocking|tapped|untapped|legendary)$/i.test(w || '');
      if ((m = l.match(/^(Other )?(?:(\w+) )?creatures you control get ([+-]\d+)\/([+-]\d+)(?: and have ([a-z ,]+))?$/i))) {
        if (!color(m[2])) out.push({ scope: 'you', other: !!m[1], sub: m[2] || null, p: +m[3], t: +m[4], kw: m[5] ? kwList(m[5]) : [] });
      } else if ((m = l.match(/^(Other )?(?:(\w+) )?creatures you control have ([a-z ,]+)$/i))) {
        if (!color(m[2])) out.push({ scope: 'you', other: !!m[1], sub: m[2] || null, p: 0, t: 0, kw: kwList(m[3]) });
      } else if ((m = l.match(/^(Other )?([A-Z][a-z]+?)s you control (?:get ([+-]\d+)\/([+-]\d+)(?: and have ([a-z ,]+))?|have ([a-z ,]+))$/)) && !/^(Creature|Permanent|Land|Artifact|Enchantment|Token|Spell)$/.test(m[2])) {
        out.push({ scope: 'you', other: !!m[1], sub: m[2], p: m[3] ? +m[3] : 0, t: m[4] ? +m[4] : 0, kw: kwList(m[5] || m[6] || '') });
      } else if ((m = l.match(/^Creatures your opponents control get ([+-]\d+)\/([+-]\d+)$/i))) {
        out.push({ scope: 'opp', p: +m[1], t: +m[2], kw: [] });
      } else if ((m = l.match(/^All creatures get ([+-]\d+)\/([+-]\d+)$/i))) {
        out.push({ scope: 'all', p: +m[1], t: +m[2], kw: [] });
      } else if ((m = l.match(/^(?:Equipped|Enchanted) creature gets ([+-]\d+)\/([+-]\d+)(?: and has ([a-z ,]+))?$/i))) {
        out.push({ scope: 'att', p: +m[1], t: +m[2], kw: m[3] ? kwList(m[3]) : [] });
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
      if ((m = l.match(/^Plot ((?:\{[^}]+\})+)/i))) out.push({ k: 'plot', cost: m[1] });
      if ((m = l.match(/^Unearth ((?:\{[^}]+\})+)/i))) out.push({ k: 'unearth', cost: m[1] });
      // Cyclage (« Cycling {2} », « Swampcycling {2} », « Basic landcycling {1} »)
      if ((m = l.match(/^(?:([A-Za-z ]+?)cycling|Cycling) ((?:\{[^}]+\})+)/i))) out.push({ k: 'cycling', cost: m[2], find: m[1] ? m[1].trim().toLowerCase() : null });
      if ((m = l.match(/^Crew (\d+)/i))) out.push({ k: 'crew', n: +m[1] });
      if (/^Station\b/i.test(l)) out.push({ k: 'station' });
      if ((m = l.match(/^Ward (\{[^}]+\}(?:\{[^}]+\})*)/i))) out.push({ k: 'ward', cost: m[1] });
      else if ((m = l.match(/^Ward—Pay (\d+) life/i))) out.push({ k: 'ward', life: +m[1] });
      if (/(?:^|, )Convoke(?: \(|,|$)/i.test(l)) out.push({ k: 'convoke' });
      if (/(?:^|, )Exalted(?: \(|,|$)/i.test(l)) out.push({ k: 'exalted' });
      if (/^If you control a commander, you may cast CARDNAME without paying its mana cost/i.test(l)) out.push({ k: 'freeCmd' });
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
  function info(db, c) {
    if (!c || !c.key) return EMPTY;
    if (c.faceDown) return { type: 'Creature', name: '', text: '', power: '2', toughness: '2', kw: {}, trig: [], acts: [], statics: [], rmods: [] };
    const base = c.copyOf || c.key;
    const k = base + (c.back ? '#b' : '') + (c.half != null ? '#h' + c.half : '') + (c.permKw ? '#k' : '') + (c.nonLeg ? '#nl' : '') + (c.notCre ? '#nc' : '') + (c.crewed ? '#cr' : '') + (c.level > 1 ? '#lv' + c.level : '') + (c.counters && c.counters.charge ? '#ch' + c.counters.charge : '');
    if (cache[k] && cache[k].src === db[base]) return cache[k];
    const f = Object.assign({}, faceData(db, c));
    if (c.nonLeg) f.type = String(f.type || '').replace(/\bLegendary\s+/g, '');
    if (c.notCre) f.type = String(f.type || '').replace(/\s*\bCreature\b/, '').replace(/\s+—.*$/, ''); // Enduring revenu : enchantement non-créature // copie « sauf qu'elle n'est pas légendaire » (Spark Double…)
    if (c.crewed && !/\bCreature\b/.test(f.type)) f.type = String(f.type).replace(/\bArtifact\b/, 'Artifact Creature'); // véhicule piloté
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
    const r = { src: db[base], type, name: f.name, text, cost: f.cost || '', power: f.power, toughness: f.toughness, loyalty: f.loyalty,
      kw: parseKw(text), trig: parseTriggers(text), acts: parseActs(text), statics: parseStatics(text), rmods: parseRuleMods(text) };
    cache[k] = r; return r;
  }
  const num = (v) => { const n = parseInt(v, 10); return isNaN(n) ? 0 : n; };
  const isType = (db, c, t) => new RegExp('\\b' + t + '\\b').test(info(db, c).type);
  const isCreature = (db, c) => isType(db, c, 'Creature');
  // Permanents en jeu (sans ceux « hors phase », traités comme s'ils n'existaient pas)
  function bfCards(s) { const out = []; for (const pid of s.order) for (const id of s.players[pid].zones.battlefield) if (s.cards[id] && s.cards[id].key && !s.cards[id].phased) out.push(s.cards[id]); return out; }

  // Effets continus (bonus, équipements, auras)
  function fx(s, c) {
    const r = { p: 0, t: 0, kw: {} };
    if (!c || !c.key || !s.players) return r;
    const cre = isCreature(s.db, c);
    for (const o of bfCards(s)) {
      for (const st of info(s.db, o).statics) {
        let ok = false;
        if (st.scope === 'att') ok = o.attachedTo === c.id;
        else if (!cre) ok = false;
        else if (st.scope === 'you') ok = o.ctrl === c.ctrl && !(st.other && o === c) && (!st.sub || new RegExp('\\b' + st.sub + '\\b', 'i').test(info(s.db, c).type));
        else if (st.scope === 'opp') ok = o.ctrl !== c.ctrl;
        else if (st.scope === 'all') ok = true;
        if (ok && st.withKw) ok = !!(info(s.db, c).kw[st.withKw] || (c.kwTemp || {})[st.withKw]);
        if (!ok) continue;
        r.p += st.p; r.t += st.t; for (const k of st.kw) r.kw[k] = true;
      }
    }
    return r;
  }
  function kwOf(s, c) { return Object.assign({}, info(s.db, c).kw, fx(s, c).kw, c.permKw || {}, c.kwTemp || {}); }
  function pt(s, c) {
    const i = info(s.db, c);
    let p = num(i.power), t = num(i.toughness);
    if (c.setT != null) t = c.setT; // endurance fixée par un effet (Arbre de la rédemption…)
    if (c.setP != null) p = c.setP;
    const d = ((c.counters || {})['+1/+1'] || 0) - ((c.counters || {})['-1/-1'] || 0);
    p += d; t += d;
    for (const m of c.mods || []) { p += m.p; t += m.t; }
    const f = fx(s, c); p += f.p; t += f.t;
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
  function ruleMods(s, pid) {
    const r = { lands: 1, flash: [], nomax: false, maxHand: 7, gyLands: false, topLands: false, topAll: false, topSpells: [], lookTop: false, revealTop: false, reduce: [], tax: [], free: [], gyCast: [], stash: [], noLegend: false, tokDouble: 0, landsAny: false, noCounter: [], src: [] };
    const p = s.players && s.players[pid]; if (!p) return r;
    r.lands += p.extraLands || 0;
    if (p.extraLands) r.src.push({ k: 'land', txt: `+${p.extraLands} terrain(s) ce tour`, key: p.extraLandsKey });
    for (const c of bfCards(s)) {
      if (c.faceDown) continue;
      for (const m of info(s.db, c).rmods) {
        const mine = c.ctrl === pid;
        let used = true;
        switch (m.k) {
          case 'land': if (mine || m.all) r.lands += m.n; else used = false; break;
          case 'flash': if (mine) r.flash.push(m.f); else used = false; break;
          case 'nomax': if (mine) r.nomax = true; else used = false; break;
          case 'maxhand': if (mine) r.maxHand = m.n; else used = false; break;
          case 'gyLands': case 'topLands': case 'topAll': case 'lookTop': case 'revealTop': if (mine) r[m.k] = true; else used = false; break;
          case 'topSpells': if (mine) r.topSpells.push(m.f); else used = false; break;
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
          case 'noCounter': if (mine) r.noCounter.push(m.f); else used = false; break;
          case 'reduce': {
            if (!mine && !m.all) { used = false; break; }
            if (m.chosen && !c.chosenType) { used = false; break; }
            const m2 = Object.assign({}, m, { srcId: c.id, f: m.chosen ? (m.f + ' ' + c.chosenType).trim() : m.f });
            r.reduce.push(m2); r.src.push({ k: m.k, key: c.key, id: c.id, m: m2 }); used = false; break;
          }
          case 'tax': if (!m.opp || !mine) r.tax.push(m); else used = false; break;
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
    if (r.topAll || r.topLands || r.topSpells.length) r.lookTop = true;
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
    const d = s.db[o.key] || {}; const out = new Set();
    const cost = (o.back && d.faces && d.faces[1] ? d.faces[1].cost : d.cost) || '';
    for (const m of String(cost).matchAll(/\{([^}]+)\}/g)) for (const ch of m[1]) if ('WUBRG'.includes(ch)) out.add(ch);
    if (d.colors && typeof d.colors === 'string') for (const ch of d.colors.toUpperCase()) if ('WUBRG'.includes(ch)) out.add(ch);
    if (Array.isArray(d.colors)) for (const ch of d.colors) if ('WUBRG'.includes(ch)) out.add(ch);
    return [...out];
  }
  function manaUnits(s, c) {
    if (!c || !c.key || c.faceDown) return null;
    const i = info(s.db, c);
    // Lanterne chromatique : « Lands you control have "{T}: Add one mana of any color." »
    if (/\bLand\b/.test(i.type) && s.players && bfCards(s).some((o) => o.ctrl === c.ctrl && !o.faceDown && info(s.db, o).rmods.some((m) => m.k === 'landsAny'))) return [ALL5.slice()];
    if (/\bCreature\b/.test(i.type) && s.players && bfCards(s).some((o) => o.ctrl === c.ctrl && !o.faceDown && info(s.db, o).rmods.some((m) => m.k === 'creaturesAny'))) return [ALL5.slice()];
    // Tendre floraison, Ancien de Faeburrow : « For each color among permanents you control, add one mana of that color »
    if (/\{T\}: For each color among permanents you control, add one mana of that color/i.test(i.text)) {
      const cols = new Set();
      for (const o of bfCards(s)) if (o.ctrl === c.ctrl && !o.faceDown) for (const x of permColors(s, o)) cols.add(x);
      return cols.size ? [...cols].map((x) => [x]) : null;
    }
    if (i.manaU !== undefined) return i.manaU;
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
    return units;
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
    for (const k in pool) for (let n = 0; n < pool[k]; n++) units.push({ pool: k, o: [k] });
    for (const id of p.zones.battlefield) {
      const c = s.cards[id];
      if (!c || (Array.isArray(exclude) ? exclude.includes(id) : id === exclude) || c.ctrl !== pid || !canTapForMana(s, c)) continue;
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
    units.forEach((u, i) => { if (!used[i] && u.src && tapping.has(u.src)) leftover.push(u.o[0]); });
    return { ok: true, taps: [...tapping], pool: poolUse, life, leftover };
  }
  function execPay(s, pid, plan) {
    const p = s.players[pid];
    p.pool = Object.assign(emptyPool(), p.pool || {});
    for (const k in plan.pool) p.pool[k] -= plan.pool[k];
    for (const id of plan.taps) s.cards[id].tapped = true;
    for (const col of plan.leftover) p.pool[col]++;
    if (plan.life) p.life -= plan.life;
    return plan.taps.map((id) => St().cardName(s, s.cards[id]));
  }
  function addMana(s, pid, units, color) {
    const p = s.players[pid]; p.pool = Object.assign(emptyPool(), p.pool || {});
    const got = [];
    for (const u of units) { const col = color && u.includes(color) ? color : u[0]; p.pool[col]++; got.push('{' + col + '}'); }
    return got.join('');
  }
  function emptyPools(s) { for (const pid of s.order) s.players[pid].pool = emptyPool(); }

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
    if (ch.kind === 'discard') return loc.zone === 'hand' && loc.pid === ch.pid && (ch.filter !== 'land' || isType(s.db, c, 'Land'));
    if (loc.zone !== 'battlefield' || c.ctrl !== ch.pid) return false;
    if (!ch.filter || ch.filter === 'permanent') return true;
    if (ch.filter === 'nonland permanent') return !isType(s.db, c, 'Land');
    return isType(s.db, c, ch.filter.charAt(0).toUpperCase() + ch.filter.slice(1));
  }
  function candidates(s, ch) {
    const p = s.players[ch.pid];
    const ids = ch.kind === 'discard' ? p.zones.hand : bfCards(s).filter((c) => c.ctrl === ch.pid).map((c) => c.id);
    return ids.filter((id) => validFor(s, ch, s.cards[id]));
  }
  const CHV = { discard: 'défausse', sacrifice: 'sacrifie', bounce: 'renvoie en main' };
  const CHI = { discard: 'défausser', sacrifice: 'sacrifier', bounce: 'renvoyer en main' };
  function addChoice(s, pid, kind, n, filter, why, then) {
    s.choices = s.choices || [];
    s.nextCid = (s.nextCid || 0) + 1;
    const ch = { cid: 'h' + s.nextCid, pid, kind, n, filter: filter || null, why: why || '', then: then || null };
    const avail = candidates(s, ch).length;
    ch.n = Math.min(n, avail);
    if (ch.n <= 0) { if (then === 'cleanup') finishCleanup(s); return; }
    if (ch.n >= avail && !then) {
      // Pas de choix réel : on applique directement
      for (const id of candidates(s, ch).slice()) { const c = s.cards[id]; St().moveCard(s, pid, id, { zone: kind === 'bounce' ? 'hand' : 'graveyard' }, true); L(s, pid, `${pn(s, pid)} ${CHV[kind]} §0.`, [c.key]); if (kind === 'discard') fire(s, 'oppdiscard', { pid, card: c }); }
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
    St().moveCard(s, pid, id, { zone: ch.kind === 'bounce' ? 'hand' : 'graveyard' }, true);
    L(s, pid, `${pn(s, pid)} ${CHV[ch.kind]} §0.`, [c.key]);
    if (ch.kind === 'discard') fire(s, 'oppdiscard', { pid, card: c });
    ch.n--;
    if (ch.n <= 0 || !candidates(s, ch).length) {
      s.choices = s.choices.filter((x) => x !== ch);
      if (ch.then === 'cleanup') finishCleanup(s);
      if (abSac) { pushItem(s, abSac.item); if (s.prio) startPrio(s, pid); }
    }
  }

  // ---------- Pile ----------
  function pushItem(s, item) {
    s.nextSid = (s.nextSid || 0) + 1;
    item.sid = 's' + s.nextSid;
    item.targets = item.targets || [];
    s.stack.push(item);
    return item;
  }
  // Cibles à choisir au lancement (les cartes ciblées dans un cimetière se choisissent à la résolution).
  // Cible légale ? « target creature », « target artifact or enchantment », « target nonland permanent », « any target »…
  // Retourne false seulement si AUCUN « target … » du texte n'accepte cette cible (dans le doute : légale).
  const PTYPES = ['creature', 'artifact', 'enchantment', 'land', 'planeswalker', 'battle'];
  function targetLegal(s, text, x) {
    const descs = [...String(text || '').matchAll(/\b(any target|target [^.,;:]*)/gi)].map((m) => m[1].toLowerCase().split(/\b(?:that|with|you|an opponent|to|from|on|in|and|it|this|among|which|whose|if)\b/)[0]);
    if (!descs.length) return true;
    return descs.some((d) => {
      if (/any target/.test(d)) return x.pid || (x.id && /\b(Creature|Planeswalker|Battle)\b/.test(info(s.db, s.cards[x.id]).type));
      if (/\b(spell|ability|card|cards)\b/.test(d)) return true; // pile / cimetière : pas vérifié ici
      const wantsPlayer = /\b(player|opponent)\b/.test(d);
      const types = PTYPES.filter((t) => new RegExp('\\b(?<!non)' + t + 's?\\b').test(d));
      const perm = /\bpermanents?\b/.test(d);
      if (!types.length && !perm) return true; // descripteur inconnu (type de créature seul, etc.)
      if (x.pid) return wantsPlayer;
      const c = s.cards[x.id]; if (!c) return false; const ty = (c.faceDown ? 'Creature' : info(s.db, c).type).toLowerCase();
      const isPerm = PTYPES.some((t) => ty.includes(t));
      if (!isPerm) return false;
      for (const t of PTYPES) if (new RegExp('\\bnon' + t + '\\b').test(d) && ty.includes(t)) return false;
      return perm || types.some((t) => ty.includes(t));
    });
  }
  const countTargets = (text) => (String(text).replace(/\btarget\b[^.]*?\bcards?\b[^.]*?\bgraveyards?\b/gi, '').match(/\btarget\b/gi) || []).length;
  function spellCost(s, c) { return String(info(s.db, c).cost || '').split('//')[0].trim(); }

  // Cartes doubles (« Dusk // Dawn ») : quelle moitié ? Aftermath : 1re moitié depuis la main, 2e depuis le cimetière.
  function splitInfo(s, c, opts, zone) {
    const d = c && s.db[c.key];
    if (!d || !d.faces || d.faces.length < 2 || !['split', 'aftermath', 'adventure'].includes(d.layout)) return null;
    const half = opts && opts.half != null ? +opts.half : (d.layout === 'aftermath' && zone === 'graveyard' ? 1 : 0);
    return { half, aftermath: d.layout === 'aftermath', adventure: d.layout === 'adventure' };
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
      if (!own || land) { if (mp && (!land || mp.land)) out.push({ alt: 'may', via: 'depuis le cimetière', free: mp.free, anyMana: mp.anyMana, anyTime: mp.anyTime, exileAfter: mp.exileAfter, cost: mp.cost }); return out; }
      if (rmk('selfGy')) out.push({ alt: 'selfGy', via: 'depuis son cimetière' });
      const fb = rmk('flashback'); if (fb) out.push({ alt: 'flashback', via: 'avec flashback', cost: fb.cost, exileAfter: true });
      if (mp) out.push({ alt: 'may', via: mp.flashback ? 'avec flashback' : 'depuis son cimetière', free: mp.free, anyMana: mp.anyMana, anyTime: mp.anyTime, exileAfter: mp.exileAfter || mp.flashback, cost: mp.cost });
      const es = rmk('escape'); if (es && p.zones.graveyard.length - 1 >= es.n) out.push({ alt: 'escape', via: 'avec évasion', cost: es.cost, exileN: es.n });
      if (rmk('jumpstart') && p.zones.hand.length) out.push({ alt: 'jumpstart', via: 'avec saut (défausse une carte)', exileAfter: true, discard: 'card' });
      if (rmk('retrace') && p.zones.hand.some((h) => s.cards[h] && isType(s.db, s.cards[h], 'Land'))) out.push({ alt: 'retrace', via: 'avec rétrospection (défausse un terrain)', discard: 'land' });
      const di = rmk('disturb'); if (di) out.push({ alt: 'disturb', via: 'avec perturbation (face arrière)', cost: di.cost, back: true });
      const hz = rmk('harmonize'); if (hz) out.push({ alt: 'harmonize', via: 'avec harmonisation', cost: hz.cost, exileAfter: true });
      for (const g of rm.gyCast) {
        if (g.once && !my) continue;
        if (g.once && (p.gyUsed || {})[g.srcId] === s.turn.n) continue;
        if (!matchF(s, c, g.f || '') || (g.mv != null && ((s.db[c.key] || {}).cmc || 0) > g.mv)) continue;
        const src = s.cards[g.srcId];
        out.push({ alt: 'gyCast', via: `depuis son cimetière (${St().cardName(s, src || { key: g.key })})`, gySrc: g.once ? g.srcId : null, exileAfter: /exile it instead/i.test(src ? info(s.db, src).text : '') });
      }
    } else if (loc.zone === 'exile') {
      if (c.onAdventure && c.owner === pid && !land) out.push({ alt: 'adventure', via: 'depuis l’exil (aventure)' });
      if (mp && (!land || mp.land)) out.push({ alt: 'may', via: 'depuis l’exil', free: mp.free, anyMana: mp.anyMana, anyTime: mp.anyTime, cost: mp.cost, land });
      const fo = rmk('foretell'); if (c.foretold && c.owner === pid && fo && s.turn && s.turn.n > c.foretold) out.push({ alt: 'foretell', via: 'prédite', cost: fo.cost });
      if (c.plotted && c.owner === pid && s.turn && s.turn.n > c.plotted && my) out.push({ alt: 'plot', via: 'préparée (plot), sans payer son coût', free: true, sorcery: true });
      if (my && c.owner !== pid && rm.stash.some((k) => (c.counters || {})[k] > 0)) out.push({ alt: 'stash', via: 'depuis l’exil (marqueur)', anyMana: true, land });
    } else if (loc.zone === 'library' && loc.pid === pid && loc.i === 0) {
      if (rm.topAll || (land ? rm.topLands : rm.topSpells.some((f) => matchF(s, c, f)))) out.push({ alt: 'top', via: 'du dessus de sa bibliothèque', land });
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
    return 0;
  }
  // Liste des cartes jouables hors de la main pour un joueur (affichées à côté de la main).
  function altPlays(s, pid) {
    const p = s.players && s.players[pid]; if (!p) return [];
    const out = []; const seen = new Set();
    const add = (id, zone) => {
      const c = s.cards[id]; if (!c || !c.key || seen.has(id)) return;
      const loc = St().locate(s, id); if (!loc) return;
      const d = s.db[c.key] || {};
      const ways = [];
      const sp = d.faces && d.faces.length > 1 && ['split', 'aftermath', 'adventure'].includes(d.layout);
      if (sp && d.layout === 'aftermath' && zone === 'graveyard') ways.push({ alt: 'aftermath', via: 'aftermath', half: 1 });
      const prev = c.half; c.half = null;
      const i = info(s.db, c); const land = /\bLand\b/.test(i.type) && !/\b(Instant|Sorcery|Creature)\b/.test(i.type);
      ways.push(...altWays(s, pid, c, loc, i, land));
      if (zone === 'graveyard' && loc.pid === pid && i.rmods.some((m) => m.k === 'unearth')) ways.push({ alt: 'unearth', via: 'exhumer', special: true });
      c.half = prev;
      if (!ways.length) return;
      seen.add(id);
      out.push({ id, zone, ways: ways.map((w) => ({ alt: w.alt, via: w.via, half: w.half, special: w.special })) });
    };
    for (const id of p.zones.graveyard) add(id, 'graveyard');
    for (const q of s.order || []) for (const id of s.players[q].zones.exile) add(id, 'exile');
    for (const q of s.order || []) for (const id of s.players[q].zones.graveyard) if (q !== pid) add(id, 'graveyard');
    if (p.zones.library[0] && ruleMods(s, pid).lookTop) add(p.zones.library[0], 'library');
    return out;
  }
  // Vérifie qu'une carte peut être lancée / jouée maintenant. opts: {x, free, force, half}
  function castCheck(s, pid, id, opts) {
    const c = s.cards[id]; const loc = c && St().locate(s, id);
    const sp = splitInfo(s, c, opts, loc && loc.zone);
    if (!sp) return castCheck0(s, pid, id, opts);
    if (sp.aftermath && sp.half === 1 && loc.zone !== 'graveyard') return { ok: false, why: 'La 2e moitié (aftermath) se lance depuis le cimetière.' };
    if (sp.aftermath && sp.half === 0 && loc.zone === 'graveyard') return { ok: false, why: 'Depuis le cimetière, seule la 2e moitié (aftermath) peut être lancée.' };
    if (sp.adventure && sp.half === 1 && loc.zone !== 'hand' && !(opts && opts.force)) return { ok: false, why: 'L’aventure se lance depuis la main.' };
    const half = sp.adventure && sp.half === 0 ? null : sp.half;
    const prev = c.half; c.half = half;
    const r = castCheck0(s, pid, id, Object.assign({}, opts, sp.aftermath && sp.half === 1 ? { aftermath: true } : {}));
    c.half = prev;
    if (r.ok) { r.half = half; if (sp.adventure && sp.half === 1) r.adventure = true; }
    return r;
  }
  function castCheck0(s, pid, id, opts) {
    opts = opts || {};
    const c = s.cards[id];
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
    if (loc.pid !== pid && !way) return { ok: false, why: 'Ce n’est pas ta carte.' };
    if (way) { via = way.via; flashback = !!way.exileAfter; }
    if (!opts.force) {
      if (loc.zone === 'graveyard' && opts.aftermath && !land) { via = 'depuis son cimetière (aftermath)'; flashback = true; }
      else if (loc.zone === 'library' && !way) return { ok: false, why: 'Depuis la bibliothèque, il faut un effet de carte.' };
      else if (loc.zone === 'graveyard' && !way) return { ok: false, why: 'Depuis le cimetière, il faut un effet de carte (flashback, etc.).' };
      else if (loc.zone !== 'hand' && loc.zone !== 'command' && !way) return { ok: false, why: 'Depuis cette zone, il faut un effet de carte.' };
      if (!s.turn || s.turn.step === 'mulligan') return { ok: false, why: 'Attends la fin des mulligans.' };
      if (pending(s)) return { ok: false, why: 'Un choix (défausse/sacrifice) est en attente.' };
      if (!s.prio || s.prio.pid !== pid) return { ok: false, why: 'Tu n’as pas la priorité.' };
      if (!land && s.turn.pid !== pid && bfCards(s).some((o) => o.ctrl === s.turn.pid && !o.faceDown && info(s.db, o).rmods.some((m) => m.k === 'noOppCast'))) return { ok: false, why: 'Un permanent adverse t’interdit de lancer des sorts pendant son tour.' };
      const flash = (/\bInstant\b/.test(i.type) && !(way && way.sorcery)) || kwOf(s, c).flash || rm.flash.some((f) => matchF(s, c, f)) || (way && way.anyTime);
      const sorc = land || !flash;
      if (sorc && !sorceryTime(s, pid)) return { ok: false, why: land ? 'Un terrain se joue pendant ta phase principale, pile vide.' : 'Ce sort se lance seulement pendant ta phase principale, pile vide (ce n’est pas un éphémère).' };
      if (land && (s.players[pid].landsPlayed || 0) >= rm.lands) return { ok: false, why: rm.lands > 1 ? `Tu as déjà joué tes ${rm.lands} terrains ce tour-ci.` : 'Tu as déjà joué un terrain ce tour-ci.' };
    } else if (loc.zone === 'graveyard' && fb && !land && !way) flashback = true;
    if (land) return { ok: true, land: true, via, way };
    if (opts.free || (way && way.free)) return { ok: true, plan: null, tax: 0, via, flashback, way, freeBy: !opts.free };
    // « Vous pouvez lancer des sorts de Dragon sans payer leur coût de mana » (Dracogenèse…) — depuis la main.
    if (loc.zone === 'hand' && rm.free.some((f) => matchF(s, c, f))) return { ok: true, plan: null, tax: 0, via, flashback, freeBy: true };
    // « If you control a commander, you may cast this spell without paying its mana cost » (Bouclier féroce, Riposte mortelle…)
    if (loc.zone === 'hand' && i.rmods.some((m) => m.k === 'freeCmd') && bfCards(s).some((o) => o.ctrl === pid && o.isCmd)) return { ok: true, plan: null, tax: 0, via: '(tu contrôles un commandant)', flashback, freeBy: true };
    const tax = loc.zone === 'command' ? 2 * (c.casts || 0) : 0;
    let adj = 0; const adjTxt = [];
    for (const m of rm.reduce) if (!(m.other && m.srcId === c.id) && matchF(s, c, m.f)) { adj -= m.n; adjTxt.push('−' + m.n); }
    for (const m of rm.tax) if (matchF(s, c, m.f)) { adj += m.n; adjTxt.push('+' + m.n); }
    for (const m of i.rmods) if (m.k === 'selfReduce') { const k = countEach(s, pid, m.what, c); if (k) { adj -= m.n * k; adjTxt.push('−' + m.n * k); } }
    let cost = way && way.cost && !opts.aftermath ? way.cost : (opts.force && flashback && fb ? fb.cost : spellCost(s, c));
    // Kicker : coût supplémentaire facultatif
    if (opts.kick) { const kc = kickerCost(s, c); if (kc) cost = String(cost || '') + kc; }
    // « mana of any type can be spent » : les symboles de couleur se paient avec n'importe quel mana.
    if (way && way.anyMana) cost = String(cost).replace(/\{[WUBRG](?:\/[WUBRGP])?\}/gi, '{1}');
    let plan = planPay(s, pid, cost, opts.x || 0, tax + adj);
    // Convocation : chaque créature dégagée engagée paie {1}
    let convoke = null;
    if (!plan.ok && i.rmods.some((m) => m.k === 'convoke')) {
      const cre = bfCards(s).filter((o) => o.ctrl === pid && !o.tapped && isCreature(s.db, o)).sort((a, b) => (manaUnits(s, a) ? 1 : 0) - (manaUnits(s, b) ? 1 : 0)).map((o) => o.id);
      const gen = parseCost(cost).generic + (opts.x || 0) * parseCost(cost).x + tax + adj;
      for (let j = 1; j <= Math.min(cre.length, gen); j++) { const p2 = planPay(s, pid, cost, opts.x || 0, tax + adj - j, cre.slice(0, j)); if (p2.ok) { plan = p2; convoke = cre.slice(0, j); break; } }
    }
    if (!plan.ok) return { ok: false, why: `Pas assez de mana : coût ${cost || '0'}${tax ? ' + taxe de commandant {' + tax + '}' : ''}${adjTxt.length ? ' (modifié ' + adjTxt.join(' ') + ')' : ''}.` };
    return { ok: true, plan, tax, via, flashback, adj, way, convoke };
  }

  function kickerCost(s, c) {
    const m = c && c.key && info(s.db, c).text.match(/^Kicker ((?:\{[^}]+\})+)\s*(?:\(|$)/m);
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
    if (chk.land) { playLand(s, pid, id, chk.via); if (fromEx) fire(s, 'playExile', { pid }); return null; }
    if (chk.half != null) c.half = chk.half;
    const loc = St().locate(s, id);
    const i = info(s.db, c);
    const paid = chk.plan ? execPay(s, pid, chk.plan) : null;
    if (chk.convoke) for (const x of chk.convoke) { s.cards[x].tapped = true; if (paid) paid.push(St().cardName(s, s.cards[x]) + ' (convocation)'); }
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
      if (way.exileN) { // évasion : exiler N autres cartes du cimetière (les plus anciennes)
        const ex = p.zones.graveyard.slice(0, way.exileN);
        for (const x of ex) St().moveCard(s, pid, x, { zone: 'exile' }, true);
        c.escaped = true;
        L(s, pid, `${pn(s, pid)} exile ${ex.length} carte(s) de son cimetière pour l'évasion : ${ex.map((_, k) => '§' + k).join(', ')}.`, ex.map((x) => s.cards[x].key));
      }
    }
    const aura = /\bAura\b/.test(i.type);
    const perm = /\b(Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(i.type) && !/\b(Instant|Sorcery)\b/.test(i.type);
    const nT = perm && !aura ? 0 : aura ? 1 : countTargets(i.text);
    const kicked = !!(opts.kick && kickerCost(s, c));
    c.kicked = kicked; // gardé sur le permanent (« When ~ enters, if it was kicked, … »)
    const item = pushItem(s, { kind: 'spell', cardId: id, key: c.key, ctrl: pid, text: i.text, x: opts.x, needT: nT > 0, nT, from: loc.zone, flashback: !!chk.flashback, adventure: !!chk.adventure, kicked });
    if (way && way.discard) addChoice(s, pid, 'discard', 1, way.discard === 'land' ? 'land' : null, `coût de ${St().cardName(s, c)}`);
    // Coûts additionnels : « As an additional cost to cast this spell, pay X life / sacrifice a creature / discard a card »
    for (const ac of i.rmods.filter((m) => m.k === 'addCost')) {
      let m2; const why = `coût additionnel de ${St().cardName(s, c)}`;
      if (/^pay X life$/i.test(ac.txt)) { p.life -= opts.x || 0; L(s, pid, `${pn(s, pid)} paie ${opts.x || 0} PV (${why}).`, [], 'life'); }
      else if ((m2 = ac.txt.match(/^pay (\d+) life$/i))) { p.life -= +m2[1]; L(s, pid, `${pn(s, pid)} paie ${m2[1]} PV (${why}).`, [], 'life'); }
      else if ((m2 = ac.txt.match(/^sacrifice (an?|one|two) ([a-z ]+?)$/i))) addChoice(s, pid, 'sacrifice', N(m2[1], {}), m2[2].replace(/s$/, ''), why);
      else if ((m2 = ac.txt.match(/^discard (an?|one|two) ([a-z ]*?)cards?$/i))) addChoice(s, pid, 'discard', N(m2[1], {}), /land/.test(m2[2]) ? 'land' : null, why);
      else L(s, pid, `✋ À faire à la main pour §0 : « ${ac.txt} » (${why}).`, [c.key], 'manual');
    }
    L(s, pid, `${pn(s, pid)} lance §0${chk.via ? ' ' + chk.via : ''}${opts.x ? ' (X = ' + opts.x + ')' : ''}${kicked ? ' avec kicker' : ''}${chk.tax ? ' (taxe +' + chk.tax + ')' : ''}${chk.adj ? ' (coût ' + (chk.adj > 0 ? '+' : '') + chk.adj + ')' : ''}${opts.free || chk.freeBy ? ' sans payer son coût' : ''}${paid && paid.length ? ' — engage : ' + paid.join(', ') : ''}.`, [c.key], 'cast');
    if (opts.force) L(s, pid, `(lancé hors des règles normales : effet de carte)`, [], 'warn');
    if (chk.forced) L(s, pid, `✋ Lancé hors des règles (Maj) : ${chk.forced} Paie le coût toi-même si besoin.`, [], 'warn');
    // Prouesse
    if (!/\bCreature\b/.test(i.type)) for (const o of bfCards(s)) if (o.ctrl === pid && kwOf(s, o).prowess) { o.mods = (o.mods || []).concat({ p: 1, t: 1 }); L(s, pid, `Prouesse : §0 gagne +1/+1.`, [o.key]); }
    fire(s, 'cast', { pid, item, type: i.type });
    fire(s, 'oppcast', { pid, item, type: i.type });
    if (fromEx) fire(s, 'playExile', { pid });
    if (s.prio) startPrio(s, pid);
    return item;
  }

  // Actions spéciales hors lancement : prédire (foretell), préparer (plot), exhumer (unearth).
  function specialCheck(s, pid, id, kind) {
    const c = s.cards[id]; const loc = c && St().locate(s, id);
    if (!c || !loc || loc.pid !== pid) return { ok: false, why: 'Ce n’est pas ta carte.' };
    const m = info(s.db, c).rmods.find((x) => x.k === kind); if (!m) return { ok: false, why: 'Cette carte n’a pas cette capacité.' };
    if (!s.turn || s.turn.step === 'mulligan' || pending(s)) return { ok: false, why: 'Pas maintenant.' };
    if (!s.prio || s.prio.pid !== pid) return { ok: false, why: 'Tu n’as pas la priorité.' };
    if (kind === 'foretell') { if (loc.zone !== 'hand') return { ok: false, why: 'Se prédit depuis la main.' }; if (s.turn.pid !== pid) return { ok: false, why: 'On prédit pendant son propre tour.' }; }
    else if (kind === 'plot') { if (loc.zone !== 'hand') return { ok: false, why: 'Se prépare depuis la main.' }; if (!sorceryTime(s, pid)) return { ok: false, why: 'Se prépare pendant ta phase principale, pile vide.' }; }
    else if (kind === 'unearth') { if (loc.zone !== 'graveyard') return { ok: false, why: 'S’exhume depuis le cimetière.' }; if (!sorceryTime(s, pid)) return { ok: false, why: 'S’exhume pendant ta phase principale, pile vide.' }; }
    else if (kind === 'cycling') { if (loc.zone !== 'hand') return { ok: false, why: 'Le cyclage se fait depuis la main.' }; }
    else if (kind === 'station') {
      if (loc.zone !== 'battlefield' || c.ctrl !== pid) return { ok: false, why: 'Le vaisseau doit être en jeu sous ton contrôle.' };
      if (!sorceryTime(s, pid)) return { ok: false, why: 'La station se fait pendant ta phase principale, pile vide.' };
      const crew = bfCards(s).filter((o) => o.ctrl === pid && o.id !== c.id && !o.tapped && isCreature(s.db, o)).sort((a, b) => pt(s, b).p - pt(s, a).p);
      if (!crew.length) return { ok: false, why: 'Il faut une autre créature dégagée.' };
      return { ok: true, plan: null, crew: [crew[0].id] };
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
    const plan = planPay(s, pid, cost, 0, 0);
    if (!plan.ok) return { ok: false, why: `Pas assez de mana : coût ${cost}.` };
    return { ok: true, plan, cost };
  }
  function specialAct(s, pid, id, kind) {
    const chk = specialCheck(s, pid, id, kind); const c = s.cards[id];
    if (!chk.ok) { warn(s, pid, chk.why); return; }
    if (kind === 'station') {
      const o = s.cards[chk.crew[0]]; o.tapped = true; const n = Math.max(0, pt(s, o).p);
      if (n) addCtr(s, c, 'charge', n);
      L(s, pid, `${pn(s, pid)} engage §1 pour la station de §0 : ${n} marqueur(s) charge (total ${c.counters.charge || 0}).`, [c.key, o.key]);
      if (s.prio) startPrio(s, pid);
      return;
    }
    if (kind === 'crew') {
      for (const id2 of chk.crew) s.cards[id2].tapped = true;
      c.crewed = true;
      L(s, pid, `${pn(s, pid)} pilote §0 en engageant ${chk.crew.map((_, k) => '§' + (k + 1)).join(', ')} : c'est une créature jusqu'à la fin du tour.`, [c.key].concat(chk.crew.map((x) => s.cards[x].key)));
      if (s.prio) startPrio(s, pid);
      return;
    }
    const paid = execPay(s, pid, chk.plan);
    const eng = paid && paid.length ? ' — engage : ' + paid.join(', ') : '';
    if (kind === 'cycling') {
      const m = info(s.db, c).rmods.find((x) => x.k === 'cycling');
      St().moveCard(s, pid, id, { zone: 'graveyard' }, true);
      L(s, pid, `${pn(s, pid)} recycle §0${eng}.`, [c.key]);
      fire(s, 'oppdiscard', { pid, card: c });
      if (m && m.find) startSearch(s, pid, `search your library for a ${m.find === 'land' ? 'land' : m.find === 'basic land' ? 'basic land' : m.find} card, reveal it, put it into your hand`, { key: c.key, x: 0 });
      else St().draw(s, pid, 1);
      if (s.prio) startPrio(s, pid);
      return;
    }
    if (kind === 'unearth') {
      St().moveCard(s, pid, id, { zone: 'battlefield', pid }, true);
      L(s, pid, `${pn(s, pid)} exhume §0 (célérité, exilé à la fin du tour)${eng}.`, [c.key]);
      c.permKw = Object.assign({}, c.permKw, { haste: true }); c.unearthed = true;
    } else {
      St().moveCard(s, pid, id, { zone: 'exile' }, true);
      if (kind === 'foretell') { c.foretold = s.turn.n; L(s, pid, `${pn(s, pid)} prédit une carte (exilée, lançable à partir du prochain tour)${eng}.`); }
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
  }

  function targetOk(s, t) {
    if (!t) return false;
    if (t.pid) return s.players[t.pid] && !s.players[t.pid].lost;
    if (t.id) return zoneOf(s, t.id) === 'battlefield';
    if (t.sid) return s.stack.some((x) => x.sid === t.sid);
    return false;
  }

  function resolveTop(s) {
    const it = s.stack.pop();
    if (!it) return;
    if (it.kind === 'spell') {
      const c = s.cards[it.cardId];
      if (!c) return;
      const i = info(s.db, c);
      const perm = /\b(Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(i.type) && !/\b(Instant|Sorcery)\b/.test(i.type);
      if (it.targets.length && !it.targets.some((t) => targetOk(s, t))) {
        L(s, it.ctrl, `§0 n'a plus de cible valide : le sort est contrecarré.`, [c.key]);
        St().placeCard(s, it.cardId, c.owner, 'graveyard');
        return;
      }
      if (perm) {
        const tgt = /\bAura\b/.test(i.type) && it.targets[0] && it.targets[0].id && s.cards[it.targets[0].id];
        c.castX = it.x || 0;
        St().placeCard(s, it.cardId, it.ctrl, 'battlefield', tgt ? { x: Math.min(0.94, tgt.x + 0.015), y: Math.max(0, tgt.y - 0.06) } : null);
        if (tgt) c.attachedTo = tgt.id;
        L(s, it.ctrl, `§0 se résout et arrive sur le champ de bataille.`, [c.key], 'resolve');
        onEnter(s, c, 'stack');
      } else {
        L(s, it.ctrl, `§0 se résout.`, [c.key], 'resolve');
        applyEffects(s, it, i.text, c);
        if (s.cards[it.cardId] && !St().locate(s, it.cardId)) {
          St().placeCard(s, it.cardId, c.owner, it.adventure || it.flashback || /exile CARDNAME/i.test(i.text) ? 'exile' : 'graveyard');
          if (it.adventure) { c.onAdventure = true; L(s, it.ctrl, `§0 part à l'aventure (exil) : la créature pourra être lancée depuis l'exil.`, [c.key]); }
        }
        c.half = null;
      }
    } else {
      if (it.targets.length && !it.targets.some((t) => targetOk(s, t))) { L(s, it.ctrl, `La capacité de §0 n'a plus de cible valide.`, [it.key]); return; }
      L(s, it.ctrl, `La capacité de §0 se résout.`, [it.key], 'resolve');
      applyEffects(s, it, it.text, it.srcId && s.cards[it.srcId]);
    }
  }

  // ---------- Effets ----------
  const N = (w, it) => { w = String(w).toLowerCase(); if (w === 'x') return it.x || 0; return NUM[w] != null ? NUM[w] : num(w); };
  const NW = '(a|an|one|two|three|four|five|six|seven|eight|nine|ten|x|\\d+)';
  // Permission de jouer des cartes exilées (« you may play those cards this turn »…)
  const MAYPLAY_RE = /^(?:(?:until end of turn|until the end of your next turn|until end of your next turn|until your next end step|during your next turn), )?(?:you may )?(play|cast) (?:it|that card|those cards|them|the exiled cards?|cards exiled this way|that spell|one of (?:them|those cards)|the card exiled this way)(?: this turn| until end of turn| until the end of your next turn| until end of your next turn| until your next end step| for as long as (?:it|that card|they|those cards) remains? exiled)?(?:,? and (?:you may spend mana as though it were mana of any (?:color|type)|mana of any type can be spent) to cast (?:it|that spell|them|those spells))?\.?$/i;
  const PERM = '(creature|artifact|enchantment|land|planeswalker|permanent|nonland permanent)s?(?: of (?:their|his or her|your) choice)?';

  function gainLife(s, pid, n) {
    if (n <= 0 || !s.players[pid]) return;
    s.players[pid].life += n;
    fire(s, 'gainlife', { pid, dmg: n });
  }
  function dealDamage(s, src, srcCtrl, tgt, n, combat) {
    if (n <= 0 || !tgt) return 0;
    const kw = src ? kwOf(s, src) : {};
    if (tgt.pid) {
      const p = s.players[tgt.pid]; if (!p) return 0;
      if (kw.infect) p.poison += n; else p.life -= n;
      if (combat && src && src.isCmd) {
        p.cmdDmg[src.owner] = (p.cmdDmg[src.owner] || 0) + n;
        p.cmdBy = p.cmdBy || {}; p.cmdBy[src.id] = (p.cmdBy[src.id] || 0) + n; // par commandant (partenaires comptés à part)
        L(s, tgt.pid, `⚔ Blessures de commandant de §0 sur ${pn(s, tgt.pid)} : ${p.cmdBy[src.id]}/21.`, [src.key], 'life');
      }
    } else if (tgt.id) {
      const c = s.cards[tgt.id]; if (!c || zoneOf(s, c.id) !== 'battlefield') return 0;
      if (isType(s.db, c, 'Planeswalker') && !isCreature(s.db, c)) {
        c.counters['loyauté'] = Math.max(0, (c.counters['loyauté'] || 0) - n);
      } else if (kw.infect || kw.wither) {
        c.counters['-1/-1'] = (c.counters['-1/-1'] || 0) + n;
      } else {
        c.damage = (c.damage || 0) + n;
        if (kw.deathtouch) c.dt = true;
      }
    }
    if (kw.lifelink && srcCtrl) gainLife(s, srcCtrl, n);
    return n;
  }
  // Ajoute des marqueurs en tenant compte des effets de doublement (Saison de la multiplication…)
  function addCtr(s, c, k, n) {
    if (!c || !n) return 0;
    if (n > 0 && s.players && s.players[c.ctrl]) {
      const rm = ruleMods(s, c.ctrl);
      let mult = Math.pow(2, rm.ctrAll || 0);
      if (k === '+1/+1' && isCreature(s.db, c)) { n += rm.ctrPlusOne || 0; mult *= Math.pow(2, rm.ctrPlus || 0); }
      n *= mult;
    }
    c.counters = c.counters || {}; c.counters[k] = (c.counters[k] || 0) + n;
    return n;
  }
  function destroy(s, id, actor) {
    const c = s.cards[id]; if (!c || zoneOf(s, id) !== 'battlefield') return;
    if (kwOf(s, c).indestructible) { L(s, actor, `§0 est indestructible.`, [c.key]); return; }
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
    return { key: 'tok:gen:' + (p + '/' + t + ' ' + desc + ' ' + (extra || '')).toLowerCase(), name, nameFr: name, colors, type: 'Token Creature — ' + name, typeFr: 'Jeton créature — ' + name, text: extra ? extra.replace(/^with /, '').replace(/^./, (m) => m.toUpperCase()) : '', power: String(p), toughness: String(t), img: null };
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
  function makeTokens(s, pid, data, n, tapped) {
    if (!s.db[data.key]) { s.db[data.key] = data; s.dbRev++; }
    // Saison de la multiplication, Vies parallèles, Procession consacrée : deux fois plus de jetons (par carte)
    const dbl = n > 0 && s.players && s.players[pid] ? ruleMods(s, pid).tokDouble : 0;
    if (dbl) { n *= Math.pow(2, dbl); }
    for (let k = 0; k < n; k++) {
      const id = St().newCard(s, data.key, pid, { token: true });
      St().autoPlace(s, pid, s.cards[id]);
      s.players[pid].zones.battlefield.push(id);
      onEnter(s, s.cards[id], null);
      if (tapped) s.cards[id].tapped = true;
    }
    if (n > 0) L(s, pid, `${pn(s, pid)} crée ${n > 1 ? n + ' jetons' : 'un jeton'} §0${tapped ? ' (engagé)' : ''}.`, [data.key]);
  }

  // Jeton copie d'une carte (« except it isn't legendary », « except it has haste »…). La règle des légendes s'applique ensuite.
  function copyToken(s, pid, c, n, except) {
    const base = c.copyOf || c.key; const d = s.db[base] || {};
    const nonLeg = /isn't legendary|aren't legendary|not legendary/i.test(except);
    const key = 'tok:copy:' + base + (nonLeg ? ':nl' : '');
    const data = Object.assign({}, d, { key, faces: d.faces && ['transform', 'modal_dfc'].includes(d.layout) ? null : d.faces });
    if (nonLeg) { data.type = String(d.type || '').replace(/\bLegendary\s+/g, ''); data.typeFr = String(d.typeFr || '').replace(/\s*légendaire/gi, ''); }
    if (!/^Token\b/.test(data.type || '')) { data.type = 'Token ' + (data.type || ''); }
    const before = s.players[pid].zones.battlefield.length;
    makeTokens(s, pid, data, n);
    const ids = s.players[pid].zones.battlefield.slice(before);
    if (/has haste|gains? haste/i.test(except)) for (const id of ids) { const t = s.cards[id]; if (t) t.permKw = Object.assign({}, t.permKw, { haste: true }); }
    return ids;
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
    if (it.dry && it.lastRoll == null) it.lastRoll = 1;
    const tPlayer = () => { const t = nextT(); return t && t.pid && s.players[t.pid] ? t.pid : null; };
    const manual = [];
    const sentences = String(text || '').split(/(?<=\.)\s+|\n/).map((x) => x.trim()).filter(Boolean);
    const creaturesOf = (pid) => bfCards(s).filter((c) => isCreature(s.db, c) && (!pid || c.ctrl === pid));
    const self = () => (src && zoneOf(s, src.id) === 'battlefield' ? src : null);
    const reason = `effet de ${St().cardName(s, src || { key: it.key })}`;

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
      if (mv && /each opponent loses/.test(ex)) for (const q of opps) { s.players[q].life -= mv; }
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
    // Sorts / capacités modaux : « Choose one — • … • … » → le joueur choisit le ou les modes.
    {
      const lines = String(text || '').split('\n').map((l) => l.trim());
      const ci = lines.findIndex((l) => /^choose (one or both|one or more|any number|up to one|up to two|one|two|three)\b/i.test(l));
      const bullets = ci >= 0 ? lines.slice(ci + 1).filter((l) => /^•/.test(l)).map((l) => l.replace(/^•\s*/, '').replace(/^[A-Z][^—.:]{1,40} — /, '')) : []; // « Sell Contraband — … » : nom du mode retiré
      if (ci >= 0 && bullets.length >= 2 && !it.mode) {
        if (it.dry) { for (const b of bullets) applyEffects(s, it, b, src); return; }
        const how = lines[ci].match(/^choose (one or both|one or more|any number|up to one|up to two|one|two|three)/i)[1].toLowerCase();
        const n = bullets.length, all = [];
        for (let mask = 1; n <= 5 && mask < (1 << n); mask++) { const ix = []; for (let k = 0; k < n; k++) if ((mask >> k) & 1) ix.push(k); all.push(ix); }
        let sets = how === 'one' || how === 'up to one' ? bullets.map((_, k) => [k]) : how === 'up to two' ? all.filter((x) => x.length <= 2) : how === 'two' ? all.filter((x) => x.length === 2) : how === 'three' ? all.filter((x) => x.length === 3) : all;
        if (!sets.length) sets = bullets.map((_, k) => [k]);
        const d = s.db[it.key] || (src && s.db[src.key]) || {};
        const frB = String(d.textFr || '').split('\n').map((l) => l.trim()).filter((l) => /^•/.test(l)).map((l) => l.replace(/^•\s*/, ''));
        const lab = (k) => (frB.length === n ? frB[k] : bullets[k].replace(/CARDNAME/g, '~'));
        const howFr = { one: 'un mode', two: 'deux modes', three: 'trois modes', 'one or both': 'un mode ou les deux', 'one or more': 'un ou plusieurs modes', 'any number': 'les modes voulus', 'up to one': 'au plus un mode', 'up to two': 'jusqu’à deux modes' }[how];
        addPick(s, ctrl, `${St().cardName(s, src || { key: it.key })} : choisis ${howFr}`, sets.map((x) => x.join(',')),
          { op: 'mode', sub: Object.assign({}, it, { mode: true }), bullets, srcId: src ? src.id : null }, it.key, null, sets.map((x) => x.map(lab).join('  +  ')));
        return;
      }
    }

    const P = [
      [/^its controller gains NW life$/, (m) => { if (!lastC) return false; gainLife(s, lastC.ctrl, N(m[1], it)); }],
      // Cimetière : « Return target Dragon creature card from your graveyard to your hand » (choix dans une fenêtre filtrée)
      [/^(?:return|put) (?!all )(up to (?:one|two|three|\d+) )?(?:another )?(?:target )?(?:a |an |one |two |three )?((?:[a-z-]+ )*?cards?(?: with [^,]+?)?|[a-z ]+? card or [a-z ]+? card) from (?:your|a) graveyard (?:to|onto) (your hand|the battlefield(?: tapped)?)(?: under your control)?$/, (m) => {
        startZonePick(s, ctrl, { what: m[2], n: m[1] ? N(m[1].replace(/^up to /, '').trim(), it) : 1, dest: /hand/.test(m[3]) ? 'hand' : /tapped/.test(m[3]) ? 'bft' : 'bf', optional: !!m[1] }, it);
      }],
      [/^return all ((?:[a-z-]+ )*?cards?(?: with [^,]+?)?) from your graveyard to (your hand|the battlefield)$/, (m) => {
        const spec = cardSpec(m[1]); const ids = s.players[ctrl].zones.graveyard.filter((id) => matchSearch(s, s.cards[id], spec));
        const keys = ids.map((id) => s.cards[id].key);
        for (const id of ids) St().moveCard(s, ctrl, id, /hand/.test(m[2]) ? { zone: 'hand' } : { zone: 'battlefield', pid: ctrl }, true);
        L(s, ctrl, `${pn(s, ctrl)} renvoie ${ids.length} carte(s) de son cimetière ${/hand/.test(m[2]) ? 'dans sa main' : 'sur le champ de bataille'}${ids.length ? ' : ' + keys.map((_, k) => '§' + k).join(', ') : ''}.`, keys);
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
      [/^you get (NW|an?) experience counters?$/, (m) => { const p = s.players[ctrl]; p.pc = p.pc || {}; const n = /^an?$/.test(m[1]) ? 1 : N(m[1], it); p.pc.xp = (p.pc.xp || 0) + n; L(s, ctrl, `${pn(s, ctrl)} reçoit ${n} marqueur(s) expérience (total ${p.pc.xp}).`, [], 'sys'); }],
      [/^(?:you )?get ((?:\{E\})+)(?: \(.*\))?$/, (m) => { const p = s.players[ctrl]; p.pc = p.pc || {}; const n = m[1].length / 3; p.pc.energy = (p.pc.energy || 0) + n; L(s, ctrl, `${pn(s, ctrl)} reçoit ${n} énergie (total ${p.pc.energy}).`, [], 'sys'); }],
      [/^(you|each opponent|each player|target player|target opponent) gets? (NW|an?) rad counters?$/, (m) => {
        const who = m[1] === 'you' ? [ctrl] : m[1] === 'each opponent' ? opps : m[1] === 'each player' ? living(s) : [tPlayer()].filter(Boolean);
        if (!who.length) return false; const n = /^an?$/.test(m[2]) ? 1 : N(m[2], it);
        for (const q of who) { const p = s.players[q]; p.pc = p.pc || {}; p.pc.rad = (p.pc.rad || 0) + n; L(s, q, `${pn(s, q)} reçoit ${n} marqueur(s) rad (total ${p.pc.rad}).`, [], 'sys'); }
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
      [/^until end of turn, you don't lose this mana .+$/, () => {}],      [/^(?:you )?become the monarch$/, () => setMonarch(s, ctrl)],
      [/^target (?:player|opponent) becomes the monarch$/, () => { const t = tPlayer(); if (!t) return false; setMonarch(s, t); }],
      [/^(?:you )?take the initiative$/, () => takeInitiative(s, ctrl)],
      [/^(?:you )?venture into the dungeon(?: NW times?)?$/, (m) => { for (let k = 0; k < (m[1] ? N(m[1], it) : 1); k++) venture(s, ctrl); }],
      [/^(?:you )?venture into undercity$/, () => venture(s, ctrl, 'undercity')],
      [/^(?:you )?get the city's blessing$/, () => checkAscend(s, ctrl, true)],
      [/^(?:you )?draws? NW cards?$/, (m) => { St().draw(s, ctrl, N(m[1], it)); }],
      [/^target (?:player|opponent) draws NW cards?$/, (m) => { const t = tPlayer(); if (!t) return false; St().draw(s, t, N(m[1], it)); }],
      [/^each player draws NW cards?$/, (m) => { for (const q of living(s)) St().draw(s, q, N(m[1], it)); }],
      [/^(?:you )?gain NW life$/, (m) => gainLife(s, ctrl, N(m[1], it))],
      [/^target player gains NW life$/, (m) => { const t = tPlayer(); if (!t) return false; gainLife(s, t, N(m[1], it)); }],
      [/^(?:you )?lose NW life$/, (m) => { s.players[ctrl].life -= N(m[1], it); }],
      [/^each opponent loses NW life$/, (m) => { for (const q of opps) { s.players[q].life -= N(m[1], it); lifeLost += N(m[1], it); } }],
      [/^(?:that player|they|that opponent|defending player) loses? NW life$/, (m) => { const q = it.ctxPid || (lastC && lastC.ctrl); if (!q || !s.players[q]) return false; s.players[q].life -= N(m[1], it); lifeLost += N(m[1], it); L(s, ctrl, `${pn(s, q)} perd ${N(m[1], it)} PV.`, [], 'life'); }],
      // « Pay {3} » (après un « you may … ») : on paie, sinon le reste ne se fait pas
      [/^pay ((?:\{[^}]+\})+)$/, (m) => {
        const plan = planPay(s, ctrl, m[1], 0, 0);
        if (!plan.ok) { L(s, ctrl, `${pn(s, ctrl)} ne peut pas payer ${m[1]} : l'effet ne se fait pas.`, [], 'sys'); stop = true; return; }
        const paid = execPay(s, ctrl, plan); L(s, ctrl, `${pn(s, ctrl)} paie ${m[1]}${paid && paid.length ? ' — engage : ' + paid.join(', ') : ''}.`);
      }],
      [/^pay (\d+) life$/, (m) => { s.players[ctrl].life -= +m[1]; L(s, ctrl, `${pn(s, ctrl)} paie ${m[1]} PV.`, [], 'life'); }],
      // « All creatures get -X/-X until end of turn » (Déluge toxique)
      [/^all (other )?creatures get ([+-](?:\d+|X))\/([+-](?:\d+|X)) until end of turn$/, (m) => {
        const v = (x) => (/X/.test(x) ? (x[0] === '-' ? -1 : 1) * (it.x || 0) : +x);
        for (const c of creaturesOf()) if (!(m[1] && src && c.id === src.id)) c.mods = (c.mods || []).concat({ p: v(m[2]), t: v(m[3]) });
      }],
      // « Untap up to three lands » (Recherche frénétique…)
      [/^untap (?:up to )?(NW) (lands|creatures|permanents|artifacts)(?: you control)?$/, (m) => {
        const T = { lands: 'Land', creatures: 'Creature', artifacts: 'Artifact' }[m[m.length - 1]]; let n = N(m[1], it), k = 0;
        for (const c of bfCards(s)) if (n > 0 && c.ctrl === ctrl && c.tapped && (!T || isType(s.db, c, T))) { c.tapped = false; n--; k++; }
        L(s, ctrl, `${pn(s, ctrl)} dégage ${k} ${m[m.length - 1] === 'lands' ? 'terrain(s)' : 'permanent(s)'}.`);
      }],
      [/^\/\/$/, () => {}],
      // Réanimation, Nourrir l'essaim : « You lose life equal to that card's / that permanent's mana value »
      [/^you lose life equal to (?:that|the exiled|the destroyed) (?:card|permanent|creature)'s mana value$/, () => {
        const p = s.players[ctrl];
        if (p.search && p.search.zone) { p.search.loseMV = true; return; }
        if (!lastC || !lastC.key) return false;
        const mv = (s.db[lastC.key] || {}).cmc || 0; p.life -= mv; L(s, ctrl, `${pn(s, ctrl)} perd ${mv} PV (valeur de mana de §0).`, [lastC.key], 'life');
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
        for (const q of who) { const h = s.players[q].zones.hand.slice(); for (const id of h) { St().moveCard(s, q, id, { zone: 'graveyard' }, true); fire(s, 'oppdiscard', { pid: q, card: s.cards[id] }); } L(s, q, `${pn(s, q)} défausse sa main (${h.length} carte(s)).`); }
      }],
      [/^each opponent draws NW cards?$/, (m) => { for (const q of opps) St().draw(s, q, N(m[1], it)); }],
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
      [/^each player loses NW life$/, (m) => { for (const q of living(s)) s.players[q].life -= N(m[1], it); }],
      [/^target (?:player|opponent) loses NW life$/, (m) => { const t = tPlayer(); if (!t) return false; s.players[t].life -= N(m[1], it); }],
      [/^(?:CARDNAME )?deals? NW damage to (?:any target|target (?:creature|player|opponent|planeswalker|battle)(?: or (?:creature|player|planeswalker|battle))*)$/, (m) => {
        const t = nextT(); if (!t) return false; dealDamage(s, src, ctrl, t, N(m[1], it));
      }],
      [/^(?:CARDNAME )?deals? NW damage to each opponent$/, (m) => { for (const q of opps) dealDamage(s, src, ctrl, { pid: q }, N(m[1], it)); }],
      [/^(?:CARDNAME )?deals? NW damage to each player$/, (m) => { for (const q of living(s)) dealDamage(s, src, ctrl, { pid: q }, N(m[1], it)); }],
      [/^(?:CARDNAME )?deals? NW damage to each (other )?creature( and each player)?$/, (m) => {
        for (const c of creaturesOf()) if (!(m[2] && c === src)) dealDamage(s, src, ctrl, { id: c.id }, N(m[1], it));
        if (m[3]) for (const q of living(s)) dealDamage(s, src, ctrl, { pid: q }, N(m[1], it));
      }],
      [/^(?:CARDNAME )?deals? NW damage to each creature (?:your opponents control|you don't control)$/, (m) => { for (const c of creaturesOf()) if (c.ctrl !== ctrl) dealDamage(s, src, ctrl, { id: c.id }, N(m[1], it)); }],
      [/^destroy target .+$/, () => { const c = tCard(); if (!c) return false; destroy(s, c.id, ctrl); }],
      [/^destroy all (creatures|artifacts|enchantments|lands|nonland permanents|permanents|planeswalkers)$/, (m) => {
        const T = { creatures: 'Creature', artifacts: 'Artifact', enchantments: 'Enchantment', lands: 'Land', planeswalkers: 'Planeswalker' }[m[1]];
        for (const c of bfCards(s)) if (T ? isType(s.db, c, T) : m[1] === 'permanents' || !isType(s.db, c, 'Land')) destroy(s, c.id, ctrl);
      }],
      [/^exile (?:another )?target .+$/, () => { const c = tCard(); if (!c) return false; St().moveCard(s, ctrl, c.id, { zone: 'exile' }); lastEx = [c.id]; }],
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
      [/^counter target .*spell$/, () => {
        const t = nextT(); if (!t || !t.sid) return false;
        const k = s.stack.findIndex((x) => x.sid === t.sid); if (k < 0) return;
        const tc = s.stack[k].kind === 'spell' && s.cards[s.stack[k].cardId];
        if (tc && (kwOf(s, tc).uncounterable || ruleMods(s, s.stack[k].ctrl).noCounter.some((f) => matchF(s, tc, f)))) { L(s, ctrl, `§0 ne peut pas être contrecarré(e).`, [tc.key]); return; }
        const x = s.stack.splice(k, 1)[0];
        lastC = { id: null, ctrl: x.ctrl, owner: x.ctrl, key: x.key };
        if (x.kind === 'spell') St().placeCard(s, x.cardId, s.cards[x.cardId].owner, 'graveyard');
        L(s, ctrl, `§0 est contrecarré(e).`, [x.key]);
      }],
      [/^(target creature|CARDNAME) gets ([+-]\d+|[+-]X)\/([+-]\d+|[+-]X)(?: and gains ([a-z ,]+?))? until end of turn$/, (m) => {
        const c = m[1] === 'CARDNAME' ? self() : tCard(); if (!c) return false;
        const v = (x) => (/X/.test(x) ? (x[0] === '-' ? -1 : 1) * (it.x || 0) : +x);
        c.mods = (c.mods || []).concat({ p: v(m[2]), t: v(m[3]) });
        if (m[4]) grantKw(c, m[4]);
      }],
      [/^(target creature|CARDNAME) gains ([a-z ,]+?) until end of turn$/, (m) => { const c = m[1] === 'CARDNAME' ? self() : tCard(); if (!c) return false; grantKw(c, m[2]); }],
      [/^(other )?creatures you control get ([+-]\d+)\/([+-]\d+)(?: and gain ([a-z ,]+?))? until end of turn$/, (m) => {
        for (const c of creaturesOf(ctrl)) { if (m[1] && c === src) continue; c.mods = (c.mods || []).concat({ p: +m[2], t: +m[3] }); if (m[4]) grantKw(c, m[4]); }
      }],
      [/^put NW ([+-]1\/[+-]1) counters? on (target creature|CARDNAME|each creature you control|each other creature you control)$/, (m) => {
        const n = N(m[1], it); const k = m[2] === '+1/+1' ? '+1/+1' : '-1/-1';
        const list = m[3] === 'target creature' ? [tCard()] : m[3] === 'CARDNAME' ? [self()] : creaturesOf(ctrl).filter((c) => !(m[3].includes('other') && c === src));
        if (!list[0]) return false;
        for (const c of list) addCtr(s, c, k, n);
      }],
      [/^tap target .+$/, () => { const c = tCard(); if (!c) return false; c.tapped = true; }],
      [/^untap target .+$/, () => { const c = tCard(); if (!c) return false; c.tapped = false; }],
      [/^untap CARDNAME$/, () => { const c = self(); if (c) c.tapped = false; }],
      [/^untap all (lands|creatures|permanents) you control$/, (m) => {
        for (const c of bfCards(s)) if (c.ctrl === ctrl && (m[1] === 'permanents' || isType(s.db, c, m[1] === 'lands' ? 'Land' : 'Creature'))) c.tapped = false;
      }],
      [/^(?:you )?create NW (tapped )?(\d+)\/(\d+) ([a-z ]+?) (?:artifact )?creature tokens?(?: with (.+?))?(?: that'?s? .+)?$/, (m) => {
        makeTokens(s, ctrl, tokenData(N(m[1], it), m[3], m[4], m[5], m[6] && 'with ' + m[6]), N(m[1], it), !!m[2]);
      }],
      [/^(?:you )?create NW (tapped )?(treasure|food|clue|blood|map|powerstone|gold) tokens?$/, (m) => {
        const d = NAMED_TOKENS[m[3].toLowerCase()]; makeTokens(s, ctrl, Object.assign({ key: 'tok:named:' + m[3].toLowerCase(), power: null, toughness: null, img: null }, d), N(m[1], it), !!m[2]);
      }],
      [/^(?:you )?investigate(?: NW times?)?$/, (m) => { makeTokens(s, ctrl, Object.assign({ key: 'tok:named:clue', power: null, toughness: null, img: null }, NAMED_TOKENS.clue), m[1] ? N(m[1], it) : 1); }],
      // Dés : « roll a d20 » (le résultat sert ensuite : « equal to the result », tables « 1—9 | … »)
      [/^(?:you )?roll (?:a|one) d(\d+)$/, (m) => {
        const r = 1 + Math.floor(Math.random() * +m[1]); it.lastRoll = r;
        L(s, ctrl, `🎲 ${pn(s, ctrl)} lance un d${m[1]} : ${r}.`, [], 'roll');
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
      [/^(?:scry|surveil) NW$/, (m) => { const p = s.players[ctrl]; p.peek = p.zones.library.slice(0, N(m[1], it)); }],
      [/^look at the top NW cards of your library(.*)$/, (m) => {
        const p = s.players[ctrl]; p.peek = p.zones.library.slice(0, N(m[1], it)); lastLook = it.look = { pid: ctrl, top: p.peek.slice() };
        if (m[2].trim()) manual.push(m[0]);
      }],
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
        for (const q of qs) { s.players[q].life -= n; L(s, q, pn(s, q) + ' perd ' + n + ' PV.', [], 'life'); }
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
      // Cycle Enduring :« if it was a creature, return it to the battlefield under its owner's control. It's an enchantment. »
      [/^target player draws x cards and loses x life, where x is the number of (.+?) they control$/i, (m) => { // Pact of the Serpent
        const q = tPlayer(); if (!q) return false; const fl = m[1].replace(/s$/, '');
        const n = bfCards(s).filter((o) => o.ctrl === q && matchF(s, o, fl)).length;
        if (n) St().draw(s, q, n); s.players[q].life -= n;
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
      [/^(spectacle|escape|jump-start|retrace|disturb|foretell|plot|harmonize|unearth|madness|dash|evoke|buyback|surge|prowl|miracle|emerge|blitz|entwine|replicate|overload|encore|embalm|eternalize|bestow|cycling|[a-z]+cycling|morph|megamorph|disguise|offspring|impending|prototype|squad|casualty|bargain|channel|station|kicker|multikicker|cleave|ninjutsu|aftermath|adventure|convoke|exalted|changeling|ward|persist|undying)\b.*$/, () => {}],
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
        L(s, ctrl, `${list.length > 1 ? list.length + ' créatures reçoivent' : '§0 reçoit'} ${got} marqueur(s) ${k}${got !== n ? ' (doublés)' : ''}.`, [list[0].key]);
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
      [/^sacrifice (?:it|CARDNAME) unless it escaped$/, () => { const c = self(); if (!c) return; if (c.escaped) { L(s, ctrl, `§0 a été lancé avec évasion : il reste en jeu.`, [c.key]); return; } St().moveCard(s, ctrl, c.id, { zone: 'graveyard' }); L(s, ctrl, `§0 n'a pas été lancé avec évasion : il est sacrifié.`, [c.key]); }],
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
      [/^sacrifice CARDNAME$/, () => { const c = self(); if (c) St().moveCard(s, ctrl, c.id, { zone: 'graveyard' }); }],
      [/^attach CARDNAME to target creature(?: you control)?$/, () => {
        const c = tCard(); const e = src && s.cards[src.id];
        if (!c || !e || zoneOf(s, e.id) !== 'battlefield') return false;
        e.attachedTo = c.id; e.x = Math.min(0.94, c.x + 0.015); e.y = Math.max(0, c.y - 0.06);
        L(s, ctrl, `§0 est attaché(e) à §1.`, [e.key, c.key]);
      }],
      // Défausses et sacrifices
      [/^(?:you )?discard NW cards?$/, (m) => addChoice(s, ctrl, 'discard', N(m[1], it), null, reason)],
      [/^(?:you )?discard NW cards? at random$/, (m) => randomDiscard(s, ctrl, N(m[1], it))],
      [/^each (player|opponent) discards NW cards?$/, (m) => { for (const q of m[1] === 'player' ? living(s) : opps) addChoice(s, q, 'discard', N(m[2], it), null, reason); }],
      [/^target (?:player|opponent) discards NW cards?$/, (m) => { const t = tPlayer(); if (!t) return false; addChoice(s, t, 'discard', N(m[1], it), null, reason); }],
      [/^target (?:player|opponent) discards NW cards? at random$/, (m) => { const t = tPlayer(); if (!t) return false; randomDiscard(s, t, N(m[1], it)); }],
      [new RegExp('^(?:you )?sacrifice NW ' + PERM + '$'), (m) => addChoice(s, ctrl, 'sacrifice', N(m[1], it), m[2], reason)],
      [new RegExp('^each (player|opponent) sacrifices NW ' + PERM + '$'), (m) => { for (const q of m[1] === 'player' ? living(s) : opps) addChoice(s, q, 'sacrifice', N(m[2], it), m[3], reason); }],
      [new RegExp('^target (?:player|opponent) sacrifices NW ' + PERM + '$'), (m) => { const t = tPlayer(); if (!t) return false; addChoice(s, t, 'sacrifice', N(m[1], it), m[2], reason); }],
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
        return n;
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
      if ((m = t.match(/^(.*?\bmills?) cards equal to (.+?)\.?$/i)) && (v = qtyOf(m[2])) != null) t = `${m[1]} ${v} cards`;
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
      let sent = sent0;
      if (/^Ascend\b/i.test(sent)) continue;
      // « X. If you control six or more lands, Y instead. » (Scute Swarm) : si la condition est remplie, X est remplacé par Y
      const nx = sentences[sentences.indexOf(sent0) + 1];
      if (!it.dry && nx && /^if you control .+, .+ instead\.?$/i.test(nx) && ctrlCond(nx)) continue;
      if (/^if you control .+, .+ instead\.?$/i.test(sent)) sent = sent.replace(/ instead\.?$/i, '');
      // Kicker : « If this spell was kicked, … » / « When ~ enters, if it was kicked, … » (« … instead » remplace la phrase d'avant)
      {
        const kicked = !!(it.kicked || (src && src.kicked));
        const KRE = /^if (?:this spell|CARDNAME|it|~) was kicked(?: with its [^,]+ kicker)?, (.+)$/i;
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
          let fl = ifc[2].replace(/s$/, ''); let minP = null, mm;
          if ((mm = fl.match(/^(.+?) with power (\d+) or greater$/i))) { fl = mm[1]; minP = +mm[2]; }
          const have = bfCards(s).filter((o) => o.ctrl === ctrl && !(ifc[1] === 'another' && src && o.id === src.id) && (/^permanent$/i.test(fl) || matchF(s, o, fl)) && (minP == null || pt(s, o).p >= minP)).length;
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
      sent = qtyRewrite(sent);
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
      if (/^(?:you may )?search your library for /i.test(sent)) { if (!it.dry) startSearch(s, ctrl, sent, it); continue; }
      // Sorts « Choose a creature type / a color. … » : on demande, puis la suite est appliquée avec le choix
      const chT = sent.match(/^choose a (creature type|color)\.?$/i);
      if (chT && it.dry) continue;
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
        .replace(/, can attack as though it didn't have defender, and assigns/gi, ', can attack as though it didn\'t have defender, AND_assigns').replace(/^you may /i, '').replace(/^if you do, /i, '').split(/,? and (?=(?:you |each |target |CARDNAME |draw |gain |lose |create |put |untap |scry |surveil |discard |mill |return |exile |sacrifice ))|,? then /i);
      let prevVerb = null, prevSubj = null;
      for (let cl of clauses) {
        if (stop) break;
        cl = qtyRewrite(cl.trim().replace(/AND_/g, 'and ').replace(/^you may /i, '').replace(/^then /i, ''));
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
          if (m) { const r = it.dry ? true : fn(m); done = r !== false; break; }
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
    let dests;
    if (/put one onto the battlefield tapped and the other into your hand/i.test(rest)) dests = ['bft', 'hand'];
    else if (/onto the battlefield tapped/i.test(rest)) dests = ['bft'];
    else if (/onto the battlefield/i.test(rest)) dests = ['bf'];
    else if (/into your hand/i.test(rest)) dests = ['hand'];
    else if (/on top/i.test(rest)) dests = ['top'];
    else if (/into your graveyard/i.test(rest)) dests = ['gy'];
    else if (/exile (?:it|that card|them)/i.test(rest)) dests = ['exile'];
    else dests = ['hand'];
    p.searching = true; p.peek = [];
    p.search = { n, filter, name, mv, dests, picked: 0, reveal: /reveal/i.test(rest) || dests[0] !== 'hand', key: it.key, toTop: [], optional: /^you may/i.test(sent) || /up to/i.test(body) };
    const DFR = { hand: 'dans ta main', bf: 'sur le champ de bataille', bft: 'sur le champ de bataille engagée', top: 'sur le dessus de ta bibliothèque', gy: 'au cimetière', exile: 'en exil' };
    p.search.label = `${n > 1 ? n + ' cartes' : 'une carte'}${filter ? ' « ' + FILTER_FR(filter) + ' »' : ''}${name ? ' nommée ' + name : ''}${mv ? ` (valeur de mana ${mv.op === 'less' ? '≤' : mv.op === 'greater' ? '≥' : '='} ${mv.n})` : ''} → ${dests.map((d) => DFR[d]).join(' puis ')}`;
    L(s, pid, `🔎 ${pn(s, pid)} cherche dans sa bibliothèque : ${p.search.label}.`, [], 'sys');
  }
  function matchSearch(s, c, spec) {
    if (!spec || !c || !c.key) return !!(c && c.key);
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
    const DFR = { hand: 'dans ta main', bf: 'sur le champ de bataille', bft: 'sur le champ de bataille engagée', top: 'sur le dessus de ta bibliothèque', fb: 'gagne flashback ce tour-ci' };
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
    const DFR = { hand: 'dans ta main', bf: 'sur le champ de bataille', bft: 'sur le champ de bataille engagée', hide: 'exilée face cachée (Dissimulation)' };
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
  function searchPick(s, pid, id) {
    const p = s.players[pid]; const sp = p.search; const c = s.cards[id];
    if (!sp || !c) return;
    const loc = St().locate(s, id);
    if (!loc || loc.pid !== pid || loc.zone !== (sp.zone || 'library')) return;
    if (sp.top && !sp.top.includes(id)) return;
    if (!matchSearch(s, c, sp)) { warn(s, pid, `Cette carte ne correspond pas à la recherche (${sp.label}).`); return; }
    const dest = sp.dests[Math.min(sp.picked, sp.dests.length - 1)];
    sp.picked++;
    if (sp.reveal) L(s, pid, `${pn(s, pid)} révèle §0.`, [c.key]);
    if (sp.loseMV && dest !== 'fb') { const mv = (s.db[c.key] || {}).cmc || 0; p.life -= mv; L(s, pid, pn(s, pid) + ' perd ' + mv + ' PV (valeur de mana de §0).', [c.key], 'life'); }
    if (dest === 'fb') { c.mayPlay = { pid, until: 'turn', n: s.turn ? s.turn.n : 0, flashback: true, cost: (s.db[c.key] || {}).cost || '' }; L(s, pid, `§0 gagne flashback jusqu'à la fin du tour (affichée à côté de la main).`, [c.key]); }
    else if (dest === 'top') { p.zones.library.splice(loc.i, 1); sp.toTop.push(id); }
    else if (dest === 'bf' || dest === 'bft') { St().moveCard(s, pid, id, { zone: 'battlefield', pid }, true); if (dest === 'bft') c.tapped = !(sp.untap4 && p.zones.battlefield.filter((x) => s.cards[x] && isType(s.db, s.cards[x], 'Land')).length >= 4); L(s, pid, `${pn(s, pid)} met §0 sur le champ de bataille${c.tapped ? ' engagé(e)' : ''}.`, [c.key]); }
    else if (dest === 'hide') { St().moveCard(s, pid, id, { zone: 'exile' }, true); c.faceDown = true; const hs = sp.hideSrc && s.cards[sp.hideSrc]; if (hs) hs.hideId = id; L(s, pid, `${pn(s, pid)} exile une carte face cachée (Dissimulation).`); }
    else if (dest === 'hand') { St().moveCard(s, pid, id, { zone: 'hand' }, true); if (!sp.reveal) L(s, pid, `${pn(s, pid)} prend une carte dans sa bibliothèque.`); else L(s, pid, `${pn(s, pid)} met §0 dans sa main.`, [c.key]); }
    else St().moveCard(s, pid, id, { zone: dest === 'gy' ? 'graveyard' : 'exile' });
    if (sp.picked >= sp.n) finishSearch(s, pid);
  }
  function finishSearch(s, pid) {
    const p = s.players[pid]; const sp = p.search; if (!sp) return;
    p.search = null; p.searching = false; p.peek = [];
    if (sp.top) { if (!sp.picked) L(s, pid, `${pn(s, pid)} ne prend rien.`, [], 'sys'); digRest(s, pid, sp.top, sp.rest); return; }
    if (sp.zone === 'graveyard' || sp.zone === 'hand') { if (!sp.picked) L(s, pid, `${pn(s, pid)} ne prend rien dans ${sp.zone === 'hand' ? 'sa main' : 'son cimetière'}.`, [], 'sys'); return; }
    const keep = sp.toTop.filter((id) => s.cards[id]);
    St().shuffleLib(s, pid);
    for (const id of keep.reverse()) p.zones.library.unshift(id);
    if (keep.length) L(s, pid, `${pn(s, pid)} mélange et met la carte sur le dessus de sa bibliothèque.`);
    else L(s, pid, `${pn(s, pid)} ${sp.picked ? 'mélange sa bibliothèque' : 'ne prend rien et mélange sa bibliothèque'}.`);
  }

  function grantKw(c, list) { c.kwTemp = c.kwTemp || {}; for (const k of kwList(list)) c.kwTemp[k] = true; }
  function mill(s, pid, n) {
    const p = s.players[pid]; const keys = [];
    for (let k = 0; k < n && p.zones.library.length; k++) { const id = p.zones.library[0]; keys.push(s.cards[id].key); St().moveCard(s, pid, id, { zone: 'graveyard' }, true); }
    if (keys.length) L(s, pid, `${p.name} meule ${keys.length} carte(s) : ${keys.map((_, i) => '§' + i).join(', ')}.`, keys);
  }

  // ---------- Capacités déclenchées ----------
  function apnapIndex(s, pid) { const a = s.order.indexOf(s.turn ? s.turn.pid : s.order[0]); return (s.order.indexOf(pid) - a + s.order.length) % s.order.length; }
  function fire(s, ev, ctx) {
    if (s.phase !== 'game' || !s.turn || s.turn.step === 'mulligan') return;
    const SELF = { etb: 1, dies: 1, attacks: 1, blocks: 1, cdmg: 1, targeted: 1 };
    let cands = SELF[ev] ? (ctx.card ? [ctx.card] : []) : bfCards(s);
    // Éminence : les capacités « …in the command zone or on the battlefield… » marchent aussi depuis la zone de commandement.
    if (!SELF[ev]) for (const pid of s.order) for (const id of s.players[pid].zones.command || []) {
      const c = s.cards[id]; if (c && c.key && info(s.db, c).trig.some((t) => t.ev === ev && /command zone/i.test(t.text))) cands = cands.concat([c]);
    }
    const found = [];
    for (const c of cands) {
      if (!c || c.faceDown) continue;
      for (const t of info(s.db, c).trig) {
        if (t.ev !== ev || !match(s, c, t, ctx)) continue;
        // « This ability triggers only once each turn »
        if (/triggers only once each turn/i.test(t.text)) { const k = ev + '|' + t.cond; c.onceT = c.onceT || {}; if (c.onceT[k] === s.turn.n) continue; c.onceT[k] = s.turn.n; }
        found.push({ c, t });
      }
    }
    found.sort((a, b) => apnapIndex(s, a.c.ctrl) - apnapIndex(s, b.c.ctrl));
    const byCtrl = {};
    for (const { c, t } of found) {
      const nT = countTargets(t.eff);
      const item = pushItem(s, { kind: 'ability', trig: true, srcId: c.id, key: c.key, ctrl: c.ctrl, text: t.eff, cond: t.cond, needT: nT > 0, nT, ctxPid: ctx.pid || null,
        ctxId: ctx.card ? ctx.card.id : null, ctxOtherId: ctx.other ? ctx.other.id : null, dmg: ctx.dmg != null ? ctx.dmg : undefined,
        ctxN: ctx.ids ? ctx.ids.filter((id) => s.cards[id] && (!(t.f || {}).filter || matchF(s, s.cards[id], t.f.filter))).length : undefined });
      L(s, c.ctrl, `⚡ Capacité déclenchée de §0 : « ${t.text.replace(/CARDNAME/g, '~')} »`, [c.key], 'trigger');
      if (item) (byCtrl[c.ctrl] = byCtrl[c.ctrl] || []).push(item);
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
  function match(s, c, t, ctx) {
    const f = t.f || {}; const act = s.turn.pid;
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
      case 'playExile': return ctx.pid === c.ctrl;
      case 'youdraw': return ctx.pid === c.ctrl;
      case 'anydraw': return true;
      case 'gainlife': return ctx.pid === c.ctrl;
      case 'targeted': return (ctx.spell ? f.spell : f.ability) && (!f.opp || ctx.pid !== c.ctrl);
      default: return true;
    }
  }

  // Appelé quand une carte arrive sur le champ de bataille.
  function onEnter(s, c, from) {
    c.damage = 0; c.dt = false; c.mods = []; c.kwTemp = {}; c.attachedTo = c.attachedTo && from === 'stack' ? c.attachedTo : null;
    c.sick = true; c.copyOf = null; c.setT = null; c.setP = null; c.skipUntap = 0; c.half = null; c.nonLeg = false; c.unearthed = false; if (from !== 'stack') c.escaped = false; if (!c.token) c.permKw = null;
    const i = info(s.db, c);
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
    if (/CARDNAME enters(?: the battlefield)? tapped\.?$/im.test(i.text)) c.tapped = true;
    enterTappedUnless(s, c, i);
    const ec = i.text.match(/CARDNAME enters(?: the battlefield)? with (a|an|one|two|three|four|five|six|X|\d+) \+1\/\+1 counters? on it\.?$/im);
    if (ec) addCtr(s, c, '+1/+1', N(ec[1], { x: from === 'stack' ? c.castX || 0 : 0 }));
    // Émeute (riot) : marqueur +1/+1 ou célérité (Rythme de la nature pour toutes les créatures non-jetons)
    if (s.phase === 'game' && isCreature(s.db, c) && (i.rmods.some((m) => m.k === 'riot') || (!c.token && !/^tok:/.test(c.key) && ruleMods(s, c.ctrl).riotAll)))
      addAsk(s, c.ctrl, `${St().cardName(s, c)} (émeute) : un marqueur +1/+1 ? (Non → la célérité)`, { op: 'riot', id: c.id }, c.key);
    // « Creatures your opponents control enter tapped » (Autorité des consuls)
    if (s.phase === 'game' && isCreature(s.db, c) && bfCards(s).some((o) => o.ctrl !== c.ctrl && info(s.db, o).rmods.some((m) => m.k === 'oppEnterTapped'))) c.tapped = true;
    if (/Planeswalker/.test(i.type) && i.loyalty != null && !c.counters['loyauté']) c.counters['loyauté'] = num(i.loyalty);
    if (/Planeswalker/.test(i.type)) c.pw = true;
    // « As CARDNAME enters, choose a creature type / a color » (Incubateur d'Urza, Ancienne de la cabale…)
    if (s.phase === 'game' && new RegExp('As CARDNAME enters(?: the battlefield)?,(?: you)? choose a creature type', 'i').test(i.text)) {
      c.chosenType = null;
      const sug = typeSuggestions(s, c.ctrl);
      addPick(s, c.ctrl, `Choisis un type de créature pour ${St().cardName(s, c)}`, sug.all, { op: 'ctype', id: c.id }, c.key, sug.mine.length);
    } else if (s.phase === 'game' && new RegExp('As CARDNAME enters(?: the battlefield)?,(?: you)? choose a colou?r', 'i').test(i.text)) {
      c.chosenColor = null;
      addPick(s, c.ctrl, `Choisis une couleur pour ${St().cardName(s, c)}`, ['White', 'Blue', 'Black', 'Red', 'Green'], { op: 'color', id: c.id }, c.key);
    }
    const wasCreature = isCreature(s.db, c);
    fire(s, 'etb', { card: c });
    fire(s, 'creatureEtb', { card: c, wasCreature });
    fire(s, 'landfall', { card: c });
  }
  // Terrains qui arrivent engagés « sauf si… » (chocs, terrains à vérification, rapides, lents…)
  function enterTappedUnless(s, c, i) {
    if (s.phase !== 'game') return;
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
  function addMulti(s, pid, q, items, op, key) {
    s.choices = s.choices || [];
    s.nextCid = (s.nextCid || 0) + 1;
    s.choices.push({ cid: 'h' + s.nextCid, pid, kind: 'multi', q, items, op, key, n: 1 });
  }
  const PCTR_FR2 = { xp: 'expérience', energy: 'énergie', rad: 'rad', ticket: 'ticket' };
  // Prolifération : candidats = permanents avec des marqueurs et joueurs avec poison / marqueurs de joueur
  function startProliferate(s, pid, key) {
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
  function answerMulti(s, ch, values) {
    const o = ch.op || {};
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
    if (o.op === 'copyEnter') {
      if (c) c.copyPending = false;
      if (!c || zoneOf(s, c.id) !== 'battlefield') return true;
      if (value === 'none') sba(s);
      if (value === 'none') { L(s, ch.pid, `§0 n'en copie aucune.`, [c.key]); return true; }
      const t = s.cards[value]; if (!t || zoneOf(s, t.id) !== 'battlefield') return false;
      c.copyOf = t.copyOf || t.key;
      if (/has defender/i.test(o.except || '')) c.permKw = Object.assign({}, c.permKw, { defender: true });
      if (/isn't legendary|not legendary/i.test(o.except || '')) c.nonLeg = true;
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
    if (o.op === 'mode') {
      if (!(ch.options || []).includes(String(value))) return false;
      const idx = String(value).split(',').map(Number).filter((k) => o.bullets[k] != null);
      L(s, ch.pid, `${pn(s, ch.pid)} choisit : « ${(ch.labels || [])[ch.options.indexOf(String(value))] || idx.join(', ')} » (§0).`, [ch.key]);
      applyEffects(s, o.sub, idx.map((k) => o.bullets[k]).join('\n'), o.srcId ? s.cards[o.srcId] : null);
      return true;
    }
    if (o.op === 'venture') {
      if (!(ch.options || []).includes(String(value))) return false;
      if (o.kind === 'dungeon') enterRoom(s, ch.pid, String(value), 0);
      else enterRoom(s, ch.pid, s.players[ch.pid].dungeon.key, +value);
      return true;
    }
    value = String(value || '').trim().replace(/[^A-Za-zÀ-ÿ' -]/g, '').slice(0, 30);
    if (!value) return false;
    value = value.charAt(0).toUpperCase() + value.slice(1);
    if (o.op === 'ctype' && c) { c.chosenType = value; L(s, ch.pid, `${pn(s, ch.pid)} choisit le type de créature « ${value} » pour §0.`, [c.key]); }
    if (o.op === 'color' && c) { c.chosenColor = value; L(s, ch.pid, `${pn(s, ch.pid)} choisit la couleur « ${value} » pour §0.`, [c.key]); }
    return true;
  }
  function answerAsk(s, ch, yes) {
    const o = ch.op || {}; const c = s.cards[o.id];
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
    if (o.op === 'ward') {
      const k = s.stack.findIndex((x) => x.sid === o.sid); if (k < 0) return;
      const x = s.stack[k];
      if (yes) {
        if (o.life) { s.players[ch.pid].life -= o.life; L(s, ch.pid, `${pn(s, ch.pid)} paie ${o.life} PV (protection de §0).`, [ch.key], 'life'); return; }
        const plan = planPay(s, ch.pid, o.cost, 0, 0);
        if (plan.ok) { const paid = execPay(s, ch.pid, plan); L(s, ch.pid, `${pn(s, ch.pid)} paie ${o.cost} pour la protection de §0${paid && paid.length ? ' — engage : ' + paid.join(', ') : ''}.`, [ch.key]); return; }
        L(s, ch.pid, `${pn(s, ch.pid)} ne peut pas payer ${o.cost}.`, [], 'sys');
      }
      s.stack.splice(k, 1);
      if (x.kind === 'spell') St().placeCard(s, x.cardId, s.cards[x.cardId].owner, 'graveyard');
      L(s, ch.pid, `§0 est contrecarré(e) par la protection (ward) de §1.`, [x.key, ch.key]);
      return;
    }
    if (o.op === 'tokChoice') {
      const k = yes ? o.a : o.b;
      makeTokens(s, ch.pid, Object.assign({ key: 'tok:named:' + k, power: null, toughness: null, img: null }, NAMED_TOKENS[k]), 1);
      return;
    }
    if (o.op === 'riot') {
      const c = s.cards[o.id]; if (!c) return;
      if (yes) { const n = addCtr(s, c, '+1/+1', 1); L(s, ch.pid, `§0 arrive avec ${n} marqueur(s) +1/+1 (émeute).`, [c.key]); }
      else { c.permKw = Object.assign({}, c.permKw, { haste: true }); L(s, ch.pid, `§0 a la célérité (émeute).`, [c.key]); }
      return;
    }
    if (o.op === 'cumUpkeep') {
      const c = s.cards[o.id]; if (!c || zoneOf(s, c.id) !== 'battlefield') return;
      if (yes) {
        const plan = planPay(s, ch.pid, o.cost, 0, 0);
        if (plan.ok) { const paid = execPay(s, ch.pid, plan); L(s, ch.pid, `${pn(s, ch.pid)} paie l'entretien cumulatif de §0 (${o.cost})${paid && paid.length ? ' — engage : ' + paid.join(', ') : ''}.`, [c.key]); return; }
        L(s, ch.pid, `Pas assez de mana pour l'entretien cumulatif de §0 (${o.cost}).`, [c.key], 'warn');
      }
      St().moveCard(s, ch.pid, c.id, { zone: 'graveyard' }, true);
      L(s, ch.pid, `${pn(s, ch.pid)} sacrifie §0 (entretien cumulatif non payé).`, [c.key]);
      return;
    }
    if (o.op === 'mayDo') {
      const src = o.srcId ? s.cards[o.srcId] : null;
      const sub = Object.assign({}, o.sub, { mayOk: false });
      // Oui : l'effet et la suite dans la même résolution (« It gains haste. Return it… » se rapporte à ce qui vient d'être fait)
      // Non : on saute les phrases qui parlent de ce qui n'a pas été fait (« It gains haste », « Return it … »)
      let rest = o.rest || '', linked = '';
      while (/^(?:it|that card|that creature|that token|return it|sacrifice it|exile it)\b[^.]*\.\s*/i.test(rest)) { const m1 = rest.match(/^[^.]*\.\s*/)[0]; linked += m1; rest = rest.slice(m1.length); }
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
    if (o.op === 'payLifeUntap' && c) {
      if (yes) { s.players[ch.pid].life -= o.n; c.tapped = false; L(s, ch.pid, `${pn(s, ch.pid)} paie ${o.n} PV : §0 arrive dégagé(e).`, [c.key]); }
      else { c.tapped = true; L(s, ch.pid, `§0 arrive engagé(e).`, [c.key]); }
    }
  }

  function onDraw(s, pid) {
    if (!s.turn || s.turn.step === 'mulligan') return;
    fire(s, 'oppdraw', { pid }); fire(s, 'anydraw', { pid }); fire(s, 'youdraw', { pid });
  }

  function onMove(s, c, from, to) {
    if (s.phase !== 'game') return;
    if (to === 'battlefield' && from !== 'battlefield') onEnter(s, c, from);
    if (from === 'battlefield' && to !== 'battlefield') {
      const wasCreature = isCreature(s.db, c);
      c.damage = 0; c.dt = false; c.mods = []; c.kwTemp = {}; c.pw = false; c.attachedTo = null;
      if (s.combat) { delete s.combat.attackers[c.id]; delete s.combat.blockers[c.id]; }
      if (to === 'graveyard') { fire(s, 'dies', { card: c }); fire(s, 'creatureDies', { card: c, wasCreature }); }
      // Persistance / Sans mort : revient avec un marqueur -1/-1 / +1/+1 s'il n'en avait pas
      if (to === 'graveyard' && wasCreature && !c.token && s.cards[c.id]) {
        const rm2 = info(s.db, c).rmods; const lc = c.lastCounters || {};
        const k = rm2.some((m) => m.k === 'persist') && !(lc['-1/-1'] > 0) ? '-1/-1' : rm2.some((m) => m.k === 'undying') && !(lc['+1/+1'] > 0) ? '+1/+1' : null;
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
    phandelver: { name: 'Mine perdue de Phandelver', rooms: [
      { n: 'Entrée de la caverne', t: 'Scry 1.', next: [1, 2] }, { n: 'Repaire des gobelins', t: 'Create a 1/1 red Goblin creature token.', next: [3, 4] },
      { n: 'Tunnels de la mine', t: 'Create a Treasure token.', next: [4, 5] }, { n: 'Réserve', t: 'Put a +1/+1 counter on target creature.', next: [6] },
      { n: 'Bassin sombre', t: 'Each opponent loses 1 life and you gain 1 life.', next: [6] }, { n: 'Caverne fongique', t: 'Target creature gets -4/-0 until your next turn.', next: [6] },
      { n: 'Temple de Dumathoin', t: 'Draw a card.', next: [] }] },
    madmage: { name: 'Donjon du Mage fou', rooms: [
      { n: 'Portail béant', t: 'You gain 1 life.', next: [1] }, { n: 'Niveau du donjon', t: 'Scry 1.', next: [2, 3] },
      { n: 'Bazar gobelin', t: 'Create a Treasure token.', next: [4] }, { n: 'Cavernes tortueuses', t: 'Target creature can\'t attack until your next turn.', next: [4] },
      { n: 'Niveau perdu', t: 'Scry 2.', next: [5, 6] }, { n: 'Cavernes runiques', t: 'Exile the top two cards of your library. You may play them.', next: [7] },
      { n: 'Cimetière de Muiral', t: 'Create two 1/1 black Skeleton creature tokens.', next: [7] }, { n: 'Mines profondes', t: 'Scry 3.', next: [8] },
      { n: 'Antre du Mage fou', t: 'Draw three cards and reveal them. You may cast one of them without paying its mana cost.', next: [] }] },
    tomb: { name: 'Tombe de l’annihilation', rooms: [
      { n: 'Entrée piégée', t: 'Each player loses 1 life.', next: [1, 2] }, { n: 'Voiles de la peur', t: 'Each player loses 2 life unless they discard a card.', next: [3] },
      { n: 'Oubliette', t: 'Discard a card and sacrifice an artifact, a creature, and a land.', next: [4] }, { n: 'Cellule de sable', t: 'Each player loses 2 life unless they sacrifice an artifact, a creature, or a land.', next: [4] },
      { n: 'Berceau du dieu de la mort', t: 'Create a 4/4 black God Horror creature token with deathtouch.', next: [] }] },
    undercity: { name: 'Undercity', rooms: [
      { n: 'Entrée secrète', t: 'Search your library for a basic land card, reveal it, put it into your hand, then shuffle.', next: [1, 2] },
      { n: 'Forge', t: 'Put two +1/+1 counters on target creature.', next: [3, 4] }, { n: 'Puits perdu', t: 'Scry 2.', next: [4, 5] },
      { n: 'Piège !', t: 'Target player loses 5 life.', next: [6, 7] }, { n: 'Arène', t: 'Goad target creature.', next: [6, 7] },
      { n: 'Cachette', t: 'Create a Treasure token.', next: [6, 7] }, { n: 'Archives', t: 'Draw a card.', next: [8] },
      { n: 'Catacombes', t: 'Create a 4/1 black Skeleton creature token with menace.', next: [8] },
      { n: 'Trône des trois morts', t: 'Reveal the top ten cards of your library. Put a creature card from among them onto the battlefield with three +1/+1 counters on it. It gains hexproof until your next turn. Then shuffle.', next: [] }] },
  };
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
    if (!r.next.length) {
      p.dungeon = null; p.dungeonsDone = (p.dungeonsDone || 0) + 1;
      L(s, pid, `🗺 ${pn(s, pid)} a terminé le donjon ${d.name} (${p.dungeonsDone} terminé(s)).`, [], 'sys');
    }
  }

  function sba(s) {
    for (const pid of living(s)) checkAscend(s, pid);
    // « Your life total can't change » (Protection de Teferi)
    for (const pid of living(s)) { const p = s.players[pid]; if (p.lifeLock && p.life !== p.lifeLock.life) { L(s, pid, `Les points de vie de ${pn(s, pid)} ne peuvent pas changer (${p.life} → ${p.lifeLock.life}).`, [], 'sys'); p.life = p.lifeLock.life; } }
    for (let guard = 0; guard < 20; guard++) {
      let changed = false;
      const all = bfCards(s);
      for (const c of all) {
        if (zoneOf(s, c.id) !== 'battlefield') continue;
        if (isCreature(s.db, c) && !c.copyPending) { // copyPending : « arrive comme une copie de » pas encore choisi (Spark Double 0/0)
          const { t } = pt(s, c);
          if (t <= 0) { St().moveCard(s, c.ctrl, c.id, { zone: 'graveyard' }, true); L(s, c.ctrl, `§0 meurt (endurance ${t}).`, [c.key]); changed = true; continue; }
          if (((c.damage || 0) >= t || (c.dt && c.damage > 0)) && !kwOf(s, c).indestructible) {
            St().moveCard(s, c.ctrl, c.id, { zone: 'graveyard' }, true); L(s, c.ctrl, `§0 meurt (blessures mortelles).`, [c.key]); changed = true; continue;
          }
        }
        if (c.pw && isType(s.db, c, 'Planeswalker') && !(c.counters['loyauté'] > 0)) {
          St().moveCard(s, c.ctrl, c.id, { zone: 'graveyard' }, true); L(s, c.ctrl, `§0 n'a plus de loyauté et va au cimetière.`, [c.key]); changed = true; continue;
        }
        if (c.attachedTo) {
          const tg = s.cards[c.attachedTo];
          if (!tg || zoneOf(s, tg.id) !== 'battlefield') {
            if (isType(s.db, c, 'Aura')) { St().moveCard(s, c.ctrl, c.id, { zone: 'graveyard' }, true); L(s, c.ctrl, `§0 n'enchante plus rien et va au cimetière.`, [c.key]); changed = true; }
            else c.attachedTo = null;
          }
        }
      }
      // Règle des légendes
      const leg = {};
      for (const c of bfCards(s)) if (/\bLegendary\b/.test(info(s.db, c).type)) (leg[c.ctrl + '|' + info(s.db, c).name] = leg[c.ctrl + '|' + info(s.db, c).name] || []).push(c);
      for (const k in leg) {
        const g = leg[k]; if (g.length < 2) continue;
        if (ruleMods(s, g[0].ctrl).noLegend) continue; // Boîte à miroirs
        for (const c of g.slice(0, -1)) { St().moveCard(s, c.ctrl, c.id, { zone: 'graveyard' }, true); L(s, c.ctrl, `Règle des légendes : §0 (le plus ancien) va au cimetière.`, [c.key]); }
        changed = true;
      }
      for (const pid of living(s)) {
        const p = s.players[pid];
        let why = null;
        if (p.life <= 0) why = 'n’a plus de points de vie';
        else if (p.poison >= 10) why = 'a 10 marqueurs poison';
        else if (Object.values(p.cmdBy || {}).some((v) => v >= 21) || (!p.cmdBy && Object.values(p.cmdDmg || {}).some((v) => v >= 21))) why = 'a reçu 21 blessures d’un même commandant';
        else if (p.drewEmpty) why = 'a dû piocher dans une bibliothèque vide';
        if (why) { p.lost = true; L(s, null, `☠ ${p.name} ${why} et perd la partie.`, [], 'sys'); changed = true; }
      }
      if (!changed) break;
    }
    const alive = living(s);
    const decks = s.order.filter((pid) => s.players[pid].deck);
    if (decks.length > 1 && alive.length === 1 && !s.winner) { s.winner = alive[0]; L(s, null, `🏆 ${pn(s, alive[0])} gagne la partie !`, [], 'sys'); }
    if (s.choices) s.choices = s.choices.filter((ch) => !s.players[ch.pid].lost);
    if (s.turn && s.players[s.turn.pid] && s.players[s.turn.pid].lost && alive.length && s.turn.step !== 'mulligan') { s.stack = s.stack.filter((x) => x.ctrl !== s.turn.pid); newTurn(s); }
  }

  // ---------- Tour ----------
  function enter(s, step) {
    s.turn.step = step; s.prio = null;
    emptyPools(s);
    const act = s.turn.pid; const p = s.players[act];
    switch (step) {
      case 'untap':
        p.landsPlayed = 0; p.extraLands = 0;
        {
          // « Creatures with power 3 or greater don't untap during their controllers' untap steps » (Pierre de Meek)
          const noUntapPow = bfCards(s).map((o) => (info(s.db, o).text.match(/Creatures with power (\d+) or greater don't untap during their controllers' untap steps/i) || [])[1]).filter(Boolean).map(Number);
          for (const id of p.zones.battlefield) {
            const c = s.cards[id]; c.sick = false;
            if (c.skipUntap > 0) { c.skipUntap--; if (c.tapped) L(s, act, `§0 ne se dégage pas (effet de carte).`, [c.key], 'sys'); continue; }
            if (c.lockedBy && zoneOf(s, c.lockedBy) === 'battlefield' && s.cards[c.lockedBy].ctrl !== c.ctrl) { if (c.tapped) L(s, act, `§0 ne se dégage pas (${St().cardName(s, s.cards[c.lockedBy])}).`, [c.key], 'sys'); continue; }
            if (c.tapped && noUntapPow.length && isCreature(s.db, c) && noUntapPow.some((n) => pt(s, c).p >= n)) { L(s, act, `§0 ne se dégage pas (force ${pt(s, c).p}).`, [c.key], 'sys'); continue; }
            if (c.tapped && info(s.db, c).rmods.some((m) => m.k === 'noUntap')) { L(s, act, `§0 ne se dégage pas pendant l'étape de dégagement (il faut une capacité).`, [c.key], 'sys'); continue; }
            c.tapped = false;
          }
        }
        return enter(s, 'upkeep');
      case 'upkeep':
        if (s.delayed && s.delayed.length) { const due = s.delayed.filter((d) => d.upkeep); s.delayed = s.delayed.filter((d) => !d.upkeep); for (const d of due) if (d.draw && s.players[d.pid]) { St().draw(s, d.pid, d.draw); L(s, d.pid, pn(s, d.pid) + ' pioche ' + d.draw + ' carte(s) (effet retardé de §0).', [d.key]); } }
        fire(s, 'upkeep', {});
        // Entretien cumulatif : un marqueur d'âge, puis payer le coût autant de fois, sinon sacrifier
        for (const c of bfCards(s)) {
          if (c.ctrl !== act || c.faceDown) continue;
          const cu = info(s.db, c).rmods.find((m) => m.k === 'cumUpkeep'); if (!cu) continue;
          c.counters = c.counters || {}; c.counters['âge'] = (c.counters['âge'] || 0) + 1;
          const age = c.counters['âge'];
          if (/^(\{[^}]+\})+$/.test(cu.cost)) { const cost = cu.cost.repeat(age); addAsk(s, act, `Entretien cumulatif de ${St().cardName(s, c)} (${age} marqueur(s) d'âge) : payer ${cost} ? Sinon il est sacrifié.`, { op: 'cumUpkeep', id: c.id, cost }, c.key); }
          else L(s, act, `✋ Entretien cumulatif de §0 (${age} marqueur(s) d'âge) : payer « ${cu.cost} » × ${age}, sinon le sacrifier.`, [c.key], 'manual');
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
        // Marqueurs rad : meule autant de cartes ; pour chaque carte non-terrain meulée, perd 1 PV et retire un marqueur rad
        const rp = s.players[act]; const rad = (rp.pc && rp.pc.rad) || 0;
        if (rad > 0) {
          const ids = rp.zones.library.slice(0, rad); mill(s, act, rad);
          const nl = ids.filter((id) => s.cards[id] && !isType(s.db, s.cards[id], 'Land')).length;
          rp.life -= nl; rp.pc.rad = Math.max(0, rad - nl);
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
        combatDamage(s, true); return startPrio(s);
      case 'damage':
        if (!s.combat || !Object.keys(s.combat.attackers).length) return enter(s, 'ecombat');
        combatDamage(s, false); return startPrio(s);
      case 'ecombat': return startPrio(s);
      case 'main2': s.combat = null; return startPrio(s);
      case 'end':
        fire(s, 'end', {});
        // Effets retardés « at the beginning of the next end step » : renvoyer une carte (Coursier escouflenfer…)
        if (s.delayed && s.delayed.some((d) => d.end)) {
          const due = s.delayed.filter((d) => d.end); s.delayed = s.delayed.filter((d) => !d.end);
          for (const d of due) {
            const c = s.cards[d.id]; if (!c || zoneOf(s, d.id) !== d.from) continue;
            St().moveCard(s, c.owner, d.id, { zone: d.to }, true);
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
    for (const c of bfCards(s)) { c.damage = 0; c.dt = false; c.mods = []; c.kwTemp = {}; c.crewed = false; c.regen = 0; }
    s.combat = null;
    newTurn(s);
  }
  function newTurn(s) {
    const L2 = living(s); if (!L2.length) { s.prio = null; return; }
    const next = nextLiving(s, s.turn.pid);
    for (const pid of s.order) if (s.players[pid].skipTurn) s.players[pid].skipTurn = 0;
    for (const c of bfCards(s)) if (c.unearthed) { St().moveCard(s, c.ctrl, c.id, { zone: 'exile' }, true); L(s, c.ctrl, `§0 (exhumé) est exilé.`, [c.key]); }
    // Fin des permissions « ce tour-ci » / « jusqu'à la fin de ton prochain tour »
    const old = s.turn;
    for (const id in s.cards) {
      const mp = s.cards[id] && s.cards[id].mayPlay; if (!mp || mp.until == null) continue;
      if ((mp.until === 'turn' && old.n >= mp.n) || (mp.until === 'next' && old.pid === mp.pid && old.n > mp.n)) s.cards[id].mayPlay = null;
    }
    s.turn = { pid: next, n: s.turn.n + 1, step: 'untap' };
    L(s, null, `— Tour ${s.turn.n} : ${pn(s, next)} —`, [], 'turn');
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
    if (k.defender && !k.attackDef) return false;
    if (c.sick && !k.haste) return false;
    return true;
  }
  function canBlockAny(s, c, pid) { return c && c.key && c.ctrl === pid && isCreature(s.db, c) && !c.tapped && !kwOf(s, c).cantBlock; }
  // Ce bloqueur peut-il bloquer cet attaquant (vol / portée, imblocable) ?
  function canBlockAtt(s, b, at) { const ak = kwOf(s, at), bk = kwOf(s, b); return !ak.unblockable && !(ak.flying && !(bk.flying || bk.reach)); }
  function combatants(s) {
    if (!s.combat) return [];
    return [...Object.keys(s.combat.attackers), ...Object.keys(s.combat.blockers)].map((id) => s.cards[id]).filter((c) => c && zoneOf(s, c.id) === 'battlefield');
  }
  // Nombre de créatures qu'un bloqueur peut bloquer (Wall of Glare : « any number », « an additional creature »)
  function blockCap(s, b) {
    const t = (b && b.key && info(s.db, b).text) || '';
    if (/can block any number of creatures/i.test(t)) return 99;
    const m = t.match(/can block an additional (?:(one|two|three|four|five|\d+) )?creatures?/i);
    return m ? 1 + (m[1] ? (NUM[m[1].toLowerCase()] || parseInt(m[1], 10) || 1) : 1) : 1;
  }
  // Attaquants bloqués par ce bloqueur (le 1er dans blockers, les suivants dans extra)
  function blockedBy(s, bid) { const cb = s.combat; return cb && cb.blockers[bid] ? [cb.blockers[bid], ...((cb.extra || {})[bid] || [])] : []; }
  function blockersOf(s, aid) { return Object.keys(s.combat.blockers).filter((b) => blockedBy(s, b).includes(aid)); }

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
      const dmgOf = (c) => { const v = pt(s, c); return Math.max(0, kwOf(s, c).toughDmg ? v.t : v.p); };
      let dmg = dmgOf(a);
      const pwId = cb.pw && cb.pw[aid];
      const defT = pwId && zoneOf(s, pwId) === 'battlefield' ? { id: pwId } : { pid: cb.attackers[aid] };
      if (pwId && !defT.pid && false) continue;
      const bl = blockersOf(s, aid).map((id) => s.cards[id]).filter((b) => b && zoneOf(s, b.id) === 'battlefield');
      if (!cb.blocked || !cb.blocked[aid]) { if (!(pwId && !defT.id)) hits.push([a, defT, dmg]); continue; }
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
      let dmg = Math.max(0, kwOf(s, b).toughDmg ? pt(s, b).t : pt(s, b).p);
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
    for (const [src, tgt, n] of hits) if (n > 0) dealDamage(s, src, src.ctrl, tgt, n, true);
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
    opts = opts || {};
    const c = s.cards[id]; const t = s.turn;
    const zn = c && zoneOf(s, id);
    const ab0 = c && info(s.db, c).acts[idx];
    // Capacités « Discard CARDNAME » (canalisation…) : s'activent depuis la main
    const fromHand = zn === 'hand' && ab0 && /\bDiscard CARDNAME\b/i.test(ab0.cost) && c.owner === pid;
    if (!c || (!fromHand && (c.ctrl !== pid || zn !== 'battlefield')) || !t) return { ok: false, why: 'Indisponible.' };
    if (zn === 'battlefield' && ab0 && /\bDiscard CARDNAME\b/i.test(ab0.cost)) return { ok: false, why: 'Cette capacité s’active depuis la main.' };
    const ab = ab0; if (!ab) return { ok: false, why: 'Capacité inconnue.' };
    const scm = !ab.sacSelf && ab.cost.match(/\bsacrifice (?:an?|another|one) ((?:non[a-z]+ )?(?:creature|artifact|enchantment|land|permanent|[A-Z][a-z]+))\b/i);
    if (scm && !opts.force && !bfCards(s).some((o) => o.ctrl === pid && (!/another/i.test(ab.cost) || o.id !== id) && (/^permanent$/i.test(scm[1]) || matchF(s, o, scm[1].toLowerCase())))) return { ok: false, why: `Il faut un(e) ${scm[1].toLowerCase()} à sacrifier.` };
    if (!opts.force) {
      if (t.step === 'mulligan') return { ok: false, why: 'Attends la fin des mulligans.' };
      if (!ab.mana && (!s.prio || s.prio.pid !== pid || pending(s))) return { ok: false, why: 'Tu n’as pas la priorité.' };
      if (ab.sorcery && !sorceryTime(s, pid)) return { ok: false, why: 'Cette capacité s’active seulement pendant ta phase principale, pile vide.' };
      if (ab.loyalty !== undefined && c.loyTurn === t.n) return { ok: false, why: 'Une seule capacité de loyauté par tour et par planeswalker.' };
    }
    if (ab.tap) {
      if (c.tapped) return { ok: false, why: '§0 est déjà engagé(e).' };
      if (c.sick && isCreature(s.db, c) && !kwOf(s, c).haste && !opts.force) return { ok: false, why: '§0 a le mal d’invocation.' };
    }
    const loyD = ab.loyalty != null ? ab.loyalty : ab.loyX ? -(opts.x || 0) : 0;
    if ((ab.loyalty !== undefined || ab.loyX) && (c.counters['loyauté'] || 0) + loyD < 0) return { ok: false, why: 'Pas assez de loyauté sur §0.' };
    const manaPart = (ab.cost.match(/\{[^}]+\}/g) || []).filter((x) => x !== '{T}' && x !== '{Q}').join('');
    let plan = null;
    // « This ability costs {1} less to activate for each legendary creature you control » (Boseiju, Otawara…)
    let red = 0; const rm = ab.effect.match(/This ability costs \{(\d+)\} less to activate for each (.+?) you control/i);
    if (rm) red = +rm[1] * bfCards(s).filter((o) => o.ctrl === pid && matchF(s, o, rm[2])).length;
    if (manaPart && !opts.free) {
      plan = planPay(s, pid, manaPart, opts.x || 0, -red, ab.tap ? c.id : null);
      if (!plan.ok) return { ok: false, why: `Pas assez de mana pour activer §0 (coût ${manaPart}).` };
    }
    return { ok: true, plan, loyD, ab };
  }

  // ---------- Actions des joueurs (appelées depuis State.apply) ----------
  function action(s, pid, a, hostPid) {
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
      case 'cast': cast(s, pid, a.id, a); return true;
      case 'special': specialAct(s, pid, a.id, a.kind); return true;
      case 'searchPick': searchPick(s, pid, a.id); return true;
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
        c.tapped = true;
        const got = addMana(s, pid, manaUnits(s, c), a.color);
        L(s, pid, `${p.name} engage §0 : ${got}.`, [c.key], 'tap');
        return true;
      }
      case 'setTargets': {
        const it = s.stack.find((x) => x.sid === a.sid); if (!it || (it.ctrl !== pid && it.retarget !== pid)) return true;
        delete it.retarget;
        const list = (a.targets || []).slice(0, 10).filter((x) => {
          if (!a.manual && (x.id || x.pid) && !targetLegal(s, it.text, x)) {
            if (x.pid) warn(s, pid, `${pn(s, x.pid)} n'est pas une cible légale pour §0.`, [it.key]);
            else if (s.cards[x.id]) warn(s, pid, `§0 n'est pas une cible légale pour §1.`, [s.cards[x.id].key, it.key]);
            return false;
          }
          if (!x.id) return true;
          const c = s.cards[x.id]; if (!c) return false;
          const k = kwOf(s, c);
          if (k.shroud || (k.hexproof && c.ctrl !== pid)) { warn(s, pid, `§0 ne peut pas être ciblé(e) (${k.shroud ? 'linceul' : 'défense talismanique'}).`, [c.key]); return false; }
          return true;
        });
        if (!list.length && (a.targets || []).length) return true; // toutes refusées : on garde le choix des cibles ouvert
        it.targets = list; it.needT = false;
        const refs = []; const names = it.targets.map((x) => { if (x.pid) return pn(s, x.pid); if (x.id && s.cards[x.id]) { refs.push(s.cards[x.id].key); return '§' + (refs.length - 1); } if (x.sid) { const o = s.stack.find((y) => y.sid === x.sid); if (o) { refs.push(o.key); return '§' + (refs.length - 1) + ' (pile)'; } } return '?'; });
        refs.push(it.key);
        L(s, pid, `🎯 Cibles de §${refs.length - 1} : ${names.join(', ') || 'aucune'}.`, refs);
        // « Chaque fois que ~ devient la cible d'un sort / d'une capacité » (Dragon d'Orpont…)
        it.firedT = it.firedT || [];
        for (const x of it.targets) {
          if (!x.id || it.firedT.includes(x.id) || !s.cards[x.id] || zoneOf(s, x.id) !== 'battlefield') continue;
          it.firedT.push(x.id);
          fire(s, 'targeted', { card: s.cards[x.id], spell: it.kind === 'spell', pid: it.ctrl });
          // Protection (ward) : payer, sinon le sort / la capacité est contrecarré(e)
          const tc = s.cards[x.id]; const wd = tc.ctrl !== it.ctrl && info(s.db, tc).rmods.find((m) => m.k === 'ward');
          if (wd) addAsk(s, it.ctrl, `${St().cardName(s, tc)} a la protection (ward ${wd.life ? wd.life + ' PV' : wd.cost}) : payer ${wd.life ? wd.life + ' PV' : wd.cost} ? Sinon ${it.kind === 'spell' ? 'ton sort' : 'ta capacité'} est contrecarré(e).`, { op: 'ward', sid: it.sid, cost: wd.cost, life: wd.life, id: tc.id }, tc.key);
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
        const chk = activateCheck(s, pid, a.id, a.idx, a);
        if (!chk.ok) { warn(s, pid, chk.why, [c.key]); return true; }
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
        if (ab.payLife && p.life < ab.payLife) { warn(s, pid, `Il faut au moins ${ab.payLife} PV pour activer §0.`, [c.key]); return true; }
        let paid = [];
        if (chk.plan) paid = execPay(s, pid, chk.plan);
        if (ab.tap) c.tapped = true;
        if (ab.payLife) { p.life -= ab.payLife; paid.push(ab.payLife + ' PV payés'); }
        if (ab.loyalty !== undefined || ab.loyX) { c.counters['loyauté'] = (c.counters['loyauté'] || 0) + loyD; c.loyTurn = t.n; }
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
          const u = parseManaEffect(ab.effect);
          const got = u ? addMana(s, pid, u, a.color) : '';
          L(s, pid, `${p.name} active §0${got ? ' : ' + got : ''}${ab.payLife ? ' (paie ' + ab.payLife + ' PV)' : ''}.`, [c.key], 'tap');
          if (ab.sacSelf) St().moveCard(s, pid, c.id, { zone: 'graveyard' }, true);
          if (!u) L(s, pid, `✋ Mana à ajouter à la main : « ${ab.effect} »`, [], 'manual');
          return true;
        }
        const nT = countTargets(ab.effect);
        // Coût « Sacrifice a creature » (Greater Good, Ashnod's Altar…) : le joueur choisit, puis la capacité va sur la pile
        const sc = ab.cost.match(/\bsacrifice (an?|another|one|two|three) ((?:non[a-z]+ )?(?:creature|artifact|enchantment|land|permanent|[A-Z][a-z]+))s?\b/i);
        if (sc && !ab.sacSelf) {
          const item = { kind: 'ability', srcId: c.id, key: c.key, ctrl: pid, text: ab.effect, cond: ab.cost, needT: nT > 0, nT, x: a.x };
          L(s, pid, `${p.name} active §0 : « ${ab.cost}: ${ab.effect.replace(/CARDNAME/g, '~')} »${paid.length ? ' — paie : ' + paid.join(', ') : ''}`, [c.key], 'cast');
          addChoice(s, pid, 'sacrifice', N(sc[1].replace(/another/i, 'one'), {}), sc[2].toLowerCase(), `coût de ${St().cardName(s, c)}`, { op: 'abSac', item, self: /another/i.test(sc[1]) ? c.id : null });
          return true;
        }
        pushItem(s, { kind: 'ability', srcId: c.id, key: c.key, ctrl: pid, text: ab.effect, cond: ab.cost, needT: nT > 0, nT, x: a.x });
        L(s, pid, `${p.name} active §0 : « ${ab.cost}: ${ab.effect.replace(/CARDNAME/g, '~')} »${paid.length ? ' — paie : ' + paid.join(', ') : ''}`, [c.key], 'cast');
        if (ab.sacSelf) St().moveCard(s, pid, c.id, { zone: 'graveyard' });
        if (s.prio) startPrio(s, pid);
        return true;
      }
      case 'attack': {
        const cb = s.combat;
        if (t.step !== 'attackers' || !cb || cb.declared || pid !== t.pid) return true;
        const c = s.cards[a.id]; if (!c || c.ctrl !== pid) return true;
        if (cb.attackers[a.id] && !a.def) { delete cb.attackers[a.id]; delete cb.pw[a.id]; return true; }
        if (!canAttack(s, c)) { warn(s, pid, '§0 ne peut pas attaquer (engagé·e, mal d’invocation ou défenseur).', [c.key]); return true; }
        let def = a.def && s.players[a.def] && a.def !== pid ? a.def : null;
        if (a.def && /^pw:/.test(a.def)) {
          const pw = s.cards[a.def.slice(3)];
          if (pw && zoneOf(s, pw.id) === 'battlefield' && pw.ctrl !== pid) { def = pw.ctrl; cb.pw[a.id] = pw.id; }
        } else delete cb.pw[a.id];
        cb.attackers[a.id] = def || nextLiving(s, pid);
        return true;
      }
      case 'confirmAttack': {
        const cb = s.combat;
        if (t.step !== 'attackers' || !cb || cb.declared || pid !== t.pid) return true;
        const ids = Object.keys(cb.attackers);
        // Prison fantomatique / Propagande : payer {N} par créature qui attaque ce joueur
        let taxTot = 0; const taxBy = [];
        for (const q of new Set(ids.map((x) => cb.attackers[x]))) {
          const n = ruleMods(s, q).atkTax || 0; if (!n) continue;
          const k = ids.filter((x) => cb.attackers[x] === q && !cb.pw[x]).length; if (!k) continue;
          taxTot += n * k; taxBy.push(`${pn(s, q)} : {${n * k}}`);
        }
        if (taxTot && !a.manual) {
          const plan = planPay(s, pid, '', 0, taxTot, ids);
          if (!plan.ok) { warn(s, pid, `Attaquer coûte {${taxTot}} (${taxBy.join(', ')}) : pas assez de mana. Retire des attaquants.`); return true; }
          const paid = execPay(s, pid, plan);
          L(s, pid, `${p.name} paie {${taxTot}} pour attaquer (${taxBy.join(', ')})${paid && paid.length ? ' — engage : ' + paid.join(', ') : ''}.`, [], 'combat');
        }
        cb.declared = true;
        if (!ids.length) { L(s, pid, `${p.name} n'attaque pas.`); s.combat = null; enter(s, 'main2'); return true; }
        const refs = []; const parts = [];
        for (const id of ids) {
          const c = s.cards[id]; if (!kwOf(s, c).vigilance) c.tapped = true;
          refs.push(c.key); let tg = pn(s, cb.attackers[id]);
          if (cb.pw[id]) { refs.push(s.cards[cb.pw[id]].key); tg = '§' + (refs.length - 1); }
          parts.push('§' + (refs.length - 1 - (cb.pw[id] ? 1 : 0)) + ' → ' + tg);
        }
        L(s, pid, `⚔ ${p.name} attaque : ${parts.join(', ')}.`, refs, 'combat');
        startPrio(s);
        for (const id of ids) fire(s, 'attacks', { card: s.cards[id] });
        for (const id of ids) fire(s, 'allyAttacks', { card: s.cards[id] });
        fire(s, 'youAttack', { pid, ids });
        // Exaltation : une créature qui attaque seule gagne +1/+1 par instance
        if (ids.length === 1) {
          const ex = bfCards(s).filter((o) => o.ctrl === pid && info(s.db, o).rmods.some((m) => m.k === 'exalted')).length;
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
        if (ak.unblockable) { warn(s, pid, '§0 ne peut pas être bloqué(e).', [at.key]); return true; }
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
        }
        cb.pending = cb.pending.filter((q) => q !== pid);
        const mine = Object.keys(cb.blockers).filter((b) => s.cards[b].ctrl === pid);
        const refs = []; const parts = mine.map((b) => { refs.push(s.cards[b].key); const i = refs.length - 1; const ats = blockedBy(s, b).filter((x) => s.cards[x]).map((x) => { refs.push(s.cards[x].key); return '§' + (refs.length - 1); }); return `§${i} bloque ${ats.join(' et ')}`; });
        L(s, pid, mine.length ? `🛡 ${p.name} : ${parts.join(', ')}.` : `${p.name} ne bloque pas.`, refs, 'combat');
        if (!cb.pending.length) {
          cb.blocked = {};
          for (const b of Object.keys(cb.blockers)) for (const x of blockedBy(s, b)) cb.blocked[x] = true;
          startPrio(s);
          for (const b of Object.keys(cb.blockers)) { fire(s, 'blocks', { card: s.cards[b], other: s.cards[cb.blockers[b]] }); fire(s, 'allyBlocks', { card: s.cards[b], other: s.cards[cb.blockers[b]] }); }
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
      const p = s.players[pid]; p.lost = false; p.blessing = false; p.dungeon = null; p.dungeonsDone = 0; p.landsPlayed = 0; p.extraLands = 0; p.skipTurn = 0; p.pool = emptyPool(); p.drewEmpty = false;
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
    if (/\b(Instant|Sorcery)\b/.test(i.type)) {
      const body = i.text.split('\n').filter((l) => !/^(When|Whenever|At)\b/i.test(l) && !/^[^:"]{1,90}:/.test(l) && !Object.keys(parseKw(l)).length && !parseRuleMods(l).length).join('\n');
      out.manual.push(...dry(body));
    }
    const trigLines = new Set(i.trig.map((t) => t.text));
    for (const t of i.trig) out.manual.push(...dry(t.eff).map((x) => '[déclencheur] ' + x));
    for (const a of i.acts) if (!a.mana) out.manual.push(...dry(a.effect).map((x) => '[capacité] ' + x));
    for (let l of lines2(i.text)) {
      if (!l.trim()) continue;
      const l2 = l.replace(/^[A-Z][\w' -]{2,30} — /, '');
      if (/^(When|Whenever|At)\b[^,]*,/.test(l2)) { if (!trigLines.has(l2)) out.trigUnknown.push(l2); continue; }
      if (/\b(Instant|Sorcery)\b/.test(i.type)) continue;
      if (/enter(?: the battlefield)? as a copy of|don't untap during their controllers' untap steps|^Aftermath$|^\/\/$|enters(?: the battlefield)? tapped|choose a (creature type|colou?r)|^Enchant\b|^Partner\b|^Companion\b|^Changeling\b|^Ascend\b|^Convoke\b|^Exalted\b|^Hideaway\b|^Station\b|enters(?: the battlefield)? with (?:X|a|an|one|two|three|\d+) \+1\/\+1 counters? on it/i.test(l)) continue;
      if (/^[^:"]{1,90}:/.test(l) || Object.keys(parseKw(l)).length || parseStatics(l).length || parseRuleMods(l).length || /^\(.*\)$/.test(l) || /^Equip\b/i.test(l)) continue;
      out.other.push(l);
    }
    return out;
  }

  MT.Rules = { coverage, _apply: applyEffects, _answerPick: answerPick, _info: info, _onEnter: onEnter, STEPS, STEP_FR, KW_FR, info, pt, kwOf, isCreature, canAttack, canBlockAny, canBlockAtt, blockCap, action, after, begin, onMove, onDraw, castCheck, altPlays, specialCheck, activateCheck, ruleMods, matchF, matchSearch, manaUnits, canTapForMana, planPay, parseCost };
})();
