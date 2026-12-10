// Récupère les cartes signalées par les joueurs (base du site, /api/cartes) :
// télécharge les scripts Forge manquants et complète tests/db-forge.json.
// Usage : node tools/fetch-cartes.js [--dry]
const fs = require('fs');
const path = require('path');
const https = require('https');

const SITE = path.join(__dirname, '..');
const DBF = path.join(SITE, 'tests', 'db-forge.json');
// Source : l'API du site (miroir local 8787 par défaut, --url pour viser la prod)
const API = (process.argv.includes('--url') ? process.argv[process.argv.indexOf('--url') + 1] : 'http://127.0.0.1:8787').replace(/\/+$/, '') + '/api/cartes';
const DRY = process.argv.includes('--dry');

function get(url, opt) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, Object.assign({ headers: { 'User-Agent': 'mtg-table-fetch' } }, opt || {}), (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) return resolve(get(res.headers.location));
      if (res.statusCode !== 200) { res.resume(); return resolve(null); }
      let b = ''; res.setEncoding('utf8'); res.on('data', (c) => (b += c)); res.on('end', () => resolve(b));
    });
    req.on('error', () => resolve(null));
    req.setTimeout(25000, () => { req.destroy(); resolve(null); });
  });
}
function post(url, body) {
  return new Promise((resolve) => {
    const u = new URL(url);
    const req = https.request({ hostname: u.hostname, path: u.pathname + u.search, method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'mtg-table-fetch' } }, (res) => {
      let b = ''; res.setEncoding('utf8'); res.on('data', (c) => (b += c)); res.on('end', () => resolve(b));
    });
    req.on('error', () => resolve(null));
    req.write(JSON.stringify(body)); req.end();
  });
}
const slug = (n) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'`]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
const variants = (n) => {
  const out = []; const s = slug(n); out.push(`${s[0]}/${s}`);
  const s2 = slug(n.replace(/[^A-Za-z0-9 ]+/g, ' ')); out.push(`${s2[0]}/${s2}`);
  if (/ \/\/ /.test(n)) { const f = slug(n.split(' // ')[0]); out.push(`${f[0]}/${f}`); out.push(`${f[0]}/${slug(n.replace(' // ', '_'))}`); }
  return [...new Set(out)];
};
async function forgeScript(name) {
  for (const p of variants(name)) {
    const t = await get(`https://raw.githubusercontent.com/Card-Forge/forge/master/forge-gui/res/cardsfolder/${p}.txt`);
    if (t && /^Name:/m.test(t)) return { path: p, text: t };
  }
  return null;
}
async function scryfall(names) {
  const out = {};
  for (let i = 0; i < names.length; i += 75) {
    const chunk = names.slice(i, i + 75);
    const r = await post('https://api.scryfall.com/cards/collection', { identifiers: chunk.map((n) => ({ name: n.split(' // ')[0] })) });
    try {
      const j = JSON.parse(r || '{}');
      for (const c of j.data || []) {
        const F = c.card_faces || [c];
        out[c.name] = {
          key: c.oracle_id || c.id, name: c.name, nameFr: null, img: null,
          type: c.type_line || F.map((f) => f.type_line).join(' // '),
          text: c.oracle_text != null ? c.oracle_text : F.map((f) => f.oracle_text || '').join('\n//\n'),
          cost: c.mana_cost != null && c.mana_cost !== '' ? c.mana_cost : (F[0].mana_cost || ''),
          cmc: c.cmc || 0, power: c.power != null ? c.power : F[0].power, toughness: c.toughness != null ? c.toughness : F[0].toughness,
          loyalty: c.loyalty != null ? c.loyalty : F[0].loyalty, layout: c.layout,
          faces: F.length > 1 ? F.map((f) => ({ name: f.name, type: f.type_line, cost: f.mana_cost, text: f.oracle_text, power: f.power, toughness: f.toughness })) : null,
        };
      }
    } catch (e) { /* ignore */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  return out;
}

(async () => {
  const dbf = JSON.parse(fs.readFileSync(DBF, 'utf8'));
  const have = new Set(Object.values(dbf).map((v) => v.name));
  const brut = await get(API + '?days=60&t=' + Date.now());
  if (!brut) { console.log('API illisible (réseau ?) — ' + API); return; }
  let rapports = []; try { rapports = JSON.parse(brut).rapports || []; } catch (e) { console.log('Réponse inattendue'); return; }
  const wanted = new Map(); // nom -> nombre de signalements
  for (const o of rapports) {
    for (const c of (o && o.cards) || []) {
      const n = typeof c === 'string' ? c : c && c.n;
      if (n && typeof n === 'string') wanted.set(n, (wanted.get(n) || 0) + 1);
    }
  }
  const missing = [...wanted.keys()].filter((n) => !have.has(n) && !have.has(n.split(' // ')[0]));
  console.log(`Signalements : ${rows.length - 1} ligne(s), ${wanted.size} carte(s) distincte(s), ${missing.length} sans script Forge.`);
  if (!missing.length) { console.log('Rien à récupérer.'); return; }
  const sc = await scryfall(missing);
  let added = 0, noScr = [];
  for (const n of missing) {
    const sf = sc[n] || sc[n.split(' // ')[0]];
    const f = await forgeScript(n);
    if (!f) { noScr.push(n); continue; }
    if (!sf) { noScr.push(n + ' (Scryfall introuvable)'); continue; }
    if (DRY) { console.log(`[dry] ${n} → ${f.path}`); added++; continue; }
    dbf[sf.key] = Object.assign({}, sf, { forge: f.text });
    have.add(n); added++;
  }
  if (!DRY && added) fs.writeFileSync(DBF, JSON.stringify(dbf, null, 1));
  console.log(`${DRY ? '[dry] ' : ''}Ajoutés : ${added} | sans script Forge : ${noScr.length}`);
  if (noScr.length) console.log('  ' + noScr.slice(0, 25).join(', ') + (noScr.length > 25 ? ' …' : ''));
})();
