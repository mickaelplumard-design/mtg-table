// Répare l'index des noms : une face arrière (« Émérite de la trêve // Swords to Plowshares »)
// ne doit pas voler le nom d'une vraie carte (« Swords to Plowshares »).
// Usage : node tools/reparer-index-noms.js [--ecrire]
const { DatabaseSync } = require('node:sqlite');
const DB = '/var/lib/mtg/base/cartes.db';
const ECRIRE = process.argv.includes('--ecrire');
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const db = new DatabaseSync(DB);
const cartes = db.prepare('SELECT key, json FROM cartebase').all();
const fronts = new Map();  // nom normalisé du recto -> key (impression « normale » de préférence)
const frontsNorm = new Map();
for (const { key, json } of cartes) {
  const d = JSON.parse(json);
  const f = String(d.n || '').split(' // ')[0];
  if (!f) continue;
  const nm = norm(f);
  if (!fronts.has(nm)) fronts.set(nm, key);
  // Une carte « prepare » ou à faces ne doit pas rafler un nom qui existe en impression normale
  if (d.lay === 'normal' || d.lay == null) frontsNorm.set(nm, key);
}
for (const [nm, key] of frontsNorm) fronts.set(nm, key);
const lignes = db.prepare('SELECT nom, key FROM cartebase_nom').all();
const aCorriger = [];
const dJson = new Map(cartes.map((x) => [x.key, JSON.parse(x.json)]));
for (const { nom, key } of lignes) {
  const bonne = fronts.get(normaliser(nom));
  const d = dJson.get(key) || {};
  const frontActuel = norm(String(d.n || '').split(' // ')[0]);
  if (!bonne || bonne === key) continue;
  const db2 = dJson.get(bonne) || {};
  if (norm(String(db2.n || '').split(' // ')[0]) !== normaliser(nom)) continue; // la cible porte bien ce nom en recto
  // le porteur actuel n'a pas ce nom en recto, OU c'est une carte à faces/prepare alors qu'une
  // impression normale porte ce nom (le nom doit désigner la vraie carte)
  if (frontActuel !== normaliser(nom) || (d.lay !== 'normal' && db2.lay === 'normal')) aCorriger.push({ nom, avant: key, apres: bonne });
}
function normaliser(s) { return norm(s); }
console.log('index :', lignes.length, 'noms |', cartes.length, 'fiches |', aCorriger.length, 'nom(s) volé(s) par une face arrière');
for (const x of aCorriger.slice(0, 20)) {
  const nomDe = (k) => { const r = db.prepare('SELECT json FROM cartebase WHERE key = ?').get(k); return r ? JSON.parse(r.json).n : '?'; };
  console.log('  ', JSON.stringify(x.nom), ':', nomDe(x.avant), '→', nomDe(x.apres));
}
if (ECRIRE && aCorriger.length) {
  const maj = db.prepare('UPDATE cartebase_nom SET key = ? WHERE nom = ?');
  db.exec('BEGIN');
  for (const x of aCorriger) maj.run(x.apres, x.nom);
  db.exec('COMMIT');
  console.log('réparé :', aCorriger.length, 'nom(s) repointé(s)');
} else if (aCorriger.length) console.log('(relancer avec --ecrire pour appliquer)');
db.close();
