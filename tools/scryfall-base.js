// tools/scryfall-base.js — construit la base locale des cartes à partir des fichiers Scryfall.
// Télécharge « all_cards » (toutes les impressions, toutes les langues) et en tire, pour chaque
// carte (oracle_id) : fiche anglaise + nom/type/texte français quand une impression FR existe.
// Écrit dans SQLite : cartebase(key, maj, json), cartebase_nom(nom, key), cartebase_build(id, t, cartes).
// Usage : node tools/scryfall-base.js [--garder]   (--garder conserve le .jsonl.gz téléchargé)
const fs = require('node:fs');
const zlib = require('node:zlib');
const readline = require('node:readline');
const crypto = require('node:crypto');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DB = (process.argv.find((a) => a.startsWith('--db=')) || '').slice(5) || process.env.MTG_BASE || '/var/lib/mtg/base/cartes.db';
const CACHE = process.env.MTG_BASE_CACHE || '/var/lib/mtg/base';
const GARDER = process.argv.includes('--garder');
// Génération du CONTENU de la base : à incrémenter quand on change ce qui est retenu (filtre des
// impressions hors carte, format des fiches…). Le client compare cette valeur à celle qu'il a en
// stock et retélécharge alors toute la base : les mises à jour « depuis » ne suffisent pas à
// faire disparaître de vieilles fiches ou de faux noms déjà enregistrés dans son navigateur.
const GEN = 2;
const UA = { 'User-Agent': 'mtg-table/1.0', Accept: 'application/json' };

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const faces = (c) => c.card_faces || [c];

async function telecharger() {
  const info = await (await fetch('https://api.scryfall.com/bulk-data', { headers: UA })).json();
  const d = info.data.find((x) => x.type === 'all_cards');
  const fichier = path.join(CACHE, 'all_cards.jsonl.gz');
  const marque = path.join(CACHE, 'all_cards.txt');
  if (fs.existsSync(fichier) && fs.existsSync(marque) && fs.readFileSync(marque, 'utf8') === d.updated_at) {
    console.log('fichier déjà à jour :', d.updated_at);
    return fichier;
  }
  console.log('téléchargement all_cards', (d.compressed_size / 1e6).toFixed(0), 'Mo…');
  const r = await fetch(d.jsonl_download_uri, { headers: UA });
  if (!r.ok) throw new Error('téléchargement refusé : HTTP ' + r.status);
  const tmp = fichier + '.part';
  await new Promise((res, rej) => {
    const out = fs.createWriteStream(tmp);
    r.body.pipeTo(new WritableStream({
      write(chunk) { return new Promise((ok) => out.write(chunk, ok)); },
      close() { out.end(); res(); },
      abort(e) { out.destroy(); rej(e); },
    })).catch(rej);
  });
  fs.renameSync(tmp, fichier);
  fs.writeFileSync(marque, d.updated_at);
  console.log('téléchargé :', (fs.statSync(fichier).size / 1e6).toFixed(0), 'Mo');
  return fichier;
}

// Une fiche compacte : ce que le moteur utilise pour jouer une carte.
// Scryfall sert une image « Localized image not available » (image_status = placeholder) quand
// une impression n'a pas de scan localisé : cette image ne doit jamais devenir l'illustration
// de la carte. On prend une autre impression de la même carte (française avec image, sinon anglaise).
const imgDe = (c) => {
  if (!c) return null;
  const u = c.image_uris || ((c.card_faces || [])[0] && c.card_faces[0].image_uris);
  return u && u.normal ? u.normal : null;
};
const imgDeB = (c) => {
  if (!c) return null;
  const f = (c.card_faces || [])[1];
  return f && f.image_uris && f.image_uris.normal ? f.image_uris.normal : null;
};
const imageOk = (c) => {
  if (!c) return false;
  const st = c.image_status || '';
  if (st === 'placeholder' || st === 'missing') return false;
  return !!(imgDe(c) || imgDeB(c));
};
function fiche(en, fr, enImg, frImg, ph, phb) {
  const F = faces(en);
  const p = fr || null;
  const PF = p ? faces(p) : null;
  // Illustration : jamais l'image « localisée indisponible ». On préfère une impression FR avec
  // une vraie image ; sinon l'impression anglaise avec une vraie image.
  const pI = imageOk(p) ? p : (imageOk(frImg) ? frImg : (imageOk(enImg) ? enImg : en));
  const pick = (arr, k) => {
    const vals = arr.map((x) => x[k]).filter(Boolean);
    const uniq = [...new Set(vals)];
    return uniq.length === 1 ? uniq[0] : vals.join(' // ');
  };
  const nf = p ? (p.printed_name || pick(PF, 'printed_name') || null) : null;
  const txt = (c, k) => (c[k] != null ? c[k] : faces(c).map((x) => x[k] || '').join('\n//\n'));
  const f = {
    n: en.name,
    nf,
    t: en.type_line || pick(F, 'type_line'),
    tf: p ? (p.printed_type_line || pick(PF, 'printed_type_line') || null) : null,
    x: txt(en, 'oracle_text'),
    xf: p ? (txt(p, 'printed_text') || null) : null,
    c: en.mana_cost != null && en.mana_cost !== '' ? en.mana_cost : (F[0].mana_cost || ''),
    m: en.cmc || 0,
    pi: en.power != null ? en.power : F[0].power,
    et: en.toughness != null ? en.toughness : F[0].toughness,
    l: en.loyalty != null ? en.loyalty : F[0].loyalty,
    col: en.colors || F[0].colors || [],
    ci: en.color_identity || [],
    lay: en.layout || null,
    img: imgDe(pI) || imgDe(en),
    imgb: imgDeB(pI) || imgDeB(en),
    faces: F.length > 1 ? F.map((f2, i) => ({ name: f2.name, nameFr: PF && PF[i] && PF[i].printed_name && PF[i].printed_name !== nf ? PF[i].printed_name : null, type: f2.type_line, cost: f2.mana_cost, text: f2.oracle_text, power: f2.power, toughness: f2.toughness })) : null,
  };
  // Anciennes adresses « Localized image not available » de cette carte : servent à réparer les
  // decks et parties déjà enregistrés (le client remplace l'image si elle est dans cette liste).
  if (ph && ph.size) f.ph = [...ph];
  if (phb && phb.size) f.phb = [...phb];
  return f;
}

