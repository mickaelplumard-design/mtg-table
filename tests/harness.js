// Banc d'essai du moteur (non publié : le dossier tests/ est exclu par deploy.ps1).
// Dans la console de http://localhost:8080 : await import('./tests/harness.js') puis H.*
(function () {
  const toData = (en) => {
    const F = en.card_faces || [en];
    return {
      key: en.oracle_id || en.id, name: en.name, nameFr: null, img: null,
      type: en.type_line || F.map((f) => f.type_line).join(' // '),
      text: en.oracle_text != null ? en.oracle_text : F.map((f) => f.oracle_text || '').join('\n//\n'),
      cost: en.mana_cost != null && en.mana_cost !== '' ? en.mana_cost : (F[0].mana_cost || ''),
      cmc: en.cmc || 0, power: en.power != null ? en.power : F[0].power, toughness: en.toughness != null ? en.toughness : F[0].toughness,
      loyalty: en.loyalty != null ? en.loyalty : F[0].loyalty, layout: en.layout,
      faces: F.length > 1 ? F.map((f) => ({ name: f.name, type: f.type_line, cost: f.mana_cost, text: f.oracle_text, power: f.power, toughness: f.toughness })) : null,
    };
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const H = {
    toData,
    // Charge des cartes depuis Scryfall par nom (75 par requête). Renvoie { db, byName, missing }.
    async load(names, onProgress) {
      const db = {}, byName = {}, missing = [];
      const uniq = [...new Set(names)];
      for (let i = 0; i < uniq.length; i += 75) {
        const ids = uniq.slice(i, i + 75).map((n) => ({ name: n.split(' // ')[0] }));
        let r = null;
        for (let k = 0; k < 4 && !r; k++) {
          try { r = await fetch('https://api.scryfall.com/cards/collection', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifiers: ids }) }).then((x) => (x.ok ? x.json() : null)); } catch (e) { r = null; }
          if (!r) await sleep(1500);
        }
        if (!r) { missing.push(...ids.map((x) => x.name)); continue; }
        for (const c of r.data || []) { const d = toData(c); db[d.key] = d; byName[c.name] = d.key; byName[c.name.split(' // ')[0]] = d.key; }
        for (const nf of r.not_found || []) missing.push(nf.name);
        if (onProgress) onProgress(i + ids.length, uniq.length);
        await sleep(120);
      }
      return { db, byName, missing };
    },
    // Partie de test à 2 joueurs (A = Micka, B = Bob), tour 3 de A, phase principale, priorité à A.
    game(db) {
      const s = MT.State.create();
      MT.State.addPlayer(s, 'A', 'Micka'); MT.State.addPlayer(s, 'B', 'Bob');
      s.db = Object.assign({}, db); s.phase = 'game'; s.startLife = 20;
      for (const p of Object.values(s.players)) { p.life = 20; p.deck = { cards: [] }; }
      s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
      return s;
    },
    // Partie de test à 3 joueurs (nécessaire pour les cartes qui comparent deux adversaires)
    game3(db) {
      const s = MT.State.create();
      MT.State.addPlayer(s, 'A', 'Micka'); MT.State.addPlayer(s, 'B', 'Bob'); MT.State.addPlayer(s, 'C', 'Carla');
      s.db = Object.assign({}, db); s.phase = 'game'; s.startLife = 20;
      for (const p of Object.values(s.players)) { p.life = 20; p.deck = { cards: [] }; }
      s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
      return s;
    },
    add(s, pid, key, zone, extra) {
      const id = MT.State._.newCard(s, key, pid, extra);
      if (zone === 'battlefield') { MT.State._.autoPlace(s, pid, s.cards[id]); s.cards[id].sick = false; }
      s.players[pid].zones[zone || 'hand'].push(id);
      return id;
    },
    lands(s, pid, key, n) { const out = []; for (let k = 0; k < n; k++) out.push(H.add(s, pid, key, 'battlefield')); return out; },
    act: (s, pid, a) => MT.Rules.action(s, pid, a),
    // Avance jusqu'au tour suivant (tous les joueurs passent), en répondant aux choix en attente.
    // Sert à tester les effets « jusqu'à la fin du tour », effacés à l'étape de nettoyage.
    nextTurn(s, max = 80) {
      const n0 = s.turn.n;
      if (s.players[s.turn.pid]) s.players[s.turn.pid].skipTurn = n0; // pas d'attaque : le tour se déroule sans choix
      for (let i = 0; i < max; i++) {
        if (s.turn.n !== n0) return s.turn.n;
        if ((s.choices || []).length) { if (!H.answer(s)) return s.turn.n; continue; }
        const pid = (s.prio && s.prio.pid) || s.turn.pid;
        H.act(s, pid, { type: 'pass' });
      }
      return s.turn.n;
    },
    // Tout le monde passe jusqu'à ce que la pile soit vide.
    // Répond aux choix en attente : ordre (dans l'ordre), oui/non (H.yes), défausse/sacrifice (première carte valide), pick (1re option).
    yes: true,
    answer(s) {
      const ch = (s.choices || [])[0]; if (!ch) return false;
      if (ch.kind === 'order') MT.Rules.action(s, ch.pid, { type: 'choose', cid: ch.cid, sid: ch.sids.find((x) => !ch.picked.includes(x)) });
      else if (ch.kind === 'ask') MT.Rules.action(s, ch.pid, { type: 'choose', cid: ch.cid, answer: H.yes });
      else if (ch.kind === 'multi') MT.Rules.action(s, ch.pid, { type: 'choose', cid: ch.cid, values: H.multiValues || ch.items.filter((x) => x.sel).map((x) => x.v) });
      else if (ch.kind === 'pick') MT.Rules.action(s, ch.pid, { type: 'choose', cid: ch.cid, value: H.pickValue != null ? H.pickValue : ch.options[0] });
      else {
        // défausse / sacrifice / renvoi : on essaie le champ de bataille PUIS la main quand le coût autorise
        // de défausser (« sacrifice an artifact or discard a card » → filtre « artifact|disc »).
        const p = s.players[ch.pid];
        const disc = /[|]disc$/.test(String(ch.filter || ''));
        const ids = ch.kind === 'discard' ? p.zones.hand.slice()
          : (ch.kind === 'pickBf' && ch.anyCtrl ? Object.keys(s.players).flatMap((q) => s.players[q].zones.battlefield.slice()) : p.zones.battlefield.slice()).concat(disc ? p.zones.hand.slice() : []);
        let ok = false;
        for (const id of ids) {
          const n = (s.choices || []).length;
          MT.Rules.action(s, ch.pid, { type: 'choose', cid: ch.cid, id });
          if ((s.choices || []).length !== n || !(s.choices || []).includes(ch)) { ok = true; break; }
        }
        if (!ok) {
          // Aucune carte acceptée : on retire la question (sinon la partie tourne à vide jusqu'au garde-fou)
          // et on laisse une trace « ✋ » pour que le manque soit compté, jamais masqué.
          s.choices = (s.choices || []).filter((x) => x !== ch);
          s.seq = (s.seq || 0) + 1;
          s.log.push({ i: s.seq, pid: ch.pid, msg: '✋ Choix impossible (' + ch.kind + (ch.filter ? ' ' + ch.filter : '') + ') : ' + (ch.why || 'sans raison'), refs: [], kind: 'manual', t: Date.now() });
        }
      }
      return true;
    },
    resolve(s) {
      for (let k = 0; k < 80 && (s.stack.length || (s.choices || []).length); k++) {
        if ((s.choices || []).length) { const n = JSON.stringify(s.choices); H.answer(s); if (JSON.stringify(s.choices) === n) { s.choices.shift(); } continue; }
        const p = s.prio ? s.prio.pid : 'A'; MT.Rules.action(s, p, { type: 'pass' });
      }
    },
    zone(s, id) { const l = MT.State._.locate(s, id); return l ? l.zone : null; },
    log: (s, n) => s.log.slice(-(n || 8)).map((l) => l.msg.replace(/§(\d+)/g, (_, k) => { const key = l.refs[+k]; return (s.db[key] || {}).name || key; })),
  };
  window.H = H;
})();
