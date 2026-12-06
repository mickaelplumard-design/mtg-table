// Banc d'essai hors navigateur : charge le moteur + tests/ dans Node avec un fetch local.
// Usage : node run-cov.js <dossier-du-site> [fichier-decks] [fichier-db]
const fs = require('fs'), path = require('path'), vm = require('vm');
const SITE = path.resolve(process.argv[2] || '.');
const DECKS = process.argv[3] || 'decks-site.json';
const DBF = process.argv[4] || 'db-forge.json';

// --- stubs navigateur ---
global.window = global; global.self = global;
global.document = { createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, setAttribute() {}, appendChild() {} }), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: { appendChild() {}, classList: { add() {}, remove() {} } } };
global.location = { href: 'http://localhost/', search: '', hash: '', reload() {} };
global.navigator = { userAgent: 'node', language: 'fr' };
const store = {};
global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
global.indexedDB = undefined;
const realFetch = global.fetch;
global.fetch = async (url, opts) => {
  const u = String(url).split('?')[0];
  if (u.startsWith('http')) return realFetch(url, opts);
  const p = path.join(SITE, u);
  if (!fs.existsSync(p)) throw new Error('fichier local absent: ' + u);
  const txt = fs.readFileSync(p, 'utf8');
  return { ok: true, status: 200, json: async () => JSON.parse(txt), text: async () => txt };
};

// --- chargement des scripts du site ---
function load(rel) {
  const code = fs.readFileSync(path.join(SITE, rel), 'utf8');
  if (rel.endsWith('.js') && /^\s*(import|export)\s/m.test(code) && !/\(function/.test(code)) { new Function(code)(); return; }
  new Function(code).call(global);
}
for (const f of ['js/lib.js', 'js/state.js', 'js/rules.js', 'tests/coverage.js']) load(f);

(async () => {
  const t0 = Date.now();
  const res = await global.COV.run(DECKS, DBF);
  console.log('=== COUVERTURE (' + DECKS + ' / ' + DBF + ', ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s) ===');
  console.log(JSON.stringify(res, null, 1));
  const l = global.COVRES.list;
  console.log('\n--- 40 premiers manques (triés par nombre de decks) ---');
  for (const x of l.slice(0, 40)) console.log(`${String(x.decks).padStart(2)} decks ${String(x.nCards).padStart(3)} cartes | ${x.ex.slice(0, 110)} [${x.cards.slice(0, 60)}]`);
  fs.writeFileSync(path.join(SITE, 'tests/cov-resultat.json'), JSON.stringify({ res, list: l }, null, 1));
  const per = global.COVRES.perDeck.sort((a, b) => (a.ok / a.n) - (b.ok / b.n));
  console.log('\n--- decks les moins couverts ---');
  for (const d of per.slice(0, 6)) console.log(`${d.ok}/${d.n}  ${d.c}`);
})();
