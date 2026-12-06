// Cartes « à une phrase » : celles dont la couverture ne signale qu'UN seul morceau
// non géré. Ce sont les meilleures cibles : un motif ajouté termine la carte.
// Usage : node tests/near-miss.js [dossier-du-site] [decks] [db]
const fs = require('fs'), path = require('path');
const SITE = path.resolve(process.argv[2] || '.');
const DECKS = process.argv[3] || 'tests/decks-site.json';
const DB = process.argv[4] || 'tests/db-forge.json';

global.window = global; global.self = global;
global.document = { createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, setAttribute() {}, appendChild() {} }), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: { appendChild() {}, classList: { add() {}, remove() {} } } };
global.location = { href: 'http://localhost/', search: '', hash: '', reload() {} };
global.navigator = { userAgent: 'node', language: 'fr' };
const store = {};
global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const rf = global.fetch;
global.fetch = async (u, o) => {
  const s = String(u).split('?')[0];
  if (s.startsWith('http')) return rf(u, o);
  const t = fs.readFileSync(path.join(SITE, s), 'utf8');
  return { ok: true, status: 200, json: async () => JSON.parse(t), text: async () => t };
};
for (const f of ['js/lib.js', 'js/state.js', 'js/rules.js']) new Function(fs.readFileSync(path.join(SITE, f), 'utf8')).call(global);

const db = JSON.parse(fs.readFileSync(path.join(SITE, DB), 'utf8'));
const decks = JSON.parse(fs.readFileSync(path.join(SITE, DECKS), 'utf8'));
const byName = {}; for (const d of Object.values(db)) byName[d.name] = d.key;
const inDeck = new Set();
for (const dk of decks) for (const c of (dk.cards || [])) { const k = byName[c.name]; if (k) inDeck.add(k); }

const un = [];
for (const key of inDeck) {
  if (!db[key]) continue;
  let cv; try { cv = MT.Rules.coverage(db, key); } catch (e) { continue; }
  const all = [...(cv.manual || []), ...(cv.trigUnknown || []), ...(cv.other || [])];
  if (all.length === 1) un.push([db[key].name, all[0]]);
}
console.log(`${un.length} carte(s) à une seule phrase manquante :`);
for (const [n, p] of un) console.log(`- ${n} :: ${p}`);
