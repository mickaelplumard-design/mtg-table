// tools/completer-decks.js — complète en base les decks encore stockés en version abrégée,
// en utilisant la base locale des cartes (aucun appel réseau).
// Usage : node tools/completer-decks.js [--essai]
const { DatabaseSync } = require('node:sqlite');

const MTG = process.env.MTG_DB || '/var/lib/mtg/mtg.db';
const BASE = process.env.MTG_BASE || '/var/lib/mtg/base/cartes.db';
const ESSAI = process.argv.includes('--essai');
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const jeu = new DatabaseSync(MTG);
const base = new DatabaseSync(BASE, { readOnly: true });
const parNom = base.prepare('SELECT key FROM cartebase_nom WHERE nom = ?');
const parCle = base.prepare('SELECT json FROM cartebase WHERE key = ?');
const maj = jeu.prepare('UPDATE decks SET json = ?, updated_at = ? WHERE id = ?');

function fiche(nom) {
  const n = parNom.get(norm(nom));
  if (!n) return null;
  const r = parCle.get(n.key);
  if (!r) return null;
  return JSON.parse(r.json);
}

const lignes = jeu.prepare('SELECT id, json FROM decks WHERE deleted = 0').all();
let complets = 0, partiels = 0, deja = 0;
for (const l of lignes) {
  let d; try { d = JSON.parse(l.json); } catch (e) { continue; }
  if (!d.stub) { deja++; continue; }
  const db = {};
  const manquants = [];
  for (const c of d.cards || []) {
    const nom = (d.names || {})[c.key] || c.name || c.key;
    const f = fiche(nom);
    if (!f) { manquants.push(nom); continue; }
    db[c.key] = {
      key: c.key, name: f.n, nameFr: f.nf || null, img: f.img, imgBack: f.imgb || null,
      type: f.t, typeFr: f.tf || null, text: f.x, textFr: f.xf || null,
      cost: f.c || '', cmc: f.m || 0, power: f.pi, toughness: f.et, loyalty: f.l,
      layout: f.lay, faces: f.faces || null,
    };
  }
  if (manquants.length) { partiels++; console.error(`${d.name || d.id} : ${manquants.length} carte(s) introuvable(s) — ${manquants.slice(0, 4).join(', ')}`); continue; }
  const neuf = Object.assign({}, d, { db, stub: false, v: Math.max(Number(d.v) || 0, Date.now()) });
  const json = JSON.stringify(neuf);
  if (!ESSAI) maj.run(json, Date.now(), d.id);
  complets++;
  console.log(`${d.name || d.id} : ${Object.keys(db).length} fiches`);
}
console.log(`decks vivants ${lignes.length} | complétés ${complets} | partiels ${partiels} | déjà complets ${deja}${ESSAI ? ' (essai, rien écrit)' : ''}`);
jeu.close(); base.close();
