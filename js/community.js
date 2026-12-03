// Decks de la communauté : chaque deck est publié (en version abrégée) dans le formulaire Google du site,
// et tout le monde relit la feuille publiée. Ainsi les decks de « Micka » sont disponibles même quand Micka n'est pas là.
(function () {
  const MT = (window.MT = window.MT || {});
  const FORM = 'https://docs.google.com/forms/d/e/1FAIpQLScJ3aDxHnAEv9eItshYoGAVbQHlc6VJx8smH6iHeaauTerVnQ/formResponse';
  const F_NAME = 'entry.852290867', F_TAG = 'entry.1653391522', F_DATA = 'entry.1043747576';
  const CSV = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vQaFy-VfdIgh9uzMcWliESoIOsBE6LsAT6aC5_SYjH4R5O7kGiVQaVoiFMYPMtj7PYSKm7hz-VsOWOr/pub?gid=1240348150&single=true&output=csv';
  const TAG = '#DECK v1';
  const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  let remote = new Map(); // id -> version publiée la plus récente
  let loaded = false, busy = false;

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
  function compact(d) {
    if (d.deleted) return { id: d.id, v: d.v, deleted: true };
    const names = {}, cmdDb = {};
    for (const c of d.cards || []) {
      const x = (d.db || {})[c.key] || {};
      names[c.key] = x.name || (d.names || {})[c.key] || '';
      if (c.cmd) cmdDb[c.key] = { key: c.key, name: x.name, nameFr: x.nameFr, img: x.img, type: x.type, typeFr: x.typeFr, text: x.text };
    }
    return { id: d.id, v: d.v, name: d.name, author: d.author, authorUid: d.authorUid, cards: (d.cards || []).map((c) => ({ key: c.key, n: c.n, cmd: !!c.cmd })), names, cmdDb };
  }
  function publish(d) {
    if (LOCAL) return; // les essais en local ne vont pas dans la vraie bibliothèque
    const body = new URLSearchParams();
    body.set(F_NAME, d.author || '?'); body.set(F_TAG, TAG); body.set(F_DATA, JSON.stringify(compact(d)));
    remote.set(d.id, d.v);
    fetch(FORM, { method: 'POST', mode: 'no-cors', body }).catch(() => remote.delete(d.id));
  }

  // Lit la feuille, ajoute les decks manquants (en version abrégée), puis publie les nôtres s'ils manquent.
  async function sync() {
    if (busy) return; busy = true;
    try {
      const r = await fetch(CSV + '&t=' + Date.now());
      const rows = parseCSV(await r.text());
      const best = new Map();
      for (const row of rows.slice(1)) {
        if ((row[2] || '').trim() !== TAG) continue;
        let d; try { d = JSON.parse(row[3]); } catch (e) { continue; }
        if (!d || typeof d.id !== 'string' || typeof d.v !== 'number') continue;
        if (!best.has(d.id) || best.get(d.id).v < d.v) best.set(d.id, d);
      }
      remote = new Map([...best].map(([id, d]) => [id, d.v]));
      const incoming = [];
      for (const d of best.values()) {
        if (d.deleted) { incoming.push(d); continue; }
        if (!Array.isArray(d.cards)) continue;
        incoming.push({ id: d.id, v: d.v, name: d.name, author: d.author, authorUid: d.authorUid, cards: d.cards, db: Object.assign({}, d.cmdDb || {}), names: d.names || {}, stub: true, count: d.cards.reduce((t, c) => t + c.n, 0) });
      }
      MT.Lib.merge(incoming);
      loaded = true;
      // Relais : tout deck que j'ai et que la feuille n'a pas (ou en plus ancien) est publié — même celui d'un ami.
      for (const d of MT.Lib.raw()) if (!(remote.get(d.id) >= d.v) && (d.deleted || !d.stub)) publish(d);
    } catch (e) { console.warn('Bibliothèque commune indisponible', e); }
    busy = false;
  }

  // Un deck abrégé est complété (toutes les données des cartes) au moment où on en a besoin.
  async function full(d, progress) {
    if (!d || !d.stub) return d;
    const entries = d.cards.map((c) => ({ n: c.n, name: (d.names || {})[c.key] || '', cmd: !!c.cmd })).filter((e) => e.name);
    const res = await MT.Deck.resolve(entries, progress);
    const db = Object.assign({}, res.db);
    // garde les clés d'origine (identiques : oracle_id), complète les données
    return MT.Lib.fill(d.id, { cards: res.cards, db, stub: false });
  }

  // Publication automatique de mes changements (ajout, commandant, suppression…)
  let pubT = null;
  function watch() {
    MT.Lib.onChange(() => {
      if (!loaded) return;
      clearTimeout(pubT);
      pubT = setTimeout(() => { for (const d of MT.Lib.raw()) if (!(remote.get(d.id) >= d.v) && (d.deleted || !d.stub)) publish(d); }, 1500);
    });
  }

  MT.Community = { sync, full, watch, isLoaded: () => loaded };
})();
