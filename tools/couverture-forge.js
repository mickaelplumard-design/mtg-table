// tools/couverture-forge.js — couverture réelle du moteur sur tout le corpus Forge.
//
// Pour chaque carte du corpus Forge (forge.db, construit par tools/forge-base.js), on prend sa fiche
// locale (cartes.db) + son script, et on demande au moteur ce qu'il ne sait pas automatiser :
//   node tools/couverture-forge.js                    # résumé + 25 blocages les plus fréquents
//   node tools/couverture-forge.js --out /tmp/cov.json --md /tmp/cov.md
//
// Aucun réseau : les deux bases sont des fichiers locaux. `coverage()` est une analyse statique du
// texte + du script, carte par carte (une carte inconnue du moteur sort avec ses clauses à la main).

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const arg = (nom, def) => { const i = process.argv.indexOf('--' + nom); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : def; };
const SITE = path.join(__dirname, '..');
const CARTES = arg('cartes', '/var/lib/mtg/base/cartes.db');
const FORGE = arg('forge', '/var/lib/mtg/base/forge.db');

// Chargement du moteur hors navigateur (même harnais que tests/plan.js)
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
const parNom = base.prepare('SELECT key FROM cartebase_nom WHERE nom = ?');
const parCle = base.prepare('SELECT json FROM cartebase WHERE key = ?');
const forge = new DatabaseSync(FORGE, { readOnly: true });

const rangs = { automatisee: 0, bloquee: 0, sansFiche: 0, horsPerimetre: 0 };
const bloquants = new Map();
const cartes = [];
let n = 0;
for (const r of forge.prepare('SELECT nom, carte, script FROM forge').iterate()) {
  n++;
  const k = parNom.get(norm(r.carte)) || parNom.get(norm(String(r.carte).split(' // ')[0]));
  const row = k && parCle.get(k.key);
  if (!row) { rangs.sansFiche++; cartes.push({ carte: r.carte, etat: 'sans-fiche' }); continue; }
  const f = JSON.parse(row.json);
  const d = {
    key: k.key, name: f.n, nameFr: f.nf || null, img: f.img, imgBack: f.imgb || null,
    type: f.t, typeFr: f.tf || null, text: f.x, textFr: f.xf || null,
    cost: f.c || '', cmc: f.m || 0, power: f.pi, toughness: f.et, loyalty: f.l,
    layout: f.lay, faces: f.faces || null, forge: r.script,
  };
  const db = {}; db[k.key] = d;
  let cov;
  try { cov = MT.Rules.coverage(db, k.key); } catch (e) { cov = { manual: ['(erreur) ' + e.message], trigUnknown: [], other: [] }; }
  const gaps = [...(cov.manual || []), ...(cov.trigUnknown || []), ...(cov.other || [])];
  if (!gaps.length) { rangs.automatisee++; cartes.push({ carte: r.carte, etat: 'automatisee' }); continue; }
  // Attractions (Unfinity) : ces cartes ne sont jamais dans un deck, elles vivent dans le paquet d'Attractions
  // et n'arrivent en jeu que si une carte « ouvre une Attraction ». On les sort du dénominateur, sans les
  // compter comme automatisées (ce serait faux : leurs visites ne sont pas implémentées).
  if (gaps.every((g) => /^\{TK\}/.test(String(g)))) { rangs.horsPerimetre++; cartes.push({ carte: r.carte, etat: 'hors-perimetre', raison: 'attraction' }); continue; }
  rangs.bloquee++;
  cartes.push({ carte: r.carte, etat: 'bloquee', gaps: gaps.slice(0, 5) });
  for (const g of gaps) {
    const cle = String(g).replace(/\{[^}]+\}/g, '{C}').replace(/\b\d+\b/g, 'N').replace(/"[^"]*"/g, '"…"').replace(/\s+/g, ' ').trim().slice(0, 110);
    const e = bloquants.get(cle) || { cartes: 0, ex: [] };
    e.cartes++; if (e.ex.length < 4) e.ex.push(r.carte);
    bloquants.set(cle, e);
  }
  if (n % 5000 === 0) process.stderr.write(`${n} cartes…\n`);
}

const total = rangs.automatisee + rangs.bloquee;
const resume = {
  cartes: n, avecFiche: total, automatisees: rangs.automatisee, bloquees: rangs.bloquee, sansFiche: rangs.sansFiche,
  horsPerimetre: rangs.horsPerimetre,
  pctAutomatisees: Math.round(1000 * rangs.automatisee / n) / 10,
  pctAutomatiseesAvecFiche: Math.round(1000 * rangs.automatisee / total) / 10,
};
const top = [...bloquants.entries()].sort((a, b) => b[1].cartes - a[1].cartes);
const out = arg('out', ''), md = arg('md', '');
if (out) fs.writeFileSync(out, JSON.stringify({ resume, blocages: top.map(([k, v]) => ({ blocage: k, cartes: v.cartes, ex: v.ex })), cartes }));
if (md) {
  const L = ['# Couverture réelle du corpus Forge\n',
    `- cartes : **${n}** · avec fiche : **${total}** · sans fiche : **${rangs.sansFiche}**`,
    `- automatisées : **${rangs.automatisee}** (${resume.pctAutomatisees} % du corpus, ${resume.pctAutomatiseesAvecFiche} % des cartes à fiche)`,
    `- bloquées : **${rangs.bloquee}**\n`, '| blocage | cartes | exemples |', '|---|---|---|'];
  for (const [k, v] of top.slice(0, 100)) L.push(`| ${k.replace(/\|/g, '/')} | ${v.cartes} | ${v.ex.join(', ').replace(/\|/g, '/').slice(0, 80)} |`);
  fs.writeFileSync(md, L.join('\n'));
}
console.log(JSON.stringify(resume, null, 1));
for (const [k, v] of top.slice(0, 25)) console.log(String(v.cartes).padStart(5), '·', k);
