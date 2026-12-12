// tools/etat-carte.js — état de couverture d'une ou plusieurs cartes, sans passer par un script /tmp.
//
//   node tools/etat-carte.js "Riftstone Portal" "Isochron Scepter"
//
// Sortie : « Nom → automatisee » ou « Nom → BLOQUEE [clauses non gérées] ».
// C'est l'outil à lancer AVANT d'écrire un motif : il dit ce que le moteur ne sait pas encore faire.

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const SITE = path.join(__dirname, '..');
const CARTES = '/var/lib/mtg/base/cartes.db';
const FORGE = '/var/lib/mtg/base/forge.db';

global.window = global; global.self = global;
global.document = { createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, setAttribute() {}, appendChild() {} }), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: { appendChild() {}, classList: { add() {}, remove() {} } }, getElementById: () => null };
global.location = { href: 'http://localhost/', search: '', hash: '', reload() {} };
global.navigator = { userAgent: 'node', language: 'fr' };
const store = {};
global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
global.fetch = async (u) => { const p = path.join(SITE, String(u).split('?')[0]); const t = fs.readFileSync(p, 'utf8'); return { ok: true, status: 200, json: async () => JSON.parse(t), text: async () => t }; };
for (const f of ['js/lib.js', 'js/state.js', 'js/forge-tokens.js', 'js/rules.js']) { const q = path.join(SITE, f); if (fs.existsSync(q)) new Function(fs.readFileSync(q, 'utf8')).call(global); }

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const base = new DatabaseSync(CARTES, { readOnly: true });
const forge = new DatabaseSync(FORGE, { readOnly: true });

for (const nom of process.argv.slice(2)) {
  const r0 = forge.prepare('SELECT nom, carte, script FROM forge WHERE nom = ?').get(norm(nom));
  // Cartes scindées : Forge range les DEUX moitiés sous le nom de la première (« Wear » contient déjà Tear)
  const r = r0 || (String(nom).includes(' // ') ? forge.prepare('SELECT nom, carte, script FROM forge WHERE nom = ?').get(norm(String(nom).split(' // ')[0])) : undefined);
  if (!r) { console.log(nom, '→ script absent du corpus Forge'); continue; }
  const cle = base.prepare('SELECT key FROM cartebase_nom WHERE nom = ?').get(norm(r.carte))
    || base.prepare('SELECT key FROM cartebase_nom WHERE nom = ?').get(norm(String(r.carte).split(' // ')[0]));
  if (!cle) { console.log(nom, '→ sans fiche locale'); continue; }
  const f = JSON.parse(base.prepare('SELECT json FROM cartebase WHERE key = ?').get(cle.key).json);
  const fiche = {
    key: cle.key, name: f.n, nameFr: f.nf || null, img: f.img, imgBack: f.imgb || null,
    type: f.t, typeFr: f.tf || null, text: f.x, textFr: f.xf || null,
    cost: f.c || '', cmc: f.m || 0, power: f.pi, toughness: f.et, loyalty: f.l,
    layout: f.lay, faces: f.faces || null, forge: r.script,
  };
  const db = {}; db[cle.key] = fiche;
  const c = MT.Rules.coverage(db, cle.key);
  const gaps = [].concat(c.manual || [], c.trigUnknown || [], c.other || []);
  console.log(nom, '→', gaps.length ? 'BLOQUEE ' + JSON.stringify(gaps) : 'automatisee');
}
