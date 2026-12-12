// tools/couverture-decks.js — couverture RÉELLE sur les cartes qui sont jouées (extraction EDHREC).
//
// Différence avec tools/couverture-forge.js : celui-là mesure les 34 480 cartes du corpus Forge
// (dont des cartes que personne ne joue), celui-ci mesure la liste des cartes uniques sorties des
// decks EDHREC (/root/edhrec/cartes-uniques.tsv), et pondère par le nombre de decks qui jouent la carte.
//
//   node tools/couverture-decks.js
//   node tools/couverture-decks.js --tsv /root/edhrec/cartes-uniques.tsv --out /root/edhrec/decks-couverture.json --md /root/edhrec/decks-couverture.md
//
// Aucun réseau : la liste est un fichier local, la fiche et le script viennent des deux bases locales.

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const arg = (nom, def) => { const i = process.argv.indexOf('--' + nom); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : def; };
const SITE = path.join(__dirname, '..');
const CARTES = arg('cartes', '/var/lib/mtg/base/cartes.db');
const FORGE = arg('forge', '/var/lib/mtg/base/forge.db');
const TSV = arg('tsv', '/root/edhrec/cartes-uniques.tsv');
const OUT = arg('out', null);
const MD = arg('md', null);

// Chargement du moteur hors navigateur (même harnais que tools/couverture-forge.js)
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
const parScript = forge.prepare('SELECT script FROM forge WHERE nom = ? OR carte = ?');

// Liste des cartes jouées : carte \t decks \t exemplaires \t etat \t blocage
const lignes = fs.readFileSync(TSV, 'utf8').split(/\r?\n/).filter(Boolean).slice(1);
const jouees = [];
for (const l of lignes) {
  const c = l.split('\t');
  if (!c[0]) continue;
  jouees.push({ carte: c[0], decks: +c[1] || 0, ex: +c[2] || 0 });
}

const rangs = { automatisee: 0, bloquee: 0, sansFiche: 0, horsPerimetre: 0 };
const poids = { total: 0, automatisee: 0, bloquee: 0 };
const bloquants = new Map();
const cartes = [];

for (const j of jouees) {
  const k = parNom.get(norm(j.carte)) || parNom.get(norm(String(j.carte).split(' // ')[0]));
  const row = k && parCle.get(k.key);
  if (!row) { rangs.sansFiche++; cartes.push({ carte: j.carte, decks: j.decks, etat: 'sans-fiche' }); continue; }
  const f = JSON.parse(row.json);
  const sc = parScript.get(j.carte, j.carte)
    || (String(j.carte).includes(' // ') ? parScript.get(String(j.carte).split(' // ')[0], String(j.carte).split(' // ')[0]) : undefined); // cartes scindées : les deux moitiés sont rangées sous la première
  const d = {
    key: k.key, name: f.n, nameFr: f.nf || null, img: f.img, imgBack: f.imgb || null,
    type: f.t, typeFr: f.tf || null, text: f.x, textFr: f.xf || null,
    cost: f.c || '', cmc: f.m || 0, power: f.pi, toughness: f.et, loyalty: f.l,
    layout: f.lay, faces: f.faces || null, forge: sc ? sc.script : '',
  };
  const db = {}; db[k.key] = d;
  let cov;
  try { cov = MT.Rules.coverage(db, k.key); } catch (e) { cov = { manual: ['(erreur) ' + e.message], trigUnknown: [], other: [] }; }
  const gaps = [...(cov.manual || []), ...(cov.trigUnknown || []), ...(cov.other || [])];
  poids.total += j.decks;
  if (!gaps.length) { rangs.automatisee++; poids.automatisee += j.decks; cartes.push({ carte: j.carte, decks: j.decks, etat: 'automatisee' }); continue; }
  if (gaps.every((g) => /^\{TK\}/.test(String(g)))) { rangs.horsPerimetre++; cartes.push({ carte: j.carte, decks: j.decks, etat: 'hors-perimetre', raison: 'attraction' }); continue; }
  rangs.bloquee++; poids.bloquee += j.decks;
  cartes.push({ carte: j.carte, decks: j.decks, etat: 'bloquee', gaps: gaps.slice(0, 5) });
  for (const g of gaps) {
    const e = bloquants.get(String(g)) || { cartes: 0, decks: 0, ex: [] };
    e.cartes++; e.decks += j.decks;
    if (e.ex.length < 3 && !e.ex.includes(j.carte)) e.ex.push(j.carte);
    bloquants.set(String(g), e);
  }
}

const avecFiche = rangs.automatisee + rangs.bloquee + rangs.horsPerimetre;
const resume = {
  cartes: jouees.length, avecFiche, automatisees: rangs.automatisee, bloquees: rangs.bloquee,
  sansFiche: rangs.sansFiche, horsPerimetre: rangs.horsPerimetre,
  pctAutomatisees: Math.round(1000 * rangs.automatisee / (avecFiche || 1)) / 10,
  emplacements: poids.total,
  pctPondere: Math.round(1000 * poids.automatisee / (poids.total || 1)) / 10,
};
const top = [...bloquants.entries()].sort((a, b) => b[1].decks - a[1].decks || b[1].cartes - a[1].cartes).slice(0, 40);

if (OUT) fs.writeFileSync(OUT, JSON.stringify({ resume, blocages: top.map(([k, v]) => ({ blocage: k, cartes: v.cartes, decks: v.decks, ex: v.ex })), cartes }, null, 1));
if (MD) {
  const L = ['# Couverture sur les cartes réellement jouées (decks EDHREC)', '',
    `- cartes de la liste : **${resume.cartes}** (avec fiche : ${resume.avecFiche})`,
    `- automatisées : **${resume.automatisees}** (${resume.pctAutomatisees} %)`,
    `- bloquées : **${resume.bloquees}**`, `- sans fiche : **${resume.sansFiche}**`,
    `- hors périmètre : **${resume.horsPerimetre}**`,
    `- pondéré par les decks : **${resume.pctPondere} %** des ${resume.emplacements} emplacements carte-deck`, '',
    '| blocage | cartes | decks | exemples |', '|---|---|---|---|'];
  for (const [k, v] of top) L.push(`| ${String(k).replace(/\|/g, '\\|').slice(0, 90)} | ${v.cartes} | ${v.decks} | ${v.ex.join(', ')} |`);
  fs.writeFileSync(MD, L.join('\n') + '\n');
}

console.log(JSON.stringify(resume, null, 1));
if (!OUT) for (const [k, v] of top.slice(0, 15)) console.log(`${v.decks} decks · ${v.cartes} cartes · ${String(k).slice(0, 70)}`);
