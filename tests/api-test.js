// tests/api-test.js — API d'historique des parties (node:test, aucun navigateur).
// Lance serveur/server.js sur un port de test avec une base jetable.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const PORT = 18787;
const U = `http://127.0.0.1:${PORT}`;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mtg-api-'));
const BASE = path.join(DIR, 'base.db');
const FORGE = path.join(DIR, 'forge.db');
let srv;

before(async () => {
  // Base des cartes minimale : le serveur n'a besoin que des tables et d'une carte
  const { DatabaseSync } = require('node:sqlite');
  const b = new DatabaseSync(BASE);
  b.exec(`CREATE TABLE cartebase (key TEXT PRIMARY KEY, maj TEXT, json TEXT);
          CREATE TABLE cartebase_nom (nom TEXT PRIMARY KEY, key TEXT);
          CREATE TABLE cartebase_build (id INTEGER PRIMARY KEY, t INTEGER, cartes INTEGER);
          CREATE TABLE cartebase_changement (build INTEGER, key TEXT, json TEXT, PRIMARY KEY (build, key));`);
  const fiche = { n: 'Ayula, Queen Among Bears', nf: 'Ayula, reine des ours', t: 'Legendary Creature — Bear', x: 'Whenever another Bear enters…', c: '{1}{G}', m: 2, col: ['G'], img: 'https://exemple/ayula.jpg' };
  b.prepare('INSERT INTO cartebase VALUES (?, ?, ?)').run('oid-ayula', 'aaaa', JSON.stringify(fiche));
  b.prepare('INSERT INTO cartebase_build VALUES (1, ?, ?)').run(1000, 1);
  b.prepare('INSERT INTO cartebase_changement VALUES (?, ?, ?)').run(2000, 'oid-ayula', JSON.stringify(fiche));
  b.close();
  // Scripts Forge : deux cartes suffisent (une simple, une à deux faces)
  const f = new DatabaseSync(FORGE);
  f.exec('CREATE TABLE forge (nom TEXT PRIMARY KEY, carte TEXT, script TEXT);\nCREATE TABLE forge_build (id INTEGER PRIMARY KEY CHECK (id = 1), t INTEGER, cartes INTEGER);');
  f.prepare('INSERT INTO forge VALUES (?, ?, ?)').run('nettlecyst', 'Nettlecyst', 'Name:Nettlecyst');
  f.prepare('INSERT INTO forge VALUES (?, ?, ?)').run('kuja genome sorcerer', 'Kuja, Genome Sorcerer // Trance Kuja, Fate Defied', 'Name:Kuja, Genome Sorcerer');
  f.prepare('INSERT INTO forge_build VALUES (1, ?, ?)').run(3000, 2);
  f.close();
  srv = spawn(process.execPath, [path.join(__dirname, '..', 'serveur', 'server.js')], {
    env: { ...process.env, MTG_PORT: String(PORT), MTG_DB: path.join(DIR, 'test.db'), MTG_BASE: BASE, MTG_FORGE: FORGE, MTG_QUOTA: '5000' }, // quota large : les tests enchaînent les requêtes
    stdio: 'inherit',
  });
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(U + '/api/health'); if (r.ok) return; } catch (e) { /* pas encore là */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('API non démarrée');
});
after(() => { try { srv.kill(); } catch (e) { /* déjà mort */ } });

