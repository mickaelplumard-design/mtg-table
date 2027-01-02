// État de la partie et règles de manipulation (exécuté chez l'hôte, qui fait autorité).
(function () {
  const MT = (window.MT = window.MT || {});
  const ZONES = ['library', 'hand', 'battlefield', 'graveyard', 'exile', 'command'];
  const ZFR = { library: 'sa bibliothèque', hand: 'sa main', battlefield: 'le champ de bataille', graveyard: 'son cimetière', exile: "l'exil", command: 'la zone de commandement' };
  const PUBLIC = { battlefield: 1, graveyard: 1, exile: 1, command: 1 };
  // Ordre du nuancier : les teintes franches d'abord, les tons neutres (taupe, sable, gris-vert) à la fin.
  // Les sièges ajoutés recevaient les premières cases : le 3e joueur héritait du taupe et le 4e du sable,
  // d'où des plateaux qui paraissaient « sans couleur ».
  const COLORS = ['#CE8B5C', '#2F6BFF', '#E5484D', '#00C8B4', '#B39DFF', '#D6C36B', '#5DB36B', '#FF69B4',
    '#7DD3FC', '#5f8fb0', '#8a5a8f', '#9E5D3B', '#9a9a5f', '#d0b0d8', '#8B7D6B', '#E8D5A9'];
  // Couleur attribuée d'office à un siège qui n'en choisit pas : uniquement des teintes franches.
  // Les tons neutres du nuancier (taupe, sable, gris-vert) restaient collés au 3e et au 4e joueur,
  // dont le plateau paraissait alors « de couleur neutre ».
  const AUTO_COLORS = ['#CE8B5C', '#2F6BFF', '#E5484D', '#00C8B4', '#B39DFF', '#D6C36B'];

  const rnd = (n) => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
  function shuffleArr(a) { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const emptyZones = () => ({ library: [], hand: [], battlefield: [], graveyard: [], exile: [], command: [] });

  function create() {
    return { v: 1, phase: 'lobby', mode: 'duel', strict: true, startLife: 40, lifeAuto: true, order: [], players: {}, cards: {}, db: {}, dbRev: 0, nextId: 1, turn: null, log: [], seq: 0, stack: [], prio: null, combat: null };
  }

  function log(s, pid, msg, refs, kind, extra) {
    s.seq++;
    // Main levée : UNE seule fois par action (la première ligne qu'elle produit), et jaune seulement là.
    // Sans ça, chaque ligne d'une action faite à la main portait la main — et une ligne qui en avait
    // déjà une s'en retrouvait deux.
    if (s._man && kind !== 'sys' && !s._manShown) {
      s._manShown = true;
      if (!/^✋/.test(msg)) msg = '✋ ' + msg;
      kind = 'man';
    }
    s.log.push(Object.assign({ i: s.seq, pid, msg, refs: refs || [], kind: kind || 'act', t: Date.now() }, extra || {}));
    if (s.log.length > 300) s.log.splice(0, s.log.length - 300);
  }
  const pn = (s, pid) => (s.players[pid] ? s.players[pid].name : '?');
  // Format voulu par l'hôte : « duel » (2 joueurs) ou « multi » (3-4). Les parties enregistrées avant
  // l'ajout du champ retombent sur l'ancien calcul (2 joueurs et moins de 30 PV = duel).
  const modeOf = (s) => s.mode || ((s.order && s.order.length > 2) || (s.startLife >= 30) ? 'multi' : 'duel');

  function addPlayer(s, pid, name, color) {
    const p = s.players[pid];
    if (p) { p.name = name || p.name; p.online = true; return true; }
    if (s.order.length >= 6) return false; // plafond de sécurité ; les limites Duel/Multi sont dans net.js
    s.order.push(pid);
    s.players[pid] = {
      id: pid, name: name || 'Joueur',
      color: (color && /^#[0-9a-f]{6}$/i.test(String(color))) ? String(color) : AUTO_COLORS[(s.order.length - 1) % AUTO_COLORS.length],
      life: s.startLife, poison: 0, cmdDmg: {}, deck: null, zones: emptyZones(),
      peek: [], searching: false, handRevealed: false, online: true, mulls: 0,
    };
    log(s, pid, `${name} rejoint la partie.`, [], 'sys');
    return true;
  }

  function locate(s, id) {
    for (const pid of s.order) {
      const z = s.players[pid].zones;
      for (const k of ZONES) { const i = z[k].indexOf(id); if (i >= 0) return { pid, zone: k, i }; }
    }
    return null;
  }

  function newCard(s, key, owner, extra) {
    const id = 'c' + s.nextId++;
    s.cards[id] = Object.assign({ id, key, owner, ctrl: owner, tapped: false, faceDown: false, back: false, counters: {}, x: 0, y: 0, token: false }, extra || {});
    return id;
  }

  // Mélange + nouveaux identifiants, pour que personne ne puisse suivre une carte.
  function shuffleLib(s, pid) {
    const p = s.players[pid];
    shuffleArr(p.zones.library);
    p.zones.library = p.zones.library.map((old) => {
      const c = s.cards[old]; delete s.cards[old];
      const id = 'c' + s.nextId++; c.id = id; s.cards[id] = c; return id;
    });
    p.peek = []; p.searching = false;
  }

  function draw(s, pid, n, noRep) { // noRep : pioche issue d'un remplacement (614.11 : il ne se remplace pas lui-même)
    // 121.2a : un remplacement portant sur la quantité précède les pioches une par une.
    if (n >= 2 && s.phase === 'game' && MT.Rules && MT.Rules.drawBatchRep) {
      const done = MT.Rules.drawBatchRep(s, pid, n);
      if (done !== null) return done;
    }
    const p = s.players[pid]; let k = 0, done = 0; // done : pioches réellement effectuées (une pioche remplacée n'en est pas une)
    let stop = false;
    let free = 0; // pioches de remplacement (Alhammarret's Archive) : pas remplacées à nouveau
    for (; k < n; k++) {
      if (MT.Rules && MT.Rules.cantDraw && MT.Rules.cantDraw(s, pid)) { stop = true; break; } // statique Forge CantDraw (DrawLimit : compté carte par carte)
      if (!noRep && free <= 0 && s.phase === 'game' && MT.Rules && MT.Rules.drawRep && MT.Rules.drawRep(s, pid)) continue; // pioche remplacée (Uba Mask, Underrealm Lich) : avant le test de bibliothèque vide
      if (!p.zones.library.length) { if (s.phase === 'game' && MT.Rules && MT.Rules.drawWin && MT.Rules.drawWin(s, pid)) stop = true; break; } // Laboratory Maniac
      if (free > 0) free--; else if (s.phase === 'game' && MT.Rules && MT.Rules.drawMore) { const more = MT.Rules.drawMore(s, pid); if (more) { n += more; free = more; } }
      { const cid = p.zones.library.shift(); p.zones.hand.push(cid); const cc = s.cards[cid]; if (cc) cc.drawnTurn = s.turn ? s.turn.n : 0; if (cid && p.peek && p.peek.includes(cid)) p.peek = p.peek.filter((x) => x !== cid); } done++;
      // « cards drawn this turn » (Sylvan Library) : marque la carte piochée
      if (s.phase === 'game' && MT.Rules && MT.Rules.onDraw) MT.Rules.onDraw(s, pid);
    }
    if (k < n && !stop && s.phase === 'game' && s.turn && s.turn.step !== 'mulligan') p.drewEmpty = true;
    return done;
  }

  const isLand = (s, c) => { const d = s.db[c.key]; return !!d && /\bLand\b/.test(d.type || ''); };
  // Tri d'une main : terrains d'abord (à gauche), puis par valeur de mana croissante, puis par nom
  function sortHandByCost(s, p) {
    const cmc = (id) => { const c = s.cards[id]; if (!c) return 0; return isLand(s, c) ? -1 : (Number((s.db[c.key] || {}).cmc) || 0); };
    const nm = (id) => String(((s.db[(s.cards[id] || {}).key] || {}).name) || '');
    p.zones.hand.sort((a, b) => (cmc(a) - cmc(b)) || nm(a).localeCompare(nm(b), 'fr'));
  }

  // Trouve une place libre sur le champ de bataille.
  function autoPlace(s, pid, c) {
    const bf = s.players[pid].zones.battlefield.map((id) => s.cards[id]).filter((o) => o && o !== c);
    const d0 = s.db[c.key] || {};
    // « caillou » = artefact non-créature qui engage pour du mana : une CRÉATURE qui produit du mana
    // (elfe, oiseau…) reste avec les créatures, c'est une créature avant tout.
    const rock = /\bArtifact\b/.test(String(d0.type || '')) && !/\bCreature\b/.test(String(d0.type || '')) && /\{T\}[^\n]{0,60}?\bAdd\b/i.test(String(d0.text || ''));
    const land = isLand(s, c) || rock;
    const cre = c.faceDown || /\bCreature\b/.test(String(d0.type || ''));
    // Même rangées que « Réorganiser mon plateau » : créatures en haut, artefacts / enchantements / autres au milieu,
    // terrains et cailloux en bas. Les hauteurs mémorisées par l'arrangement évitent de poser la carte au milieu.
    const ch = s.players[pid].cardH || 0.3; const mid = Math.max(0.12, 0.5 - ch / 2);
    const ry = s.players[pid].rowY || {};
    // La carte doit tenir dans le plateau : rangée mémorisée ramenée si elle déborde en bas.
    const yFit = (y) => Math.max(0.02, Math.min(1 - ch - 0.02, y));
    const yLan = yFit(ry.lan != null ? ry.lan : 1 - ch - 0.02);
    const yCre = yFit(ry.cre != null ? ry.cre : 0.02);
    const yOth = yFit(ry.oth != null ? ry.oth : mid);
    // Le pas d'écartement suit la LARGEUR réelle d'une carte : sur téléphone une carte fait un dixième
    // de la largeur du plateau, et un pas fixe de 0,065 les superposait à moitié.
    const cw0 = Math.max(0.03, s.players[pid].cardW || 0.06);
    const stepX = Math.max(0.065, cw0 * 1.06);
    const rows = land ? [yLan, 0.66, 0.5] : cre ? [yCre, yOth, 0.5] : [yOth, yCre, 0.5];
    for (const y of rows) {
      // Placement depuis le centre vers l'extérieur : les cartes restent groupées au milieu du plateau
      const xs = [];
      for (let d = 0; d < 0.47; d += stepX) { xs.push(0.5 - d); if (d) xs.push(0.5 + d); }
      for (const x of xs) {
        const xx = Math.max(0.02, Math.min(1 - cw0 - 0.02, Math.min(0.9, x)));
        if (!bf.some((o) => Math.abs(o.x - xx) < cw0 * 0.95 && Math.abs(o.y - y) < Math.max(0.05, ch * 0.6))) { c.x = xx; c.y = y; return; }
      }
    }
    c.x = 0.02 + Math.random() * 0.8; c.y = 0.1 + Math.random() * 0.5;
  }

  function cardName(s, c) { const d = s.db[c.key]; if (!d) return '?'; let n = d.nameFr || d.name; if (n === d.name && /^tok:gen:/.test(c.key || '') && MT.Rules && MT.Rules.tokNameFr) { const f = MT.Rules.tokNameFr(c.key); if (f) n = f; } return n; }

  // Position d'un équipement / aura attaché : cascade dans le coin HAUT-DROITE de l'hôte.
  // La place manquait au-dessus quand l'hôte est dans la rangée du haut : tous les équipements
  // retombaient sur y = 0,01 et se superposaient (on n'en voyait plus qu'un). Le débordement
  // vertical est alors reporté à l'horizontale, pour que chacun garde une tranche visible.
  function attSpot(h, k, step, maxDx, attDx) {
    const need = step * k;
    const room = Math.max(0, (h.y || 0) - 0.005);
    const dy = Math.min(need, room);
    const spill = need - dy;
    const want = attDx * k + spill * 0.6;
    const dx = Math.min(Math.max(0.02, maxDx), want);
    // Décalage resté « dans la largeur » faute de place : on le reporte un peu vers le bas pour que
    // le 3e, le 4e… équipement ne retombe pas exactement sur le précédent.
    const extra = Math.max(0, want - dx);
    return { x: Math.max(0.005, Math.min(0.94, (h.x || 0) + dx)), y: Math.max(0.005, (h.y || 0) - dy + Math.min(0.08, extra * 0.35)) };
  }

  // Équipements / auras attachés : disposés en cascade à côté de leur hôte.
  // Sans ça, deux équipements sur la même créature atterrissent au même endroit et on n'en voit qu'un.
  function fanAttached(s, host) {
    if (!host || !s || !s.cards) return 0;
    // Même géométrie que le tri du plateau (arrange) : le 1er équipement est déjà décalé d'un cran,
    // sinon il se pose exactement sur son hôte et le suivant semble « empilé » sur lui.
    const STEP = 0.045, cw = (s.players && s.players[host.ctrl] && s.players[host.ctrl].cardW) || 0.07;
    const list = [];
    for (const id of Object.keys(s.cards)) {
      const o = s.cards[id];
      if (!o || o === host || o.attachedTo !== host.id) continue;
      const l = locate(s, id); if (!l || l.zone !== 'battlefield') continue;
      list.push(o);
    }
    if (!list.length) return 0;
    list.sort((a, b) => (a.id > b.id ? 1 : a.id < b.id ? -1 : 0)); // ordre stable : pas de saut d'un rendu à l'autre
    // Bord droit libre : un équipement ne doit pas empiéter sur la carte voisine de droite
    const rightX = Object.keys(s.cards).map((id) => s.cards[id])
      .filter((o) => { if (!o || o.id === host.id || o.attachedTo === host.id || o.ctrl !== host.ctrl) return false;
        const l = locate(s, o.id); return !!l && l.zone === 'battlefield' && o.x > (host.x || 0) + 0.001; })
      .map((o) => o.x).sort((a, b) => a - b)[0];
    const maxDx = rightX != null ? Math.max(0, rightX - (host.x || 0) - cw - 0.004) : 0.06;
    let k = 0;
    for (const o of list) {
      k++;
      // empilés dans le coin HAUT DROITE de l'hôte : l'hôte reste au premier plan, le 2e
      // équipement au 2e plan, le 3e au 3e plan (attZ sert de z-index au rendu)
      const sp0 = attSpot(host, k, STEP, maxDx, 0.014);
      o.x = sp0.x; o.y = sp0.y;
      o.attZ = k; host.hasAtt = true;
    }
    return k;
  }

  function moveCard(s, actor, id, to, quiet) {
    const c = s.cards[id]; const from = locate(s, id);
    if (!c || !from || !ZONES.includes(to.zone)) return;
    const dest = to.zone === 'battlefield' ? (to.pid && s.players[to.pid] ? to.pid : actor) : c.owner;
    const clamp = (v) => Math.max(0, Math.min(0.94, v));
    if (from.zone === 'battlefield' && to.zone === 'battlefield' && from.pid === dest) {
      if (to.x != null) {
        const nx2 = clamp(to.x), ny2 = clamp(to.y);
        const dx = nx2 - (c.x || 0), dy = ny2 - (c.y || 0);
        c.x = nx2; c.y = ny2;
        // un équipement / une aura attaché(e) suit son hôte
        for (const o of Object.values(s.cards)) {
          if (!o || o.attachedTo !== c.id) continue;
          const l2 = locate(s, o.id); if (!l2 || l2.zone !== 'battlefield') continue;
          o.x = clamp((o.x == null ? nx2 : o.x) + dx); o.y = clamp((o.y == null ? ny2 : o.y) + dy);
        }
      }
      const arr = s.players[dest].zones.battlefield; arr.splice(from.i, 1); arr.push(id);
      return;
    }
    if (from.zone === to.zone && from.pid === dest && to.zone !== 'library') return;
    if (from.zone === 'battlefield' && to.zone !== 'battlefield' && s.phase === 'game' && MT.Rules) {
      c.lastBfType = MT.Rules.info(s.db, c).type;
    }
    const death = s.phase === 'game' && from.zone === 'battlefield' && to.zone === 'graveyard' && MT.Rules
      ? MT.Rules.attachmentDeathContext(s, id) : null;
    // Une copie n'existe que sur le champ de bataille : en sortant, la carte reprend son identité (706.9c)
    if (from.zone === 'battlefield' && to.zone !== 'battlefield' && c.copyOf) { delete c.copyOf; delete c.cloneEot; delete c.copyKeepTxt; delete c.copyTypes; delete c.copyName; delete c.copyTy; delete c.cloneDur; delete c.nonLeg; } // 706.9c : la copie n'existe que sur le champ (et l'aptitude gardée avec)
    if (from.zone === 'battlefield' && to.zone !== 'battlefield' && (c.etbTypes || c.colAdd)) { delete c.etbTypes; delete c.colAdd; } // types/couleurs gagnés à l'arrivée (Master Biomancer, Liliana)
    // (le déclencheur accordé « jusqu'à la fin du tour », c.fgTrigEot, est retiré par finishCleanup — le supprimer ici
    //  effacerait la capacité « quand elle meurt » AVANT que l'événement de mort ne soit traité)
    // « Permanent cards in graveyards can't enter the battlefield » (Soulless Jailer)
    if (to.zone === 'battlefield' && (from.zone === 'graveyard' || from.zone === 'library') && s.phase === 'game' && MT.Rules && MT.Rules.cantGyEnter && MT.Rules.cantGyEnter(s, c, from.zone)) {
      log(s, actor, `§0 reste au cimetière (elle ne peut pas entrer sur le champ de bataille).`, [c.key], 'warn'); return;
    }
    if (to.zone === 'battlefield' && from.zone !== 'battlefield' && s.phase === 'game' && MT.Rules && MT.Rules.etbExileUnpaid(s, c, false, to.faceDown)) {
      log(s, actor, `§0 est exilée au lieu d’arriver sur le champ de bataille (elle n’a pas été lancée).`, [c.key]);
      return moveCard(s, actor, id, { zone: 'exile' }, true);
    }
    // « If a nontoken creature would enter and it wasn't cast, exile it instead » (Containment Priest)
    if (to.zone === 'battlefield' && from.zone !== 'battlefield' && s.phase === 'game' && MT.Rules && MT.Rules.etbExile && MT.Rules.etbExile(s, c)) {
      log(s, actor, `§0 est exilée au lieu d'entrer sur le champ de bataille.`, [c.key], 'warn'); return moveCard(s, actor, id, { zone: 'exile' }, true);
    }
    // Exhumée : « exile it if it would leave the battlefield »
    if (from.zone === 'battlefield' && c.unearthed && to.zone !== 'exile') { c.unearthed = false; log(s, actor, `§0 (exhumée) est exilée au lieu de quitter le champ de bataille autrement.`, [c.key]); return moveCard(s, actor, id, { zone: 'exile' }, true); }
    // « If it would leave the battlefield, exile it instead of putting it anywhere else » (Whip of Erebos)
    if (from.zone === 'battlefield' && c.leaveExile && to.zone !== 'exile') { c.leaveExile = false; log(s, actor, `§0 est exilée au lieu de quitter le champ de bataille autrement.`, [c.key]); return moveCard(s, actor, id, { zone: 'exile' }, true); }
    // « If a creature with a finality counter on it would die, exile it instead » (122.3 ; Osteomancer Adept)
    if (from.zone === 'battlefield' && to.zone === 'graveyard' && s.phase === 'game' && (((c.counters || {}).finality) || 0) > 0 && MT.Rules && MT.Rules.isCreature && MT.Rules.isCreature(s.db, c)) {
      log(s, actor, `§0 est exilée au lieu d'aller au cimetière (marqueur « finitude »).`, [c.key], 'warn');
      return moveCard(s, actor, id, { zone: 'exile' }, true);
    }
    // Folie (702.35) : une carte défaussée avec folie part en exil au lieu du cimetière.
    if (from.zone === 'hand' && to.zone === 'graveyard' && s.phase === 'game' && !c.token && MT.Rules && MT.Rules.madnessInfo) {
      const md = MT.Rules.madnessInfo(s, c);
      if (md) { moveCard(s, actor, id, { zone: 'exile' }, quiet); MT.Rules.madnessAsk(s, actor, c, md); return; }
    }
    if (to.zone === 'graveyard' && s.phase === 'game' && !c.token && MT.Rules && MT.Rules.gyRepl) { // « exilez-la à la place » (Forge R: Moved)
      const r = MT.Rules.gyRepl(s, c, from.zone);
      if (r && r.ask) return; // remplacement FACULTATIF : question posée, le déplacement attend la réponse (Pulmonic Sliver)
      if (r && r.opt && MT.Rules.gyReplOpt) { MT.Rules.gyReplOpt(s, actor, c, r); } // facultatif (Library of Leng) : question posée, le cimetière reste le déplacement normal
      else if (r) {
        log(s, actor, r.zone === 'library' ? `§0 est mélangée dans la bibliothèque de son propriétaire au lieu d'aller au cimetière (§1).` : r.zone === 'hand' ? `§0 retourne dans la main de son propriétaire au lieu d'aller au cimetière (§1).` : `§0 est exilée au lieu d'aller au cimetière (§1).`, [c.key, r.src.key]);
        moveCard(s, actor, id, { zone: r.zone }, true); if (r.shuffle) shuffleLib(s, c.owner);
        if (r.zone === 'exile' && r.src) c.exBy = r.exWith ? (r.src.selfId || r.src.id) : r.src.id; // exilée AU NOM de la source : « exiled with CARDNAME » (The Darkness Crystal) ; ExiledWithEffectSource$ True → la carte source de l'effet
        if (r.spendMem && r.src) { if (r.src.fgMem) r.src.fgMem = r.src.fgMem.filter((x) => x !== c.id); if (r.src.emblem && !(r.src.fgMem || []).length && !(r.src.fgMemP || []).length) s.fgEmb = (s.fgEmb || []).filter((x) => x !== r.src.id); } // remplacement « cette carte » : dépensé après usage (nouvel objet si la carte est relancée)
        if (r.ctr) c.counters = Object.assign({}, c.counters, { [r.ctr]: ((c.counters || {})[r.ctr] || 0) + 1 });
        if (r.zone === 'exile' && r.playMV) c.mayPlay = { pid: r.src.ctrl, until: null, n: 0, land: true, lifeMV: true, myTurn: true, srcId: r.src.id }; // Valgavoth
        MT.Rules.gyReplSub(s, r); return;
      }
    }
    const fireMove = () => { if (MT.Rules) MT.Rules.onMove(s, c, from.zone, to.zone, to.attachedTo, death); };
    if (from.zone === 'battlefield' && to.zone === 'exile' && s.phase === 'game' && MT.Rules && MT.Rules.cantExile && MT.Rules.cantExile(s, c)) { log(s, actor, `§0 ne peut pas être exilé(e).`, [c.key]); return; }
    if (from.zone === 'battlefield' && s.turn && s.players[c.ctrl]) s.players[c.ctrl].revoltT = s.turn.n; // Révolte
    c.zT = s.turn ? s.turn.n : 0; c.zFrom = from.zone; c.exBy = to.zone === 'exile' ? s.resSrc || null : null; // « entered this turn from … », « exiled with »
    if (from.zone === 'battlefield' && to.zone === 'graveyard' && s.turn) { if (!s.gyBf || s.gyBf.n !== s.turn.n) s.gyBf = { n: s.turn.n, k: 0 }; s.gyBf.k++; } // Gravestorm (jetons compris)
    // « for each creature that left the battlefield under your control this turn » (Kutzil's Flanker) :
    // trace des départs vers n'importe quelle zone ; les jetons étant supprimés de s.cards juste après,
    // on copie clé et contrôleur au moment du départ (c.ctrl reprend le propriétaire plus bas).
    if (from.zone === 'battlefield' && to.zone !== 'battlefield' && s.turn) {
      if (!s.leftBfT || s.leftBfT.n !== s.turn.n) s.leftBfT = { n: s.turn.n, list: [] };
      s.leftBfT.list.push({ key: c.key, ctrl: c.ctrl, token: !!c.token });
    }
    // « cards that left your graveyard this turn » (Bonecache Overseer, Essence Anchor…) : une carte
    // qui quitte un cimetière (vers n'importe quelle zone), avec son propriétaire figé au départ.
    if (from.zone === 'graveyard' && to.zone !== 'graveyard' && s.turn) {
      if (!s.leftGyT || s.leftGyT.n !== s.turn.n) s.leftGyT = { n: s.turn.n, list: [] };
      s.leftGyT.list.push({ key: c.key, owner: c.owner, token: !!c.token });
    }
    // « You descended this turn » (700.12) : une carte de PERMANENT mise dans le cimetière de son propriétaire
    if (to.zone === 'graveyard' && s.turn && !c.token && s.players[c.owner] && /\b(Artifact|Creature|Enchantment|Land|Planeswalker|Battle)\b/.test(String((s.db[c.key] || {}).type || ''))) s.players[c.owner].descT = s.turn.n;
    if (from.zone === 'battlefield' && to.zone === 'battlefield') c.sick = true;
    const wasPublic = PUBLIC[from.zone] && !(from.zone === 'battlefield' && c.faceDown);
    s.players[from.pid].zones[from.zone].splice(from.i, 1);
    if (c.meldK && from.zone === 'battlefield' && to.zone !== 'battlefield') { c.copyOf = null; c.meldK = false; } // 712.4c : chaque carte reprend sa face
    if (c.mutU && from.zone === 'battlefield' && to.zone !== 'battlefield') { for (const x of c.mutU) { const o = s.cards[x]; if (!o) continue; if (o.token) { delete s.cards[x]; continue; } o.ctrl = o.owner; s.players[o.owner].zones[to.zone].push(x); } c.mutU = null; c.mutK = null; } // mutation : toutes les cartes partent ensemble
    c.mayPlay = null; c.castMaySrc = null; c.madness = false; c.onAdventure = false; c.foretold = 0; c.foretoldCost = 0; c.plotted = 0; // permissions liées à la zone quittée
    if (c.foreignPermNotCre && to.zone !== 'battlefield') delete c.foreignPermNotCre;
    if (c.exileLook) delete c.exileLook;
    if (from.zone === 'battlefield' && to.zone !== 'battlefield') { c.castHand = false; c.castFrom = null; } // « wasn't cast from your hand / from a graveyard » ne survit pas à un changement de zone
    const p = s.players[from.pid];
    if (from.zone === 'library' && to.zone === 'graveyard' && s.phase === 'game' && MT.Rules && MT.Rules.onSurveilGy) MT.Rules.onSurveilGy(s, c, from.pid);
    // Regarder (regard / scry) : réordonner une carte DANS la bibliothèque ne la retire pas des cartes
    // regardées ; seule une mise sous la bibliothèque la sort du regard. Sinon ↑/↓ faisaient disparaître la carte.
    if (!(from.zone === 'library' && to.zone === 'library' && from.pid === dest && to.pos !== 'bottom')) p.peek = p.peek.filter((x) => x !== id);
    // Surveillance : quand la dernière carte regardée quitte le dessus de la bibliothèque (souvent
    // envoyée au cimetière), le surveil se termine tout seul — comme « Terminer » dans la fenêtre.
    if (from.zone === 'library' && p.peek.length === 0 && p.survIds && !p.searching && s.phase === 'game') {
      if (MT.Rules && MT.Rules.onSurveilEnd) MT.Rules.onSurveilEnd(s, from.pid); else p.survIds = null;
    }
    if (c.token && to.zone !== 'battlefield') {
      if (!quiet) log(s, actor, `${pn(s, actor)} retire le jeton §0.`, [c.key]);
      fireMove();
      delete s.cards[id];
      return;
    }
    if (to.zone !== 'battlefield') {
      c.lastCounters = c.counters || {}; c.gyFromBf = from.zone === 'battlefield' && to.zone === 'graveyard' && s.turn ? s.turn.n : 0;
      // Last known information : une valeur mémorisée sur le champ (StoreSVar) reste lisible par le déclencheur de départ (Soulgorger Orgg)
      c.fgLastSv = from.zone === 'battlefield' ? (c.fgSv ? Object.assign({}, c.fgSv) : null) : null;
      if (from.zone === 'battlefield' && to.zone === 'graveyard' && s.turn) c.gyCtrl = c.ctrl; // « a non-Skeleton creature died under your control this turn » (Cult Conscript) // Revivify : « mis au cimetière depuis le champ de bataille ce tour-ci »
      c.tapped = false; c.counters = {}; c.faceDown = false; c.back = false; c.ctrl = c.owner; if (to.zone !== 'stack') c.mdfcB = false; if (to.zone !== 'stack') c.half = null; c.level = 0; c.regen = 0; c.phased = false; c.phaseHold = null; c.phaseTap = false; c.goads = null; c.fgSv = null; if (from.zone === 'battlefield' && to.zone !== 'battlefield' && (c.chosenCards || []).length) c.lkiChosen = c.chosenCards; else if (from.zone !== 'battlefield') c.lkiChosen = null; c.chosenCards = null; c.monstrous = false; c.cloaked = false; c.detained = null; c.ringB = false; c.mustBlock = null; c.doors = null; c.suspected = false; c.solved = false; c.prepared = false; c.bkTxt = null; c.giftP = null; c.txtKey = null; c.txtBy = null; c.txtRep = null; c.ctrlTmp = null; c.echoDue = false; c.lmOn = false; c.pair = null; c.pairTxt = null; c.maxSpd = false; c.cipherOn = null; c.ctrlSeen = null; c.ctrSeen = null; c.leaveExile = false; c.exhDone = null; c.dealtDmg = false; if (to.zone !== 'graveyard') c.notCre = false;
      if (to.zone !== 'stack') c.proto = null; // 702.144 : le prototype ne survit pas à la sortie du champ
    } else {
      c.lkiChosen = null; c.ctrl = dest; if (from.zone !== 'battlefield') { c.notCre = false; c.fgLastSv = null; } c.faceDown = !!to.faceDown;
      // Room : la moitié lancée est la porte déverrouillée (sans lancer : les deux restent verrouillées)
      { const dd = s.db[c.key] || {}; if (from.zone !== 'battlefield' && /\bRoom\b/.test(dd.type || '') && (dd.faces || []).length > 1) {
          c.doors = [c.half === 0, c.half === 1]; if (c.half == null) c.doors = [false, false]; } }
      if (from.zone !== 'battlefield') { c.tapped = !!to.tapped; c.back = !!to.back; } // état d'arrivée, avant les remplacements et déclencheurs
      if (to.x != null) { c.x = clamp(to.x); c.y = clamp(to.y); } else autoPlace(s, dest, c);
    }
    if (to.zone === 'exile' && to.exileLook) { c.faceDown = true; c.exileLook = to.exileLook; }
    const arr = s.players[dest].zones[to.zone];
    if (to.zone === 'library') {
      if (to.pos === 'bottom') arr.push(id); else if (typeof to.pos === 'number') arr.splice(to.pos, 0, id); else arr.unshift(id);
    } else arr.push(id);
    if (to.zone === 'battlefield' && to.x == null) autoArrange(s, dest);
    if (quiet) { fireMove(); return; }
    const nowPublic = PUBLIC[to.zone] && !(to.zone === 'battlefield' && c.faceDown);
    const who = pn(s, actor);
    const where = to.zone === 'library' ? (to.pos === 'bottom' ? 'au-dessous de sa bibliothèque' : 'au-dessus de sa bibliothèque') : 'dans ' + ZFR[to.zone];
    if (wasPublic || nowPublic) {
      let verb = `met §0 ${where}`;
      if (to.zone === 'battlefield' && from.zone === 'hand') verb = 'joue §0';
      else if (to.zone === 'battlefield') verb = `met §0 sur le champ de bataille (depuis ${ZFR[from.zone]})`;
      else if (to.zone === 'graveyard') verb = 'met §0 au cimetière';
      else if (to.zone === 'exile') verb = 'exile §0';
      else if (to.zone === 'hand') verb = `renvoie §0 dans la main de ${pn(s, c.owner)}`;
      log(s, actor, `${who} ${verb}.`, [c.key]);
    } else if (from.zone === 'library' && to.zone === 'hand') {
      log(s, actor, `${who} prend une carte de sa bibliothèque.`);
    } else if (to.zone === 'battlefield') {
      log(s, actor, `${who} met une carte face cachée sur le champ de bataille.`);
    } else {
      log(s, actor, `${who} met une carte de ${ZFR[from.zone]} ${where}.`);
    }
    fireMove();
  }

  // Place une carte qui n'est dans aucune zone (ex. : sur la pile).
  function placeCard(s, id, pid, zone, pos) {
    const c = s.cards[id]; if (!c) return;
    const l = locate(s, id); let vmp = null, gyr = null, gyCtr = null, exBy = null; // vmp : Valgavoth, la carte exilée reste jouable
    if (zone === 'graveyard' && s.phase === 'game' && !c.token && MT.Rules && MT.Rules.gyRepl) { // sort résolu : « exilez-la à la place » (Rest in Peace)
      const r = MT.Rules.gyRepl(s, c, l ? l.zone : 'stack');
      if (r) { log(s, c.owner, r.zone === 'library' ? `§0 est mélangée dans la bibliothèque de son propriétaire au lieu d'aller au cimetière (§1).` : r.zone === 'hand' ? `§0 retourne dans la main de son propriétaire au lieu d'aller au cimetière (§1).` : `§0 est exilée au lieu d'aller au cimetière (§1).`, [c.key, r.src.key]); zone = r.zone; if (r.shuffle) pos = null; if (r.ctr) gyCtr = r.ctr; if (r.zone === 'exile' && r.src) exBy = r.exWith ? (r.src.selfId || r.src.id) : r.src.id; if (r.spendMem && r.src) { if (r.src.fgMem) r.src.fgMem = r.src.fgMem.filter((x) => x !== c.id); if (r.src.emblem && !(r.src.fgMem || []).length && !(r.src.fgMemP || []).length) s.fgEmb = (s.fgEmb || []).filter((x) => x !== r.src.id); } if (r.playMV && zone === 'exile') vmp = { pid: r.src.ctrl, until: null, n: 0, land: true, lifeMV: true, myTurn: true, srcId: r.src.id }; gyr = r; }
    }
    if (l) s.players[l.pid].zones[l.zone].splice(l.i, 1);
    c.mayPlay = vmp; c.castMaySrc = null; c.onAdventure = false; c.foretold = 0; c.foretoldCost = 0; c.plotted = 0;
    if (zone !== 'battlefield') {
      if (c.token) { delete s.cards[id]; return; }
      c.fgLastSv = l && l.zone === 'battlefield' ? (c.fgSv ? Object.assign({}, c.fgSv) : null) : null;
      c.tapped = false; c.counters = {}; c.faceDown = false; c.back = false; c.ctrl = c.owner; if (zone !== 'stack') c.mdfcB = false; if (zone !== 'stack') c.half = null; c.castMaySrc = null; c.level = 0; c.regen = 0; c.phased = false; c.phaseHold = null; c.phaseTap = false; c.goads = null; c.fgSv = null; c.chosenCards = null; c.lkiChosen = null; c.monstrous = false; c.cloaked = false; c.detained = null; c.ringB = false; c.mustBlock = null; c.doors = null; c.suspected = false; c.solved = false; c.prepared = false; c.bkTxt = null; c.giftP = null; c.txtKey = null; c.txtBy = null; c.txtRep = null; c.ctrlTmp = null; c.echoDue = false; c.lmOn = false; c.pair = null; c.pairTxt = null; c.maxSpd = false; c.cipherOn = null; c.ctrlSeen = null; c.ctrSeen = null; pid = c.owner;
      if (zone !== 'stack') c.proto = null; // 702.144 : le prototype ne survit pas à la sortie du champ / de la pile
      if (gyCtr) c.counters[gyCtr] = (c.counters[gyCtr] || 0) + 1; // « WithCountersType$ DREAM » sur le remplacement
    } else {
      c.ctrl = pid; c.tapped = false; c.notCre = false; c.castMaySrc = null; c.fgLastSv = null;
      if (pos) { c.x = pos.x; c.y = pos.y; } else autoPlace(s, pid, c);
    }
    s.players[pid].zones[zone].push(id);
    if (gyr) MT.Rules.gyReplSub(s, gyr); // suite du remplacement (Feather : déclencheur différé de retour en main)
    if (exBy) c.exBy = exBy; // carte exilée AU NOM de la source (remplacement Forge ExiledWithEffectSource$ True)
  }

  // Cartes à remettre sous la bibliothèque après n mulligans (option de l'hôte : 1er gratuit / tous / aucun).
  const mullCost = (s, n) => { const m = (s && s.mullFree) || 'first'; return m === 'all' ? 0 : m === 'none' ? n : Math.max(0, n - 1); };
  const playingPids = (s) => s.order.filter((pid) => s.players[pid].deck);
  // PV de départ : auto = 20 à 2 joueurs, 40 à 3 ou plus.
  // PV automatiques : 20 en Duel, 40 en Multi (le format choisi fait foi, pas le nombre de joueurs)
  const effLife = (s) => (s.lifeAuto !== false ? (modeOf(s) === 'duel' ? 20 : 40) : s.startLife);
  // Format Commander : 30 PV ou plus, ou decks avec commandant / de 90 cartes et plus.
  function cmdMode(s) {
    if (s.phase === 'game' ? s.startLife >= 30 : effLife(s) >= 30) return true;
    return playingPids(s).some((pid) => { const d = s.players[pid].deck; return d.cards.some((e) => e.cmd) || d.cards.reduce((t, e) => t + e.n, 0) >= 90; });
  }

  function startGame(s) {
    s.cards = {}; s.nextId = 1; s.log = [];
    s.startLife = effLife(s);
    for (const pid of s.order) {
      const p = s.players[pid];
      Object.assign(p, { zones: emptyZones(), life: s.startLife, poison: 0, pc: {}, cmdDmg: {}, cmdBy: {}, mulls: 0, peek: [], searching: false, handRevealed: false });
      if (!p.deck) continue;
      for (const e of p.deck.cards) {
        for (let i = 0; i < e.n; i++) {
          const id = newCard(s, e.key, pid);
          p.zones[e.cmd ? 'command' : 'library'].push(id); if (e.cmd) s.cards[id].isCmd = true; // blessures de commandant même s'il quitte la zone de commandement autrement qu'en étant lancé (ninjutsu)
        }
      }
      shuffleLib(s, pid);
      draw(s, pid, 7);
      // Main de départ : les terrains à gauche. Tri stable, fait une seule fois : les cartes
      // piochées ensuite s'ajoutent à la fin du tableau, donc à droite.
      sortHandByCost(s, p);
    }
    s.phase = 'game';
    const playing = playingPids(s);
    // À 2 joueurs et 20 PV, le premier joueur ne pioche pas ; en multijoueur (ou à 40 PV), il pioche.
    s.firstNoDraw = playing.length > 1 && modeOf(s) === 'duel'; // Duel : le premier ne pioche pas
    s.turn = { pid: playing[0] || s.order[0], n: 1, step: 'mulligan' };
    s.roll = playing.length > 1 ? { need: playing.slice(), vals: {}, round: 1, chooser: null, done: false } : { need: [], vals: {}, round: 1, chooser: null, done: true };
    if (MT.Rules) MT.Rules.begin(s);
    log(s, null, `La partie commence (${s.startLife} PV${s.firstNoDraw ? ', le premier joueur ne pioche pas' : ', le premier joueur pioche'}).${playing.length > 1 ? ' 🎲 Chacun lance le dé : le plus petit résultat choisit s’il commence.' : ''}`, [], 'sys');
  }

  // Range le champ de bataille d'un joueur : créatures en haut (devant), autres permanents au milieu, terrains en bas.
  // cw / ch : largeur et hauteur d'une carte en fraction du plateau (mesurées par l'interface).
  // Range uniquement la ligne de terrains : engagés à gauche, puis dégagés, centrée
  function sortLandRow(s, pid) {
    const p = s.players[pid]; if (!p) return;
    const ch = p.cardH || 0.3, cw = Math.max(0.02, Math.min(0.12, p.cardW || 0.06)); // largeur réelle (fraction de la largeur du plateau)
    const lands = p.zones.battlefield.map((id) => s.cards[id]).filter((c) => c && isLand(s, c));
    if (!lands.length) return;
    const tl = lands.filter((c) => c.tapped).sort((a, b) => cardName(s, a).localeCompare(cardName(s, b)));
    const ul = lands.filter((c) => !c.tapped).sort((a, b) => cardName(s, a).localeCompare(cardName(s, b)));
    const step = Math.min(cw * 1.05, lands.length > 1 ? (0.99 - cw) / (lands.length - 1) : 0); // jamais moins que la largeur d'une carte
    const total = (lands.length - 1) * step + cw;
    let x = Math.max(0.01, (1 - total) / 2);
    const vgap = ch * 0.12, vtot = ch * 3 + vgap * 2;
    const y0 = Math.max(0.01, Math.min(Math.max(0.01, 1 - ch), (1 - vtot) / 2));
    const ly = Math.max(0.01, Math.min(1 - ch, y0 + 2 * (ch + vgap)));
    for (const c of tl.concat(ul)) { c.x = Math.min(0.94, x); c.y = ly; x += step; }
  }
  function arrange(s, pid, cw, ch, opts) {
    cw = Math.max(0.02, Math.min(0.3, cw)); ch = Math.max(0.05, Math.min(0.6, ch));
    const p = s.players[pid]; p.cardH = ch; p.cardW = cw;
    const all = p.zones.battlefield.map((id) => s.cards[id]).filter(Boolean);
    const typeOf = (c) => (c.faceDown ? 'Creature' : ((s.db[c.key] || {}).type || ''));
    const attached = all.filter((c) => c.attachedTo && all.some((o) => o.id === c.attachedTo));
    const free = all.filter((c) => !attached.includes(c));
    const byName = (a, b) => cardName(s, a).localeCompare(cardName(s, b)) || (a.id > b.id ? 1 : -1);
    const cre = free.filter((c) => /\bCreature\b/.test(typeOf(c))).sort(byName);
    const lands = free.filter((c) => !cre.includes(c) && /\bLand\b/.test(typeOf(c))).sort(byName);
    let other = free.filter((c) => !cre.includes(c) && !lands.includes(c)).sort(byName);
    // Les artefacts qui produisent du mana (« cailloux », pierres de mana) se rangent AVEC les terrains,
    // un peu à l'écart à droite : ils s'engagent comme des terrains, pas comme des permanents divers.
    const rockTxt = (c) => String((s.db[c.key] || {}).text || '');
    const isRock = (c) => /\bArtifact\b/.test(typeOf(c)) && !/\bCreature\b/.test(typeOf(c)) && /\{T\}[^\n]{0,60}?\bAdd\b/i.test(rockTxt(c));
    const rocks = other.filter(isRock).sort(byName); other = other.filter((c) => !isRock(c));
    // Petit écran : deux rangées seulement (créatures + autres ensemble), pour garder des cartes lisibles
    if (opts && +opts.rows === 2) { cre.push(...other); other = []; }
    // Combien de rangées à poser ? Les cartes doivent tenir dans la hauteur du plateau AVEC leurs écarts :
    // sinon la rangée du bas était ramenée sur celle du dessus (artefacts et terrains superposés au téléphone).
    const rowsN = (cre.length ? 1 : 0) + (other.length ? 1 : 0) + ((lands.length || rocks.length) ? 1 : 0);
    if (rowsN > 1) {
      const chFit = 0.98 / (rowsN + 0.12 * (rowsN - 1)); // ch + 12 % d'écart entre chaque rangée
      if (ch > chFit) { ch = chFit; p.cardH = ch; }
    }
    const row = (list, y) => {
      if (!list.length) return;
      const w = list.some((c) => c.tapped) ? cw * 1.4 : cw; // une carte engagée prend plus de place
      const step = list.length > 1 ? Math.min(w * 1.08, (0.97 - w) / (list.length - 1)) : 0;
      const total = (list.length - 1) * step + w;           // largeur occupée par la rangée
      const start = Math.max(0.01, (1 - total) / 2);        // centrée horizontalement
      list.forEach((c, i) => { c.x = Math.min(0.94, start + i * step + (w - cw) / 2); c.y = Math.max(0, Math.min(0.94, y)); });
    };
    // Trois rangées serrées (créatures / autres / terrains), centrées verticalement :
    // l'écart vaut 12 % d'une carte, la hauteur totale des trois rangées est centrée dans le plateau.
    // Les équipements/auras se posent AU-DESSUS de leur hôte : la rangée réserve cette hauteur,
    // sinon la pile déborderait sur la rangée du dessus (artefacts, terrains).
    // Sur téléphone les cartes sont petites : les équipements/auras décalent plus franchement leur hôte
    // (sinon ils restent cachés derrière lui) et chaque cran horizontal est plus large.
    const hasCre = cre.length > 0, hasOth = other.length > 0, hasLan = lands.length > 0 || rocks.length > 0;
    const TOUCH = !!(opts && opts.touch);
    const STEP = TOUCH ? Math.max(0.075, ch * 0.18) : 0.045;
    const ATT_DX = TOUCH ? 0.022 : 0.014;
    const attN = (list) => (list.length ? Math.max(...list.map((c) => attached.filter((a) => a.attachedTo === c.id).length)) : 0);
    const exCre = attN(cre) * STEP, exOth = attN(other) * STEP;
    const vgap = ch * 0.12;
    // Hauteur réellement occupée : une rangée vide ne réserve pas de place (sinon les cartes restaient
    // tassées en haut d'un plateau presque vide)
    const vtot = (hasCre ? exCre + ch : 0) + (hasOth ? (hasCre ? vgap : 0) + exOth + ch : 0) + (hasLan ? ((hasCre || hasOth) ? vgap : 0) + ch : 0);
    const yA = Math.max(0.01, Math.min(Math.max(0.01, 1 - vtot), (1 - vtot) / 2));
    const y0 = yA + exCre;
    row(cre, y0);
    const y1 = y0 + ch + vgap + exOth;
    row(other, y1);
    // Terrains : les engagés empilés à gauche (légèrement décalés pour tous les voir), les dégagés alignés à côté.
    // La rangée des terrains suit la DERNIÈRE rangée réellement posée : avec deux rangées (téléphone),
    // les artefacts sont dans la rangée des créatures, donc la rangée « autres » est vide — compter son
    // espace plaçait les terrains une rangée trop bas, et le bornage les faisait remonter SUR les artefacts.
    const ly = Math.max(0.01, Math.min(1 - ch, (hasOth ? y1 : y0) + ch + vgap));
    const tl = lands.filter((c) => c.tapped), ul = lands.filter((c) => !c.tapped); // engagés d'abord (à gauche), puis dégagés
    const tw = cw * 1.4, side = (tw - cw) / 2; // largeur visuelle d'une carte engagée
    // Rangée de terrains centrée : engagés empilés à gauche, dégagés à côté
    const st = tl.length > 1 ? Math.min(cw * 0.32, 0.3 / (tl.length - 1)) : 0;
    const tappedW = tl.length ? (tl.length - 1) * st + tw : 0;
    const ustep = ul.length > 1 ? Math.min(cw * 1.08, (0.97 - cw) / (ul.length - 1)) : 0;
    const untappedW = ul.length ? (ul.length - 1) * ustep + cw : 0;
    const gapW = tl.length && ul.length ? 0.015 : 0;
    // Cailloux : posés à droite des terrains, avec un écart net (pas collés), l'ensemble restant centré
    const rstep = rocks.length > 1 ? Math.min(cw * 1.08, (0.97 - cw) / (rocks.length - 1)) : 0;
    const rocksW = rocks.length ? (rocks.length - 1) * rstep + cw : 0;
    const rockGap = rocks.length && (tl.length || ul.length) ? Math.max(0.02, cw * 0.45) : 0;
    const totalW = tappedW + gapW + untappedW;
    const totalAll = totalW + rockGap + rocksW;
    let nx = Math.max(0.01, (1 - totalAll) / 2); // rangée du bas centrée : engagés, dégagés, puis cailloux
    if (tl.length) { tl.forEach((c, i) => { c.x = Math.min(0.94, nx + side + i * st); c.y = ly; }); nx += tappedW + gapW; }
    if (ul.length) { ul.forEach((c, i) => { c.x = Math.min(0.94, nx + i * ustep); c.y = ly; }); nx += untappedW; }
    if (rocks.length) { const rx = nx + rockGap; rocks.forEach((c, i) => { c.x = Math.min(0.94, rx + i * rstep); c.y = ly; }); }
    // Rangées mémorisées : « poser » une carte depuis la main la met dans la rangée de son type
    p.rowY = { cre: hasCre ? y0 : null, oth: hasOth ? y1 : null, lan: hasLan ? ly : null };
    const attI = {};
    for (const c of attached) {
      const h = s.cards[c.attachedTo]; if (!h) continue;
      const k = (attI[h.id] = (attI[h.id] || 0) + 1); // 1, 2, 3… : chaque équipement recule d'un cran
      // On borne le décalage horizontal à l'espace libre jusqu'à la carte voisine de droite :
      // un équipement ne doit jamais empiéter sur la créature suivante.
      const rightX = free.map((o) => o.x).filter((x) => x > h.x + 0.001).sort((a, b) => a - b)[0];
      const maxDx = rightX != null ? Math.max(0, rightX - h.x - cw - 0.004) : 0.06;
      const sp1 = attSpot(h, k, STEP, maxDx, ATT_DX);
      c.x = sp1.x; c.y = sp1.y;
      c.attZ = k; h.hasAtt = true;
    }
    if (!(opts && opts.silent)) log(s, pid, `${pn(s, pid)} range son champ de bataille.`, [], 'sys');
  }

  // Une carte qui arrive sur le champ de bataille se range COMME SI on avait trié le plateau (même
  // ordre, mêmes rangées) : elle ne se pose plus « à côté » du tri, et deux cartes ne se superposent pas.
  // Seulement si le plateau a déjà été trié une fois (rowY) et si la carte n'a pas été posée à la main.
  function autoArrange(s, pid) {
    const p = s.players[pid];
    if (!p || !p.rowY || !p.zones || !p.zones.battlefield.length) return;
    arrange(s, pid, p.cardW || 0.07, p.cardH || 0.3, Object.assign({ silent: true }, p.arrangeOpts || {}));
  }

  function dieRoll(s, pid) {
    const r = s.roll; if (!r || r.done || r.chooser || !r.need.includes(pid) || r.vals[pid] != null) return;
    const v = 1 + rnd(20); r.vals[pid] = v;
    log(s, pid, `🎲 ${pn(s, pid)} lance le dé : ${v}.`, [], 'sys');
    if (!r.need.every((q) => r.vals[q] != null)) return;
    const min = Math.min(...r.need.map((q) => r.vals[q]));
    const tied = r.need.filter((q) => r.vals[q] === min);
    if (tied.length > 1) {
      r.need = tied; r.round++; for (const q of tied) delete r.vals[q];
      log(s, null, `🎲 Égalité à ${min} entre ${tied.map((q) => pn(s, q)).join(' et ')} : relancez !`, [], 'sys');
      return;
    }
    r.chooser = tied[0];
    log(s, null, `🎲 ${pn(s, r.chooser)} a le plus petit résultat (${min}) et choisit s’il commence.`, [], 'sys');
  }
  function nextPlaying(s, pid) {
    const pl = playingPids(s); return pl[(pl.indexOf(pid) + 1) % pl.length];
  }
  function chooseFirst(s, pid, go) {
    const r = s.roll; if (!r || r.done || r.chooser !== pid) return;
    const first = go ? pid : nextPlaying(s, pid);
    r.done = true; s.turn.pid = first;
    log(s, null, `${pn(s, pid)} ${go ? 'choisit de commencer' : 'laisse commencer ' + pn(s, first)}. ${pn(s, first)} joue en premier. Chacun garde sa main ou fait un mulligan (${s.mullFree === 'all' ? 'tous gratuits' : s.mullFree === 'none' ? 'aucun gratuit' : 'le premier est gratuit'}).`, [], 'sys');
  }

  const canTouch = (c, pid) => c && (c.ctrl === pid || c.owner === pid);

  // Problèmes de decks avant le lancement (format Commander si 30 PV ou plus).
  function deckProblems(s) {
    const out = []; const cmd = cmdMode(s);
    for (const pid of s.order) {
      const p = s.players[pid]; if (!p.deck) continue;
      const n = p.deck.cards.reduce((t, e) => t + e.n, 0);
      const nc = p.deck.cards.filter((e) => e.cmd).reduce((t, e) => t + e.n, 0);
      if (cmd && !nc) out.push({ block: true, pid, msg: `Le deck de ${p.name} (« ${p.deck.name} ») n’a pas de commandant : choisis-le avec 👑 dans la bibliothèque de decks.` });
      else if (cmd && nc > 2) out.push({ block: true, pid, msg: `Le deck de ${p.name} a ${nc} commandants (2 maximum).` });
      else if (cmd && n !== 100) out.push({ block: false, pid, msg: `Le deck de ${p.name} a ${n} cartes au lieu de 100.` });
      else if (!cmd && n < 60) out.push({ block: false, pid, msg: `Le deck de ${p.name} n’a que ${n} cartes (60 minimum).` });
    }
    return out;
  }

  // Applique une action d'un joueur. hostPid : joueur qui héberge (droits d'admin).
  function apply(s, pid, a, hostPid) {
    if (s.mind && s.mind.active && a) { // 722.3 : le joueur contrôlé ne prend plus de décision ; son contrôleur agit pour lui
      if (a.as && pid === s.mind.by && a.as === s.mind.q) pid = a.as;
      else if (pid === s.mind.q && !['chat', 'toLobby', 'undoAnswer', 'concede'].includes(a.type)) { s.lastWarn = { pid, msg: `${pn(s, s.mind.by)} prend tes décisions en ce moment.`, t: Date.now() }; return; }
    }
    // Deux joueurs sur un écran : l'hôte agit pour le siège local, comme si c'était lui
    if (a && a.as && a.as !== pid && pid === hostPid && s.players[a.as] && (s.players[a.as].local || a.as === hostPid) && !(s.mind && s.mind.active)) pid = a.as;
    const p = s.players[pid];
    if (!p || !a || !a.type) return;
    if (!s.stack) s.stack = [];
    // Pendant les mulligans, on ne peut que garder / refaire sa main (et mettre des cartes au-dessous).
    if (s.phase === 'game' && s.turn && s.turn.step === 'mulligan') {
      const okMove = a.type === 'move' && a.to && a.to.zone === 'library' && locate(s, a.id) && locate(s, a.id).zone === 'hand' && locate(s, a.id).pid === pid;
      if (!['keep', 'mulligan', 'handOrder', 'chat', 'roll', 'coin', 'start', 'toLobby', 'reprendre', 'pmode', 'autoOpp', 'setArt', 'setArts', 'setLife', 'dieRoll', 'chooseFirst'].includes(a.type) && !okMove) {
        s.lastWarn = { pid, msg: 'Attends la fin des mulligans : garde ta main ou fais un mulligan d’abord.', t: Date.now() };
        return;
      }
      if (s.roll && !s.roll.done && (a.type === 'keep' || a.type === 'mulligan' || a.type === 'move')) {
        s.lastWarn = { pid, msg: 'Lance d’abord le dé pour savoir qui commence.', t: Date.now() };
        return;
      }
    }
    // Mode strict : les manipulations libres ne passent que par « ✋ Correction manuelle » (et sont signalées à tous).
    if (s.phase === 'game' && s.strict !== false && !a.manual && !strictOk(s, pid, a)) {
      s.lastWarn = { pid, msg: 'Action refusée par les règles. Si une carte le permet : clic droit → « ✋ Correction manuelle ».', t: Date.now() };
      return;
    }
    if (a.type === 'undo') { requestUndo(s, pid); return; }
    if (a.type === 'undoTurn') { requestUndoTurn(s, pid); return; }
    if (a.type === 'undoAnswer') { answerUndo(s, pid, !!a.yes); return; }
    // Une réponse à un choix / une recherche en cours (ou un Regard) fait partie de la résolution de la
    // carte ou de la capacité qui l'a ouverte : elle ne crée pas sa propre étape d'annulation. « Annuler »
    // remonte donc jusqu'à AVANT la carte complète (lancer + résolution + choix), pas seulement au dernier clic.
    const pendAct = !!(s.players[pid] && ((s.players[pid].search) || ((s.players[pid].peek || []).length)))
      || !!(s.choices && s.choices.some((c) => c && c.pid === pid));
    const histOn = s.phase === 'game' && s.turn && s.turn.step !== 'mulligan' && !NOHIST.includes(a.type) && !pendAct;
    const snap = histOn ? snapshot(s) : null; const seq0 = s.seq;
    const t0 = s.turn ? { pid: s.turn.pid, n: s.turn.n } : null;   // tour AVANT l'action (entrée d'historique)
    s._man = !!(a.manual && s.phase === 'game'); s._manShown = false;
    try {
      if (s.phase === 'game' && MT.Rules && MT.Rules.action(s, pid, a, hostPid)) MT.Rules.after(s);
      else { applyBasic(s, pid, a, hostPid); if (s.phase === 'game' && MT.Rules) MT.Rules.after(s); }
    } finally { s._man = false; }
    if (histOn && s.seq !== seq0) {
      const first = s.log.find((l) => l.i > seq0 && l.pid === pid) || s.log.find((l) => l.i > seq0);
      const desc = first ? first.msg.replace(/§(\d+)/g, (_, n) => { const k = first.refs[+n]; return s.db[k] ? (s.db[k].nameFr || s.db[k].name) : 'une carte'; }) : a.type;
      const h = hist(s); h.push({ id: ++histId, pid, snap, desc, tour: t0 }); if (h.length > 40) h.shift();
      // Point de départ du tour conservé dans l'état (donc sauvegardé) : l'historique en mémoire
      // est perdu si le serveur redémarre, mais « Annuler le tour » doit rester possible.
      if (t0 && (!s.turnBase || s.turnBase.pid !== t0.pid || s.turnBase.n !== t0.n)) s.turnBase = { pid: t0.pid, n: t0.n, snap };
      if (s.undoReq) { s.undoReq = null; }
    }
  }

  // ---------- Mode strict ----------
  const FREE = ['keep', 'handOrder', 'pass', 'pmode', 'autoOpp', 'skipTurn', 'cast', 'special', 'choose', 'tapMana', 'untapMana', 'setTargets', 'unstack', 'activate', 'attack', 'confirmAttack', 'block', 'confirmBlock',
    'searchPick', 'searchPicks', 'endLook', 'chat', 'roll', 'coin', 'dieRoll', 'chooseFirst', 'arrange', 'sortHand', 'tokenArt', 'revealHand', 'reveal', 'setArt', 'setArts', 'undo', 'undoTurn', 'undoAnswer', 'restartAsk', 'restartAnswer', 'forceEnd', 'concede', 'start', 'toLobby', 'reprendre', 'setDeck', 'setLife', 'setMull', 'setStrict'];
  function strictOk(s, pid, a) {
    if (FREE.includes(a.type)) return true;
    if (a.type === 'mulligan') return !!(s.turn && s.turn.step === 'mulligan');
    if (a.type === 'move') {
      const l = locate(s, a.id); if (!l || !a.to) return false;
      const p = s.players[pid];
      if (l.zone === 'battlefield' && a.to.zone === 'battlefield' && (!a.to.pid || a.to.pid === l.pid)) return true; // simple déplacement sur la table
      if (l.zone === 'library' && l.pid === pid && (p.peek.includes(a.id) || (p.searching && !p.search))) return true; // regard / recherche
      if (s.turn && s.turn.step === 'mulligan' && l.zone === 'hand' && a.to.zone === 'library') return true;
      return false;
    }
    return false;
  }

  // ---------- Annuler ----------
  const PCTR_FR = { xp: 'Marqueurs expérience', energy: 'Énergie', rad: 'Marqueurs rad', ticket: 'Tickets' };
  const NOHIST = ['chat', 'handOrder', 'pmode', 'autoOpp', 'undo', 'undoTurn', 'undoAnswer', 'restartAsk', 'restartAnswer', 'toLobby', 'setArt', 'setArts', 'roll', 'coin', 'dieRoll', 'chooseFirst', 'arrange', 'tokenArt', 'keep', 'mulligan', 'start', 'toLobby', 'setDeck', 'setLife', 'setMull', 'setStrict'];
  const HIST = new WeakMap(); let histId = 0;
  const hist = (s) => { let h = HIST.get(s); if (!h) { h = []; HIST.set(s, h); } return h; };
  function snapshot(s) { const o = {}; for (const k in s) if (k !== 'db' && k !== 'log' && k !== 'seq' && k !== '_man' && k !== 'undoReq' && k !== 'restartReq' && k !== 'turnBase') o[k] = s[k]; return JSON.stringify(o); }
  // Entrées d'historique faites pendant le tour en cours (tour AVANT l'action = tour courant) :
  // renvoie { idx, n } où idx est la première entrée du tour (son instantané = état juste après
  // le dégagement / la pioche automatiques, avant toute action du joueur), ou null si aucune.
  function tourHist(s) {
    const h = hist(s); const t = s.turn; if (!t) return null;
    let i = h.length - 1; let first = -1;
    while (i >= 0 && h[i].tour && h[i].tour.pid === t.pid && h[i].tour.n === t.n) { first = i; i--; }
    return first >= 0 ? { idx: first, n: h.length - first } : null;
  }
  function needUndo(s, pid) { return s.order.filter((q) => q !== pid && s.players[q].deck && !s.players[q].lost && s.players[q].online); }
  function requestUndo(s, pid) {
    const h = hist(s); const last = h[h.length - 1];
    if (!last) { s.lastWarn = { pid, msg: 'Rien à annuler.', t: Date.now() }; return; }
    if (last.pid !== pid) { s.lastWarn = { pid, msg: `La dernière action est celle de ${pn(s, last.pid)} (« ${last.desc} ») : seul ce joueur peut l’annuler.`, t: Date.now() }; return; }
    const need = needUndo(s, pid);
    if (!need.length) { doUndo(s, last); return; }
    s.undoReq = { by: pid, id: last.id, desc: last.desc, need, ok: [] };
    log(s, pid, `↶ ${pn(s, pid)} demande d’annuler : « ${last.desc} »`, [], 'sys');
  }
  // Rejouer le tour depuis le début : on remonte toutes les actions faites pendant le tour en cours
  // (l'état restauré est celui d'après le dégagement et la pioche automatiques).
  function requestUndoTurn(s, pid) {
    const h = hist(s); const tr = tourHist(s); const t = s.turn;
    const tb = (t && s.turnBase && s.turnBase.pid === t.pid && s.turnBase.n === t.n) ? s.turnBase : null;
    if (!tr && !tb) { s.lastWarn = { pid, msg: 'Rien à annuler sur ce tour.', t: Date.now() }; return; }
    const need = needUndo(s, pid);
    const n = tr ? tr.n : 0;
    const lib = n ? `${n} action${n > 1 ? 's' : ''} du tour` : 'toutes les actions du tour';
    const msg = n ? `↶ Tour annulé jusqu’au début : ${n} action${n > 1 ? 's' : ''} du tour annulée${n > 1 ? 's' : ''}` : '↶ Tour annulé jusqu’au début : toutes les actions du tour';
    if (!need.length) {
      if (tb) applyTurnBaseUndo(s, pid, t.pid, t.n, msg);
      else applyUndo(s, tr.idx, msg, pid);
      return;
    }
    s.undoReq = { by: pid, id: tb ? 'tb' : h[tr.idx].id, desc: `tout le tour (${lib})`, need, ok: [], cnt: n, base: !!tb, tp: t.pid, tn: t.n };
    log(s, pid, `↶ ${pn(s, pid)} demande à rejouer son tour depuis le début (${lib})`, [], 'sys');
  }
  function answerUndo(s, pid, yes) {
    const r = s.undoReq; if (!r || !r.need.includes(pid) || r.ok.includes(pid)) return;
    const h = hist(s); let idx = -1;
    if (r.base) {
      const tb = s.turnBase;
      if (!s.turn || s.turn.pid !== r.tp || s.turn.n !== r.tn || !tb || tb.pid !== r.tp || tb.n !== r.tn) { s.undoReq = null; return; }
    } else {
      idx = h.findIndex((x) => x.id === r.id);
      if (idx < 0 || (r.cnt && h.length - idx !== r.cnt)) { s.undoReq = null; return; }
    }
    if (!yes) { s.undoReq = null; log(s, pid, `${pn(s, pid)} refuse l’annulation.`, [], 'sys'); return; }
    r.ok.push(pid);
    if (r.need.every((q) => r.ok.includes(q))) {
      if (r.base) { const n = r.cnt; applyTurnBaseUndo(s, r.by, r.tp, r.tn, n ? `↶ Tour annulé jusqu’au début : ${n} action${n > 1 ? 's' : ''} du tour annulée${n > 1 ? 's' : ''}` : '↶ Tour annulé jusqu’au début : toutes les actions du tour'); }
      else if (r.cnt) { const n = r.cnt; applyUndo(s, idx, `↶ Tour annulé jusqu’au début : ${n} action${n > 1 ? 's' : ''} du tour annulée${n > 1 ? 's' : ''}`, r.by); }
      else doUndo(s, h[h.length - 1]);
    }
  }
  // Proposer de rejouer : les autres joueurs doivent accepter (l'un refuse → on annule)
  function askRestart(s, pid) {
    if (s.restartReq) { s.lastWarn = { pid, msg: 'Une demande de rejouer est déjà en cours.', t: Date.now() }; return; }
    const need = s.order.filter((q) => q !== pid && s.players[q].deck && s.players[q].online);
    log(s, pid, `↻ ${pn(s, pid)} propose de rejouer.`, [], 'sys');
    if (!need.length) { startGame(s); return; }
    s.restartReq = { by: pid, need, ok: [] };
  }
  function answerRestart(s, pid, yes) {
    const r = s.restartReq; if (!r || !r.need.includes(pid) || r.ok.includes(pid)) return;
    if (!yes) { s.restartReq = null; log(s, pid, `${pn(s, pid)} ne veut pas rejouer.`, [], 'sys'); return; }
    r.ok.push(pid);
    if (r.need.every((q) => r.ok.includes(q))) { s.restartReq = null; startGame(s); }
  }
  // Restaure l'état enregistré dans l'entrée h[idx] (état AVANT cette action) en retirant cette
  // entrée et toutes celles qui la suivent.
  function applySnapUndo(s, snapStr, msg, logPid) {
    const snap = JSON.parse(snapStr);
    const keep = {}; for (const pid of s.order) keep[pid] = { online: s.players[pid].online, arts: s.players[pid].arts, name: s.players[pid].name };
    for (const k of Object.keys(s)) if (k !== 'db' && k !== 'log' && k !== 'seq') delete s[k];
    Object.assign(s, snap);
    for (const pid in keep) if (s.players[pid]) Object.assign(s.players[pid], keep[pid]);
    s.undoReq = null;
    log(s, logPid, msg, [], 'sys');
  }
  function applyUndo(s, idx, msg, logPid) {
    const h = hist(s); const first = h[idx]; if (!first) return;
    h.splice(idx);
    applySnapUndo(s, first.snap, msg, logPid == null ? first.pid : logPid);
  }
  // Annulation du tour via l'instantané persistant : on retire aussi les entrées d'historique du tour.
  function applyTurnBaseUndo(s, pid, tp, tn, msg) {
    const tb = s.turnBase;
    if (!tb || tb.pid !== tp || tb.n !== tn) return false;
    const h = hist(s);
    for (let i = h.length - 1; i >= 0; i--) if (h[i].tour && h[i].tour.pid === tp && h[i].tour.n === tn) h.splice(i, 1);
    applySnapUndo(s, tb.snap, msg, pid);
    return true;
  }
  function doUndo(s, last) {
    const h = hist(s); const idx = h.indexOf(last); if (idx < 0) return;
    applyUndo(s, idx, `↶ Action annulée : « ${last.desc} »`, last.pid);
  }

  function applyBasic(s, pid, a, hostPid) {
    const p = s.players[pid];
    const who = p.name;
    const c = a.id ? s.cards[a.id] : null;
    switch (a.type) {
      case 'forceStep': {
        // Correction manuelle : on saute à l'étape demandée (bandeau des phases, clic sur un nom d'étape)
        let step = String(a.step || '');
        if (step === 'next' && s.turn) { // « étape suivante » : on avance d'un cran dans l'ordre officiel
          const L = ['untap', 'upkeep', 'draw', 'main1', 'bcombat', 'attackers', 'blockers', 'fsdamage', 'damage', 'ecombat', 'main2', 'end', 'cleanup'];
          const i = L.indexOf(s.turn.step);
          step = L[Math.min(L.length - 1, i + 1)] || '';
        }
        if (MT.Rules && MT.Rules._forceStep) MT.Rules._forceStep(s, step, !!a.resetCombat);
        break;
      }
      case 'setDeck': {
        p.deck = { id: a.id || null, name: a.name, author: a.author || '', cards: a.cards };
        for (const k in a.db) s.db[k] = a.db[k];
        s.dbRev++;
        const n = a.cards.reduce((t, e) => t + e.n, 0);
        log(s, pid, `${who} choisit le deck « ${a.name} »${a.author && a.author !== who ? ' par ' + a.author : ''} (${n} cartes).`, [], 'sys');
        break;
      }
      case 'setStrict': if (pid === hostPid) { s.strict = !!a.on; log(s, pid, `Règles strictes : ${s.strict ? 'activées' : 'désactivées (manipulation libre)'}.`, [], 'sys'); } break;
      case 'setMull': if (pid === hostPid && ['first', 'all', 'none'].includes(a.mode)) s.mullFree = a.mode; break;
      case 'setColor': { // chacun choisit sa couleur dans le salon ; deux joueurs ne peuvent pas avoir la même
        const raw = String(a.color || '').toLowerCase();
        const col = COLORS.find((c) => c.toLowerCase() === raw);
        if (!col || !s.players[pid] || String(s.players[pid].color || '').toLowerCase() === raw) break;
        const holder = s.order.find((q) => q !== pid && s.players[q] && String(s.players[q].color || '').toLowerCase() === raw);
        const old = s.players[pid].color;
        s.players[pid].color = col;
        if (holder) s.players[holder].color = old; // échange : les couleurs restent distinctes
      } break;
      case 'setMode': if (pid === hostPid) {
        s.mode = a.mode === 'multi' ? 'multi' : 'duel';
        if (s.phase !== 'game') for (const q of s.order) s.players[q].life = effLife(s);
      } break;
      case 'setLife': if (pid === hostPid) {
        if (a.life === 'auto') s.lifeAuto = true; else { s.lifeAuto = false; s.startLife = +a.life || 20; }
        if (s.phase !== 'game') for (const q of s.order) s.players[q].life = effLife(s);
      } break;
      case 'dieRoll': if (s.phase === 'game') dieRoll(s, pid); break;
      case 'arrange': {
        const o = { rows: +a.rows || 3, touch: !!a.touch };
        s.players[pid].arrangeOpts = o;                     // mémorisé : une carte posée ensuite suit le même tri
        arrange(s, pid, +a.cw || 0.07, +a.ch || 0.3, o);
      } break;
      case 'handOrder': { const h = s.players[pid] && s.players[pid].zones.hand; const i = h ? h.indexOf(a.id) : -1; if (i < 0) break; h.splice(i, 1); h.splice(Math.max(0, Math.min(h.length, +a.pos || 0)), 0, a.id); break; }
      case 'tokenArt': { const d = s.db[a.key]; if (d && /^tok:/.test(a.key) && !d.img && /^https:\/\/[\w.-]*scryfall\.io\//.test(a.img || '')) { d.img = a.img; s.dbRev++; } break; }
      case 'chooseFirst': if (s.phase === 'game') chooseFirst(s, pid, !!a.go); break;
      case 'start': if (pid === hostPid) {
        s.auSalon = false;
        const bad = deckProblems(s).filter((x) => x.block);
        if (bad.length) { s.lastWarn = { pid, msg: bad.map((x) => x.msg).join(' '), t: Date.now() }; break; }
        if (s.order.filter((q) => s.players[q].deck).length < 2) { s.lastWarn = { pid, msg: 'Il faut au moins 2 joueurs avec un deck pour lancer la partie.', t: Date.now() }; break; }
        startGame(s);
      } break;
      case 'setArt': {
        p.arts = p.arts || {};
        if (a.img) p.arts[a.key] = { img: String(a.img).slice(0, 300), imgBack: a.imgBack ? String(a.imgBack).slice(0, 300) : null };
        else delete p.arts[a.key];
        break;
      }
      case 'setArts': {
        if (a.replace) p.arts = {};
        p.arts = p.arts || {};
        for (const k in a.arts || {}) { const v = a.arts[k]; if (v && v.img) p.arts[k] = { img: String(v.img).slice(0, 300), imgBack: v.imgBack ? String(v.imgBack).slice(0, 300) : null }; }
        break;
      }
      // N'importe quel joueur de la table peut revenir au salon (bouton « Quitter » en partie) :
      // la partie en cours n'est pas détruite, tout le monde la reprend d'un appui sur « Reprendre ».
      // Partie FINIE : on ne repasse plus par un salon avec un gagnant (la salle doit se fermer et
      // disparaître de « Salles ouvertes » ; l'écran revient au salon et la sauvegarde est supprimée).
      case 'toLobby': if (!s.winner && (pid === hostPid || (s.players && s.players[pid]))) {
        // Partie EN COURS : on ne la détruit pas. Tout le monde revient au salon, et « Reprendre la
        // partie » ramène à la table là où on en était (même tour, mêmes cartes).
        s.auSalon = true; log(s, pid, `${who} ramène tout le monde au salon (la partie reste en cours).`, [], 'sys');
      } break;
      case 'reprendre': if (s.phase === 'game' && s.auSalon) { s.auSalon = false; log(s, pid, `${who} reprend la partie.`, [], 'sys'); } break;
      // Fin de partie : plus de « rejouer » (ni en attente d'accord, ni nouvelle manche depuis le salon).
      case 'restartAsk': case 'restartAnswer': break;
      case 'draw': {
        const k = draw(s, pid, a.n || 1);
        const manual = s.phase === 'game' && s.turn && s.turn.step !== 'mulligan';
        log(s, pid, k ? `${manual ? '⚠ ' : ''}${who} pioche ${k > 1 ? k + ' cartes' : 'une carte'}${manual ? ' (pioche manuelle, effet de carte)' : ''}.` : `${who} ne peut pas piocher : bibliothèque vide !`, [], manual ? 'warn' : 'act');
        break;
      }
      // Les mutations manuelles (a.manual) peuvent toucher la carte d'un adversaire (corriger un bug).
      case 'move': if (a.manual || canTouch(c, pid)) moveCard(s, pid, a.id, a.to); break;
      case 'tap': if (a.manual || canTouch(c, pid)) {
        c.tapped = a.v != null ? !!a.v : !c.tapped;
        if (!c.faceDown) log(s, pid, `${who} ${c.tapped ? 'engage' : 'dégage'} §0.`, [c.key], 'tap');
        if (isLand(s, c)) sortLandRow(s, c.ctrl); // les terrains engagés passent à gauche
      } break;
      case 'untapAll': {
        const tp = (a.pid && s.players[a.pid]) ? a.pid : pid;
        for (const id of s.players[tp].zones.battlefield) s.cards[id].tapped = false;
        log(s, pid, tp === pid ? `${who} dégage ses permanents.` : `${who} dégage les permanents de ${pn(s, tp)}.`);
        break;
      }
      case 'faceDown': if (a.manual || canTouch(c, pid)) {
        c.faceDown = !c.faceDown;
        log(s, pid, c.faceDown ? `${who} met une carte face cachée.` : `${who} retourne face visible §0.`, c.faceDown ? [] : [c.key]);
        if (!c.faceDown && MT.Rules && MT.Rules.onFaceUp && (locate(s, c.id) || {}).zone === 'battlefield') { c.cloaked = false; MT.Rules.onFaceUp(s, c, pid); }
      } break;
      case 'transform': if (a.manual || canTouch(c, pid)) { c.back = !c.back; log(s, pid, `${who} transforme §0.`, [c.key]); } break;
      case 'counter': if (canTouch(c, pid) || (c && locate(s, a.id) && locate(s, a.id).zone === 'battlefield')) {
        const k = a.k; c.counters[k] = (c.counters[k] || 0) + a.d;
        if (c.counters[k] <= 0) delete c.counters[k];
        log(s, pid, `${who} ${a.d > 0 ? 'ajoute' : 'retire'} un marqueur ${k} ${a.d > 0 ? 'sur' : 'de'} §0 (${c.counters[k] || 0}).`, [c.key], 'counter');
      } break;
      case 'life': case 'poison': {
        const t = s.players[a.pid || pid]; if (!t) break;
        const field = a.type;
        const before = t[field]; t[field] = Math.max(field === 'poison' ? 0 : -999, t[field] + a.d);
        const last = s.log[s.log.length - 1];
        const label = field === 'life' ? 'Points de vie' : 'Poison';
        if (last && last.kind === field && last.target === t.id && last.pid === pid && Date.now() - last.t < 4000) {
          last.msg = `${label} de ${t.name} : ${last.from} → ${t[field]}`; last.t = Date.now(); s.seq++; last.i = s.seq;
        } else log(s, pid, `${label} de ${t.name} : ${before} → ${t[field]}`, [], field, { target: t.id, from: before });
        break;
      }
      // Marqueurs du joueur : expérience, énergie, rad, tickets
      case 'pctr': {
        const t = s.players[a.pid || pid]; if (!t || !PCTR_FR[a.k]) break;
        t.pc = t.pc || {}; const before = t.pc[a.k] || 0; t.pc[a.k] = Math.max(0, before + (a.d | 0));
        const last = s.log[s.log.length - 1]; const kind = 'pctr:' + a.k;
        if (last && last.kind === kind && last.target === t.id && last.pid === pid && Date.now() - last.t < 4000) {
          last.msg = `${PCTR_FR[a.k]} de ${t.name} : ${last.from} → ${t.pc[a.k]}`; last.t = Date.now(); s.seq++; last.i = s.seq;
        } else log(s, pid, `${PCTR_FR[a.k]} de ${t.name} : ${before} → ${t.pc[a.k]}`, [], kind, { target: t.id, from: before });
        break;
      }
      case 'concede': {
        const t = s.players[pid]; if (!t || t.lost || s.phase !== 'game') break;
        t.lost = true; t.conceded = true;
        log(s, pid, `🏳 ${t.name} abandonne la partie.`, [], 'sys');
        break;
      }
      case 'cmdDmg': {
        const t = s.players[a.pid]; if (!t) break;
        const cc = a.cid && s.cards[a.cid];
        const from = cc ? cc.owner : a.from; if (!s.players[from]) break;
        const before = t.cmdDmg[from] || 0;
        t.cmdDmg[from] = Math.max(0, before + a.d);
        if (cc) { t.cmdBy = t.cmdBy || {}; t.cmdBy[cc.id] = Math.max(0, (t.cmdBy[cc.id] || 0) + a.d); }
        if (t.cmdDmg[from] !== before) t.life -= (t.cmdDmg[from] - before); // delta réellement appliqué (borné à 0)
        log(s, pid, cc ? `Blessures de commandant de §0 sur ${t.name} : ${t.cmdBy[cc.id]}/21 (PV : ${t.life}).` : `Blessures de commandant de ${pn(s, from)} sur ${t.name} : ${t.cmdDmg[from]} (PV : ${t.life}).`, cc ? [cc.key] : [], 'life');
        break;
      }
      case 'shuffle': shuffleLib(s, pid); log(s, pid, `${who} mélange sa bibliothèque.`); break;
      case 'mulligan': {
        while (p.zones.hand.length) p.zones.library.push(p.zones.hand.pop());
        shuffleLib(s, pid); draw(s, pid, 7); p.mulls++;
        sortHandByCost(s, p); // terrains à gauche puis par coût, comme la main de départ
        const nb = mullCost(s, p.mulls);
        log(s, pid, `${who} fait un mulligan (n°${p.mulls})${nb ? ` et devra mettre ${nb} carte${nb > 1 ? 's' : ''} au-dessous de sa bibliothèque` : ' (gratuit : aucune carte à remettre)'}.`);
        break;
      }
      case 'peek': {
        p.peek = p.zones.library.slice(0, a.n);
        log(s, pid, `${who} regarde les ${p.peek.length} carte(s) du dessus de sa bibliothèque.`);
        break;
      }
      case 'search': p.searching = true; log(s, pid, `${who} cherche dans sa bibliothèque.`); break;
      case 'endLook': {
        if (MT.Rules && MT.Rules.onSurveilEnd) MT.Rules.onSurveilEnd(s, pid);
        const had = p.searching; p.searching = false; p.peek = [];
        if (a.shuffle) { shuffleLib(s, pid); log(s, pid, `${who} mélange sa bibliothèque.`); }
        else if (had) log(s, pid, `${who} a fini de chercher.`);
        break;
      }
      case 'revealHand': p.handRevealed = !p.handRevealed; log(s, pid, p.handRevealed ? `${who} révèle sa main.` : `${who} cache à nouveau sa main.`); break;
      case 'sortHand': { // terrains à gauche, puis par coût de mana croissant
        const cmcOf = (id) => { const cc = s.cards[id]; if (!cc) return 0; const dd = s.db[cc.key] || {}; return isLand(s, cc) ? -1 : (Number(dd.cmc) || 0); };
        p.zones.hand.sort((a, b) => (cmcOf(a) - cmcOf(b)) || String((s.db[(s.cards[a] || {}).key] || {}).name || '').localeCompare(String((s.db[(s.cards[b] || {}).key] || {}).name || ''), 'fr'));
        log(s, pid, `${who} trie sa main.`);
        break;
      }
      case 'reveal': if (canTouch(c, pid)) log(s, pid, `${who} révèle §0.`, [c.key], 'reveal'); break;
      case 'revealTop': { const id = p.zones.library[0]; if (id) log(s, pid, `${who} révèle le dessus de sa bibliothèque : §0.`, [s.cards[id].key], 'reveal'); break; }
      case 'mill': {
        // `pid` dans l'action : meuler un AUTRE joueur (menu du plateau adverse)
        const cible = (a.pid && s.players[a.pid]) ? a.pid : pid;
        const P = s.players[cible];
        const n = Math.min(a.n || 1, P.zones.library.length); const keys = [];
        for (let i = 0; i < n; i++) { const id = P.zones.library[0]; keys.push(s.cards[id].key); moveCard(s, cible, id, { zone: 'graveyard' }, true); }
        if (n) log(s, pid, cible === pid ? `${who} meule ${n} carte(s) : ${keys.map((_, i) => '§' + i).join(', ')}.`
          : `${who} fait meuler ${n} carte(s) à ${P.name} : ${keys.map((_, i) => '§' + i).join(', ')}.`, keys);
        break;
      }
      case 'token': {
        const d = a.data; if (!d || !d.key) break;
        if (!s.db[d.key]) { s.db[d.key] = d; s.dbRev++; }
        const tp = (a.pid && s.players[a.pid]) ? a.pid : pid; const TP = s.players[tp] || p;
        const n = Math.max(1, Math.min(20, a.n || 1));
        for (let i = 0; i < n; i++) {
          const id = newCard(s, d.key, tp, { token: true });
          const tc = s.cards[id];
          if (a.x != null && i === 0) { tc.x = a.x; tc.y = a.y; } else autoPlace(s, tp, tc);
          TP.zones.battlefield.push(id);
          if (a.x == null) autoArrange(s, tp);
          if (MT.Rules) MT.Rules.onMove(s, tc, null, 'battlefield');
        }
        log(s, pid, tp === pid ? `${who} crée ${n > 1 ? n + ' jetons' : 'un jeton'} §0.` : `${who} crée ${n > 1 ? n + ' jetons' : 'un jeton'} §0 sur le plateau de ${TP.name}.`, [d.key]);
        break;
      }
      case 'clone': if (c) {
        const id = newCard(s, c.key, pid, { token: true, x: Math.min(0.94, c.x + 0.03), y: Math.min(0.94, c.y + 0.05) });
        s.players[pid].zones.battlefield.push(id);
        log(s, pid, `${who} crée une copie de §0.`, [c.key]);
        if (MT.Rules) MT.Rules.onMove(s, s.cards[id], null, 'battlefield');
      } break;
      case 'control': {
        const loc = c && locate(s, a.id);
        if (!loc || loc.zone !== 'battlefield' || !s.players[a.to]) break;
        moveCard(s, pid, a.id, { zone: 'battlefield', pid: a.to, x: c.x, y: c.y }, true);
        log(s, pid, `${pn(s, a.to)} prend le contrôle de §0.`, [c.key]);
        break;
      }
      case 'chat': { const t = String(a.text || '').slice(0, 400).trim(); if (t) log(s, pid, t, [], 'chat'); break; }
      case 'roll': { const n = Math.max(2, Math.min(1000, a.sides | 0)); log(s, pid, `${who} lance un dé à ${n} faces : ${1 + rnd(n)}.`, [], 'dice'); break; }
      case 'coin': log(s, pid, `${who} lance une pièce : ${rnd(2) ? 'pile' : 'face'}.`, [], 'dice'); break;
    }
  }

  // Ce qu'un joueur a le droit de voir (cartes cachées masquées).
  // Spectateurs : ils voient la partie (sans les mains) mais n'y jouent pas.
  function addSpectator(s, pid, name) {
    s.spectators = s.spectators || {};
    if (!s.spectators[pid]) log(s, null, `👁 ${name} regarde la partie (spectateur).`, [], 'sys');
    s.spectators[pid] = name;
  }
  function removeSpectator(s, pid) {
    if (!s.spectators || !s.spectators[pid]) return;
    log(s, null, `👁 ${s.spectators[pid]} ne regarde plus la partie.`, [], 'sys');
    delete s.spectators[pid];
  }
  function viewFor(s, viewer) {
    const v = { phase: s.phase, mode: modeOf(s), startLife: s.phase === 'game' ? s.startLife : effLife(s), lifeAuto: s.lifeAuto !== false, cmdMode: cmdMode(s), roll: s.roll || null, firstNoDraw: !!s.firstNoDraw, mullFree: s.mullFree || 'first', monarch: s.monarch || null, initiative: s.initiative || null, order: s.order, turn: s.turn, log: s.log, seq: s.seq, dbRev: s.dbRev, players: {}, cards: {}, me: viewer,
      stack: s.stack || [], prio: s.prio, combat: s.combat, keep: s.keep || [], winner: s.winner, choices: s.choices || [], lastWarn: s.lastWarn, strict: s.strict !== false, undoReq: s.undoReq || null, restartReq: s.restartReq || null, auSalon: !!s.auSalon, spectators: Object.values(s.spectators || {}), undoN: ((tourHist(s) || {}).n) || 0 };
    for (const it of v.stack) if (it.cardId && s.cards[it.cardId]) v.cards[it.cardId] = s.cards[it.cardId];
    // emblèmes et effets Forge en cours (pseudo-cartes sans zone, publiques)
    v.fgEmb = (s.fgEmb || []).filter((id) => s.cards[id]); for (const id of v.fgEmb) v.cards[id] = s.cards[id];
    const sees = (q) => q === viewer || !!(s.mind && s.mind.active && s.mind.by === viewer && s.mind.q === q); // 722.2 : le contrôleur voit ce que voit le joueur contrôlé
    v.choices = v.choices.map((ch) => {
      // Cartes de la main ou d'un tas caché : seul le joueur qui choisit voit les options.
      const privateDiscard = ch.op?.op === 'drawDiscardCompare';
      if ((privateDiscard || (ch.op?.op === 'fgPiles' && ch.op.st.faceDown)) && !sees(ch.pid)) {
        return { cid: ch.cid, pid: ch.pid, kind: ch.kind, q: ch.q, key: ch.key };
      }
      // Même le joueur qui répond ne voit pas les choix de défausse précédents.
      if (privateDiscard) { const { op, ...view } = ch; return view; }
      return ch;
    });
    // Opposition Agent : « You control your opponents while they're searching their libraries » → le contrôleur voit la bibliothèque cherchée
    let oaBy = null;
    try { oaBy = (s.phase === 'game' && MT.Rules && MT.Rules._fg && MT.Rules._fg.oaCtrl) ? MT.Rules._fg.oaCtrl(s) : null; } catch (e) { oaBy = null; }
    const seesLib = (q) => sees(q) || (oaBy === viewer && q !== viewer && !!(s.players[q] && s.players[q].searching));
    v.mind = s.mind || null;
    const hide = (c) => ({ id: c.id, hidden: true, owner: c.owner, ctrl: c.ctrl, tapped: c.tapped, x: c.x, y: c.y, faceDown: c.faceDown, counters: c.counters, token: c.token });
    for (const pid of s.order) {
      const p = s.players[pid];
      const rm = s.phase === 'game' && MT.Rules && MT.Rules.ruleMods ? MT.Rules.ruleMods(s, pid) : null;
      const topVis = rm && (rm.revealTop || (sees(pid) && rm.lookTop));
      v.players[pid] = Object.assign({}, p, {
        deck: p.deck ? { id: p.deck.id, name: p.deck.name, author: p.deck.author,
          cmds: s.phase === 'game' ? undefined : p.deck.cards.filter((e) => e.cmd).map((e) => { const d = (p.deck.db || {})[e.key] || s.db[e.key] || {}; return { key: e.key, name: d.name, nameFr: d.nameFr, type: d.type, typeFr: d.typeFr, img: d.img }; }),
          cmdN: p.deck.cards.filter((e) => e.cmd).reduce((t, e) => t + e.n, 0), count: p.deck.cards.reduce((t, e) => t + e.n, 0) } : null,
        zones: Object.fromEntries(ZONES.map((k) => [k, p.zones[k].slice()])),
        peek: sees(pid) ? p.peek : [],
        survGy: sees(pid) ? (p.survGy || null) : null, // surveil en cours (RememberMoved) : visible de son seul joueur
      });
      for (const k of ZONES) {
        p.zones[k].forEach((id, idx) => {
          const c = s.cards[id];
          let vis = true;
          if (k === 'library') vis = (seesLib(pid) && ((p.searching && !(p.search && p.search.top)) || p.peek.includes(id))) || (idx === 0 && !!topVis);
          else if (k === 'hand') vis = sees(pid) || p.handRevealed || String(viewer).startsWith('spec:'); // les spectateurs voient toutes les mains
          else if (k === 'battlefield') vis = !c.faceDown || sees(c.ctrl);
          else if (k === 'exile' && c.faceDown) vis = sees(c.exileLook || pid); // visibilité de dissimulation, ou permission explicite
          v.cards[id] = vis ? c : hide(c);
        });
      }
    }
    return v;
  }

  // Reprise d'un siège par un autre appareil : on renomme l'identifiant du joueur partout dans l'état
  // (ordre, cartes, tour, priorité, combat, pile…). Les identifiants sont uniques, le remplacement est sûr.
  function replacePid(s, from, to) {
    if (!s || !from || !to || from === to || !s.players[from] || s.players[to]) return false;
    const walk = (o) => {
      for (const k of Object.keys(o)) {
        const v = o[k];
        if (v === from) o[k] = to;
        else if (v && typeof v === 'object') walk(v);
      }
    };
    // La clé du dictionnaire doit suivre le renommage, sinon s.players[to] reste vide et viewFor plante
    const joueur = s.players[from];
    delete s.players[from];
    s.players[to] = joueur;
    walk(s);
    return true;
  }
  MT.State = { create, addPlayer, addSpectator, removeSpectator, apply, viewFor, replacePid, ZONES, deckProblems, mullCost };
  MT.State._ = { log, pn, locate, moveCard, placeCard, draw, newCard, autoPlace, shuffleLib, cardName, fanAttached, sortLandRow };
})();
