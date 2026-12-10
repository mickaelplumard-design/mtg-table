// Decks de la communauté : chaque deck est publié en version abrégée sur le serveur du site
// (/api/pub, base SQLite) et tout le monde le relit de là. Thus les decks de « Micka » sont
// disponibles même quand Micka n'est pas là, sans feuille ni formulaire Google.
// Un deck appartient au pseudo qui l'a publié en premier : seul ce pseudo peut le modifier ou le supprimer.
(function () {
  const MT = (window.MT = window.MT || {});
  const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const ALG = { name: 'ECDSA', namedCurve: 'P-256' }, SIG = { name: 'ECDSA', hash: 'SHA-256' };
  let remote = new Map(); // id -> version publiée la plus récente (valide)
  let loaded = false, busy = false;

  // ---------- Clé du joueur ----------
  let keyP = null;
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function myKey() {
    if (keyP) return keyP;
    keyP = (async () => {
      let jwk = null; try { jwk = JSON.parse(localStorage.getItem('mt.key')); } catch (e) { /* ignore */ }
      if (!jwk) {
        const kp = await crypto.subtle.generateKey(ALG, true, ['sign', 'verify']);
        jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
        localStorage.setItem('mt.key', JSON.stringify(jwk));
      }
      const priv = await crypto.subtle.importKey('jwk', jwk, ALG, false, ['sign']);
      const pub = jwk.x + '.' + jwk.y; // identifiant public du joueur
      return { priv, pub, jwk };
    })();
    return keyP;
  }
  const pubCache = new Map();
  async function verify(owner, text, sig) {
    try {
      let k = pubCache.get(owner);
      if (!k) { const [x, y] = owner.split('.'); k = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x, y, ext: true }, ALG, false, ['verify']); pubCache.set(owner, k); }
      return await crypto.subtle.verify(SIG, k, unb64(sig), new TextEncoder().encode(text));
    } catch (e) { return false; }
  }

  // ---------- Relier un autre appareil (même joueur) ----------
  async function exportCode() {
    const k = await myKey();
    return btoa(JSON.stringify({ k: k.jwk, u: MT.Lib.uid() }));
  }
  function importCode(code) {
    const o = JSON.parse(atob(String(code).trim()));
    if (!o || !o.k || !o.k.d || !o.u) throw new Error('code invalide');
    localStorage.setItem('mt.key', JSON.stringify(o.k));
    localStorage.setItem('mt.uid', o.u);
    keyP = null;
  }

  // Version abrégée d'un deck : cartes (clés + noms anglais) + données des commandants pour l'aperçu.
  function compact(d, owner) {
    if (d.deleted) return { id: d.id, v: d.v, deleted: true, author: d.author, authorUid: d.authorUid, owner };
    const names = {}, cmdDb = {};
    for (const c of d.cards || []) {
      const x = (d.db || {})[c.key] || {};
      names[c.key] = x.name || (d.names || {})[c.key] || '';
      if (c.cmd) cmdDb[c.key] = { key: c.key, name: x.name, nameFr: x.nameFr, img: x.img, type: x.type, typeFr: x.typeFr, text: x.text };
    }
    return { id: d.id, v: d.v, name: d.name, author: d.author, authorUid: d.authorUid, owner, cards: (d.cards || []).map((c) => ({ key: c.key, n: c.n, cmd: !!c.cmd })), names, cmdDb };
  }
  async function publish(d) {
    if (LOCAL) return; // les essais en local ne vont pas dans la vraie bibliothèque
    const k = await myKey();
    remote.set(d.id, d.v);
    try {
      const r = await fetch('/api/pub', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ d: compact(d, k.pub) }) });
      if (!r.ok) remote.delete(d.id); // refusé (autre auteur, version plus récente…) : on republiera plus tard
    } catch (e) { remote.delete(d.id); }
  }
  // Est-ce un deck à moi (créé sur cet appareil, ou sur un appareil relié avec ma clé) ?
  const isMine = (d) => mineSync(d);
  const mineSync = (d) => MT.Lib.owns(d, MT.Lib.myName());

  // Lit la bibliothèque du serveur : c'est lui qui garde un seul enregistrement par deck, avec son auteur.
  async function sync() {
    if (busy) return; busy = true;
    try {
      const k = await myKey();
      const r = await fetch('/api/pub?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const liste = ((await r.json()) || {}).decks || [];
      const best = new Map();
      for (const d of (Array.isArray(liste) ? liste : [])) {
        if (!d || typeof d.id !== 'string' || !Number.isFinite(d.v)) continue;
        if (!best.has(d.id) || best.get(d.id).v < d.v) best.set(d.id, d);
      }
      remote = new Map([...best].map(([id, d]) => [id, d.v]));
      const incoming = [];
      for (const d of best.values()) {
        if (d.deleted) { incoming.push({ id: d.id, v: d.v, deleted: true, author: d.author, authorUid: d.authorUid, owner: d.owner }); continue; }
        if (!Array.isArray(d.cards)) continue;
        incoming.push({ id: d.id, v: d.v, name: d.name, author: d.author, authorUid: d.authorUid, owner: d.owner, cards: d.cards, db: Object.assign({}, d.cmdDb || {}), names: d.names || {}, stub: true, count: d.cards.reduce((t, c) => t + c.n, 0) });
      }
      MT.Lib.merge(incoming, true);
      loaded = true;
      publishMine(k.pub);
    } catch (e) { console.warn('Bibliothèque commune indisponible', e); }
    busy = false;
  }
  // Je ne publie que MES decks (signés avec ma clé) qui manquent ou sont plus récents que la feuille.
  function publishMine(pub) {
    for (const d of MT.Lib.raw()) {
      if (remote.get(d.id) >= d.v) continue;
      if (MT.Lib.canEdit(d, MT.Lib.myName()) && (d.deleted || !d.stub)) publish(d); // admin : publie aussi les decks des autres qu'il a modifiés
    }
  }

  // Un deck abrégé est complété (toutes les données des cartes) au moment où on en a besoin.
  async function full(d, progress) {
    if (!d || !d.stub) return d;
    const entries = d.cards.map((c) => ({ n: c.n, name: (d.names || {})[c.key] || '', cmd: !!c.cmd })).filter((e) => e.name);
    const res = await MT.Deck.resolve(entries, progress);
    return MT.Lib.fill(d.id, { cards: res.cards, db: Object.assign({}, res.db), stub: false });
  }

  // Publication automatique de mes changements (ajout, commandant, suppression…)
  let pubT = null;
  function watch() {
    MT.Lib.onChange(() => {
      if (!loaded) return;
      clearTimeout(pubT);
      pubT = setTimeout(async () => { const k = await myKey(); publishMine(k.pub); }, 1500);
    });
  }

  // ---------- Signalement des cartes non automatisées ----------
  // Chaque import de deck envoie la liste des cartes que le moteur ne joue pas entièrement.
  // Elles sont enregistrées en base (/api/cartes) et servent à récupérer les scripts Forge
  // manquants (tools/fetch-cartes.js).
  function reportCards(rows, deckName) {
    if (!rows || !rows.length) return Promise.resolve(false);
    return fetch('/api/cartes', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pseudo: MT.Lib.myName() || null, deck: String(deckName || '').slice(0, 80), cards: rows.slice(0, 400) }),
    }).then((r) => r.ok).catch(() => false);
  }
  MT.Community = { sync, full, watch, isLoaded: () => loaded, isMine, myKey, exportCode, importCode, reportCards };
})();