const partie = { key: 'QUART:12:9', code: 'QUART', t: Date.now(), p: ['Micka', 'Coco'], w: 'Micka', d: { Micka: 'Ayula', Coco: 'Brago' } };
const post = (body) => fetch(U + '/api/games', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const send = (chemin, body) => fetch(U + chemin, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
// Identité de test : les sauvegardes de partie sont privées, il faut un cookie pour les relire.
// Un même pseudo réutilise le même cookie (sinon chaque appel créerait un nouveau joueur).
const IDENTS = new Map();
const ident = async (name) => {
  if (IDENTS.has(name)) return IDENTS.get(name);
  const r = await fetch(U + '/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, color: '#123456' }) });
  const c = (r.headers.get('set-cookie') || '').split(';')[0];
  IDENTS.set(name, c);
  return c;
};

test('la base des cartes se sert en entier puis par différences', async () => {
  const info = await (await fetch(U + '/api/base/info')).json();
  assert.equal(info.ok, true);
  assert.equal(info.cartes, 1);
  const j = await (await fetch(U + '/api/base')).json();
  assert.equal(j.complet, true);
  assert.equal(j.cartes.length, 1);
  assert.equal(j.cartes[0].k, 'oid-ayula');
  assert.equal(j.cartes[0].nf, 'Ayula, reine des ours');
  // Un client à jour d'une version antérieure ne reçoit que les cartes modifiées
  const d = await (await fetch(U + '/api/base?depuis=1')).json();
  assert.equal(d.complet, false);
  assert.equal(d.cartes.length, 1);
});

test('health répond', async () => {
  const j = await (await fetch(U + '/api/health')).json();
  assert.equal(j.ok, true);
});

test('enregistre une partie terminée', async () => {
  const j = await (await post(partie)).json();
  assert.deepEqual(j, { ok: true, dup: false });
});

test('la même partie renvoyée deux fois ne compte qu’une fois', async () => {
  const j = await (await post(partie)).json();
  assert.deepEqual(j, { ok: true, dup: true });
});

test('refuse un vainqueur qui n’est pas à la table', async () => {
  const r = await post({ ...partie, key: 'AUTRE:1:1', w: 'Inconnu' });
  assert.equal(r.status, 400);
});

test('refuse un corps illisible', async () => {
  const r = await fetch(U + '/api/games', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
  assert.equal(r.status, 400);
});

test('stats agrégées : victoires, défaites et face-à-face', async () => {
  const j = await (await fetch(U + '/api/stats?days=7')).json();
  assert.equal(j.parties, 1);
  assert.deepEqual({ g: j.pstats.Micka.g, w: j.pstats.Micka.w, l: j.pstats.Micka.l }, { g: 1, w: 1, l: 0 });
  assert.deepEqual({ g: j.pstats.Coco.g, w: j.pstats.Coco.w, l: j.pstats.Coco.l }, { g: 1, w: 0, l: 1 });
  assert.deepEqual(j.pstats.Micka.vs.Coco, { w: 1, l: 0, d: 0 });
  assert.equal(j.hist.length, 1);
  assert.deepEqual({ t: j.hist[0].t, p: j.hist[0].p, w: j.hist[0].w }, { t: partie.t, p: partie.p, w: 'Micka' });
});

test('une partie plus vieille que la période est exclue', async () => {
  const vieille = { ...partie, key: 'VIEUX:1:1', t: Date.now() - 400 * 864e5 };
  assert.equal((await post(vieille)).status, 200);
  const j = await (await fetch(U + '/api/stats?days=7')).json();
  assert.equal(j.parties, 1);
});

// ---------- Sauvegardes de partie (l'hôte peut disparaître, la partie reste) ----------

test('une sauvegarde de partie se relit à l’identique', async () => {
  const moi = await ident('Micka');
  const state = { phase: 'game', turn: { n: 4 }, order: ['p1', 'p2'], players: { p1: { name: 'Micka' } }, cards: {} };
  const r = await fetch(U + '/api/saves', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: moi }, body: JSON.stringify({ code: 'QUART', state }) });
  assert.equal(r.status, 200);
  const j = await (await fetch(U + '/api/saves/QUART', { headers: { cookie: moi } })).json();
  assert.deepEqual(j.state, state);
  assert.equal(j.code, 'QUART');
});

test('la sauvegarde est remplacée par la plus récente', async () => {
  const moi = await ident('Micka');
  const state = { phase: 'game', turn: { n: 9 }, order: ['p1', 'p2'], players: {}, cards: {} };
  await fetch(U + '/api/saves', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: moi }, body: JSON.stringify({ code: 'QUART', state }) });
  const j = await (await fetch(U + '/api/saves/QUART', { headers: { cookie: moi } })).json();
  assert.equal(j.state.turn.n, 9);
  const liste = await (await fetch(U + '/api/saves', { headers: { cookie: moi } })).json();
  assert.equal(liste.saves.length, 1);
  assert.equal(liste.saves[0].code, 'QUART');
  assert.equal(liste.saves[0].state, undefined); // la liste ne transporte pas les états
});

