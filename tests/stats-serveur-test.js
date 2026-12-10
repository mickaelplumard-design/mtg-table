// tests/stats-serveur-test.js — fusion local/serveur (sans navigateur).
const { test } = require('node:test');
const assert = require('node:assert');

global.window = {};
global.fetch = async () => ({ ok: false, status: 404 });
require('../js/stats-serveur.js');
const S = global.window.MT.StatsSrv;

const a = { t: 10, p: ['A', 'B'], w: 'A', d: { A: 'x', B: 'y' } };
const b = { t: 20, p: ['A', 'C'], w: null, d: { A: 'x', C: 'z' } };

test('sans données serveur, la fusion rend le local tel quel', () => {
  assert.deepEqual(S.fusion([a, b], []), [a, b]);
});

test('une partie vue en local ET sur le serveur ne compte qu’une fois', () => {
  const out = S.fusion([a, b], [{ ...a }, b]);
  assert.equal(out.length, 2);
  assert.deepEqual(out.map((h) => h.t), [10, 20]);
});

test('le serveur complète le local, trié par date', () => {
  const c = { t: 30, p: ['B', 'C'], w: 'C', d: { B: 'y', C: 'z' } };
  const out = S.fusion([a], [c]);
  assert.deepEqual(out.map((h) => h.t), [10, 30]);
});

test('pas de doublon quand les objets sont identiques mais distincts en mémoire', () => {
  const out = S.fusion([a], [JSON.parse(JSON.stringify(a))]);
  assert.equal(out.length, 1);
});
