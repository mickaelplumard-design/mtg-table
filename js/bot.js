// js/bot.js — v0 : joueur automatique minimal.
// NE TOUCHE PAS au moteur : ce fichier ne fait qu'ENUMERER les actions legales
// (castCheck / activateCheck du moteur) et REPONDRE aux questions du moteur
// (s.choices) comme le ferait un joueur. Aucune modification de rules.js/state.js/app.js.
(function () {
  const MT = (window.MT = window.MT || {});
  const Bot = (MT.Bot = MT.Bot || {});
  const R = () => MT.Rules || {};
  const St = () => MT.State._;

  // Toute carte/zone : on reste defensif, le bot ne doit jamais faire planter la partie.
  const safe = (fn, dflt) => { try { return fn(); } catch (e) { return dflt; } };

  // ---------------------------------------------------------------- actions
  // Liste ce que le joueur peut faire MAINTENANT : jouer un terrain, lancer un sort, activer une capacite.
  Bot.actions = function (s, pid) {
    const out = [];
    const P = s.players[pid]; if (!P) return out;
    const hand = (P.zones.hand || []).map((id) => s.cards[id]).filter(Boolean);

    for (const c of hand) {
      const d = s.db[c.key] || s.db[c.copyOf] || {};
      const isLand = safe(() => R().isType ? R().isType(s, c, 'Land') : /\bLand\b/.test(String(d.type || '')), false);
      if (isLand) { out.push({ type: 'play', id: c.id, card: c }); continue; }
      const r = safe(() => (R().castCheck ? R().castCheck(s, pid, c.id) : null), null);
      if (r && r.ok !== false) {
        // plusieurs facons de lancer (alternatives) : on garde la premiere
        const way = r.ways && r.ways.length ? r.ways[0] : null;
        out.push({ type: 'cast', id: c.id, card: c, alt: way && way.alt, free: !!(way && way.free) });
      }
    }

    // capacites activees des permanents
    const bf = (P.zones.battlefield || []).map((id) => s.cards[id]).filter(Boolean);
    for (const c of bf) {
      for (let idx = 0; idx < 3; idx++) {
        const r = safe(() => (R().activateCheck ? R().activateCheck(s, pid, c.id, idx) : null), null);
        if (r && r.ok !== false) out.push({ type: 'activate', id: c.id, idx, card: c });
      }
    }
    return out;
  };

  // ------------------------------------------------------------------ reply
  // Repond a la premiere question en attente pour ce joueur, comme le ferait l'interface.
  Bot.reply = function (s, pid) {
    const chs = (s.choices || []).filter((ch) => ch.pid === pid);
    const ch = chs[0]; if (!ch) return null;
    const pick = (id) => ({ type: 'choose', cid: ch.cid, id });
    const val = (v) => ({ type: 'choose', cid: ch.cid, value: v });

    // cout a payer : sacrifier / defausser (kind 'sacrifice', 'discard'...)
    if (ch.kind === 'sacrifice' || ch.kind === 'discard' || ch.filter) {
      const P = s.players[pid];
      const zone = ch.kind === 'discard' ? 'hand' : 'battlefield';
      const f = String(ch.filter || '').trim();
      const okType = (c) => {
        if (!f) return true;
        const t = f.charAt(0).toUpperCase() + f.slice(1);
        return safe(() => (R().isType ? R().isType(s, c, t) : true), true);
      };
      const pool = ((P.zones[zone] || []).map((id) => s.cards[id]).filter(Boolean)).filter(okType);
      if (pool.length) return pick(pool[0].id);
    }
    // choix d'une carte sur le champ de bataille (askPick)
    if (ch.kind === 'pickBf') {
      const P = s.players[pid];
      const pool = (P.zones[(ch.zone || 'battlefield')] || []).map((id) => s.cards[id]).filter((c) => c && safe(() => ch.ok(c), false));
      if (pool.length) return pick(pool[0].id);
    }
    // choix parmi une liste d'identifiants (addPick)
    if (ch.ids && ch.ids.length) return pick(ch.ids[0]);
    if (ch.options && ch.options.length) {
      const o = ch.options[0];
      return (typeof o === 'object' && o && o.id != null) ? pick(o.id) : val(o);
    }
    // question oui / non
    if (ch.kind === 'ask' || ch.ask || ch.yes) return { type: 'choose', cid: ch.cid, answer: true };
    // dernier recours : premier identifiant disponible
    if (ch.list && ch.list.length) return pick(ch.list[0]);
    return null;
  };

  // Repond tant qu'il y a des questions pour ce joueur (le moteur peut enchainer).
  Bot.answerAll = function (s, pid, max) {
    let n = 0;
    while (n < (max || 20)) {
      const a = Bot.reply(s, pid); if (!a) break;
      safe(() => R().action && R().action(s, pid, a, pid), null);
      n++;
    }
    return n;
  };

  // Declare les cibles d'un sort sur la pile : le moteur valide, on essaie les candidats un par un.
  Bot.declareTargets = function (s) {
    // priorite au sommet de la pile : c'est la reponse qu'on vient de lancer qui doit etre ciblee
    const it = [...(s.stack || [])].reverse().find((x) => x.needT && !((x.targets || []).length));
    if (!it) return false;
    const cands = [];
    // un sort sur la pile peut etre une cible legitime (contresort)
    for (const x of (s.stack || [])) {
      if (x.sid === it.sid) continue;
      cands.push({ sid: x.sid }); // un contresort vise l'objet de pile : le sid SEUL (ajouter id le rend illegal)
    }
    // si l'effet vise un SORT, on ne propose que des objets de pile (evite les cibles illegales)
    const spellOnly = /\bspell\b/i.test(String(it.text || ''));
    if (!spellOnly) for (const q of (s.order || [])) {
      const P = s.players[q]; if (!P) continue;
      for (const id of (P.zones.battlefield || [])) cands.push({ id });
      cands.push({ pid: q });
    }
    for (const t of cands) {
      safe(() => R().action(s, it.ctrl, { type: 'setTargets', sid: it.sid, targets: [t] }, it.ctrl), null);
      const now = (s.stack || []).find((x) => x.sid === it.sid);
      if (!now || (now.targets || []).length) return true;
    }
    return false;
  };

  // Laisse la pile se resoudre : repond aux questions et passe la priorite jusqu'a ce que la pile soit vide.
  Bot.resolveAll = function (s, max) {
    let n = 0;
    while (((s.stack || []).length || (s.choices || []).length) && n < (max || 40)) {
      const chs = (s.choices || []);
      if (chs.length) { const pid = chs[0].pid; if (!Bot.answerAll(s, pid)) break; }
      Bot.declareTargets(s);
      const pid = (s.prio && s.prio.pid) || 'A';
      safe(() => R().action(s, pid, { type: 'pass' }, pid), null);
      n++;
    }
    return n;
  };

  // L'adversaire joue un vrai sort : tour + priorite a lui, le sort part sur la pile.
  // Sert a exercer les contresorts et les declencheurs « quand un adversaire lance/pioche ».
  Bot.opponentPlays = function (s, pid, key) {
    if (!(global.H && H.add)) return null; // reserve aux tests
    s.turn = { pid, n: ((s.turn && s.turn.n) || 1) + 1, step: 'main1' };
    s.prio = { pid, passed: [] };
    const P = s.players[pid]; if (!P) return null;
    P.pool = P.pool && Object.keys(P.pool).length ? P.pool : { W: 3, U: 3, B: 3, R: 3, G: 3, C: 6 };
    if (!(P.zones.library || []).length) for (let i = 0; i < 8; i++) H.add(s, pid, DBkey(s, 'Forest') || key, 'library');
    const id = H.add(s, pid, key, 'hand');
    safe(() => R().action(s, pid, { type: 'cast', id }, pid), null);
    return (s.stack || []).find((x) => x.cardId === id) || null;
  };
  // cle d'une carte par son nom, si la base est accessible
  function DBkey(s, nm) { const db = s.db || {}; for (const k of Object.keys(db)) if ((db[k] || {}).name === nm) return k; return null; }

  // -------------------------------------------------------- tour (v0, simple)
  // 1) poser un terrain  2) lancer/activer tant que possible  3) rendre la main
  Bot.turn = function (s, pid, steps) {
    const log = [];
    const doIt = (a) => { const r = safe(() => R().action(s, pid, a, pid), null); Bot.answerAll(s, pid); return r; };
    // terrain (un seul par tour)
    const land = Bot.actions(s, pid).find((a) => a.type === 'play');
    if (land) { doIt({ type: 'play', id: land.id }); log.push('terrain'); }
    for (let i = 0; i < (steps || 8); i++) {
      const acts = Bot.actions(s, pid).filter((a) => a.type !== 'play');
      if (!acts.length) break;
      const a = acts[0];
      const before = (s.log || []).length;
      doIt(a.type === 'cast' ? { type: 'cast', id: a.id, alt: a.alt } : { type: 'activate', id: a.id, idx: a.idx });
      if ((s.log || []).length === before) break; // rien ne s'est passe : on s'arrete plutot que boucler
      log.push(a.type + ':' + (s.db[a.card.key] || {}).name);
      Bot.resolveAll(s, 20);
    }
    Bot.resolveAll(s, 30);
    return log;
  };
})();