test('une sauvegarde n’est lisible que par les joueurs de la partie', async () => {
  const hote = await ident('Hôte');
  const intrus = await ident('Intrus');
  const joueur = await ident('Coco');
  const state = { phase: 'game', turn: { n: 2 }, order: ['p1', 'p2'], players: { p1: { name: 'Hôte' }, p2: { name: 'Coco' } }, hostPid: 'p1', cards: {} };
  await fetch(U + '/api/saves', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: hote }, body: JSON.stringify({ code: 'PRIVE', state }) });
  assert.equal((await fetch(U + '/api/saves/PRIVE')).status, 403, 'sans cookie');
  assert.equal((await fetch(U + '/api/saves/PRIVE', { headers: { cookie: intrus } })).status, 403, 'inconnu de la partie');
  assert.equal((await fetch(U + '/api/saves/PRIVE', { headers: { cookie: hote } })).status, 200, 'hôte');
  const j = await (await fetch(U + '/api/saves/PRIVE', { headers: { cookie: joueur } })).json();
  assert.equal(j.ok, true, 'joueur inscrit dans la partie');
  const liste = await (await fetch(U + '/api/saves', { headers: { cookie: intrus } })).json();
  assert.equal(liste.saves.some((x) => x.code === 'PRIVE'), false, 'la liste ne fuit pas les salles des autres');
  const listeJoueur = await (await fetch(U + '/api/saves', { headers: { cookie: joueur } })).json();
  assert.equal(listeJoueur.saves.some((x) => x.code === 'PRIVE'), true, 'le joueur retrouve sa partie');
});

test('refuse un code de salle invalide', async () => {
  const r = await send('/api/saves', { code: 'pas un code!', state: { a: 1 } });
  assert.equal(r.status, 400);
});

test('une sauvegarde inconnue répond 404', async () => {
  const r = await fetch(U + '/api/saves/ZZZZZZ');
  assert.equal(r.status, 404);
});

test('une partie terminée est retirée des sauvegardes', async () => {
  const moi = await ident('Micka');
  const state = { phase: 'game', winner: 'p1', turn: { n: 12 }, order: ['p1', 'p2'], players: {}, cards: {} };
  await fetch(U + '/api/saves', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: moi }, body: JSON.stringify({ code: 'FINIE', state }) });
  const liste = await (await fetch(U + '/api/saves', { headers: { cookie: moi } })).json();
  assert.equal(liste.saves.some((x) => x.code === 'FINIE'), false);
});

// ---------- Decks (la bibliothèque survit au changement d'ordinateur) ----------

test('les decks sont poussés puis relus', async () => {
  const decks = [{ id: 'd1', v: 10, name: 'Ayula', author: 'Micka', cards: [], db: {} }];
  assert.equal((await send('/api/decks', { decks })).status, 200);
  const j = await (await fetch(U + '/api/decks')).json();
  assert.equal(j.decks.length, 1);
  assert.equal(j.decks[0].name, 'Ayula');
});

test('une version plus ancienne ne remplace pas la récente', async () => {
  await send('/api/decks', { decks: [{ id: 'd1', v: 5, name: 'Vieille version', author: 'Micka', cards: [], db: {} }] });
  const j = await (await fetch(U + '/api/decks')).json();
  assert.equal(j.decks[0].name, 'Ayula');
});

test('une suppression de deck est conservée', async () => {
  await send('/api/decks', { decks: [{ id: 'd2', v: 3, deleted: true, author: 'Micka' }] });
  const j = await (await fetch(U + '/api/decks')).json();
  assert.equal(j.decks.find((d) => d.id === 'd2').deleted, true);
});

