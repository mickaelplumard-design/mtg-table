// Réseau pair à pair (PeerJS / WebRTC). L'hôte garde l'état et l'envoie à chacun.
(function () {
  const MT = (window.MT = window.MT || {});
  const PREFIX = 'mtgtable-fr-v1-';
  const SAVE_KEY = 'mt.hostsave';

  function genCode() {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = ''; const r = new Uint32Array(5); crypto.getRandomValues(r);
    for (const x of r) s += A[x % A.length];
    return s;
  }

  // opts: {code?, pid, name, state?, onState(view, db), onStatus(text, kind)}
  function host(opts) {
    const code = opts.code || genCode();
    const S = MT.State;
    const state = opts.state || S.create();
    const conns = new Map(); // pid -> {conn, sent:Set}
    let peer, tries = 0, saveTimer = null, closed = false;
    S.addPlayer(state, opts.pid, opts.name);
    state.hostPid = opts.pid;

    function save() {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => { try { localStorage.setItem(SAVE_KEY, JSON.stringify({ code, state, t: Date.now() })); } catch (e) { /* ignore */ } }, 300);
    }
    function dbDelta(sent) {
      const d = {}; let any = false;
      for (const k in state.db) if (!sent.has(k)) { d[k] = state.db[k]; sent.add(k); any = true; }
      return any ? d : null;
    }
    function broadcast() {
      for (const [pid, c] of conns) {
        if (!c.conn.open) continue;
        try { c.conn.send({ t: 'state', s: S.viewFor(state, pid), db: dbDelta(c.sent) }); } catch (e) { console.warn(e); }
      }
      opts.onState(S.viewFor(state, opts.pid), state.db);
      save();
    }
    const Lib = MT.Lib;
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
          if (Lib) try { conn.send({ t: 'libIdx', idx: Lib.index() }); } catch (e) { /* ignore */ }
          const pid = String(msg.pid).slice(0, 40);
          if (!S.addPlayer(state, pid, String(msg.name || 'Joueur').slice(0, 30))) { conn.send({ t: 'error', msg: 'La partie est pleine.' }); return; }
          const old = conns.get(pid);
          if (old && old.conn !== conn) try { old.conn.close(); } catch (e) { /* ignore */ }
          conns.set(pid, { conn, sent: new Set() });
          conn.pid = pid;
          broadcast();
        } else if (msg.t === 'action' && conn.pid) {
          S.apply(state, conn.pid, msg.a, opts.pid);
          broadcast();
        }
      });
      conn.on('close', () => {
        if (conn.pid && conns.get(conn.pid) && conns.get(conn.pid).conn === conn) {
          conns.delete(conn.pid);
          const p = state.players[conn.pid];
          if (p) { p.online = false; }
          broadcast();
        }
      });
    }
    function open() {
      peer = new Peer(PREFIX + code, { debug: 1 });
      peer.on('open', () => { tries = 0; opts.onStatus('Partie ouverte', 'ok'); broadcast(); });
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
      dispatch(a) { S.apply(state, opts.pid, a, opts.pid); broadcast(); },
      shareDecks(list) { for (const [, c] of conns) if (c.conn.open) sendDecks(c.conn, list); },
      close() { closed = true; try { peer.destroy(); } catch (e) { /* ignore */ } },
      forget() { localStorage.removeItem(SAVE_KEY); },
    };
  }

  function join(opts) {
    const code = opts.code.toUpperCase().trim();
    let peer, conn, closed = false, db = {}, retry = 0;
    function connect() {
      if (closed) return;
      conn = peer.connect(PREFIX + code, { reliable: true });
      conn.on('open', () => { retry = 0; opts.onStatus('Connecté', 'ok'); conn.send({ t: 'hello', pid: opts.pid, name: opts.name }); });
      conn.on('data', (msg) => {
        if (!msg) return;
        if (msg.t === 'state') { if (msg.db) Object.assign(db, msg.db); opts.onState(msg.s, db); }
        else if (msg.t === 'libIdx' && MT.Lib) {
          try { conn.send({ t: 'libIdx', idx: MT.Lib.index() }); } catch (e) { /* ignore */ }
          for (const d of MT.Lib.missingFor(msg.idx)) try { conn.send({ t: 'libDecks', decks: [d] }); } catch (e) { /* ignore */ }
        } else if (msg.t === 'libDecks' && MT.Lib) MT.Lib.merge(msg.decks);
        else if (msg.t === 'error') { opts.onStatus(msg.msg, 'err'); }
      });
      conn.on('close', () => { if (!closed) { opts.onStatus('Connexion perdue, reconnexion…', 'warn'); setTimeout(connect, Math.min(8000, 1000 * ++retry)); } });
    }
    peer = new Peer({ debug: 1 });
    peer.on('open', connect);
    peer.on('error', (err) => {
      if (err.type === 'peer-unavailable') {
        opts.onStatus(retry > 0 ? "L'hôte est injoignable, nouvelle tentative…" : 'Partie introuvable : vérifie le code (ou attends que l’hôte la rouvre)…', 'warn');
        setTimeout(connect, Math.min(8000, 2000 * ++retry));
      } else if (err.type === 'disconnected' || err.type === 'network' || err.type === 'server-error') {
        opts.onStatus('Problème de connexion, nouvelle tentative…', 'warn');
        setTimeout(() => { try { peer.reconnect(); } catch (e) { /* ignore */ } }, 2000);
      } else opts.onStatus('Erreur réseau : ' + err.type, 'err');
    });
    return {
      code, isHost: false,
      dispatch(a) { if (conn && conn.open) conn.send({ t: 'action', a }); else opts.onStatus('Pas connecté à l’hôte…', 'warn'); },
      shareDecks(list) { if (conn && conn.open) for (const d of list) try { conn.send({ t: 'libDecks', decks: [d] }); } catch (e) { /* ignore */ } },
      close() { closed = true; try { peer.destroy(); } catch (e) { /* ignore */ } },
    };
  }

  function savedHost() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { return null; } }

  MT.Net = { host, join, savedHost, genCode };
})();
