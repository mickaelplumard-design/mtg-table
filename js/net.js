// Réseau pair à pair (PeerJS / WebRTC). L'hôte garde l'état et l'envoie à chacun.
(function () {
  const MT = (window.MT = window.MT || {});
  const PREFIX = 'mtgtable-fr-v1-';
  const SAVE_KEY = 'mt.hostsave';

  // ---------- Annonce des salles (ntfy.sh : service gratuit, sans compte) ----------
  // L'hôte publie régulièrement un petit résumé (code, pseudos, phase) ; l'accueil lit les annonces récentes.
  const ROOMS_URL = 'https://ntfy.sh/mtgtable-fr-v1-salles-k7q2' + (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? '-test' : '');
  function announce(info) {
    // ntfy refuse désormais les publications depuis une autre origine (CORS) : le serveur relaie
    // l'annonce sur le même sujet public. keepalive : la fermeture part même si la page se décharge.
    try { fetch('/api/annonce', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(info), keepalive: true }).catch(() => {}); } catch (e) { /* ignore */ }
  }
  // Fermer une salle depuis la liste (l'hôte, ou un admin) : n'importe qui peut publier sur le flux public
  function closeRoom(code) { announce({ code: String(code || '').toUpperCase(), closed: true }); }
  async function listRooms() {
    const r = await fetch(ROOMS_URL + '/json?poll=1&since=2h');
    const txt = await r.text();
    const latest = {};
    for (const line of txt.split('\n')) {
      if (!line.trim()) continue;
      let m; try { m = JSON.parse(line); } catch (e) { continue; }
      if (m.event !== 'message') continue;
      let info; try { info = JSON.parse(m.message); } catch (e) { continue; }
      if (!info || typeof info.code !== 'string' || !/^[A-Z0-9]{4,6}$/.test(info.code)) continue;
      info.time = m.time;
      if (!latest[info.code] || latest[info.code].time <= m.time) latest[info.code] = info;
    }
    const now = Date.now() / 1000;
    // Une salle en salon réannonce toutes les 5 min : 8 min de marge si une annonce est manquée
    // (au-delà, l'onglet a été fermé sans « Quitter » : la salle ne doit pas rester ouverte des heures).
    // Une partie en cours, elle, peut rester silencieuse longtemps (téléphone en veille) : 3 h.
    const vivante = (x) => now - x.time < (x.phase === 'game' ? 3 * 3600 : 480);
    return Object.values(latest).filter((x) => !x.closed && vivante(x)).sort((a, b) => b.time - a.time);
  }

  // ---------- Flux en direct (SSE) ----------
  // ntfy sait pousser les annonces : la liste des salles et des parties en cours se met à jour toute
  // seule, sans attendre le sondage ni un appui sur « Actualiser ».
  let fluxSSE = null, fluxRooms = {}, fluxCb = null, fluxAnnonce = 0, fluxT = 0;
  function roomsFiltrees(src) {
    const now = Date.now() / 1000;
    // Même règle que listRooms : une partie en cours reste visible bien plus longtemps qu'un salon
    return Object.values(src).filter((x) => !x.closed && now - x.time < (x.phase === 'game' ? 3 * 3600 : 480)).sort((a, b) => b.time - a.time);
  }
  // Plusieurs annonces arrivent souvent en rafale (rejeu des 15 dernières minutes à la connexion,
  // ouverture puis fermeture d'une même salle) : on attend 250 ms avant de prévenir l'écran, pour
  // n'afficher que l'état final et éviter qu'une salle déjà fermée apparaisse puis disparaisse.
  function notifierFlux() {
    clearTimeout(fluxT);
    fluxT = setTimeout(() => {
      fluxT = 0;
      if (fluxCb) { try { fluxCb(roomsFiltrees(fluxRooms)); } catch (e) { /* interface pas prête */ } }
    }, 250);
  }
  function subscribeRooms(cb) {
    fluxCb = cb || null;
    if (fluxSSE || typeof EventSource === 'undefined') return;
    try {
      fluxSSE = new EventSource(ROOMS_URL + '/sse?since=15m');
      fluxSSE.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (!m || m.event !== 'message' || !m.message) return;
        let info; try { info = JSON.parse(m.message); } catch (e) { return; }
        if (!info || typeof info.code !== 'string' || !/^[A-Z0-9]{4,6}$/.test(info.code)) return;
        info.time = m.time; fluxRooms[info.code] = info; fluxAnnonce = Date.now();
        // Salle supprimée depuis un autre appareil : celui-ci jette sa copie locale, sinon elle
        // serait repoussée au serveur au prochain rafraîchissement et la salle reviendrait.
        if (info.closed) {
          // Seule la suppression explicite (poubelle de l'hôte) condamne la sauvegarde locale.
          // Une simple fermeture (onglet fermé, salon vide, F5) ne doit pas masquer une partie
          // qui sera reprise ou relancée sous le même code.
          if (info.deleted) {
            noterFermee(info.code);
            try { const all = readSaves(); if (all[info.code]) { delete all[info.code]; writeSaves(all); } } catch (e) { /* stockage plein */ }
          }
        }
        notifierFlux();
      };
      // Reconnexion automatique : on ne touche à rien ; las annonces manquées reviennent avec « since »
    } catch (e) { fluxSSE = null; }
  }

  // Code de salle : un mot français de 5 lettres sans accent (facile à dicter, majuscules ou minuscules acceptées).
  const WORDS = ('ACIER AIGLE ALBUM AMOUR ANCRE ANGLE APPEL ARBRE ATLAS AUTEL AVION AVRIL BALAI BALLE BANDE BANJO BARON BASSE BATON '
    + 'BELLE BERGE BIJOU BISON BLANC BLOND BOCAL BONUS BOSSE BOTTE BOULE BRAVE BRISE BRUME CACAO CADRE CALME CANAL CAPOT CARTE '
    + 'CHAMP CHANT CHAOS CHIEN CHOIX CIDRE CLAIR CLOWN COBRA COMTE CONTE CORDE CORNE CORPS COTON COUDE COUPE COURS CRABE CYGNE '
    + 'DANSE DATTE DELTA DEMON DIGUE DINDE DISCO DIVAN DOIGT DOUCE DRAME DUVET ELFES ENCRE ENVOL FABLE FARCE FAUVE FERME FIBRE '
    + 'FLEUR FORCE FORGE FOUET FRITE FROID FRUIT GALET GANTS GARDE GIVRE GLACE GLOBE GOMME GORGE GRAIN GRAND GUIDE HACHE HAMAC '
    + 'HARPE HERBE HIBOU HUILE HUTTE IGLOO IMAGE JOKER JOUET JUPON KAYAK KOALA LAINE LAMPE LANCE LAPIN LARGE LASER LIBRE LILAS '
    + 'LIMON LINGE LISTE LIVRE LOGIS LOTUS LOUPE LUTIN MAGES MAGIE MAIRE MARGE MATCH MELON MERLE MINCE MONDE MORSE MOULE NACRE '
    + 'NEIGE NINJA NOBLE NOEUD NOYAU NUAGE OASIS OLIVE OMBRE ONCLE ONGLE ORAGE ORDRE ORGUE PACTE PANDA PATTE PAUSE PERLE PHARE '
    + 'PIANO PINCE PISTE PIXEL PLAGE PLUIE PLUME POCHE POIRE POMME PONEY PORTE POUCE POULE PRUNE PUITS PUNCH QUART RADAR RADIO '
    + 'RANCH RAYON REINE RENNE ROBOT ROCHE ROMAN RONDE ROUGE ROUTE RUCHE RUGBY RUNES SABLE SABRE SALON SALSA SAUGE SAULE SCORE '
    + 'SELLE SIGNE SINGE SIROP SOLDE SONDE SOUPE SPORT STADE STYLO SUCRE SUITE SUPER TABLE TALON TANGO TAPIS TARTE TASSE TEMPS '
    + 'TENTE TERRE TIGRE TITAN TITRE TOAST TORSE TOTEM TRAIN TRIBU TROLL TRONC TUYAU ULTRA USINE VAGUE VALSE VERRE VIGNE VILLE '
    + 'VOILE WAGON YACHT ZESTE').split(' ');
  console.assert(WORDS.every((w) => /^[A-Z]{5}$/.test(w)), 'WORDS : mots de 5 lettres attendus');
  // exclude : codes déjà pris (salles annoncées, parties sauvegardées)
  function genCode(exclude) {
    const free = WORDS.filter((w) => !(exclude && exclude.has(w)));
    const r = new Uint32Array(1); crypto.getRandomValues(r);
    return (free.length ? free : WORDS)[r[0] % (free.length || WORDS.length)];
  }

  // opts: {code?, pid, name, state?, onState(view, db), onStatus(text, kind)}
  function hostPair(opts) {
    const code = opts.code || genCode();
    const S = MT.State;
    const state = opts.state || S.create();
    const conns = new Map(); // pid -> {conn, sent:Set}
    let peer, tries = 0, saveTimer = null, closed = false;
    let viewPid = opts.pid; // mode solo : siège joué en ce moment sur cet ordinateur
    // Sièges joués depuis cet appareil. Un Set tenu ici (et non le drapeau `local` des joueurs, qui peut
    // être perdu quand l'état est rechargé) : c'est lui qui autorise le changement de vue.
    const locals = new Set([opts.pid]);
    for (const q of state.order) if (state.players[q] && state.players[q].local) locals.add(q); // état repris
    // Reprise d'une partie sauvegardée : le joueur existe déjà — ne pas le recréer (sinon main vide,
    // plateau et tours perdus : la partie repartait du début après un F5).
    if (!(state.players && state.players[opts.pid])) S.addPlayer(state, opts.pid, opts.name, opts.color);
    state.hostPid = opts.pid;
    state.spectators = {};

    function save() {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        if (forgotten) return;
        writeSave(code, { code, state, t: Date.now() });
        // Même état sur le serveur : si cet ordinateur tombe, la partie reste reprenable ailleurs
        if (MT.Srv) MT.Srv.sauver(code, state);
      }, 300);
    }
    let forgotten = false;
    function dbDelta(sent) {
      const d = {}; let any = false;
      for (const k in state.db) if (!sent.has(k)) { d[k] = state.db[k]; sent.add(k); any = true; }
      return any ? d : null;
    }
    // Annonce : à chaque changement visible (au plus toutes les 30 s) et toutes les 5 minutes.
    let annSig = '', annT = 0, annTimer = null;
    // Commandants d'un joueur (clés, couleurs d'identité et illustrations) pour la pastille des
    // salles : un partenaire a deux commandants, donc deux bulles à afficher.
    const cmdKeysOf = (q) => {
      const p = state.players[q] || {};
      const keys = [];
      const add = (k) => { if (k && !keys.includes(k)) keys.push(k); };
      for (const id of ((p.zones && p.zones.command) || [])) { const c = state.cards[id]; if (c && c.key) add(c.key); }
      if (!keys.length) for (const e of ((p.deck && p.deck.cards) || [])) if (e.cmd && e.key) add(e.key);
      // Salon (partie pas encore lancée) : le deck n'est qu'un résumé, le commandant se lit dans la bibliothèque
      let lib = null;
      if (p.deck && p.deck.id && MT.Lib && MT.Lib.get) {
        lib = MT.Lib.get(p.deck.id) || null;
        if (!keys.length && lib) for (const e of (lib.cards || [])) if (e.cmd && e.key) add(e.key);
      }
      return keys;
    };
    const cmdInfoOf = (q) => {
      const p = state.players[q] || {};
      const lib = (p.deck && p.deck.id && MT.Lib && MT.Lib.get) ? (MT.Lib.get(p.deck.id) || null) : null;
      return cmdKeysOf(q).map((key) => {
        const d = state.db[key] || (p.deck && p.deck.db && p.deck.db[key]) || (lib && lib.db && lib.db[key]) || {};
        const cost = String(d.cost || '') + ' ' + ((d.faces || []).map((f) => f.cost || '').join(' '));
        const set = [];
        for (const sym of ['W', 'U', 'B', 'R', 'G']) if (new RegExp('\\{' + sym + '\\}').test(cost)) set.push(sym);
        for (const sym of String(d.colors || '')) if ('WUBRG'.includes(sym) && !set.includes(sym)) set.push(sym);
        // Illustration choisie par le joueur : elle doit suivre partout, y compris dans la liste des salles
        // choix du joueur, puis illustration retenue par tout le site, puis celle de la carte
        const own = (p.arts && p.arts[key] && p.arts[key].img) || ((MT.artOfKey && MT.artOfKey(key, p.deck && p.deck.id)) || {}).img || '';
        const img = String(own || d.img || d.imgSmall || '');
        return { k: key, c: set.join(''), i: img };
      });
    };
    function summary() {
      const pids = state.order.filter((q) => state.players[q] && state.players[q].name);
      const names = pids.map((q) => state.players[q].name);
      return { code, host: (state.players[state.hostPid] || {}).name || '?', players: names, phase: state.phase, turn: state.turn ? state.turn.n : 0, specs: Object.keys(state.spectators || {}).length,
        // k/i : premier commandant (compatibilité avec les anciens onglets) ; ks/is : tous les
        // commandants, dans l'ordre, pour afficher les deux bulles d'un deck partenaire.
        pl: pids.map((q) => {
          const infos = cmdInfoOf(q);
          const p = state.players[q] || {};
          const pv = (p.life !== undefined && p.life !== null && p.life !== '') ? Number(p.life) : (Number(state.startLife) || 40);
          return { n: p.name, c: infos.map((x) => x.c).join('|'), i: (infos[0] && infos[0].i) || '',
            k: (infos[0] && infos[0].k) || '', ks: infos.map((x) => x.k), is: infos.map((x) => x.i), d: (p.deck && p.deck.id) || '', col: p.color || '', pv: Number.isFinite(pv) ? pv : 40 };
        }) };
    }
    // Salle inactive : retirée de la liste (salon sans autre joueur depuis 30 min, ou aucune action depuis 1 h).
    // Elle reste ouverte et réapparaît dès qu'il se passe quelque chose.
    let lastAct = Date.now(), annHidden = false;
    function touch() { lastAct = Date.now(); }
    function maybeAnnounce(force) {
      if (closed || !peer || !peer.open) return;
      const now = Date.now(), idle = now - lastAct;
      const others = state.order.filter((q) => q !== state.hostPid && state.players[q] && state.players[q].online !== false && conns.has(q)).length;
      // La salle reste ouverte tant que l'hôte tourne : elle n'est retirée qu'en cas de partie terminée
      // (sauf s'ils relancent une partie : la salle réapparaît dès la nouvelle manche), de salon vide
      // depuis 30 min, ou d'inactivité d'une heure.
      const hide = (state.phase === 'game' && !!state.winner) || (state.phase !== 'game' && others === 0 && idle > 30 * 60000) || idle > 60 * 60000;
      if (hide) { if (!annHidden) { annHidden = true; annSig = ''; announce({ code, closed: true }); } return; }
      if (annHidden) { annHidden = false; force = true; }
      const info = summary(); const sig = JSON.stringify(info);
      if (!force && sig === annSig) return;
      if (now - annT < 30000) { clearTimeout(annTimer); annTimer = setTimeout(() => maybeAnnounce(force), 30000 - (now - annT)); return; }
      annSig = sig; annT = now; announce(info);
    }
    const annEvery = setInterval(() => maybeAnnounce(true), 300000); // toutes les 5 min : ntfy gratuit = ~250 messages / jour par connexion
    // Salon vide (personne d'autre que moi) : on annonce la fermeture à la sortie de la page. Sans ça, un
    // simple F5 ou la fermeture de l'onglet laissait la salle ouverte 8 min — impossible à rejoindre, et
    // une nouvelle salle créée ensuite apparaissait à côté de l'ancienne. Une partie en cours, elle, reste.
    let fermeSeul = false;
    const fermerSiSeul = () => {
      if (closed) return;
      const autres = state.order.filter((q) => q !== opts.pid && state.players[q] && conns.has(q)).length;
      if (state.phase === 'lobby' && autres === 0) { announce({ code, closed: true }); fermeSeul = true; }
    };
    // Retour sur la page (autre appli, onglet remis au premier plan) : on réannonce la salle
    const rouvrirSiSeul = () => { if (fermeSeul && !closed) { fermeSeul = false; annSig = ''; maybeAnnounce(true); } };
    try {
      addEventListener('pagehide', fermerSiSeul);
      addEventListener('pageshow', rouvrirSiSeul);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') rouvrirSiSeul(); });
    } catch (e) { /* ignore */ }
    // Un salon où d'autres joueurs sont connectés reste annoncé quand l'hôte change d'appli (iOS envoie
    // « pagehide ») : c'est la règle ci-dessus qui tranche, et « Quitter » envoie la fermeture explicite.
    function broadcast() {
      for (const [pid, c] of conns) {
        if (!c.conn.open) continue;
        try { c.conn.send({ t: 'state', s: S.viewFor(state, pid), db: dbDelta(c.sent) }); } catch (e) { console.warn(e); }
      }
      if (!state.players[viewPid]) viewPid = opts.pid;
      opts.onState(S.viewFor(state, viewPid), state.db);
      save();
      maybeAnnounce(false);
    }
    const Lib = MT.Lib;
    // Même personne, autre appareil : si mon pseudo correspond à un siège de la partie reprise, je le reprends
    // (les identifiants sont réécrits partout dans l'état, sinon tout désignerait l'ancien appareil).
    (function takeOver() {
      try {
        if (!opts.name || state.players[opts.pid]) return;
        const kk = (n) => String(n || '').toLowerCase().replace(/\s*\(admin\)\s*$/i, '').replace(/\s+/g, ' ').trim();
        const want = kk(opts.name);
        if (!want) return;
        const seat = state.order.find((q) => kk((state.players[q] || {}).name) === want);
        if (seat && S.replacePid) S.replacePid(state, seat, opts.pid);
      } catch (e) { /* ignore */ }
    })();
    function sendDecks(conn, list) { for (const d of list) try { conn.send({ t: 'libDecks', decks: [d] }); } catch (e) { /* ignore */ } }
    function onConn(conn) {
      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.t === 'libIdx' && Lib) { sendDecks(conn, Lib.missingFor(msg.idx)); return; }
        if (msg.t === 'libDecks' && Lib) {
          const changed = Lib.merge(msg.decks);
          if (changed.length) for (const [, c] of conns) if (c.conn !== conn && c.conn.open) sendDecks(c.conn, changed);
          return;
        }
        if (msg.t === 'hello') {
          // Invité arrivé avant que la salle soit prête (l'hôte crée encore la partie) : on ne touche
          // pas à un état inexistant, on prévient et l'invité réessaiera.
          if (!state) { try { conn.send({ t: 'error', msg: 'La salle se prépare, réessaie dans un instant…' }); } catch (e) { /* ignore */ } return; }
          if (Lib) try { conn.send({ t: 'libIdx', idx: Lib.index() }); } catch (e) { /* ignore */ }
          // Même personne (même nom, la mention (admin) ne compte pas) : elle retrouve son siège au lieu
          // d'en créer un second — c'est le même joueur qui se connecte depuis un autre appareil.
          const nm = String(msg.name || 'Joueur').slice(0, 30);
          const kk = (n) => String(n || '').toLowerCase().replace(/\s*\(admin\)\s*$/i, '').replace(/\s+/g, ' ').trim();
          const want = kk(nm);
          let pid = String(msg.pid).slice(0, 40);
          let seat = null;
          if (want) {
            seat = state.order.find((q) => q !== pid && !(state.players[q] || {}).local && kk((state.players[q] || {}).name) === want) || null;
            if (seat) pid = seat;
          }
          // Partie déjà commencée et aucun siège à reprendre : on entre en spectateur, jamais comme un
          // joueur de plus au milieu d'une manche.
          if (msg.spectator || (state.phase === 'game' && !seat && !state.players[pid])) {
            const spid = String(msg.pid || pid).slice(0, 40);
            const sk = 'spec:' + spid;
            const oldS = conns.get(sk);
            if (oldS && oldS.conn !== conn) try { oldS.conn.close(); } catch (e) { /* ignore */ }
            conns.set(sk, { conn, sent: new Set(), spec: true });
            conn.pid = sk; conn.spec = true;
            S.addSpectator(state, spid, String(msg.name || 'Spectateur').slice(0, 30));
            broadcast();
            return;
          }
          touch();
          // Même joueur qui revient (même nom → siège retrouvé, ou même identifiant encore assis,
          // notamment après « Retour au salon » d'une partie terminée) : son siège est déjà compté
          // dans `state.order`, ce n'est pas une nouvelle place — sinon on lui répond « salle complète ».
          const dejaAssis = !!seat || !!state.players[pid];
          if (state.phase === 'lobby' && !dejaAssis && state.order.length >= (state.mode === 'multi' ? 4 : 2)) { conn.send({ t: 'error', msg: state.mode === 'multi' ? 'La partie est pleine (4 joueurs maximum en Multi).' : 'Salle complète : le format Duel se joue à 2 (choisis Multi pour jouer à 3 ou 4).' }); return; }
          if (!S.addPlayer(state, pid, nm, msg.color)) { conn.send({ t: 'error', msg: 'La partie est pleine.' }); return; }
          const old = conns.get(pid);
          if (old && old.conn !== conn) try { old.conn.close(); } catch (e) { /* ignore */ }
          conns.set(pid, { conn, sent: new Set() });
          conn.pid = pid;
          try { conn.send({ t: 'pid', pid }); } catch (e) { /* le client garde son identifiant */ }
          broadcast();
        } else if (msg.t === 'action' && conn.pid && !conn.spec) {
          touch();
          S.apply(state, conn.pid, msg.a, opts.pid);
          broadcast();
        }
      });
      conn.on('close', () => {
        if (conn.pid && conns.get(conn.pid) && conns.get(conn.pid).conn === conn) {
          conns.delete(conn.pid);
          if (conn.spec) { S.removeSpectator(state, conn.pid.slice(5)); broadcast(); return; }
          const p = state.players[conn.pid];
          if (p) { p.online = false; }
          broadcast();
        }
      });
    }
    function open() {
      peer = new Peer(PREFIX + code, { debug: 1 });
      peer.on('open', () => { tries = 0; opts.onStatus('Partie ouverte', 'ok'); broadcast(); maybeAnnounce(true); });
      peer.on('connection', onConn);
      peer.on('disconnected', () => { if (!closed) { opts.onStatus('Connexion au serveur de rencontre perdue, nouvelle tentative…', 'warn'); setTimeout(() => { try { peer.reconnect(); } catch (e) { /* ignore */ } }, 1500); } });
      peer.on('error', (err) => {
        if (err.type === 'unavailable-id' && tries < 8) {
          tries++; opts.onStatus('Code de partie encore occupé, nouvelle tentative…', 'warn');
          try { peer.destroy(); } catch (e) { /* ignore */ }
          setTimeout(open, 2500);
        } else if (err.type === 'peer-unavailable') {
          /* un client parti : rien à faire */
        } else opts.onStatus('Erreur réseau : ' + err.type, 'err');
      });
    }
    open();
    setTimeout(broadcast, 0);
    return {
      code, isHost: true,
      dispatch(a) { touch(); S.apply(state, ['start', 'toLobby', 'setLife', 'setMode', 'setMull', 'setStrict'].includes(a && a.type) ? opts.pid : viewPid, a, opts.pid); broadcast(); },
      // Mode solo (test) : un 2ᵉ joueur joué depuis cet ordinateur ; on passe de l'un à l'autre
      addLocal(name, color) {
        // Jusqu'à 4 sièges joués depuis cet appareil : on prend le premier identifiant libre
        if (state.phase === 'lobby' && state.order.length >= 4) return null;
        let pid = null;
        for (let k = 2; k <= 4; k++) { const c = opts.pid + '_' + k; if (!state.players[c]) { pid = c; break; } }
        if (!pid) return null;
        if (!S.addPlayer(state, pid, name)) return null;
        state.players[pid].local = true; state.players[pid].online = true; locals.add(pid);
        // Couleur du siège choisie à l'ajout (sinon le pseudo restait neutre sur les autres appareils)
        if (color) state.players[pid].color = String(color);
        broadcast(); return pid;
      },
      removeLocal() {
        if (state.phase === 'game') return;
        const pid = [...locals].filter((q) => q !== opts.pid).pop() || (opts.pid + '_2');
        if (!state.players[pid]) return;
        if (S.removePlayer) S.removePlayer(state, pid); else { state.order = state.order.filter((q) => q !== pid); delete state.players[pid]; }
        locals.delete(pid);
        viewPid = opts.pid; broadcast();
      },
      localPids() { return state.order.filter((q) => locals.has(q)); },
      // Réannoncer la salle tout de suite (changement d'illustration, de couleur…) au lieu d'attendre les 5 min
      announceNow() { try { maybeAnnounce(true); } catch (e) { /* pas encore prête */ } },
      // Vue pour un siège donné : permet à l'app de rafraîchir sans dépendre d'une diffusion
      viewFor(pid) { return S.viewFor(state, state.players[pid] ? pid : opts.pid); },
      setView(pid) {
        if (!state.players[pid]) return 'absent';
        // Un état repris (rechargement, partie sauvegardée) arrive parfois après la création : on relit
        // les sièges marqués locaux avant de décider, sinon le changement de vue est refusé à tort.
        for (const q of state.order) if (state.players[q] && state.players[q].local) locals.add(q);
        if (!locals.has(pid) && pid !== opts.pid) return 'pas_local';
        viewPid = pid; broadcast(); return 'ok';
      },
      get viewPid() { return viewPid; },
      shareDecks(list) { for (const [, c] of conns) if (c.conn.open) sendDecks(c.conn, list); },
      // keep = on s'en va pendant une partie : la salle reste reprenable (aucune annonce de fermeture,
      // sauvegarde intacte). Sans ça, quitter une partie la rendait introuvable et impossible à reprendre.
      close(keep) { closed = true; clearInterval(annEvery); clearTimeout(annTimer); if (!keep) announce({ code, closed: true }); try { peer.destroy(); } catch (e) { /* ignore */ } },
      forget() { forgotten = true; forgetSave(code); },
    };
  }

  function joinPair(opts) {
    const code = opts.code.toUpperCase().trim();
    let peer, conn, closed = false, db = {}, retry = 0, opened = false, reconnectT = null;
    function connect() {
      if (closed) return;
      if (conn && conn.open) return; // déjà connecté : pas de doublon
      clearTimeout(reconnectT); reconnectT = null;
      // Une seule tentative « courante » : si le filet de sécurité ou une erreur relance connect(),
      // l'ancienne connexion est remplacée. Sans cette identité, la fermeture de l'ancienne (que
      // l'hôte éjectait quand la nouvelle arrivait) redéclenchait une reconnexion en boucle : la
      // bulle « Connexion perdue, reconnexion… » clignotait indéfiniment.
      const c = peer.connect(PREFIX + code, { reliable: true });
      conn = c;
      c.on('open', () => {
        if (closed || c !== conn) { try { c.close(); } catch (e) { /* ignore */ } return; }
        retry = 0; opened = true; opts.onStatus('Connecté', 'ok');
        try { c.send({ t: 'hello', pid: opts.pid, name: opts.name, color: opts.color || '', spectator: !!opts.spectator }); } catch (e) { /* ignore */ }
      });
      c.on('data', (msg) => {
        if (!msg || c !== conn) return;
        if (msg.t === 'state') { if (msg.db) Object.assign(db, msg.db); opts.onState(msg.s, db); }
        else if (msg.t === 'libIdx' && MT.Lib) {
          try { c.send({ t: 'libIdx', idx: MT.Lib.index() }); } catch (e) { /* ignore */ }
          for (const d of MT.Lib.missingFor(msg.idx)) try { c.send({ t: 'libDecks', decks: [d] }); } catch (e) { /* ignore */ }
        } else if (msg.t === 'libDecks' && MT.Lib) MT.Lib.merge(msg.decks);
        else if (msg.t === 'error') { opts.onStatus(msg.msg, 'err'); }
        else if (msg.t === 'pid' && msg.pid && msg.pid !== opts.pid) { opts.pid = msg.pid; if (opts.onPid) opts.onPid(msg.pid); }
      });
      c.on('close', () => {
        if (closed || c !== conn) return; // ancienne connexion remplacée : ne pas relancer la boucle
        opened = false;
        opts.onStatus('Connexion perdue, reconnexion…', 'warn');
        clearTimeout(reconnectT);
        reconnectT = setTimeout(connect, Math.min(8000, 1000 * ++retry));
      });
    }
    peer = new Peer({ debug: 1 });
    peer.on('open', connect);
    // Filet de sécurité : toutes les 4 s, si la connexion n'est pas ouverte, on retente. Une erreur
    // d'un autre type (réseau, serveur) arrêtait sinon toute tentative et l'invité restait sur
    // « connexion en cours » même quand l'hôte finissait par ouvrir la salle.
    const watchdog = setInterval(() => {
      if (closed || opened) return;
      if (!(conn && conn.open)) { try { connect(); } catch (e) { /* ignore */ } }
    }, 4000);
    peer.on('error', (err) => {
      if (err.type === 'peer-unavailable') {
        // La salle peut être annoncée avant d'être ouverte (l'hôte crée encore sa partie) : on continue
        // d'attendre au lieu d'abandonner — l'invité entrait sinon dans une impasse (« ta propre salle »).
        retry++;
        opts.onStatus(retry > 3 ? "En attente de l'hôte…" : 'Connexion à la salle…', 'warn');
        clearTimeout(reconnectT);
        reconnectT = setTimeout(connect, Math.min(5000, 1000 + 700 * retry));
      } else if (err.type === 'disconnected' || err.type === 'network' || err.type === 'server-error') {
        opts.onStatus('Problème de connexion, nouvelle tentative…', 'warn');
        setTimeout(() => { try { peer.reconnect(); } catch (e) { /* ignore */ } }, 2000);
      } else opts.onStatus('Erreur réseau : ' + err.type, 'err');
    });
    return {
      code, isHost: false, spectator: !!opts.spectator,
      dispatch(a) { if (conn && conn.open) conn.send({ t: 'action', a }); else opts.onStatus('Pas connecté à l’hôte…', 'warn'); },
      shareDecks(list) { if (conn && conn.open) for (const d of list) try { conn.send({ t: 'libDecks', decks: [d] }); } catch (e) { /* ignore */ } },
      close() { closed = true; clearInterval(watchdog); clearTimeout(reconnectT); try { peer.destroy(); } catch (e) { /* ignore */ } },
    };
  }

  // ---------------------------------------------------------------------------
  // Salles « serveur maître » : le serveur tient l'état de la partie (HTTP + SSE).
  // Si le serveur n'expose pas /api/room (GitHub Pages, fichier local), on retombe
  // automatiquement sur l'ancien mode pair-à-pair ci-dessus.
  // ---------------------------------------------------------------------------
  function apiSalleDispo() {
    try {
      const x = new XMLHttpRequest();
      x.open('GET', '/api/health', false);
      x.send();
      if (x.status !== 200) return false;
      const j = JSON.parse(x.responseText || '{}');
      return !!(j && j.ok && j.salle);
    } catch (e) { return false; }
  }
  function xhrJsonSalle(method, url, body) {
    try {
      const x = new XMLHttpRequest();
      x.open(method, url, false);
      if (body !== undefined) x.setRequestHeader('Content-Type', 'application/json');
      x.send(body === undefined ? null : JSON.stringify(body));
      let j = null; try { j = JSON.parse(x.responseText || 'null'); } catch (e) { j = null; }
      return { status: x.status, j };
    } catch (e) { return { status: 0, j: null, err: e && e.message }; }
  }
  async function postSalle(url, body, keepalive) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store', keepalive: !!keepalive });
      let j = null; try { j = await r.json(); } catch (e) { j = null; }
      return { ok: r.ok, status: r.status, j };
    } catch (e) { return { ok: false, status: 0, j: null, err: e && e.message }; }
  }
  function urlSalle(code, action) { return '/api/room/' + encodeURIComponent(code) + (action ? '/' + action : ''); }

  function hostServeur(opts) {
    const code = String(opts.code || genCode()).toUpperCase();
    const S = MT.State;
    const state = opts.state || S.create();
    let locals = new Set([opts.pid]);
    for (const q of state.order || []) if (state.players[q] && state.players[q].local) locals.add(q);
    if (!(state.players && state.players[opts.pid])) S.addPlayer(state, opts.pid, opts.name, opts.color);
    state.hostPid = opts.pid;
    state.spectators = {};
    let cid = '', pid = opts.pid, viewPid = opts.pid, closed = false, es = null;
    let reconnectT = null, essais = 0, db = {}, dernierOrdre = (state.order || []).slice();
    let dernierEmi = 0, sallePerdue = false, repriseEnCours = null;
    let dernierRev = null, dernierPing = Date.now(), etatEnCours = false;
    const vues = {};
    const file = [];
    let chaine = Promise.resolve();

    function appliquer(rep) {
      const j = rep.j || {};
      cid = j.cid || cid;
      if (j.pid && j.pid !== pid) { pid = j.pid; opts.pid = pid; if (opts.onPid) opts.onPid(pid); }
      if (Array.isArray(j.locals)) locals = new Set(j.locals);
      if (j.viewPid) viewPid = j.viewPid;
      if (j.db) Object.assign(db, j.db);
      if (j.view) {
        const me = j.view.me || viewPid;
        vues[me] = j.view; dernierOrdre = j.view.order || dernierOrdre;
      }
      if (j.radio) { try { if (opts.onLive) opts.onLive('radio', j.radio); } catch (e) { /* ignore */ } }
      if (j.voice) { try { if (opts.onLive) opts.onLive('voice', { t: 'members', members: j.voice }); } catch (e) { /* ignore */ } }
      return true;
    }
    function fermerFlux() { if (es) { try { es.close(); } catch (e) { /* ignore */ } es = null; } }
    function ouvrirFlux() {
      if (closed || !cid) return;
      fermerFlux();
      dernierPing = Date.now();
      const ex = es = new EventSource(urlSalle(code, 'stream') + '?cid=' + encodeURIComponent(cid));
      ex.addEventListener('state', (ev) => {
        if (ex !== es) return; let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (!m || !m.s) return;
        if (m.emi && m.emi <= dernierEmi) return; // état en retard : ne pas réafficher une carte déjà partie
        if (m.emi) dernierEmi = m.emi;
        dernierPing = Date.now();
        if (typeof m.rev === 'number') dernierRev = m.rev;
        essais = 0;
        if (m.db) Object.assign(db, m.db);
        if (Array.isArray(m.locals)) locals = new Set(m.locals);
        if (m.viewPid) viewPid = m.viewPid;
        if (m.s.order) dernierOrdre = m.s.order;
        vues[m.s.me || viewPid] = m.s;
        opts.onState(m.s, db);
      });
      ex.addEventListener('ping', (ev) => {
        if (ex !== es) return;
        dernierPing = Date.now();
        let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m && typeof m.rev === 'number' && dernierRev !== null && m.rev > dernierRev) rafraichirEtat();
      });
      ex.addEventListener('libDecks', (ev) => { try { const m = JSON.parse(ev.data); if (MT.Lib && m && m.decks) MT.Lib.merge(m.decks); } catch (e) { /* ignore */ } });
      ex.addEventListener('radio', (ev) => { try { const m = JSON.parse(ev.data); if (opts.onLive) opts.onLive('radio', m); } catch (e) { /* ignore */ } });
      ex.addEventListener('voice', (ev) => { try { const m = JSON.parse(ev.data); if (opts.onLive) opts.onLive('voice', m); } catch (e) { /* ignore */ } });
      ex.addEventListener('closed', () => { if (ex !== es) return; fermerFlux(); try { if (opts.onLive) opts.onLive('closed'); } catch (e) { /* ignore */ } if (!closed) opts.onStatus('Cette salle a été fermée.', 'warn'); });
      ex.onopen = () => { if (ex === es) { essais = 0; opts.onStatus('Partie ouverte', 'ok'); } };
      ex.onerror = () => { if (ex !== es || closed) return; fermerFlux(); planifierReprise(); };
    }
    // Retour sur la page (autre appli, écran verrouillé, réseau revenu) : sur iPhone le flux SSE
    // peut rester muet sans déclencher d'erreur. On redemande l'état au serveur et on rouvre le flux.
    let resyncT = 0;
    const resync = () => {
      if (closed || sallePerdue) return;
      const now = Date.now(); if (now - resyncT < 2000) return; resyncT = now;
      rejoindre();
    };
    try {
      window.addEventListener('pageshow', (e) => { if (e.persisted) resync(); });
      window.addEventListener('online', resync);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') resync(); });
    } catch (e) { /* ignore */ }
    function rejoindre() {
      if (closed || sallePerdue) return Promise.resolve(false);
      if (repriseEnCours) return repriseEnCours;
      repriseEnCours = (async () => {
        const rep = await postSalle(urlSalle(code, 'join'), { pid, name: opts.name, color: opts.color, host: true, viewPid });
        if (closed) return false;
        if (!rep.ok || !rep.j) {
          if (rep.status === 404) { sallePerdue = true; opts.onStatus('Cette salle n’existe plus sur le serveur.', 'err'); }
          return false;
        }
        appliquer(rep); dernierEmi = 0; dernierRev = null; dernierPing = Date.now(); optStatut('Partie ouverte');
        ouvrirFlux();
        try { opts.onState(rep.j.view, db); } catch (e) { /* ignore */ }
        return true;
      })().finally(() => { repriseEnCours = null; });
      return repriseEnCours;
    }
    // Chien de garde : le flux SSE est vivant s'il envoie une balise toutes les 2 s. Sans nouvelle
    // pendant 8 s (flux muet du navigateur), on redemande l'état et on rouvre le flux.
    const chien = setInterval(() => {
      if (closed || !cid) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (Date.now() - dernierPing > 8000) { dernierPing = Date.now(); rejoindre(); }
    }, 3000);
    function planifierReprise() {
      if (closed || reconnectT || sallePerdue) return;
      const delai = Math.min(6000, 600 + 600 * (++essais));
      if (essais > 1) opts.onStatus('Connexion au serveur perdue, reconnexion…', 'warn');
      reconnectT = setTimeout(() => {
        reconnectT = null; if (closed) return;
        rejoindre().then((ok) => { if (!ok && !closed && !sallePerdue) planifierReprise(); });
      }, delai);
    }
    function optStatut(t) { try { opts.onStatus(t, 'ok'); } catch (e) { /* ignore */ } }
    let annoncee = false;
    function statutOk() { if (!annoncee) { annoncee = true; try { opts.onStatus('Partie ouverte', 'ok'); } catch (e) { /* ignore */ } } }
    function appliquerEtat(m) {
      if (!m || !m.s) return;
      if (m.emi && m.emi <= dernierEmi) return; // état en retard : ne pas réafficher une carte déjà partie
      if (m.emi) dernierEmi = m.emi;
      if (typeof m.rev === 'number') dernierRev = m.rev;
      if (m.db) Object.assign(db, m.db);
      if (Array.isArray(m.locals)) locals = new Set(m.locals);
      if (m.viewPid) viewPid = m.viewPid;
      if (m.s.order) dernierOrdre = m.s.order;
      vues[m.s.me || viewPid] = m.s;
      try { opts.onState(m.s, db); } catch (e) { /* ignore */ }
    }
    async function rafraichirEtat() {
      if (closed || !cid || etatEnCours) return;
      etatEnCours = true;
      try {
        const r = await fetch(urlSalle(code, 'etat') + '?cid=' + encodeURIComponent(cid), { cache: 'no-store' });
        let j = null; try { j = await r.json(); } catch (e) { j = null; }
        if (closed) return;
        if (r.ok && j && j.ok && j.s) { appliquerEtat(j); return; }
        if (r.status === 403 || r.status === 404) { if (!sallePerdue) rejoindre(); }
      } catch (e) { /* réseau : le chien de garde reprend */ }
      finally { etatEnCours = false; }
    }
    function envoyerAction(a, aView) {
      chaine = chaine.then(async () => {
        let rep = await postSalle(urlSalle(code, 'action'), { cid, viewPid: aView, a });
        if (rep && !rep.ok && rep.j && /session de salle (expirée|inconnue)/.test(String(rep.j.err || ''))) {
          // Session perdue côté serveur (redémarrage, longue coupure) : on se reconnecte
          // et on renvoie l'action une seule fois, pour ne pas la perdre.
          if (reconnectT) { clearTimeout(reconnectT); reconnectT = null; }
          const ok = await rejoindre();
          if (ok && cid && !closed) rep = await postSalle(urlSalle(code, 'action'), { cid, viewPid: aView, a });
        }
        if (closed || !rep) return;
        if (!rep.ok) {
          if (rep.status === 0) { opts.onStatus('Serveur injoignable, action non envoyée.', 'warn'); planifierReprise(); }
          else if (rep.j && rep.j.err) opts.onStatus(rep.j.err, 'warn');
          if (opts.onRefus) opts.onRefus(a, (rep.j && rep.j.err) || '');
        } else if (rep.j && rep.j.s) appliquerEtat(rep.j);
      }).catch(() => { /* ignore */ });
    }
    function viderFile() { while (file.length) { const it = file.shift(); envoyerAction(it.a, it.v); } }

    (async () => {
      // Reprise : la salle existe déjà sur le serveur (souvent en mémoire ou en base).
      // On la rejoint d'abord avec la petite requête « join » (comme un client qui se reconnecte),
      // au lieu de renvoyer tout l'état par POST /api/room : plus rapide et sûr sur téléphone.
      // Si le serveur ne la connaît plus (404), on la recrée avec l'état complet.
      let rep = await postSalle(urlSalle(code, 'join'), { pid: opts.pid, name: opts.name, color: opts.color, host: true, viewPid: opts.pid });
      if (rep.status === 404) rep = await postSalle('/api/room', { code, state, pid: opts.pid, name: opts.name, color: opts.color, locals: [...locals] });
      if (closed) return;
      if (rep.status === 0) { opts.onStatus('Serveur injoignable : impossible d’ouvrir la salle.', 'err'); return; }
      if (!rep.ok || !rep.j) { opts.onStatus((rep.j && rep.j.err) || 'Impossible d’ouvrir la salle.', 'err'); return; }
      appliquer(rep); statutOk(); ouvrirFlux();
      try { opts.onState(rep.j.view, db); } catch (e) { /* ignore */ }
      annoncee = true;
      viderFile();
    })();

    return {
      code, isHost: true, serveur: true,
      dispatch(a) {
        if (closed) return;
        const aView = viewPid;
        if (!cid) { file.push({ a, v: aView }); return; }
        envoyerAction(a, aView);
      },
      addLocal(name, color) {
        if (closed || !cid) return null;
        const rep = xhrJsonSalle('POST', urlSalle(code, 'local'), { cid, op: 'add', name, color });
        if (rep.j && rep.j.ok) { if (Array.isArray(rep.j.locals)) locals = new Set(rep.j.locals); return rep.j.pid; }
        return null;
      },
      removeLocal() {
        if (closed || !cid) return;
        const rep = xhrJsonSalle('POST', urlSalle(code, 'local'), { cid, op: 'remove' });
        if (rep.j && rep.j.ok) { if (Array.isArray(rep.j.locals)) locals = new Set(rep.j.locals); if (rep.j.viewPid) viewPid = rep.j.viewPid; }
      },
      localPids() { return (dernierOrdre || []).filter((q) => locals.has(q)); },
      announceNow() { if (!closed && cid) postSalle(urlSalle(code, 'annonce'), { cid }).catch(() => {}); },
      viewFor(q) { return vues[q] || null; },
      setView(q) {
        if (closed || !cid) return 'absent';
        const rep = xhrJsonSalle('POST', urlSalle(code, 'view'), { cid, pid: q });
        const j = rep.j;
        if (j && j.ok) {
          viewPid = j.viewPid || q; if (Array.isArray(j.locals)) locals = new Set(j.locals);
          if (j.view) { vues[q] = j.view; dernierOrdre = j.view.order || dernierOrdre; }
          if (j.view) appliquerEtat({ s: j.view, locals: j.locals, viewPid });
          return 'ok';
        }
        return (j && j.code) || 'absent';
      },
      get viewPid() { return viewPid; },
      get cid() { return cid; },
      live(body) { if (closed || !cid) return Promise.resolve({ ok: false }); return postSalle(urlSalle(code, 'live'), Object.assign({ cid }, body)); },
      shareDecks(list) { if (!closed && cid) postSalle(urlSalle(code, 'decks'), { cid, decks: list }).catch(() => {}); },
      close(keep) {
        if (closed) return; closed = true;
        fermerFlux(); clearTimeout(reconnectT); clearInterval(chien);
        if (cid) { try { fetch(urlSalle(code, 'leave'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cid, keep: !!keep }), keepalive: true }); } catch (e) { /* ignore */ } }
      },
      forget() {
        closed = true; // stoppe les reprises en attente et les écouteurs (pageshow, online, visibilité)
        const c = cid; cid = '';
        fermerFlux(); clearTimeout(reconnectT); clearInterval(chien);
        if (c) { try { fetch(urlSalle(code) + '?cid=' + encodeURIComponent(c), { method: 'DELETE', keepalive: true }); } catch (e) { /* ignore */ } }
        try { forgetSave(code); } catch (e) { /* ignore */ }
      },
    };
  }

  function joinServeur(opts) {
    const code = String(opts.code || '').toUpperCase().trim();
    let cid = '', pid = opts.pid, closed = false, es = null, reconnectT = null, essais = 0;
    let db = {}, viewPid = pid, estHote = false, dernierOrdre = [];
    let dernierEmi = 0;
    let dernierRev = null, dernierPing = Date.now(), etatEnCours = false;
    const views = {};
    let locals = new Set();
    const file = [];
    let chaine = Promise.resolve();
    let reconnexionEnCours = null;
    function fermerFlux() { if (es) { try { es.close(); } catch (e) { /* ignore */ } es = null; } }
    function ouvrirFlux() {
      if (closed || !cid) return;
      fermerFlux();
      dernierPing = Date.now();
      const ex = es = new EventSource(urlSalle(code, 'stream') + '?cid=' + encodeURIComponent(cid));
      ex.addEventListener('state', (ev) => {
        if (ex !== es) return; let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (!m || !m.s) return;
        if (m.emi && m.emi <= dernierEmi) return; // état en retard : ne pas réafficher une carte déjà partie
        if (m.emi) dernierEmi = m.emi;
        dernierPing = Date.now();
        if (typeof m.rev === 'number') dernierRev = m.rev;
        essais = 0;
        if (m.db) Object.assign(db, m.db);
        if (m.viewPid) viewPid = m.viewPid;
        if (m.s.order) dernierOrdre = m.s.order;
        views[m.s.me || viewPid] = m.s;
        if (estHote) { if (Array.isArray(m.locals)) locals = new Set(m.locals); }
        opts.onState(m.s, db);
      });
      ex.addEventListener('ping', (ev) => {
        if (ex !== es) return;
        dernierPing = Date.now();
        let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m && typeof m.rev === 'number' && dernierRev !== null && m.rev > dernierRev) rafraichirEtat();
      });
      ex.addEventListener('libDecks', (ev) => { try { const m = JSON.parse(ev.data); if (MT.Lib && m && m.decks) MT.Lib.merge(m.decks); } catch (e) { /* ignore */ } });
      ex.addEventListener('radio', (ev) => { try { const m = JSON.parse(ev.data); if (opts.onLive) opts.onLive('radio', m); } catch (e) { /* ignore */ } });
      ex.addEventListener('voice', (ev) => { try { const m = JSON.parse(ev.data); if (opts.onLive) opts.onLive('voice', m); } catch (e) { /* ignore */ } });
      ex.addEventListener('closed', () => { if (ex !== es) return; fermerFlux(); try { if (opts.onLive) opts.onLive('closed'); } catch (e) { /* ignore */ } if (!closed) opts.onStatus('Cette salle a été fermée.', 'warn'); });
      ex.onopen = () => { if (ex === es) { essais = 0; opts.onStatus('Connecté', 'ok'); } };
      ex.onerror = () => {
        if (ex !== es || closed) return; fermerFlux();
        if (reconnectT) return;
        essais++;
        if (essais === 2) opts.onStatus('Connexion perdue, reconnexion…', 'warn');
        reconnectT = setTimeout(() => { reconnectT = null; if (!closed) connecter(false); }, Math.min(6000, 700 + 600 * essais));
      };
    }
    function viderFile() { while (file.length) { const a = file.shift(); envoyerAction(a); } }
    function envoyerAction(a) {
      if (!cid) { file.push(a); return; }
      chaine = chaine.then(async () => {
        let rep = await postSalle(urlSalle(code, 'action'), { cid, a });
        if (rep && !rep.ok && rep.j && /session de salle (expirée|inconnue)/.test(String(rep.j.err || ''))) {
          // Le serveur ne connaît plus cette session (redémarrage, longue coupure) : on se
          // reconnecte et on renvoie l'action une seule fois, pour ne pas la perdre.
          const ok = await reconnecter();
          if (ok && cid && !closed) rep = await postSalle(urlSalle(code, 'action'), { cid, a });
        }
        if (closed || !rep) return;
        if (!rep.ok) {
          if (rep.status === 0) opts.onStatus('Connexion perdue, l’action n’a pas été envoyée.', 'warn');
          else if (rep.j && rep.j.err) opts.onStatus(rep.j.err, 'warn');
          if (opts.onRefus) opts.onRefus(a, (rep.j && rep.j.err) || '');
        } else if (rep.j && rep.j.s) appliquerEtat(rep.j);
      }).catch(() => { /* ignore */ });
    }
    function appliquerEtat(m) {
      if (!m || !m.s) return;
      if (m.emi && m.emi <= dernierEmi) return; // état en retard : ne pas réafficher une carte déjà partie
      if (m.emi) dernierEmi = m.emi;
      if (typeof m.rev === 'number') dernierRev = m.rev;
      if (m.db) Object.assign(db, m.db);
      if (m.viewPid) viewPid = m.viewPid;
      if (m.s.order) dernierOrdre = m.s.order;
      views[m.s.me || viewPid] = m.s;
      if (estHote) { if (Array.isArray(m.locals)) locals = new Set(m.locals); }
      try { opts.onState(m.s, db); } catch (e) { /* ignore */ }
    }
    async function rafraichirEtat() {
      if (closed || !cid || etatEnCours) return;
      etatEnCours = true;
      try {
        const r = await fetch(urlSalle(code, 'etat') + '?cid=' + encodeURIComponent(cid), { cache: 'no-store' });
        let j = null; try { j = await r.json(); } catch (e) { j = null; }
        if (closed) return;
        if (r.ok && j && j.ok && j.s) { appliquerEtat(j); return; }
        if (r.status === 403 || r.status === 404) reconnecter();
      } catch (e) { /* réseau : le chien de garde reprend */ }
      finally { etatEnCours = false; }
    }
    function reconnecter() {
      if (closed) return Promise.resolve(false);
      if (reconnexionEnCours) return reconnexionEnCours;
      if (reconnectT) { clearTimeout(reconnectT); reconnectT = null; }
      reconnexionEnCours = connecter(false).finally(() => { reconnexionEnCours = null; });
      return reconnexionEnCours;
    }
    async function connecter(initial) {
      if (closed) return false;
      const rep = await postSalle(urlSalle(code, 'join'), { pid, name: opts.name, color: opts.color, spectator: !!opts.spectator, host: false, viewPid });
      if (closed) return false;
      if (!rep.ok || !rep.j) {
        if (rep.status === 404 || rep.status === 409) {
          opts.onStatus((rep.j && rep.j.err) || (rep.status === 404 ? 'Cette salle n’existe plus.' : 'Connexion impossible.'), 'err');
          return false;
        }
        if (initial) opts.onStatus('Connexion à la salle…', 'warn');
        if (reconnectT) return false;
        essais++; reconnectT = setTimeout(() => { reconnectT = null; if (!closed) connecter(false); }, Math.min(6000, 800 + 600 * essais));
        return false;
      }
      const j = rep.j;
      if (j.pid && j.pid !== pid) { pid = j.pid; opts.pid = pid; if (opts.onPid) opts.onPid(pid); }
      if (j.viewPid) viewPid = j.viewPid;
      cid = j.cid;
      essais = 0;
      dernierEmi = 0;
      dernierRev = null;
      dernierPing = Date.now();
      estHote = !!j.isHost;
      if (j.db) Object.assign(db, j.db);
      if (estHote) {
        if (Array.isArray(j.locals)) locals = new Set(j.locals);
        if (j.view) { views[j.view.me || pid] = j.view; dernierOrdre = j.view.order || dernierOrdre; }
      }
      if (initial) opts.onStatus('Connecté', 'ok');
      if (j.radio) { try { if (opts.onLive) opts.onLive('radio', j.radio); } catch (e) { /* ignore */ } }
      if (j.voice) { try { if (opts.onLive) opts.onLive('voice', { t: 'members', members: j.voice }); } catch (e) { /* ignore */ } }
      ouvrirFlux();
      if (j.view) opts.onState(j.view, db);
      viderFile();
      return true;
    }
    // Retour sur la page (autre appli, écran verrouillé, réseau revenu) : sur iPhone le flux SSE
    // peut rester muet sans déclencher d'erreur. On redemande l'état au serveur et on rouvre le flux.
    try {
      let resyncT = 0;
      const resync = () => {
        if (closed) return;
        const now = Date.now(); if (now - resyncT < 2000) return; resyncT = now;
        reconnecter();
      };
      window.addEventListener('pageshow', (e) => { if (e.persisted) resync(); });
      window.addEventListener('online', resync);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') resync(); });
    } catch (e) { /* ignore */ }
    // Chien de garde : le flux SSE est vivant s'il envoie une balise toutes les 2 s. Sans nouvelle
    // pendant 8 s (flux muet du navigateur), on redemande l'état et on rouvre le flux.
    const chien = setInterval(() => {
      if (closed || !cid) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (Date.now() - dernierPing > 8000) { dernierPing = Date.now(); reconnecter(); }
    }, 3000);
    connecter(true);
    return {
      code, serveur: true, get isHost() { return estHote; }, get spectator() { return !!opts.spectator; },
      dispatch(a) { if (closed) return; envoyerAction(a); },
      addLocal(name, color) {
        if (closed || !cid || !estHote) return null;
        const rep = xhrJsonSalle('POST', urlSalle(code, 'local'), { cid, op: 'add', name, color });
        if (rep.j && rep.j.ok) { if (Array.isArray(rep.j.locals)) locals = new Set(rep.j.locals); return rep.j.pid; }
        return null;
      },
      removeLocal() {
        if (closed || !cid || !estHote) return;
        const rep = xhrJsonSalle('POST', urlSalle(code, 'local'), { cid, op: 'remove' });
        if (rep.j && rep.j.ok) { if (Array.isArray(rep.j.locals)) locals = new Set(rep.j.locals); if (rep.j.viewPid) viewPid = rep.j.viewPid; }
      },
      localPids() { return estHote ? (dernierOrdre || []).filter((q) => locals.has(q)) : []; },
      announceNow() { if (!closed && cid && estHote) postSalle(urlSalle(code, 'annonce'), { cid }).catch(() => {}); },
      viewFor(q) { return views[q] || null; },
      setView(q) {
        if (closed || !cid || !estHote) return 'absent';
        const rep = xhrJsonSalle('POST', urlSalle(code, 'view'), { cid, pid: q });
        const j = rep.j;
        if (j && j.ok) {
          viewPid = j.viewPid || q; if (Array.isArray(j.locals)) locals = new Set(j.locals);
          if (j.view) { views[q] = j.view; dernierOrdre = j.view.order || dernierOrdre; }
          if (j.view) appliquerEtat({ s: j.view, locals: j.locals, viewPid });
          return 'ok';
        }
        return (j && j.code) || 'absent';
      },
      get viewPid() { return viewPid; },
      get cid() { return cid; },
      live(body) { if (closed || !cid) return Promise.resolve({ ok: false }); return postSalle(urlSalle(code, 'live'), Object.assign({ cid }, body)); },
      shareDecks(list) { if (!closed && cid) postSalle(urlSalle(code, 'decks'), { cid, decks: list }).catch(() => {}); },
      close() {
        if (closed) return; closed = true;
        fermerFlux(); clearTimeout(reconnectT); clearInterval(chien);
        if (cid) { try { fetch(urlSalle(code, 'leave'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cid, keep: true }), keepalive: true }); } catch (e) { /* ignore */ } }
      },
      forget() {
        closed = true; // stoppe les reprises en attente et les écouteurs (pageshow, online, visibilité)
        const c = cid; cid = '';
        fermerFlux(); clearTimeout(reconnectT); clearInterval(chien);
        if (c) { try { fetch(urlSalle(code) + '?cid=' + encodeURIComponent(c), { method: 'DELETE', keepalive: true }); } catch (e) { /* ignore */ } }
        try { forgetSave(code); } catch (e) { /* ignore */ }
      },
    };
  }

  function host(opts) { return apiSalleDispo() ? hostServeur(opts) : hostPair(opts); }
  function join(opts) { return apiSalleDispo() ? joinServeur(opts) : joinPair(opts); }

  // Parties sauvegardées chez l'hôte (plusieurs), gardées 14 jours : on peut les reprendre le lendemain.
  const SAVES_KEY = 'mt.hostsaves', KEEP = 14 * 864e5;
  // Salles supprimées (vues passer en « fermée ») : cet appareil ne doit plus jamais repousser sa
  // copie locale au serveur, sinon la salle supprimée revient à la première actualisation.
  const CLOSED_KEY = 'mt.fermees', CLOSED_KEEP = 30 * 864e5;
  function fermees() {
    try { const x = JSON.parse(localStorage.getItem(CLOSED_KEY) || '{}'); return x && typeof x === 'object' ? x : {}; } catch (e) { return {}; }
  }
  function noterFermee(code) {
    const c = String(code || '').toUpperCase(); if (!c) return;
    try {
      const x = fermees(); x[c] = Date.now();
      const garde = {};
      for (const [k, t] of Object.entries(x)) if (Date.now() - t < CLOSED_KEEP) garde[k] = t;
      localStorage.setItem(CLOSED_KEY, JSON.stringify(garde));
    } catch (e) { /* stockage plein : le nettoyage local suffit */ }
  }
  function readSaves() {
    let all = {};
    try { all = JSON.parse(localStorage.getItem(SAVES_KEY)) || {}; } catch (e) { all = {}; }
    try { // ancienne sauvegarde unique
      const old = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (old && old.code && old.state) {
        if (!all[old.code]) all[old.code] = old;
        localStorage.setItem(SAVES_KEY, JSON.stringify(all));
        localStorage.removeItem(SAVE_KEY);
      }
    } catch (e) { /* ignore */ }
    for (const k of Object.keys(all)) if (!all[k] || !all[k].state || Date.now() - all[k].t > KEEP) delete all[k];
    return all;
  }
  function writeSaves(all) {
    const list = Object.values(all).sort((a, b) => b.t - a.t).slice(0, 10);
    const out = {}; for (const x of list) out[x.code] = x;
    try { localStorage.setItem(SAVES_KEY, JSON.stringify(out)); } catch (e) { /* plein : on garde les plus récentes */
      try { localStorage.setItem(SAVES_KEY, JSON.stringify(Object.fromEntries(list.slice(0, 3).map((x) => [x.code, x])))); } catch (e2) { /* ignore */ }
    }
  }
  function writeSave(code, entry) { const all = readSaves(); all[code] = entry; writeSaves(all); }
  // Partie supprimée : on l'annonce fermée, sinon elle resterait affichée dans « Parties en cours » quelques minutes
  function forgetSave(code) {
    const cle = String(code || '').toUpperCase();
    const effacer = () => {
      const all = readSaves(); delete all[code]; delete all[cle]; writeSaves(all);
      announce({ code: cle, closed: true, deleted: true });
    };
    if (MT.Srv && MT.Srv.oublier) {
      return Promise.resolve(MT.Srv.oublier(code)).then((ok) => {
        if (ok === false) return false; // refus du serveur (pas l'hôte) : on ne touche à rien
        effacer();
        return true;
      }).catch(() => { effacer(); return true; });
    }
    effacer();
    return Promise.resolve(true);
  }
  // Oublier les salles notées « supprimées depuis un autre appareil » (bouton « Tout réafficher »)
  function oublierFermees() { try { localStorage.removeItem(CLOSED_KEY); } catch (e) { /* stockage refusé */ } }
  function savedGames() {
    // Trois sources : le stockage de cet appareil, la liste des parties gardées par le serveur
    // (même code vu depuis un autre ordinateur) et les états déjà rapatriés.
    const parCode = new Map();
    const cle = (c) => String(c || '').toUpperCase();
    for (const s of ((MT.Srv && MT.Srv.liste) ? MT.Srv.liste() : [])) {
      if (!cle(s.code)) continue;
      // pl = commandants annoncés par le serveur : sans eux, un appareil qui n'a jamais ouvert la
      // partie n'affiche pas les pastilles (c'était le cas de l'iPhone).
      parCode.set(cle(s.code), { code: cle(s.code), t: s.t, host: s.host, players: s.players, phase: s.phase, turn: s.turn, pl: s.pl || null, srv: true });
    }
    for (const e of ((MT.Srv && MT.Srv.etats) ? MT.Srv.etats() : [])) {
      if (!cle(e.code)) continue;
      parCode.set(cle(e.code), Object.assign(parCode.get(cle(e.code)) || {}, e, { code: cle(e.code) }));
    }
    for (const g of Object.values(readSaves())) {
      if (!cle(g.code)) continue;
      const cur = parCode.get(cle(g.code));
      // Le serveur peut avoir une version plus récente (partie continuée sur un autre appareil) :
      // on garde alors ses métadonnées et sa date, MAIS l'état local reste disponible — sans lui la
      // liste ne savait plus afficher les pastilles de commandant des joueurs.
      const m = Object.assign({}, cur || {}, g, { code: cle(g.code) });
      if (cur && ((cur.t || 0) > (g.t || 0) || (cur.phase === 'game' && g.phase !== 'game'))) {
        m.t = cur.t || m.t; m.phase = cur.phase || m.phase;
        // Le serveur fait foi : l'état local périmé (resté au salon, autre onglet) ne doit ni
        // s'afficher comme la partie ni être relancé — « Reprendre » rapatrie l'état du serveur.
        // Les pastilles de commandant viennent de pl (métadonnées serveur) ; sans état local, la
        // liste affiche donc la vraie phase de la partie et non le vieux salon.
        m.srvNewer = true;
        m.state = cur.state || null;
      }
      parCode.set(cle(g.code), m);
    }
    return [...parCode.values()].sort((a, b) => (b.t || 0) - (a.t || 0));
  }
  function savedHost(code) { const all = savedGames(); return code ? all.find((x) => x.code === code) || null : all[0] || null; }

  MT.Net = { host, join, serveur: apiSalleDispo, savedHost, savedGames, forgetSave, genCode, listRooms, closeRoom, subscribeRooms, fermees, oublierFermees };

  // Sauvegardes gardées par le serveur (parties jouées depuis un autre ordinateur) : en tâche de fond
  if (MT.Srv && MT.Srv.charger) MT.Srv.charger().catch(() => { /* hors ligne */ });
})();
