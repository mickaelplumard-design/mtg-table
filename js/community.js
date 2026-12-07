// Decks de la communauté : chaque deck est publié (en version abrégée) dans le formulaire Google du site,
// et tout le monde relit la feuille publiée. Ainsi les decks de « Micka » sont disponibles même quand Micka n'est pas là.
// Un deck appartient au pseudo qui l'a publié en premier : seul ce pseudo peut le modifier ou le supprimer.
(function () {
  const MT = (window.MT = window.MT || {});
  const FORM = 'https://docs.google.com/forms/d/e/1FAIpQLScJ3aDxHnAEv9eItshYoGAVbQHlc6VJx8smH6iHeaauTerVnQ/formResponse';
  const F_NAME = 'entry.852290867', F_TAG = 'entry.1653391522', F_DATA = 'entry.1043747576';
  const CSV = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vQaFy-VfdIgh9uzMcWliESoIOsBE6LsAT6aC5_SYjH4R5O7kGiVQaVoiFMYPMtj7PYSKm7hz-VsOWOr/pub?gid=1240348150&single=true&output=csv';
  const TAG = '#DECK v2';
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

  // CSV (guillemets, retours à la ligne dans les cellules)
  function parseCSV(t) {
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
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
    const r = JSON.stringify(compact(d, k.pub));
    const sig = b64(await crypto.subtle.sign(SIG, k.priv, new TextEncoder().encode(r)));
    const body = new URLSearchParams();
    body.set(F_NAME, d.author || '?'); body.set(F_TAG, TAG); body.set(F_DATA, JSON.stringify({ r, sig }));
    remote.set(d.id, d.v);
    fetch(FORM, { method: 'POST', mode: 'no-cors', body }).catch(() => remote.delete(d.id));
  }
  // Est-ce un deck à moi (créé sur cet appareil, ou sur un appareil relié avec ma clé) ?
  const isMine = (d) => mineSync(d);
  const mineSync = (d) => MT.Lib.owns(d, MT.Lib.myName());

  // Lit la feuille : le premier à publier un deck en est le propriétaire ; seules ses versions signées comptent.
  async function sync() {
    if (busy) return; busy = true;
    try {
      const k = await myKey();
      const r = await fetch(CSV + '&t=' + Date.now());
      const rows = parseCSV(await r.text());
      const owner = new Map(), best = new Map();
      for (const row of rows.slice(1)) { // lignes dans l'ordre d'arrivée
        if ((row[2] || '').trim() !== TAG) continue;
        let env, d; try { env = JSON.parse(row[3]); d = JSON.parse(env.r); } catch (e) { continue; }
        if (!d || typeof d.id !== 'string' || typeof d.v !== 'number' || typeof d.owner !== 'string') continue;
        const name = MT.Lib.norm(d.author);
        const own = owner.has(d.id) ? owner.get(d.id) : name;
        if (name !== own) continue; // un autre pseudo que l'auteur : ignoré
        owner.set(d.id, own);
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
  // Elles arrivent dans la même feuille Google que les decks (tag #CARTES v1) et servent à
  // récupérer les scripts Forge manquants (tools/fetch-cartes.js).
  const TAG_CARTES = '#CARTES v1';
  function reportCards(rows, deckName) {
    if (LOCAL || !rows || !rows.length) return Promise.resolve(false);
    const body = new URLSearchParams();
    body.set(F_NAME, MT.Lib.myName() || 'Anonyme');
    body.set(F_TAG, TAG_CARTES);
    body.set(F_DATA, JSON.stringify({ v: 1, deck: String(deckName || '').slice(0, 80), t: Date.now(), cards: rows.slice(0, 400) }));
    return fetch(FORM, { method: 'POST', mode: 'no-cors', body }).then(() => true).catch(() => false);
  }
  MT.Community = { sync, full, watch, isLoaded: () => loaded, isMine, myKey, exportCode, importCode, reportCards };
})();
