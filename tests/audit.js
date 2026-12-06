// Bilan détaillé : par deck, quelles cartes posent problème et pourquoi.
const fs = require('fs'), path = require('path');
const SITE = '/root/mtg-table';
global.window = global; global.self = global;
global.document = { createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, setAttribute() {}, appendChild() {} }), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: { appendChild() {}, classList: { add() {}, remove() {} } } };
global.location = { href: 'http://localhost/', search: '', hash: '', reload() {} };
global.navigator = { userAgent: 'node', language: 'fr' };
const store = {};
global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const realFetch = global.fetch;
global.fetch = async (url, opts) => {
  const u = String(url).split('?')[0];
  if (u.startsWith('http')) return realFetch(url, opts);
  const p = path.join(SITE, u);
  if (!fs.existsSync(p)) throw new Error('absent: ' + u);
  const txt = fs.readFileSync(p, 'utf8');
  return { ok: true, status: 200, json: async () => JSON.parse(txt), text: async () => txt };
};
function load(rel) { const code = fs.readFileSync(path.join(SITE, rel), 'utf8'); new Function(code).call(global); }
for (const f of ['js/lib.js', 'js/state.js', 'js/rules.js', 'tests/coverage.js']) load(f);

(async () => {
  const res = await global.COV.run('decks-site.json', 'db-forge.json');
  const db = global.COVRES.db;
  const decks = JSON.parse(fs.readFileSync(path.join(SITE, 'tests/decks-site.json'), 'utf8'));
  const byName = {}; for (const d of Object.values(db)) { byName[d.name] = d.key; byName[d.name.split(' // ')[0]] = d.key; }
  const out = [];
  for (const deck of decks) {
    const seen = new Set(); const probs = []; let n = 0;
    for (const e of deck.cards.concat((deck.cmd || []).map((name) => ({ name, n: 1 })))) {
      const k = byName[e.name] || byName[e.name.split(' // ')[0]]; if (!k || seen.has(k)) continue; seen.add(k); n++;
      const r = global.COVRES.cov[k]; if (!r) continue;
      const bad = [...r.manual.map((x) => 'M ' + x), ...r.trigUnknown.map((x) => 'T ' + x), ...r.other.map((x) => 'O ' + x)];
      if (bad.length) probs.push({ name: r.name, n: e.n, bad });
    }
    out.push({ commander: deck.name || deck.author || '?', cards: n, probs });
  }
  fs.writeFileSync(path.join(SITE, 'tests/audit.json'), JSON.stringify({ res, decks: out }, null, 1));
  // Résumé lisible
  let tot = 0, totCards = 0;
  for (const d of out) { totCards += d.cards; tot += d.probs.length; }
  console.log(`decks=${out.length} cartes=${totCards} cartes-a-probleme=${tot}`);
  for (const d of out.sort((a, b) => b.probs.length - a.probs.length)) console.log(`${String(d.probs.length).padStart(3)} / ${String(d.cards).padStart(3)}  ${d.commander}`);
})();
