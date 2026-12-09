// Rafraîchit le corpus de mesure depuis la bibliothèque publiée du site (#DECK v2 dans la feuille Google).
// Usage : node tests/refresh-decks.js [--dry]
// - écrit tests/decks-site.json (tous les decks publiés, dernière version de chacun)
// - complète tests/db-site.json avec les cartes absentes (Scryfall) + leur script Forge
// Aucune requête n'est faite vers le site mtg-table lui-même : la feuille publiée est lue sans compte.
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const CSV = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vQaFy-VfdIgh9uzMcWliESoIOsBE6LsAT6aC5_SYjH4R5O7kGiVQaVoiFMYPMtj7PYSKm7hz-VsOWOr/pub?gid=1240348150&single=true&output=csv';
const FORGE = 'https://raw.githubusercontent.com/Card-Forge/forge/master/forge-gui/res/cardsfolder/';
const DRY = process.argv.includes('--dry');
const UA = 'mtg-table-refresh (local tool)';

function parseCsv(t) {
  const out = []; let row = [], cur = '', q = false;
  for (let i = 0; i < t.length; i++) { const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n') { row.push(cur); out.push(row); row = []; cur = ''; }
    else if (ch !== '\r') cur += ch; }
  if (cur || row.length) { row.push(cur); out.push(row); }
  return out;
}