(async () => {
  const fichier = await telecharger();
  fs.mkdirSync(path.dirname(DB), { recursive: true });
  const db = new DatabaseSync(DB);
  db.exec('PRAGMA journal_mode = DELETE; PRAGMA synchronous = FULL;');
  db.exec(`CREATE TABLE IF NOT EXISTS cartebase (key TEXT PRIMARY KEY, maj TEXT NOT NULL, json TEXT NOT NULL);
           CREATE TABLE IF NOT EXISTS cartebase_nom (nom TEXT PRIMARY KEY, key TEXT NOT NULL);
           CREATE TABLE IF NOT EXISTS cartebase_build (id INTEGER PRIMARY KEY CHECK (id = 1), t INTEGER NOT NULL, cartes INTEGER NOT NULL);
           CREATE TABLE IF NOT EXISTS cartebase_changement (build INTEGER NOT NULL, key TEXT NOT NULL, json TEXT, PRIMARY KEY (build, key));
           CREATE TABLE IF NOT EXISTS cartebase_gen (id INTEGER PRIMARY KEY CHECK (id = 1), gen INTEGER NOT NULL);`);

  const fr = new Map();   // oracle_id -> meilleure impression française (la plus récente)
  const en = new Map();   // oracle_id -> impression anglaise
  const dateEn = new Map();
  const enImg = new Map(), dateEnImg = new Map(); // meilleure impression anglaise AVEC une vraie image
  const frImg = new Map(), dateFrImg = new Map(); // meilleure impression française AVEC une vraie image
  const ph = new Map(), phb = new Map();         // anciennes adresses « Localisée indisponible » (recto / verso)
  const ajoutePh = (m, oid, u) => { if (!u) return; if (!m.has(oid)) m.set(oid, new Set()); m.get(oid).add(u); };
  // Impressions qui ne sont pas des cartes jouables : cartes « front » des boosters Jumpstart
  // (set_type memorabilia, layout front_card : type « Card », texte « (Theme color: …) »), cartes
  // artistiques (art_series, « X // X »), emblèmes… Elles portent le nom de vraies cartes (et
  // parfois un oracle_id à elles) : gardées dans la base, elles y créaient de fausses cartes
  // homonymes qui prenaient l'index des noms (Savage Lands devenait un « Card » sans type ni
  // capacité, illustré par la carte promo).
  const layoutsHorsCarte = new Set(['front_card', 'art_series', 'double_faced_token', 'emblem', 'vanguard', 'scheme', 'planar', 'augment', 'host']);
  const estCarteReelle = (c) => {
    if (!c || layoutsHorsCarte.has(c.layout || '')) return false;
    const t = String(c.type_line || '').trim();
    if (!t) return false;
    return !/^(Card|Token|Emblem|Vanguard|Scheme|Plane|Phenomenon)( \/\/ (Card|Token|Emblem|Vanguard|Scheme|Plane|Phenomenon))*$/.test(t);
  };
  const aTexte = (p) => !!(p && (p.printed_text || (p.card_faces && p.card_faces.some((f) => f.printed_text))));
  let lignes = 0;
  const rl = readline.createInterface({ input: fs.createReadStream(fichier).pipe(zlib.createGunzip()), crlfDelay: Infinity });
  for await (const ligne of rl) {
    if (!ligne || ligne[0] !== '{') continue;
    let c; try { c = JSON.parse(ligne); } catch (e) { continue; }
    lignes++;
    if (!estCarteReelle(c)) continue;
    const oid = c.oracle_id || c.id;
    if (!oid) continue;
    const date = c.released_at || '';
    if (c.lang === 'en') {
      if (!en.has(oid) || date > (dateEn.get(oid) || '')) { en.set(oid, c); dateEn.set(oid, date); }
      if (imageOk(c) && (!enImg.has(oid) || date > (dateEnImg.get(oid) || ''))) { enImg.set(oid, c); dateEnImg.set(oid, date); }
    }
    else if (c.lang === 'fr' && c.printed_name) {
      // Parmi les impressions françaises, on garde celle qui porte un texte imprimé : certaines
      // impressions n'ont que le nom en français (printed_text vide), et la carte restait sans texte FR.
      const anc = fr.get(oid);
      if (!anc || aTexte(c) || !aTexte(anc)) fr.set(oid, c);  // la dernière vue est la plus récente
      if (imageOk(c) && (!frImg.has(oid) || date > (dateFrImg.get(oid) || ''))) { frImg.set(oid, c); dateFrImg.set(oid, date); }
    }
    if ((c.lang === 'en' || c.lang === 'fr') && (c.image_status === 'placeholder' || c.image_status === 'missing')) {
      const fc = faces(c);
      const u0 = (fc[0] && fc[0].image_uris && fc[0].image_uris.normal) || imgDe(c);
      const u1 = fc[1] && fc[1].image_uris && fc[1].image_uris.normal;
      ajoutePh(ph, oid, u0); ajoutePh(phb, oid, u1);
    }
  }
  console.error('impressions lues :', lignes, '| cartes anglaises :', en.size, '| avec version FR :', fr.size, '| FR avec image :', frImg.size, '| images localisées manquantes :', ph.size);

  const build = Date.now();
  const getOld = db.prepare('SELECT json FROM cartebase WHERE key = ?');
  const upCard = db.prepare('INSERT INTO cartebase (key, maj, json) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET maj = excluded.maj, json = excluded.json');
  const upNom = db.prepare('INSERT INTO cartebase_nom (nom, key) VALUES (?, ?) ON CONFLICT(nom) DO UPDATE SET key = excluded.key');
  const upChg = db.prepare('INSERT OR REPLACE INTO cartebase_changement (build, key, json) VALUES (?, ?, ?)');
  const rectos = new Map(); for (const [oid, c] of en) rectos.set(norm(String(c.name || '').split(' // ')[0]), oid);
  let neufs = 0, changes = 0;
  db.exec('BEGIN');
  for (const [oid, c] of en) {
    const json = JSON.stringify(fiche(c, fr.get(oid), enImg.get(oid), frImg.get(oid), ph.get(oid), phb.get(oid)));
    const maj = crypto.createHash('sha1').update(json).digest('hex').slice(0, 12);
    const old = getOld.get(oid);
    const oldMaj = old ? JSON.parse(old.json).h : null;
    upCard.run(oid, maj, JSON.stringify(Object.assign(JSON.parse(json), { h: maj })));
    if (!old) neufs++;
    else if (oldMaj !== maj) { changes++; upChg.run(build, oid, json); }
    upNom.run(norm(c.name), oid);
    // Le nom d'une FACE ARRIÈRE ne doit jamais voler celui d'une vraie carte : « Emeritus of Truce //
    // Swords to Plowshares » ne doit pas prendre l'index de « Swords to Plowshares ». On n'ajoute donc
    // un nom de face que s'il n'est le recto d'aucune autre carte.
    const f = faces(c);
    if (f.length > 1) for (const x of f) { const nm = norm(x.name); const autre = rectos.get(nm); if (autre == null || autre === oid) upNom.run(nm, oid); }
  }
  db.exec('COMMIT');
  // Cartes (et noms) qui ne sont plus dans la base — fausses cartes homonymes d'avant le filtre,
  // impressions retirées par Scryfall… : on les efface pour qu'elles ne soient plus servies.
  let retirees = 0;
  const delCard = db.prepare('DELETE FROM cartebase WHERE key = ?');
  const delNom = db.prepare('DELETE FROM cartebase_nom WHERE nom = ?');
  db.exec('BEGIN');
  for (const r of db.prepare('SELECT key FROM cartebase').all()) if (!en.has(r.key)) { delCard.run(r.key); retirees++; }
  for (const r of db.prepare('SELECT nom, key FROM cartebase_nom').all()) if (!en.has(r.key)) delNom.run(r.nom);
  db.exec('COMMIT');
  db.prepare('INSERT INTO cartebase_gen (id, gen) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET gen = excluded.gen').run(GEN);
  db.prepare('INSERT INTO cartebase_build (id, t, cartes) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET t = excluded.t, cartes = excluded.cartes').run(build, en.size);
  // Purge des changements trop anciens (30 jours) : le client qui revient après reprend tout
  db.prepare('DELETE FROM cartebase_changement WHERE build < ?').run(Date.now() - 30 * 864e5);
  const total = db.prepare('SELECT COUNT(*) n FROM cartebase').get().n;
  db.close();
  if (!GARDER) { try { fs.unlinkSync(fichier); fs.unlinkSync(path.join(CACHE, 'all_cards.txt')); } catch (e) { /* absent */ } }
  console.log(`base : ${total} cartes | nouvelles ${neufs} | modifiées ${changes} | retirées ${retirees} | gen ${GEN} | build ${build}`);
})();
