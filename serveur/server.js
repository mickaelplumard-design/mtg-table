'use strict';
// API d'historique des parties — Magic entre amis.
// Node 26 + node:sqlite, aucune dépendance npm. Écoute uniquement en local (Caddy fait le proxy).
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.MTG_PORT || 8787);
const DB_FILE = process.env.MTG_DB || '/var/lib/mtg/mtg.db';
const MAX_BODY = 120 * 1024;      // une partie = quelques centaines d'octets
const MAX_SAVE = 8 * 1024 * 1024; // un etat de partie complet (plateau, cimetieres, cartes)
const MAX_DECK = 900 * 1024;      // un deck = liste + fiches de cartes
const MAX_DECKS = 8 * 1024 * 1024;
const MAX_PAR_MINUTE = Math.max(10, Number(process.env.MTG_QUOTA) || 300); // par IP (MTG_QUOTA pour les tests)
const MAX_FORGE_PAR_MINUTE = Math.max(60, Number(process.env.MTG_FORGE_QUOTA) || 1200); // scripts Forge : un import en demande ~100 d'un coup
const NTFY_SALLES = process.env.MTG_NTFY || 'https://ntfy.sh/mtgtable-fr-v1-salles-k7q2'; // topic public des salles ouvertes

fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
const db = new DatabaseSync(DB_FILE);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS games (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    key        TEXT    NOT NULL UNIQUE,
    code       TEXT,
    played_at  INTEGER NOT NULL,
    players    TEXT    NOT NULL,
    winner     TEXT,
    decks      TEXT    NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS games_played_at ON games (played_at);
  -- Sauvegardes de partie : l'hote tient l'etat, mais le serveur en garde une copie.
  -- Si son ordinateur tombe, n'importe qui peut rouvrir la salle et reprendre la partie.
  CREATE TABLE IF NOT EXISTS saves (
    code       TEXT PRIMARY KEY,
    state      TEXT    NOT NULL,
    host       TEXT,
    players    TEXT,
    phase      TEXT,
    turn       INTEGER,
    pl         TEXT,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS saves_updated ON saves (updated_at);
  -- Parties supprimées par leur hôte : on garde la date pour que les autres appareils
  -- retirent leur copie locale (et ne la repoussent pas au serveur) même s'ils ont raté l'annonce.
  CREATE TABLE IF NOT EXISTS saves_supprimees (
    code TEXT PRIMARY KEY,
    at   INTEGER NOT NULL
  );
  -- Signalements : bugs d'interface et cartes que le moteur ne joue pas encore
  CREATE TABLE IF NOT EXISTS bugs (
    id     INTEGER PRIMARY KEY AUTOINCREMENT,
    pseudo TEXT,
    desc   TEXT NOT NULL,
    ctx    TEXT,
    at     INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS cartes (
    id     INTEGER PRIMARY KEY AUTOINCREMENT,
    pseudo TEXT,
    deck   TEXT,
    json   TEXT NOT NULL,
    at     INTEGER NOT NULL
  );
  -- Bibliotheque de decks : identifiant, auteur et version croissante ; la version
  -- recente gagne, une suppression est un enregistrement marque 'deleted'.
  CREATE TABLE IF NOT EXISTS decks (
    id         TEXT PRIMARY KEY,
    author     TEXT,
    v          INTEGER NOT NULL,
    deleted    INTEGER NOT NULL DEFAULT 0,
    json       TEXT    NOT NULL,
    updated_at INTEGER NOT NULL
  );
  -- Illustrations choisies : une carte garde l'illustration retenue par un joueur, pour tout le monde.
  CREATE TABLE IF NOT EXISTS arts (
    key    TEXT PRIMARY KEY,
    img    TEXT NOT NULL,
    img_back TEXT,
    auteur TEXT,
    at     INTEGER NOT NULL
  );
  -- Identite legere : le pseudo et la couleur choisis, retenus derriere un cookie.
  -- Aucun mot de passe : ce n'est pas un compte, c'est un signet pour se reconnaitre.
  CREATE TABLE IF NOT EXISTS users (
    uid        TEXT PRIMARY KEY,
    name       TEXT    NOT NULL,
    color      TEXT,
    created_at INTEGER NOT NULL,
    seen_at    INTEGER NOT NULL
  );
  -- Derniere couleur utilisee par chaque joueur : partagee entre tous les appareils
  -- pour colorer son pseudo dans les statistiques, la bibliotheque et les salles.
  CREATE TABLE IF NOT EXISTS player_colors (
    name_key   TEXT PRIMARY KEY,
    name       TEXT    NOT NULL,
    color      TEXT    NOT NULL,
    at         INTEGER NOT NULL
  );
  -- Illustrations personnelles : chaque joueur a ses propres choix, rattaches a son
  -- pseudo (donc retrouves sur ses autres appareils). Personne d'autre ne peut les modifier.
  CREATE TABLE IF NOT EXISTS user_arts (
    owner    TEXT    NOT NULL,
    key      TEXT    NOT NULL,
    img      TEXT    NOT NULL,
    img_back TEXT,
    at       INTEGER NOT NULL,
    PRIMARY KEY (owner, key)
  );
  CREATE INDEX IF NOT EXISTS user_arts_owner ON user_arts (owner);
  -- Illustrations propres à un deck : une ligne remplace l'illustration de référence pour
  -- cette carte uniquement dans ce deck. img peut être vide : choix explicite « illustration
  -- d'origine », qui protège aussi ce deck d'un futur changement de référence.
  CREATE TABLE IF NOT EXISTS user_deck_arts (
    owner    TEXT    NOT NULL,
    deck_id  TEXT    NOT NULL,
    key      TEXT    NOT NULL,
    img      TEXT    NOT NULL,
    img_back TEXT,
    at       INTEGER NOT NULL,
    PRIMARY KEY (owner, deck_id, key)
  );
  CREATE INDEX IF NOT EXISTS user_deck_arts_owner ON user_deck_arts (owner);
  -- Réglages audio (radio, sons) : rattachés au pseudo, donc retrouvés sur tous ses appareils.
  CREATE TABLE IF NOT EXISTS user_prefs (
    name_key   TEXT PRIMARY KEY,
    name       TEXT,
    prefs      TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
  -- Alias de joueurs : un ancien pseudo est rattache au pseudo canonique (stats, parties, decks).
  CREATE TABLE IF NOT EXISTS player_aliases (
    avant TEXT PRIMARY KEY,
    apres TEXT NOT NULL,
    at    INTEGER NOT NULL
  );
`);

// Proprietaire d'une sauvegarde (cookie mtg_uid) : ajoutee apres coup, bases existantes comprises
try { db.exec('ALTER TABLE saves ADD COLUMN uid TEXT'); } catch (e) { /* colonne deja presente */ }
// Commandants de chaque joueur (nom, illustration, couleurs), pour les pastilles de la liste des salles
try { db.exec('ALTER TABLE saves ADD COLUMN pl TEXT'); } catch (e) { /* colonne deja presente */ }

const insGame = db.prepare('INSERT OR IGNORE INTO games (key, code, played_at, players, winner, decks, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
const selRange = db.prepare('SELECT played_at, players, winner, decks FROM games WHERE played_at >= ? ORDER BY played_at ASC LIMIT 4000');
const countAll = db.prepare('SELECT COUNT(*) AS n FROM games');

const putSave = db.prepare(`INSERT INTO saves (code, state, host, players, phase, turn, pl, updated_at, uid)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(code) DO UPDATE SET state = excluded.state, host = excluded.host, players = excluded.players,
    phase = excluded.phase, turn = excluded.turn, pl = excluded.pl, updated_at = excluded.updated_at,
    uid = COALESCE(excluded.uid, saves.uid)`);
const getSave = db.prepare('SELECT code, state, host, players, phase, turn, pl, updated_at, uid FROM saves WHERE code = ?');
const listSaves = db.prepare('SELECT code, host, players, phase, turn, pl, updated_at, uid FROM saves WHERE updated_at >= ? ORDER BY (phase = \'game\') DESC, updated_at DESC LIMIT 60');
const delSave = db.prepare('DELETE FROM saves WHERE code = ?');
const markSaveDeleted = db.prepare('INSERT INTO saves_supprimees (code, at) VALUES (?, ?) ON CONFLICT(code) DO UPDATE SET at = excluded.at');
const listSaveDeleted = db.prepare('SELECT code, at FROM saves_supprimees WHERE at >= ? ORDER BY at DESC LIMIT 500');

// Nettoyage : une sauvegarde dont l'état contient déjà un gagnant ne doit plus jamais rester
// dans « Salles ouvertes » (ancien « Retour au salon » qui passait la partie finie en lobby).
try {
  for (const r of db.prepare('SELECT code, state FROM saves').all()) {
    let st = null; try { st = JSON.parse(r.state); } catch (e) { st = null; }
    if (st && st.winner) { delSave.run(r.code); markSaveDeleted.run(r.code, Date.now()); }
  }
} catch (e) { /* base ancienne : rien à nettoyer */ }

const insBug = db.prepare('INSERT INTO bugs (pseudo, desc, ctx, at) VALUES (?, ?, ?, ?)');
const listBug = db.prepare('SELECT pseudo, desc, ctx, at FROM bugs WHERE at >= ? ORDER BY at DESC LIMIT 200');
const insCartes = db.prepare('INSERT INTO cartes (pseudo, deck, json, at) VALUES (?, ?, ?, ?)');
const listCartes = db.prepare('SELECT pseudo, deck, json, at FROM cartes WHERE at >= ? ORDER BY at DESC LIMIT 200');

const getDeck = db.prepare('SELECT json FROM decks WHERE id = ?');
const putDeck = db.prepare(`INSERT INTO decks (id, author, v, deleted, json, updated_at)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET author = decks.author, v = excluded.v, deleted = excluded.deleted,
    json = excluded.json, updated_at = excluded.updated_at
  WHERE excluded.v > decks.v AND lower(trim(excluded.author)) = lower(trim(decks.author))`);
const listDecks = db.prepare('SELECT json FROM decks ORDER BY updated_at DESC LIMIT 2000');
const CODE_OK = /^[A-Z0-9]{4,8}$/;

// ---------------------------------------------------------------------------
// Moteur de jeu et salles « serveur maître » : l'état de la partie vit côté
// serveur, les navigateurs ne sont plus que des afficheurs/joueurs.
// ---------------------------------------------------------------------------
const RACINE_MTG = path.join(__dirname, '..');
let MOTEUR_OK = false;
try {
  const vm = require('node:vm');
  global.window = global;
  global.self = global;
  if (!global.document) Object.defineProperty(global, 'document', { value: {
    querySelectorAll: () => [], querySelector: () => null, addEventListener: () => {},
    createElement: () => ({ style: {}, appendChild() {}, setAttribute() {} }), body: { appendChild() {} },
  }, configurable: true });
  try { Object.defineProperty(global, 'localStorage', { value: { getItem: () => null, setItem: () => {}, removeItem: () => {} }, configurable: true }); } catch (e) { /* ignore */ }
  if (!global.location) Object.defineProperty(global, 'location', { value: { hostname: 'localhost', href: 'http://localhost/', origin: 'http://localhost' }, configurable: true });
  if (!global.navigator) { try { Object.defineProperty(global, 'navigator', { value: { userAgent: 'node' }, configurable: true }); } catch (e) { /* ignore */ } }
  for (const f of ['js/card-types.js', 'js/state.js', 'js/forge-tokens.js', 'js/rules.js']) {
    vm.runInThisContext(fs.readFileSync(path.join(RACINE_MTG, f), 'utf8'), { filename: f });
  }
  MOTEUR_OK = !!(global.MT && global.MT.State && global.MT.Rules && typeof global.MT.State.apply === 'function' && typeof global.MT.State.viewFor === 'function');
  if (!MOTEUR_OK) console.error('[mtg-api] moteur de jeu incomplet');
} catch (e) {
  console.error('[mtg-api] moteur de jeu indisponible :', e && e.message);
}

const salles = new Map();         // code -> salle (état maître + abonnés SSE)
const SALLES_EXPIRE = 60 * 60000; // salle sans aucun joueur connecté depuis 1 h : retirée de la mémoire (sauvegarde gardée)
const SALLES_PING = 25000;
const SALLES_PING_ETAT = 2000; // petite balise d'état : détecte un événement perdu en quelques secondes
// Radios web communes : le serveur ne diffuse qu'un identifiant de cette liste (jamais une URL libre).
// Doit rester aligné avec js/live.js (mêmes clés, mêmes libellés).
const RADIOS = {
  fippop: { name: 'FIP Pop', url: 'https://icecast.radiofrance.fr/fippop-midfi.mp3' },
  fiprock: { name: 'FIP Rock', url: 'https://icecast.radiofrance.fr/fiprock-midfi.mp3' },
  fiphiphop: { name: 'FIP Hip-Hop', url: 'https://icecast.radiofrance.fr/fiphiphop-midfi.mp3' },
  fipelectro: { name: 'FIP Electro', url: 'https://icecast.radiofrance.fr/fipelectro-midfi.mp3' },
  fipgroove: { name: 'FIP Groove', url: 'https://icecast.radiofrance.fr/fipgroove-midfi.mp3' },
  fipnouveautes: { name: 'FIP Nouveautés', url: 'https://icecast.radiofrance.fr/fipnouveautes-midfi.mp3' },
  fip: { name: 'FIP', url: 'https://icecast.radiofrance.fr/fip-midfi.mp3' },
  radioparadise: { name: 'Radio Paradise', url: 'https://stream.radioparadise.com/mp3-128' },
  rpmellow: { name: 'Radio Paradise Mellow', url: 'https://stream.radioparadise.com/mellow-192' },
  rprock: { name: 'Radio Paradise Rock', url: 'https://stream.radioparadise.com/rock-192' },
  swisspop: { name: 'Radio Swiss Pop', url: 'https://stream.srg-ssr.ch/srgssr/rsp/mp3/128' },
  fipmetal: { name: 'FIP Metal', url: 'https://icecast.radiofrance.fr/fipmetal-midfi.mp3' },
};
const VOX_MAX = 8; // participants au vocal intégré par salle (joueurs + spectateurs)
const radioVide = () => ({ key: '', name: '', url: '', playing: false, by: '', at: 0 });
function listeVoix(room) {
  return [...((room && room.voice) || new Map()).values()].map((v) => ({ cid: v.cid, name: v.name, muted: !!v.muted, pid: v.pid || '' }));
}
function diffuserLive(room, event, data, saufCid) {
  if (!room || room.fermee) return;
  const txt = JSON.stringify(data);
  for (const c of room.clients.values()) {
    if (!c || !c.res || (saufCid && c.cid === saufCid)) continue;
    try { ecrireSSE(c, event, txt); } catch (e) { /* connexion fermée */ }
  }
}
// Direct « site » : une seule radio et un seul salon vocal communs à tout le site (toutes les pages
// ouvertes, salle d'attente comme parties). Indépendant des salles de jeu.
const liveSite = { radio: radioVide(), voice: new Map(), clients: new Map() };
function listeVoixSite() {
  return [...liveSite.voice.values()].map((v) => ({ cid: v.cid, name: v.name, muted: !!v.muted, pid: '' }));
}
function diffuserSiteLive(event, data, saufCid) {
  const txt = JSON.stringify(data);
  for (const c of liveSite.clients.values()) {
    if (!c || !c.res || (saufCid && c.cid === saufCid)) continue;
    try { ecrireSSE(c, event, txt); } catch (e) { /* connexion fermée */ }
  }
}
function programmeFermetureLive(c) {
  if (!c) return;
  clearTimeout(c.timer);
  c.timer = setTimeout(() => {
    if (c.res) return;
    liveSite.clients.delete(c.cid);
    if (liveSite.voice.delete(c.cid)) diffuserSiteLive('voice', { t: 'members', members: listeVoixSite() });
    if (!liveSite.clients.size) liveSite.radio = radioVide();
  }, 15000);
}
const nouveauCid = () => 'c' + require('node:crypto').randomBytes(9).toString('hex');
const cleNomSalle = (n) => String(n || '').toLowerCase().replace(/\s*\(admin\)\s*$/i, '').replace(/\s+/g, ' ').trim();

function publierAnnonce(info) {
  if (NTFY_SALLES === 'off') return;
  try {
    fetch(NTFY_SALLES, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(info), signal: AbortSignal.timeout(5000) }).catch(() => {});
  } catch (e) { /* relais indisponible : la salle reste jouable */ }
}

function resumeSalle(room) {
  const st = room.state;
  const pids = st.order.filter((q) => st.players[q] && st.players[q].name);
  return {
    code: room.code,
    host: (st.players[st.hostPid] || {}).name || '?',
    players: pids.map((q) => st.players[q].name),
    phase: st.phase,
    turn: st.turn ? st.turn.n : 0,
    specs: Object.keys(st.spectators || {}).length,
    pl: commandants(st),
  };
}

function planifierAnnonce(room, force) {
  if (!room || room.fermee) return;
  const st = room.state, now = Date.now(), idle = now - room.lastAct;
  const connectes = room.clients.size;
  const hide = (st.phase === 'game' && !!st.winner)
    || (st.phase !== 'game' && connectes <= 1 && idle > 30 * 60000)
    || idle > 60 * 60000;
  if (hide) {
    if (!room.annHidden) { room.annHidden = true; room.annSig = ''; publierAnnonce({ code: room.code, closed: true }); }
    return;
  }
  if (room.annHidden) { room.annHidden = false; force = true; }
  const info = resumeSalle(room);
  const sig = JSON.stringify(info);
  if (!force && sig === room.annSig) return;
  const wait = room.annT ? Math.max(0, 30000 - (Date.now() - room.annT)) : 0;
  if (wait > 0) {
    clearTimeout(room.annTimer);
    room.annTimer = setTimeout(() => { room.annTimer = null; planifierAnnonce(room, false); }, wait);
    return;
  }
  room.annSig = sig; room.annT = Date.now();
  publierAnnonce(info);
}

function ecrireSSE(client, event, data) {
  if (!client || !client.res) return;
  try { client.res.write('event: ' + event + '\ndata: ' + data + '\n\n'); }
  catch (e) { /* connexion fermée : nettoyée par res.on('close') */ }
}

function dbDelta(st, sent) {
  const d = {}; let any = false;
  for (const k in (st.db || {})) if (!sent.has(k)) { d[k] = st.db[k]; sent.add(k); any = true; }
  return any ? d : null;
}

function majOnlineSalle(room) {
  const st = room.state;
  const actifs = new Set(); let hoteActif = false;
  for (const c of room.clients.values()) {
    if (c.spec || c.closed) continue;
    if (c.pid) actifs.add(c.pid);
    if (c.isHost || room.locals.has(c.pid)) hoteActif = true;
  }
  for (const q of st.order) {
    const p = st.players[q]; if (!p) continue;
    p.online = actifs.has(q) || (!!p.local && hoteActif);
  }
}

function sauverSalle(room) {
  if (!room || room.fermee) return;
  clearTimeout(room.saveTimer);
  room.saveTimer = setTimeout(() => {
    if (room.fermee || !room.state) return;
    const st = room.state, code = room.code;
    try {
      if (st.winner) { clearTimeout(room.saveTimer); room.saveTimer = null; delSave.run(code); markSaveDeleted.run(code, Date.now()); diffuserSaves(); return; }
      const players = (Array.isArray(st.order) ? st.order : [])
        .map((q) => champ(((st.players || {})[q] || {}).name, 30)).filter(Boolean).slice(0, 6);
      const host = champ(((st.players || {})[st.hostPid] || {}).name, 30) || null;
      const turn = Number(st.turn && st.turn.n) || 0;
      const pl = commandants(st);
      for (const x of pl) noterCouleur(x.n, x.col, Date.now());
      putSave.run(code, JSON.stringify(st), host, JSON.stringify(players), String(st.phase || ''), turn,
        pl.length ? JSON.stringify(pl) : null, Date.now(), room.uid || null);
      diffuserSaves();
    } catch (e) { console.error('[mtg-api] sauvegarde de salle :', e && e.message); }
  }, 700);
}

// Même calcul que l'écran : en solo, le siège local qui doit agir est affiché tout de suite.
// Le serveur choisit donc lui-même la vue à envoyer à l'hôte (plus besoin d'un aller-retour /view
// à chaque changement de priorité, qui retardait l'affichage de chaque action).
function quiAgitSalle(st) {
  if (!st) return null;
  if (st.undoReq) { const q = (st.undoReq.need || []).find((x) => !(st.undoReq.ok || []).includes(x)); if (q) return q; }
  if (st.roll && !st.roll.done) { const n = (st.roll.need || []).find((q) => (st.roll.vals || {})[q] == null); if (n) return n; if (st.roll.chooser) return st.roll.chooser; }
  if (st.phase !== 'game' || !st.turn) return null;
  const ch = (st.choices || [])[0]; if (ch) return ch.pid;
  if (st.turn.step === 'mulligan') return (st.order || []).find((q) => !(st.keep || []).includes(q)) || null;
  if (st.combat && st.turn.step === 'blockers' && (st.combat.pending || []).length) return st.combat.pending[0];
  if (st.prio) return st.prio.pid;
  return st.turn.pid;
}

function cleActionSalle(st) {
  if (!st || !st.turn) return '';
  return st.turn.n + '|' + st.turn.step + '|' + (st.prio ? st.prio.pid : '-') + '|' + ((st.keep || []).length)
    + (st.undoReq ? '|u' + (st.undoReq.by || '') + ':' + ((st.undoReq.need || []).join(',')) + ':' + ((st.undoReq.ok || []).length) : '');
}

function etatPourClient(room, client) {
  let vp = client.viewPid;
  if (client.isHost && room.locals && room.locals.size > 1) {
    const key = cleActionSalle(room.state);
    if (client.pinPid && client.pinKey === key && room.locals.has(client.pinPid) && room.state.players[client.pinPid]) {
      vp = client.pinPid;
    } else {
      client.pinPid = null; client.pinKey = null;
      const w = quiAgitSalle(room.state);
      if (w && room.locals.has(w) && room.state.players[w]) vp = w;
    }
    if (vp && vp !== client.viewPid) { client.viewPid = vp; client.viewKey = vp; }
  }
  const vue = MT.State.viewFor(room.state, vp || client.viewKey);
  const db = dbDelta(room.state, client.sent);
  // Numéro d'émission croissant : le client ignore un état plus ancien que celui déjà affiché
  // (une diffusion SSE en retard ne doit pas faire réapparaître une carte déjà jouée).
  room.emi = (room.emi || 0) + 1;
  return { s: vue, db, emi: room.emi, rev: room.rev || 0, locals: [...room.locals], viewPid: vp, hostPid: room.state.hostPid || room.ownerPid };
}

function diffuserSalle(room, opts) {
  if (!room || room.fermee || !MOTEUR_OK) return;
  majOnlineSalle(room);
  for (const client of room.clients.values()) {
    if (!client.res) continue;
    if (opts && opts.sauf && client.cid === opts.sauf) continue;
    try {
      ecrireSSE(client, 'state', JSON.stringify(etatPourClient(room, client)));
    } catch (e) { /* un client en erreur ne bloque pas les autres */ }
  }
  sauverSalle(room);
  planifierAnnonce(room, !!(opts && opts.forceAnn));
}

function nouvelleSalle(code, st, uid, localsInit) {
  const room = { code, state: st, uid: uid || null, clients: new Map(), locals: new Set(), lastAct: Date.now(),
    annSig: '', annT: 0, annTimer: null, annHidden: false, saveTimer: null, fermee: false, ownerPid: st.hostPid || null,
    radio: radioVide(), voice: new Map(), rev: 0 };
  st.spectators = {};
  if (!st.hostPid && st.order && st.order.length) st.hostPid = st.order[0];
  room.ownerPid = st.hostPid || null;
  const locs = Array.isArray(localsInit) ? localsInit
    : st.order.filter((q) => st.players[q] && st.players[q].local);
  for (const q of locs) if (st.players[q]) room.locals.add(q);
  if (st.hostPid && st.players[st.hostPid]) room.locals.add(st.hostPid);
  salles.set(code, room);
  return room;
}

function chargerSalleDepuisDB(code) {
  if (!MOTEUR_OK) return null;
  const r = getSave.get(code); if (!r) return null;
  let st; try { st = JSON.parse(r.state); } catch (e) { return null; }
  if (!st || typeof st !== 'object' || !Array.isArray(st.order)) return null;
  return nouvelleSalle(code, st, r.uid, null);
}

function trouverSalle(code) {
  return salles.get(code) || chargerSalleDepuisDB(code);
}

function clientExistant(room, pid, spec) {
  for (const c of room.clients.values()) {
    if (c && !c.closed && c.pid === pid && !!c.spec === !!spec) return c;
  }
  return null;
}

function reprendreClient(room, client, cid) {
  // Même siège qui se reconnecte (veille, réseau, rechargement) : on garde le même identifiant
  // de session pour que les actions déjà parties ne soient pas refusées « session expirée ».
  if (client.res) {
    const ancien = client.res; client.res = null;
    try { ancien.end(); } catch (e) { /* ignore */ }
  }
  client.cid = cid; client.closed = false; client.lastSeen = Date.now();
  return client;
}

function attacherClient(room, client, msg) {
  // Même siège déjà connecté ailleurs : on coupe l'ancienne connexion (évite les doubles actions).
  for (const c of [...room.clients.values()]) {
    if (c !== client && c.spec === client.spec && c.pid === client.pid) {
      c.closed = true;
      if (c.res) { try { c.res.end(); } catch (e) { /* ignore */ } c.res = null; }
      room.clients.delete(c.cid);
      if (room.voice) room.voice.delete(c.cid);
    }
  }
  client.lastSeen = Date.now();
  room.clients.set(client.cid, client);
  room.lastAct = Date.now();
}

function prendrePlace(room, msg) {
  if (!MOTEUR_OK) return { err: 'moteur de jeu indisponible', code: 503 };
  const st = room.state, S = MT.State;
  const nm = String(msg.name || 'Joueur').slice(0, 30);
  const kk = cleNomSalle;
  const want = kk(nm);
  let pid = String(msg.pid || '').slice(0, 40);
  if (!pid) return { err: 'identifiant manquant', code: 400 };
  let seat = null;
  if (want) seat = st.order.find((q) => q !== pid && !(st.players[q] || {}).local && kk((st.players[q] || {}).name) === want) || null;
  // Partie déjà commencée et aucun siège à reprendre : spectateur, jamais un joueur de plus.
  if (msg.spectator || (st.phase === 'game' && !seat && !st.players[pid])) {
    const spid = pid, sk = 'spec:' + spid;
    S.addSpectator(st, spid, nm);
    const existantSpec = clientExistant(room, spid, true);
    const cid = existantSpec ? existantSpec.cid : nouveauCid();
    const client = existantSpec || { cid, pid: spid, sent: new Set(Object.keys(st.db || {})), res: null, closed: false };
    Object.assign(client, { pid: spid, viewKey: sk, viewPid: sk, spec: true, isHost: false });
    reprendreClient(room, client, cid);
    attacherClient(room, client, msg);
    diffuserSalle(room);
    return { ok: true, code: room.code, cid, pid: spid, viewPid: sk, spectator: true,
      hostPid: st.hostPid || room.ownerPid, locals: [...room.locals],
      radio: room.radio, voice: listeVoix(room),
      view: S.viewFor(st, sk), db: st.db || {} };
  }
  if (seat) pid = seat;
  const dejaAssis = !!seat || !!st.players[pid];
  if (st.phase === 'lobby' && !dejaAssis && st.order.length >= (st.mode === 'multi' ? 4 : 2)) {
    return { err: st.mode === 'multi' ? 'La partie est pleine (4 joueurs maximum en Multi).' : 'Salle complète : le format Duel se joue à 2 (choisis Multi pour jouer à 3 ou 4).', code: 409 };
  }
  if (!st.players[pid]) {
    if (!S.addPlayer(st, pid, nm, msg.color)) return { err: 'La partie est pleine.', code: 409 };
  } else {
    S.addPlayer(st, pid, nm, msg.color);
  }
  const p = st.players[pid]; if (p) p.online = true;
  const isHost = !!(msg.host || pid === st.hostPid || pid === room.ownerPid) && !msg.spectator;
  if (!st.hostPid && isHost) st.hostPid = pid;
  if (isHost) {
    if (Array.isArray(msg.locals)) {
      room.locals = new Set(msg.locals.filter((q) => st.players[q]));
      room.locals.add(pid);
    } else {
      room.locals.add(pid);
      for (const q of st.order) if (st.players[q] && st.players[q].local) room.locals.add(q);
    }
  }
  const existant = clientExistant(room, pid, false);
  const cid = existant ? existant.cid : nouveauCid();
  const client = existant || { cid, pid, sent: new Set(Object.keys(st.db || {})), res: null, closed: false };
  Object.assign(client, { pid, viewKey: pid, viewPid: pid, spec: false, isHost });
  const vpReq = String(msg.viewPid || '');
  if (isHost && vpReq && st.players[vpReq] && (room.locals.has(vpReq) || vpReq === pid)) { client.viewPid = vpReq; client.viewKey = vpReq; }
  reprendreClient(room, client, cid);
  attacherClient(room, client, msg);
  diffuserSalle(room);
  return { ok: true, code: room.code, cid, pid, viewPid: client.viewPid, isHost,
    hostPid: st.hostPid || room.ownerPid, locals: [...room.locals],
    radio: room.radio, voice: listeVoix(room),
    view: S.viewFor(st, client.viewKey), db: st.db || {} };
}

function retirerClientSalle(room, client) {
  if (!client || client.closed && !room.clients.has(client.cid)) return;
  client.closed = true;
  room.clients.delete(client.cid);
  let voixPartie = false;
  if (room.voice && room.voice.delete(client.cid)) voixPartie = true;
  if (client.spec) {
    const spid = client.pid;
    const encore = [...room.clients.values()].some((c) => c.spec && c.pid === spid);
    if (!encore) { try { MT.State.removeSpectator(room.state, spid); } catch (e) { /* ignore */ } }
  }
  if (voixPartie) diffuserLive(room, 'voice', { t: 'members', members: listeVoix(room) });
  room.lastAct = Date.now();
  diffuserSalle(room);
}

function fermerSalle(room, annoncer) {
  if (!room || room.fermee) return;
  room.fermee = true;
  clearTimeout(room.saveTimer); clearTimeout(room.annTimer);
  for (const c of room.clients.values()) { if (c.res) { try { c.res.end(); } catch (e) { /* ignore */ } } }
  room.clients.clear();
  salles.delete(room.code);
  if (annoncer) publierAnnonce({ code: room.code, closed: true });
}

// Direct commun à tout le site : flux SSE unique (radio + vocal), indépendant des salles de jeu.
async function traiterLiveSite(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/live/stream') {
    const cid = String(url.searchParams.get('cid') || '').trim();
    if (!/^[A-Za-z0-9_-]{6,40}$/.test(cid)) return envoyer(res, 400, { ok: false, err: 'identifiant live invalide' });
    let c = liveSite.clients.get(cid);
    if (!c) { c = { cid, res: null, timer: null }; liveSite.clients.set(cid, c); }
    if (c.res) { try { c.res.end(); } catch (e) { /* ignore */ } }
    clearTimeout(c.timer); c.timer = null;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 4000\n\n');
    c.res = res;
    ecrireSSE(c, 'radio', JSON.stringify(liveSite.radio));
    ecrireSSE(c, 'voice', JSON.stringify({ t: 'members', members: listeVoixSite() }));
    const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch (e) { /* fermé */ } }, 25000);
    let parti = false;
    const quitter = () => {
      if (parti) return; parti = true;
      clearInterval(ping);
      if (c.res !== res) return;
      c.res = null;
      programmeFermetureLive(c);
    };
    res.on('close', quitter); res.on('error', quitter);
    return;
  }
  if (req.method !== 'POST' || url.pathname !== '/api/live') return envoyer(res, 404, { ok: false, err: 'route inconnue' });
  let b; try { b = JSON.parse(await corps(req, 64 * 1024)); } catch (e) { return refus(res, e); }
  const cid = String((b && b.cid) || '').trim();
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(cid)) return envoyer(res, 400, { ok: false, err: 'identifiant live invalide' });
  let client = liveSite.clients.get(cid);
  if (!client) {
    // Le clic peut précéder l'ouverture du flux SSE : on accepte l'identifiant et on le garde 15 s.
    client = { cid, res: null, timer: null };
    liveSite.clients.set(cid, client);
    programmeFermetureLive(client);
  }
  const op = String(b.op || '');
  if (op === 'radio') {
    const key = String(b.station || '');
    if (key) {
      const st = RADIOS[key];
      if (!st) return envoyer(res, 400, { ok: false, err: 'radio inconnue' });
      liveSite.radio = { key, name: st.name, url: st.url, playing: true, by: '', at: Date.now() };
    } else {
      liveSite.radio = { key: '', name: '', url: '', playing: false, by: '', at: Date.now() };
    }
    diffuserSiteLive('radio', liveSite.radio);
    return envoyer(res, 200, { ok: true, radio: liveSite.radio });
  }
  if (op === 'voice') {
    const act = String(b.act || '');
    if (act === 'join') {
      if (!liveSite.voice.has(cid) && liveSite.voice.size >= VOX_MAX) return envoyer(res, 409, { ok: false, err: 'vocal complet' });
      const nm = champ(String(b.name || 'Joueur'), 30) || 'Joueur';
      liveSite.voice.set(cid, { cid, pid: '', name: nm, muted: false });
      const members = listeVoixSite();
      diffuserSiteLive('voice', { t: 'members', members });
      return envoyer(res, 200, { ok: true, cid, members });
    }
    if (act === 'leave') {
      if (liveSite.voice.delete(cid)) diffuserSiteLive('voice', { t: 'members', members: listeVoixSite() });
      return envoyer(res, 200, { ok: true });
    }
    if (act === 'mute') {
      const v = liveSite.voice.get(cid);
      if (v) { v.muted = !!b.muted; diffuserSiteLive('voice', { t: 'members', members: listeVoixSite() }); }
      return envoyer(res, 200, { ok: true });
    }
    if (act === 'signal') {
      const to = String(b.to || '');
      const cible = liveSite.clients.get(to);
      if (!cible || !cible.res || !liveSite.voice.has(cid)) return envoyer(res, 200, { ok: false, err: 'pair vocal absent' });
      if (!b.data || typeof b.data !== 'object' || Array.isArray(b.data)) return envoyer(res, 400, { ok: false, err: 'signal invalide' });
      const txt = JSON.stringify({ t: 'signal', from: cid, data: b.data });
      if (txt.length > 64 * 1024) return envoyer(res, 413, { ok: false, err: 'signal trop volumineux' });
      try { ecrireSSE(cible, 'voice', txt); } catch (e) { /* connexion fermée */ }
      return envoyer(res, 200, { ok: true });
    }
    return envoyer(res, 400, { ok: false, err: 'action vocale inconnue' });
  }
  return envoyer(res, 400, { ok: false, err: 'opération live inconnue' });
}

async function traiterSalle(req, res, url) {
  if (!MOTEUR_OK) return envoyer(res, 503, { ok: false, err: 'moteur de jeu indisponible sur le serveur' });
  const morceaux = url.pathname.split('/').filter(Boolean); // ['api','room',code?,action?]
  const code = morceaux[2] ? codeSur(morceaux[2]) : '';
  const action = morceaux[3] || '';
  const maintenant = Date.now();

  // Créer une salle (ou reprendre la salle existante, qui fait foi).
  if (req.method === 'POST' && morceaux.length === 2) {
    let b; try { b = JSON.parse(await corps(req, MAX_SAVE)); } catch (e) { return refus(res, e); }
    const c = String((b && b.code) || '').toUpperCase().trim();
    if (!CODE_OK.test(c)) return envoyer(res, 400, { ok: false, err: 'code de salle invalide' });
    const st0 = b && b.state;
    if (!st0 || typeof st0 !== 'object' || Array.isArray(st0)) return envoyer(res, 400, { ok: false, err: 'etat manquant' });
    let room = salles.get(c);
    if (!room) {
      const r = getSave.get(c);
      let st = st0, uid = biscuit(req, 'mtg_uid') || null, locInit = b.locals;
      if (r) {
        try {
          const sauv = JSON.parse(r.state);
          if (sauv && typeof sauv === 'object' && Array.isArray(sauv.order)) { st = sauv; uid = r.uid || uid; locInit = null; }
        } catch (e) { /* sauvegarde illisible : on repart de l'état fourni */ }
      }
      if (!st.hostPid) st.hostPid = String(b.pid || '').slice(0, 40);
      room = nouvelleSalle(c, st, uid, locInit);
    }
    const rep = prendrePlace(room, { pid: b.pid, name: b.name || (st0.players && st0.players[b.pid] && st0.players[b.pid].name) || 'Joueur', color: b.color, host: true, locals: b.locals });
    if (rep.err) return envoyer(res, rep.code || 400, { ok: false, err: rep.err });
    return envoyer(res, 200, rep);
  }

  if (req.method === 'GET' && action === 'etat') {
    const room = trouverSalle(code); if (!room) return envoyer(res, 404, { ok: false, err: 'salle inconnue' });
    const client = room.clients.get(String(url.searchParams.get('cid') || ''));
    if (!client || client.closed) return envoyer(res, 403, { ok: false, err: 'session de salle expirée' });
    try { return envoyer(res, 200, Object.assign({ ok: true }, etatPourClient(room, client))); }
    catch (e) { return envoyer(res, 500, { ok: false, err: 'état indisponible' }); }
  }

  if (req.method === 'GET' && action === 'stream') {
    const room = trouverSalle(code); if (!room) return envoyer(res, 404, { ok: false, err: 'salle inconnue' });
    const cid = String(url.searchParams.get('cid') || '');
    const client = room.clients.get(cid);
    if (!client) return envoyer(res, 404, { ok: false, err: 'session de salle inconnue' });
    if (client.res) { try { client.res.end(); } catch (e) { /* ignore */ } }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 2000\n\n');
    client.res = res;
    client.lastSeen = Date.now();
    room.lastAct = Date.now();
    try {
      ecrireSSE(client, 'state', JSON.stringify(etatPourClient(room, client)));
    } catch (e) { /* ignore */ }
    const ping = setInterval(() => {
      try { res.write('event: ping\ndata: ' + JSON.stringify({ rev: room.rev || 0 }) + '\n\n'); }
      catch (e) { /* fermé */ }
    }, SALLES_PING_ETAT);
    let parti = false;
    const quitter = () => {
      if (parti) return; parti = true;
      clearInterval(ping);
      // La session (cid) survit à une coupure du flux SSE : l'iPhone peut perdre le flux en
      // veille et renvoyer une action une seconde plus tard ; elle ne doit pas être refusée
      // « session expirée ». Le client est retiré plus tard par le ménage s'il ne revient pas.
      if (client.res !== res) return;
      client.res = null;
      client.lastSeen = Date.now();
    };
    res.on('close', quitter); res.on('error', quitter);
    diffuserSalle(room);
    return;
  }

  if (req.method === 'POST' && action === 'join') {
    let b; try { b = JSON.parse(await corps(req, 64 * 1024)); } catch (e) { return refus(res, e); }
    const room = trouverSalle(code);
    if (!room) return envoyer(res, 404, { ok: false, err: 'salle inconnue' });
    const rep = prendrePlace(room, { pid: b.pid, name: b.name, color: b.color, spectator: !!b.spectator, host: !!b.host });
    if (rep.err) return envoyer(res, rep.code || 400, { ok: false, err: rep.err });
    return envoyer(res, 200, rep);
  }

  const room = trouverSalle(code);
  if (!room) return envoyer(res, 404, { ok: false, err: 'salle inconnue' });

  // Vocal intégré (signalisation WebRTC) et radio web commune : petits messages en direct,
  // hors état de partie. Chaque message est validé puis relayé aux abonnés SSE de la salle.
  if (req.method === 'POST' && action === 'live') {
    let b; try { b = JSON.parse(await corps(req, 64 * 1024)); } catch (e) { return refus(res, e); }
    const client = room.clients.get(String(b && b.cid || ''));
    if (!client || client.closed) return envoyer(res, 403, { ok: false, err: 'session de salle expirée' });
    const op = String(b.op || '');
    if (op === 'radio') {
      const key = String(b.station || '');
      if (key) {
        const st = RADIOS[key];
        if (!st) return envoyer(res, 400, { ok: false, err: 'radio inconnue' });
        room.radio = { key, name: st.name, url: st.url, playing: true, by: client.pid, at: Date.now() };
      } else {
        room.radio = { key: '', name: '', url: '', playing: false, by: client.pid, at: Date.now() };
      }
      room.lastAct = Date.now();
      diffuserLive(room, 'radio', room.radio);
      return envoyer(res, 200, { ok: true, radio: room.radio });
    }
    if (op === 'voice') {
      if (!room.voice) room.voice = new Map();
      const act = String(b.act || '');
      if (act === 'join') {
        if (!room.voice.has(client.cid) && room.voice.size >= VOX_MAX) return envoyer(res, 409, { ok: false, err: 'vocal complet' });
        const p = room.state.players[client.pid] || {};
        const nm = champ(String(b.name || p.name || 'Joueur'), 30) || 'Joueur';
        room.voice.set(client.cid, { cid: client.cid, pid: client.pid, name: nm, muted: false });
        const members = listeVoix(room);
        diffuserLive(room, 'voice', { t: 'members', members });
        return envoyer(res, 200, { ok: true, cid: client.cid, members });
      }
      if (act === 'leave') {
        if (room.voice.delete(client.cid)) diffuserLive(room, 'voice', { t: 'members', members: listeVoix(room) });
        return envoyer(res, 200, { ok: true });
      }
      if (act === 'mute') {
        const v = room.voice.get(client.cid);
        if (v) { v.muted = !!b.muted; diffuserLive(room, 'voice', { t: 'members', members: listeVoix(room) }); }
        return envoyer(res, 200, { ok: true });
      }
      if (act === 'signal') {
        const to = String(b.to || '');
        const cible = room.clients.get(to);
        if (!cible || !cible.res || !room.voice.has(client.cid)) return envoyer(res, 200, { ok: false, err: 'pair vocal absent' });
        if (!b.data || typeof b.data !== 'object' || Array.isArray(b.data)) return envoyer(res, 400, { ok: false, err: 'signal invalide' });
        const txt = JSON.stringify({ t: 'signal', from: client.cid, data: b.data });
        if (txt.length > 64 * 1024) return envoyer(res, 413, { ok: false, err: 'signal trop volumineux' });
        try { ecrireSSE(cible, 'voice', txt); } catch (e) { /* connexion fermée */ }
        return envoyer(res, 200, { ok: true });
      }
      return envoyer(res, 400, { ok: false, err: 'action vocale inconnue' });
    }
    return envoyer(res, 400, { ok: false, err: 'opération live inconnue' });
  }

  if (req.method === 'POST' && action === 'action') {
    let b; try { b = JSON.parse(await corps(req, MAX_SAVE)); } catch (e) { return refus(res, e); }
    const client = room.clients.get(String(b && b.cid || ''));
    if (!client || client.closed) return envoyer(res, 403, { ok: false, err: 'session de salle expirée' });
    if (client.spec) return envoyer(res, 403, { ok: false, err: 'les spectateurs ne jouent pas' });
    const a = b && b.a;
    if (!a || typeof a !== 'object' || Array.isArray(a)) return envoyer(res, 400, { ok: false, err: 'action invalide' });
    const st = room.state;
    const hoteSeul = ['start', 'toLobby', 'setLife', 'setMode', 'setMull', 'setStrict'];
    let acteur = client.pid;
    if (client.isHost) {
      if (hoteSeul.includes(a.type)) acteur = st.hostPid || room.ownerPid || client.pid;
      else {
        const vp = b.viewPid || client.viewPid;
        acteur = (vp && (room.locals.has(vp) || vp === client.pid) && st.players[vp]) ? vp : (st.hostPid || client.pid);
      }
    }
    if (!st.players[acteur]) acteur = client.pid;
    if (!st.players[acteur]) return envoyer(res, 403, { ok: false, err: 'siège introuvable' });
    MT.State.apply(st, acteur, a, st.hostPid || room.ownerPid);
    room.rev = (room.rev || 0) + 1;
    room.lastAct = Date.now();
    // L'état est renvoyé dans la réponse de l'action : le joueur qui agit est à jour tout de suite,
    // même si le flux SSE est en retard ou coupé (sinon il continuait de cliquer sur l'ancienne carte).
    let etat = null;
    try { etat = etatPourClient(room, client); } catch (e) { etat = null; }
    diffuserSalle(room, etat ? { sauf: client.cid } : undefined);
    return envoyer(res, 200, etat ? Object.assign({ ok: true }, etat) : { ok: true });
  }

  if (req.method === 'POST' && action === 'local') {
    let b; try { b = JSON.parse(await corps(req, 16 * 1024)); } catch (e) { return refus(res, e); }
    const client = room.clients.get(String(b && b.cid || ''));
    if (!client || !client.isHost) return envoyer(res, 403, { ok: false, err: 'pas l’hote de la salle' });
    const st = room.state;
    if (b.op === 'add') {
      if (st.phase !== 'lobby' || st.order.length >= 4) return envoyer(res, 200, { ok: false, err: 'salle pleine' });
      let pid = null;
      for (let k = 2; k <= 4; k++) { const cand = client.pid + '_' + k; if (!st.players[cand]) { pid = cand; break; } }
      if (!pid) return envoyer(res, 200, { ok: false, err: 'salle pleine' });
      if (!MT.State.addPlayer(st, pid, String(b.name || 'Joueur').slice(0, 30))) return envoyer(res, 200, { ok: false, err: 'salle pleine' });
      st.players[pid].local = true; st.players[pid].online = true;
      if (b.color && /^#[0-9a-f]{6}$/i.test(String(b.color))) st.players[pid].color = String(b.color);
      room.locals.add(pid);
      room.rev = (room.rev || 0) + 1;
      room.lastAct = Date.now();
      diffuserSalle(room);
      return envoyer(res, 200, { ok: true, pid, locals: [...room.locals] });
    }
    if (b.op === 'remove') {
      if (st.phase === 'game') return envoyer(res, 200, { ok: false, err: 'partie en cours' });
      const pid = [...room.locals].filter((q) => q !== client.pid).pop() || (client.pid + '_2');
      if (!st.players[pid]) return envoyer(res, 200, { ok: false, err: 'siège absent' });
      st.order = st.order.filter((q) => q !== pid);
      delete st.players[pid];
      room.locals.delete(pid);
      if (client.viewPid === pid) { client.viewPid = client.pid; client.viewKey = client.pid; }
      room.rev = (room.rev || 0) + 1;
      room.lastAct = Date.now();
      diffuserSalle(room);
      return envoyer(res, 200, { ok: true, locals: [...room.locals], viewPid: client.viewPid });
    }
    return envoyer(res, 400, { ok: false, err: 'opération inconnue' });
  }

  if (req.method === 'POST' && action === 'view') {
    let b; try { b = JSON.parse(await corps(req, 16 * 1024)); } catch (e) { return refus(res, e); }
    const client = room.clients.get(String(b && b.cid || ''));
    if (!client || client.spec) return envoyer(res, 403, { ok: false, err: 'session de salle inconnue' });
    const st = room.state, pid = String(b.pid || '');
    if (!st.players[pid]) return envoyer(res, 200, { ok: false, code: 'absent' });
    for (const q of st.order) if (st.players[q] && st.players[q].local) room.locals.add(q);
    if (!room.locals.has(pid) && pid !== client.pid) return envoyer(res, 200, { ok: false, code: 'pas_local' });
    client.viewPid = pid; client.viewKey = pid;
    client.pinPid = pid; client.pinKey = cleActionSalle(st);
    room.lastAct = Date.now();
    const view = MT.State.viewFor(st, pid);
    diffuserSalle(room, { sauf: client.cid });
    return envoyer(res, 200, { ok: true, code: 'ok', view, locals: [...room.locals], viewPid: pid });
  }

  if (req.method === 'POST' && action === 'annonce') {
    let b; try { b = JSON.parse(await corps(req, 8 * 1024)); } catch (e) { return refus(res, e); }
    const client = room.clients.get(String(b && b.cid || ''));
    if (!client || !client.isHost) return envoyer(res, 403, { ok: false, err: 'pas l’hote de la salle' });
    room.lastAct = Date.now();
    planifierAnnonce(room, true);
    return envoyer(res, 200, { ok: true });
  }

  if (req.method === 'POST' && action === 'decks') {
    let b; try { b = JSON.parse(await corps(req, MAX_DECKS)); } catch (e) { return refus(res, e); }
    const client = room.clients.get(String(b && b.cid || ''));
    if (!client) return envoyer(res, 403, { ok: false, err: 'session de salle inconnue' });
    const decks = Array.isArray(b.decks) ? b.decks : [];
    const data = JSON.stringify({ decks });
    for (const c of room.clients.values()) if (c.cid !== client.cid) ecrireSSE(c, 'libDecks', data);
    return envoyer(res, 200, { ok: true });
  }

  if (req.method === 'POST' && action === 'leave') {
    let b; try { b = JSON.parse(await corps(req, 8 * 1024)); } catch (e) { b = {}; }
    const client = room.clients.get(String(b && b.cid || ''));
    if (client) {
      if (client.res) { try { client.res.end(); } catch (e) { /* ignore */ } client.res = null; }
      retirerClientSalle(room, client);
    }
    const restants = [...room.clients.values()].filter((c) => !c.spec).length;
    if (!b.keep && room.state.phase !== 'game' && restants === 0) {
      room.annHidden = true; room.annSig = '';
      publierAnnonce({ code: room.code, closed: true });
    }
    return envoyer(res, 200, { ok: true });
  }

  if (req.method === 'DELETE' && morceaux.length === 3) {
    const cid = String(url.searchParams.get('cid') || '');
    const client = room.clients.get(cid);
    if (!client || !client.isHost) return envoyer(res, 403, { ok: false, err: 'pas l’hote de la salle' });
    fermerSalle(room, true);
    return envoyer(res, 200, { ok: true });
  }

  return envoyer(res, 404, { ok: false, err: 'route de salle inconnue' });
}

// Salle inactive : on la retire de la mémoire (la sauvegarde reste reprenable).
const SESSION_GRACE = 2 * 60000; // session sans flux SSE gardée 2 min (action partie juste après une coupure)
const menageSalles = setInterval(() => {
  const now = Date.now();
  for (const room of [...salles.values()]) {
    // Sessions dont le flux est coupé depuis longtemps : on les retire vraiment.
    for (const c of [...room.clients.values()]) {
      if (!c.res && now - (c.lastSeen || 0) > SESSION_GRACE) retirerClientSalle(room, c);
    }
    if (!room.clients.size && now - room.lastAct > SALLES_EXPIRE) { fermerSalle(room, true); continue; }
    // Réannonce périodique : la salle reste visible dans la liste même si l'ancien hôte a fermé son onglet.
    if (!room.annHidden && room.state && room.state.phase === 'game') planifierAnnonce(room, true);
  }
}, 5 * 60000);
if (menageSalles.unref) menageSalles.unref();


// Illustrations : images Scryfall ou illustrations ajoutees dans /img/arts (le site est public, rien d'autre n'entre en base)
const ART_OK = /^(?:https:\/\/cards\.scryfall\.io\/[a-z0-9/_.-]+\.(jpg|jpeg|png|webp)(\?\d+)?|(?:https:\/\/magicentreamis\.serveurs\.xyz)?\/img\/arts\/[a-z0-9_.-]+\.(jpg|jpeg|png|webp)(\?[a-z0-9_=-]+)?)$/i;
// Table arts (globale) conservee pour ne rien supprimer d'ancien ; les choix actifs sont
// desormais personnels, dans user_arts, sous le pseudo du joueur (issu du cookie mtg_uid).
const putArt = db.prepare(`INSERT INTO user_arts (owner, key, img, img_back, at) VALUES (?, ?, ?, ?, ?)
  ON CONFLICT(owner, key) DO UPDATE SET img = excluded.img, img_back = excluded.img_back, at = excluded.at`);
const listArts = db.prepare('SELECT key, img, img_back, at FROM user_arts WHERE owner = ? ORDER BY at DESC LIMIT 20000');
const delArt = db.prepare('DELETE FROM user_arts WHERE owner = ? AND key = ?');
const putDeckArt = db.prepare(`INSERT INTO user_deck_arts (owner, deck_id, key, img, img_back, at) VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(owner, deck_id, key) DO UPDATE SET img = excluded.img, img_back = excluded.img_back, at = excluded.at`);
// Tous les choix propres aux decks sont publics : un deck partage garde ses illustrations
// quand un autre joueur l'ouvre ou le joue (le plus recent gagne si plusieurs joueurs ont choisi).
const listDeckArts = db.prepare('SELECT deck_id, key, img, img_back, at FROM user_deck_arts ORDER BY at DESC LIMIT 20000');
const DECK_ID_OK = /^[A-Za-z0-9_.:-]{1,120}$/;
// Illustration choisie dans un deck : elle devient aussi la nouvelle référence personnelle
// (tous les decks sans choix propre suivent), et ce deck garde son choix propre.
function enregistrerArt(owner, key, img, imgBack, deckId) {
  const at = Date.now();
  if (deckId) putDeckArt.run(owner, deckId, key, img || '', imgBack || null, at);
  if (!img) delArt.run(owner, key);
  else putArt.run(owner, key, img, imgBack || null, at);
  return at;
}
const getPrefs = db.prepare('SELECT prefs FROM user_prefs WHERE name_key = ?');
const putPrefs = db.prepare(`INSERT INTO user_prefs (name_key, name, prefs, updated_at) VALUES (?, ?, ?, ?)
  ON CONFLICT(name_key) DO UPDATE SET name = excluded.name, prefs = excluded.prefs, updated_at = excluded.updated_at`);

const putUser = db.prepare(`INSERT INTO users (uid, name, color, created_at, seen_at) VALUES (?, ?, ?, ?, ?)
  ON CONFLICT(uid) DO UPDATE SET name = excluded.name, color = excluded.color, seen_at = excluded.seen_at`);
const getUser = db.prepare('SELECT uid, name, color, seen_at FROM users WHERE uid = ?');
const delUser = db.prepare('DELETE FROM users WHERE uid = ?');
const putColor = db.prepare(`INSERT INTO player_colors (name_key, name, color, at) VALUES (?, ?, ?, ?)
  ON CONFLICT(name_key) DO UPDATE SET name = excluded.name, color = excluded.color, at = excluded.at
  WHERE excluded.at >= player_colors.at`);
const listColors = db.prepare('SELECT name, color FROM player_colors ORDER BY at DESC LIMIT 500');
const COULEUR_OK = /^#[0-9a-f]{6}$/i;
const REMPLACEMENT_COULEUR = { '#FF8000': '#CE8B5C', '#FFD700': '#D6C36B', '#7F00FF': '#5DB36B' };
// Meme normalisation que le client (pubKey/norm) : minuscules, sans accents, sans « (admin) ».
const cleJoueur = (n) => String(n || '').trim().replace(/\s*\(admin\)\s*$/i, '').trim()
  .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Un ancien pseudo (alias) est toujours ramene au pseudo canonique : « Aliababoua » -> « Alisson ».
const selAlias = db.prepare('SELECT apres FROM player_aliases WHERE avant = ?');
const canonNom = (n) => {
  const s = String(n == null ? '' : n).trim();
  if (!s) return s;
  try { const r = selAlias.get(cleJoueur(s)); return r && r.apres ? String(r.apres) : s; } catch (e) { return s; }
};
function noterCouleur(n, color, at) {
  const nom = String(n || '').replace(/\s*\(admin\)\s*$/i, '').trim().replace(/\s+/g, ' ').slice(0, 30);
  const key = cleJoueur(nom);
  let c = String(color || '').trim();
  if (key.length < 2 || !COULEUR_OK.test(c)) return;
  c = REMPLACEMENT_COULEUR[c.toUpperCase()] || c;
  try { putColor.run(key, nom, c, Number(at) || Date.now()); } catch (e) { /* ignore */ }
}
// Amorce la table avec les couleurs deja connues (profils et parties sauvegardees).
try {
  for (const u of db.prepare("SELECT name, color, seen_at FROM users WHERE color IS NOT NULL AND color <> ''").all()) noterCouleur(u.name, u.color, u.seen_at);
  for (const r of db.prepare("SELECT pl, updated_at FROM saves WHERE pl IS NOT NULL AND pl <> ''").all()) {
    let pl = null;
    try { pl = JSON.parse(r.pl); } catch (e) { pl = null; }
    if (Array.isArray(pl)) for (const x of pl) if (x) noterCouleur(x.n, x.col, r.updated_at);
  }
} catch (e) { /* base ancienne : on reprendra a la prochaine sauvegarde */ }

function biscuit(req, nom) {
  const brut = String(req.headers.cookie || '');
  for (const morceau of brut.split(';')) {
    const i = morceau.indexOf('=');
    if (i > 0 && morceau.slice(0, i).trim() === nom) return morceau.slice(i + 1).trim();
  }
  return '';
}

// Pages ouvertes abonnées au flux en direct (une par onglet) : on les prévient à chaque
// changement de sauvegarde, sans attendre le moindre minuteur.
const fluxClients = new Set();
function diffuserSaves() {
  for (const r of fluxClients) {
    try { r.write('event: saves\ndata: ' + Date.now() + '\n\n'); } catch (e) { fluxClients.delete(r); }
  }
}

function envoyer(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}
// Un pourcentage mal forme (/api/saves/%) levait une URIError : le service entier s'arretait
const codeSur = (brut) => { try { return decodeURIComponent(brut).toUpperCase().trim(); } catch (e) { return ''; } };
const champ = (v, max) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');

// Sièges du mode solo d'anciennes versions : « Joueur 2 », « J3 », « Micka (2) »…
const nomSeatSolo = (n) => { const s = String(n == null ? '' : n).trim(); return /^(?:joueur|j)\s*\d+$/i.test(s) || /\s*\(\d+\)$/.test(s); };

// Validation stricte : le site est public, on n'écrit jamais une entrée douteuse.
function lirePartie(b, now) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { err: 'objet JSON attendu' };
  const key = champ(b.key, 120);
  if (key.length < 4) return { err: 'key manquante' };
  const t = Number(b.t);
  if (!Number.isFinite(t) || t < now - 3 * 365 * 864e5 || t > now + 864e5) return { err: 'date invalide' };
  if (!Array.isArray(b.p) || b.p.length < 2 || b.p.length > 6) return { err: '2 à 6 joueurs attendus' };
  const players = b.p.map((n) => canonNom(champ(n, 30)));
  if (players.some((n) => n.length < 2)) return { err: 'pseudo invalide' };
  if (new Set(players).size !== players.length) return { err: 'pseudo en double' };
  // Les parties solos (Joueur 2/J3 ou sièges locaux « (2) ») ne comptent pas dans les statistiques.
  if (b.solo === true || players.some(nomSeatSolo)) return { err: 'partie solo exclue des statistiques' };
  // Noms qui existent deja sur Object.prototype : les accepter polluait l'agregation des stats
  const RESERVES = new Set(['__proto__', 'constructor', 'prototype', 'tostring', 'valueof', 'hasownproperty', 'isprototypeof']);
  if (players.some((n) => RESERVES.has(n.toLowerCase()))) return { err: 'pseudo reserve' };
  const winner = b.w == null ? null : (canonNom(champ(b.w, 30)) || null);
  if (winner && !players.includes(winner)) return { err: 'vainqueur hors de la table' };
  const decks = {};
  for (const [n0, d] of Object.entries(b.d && typeof b.d === 'object' ? b.d : {})) {
    const n = canonNom(n0);
    if (players.includes(n)) decks[n] = champ(d, 60) || 'deck non enregistré';
  }
  const couleurs = {};
  for (const [n0, c0] of Object.entries(b.c && typeof b.c === 'object' && !Array.isArray(b.c) ? b.c : {})) {
    const n = canonNom(champ(n0, 30)), c = String(c0 || '').trim();
    if (players.includes(n) && COULEUR_OK.test(c)) couleurs[n] = c;
  }
  return { ok: { key, code: champ(b.code, 12) || null, t: Math.round(t), players, winner, decks, couleurs } };
}

// Même forme que le client : hist[{t,p,w,d}] et pstats{nom:{g,w,l,d,vs{adv:{w,l,d}}}}
// Anciens noms de deck restés en anglais dans l'historique : on les affiche avec le nom français
// officiel de la carte quand la base des cartes en connaît un (sans toucher à la partie enregistrée).
const deckFrCache = new Map();
function nomDeckFr(nom) {
  const s = String(nom == null ? '' : nom).trim();
  if (!s || s === 'deck non enregistré' || !baseDb) return s;
  if (deckFrCache.has(s)) return deckFrCache.get(s);
  let res = s;
  const m = s.match(/^(precon\s*:\s*)(.+)$/i);
  const cible = (m ? m[2] : s).trim();
  try {
    const r = baseDb.prepare("SELECT json_extract(json, '$.nf') AS nf FROM cartebase WHERE json_extract(json, '$.n') = ? LIMIT 1").get(cible);
    const nf = r && r.nf ? String(r.nf).trim() : '';
    if (nf) res = m ? m[1] + nf : nf;
  } catch (e) { /* base indisponible : on garde le nom enregistré */ }
  deckFrCache.set(s, res);
  return res;
}
// Un deck renommé garde son historique : les parties déjà enregistrées sous l'ancien nom
// du même auteur sont réécrites vers le nouveau nom (fusion dans les stats « Par deck »).
// Si un autre deck actif du même auteur porte encore l'ancien nom, on ne touche à rien.
function baseAuteur(x) { return String(x == null ? '' : x).replace(/\s*\(admin\)\s*$/i, '').trim().toLowerCase(); }
function fusionnerStatsRenommage(oldDeck, newDeck) {
  if (!oldDeck || !newDeck || oldDeck.deleted || newDeck.deleted) return 0;
  const oldName = String(oldDeck.name == null ? '' : oldDeck.name).trim();
  const newName = String(newDeck.name == null ? '' : newDeck.name).trim();
  if (!oldName || !newName || oldName === newName) return 0;
  const auteur = baseAuteur(oldDeck.author);
  if (!auteur || auteur !== baseAuteur(newDeck.author)) return 0;
  try {
    for (const r of db.prepare('SELECT id, json FROM decks WHERE deleted = 0').all()) {
      if (r.id === newDeck.id) continue;
      let d; try { d = JSON.parse(r.json); } catch (e) { continue; }
      if (!d || d.deleted) continue;
      if (baseAuteur(d.author) === auteur && String(d.name == null ? '' : d.name).trim() === oldName) return 0;
    }
  } catch (e) { return 0; }
  let modifiees = 0;
  try {
    const rows = db.prepare('SELECT id, decks FROM games').all();
    const maj = db.prepare('UPDATE games SET decks = ? WHERE id = ?');
    for (const g of rows) {
      let dk; try { dk = JSON.parse(g.decks); } catch (e) { continue; }
      if (!dk || typeof dk !== 'object' || Array.isArray(dk)) continue;
      let change = false;
      for (const k of Object.keys(dk)) {
        if (baseAuteur(k) === auteur && String(dk[k] == null ? '' : dk[k]).trim() === oldName) { dk[k] = newName; change = true; }
      }
      if (change) { maj.run(JSON.stringify(dk), g.id); modifiees++; }
    }
  } catch (e) { /* stats indisponibles : le renommage du deck reste enregistré */ }
  return modifiees;
}
function agreger(lignes) {
  const hist = [];
  const pstats = Object.create(null); // un pseudo ne peut pas heriter de Object.prototype
  for (const g of lignes) {
    let players, decks;
    try { players = JSON.parse(g.players); decks = JSON.parse(g.decks); } catch (e) { continue; }
    if (!Array.isArray(players) || players.length < 2) continue;
    if (players.some(nomSeatSolo)) continue; // parties solo : jamais dans les stats
    players = [...new Set(players.map(canonNom))]; // alias rattaches au pseudo canonique, sans doublon
    if (players.length < 2) continue;
    if (decks && typeof decks === 'object' && !Array.isArray(decks)) {
      const nd = {};
      for (const n of Object.keys(decks)) nd[canonNom(n)] = nomDeckFr(decks[n]);
      decks = nd;
    }
    const w = g.winner ? canonNom(g.winner) : null;
    hist.push({ t: g.played_at, p: players, w, d: decks });
    for (const me of players) {
      const r = pstats[me] || (pstats[me] = { g: 0, w: 0, l: 0, d: 0, vs: Object.create(null) });
      r.g++; if (!w) r.d++; else if (w === me) r.w++; else r.l++;
      for (const o of players) {
        if (o === me) continue;
        const h = r.vs[o] || (r.vs[o] = { w: 0, l: 0, d: 0 });
        if (!w) h.d++; else if (w === me) h.w++; else h.l++;
      }
    }
  }
  return { hist, pstats };
}

const appels = new Map(); // ip -> { n, debut }
const forgeAppels = new Map(); // meme quota, mais separe : une rafale d'import ne bloque plus les autres API
function trop(res, ip, table, max) {
  const now = Date.now();
  const tab = table || appels;
  const limite = max || MAX_PAR_MINUTE;
  // La table ne doit pas grossir indefiniment : purge des fenetres terminees
  if (tab.size > 2000) { for (const [k, v] of tab) { if (now - v.debut > 60000) tab.delete(k); } }
  const e = tab.get(ip) || { n: 0, debut: now };
  if (now - e.debut > 60000) { e.n = 0; e.debut = now; }
  e.n++; tab.set(ip, e);
  if (e.n > limite) { envoyer(res, 429, { ok: false, err: 'trop de requêtes, réessaie dans une minute' }); return true; }
  return false;
}

function corps(req, max) {
  const limite = max || MAX_BODY;
  return new Promise((resolve, reject) => {
    let n = 0; let trop = false; const parts = [];
    req.on('data', (c) => {
      n += c.length;
      if (n > limite) { trop = true; parts.length = 0; return; } // on lit jusqu'au bout sans stocker
      if (!trop) parts.push(c);
    });
    req.on('end', () => {
      if (trop) { const e = new Error('corps trop volumineux'); e.trop = true; return reject(e); }
      resolve(Buffer.concat(parts).toString('utf8'));
    });
    req.on('error', reject);
  });
}

// Refus homogene des corps illisibles ou trop gros
const refus = (res, e) => envoyer(res, e && e.trop ? 413 : 400, { ok: false, err: e && e.trop ? 'corps trop volumineux' : 'JSON invalide' });

// Qui parle (cookie -> fiche) et cette sauvegarde le concerne-t-elle ?
// Une sauvegarde de partie contient les mains : elle n'est lisible que par l'hote qui l'a poussee
// (uid du cookie) ou par un joueur inscrit dans la partie (pseudo de la fiche).
function quiParle(req) {
  const uid = biscuit(req, 'mtg_uid');
  const u = uid ? getUser.get(uid) : null;
  return { uid: uid || null, nom: u ? String(u.name || '').trim().toLowerCase() : '' };
}
// Commandants des joueurs d'une partie sauvegardee : ce que la liste des salles affiche en pastilles.
// Relu dans l'etat (zone de commandement, puis deck), sans jamais transporter les mains.
function commandants(st) {
  if (!st || !Array.isArray(st.order)) return [];
  return st.order.slice(0, 6).map((q) => {
    const p = (st.players || {})[q] || {}; const d = p.deck || {};
    const keys = [];
    const add = (k) => { if (k && !keys.includes(k)) keys.push(k); };
    for (const cid of ((p.zones && p.zones.command) || [])) add(((st.cards || {})[cid] || {}).key);
    if (!keys.length && Array.isArray(d.cards)) for (const e of d.cards) if (e && e.cmd && e.key) add(e.key);
    if (!keys.length && Array.isArray(d.cmds)) for (const e of d.cmds) if (e && e.key) add(e.key);
    const infos = keys.map((k) => {
      const ent = (st.db || {})[k] || (d.db || {})[k] || null;
      const dc = (Array.isArray(d.cards) ? d.cards.find((x) => x && x.cmd && x.key === k) : null)
        || (Array.isArray(d.cmds) ? d.cmds.find((x) => x && x.key === k) : null);
      const img = String((ent && (ent.img || ent.imgSmall)) || (dc && dc.img) || '');
      const raw = ent ? (ent.ci || ent.colors || ent.colorIdentity || '') : '';
      const ci = typeof raw === 'string' ? raw : (Array.isArray(raw) ? raw.join('') : '');
      return { k, i: img.slice(0, 400), c: ci };
    });
    const pv = (p.life !== undefined && p.life !== null && p.life !== '') ? Number(p.life) : (Number(st.startLife) || 40);
    return { n: String(p.name || ''), c: infos.map((x) => x.c).join('|'), i: (infos[0] && infos[0].i) || '',
      k: keys[0] || '', ks: keys, is: infos.map((x) => x.i), d: String(d.id || ''), col: String(p.color || ''), pv: Number.isFinite(pv) ? pv : 40 };
  }).filter((x) => x.n);
}

function concerne(r, qui) {
  if (!r) return false;
  if (r.uid && qui.uid && r.uid === qui.uid) return true;
  let ps = [];
  try { ps = JSON.parse(r.players || '[]'); } catch (e) { ps = []; }
  return !!qui.nom && ps.some((p) => String(p).trim().toLowerCase() === qui.nom);
}
// « Micka (admin) » et « Micka » sont la meme personne publique : la mention (admin) donne
// seulement les droits d'edition, elle ne doit pas separer les donnees personnelles (illustrations,
// suppression). Même convention que pubN() cote client.
function nomPublic(n) {
  const s = String(n || '').trim();
  return (s.replace(/\s*\(admin\)\s*$/i, '').trim() || s).toLowerCase();
}
function estAdminNom(n) {
  const s = String(n || '').trim();
  return /\(admin\)/i.test(s) || nomPublic(s) === 'micka';
}
// L'hote d'une sauvegarde : celui qui l'a poussee (uid du cookie), le pseudo hote (même sans
// cookie, autre appareil), ou un admin (« (admin) » ou Micka). Sert a autoriser la suppression.
function estHoteSave(r, qui) {
  if (!r || !qui) return false;
  if (estAdminNom(qui.nom)) return true;
  if (r.uid && qui.uid && r.uid === qui.uid) return true;
  return !!nomPublic(qui.nom) && nomPublic(qui.nom) === nomPublic(r.host);
}

// Base des cartes (fichier a part, construit par tools/scryfall-base.js) : lecture seule ici
let baseDb = null;
try { baseDb = new DatabaseSync(process.env.MTG_BASE || '/var/lib/mtg/base/cartes.db', { readOnly: true }); } catch (e) { console.error('[mtg-api] base des cartes absente :', e.message); }

// Scripts Forge (fichier a part, construit par tools/forge-base.js) : lecture seule ici.
// Le client demande le script d'une carte au serveur avant d'aller le chercher sur GitHub.
let forgeDb = null, selForge = null;
try {
  forgeDb = new DatabaseSync(process.env.MTG_FORGE || '/var/lib/mtg/base/forge.db', { readOnly: true });
  selForge = forgeDb.prepare('SELECT carte, script FROM forge WHERE nom = ?');
} catch (e) { console.error('[mtg-api] scripts Forge absents :', e.message); }

// Meme normalisation que tools/forge-base.js : NFD sans accents, minuscules, non-alphanumerique -> espace
const normNom = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const traiter = async (req, res) => {
  const url = new URL(req.url, 'http://local');
  // Sonde de disponibilité (utilisée avant tout choix de mode) : hors quota, toujours immédiate.
  if (req.method === 'GET' && url.pathname === '/api/health') {
    return envoyer(res, 200, { ok: true, parties: countAll.get().n, salle: MOTEUR_OK });
  }
  // Salles « serveur maître » : tout le jeu passe par le serveur (avant le quota general).
  if (url.pathname === '/api/room' || url.pathname.startsWith('/api/room/')) return await traiterSalle(req, res, url);
  // Direct site (radio + vocal communs à tout le site) : hors quota, comme les messages de salle.
  if (url.pathname === '/api/live' || url.pathname.startsWith('/api/live/')) return await traiterLiveSite(req, res, url);
  // Derriere Cloudflare puis Caddy, X-Forwarded-For porte l'IP de l'edge : tout le monde partagerait
  // le meme quota. CF-Connecting-IP donne le vrai joueur (Caddy le transmet tel quel).
  const ip = String(req.headers['cf-connecting-ip'] || '').trim()
    || (req.headers['x-forwarded-for'] ? String(req.headers['x-forwarded-for']).split(',')[0].trim() : req.socket.remoteAddress);
  const forgeSeul = req.method === 'GET' && url.pathname === '/api/forge';
  // Le flux SSE /api/flux ouvre une connexion persistante par page : l'exempter du quota évite
  // qu'une rafale de F5 ne fasse échouer les mises à jour en direct.
  const fluxSeul = req.method === 'GET' && url.pathname === '/api/flux';
  if (!fluxSeul && trop(res, ip, forgeSeul ? forgeAppels : appels, forgeSeul ? MAX_FORGE_PAR_MINUTE : MAX_PAR_MINUTE)) return;

  // ---- Flux en direct : les pages ouvertes sont prévenues dès qu'une sauvegarde change.
  // Remplace l'attente du minuteur (30 s) : la liste des salles se met à jour à l'instant.
  if (req.method === 'GET' && url.pathname === '/api/flux') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 4000\n\n');
    fluxClients.add(res);
    // Un commentaire toutes les 25 s : traverse les proxys et révèle une connexion morte
    const battement = setInterval(() => { try { res.write(': ping\n\n'); } catch (e) { echec(); } }, 25000);
    const echec = () => { clearInterval(battement); fluxClients.delete(res); };
    req.on('close', echec);
    res.on('error', echec);
    return;
  }

  // ---- Annonces des salles : le navigateur ne peut plus publier directement sur ntfy (origine refusée).
  // Le serveur relaie l'annonce (même corps JSON) sur le topic public ; la lecture reste inchangée.
  if (req.method === 'POST' && url.pathname === '/api/annonce') {
    let b;
    try { b = JSON.parse(await corps(req, 16 * 1024)); } catch (e) { return refus(res, e); }
    const info = (b && typeof b === 'object' && !Array.isArray(b)) ? Object.assign({}, b) : null;
    if (!info) return envoyer(res, 400, { ok: false, err: 'annonce invalide' });
    info.code = String(info.code || '').toUpperCase();
    if (!/^[A-Z0-9]{4,6}$/.test(info.code)) return envoyer(res, 400, { ok: false, err: 'annonce invalide' });
    const corpsAnnonce = JSON.stringify(info);
    if (corpsAnnonce.length > 12000) return envoyer(res, 413, { ok: false, err: 'annonce trop longue' });
    try {
      const r = await fetch(NTFY_SALLES, { method: 'POST', body: corpsAnnonce, headers: { 'Content-Type': 'text/plain' }, signal: AbortSignal.timeout(5000) });
      if (!r.ok) return envoyer(res, 502, { ok: false, err: 'relais indisponible' });
    } catch (e) { return envoyer(res, 502, { ok: false, err: 'relais indisponible' }); }
    return envoyer(res, 200, { ok: true });
  }

  // (/api/health est traité avant le quota, en tête du handler)

  if (req.method === 'POST' && url.pathname === '/api/games') {
    let b;
    try { b = JSON.parse(await corps(req)); } catch (e) { return refus(res, e); }
    const now = Date.now();
    const lu = lirePartie(b, now);
    if (lu.err) return envoyer(res, 400, { ok: false, err: lu.err });
    const p = lu.ok;
    const r = insGame.run(p.key, p.code, p.t, JSON.stringify(p.players), p.winner, JSON.stringify(p.decks), now);
    for (const n of Object.keys(p.couleurs)) noterCouleur(n, p.couleurs[n], p.t);
    return envoyer(res, 200, { ok: true, dup: r.changes === 0 });
  }

  if (req.method === 'GET' && url.pathname === '/api/stats') {
    const jours = Math.min(3650, Math.max(1, Number(url.searchParams.get('days')) || 7));
    const depuis = Date.now() - jours * 864e5;
    const { hist, pstats } = agreger(selRange.all(depuis));
    const colors = {};
    for (const r of listColors.all()) colors[cleJoueur(r.name)] = { n: r.name, c: r.color };
    return envoyer(res, 200, { ok: true, depuis, jours, parties: hist.length, hist, pstats, colors });
  }

  // ---- Cookie de connexion : pseudo et couleur retenus, meme apres un nettoyage du navigateur ----
  if (url.pathname === '/api/session') {
    const actuel = biscuit(req, 'mtg_uid');
    if (req.method === 'GET') {
      const u = actuel ? getUser.get(actuel) : null;
      return envoyer(res, 200, { ok: true, connu: !!u, name: u ? canonNom(u.name) : null, color: (u && u.color) || null });
    }
    if (req.method === 'DELETE') {
      // Déconnexion : on efface le cookie et la fiche — le prochain chargement redemande le pseudo
      if (actuel) delUser.run(actuel);
      res.setHeader('Set-Cookie', 'mtg_uid=; Path=/; Max-Age=0; SameSite=Lax; Secure; HttpOnly');
      return envoyer(res, 200, { ok: true });
    }
    if (req.method === 'POST') {
      let b;
      try { b = JSON.parse(await corps(req)); } catch (e) { return refus(res, e); }
      const name = canonNom(champ(b && b.name, 30));
      if (name.length < 2) return envoyer(res, 400, { ok: false, err: 'pseudo trop court' });
      const color = b && b.color ? String(b.color).trim() : '';
      if (color && !COULEUR_OK.test(color)) return envoyer(res, 400, { ok: false, err: 'couleur invalide' });
      // Meme personne : on garde son identifiant, sinon on en ouvre un
      const uid = /^[0-9a-f-]{36}$/.test(actuel) ? actuel : crypto.randomUUID();
      const now = Date.now();
      putUser.run(uid, name, color || null, now, now);
      if (color) noterCouleur(name, color, now);
      // Cookie de deux ans : le site reconnait le joueur meme si le localStorage a ete vide
      res.setHeader('Set-Cookie', `mtg_uid=${uid}; Path=/; Max-Age=63072000; SameSite=Lax; Secure; HttpOnly`);
      return envoyer(res, 200, { ok: true, name, color: color || null });
    }
  }

  // ---- Sauvegardes de partie : le serveur garde une copie de l'etat tenu par l'hote ----
  if (req.method === 'POST' && url.pathname === '/api/saves') {
    let b;
    try { b = JSON.parse(await corps(req, MAX_SAVE)); } catch (e) { return refus(res, e); }
    const code = String((b && b.code) || '').toUpperCase().trim();
    if (!CODE_OK.test(code)) return envoyer(res, 400, { ok: false, err: 'code de salle invalide' });
    const st = b.state;
    if (!st || typeof st !== 'object' || Array.isArray(st)) return envoyer(res, 400, { ok: false, err: 'etat manquant' });
    // Proprietaire : l'hote qui a pousse la sauvegarde. Une sauvegarde ancienne (uid vide) reste libre.
    const actuel = biscuit(req, 'mtg_uid');
    const avant = getSave.get(code);
    if (avant && avant.uid && avant.uid !== actuel) {
      // Même joueur, autre appareil (téléphone le lendemain) : la partie se reprend et l'hôte change de machine
      if (!concerne(avant, quiParle(req))) return envoyer(res, 403, { ok: false, err: 'sauvegarde d\'un autre joueur' });
    }
    // Partie terminee : plus rien a reprendre, on libere la place (la sauvegarde est marquee
    // supprimee pour que les autres appareils ne la fassent pas revenir via leur cache local).
    if (st.winner) { delSave.run(code); markSaveDeleted.run(code, Date.now()); diffuserSaves(); return envoyer(res, 200, { ok: true, closed: true }); }
    // Une partie en cours ne peut etre ecrasee ni par un etat de salon (ancien onglet, reprise
    // ratee) ni par une sauvegarde plus ancienne (autre onglet reste sur un etat depasse).
    if (avant) {
      let old = null;
      try { old = JSON.parse(avant.state); } catch (e) { old = null; }
      const dejaEnJeu = avant.phase === 'game' || (old && old.phase === 'game');
      if (dejaEnJeu && st.phase !== 'game') {
        return envoyer(res, 409, { ok: false, ignored: true, err: 'une partie est en cours dans cette salle' });
      }
      if (dejaEnJeu && st.phase === 'game' && old && old.phase === 'game') {
        const seqAvant = Number(old.seq) || 0, seqNouveau = Number(st.seq) || 0;
        if (seqNouveau < seqAvant) {
          return envoyer(res, 409, { ok: false, ignored: true, err: 'etat de partie plus ancien' });
        }
      }
    }
    const players = (Array.isArray(st.order) ? st.order : [])
      .map((q) => champ(((st.players || {})[q] || {}).name, 30)).filter(Boolean).slice(0, 6);
    const host = champ(((st.players || {})[st.hostPid] || {}).name, 30) || null;
    const turn = Number(st.turn && st.turn.n) || 0;
    // Commandants (nom, illustration, couleurs) : la liste des salles peut ainsi afficher les
    // pastilles sans rapatrier l'etat complet, qui contient les mains.
    const pl = commandants(st);
    for (const x of pl) noterCouleur(x.n, x.col, Date.now());
    putSave.run(code, JSON.stringify(st), host, JSON.stringify(players), String(st.phase || ''), turn,
      pl.length ? JSON.stringify(pl) : null, Date.now(), actuel || null);
    diffuserSaves();
    return envoyer(res, 200, { ok: true });
  }

  if (req.method === 'GET' && url.pathname.startsWith('/api/saves/')) {
    const code = codeSur(url.pathname.slice('/api/saves/'.length));
    if (!CODE_OK.test(code)) return envoyer(res, 400, { ok: false, err: 'code de salle invalide' });
    const r = getSave.get(code);
    if (!r) return envoyer(res, 404, { ok: false, err: 'sauvegarde inconnue' });
    // Le code de la salle suffit : une partie en cours est deja annoncee publiquement avec son
    // code, et un appareil doit pouvoir reprendre/regarder la meme partie que les autres.
    let state;
    try { state = JSON.parse(r.state); } catch (e) { return envoyer(res, 500, { ok: false, err: 'sauvegarde illisible' }); }
    return envoyer(res, 200, { ok: true, code: r.code, host: r.host, players: JSON.parse(r.players || '[]'), updated_at: r.updated_at, state });
  }

  if (req.method === 'GET' && url.pathname === '/api/saves') {
    const jours = Math.min(3650, Math.max(1, Number(url.searchParams.get('days')) || 3650));
    // La liste est COMMUNE a tous les appareils : une partie sauvegardee apparait partout pareil
    // (avant, elle n'apparaissait que pour le pseudo qui l'avait ouverte). Les actions, elles,
    // restent reservees a ses joueurs (POST / DELETE).
    const rows = listSaves.all(Date.now() - jours * 864e5);
    const qui = quiParle(req);
    // Suppressions récentes : un autre appareil retire sa copie locale au lieu de la repousser.
    const supprimees = {};
    for (const d of listSaveDeleted.all(Date.now() - 30 * 864e5)) supprimees[d.code] = d.at;
    // La liste ne transporte pas les etats : elle sert a afficher « reprendre cette partie »
    const plDe = (v) => { try { const x = JSON.parse(v || 'null'); return Array.isArray(x) ? x : null; } catch (e) { return null; } };
    return envoyer(res, 200, { ok: true, saves: rows.map((r) => ({ code: r.code, host: r.host, players: JSON.parse(r.players || '[]'), phase: r.phase, turn: r.turn, pl: plDe(r.pl), t: r.updated_at, hote: estHoteSave(r, qui) })), supprimees });
  }

  if (req.method === 'DELETE' && url.pathname.startsWith('/api/saves/')) {
    const code = codeSur(url.pathname.slice('/api/saves/'.length));
    if (!CODE_OK.test(code)) return envoyer(res, 400, { ok: false, err: 'code de salle invalide' });
    const avant = getSave.get(code);
    if (!avant) return envoyer(res, 200, { ok: true });
    // Supprimer une partie sauvegardee est reserve a son hote (ou a un admin « (admin) »).
    // Le code de la salle est public, mais effacer la sauvegarde de quelqu'un d'autre ne l'est pas.
    if (!estHoteSave(avant, quiParle(req))) return envoyer(res, 403, { ok: false, err: 'seul l\'hôte peut supprimer cette partie' });
    delSave.run(code);
    markSaveDeleted.run(code, Date.now());
    diffuserSaves();
    return envoyer(res, 200, { ok: true });
  }

// ---- Base locale des cartes (construite par tools/scryfall-base.js, un fichier SQLite à part) ----
if (req.method === 'GET' && url.pathname === '/api/base/info') {
  if (!baseDb) return envoyer(res, 503, { ok: false, err: 'base indisponible' });
  const b = baseDb.prepare('SELECT t, cartes FROM cartebase_build WHERE id = 1').get();
  let gen = 1;
  try { const g = baseDb.prepare('SELECT gen FROM cartebase_gen WHERE id = 1').get(); if (g) gen = g.gen; } catch (e) { /* ancienne base sans table gen */ }
  return envoyer(res, 200, { ok: true, build: b ? b.t : 0, cartes: b ? b.cartes : 0, gen });
}
if (req.method === 'GET' && url.pathname === '/api/base') {
  if (!baseDb) return envoyer(res, 503, { ok: false, err: 'base indisponible' });
  const b = baseDb.prepare('SELECT t, cartes FROM cartebase_build WHERE id = 1').get();
  if (!b) return envoyer(res, 503, { ok: false, err: 'base vide' });
  // « depuis » : le client n'a pas besoin de tout retélécharger, seulement des cartes modifiées
  const depuis = Number(url.searchParams.get('depuis')) || 0;
  if (depuis && depuis < b.t) {
    const rows = baseDb.prepare('SELECT key, json FROM cartebase_changement WHERE build > ? ORDER BY build').all(depuis);
    const etag = `"base-${b.t}-${depuis}"`;
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag }); return res.end(); }
    res.setHeader('ETag', etag);
    return envoyer(res, 200, { ok: true, build: b.t, complet: false, cartes: rows.map((r) => Object.assign({ k: r.key }, JSON.parse(r.json))) });
  }
  const rows = baseDb.prepare('SELECT key, json FROM cartebase').all();
  const etag = `"base-${b.t}"`;
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag }); return res.end(); }
  res.setHeader('ETag', etag);
  return envoyer(res, 200, { ok: true, build: b.t, complet: true, cartes: rows.map((r) => Object.assign({ k: r.key }, JSON.parse(r.json))) });
}

// ---- Scripts Forge (tools/forge-base.js) : le corpus du projet Forge, servi en local ----
if (req.method === 'GET' && url.pathname === '/api/forge/info') {
  if (!forgeDb) return envoyer(res, 503, { ok: false, err: 'scripts Forge indisponibles' });
  const b = forgeDb.prepare('SELECT t, cartes FROM forge_build WHERE id = 1').get();
  return envoyer(res, 200, { ok: true, build: b ? b.t : 0, cartes: b ? b.cartes : 0 });
}
if (req.method === 'GET' && url.pathname === '/api/forge') {
  if (!forgeDb) return envoyer(res, 503, { ok: false, err: 'scripts Forge indisponibles' });
  const n = String(url.searchParams.get('n') || '').trim();
  if (!n || n.length > 200) return envoyer(res, 400, { ok: false, err: 'nom manquant' });
  // La carte peut arriver avec son nom complet (« A // B ») : on essaie aussi la première face
  const r = selForge.get(normNom(n)) || selForge.get(normNom(n.split(' // ')[0]));
  if (!r) return envoyer(res, 404, { ok: false });
  return envoyer(res, 200, { ok: true, carte: r.carte, script: r.script });
}


  // ---- Bibliotheque de decks : le serveur garde la version la plus recente de chaque deck ----
  if (req.method === 'POST' && url.pathname === '/api/decks') {
    let b;
    try { b = JSON.parse(await corps(req, MAX_DECKS)); } catch (e) { return refus(res, e); }
    const list = b && Array.isArray(b.decks) ? b.decks.slice(0, 200) : null;
    if (!list) return envoyer(res, 400, { ok: false, err: 'decks attendus' });
    const now = Date.now(); let mis = 0, renommes = 0;
    for (const d of list) {
      if (!d || typeof d.id !== 'string' || d.id.length > 64 || !Number.isFinite(d.v)) continue;
      // Les identifiants reels sont « d<horodatage>… » : on ignore les decks de test des sondes
      // (un navigateur qui les a en memoire les repousse a chaque synchro)
      if (/^test[-_]/i.test(d.id)) continue;
      // Un deck vivant doit avoir sa liste et ses fiches ; une suppression n'a que l'identifiant
      if (!d.deleted && (!Array.isArray(d.cards) || !d.db || typeof d.db !== 'object')) continue;
      if (d.author) d.author = canonNom(champ(d.author, 40)) || d.author;
      const json = JSON.stringify(d);
      if (json.length > MAX_DECK) continue;
      const oldRow = getDeck.get(d.id);
      const changes = putDeck.run(d.id, champ(d.author, 40) || null, Math.round(d.v), d.deleted ? 1 : 0, json, now).changes;
      mis += changes;
      if (changes && oldRow && !d.deleted) {
        try { const old = JSON.parse(oldRow.json); if (old && old.id === d.id) renommes += fusionnerStatsRenommage(old, d); } catch (e) { /* ancien json illisible */ }
      }
    }
    return envoyer(res, 200, { ok: true, mis, renommes });
  }

  if (req.method === 'GET' && url.pathname === '/api/decks') {
    const out = [];
    for (const r of listDecks.all()) { try { const d = JSON.parse(r.json); if (d && d.author) d.author = canonNom(d.author); out.push(d); } catch (e) { /* ligne illisible : ignoree */ } }
    return envoyer(res, 200, { ok: true, decks: out });
  }

  // ---- Illustrations personnelles : chaque joueur a les siennes (pseudo du cookie mtg_uid) ----
  // Personne d'autre ne peut les lire ni les modifier : le pseudo vient uniquement du cookie.
  if (req.method === 'GET' && url.pathname === '/api/arts') {
    const qp = quiParle(req);
    const owner = nomPublic(qp.nom);
    // Illustrations par deck : publiques, visibles par tous (connectes ou non).
    const deckArts = {};
    for (const r of listDeckArts.all()) {
      const m = deckArts[r.deck_id] || (deckArts[r.deck_id] = {});
      if (Object.prototype.hasOwnProperty.call(m, r.key)) continue; // deja la plus recente (ORDER BY at DESC)
      m[r.key] = { img: r.img, imgBack: r.img_back || null, at: r.at };
    }
    if (!qp.uid || !owner) return envoyer(res, 200, { ok: true, arts: {}, deckArts, anonyme: true });
    const arts = {};
    for (const r of listArts.all(owner)) arts[r.key] = { img: r.img, imgBack: r.img_back || null, at: r.at };
    return envoyer(res, 200, { ok: true, arts, deckArts });
  }

  if (req.method === 'POST' && url.pathname === '/api/arts') {
    let b; try { b = JSON.parse(await corps(req, 8 * 1024)); } catch (e) { return refus(res, e); }
    const qp = quiParle(req);
    const owner = nomPublic(qp.nom);
    if (!qp.uid || !owner) return envoyer(res, 401, { ok: false, err: 'identité requise' });
    // Envoi groupé : un joueur qui avait déjà choisi des illustrations les enregistre d'un coup
    if (Array.isArray(b && b.arts)) {
      let mis = 0;
      for (const it of b.arts.slice(0, 300)) {
        const k = champ(it && it.key, 120); if (k.length < 3) continue;
        const im = String((it && it.img) || '').trim();
        const did = String((it && it.deckId) || '').trim();
        const deckId = did && DECK_ID_OK.test(did) ? did : '';
        // Une entrée sans image = illustration retirée (référence) ou choix explicite
        // « illustration d'origine » quand un deck est précisé.
        if (!im) { enregistrerArt(owner, k, '', '', deckId); mis++; continue; }
        if (!ART_OK.test(im) || im.length > 400) continue;
        const bk = String((it && it.imgBack) || '').trim();
        if (bk && (!ART_OK.test(bk) || bk.length > 400)) continue;
        enregistrerArt(owner, k, im, bk, deckId); mis++;
      }
      return envoyer(res, 200, { ok: true, mis });
    }
    const key = champ(b && b.key, 120);
    if (key.length < 3) return envoyer(res, 400, { ok: false, err: 'carte manquante' });
    const did = String((b && (b.deckId || b.deck)) || '').trim();
    const deckId = did && DECK_ID_OK.test(did) ? did : '';
    if (did && !deckId) return envoyer(res, 400, { ok: false, err: 'deck invalide' });
    const img = String((b && b.img) || '').trim();
    if (!img) { enregistrerArt(owner, key, '', '', deckId); return envoyer(res, 200, { ok: true, deleted: true }); }
    if (!ART_OK.test(img) || img.length > 400) return envoyer(res, 400, { ok: false, err: 'illustration refusée' });
    const back = String((b && b.imgBack) || '').trim();
    if (back && (!ART_OK.test(back) || back.length > 400)) return envoyer(res, 400, { ok: false, err: 'illustration refusée' });
    enregistrerArt(owner, key, img, back, deckId);
    return envoyer(res, 200, { ok: true });
  }

  // ---- Réglages audio par pseudo (radio, sons) : partagés entre ses appareils ----
  if (url.pathname === '/api/prefs') {
    if (req.method === 'GET') {
      const nom = champ(url.searchParams.get('name'), 30);
      const key = cleJoueur(nom);
      if (key.length < 2) return envoyer(res, 200, { ok: true, prefs: null });
      const r = getPrefs.get(key);
      let prefs = null;
      if (r) { try { const j = JSON.parse(r.prefs); if (j && typeof j === 'object' && !Array.isArray(j)) prefs = j; } catch (e) { prefs = null; } }
      return envoyer(res, 200, { ok: true, prefs });
    }
    if (req.method === 'POST') {
      let b; try { b = JSON.parse(await corps(req, 4 * 1024)); } catch (e) { return refus(res, e); }
      const nom = champ(b && b.name, 30);
      const key = cleJoueur(nom);
      if (key.length < 2) return envoyer(res, 400, { ok: false, err: 'pseudo manquant' });
      const r = getPrefs.get(key);
      let cur = {};
      if (r) { try { const j = JSON.parse(r.prefs); if (j && typeof j === 'object' && !Array.isArray(j)) cur = j; } catch (e) { cur = {}; } }
      const patch = b && b.patch;
      if (patch && typeof patch === 'object' && !Array.isArray(patch)) {
        for (const k of ['radioVol', 'sonVol']) {
          if (Object.prototype.hasOwnProperty.call(patch, k)) {
            const n = Number(patch[k]);
            if (Number.isFinite(n)) cur[k] = Math.max(0, Math.min(100, Math.round(n)));
          }
        }
        for (const k of ['sonTour', 'sonPrio']) {
          if (Object.prototype.hasOwnProperty.call(patch, k)) {
            const v = String(patch[k] || '');
            if (['deux', 'cloche', 'bulle', 'trille', 'bois', 'discret', 'aucun'].includes(v)) cur[k] = v;
          }
        }
        if (Object.prototype.hasOwnProperty.call(patch, 'sonsActifs')) cur.sonsActifs = !!patch.sonsActifs;
        if (Object.prototype.hasOwnProperty.call(patch, 'favDecks') && Array.isArray(patch.favDecks)) {
          const vus = new Set();
          for (const x of patch.favDecks) {
            const id = String(x || '').trim();
            if (!/^[A-Za-z0-9_.:-]{1,120}$/.test(id)) continue;
            vus.add(id);
            if (vus.size >= 300) break;
          }
          cur.favDecks = [...vus];
        }
      }
      putPrefs.run(key, nom || key, JSON.stringify(cur), Date.now());
      return envoyer(res, 200, { ok: true, prefs: cur });
    }
    return envoyer(res, 405, { ok: false, err: 'méthode refusée' });
  }

  // ---- Signalements (remplace les formulaires Google) ----
  if (req.method === 'POST' && url.pathname === '/api/bug') {
    let b; try { b = JSON.parse(await corps(req, 40 * 1024)); } catch (e) { return refus(res, e); }
    const desc = champ(b && b.desc, 4000);
    if (desc.length < 3) return envoyer(res, 400, { ok: false, err: 'description trop courte' });
    insBug.run(champ(b && b.pseudo, 40) || null, desc, String((b && b.ctx) || '').slice(0, 20000), Date.now());
    return envoyer(res, 200, { ok: true });
  }

  if (req.method === 'GET' && url.pathname === '/api/bug') {
    const jours = Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 30));
    return envoyer(res, 200, { ok: true, bugs: listBug.all(Date.now() - jours * 864e5).map((r) => ({ pseudo: r.pseudo, desc: r.desc, ctx: r.ctx, at: r.at })) });
  }

  if (req.method === 'POST' && url.pathname === '/api/cartes') {
    let b; try { b = JSON.parse(await corps(req, 100 * 1024)); } catch (e) { return refus(res, e); }
    const cards = b && b.cards;
    if (!Array.isArray(cards) || !cards.length) return envoyer(res, 400, { ok: false, err: 'cartes attendues' });
    insCartes.run(champ(b.pseudo, 40) || null, champ(b.deck, 80) || null, JSON.stringify(cards.slice(0, 400)), Date.now());
    return envoyer(res, 200, { ok: true });
  }

  if (req.method === 'GET' && url.pathname === '/api/cartes') {
    const jours = Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 30));
    return envoyer(res, 200, { ok: true, rapports: listCartes.all(Date.now() - jours * 864e5).map((r) => ({ pseudo: r.pseudo, deck: r.deck, cards: JSON.parse(r.json || '[]'), at: r.at })) });
  }

  envoyer(res, 404, { ok: false, err: 'route inconnue' });
};

// Une promesse rejetee dans le handler arretait tout le service (node 26) : on repond 500 et on continue
const serveur = http.createServer((req, res) => {
  traiter(req, res).catch((e) => {
    console.error('[mtg-api] requete en echec :', e && e.message);
    try { if (!res.headersSent) envoyer(res, 500, { ok: false, err: 'erreur interne' }); else res.end(); } catch (x) { /* socket deja fermee */ }
  });
});

serveur.listen(PORT, '127.0.0.1', () => console.log(`[mtg-api] http://127.0.0.1:${PORT} — base ${DB_FILE}`));
