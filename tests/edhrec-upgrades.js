'use strict';
const assert = require('node:assert/strict');
global.window = { MT: {} };
require('../js/edhrec-upgrades.js');
const D = window.MT.edhrecUpgrades;
assert.equal(typeof D, 'object');
assert.ok(Object.keys(D).length >= 50, 'au moins les 50 commandants de la bibliothèque');
const kn = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
function check(key) {
  const e = D[key];
  assert.ok(e, 'commandant présent : ' + key);
  assert.match(e.u, /^https:\/\/edhrec\.com\/commanders\/[a-z0-9-]+$/);
  assert.ok(Array.isArray(e.sy) && e.sy.length > 0 && e.sy.length <= 15);
  assert.ok(Array.isArray(e.pop) && e.pop.length > 0 && e.pop.length <= 12);
  assert.ok(Array.isArray(e.st) && e.st.length >= 40);
  for (const x of e.sy.concat(e.pop)) {
    assert.equal(x.length, 5);
    assert.ok(typeof x[0] === 'string' && x[0].length > 1);
    assert.ok(typeof x[1] === 'string');
    assert.ok(x[2] === '' || /^https:\/\//.test(x[2]));
    assert.ok(typeof x[3] === 'number' && x[3] > -1 && x[3] < 5);
    assert.ok(typeof x[4] === 'number' && x[4] >= 0 && x[4] <= 100);
  }
  for (const st of e.st) assert.ok(Array.isArray(st) && st.length === 3 && typeof st[0] === 'string' && typeof st[1] === 'number' && typeof st[2] === 'number');
}
check('arcadesthestrategist');
check('tidusyunasguardian');
check('leonardothebalance|michelangelotheheart'); // partenaires : clé triée, page EDHREC dans l'ordre canonique
check('atreusimpulsiveson|kratosstoicfather');
const w = D.arcadesthestrategist;
assert.ok(w.sy.some((x) => /ghalta/i.test(x[0])), 'synergie connue (Ghalta the Immovable)');
assert.ok(w.st.find((x) => /Wall of Omens/i.test(x[0])), 'stats des cartes du deck');
assert.ok(!w.pop.some((x) => /^(plains|island|swamp|mountain|forest)$/i.test(x[0])), 'pas de terrain de base proposé');
console.log('Upgrades EDHREC : OK');