test('oublier une sauvegarde la retire du serveur', async () => {
  const moi = await ident('Micka');
  const state = { phase: 'lobby', turn: { n: 0 }, order: ['p1'], players: { p1: { name: 'Micka' } }, cards: {} };
  await fetch(U + '/api/saves', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: moi }, body: JSON.stringify({ code: 'OUBLI', state }) });
  assert.equal((await fetch(U + '/api/saves/OUBLI', { headers: { cookie: moi } })).status, 200);
  const r = await fetch(U + '/api/saves/OUBLI', { method: 'DELETE', headers: { cookie: moi } });
  assert.equal(r.status, 200);
  assert.equal((await fetch(U + '/api/saves/OUBLI', { headers: { cookie: moi } })).status, 404);
  const liste = await (await fetch(U + '/api/saves')).json();
  assert.ok(liste.supprimees && liste.supprimees.OUBLI > 0);
});

test('seul l’hôte (ou un admin) peut supprimer une sauvegarde', async () => {
  const hote = await ident('Micka');
  const autre = await ident('Thony');
  const admin = await ident('Micka (admin)');
  const state = { phase: 'game', turn: { n: 1, pid: 'p1' }, order: ['p1', 'p2'], hostPid: 'p1',
    players: { p1: { name: 'Micka' }, p2: { name: 'Thony' } }, cards: {} };
  await fetch(U + '/api/saves', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: hote }, body: JSON.stringify({ code: 'HOTE', state }) });
  // Un joueur qui n'est pas l'hôte ne peut pas supprimer la partie
  const refus = await fetch(U + '/api/saves/HOTE', { method: 'DELETE', headers: { cookie: autre } });
  assert.equal(refus.status, 403);
  const listeAutre = await (await fetch(U + '/api/saves', { headers: { cookie: autre } })).json();
  assert.equal(listeAutre.saves.find((s) => s.code === 'HOTE').hote, false);
  const listeHote = await (await fetch(U + '/api/saves', { headers: { cookie: hote } })).json();
  assert.equal(listeHote.saves.find((s) => s.code === 'HOTE').hote, true);
  // Un admin « (admin) » peut supprimer n'importe quelle partie
  const ok = await fetch(U + '/api/saves/HOTE', { method: 'DELETE', headers: { cookie: admin } });
  assert.equal(ok.status, 200);
  assert.equal((await fetch(U + '/api/saves/HOTE', { headers: { cookie: hote } })).status, 404);
});

test('« Micka (admin) » et « Micka » partagent les mêmes illustrations', async () => {
  const normal = await ident('Micka');
  const admin = await ident('Micka (admin)');
  const img = 'https://cards.scryfall.io/normal/front/f/5/f50953dd-ff7d-4428-bfdc-17bf19962934.jpg';
  const r = await fetch(U + '/api/arts', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: admin }, body: JSON.stringify({ key: 'n:test-partage', img }) });
  assert.equal(r.status, 200);
  const j = await (await fetch(U + '/api/arts', { headers: { cookie: normal } })).json();
  assert.equal(j.arts['n:test-partage'] && j.arts['n:test-partage'].img, img);
});

// ---------- Cookie de connexion : pseudo et couleur retenus par le serveur ----------

test('sans cookie, le serveur ne connaît personne', async () => {
  const j = await (await fetch(U + '/api/session')).json();
  assert.equal(j.name, null);
  assert.equal(j.connu, false);
});

test('le serveur pose un cookie et retient pseudo + couleur', async () => {
  const r = await send('/api/session', { name: 'Micka', color: '#c0392b' });
  assert.equal(r.status, 200);
  const cookie = r.headers.get('set-cookie') || '';
  assert.match(cookie, /mtg_uid=[a-f0-9-]{36}/);
  assert.match(cookie, /HttpOnly/);
  const uid = cookie.split(';')[0];
  const j = await (await fetch(U + '/api/session', { headers: { cookie: uid } })).json();
  assert.deepEqual({ name: j.name, color: j.color, connu: j.connu }, { name: 'Micka', color: '#c0392b', connu: true });
});

