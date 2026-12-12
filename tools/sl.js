// Affiche la fiche + le script Forge d'une carte de tests/db-forge.json
const path = require('path');
const root = '/root/mtg-table';
const db = require(path.join(root, 'tests/db-forge.json'));
const name = process.argv[2] || '';
const k = Object.keys(db).find((x) => (db[x].name || '').toLowerCase() === name.toLowerCase());
if (!k) { console.log('introuvable:', name); process.exit(1); }
const d = db[k];
console.log('KEY', k);
for (const f of ['name', 'nameFr', 'type', 'cost', 'power', 'toughness', 'loyalty', 'layout', 'text']) {
  if (d[f] != null) console.log(f.toUpperCase() + ':', d[f]);
}
if (d.forge) console.log('\n--- FORGE ---\n' + d.forge);
else console.log('\n(pas de script Forge)');
