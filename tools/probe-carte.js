const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const SITE = '/root/mtg-table';
global.window = global; global.self = global;
global.document = { createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, setAttribute() {}, appendChild() {} }), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: { appendChild() {}, classList: { add() {}, remove() {} } }, getElementById: () => null };
global.location = { href: 'http://localhost/', search: '', hash: '', reload() {} };
global.navigator = { userAgent: 'node', language: 'fr' };
const store = {};
global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
global.fetch = async (u) => { const p = path.join(SITE, String(u).split('?')[0]); const t = fs.readFileSync(p, 'utf8'); return { ok: true, status: 200, json: async () => JSON.parse(t), text: async () => t }; };
for (const f of ['js/lib.js', 'js/state.js', 'js/forge-tokens.js', 'js/rules.js']) { const q = path.join(SITE, f); if (fs.existsSync(q)) new Function(fs.readFileSync(q, 'utf8')).call(global); }
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const base = new DatabaseSync('/var/lib/mtg/base/cartes.db', { readOnly: true });
const forge = new DatabaseSync('/var/lib/mtg/base/forge.db', { readOnly: true });
for (const nom of process.argv.slice(2)) {
  const r = forge.prepare('SELECT nom, carte, script FROM forge WHERE nom = ?').get(norm(nom));
  if (!r) { console.log('=== ' + nom + ' : script Forge ABSENT du corpus'); continue; }
  const cle = base.prepare('SELECT key FROM cartebase_nom WHERE nom = ?').get(norm(r.carte));
  const f = JSON.parse(base.prepare('SELECT json FROM cartebase WHERE key = ?').get(cle.key).json);
  const fiche = { key: cle.key, name: f.n, nameFr: f.nf || null, img: f.img, type: f.t, text: f.x, textFr: f.xf || null, cost: f.c || '', cmc: f.m || 0, power: f.pi, toughness: f.et, layout: f.lay, faces: f.faces || null, forge: r.script };
  const db = {}; db[cle.key] = fiche;
  console.log('=== ' + nom);
  const i = MT.Rules.info(db, { key: cle.key, level: 99, counters: { charge: 99 } });
  for (const t of i.trig) console.log('  TRIG', t.ev, '| eff:', String(t.eff || '').slice(0, 110), '| fgx:', t.fgx);
  for (const a of i.acts) console.log('  ACT ', a.cost, '| eff:', String(a.effect || '').slice(0, 90), '| fgx:', a.fgx);
  console.log('  COV', JSON.stringify(MT.Rules.coverage(db, cle.key)));
  const w = MT.Rules._fgWhy(db, cle.key);
  if (w && w.trig) for (const t of w.trig) console.log('  WHY', t.ex, '=', t.why);
}
