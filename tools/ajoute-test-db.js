// Ajoute des cartes de la base locale (cartes.db + forge.db) à tests/db-forge.json.
// Usage : node tools/ajoute-test-db.js "Nom" ["Nom" ...]
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const SITE = path.join(__dirname, '..');
const DBF = path.join(SITE, 'tests', 'db-forge.json');
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const base = new DatabaseSync('/var/lib/mtg/base/cartes.db', { readOnly: true });
const forge = new DatabaseSync('/var/lib/mtg/base/forge.db', { readOnly: true });
const db = JSON.parse(fs.readFileSync(DBF, 'utf8'));
const known = new Set(Object.values(db).map((d) => d.name));
let added = 0;
for (const nom of process.argv.slice(2)) {
  if (known.has(nom)) { console.log('déjà présente :', nom); continue; }
  const r = forge.prepare('SELECT nom, carte, script FROM forge WHERE nom = ?').get(norm(nom));
  if (!r) { console.log('script Forge absent :', nom); continue; }
  const cle = base.prepare('SELECT key FROM cartebase_nom WHERE nom = ?').get(norm(r.carte));
  if (!cle) { console.log('fiche locale absente :', nom); continue; }
  const f = JSON.parse(base.prepare('SELECT json FROM cartebase WHERE key = ?').get(cle.key).json);
  db[cle.key] = {
    key: cle.key, name: f.n, nameFr: f.nf || null, img: f.img, imgBack: f.imgb || null,
    type: f.t, typeFr: f.tf || null, text: f.x, textFr: f.xf || null,
    cost: f.c || '', cmc: f.m || 0, power: f.pi, toughness: f.et, loyalty: f.l,
    layout: f.lay, faces: f.faces || null, forge: r.script,
  };
  added++;
  console.log('ajoutée :', nom, '→', cle.key);
}
if (added) { fs.writeFileSync(DBF, JSON.stringify(db)); console.log(added, 'carte(s) ajoutée(s)'); } else console.log('rien à faire');