test('le même cookie met à jour la couleur sans changer d’identité', async () => {
  const r1 = await send('/api/session', { name: 'Micka', color: '#2980b9' });
  const uid = (r1.headers.get('set-cookie') || '').split(';')[0];
  const r2 = await send('/api/session', { name: 'Micka', color: '#27ae60' });
  const uid2 = (r2.headers.get('set-cookie') || '').split(';')[0];
  const j = await (await fetch(U + '/api/session', { headers: { cookie: uid2 } })).json();
  assert.equal(j.color, '#27ae60');
  assert.equal(j.name, 'Micka');
  assert.ok(uid.length > 4);
});

test('refuse un pseudo trop court', async () => {
  const r = await send('/api/session', { name: 'M', color: '#000' });
  assert.equal(r.status, 400);
});

test('refuse une couleur qui n’en est pas une', async () => {
  const r = await send('/api/session', { name: 'Micka', color: 'rouge' });
  assert.equal(r.status, 400);
});

test('une URI mal formée sur les sauvegardes ne tue pas le service', async () => {
  const http = require('node:http');
  const code = await new Promise((res) => {
    const r = http.request({ host: '127.0.0.1', port: PORT, path: '/api/saves/%', method: 'GET' }, (rep) => { rep.resume(); res(rep.statusCode); });
    r.on('error', () => res(0)); r.end();
  });
  assert.equal(code, 400);
  assert.equal((await fetch(U + '/api/health')).status, 200, 'le service répond encore');
});

test('un pseudo réservé est refusé sans casser les statistiques', async () => {
  const r = await post({ ...partie, key: 'PROTO:1:1', p: ['__proto__', 'Micka'] });
  assert.equal(r.status, 400);
  const s = await fetch(U + '/api/stats?days=7');
  assert.equal(s.status, 200);
  assert.equal((await s.json()).ok, true);
});

test('bibliothèque : la version récente gagne et l’auteur d’un deck ne change pas', async () => {
  const deck = (v, author, extra) => ({ id: 'LIB1', v, author, name: 'Ayula', cards: [{ key: 'k1', n: 1 }], db: {}, ...(extra || {}) });
  const lire = async () => (await (await fetch(U + '/api/decks')).json()).decks.find((d) => d.id === 'LIB1');
  assert.equal((await send('/api/decks', { decks: [deck(1, 'Micka')] })).status, 200);
  assert.equal((await lire()).v, 1);
  await send('/api/decks', { decks: [deck(5, 'Micka')] });
  assert.equal((await lire()).v, 5);
  // version plus ancienne : la base ne recule pas
  await send('/api/decks', { decks: [deck(2, 'Micka')] });
  assert.equal((await lire()).v, 5);
  // un autre pseudo ne peut pas s'approprier le deck
  await send('/api/decks', { decks: [deck(9, 'Voleur', { name: 'Volé' })] });
  const d = await lire();
  assert.equal(d.v, 5);
  assert.equal(d.author, 'Micka');
  assert.equal(d.name, 'Ayula');
});

