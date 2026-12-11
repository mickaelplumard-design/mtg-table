// tools/forge-base.js — construit la base locale des scripts Forge (un fichier SQLite à part).
//
// Le client (js/deck.js, addForge) demandait jusqu'ici chaque script à raw.githubusercontent.com :
// lent, dépendant du réseau, et 5 500 allers-retours pour un deck de 100 cartes à 30 decks.
// Ici on recopie le corpus Forge (forgescript, GPLv3) dans /var/lib/mtg/base/forge.db, servi par
// GET /api/forge?n=<nom>.
//
// Usage :
//   node tools/forge-base.js --src /root/forge-repo/forge-gui/res/cardsfolder --out /var/lib/mtg/base/forge.db
//
// Construction dans '<out>.new' puis renommage (le serveur garde sinon l'ancien inode),
// journal_mode=DELETE et chmod 644 : l'API tourne en User=caddy et ne peut pas écrire le -shm de WAL.

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const arg = (nom, def) => {
  const i = process.argv.indexOf('--' + nom);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
};
const SRC = arg('src', '/root/forge-repo/forge-gui/res/cardsfolder');
const OUT = arg('out', '/var/lib/mtg/base/forge.db');

// Même normalisation que le serveur (serveur/server.js, normNom) et que tests/api-test.js
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Même filtre que js/deck.js/fetchForge : on ne garde que ce que le moteur lit.
const LIGNES = (t) => t.split(/\r?\n/).filter((l) => l && !/^(Oracle|AI|Deck\w*|Picture|ManaCost|Types|PT|Loyalty|Colors|Text|FlavorName):/.test(l)
  && !/^SVar:(AI\w*|Play\w*|Picture|Has\w*|Must\w*|NonStacking|SacMe|EndOfTurnLeavePlay|DiscardMe|BuffedBy|AIPreference|Targeting)\b/.test(l)).join('\n');

function fichiers(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) fichiers(p, out);
    else if (e.name.endsWith('.txt')) out.push(p);
  }
  return out;
}

const liste = fs.existsSync(SRC) ? fichiers(SRC, []) : [];
if (!liste.length) { console.error('aucun script sous ' + SRC); process.exit(1); }

const tmp = OUT + '.new';
for (const f of [tmp, tmp + '-journal']) if (fs.existsSync(f)) fs.unlinkSync(f);
const db = new DatabaseSync(tmp);
db.exec(`PRAGMA journal_mode = DELETE;
  CREATE TABLE forge (nom TEXT PRIMARY KEY, carte TEXT, script TEXT);
  CREATE TABLE forge_build (id INTEGER PRIMARY KEY CHECK (id = 1), t INTEGER, cartes INTEGER);`);
const ins = db.prepare('INSERT OR REPLACE INTO forge VALUES (?, ?, ?)');
db.exec('BEGIN');
let cartes = 0;
for (const f of liste) {
  let t;
  try { t = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
  const m = /^Name:(.+)$/m.exec(t);
  if (!m) continue;
  const carte = m[1].trim();
  const script = LIGNES(t);
  if (!script) continue;
  ins.run(norm(carte), carte, script);
  // Les cartes à deux faces se cherchent aussi par le nom de chaque face (« A // B »)
  if (carte.includes(' // ')) for (const f2 of carte.split(' // ')) ins.run(norm(f2), carte, script);
  cartes++;
}
db.exec('COMMIT');
db.prepare('INSERT INTO forge_build VALUES (1, ?, ?)').run(Date.now(), cartes);
db.exec('VACUUM');
db.close();
fs.renameSync(tmp, OUT);
try { fs.chmodSync(OUT, 0o644); } catch (e) { /* propriétaire root : lisible par caddy quand même */ }
console.log(JSON.stringify({ ok: true, scripts: liste.length, cartes, out: OUT, octets: fs.statSync(OUT).size }));
