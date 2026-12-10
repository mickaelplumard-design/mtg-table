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
const MAX_PAR_MINUTE = 60;        // par IP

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
`);

const insGame = db.prepare('INSERT OR IGNORE INTO games (key, code, played_at, players, winner, decks, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
const selRange = db.prepare('SELECT played_at, players, winner, decks FROM games WHERE played_at >= ? ORDER BY played_at ASC LIMIT 4000');
const countAll = db.prepare('SELECT COUNT(*) AS n FROM games');

function envoyer(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}
const champ = (v, max) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');

// Validation stricte : le site est public, on n'écrit jamais une entrée douteuse.
function lirePartie(b, now) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return { err: 'objet JSON attendu' };
  const key = champ(b.key, 120);
  if (key.length < 4) return { err: 'key manquante' };
  const t = Number(b.t);
  if (!Number.isFinite(t) || t < now - 3 * 365 * 864e5 || t > now + 864e5) return { err: 'date invalide' };
  if (!Array.isArray(b.p) || b.p.length < 2 || b.p.length > 6) return { err: '2 à 6 joueurs attendus' };
  const players = b.p.map((n) => champ(n, 30));
  if (players.some((n) => n.length < 2)) return { err: 'pseudo invalide' };
  if (new Set(players).size !== players.length) return { err: 'pseudo en double' };
  const winner = b.w == null ? null : champ(b.w, 30);
  if (winner && !players.includes(winner)) return { err: 'vainqueur hors de la table' };
  const decks = {};
  for (const [n, d] of Object.entries(b.d && typeof b.d === 'object' ? b.d : {})) {
    if (players.includes(n)) decks[n] = champ(d, 60) || 'deck non enregistré';
  }
  return { ok: { key, code: champ(b.code, 12) || null, t: Math.round(t), players, winner, decks } };
}

// Même forme que le client : hist[{t,p,w,d}] et pstats{nom:{g,w,l,d,vs{adv:{w,l,d}}}}
function agreger(lignes) {
  const hist = [];
  const pstats = {};
  for (const g of lignes) {
    let players, decks;
    try { players = JSON.parse(g.players); decks = JSON.parse(g.decks); } catch (e) { continue; }
    if (!Array.isArray(players) || players.length < 2) continue;
    const w = g.winner || null;
    hist.push({ t: g.played_at, p: players, w, d: decks });
    for (const me of players) {
      const r = pstats[me] || (pstats[me] = { g: 0, w: 0, l: 0, d: 0, vs: {} });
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
function trop(res, ip) {
  const now = Date.now();
  const e = appels.get(ip) || { n: 0, debut: now };
  if (now - e.debut > 60000) { e.n = 0; e.debut = now; }
  e.n++; appels.set(ip, e);
  if (e.n > MAX_PAR_MINUTE) { envoyer(res, 429, { ok: false, err: 'trop de requêtes, réessaie dans une minute' }); return true; }
  return false;
}

function corps(req) {
  return new Promise((resolve, reject) => {
    let n = 0; const parts = [];
    req.on('data', (c) => {
      n += c.length;
      if (n > MAX_BODY) { reject(new Error('trop volumineux')); req.destroy(); return; }
      parts.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    req.on('error', reject);
  });
}

const serveur = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://local');
  const ip = req.headers['x-forwarded-for'] ? String(req.headers['x-forwarded-for']).split(',')[0].trim() : req.socket.remoteAddress;
  if (trop(res, ip)) return;

  if (req.method === 'GET' && url.pathname === '/api/health') {
    return envoyer(res, 200, { ok: true, parties: countAll.get().n });
  }

  if (req.method === 'POST' && url.pathname === '/api/games') {
    let b;
    try { b = JSON.parse(await corps(req)); } catch (e) { return envoyer(res, 400, { ok: false, err: 'JSON invalide' }); }
    const now = Date.now();
    const lu = lirePartie(b, now);
    if (lu.err) return envoyer(res, 400, { ok: false, err: lu.err });
    const p = lu.ok;
    const r = insGame.run(p.key, p.code, p.t, JSON.stringify(p.players), p.winner, JSON.stringify(p.decks), now);
    return envoyer(res, 200, { ok: true, dup: r.changes === 0 });
  }

  if (req.method === 'GET' && url.pathname === '/api/stats') {
    const jours = Math.min(3650, Math.max(1, Number(url.searchParams.get('days')) || 7));
    const depuis = Date.now() - jours * 864e5;
    const { hist, pstats } = agreger(selRange.all(depuis));
    return envoyer(res, 200, { ok: true, depuis, jours, parties: hist.length, hist, pstats });
  }

  envoyer(res, 404, { ok: false, err: 'route inconnue' });
});

serveur.listen(PORT, '127.0.0.1', () => console.log(`[mtg-api] http://127.0.0.1:${PORT} — base ${DB_FILE}`));