const fslug = (n) => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/['",!?.:;()]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
function forgeFiles(name) {
  const all = String(name).split(' // ').join(' ');
  const out = [];
  for (const n of [all, String(name).split(' // ')[0]]) for (const v of [n.replace(/&/g, 'and'), n, n.replace(/\./g, ' ')]) {
    const s = fslug(v); if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

async function fetchForge(d, ex) {
  const base = String(d.name).split(' // ')[0];
  const guard = new RegExp('^Name:' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$', 'im');
  let fallback = '';
  const paths = (ex ? [ex] : []).concat(forgeFiles(d.name).map((s) => s[0] + '/' + s), forgeFiles(d.name).map((s) => 'upcoming/' + s));
  for (const s of paths) {
    let r; try { r = await fetch(FORGE + s + '.txt', { headers: { 'User-Agent': UA } }); } catch (e) { return null; }
    if (r.status === 404) continue;
    if (!r.ok) return null;
    const t = await r.text();
    const clean = t.split(/\r?\n/).filter((l) => l && !/^(Oracle|AI|Deck\w*|Picture|ManaCost|Types|PT|Loyalty|Colors|Text|FlavorName):/.test(l)
      && !/^SVar:(AI\w*|Play\w*|Picture|Has\w*|Must\w*|NonStacking)/.test(l)).join('\n');
    if (guard.test(t)) return clean;
    if (!fallback) fallback = clean; // nom FR dans les decks, nom EN dans le script Forge
  }
  return fallback;
}

const norm = (c) => {
  const faces = Array.isArray(c.card_faces) && c.card_faces.length ? c.card_faces.map((f) => ({
    name: f.name, type: f.type_line || '', cost: f.mana_cost || '', text: f.oracle_text || '',
    power: f.power == null ? null : String(f.power), toughness: f.toughness == null ? null : String(f.toughness),
  })) : null;
  const join = (fn) => (faces ? faces.map(fn).join(' // ') : null);
  return {
    key: c.id, name: c.name, type: c.type_line || '',
    text: c.oracle_text != null ? c.oracle_text : (faces ? faces.map((f) => f.text).join('\n//\n') : ''),
    cost: c.mana_cost != null && c.mana_cost !== '' ? c.mana_cost : (join((f) => f.cost) || ''),
    cmc: c.cmc || 0,
    power: c.power == null ? null : String(c.power), toughness: c.toughness == null ? null : String(c.toughness),
    loyalty: c.loyalty == null ? null : String(c.loyalty), layout: c.layout || 'normal', faces: faces, forge: '',
  };
};

(async () => {
  // 1. bibliothèque publiée
  const res = await fetch(CSV, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error('feuille illisible : HTTP ' + res.status);
  const rows = parseCsv(await res.text());
  const latest = new Map();
  for (const c of rows.slice(1)) {
    if (!/#DECK v2/.test(String(c[2] || ''))) continue;
    let j = null; try { j = JSON.parse(c[3]); } catch (e) { continue; }
    let d = j.r; try { d = typeof j.r === 'string' ? JSON.parse(j.r) : j.r; } catch (e) { continue; }
    if (!d || !d.id || d.deleted) continue;
    const prev = latest.get(d.id); if (!prev || (d.v || 0) > (prev.v || 0)) latest.set(d.id, d);
  }
  const decks = [...latest.values()].filter((d) => (d.cards || []).length);
  const out = decks.map((d) => ({
    name: d.name || '(sans nom)', author: d.author || d.owner || '',
    cards: d.cards.map((c) => ({ name: (d.names && d.names[c.key]) || c.name || c.key, n: c.n || 1, cmd: !!c.cmd })),
  })).filter((d) => d.cards.every((c) => c.name));
  console.log('decks publiés :', decks.length, '| exportables :', out.length);

  // 2. cartes manquantes — la clé du site n'est PAS un identifiant Scryfall : on passe par le NOM
  const dbSite = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/db-site.json'), 'utf8'));
  const dbForge = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/db-forge.json'), 'utf8'));
  const have = new Set([...Object.keys(dbSite), ...Object.keys(dbForge)]);
  const missing = []; // { key, name }
  const seenKey = new Set();
  for (const d of decks) for (const c of d.cards) {
    if (have.has(c.key) || seenKey.has(c.key)) continue;
    const nm = (d.names && d.names[c.key]) || c.name;
    if (!nm) continue;
    seenKey.add(c.key); missing.push({ key: c.key, name: nm });
  }
  console.log('cartes absentes de mes bases :', missing.length);

  // 3. Scryfall par nom (collection, 75 par requête), puis repli carte par carte (noms FR)
  const byName = new Map(); // nom demandé -> carte normalisée
  for (let i = 0; i < missing.length; i += 75) {
    const batch = missing.slice(i, i + 75);
    const r = await fetch('https://api.scryfall.com/cards/collection', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
      body: JSON.stringify({ identifiers: batch.map((m) => ({ name: m.name })) }),
    });
    if (!r.ok) { console.error('Scryfall HTTP', r.status, (await r.text()).slice(0, 200)); break; }
    const j = await r.json();
    for (const c of j.data || []) byName.set(c.name, norm(c));
    await new Promise((s) => setTimeout(s, 700));
  }
  const rest = missing.filter((m) => !byName.has(m.name));
  console.log('résolues par lot :', missing.length - rest.length, '| à réessayer une à une :', rest.length);
  for (const m of rest) {
    for (const url of ['https://api.scryfall.com/cards/named?fuzzy=' + encodeURIComponent(m.name) + '&include_multilingual=true',
                       'https://api.scryfall.com/cards/named?fuzzy=' + encodeURIComponent(String(m.name).split(' // ')[0])]) {
      let r; try { r = await fetch(url, { headers: { 'User-Agent': UA } }); } catch (e) { break; }
      if (r.ok) { const c = await r.json(); byName.set(m.name, norm(c)); break; }
      await new Promise((s) => setTimeout(s, 120));
    }
    await new Promise((s) => setTimeout(s, 120));
  }
  console.log('cartes résolues au total :', byName.size, '/', missing.length);

  // 4. scripts Forge pour les cartes résolues, rangées sous la CLÉ DU SITE
  const ex = JSON.parse(fs.readFileSync(path.join(ROOT, 'js/forge-names.json'), 'utf8'));
  const fetched = []; let withForge = 0;
  for (const m of missing) {
    const d0 = byName.get(m.name); if (!d0) continue;
    const d = Object.assign({}, d0, { key: m.key }); // la clé du deck reste celle du site
    const f = await fetchForge(d, ex[String(d.name).split(' // ')[0]]);
    d.forge = f || '';
    if (d.forge) withForge++;
    fetched.push(d);
    if (fetched.length % 10 === 0) console.log('  forge', fetched.length, '/', missing.length);
    await new Promise((s) => setTimeout(s, 120));
  }
  console.log('cartes ajoutées :', fetched.length, '| avec script Forge :', withForge);

  // 5. écriture
  if (DRY) { console.log('(dry) rien écrit — decks :', out.length, '| cartes ajoutées :', fetched.length); return; }
  for (const d of fetched) dbSite[d.key] = d;
  fs.writeFileSync(path.join(ROOT, 'tests/db-site.json'), JSON.stringify(dbSite));
  fs.writeFileSync(path.join(ROOT, 'tests/decks-site.json'), JSON.stringify(out));
  console.log('écrit : tests/decks-site.json (' + out.length + ' decks) et tests/db-site.json (' + Object.keys(dbSite).length + ' cartes)');
})().catch((e) => { console.error('ÉCHEC', e && e.message); process.exit(1); });
