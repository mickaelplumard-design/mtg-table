// tools/forge-attractions.js — fabrique le bloc de données des Attractions (Unfinity) dans js/rules.js.
//
// Les cartes Unfinity « ouvrent une attraction » (DB$ OpenAttraction) : l'attraction arrive d'un
// paquet séparé de 10 cartes, chacune portant des « feux » (2 à 3 numéros) et une capacité
// « Visit — … » qui se déclenche au début du combat quand le d6 donne un de ses numéros.
// Forge ne met pas les types dans le script (ils viennent de l'édition) : on les prend de la base
// locale des cartes, avec l'illustration et le texte Oracle anglais (Unfinity n'est pas imprimé en FR).
//
//   node tools/forge-attractions.js --src /var/lib/mtg/forge-src/forge-gui/res/cardsfolder --out js/rules.js
//
// Le bloc écrit est encadré par les marqueurs ATTRACTIONS-DEBUT / ATTRACTIONS-FIN : relancer le
// script remplace uniquement ce bloc.

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const arg = (nom, def) => { const i = process.argv.indexOf('--' + nom); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : def; };
const SRC = arg('src', '/var/lib/mtg/forge-src/forge-gui/res/cardsfolder');
const OUT = arg('out', path.join(__dirname, '..', 'js', 'rules.js'));
const CARTES = arg('cartes', '/var/lib/mtg/base/cartes.db');

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const base = new DatabaseSync(CARTES, { readOnly: true });
const fiche = (nom) => {
  const r = base.prepare('SELECT cartebase.key AS key, json FROM cartebase JOIN cartebase_nom ON cartebase.key = cartebase_nom.key WHERE cartebase_nom.nom = ?').get(norm(nom));
  return r ? JSON.parse(r.json) : null;
};

const fichiers = [];
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const q = path.join(d, e.name); if (e.isDirectory()) walk(q); else if (e.name.endsWith('.txt')) fichiers.push(q); } };
walk(SRC);

const out = {};
let n = 0;
for (const f of fichiers) {
  const t = fs.readFileSync(f, 'utf8');
  if (!/^K:Visit:/m.test(t)) continue;
  const nom = (/^Name:(.+)$/m.exec(t) || [])[1]; if (!nom) continue;
  const d = fiche(nom.trim()); if (!d || !/Attraction/.test(d.t || '')) continue;
  // feux : ligne Lights du script, sinon ceux de la première Variante (Forge listes : « 2 6 »)
  const lm = /^Lights:(.+)$/m.exec(t) || /^Variant:[A-Z]:Lights:(.+)$/m.exec(t);
  const lights = lm ? lm[1].trim().split(/[\s,]+/).map(Number).filter((x) => x >= 1 && x <= 6) : [];
  if (lights.length !== 3 && lights.length !== 2) continue; // une attraction a 2 ou 3 feux
  out[nom.trim()] = { type: d.t, img: d.img || null, text: d.x || '', lights, forge: t.replace(/\r\n/g, '\n').trim() };
  n++;
}

const cles = Object.keys(out).sort();
const lignes = cles.map((k) => '    ' + JSON.stringify(k) + ': ' + JSON.stringify(out[k]) + ',');
const bloc = '  // >>> ATTRACTIONS-DEBUT (généré par tools/forge-attractions.js depuis Forge, GPLv3 — ne pas éditer à la main)\n'
  + '  const FG_ATTRACTIONS = {\n' + lignes.join('\n') + '\n  };\n'
  + '  // <<< ATTRACTIONS-FIN\n';

const src = fs.readFileSync(OUT, 'utf8');
const DEB = '  // >>> ATTRACTIONS-DEBUT';
const FIN = '  // <<< ATTRACTIONS-FIN\n';
let sortie;
if (src.includes(DEB) && src.includes(FIN)) {
  const a = src.indexOf(DEB), b = src.indexOf(FIN) + FIN.length;
  sortie = src.slice(0, a) + bloc + src.slice(b);
} else {
  const ancre = '  const FG_API = {';
  const i = src.indexOf(ancre);
  if (i < 0) { console.error('ancre « const FG_API = { » introuvable'); process.exit(1); }
  sortie = src.slice(0, i) + bloc + src.slice(i);
}
fs.writeFileSync(OUT, sortie);
console.log(`${n} attractions écrites dans ${OUT} (${bloc.length} octets)`);
