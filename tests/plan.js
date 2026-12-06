// Construit la liste de travail des cartes non entièrement gérées, triée par usage.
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
  const txt = fs.readFileSync(p, 'utf8');
  return { ok: true, status: 200, json: async () => JSON.parse(txt), text: async () => txt };
};
for (const f of ['js/lib.js', 'js/state.js', 'js/rules.js', 'tests/coverage.js']) new Function(fs.readFileSync(path.join(SITE, f), 'utf8')).call(global);

(async () => {
  const res = await global.COV.run('decks-site.json', 'db-forge.json');
  const cov = global.COVRES.cov, db = global.COVRES.db;
  const decks = JSON.parse(fs.readFileSync(path.join(SITE, 'tests/decks-site.json'), 'utf8'));
  // usage : nombre de decks publiés contenant la carte + noms des decks
  const use = {};
  for (const d of decks) {
    const names = new Set([...(d.cards || []).map((c) => c.name), ...(d.cmd || [])]);
    for (const n of names) { (use[n] = use[n] || []).push(d.commander || '?'); }
  }
  const rows = [];
  for (const [k, r] of Object.entries(cov)) {
    const bad = [...r.manual.map((x) => 'M ' + x), ...r.trigUnknown.map((x) => 'T ' + x), ...r.other.map((x) => 'O ' + x)];
    if (!bad.length) continue;
    const nm = (db[k] || r).name;
    const ds = use[nm] || use[nm.split(' // ')[0]] || [];
    rows.push({ key: k, name: nm, decks: ds.length, deckNames: ds, forge: !!(db[k] && db[k].forge), bad });
  }
  rows.sort((a, b) => b.decks - a.decks || a.name.localeCompare(b.name));
  fs.writeFileSync(path.join(SITE, 'tests/plan-310.json'), JSON.stringify(rows, null, 1));
  const total = rows.reduce((n, r) => n + r.bad.length, 0);
  let md = `# Cartes non entièrement gérées — liste de travail\n\n`;
  md += `Couverture : ${res.okInDecks}/${res.cardsInDecks} cartes des 25 decks (${res.pct} %), ${res.uniqOk}/${res.uniq} cartes uniques (${res.pctUniq} %).\n`;
  md += `${rows.length} cartes concernées, ${total} problèmes distincts.\n\n`;
  for (const r of rows) {
    md += `## ${r.name} — ${r.decks} deck(s)${r.forge ? '' : ' (pas de script Forge)'}\n`;
    for (const b of r.bad) md += `- ${b}\n`;
    md += `\n`;
  }
  fs.writeFileSync(path.join(SITE, 'tests/plan-310.md'), md);
  console.log(`cartes: ${rows.length} | problèmes: ${total}`);
  for (const r of rows.slice(0, 15)) console.log(`${String(r.decks).padStart(2)} decks  ${r.name}`);
})();