test('un alias de joueur fusionne stats, historique, session et decks', async () => {
  const { DatabaseSync } = require('node:sqlite');
  const d = new DatabaseSync(path.join(DIR, 'test.db'));
  d.prepare('INSERT OR REPLACE INTO player_aliases (avant, apres, at) VALUES (?, ?, ?)').run('ancienpseudo', 'Toto', Date.now());
  d.close();
  const r = await post({ key: 'ALIAS:1:1', code: 'ALIAS', t: Date.now(), p: ['AncienPseudo', 'Zoe'], w: 'AncienPseudo', d: { AncienPseudo: 'Vieux deck', Zoe: 'Deck de Zoe' } });
  assert.equal(r.status, 200);
  const j = await (await fetch(U + '/api/stats?days=7')).json();
  assert.equal(j.pstats.AncienPseudo, undefined);
  assert.equal(j.pstats.Toto.g, 1);
  assert.equal(j.pstats.Toto.w, 1);
  assert.deepEqual(j.pstats.Toto.vs.Zoe, { w: 1, l: 0, d: 0 });
  const h = j.hist.find((x) => x.p.includes('Toto') && x.p.includes('Zoe'));
  assert.deepEqual(h.p, ['Toto', 'Zoe']);
  assert.equal(h.w, 'Toto');
  assert.equal(h.d.Toto, 'Vieux deck');
  await send('/api/decks', { decks: [{ id: 'ALIASDECK', v: 1, name: 'Deck alias', author: 'AncienPseudo', cards: [], db: {} }] });
  const decks = (await (await fetch(U + '/api/decks')).json()).decks;
  assert.equal(decks.find((x) => x.id === 'ALIASDECK').author, 'Toto');
  const sess = await fetch(U + '/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'AncienPseudo', color: '#123456' }) });
  assert.equal((await sess.json()).name, 'Toto');
});

test('renommer un deck garde ses parties dans les statistiques', async () => {
  const author = 'RenD', ancien = 'Ancien nom', nouveau = 'Nouveau nom';
  await send('/api/decks', { decks: [{ id: 'REN1', v: 1, name: ancien, author, cards: [{ key: 'k1', n: 1 }], db: {} }] });
  await post({ key: 'REN:1:1', code: 'REN', t: Date.now(), p: [author, 'Zoe'], w: author, d: { [author]: ancien, Zoe: 'Deck de Zoe' } });
  await send('/api/decks', { decks: [{ id: 'REN1', v: 2, name: nouveau, author, cards: [{ key: 'k1', n: 1 }], db: {} }] });
  const j = await (await fetch(U + '/api/stats?days=7')).json();
  const h = j.hist.find((x) => x.p.includes(author) && x.p.includes('Zoe'));
  assert.equal(h.d[author], nouveau);
});

test('signalements de bug et de cartes enregistrés en base', async () => {
  const r1 = await send('/api/bug', { pseudo: 'Micka', desc: 'Le bouton ne répond pas', ctx: 'écran jeu' });
  assert.equal(r1.status, 200);
  assert.equal((await send('/api/bug', { desc: 'x' })).status, 400);
  const bugs = (await (await fetch(U + '/api/bug')).json()).bugs;
  assert.ok(bugs.some((b) => b.desc === 'Le bouton ne répond pas' && b.pseudo === 'Micka'));
  const r2 = await send('/api/cartes', { pseudo: 'Micka', deck: 'Ur-Dragon', cards: ['Sol Ring', 'Cultivate'] });
  assert.equal(r2.status, 200);
  const rap = (await (await fetch(U + '/api/cartes')).json()).rapports;
  assert.ok(rap.some((x) => x.deck === 'Ur-Dragon' && x.cards.length === 2));
});

test('refuse un corps trop volumineux avec un 413, pas une coupure', async () => {
  const gros = '{"code":"BIGBIG","state":{"b":"' + 'a'.repeat(9 * 1024 * 1024) + '"}}';
  const r = await fetch(U + '/api/saves', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: gros });
  assert.equal(r.status, 413);
  assert.equal((await r.json()).ok, false);
  // le service reste debout
  assert.equal((await fetch(U + '/api/health')).status, 200);
});

test('une sauvegarde n’est effaçable que par l’hôte qui l’a créée', async () => {
  const sess = async (name, color) => {
    const r = await send('/api/session', { name, color });
    const c = (r.headers.get('set-cookie') || '').split(';')[0];
    assert.ok(c.startsWith('mtg_uid='), 'cookie attendu');
    return c;
  };
  const hote = await sess('Hôte', '#123456');
  const etat = { phase: 'lobby', order: ['p1'], players: { p1: { name: 'Hôte' } }, hostPid: 'p1' };
  const p = await fetch(U + '/api/saves', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: hote }, body: JSON.stringify({ code: 'OWN1', state: etat }) });
  assert.equal(p.status, 200);
  // sans cookie : refusé
  assert.equal((await fetch(U + '/api/saves/OWN1', { method: 'DELETE' })).status, 403);
  // avec le cookie d'un autre : refusé
  const autre = await sess('Autre', '#654321');
  assert.equal((await fetch(U + '/api/saves/OWN1', { method: 'DELETE', headers: { cookie: autre } })).status, 403);
  assert.equal((await fetch(U + '/api/saves/OWN1', { headers: { cookie: hote } })).status, 200, 'toujours en place');
  // le propriétaire peut effacer
  assert.equal((await fetch(U + '/api/saves/OWN1', { method: 'DELETE', headers: { cookie: hote } })).status, 200);
  assert.equal((await fetch(U + '/api/saves/OWN1')).status, 404);
});

