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
let srv;

before(async () => {
  srv = spawn(process.execPath, [path.join(__dirname, '..', 'serveur', 'server.js')], {
    env: { ...process.env, MTG_PORT: String(PORT), MTG_DB: path.join(DIR, 'test.db') },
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