test('scripts Forge servis en local', async () => {
  const info = await (await fetch(U + '/api/forge/info')).json();
  assert.equal(info.ok, true);
  assert.equal(info.cartes, 2);
  const j = await (await fetch(U + '/api/forge?n=' + encodeURIComponent('Nettlecyst'))).json();
  assert.equal(j.ok, true);
  assert.match(j.script, /^Name:Nettlecyst$/m);
  // nom complet d'une carte à deux faces : la première face suffit
  const d = await (await fetch(U + '/api/forge?n=' + encodeURIComponent('Kuja, Genome Sorcerer // Trance Kuja, Fate Defied'))).json();
  assert.equal(d.ok, true);
  assert.match(d.script, /^Name:Kuja, Genome Sorcerer$/m);
  // carte absente du corpus : 404 (le client retombe sur GitHub), pas 500
  assert.equal((await fetch(U + '/api/forge?n=' + encodeURIComponent('Carte Inexistante'))).status, 404);
  // nom vide : 400
  assert.equal((await fetch(U + '/api/forge')).status, 400);
});

test('illustrations personnelles : chaque joueur a les siennes et personne ne peut modifier celles d’un autre', async () => {
  // Sans identité, aucune lecture et aucun enregistrement
  assert.deepEqual((await (await fetch(U + '/api/arts')).json()).arts, {});
  const sansCookie = await fetch(U + '/api/arts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'carte-A', img: 'https://cards.scryfall.io/normal/front/a/a.jpg' }) });
  assert.equal(sansCookie.status, 401);
  const a = await ident('ArtsA'), b = await ident('ArtsB');
  const artA = 'https://cards.scryfall.io/normal/front/a/a.jpg';
  const artB = 'https://cards.scryfall.io/normal/front/b/b.jpg';
  const postArt = (cookie, key, img) => fetch(U + '/api/arts', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify({ key, img }) });
  assert.equal((await postArt(a, 'carte-A', artA)).status, 200);
  assert.equal((await postArt(b, 'carte-A', artB)).status, 200);
  // Chacun ne voit que son propre choix sur la même carte
  const artsA = (await (await fetch(U + '/api/arts', { headers: { cookie: a } })).json()).arts;
  const artsB = (await (await fetch(U + '/api/arts', { headers: { cookie: b } })).json()).arts;
  assert.equal(artsA['carte-A'].img, artA);
  assert.equal(artsB['carte-A'].img, artB);
  // Même pseudo sur un autre appareil (nouveau cookie) : retrouve les mêmes illustrations
  const r2 = await fetch(U + '/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'ArtsA', color: '#654321' }) });
  const a2 = (r2.headers.get('set-cookie') || '').split(';')[0];
  assert.equal((await (await fetch(U + '/api/arts', { headers: { cookie: a2 } })).json()).arts['carte-A'].img, artA);
  // B efface son choix : celui de A reste intact
  assert.equal((await postArt(b, 'carte-A', '')).status, 200);
  assert.equal(Object.keys((await (await fetch(U + '/api/arts', { headers: { cookie: b } })).json()).arts).length, 0);
  assert.equal((await (await fetch(U + '/api/arts', { headers: { cookie: a } })).json()).arts['carte-A'].img, artA);
  // La déconnexion efface le cookie : l’ancien identifiant ne relit plus rien, l’autre appareil de A garde ses illustrations
  assert.equal((await fetch(U + '/api/session', { method: 'DELETE', headers: { cookie: a } })).status, 200);
  assert.deepEqual((await (await fetch(U + '/api/arts', { headers: { cookie: a } })).json()).arts, {});
  assert.equal((await (await fetch(U + '/api/arts', { headers: { cookie: a2 } })).json()).arts['carte-A'].img, artA);
});

test('illustrations par deck : un choix propre protège le deck, la référence suit pour les autres', async () => {
  const c = await ident('DecksArts');
  const artX = 'https://cards.scryfall.io/normal/front/a/a.jpg';
  const artY = 'https://cards.scryfall.io/normal/front/b/b.jpg';
  const post = (body) => fetch(U + '/api/arts', { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: c }, body: JSON.stringify(body) });
  const lire = async () => (await (await fetch(U + '/api/arts', { headers: { cookie: c } })).json());
  // Choix dans le deck A : devient la référence et le choix propre de A.
  assert.equal((await post({ key: 'n:carte-partagee', deckId: 'deckA', img: artX })).status, 200);
  let j = await lire();
  assert.equal(j.arts['n:carte-partagee'].img, artX);
  assert.equal(j.deckArts.deckA['n:carte-partagee'].img, artX);
  // Choix suivant dans le deck B : nouvelle référence, A garde son illustration, B a la sienne.
  assert.equal((await post({ key: 'n:carte-partagee', deckId: 'deckB', img: artY })).status, 200);
  j = await lire();
  assert.equal(j.arts['n:carte-partagee'].img, artY);
  assert.equal(j.deckArts.deckA['n:carte-partagee'].img, artX);
  assert.equal(j.deckArts.deckB['n:carte-partagee'].img, artY);
  // Envoi groupé avec deckId (file d'attente du client) : même règle.
  assert.equal((await post({ arts: [{ key: 'n:carte-partagee', deckId: 'deckC', img: '' }, { key: 'autre-carte', img: artX }] })).status, 200);
  j = await lire();
  assert.equal(j.arts['n:carte-partagee'], undefined, 'référence revenue à l’illustration d’origine');
  assert.equal(j.deckArts.deckC['n:carte-partagee'].img, '', 'choix explicite d’origine conservé pour le deck C');
  assert.equal(j.deckArts.deckA['n:carte-partagee'].img, artX);
  assert.equal(j.deckArts.deckB['n:carte-partagee'].img, artY);
  assert.equal(j.arts['autre-carte'].img, artX);
  // Les illustrations d'un deck sont publiques : un autre joueur (ou un visiteur sans cookie) voit
  // les mêmes illustrations dans le deck, sans hériter des choix personnels de son auteur.
  const autre = await ident('DecksAutre');
  const jAutre = await (await fetch(U + '/api/arts', { headers: { cookie: autre } })).json();
  assert.equal(jAutre.arts['n:carte-partagee'], undefined);
  assert.equal(jAutre.deckArts.deckA['n:carte-partagee'].img, artX);
  assert.equal(jAutre.deckArts.deckB['n:carte-partagee'].img, artY);
  const jAnon = await (await fetch(U + '/api/arts')).json();
  assert.equal(jAnon.anonyme, true);
  assert.deepEqual(jAnon.arts, {});
  assert.equal(jAnon.deckArts.deckA['n:carte-partagee'].img, artX);
  assert.equal(jAnon.deckArts.deckB['n:carte-partagee'].img, artY);
  // Un identifiant de deck invalide est refusé sans rien écrire.
  assert.equal((await post({ key: 'n:carte-partagee', deckId: 'deck pirate', img: artX })).status, 400);
});

test('quitter efface le cookie et oublie l’identité', async () => {
  const r1 = await send('/api/session', { name: 'Sonde', color: '#123456' });
  const c = (r1.headers.get('set-cookie') || '').split(';')[0];
  assert.ok(c.startsWith('mtg_uid='));
  const r2 = await fetch(U + '/api/session', { method: 'DELETE', headers: { cookie: c } });
  assert.equal(r2.status, 200);
  const efface = r2.headers.get('set-cookie') || '';
  assert.match(efface, /mtg_uid=;/);
  assert.match(efface, /Max-Age=0/);
  const j = await (await fetch(U + '/api/session', { headers: { cookie: c } })).json();
  assert.equal(j.connu, false);
  assert.equal(j.name, null);
});
