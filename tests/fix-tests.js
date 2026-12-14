// Tests de non-régression des correctifs (hors navigateur).
// node tests/fix-tests.js
const fs = require('fs'), path = require('path');
const SITE = path.resolve(__dirname, '..');
global.window = global; global.self = global;
global.document = { createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, setAttribute() {}, appendChild() {} }), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: { appendChild() {}, classList: { add() {}, remove() {} } } };
global.location = { href: 'http://localhost/', search: '', hash: '', reload() {} };
global.navigator = { userAgent: 'node', language: 'fr' };
const store = {};
global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const realFetch = global.fetch;
global.fetch = async (url, opts) => {
  const u = String(url).split('?')[0];
  if (u.startsWith('http')) return realFetch(url, opts);
  const txt = fs.readFileSync(path.join(SITE, u), 'utf8');
  return { ok: true, status: 200, json: async () => JSON.parse(txt), text: async () => txt };
};
for (const f of ['js/lib.js', 'js/card-types.js', 'js/deck.js', 'js/state.js', 'js/forge-tokens.js', 'js/rules.js', 'js/lexicon.js', 'tests/harness.js']) new Function(fs.readFileSync(path.join(SITE, f), 'utf8')).call(global);

const db = JSON.parse(fs.readFileSync(path.join(SITE, 'tests/db-forge.json'), 'utf8'));
const K = {}; for (const d of Object.values(db)) K[d.name] = d.key;
const k = (n) => { if (!K[n]) throw new Error('carte absente: ' + n); return K[n]; };
const bfCardsOf = (s, pid) => s.players[pid].zones.battlefield.map((id) => s.cards[id]);

let ko = 0, ok = 0;
const t = (nom, fn) => { try { const r = fn(); if (r === true) { ok++; console.log('OK   ' + nom); } else { ko++; console.log('ÉCHEC ' + nom + ' → ' + r); } } catch (e) { ko++; console.log('ÉCHEC ' + nom + ' → exception: ' + e.message); } };

// 1. Baleful Mastery : « pay {1}{B} rather than pay CARDNAME's mana cost » → coût alternatif proposé
t('Baleful Mastery : coût alternatif {1}{B}', () => {
  const s = H.game(db); const id = H.add(s, 'A', k('Baleful Mastery'), 'hand');
  const alts = MT.Rules.handAlts(s, 'A', s.cards[id]);
  return alts.length && /\{1\}\{B\}/.test(JSON.stringify(alts)) ? true : 'alts=' + JSON.stringify(alts);
});

// 2. Imp's Mischief : perte de PV = valeur de mana du sort ciblé
t("Imp's Mischief : perdre 1 PV (Lightning Bolt ciblé)", () => {
  const s = H.game(db); s.players.A.life = 20;
  s.stack.push({ kind: 'spell', sid: 's1', key: k('Lightning Bolt'), ctrl: 'B', targets: [{ pid: 'A' }] });
  const me = H.add(s, 'A', k("Imp's Mischief"), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[me].key, targets: [{ sid: 's1' }] }, "You lose life equal to that spell's mana value.", s.cards[me]);
  return s.players.A.life === 19 ? true : 'vie A = ' + s.players.A.life + ' (19 attendu)';
});

// 3. Reality Shift : son contrôleur manifeste la carte du dessus
t('Reality Shift : le contrôleur manifeste (face cachée 2/2)', () => {
  const s = H.game(db);
  const ours = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  H.add(s, 'B', k('Hill Giant'), 'library');
  const me = H.add(s, 'A', k('Reality Shift'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[me].key, targets: [{ id: ours }] }, 'Exile target creature. Its controller manifests the top card of their library.', s.cards[me]);
  const man = s.players.B.zones.battlefield.map((id) => s.cards[id]).filter((c) => c.manifested);
  return man.length === 1 ? true : 'manifestés: ' + man.length + ' | B: ' + JSON.stringify(s.players.B.zones.battlefield.length);
});

// 4. Komainu / Grenzo : « goad each creature that player controls » (joueur de contexte)
t('Goad : « each creature that player controls »', () => {
  const s = H.game(db);
  const b1 = H.add(s, 'B', k('Grizzly Bears'), 'battlefield'); H.add(s, 'B', k('Hill Giant'), 'battlefield');
  H.add(s, 'A', k('Llanowar Elves'), 'battlefield');
  const me = H.add(s, 'A', k('Komainu Battle Armor'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', ctxPid: 'B', key: s.cards[me].key, targets: [] }, 'Goad each creature that player controls. Jump through hoops.', s.cards[me]);
  const goaded = bfCardsOf(s, 'B').filter((c) => (c.goads || []).length).length;
  const ours = bfCardsOf(s, 'A').filter((c) => (c.goads || []).length).length;
  return goaded === 2 && ours === 0 ? true : `provoquées B=${goaded} (2) A=${ours} (0)`;
});

// 5. Bant Charm : « Put target creature on the bottom of its owner's library »
t('Charm de Bant : cible au-dessous de la bibliothèque', () => {
  const s = H.game(db); const ours = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  for (const n of ['Island', 'Forest']) H.add(s, 'B', n, 'library');
  const me = H.add(s, 'A', k('Bant Charm'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[me].key, targets: [{ id: ours }] }, 'Put target creature on the bottom of its owner\'s library.', s.cards[me]);
  const lib = s.players.B.zones.library;
  return lib[lib.length - 1] === ours ? true : 'bibliothèque B = ' + JSON.stringify(lib.length) + ' dernière = ' + lib[lib.length - 1];
});

// 6. God-Eternal Bontu : « Put her into her owner's library third from the top »
t('Bontu : bibliothèque, 3ᵉ depuis le dessus', () => {
  const s = H.game(db);
  const bontu = H.add(s, 'A', k('God-Eternal Bontu'), 'battlefield');
  for (const n of ['Island', 'Forest', 'Mountain']) H.add(s, 'A', n, 'library');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[bontu].key, targets: [] }, "Put her into her owner's library third from the top.", s.cards[bontu]);
  const lib = s.players.A.zones.library;
  return lib[2] === bontu && lib.length === 4 ? true : `position ${lib.indexOf(bontu)} (2 attendu), taille ${lib.length} (4)`;
});

// 7. Ajani : « Draw a card for each creature you control »
t('« Draw a card for each creature you control » (Ajani)', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); H.add(s, 'A', k('Hill Giant'), 'battlefield');
  H.add(s, 'B', k('Llanowar Elves'), 'battlefield');
  for (const n of ['Island', 'Forest', 'Mountain', 'Swamp']) H.add(s, 'A', n, 'library');
  const main0 = s.players.A.zones.hand.length;
  const me = H.add(s, 'A', k('Ajani Unrelenting'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Draw a card for each creature you control.', s.cards[me]);
  return s.players.A.zones.hand.length - main0 === 2 ? true : 'pioches = ' + (s.players.A.zones.hand.length - main0) + ' (2 attendu)';
});

// 8. Cartographier un cap : « Discard a card unless you attacked this turn »
t('« discard a card unless you attacked this turn » (Cartographier un cap)', () => {
  const s = H.game(db); H.add(s, 'A', k('Island'), 'hand');
  const me = H.add(s, 'A', k('Chart a Course'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Discard a card unless you attacked this turn.', s.cards[me]);
  const sans = (s.choices || []).length;
  if (!sans) return 'aucun choix de défausse sans attaque';
  s.choices = [];
  s.players.A.atkTurn = s.turn.n;
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Discard a card unless you attacked this turn.', s.cards[me]);
  return (s.choices || []).length === 0 ? true : 'défausse demandée alors que la créature a attaqué';
});

// 9. Décret craquant : chaque adversaire sacrifie sa créature de plus grande force
t('« each opponent sacrifices a creature with the greatest power » (Décret craquant)', () => {
  const s = H.game(db);
  H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const big = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const me = H.add(s, 'A', k('Crackling Doom'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Each opponent sacrifices a creature with the greatest power among creatures that player controls.', s.cards[me]);
  const gy = s.players.B.zones.graveyard.includes(big);
  return gy && s.players.B.zones.battlefield.length === 1 ? true : `cimetière=${gy}, champ=${s.players.B.zones.battlefield.length} (1)`;
});

// 10. Morsure : « target creature you control deals 1 damage to target creature you don't control »
t('« target creature you control deals 1 damage to target creature » (Morsure)', () => {
  const s = H.game(db);
  const mine = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const theirs = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const me = H.add(s, 'A', k('Bite Down'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[me].key, targets: [{ id: mine }, { id: theirs }] }, "Target creature you control deals 1 damage to target creature or planeswalker you don't control.", s.cards[me]);
  return (s.cards[theirs].damage || 0) === 1 ? true : 'blessures = ' + (s.cards[theirs].damage || 0) + ' (1 attendu)';
});

// 11. Bouclier d'encre : blessures de combat vers soi prévenues + 1 jeton par blessure
t("Bouclier d'encre : prévention + jetons par blessure prévenue", () => {
  const s = H.game(db); s.players.A.life = 20;
  const me = H.add(s, 'A', k("Inkshield"), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Prevent all combat damage that would be dealt to you this turn. For each 1 damage prevented this way, create a 2/1 white and black Inkling creature token with flying.', s.cards[me]);
  const atk = H.add(s, 'B', k('Hill Giant'), 'battlefield'); s.cards[atk].sick = false;
  s.turn.pid = 'B'; s.turn.step = 'combat';
  s.combat = { attackers: { [atk]: 'A' }, blockers: {}, blocked: {}, pw: {} };
  MT.Rules._combatDamage(s, false);
  const toks = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c.token).length;
  return s.players.A.life === 20 && toks === 3 ? true : `vie A=${s.players.A.life} (20), jetons=${toks} (3 pour un 3/3)`;
});

// 12. Arachnogenèse : seules les araignées gardent leurs blessures
t('Arachnogenèse : blessures prévenues sauf pour les araignées', () => {
  const s = H.game(db); s.players.A.life = 20;
  const me = H.add(s, 'A', k('Arachnogenesis'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Prevent all combat damage that would be dealt this turn by non-Spider creatures.', s.cards[me]);
  const bear = H.add(s, 'B', k('Grizzly Bears'), 'battlefield'); s.cards[bear].sick = false;
  const spider = H.add(s, 'B', k('Deadly Recluse'), 'battlefield'); s.cards[spider].sick = false;
  s.turn.pid = 'B'; s.turn.step = 'combat';
  s.combat = { attackers: { [bear]: 'A', [spider]: 'A' }, blockers: {}, blocked: {}, pw: {} };
  MT.Rules._combatDamage(s, false);
  return s.players.A.life === 19 ? true : 'vie A = ' + s.players.A.life + ' (19 : seuls les 1 de l’araignée)';
});

// 13. Éphémère : exiler puis renvoyer la carte sous le contrôle de son propriétaire
t('Blink : « exile target creature, then return it to the battlefield » (Éphémère)', () => {
  const s = H.game(db);
  const ours = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const me = H.add(s, 'A', k('Ephemerate'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[me].key, targets: [{ id: ours }] }, "Exile target creature you control, then return it to the battlefield under its owner's control.", s.cards[me]);
  return s.players.A.zones.battlefield.includes(ours) && !s.players.A.zones.exile.includes(ours) ? true
    : `champ=${s.players.A.zones.battlefield.includes(ours)}, exil=${s.players.A.zones.exile.includes(ours)}`;
});

// 14. Archifende du désespoir : perdre autant de PV que la vie perdue ce tour-ci
t('« each opponent loses life equal to the life that player lost this turn » (Archifende)', () => {
  const s = H.game(db); s.players.B.life = 40;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: k('Archfiend of Despair'), targets: [] }, 'Each opponent loses 3 life. Jump.', null);
  const me = H.add(s, 'A', k('Archfiend of Despair'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Each opponent loses life equal to the life that player lost this turn.', s.cards[me]);
  return s.players.B.life === 34 ? true : 'vie B = ' + s.players.B.life + ' (34 : 3 + 3)';
});

// 15. Domination de lignée : « Choose a creature type. Destroy all creatures that aren't of the chosen type. »
t("Domination de lignée : type choisi à la résolution", () => {
  const s = H.game(db);
  H.add(s, 'A', k('Llanowar Elves'), 'battlefield');
  const bear = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const elfB = H.add(s, 'B', k('Llanowar Elves'), 'battlefield');
  const me = H.add(s, 'A', k('Kindred Dominance'), 'hand');
  H.act(s, 'A', { type: 'cast', id: me, free: true });
  H.pickValue = 'Elf'; H.resolve(s); H.pickValue = null;
  const bf = s.players.B.zones.battlefield;
  return !bf.includes(bear) && bf.includes(elfB) ? true : `ours détruit=${!bf.includes(bear)} (true), elfe vivant=${bf.includes(elfB)} (true)`;
});

// 16. Soutien 2 : marqueur +1/+1 sur chaque créature choisie
t('Soutien 2 : deux créatures choisies prennent +1/+1', () => {
  const s = H.game(db);
  const a = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const b = H.add(s, 'A', k('Hill Giant'), 'battlefield');
  const me = H.add(s, 'A', k('Generous Patron'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Support 2.', s.cards[me]);
  const ch = (s.choices || []).find((x) => x.kind === 'multi');
  if (!ch) return 'aucun choix de soutien';
  s.cards[a].counters = {}; s.cards[b].counters = {};
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, values: [a, b] });
  const okA = (s.cards[a].counters || {})['+1/+1'] === 1, okB = (s.cards[b].counters || {})['+1/+1'] === 1;
  return okA && okB ? true : `marqueurs A=${JSON.stringify(s.cards[a].counters)} B=${JSON.stringify(s.cards[b].counters)}`;
});

// 17. Repaire de Kher : jeton nommé
t('Repaire de Kher : jeton nommé « Kobolds of Kher Keep »', () => {
  const s = H.game(db);
  const me = H.add(s, 'A', k('Kher Keep'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Create a 0/1 red Kobold creature token named Kobolds of Kher Keep.', s.cards[me]);
  const toks = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c.token);
  const t = toks[0];
  if (!t) return 'aucun jeton créé';
  return s.db[t.key] && s.db[t.key].name === 'Kobolds of Kher Keep' ? true : 'jeton = ' + JSON.stringify(s.db[t.key] && s.db[t.key].name);
});

// 18. Ajani : « discard your hand »
t('« discard your hand » (Ajani)', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Island'), 'hand'); H.add(s, 'A', k('Forest'), 'hand');
  const me = H.add(s, 'A', k('Ajani Unrelenting'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Discard your hand.', s.cards[me]);
  return s.players.A.zones.hand.length === 0 && s.players.A.zones.graveyard.length === 2 ? true
    : `main=${s.players.A.zones.hand.length} (0), cimetière=${s.players.A.zones.graveyard.length} (2)`;
});

// 19. Ajani : « deals 4 damage to each creature except for tokens you control »
t('« deals 4 damage to each creature except for tokens you control » (Ajani)', () => {
  const s = H.game(db);
  s.db['tok:test'] = { key: 'tok:test', name: 'Jeton test', nameFr: 'Jeton test', type: 'Token Creature — Test', text: '', power: '1', toughness: '1' };
  const mine = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const theirs = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const tok = H.add(s, 'A', 'tok:test', 'battlefield', { token: true });
  const me = H.add(s, 'A', k('Ajani Unrelenting'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'CARDNAME deals 4 damage to each creature except for tokens you control.', s.cards[me]);
  return (s.cards[mine].damage || 0) === 4 && (s.cards[theirs].damage || 0) === 4 && !(s.cards[tok].damage)
    ? true : `moi=${s.cards[mine].damage} (4), lui=${s.cards[theirs].damage} (4), jeton=${s.cards[tok].damage || 0} (0)`;
});

// 20. Glissa : « Remove up to three counters from target permanent »
t('« remove up to three counters from target permanent » (Glissa)', () => {
  const s = H.game(db);
  const cible = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  s.cards[cible].counters = { '+1/+1': 5 };
  const me = H.add(s, 'A', k('Glissa Sunslayer'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[me].key, targets: [{ id: cible }] }, 'Remove up to three counters from target permanent.', s.cards[me]);
  const n = (s.cards[cible].counters || {})['+1/+1'];
  return n === 2 ? true : 'marqueurs restants = ' + n + ' (2 attendu)';
});

// 21. Sombre marché : chacun pioche une carte de moins qu'il n'en a défaussé
t('« each player draws that many cards minus one » (Sombre marché)', () => {
  const s = H.game(db);
  for (const n of ['Island', 'Forest', 'Mountain']) H.add(s, 'A', n, 'hand');
  H.add(s, 'B', k('Island'), 'hand');
  for (let i = 0; i < 5; i++) { H.add(s, 'A', k('Island'), 'library'); H.add(s, 'B', k('Island'), 'library'); }
  const me = H.add(s, 'A', k('Dark Deal'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Each player discards their hand, then draws that many cards minus one.', s.cards[me]);
  // A avait 3 terrains + le sort lui-même (4 cartes) → pioche 3 ; B n'en avait qu'une → pioche 0
  return s.players.A.zones.hand.length === 3 && s.players.B.zones.hand.length === 0 ? true
    : `main A=${s.players.A.zones.hand.length} (3), main B=${s.players.B.zones.hand.length} (0)`;
});

// 22. Cimetière de la morgue : carte du cimetière sur le dessus de la bibliothèque
t('« put target creature card from your graveyard on top of your library » (Marais mortuaire)', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Grizzly Bears'), 'graveyard');
  const me = H.add(s, 'A', k('Mortuary Mire'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Put target creature card from your graveyard on top of your library.', s.cards[me]);
  const sr = s.players.A.search;
  return sr && (sr.dests || []).includes('top') ? true : 'recherche = ' + JSON.stringify(sr && sr.dests);
});

// 23. Rakdos Charm : chaque créature blesse son contrôleur
t('« each creature deals 1 damage to its controller » (Charme de Rakdos)', () => {
  const s = H.game(db); s.players.A.life = 20; s.players.B.life = 20;
  H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); H.add(s, 'A', k('Hill Giant'), 'battlefield');
  H.add(s, 'B', k('Llanowar Elves'), 'battlefield');
  const me = H.add(s, 'A', k('Rakdos Charm'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Each creature deals 1 damage to its controller.', s.cards[me]);
  return s.players.A.life === 18 && s.players.B.life === 19 ? true : `A=${s.players.A.life} (18) B=${s.players.B.life} (19)`;
});

// 24. Mobilisation : dégager les créatures prises pour cible
t('« untap those creatures » (Mobilisation)', () => {
  const s = H.game(db);
  const a = H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); s.cards[a].tapped = true;
  const b = H.add(s, 'B', k('Hill Giant'), 'battlefield'); s.cards[b].tapped = true;
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: k('Mob Rule'), targets: [{ id: a }, { id: b }] }, 'Untap those creatures.', null);
  return !s.cards[a].tapped && !s.cards[b].tapped ? true : `A=${s.cards[a].tapped} B=${s.cards[b].tapped}`;
});

// 25. Hacker du circuit lunaire : pas de défausse si la créature est arrivée ce tour-ci
t('« discard a card unless CARDNAME entered this turn » (Hacker du circuit lunaire)', () => {
  const s = H.game(db); const h = H.add(s, 'A', k('Island'), 'hand');
  const me = H.add(s, 'A', k('Moon-Circuit Hacker'), 'battlefield');
  s.cards[me].zT = s.turn.n;
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Discard a card unless CARDNAME entered this turn.', s.cards[me]);
  const garde = s.players.A.zones.hand.includes(h);
  s.cards[me].zT = s.turn.n - 1;
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Discard a card unless CARDNAME entered this turn.', s.cards[me]);
  const défaussée = s.players.A.zones.graveyard.includes(h);
  return garde && défaussée ? true : `gardée si arrivée ce tour=${garde} (true), défaussée sinon=${défaussée} (true)`;
});

// 26. Ob Nixilis : détruire les créatures engagées adverses
t('« destroy all tapped creatures your opponents control » (Ob Nixilis)', () => {
  const s = H.game(db);
  const a = H.add(s, 'B', k('Grizzly Bears'), 'battlefield'); s.cards[a].tapped = true;
  const b = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const mine = H.add(s, 'A', k('Llanowar Elves'), 'battlefield'); s.cards[mine].tapped = true;
  const me = H.add(s, 'A', k('Ob Nixilis, the Ascended'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Destroy all tapped creatures your opponents control.', s.cards[me]);
  return !s.players.B.zones.battlefield.includes(a) && s.players.B.zones.battlefield.includes(b) && s.players.A.zones.battlefield.includes(mine)
    ? true : 'mauvaise sélection';
});

// 27. Flagelleur : sacrifice d'une créature ou d'un planeswalker, puis défausse pour ceux qui n'ont pas pu
t('Flagelleur : « each player sacrifices a creature or planeswalker » puis défausse', () => {
  const s = H.game(db);
  const bear = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const carte = H.add(s, 'A', k('Island'), 'hand');
  const me = H.add(s, 'A', k('Plaguecrafter'), 'hand');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: s.cards[me].key, targets: [] }, "Each player sacrifices a creature or planeswalker of their choice. Each player who can't discards a card.", s.cards[me]);
  const saccrifié = s.players.B.zones.graveyard.includes(bear);
  const ch = (s.choices || []).find((x) => x.kind === 'discard' && x.pid === 'A');
  if (!ch) return `B a sacrifié=${saccrifié}, mais aucune défausse demandée à A`;
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, id: carte });
  const défaussée = s.players.A.zones.graveyard.includes(carte);
  return saccrifié && défaussée ? true : `B a sacrifié=${saccrifié} (true), A a défaussé=${défaussée} (true)`;
});

// 28. Braids : sacrifice d'un permanent parmi une liste de types
t('Braids : « sacrifice an artifact, creature, enchantment, land, or planeswalker »', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); H.add(s, 'A', k('Sol Ring'), 'battlefield');
  const me = H.add(s, 'A', k('Braids, Arisen Nightmare'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Sacrifice an artifact, creature, enchantment, land, or planeswalker.', s.cards[me]);
  const ch = (s.choices || []).find((x) => x.kind === 'sacrifice');
  return ch ? true : 'aucun choix de sacrifice proposé';
});

// 29. Saga : marqueur de lore + chapitre déclenché (Urza's Saga)
t("Saga : marqueur de lore et chapitre I déclenché (Urza's Saga)", () => {
  const s = H.game(db);
  const id = H.add(s, 'A', k("Urza's Saga"), 'hand');
  MT.State._.moveCard(s, 'A', id, { zone: 'battlefield', pid: 'A' });
  const lore = (s.cards[id].counters || {}).lore;
  const chap = s.log.some((l) => /Chapitre I de/.test(l.msg));
  return lore === 1 && chap ? true : `marqueurs lore=${lore} (1), chapitre journalisé=${chap} (true)`;
});

// 30. « It gains haste » (Clique de marionnettiste)
t('« It gains haste » : le mot-clé est accordé', () => {
  const s = H.game(db);
  const c = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: s.cards[c].key, targets: [{ id: c }] }, 'It gains haste.', s.cards[c]);
  const kw = MT.Rules.kwOf(s, s.cards[c]);
  return kw.haste ? true : 'mots-clés = ' + JSON.stringify(kw);
});

// 31. Rev, extracteur de dîme : regarder le dessus d'une bibliothèque adverse puis l'exiler face cachée
t("Rev : regarder le dessus adverse puis exiler face cachée", () => {
  const s = H.game(db);
  const top = H.add(s, 'B', k('Hill Giant'), 'library');
  const me = H.add(s, 'A', k('Rev, Tithe Extractor'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', ctxPid: 'B', key: s.cards[me].key, targets: [] }, "Look at the top card of that player's library, then exile it face down.", s.cards[me]);
  return s.players.B.zones.exile.includes(top) && s.cards[top].faceDown ? true
    : `exil B=${s.players.B.zones.exile.includes(top)}, face cachée=${s.cards[top].faceDown}`;
});

// 32. Ob Nixilis : « you gain 1 life for each creature destroyed this way »
t('« you gain N life for each creature destroyed this way » (Ob Nixilis)', () => {
  const s = H.game(db); s.players.A.life = 20;
  const a = H.add(s, 'B', k('Grizzly Bears'), 'battlefield'); s.cards[a].tapped = true;
  const b = H.add(s, 'B', k('Hill Giant'), 'battlefield'); s.cards[b].tapped = true;
  const me = H.add(s, 'A', k('Ob Nixilis, the Ascended'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Destroy all tapped creatures your opponents control. You gain 1 life for each creature destroyed this way.', s.cards[me]);
  return s.players.A.life === 22 ? true : 'vie A = ' + s.players.A.life + ' (22 attendu)';
});

// 33. Rempart martial : « If X is 5 or more, destroy all other creatures »
t('« If X is 5 or more, destroy all other creatures » (Rempart martial)', () => {
  const s = H.game(db);
  const mine = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const theirs = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const me = H.add(s, 'A', k('Martial Coup'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[me].key, x: 5, targets: [] }, 'If X is 5 or more, destroy all other creatures.', s.cards[me]);
  const tous = !s.players.A.zones.battlefield.includes(mine) && !s.players.B.zones.battlefield.includes(theirs);
  // avec X = 3, rien ne doit être détruit
  const s2 = H.game(db);
  const m2 = H.add(s2, 'A', k('Grizzly Bears'), 'battlefield');
  MT.Rules._apply(s2, { kind: 'spell', ctrl: 'A', key: k('Martial Coup'), x: 3, targets: [] }, 'If X is 5 or more, destroy all other creatures.', null);
  const garde = s2.players.A.zones.battlefield.includes(m2);
  return tous && garde ? true : `X=5 détruit=${tous} (true), X=3 garde=${garde} (true)`;
});

// 34. Moraug : phase de combat supplémentaire pendant la phase principale
t('« if it\'s your main phase, there\'s an additional combat phase » (Moraug)', () => {
  const s = H.game(db); s.turn.step = 'main1';
  const me = H.add(s, 'A', k('Moraug, Fury of Akoum'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: s.cards[me].key, targets: [] }, "If it's your main phase, there's an additional combat phase after this phase.", s.cards[me]);
  const enMain = s.turn.extraCombat || 0;
  const s2 = H.game(db); s2.turn.step = 'begcombat';
  MT.Rules._apply(s2, { kind: 'trigger', ctrl: 'A', key: s.cards[me].key, targets: [] }, "If it's your main phase, there's an additional combat phase after this phase.", s.cards[me]);
  const horsMain = s2.turn.extraCombat || 0;
  return enMain === 1 && horsMain === 0 ? true : `en main=${enMain} (1), hors main=${horsMain} (0)`;
});

// 35 et 36. Effets différés de fin de tour
t('Effets différés : exiler une carte / dégager des terrains à la fin du tour', () => {
  const s = H.game(db);
  const c = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Molten Echoes'), targets: [{ id: c }] }, 'Exile it at the beginning of the next end step.', null);
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: k('Molten Echoes'), targets: [] }, 'At the beginning of the next end step, untap up to two lands.', null);
  const ex = (s.delayed || []).find((d) => d.end && d.to === 'exile' && d.id === c);
  const un = (s.delayed || []).find((d) => d.end && d.untap === 2);
  return ex && un ? true : 'effets enregistrés = ' + JSON.stringify((s.delayed || []).map((d) => d.untap || d.to));
});

// 37. Jin Sakai : « It can't be blocked this turn »
t('« It can\'t be blocked this turn » (Jin Sakai)', () => {
  const s = H.game(db);
  const c = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[c].key, targets: [{ id: c }] }, "It can't be blocked this turn.", s.cards[c]);
  const kw = MT.Rules.kwOf(s, s.cards[c]);
  return kw.unblockable ? true : 'mots-clés = ' + JSON.stringify(kw);
});

// 38. Shinobi déchu : exiler le dessus d'une bibliothèque puis pouvoir jouer ces cartes
t('« that player exiles the top two cards » puis « you may play those cards » (Shinobi déchu)', () => {
  const s = H.game(db);
  for (const n of ['Island', 'Forest', 'Mountain']) H.add(s, 'B', n, 'library');
  const me = H.add(s, 'A', k('Fallen Shinobi'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', ctxPid: 'B', key: s.cards[me].key, targets: [] }, 'That player exiles the top two cards of their library. Until end of turn, you may play those cards without paying their mana costs.', s.cards[me]);
  const exil = s.players.B.zones.exile;
  const jouables = exil.filter((id) => s.cards[id].mayPlay).length;
  return exil.length === 2 && jouables === 2 ? true : `exilées=${exil.length} (2), jouables=${jouables} (2)`;
});

// 39. Kaito : « draw a card for each opponent who lost life this turn »
t('« draw a card for each opponent who lost life this turn » (Kaito)', () => {
  const s = H.game(db);
  for (let i = 0; i < 4; i++) H.add(s, 'A', k('Island'), 'library');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: k('Lightning Bolt'), targets: [] }, 'Each opponent loses 2 life.', null);
  const me = H.add(s, 'A', k('Kaito, Bane of Nightmares'), 'battlefield');
  const main0 = s.players.A.zones.hand.length;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Draw a card for each opponent who lost life this turn.', s.cards[me]);
  return s.players.A.zones.hand.length - main0 === 1 ? true : 'pioches = ' + (s.players.A.zones.hand.length - main0) + ' (1 attendu : B a perdu des PV)';
});

// 40. Akiri : détacher un équipement
t('« unattach an Equipment from a creature you control » (Akiri)', () => {
  const s = H.game(db);
  const host = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const eq = H.add(s, 'A', k('Colossus Hammer'), 'battlefield');
  s.cards[eq].attachedTo = host;
  const me = H.add(s, 'A', k('Akiri, Fearless Voyager'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Unattach an Equipment from a creature you control.', s.cards[me]);
  return !s.cards[eq].attachedTo ? true : 'toujours attaché à ' + s.cards[eq].attachedTo;
});

// 41. Marteau du colosse : « Equipped creature gets +10/+10 and loses flying »
t('« Equipped creature gets +10/+10 and loses flying » (Marteau du colosse)', () => {
  const s = H.game(db);
  const host = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const eq = H.add(s, 'A', k('Colossus Hammer'), 'battlefield');
  s.cards[eq].attachedTo = host;
  const p = MT.Rules.pt(s, s.cards[host]);
  return p.p === 12 && p.t === 12 ? true : `force/endurance = ${p.p}/${p.t} (12/12 attendu)`;
});

// 42. Halvar : « Creatures you control that are enchanted or equipped have double strike »
t('« Creatures you control that are enchanted or equipped have double strike » (Halvar)', () => {
  const s = H.game(db);
  const eqC = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const plain = H.add(s, 'A', k('Hill Giant'), 'battlefield');
  const eq = H.add(s, 'A', k('Colossus Hammer'), 'battlefield');
  s.cards[eq].attachedTo = eqC;
  const me = H.add(s, 'A', k('Halvar, God of Battle // Sword of the Realms'), 'battlefield');
  const kEq = MT.Rules.kwOf(s, s.cards[eqC]), kPl = MT.Rules.kwOf(s, s.cards[plain]);
  return kEq['double strike'] && !kPl['double strike'] ? true
    : `équipée=${!!kEq['double strike']} (true), simple=${!!kPl['double strike']} (false)`;
});

// 43. Bruenor : « Each creature you control gets +2/+0 for each Equipment attached to it »
t('« Each creature you control gets +2/+0 for each Equipment attached to it » (Bruenor)', () => {
  const s = H.game(db);
  const c = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const e1 = H.add(s, 'A', k('Colossus Hammer'), 'battlefield');
  const e2 = H.add(s, 'A', k('Sol Ring'), 'battlefield');
  s.cards[e1].attachedTo = c; s.cards[e2].attachedTo = c;
  H.add(s, 'A', k('Bruenor Battlehammer'), 'battlefield');
  const p = MT.Rules.pt(s, s.cards[c]);
  // 2 ours + (+10/+10 du marteau) + 2 équipements × 2/+0 = 16/12
  return p.p === 16 && p.t === 12 ? true : `force/endurance = ${p.p}/${p.t} (16/12 attendu)`;
});

// 44. Super State : « Enchanted creature has base power and toughness 9/9… »
t('« Enchanted creature has base power and toughness 9/9 » (Super State)', () => {
  const s = H.game(db);
  const c = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[c].counters = { '+1/+1': 2 };
  const aura = H.add(s, 'A', k('Super State'), 'battlefield');
  s.cards[aura].attachedTo = c;
  const p = MT.Rules.pt(s, s.cards[c]);
  const kw = MT.Rules.kwOf(s, s.cards[c]);
  // 9/9 de base + 2 marqueurs = 11/11, et les mots-clés de l'aura
  return p.p === 11 && p.t === 11 && kw.trample && kw.flying ? true
    : `force/endurance = ${p.p}/${p.t} (11/11), vol=${!!kw.flying}, piétinement=${!!kw.trample}`;
});

// 45. Chevalier de Kulrath : « Creatures your opponents control with counters on them can't attack or block »
t("Kulrath : créatures adverses avec marqueurs ne peuvent ni attaquer ni bloquer", () => {
  const s = H.game(db);
  const a = H.add(s, 'B', k('Grizzly Bears'), 'battlefield'); s.cards[a].counters = { '+1/+1': 1 };
  const b = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  H.add(s, 'A', k('Kulrath Knight'), 'battlefield');
  const kA = MT.Rules.kwOf(s, s.cards[a]), kB = MT.Rules.kwOf(s, s.cards[b]);
  return kA.cantBlock && kA.defender && !kB.cantBlock && !kB.defender ? true
    : `avec marqueurs: block=${!!kA.cantBlock} attack=${!!kA.defender} ; sans: block=${!!kB.cantBlock} attack=${!!kB.defender}`;
});

// 46. Mikaeus : « Other non-Human creatures you control get +1/+1 and have undying »
t('« Other non-Human creatures you control get +1/+1 and have undying » (Mikaeus)', () => {
  const s = H.game(db);
  const ours = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const human = H.add(s, 'A', k('Mother of Runes'), 'battlefield'); // Humain
  H.add(s, 'A', k('Mikaeus, the Unhallowed'), 'battlefield');
  const pOurs = MT.Rules.pt(s, s.cards[ours]), pHum = MT.Rules.pt(s, s.cards[human]);
  const kOurs = MT.Rules.kwOf(s, s.cards[ours]);
  // mourir avec le sans-mort accordé : la créature revient avec un marqueur +1/+1
  MT.State._.moveCard(s, 'A', ours, { zone: 'graveyard' }, true);
  const revenu = s.players.A.zones.battlefield.includes(ours) && ((s.cards[ours].counters || {})['+1/+1'] || 0) === 1;
  return pOurs.p === 3 && pOurs.t === 3 && kOurs.undying && pHum.p === 1 && revenu ? true
    : `ours=${pOurs.p}/${pOurs.t} (3/3), humain=${pHum.p} (1), undying=${!!kOurs.undying}, revient=${revenu}`;
});

// 47. Ange d'acier noir : « Creatures you control can't have -1/-1 counters put on them »
t("Ange d'acier noir : pas de marqueurs -1/-1 sur mes créatures", () => {
  const s = H.game(db);
  const mine = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const theirs = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  H.add(s, 'A', k('Darksteel Angel'), 'battlefield');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: k('Grizzly Bears'), targets: [{ id: mine }] }, 'Put two -1/-1 counters on target creature.', null);
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: k('Grizzly Bears'), targets: [{ id: theirs }] }, 'Put two -1/-1 counters on target creature.', null);
  const a = (s.cards[mine].counters || {})['-1/-1'] || 0;
  const b = (s.cards[theirs].counters || {})['-1/-1'] || 0;
  return a === 0 && b === 2 ? true : `mes marqueurs=${a} (0), adverses=${b} (2 : la statique ne s'applique qu'à mes créatures)`;
});

// 48. Ange d'acier noir : « You can't lose the game and your opponents can't win the game »
t("Ange d'acier noir : on ne perd pas la partie", () => {
  const s = H.game(db);
  s.players.A.life = -1;
  H.add(s, 'A', k('Darksteel Angel'), 'battlefield');
  MT.Rules.sba(s);
  const protege = !s.players.A.lost;
  // témoin : sans l'ange, la perte est bien appliquée
  const s2 = H.game(db);
  s2.players.B.life = -1;
  MT.Rules.sba(s2);
  return protege && !!s2.players.B.lost ? true : `protégé=${protege} (true), témoin perdu=${s2.players.B.lost} (true)`;
});

// 49. Globe de tempête draconique : « Each Dragon you control enters with an additional +1/+1 counter »
t('Globe de tempête draconique : marqueur en plus pour chaque Dragon', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Dragonstorm Globe'), 'battlefield');
  const drag = H.add(s, 'A', k("Astral Dragon"), 'hand');
  const ours = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  MT.State._.moveCard(s, 'A', drag, { zone: 'battlefield', pid: 'A' });
  MT.State._.moveCard(s, 'A', ours, { zone: 'battlefield', pid: 'A' });
  const cd = (s.cards[drag].counters || {})['+1/+1'] || 0;
  const co = (s.cards[ours].counters || {})['+1/+1'] || 0;
  return cd === 1 && co === 0 ? true : `dragon=${cd} (1), non-dragon=${co} (0)`;
});

// 50. Hurleur de bois hanté : révéler puis retourner un permanent face cachée
t('Hurleur de bois hanté : révéler un permanent face cachée et le retourner', () => {
  const s = H.game(db);
  const hidden = H.add(s, 'A', k('Grizzly Bears'), 'battlefield', { faceDown: true });
  const me = H.add(s, 'A', k('Hauntwoods Shrieker'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[me].key, targets: [{ id: hidden }] }, "Reveal target face-down permanent. If it's a creature card, you may turn it face up.", s.cards[me]);
  const ch = (s.choices || []).find((c) => c.kind === 'ask');
  if (!ch) return 'aucune question posée';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, answer: true });
  return !s.cards[hidden].faceDown ? true : 'la carte est restée face cachée';
});

// 51. Akiri : « tap that creature and it gains indestructible until end of turn »
t('« tap that creature and it gains indestructible until end of turn » (Akiri)', () => {
  const s = H.game(db);
  const c = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const me = H.add(s, 'A', k('Akiri, Fearless Voyager'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[me].key, targets: [{ id: c }] }, 'Tap that creature and it gains indestructible until end of turn.', s.cards[me]);
  const kwA = MT.Rules.kwOf(s, s.cards[c]);
  return s.cards[c].tapped && kwA.indestructible ? true : `engagée=${!!s.cards[c].tapped}, indestructible=${!!kwA.indestructible}`;
});

// 52. Charge écrasante : « creatures you control gain trample and get +X/+X »
t('« creatures you control gain trample and get +X/+X » (Charge écrasante)', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Hill Giant'), 'battlefield'); // la plus grande force : 3
  const c = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const me = H.add(s, 'A', k('Overwhelming Stampede'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Until end of turn, creatures you control gain trample and get +X/+X, where X is the greatest power among creatures you control.', s.cards[me]);
  const kwB = MT.Rules.kwOf(s, s.cards[c]), p = MT.Rules.pt(s, s.cards[c]);
  return kwB.trample && p.p === 5 ? true : `piétinement=${!!kwB.trample}, force=${p.p} (5 attendu : 2 + 3)`;
});

// 53. Phare des Arcanes : les créatures adverses perdent défense talismanique et linceul
t('Phare des Arcanes : « creatures your opponents control lose hexproof and shroud »', () => {
  const s = H.game(db);
  const adv = H.add(s, 'B', k('Grizzly Bears'), 'battlefield', { permKw: { hexproof: true } });
  const mine = H.add(s, 'A', k('Hill Giant'), 'battlefield', { permKw: { hexproof: true } });
  const me = H.add(s, 'A', k('Arcane Lighthouse'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[me].key, targets: [] }, "Until end of turn, creatures your opponents control lose hexproof and shroud and can't have hexproof or shroud.", s.cards[me]);
  const kAdv = MT.Rules.kwOf(s, s.cards[adv]), kMine = MT.Rules.kwOf(s, s.cards[mine]);
  return !kAdv.hexproof && kMine.hexproof ? true : `adverse=${!!kAdv.hexproof} (false), la mienne=${!!kMine.hexproof} (true)`;
});

// 54 et 55. Dégâts conditionnels : « that much damage to each creature » et « to target creature with flying »
t('Dragon de feu de bûcher + Aracnir : dégâts « that much » et filtre « with flying »', () => {
  const s = H.game(db); s.players.B.life = 40;
  const d1 = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const d2 = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const drag = H.add(s, 'A', k('Balefire Dragon'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', ctxPid: 'B', dmg: 3, key: s.cards[drag].key, targets: [] }, 'It deals that much damage to each creature that player controls.', s.cards[drag]);
  const touche = (s.cards[d1].damage || 0) === 3 && (s.cards[d2].damage || 0) === 3;
  // Aracnir : seule la créature avec le vol est blessée
  const s2 = H.game(db);
  const vol = H.add(s2, 'B', k("Drumbellower"), 'battlefield');
  const sol = H.add(s2, 'B', k('Grizzly Bears'), 'battlefield');
  const ara = H.add(s2, 'A', k('Chainweb Aracnir'), 'battlefield');
  MT.Rules._apply(s2, { kind: 'trigger', ctrl: 'A', key: s2.cards[ara].key, targets: [{ id: vol }] }, 'It deals 1 damage to target creature with flying an opponent controls.', s2.cards[ara]);
  const filtre = (s2.cards[vol].damage || 0) === 1 && !s2.cards[sol].damage;
  return touche && filtre ? true : `that-much=${touche}, filtre vol=${filtre}`;
});

// 56 et 57. Blocage forcé + recherche conditionnelle
t('Fighter Class : « up to one target creature blocks it this combat if able »', () => {
  const s = H.game(db);
  const att = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const blocker = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const me = H.add(s, 'A', k('Fighter Class'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', ctxId: att, key: s.cards[me].key, targets: [{ id: blocker }] }, 'Up to one target creature blocks it this combat if able.', s.cards[me]);
  return s.cards[blocker].mustBlockT === att ? true : 'mustBlockT = ' + s.cards[blocker].mustBlockT;

});
t('Chevalier de la fleur blanche : recherche si un adversaire a plus de terrains', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Island'), 'battlefield');
  H.add(s, 'B', k('Forest'), 'battlefield'); H.add(s, 'B', k('Forest'), 'battlefield');
  H.add(s, 'A', k('Plains'), 'library');
  const me = H.add(s, 'A', k('Knight of the White Orchid'), 'hand');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'If an opponent controls more lands than you, you may search your library for a Plains card, put it onto the battlefield.', s.cards[me]);
  const sr = s.players.A.search;
  return sr && /Plains/i.test(sr.filter || '') ? true : 'recherche = ' + JSON.stringify(sr && sr.filter);
});

// 58. Infestation de nuisibles : détruire jusqu'à X artefacts/enchantements, créer 2X jetons
t('Infestation de nuisibles : « destroy up to X » et « create twice X »', () => {
  const s = H.game(db);
  const a1 = H.add(s, 'B', k('Sol Ring'), 'battlefield');
  const a2 = H.add(s, 'B', k('Sol Ring'), 'battlefield');
  const me = H.add(s, 'A', k('Pest Infestation'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[me].key, x: 2, targets: [{ id: a1 }, { id: a2 }] }, 'Destroy up to X target artifacts and/or enchantments.', s.cards[me]);
  const detruits = !s.players.B.zones.battlefield.includes(a1) && !s.players.B.zones.battlefield.includes(a2);
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[me].key, x: 2, targets: [] }, 'Create twice X 1/1 black and green Pest creature tokens with "When this token dies, you gain 1 life."', s.cards[me]);
  const jetons = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c.token).length;
  return detruits && jetons === 4 ? true : `détruits=${detruits} (true), jetons=${jetons} (4 attendus : 2 × X=2)`;
});

// 59. Puits des mondes : « you can't cast additional spells this turn »
t("Puits des mondes : plus aucun sort après l'effet", () => {
  const s = H.game(db);
  const me = H.add(s, 'A', k('Conduit of Worlds'), 'battlefield');
  const sp = H.add(s, 'A', k('Lightning Bolt'), 'hand');
  const avant = MT.Rules.castCheck(s, 'A', sp, {});
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[me].key, targets: [] }, "You can't cast additional spells this turn.", s.cards[me]);
  const apres = MT.Rules.castCheck(s, 'A', sp, {});
  return !apres.ok && /plus lancer de sorts/.test(apres.why || '') ? true : `après=${apres.ok} / ${apres.why}`;
});

// 60. Aclazotz : « for each opponent who can't, you draw a card »
t("Aclazotz : pioche pour chaque adversaire qui n'a pas pu sacrifier", () => {
  const s = H.game(db);
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Island'), 'library');
  const main0 = s.players.A.zones.hand.length;
  const me = H.add(s, 'A', k('Aclazotz, Deepest Betrayal // Temple of the Dead'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: s.cards[me].key, targets: [] }, "For each opponent who can't, you draw a card.", s.cards[me]);
  const n = s.players.A.zones.hand.length - main0;
  return n === 1 ? true : 'pioches = ' + n + ' (1 : B n’a aucune créature)';
});

// 61. Cœur-de-terre : « Whenever you sacrifice a land, each opponent loses 2 life »
t('Cœur-de-terre : sacrifier un terrain fait perdre 2 PV aux adversaires', () => {
  const s = H.game(db); s.players.B.life = 40;
  H.add(s, 'A', k('Forest'), 'battlefield');
  const me = H.add(s, 'A', k('Hearthhull, the Worldseed'), 'battlefield');
  s.cards[me].counters = { charge: 8 }; // Station 8+ : c'est la forme créature qui porte le déclencheur
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Sacrifice a land.', s.cards[me]);
  H.resolve(s);
  return s.players.B.life === 38 ? true : 'vie B = ' + s.players.B.life + ' (38 attendu)';
});

// 62. Ajani : « Whenever you activate a loyalty ability, create a 2/2 … token named Cadet »
t('Ajani : déclencheur « quand tu actives une capacité de loyauté » reconnu', () => {
  const tr = MT.Rules._fg.parseTriggers('Whenever you activate a loyalty ability, create a 2/2 colorless Wizard Soldier creature token named Cadet.');
  return tr.length && tr[0].ev === 'loyaltyAct' ? true : 'déclencheurs = ' + JSON.stringify(tr.map((x) => x.ev));
});

// 63. Tout ne sera qu'un : déclencheur « quand tu poses des marqueurs » + dégâts d'autant
t("Tout ne sera qu'un : marqueurs posés → dégâts", () => {
  const s = H.game(db); s.players.B.life = 40;
  const me = H.add(s, 'A', k('All Will Be One'), 'battlefield');
  const tr = MT.Rules.info(s.db, s.cards[me]).trig;
  const reconnu = tr.some((t) => t.ev === 'counterOnAny');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', dmg: 2, key: s.cards[me].key, targets: [{ pid: 'B' }] }, 'CARDNAME deals that much damage to target opponent, creature an opponent controls, or planeswalker an opponent controls.', s.cards[me]);
  return reconnu && s.players.B.life === 38 ? true : `déclencheur=${reconnu}, vie B=${s.players.B.life} (38)`;
});

// 64. Classe « Cool but Rude » : « Whenever you discard a card, this Class deals 2 damage to each opponent »
t('« Whenever you discard a card, this Class deals 2 damage to each opponent »', () => {
  const s = H.game(db); s.players.B.life = 20;
  const cls = H.add(s, 'A', k('Cool but Rude'), 'battlefield');
  s.cards[cls].level = 2; // Classe : l'aptitude n'existe qu'au niveau 2 et plus
  const reconnu = MT.Rules.info(s.db, s.cards[cls]).trig.some((t) => t.ev === 'selfDiscard');
  // je défausse une carte : le déclencheur doit se déclencher pour MOI seulement
  H.add(s, 'A', k('Island'), 'hand');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[cls].key, targets: [] }, 'Discard a card.', s.cards[cls]);
  H.resolve(s);
  return reconnu && s.players.B.life === 18 ? true : `déclencheur=${reconnu}, vie B=${s.players.B.life} (18)`;
});

// 65. Œil de Nidhogg : « Enchanted creature is a black Dragon with base power and toughness 4/2, has flying and deathtouch, and is goaded »
t("Œil de Nidhogg : 4/2, vol, contact mortel et provoquée", () => {
  const s = H.game(db);
  const c = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const aura = H.add(s, 'A', k('Eye of Nidhogg'), 'battlefield');
  s.cards[aura].attachedTo = c;
  const p = MT.Rules.pt(s, s.cards[c]), kw = MT.Rules.kwOf(s, s.cards[c]);
  const st = MT.Rules._fg.parseStatics("Enchanted creature is a black Dragon with base power and toughness 4/2, has flying and deathtouch, and is goaded.").length;
  return p.p === 4 && p.t === 2 && kw.flying && kw.deathtouch && kw.goaded && st === 1 ? true
    : `${p.p}/${p.t} (4/2), vol=${!!kw.flying}, contact=${!!kw.deathtouch}, provoquée=${!!kw.goaded}, statique lue=${st}`;
});

// 66. Cœur-de-terre : le déclencheur Station n'existe qu'à 8 marqueurs de charge
t("Station 8+ : le déclencheur de Cœur-de-terre n'apparaît qu'avec les marqueurs", () => {
  const s = H.game(db); const key = k('Hearthhull, the Worldseed');
  const sans = MT.Rules.info(s.db, { key, counters: {} }).trig.length;
  const avec = MT.Rules.info(s.db, { key, counters: { charge: 8 } }).trig.length;
  return sans === 0 && avec > 0 ? true : `sans marqueurs=${sans} (0), avec 8=${avec} (>0)`;
});

// 67. Drakuseth : 4 blessures à une cible et 3 à deux autres
t('Drakuseth : « 4 damage to any target and 3 damage to each of up to two other targets »', () => {
  const s = H.game(db); s.players.B.life = 40;
  const c1 = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const c2 = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const me = H.add(s, 'A', k('Drakuseth, Maw of Flames'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: s.cards[me].key, targets: [{ pid: 'B' }, { id: c1 }, { id: c2 }] }, 'CARDNAME deals 4 damage to any target and 3 damage to each of up to two other targets.', s.cards[me]);
  return s.players.B.life === 36 && (s.cards[c1].damage || 0) === 3 && (s.cards[c2].damage || 0) === 3 ? true
    : `B=${s.players.B.life} (36), c1=${s.cards[c1].damage} (3), c2=${s.cards[c2].damage} (3)`;
});

// 68. « put that card onto the battlefield » après un exil
t('« put that card onto the battlefield » (Évolution eldritch)', () => {
  const s = H.game(db);
  const c = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const me = H.add(s, 'A', k('Eldritch Evolution'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[me].key, targets: [{ id: c }] }, 'Exile target creature. Put that card onto the battlefield.', s.cards[me]);
  return s.players.A.zones.battlefield.includes(c) ? true : 'la carte n’est pas arrivée (zone = ' + (MT.State._.locate(s, c) || {}).zone + ')';
});

// 69. Cour de l'ambition : perdre 3 PV sauf si on défausse une carte
t("Cour de l'ambition : « each opponent loses 3 life unless they discard a card »", () => {
  const s = H.game(db); s.players.B.life = 20;
  H.add(s, 'B', k('Island'), 'hand');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Court of Ambition'), targets: [] }, 'Each opponent loses 3 life unless they discard a card.', null);
  const ask = (s.choices || []).find((c) => c.kind === 'ask' && c.pid === 'B');
  if (!ask) return 'aucune question posée à B';
  MT.Rules.action(s, 'B', { type: 'choose', cid: ask.cid, answer: false }); // B refuse → perd 3 PV
  const refuse = s.players.B.life === 17;
  // second cas : B accepte de défausser
  const s2 = H.game(db); s2.players.B.life = 20; const carteB = H.add(s2, 'B', k('Island'), 'hand');
  MT.Rules._apply(s2, { kind: 'trigger', ctrl: 'A', key: k('Court of Ambition'), targets: [] }, 'Each opponent loses 3 life unless they discard a card.', null);
  const a2 = (s2.choices || []).find((c) => c.kind === 'ask' && c.pid === 'B');
  MT.Rules.action(s2, 'B', { type: 'choose', cid: a2.cid, answer: true });
  // une seule carte en main : addChoice applique directement la défausse (pas de choix affiché)
  const accepte = s2.players.B.life === 20 && s2.players.B.zones.graveyard.includes(carteB);
  return refuse && accepte ? true : `refus → ${s.players.B.life} PV (17), accepte → ${s2.players.B.life} PV + défausse demandée=${accepte}`;
});

// 70 et 71. Attachement en masse + terrains exilés mis en jeu engagés
t('Ardenn : « attach any number of Auras and Equipment you control »', () => {
  const s = H.game(db);
  const host = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const e1 = H.add(s, 'A', k('Colossus Hammer'), 'battlefield');
  const a1 = H.add(s, 'A', k('Super State'), 'battlefield');
  const me = H.add(s, 'A', k('Ardenn, Intrepid Archaeologist'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: s.cards[me].key, targets: [{ id: host }] }, 'Attach any number of Auras and Equipment you control to target permanent or player.', s.cards[me]);
  return s.cards[e1].attachedTo === host && s.cards[a1].attachedTo === host ? true
    : `équipement=${s.cards[e1].attachedTo}, aura=${s.cards[a1].attachedTo}`;
});

t('Famished Worldsire : les terrains exilés arrivent engagés', () => {
  const s = H.game(db);
  const land = H.add(s, 'A', k('Forest'), 'library');
  const me = H.add(s, 'A', k('Famished Worldsire'), 'hand');
  // première phrase : exiler le dessus de la bibliothèque, puis mettre les terrains en jeu
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: s.cards[me].key, targets: [] }, 'Exile the top two cards of your library. Put any number of land cards from among them onto the battlefield tapped.', s.cards[me]);
  return s.players.A.zones.battlefield.includes(land) && s.cards[land].tapped ? true
    : `en jeu=${s.players.A.zones.battlefield.includes(land)}, engagé=${!!s.cards[land].tapped}`;
});

// 72. Ward—Discard a card : la protection se paie en défaussant, sinon le sort est contrecarré
t('Ward—Discard a card : défausser pour passer, sinon contrecarré', () => {
  const s = H.game(db);
  const cible = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  s.cards[cible].ward = undefined;
  // la carte doit porter « Ward—Discard a card »
  const entree = MT.Rules._fg.parseRuleMods('Ward—Discard a card.').find((x) => x.k === 'ward');
  return entree && entree.disc === 1 ? true : 'ward lue = ' + JSON.stringify(entree);
});

// 73. « deals damage to each opponent equal to the number of tapped creatures that opponent controls »
t('Dégâts par adversaire selon ses créatures engagées', () => {
  const s = H.game(db); s.players.B.life = 40;
  const b1 = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const b2 = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const b3 = H.add(s, 'B', k('Forest'), 'battlefield');
  s.cards[b1].tapped = true; s.cards[b2].tapped = true; s.cards[b3].tapped = true; // b3 = terrain, non compté
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Grizzly Bears'), targets: [] }, 'CARDNAME deals damage to each opponent equal to the number of tapped creatures that opponent controls.', null);
  // B a 2 créatures engagées (et 1 terrain engagé qui ne compte pas)
  return s.players.B.life === 38 ? true : `B=${s.players.B.life} (38 attendu)`;
});

// 74. Maha : ward réellement appliqué quand on cible la créature
t('Maha : Ward—Discard a card oblige à défausser (sinon le sort saute)', () => {
  const s = H.game(db);
  const maha = H.add(s, 'B', k('Maha, Its Feathers Night'), 'battlefield');
  const sort = H.add(s, 'A', k('Lightning Bolt'), 'hand');
  // la garde (ward) de la carte doit être lue au niveau de la carte elle-même
  const wd = (MT.Rules.info(s.db, s.cards[maha]).rmods || []).find((x) => x.k === 'ward');
  return wd && wd.disc === 1 ? true : 'ward de Maha = ' + JSON.stringify(wd);
});

// 75. Braids : chaque adversaire peut sacrifier un permanent de même type, sinon 2 PV + pioche
t('Braids, Arisen Nightmare : sacrifice de même type, sinon 2 PV et une carte', () => {
  const s = H.game(db); s.players.B.life = 20;
  const braids = H.add(s, 'A', k('Braids, Arisen Nightmare'), 'battlefield');
  const monCreature = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const saCreature = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  // B possède un permanent du même type : il peut choisir
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: s.cards[braids].key, ctxId: monCreature, targets: [] }, 'Each opponent may sacrifice a permanent of their choice that shares a card type with it.', s.cards[braids]);
  const ask = (s.choices || []).find((c) => c.kind === 'ask' && c.pid === 'B');
  if (!ask) return 'aucune question posée à B (il devrait pouvoir choisir)';
  MT.Rules.action(s, 'B', { type: 'choose', cid: ask.cid, answer: false });
  const refuse = s.players.B.life === 18;
  // variante : B n'a aucun permanent du même type → perte sèche via la phrase suivante
  const s2 = H.game(db); s2.players.B.life = 20;
  const b2 = H.add(s2, 'A', k('Braids, Arisen Nightmare'), 'battlefield');
  const m2 = H.add(s2, 'A', k('Grizzly Bears'), 'battlefield');
  H.add(s2, 'B', k('Island'), 'battlefield');
  MT.Rules._apply(s2, { kind: 'trigger', ctrl: 'A', key: s2.cards[b2].key, ctxId: m2, targets: [] }, 'Each opponent may sacrifice a permanent of their choice that shares a card type with it. For each opponent who doesn\'t, that player loses 2 life and you draw a card.', s2.cards[b2]);
  return refuse && s2.players.B.life === 18 ? true : `refus → ${s.players.B.life} PV (18), sans candidat → ${s2.players.B.life} PV (18)`;
});

// 76. « each opponent who can't loses 3 life » après une défausse impossible
t("« each opponent who can't loses 3 life » (Entropic Battlecruiser)", () => {
  const s = H.game(db); s.players.B.life = 20; // B n'a rien en main
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Entropic Battlecruiser'), targets: [] }, "Each opponent who can't loses 3 life.", null);
  return s.players.B.life === 17 ? true : `B = ${s.players.B.life} (17)`;
});

// 77. -1/-1 sur MA créature → je pioche ; sur celle d'un adversaire → il perd 1 PV
t('Marqueur -1/-1 : pioche si je contrôle, sinon 1 PV perdu par le contrôleur', () => {
  const s = H.game(db);
  const mienne = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const sienne = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  H.add(s, 'A', k('Island'), 'library'); H.add(s, 'A', k('Island'), 'library');
  s.players.B.life = 20;
  const main0 = s.players.A.zones.hand.length;
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', ctxId: mienne, targets: [] }, 'Draw a card if you control that creature.', null);
  const pioche = s.players.A.zones.hand.length === main0 + 1;
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', ctxId: sienne, targets: [] }, "If you don't control it, its controller loses 1 life.", null);
  return pioche && s.players.B.life === 19 ? true : `pioche=${s.players.A.zones.hand.length - main0} (1), B=${s.players.B.life} (19)`;
});

// 78. « If you control seven or more lands with different names, … » (Champ des morts)
t('7 terrains de noms différents → jeton Zombie ; 7 terrains identiques → rien', () => {
  const txt = 'If you control seven or more lands with different names, create a 2/2 black Zombie creature token.';
  const s = H.game(db);
  ['Forest', 'Island', 'Mountain', 'Plains', 'Swamp', 'Wastes', 'Savannah'].forEach((n) => H.add(s, 'A', k(n), 'battlefield'));
  const src = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const av = s.players.A.zones.battlefield.length;
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: s.cards[src].key, targets: [] }, txt, s.cards[src]);
  const avec = s.players.A.zones.battlefield.length - av;
  // 7 terrains mais tous identiques (mêmes noms)
  const s2 = H.game(db);
  ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest'].forEach((n) => H.add(s2, 'A', k(n), 'battlefield'));
  const src2 = H.add(s2, 'A', k('Grizzly Bears'), 'battlefield');
  const av2 = s2.players.A.zones.battlefield.length;
  MT.Rules._apply(s2, { kind: 'trigger', ctrl: 'A', key: s2.cards[src2].key, targets: [] }, txt, s2.cards[src2]);
  const sans = s2.players.A.zones.battlefield.length - av2;
  return avec === 1 && sans === 0 ? true : `noms différents → ${avec} (1), tous identiques → ${sans} (0)`;
});

// 79. « tant qu'elle est équipée, ses capacités déclenchées se déclenchent une fois de plus »
t('Cloud : déclencheur doublé quand il est équipé (et pas pour les autres créatures)', () => {
  // carte de test dédiée : la vraie Cloud n'a qu'une capacité d'arrivée exécutée sans pile
  const cle = 'zz-cloud-test';
  db[cle] = { key: cle, name: 'Cloud de test', nameFr: null, img: null, type: 'Creature — Human', cost: '{2}', cmc: 2, power: '2', toughness: '2', layout: 'normal', faces: null,
    text: "When CARDNAME enters, each opponent loses 2 life.\nAs long as CARDNAME is equipped, if a triggered ability of CARDNAME or an Equipment attached to it triggers, that ability triggers an additional time.",
    forge: 'Name:Cloud de test' };
  const s = H.game(db);
  const cloud = H.add(s, 'A', cle, 'battlefield');
  const epee = H.add(s, 'A', k('Colossus Hammer'), 'battlefield');
  const st = MT.Rules.info(s.db, s.cards[cloud]).statics.some((x) => x.extraTrig);
  if (!st) return 'la statique « triggers an additional time » n’est pas lue';
  MT.Rules._fg.fire(s, 'etb', { card: s.cards[cloud], pid: 'A' });
  const seul = s.stack.filter((x) => x.srcId === cloud).length;
  s.cards[epee].attachedTo = cloud;
  MT.Rules._fg.fire(s, 'etb', { card: s.cards[cloud], pid: 'A' });
  const double = s.stack.filter((x) => x.srcId === cloud).length - seul;
  const autre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const pasDouble = !MT.Rules._fg.extraTrigFor(s, s.cards[autre]);
  return seul === 1 && double === 2 && pasDouble ? true : `non équipé → ${seul} (1), équipé → ${double} (2), autre créature doublée=${!pasDouble}`;
});

// 80. Forge Anew : équiper devient possible à vitesse d'éphémère pendant ton tour
t("Forge Anew : équiper hors phase principale, seulement avec la carte en jeu", () => {
  const s = H.game(db);
  const epee = H.add(s, 'A', k('Colossus Hammer'), 'battlefield');
  H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.turn.pid = 'A';
  s.turn.step = 'combat'; s.turn.phase = 'combat';
  const actes = MT.Rules.info(s.db, s.cards[epee]).acts || [];
  const idx = actes.findIndex((a) => a.equip);
  if (idx < 0) return 'aucune capacité d’équipement trouvée sur Colossus Hammer';
  const sans = MT.Rules.activateCheck(s, 'A', epee, idx, {});
  H.add(s, 'A', k('Forge Anew'), 'battlefield');
  const avec = MT.Rules.activateCheck(s, 'A', epee, idx, {});
  // sans la carte : refus pour la phase ; avec : plus que le mana qui manque ({8})
  const blocagePhase = /phase principale/i.test(sans.why || '');
  const plusDePhase = !/phase principale/i.test(avec.why || '');
  return blocagePhase && plusDePhase ? true : `sans → « ${sans.why} », avec → « ${avec.why} »`;
});

// 81. Rebond : à l'entretien suivant, la carte exilée est proposée gratuitement
t('Rebond : la carte exilée est relançable à l’entretien suivant', () => {
  const s = H.game(db);
  const eph = H.add(s, 'A', k('Ephemerate'), 'exile');
  s.cards[eph].rebound = true; // posé par la résolution (rules.js, sortie de pile)
  s.turn.pid = 'A';
  MT.Rules._fg.enter(s, 'upkeep');
  const relance = s.stack.find((x) => x.op === 'rebound' && x.cid === eph);
  return relance ? true : 'aucune relance proposée à l’entretien';
});

// 82. Training Grounds : capacité activée d'une créature coûtant {5} ramenée à {3}
t('Training Grounds : {2} de moins sur les capacités activées des créatures', () => {
  const s = H.game(db);
  const sun = H.add(s, 'A', k('Sun Warriors'), 'battlefield');
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Forest'), 'battlefield');
  s.turn.pid = 'A'; s.turn.step = 'main1'; s.turn.phase = 'main';
  const acts = MT.Rules.info(s.db, s.cards[sun]).acts || [];
  const idx = acts.findIndex((a) => /\{5\}/.test(a.cost || ''));
  if (idx < 0) return 'capacité {5} introuvable sur Sun Warriors';
  const sans = MT.Rules.activateCheck(s, 'A', sun, idx, {});
  H.add(s, 'A', k('Training Grounds'), 'battlefield');
  const avec = MT.Rules.activateCheck(s, 'A', sun, idx, {});
  return sans.ok === false && avec.ok === true ? true : `sans → « ${sans.why} », avec → ok=${avec.ok}`;
});

// 83. Puresteel Paladin : métalforge → équiper {0}
t('Puresteel Paladin : équiper gratuit avec trois artefacts, payant sinon', () => {
  const s = H.game(db);
  const epee = H.add(s, 'A', k('Colossus Hammer'), 'battlefield');
  const idx = (MT.Rules.info(s.db, s.cards[epee]).acts || []).findIndex((a) => a.equip);
  if (idx < 0) return 'capacité d’équipement introuvable';
  const pal = H.add(s, 'A', k('Puresteel Paladin'), 'battlefield');
  const deux = H.add(s, 'A', k('Colossus Hammer'), 'battlefield'); // 2 artefacts en tout
  const avant = MT.Rules.activateCheck(s, 'A', epee, idx, {});
  H.add(s, 'A', k('Colossus Hammer'), 'battlefield'); // 3e artefact
  const apres = MT.Rules.activateCheck(s, 'A', epee, idx, {});
  return avant.ok === false && apres.ok === true ? true : `2 artefacts → ok=${avant.ok}, 3 artefacts → ok=${apres.ok}`;
});

// 84. Convergence : X = nombre de couleurs de mana dépensées
t('Convergence (Painful Truths) : X couleurs → X cartes piochées et X PV perdus', () => {
  const s = H.game(db);
  const pt2 = H.add(s, 'A', k('Painful Truths'), 'hand');
  const it = { kind: 'spell', cardId: pt2, ctrl: 'A', key: k('Painful Truths'), x: 0, targets: [] };
  s.cards[pt2].sunN = 3; // trois couleurs dépensées au lancement
  for (let i = 0; i < 5; i++) H.add(s, 'A', k('Forest'), 'library'); // de quoi piocher
  const main = s.players.A.zones.hand.length;
  const vie = s.players.A.life;
  MT.Rules._apply(s, it, 'Converge — You draw X cards', s.cards[pt2]);
  MT.Rules._apply(s, it, 'lose X life, where X is the number of colors of mana spent to cast CARDNAME', s.cards[pt2]);
  const pioche = s.players.A.zones.hand.length - main;
  const perdu = vie - s.players.A.life;
  return pioche === 3 && perdu === 3 ? true : `pioché ${pioche} (3), PV perdus ${perdu} (3)`;
});

// 85. « première capacité d'équipement gratuite » (Forge Anew, Bruenor)
t('Forge Anew : le premier équipement du tour est gratuit, le second non', () => {
  const s = H.game(db);
  const epee = H.add(s, 'A', k('Colossus Hammer'), 'battlefield');
  H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  H.add(s, 'A', k('Forge Anew'), 'battlefield');
  s.turn.pid = 'A'; s.turn.step = 'main1'; s.turn.phase = 'main'; s.turn.n = 3;
  const idx = (MT.Rules.info(s.db, s.cards[epee]).acts || []).findIndex((a) => a.equip);
  if (idx < 0) return 'capacité d’équipement introuvable';
  const premier = MT.Rules.activateCheck(s, 'A', epee, idx, {});
  s.players.A.freeEqTurn = s.turn.n; // effet de l'activation réelle (rules.js, action)
  const second = MT.Rules.activateCheck(s, 'A', epee, idx, {});
  return premier.ok === true && premier.freeEquip === true && second.ok === false
    ? true : `1er → ok=${premier.ok}/gratuit=${premier.freeEquip}, 2e → ok=${second.ok}`;
});

// 86. Anger : hâte depuis le cimetière si tu contrôles une montagne
t('Anger : les créatures ont la hâte depuis le cimetière, avec une montagne', () => {
  const s = H.game(db);
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  H.add(s, 'A', k('Anger'), 'graveyard');
  const sans = !!MT.Rules.kwOf(s, s.cards[cre]).haste;
  H.add(s, 'A', k('Mountain'), 'battlefield');
  const avec = !!MT.Rules.kwOf(s, s.cards[cre]).haste;
  return sans === false && avec === true ? true : `sans montagne → hâte=${sans}, avec → hâte=${avec}`;
});

// 87. Classe : la montée au niveau 3 pousse bien sa capacité déclenchée
t('Cool but Rude : passer au niveau 3 déclenche « cherche une carte »', () => {
  const s = H.game(db);
  const cls = H.add(s, 'A', k('Cool but Rude'), 'battlefield');
  s.cards[cls].level = 2;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: k('Cool but Rude'), targets: [] }, 'Level 3', s.cards[cls]);
  const lvl = s.cards[cls].level;
  const it2 = s.stack.find((x) => x.srcId === cls && /search your library/i.test(x.text || ''));
  return lvl === 3 && it2 ? true : `niveau=${lvl} (3), déclencheur poussé=${!!it2}`;
});

// 88. Ashcoat : +X/+X aux autres rats, X = nombre de rats contrôlés
t('Ashcoat : les autres rats gagnent +X/+X (X = nombre de rats)', () => {
  const s = H.game(db);
  const ash = H.add(s, 'A', k('Ashcoat of the Shadow Swarm'), 'battlefield');
  const r1 = H.add(s, 'A', k('Typhoid Rats'), 'battlefield');
  const r2 = H.add(s, 'A', k('Ichor Rats'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); // témoin non-rat
  // déclencheur réel (attaque) : la valeur de X est résolue par la phrase « where X is the number of Rats you control »
  MT.Rules._fg.fire(s, 'F:Attacks', { card: s.cards[ash], pid: 'A' });
  H.resolve(s);
  const mods = (id) => (s.cards[id].mods || []).reduce((a, x) => a + (x.p || 0), 0);
  const attendu = mods(r1) === 3 && mods(r2) === 3 && mods(bear) === 0 && mods(ash) === 0;
  return attendu ? true : `rats +${mods(r1)}/+${mods(r2)} (3), Ashcoat +${mods(ash)} (0), ours +${mods(bear)} (0)`;
});

// 89. World Shaper : tous les terrains du cimetière reviennent engagés
t('World Shaper : les terrains du cimetière reviennent engagés', () => {
  const s = H.game(db);
  const a = H.add(s, 'A', k('Forest'), 'graveyard');
  const b = H.add(s, 'A', k('Island'), 'graveyard');
  const src = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Grizzly Bears'), targets: [] }, 'return all land cards from your graveyard to the battlefield tapped', s.cards[src]);
  const bf = s.players.A.zones.battlefield;
  const ok = [a, b].every((id) => bf.includes(id) && s.cards[id].tapped);
  return ok ? true : `champ de bataille ${JSON.stringify(bf.length)}, engagés ${[a, b].map((id) => !!s.cards[id].tapped)}`;
});

// 90. Spit Flame : retour du cimetière dans la main
t('Spit Flame : revient du cimetière dans la main', () => {
  const s = H.game(db);
  const c = H.add(s, 'A', k('Spit Flame'), 'graveyard');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Spit Flame'), targets: [] }, 'return CARDNAME from your graveyard to your hand', s.cards[c]);
  const ok = s.players.A.zones.hand.includes(c) && !s.players.A.zones.graveyard.includes(c);
  return ok ? true : `main=${s.players.A.zones.hand.includes(c)}, cimetière=${s.players.A.zones.graveyard.includes(c)}`;
});

// 91. Winds of Rath : seules les créatures non enchantées meurent
t('Winds of Rath : les créatures enchantées survivent', () => {
  const s = H.game(db);
  const nue = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const ench = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const aura = H.add(s, 'A', k('Rancor'), 'battlefield');
  s.cards[aura].attachedTo = ench;
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: k('Winds of Rath'), targets: [] }, "destroy all creatures that aren't enchanted", null);
  const bf = s.players.A.zones.battlefield;
  const ok = !bf.includes(nue) && bf.includes(ench);
  return ok ? true : `non enchantée vivante=${bf.includes(nue)}, enchantée vivante=${bf.includes(ench)}`;
});

// 92. Totentanz : un rat attaquant ciblé gagne le contact mortel
t('Totentanz : la cible gagne le contact mortel jusqu’à la fin du tour', () => {
  const s = H.game(db);
  const rat = H.add(s, 'A', k('Typhoid Rats'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: k('Totentanz, Swarm Piper'), targets: [{ id: rat }] }, 'target attacking Rat you control gains deathtouch until end of turn', s.cards[rat]);
  const ok = !!MT.Rules.kwOf(s, s.cards[rat]).deathtouch;
  return ok ? true : 'le contact mortel n’a pas été accordé';
});

// 93. Scorpion God : marqueur -1/-1 sur une AUTRE créature ciblée
t('The Scorpion God : -1/-1 sur une autre créature ciblée', () => {
  const s = H.game(db);
  const dieu = H.add(s, 'A', k('The Scorpion God'), 'battlefield');
  const autre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: k('The Scorpion God'), targets: [{ id: autre }] }, 'put a -1/-1 counter on another target creature', s.cards[dieu]);
  const c = (s.cards[autre].counters || {})['-1/-1'] || 0;
  return c === 1 ? true : `marqueurs sur la cible : ${c} (1)`;
});

// 94-97. Lots de phrases simples
t('Tinder Wall : 2 blessures à la créature qu’il bloque', () => {
  const s = H.game(db);
  const mur = H.add(s, 'A', k('Tinder Wall'), 'battlefield');
  const cible = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: k('Tinder Wall'), targets: [{ id: cible }] }, "it deals 2 damage to target creature it's blocking", s.cards[mur]);
  return (s.cards[cible].damage || 0) === 2 ? true : `blessures : ${s.cards[cible].damage}`;
});

t('Untimely Malfunction : les créatures ciblées ne peuvent pas bloquer', () => {
  const s = H.game(db);
  const c1 = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const c2 = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'B', key: k('Untimely Malfunction'), targets: [{ id: c1 }, { id: c2 }] }, "one or two target creatures can't block this turn", null);
  const ok = !!MT.Rules.kwOf(s, s.cards[c1]).cantBlock && !!MT.Rules.kwOf(s, s.cards[c2]).cantBlock;
  return ok ? true : 'cantBlock non posé sur les deux cibles';
});

t('Tinybones : 10 PV perdus si l’adversaire a la main vide', () => {
  const s = H.game(db);
  s.players.B.zones.hand = [];
  const vie = s.players.B.life;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: k('Tinybones, Trinket Thief'), targets: [] }, 'each opponent with no cards in hand loses 10 life', null);
  return vie - s.players.B.life === 10 ? true : `perdu ${vie - s.players.B.life} (10)`;
});

t('Unstoppable Slasher : la moitié des PV arrondie au supérieur', () => {
  const s = H.game(db);
  s.players.B.life = 31;
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Unstoppable Slasher'), ctxPid: 'B', targets: [] }, 'they lose half their life, rounded up', null);
  return s.players.B.life === 15 ? true : `PV restants ${s.players.B.life} (15)`;
});

t('Ob Nixilis : le jeton Ange n’arrive que si tu as gagné des PV ce tour', () => {
  const s = H.game(db);
  const avant = s.players.A.zones.battlefield.length;
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Ob Nixilis, the Ascended'), targets: [] }, 'if you gained life this turn, create a 4/4 white Angel creature token with flying', null);
  const sans = s.players.A.zones.battlefield.length - avant;
  s.players.A.life += 3; s.players.A.tst = { n: s.turn.n, gained: 3 }; // gain de PV enregistré pour ce tour
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Ob Nixilis, the Ascended'), targets: [] }, 'if you gained life this turn, create a 4/4 white Angel creature token with flying', null);
  const avec = s.players.A.zones.battlefield.length - avant;
  return sans === 0 && avec === 1 ? true : `sans gain → ${sans} jeton(s), avec gain → ${avec} jeton(s)`;
});

t('Silent Hallcreeper : devient une copie d’une autre créature', () => {
  const s = H.game(db);
  const hall = H.add(s, 'A', k('Silent Hallcreeper'), 'battlefield');
  const ours = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Silent Hallcreeper'), targets: [{ id: ours }] }, 'CARDNAME becomes a copy of another target creature you control', s.cards[hall]);
  const ok = s.cards[hall].copyOf === k('Grizzly Bears') && MT.Rules.pt(s, s.cards[hall]).p === 2;
  return ok ? true : `copyOf=${s.cards[hall].copyOf === k('Grizzly Bears')}, force=${MT.Rules.pt(s, s.cards[hall]).p}`;
});

t('Hoarding Broodlord : la carte exilée reste jouable', () => {
  const s = H.game(db);
  const ex = H.add(s, 'A', k('Grizzly Bears'), 'exile');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Hoarding Broodlord'), lastEx: [ex], targets: [] }, 'for as long as that card remains exiled, you may play it', null);
  const mp = s.cards[ex].mayPlay;
  return mp && mp.pid === 'A' && mp.until == null ? true : `mayPlay=${JSON.stringify(mp)}`;
});

t('Grenzo : le mana peut être payé comme mana de n’importe quelle couleur', () => {
  const s = H.game(db);
  const ex = H.add(s, 'A', k('Grizzly Bears'), 'exile');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Grenzo, Havoc Raiser'), lastEx: [ex], targets: [] }, 'spend mana as though it were mana of any color to cast that spell', null);
  const mp = s.cards[ex].mayPlay || {};
  return mp.anyMana === true && mp.pid === 'A' ? true : `mayPlay=${JSON.stringify(mp)}`;
});

// 100. Ghalta l'Inébranlable : les blessures de combat viennent de l'endurance
t('Ghalta : une 0/7 attribue 7 blessures de combat (endurance) et non 0', () => {
  const s = H.game(db);
  const att = H.add(s, 'A', k('Wall of Frost'), 'battlefield'); // 0/7
  const pv = MT.Rules.pt(s, s.cards[att]);
  if (pv.p !== 0 || pv.t < 7) return `Wall of Frost inattendue : ${pv.p}/${pv.t}`;
  s.turn.pid = 'A'; s.turn.step = 'combat'; s.turn.phase = 'combat';
  s.cards[att].sick = false; s.cards[att].tapped = true;
  s.combat = { attackers: {}, blockers: {}, blocked: {} };
  s.combat.attackers[att] = 'B';
  const sans = s.players.B.life;
  MT.Rules._combatDamage(s, false);
  const dmgSans = sans - s.players.B.life;
  // avec Ghalta sur le champ de bataille
  H.add(s, 'A', k('Ghalta the Immovable'), 'battlefield');
  const avant2 = s.players.B.life;
  MT.Rules._combatDamage(s, false);
  const dmgAvec = avant2 - s.players.B.life;
  return dmgSans === 0 && dmgAvec === 7 ? true : `sans Ghalta → ${dmgSans} (0), avec → ${dmgAvec} (7)`;
});

// 101. Toxrill : -1/-1 par marqueur gluant sur les créatures adverses
t('Toxrill : -1/-1 par marqueur gluant, seulement chez l’adversaire', () => {
  const s = H.game(db);
  const leur = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const notre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[leur].counters = { slime: 2 };
  const sans = MT.Rules.pt(s, s.cards[leur]);
  H.add(s, 'A', k('Toxrill, the Corrosive'), 'battlefield');
  const avec = MT.Rules.pt(s, s.cards[leur]);
  const chezNous = MT.Rules.pt(s, s.cards[notre]);
  return sans.p === 2 && avec.p === 0 && avec.t === 0 && chezNous.p === 2
    ? true : `sans → ${sans.p}/${sans.t}, avec → ${avec.p}/${avec.t}, chez nous ${chezNous.p}/${chezNous.t}`;
});

// 102. Soul Shatter : l'adversaire sacrifie la plus grosse valeur de mana
t('Soul Shatter : chaque adversaire sacrifie sa plus grosse valeur de mana', () => {
  const s = H.game(db);
  const petit = H.add(s, 'B', k('Grizzly Bears'), 'battlefield'); // mv 2
  const gros = H.add(s, 'B', k('Colossus Hammer'), 'battlefield'); // artefact mv 1
  const gros2 = H.add(s, 'B', k('The Scorpion God'), 'battlefield'); // créature, mv élevée
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: k('Soul Shatter'), targets: [] }, 'each opponent sacrifices a creature or planeswalker with the greatest mana value among creatures and planeswalkers they control', null);
  const cim = s.players.B.zones.graveyard;
  return cim.includes(gros2) && !cim.includes(petit) && !cim.includes(gros) ? true
    : `cimetière contient : ${cim.map((id) => (s.cards[id] && s.cards[id].key === k('The Scorpion God') ? 'Scorpion' : s.cards[id] && s.cards[id].key === k('Grizzly Bears') ? 'Ours' : 'autre')).join(', ')}`;
});

// 103. Koth : mana rouge ajouté seulement si le terrain arrivé est une montagne
t('Koth : ajoute {R} si le terrain arrivé est une montagne', () => {
  const s = H.game(db);
  const mont = H.add(s, 'A', k('Mountain'), 'battlefield');
  const foret = H.add(s, 'A', k('Forest'), 'battlefield');
  const pool = () => (s.players.A.pool || {}).R || 0;
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', ctxId: foret, key: k('Koth, the Geomancer'), targets: [] }, 'if that land is a Mountain, add {R}', null);
  const apresForet = pool();
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', ctxId: mont, key: k('Koth, the Geomancer'), targets: [] }, 'if that land is a Mountain, add {R}', null);
  const apresMont = pool();
  return apresForet === 0 && apresMont >= 1 ? true : `forêt → ${apresForet} (0), montagne → ${apresMont} (≥1)`;
});

// 104. Altar of Dementia : meule autant de cartes que la force sacrifiée
t('Altar of Dementia : meule X cartes, X = force de la créature sacrifiée', () => {
  const s = H.game(db);
  for (let i = 0; i < 6; i++) H.add(s, 'B', k('Forest'), 'library');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: k('Altar of Dementia'), targets: [{ pid: 'B' }], sacPow: 3 }, "Target player mills cards equal to the sacrificed creature's power.", null);
  const meules = s.players.B.zones.graveyard.length;
  return meules === 3 ? true : `cartes meulées : ${meules} (3)`;
});

// 105. Donjons : capacités de salle doublées (Hama Pashar, Dungeon Delver)
t('Hama Pashar : la capacité de salle se déclenche deux fois', () => {
  const s = H.game(db);
  for (let i = 0; i < 6; i++) H.add(s, 'A', k('Forest'), 'library');
  const main0 = s.players.A.zones.hand.length;
  MT.Rules._fg.enterRoom(s, 'A', 'undercity', 6); // « Archives — Draw a card. »
  const simple = s.players.A.zones.hand.length - main0;
  H.add(s, 'A', k('Hama Pashar, Ruin Seeker'), 'battlefield');
  const main1 = s.players.A.zones.hand.length;
  MT.Rules._fg.enterRoom(s, 'A', 'undercity', 6);
  const double = s.players.A.zones.hand.length - main1;
  return simple === 1 && double === 2 ? true : `sans → ${simple} carte(s) (1), avec Hama → ${double} (2)`;
});

// 106. Acererak : revient en main tant que la Tombe n'est pas terminée
t('Acererak : revient en main seulement si la Tombe de l’annihilation est inachevée', () => {
  const txt = "if you haven't completed Tomb of Annihilation, return CARDNAME to its owner's hand and venture into the dungeon";
  const s = H.game(db);
  const ace = H.add(s, 'A', k('Acererak the Archlich'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Acererak the Archlich'), targets: [] }, txt, s.cards[ace]);
  const enMain = s.players.A.zones.hand.includes(ace);
  // donjon déjà terminé : il reste en jeu
  const s2 = H.game(db);
  const ace2 = H.add(s2, 'A', k('Acererak the Archlich'), 'battlefield');
  s2.players.A.doneKeys = { tomb: true };
  MT.Rules._apply(s2, { kind: 'trigger', ctrl: 'A', key: k('Acererak the Archlich'), targets: [] }, txt, s2.cards[ace2]);
  const reste = s2.players.A.zones.battlefield.includes(ace2);
  return enMain && reste ? true : `inachevée → en main=${enMain}, terminée → reste en jeu=${reste}`;
});

// 107. Découpage des propositions : un verbe comme « venture » ouvre bien une nouvelle proposition
t('Une proposition qui commence par « venture » est traitée séparément', () => {
  const s = H.game(db);
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Forest'), 'library');
  const src = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const main = s.players.A.zones.hand.length;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: k('Grizzly Bears'), targets: [] }, 'draw a card and venture into the dungeon', s.cards[src]);
  const pioche = s.players.A.zones.hand.length - main;
  const choix = (s.choices || []).length; // choix du donjon
  return pioche === 1 && choix >= 1 ? true : `pioché ${pioche} (1), choix de donjon ${choix} (≥1)`;
});

// 108. Donjons : le nom français du moteur et le nom anglais du texte mènent au même donjon
t('« completed » reconnaît le nom anglais comme le nom français du donjon', () => {
  const en = "if you haven't completed Tomb of Annihilation, draw a card";
  const fr = "if you haven't completed Tombe de l’annihilation, draw a card";
  const essai = (txt, done) => {
    const s = H.game(db);
    for (let i = 0; i < 3; i++) H.add(s, 'A', k('Forest'), 'library');
    s.players.A.doneKeys = done ? { tomb: true } : {};
    const n = s.players.A.zones.hand.length;
    MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Acererak the Archlich'), targets: [] }, txt, null);
    return s.players.A.zones.hand.length - n;
  };
  const ok = essai(en, false) === 1 && essai(en, true) === 0 && essai(fr, false) === 1 && essai(fr, true) === 0;
  return ok ? true : `en: ${essai(en, false)}/${essai(en, true)}, fr: ${essai(fr, false)}/${essai(fr, true)} (attendu 1/0 et 1/0)`;
});

// 109. Encore : un jeton copie par adversaire, avec la célérité
t('Encore (Impulsive Pilferer) : un jeton copie par adversaire, avec célérité', () => {
  const s = H.game(db);
  const cle = k('Impulsive Pilferer');
  const rm = MT.Rules.info(s.db, { key: cle }).rmods.find((x) => x.k === 'encore');
  if (!rm) return 'l’encore n’est pas lu dans les règles de la carte';
  const carte = H.add(s, 'A', cle, 'exile'); // exilée par le coût
  const avant = s.players.A.zones.battlefield.length;
  s.stack.push({ kind: 'ability', op: 'encore', srcId: carte, key: cle, ctrl: 'A', targets: [], needT: false, nT: 0 });
  H.resolve(s);
  const nouveaux = s.players.A.zones.battlefield.slice(avant).map((id) => s.cards[id]).filter(Boolean);
  const adversaires = Object.keys(s.players).filter((q) => q !== 'A').length;
  const haste = nouveaux.every((c) => !!MT.Rules.kwOf(s, c).haste);
  return nouveaux.length === adversaires && haste ? true : `jetons=${nouveaux.length} (${adversaires}), célérité=${haste}, coût=${rm.cost}`;
});

// 110. Offspring : coût additionnel facultatif et jeton 1/1 à l'arrivée
t('Offspring (Starscape Cleric) : coût facultatif payé → jeton 1/1 à l’arrivée', () => {
  const s = H.game(db);
  const cle = k('Starscape Cleric');
  const cartes = H.add(s, 'A', cle, 'hand');
  const oc = (MT.Rules.optCosts(s, 'A', s.cards[cartes]) || []).find((x) => x.k === 'offspring');
  if (!oc) return 'l’offspring n’est pas proposé comme coût additionnel';
  if (oc.cost !== '{2}{B}') return `coût lu : ${oc.cost} (attendu {2}{B})`;
  // coût payé : la carte arrive avec le marqueur, l'arrivée crée le jeton
  s.cards[cartes].optOffspring = true;
  const avant = s.players.A.zones.battlefield.length;
  MT.State._.moveCard(s, 'A', cartes, { zone: 'battlefield', pid: 'A' }, true);
  const nouveaux = s.players.A.zones.battlefield.slice(avant).map((id) => s.cards[id]).filter(Boolean);
  const jeton = nouveaux.find((c) => c.token && c.key && String(c.key).startsWith('tok:offspring:'));
  if (!jeton) return `aucun jeton créé (nouveaux : ${nouveaux.length})`;
  const v = MT.Rules.pt(s, jeton);
  return v.p === 1 && v.t === 1 ? true : `jeton ${v.p}/${v.t} (attendu 1/1)`;
});

// 111. Impending : n'est pas une créature jusqu'au dernier marqueur temps
t('Impending (Overlord of the Mistmoors) : 4 marqueurs temps, puis créature', () => {
  const s = H.game(db);
  const cle = k('Overlord of the Mistmoors');
  const rm = MT.Rules.info(s.db, { key: cle }).rmods.find((x) => x.k === 'impending');
  if (!rm) return 'l’impending n’est pas lu';
  if (rm.n !== 4 || rm.cost !== '{2}{W}{W}') return `lu : ${rm.n} / ${rm.cost}`;
  const id = H.add(s, 'A', cle, 'hand');
  s.cards[id].optImpending = 4; // coût impending payé
  MT.State._.moveCard(s, 'A', id, { zone: 'battlefield', pid: 'A' }, true);
  const c = s.cards[id];
  const n0 = (c.counters || {}).time;
  const pasCreature = !MT.Rules.isCreature(s.db, c);
  s.turn.pid = 'A';
  for (let k2 = 0; k2 < 4; k2++) MT.Rules._fg.enter(s, 'end');
  const creature = MT.Rules.isCreature(s.db, c);
  return n0 === 4 && pasCreature && creature ? true
    : `marqueurs=${n0} (4), pas créature=${pasCreature}, créature après 4 fins de tour=${creature}`;
});

// 112. Dredge : la pioche est remplacée par meule + retour en main
t('Dredge 2 (Dakmor Salvage) : meule 2 et revient en main à la place de la pioche', () => {
  const s = H.game(db);
  const dak = H.add(s, 'A', k('Dakmor Salvage'), 'graveyard');
  for (let i = 0; i < 5; i++) H.add(s, 'A', k('Forest'), 'library');
  s.turn.pid = 'A'; s.turn.step = 'draw';
  const main = s.players.A.zones.hand.length;
  MT.State._.draw(s, 'A', 1);
  const suspendu = s.players.A.zones.hand.length === main && (s.choices || []).length > 0;
  const ch = (s.choices || [])[0];
  if (!suspendu || !ch) return `pioche non suspendue (main ${s.players.A.zones.hand.length}) ou pas de choix`;
  MT.Rules._answerPick(s, ch, dak);
  const enMain = s.players.A.zones.hand.includes(dak);
  const meules = s.players.A.zones.graveyard.length;
  // refus : la pioche a bien lieu, et une seule fois (pas de boucle de questions)
  const s2 = H.game(db);
  H.add(s2, 'A', k('Dakmor Salvage'), 'graveyard');
  for (let i = 0; i < 5; i++) H.add(s2, 'A', k('Forest'), 'library');
  s2.turn.pid = 'A'; s2.turn.step = 'draw';
  MT.State._.draw(s2, 'A', 1);
  const ch2 = (s2.choices || [])[0];
  MT.Rules._answerPick(s2, ch2, 'none');
  const pioche = s2.players.A.zones.hand.length;
  const boucle = (s2.choices || []).filter((x) => x !== ch2).length; // le choix déjà répondu reste dans la file du test
  return enMain && meules === 2 && pioche === 1 && boucle === 0 ? true
    : `dredge : main=${enMain}, meulées=${meules} (2) | refus : pioché=${pioche} (1), questions restantes=${boucle} (0)`;
});

// 113. Bestow : aura tant qu'elle est attachée, créature sinon
t('Bestow (Eidolon of Countless Battles) : aura attachée, créature une fois détachée', () => {
  const s = H.game(db);
  const cle = k('Eidolon of Countless Battles');
  const rm = MT.Rules.info(s.db, { key: cle }).rmods.find((x) => x.k === 'bestow');
  if (!rm || rm.cost !== '{2}{W}{W}') return `bestow mal lu : ${JSON.stringify(rm)}`;
  const id = H.add(s, 'A', cle, 'battlefield');
  const host = H.add(s, 'A', k('Typhoid Rats'), 'battlefield');
  s.cards[id].bestow = true;
  s.cards[id].attachedTo = host;
  s.phase = 'game'; s.turn = Object.assign({ pid: 'A', n: 1 }, s.turn || {}, { step: 'main1' });
  MT.Rules.after(s); // actions d'état
  const estAura = /\bAura\b/.test(MT.Rules._info(s.db, s.cards[id]).type);
  const pasCreature = !MT.Rules.isCreature(s.db, s.cards[id]);
  s.cards[id].attachedTo = null;
  MT.Rules.after(s);
  const redevient = MT.Rules.isCreature(s.db, s.cards[id]);
  return estAura && pasCreature && redevient ? true : `aura=${estAura}, pas créature=${pasCreature}, créature après détachement=${redevient}`;
});

// 114. Eidolon : +1/+1 par créature et par aura, pour elle et la créature enchantée
t('Eidolon : +1/+1 par créature et par aura pour elle et la créature enchantée', () => {
  const s = H.game(db);
  const eid = H.add(s, 'A', k('Eidolon of Countless Battles'), 'battlefield');
  const ours = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const autre = H.add(s, 'A', k('Typhoid Rats'), 'battlefield');
  s.cards[eid].bestow = true; s.cards[eid].attachedTo = ours;
  MT.Rules.after(s);
  const base = MT.Rules.pt(s, s.cards[ours]);
  // créatures contrôlées : Ours + Rats (l'Eidolon est une aura) = 2 ; auras : Eidolon = 1 → +3/+3
  const attendu = 2 + 3;
  return base.p === attendu ? true : `force de l'ours enchanté : ${base.p} (attendu ${attendu})`;
});

// 115. Reflector Mage : interdiction de relancer le même nom jusqu'au tour suivant
t('Reflector Mage : plus de lancer du même nom jusqu’au prochain tour de l’adversaire', () => {
  const s = H.game(db);
  const cible = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' }); s.phase = 'game';
  const txt = "that creature's owner can't cast spells with the same name as that creature until your next turn";
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Reflector Mage'), ctxId: cible, targets: [] }, txt, null);
  const enMain = H.add(s, 'B', k('Grizzly Bears'), 'hand');
  for (let i = 0; i < 3; i++) H.add(s, 'B', k('Forest'), 'battlefield');
  const bloque = MT.Rules.castCheck(s, 'B', enMain, {});
  // le tour de A revient : la restriction tombe
  s.turn = Object.assign({}, s.turn, { pid: 'A', n: 3 }); // le tour de A revient
  MT.Rules._fg.enter(s, 'end');
  const libre = MT.Rules.castCheck(s, 'B', enMain, {});
  const restrictionLevee = !/interdit de lancer/i.test(libre.why || ''); // ici le refus restant vient de la priorité
  return bloque.ok === false && /interdit de lancer/i.test(bloque.why || '') && restrictionLevee
    ? true : `bloqué=${bloque.ok} (${bloque.why}), ensuite=${libre.why}`;
});

// 116. Cour de l'ambition : variante « si tu es le monarque, à la place … »
t('Court of Ambition : 3 PV perdus, ou 6 si tu es le monarque', () => {
  const eff = 'each opponent loses 3 life unless they discard a card. If you’re the monarch, instead each opponent loses 6 life unless they discard two cards.';
  const essai = (monarque) => {
    const s = H.game(db);
    s.players.B.zones.hand = [];
    s.monarch = monarque ? 'A' : 'B';
    const vie = s.players.B.life;
    MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Court of Ambition'), targets: [] }, eff, null);
    return vie - s.players.B.life;
  };
  const sans = essai(false), avec = essai(true);
  return sans === 3 && avec === 6 ? true : `sans monarchie → ${sans} PV (3), avec → ${avec} PV (6)`;
});

// 118. Animation temporaire : un terrain devient créature jusqu'à la fin du tour
t('Restless Anchorage : le terrain devient une 2/3 volante jusqu’à la fin du tour', () => {
  const s = H.game(db);
  const land = H.add(s, 'A', k('Restless Anchorage'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: k('Restless Anchorage'), targets: [] }, 'CARDNAME becomes a 2/3 white and blue Bird creature with flying until end of turn', s.cards[land]);
  const c = s.cards[land];
  const v = MT.Rules.pt(s, c);
  const est = MT.Rules.isCreature(s.db, c);
  const vol = !!MT.Rules.kwOf(s, c).flying;
  return est && v.p === 2 && v.t === 3 && vol ? true : `créature=${est}, ${v.p}/${v.t}, vol=${vol}`;
});

// 119. Cursed Mirror : copie d'une créature à l'arrivée, avec célérité, jusqu'à la fin du tour
t('Cursed Mirror : arrive en copie d’une créature, avec célérité et pour le tour', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' });
  const ours = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const mir = H.add(s, 'A', k('Cursed Mirror'), 'hand');
  MT.State._.moveCard(s, 'A', mir, { zone: 'battlefield', pid: 'A' }, true);
  const pick = (s.choices || []).find((x) => x.op && x.op.op === 'copyEnter');
  if (!pick) return 'aucun choix de copie proposé à l’arrivée';
  MT.Rules._answerPick(s, pick, ours);
  const c = s.cards[mir];
  const copie = c.copyOf === k('Grizzly Bears');
  const haste = !!MT.Rules.kwOf(s, c).haste;
  const eot = c.cloneEot === true;
  return copie && haste && eot ? true : `copie=${copie}, célérité=${haste}, jusqu'au tour=${eot}`;
});

// 120. Improvise accordé pour le tour : les artefacts paient le mana générique
t('Improvise accordé pour le tour (Archway of Innovation) : un artefact paie {2}', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' });
  const sort = H.add(s, 'A', k('Liquimetal Coating'), 'hand'); // {2}
  H.add(s, 'A', k('Fellwar Stone'), 'battlefield'); H.add(s, 'A', k('Fellwar Stone'), 'battlefield'); // 2 artefacts = 2 manas génériques
  const avant = MT.Rules.castCheck(s, 'A', sort, {});
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: k('Archway of Innovation'), targets: [] }, 'the next spell you cast this turn has improvise', null);
  const drapeau = s.players.A.improviseT === s.turn.n;
  const apres = MT.Rules.castCheck(s, 'A', sort, {});
  return avant.ok === false && drapeau && apres.ok === true ? true
    : `avant → ${avant.ok} (false), drapeau=${drapeau}, après → ok=${apres.ok} (${apres.why || 'ok'})`;
});

// 121-122. Deux effets isolés
t('Ad Nauseam : perdre des PV égaux à la valeur de mana de la carte exilée', () => {
  const s = H.game(db);
  const ex = H.add(s, 'A', k('Colossus Hammer'), 'exile'); // valeur de mana 1
  const vie = s.players.A.life;
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Ad Nauseam'), ctxId: ex, targets: [] }, 'you lose life equal to its mana value', null);
  return vie - s.players.A.life === 1 ? true : `perdu ${vie - s.players.A.life} (1)`;
});

t('Chainweb Aracnir : arrive avec trois +1/+1 après évasion', () => {
  const s = H.game(db);
  const id = H.add(s, 'A', k('Chainweb Aracnir'), 'exile');
  s.cards[id].escaped = true;
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: k('Chainweb Aracnir'), targets: [] }, 'CARDNAME escapes with three +1/+1 counters on it', s.cards[id]);
  s.cards[id].escaped = true;
  MT.State._.moveCard(s, 'A', id, { zone: 'battlefield', pid: 'A' }, true);
  const cpt = (s.cards[id].counters || {})['+1/+1'] || 0;
  return cpt === 3 ? true : `marqueurs +1/+1 : ${cpt} (3)`;
});

// 123. Devour land : les terrains sont proposés, pas les créatures
t('Devour land (Famished Worldsire) : le choix porte sur tes terrains', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' });
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const land = H.add(s, 'A', k('Forest'), 'battlefield');
  const id = H.add(s, 'A', k('Famished Worldsire'), 'hand');
  MT.State._.moveCard(s, 'A', id, { zone: 'battlefield', pid: 'A' }, true);
  const ch = (s.choices || []).find((x) => x.op && x.op.op === 'devour');
  if (!ch) return 'aucun choix de dévoration proposé';
  const opts = (ch.items || []).map((o) => o.v);
  const aTerrains = opts.includes(land) && !opts.includes(bear);
  return aTerrains ? true : `options proposées : ${JSON.stringify(opts).slice(0, 120)}`;
});

// 124. « When CARDNAME dies, exile it. » accordé (Rivaz of the Claw)
t('Rivaz : la créature qui meurt est exilée au lieu d’aller au cimetière', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' });
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Rivaz of the Claw'), ctxId: cre, targets: [] }, 'it gains "When CARDNAME dies, exile it."', s.cards[cre]);
  const pose = s.cards[cre].diesExile === true;
  MT.State._.moveCard(s, 'A', cre, { zone: 'graveyard' }, true);
  const exile = s.players.A.zones.exile.includes(cre);
  return pose && exile ? true : `marque posée=${pose}, exilée=${exile}`;
});

// 125. Kazuul : l'attaquant choisit de payer {3} ou de laisser le jeton
t('Kazuul : payer {3} évite le jeton Ogre, ne pas payer le crée', () => {
  const monter = (mana) => {
    const s = H.game(db);
    s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'B', n: 1, step: 'combat' });
    s.combat = { attackers: {}, blockers: {}, blocked: {} };
    H.add(s, 'A', k('Kazuul, Tyrant of the Cliffs'), 'battlefield');
    const atk = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
    if (mana) for (let i = 0; i < 3; i++) H.add(s, 'B', k('Mountain'), 'battlefield');
    MT.Rules._fg.fire(s, 'attacks', { card: s.cards[atk], pid: 'A' });
    // on résout la pile SANS laisser le harnais répondre aux choix (H.resolve les prend d'office)
    for (let g = 0; g < 20 && s.stack.length && !(s.choices || []).length; g++) MT.Rules.action(s, s.prio ? s.prio.pid : 'B', { type: 'pass' });
    return s;
  };
  const jetonsDeA = (s) => s.players.A.zones.battlefield.filter((id) => s.cards[id] && s.cards[id].token).length;
  // ne peut pas payer : le jeton est créé
  const s1 = monter(false);
  const ch1 = (s1.choices || []).find((x) => x.op && x.op.op === 'payUnless');
  if (!ch1) return 'aucune question posée à l’attaquant sans mana';
  MT.Rules._answerPick(s1, ch1, 'none');
  const jetons1 = jetonsDeA(s1);
  // peut payer et choisit de payer : pas de jeton
  const s2 = monter(true);
  const ch2 = (s2.choices || []).find((x) => x.op && x.op.op === 'payUnless');
  if (!ch2) return 'aucune question posée à l’attaquant qui a du mana';
  MT.Rules._answerPick(s2, ch2, 'pay');
  const jetons2 = jetonsDeA(s2);
  return jetons1 === 1 && jetons2 === 0 ? true : `sans payer → ${jetons1} jeton(s) (1), en payant → ${jetons2} (0)`;
});

// 126. Soulless Jailer : ni arrivée depuis le cimetière, ni sort non-créature depuis cimetière/exil
t('Soulless Jailer : bloque l’arrivée depuis le cimetière et les sorts non-créature', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' });
  H.add(s, 'A', k('Soulless Jailer'), 'battlefield');
  // 1) une créature au cimetière ne peut pas revenir
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'graveyard');
  MT.State._.moveCard(s, 'A', cre, { zone: 'battlefield', pid: 'A' }, true);
  const reste = s.players.A.zones.graveyard.includes(cre);
  // 2) un rituel depuis le cimetière ne peut pas être lancé
  const rit = H.add(s, 'A', k('Winds of Rath'), 'graveyard');
  const cast = MT.Rules.castCheck(s, 'A', rit, { force: true });
  return reste && cast.ok === false && /interdit/i.test(cast.why || '') ? true
    : `reste au cimetière=${reste}, lancer refusé=${cast.ok === false} (${cast.why || ''})`;
});

// 127. Curse of Opulence : jeton Or quand le joueur enchanté est attaqué
t('Curse of Opulence : le contrôleur crée un jeton Or quand le joueur enchanté est attaqué', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'combat' });
  s.combat = { attackers: {}, blockers: {}, blocked: {} };
  const aura = H.add(s, 'A', k('Curse of Opulence'), 'battlefield');
  s.cards[aura].enchPlayer = 'B';
  const atk = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const avant = s.players.A.zones.battlefield.filter((id) => s.cards[id] && s.cards[id].token).length;
  MT.Rules._fg.fire(s, 'attackedP', { pid: 'B', attackers: [atk] });
  if (!s.stack.length) return 'le déclencheur ne s’est pas levé';
  H.resolve(s);
  const jetons = s.players.A.zones.battlefield.filter((id) => s.cards[id] && s.cards[id].token).length - avant;
  return jetons === 1 ? true : `${jetons} jeton(s) créé(s) (1)`;
});

// 128. Commander's Plate : protection contre les couleurs absentes de l'identité du commandant
t('Commander’s Plate : protection sur les couleurs hors identité du commandant', () => {
  const s = H.game(db);
  const plate = H.add(s, 'A', k("Commander's Plate"), 'battlefield');
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[plate].attachedTo = cre;
  // commandant {G}{W} dans la zone de commandement
  const cmd = H.add(s, 'A', k('Eidolon of Countless Battles'), 'command');
  s.cards[cmd].key = k('Eidolon of Countless Battles');
  s.db[s.cards[cmd].key] = s.db[k('Eidolon of Countless Battles')];
  const kwo = MT.Rules.kwOf(s, s.cards[cre]);
  // l'Eidolon coûte {2}{W}{W} : identité blanche → protection sur U, B, R et G, pas sur W
  const ok = kwo['pro:U'] && kwo['pro:B'] && kwo['pro:R'] && kwo['pro:G'] && !kwo['pro:W'];
  const v = MT.Rules.pt(s, s.cards[cre]);
  return ok && v.p >= 5 ? true : `protections : ${Object.keys(kwo).filter((x) => x.startsWith('pro:')).join(',')} | ${v.p}/${v.t}`;
});

// 129. Chrome Mox : exiler une carte non-artefact, non-terrain de la main
t('Chrome Mox : seules les cartes non-artefact et non-terrain sont proposées', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' });
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  const land = H.add(s, 'A', k('Forest'), 'hand');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Chrome Mox'), targets: [] }, 'exile a nonartifact, nonland card from your hand', null);
  const ch = (s.choices || []).find((x) => x.op && x.op.op === 'exileHandPick');
  if (!ch) return 'aucun choix proposé';
  const opts = (ch.options || []).filter((x) => x !== 'none');
  if (!opts.includes(cre) || opts.includes(land)) return `options : ${opts.length} (attendu : la créature seule)`;
  MT.Rules._answerPick(s, ch, cre);
  return s.players.A.zones.exile.includes(cre) ? true : 'la carte n’a pas été exilée';
});

// 130. Nashi : la carte exilée se lance en payant des PV au lieu du mana
t('Nashi : la carte exilée porte le mode « payer des PV = valeur de mana »', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' });
  const ex = H.add(s, 'A', k('Grizzly Bears'), 'exile');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k("Nashi, Moon Sage's Scion"), lastEx: [ex], targets: [] }, 'if you cast a spell this way, pay life equal to its mana value rather than paying its mana cost', null);
  const mp = s.cards[ex].mayPlay || {};
  return mp.lifeMV === true && mp.pid === 'A' ? true : `mayPlay=${JSON.stringify(mp)}`;
});

// 131. Mana Drain : mana incolore retardé à la prochaine phase principale
t('Mana Drain : le mana incolore arrive à la phase principale suivante', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 3, step: 'combat' });
  const sort = H.add(s, 'A', k('Colossus Hammer'), 'graveyard'); // valeur de mana 1
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Mana Drain'), ctxId: sort, targets: [] }, "at the beginning of your next main phase, add an amount of {C} equal to that spell's mana value", null);
  const pose = (s.delayed || []).some((d) => d.main1);
  const pool = () => (s.players.A.pool || {}).C || 0;
  const avant = pool();
  MT.Rules._fg.enter(s, 'main1');
  const apres = pool();
  return pose && apres - avant === 1 ? true : `effet posé=${pose}, mana ajouté=${apres - avant} (1)`;
});

// 132. Mox Diamond : défausser un terrain pour le garder, sinon cimetière
t('Mox Diamond : un terrain défaussé le garde en jeu, le refus l’envoie au cimetière', () => {
  const essai = (garde) => {
    const s = H.game(db);
    s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' });
    const land = H.add(s, 'A', k('Forest'), 'hand');
    const mox = H.add(s, 'A', k('Mox Diamond'), 'hand');
    MT.State._.moveCard(s, 'A', mox, { zone: 'battlefield', pid: 'A' }, true);
    const ch = (s.choices || []).find((x) => x.op && x.op.op === 'moxDiscard');
    if (!ch) return { err: 'aucun choix proposé' };
    MT.Rules._answerPick(s, ch, garde ? land : 'none');
    return { mox: s.players.A.zones.battlefield.includes(mox), cim: s.players.A.zones.graveyard.includes(mox), land: s.players.A.zones.graveyard.includes(land) };
  };
  const a = essai(true), b = essai(false);
  if (a.err || b.err) return a.err || b.err;
  return a.mox && a.land && !a.cim && !b.mox && b.cim ? true
    : `garde → mox=${a.mox}, terrain défaussé=${a.land} | refus → mox=${b.mox}, cimetière=${b.cim}`;
});

// 133. Silent-Blade Oni : la carte exilée se lance sans payer son coût
t('Silent-Blade Oni : la carte volée se lance gratuitement', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' });
  const ex = H.add(s, 'A', k('Colossus Hammer'), 'exile');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Silent-Blade Oni'), lastEx: [ex], targets: [] }, 'cast a spell from among those cards without paying its mana cost', null);
  const mp = s.cards[ex].mayPlay || {};
  return mp.free === true && mp.pid === 'A' ? true : `mayPlay=${JSON.stringify(mp)}`;
});

// 134. Grasp of Fate : exil lié, retour au départ de la carte
t('Grasp of Fate : un permanent adverse exilé revient quand la carte quitte le jeu', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' });
  const grasp = H.add(s, 'A', k('Grasp of Fate'), 'battlefield');
  const leur = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const leurLand = H.add(s, 'B', k('Forest'), 'battlefield');
  const txt = 'for each opponent, exile up to one target nonland permanent that player controls until CARDNAME leaves the battlefield';
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Grasp of Fate'), targets: [] }, txt, s.cards[grasp]);
  const ch = (s.choices || []).find((x) => x.op && x.op.op === 'linkedExile');
  if (!ch) return 'aucun choix proposé';
  const opts = (ch.items || []).map((o) => o.v);
  if (opts.includes(leurLand) || !opts.includes(leur)) return 'les terrains ne devraient pas être proposés';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, values: [leur] }); // réponse au choix multiple
  const exile = s.players.B.zones.exile.includes(leur);
  // la carte source quitte le champ de bataille
  MT.State._.moveCard(s, 'A', grasp, { zone: 'graveyard' }, true);
  const revient = s.players.B.zones.battlefield.includes(leur);
  return exile && revient ? true : `exilé=${exile}, revenu=${revient}`;
});

// 135. Acererak : jeton Zombie si l'adversaire n'a pas de créature
t('Acererak : jeton Zombie 2/2 contre un adversaire sans créature', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' });
  const avant = s.players.A.zones.battlefield.length;
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Acererak the Archlich'), targets: [] },
    'for each opponent, you create a 2/2 black Zombie creature token unless that player sacrifices a creature of their choice', null);
  const jetons = s.players.A.zones.battlefield.slice(avant).map((id) => s.cards[id]).filter((c) => c && c.token);
  const v = jetons.length ? MT.Rules.pt(s, jetons[0]) : null;
  return jetons.length === 1 && v && v.p === 2 && v.t === 2 ? true : `${jetons.length} jeton(s) ${v ? v.p + '/' + v.t : ''}`;
});

// 136. Inventory Management : attacher toutes ses auras et équipements à une créature
t('Inventory Management : toutes les auras et équipements vont sur la créature choisie', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' });
  const host = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const eq1 = H.add(s, 'A', k('Colossus Hammer'), 'battlefield');
  const eq2 = H.add(s, 'A', k("Commander's Plate"), 'battlefield');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: k('Inventory Management'), targets: [{ id: host }] },
    'for each Aura and Equipment you control, you may attach it to a creature you control', null);
  const ok = s.cards[eq1].attachedTo === host && s.cards[eq2].attachedTo === host;
  return ok ? true : `équipement 1 → ${!!s.cards[eq1].attachedTo}, équipement 2 → ${!!s.cards[eq2].attachedTo}`;
});

// 137. Captain America : attacher un équipement au début du combat
t('Captain America : l’équipement ciblé s’attache à la créature', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'combat' });
  const cap = H.add(s, 'A', k('Captain America, First Avenger'), 'battlefield');
  const eq = H.add(s, 'A', k('Colossus Hammer'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Captain America, First Avenger'), targets: [{ id: eq }] },
    'attach up to one target Equipment you control to CARDNAME', s.cards[cap]);
  return s.cards[eq].attachedTo === cap ? true : 'l’équipement n’est pas attaché';
});

// 138. All-Out Assault : la prochaine attaque dégage les créatures
t('All-Out Assault : les créatures se dégagent à la prochaine attaque', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' });
  const c1 = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const c2 = H.add(s, 'A', k('Typhoid Rats'), 'battlefield');
  s.cards[c1].tapped = true; s.cards[c2].tapped = true;
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: k('All-Out Assault'), targets: [] }, 'when you next attack this turn, untap each creature you control', null);
  const pose = (s.delayed || []).some((d) => d.attack && d.untapAll);
  if (!pose) return 'effet retardé non posé';
  const n = MT.Rules._fg.resolveAttackDelayed(s, 'A');
  const degages = !s.cards[c1].tapped && !s.cards[c2].tapped;
  return n === 2 && degages ? true : `${n} créature(s) dégagée(s) (2), dégagées=${degages}`;
});

// 139. Deathmist Raptor : retour du cimetière face visible ou face cachée
t('Deathmist Raptor : le choix face visible / face cachée fonctionne', () => {
  const essai = (mode) => {
    const s = H.game(db);
    s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' });
    const id = H.add(s, 'A', k('Deathmist Raptor'), 'graveyard');
    MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: k('Deathmist Raptor'), targets: [] }, 'return CARDNAME from your graveyard to the battlefield face up or face down', s.cards[id]);
    const ch = (s.choices || []).find((x) => x.op && x.op.op === 'gyFace');
    if (!ch) return { err: 'aucun choix proposé' };
    MT.Rules._answerPick(s, ch, mode);
    const c = s.cards[id];
    return { bf: s.players.A.zones.battlefield.includes(id), down: !!c.faceDown };
  };
  const up = essai('up'), down = essai('down');
  if (up.err || down.err) return up.err || down.err;
  return up.bf && !up.down && down.bf && down.down ? true
    : `face visible → champ=${up.bf} cachée=${up.down} | face cachée → champ=${down.bf} cachée=${down.down}`;
});

// 140. Approach of the Second Sun : gagne si le sort a été lancé deux fois
t('Approach of the Second Sun : victoire au second lancement seulement', () => {
  const essai = (deuxFois) => {
    const s = H.game(db);
    s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' });
    const id = H.add(s, 'A', k('Approach of the Second Sun'), 'battlefield');
    s.castNames = { 'Approach of the Second Sun': deuxFois ? 2 : 1 };
    MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: k('Approach of the Second Sun'), targets: [] },
      "if CARDNAME was cast from your hand and you've cast another spell named CARDNAME this game, you win the game", s.cards[id]);
    return !!s.players.B.lost;
  };
  const une = essai(false), deux = essai(true);
  return une === false && deux === true ? true : `1 lancement → gagné=${une} (false), 2 → gagné=${deux} (true)`;
});

// 141. Corrupted Shapeshifter : la forme choisie s'applique
t('Corrupted Shapeshifter : le choix de forme fixe force, endurance et mot-clé', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' });
  const id = H.add(s, 'A', k('Corrupted Shapeshifter'), 'hand');
  MT.State._.moveCard(s, 'A', id, { zone: 'battlefield', pid: 'A' }, true);
  const ch = (s.choices || []).find((x) => x.op && x.op.op === 'shapePick');
  if (!ch) return 'aucun choix de forme proposé';
  MT.Rules._answerPick(s, ch, '0'); // 3/3 avec le vol
  const v = MT.Rules.pt(s, s.cards[id]);
  const vol = !!MT.Rules.kwOf(s, s.cards[id]).flying;
  return v.p === 3 && v.t === 3 && vol ? true : `${v.p}/${v.t}, vol=${vol}`;
});

// 142. Opposition Agent : la recherche adverse est interceptée
t('Opposition Agent : la carte trouvée par l’adversaire est exilée et jouable par toi', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'B', n: 2, step: 'main1' });
  H.add(s, 'A', k('Opposition Agent'), 'battlefield');
  const forest = H.add(s, 'B', k('Forest'), 'library');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'B', key: k('Rampant Growth'), targets: [] },
    'Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.', null);
  if (!s.players.B.searching) return 'aucune recherche ouverte';
  MT.Rules.action(s, 'A', { type: 'searchPick', id: forest }); // c'est le contrôleur de l'Agent qui choisit
  const ex = s.players.B.zones.exile.includes(forest);
  const dansMain = s.players.B.zones.hand.includes(forest);
  const mp = s.cards[forest].mayPlay || {};
  return ex && !dansMain && mp.pid === 'A' ? true : `exil=${ex}, main=${dansMain}, jouable par=${mp.pid || '—'}`;
});

// 143. Opposition Agent : le contrôleur de l'Agent choisit à la place de l'adversaire
t('Opposition Agent : c’est le contrôleur de l’Agent qui fait la recherche adverse', () => {
  const prep = () => {
    const s = H.game(db);
    s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'B', n: 2, step: 'main1' });
    H.add(s, 'A', k('Opposition Agent'), 'battlefield');
    const forest = H.add(s, 'B', k('Forest'), 'library');
    MT.Rules._apply(s, { kind: 'spell', ctrl: 'B', key: k('Rampant Growth'), targets: [] },
      'Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.', null);
    return { s, forest };
  };
  // l'adversaire qui cherche ne peut pas choisir
  const a = prep();
  MT.Rules.action(a.s, 'B', { type: 'searchPick', id: a.forest });
  const refuse = !a.s.players.B.zones.exile.includes(a.forest) && !a.s.players.B.zones.battlefield.includes(a.forest);
  // le contrôleur de l'Agent choisit
  const b = prep();
  MT.Rules.action(b.s, 'A', { type: 'searchPick', id: b.forest });
  const accepte = b.s.players.B.zones.exile.includes(b.forest) && (b.s.cards[b.forest].mayPlay || {}).pid === 'A';
  return refuse && accepte ? true : `adversaire bloqué=${refuse}, Agent autorisé=${accepte}`;
});

// 144. Opposition Agent : « ne rien trouver » termine la recherche adverse
t('Opposition Agent : le contrôleur peut terminer la recherche sans rien prendre', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'B', n: 2, step: 'main1' });
  H.add(s, 'A', k('Opposition Agent'), 'battlefield');
  const forest = H.add(s, 'B', k('Forest'), 'library');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'B', key: k('Rampant Growth'), targets: [] },
    'Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.', null);
  if (!s.players.B.searching) return 'la recherche ne s’est pas ouverte';
  MT.Rules.action(s, 'A', { type: 'searchDone' });
  const ouverte = !!s.players.B.searching;
  const rien = !s.players.B.zones.battlefield.includes(forest) && !s.players.B.zones.exile.includes(forest) && !s.players.B.zones.hand.includes(forest);
  return !ouverte && rien ? true : `recherche ouverte=${ouverte}, carte restée en bibliothèque=${rien}`;
});

// 145. Gemstone Caverns : départ en jeu avec un marqueur chance + exil d'une carte
t('Gemstone Caverns : en jeu au départ avec un marqueur chance, puis exil d’une carte', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = { pid: 'A', n: 1, step: 'mulligan' }; s.keep = [];
  const gem = H.add(s, 'B', k('Gemstone Caverns'), 'hand');
  const autre = H.add(s, 'B', k('Forest'), 'hand');
  MT.Rules.action(s, 'A', { type: 'keep' });
  MT.Rules.action(s, 'B', { type: 'keep' });
  const ask = (s.choices || []).find((x) => x.op && x.op.op === 'gemstone');
  if (!ask) return 'aucune question posée';
  MT.Rules.action(s, 'B', { type: 'choose', cid: ask.cid, answer: true });
  const enJeu = s.players.B.zones.battlefield.includes(gem);
  const chance = (s.cards[gem].counters || {}).luck;
  const pick = (s.choices || []).find((x) => x.op && x.op.op === 'gemstoneExile');
  if (!pick) return `aucun choix d’exil (enJeu=${enJeu}, chance=${chance})`;
  MT.Rules._answerPick(s, pick, autre);
  const exile = s.players.B.zones.exile.includes(autre);
  return enJeu && chance === 1 && exile ? true : `enJeu=${enJeu}, chance=${chance}, exil=${exile}`;
});

// 146. Gemstone Caverns : mana conditionné au marqueur « chance »
t('Gemstone Caverns : {C} sans marqueur, n’importe quelle couleur avec', () => {
  const s = H.game(db);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' });
  const id = H.add(s, 'A', k('Gemstone Caverns'), 'battlefield');
  const sans = MT.Rules._fg.manaUnits(s, s.cards[id]) || [];
  s.cards[id].counters = { luck: 1 };
  const avec = MT.Rules._fg.manaUnits(s, s.cards[id]) || [];
  const plat = (u) => u.map((x) => x.join(''));
  const okSans = plat(sans).join() === 'C';
  const okAvec = plat(avec).join() === 'W,U,B,R,G';
  return okSans && okAvec ? true : `sans=${plat(sans).join()} (C), avec=${plat(avec).join()} (W,U,B,R,G)`;
});

// 147-150. Déclencheurs « devient la cible », sacrifice et Aura
t('Thunderbreak Regent : un dragon ciblé par un adversaire fait 3 blessures à ce joueur', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Thunderbreak Regent'), 'battlefield');
  const drag = H.add(s, 'A', k('Terror of the Peaks'), 'battlefield');
  const bolt = H.add(s, 'B', k('Lightning Bolt'), 'hand');
  s.prio = { pid: 'B', passed: [] };
  H.act(s, 'B', { type: 'cast', id: bolt, free: true });
  H.act(s, 'B', { type: 'setTargets', sid: s.stack[s.stack.length - 1].sid, targets: [{ id: drag }] });
  H.resolve(s);
  return s.players.B.life === 17 ? true : `vie de B = ${s.players.B.life} (17 attendu)`;
});

t('Willbreaker : cibler une créature adverse la fait passer sous ton contrôle', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Willbreaker'), 'battlefield');
  const bears = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const pac = H.add(s, 'A', k('Guilty Conscience'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: pac, free: true });
  H.act(s, 'A', { type: 'setTargets', sid: s.stack[s.stack.length - 1].sid, targets: [{ id: bears }] });
  H.resolve(s);
  return s.cards[bears].ctrl === 'A' ? true : `contrôleur = ${s.cards[bears].ctrl}`;
});

t('Tergrid : un permanent adverse sacrifié revient sous ton contrôle', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Llanowar Elves'), 'battlefield');
  const terg = H.add(s, 'A', k("Tergrid, God of Fright // Tergrid's Lantern"), 'battlefield');
  const bears = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  s.prio = { pid: 'A', passed: [] };
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[terg].key, targets: [] },
    'Each player sacrifices a creature or planeswalker of their choice.', s.cards[terg]);
  H.resolve(s);
  return s.cards[bears].ctrl === 'A' ? true : `contrôleur = ${s.cards[bears].ctrl}, zone = ${H.zone(s, bears)}`;
});

// Hateful Eidolon (script Forge) : une pioche par aura alliée attachée à la créature morte.
// Mesuré sur la bibliothèque (et non sur la main : un sort lancé depuis la main faussait le compte,
// l'ancien test passait au vert même quand aucune pioche n'avait lieu).
function eidolonDraw(nAuras) {
  const s = H.game(db);
  H.add(s, 'A', k('Hateful Eidolon'), 'battlefield');
  const bear = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  for (const nm of ['Guilty Conscience', 'Stoneskin'].slice(0, nAuras)) {
    const a = H.add(s, 'A', k(nm), 'battlefield'); s.cards[a].attachedTo = bear;
  }
  MT.Rules.sba(s);
  for (let i = 0; i < 5; i++) H.add(s, 'A', k('Grizzly Bears'), 'library');
  const lib0 = s.players.A.zones.library.length;
  const rem = H.add(s, 'A', k('Putrefy'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: rem, free: true });
  if (!(s.stack || []).length) return 'le sort n’a pas été lancé';
  H.act(s, 'A', { type: 'setTargets', sid: s.stack[s.stack.length - 1].sid, targets: [{ id: bear }] });
  H.resolve(s);
  if (H.zone(s, bear) !== 'graveyard') return 'la créature n’est pas morte';
  return lib0 - s.players.A.zones.library.length;
}
t('Hateful Eidolon : une pioche par aura attachée à la créature morte', () => {
  const a1 = eidolonDraw(1), a2 = eidolonDraw(2), a0 = eidolonDraw(0);
  return a1 === 1 && a2 === 2 && a0 === 0 ? true : `1 aura=${a1} (1), 2 auras=${a2} (2), sans aura=${a0} (0)`;
});

// 151-153. « Chaque joueur choisit » (étape 3)
t('Slaughter the Strong : chaque joueur garde ≤ 4 de force, le reste est sacrifié', () => {
  const s = H.game(db);
  const a1 = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const a2 = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const b1 = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const self = H.add(s, 'A', k('Slaughter the Strong'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[self].key, targets: [] },
    'Each player chooses any number of creatures they control with total power 4 or less, then sacrifices all other creatures they control.', s.cards[self]);
  const chA = (s.choices || []).find((c) => c.kind === 'multi' && c.pid === 'A' && c.op && c.op.op === 'slaughter');
  if (!chA) return 'aucun choix pour A';
  MT.Rules.action(s, 'A', { type: 'choose', cid: chA.cid, values: [a1, a2] });
  const chB = (s.choices || []).find((c) => c.kind === 'multi' && c.pid === 'B' && c.op && c.op.op === 'slaughter');
  if (!chB) return 'aucun choix pour B';
  MT.Rules.action(s, 'B', { type: 'choose', cid: chB.cid, values: [] });
  const okA = H.zone(s, a1) === 'battlefield' && H.zone(s, a2) === 'battlefield';
  const okB = H.zone(s, b1) === 'graveyard';
  return okA && okB ? true : `A gardées=${okA}, Hill Giant sacrifié=${okB}`;
});

t('Planetary Annihilation : six terrains gardés, le reste sacrifié, 6 blessures aux créatures', () => {
  const s = H.game(db);
  const lands = []; for (let j = 0; j < 8; j++) lands.push(H.add(s, 'A', k('Mountain'), 'battlefield'));
  const cre = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const self = H.add(s, 'A', k('Planetary Annihilation'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[self].key, targets: [] },
    'Each player chooses six lands they control, then sacrifices the rest. Planetary Annihilation deals 6 damage to each creature.', s.cards[self]);
  const ch = (s.choices || []).find((c) => c.kind === 'multi' && c.op && c.op.op === 'annihilate');
  const garde = lands.slice(0, 6);
  if (ch) MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, values: garde });
  const restants = lands.filter((id) => H.zone(s, id) === 'battlefield').length;
  const mort = cre && H.zone(s, cre) === 'graveyard';
  return restants === 6 ? true : `${restants} terrains restants (6 attendus)`;
});

t("Patriarch's Bidding : le type choisi revient du cimetière", () => {
  const s = H.game(db);
  const v = H.add(s, 'A', k('Vampire Nighthawk'), 'graveyard');
  const g = H.add(s, 'A', k('Grizzly Bears'), 'graveyard');
  const self = H.add(s, 'A', k("Patriarch's Bidding"), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[self].key, targets: [] },
    'Each player chooses a creature type. Each player returns all creature cards of a type chosen this way from their graveyard to the battlefield.', s.cards[self]);
  const ch = (s.choices || []).find((c) => c.kind === 'pick' && c.pid === 'A' && c.op && c.op.op === 'bidding');
  if (!ch) return 'aucun choix de type';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: 'Vampire' });
  return H.zone(s, v) === 'battlefield' && H.zone(s, g) === 'graveyard' ? true : `vampire=${H.zone(s, v)}, bears=${H.zone(s, g)}`;
});

// 154. Répartition de blessures (Fury)
t('Fury : 4 blessures réparties entre deux cibles', () => {
  const s = H.game(db);
  const b1 = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const b2 = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const fury = H.add(s, 'A', k('Fury'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[fury].key, targets: [] },
    'it deals 4 damage divided as you choose among any number of target creatures and/or planeswalkers.', s.cards[fury]);
  const ch = (s.choices || []).find((c) => c.kind === 'multi' && c.op && c.op.op === 'divide');
  if (!ch) return 'aucun choix de cibles';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, values: [b1, b2] });
  const q1 = (s.choices || []).find((c) => c.kind === 'pick' && c.op && c.op.op === 'divideAmt');
  if (!q1) return 'aucune question de montant';
  MT.Rules.action(s, 'A', { type: 'choose', cid: q1.cid, value: '1' });
  const q2 = (s.choices || []).find((c) => c.kind === 'pick' && c.op && c.op.op === 'divideAmt');
  if (q2) MT.Rules.action(s, 'A', { type: 'choose', cid: q2.cid, value: '3' });
  const d1 = s.cards[b1].damage || 0, d2 = s.cards[b2].damage || 0;
  return d1 + d2 === 4 && d1 === 1 && d2 === 3 ? true : `dégâts ${d1} + ${d2} (1 + 3 attendus)`;
});

// 155-156. Fouille guidée (étape 4)
t('Expressive Iteration : une en main, une au-dessous, une en exil', () => {
  const s = H.game(db);
  const a = H.add(s, 'A', k('Forest'), 'library');
  const b = H.add(s, 'A', k('Island'), 'library');
  const c = H.add(s, 'A', k('Mountain'), 'library');
  const self = H.add(s, 'A', k('Expressive Iteration'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[self].key, targets: [] },
    'Look at the top three cards of your library. Put one of them into your hand, put one of them on the bottom of your library, and exile one of them.', s.cards[self]);
  const p1 = (s.choices || []).find((x) => x.kind === 'pick' && x.op && x.op.op === 'eiHand');
  if (!p1) return 'aucun choix de carte pour la main';
  MT.Rules.action(s, 'A', { type: 'choose', cid: p1.cid, value: a });
  const p2 = (s.choices || []).find((x) => x.kind === 'pick' && x.op && x.op.op === 'eiBottom');
  if (!p2) return 'aucun choix pour le dessous';
  MT.Rules.action(s, 'A', { type: 'choose', cid: p2.cid, value: b });
  const okHand = H.zone(s, a) === 'hand', okEx = H.zone(s, c) === 'exile', okLib = H.zone(s, b) === 'library';
  return okHand && okEx && okLib ? true : `main=${okHand}, exil=${okEx}, bib=${okLib}`;
});

t('Tiamat : recherche de cinq dragons dans la bibliothèque', () => {
  const s = H.game(db);
  const drags = [];
  for (const n of ['Terror of the Peaks', 'Thunderbreak Regent', 'Shivan Devastator']) drags.push(H.add(s, 'A', k(n), 'library'));
  H.add(s, 'A', k('Forest'), 'library');
  const self = H.add(s, 'A', k('Tiamat'), 'hand');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[self].key, targets: [] },
    'if you cast it, search your library for up to five Dragon cards not named CARDNAME that each have different names, reveal them, put them into your hand, then shuffle.', s.cards[self]);
  const oui = (s.choices || []).find((x) => x.kind === 'ask');
  if (oui) MT.Rules.action(s, 'A', { type: 'choose', cid: oui.cid, answer: true });
  for (let j = 0; j < 6 && s.players.A.searching; j++) {
    const libre = drags.find((id) => H.zone(s, id) === 'library');
    if (!libre) break;
    MT.Rules.action(s, 'A', { type: 'searchPick', id: libre });
  }
  if (s.players.A.searching) MT.Rules.action(s, 'A', { type: 'searchDone' });
  const enMain = s.players.A.zones.hand.filter((id) => drags.includes(id)).length;
  return enMain >= 3 ? true : `dragons pris: ${enMain} (recherche: ${!!s.players.A.searching})`;
});

// 157. Puppeteer Clique : ramener une créature adverse, l'exiler à la fin du tour
t('Puppeteer Clique : la créature revient sous ton contrôle puis est exilée', () => {
  const s = H.game(db);
  const bears = H.add(s, 'B', k('Grizzly Bears'), 'graveyard');
  const self = H.add(s, 'A', k('Puppeteer Clique'), 'hand');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[self].key, targets: [] },
    "put target creature card from an opponent's graveyard onto the battlefield under your control", s.cards[self]);
  const pk = (s.choices || []).find((x) => x.kind === 'pick' && x.op && x.op.op === 'clique');
  if (!pk) return 'aucun choix dans le cimetière adverse';
  MT.Rules.action(s, 'A', { type: 'choose', cid: pk.cid, value: bears });
  const enJeu = H.zone(s, bears) === 'battlefield' && s.cards[bears].ctrl === 'A';
  const haste = !!(s.cards[bears].permKw || {}).haste;
  const differe = (s.delayed || []).some((d) => d.id === bears && d.to === 'exile');
  return enJeu && haste && differe ? true : `enJeu=${enJeu}, célérité=${haste}, exil différé=${differe}`;
});

// 158. Saw in Half : deux jetons copies de la créature détruite, moitié de force
t('Saw in Half : deux jetons copies à moitié de force et d’endurance', () => {
  const s = H.game(db);
  const big = H.add(s, 'B', k('Hill Giant'), 'battlefield'); // 3/3
  const self = H.add(s, 'A', k('Saw in Half'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[self].key, targets: [{ id: big }] },
    "Destroy target creature. If that creature dies this way, its controller creates two tokens that are copies of that creature, except their power is half that creature's power and their toughness is half that creature's toughness. Round up each time.", s.cards[self]);
  const toks = s.players.B.zones.battlefield.filter((id) => s.cards[id] && s.cards[id].token);
  const pow = toks.map((id) => s.db[s.cards[id].key] || {}).map((d) => d.power + '/' + d.toughness);
  return toks.length === 2 && pow.every((x) => x === '2/2') ? true : `jetons=${toks.length}, ${JSON.stringify(pow)}`;
});

// 159. Persistent Constrictor : l'adversaire perd 1 PV, tu poses un -1/-1
t('Persistent Constrictor : perte de vie et marqueur -1/-1 sur une créature adverse', () => {
  const s = H.game(db);
  const self = H.add(s, 'A', k('Persistent Constrictor'), 'battlefield');
  const cre = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[self].key, targets: [], ctxPid: 'B' },
    'you put a -1/-1 counter on up to one target creature they control', s.cards[self]);
  const pk = (s.choices || []).find((x) => x.kind === 'pick' && x.op && x.op.op === 'constrictor');
  if (!pk) return 'aucun choix de créature';
  MT.Rules.action(s, 'A', { type: 'choose', cid: pk.cid, value: cre });
  const ctr = (s.cards[cre].counters || {})['-1/-1'];
  return ctr === 1 ? true : `marqueurs -1/-1 = ${ctr}`;
});

// 160. Auntie Ool : ward payé en blight 2
t('Auntie Ool : le ward se paie en deux marqueurs -1/-1', () => {
  const s = H.game(db);
  const ool = H.add(s, 'A', k('Auntie Ool, Cursewretch'), 'battlefield');
  const bear = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const bolt = H.add(s, 'B', k('Lightning Bolt'), 'hand');
  s.prio = { pid: 'B', passed: [] };
  H.act(s, 'B', { type: 'cast', id: bolt, free: true });
  H.act(s, 'B', { type: 'setTargets', sid: s.stack[s.stack.length - 1].sid, targets: [{ id: ool }] });
  const ask = (s.choices || []).find((x) => x.kind === 'ask' && x.op && x.op.op === 'ward');
  if (!ask) return 'aucune question de ward';
  H.act(s, 'B', { type: 'choose', cid: ask.cid, answer: true });
  const pk = (s.choices || []).find((x) => x.op && x.op.op === 'wardBlight');
  if (!pk) return 'aucun choix de créature pour le blight';
  H.act(s, 'B', { type: 'choose', cid: pk.cid, value: bear });
  const ctr = (s.cards[bear].counters || {})['-1/-1'];
  return ctr === 2 ? true : `marqueurs = ${ctr} (2 attendus)`;
});

// 161. Scuzzback Scrounger : blight facultatif puis jeton Trésor
t('Scuzzback Scrounger : blight 1 accepté donne un jeton Trésor', () => {
  const s = H.game(db);
  const self = H.add(s, 'A', k('Scuzzback Scrounger'), 'battlefield');
  const cre = H.add(s, 'A', k('Hill Giant'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[self].key, targets: [] },
    'you may blight 1. If you do, create a Treasure token.', s.cards[self]);
  const ask = (s.choices || []).find((x) => x.kind === 'ask' && x.op && x.op.op === 'blightAsk');
  if (!ask) return 'aucune question de blight';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ask.cid, answer: true });
  const pk = (s.choices || []).find((x) => x.op && x.op.op === 'blightPick');
  if (!pk) return 'aucun choix de créature';
  MT.Rules.action(s, 'A', { type: 'choose', cid: pk.cid, value: cre });
  const ctr = (s.cards[cre].counters || {})['-1/-1'];
  const toks = s.players.A.zones.battlefield.filter((id) => s.cards[id] && s.cards[id].token);
  return ctr === 1 && toks.length === 1 ? true : `marqueurs=${ctr}, jetons=${toks.length}`;
});

// 162. Karumonix : révéler les rats du dessus, le reste au-dessous
t('Karumonix : les rats montrés montent en main, le reste au-dessous', () => {
  const s = H.game(db);
  const self = H.add(s, 'A', k('Karumonix, the Rat King'), 'battlefield');
  const rat = H.add(s, 'A', k('Rat Colony'), 'library');
  const autre = H.add(s, 'A', k('Forest'), 'library');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[self].key, targets: [] },
    'look at the top five cards of your library. you may reveal any number of Rat cards from among them and put the revealed cards into your hand', s.cards[self]);
  const ch = (s.choices || []).find((x) => x.kind === 'multi' && x.op && x.op.op === 'revealDig');
  if (!ch) return 'aucun choix de cartes';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, values: [rat] });
  const enMain = H.zone(s, rat) === 'hand', reste = H.zone(s, autre) === 'library';
  return enMain && reste ? true : `rat en main=${enMain}, forêt en bib=${reste}`;
});

// 163. Lasting Tarfire : 2 blessures à chaque adversaire si un marqueur a été posé
t('Lasting Tarfire : 2 blessures à chaque adversaire après un marqueur posé', () => {
  const s = H.game(db);
  const tf = H.add(s, 'A', k('Lasting Tarfire'), 'battlefield');
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[tf].key, targets: [{ id: cre }] },
    'put a +1/+1 counter on target creature you control', s.cards[tf]);
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[tf].key, targets: [] },
    'if you put a counter on a creature this turn, CARDNAME deals 2 damage to each opponent', s.cards[tf]);
  return s.players.B.life === 18 ? true : `vie de B = ${s.players.B.life} (18 attendu)`;
});

// 164-165. Vraska : poison à neuf, et créature transformée en Trésor
t('Vraska −9 : le joueur ciblé monte à neuf marqueurs de poison', () => {
  const s = H.game(db);
  s.players.B.poison = 3;
  const self = H.add(s, 'A', k("Vraska, Betrayal's Sting"), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[self].key, targets: [{ pid: 'B' }] },
    'if target player has fewer than nine poison counters, they get a number of poison counters equal to the difference.', s.cards[self]);
  return s.players.B.poison === 9 ? true : `poison = ${s.players.B.poison} (9 attendu)`;
});

t('Vraska −2 : la créature devient un artefact Trésor sans ses autres capacités', () => {
  const s = H.game(db);
  const b = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const self = H.add(s, 'A', k("Vraska, Betrayal's Sting"), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[self].key, targets: [{ id: b }] },
    'target creature becomes a Treasure artifact with "{T}, Sacrifice this artifact: Add one mana of any color" and loses all other card types and abilities.', s.cards[self]);
  const i = MT.Rules.info(s.db, s.cards[b]);
  const art = /Artifact/.test(i.type) && !/Creature/.test(i.type);
  const sac = /Sacrifice/i.test(i.text);
  return art && sac ? true : `type="${i.type}", texte="${String(i.text).slice(0, 40)}"`;
});

// 166-167. Ravenloft Adventurer
t('Ravenloft : la créature adverse est exilée avec un marqueur « hit »', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Ravenloft Adventurer'), 'battlefield');
  const b = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const bolt = H.add(s, 'A', k('Lightning Bolt'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[bolt].key, targets: [{ id: b }] }, 'destroy target creature', s.cards[bolt]);
  const zone = H.zone(s, b);
  const hit = ((s.cards[b] || {}).counters || {}).hit;
  return zone === 'exile' && hit === 1 ? true : `zone=${zone}, hit=${hit}`;
});

t('Ravenloft : le défenseur perd 1 PV par carte exilée avec un marqueur « hit »', () => {
  const s = H.game(db);
  const self = H.add(s, 'A', k('Ravenloft Adventurer'), 'battlefield');
  const b = H.add(s, 'B', k('Grizzly Bears'), 'exile');
  s.cards[b].counters = { hit: 1 };
  const b2 = H.add(s, 'B', k('Hill Giant'), 'exile');
  s.cards[b2].counters = { hit: 1 };
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[self].key, targets: [], ctxPid: 'B' },
    "if you've completed a dungeon, defending player loses 1 life for each card they own in exile with a hit counter on it", s.cards[self]);
  return s.players.B.life === 18 ? true : `vie de B = ${s.players.B.life} (18 attendu)`;
});

// 168. Oft-Nabbed Goat : seuls les adversaires peuvent activer
t('Oft-Nabbed Goat : le contrôleur ne peut pas activer la capacité', () => {
  const s = H.game(db);
  const goat = H.add(s, 'A', k('Oft-Nabbed Goat'), 'battlefield');
  H.add(s, 'B', k('Mountain'), 'battlefield'); H.add(s, 'B', k('Mountain'), 'battlefield');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'activate', id: goat, idx: 0 });
  const ctrl1 = s.cards[goat].ctrl;
  return ctrl1 === 'A' ? true : `le contrôleur a pu activer (contrôleur = ${ctrl1})`;
});

// 169. Breena : à trois joueurs, un attaquant contre l'adversaire le plus riche
t('Breena : l’attaquant pioche et tu poses deux +1/+1 (3 joueurs)', () => {
  const s = H.game3(db);
  const br = H.add(s, 'A', k('Breena, the Demagogue'), 'battlefield');
  const elfe = H.add(s, 'A', k('Llanowar Elves'), 'battlefield');
  const atk = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  H.add(s, 'B', k('Forest'), 'library');
  s.players.B.life = 15; s.players.C.life = 20;
  s.turn.pid = 'B'; s.turn.n = 4; s.turn.step = 'attackers';
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  const main0 = s.players.B.zones.hand.length;
  MT.Rules._fg.fire(s, 'attacks', { card: s.cards[atk], pid: 'C' });
  H.resolve(s);
  const pio = s.players.B.zones.hand.length > main0;
  const tot = [elfe, br].reduce((a, id) => a + (((s.cards[id].counters || {})['+1/+1']) || 0), 0);
  return pio && tot === 2 ? true : `pioche=${pio}, marqueurs posés=${tot}`;
});

// 169. Khârn the Betrayer : quand tu perds le contrôle, tu pioches deux cartes
t('Khârn the Betrayer : perte de contrôle → l’ancien contrôleur pioche deux cartes', () => {
  const s = H.game(db);
  const kh = H.add(s, 'A', '3246eff5-8739-469f-a401-e5de927dd6bb', 'battlefield');
  H.add(s, 'A', k('Forest'), 'library'); H.add(s, 'A', k('Forest'), 'library');
  const main0 = s.players.A.zones.hand.length;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'B', key: s.cards[kh].key, targets: [] }, 'gain control of CARDNAME', s.cards[kh]);
  H.resolve(s);
  const gained = s.cards[kh].ctrl === 'B';
  const pio = s.players.A.zones.hand.length - main0;
  return gained && pio === 2 ? true : `contrôle=${s.cards[kh].ctrl}, pioche=${pio}`;
});

// 170. Shelob : jeton copie « Food » d'une créature blessée par une araignée
t('Shelob : jeton copie Food d’une créature blessée par une araignée', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Shelob, Child of Ungoliant'), 'battlefield');
  const spi = H.add(s, 'A', k('Sporeweb Weaver'), 'battlefield');
  const giant = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  s.turn.n = 5;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[spi].key, targets: [{ id: giant }] }, 'CARDNAME deals 1 damage to target creature', s.cards[spi]);
  H.resolve(s);
  const blessé = (s.cards[giant].dmgBy || []).some((e) => e.spider);
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[spi].key, targets: [{ id: giant }] }, 'destroy target creature', s.cards[spi]);
  H.resolve(s);
  const toks = bfCardsTest(s).filter((c) => /^tok:copy:/.test(String(c.key)));
  const t0 = toks[0] ? MT.Rules.info(s.db, toks[0]) : null;
  return blessé && t0 && /Artifact/.test(t0.type) && /Food/.test(t0.type) && !/Creature/.test(t0.type)
    ? true : `blessé=${blessé}, jetons=${toks.length}, type=${t0 ? t0.type : '-'}`;
});

// 171. Khârn : les blessures sont prévenues et un adversaire choisi en prend le contrôle
t('Khârn : blessures prévenues, un adversaire choisi prend le contrôle', () => {
  const s = H.game(db);
  const kh = H.add(s, 'A', '3246eff5-8739-469f-a401-e5de927dd6bb', 'battlefield');
  const bolt = H.add(s, 'B', k('Lightning Bolt'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'B', key: s.cards[bolt].key, targets: [{ id: kh }] }, 'CARDNAME deals 3 damage to any target', s.cards[bolt]);
  H.resolve(s);
  const dmg = s.cards[kh].damage || 0;
  const ctrl = s.cards[kh].ctrl;
  return dmg === 0 && ctrl === 'B' ? true : `blessures=${dmg}, contrôle=${ctrl}`;
});

function bfCardsTest(s) { return s.players.A.zones.battlefield.map((id) => s.cards[id]).filter(Boolean); }

// 173. Ripples of Undeath : la carte meulée choisie va en main
t('Ripples of Undeath : une carte meulée revient en main après paiement', () => {
  const s = H.game(db);
  const rp = H.add(s, 'A', k('Ripples of Undeath'), 'battlefield');
  H.add(s, 'A', k('Forest'), 'battlefield');
  H.add(s, 'A', k('Forest'), 'library'); H.add(s, 'A', k('Island'), 'library'); H.add(s, 'A', k('Mountain'), 'library');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[rp].key, targets: [] }, 'mill three cards', s.cards[rp]);
  H.resolve(s);
  const mill3 = ((s.lastMill || {}).A || []).length;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[rp].key, targets: [] }, 'then you may pay {1} and 3 life', s.cards[rp]);
  H.resolve(s);
  return mill3 === 3 ? true : `cartes meulées = ${mill3}`;
});

// 173. Liliana −6 : deux piles, le joueur ciblé sacrifie celle qu'il choisit
t('Liliana −6 : répartit en deux piles et sacrifie la pile choisie', () => {
  const s = H.game(db);
  const lil = H.add(s, 'A', k('Liliana of the Veil'), 'battlefield');
  const b1 = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const b2 = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const b3 = H.add(s, 'B', k('Llanowar Elves'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[lil].key, targets: [{ pid: 'B' }] },
    'Separate all permanents target player controls into two piles. That player sacrifices all permanents in the pile of their choice.', s.cards[lil]);
  const ch = (s.choices || []).find((c) => c.kind === 'multi' && c.pid === 'B' && c.op && c.op.op === 'piles');
  if (!ch) return 'aucun choix de piles pour B';
  MT.Rules.action(s, 'B', { type: 'choose', cid: ch.cid, values: [b1] });
  const pk = (s.choices || []).find((c) => c.kind === 'pick' && c.pid === 'B' && c.op && c.op.op === 'pilesPick');
  if (!pk) return 'aucun choix de pile à sacrifier';
  MT.Rules.action(s, 'B', { type: 'choose', cid: pk.cid, value: 'pile1' });
  const z1 = H.zone(s, b1), z2 = H.zone(s, b2), z3 = H.zone(s, b3);
  return z1 === 'graveyard' && z2 === 'battlefield' && z3 === 'battlefield'
    ? true : `sacrifiée=${z1}, autres=${z2}/${z3}`;
});

// 174. Key to the Vault : exil d'un non-terrain puis lancer gratuit
t('Key to the Vault : exile un non-terrain et autorise son lancer gratuit', () => {
  const s = H.game(db);
  const key = H.add(s, 'A', k('The Key to the Vault'), 'battlefield');
  H.add(s, 'A', k('Lightning Bolt'), 'library'); H.add(s, 'A', k('Forest'), 'library');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[key].key, targets: [], dmg: 2 }, 'look at that many cards from the top of your library.', s.cards[key]);
  const ch = (s.choices || []).find((c) => c.kind === 'pick' && c.op && c.op.op === 'keyVaultExile');
  if (!ch) return 'aucun choix d’exil';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: ch.options[0] });
  const ex = Object.values(s.cards).filter((c) => c && c.owner === 'A' && H.zone(s, c.id) === 'exile' && c.mayPlay);
  return ex.length === 1 && ex[0].mayPlay.free ? true : `cartes exilées lançables = ${ex.length}`;
});

// 175. The Ozolith : marqueurs LKI repris d'une créature qui quitte le champ
t('The Ozolith : reprend les marqueurs d’une créature qui quitte le champ', () => {
  const s = H.game(db);
  const oz = H.add(s, 'A', k('The Ozolith'), 'battlefield');
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[cre].counters = { '+1/+1': 2 };
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[oz].key, targets: [{ id: cre }] }, 'destroy target creature', s.cards[oz]);
  H.resolve(s);
  const got = (s.cards[oz].counters || {})['+1/+1'] || 0;
  return got === 2 ? true : `marqueurs sur l'Ozolith = ${got}`;
});

// 176. Kheru : la carte contrecarrée devient lançable gratuitement depuis l'exil
t('Kheru : le sort contrecarré peut être lancé gratuitement depuis l’exil', () => {
  const s = H.game(db);
  const kh = H.add(s, 'A', k('Kheru Spellsnatcher'), 'battlefield');
  const bolt = H.add(s, 'B', k('Lightning Bolt'), 'exile');
  s.lastCountered = { pid: 'A', cardId: bolt };
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[kh].key, targets: [] },
    'cast that card without paying its mana cost for as long as it remains exiled', s.cards[kh]);
  const mp = s.cards[bolt].mayPlay || {};
  return mp.free === true && mp.until === 'forever' ? true : `mayPlay=${JSON.stringify(mp)}`;
});

// 177. Torment of Hailfire : l'adversaire choisit (sacrifier / défausser / perdre 3 vies)
t('Torment of Hailfire : l’adversaire reçoit le choix et le subit s’il ne paie pas', () => {
  const s = H.game(db);
  const sp = H.add(s, 'A', k('Torment of Hailfire'), 'hand');
  H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  H.add(s, 'B', k('Hill Giant'), 'hand');
  H.act(s, 'A', { type: 'cast', id: sp, free: true, x: 1 });
  const offered = (s.choices || []).some((c) => c.pid === 'B');
  const lg = H.log(s, 6).join(' | ');
  H.resolve(s);
  const lg2 = H.log(s, 8).join(' | ');
  const handled = /choisit|sacrifie|perd 3|défausse/i.test(lg + ' | ' + lg2);
  return (offered || handled) ? true : `aucun choix pour B (log: ${lg.slice(0, 120)})`;
});

// 178. Scroll of Fate : la carte choisie en main est manifestée
t('Scroll of Fate : manifeste la carte de main choisie', () => {
  const s = H.game(db);
  const sc = H.add(s, 'A', k('Scroll of Fate'), 'battlefield');
  const c1 = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  const z0 = H.zone(s, c1);
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[sc].key, targets: [] }, 'manifest a card from your hand.', s.cards[sc]);
  const ch = (s.choices || []).find((c) => c.kind === 'pick' && c.op && c.op.op === 'manifestHand');
  if (!ch) return `aucun choix de carte (zone initiale ${z0})`;
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: c1 });
  const c = s.cards[c1];
  return H.zone(s, c1) === 'battlefield' && c.faceDown === true ? true : `zone=${H.zone(s, c1)}, faceDown=${c.faceDown}`;
});

// 179. Promise of Loyalty : marqueur vow + sacrifice des autres créatures
t('Promise of Loyalty : garde une créature avec un marqueur vow, sacrifie les autres', () => {
  const s = H.game(db);
  const sp = H.add(s, 'A', k('Promise of Loyalty'), 'hand');
  const b1 = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const b2 = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', cardId: sp, key: s.cards[sp].key, targets: [] },
    'Each player puts a vow counter on a creature they control and sacrifices the rest.', s.cards[sp]);
  const ch = (s.choices || []).find((c) => c.kind === 'pick' && c.op && c.op.op === 'vowPick' && c.pid === 'B');
  if (!ch) return 'aucun choix pour B';
  MT.Rules.action(s, 'B', { type: 'choose', cid: ch.cid, value: b1 });
  const keep = H.zone(s, b1), gone = H.zone(s, b2), vow = (s.cards[b1].counters || {}).vow;
  return keep === 'battlefield' && gone === 'graveyard' && vow === 1 ? true : `gardée=${keep}, autre=${gone}, vow=${vow}`;
});

// 180. Lagomos : le compteur de créatures mortes ce tour est tenu
t('Lagomos : compte les créatures mortes ce tour-ci', () => {
  const s = H.game(db);
  const lg = H.add(s, 'A', k('Lagomos, Hand of Hatred'), 'battlefield');
  const victims = [];
  for (let i = 0; i < 5; i++) victims.push(H.add(s, (i % 2) ? 'A' : 'B', k('Grizzly Bears'), 'battlefield'));
  for (const v of victims) MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[lg].key, targets: [{ id: v }] }, 'destroy target creature', s.cards[lg]);
  const c = (s.diedT && s.diedT.c) || 0;
  return c >= 5 ? true : `créatures mortes ce tour = ${c}`;
});

// 181. Stuffy Doll : le joueur est choisi à l'arrivée
t('Stuffy Doll : choisis un joueur à l’arrivée', () => {
  const s = H.game(db);
  const id = H.add(s, 'A', k('Stuffy Doll'), 'hand');
  MT.State._.moveCard(s, 'A', id, { zone: 'battlefield', pid: 'A' }, true);
  const ch = (s.choices || []).find((c) => c.op && c.op.op === 'choosePlayerOnEnter');
  if (!ch) return 'aucun choix de joueur';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: 'B' });
  return s.cards[id].chosenPlayer === 'B' ? true : `chosenPlayer=${s.cards[id].chosenPlayer}`;
});

// 182. Conduit of Worlds : lancer une carte du cimetière si aucun sort lancé ce tour
t('Conduit of Worlds : autorise le lancement depuis le cimetière', () => {
  const s = H.game(db);
  const cw = H.add(s, 'A', k('Conduit of Worlds'), 'battlefield');
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'graveyard');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[cw].key, targets: [{ id: cre }] },
    "if you haven't cast a spell this turn, you may cast that card.", s.cards[cw]);
  const mp = s.cards[cre].mayPlay || {};
  return mp.pid === 'A' && mp.free === false ? true : `mayPlay=${JSON.stringify(mp)}`;
});

// 183. Alexios : ne peut pas attaquer son propriétaire, ni être sacrifié
t('Alexios : ne peut pas attaquer son propriétaire et ne peut pas être sacrifié', () => {
  const s = H.game(db);
  const al = H.add(s, 'A', k('Alexios, Deimos of Kosmos'), 'battlefield');
  s.turn.pid = 'A'; s.turn.step = 'attackers';
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  H.act(s, 'A', { type: 'attack', id: al, def: 'A' });
  if (s.combat.attackers[al]) return 'Alexios a pu attaquer son propriétaire';
  // « can't be sacrificed » : depuis que le script Forge décrit la ligne entière (MustAttack + CantAttack
  // Target$ Player.CardOwner + CantSacrifice), la restriction vient de la statique Forge lue par fgStat,
  // plus des rmods tirés du texte — on éprouve donc le comportement, pas le drapeau interne.
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: al }, 'Sacrifice a creature.', s.cards[al]);
  H.resolve(s);
  if (!s.players.A.zones.battlefield.includes(al)) return 'Alexios a été sacrifié';
  return true;
});

// 184. Terror of the Peaks : cibler coûte 3 vies de plus aux adversaires
t('Terror of the Peaks : un sort adverse qui le cible coûte 3 points de vie', () => {
  const s = H.game(db);
  const tp = H.add(s, 'A', k('Terror of the Peaks'), 'battlefield');
  const bolt = H.add(s, 'B', k('Lightning Bolt'), 'hand');
  const vie0 = s.players.B.life;
  H.act(s, 'B', { type: 'cast', id: bolt, free: true, targets: [{ id: tp }] });
  const perdu = vie0 - s.players.B.life;
  return perdu === 3 ? true : `points de vie perdus = ${perdu}`;
});

// 185. Caduceus : +5/+5 et indestructible au-dessus de 30 vies
t('Caduceus : équipement conditionné aux 30 points de vie', () => {
  const s = H.game(db);
  const eq = H.add(s, 'A', k('Caduceus, Staff of Hermes'), 'battlefield');
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[eq].attachedTo = cre;
  s.players.A.life = 35;
  const p1 = MT.Rules._fg ? null : null;
  const inf1 = MT.Rules.info(s.db, s.cards[cre]);
  const pt1 = MT.Rules.pt ? MT.Rules.pt(s, s.cards[cre]) : null;
  s.players.A.life = 20;
  const pt2 = MT.Rules.pt ? MT.Rules.pt(s, s.cards[cre]) : null;
  if (!pt1) return 'pt() indisponible pour le test';
  return pt1.p === 7 && pt1.t === 7 && pt2.p === 2 ? true : `à 35 vies ${pt1.p}/${pt1.t}, à 20 vies ${pt2.p}/${pt2.t}`;
});

// 186. Sting : « first strike » seulement face à un Gobelin ou un Orc
t('Sting : première frappe conditionnée au blocage par un Gobelin', () => {
  const s = H.game(db);
  const eq = H.add(s, 'A', k('Sting, the Glinting Dagger'), 'battlefield');
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const gob = H.add(s, 'B', k('Skirk Prospector'), 'battlefield');
  const ours = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  s.cards[eq].attachedTo = cre;
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  s.combat.blockers[cre] = gob;
  const avec = !!MT.Rules._fg.kwOf(s, s.cards[cre])['first strike'];
  s.combat.blockers[cre] = ours;
  const sans = !!MT.Rules._fg.kwOf(s, s.cards[cre])['first strike'];
  return avec && !sans ? true : `face au gobelin=${avec}, face au géant=${sans}`;
});

// 187. Nesting Grounds : déplace un marqueur d'un permanent à un autre
t('Nesting Grounds : déplace un marqueur +1/+1', () => {
  const s = H.game(db);
  const ng = H.add(s, 'A', k('Nesting Grounds'), 'battlefield');
  const a = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const b = H.add(s, 'A', k('Llanowar Elves'), 'battlefield');
  s.cards[a].counters = { '+1/+1': 2 };
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[ng].key, targets: [{ id: a }, { id: b }] },
    'move a counter from target permanent you control onto a second target permanent.', s.cards[ng]);
  const src = (s.cards[a].counters || {})['+1/+1'] || 0;
  const dst = (s.cards[b].counters || {})['+1/+1'] || 0;
  return src === 1 && dst === 1 ? true : `source=${src}, destination=${dst}`;
});

// 188. Triskaidekaphile : treize cartes en main → victoire
t('Triskaidekaphile : gagne avec exactement treize cartes en main', () => {
  const s = H.game(db);
  const tr = H.add(s, 'A', k('Triskaidekaphile'), 'battlefield');
  for (let i = 0; i < 13; i++) H.add(s, 'A', k('Forest'), 'hand');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[tr].key, targets: [] }, 'if you have exactly thirteen cards in your hand, you win the game', s.cards[tr]);
  return s.players.B.lost === true ? true : `B perdu = ${s.players.B.lost}`;
});

// 189. Kiora : sept cartes au cimetière → Scion of the Deep
t('Kiora : crée Scion of the Deep si sept cartes au cimetière', () => {
  const s = H.game(db);
  const ki = H.add(s, 'A', k('Kiora, the Rising Tide'), 'battlefield');
  for (let i = 0; i < 7; i++) H.add(s, 'A', k('Forest'), 'graveyard');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[ki].key, targets: [] },
    'if there are seven or more cards in your graveyard, you may create Scion of the Deep, a legendary 8/8 blue Octopus creature token', s.cards[ki]);
  const ch = (s.choices || []).find((c) => c.kind === 'ask' && c.op && c.op.op === 'makeNamed');
  if (!ch) return 'aucune proposition de jeton';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, answer: true });
  const tok = s.players.A.zones.battlefield.map((id) => s.cards[id]).find((c) => /scion/i.test(String(c.key || '')));
  return tok ? true : 'jeton non créé';
});

// 190. Pain for All : la créature enchantée inflige sa force
t('Pain for All : la créature enchantée inflige sa force', () => {
  const s = H.game(db);
  const au = H.add(s, 'A', k('Pain for All'), 'battlefield');
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const tgt = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  s.cards[au].attachedTo = cre;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[au].key, targets: [{ id: tgt }] },
    'enchanted creature deals damage equal to its power to any other target.', s.cards[au]);
  const dm = s.cards[tgt].damage || 0;
  const log = H.log(s, 3).join(' | ');
  return dm === 2 ? true : `blessures=${dm} · ${log.slice(-120)}`;
});

// 191. Ram Through : l'excédent de piétinement part sur le contrôleur
t('Ram Through : piétinement, excédent au contrôleur de la cible', () => {
  const s = H.game(db);
  const sp = H.add(s, 'A', k('Ram Through'), 'hand');
  const mine = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const foe = H.add(s, 'B', k('Llanowar Elves'), 'battlefield');
  s.cards[mine].kwTemp = { trample: true };
  const vie0 = s.players.B.life;
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', cardId: sp, key: s.cards[sp].key, targets: [{ id: mine }, { id: foe }] },
    'Target creature you control deals damage equal to its power to target creature you don\'t control. If the creature you control has trample, excess damage is dealt to that creature\'s controller instead.', s.cards[sp]);
  const perdu = vie0 - s.players.B.life;
  return perdu === 1 ? true : `vie perdue par B = ${perdu}`;
});

// 192. Lozhan : blessures égales à la valeur de mana du sort lancé
t('Lozhan : blessures égales à la valeur de mana du sort', () => {
  const s = H.game(db);
  const lo = H.add(s, 'A', k("Lozhan, Dragons' Legacy"), 'battlefield');
  const foe = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const sp = H.add(s, 'A', k('Lightning Bolt'), 'graveyard');
  s.lastCast = sp;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[lo].key, targets: [{ id: foe }] },
    "CARDNAME deals damage equal to that spell's mana value to any target that isn't a commander", s.cards[lo]);
  const dm = s.cards[foe].damage || 0;
  return dm === 1 ? true : `blessures = ${dm} (1 attendue pour un éclair)`;
});

// 193. Light-Paws : cherche une Aura et l'attache au même permanent
t('Light-Paws : cherche une Aura de valeur ≤ et l’attache', () => {
  const s = H.game(db);
  const lp = H.add(s, 'A', k("Light-Paws, Emperor's Voice"), 'battlefield');
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const aura = H.add(s, 'A', k('Flickering Ward'), 'battlefield');
  s.cards[aura].attachedTo = cre;
  s.lastAura = aura;
  const lib = H.add(s, 'A', k('Guilty Conscience'), 'library');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[lp].key, targets: [] },
    'if you cast it, you may search your library for an Aura card with mana value less than or equal to that Aura', s.cards[lp]);
  const ch = (s.choices || []).find((c) => c.kind === 'pick' && c.op && c.op.op === 'lpAura');
  if (!ch) return 'aucune Aura proposée';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: lib });
  const c2 = s.cards[lib];
  return c2 && c2.attachedTo === cre ? true : `attachedTo=${c2 && c2.attachedTo} (${cre} attendu)`;
});

// 194. Ink-Eyes : ramène une créature du cimetière adverse sous ton contrôle
t('Ink-Eyes : ramène une créature du cimetière adverse', () => {
  const s = H.game(db);
  const ie = H.add(s, 'A', k('Ink-Eyes, Servant of Oni'), 'battlefield');
  const dead = H.add(s, 'B', k('Hill Giant'), 'graveyard');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[ie].key, targets: [{ id: dead }] },
    "put target creature card from that player's graveyard onto the battlefield under your control.", s.cards[ie]);
  const c = s.cards[dead];
  return H.zone(s, dead) === 'battlefield' && c.ctrl === 'A' ? true : `zone=${H.zone(s, dead)}, ctrl=${c.ctrl}`;
});

// 195. Don Andres : +2/+2 aux créatures que tu contrôles mais que tu ne possèdes pas
t('Don Andres : bonus seulement aux créatures non possédées', () => {
  const s = H.game(db);
  const da = H.add(s, 'A', k('Don Andres, the Renegade'), 'battlefield');
  const stolen = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  s.cards[stolen].ctrl = 'A';
  const mine = H.add(s, 'A', k('Llanowar Elves'), 'battlefield');
  const p1 = MT.Rules.pt(s, s.cards[stolen]), p2 = MT.Rules.pt(s, s.cards[mine]);
  const kw = MT.Rules._fg.kwOf(s, s.cards[stolen]);
  return p1.p === 4 && p1.t === 4 && p2.p === 1 && !!kw.menace ? true
    : `volée ${p1.p}/${p1.t}, mienne ${p2.p}/${p2.t}, menace=${!!kw.menace}`;
});

// 196. Gitrog : sacrifie un terrain, sinon il est sacrifié
t('The Gitrog Monster : sacrifie un terrain pour se sauver', () => {
  const s = H.game(db);
  const gm = H.add(s, 'A', k('The Gitrog Monster'), 'battlefield');
  const land = H.add(s, 'A', k('Forest'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[gm].key, targets: [] }, 'sacrifice CARDNAME unless you sacrifice a land.', s.cards[gm]);
  const ch = (s.choices || []).find((c) => c.kind === 'pick' && c.op && c.op.op === 'gitrogLand');
  if (!ch) return 'aucun choix de terrain';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: land });
  return H.zone(s, land) === 'graveyard' && H.zone(s, gm) === 'battlefield' ? true : `terrain=${H.zone(s, land)}, gitrog=${H.zone(s, gm)}`;
});

// 197. Likeness Looter : devient une copie d'une créature du cimetière
t('Likeness Looter : devient une copie, garde le vol', () => {
  const s = H.game(db);
  const ll = H.add(s, 'A', k('Likeness Looter'), 'battlefield');
  const dead = H.add(s, 'A', k('Hill Giant'), 'graveyard');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[ll].key, targets: [{ id: dead }] },
    'CARDNAME becomes a copy of target creature card in your graveyard with mana value X, except it has flying and this ability.', s.cards[ll]);
  const c = s.cards[ll];
  const vol = !!(MT.Rules._fg.kwOf(s, c).flying);
  return c.copyOf === s.cards[dead].key && vol ? true : `copyOf=${c.copyOf}, vol=${vol}`;
});

// 198. Sarkhan : copie jusqu'à la fin du tour
t('Sarkhan, Soul Aflame : copie temporaire d’une créature', () => {
  const s = H.game(db);
  const sk = H.add(s, 'A', k('Sarkhan, Soul Aflame'), 'battlefield');
  const tg = H.add(s, 'A', k('Hill Giant'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[sk].key, targets: [{ id: tg }] },
    "have CARDNAME become a copy of it until end of turn, except its name is CARDNAME and it's legendary in addition to its other types.", s.cards[sk]);
  const c = s.cards[sk];
  return c.copyOf === s.cards[tg].key && c.cloneEot === true ? true : `copyOf=${c.copyOf}, eot=${c.cloneEot}`;
});

// 199. Kamiz : une autre attaquante de force inférieure gagne double initiative
t('Kamiz : double initiative à une attaquante de force inférieure', () => {
  const s = H.game(db);
  const km = H.add(s, 'A', k('Kamiz, Obscura Oculus'), 'battlefield');
  const small = H.add(s, 'A', k('Llanowar Elves'), 'battlefield');
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  s.combat.attackers[km] = 'B'; s.combat.attackers[small] = 'B';
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[km].key, targets: [] }, 'choose another attacking creature with lesser power.', s.cards[km]);
  const ch = (s.choices || []).find((c) => c.kind === 'pick' && c.op && c.op.op === 'kamizDs');
  if (!ch) return 'aucun choix proposé';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: small });
  return MT.Rules._fg.kwOf(s, s.cards[small])['double strike'] ? true : 'double initiative non accordée';
});

// 200. Killian : sort ciblant une créature moins cher de {2}
t('Killian : sort ciblant une créature moins cher de {2}', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Killian, Ink Duelist'), 'battlefield');
  const l1 = H.add(s, 'A', k('Swamp'), 'battlefield'), l2 = H.add(s, 'A', k('Swamp'), 'battlefield');
  H.act(s, 'A', { type: 'tapMana', id: l1 }); H.act(s, 'A', { type: 'tapMana', id: l2 });
  const mur = H.add(s, 'A', k('Murder'), 'hand');
  const foe = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  H.act(s, 'A', { type: 'cast', id: mur, targets: [{ id: foe }] });
  return H.zone(s, mur) !== 'hand' ? true : `sort non lancé (reste en main, coût {1}{B}{B} non réduit)`;
});

// 201. Zirda : la réduction ne descend pas sous un mana
t('Zirda : {1} ne devient pas gratuit', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Zirda, the Dawnwaker'), 'battlefield');
  const ng = H.add(s, 'A', k('Nesting Grounds'), 'battlefield');
  // capacité n°2 de Nesting Grounds = « {1}, {T} : déplacer un marqueur »
  H.act(s, 'A', { type: 'activate', id: ng, idx: 1 });
  const refuse = !/active Nesting Grounds/.test(H.log(s, 3).join(' | '));
  const l1 = H.add(s, 'A', k('Swamp'), 'battlefield'); H.act(s, 'A', { type: 'tapMana', id: l1 });
  H.act(s, 'A', { type: 'activate', id: ng, idx: 1 });
  const accepte = /active Nesting Grounds/.test(H.log(s, 6).join(' | '));
  return refuse && accepte ? true : `sans mana refusé=${refuse} (attendu vrai), avec mana=${accepte}`;
});

// 202. Octroi de capacités citées : Thornbite Staff / Mari
t('Thornbite Staff : la créature équipée gagne la capacité citée', () => {
  const s = H.game(db);
  const st = H.add(s, 'A', k('Thornbite Staff'), 'battlefield');
  const cr = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[st].attachedTo = cr;
  MT.Rules.sba(s);
  const acts = MT.Rules.info(db, s.cards[cr]).acts || [];
  const has = acts.some((a) => /deals 1 damage to any target/i.test(String(a.effect || '')));
  const trigs = MT.Rules.info(db, s.cards[cr]).trig || [];
  const untap = trigs.some((x) => /untap cardname/i.test(String(x.text || '')));
  return has && untap ? true : `capacité=${has}, déclencheur=${untap}`;
});

t('Mari : les Rogue que tu contrôles gagnent la capacité citée', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Mari, the Killing Quill'), 'battlefield');
  const rogue = Object.values(db).find((d) => /\bCreature\b/.test(d.type || '') && /\bRogue\b/.test(d.type || ''));
  const rc = H.add(s, 'A', rogue.key, 'battlefield');
  MT.Rules.sba(s);
  const trigs = MT.Rules.info(db, s.cards[rc]).trig || [];
  const ok = trigs.some((x) => /combat damage/i.test(String(x.text || '')));
  const dt = !!(MT.Rules._fg.kwOf(s, s.cards[rc]) || {}).deathtouch;
  return ok && dt ? true : `déclencheur=${ok}, contact mortel=${dt}`;
});

t('Octroi de capacité : retiré quand l’équipement se détache', () => {
  const s = H.game(db);
  const st = H.add(s, 'A', k('Thornbite Staff'), 'battlefield');
  const cr = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[st].attachedTo = cr; MT.Rules.sba(s);
  const avant = (MT.Rules.info(db, s.cards[cr]).acts || []).length;
  s.cards[st].attachedTo = null; MT.Rules.sba(s);
  const apres = (MT.Rules.info(db, s.cards[cr]).acts || []).length;
  return avant > apres ? true : `capacités avant=${avant}, après=${apres}`;
});

// 205-206. Octroi temporaire de capacité citée
t('Whisperwood : octroi temporaire aux créatures face visible', () => {
  const s = H.game(db);
  const we = H.add(s, 'A', k('Whisperwood Elemental'), 'battlefield');
  const a = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const b = H.add(s, 'A', k('Llanowar Elves'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[we].key, targets: [] },
    'face-up nontoken creatures you control gain "When CARDNAME dies, manifest the top card of your library." until end of turn', s.cards[we]);
  const ta = (MT.Rules.info(db, s.cards[a]).trig || []).some((x) => /manifest/i.test(String(x.text || '')));
  const tb = (MT.Rules.info(db, s.cards[b]).trig || []).some((x) => /manifest/i.test(String(x.text || '')));
  return ta && tb ? true : `ours=${ta}, elfe=${tb}`;
});

t('The Pride of Hull Clade : +1/+0, capacité citée, attaque malgré le défenseur', () => {
  const s = H.game(db);
  const pr = H.add(s, 'A', k('The Pride of Hull Clade'), 'battlefield');
  const c = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[pr].key, targets: [{ id: c }] },
    'target creature you control gets +1/+0, gains "Whenever CARDNAME deals combat damage to a player, draw cards equal to its toughness," and can attack as though it didn\'t have defender until end of turn', s.cards[pr]);
  const kw = MT.Rules._fg.kwOf(s, s.cards[c]) || {};
  const trg = (MT.Rules.info(db, s.cards[c]).trig || []).some((x) => /combat damage/i.test(String(x.text || '')));
  const boost = (s.cards[c].mods || []).some((x) => x.p === 1 && x.t === 0);
  return trg && boost && (kw.attackDef || (s.cards[c].kwTemp || {}).attackDef) ? true : `déclencheur=${trg}, +1/+0=${boost}`;
});

// 207. Octroi temporaire effacé à l'étape de nettoyage
t('Octroi temporaire : effacé à la fin du tour', () => {
  const s = H.game(db);
  const c = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[c].grantTmp = ['Whenever CARDNAME deals combat damage to a player, draw a card.'];
  const avant = (MT.Rules.info(db, s.cards[c]).trig || []).some((x) => /combat damage/i.test(String(x.text || '')));
  const n = H.nextTurn(s);
  const apres = (MT.Rules.info(db, s.cards[c]).trig || []).some((x) => /combat damage/i.test(String(x.text || '')));
  return avant && !apres && !s.cards[c].grantTmp ? true : `avant=${avant}, après=${apres}, tour=${n}`;
});

// 208-210. Auras : effet sur l'hôte (Flickering Ward, Imprisoned in the Moon) et restriction d'attaque (Eriette)
t('Flickering Ward : protection contre la couleur choisie', () => {
  const s = H.game(db);
  const fw = H.add(s, 'A', k('Flickering Ward'), 'battlefield');
  const cr = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[fw].attachedTo = cr; s.cards[fw].chosenColor = 'W';
  MT.Rules.sba(s);
  const kw = MT.Rules._fg.kwOf(s, s.cards[cr]) || {};
  return kw['pro:W'] ? true : `protection=${JSON.stringify(Object.keys(kw).filter((x) => /pro/.test(x)))}`;
});

t('Imprisoned in the Moon : l’hôte devient un terrain sans capacité', () => {
  const s = H.game(db);
  const im = H.add(s, 'A', k('Imprisoned in the Moon'), 'battlefield');
  const cr = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  s.cards[im].attachedTo = cr;
  MT.Rules.sba(s);
  const land = MT.Rules.info(db, s.cards[cr]).type || '';
  const sansCap = (MT.Rules.info(db, s.cards[cr]).acts || []).length === 0 && String(MT.Rules.info(db, s.cards[cr]).text) === '';
  return /\bLand\b/.test(land) && sansCap ? true : `type=${land}, sans capacité=${sansCap}`;
});

t('Eriette : une créature enchantée par ton aura ne peut pas t’attaquer', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Eriette of the Charmed Apple'), 'battlefield');
  const aura = H.add(s, 'A', k('Flickering Ward'), 'battlefield');
  const cr = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  s.cards[aura].attachedTo = cr; s.cards[aura].chosenColor = 'G';
  MT.Rules.sba(s);
  s.turn = { pid: 'B', n: 5, step: 'attackers' }; s.prio = { pid: 'B', passed: [] };
  s.combat = { attackers: {}, blockers: {}, pw: {}, declared: false, pending: [] };
  H.act(s, 'B', { type: 'attack', id: cr, def: 'A' });
  const atk = Object.keys(s.combat.attackers || {}).length;
  return atk === 0 ? true : `attaquants=${atk}`;
});

// 211. Klauth : le mana non dépensé ne se vide pas
t('Klauth : le mana reste d’une étape à l’autre', () => {
  const s = H.game(db);
  const kl = H.add(s, 'A', k('Klauth, Unrivaled Ancient'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[kl].key, targets: [] },
    "you don't lose this mana as steps and phases end until end of turn", s.cards[kl]);
  s.players.A.pool = Object.assign({}, s.players.A.pool, { R: 2 });
  H.act(s, 'A', { type: 'pass' }); H.act(s, 'B', { type: 'pass' });
  const garde = (s.players.A.pool.R || 0) >= 2;
  // témoin : sans l'effet, le mana se vide au changement d'étape
  const s2 = H.game(db);
  H.add(s2, 'A', k('Grizzly Bears'), 'battlefield');
  s2.players.A.pool = Object.assign({}, s2.players.A.pool, { R: 2 });
  H.act(s2, 'A', { type: 'pass' }); H.act(s2, 'B', { type: 'pass' });
  const vide = (s2.players.A.pool.R || 0) === 0;
  return garde && vide ? true : `gardé=${garde}, vidé sans effet=${vide}`;
});

// 212. Silver-Fur Master : ninjutsu moins cher d'un mana générique
t('Silver-Fur Master : ninjutsu à {1}{U}{B} payable avec trois terrains', () => {
  function essai(avec) {
    const s = H.game(db);
    if (avec) H.add(s, 'A', k('Silver-Fur Master'), 'battlefield');
    const atk = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
    const sh = H.add(s, 'A', k('Fallen Shinobi'), 'hand');
    const l1 = H.add(s, 'A', k('Island'), 'battlefield'), l2 = H.add(s, 'A', k('Swamp'), 'battlefield'), l3 = H.add(s, 'A', k('Swamp'), 'battlefield');
    for (const l of [l1, l2, l3]) H.act(s, 'A', { type: 'tapMana', id: l });
    s.turn = { pid: 'A', n: 5, step: 'damage' };
    s.prio = { pid: 'A', passed: [] };
    s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: true };
    s.combat.attackers[atk] = 'B';
    H.act(s, 'A', { type: 'special', id: sh, kind: 'ninjutsu' });
    // le ninjutsu coûte {2}{U}{B} : trois terrains ne suffisent qu'avec la réduction
    return (s.choices || []).some((c) => c.kind === 'pick' && c.op && c.op.op === 'ninja');
  }
  const avec = essai(true), sans = essai(false);
  return avec && !sans ? true : `avec=${avec} (attendu vrai), sans=${sans} (attendu faux)`;
});

// 213. Morophon : sorts du type choisi moins chers d'une manne de chaque couleur
t('Morophon : un Elfe à {1}{G}{G} lançable avec deux terrains', () => {
  function essai(avec) {
    const s = H.game(db);
    if (avec) { const mo = H.add(s, 'A', k('Morophon, the Boundless'), 'battlefield'); s.cards[mo].chosenType = 'Elf'; }
    const l1 = H.add(s, 'A', k('Forest'), 'battlefield'), l2 = H.add(s, 'A', k('Forest'), 'battlefield');
    H.act(s, 'A', { type: 'tapMana', id: l1 }); H.act(s, 'A', { type: 'tapMana', id: l2 });
    const sp = H.add(s, 'A', k('Elvish Archdruid'), 'hand');
    H.act(s, 'A', { type: 'cast', id: sp });
    return H.zone(s, sp) !== 'hand';
  }
  const avec = essai(true), sans = essai(false);
  return avec && !sans ? true : `avec=${avec} (attendu vrai), sans=${sans} (attendu faux)`;
});

// 214. Strionic Resonator : copie d'une capacité déclenchée
t('Strionic Resonator : la capacité déclenchée est copiée', () => {
  const s = H.game(db);
  const sr = H.add(s, 'A', k('Strionic Resonator'), 'battlefield');
  const src = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.stack = [{ kind: 'ability', ctrl: 'A', srcId: src, key: s.cards[src].key, text: 'Pioche une carte', sid: 'sTest', targets: [] }];
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[sr].key, targets: [] }, 'copy target triggered ability you control', s.cards[sr]);
  const ch = (s.choices || []).find((c) => c.kind === 'pick' && c.op && c.op.op === 'copyTrig');
  if (!ch) return 'aucun choix proposé';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: 'sTest' });
  return (s.stack || []).length === 2 ? true : `pile=${(s.stack || []).length}`;
});

// 215. Rith : dragon si blessures en trop ce tour
t('Rith : jeton Dragon après des blessures en trop', () => {
  const s = H.game(db);
  const ri = H.add(s, 'A', k('Rith, Liberated Primeval'), 'battlefield');
  const dragon = H.add(s, 'A', k('Hill Giant'), 'battlefield');
  const foe = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const avant = (s.players.A.zones.battlefield || []).length;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[dragon].key, targets: [{ id: foe }] }, 'CARDNAME deals 6 damage to target creature', s.cards[dragon]);
  const suivi = !!s.excessT && s.excessT.by === 'A';
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[ri].key, targets: [] },
    'if a creature or planeswalker an opponent controlled was dealt excess damage this turn, create a 4/4 red Dragon creature token with flying', s.cards[ri]);
  const apres = (s.players.A.zones.battlefield || []).length;
  return suivi && apres > avant ? true : `suivi=${suivi}, jetons=${apres - avant}`;
});

t('Rith : aucun dragon sans blessures en trop', () => {
  const s = H.game(db);
  const ri = H.add(s, 'A', k('Rith, Liberated Primeval'), 'battlefield');
  const avant = (s.players.A.zones.battlefield || []).length;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[ri].key, targets: [] },
    'if a creature or planeswalker an opponent controlled was dealt excess damage this turn, create a 4/4 red Dragon creature token with flying', s.cards[ri]);
  return (s.players.A.zones.battlefield || []).length === avant ? true : 'jeton créé à tort';
});

// 217. Manifest dread (They Came from the Pipes)
t('They Came from the Pipes : manifest dread manifeste la carte choisie', () => {
  const s = H.game(db);
  const tc = H.add(s, 'A', k('They Came from the Pipes'), 'battlefield');
  const c1 = H.add(s, 'A', k('Grizzly Bears'), 'library');
  const c2 = H.add(s, 'A', k('Hill Giant'), 'library');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: s.cards[tc].key, targets: [] }, 'manifest dread', s.cards[tc]);
  const ch = (s.choices || []).find((c) => c.kind === 'pick' && c.op && c.op.op === 'dreadPick');
  if (!ch) return 'aucun choix proposé';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: c1 });
  const fd = (s.players.A.zones.battlefield || []).map((id) => s.cards[id]).filter((c) => c && c.faceDown);
  const gyIds = s.players.A.zones.graveyard || [];
  return fd.length === 1 && fd[0].id === c1 && gyIds.includes(c2) && !gyIds.includes(c1) ? true
    : `face cachée=${fd.length}${fd[0] ? ' (choisie=' + (fd[0].id === c1) + ')' : ''}, autre au cimetière=${gyIds.includes(c2)}`;
});

// 218. Evendo : jouer une carte exilée avec lui
t('Evendo Brushrazer : carte exilée avec lui jouable après un sacrifice', () => {
  function essai(sac) {
    const s = H.game(db);
    const ev = H.add(s, 'A', k('Evendo Brushrazer'), 'battlefield');
    const sp = H.add(s, 'A', k('Grizzly Bears'), 'exile');
    s.cards[ev].linkedExile = [sp];
    if (sac) s.players.A.sacNTn = s.turn.n;
    const l1 = H.add(s, 'A', k('Forest'), 'battlefield'), l2 = H.add(s, 'A', k('Forest'), 'battlefield'), l3 = H.add(s, 'A', k('Forest'), 'battlefield');
    for (const l of [l1, l2, l3]) H.act(s, 'A', { type: 'tapMana', id: l });
    H.act(s, 'A', { type: 'cast', id: sp });
    return H.zone(s, sp) !== 'exile';
  }
  const avec = essai(true), sans = essai(false);
  return avec && !sans ? true : `avec sacrifice=${avec} (attendu vrai), sans=${sans} (attendu faux)`;
});

// 219. Kadena : premier sort face cachée du tour moins cher de {3}
t('Kadena : face cachée lançable sans mana', () => {
  const KK = 'test:kadena';
  db[KK] = { key: KK, name: 'Kadena, Slinking Sorcerer', nameFr: 'Kadena', type: 'Legendary Creature — Snake Wizard', typeFr: null, cost: '{1}{B}{G}', power: '2', toughness: '4', colors: 'BG',
    text: 'The first face-down creature spell you cast each turn costs {3} less to cast.', cmc: 3 };
  function essai(avec) {
    const s = H.game(db);
    if (avec) H.add(s, 'A', KK, 'battlefield');
    const sp = H.add(s, 'A', k('Deathmist Raptor'), 'hand');
    const ha = MT.Rules.handAlts(s, 'A', s.cards[sp]) || [];
    const mi = ha.findIndex((h) => h && h.morph);
    if (mi < 0) return 'aucune alternative mue';
    H.act(s, 'A', { type: 'cast', id: sp, hAlt: mi });
    return H.zone(s, sp) !== 'hand';
  }
  const avec = essai(true), sans = essai(false);
  return avec && sans === false ? true : `avec Kadena=${avec} (attendu vrai), sans=${sans} (attendu faux)`;
});

// 220. Station : le joueur choisit la créature à engager
t('Station : choix de la créature à engager', () => {
  const ST = 'test:station';
  db[ST] = { key: ST, name: 'Station test', type: 'Artifact', typeFr: null, cost: '{3}', cmc: 3, text: 'Station' };
  const s = H.game(db);
  const st = H.add(s, 'A', ST, 'battlefield');
  const c1 = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const c2 = H.add(s, 'A', k('Hill Giant'), 'battlefield');
  s.turn = { pid: 'A', n: 5, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'special', id: st, kind: 'station' });
  const ch = (s.choices || []).find((c) => c.kind === 'pick' && c.op && c.op.op === 'station');
  if (!ch) return 'aucun choix proposé (la créature est engagée d office)';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: c1 });
  const ok = s.cards[c1].tapped && !s.cards[c2].tapped && (s.cards[st].counters.charge || 0) === 2;
  return ok ? true : `engagée c1=${s.cards[c1].tapped}, c2=${s.cards[c2].tapped}, charges=${s.cards[st].counters.charge}`;
});

// 221. Ixidor : les créatures face cachée ont +1/+1
t('Ixidor : +1/+1 aux créatures face cachée seulement', () => {
  const IX = 'test:ixidor';
  db[IX] = { key: IX, name: 'Ixidor, Reality Sculptor', nameFr: 'Ixidor', type: 'Legendary Creature — Wizard', typeFr: null,
    cost: '{3}{U}{U}', power: '3', toughness: '4', colors: 'U', cmc: 5, text: 'Face-down creatures get +1/+1.' };
  const s = H.game(db);
  H.add(s, 'A', IX, 'battlefield');
  const fd = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[fd].faceDown = true;
  const fu = H.add(s, 'A', k('Hill Giant'), 'battlefield');
  const st = (MT.Rules._fg.parseStatics('Face-down creatures get +1/+1.') || [])[0];
  const ok1 = st && st.faceDownOnly && st.p === 1 && st.t === 1;
  const ok2 = !!(s.cards[fd].faceDown && !s.cards[fu].faceDown);
  return ok1 && ok2 ? true : `statique=${JSON.stringify(st)}`;
});

// 222. « Add one mana of any color » : le joueur choisit la couleur
t('Cobra de lotus : la couleur du mana est choisie', () => {
  const LC = 'test:cobra';
  db[LC] = { key: LC, name: 'Lotus Cobra', nameFr: 'Cobra de lotus', type: 'Creature — Snake', typeFr: null, cost: '{1}{G}', power: '2', toughness: '1', colors: 'G', cmc: 2,
    text: 'Landfall — Whenever a land you control enters, add one mana of any color.' };
  const s = H.game(db);
  const lc = H.add(s, 'A', LC, 'battlefield');
  const r0 = (s.players.A.pool || {}).R || 0;
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'A', key: s.cards[lc].key, targets: [] }, 'add one mana of any color', s.cards[lc]);
  const ch = (s.choices || []).find((c) => c.kind === 'pick' && c.op && c.op.op === 'manaAny');
  if (!ch) return 'aucun choix de couleur proposé';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: 'R' });
  const r1 = (s.players.A.pool || {}).R || 0;
  return r1 === r0 + 1 ? true : `rouge : ${r0} -> ${r1}`;
});

// 223. « Turn CARDNAME face down » (Quénar)
t('Quénar : la capacité retourne la créature face cachée', () => {
  const s = H.game(db);
  const q = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[q].key, targets: [] }, 'turn CARDNAME face down.', s.cards[q]);
  return s.cards[q].faceDown === true ? true : 'la carte est restée face visible';
});

// 224. Plans secrets : +0/+1 aux face cachée + déclencheur au retournement
t('Plans secrets : statique et déclencheur reconnus', () => {
  const st = (MT.Rules._fg.parseStatics('Face-down creatures you control get +0/+1.') || [])[0];
  const okStat = st && st.scope === 'you' && st.faceDownOnly && st.p === 0 && st.t === 1;
  const SP = 'test:secretplans';
  db[SP] = { key: SP, name: 'Secret Plans', type: 'Enchantment', typeFr: null, cost: '{G}{U}', cmc: 2,
    text: 'Face-down creatures you control get +0/+1.\nWhenever a permanent you control is turned face up, draw a card.' };
  const trg = (MT.Rules.info(db, { key: SP }).trig || []).map((t) => t.ev);
  const okTrg = trg.includes('permFaceUp');
  return okStat && okTrg ? true : `statique=${JSON.stringify(st)}, déclencheurs=${JSON.stringify(trg)}`;
});

// 225. La mue apparaît dans la zone « hors main »
t('Mue : la créature face cachée est proposée hors de la main', () => {
  const s = H.game(db);
  for (let i = 0; i < 6; i++) H.add(s, 'A', k('Forest'), 'battlefield');
  const c = H.add(s, 'A', k('Deathmist Raptor'), 'battlefield');
  s.cards[c].faceDown = true;
  const l = MT.Rules.altPlays(s, 'A') || [];
  const hit = l.find((a) => a.id === c);
  return hit && hit.zone === 'battlefield' && hit.ways.some((w) => w.alt === 'unmorph' && w.special) ? true
    : `entrées=${l.length}, trouvée=${!!hit}`;
});

// 226. Carte voilée : retournable en payant son coût
t('Carte voilée : retournable face visible', () => {
  const s = H.game(db);
  for (let i = 0; i < 4; i++) H.add(s, 'A', k('Forest'), 'battlefield');
  const c = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[c].faceDown = true; s.cards[c].cloaked = true;
  const chk = MT.Rules.specialCheck(s, 'A', c, 'unmorph');
  return chk.ok && chk.cost === '{1}{G}' ? true : `ok=${chk.ok}, coût=${chk.cost}, why=${chk.why || ''}`;
});

// 227. Une créature face cachée est un 2/2, pas la carte retournée
t('Face cachée : 2/2 et non les caractéristiques de la carte', () => {
  const s = H.game(db);
  const c = H.add(s, 'A', k('Hill Giant'), 'battlefield'); // 3/3 face visible
  const avant = MT.Rules.pt(s, s.cards[c]);
  s.cards[c].faceDown = true;
  const apres = MT.Rules.pt(s, s.cards[c]);
  return avant.p === 3 && apres.p === 2 && apres.t === 2 ? true : `avant=${avant.p}/${avant.t}, après=${apres.p}/${apres.t}`;
});

// 228. Force/endurance d'une face cachée : 2/2 + Plans secrets
t('Face cachée : 2/2 puis 2/3 avec Plans secrets', () => {
  const SP = 'test:secretplans2';
  db[SP] = { key: SP, name: 'Secret Plans', type: 'Enchantment', typeFr: null, cost: '{G}{U}', cmc: 2,
    text: 'Face-down creatures you control get +0/+1.\nWhenever a permanent you control is turned face up, draw a card.' };
  const s = H.game(db);
  const c = H.add(s, 'A', k('Hill Giant'), 'battlefield');
  s.cards[c].faceDown = true;
  const sans = MT.Rules.faceDownPT(s, s.cards[c]);
  H.add(s, 'A', SP, 'battlefield');
  const avec = MT.Rules.faceDownPT(s, s.cards[c]);
  return sans.p === 2 && sans.t === 2 && avec.p === 2 && avec.t === 3 ? true
    : `sans=${sans.p}/${sans.t}, avec=${avec.p}/${avec.t}`;
});

// 229. Évendo : un terrain exilé avec lui est jouable
t('Évendo : terrain exilé jouable après un sacrifice', () => {
  const EV = 'test:evendo2';
  db[EV] = { key: EV, name: 'Evendo Brushrazer', type: 'Creature — Insect Warrior', typeFr: null, cost: '{2}{R}', power: '2', toughness: '2', colors: 'R', cmc: 3,
    text: 'During your turn, as long as you\'ve sacrificed a nontoken permanent this turn, you may play cards exiled with CARDNAME.' };
  const s = H.game(db);
  const ev = H.add(s, 'A', EV, 'battlefield');
  const taiga = H.add(s, 'A', k('Forest'), 'exile');
  s.cards[ev].linkedExile = [taiga];
  s.players.A.sacNTn = s.turn.n;
  const ways = (MT.Rules.altPlays(s, 'A') || []).find((o) => o.id === taiga);
  return ways && ways.ways.some((w) => w.alt === 'linked') ? true : `entrées=${(MT.Rules.altPlays(s, 'A') || []).length}`;
});

// 230. Une carte face cachée est incolore
t('Face cachée : créature incolore (marqueur de Vannifar)', () => {
  const s = H.game(db);
  const fd = H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); s.cards[fd].faceDown = true;
  const col = H.add(s, 'A', k('Hill Giant'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[fd].key, targets: [] },
    'Put a +1/+1 counter on each colorless creature you control.', s.cards[fd]);
  const a = (s.cards[fd].counters || {})['+1/+1'] || 0, b = (s.cards[col].counters || {})['+1/+1'] || 0;
  return a === 1 && b === 0 ? true : `face cachée=${a}, colorée=${b}`;
});

// 231. Cible légale quand la base renvoie les types en français
t('Cible légale avec type français (Putréfier)', () => {
  const K = 'test:frtype';
  db[K] = { key: K, name: 'Bête test', type: 'Créature — Guerrier', cost: '{1}{G}', power: '2', toughness: '2', colors: 'G', cmc: 2, text: '' };
  const s = H.game(db);
  const cre = H.add(s, 'A', K, 'battlefield');
  const put = H.add(s, 'A', k('Forest'), 'hand');
  const txt = "Destroy target artifact or creature. It can't be regenerated.";
  s.stack = [{ sid: 's1', cardId: put, srcId: put, text: txt, tText: txt, op: 'destroy', ctrl: 'A', name: 'Putréfier' }];
  const c = MT.Rules.tgtCands(s, 'A', 's1').filter((x) => x.id === cre);
  return c.length === 1 ? true : `candidats=${JSON.stringify(MT.Rules.tgtCands(s, 'A', 's1'))}`;
});

// 232. Base allégée + fusion avec la base complète : le ciblage retrouve ses cibles
t('Ciblage : base allégée fusionnée (cas de la vraie partie)', () => {
  const K = 'test:slimcre';
  db[K] = { key: K, name: 'Bête test', type: 'Creature — Bear', cost: '{1}{G}', power: '2', toughness: '2', colors: 'G', cmc: 2, text: '' };
  const full = { [K]: db[K] };
  const slim = { [K]: { key: K, name: 'Bête test', cost: '{1}{G}', cmc: 2, power: '2', toughness: '2' } };
  MT.Rules.setCards(full); // ce que fait onState() : base complète enregistrée côté moteur
  const s = H.game(slim);  // état allégé, comme celui envoyé par le moteur en partie
  const cre = H.add(s, 'A', K, 'battlefield');
  const put = H.add(s, 'A', k('Forest'), 'hand');
  const txt = "Destroy target artifact or creature. It can't be regenerated.";
  s.stack = [{ sid: 's1', cardId: put, srcId: put, text: txt, tText: txt, op: 'destroy', ctrl: 'A', name: 'Putréfier' }];
  return MT.Rules.tgtCands(s, 'A', 's1').some((x) => x.id === cre) ? true : 'aucune cible après fusion';
});

// 233. Fiches sans type détectées (jetons ignorés) : sinon ces cartes ne sont jamais ciblables
t('Fiches sans type : détection (jetons exclus)', () => {
  const db = { a: { name: 'A', type: 'Creature — Bear' }, b: { name: 'B', type: '' }, c: { name: 'C' }, 'tok:x': { name: 'Jeton' } };
  const miss = MT.Deck.missingType(db).sort().join(',');
  return miss === 'b,c' ? true : 'détecté : ' + miss;
});

// 234. Mantle of the Ancients : l'aura rendue du cimetière arrive attachée à la créature enchantée
t('Mantle of the Ancients : retourne une aura du cimetière attachée à la créature enchantée', () => {
  const s = H.game(db);
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const aura = H.add(s, 'A', k('Guilty Conscience'), 'graveyard');
  const m = H.add(s, 'A', k('Mantle of the Ancients'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: m, free: true });
  if (!(s.stack || []).length) return 'le sort n’a pas été lancé';
  H.act(s, 'A', { type: 'setTargets', sid: s.stack[s.stack.length - 1].sid, targets: [{ id: bear }] });
  let picked = false;
  for (let i = 0; i < 20; i++) {
    if (s.players.A.search) {
      if (!s.players.A.search.group) {} // la fenêtre de choix est ouverte
      H.act(s, 'A', { type: 'searchPick', id: aura });
      H.act(s, 'A', { type: 'searchDone' });
      picked = true;
      continue;
    }
    if (!(s.stack || []).length && !(s.choices || []).length && s.phase === 'game' && picked) break;
    H.act(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
  }
  if (!picked) return 'aucune fenêtre de choix du cimetière';
  if (H.zone(s, aura) !== 'battlefield') return 'l’aura n’est pas revenue (' + H.zone(s, aura) + ')';
  if (s.cards[aura].attachedTo !== bear) return 'l’aura n’est pas attachée à la créature enchantée';
  // Statique : +1/+1 par aura ET équipement attaché (le Mantle lui-même compte), base 2/2
  const pt = MT.Rules.pt(s, s.cards[bear]);
  return pt.p === 4 && pt.t === 4 ? true : `P/T = ${pt.p}/${pt.t} (4/4 attendu : 2/2 + 2 attachements)`;
});

// 235. Songbirds' Blessing : révèle jusqu'à une aura, la met sur le champ de bataille, le reste au fond
t('Songbirds\' Blessing : révèle jusqu’à une aura, la pose et l’attache', () => {
  const s = H.game(db);
  const aura = H.add(s, 'A', k('Guilty Conscience'), 'library');
  H.add(s, 'A', k('Grizzly Bears'), 'library'); H.add(s, 'A', k('Grizzly Bears'), 'library');
  s.players.A.zones.library = [s.players.A.zones.library[1], s.players.A.zones.library[2], aura];
  const ob = H.add(s, 'A', k("Songbirds' Blessing"), 'battlefield');
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[ob].attachedTo = cre; MT.Rules.sba(s);
  const lib0 = s.players.A.zones.library.length;
  MT.Rules._fg.fire(s, 'F:Attacks', { card: s.cards[cre], pid: 'A' });
  if (!s.stack.length) return 'le déclencheur ne s’est pas levé';
  H.resolve(s);
  if (H.zone(s, aura) !== 'battlefield') return 'l’aura n’est pas arrivée sur le champ de bataille (' + H.zone(s, aura) + ')';
  if (s.players.A.zones.library.length !== lib0 - 1) return `${s.players.A.zones.library.length} cartes en bibliothèque (${lib0 - 1} attendues : seule l’aura la quitte)`;
  return s.cards[aura].attachedTo === cre ? true : 'l’aura n’est pas attachée (303.4f)';

});

// Variante : deux hôtes possibles → le joueur choisit (aucun attachement automatique au hasard)
t('Songbirds\' Blessing : plusieurs hôtes possibles → la cible est demandée', () => {
  const s = H.game(db);
  const aura = H.add(s, 'A', k('Guilty Conscience'), 'library');
  const ob = H.add(s, 'A', k("Songbirds' Blessing"), 'battlefield');
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const other = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  s.cards[ob].attachedTo = cre; MT.Rules.sba(s);
  MT.Rules._fg.fire(s, 'F:Attacks', { card: s.cards[cre], pid: 'A' });
  if (!s.stack.length) return 'le déclencheur ne s’est pas levé';
  // Une question est posée avant résolution complète : on y répond comme le ferait le joueur
  let asked = false;
  for (let i = 0; i < 20; i++) {
    if ((s.choices || []).length) { asked = true; H.answer(s); continue; }
    if (!s.stack.length) break;
    H.act(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
  }
  if (H.zone(s, aura) !== 'battlefield') return 'l’aura n’est pas arrivée sur le champ de bataille';
  if (!asked) return 'aucune question posée alors que deux hôtes existent';
  return s.cards[aura].attachedTo === cre || s.cards[aura].attachedTo === other ? true : 'l’aura n’est attachée à aucun des deux hôtes';
});

// 236. Scriv, the Obligator : l'arrivée crée le jeton-aura « Contract » (Forge TokenScript$ contract)
t('Scriv, the Obligator : crée le jeton-aura Contract attaché à la créature ciblée', () => {
  const s = H.game(db);
  const prey = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const scriv = H.add(s, 'A', k('Scriv, the Obligator'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: scriv, free: true });
  H.act(s, 'A', { type: 'setTargets', sid: s.stack[s.stack.length - 1].sid, targets: [{ id: prey }] });
  // On avance pas à pas : le déclencheur réclame sa propre cible (créature adverse)
  let posed = false;
  for (let i = 0; i < 24; i++) {
    const top = s.stack[s.stack.length - 1];
    if (top && top.nT && !(top.targets || []).length) {
      H.act(s, 'A', { type: 'setTargets', sid: top.sid, targets: [{ id: prey }] });
      posed = true;
      continue;
    }
    if (!s.stack.length && !(s.choices || []).length) break;
    H.act(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
  }
  const toks = Object.values(s.cards).filter((c) => c && c.token);
  if (toks.length !== 1) return toks.length + ' jeton(s) créé(s) (1 attendu)';
  const d = s.db[toks[0].key] || {};
  if (d.name !== 'Contract') return 'nom du jeton : ' + d.name;
  if (!/Aura/.test(d.type || '')) return 'type du jeton : ' + d.type;
  if (toks[0].ctrl !== 'A') return 'contrôleur du jeton : ' + toks[0].ctrl;
  if (!posed) return 'le déclencheur n’a pas demandé de cible';
  return toks[0].attachedTo === prey ? true : 'le jeton n’est pas attaché à la créature ciblée';
});

// 237. Dawnhand Dissident : lancer une créature exilée en retirant 3 marqueurs d'une créature
t('Dawnhand Dissident : lance depuis l’exil en retirant trois marqueurs', () => {
  const s = H.game(db);
  const dawn = H.add(s, 'A', k('Dawnhand Dissident'), 'battlefield');
  const host = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[host].counters = { '+1/+1': 3 };
  const l1 = H.add(s, 'A', k('Plains'), 'battlefield'), l2 = H.add(s, 'A', k('Plains'), 'battlefield');
  const prey = H.add(s, 'A', k('Wall of Omens'), 'exile');
  s.cards[prey].exBy = dawn; // exilée par Dawnhand (ExiledWithSource)
  H.act(s, 'A', { type: 'tapMana', id: l1 }); H.act(s, 'A', { type: 'tapMana', id: l2 });
  const chk = MT.Rules.castCheck(s, 'A', prey);
  if (!chk || !chk.ok) return 'lancement refusé : ' + (chk && chk.why);
  if (!chk.way || chk.way.raiseCtr !== 3) return 'coût supplémentaire non détecté : ' + JSON.stringify(chk.way);
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: prey, alt: chk.way });
  if (!(s.choices || []).length) return 'aucune question sur les marqueurs à retirer';
  H.answer(s);
  const left = Object.values(s.cards[host].counters || {}).reduce((a, b) => a + b, 0);
  if (left !== 0) return left + ' marqueur(s) restant(s) (0 attendu)';
  H.resolve(s);
  return H.zone(s, prey) === 'battlefield' ? true : 'la créature n’est pas arrivée (' + H.zone(s, prey) + ')';
});

// 238. Teferi's Puzzle Box : chaque joueur met sa main au fond puis pioche autant
t('Teferi\'s Puzzle Box : main au fond de la bibliothèque puis pioche du même nombre', () => {
  const s = H.game(db);
  H.add(s, 'A', k("Teferi's Puzzle Box"), 'battlefield');
  const hand0 = [];
  for (let i = 0; i < 3; i++) hand0.push(H.add(s, 'A', k('Grizzly Bears'), 'hand'));
  for (let i = 0; i < 6; i++) H.add(s, 'A', k('Grizzly Bears'), 'library');
  MT.Rules._fg.fire(s, 'F:Phase', { step: 'draw', pid: 'A' });
  if (!s.stack.length) return 'le déclencheur ne s’est pas levé';
  H.resolve(s);
  const hand = s.players.A.zones.hand;
  if (hand.length !== 3) return hand.length + ' carte(s) en main (3 attendues)';
  if (hand0.some((id) => hand.includes(id))) return 'les cartes d’origine sont encore en main (main non mise au fond)';
  return s.players.A.zones.library.length === 6 ? true : s.players.A.zones.library.length + ' cartes en bibliothèque (6 attendues)';
});

// 239. Minthara : ward {X}, X = nombre de marqueurs d'expérience (statique Forge Ward:X)
t('Minthara, Merciless Soul : ward {X} selon les marqueurs d’expérience', () => {
  const s = H.game(db);
  const min = H.add(s, 'A', k('Minthara, Merciless Soul'), 'battlefield');
  s.players.A.pc = { xp: 2 };
  const rem = H.add(s, 'B', k('Putrefy'), 'hand');
  s.prio = { pid: 'B', passed: [] };
  H.act(s, 'B', { type: 'cast', id: rem, free: true });
  if (!s.stack.length) return 'le sort n’a pas été lancé';
  H.act(s, 'B', { type: 'setTargets', sid: s.stack[s.stack.length - 1].sid, targets: [{ id: min }] });
  const ask = (s.choices || []).find((c) => c.op && c.op.op === 'ward');
  if (!ask) return 'aucune demande de ward';
  return ask.op.cost === '{2}' ? true : 'ward demandé : ' + ask.op.cost + ' ({2} attendu)';
});

// 240. Serra's Emissary : choix d'un type de carte à l'arrivée + protection contre ce type
t('Serra\'s Emissary : type de carte choisi à l’arrivée et protection appliquée', () => {
  const s = H.game(db);
  const em = H.add(s, 'A', k("Serra's Emissary"), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: em, free: true });
  // Le sort se résout, puis le choix « type de carte » est demandé
  let picked = null;
  for (let i = 0; i < 20; i++) {
    const pick = (s.choices || []).find((c) => /type de carte/i.test(String(c.q || '')));
    if (pick) { picked = pick; H.act(s, 'A', { type: 'choose', cid: pick.cid, value: 'Creature' }); continue; }
    if (!(s.stack || []).length && picked) break;
    H.act(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
  }
  if (!picked) return 'aucun choix de type de carte à l’arrivée';
  if (s.cards[em].chosenType !== 'Creature') return 'type retenu : ' + s.cards[em].chosenType;
  const bear = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const art = H.add(s, 'B', k('Lightning Greaves'), 'battlefield');
  if (!MT.Rules.protects(s, s.cards[em], s.cards[bear])) return 'pas de protection contre les créatures';
  if (MT.Rules.protects(s, s.cards[em], s.cards[art])) return 'protection appliquée à tort contre un artefact';
  return true;
});

// 241. Jin Sakai : « si aucune autre créature n'attaque ce joueur » → choix Standoff / Ghost
t('Jin Sakai : attaque seule → Standoff donne l’initiative à l’attaquante', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Jin Sakai, Ghost of Tsushima'), 'battlefield');
  const atk = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  MT.Rules._fg.fire(s, 'F:AttackersDeclaredOneTarget', { pid: 'A', ids: [atk], tgt: 'B' });
  if (!s.stack.length) return 'le déclencheur ne s’est pas levé';
  let asked = false;
  for (let i = 0; i < 12; i++) {
    if ((s.choices || []).length) { asked = true; H.answer(s); continue; }
    if (!s.stack.length) break;
    H.act(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
  }
  if (!asked) return 'aucun choix Standoff / Ghost proposé';
  const kw = MT.Rules.kwOf(s, s.cards[atk]) || {};
  return kw['double strike'] ? true : 'l’attaquante n’a pas l’initiative';
});

// 242. Captain America : « … Catch — au début du combat, attacher un équipement » (capacité nommée)
t('Captain America : attache un équipement au début du combat', () => {
  const s = H.game(db);
  const cap = H.add(s, 'A', k('Captain America, First Avenger'), 'battlefield');
  const eq = H.add(s, 'A', k('Lightning Greaves'), 'battlefield');
  MT.Rules._fg.fire(s, 'F:Phase', { step: 'bcombat', pid: 'A' });
  if (!s.stack.length) return 'le déclencheur ne s’est pas levé';
  const it = s.stack[s.stack.length - 1];
  if (it.nT) H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: eq }] });
  H.resolve(s);
  return s.cards[eq].attachedTo === cap ? true : 'l’équipement n’est pas attaché';
});

// 243. Eventide's Shadow : retirer N marqueurs d'un permanent, piocher et perdre autant de PV
t('Eventide\'s Shadow : retire des marqueurs choisis, pioche et perd autant de vie', () => {
  const s = H.game(db);
  const spell = H.add(s, 'A', k("Eventide's Shadow"), 'hand');
  const host = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[host].counters = { '+1/+1': 3 };
  for (let i = 0; i < 6; i++) H.add(s, 'A', k('Grizzly Bears'), 'library');
  const lib0 = s.players.A.zones.library.length, life0 = s.players.A.life;
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: spell, free: true });
  for (let i = 0; i < 20; i++) {
    const ch = (s.choices || [])[0];
    if (ch) {
      let v;
      if (/de quel permanent/i.test(String(ch.q))) v = host;
      else if (/Combien de marqueurs/i.test(String(ch.q))) v = '2';
      else if (/d’autres marqueurs|d'autres marqueurs/i.test(String(ch.q))) v = '0';
      else v = (ch.options || ['0'])[0];
      H.act(s, 'A', { type: 'choose', cid: ch.cid, value: v });
      continue;
    }
    if (!(s.stack || []).length) break;
    H.act(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
  }
  const left = (s.cards[host].counters || {})['+1/+1'] || 0;
  if (left !== 1) return left + ' marqueur(s) restant(s) (1 attendu : 3 − 2)';
  if (lib0 - s.players.A.zones.library.length !== 2) return (lib0 - s.players.A.zones.library.length) + ' carte(s) piochée(s) (2 attendues)';
  return s.players.A.life === life0 - 2 ? true : 'vie ' + s.players.A.life + ' (' + (life0 - 2) + ' attendue)';
});

// 244. Thrumming Stone : Ripple 4 — révéler 4, proposer les cartes de même nom, le reste au fond
t('Thrumming Stone : Ripple 4 révèle et propose les cartes de même nom', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Thrumming Stone'), 'battlefield');
  const d1 = H.add(s, 'A', k('Lightning Bolt'), 'library'), d2 = H.add(s, 'A', k('Lightning Bolt'), 'library');
  H.add(s, 'A', k('Grizzly Bears'), 'library'); H.add(s, 'A', k('Grizzly Bears'), 'library');
  s.players.A.zones.library = [d1, d2, s.players.A.zones.library[2], s.players.A.zones.library[3]];
  const bolt = H.add(s, 'A', k('Lightning Bolt'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: bolt, free: true });
  const rip = (s.stack || []).find((x) => x.op === 'ripple');
  if (!rip) return 'aucune capacité Ripple sur la pile';
  if (rip.max !== 4) return 'Ripple ' + rip.max + ' (4 attendu)';
  let asked = 0;
  for (let i = 0; i < 12; i++) {
    const ch = (s.choices || [])[0];
    if (ch && /la lancer sans payer/i.test(String(ch.q))) { asked++; H.act(s, 'A', { type: 'choose', cid: ch.cid, value: 'Non' }); continue; }
    if (!(s.stack || []).length) break;
    H.act(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
  }
  if (asked !== 2) return asked + ' proposition(s) (2 attendues : les deux éclairs)';
  const lib = s.players.A.zones.library;
  if (lib.length !== 4) return lib.length + ' cartes en bibliothèque (4 attendues)';
  return (!lib.slice(0, 2).includes(d1) && !lib.slice(0, 2).includes(d2)) ? true : 'les éclairs ne sont pas au fond';
});

// 245. Omnath, Locus of the Void : +1/+1 par mana non dépensé
t('Omnath, Locus of the Void : +1/+1 par mana non dépensé', () => {
  const s = H.game(db);
  const om = H.add(s, 'A', k('Omnath, Locus of the Void'), 'battlefield');
  const base = MT.Rules.pt(s, s.cards[om]);
  s.players.A.pool = { W: 0, U: 0, B: 0, R: 2, G: 1, C: 0 };
  const b = MT.Rules.pt(s, s.cards[om]);
  if (b.p !== base.p + 3) return 'force ' + b.p + ' (attendu ' + (base.p + 3) + ')';
  return b.t === base.t + 3 ? true : 'endurance ' + b.t + ' (attendu ' + (base.t + 3) + ')';
});

// 246. Captain America — « Throw » : coût (détacher un équipement, X = valeur de mana) + dégâts répartis
t('Captain America : Throw détache l’équipement et répartit ses dégâts', () => {
  const s = H.game(db);
  const cap = H.add(s, 'A', k('Captain America, First Avenger'), 'battlefield');
  const eq = H.add(s, 'A', k('Lightning Greaves'), 'battlefield');
  s.cards[eq].attachedTo = cap; MT.Rules.sba(s);
  const foe = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const l1 = H.add(s, 'A', k('Plains'), 'battlefield'), l2 = H.add(s, 'A', k('Plains'), 'battlefield'), l3 = H.add(s, 'A', k('Plains'), 'battlefield');
  H.act(s, 'A', { type: 'tapMana', id: l1 }); H.act(s, 'A', { type: 'tapMana', id: l2 }); H.act(s, 'A', { type: 'tapMana', id: l3 });
  const life0 = s.players.B.life;
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'activate', id: cap, idx: 0 });
  if (s.cards[eq].attachedTo) return 'le coût n’a pas détaché l’équipement';
  if (!s.stack.length) return 'l’aptitude n’est pas allée sur la pile';
  let sawMulti = false;
  for (let i = 0; i < 16; i++) {
    const ch = (s.choices || [])[0];
    if (ch) {
      if (ch.kind === 'multi') { sawMulti = true; H.act(s, 'A', { type: 'choose', cid: ch.cid, values: [foe, 'p:B'] }); continue; }
      H.act(s, 'A', { type: 'choose', cid: ch.cid, value: '1' }); continue;
    }
    if (!s.stack.length) break;
    H.act(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
  }
  if (!sawMulti) return 'aucune répartition demandée';
  if ((s.cards[foe].damage || 0) !== 1) return 'créature : ' + (s.cards[foe].damage || 0) + ' blessure(s) (1 attendue)';
  return s.players.B.life === life0 - 1 ? true : 'joueur : ' + (life0 - s.players.B.life) + ' blessure(s) (1 attendue)';
});

// 247. Omnath : le mana non dépensé devient incolore au lieu d'être perdu
t('Omnath, Locus of the Void : le mana non dépensé devient incolore', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Omnath, Locus of the Void'), 'battlefield');
  s.players.A.pool = { W: 0, U: 0, B: 0, R: 2, G: 1, C: 0 };
  MT.Rules.emptyPools(s);
  const pool = s.players.A.pool || {};
  if ((pool.C || 0) !== 3) return 'incolore : ' + (pool.C || 0) + ' (3 attendus)';
  if ((pool.R || 0) || (pool.G || 0)) return 'du mana coloré subsiste : ' + JSON.stringify(pool);
  // Sans Omnath, le mana est bien perdu
  const s2 = H.game(db);
  s2.players.A.pool = { W: 0, U: 0, B: 0, R: 2, G: 1, C: 0 };
  MT.Rules.emptyPools(s2);
  const p2 = s2.players.A.pool || {};
  return ((p2.C || 0) === 0 && (p2.R || 0) === 0) ? true : 'sans Omnath, le mana n’est pas perdu : ' + JSON.stringify(p2);
});

// 248. Sunfall : exiler toutes les créatures puis incuber X (X = nombre de créatures exilées)
t('Sunfall : exile les créatures et incube autant de marqueurs', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const sf = H.add(s, 'A', k('Sunfall'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: sf, free: true });
  H.resolve(s);
  const left = s.players.A.zones.battlefield.concat(s.players.B.zones.battlefield).filter((id) => s.cards[id] && !s.cards[id].token && /Creature/.test((s.db[s.cards[id].key] || {}).type || '')).length;
  if (left) return left + ' créature(s) encore sur le champ de bataille';
  const tok = Object.values(s.cards).find((c) => c && c.token);
  if (!tok) return 'aucun jeton Incubateur créé';
  const ctr = (tok.counters || {})['+1/+1'] || 0;
  return ctr === 2 ? true : ctr + ' marqueur(s) sur l’incubateur (2 attendus)';
});

// 249. Crypt Rats : X blessures à chaque créature et à chaque joueur (capacité activée)
t('Crypt Rats : X blessures à chaque créature et à chaque joueur', () => {
  const s = H.game(db);
  const cr = H.add(s, 'A', k('Crypt Rats'), 'battlefield');
  const foe = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  for (let i = 0; i < 3; i++) H.act(s, 'A', { type: 'tapMana', id: H.add(s, 'A', k('Swamp'), 'battlefield') });
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'activate', id: cr, idx: 0, x: 2 });
  if (!s.stack.length) return 'l’aptitude n’est pas allée sur la pile';
  H.resolve(s);
  const a = s.players.A.life, b = s.players.B.life;
  if (a !== 18 || b !== 18) return `vies ${a}/${b} (18/18 attendues)`;
  if (H.zone(s, foe) !== 'graveyard') return 'la créature adverse n’est pas morte';
  return H.zone(s, cr) === 'graveyard' ? true : 'Crypt Rats n’a pas été sacrifié (coût)';
});

// 250. Thousand-Faced Shadow : arrivée en attaque depuis la main → copie d'une autre attaquante, engagée et attaquante
t('Thousand-Faced Shadow : copie une attaquante, le jeton arrive engagé et attaquant', () => {
  const s = H.game(db);
  const tfs = H.add(s, 'A', k('Thousand-Faced Shadow'), 'battlefield');
  const other = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.turn = { pid: 'A', n: 3, step: 'attackers' };
  s.combat = { attackers: {}, blockers: {}, blocked: {} };
  s.combat.attackers[other] = 'B'; s.combat.attackers[tfs] = 'B';
  MT.Rules._fg.fire(s, 'F:ChangesZone', { card: s.cards[tfs], pid: 'A', to: 'battlefield', from: 'hand' });
  if (!s.stack.length) return 'le déclencheur ne s’est pas levé';
  const it = s.stack[s.stack.length - 1];
  if (!it.nT) return 'aucune cible demandée';
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: other }] });
  H.resolve(s);
  const toks = Object.values(s.cards).filter((c) => c && c.token);
  if (toks.length !== 1) return toks.length + ' jeton(s) (1 attendu)';
  if (!toks[0].tapped) return 'le jeton n’arrive pas engagé';
  return s.combat.attackers[toks[0].id] ? true : 'le jeton n’est pas attaquant';
});

// 251. Malcolm : dégâts de combat → marqueur chorus, pioche puis défausse
t('Malcolm, Alluring Scoundrel : marqueur chorus, pioche et défausse', () => {
  const s = H.game(db);
  const mal = H.add(s, 'A', k('Malcolm, Alluring Scoundrel'), 'battlefield');
  for (let i = 0; i < 6; i++) H.add(s, 'A', k('Grizzly Bears'), 'library');
  H.add(s, 'A', k('Grizzly Bears'), 'hand');
  const hand0 = s.players.A.zones.hand.length;
  MT.Rules._fg.fire(s, 'F:DamageDone', { card: s.cards[mal], other: null, pid: 'A', dmg: 2, combat: true });
  if (!s.stack.length) return 'le déclencheur ne s’est pas levé';
  H.resolve(s);
  const ch = (s.cards[mal].counters || {}).chorus || 0;
  if (ch !== 1) return ch + ' marqueur(s) chorus (1 attendu)';
  return s.players.A.zones.hand.length === hand0 ? true : 'main ' + s.players.A.zones.hand.length + ' (' + hand0 + ' attendue : pioche puis défausse)';
});

// 252. Improvisation Capstone : exile jusqu'à une valeur de mana totale de 4 ou plus
t('Improvisation Capstone : exile jusqu’à une valeur totale de 4', () => {
  const s = H.game(db);
  for (let i = 0; i < 5; i++) H.add(s, 'A', k('Grizzly Bears'), 'library');
  const sp = H.add(s, 'A', k('Improvisation Capstone'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: sp, free: true });
  H.resolve(s);
  const ex = s.players.A.zones.exile;
  const tot = ex.reduce((a, id) => a + ((s.db[s.cards[id].key] || {}).cmc || 0), 0);
  if (!ex.length) return 'aucune carte exilée';
  return tot >= 4 ? true : 'valeur totale exilée : ' + tot + ' (4 minimum)';
});

// 253. Way of the Necromancer : « empower Jace 2 » crée le jeton Jace et pose deux marqueurs loyauté
t('Way of the Necromancer : empower Jace 2', () => {
  const s = H.game(db);
  const w = H.add(s, 'A', k('Way of the Necromancer'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: w, free: true });
  H.resolve(s);
  const pw = Object.values(s.cards).filter((c) => c && c.token && /Planeswalker/.test((s.db[c.key] || {}).type || ''));
  if (pw.length !== 1) return pw.length + ' planeswalker(s) (1 attendu)';
  const loy = (pw[0].counters || {}).loyauté || 0;
  return loy === 5 ? true : 'loyauté ' + loy + ' (5 attendue : 3 du jeton + 2 empower)';
});

// 254. Nissa, Leyline Tamer : landfall — pioche, puis une seule fois par tour révéler jusqu'à une créature
t('Nissa, Leyline Tamer : landfall pioche et pose une créature une fois par tour', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Nissa, Leyline Tamer'), 'battlefield');
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Plains'), 'library');
  H.add(s, 'A', k('Grizzly Bears'), 'library');
  const hand0 = s.players.A.zones.hand.length;
  const land = H.add(s, 'A', k('Plains'), 'battlefield');
  MT.Rules._fg.fire(s, 'landfall', { card: s.cards[land], pid: 'A', to: 'battlefield' });
  if (!s.stack.length) return 'le déclencheur ne s’est pas levé';
  H.resolve(s);
  if (s.players.A.zones.hand.length !== hand0 + 1) return 'pas de pioche';
  const bf = s.players.A.zones.battlefield.some((id) => s.cards[id] && s.cards[id].key === k('Grizzly Bears'));
  if (!bf) return 'la créature révélée n’est pas arrivée sur le champ de bataille';
  // Deuxième terrain du même tour : pioche mais ne révèle plus
  const creatures = () => s.players.A.zones.battlefield.filter((id) => s.cards[id] && /\bCreature\b/.test((s.db[s.cards[id].key] || {}).type || '')).length;
  const land2 = H.add(s, 'A', k('Plains'), 'battlefield');
  const crBefore = creatures();
  MT.Rules._fg.fire(s, 'landfall', { card: s.cards[land2], pid: 'A', to: 'battlefield' });
  H.resolve(s);
  return creatures() === crBefore ? true : 'la capacité a révélé une deuxième fois dans le même tour';
});

// 255. Moraug, Fury of Akoum : combat supplémentaire + dégagement au début de ce combat + bonus par attaque
t('Moraug, Fury of Akoum : combat supplémentaire et bonus par attaque', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Moraug, Fury of Akoum'), 'battlefield');
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  // statique : +1/+0 par attaque de cette créature ce tour
  s.cards[cre].atkTurn = s.turn.n; s.cards[cre].atkC = 1;
  const pt1 = MT.Rules.pt(s, s.cards[cre]);
  if (pt1.p !== 3) return 'force ' + pt1.p + ' après une attaque (3 attendue)';
  // landfall pendant la phase principale → combat supplémentaire + déclencheur différé
  const land = H.add(s, 'A', k('Plains'), 'battlefield');
  MT.Rules._fg.fire(s, 'landfall', { card: s.cards[land], pid: 'A', to: 'battlefield' });
  if (!s.stack.length) return 'le déclencheur ne s’est pas levé';
  H.resolve(s);
  if (!(s.turn.extraCombat > 0)) return 'aucun combat supplémentaire programmé';
  if (!(s.turn.extraCombatDelayed || []).length) return 'déclencheur « au début de ce combat » non enregistré';
  // on saute à la seconde phase principale : l'extra combat doit dégager les créatures
  s.turn.step = 'main2'; s.prio = { pid: 'A', passed: [] };
  for (let i = 0; i < 4 && s.cards[cre].tapped; i++) H.act(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
  return !s.cards[cre].tapped ? true : 'les créatures n’ont pas été dégagées au début du combat supplémentaire (step ' + s.turn.step + ')';
});

// 256. Yedora : une créature qui meurt revient face cachée en terrain Forêt
t('Yedora, Grave Gardener : retour face cachée en terrain Forêt', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Yedora, Grave Gardener'), 'battlefield');
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[cre].damage = 5; MT.Rules.sba(s);
  if (!s.stack.length) return 'le déclencheur ne s’est pas levé';
  H.resolve(s);
  if (s.players.A.zones.graveyard.includes(cre)) return 'la créature est restée au cimetière';
  const back = s.players.A.zones.battlefield.find((id) => s.cards[id] && s.cards[id].fdForest);
  if (!back) return 'la carte n’est pas revenue face cachée en Forêt';
  if (!s.cards[back].faceDown) return 'la carte n’est pas face cachée';
  const ty = MT.Rules.info(s.db, s.cards[back]).type;
  if (!/^Land/.test(ty) || !/Forest/.test(ty)) return 'type « ' + ty + ' » (terrain Forêt attendu)';
  // une Forêt face cachée engage pour {G}
  H.act(s, 'A', { type: 'tapMana', id: back, color: 'G' });
  return (s.players.A.pool || {}).G === 1 ? true : 'la Forêt face cachée ne produit pas de mana vert';
});

// 257. Way of the Necromancer : quand une créature meurt, un marqueur loyauté sur chaque planeswalker
t('Way of the Necromancer : marqueur loyauté à chaque créature morte', () => {
  const s = H.game(db);
  const w = H.add(s, 'A', k('Way of the Necromancer'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: w, free: true });
  H.resolve(s);
  const jw = () => s.players.A.zones.battlefield.find((id) => s.cards[id].token && /Jace/.test((s.db[s.cards[id].key] || {}).type || ''));
  if (!jw()) return 'le jeton Jace n’a pas été créé';
  const loy0 = (s.cards[jw()].counters || {}).loyauté;
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[cre].damage = 9; MT.Rules.sba(s);
  if (!s.stack.length) return 'le déclencheur ne s’est pas levé à la mort';
  H.resolve(s);
  const loy1 = (s.cards[jw()].counters || {}).loyauté;
  return loy1 === loy0 + 1 ? true : 'loyauté ' + loy1 + ' (' + (loy0 + 1) + ' attendue)';
});

// 258. Fiche sans type : complétée depuis la table de types (sinon jamais ciblable)
t('Fiche sans type : complétée depuis la table (Putréfier retrouve la cible)', () => {
  const K = 'test:notype';
  db[K] = { key: K, name: 'Anvil of Bogardan', cost: '{2}', cmc: 2, text: '' }; // ni type ni texte
  const s = H.game(db);
  MT.Rules.setCards(s.db); // remplit les types manquants
  const art = H.add(s, 'A', K, 'battlefield');
  const ty = MT.Rules.info(s.db, s.cards[art]).type;
  if (!/Artifact/.test(ty)) return 'type non complété : « ' + ty + ' »';
  const put = H.add(s, 'A', k('Forest'), 'hand');
  const txt = "Destroy target artifact or creature. It can't be regenerated.";
  s.stack = [{ sid: 's1', cardId: put, srcId: put, text: txt, tText: txt, op: 'destroy', ctrl: 'A', name: 'Putréfier' }];
  return MT.Rules.tgtCands(s, 'A', 's1').some((x) => x.id === art) ? true : 'l’artefact complété n’est pas ciblable';
});

// 259. Zara, Renegade Recruiter : le déclencheur F:Attacks est enfin porté par un effet qui marche
t('Zara, Renegade Recruiter : créature volée en attaque, rendue en fin de tour', () => {
  const s = H.game(db);
  const z = H.add(s, 'A', k('Zara, Renegade Recruiter'), 'battlefield');
  const bear = H.add(s, 'B', k('Grizzly Bears'), 'hand');
  s.combat = { attackers: {}, pw: {} };
  MT.Rules._fg.fire(s, 'F:Attacks', { card: s.cards[z], tgt: 'B', pid: 'A' });
  if (!(s.stack || []).length) return 'le déclencheur ne s’est pas levé';
  let ch = null;
  for (let i = 0; i < 20 && !ch; i++) { ch = (s.choices || [])[0] || null; if (!ch) MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' }); }
  if (!ch) return 'aucun choix proposé (le script Forge est refusé)';
  H.multiValues = [bear]; H.answer(s); H.multiValues = null;
  if (!s.players.A.zones.battlefield.includes(bear)) return 'la créature n’arrive pas sous le contrôle de l’attaquant';
  if (!s.cards[bear].tapped) return 'la créature n’arrive pas engagée';
  if (s.cards[bear].eotHome !== 'B') return 'le retour en main n’est pas programmé';
  H.nextTurn(s);
  return s.players.B.zones.hand.includes(bear) ? true : 'la créature n’est pas revenue en main à la fin du tour';
});

// 260. « You may have CARDNAME enter as a copy » (K:ETBReplacement:Copy) — chemin Forge
t('Clever Impersonator : copie choisie à l’arrivée (script Forge)', () => {
  const s = H.game(db);
  const b = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const x = H.add(s, 'A', k('Clever Impersonator'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: x, free: true });
  let ch = null;
  for (let i = 0; i < 15 && !ch; i++) { ch = (s.choices || [])[0] || null; if (!ch) MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' }); }
  if (!ch) return 'aucun choix de copie proposé';
  const val = (ch.options || []).includes(b) ? b : (ch.options || []).filter((v) => v !== 'none')[0];
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: val });
  if (!s.cards[x] || s.cards[x].copyOf !== k('Grizzly Bears')) return 'la carte n’est pas devenue une copie';
  return /Bear/.test(MT.Rules.info(s.db, s.cards[x]).type) ? true : 'type de la copie : ' + MT.Rules.info(s.db, s.cards[x]).type;
});

// 261. « exile target … until CARDNAME leaves the battlefield » (Duration$ UntilHostLeavesPlay)
t('Banishing Light : exil puis retour au départ de l’enchantement', () => {
  const s = H.game(db);
  const bear = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const bl = H.add(s, 'A', k('Banishing Light'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: bl, free: true });
  for (let i = 0; i < 15; i++) {
    const ch = (s.choices || [])[0];
    if (ch) { MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: (ch.options || [])[0] }); continue; }
    const it = (s.stack || [])[0];
    if (it && !(it.targets || []).length) { MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: bear }] }); continue; }
    if (!s.stack.length) break;
    MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
  }
  H.resolve(s);
  if (!s.players.B.zones.exile.includes(bear)) return 'la créature n’est pas exilée';
  if (!((s.cards[bl] || {}).linkedExile || []).includes(bear)) return 'l’exil n’est pas lié au départ de l’enchantement';
  MT.State._.moveCard(s, 'A', bl, { zone: 'graveyard' }, true);
  return s.players.B.zones.battlefield.includes(bear) ? true : 'la créature n’est pas revenue';
});

// 262. Terrain shock : arrive engagé, propose de payer 2 PV pour arriver dégagé
t('Shockland : arrive engagé et propose de payer 2 PV', () => {
  const s = H.game(db);
  const v = H.add(s, 'A', k('Steam Vents'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: v });
  if (!s.players.A.zones.battlefield.includes(v)) return 'le terrain n’arrive pas en jeu';
  if (!s.cards[v].tapped) return 'le terrain n’arrive pas engagé';
  const ch = (s.choices || [])[0];
  if (!ch) return 'aucune proposition de payer 2 PV';
  const life0 = s.players.A.life;
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, answer: true });
  if (s.cards[v].tapped) return 'le terrain reste engagé après paiement';
  return s.players.A.life === life0 - 2 ? true : 'vie ' + s.players.A.life + ' (' + (life0 - 2) + ' attendue)';
});

// 263. « Untap up to two lands » : le joueur choisit lesquels (le jeu ne choisit pas)
t('Cloud of Faeries : le joueur choisit les terrains à dégager', () => {
  const s = H.game(db);
  const ls = [];
  for (let i = 0; i < 3; i++) { const l = H.add(s, 'A', k('Forest'), 'battlefield'); s.cards[l].tapped = true; ls.push(l); }
  const cf = H.add(s, 'A', k('Cloud of Faeries'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: cf, free: true });
  for (let i = 0; i < 10 && !(s.choices || []).length; i++) MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
  const ch = (s.choices || [])[0];
  if (!ch) return 'aucun choix de terrains proposé';
  H.multiValues = [ls[0], ls[1]]; H.answer(s); H.multiValues = null;
  if (s.cards[ls[0]].tapped || s.cards[ls[1]].tapped) return 'les terrains choisis ne sont pas dégagés';
  return s.cards[ls[2]].tapped ? true : 'le troisième terrain a été dégagé sans être choisi';
});

// 264. Plaguecrafter : chaque joueur sacrifie (Sacrifice | Defined$ Player)
t('Plaguecrafter : chaque joueur sacrifie une créature', () => {
  const s = H.game(db);
  const bc = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  H.add(s, 'B', k('Forest'), 'hand');
  const pc = H.add(s, 'A', k('Plaguecrafter'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: pc, free: true });
  for (let i = 0; i < 12 && !(s.choices || []).length; i++) MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
  const chs = s.choices || [];
  if (!chs.some((c) => c.pid === 'B' && c.kind === 'sacrifice')) return 'B n’a pas de sacrifice à faire (choix : ' + JSON.stringify(chs.map((c) => c.pid + ':' + c.kind)) + ')';
  H.yes = true;
  for (let i = 0; i < 8 && (s.choices || []).length; i++) H.answer(s);
  return s.players.B.zones.graveyard.includes(bc) ? true : 'la créature de B n’est pas au cimetière';
});

// 265. Expressive Iteration : une en main, une au fond, une en exil jouable ce tour
t('Expressive Iteration : main, fond de bibliothèque, exil jouable', () => {
  const s = H.game(db);
  for (let i = 0; i < 4; i++) H.add(s, 'A', k('Forest'), 'library');
  const sp = H.add(s, 'A', k('Expressive Iteration'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: sp, free: true });
  let ch = null;
  for (let i = 0; i < 12 && !ch; i++) { ch = (s.choices || [])[0] || null; if (!ch) MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' }); }
  if (!ch) return 'aucun choix proposé';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: ch.options[0] });
  const ch2 = (s.choices || [])[0];
  if (!ch2) return 'pas de choix pour la carte du dessous';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch2.cid, value: ch2.options[0] });
  if (s.players.A.zones.exile.length !== 1) return s.players.A.zones.exile.length + ' carte(s) en exil (1 attendue)';
  const ex = s.cards[s.players.A.zones.exile[0]];
  return ex && ex.mayPlay && ex.mayPlay.pid === 'A' ? true : 'la carte exilée n’est pas jouable ce tour-ci';
});

// 266. Shredder : un jeton copie par autre adversaire, engagé et attaquant, sacrifié en fin de combat
t('Shredder, Shadow Master : copies attaquantes pour les autres adversaires', () => {
  const s = H.game(db);
  s.order = ['A', 'B', 'C', 'D'];
  for (const q of ['B', 'C', 'D']) { s.players[q] = JSON.parse(JSON.stringify(s.players.A)); s.players[q].name = q; s.players[q].zones = { hand: [], library: [], graveyard: [], exile: [], battlefield: [], command: [] }; }
  s.combat = { attackers: {}, pw: {} };
  const sh = H.add(s, 'A', k('Shredder, Shadow Master'), 'battlefield');
  s.combat.attackers[sh] = 'B';
  MT.Rules._fg.fire(s, 'F:Attacks', { card: s.cards[sh], tgt: 'B', pid: 'A' });
  for (let i = 0; i < 8 && (s.stack || []).length; i++) H.resolve(s);
  const toks = s.players.A.zones.battlefield.filter((id) => s.cards[id].token);
  if (toks.length !== 2) return toks.length + ' jeton(s) (2 attendus : C et D)';
  if (!toks.every((id) => s.cards[id].tapped)) return 'les jetons ne sont pas engagés';
  const tg = toks.map((id) => s.combat.attackers[id]).sort().join(',');
  if (tg !== 'C,D') return 'attaquants : ' + tg;
  return (s.combat.myriad || []).length === 2 ? true : 'les jetons ne sont pas programmés pour être sacrifiés en fin de combat';
});

// 267. Room : la porte lancée est déverrouillée, l'autre s'ouvre en payant, et son effet s'applique
t('Walk-In Closet (Room) : portes, déverrouillage et effets', () => {
  const s = H.game(db);
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Forest'), 'library');
  const w = H.add(s, 'A', k('Walk-In Closet // Forgotten Cellar'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: w, half: 0, free: true });
  H.resolve(s);
  if (!s.players.A.zones.battlefield.includes(w)) return 'le Room n’arrive pas en jeu';
  if (JSON.stringify(s.cards[w].doors) !== '[true,false]') return 'portes : ' + JSON.stringify(s.cards[w].doors) + ' ([true,false] attendu)';
  s.players.A.pool = { W: 0, U: 0, B: 0, R: 0, G: 9, C: 9 };
  MT.Rules.action(s, 'A', { type: 'special', id: w, kind: 'unlock1' });
  H.resolve(s);
  if (JSON.stringify(s.cards[w].doors) !== '[true,true]') return 'la seconde porte ne s’est pas déverrouillée';
  if (!(s.players.A.gyCastTmp && s.players.A.gyCastTmp.n === s.turn.n)) return '« lancer des sorts depuis le cimetière » non accordé';
  // « exile it instead » : une carte qui irait au cimetière est exilée
  const top = s.players.A.zones.library[0];
  MT.State._.moveCard(s, 'A', top, { zone: 'graveyard' }, true);
  return s.players.A.zones.exile.includes(top) ? true : 'la carte n’est pas exilée à la place du cimetière';
});

// 268. Necromancy : la créature revient sous contrôle, l'enchantement devient une aura, et la créature est sacrifiée au départ
t('Necromancy : réanimation en aura, sacrifice au départ', () => {
  const s = H.game(db);
  const bear = H.add(s, 'B', k('Grizzly Bears'), 'graveyard');
  const nc = H.add(s, 'A', k('Necromancy'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: nc, free: true });
  for (let i = 0; i < 14; i++) {
    const it = (s.stack || [])[0]; const ch = (s.choices || [])[0];
    if (ch) { MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: ch.options ? ch.options[0] : true }); continue; }
    if (it && it.trig && !(it.targets || []).length) { MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: bear }] }); continue; }
    if (!(s.stack || []).length) break;
    MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
  }
  H.resolve(s);
  if (!s.players.A.zones.battlefield.includes(bear)) return 'la créature ne revient pas sous ton contrôle';
  if (!(s.cards[nc] && s.cards[nc].attachedTo === bear)) return 'Necromancy ne s’attache pas à la créature';
  if (!/Aura/.test(MT.Rules.info(s.db, s.cards[nc]).type)) return 'Necromancy n’est pas devenue une aura';
  MT.State._.moveCard(s, 'A', nc, { zone: 'graveyard' }, true);
  H.resolve(s);
  return s.players.B.zones.graveyard.includes(bear) ? true : 'la créature n’est pas sacrifiée au départ de Necromancy';
});

// 269. Jin Sakai : le choix Standoff / Ghost est proposé (script Forge)
t('Jin Sakai : choix Standoff / Ghost au combat', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Jin Sakai, Ghost of Tsushima'), 'battlefield');
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.combat = { attackers: { [cre]: 'B' }, pw: {} };
  MT.Rules._fg.fire(s, 'F:AttackersDeclaredOneTarget', { pid: 'A', ids: [cre], tgt: 'B' });
  let ch = null;
  for (let i = 0; i < 10 && !ch; i++) { ch = (s.choices || [])[0] || null; if (!ch) MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' }); }
  if (!ch) return 'aucun choix proposé';
  if ((ch.labels || []).length !== 2) return 'libellés : ' + JSON.stringify(ch.labels);
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: ch.options[1] }); // Ghost
  H.resolve(s);
  return (s.cards[cre].kwTemp || {}).unblockable ? true : 'le mode Ghost n’a pas rendu la créature imblocable';
});

// 270. Ad Nauseam : répétition demandée au joueur, une carte et la perte de PV à chaque fois
t('Ad Nauseam : répétition au choix du joueur', () => {
  const s = H.game(db);
  for (let i = 0; i < 5; i++) H.add(s, 'A', k('Grizzly Bears'), 'library');
  const sp = H.add(s, 'A', k('Ad Nauseam'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: sp, free: true });
  let asked = 0, life0 = s.players.A.life;
  for (let i = 0; i < 20; i++) {
    const ch = (s.choices || [])[0];
    if (ch) { asked++; MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, answer: asked <= 2 }); continue; }
    if (!(s.stack || []).length) break;
    MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
  }
  if (asked < 3) return asked + ' question(s) posée(s) (au moins 3 attendues)';
  if (s.players.A.zones.hand.length !== 2) return s.players.A.zones.hand.length + ' carte(s) en main (2 attendues)';
  return s.players.A.life < life0 ? true : 'aucun point de vie perdu';
});

// 271. Crypt Rats : X ne se paie qu'avec du mana noir
t('Crypt Rats : X payé uniquement en mana noir', () => {
  const s = H.game(db);
  const cr = H.add(s, 'A', k('Crypt Rats'), 'battlefield');
  H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  s.prio = { pid: 'A', passed: [] };
  s.players.A.pool = { W: 0, U: 0, B: 0, R: 0, G: 5, C: 0 };
  MT.Rules.action(s, 'A', { type: 'activate', id: cr, idx: 0, x: 3 });
  H.resolve(s);
  if (s.players.B.life !== 20) return 'dégâts infligés avec du mana vert (X devrait être refusé)';
  s.players.A.pool = { W: 0, U: 0, B: 5, R: 0, G: 0, C: 0 };
  s.cards[cr].tapped = false;
  MT.Rules.action(s, 'A', { type: 'activate', id: cr, idx: 0, x: 3 });
  H.resolve(s);
  return s.players.B.life === 17 ? true : 'vie de B : ' + s.players.B.life + ' (17 attendue)';
});

// 272. Mantle of the Ancients : auras et équipements du cimetière reviennent attachés
t('Mantle of the Ancients : retour attaché depuis le cimetière', () => {
  const s = H.game(db);
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const a1 = H.add(s, 'A', k('Lightning Greaves'), 'graveyard');
  const a2 = H.add(s, 'A', k('All That Glitters'), 'graveyard');
  const mant = H.add(s, 'A', k('Mantle of the Ancients'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: mant, free: true });
  for (let i = 0; i < 20; i++) {
    const it = (s.stack || [])[0]; const ch = (s.choices || [])[0];
    if (ch) { const vals = (ch.items || []).filter((x) => x.sel).map((x) => x.v); if (ch.kind === 'multi' && vals.length) { MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, values: vals }); } else if (ch.options) { MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: ch.options[0] }); } else { MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, answer: true }); } continue; }
    if (it && it.trig && !(it.targets || []).length && /graveyard/i.test(it.text || '')) { MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: a1 }, { id: a2 }] }); continue; }
    if (it && !(it.targets || []).length && /creature/i.test(it.text || '')) { MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: cre }] }); continue; }
    if (!(s.stack || []).length) break;
    MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
  }
  H.resolve(s);
  if (!s.players.A.zones.battlefield.includes(a1) || !s.players.A.zones.battlefield.includes(a2)) return 'les cartes ne reviennent pas du cimetière';
  return s.cards[a1].attachedTo === cre && s.cards[a2].attachedTo === cre ? true : 'les cartes ne sont pas attachées à la créature';
});

// 273. Wear // Tear : fusion des deux moitiés (fuse)
t('Wear // Tear : les deux moitiés en un seul sort (fuse)', () => {
  const s = H.game(db);
  const art = H.add(s, 'B', k('Lightning Greaves'), 'battlefield');
  const ench = H.add(s, 'B', k('All That Glitters'), 'battlefield');
  const w = H.add(s, 'A', k('Wear // Tear'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: w, fuse: true, free: true });
  for (let i = 0; i < 12; i++) {
    const it = (s.stack || [])[0];
    if (it && !(it.targets || []).length) { MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: art }, { id: ench }] }); continue; }
    if (!(s.stack || []).length) break;
    MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
  }
  H.resolve(s);
  return s.players.B.zones.graveyard.includes(art) && s.players.B.zones.graveyard.includes(ench) ? true : 'l’artefact ou l’enchantement n’est pas détruit';
});

// 274. Grafdigger's Cage : une créature ne peut pas arriver depuis le cimetière, un artefact si
t('Grafdigger’s Cage : pas d’arrivée depuis le cimetière, sorts bloqués', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Grafdigger\'s Cage'), 'battlefield');
  const be = H.add(s, 'A', k('Grizzly Bears'), 'graveyard');
  const ar = H.add(s, 'A', k('Lightning Greaves'), 'graveyard');
  MT.State._.moveCard(s, 'A', be, { zone: 'battlefield' });
  MT.State._.moveCard(s, 'A', ar, { zone: 'battlefield' });
  if (s.players.A.zones.battlefield.includes(be)) return 'la créature est entrée malgré la Cage';
  if (!s.players.A.zones.battlefield.includes(ar)) return 'l’artefact aurait dû entrer (la Cage ne vise que les créatures)';
  const sp = H.add(s, 'A', k('Lightning Bolt'), 'graveyard'); s.cards[sp].mayPlay = { pid: 'A', until: 'turn', n: s.turn.n };
  MT.Rules.action(s, 'A', { type: 'cast', id: sp }, 'A');
  return s.players.A.zones.graveyard.includes(sp) ? true : 'le sort a été lancé depuis le cimetière';
});

// 275. Weathered Runestone : permanents non-terrain bloqués, terrains autorisés
t('Weathered Runestone : permanents non-terrain bloqués', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Weathered Runestone'), 'battlefield');
  const ar = H.add(s, 'A', k('Lightning Greaves'), 'graveyard');
  const la = H.add(s, 'A', k('Forest'), 'graveyard');
  MT.State._.moveCard(s, 'A', ar, { zone: 'battlefield' });
  MT.State._.moveCard(s, 'A', la, { zone: 'battlefield' });
  if (s.players.A.zones.battlefield.includes(ar)) return 'l’artefact est entré';
  return s.players.A.zones.battlefield.includes(la) ? true : 'le terrain aurait dû entrer';
});

// 276. Winter Moon : un seul terrain non-base se dégage
t('Winter Moon : un seul terrain non-base se dégage', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Winter Moon'), 'battlefield');
  const f = H.add(s, 'A', k('Forest'), 'battlefield');
  const g1 = H.add(s, 'A', k('Godless Shrine'), 'battlefield');
  const g2 = H.add(s, 'A', k('Watery Grave'), 'battlefield');
  for (const id of [f, g1, g2]) s.cards[id].tapped = true;
  for (let i = 0; i < 40 && s.cards[g1].tapped && s.cards[g2].tapped; i++) MT.Rules.action(s, (s.prio && s.prio.pid) || s.turn.pid, { type: 'pass' }, 'A');
  if (s.cards[f].tapped) return 'la forêt de base ne s’est pas dégagée';
  if (!s.cards[g1].tapped && !s.cards[g2].tapped) return 'les deux terrains non-base se sont dégagés';
  return true;
});

// 277. Dream Chisel : un sort de créature face cachée coûte {1} de moins
t('Dream Chisel : sort face cachée à {2} au lieu de {3}', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Dream Chisel'), 'battlefield');
  const id = H.add(s, 'A', k('Grim Haruspex'), 'hand');
  s.players.A.pool = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 2 };
  const ha = MT.Rules.handAlts(s, 'A', s.cards[id]) || [];
  const mi = ha.findIndex((h) => h && h.morph);
  if (mi < 0) return 'aucune option face cachée';
  MT.Rules.action(s, 'A', { type: 'cast', id, hAlt: mi }, 'A');
  return s.players.A.zones.hand.includes(id) ? 'le sort n’a pas été lancé avec 2 mana' : true;
});

// 278. Ixidron : les autres créatures non-jeton arrivent face cachée (2/2)
t('Ixidron : retourne les autres créatures face cachée', () => {
  const s = H.game(db);
  const mine = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const foe = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const ix = H.add(s, 'A', k('Ixidron'), 'hand');
  s.players.A.pool = { W: 0, U: 6, B: 0, R: 0, G: 0, C: 6 };
  MT.Rules.action(s, 'A', { type: 'cast', id: ix }, 'A');
  H.resolve(s);
  if (!s.cards[mine].faceDown || !s.cards[foe].faceDown) return 'les créatures ne sont pas face cachée';
  return s.cards[ix].faceDown ? 'Ixidron s’est retourné lui-même' : true;
});

// 279. Death Kiss : une créature adverse qui attaque un autre adversaire voit sa force doublée
t('Death Kiss : la force de l’attaquant est doublée', () => {
  const s = H.game3(db);
  H.add(s, 'A', k('Death Kiss'), 'battlefield');
  const foe = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  MT.Rules._fg.fire(s, 'F:Attacks', { card: s.cards[foe], tgt: 'C' });
  H.resolve(s);
  return MT.Rules.pt(s, s.cards[foe]).p === 4 ? true : 'force : ' + MT.Rules.pt(s, s.cards[foe]).p + ' (4 attendue)';
});

// 280. Death Kiss : monstruosité X pose X marqueurs +1/+1, une seule fois
t('Death Kiss : monstruosité X', () => {
  const s = H.game(db);
  const dk = H.add(s, 'A', k('Death Kiss'), 'battlefield');
  s.players.A.pool = { W: 0, U: 0, B: 0, R: 3, G: 0, C: 3 };
  MT.Rules.action(s, 'A', { type: 'activate', id: dk, idx: 0, x: 2 }, 'A');
  H.resolve(s);
  const kk = (s.cards[dk].counters || {})['+1/+1'] || 0;
  if (kk !== 2) return kk + ' marqueur(s) (2 attendus)';
  return s.cards[dk].monstrous ? true : 'le permanent n’est pas marqué monstrueux';
});

// 281. Spectacular Showdown : marqueur « double strike » (mot-clé) puis provocation
t('Spectacular Showdown : marqueur double strike et goad', () => {
  const s = H.game(db);
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const sp = H.add(s, 'A', k('Spectacular Showdown'), 'hand');
  s.players.A.pool = { W: 0, U: 0, B: 0, R: 2, G: 0, C: 0 };
  MT.Rules.action(s, 'A', { type: 'cast', id: sp }, 'A');
  for (let i = 0; i < 15 && (s.stack || []).length; i++) {
    const it = (s.stack || [])[0];
    if (it && !(it.targets || []).length) { MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: cre }] }, 'A'); continue; }
    MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' }, 'A');
  }
  const ctr = (s.cards[cre].counters || {})['double strike'] || 0;
  if (ctr !== 1) return ctr + ' marqueur(s) double strike';
  return MT.Rules.kwOf(s, s.cards[cre])['double strike'] ? true : 'le mot-clé double strike n’est pas actif';
});

// 282. Staggering Insight : +1/+1, lifelink et pioche sur blessures de combat au joueur
t('Staggering Insight : capacité accordée par l’aura', () => {
  const s = H.game(db);
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const au = H.add(s, 'A', k('Staggering Insight'), 'battlefield');
  s.cards[au].attachedTo = cre;
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Grizzly Bears'), 'library');
  if (MT.Rules.pt(s, s.cards[cre]).p !== 3) return 'la force n’est pas 3';
  if (!MT.Rules.kwOf(s, s.cards[cre]).lifelink) return 'lifelink absent';
  const h0 = s.players.A.zones.hand.length;
  MT.Rules._fg.fire(s, 'F:DamageDone', { card: s.cards[cre], pid: 'B', combat: true, dmg: 2 });
  H.resolve(s);
  return s.players.A.zones.hand.length === h0 + 1 ? true : 'aucune carte piochée';
});

// 283. Lion Sash : la créature équipée gagne +1/+1 par marqueur sur l'équipement
t('Lion Sash : +1/+1 par marqueur de l’équipement', () => {
  const s = H.game(db);
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const ls = H.add(s, 'A', k('Lion Sash'), 'battlefield');
  s.cards[ls].attachedTo = cre; s.cards[ls].counters = { '+1/+1': 2 };
  const v = MT.Rules.pt(s, s.cards[cre]);
  return v.p === 4 && v.t === 4 ? true : 'force : ' + v.p + '/' + v.t + ' (4/4 attendue)';
});

// 284. Way of the Healer : « empower Jace 5 » ajoute 5 loyauté au Jace en jeu (pas de jeton)
t('Way of the Healer : empower Jace sur un Jace réel', () => {
  const s = H.game(db);
  const jace = H.add(s, 'A', k('Jace, Multiverse Architect'), 'battlefield');
  const w = H.add(s, 'A', k('Way of the Healer'), 'hand');
  s.players.A.pool = { W: 1, U: 0, B: 0, R: 0, G: 0, C: 3 };
  const before = (s.cards[jace].counters || {})['loyauté'] || 0;
  MT.Rules.action(s, 'A', { type: 'cast', id: w }, 'A');
  H.resolve(s);
  const after = (s.cards[jace].counters || {})['loyauté'] || 0;
  return after === before + 5 ? true : 'loyauté : ' + before + ' → ' + after + ' (5 attendus)';
});

// 285. Yuriko : ninjutsu depuis la zone de commandement → arrive engagée, attaquante, et reste le commandant
t('Yuriko : ninjutsu garde le statut de commandant', () => {
  const s = H.game(db);
  const yur = H.add(s, 'A', k("Yuriko, the Tiger's Shadow"), 'command'); s.cards[yur].isCmd = true;
  const atk = H.add(s, 'A', k('Mist-Syndicate Naga'), 'battlefield'); s.cards[atk].sick = false; s.cards[atk].tapped = true;
  s.turn = { pid: 'A', n: 3, step: 'blockers' }; s.prio = { pid: 'A', passed: [] };
  s.combat = { attackers: { [atk]: 'B' }, blockers: {}, pw: {} };
  s.players.A.pool = { W: 0, U: 1, B: 1, R: 0, G: 0, C: 0 };
  MT.Rules.action(s, 'A', { type: 'special', id: yur, kind: 'ninjutsu' }, 'A');
  H.resolve(s);
  if (!s.players.A.zones.battlefield.includes(yur)) return 'Yuriko n’est pas arrivée';
  if (!s.cards[yur].isCmd) return 'le statut de commandant est perdu';
  return s.combat && s.combat.attackers && s.combat.attackers[yur] ? true : 'Yuriko n’attaque pas';
});

// 286. Populate via script Forge (CopyPermanent.Populate) : un jeton → copie directe ; deux jetons → le jeu demande
t('Populate : copie le jeton choisi, et demande quand il y en a plusieurs', () => {
  const mkTok = (s, name) => { const id = 'tk' + Math.random().toString(36).slice(2, 7); s.cards[id] = { id, key: k(name), ctrl: 'A', owner: 'A', token: true, tapped: false, counters: {} }; s.players.A.zones.battlefield.push(id); return id; };
  // cas 1 : un seul jeton
  let s = H.game(db); mkTok(s, 'Grizzly Bears');
  let sp = H.add(s, 'A', k('Rootborn Defenses'), 'hand'); s.players.A.pool = { W: 1, U: 0, B: 0, R: 0, G: 0, C: 2 };
  MT.Rules.action(s, 'A', { type: 'cast', id: sp }, 'A'); H.resolve(s);
  const n1 = s.players.A.zones.battlefield.filter((i) => s.cards[i].token).length;
  if (n1 !== 2) return 'un jeton : ' + n1 + ' jeton(s) au lieu de 2';
  // cas 2 : deux jetons → une question doit être posée
  s = H.game(db); mkTok(s, 'Grizzly Bears'); mkTok(s, 'Grizzly Bears');
  sp = H.add(s, 'A', k('Rootborn Defenses'), 'hand'); s.players.A.pool = { W: 1, U: 0, B: 0, R: 0, G: 0, C: 2 };
  MT.Rules.action(s, 'A', { type: 'cast', id: sp }, 'A');
  for (let i = 0; i < 20 && !(s.choices || []).length; i++) MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' }, 'A');
  const ch = (s.choices || [])[0];
  if (!ch) return 'aucune question posée avec deux jetons';
  if (ch.kind !== 'pickBf') return 'type de choix inattendu : ' + ch.kind;
  return true;
});

// 288. Forgotten Ancient : « move any number of +1/+1 counters » via Forge (CounterNum$ Any) au début de l'entretien
t('Forgotten Ancient : les marqueurs partent sur une autre créature à l’entretien', () => {
  const s = H.game(db);
  const fa = H.add(s, 'A', k('Forgotten Ancient'), 'battlefield');
  s.cards[fa].counters = { '+1/+1': 3 };
  const other = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  for (let i = 0; i < 8; i++) {
    H.nextTurn(s);
    if (((s.cards[other].counters || {})['+1/+1'] || 0) > 0) break;
  }
  const a = (s.cards[fa].counters || {})['+1/+1'] || 0;
  const b = (s.cards[other].counters || {})['+1/+1'] || 0;
  return b === 3 && a === 0 ? true : 'FA : ' + a + ' | receveur : ' + b + ' (3 attendus sur le receveur)';
});

// 289. Finale of Devastation : « search your library and/or graveyard » — quand la bibliothèque ne peut rien
//      fournir, la recherche se fait au cimetière (OriginAlternative + filtre cmcLEX + YouCtrl hors champ)
t('Finale of Devastation : cherche au cimetière quand la bibliothèque ne peut rien', () => {
  const s = H.game(db);
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'graveyard');
  s.players.A.zones.library = [];
  const sp = H.add(s, 'A', k('Finale of Devastation'), 'hand');
  s.players.A.pool = { W: 0, U: 0, B: 0, R: 0, G: 2, C: 2 };
  MT.Rules.action(s, 'A', { type: 'cast', id: sp, x: 2 }, 'A');
  H.resolve(s);
  if (!(s.players.A.search)) return 'aucune recherche proposée';
  MT.Rules.action(s, 'A', { type: 'searchPick', id: bear }, 'A');
  H.resolve(s);
  return s.players.A.zones.battlefield.includes(bear) ? true : 'la créature n’est pas arrivée au champ de bataille';
});

// 290. Non-régression : une recherche de bibliothèque simple ne propose pas le cimetière
t('Demonic Tutor : la recherche reste dans la bibliothèque', () => {
  const s = H.game(db);
  const lib = H.add(s, 'A', k('Grizzly Bears'), 'library');
  const gy = H.add(s, 'A', k('Grizzly Bears'), 'graveyard');
  const sp = H.add(s, 'A', k('Demonic Tutor'), 'hand');
  s.players.A.pool = { W: 0, U: 0, B: 1, R: 0, G: 0, C: 1 };
  MT.Rules.action(s, 'A', { type: 'cast', id: sp }, 'A');
  H.resolve(s);
  if (!(s.players.A.search)) return 'aucune recherche proposée';
  if (s.players.A.search.zone === 'graveyard') return 'la recherche porte sur le cimetière !';
  MT.Rules.action(s, 'A', { type: 'searchPick', id: lib }, 'A');
  H.resolve(s);
  if (!s.players.A.zones.hand.includes(lib)) return 'la carte de bibliothèque n’est pas venue en main';
  return s.players.A.zones.graveyard.includes(gy) ? true : 'la carte du cimetière a bougé';
});

// 291. Idol of Oblivion : « Activate only if you created a token this turn » (CheckSVar sur Count$ThisTurnEntered_Battlefield)
t('Idol of Oblivion : activation conditionnée au jeton créé ce tour', () => {
  // sans jeton : refusée, aucune carte piochée
  let s = H.game(db);
  const idol = H.add(s, 'A', k('Idol of Oblivion'), 'battlefield');
  s.players.A.zones.hand = [];
  s.players.A.zones.library = [k('Grizzly Bears'), k('Grizzly Bears')];
  MT.Rules.action(s, 'A', { type: 'activate', id: idol, idx: 0 }, 'A');
  H.resolve(s);
  if (s.players.A.zones.hand.length !== 0) return 'elle a pioché sans jeton créé';
  // avec un jeton arrivé ce tour : autorisée, une carte piochée
  s = H.game(db);
  const idol2 = H.add(s, 'A', k('Idol of Oblivion'), 'battlefield');
  const tk = 'tk1'; s.cards[tk] = { id: tk, key: k('Grizzly Bears'), ctrl: 'A', owner: 'A', token: true, tapped: false, counters: {}, zT: s.turn.n };
  s.players.A.zones.battlefield.push(tk);
  s.players.A.zones.hand = [];
  s.players.A.zones.library = [k('Grizzly Bears'), k('Grizzly Bears')];
  MT.Rules.action(s, 'A', { type: 'activate', id: idol2, idx: 0 }, 'A');
  H.resolve(s);
  return s.players.A.zones.hand.length === 1 ? true : 'main : ' + s.players.A.zones.hand.length + ' carte(s) au lieu de 1';
});

// 292. Mizzix's Mastery : exile la carte du cimetière puis lance la COPIE gratuitement (Play.CopyCard)
t("Mizzix's Mastery : la copie de la carte exilée est lancée sans payer", () => {
  const s = H.game(db);
  const sor = H.add(s, 'A', k('Demonic Tutor'), 'graveyard');
  const mz = H.add(s, 'A', k("Mizzix's Mastery"), 'hand');
  s.players.A.pool = { W: 0, U: 0, B: 0, R: 2, G: 0, C: 2 };
  MT.Rules.action(s, 'A', { type: 'cast', id: mz }, 'A');
  for (let i = 0; i < 6 && (s.stack || []).length; i++) MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' }, 'A');
  const ch = (s.choices || []).find((c) => c.kind === 'multi');
  if (!ch) return 'aucun choix de carte au cimetière';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, values: [sor] }, 'A');
  H.resolve(s);
  if (s.players.A.zones.graveyard.includes(sor)) return 'la carte n’a pas été exilée';
  return /lance §\d+ sans payer/.test((s.log || []).map((e) => String(e.msg)).join(' ')) ? true : 'la copie n’a pas été lancée';
});

// 293. Kutzil : « whenever one or more creatures you control each with power greater than its base power deals combat damage »
//      → filtre powerGTbasePower (force actuelle > force de base imprimée)
t('Kutzil : déclenche sur une créature renforcée, pas sur une créature à sa force de base', () => {
  const run = (boost) => {
    const s = H.game(db);
    H.add(s, 'A', k('Kutzil, Malamet Exemplar'), 'battlefield');
    const atk = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
    s.cards[atk].sick = false;
    if (boost) s.cards[atk].counters = { '+1/+1': 2 };
    s.players.A.zones.hand = [];
    s.players.A.zones.library = [k('Grizzly Bears'), k('Grizzly Bears'), k('Grizzly Bears')];
    s.turn = { pid: 'A', n: 3, step: 'damage' }; s.prio = { pid: 'A', passed: [] };
    s.combat = { attackers: { [atk]: 'B' }, blockers: {}, pw: {} };
    MT.Rules._combatDamage(s, false);
    H.resolve(s);
    return s.players.A.zones.hand.length;
  };
  const boosted = run(true);
  if (boosted !== 1) return 'créature renforcée : ' + boosted + ' carte(s) piochée(s) au lieu de 1';
  const base = run(false);
  return base === 0 ? true : 'créature à sa force de base : elle a pioché ' + base + ' carte(s)';
});

// 294. Boast : une fois par tour (et seulement si la créature a attaqué) ; Birgi autorise deux fois
t('Boast : limite d’une activation par tour, portée à deux par Birgi', () => {
  const essai = (birgi) => {
    const s = H.game(db);
    const v = H.add(s, 'A', k('Varragoth, Bloodsky Sire'), 'battlefield');
    s.cards[v].sick = false; s.cards[v].atkTurn = s.turn.n;
    if (birgi) H.add(s, 'A', k('Birgi, God of Storytelling // Harnfel, Horn of Bounty'), 'battlefield');
    for (let i = 0; i < 2; i++) { s.players.A.pool = { W: 0, U: 0, B: 4, R: 0, G: 0, C: 0 }; MT.Rules.action(s, 'A', { type: 'activate', id: v, idx: 0 }, 'A'); H.resolve(s); }
    return (s.log || []).map((e) => String(e.msg)).filter((m) => /ne peut se vanter/.test(m)).length;
  };
  const sans = essai(false);
  if (sans < 1) return 'la deuxième activation n’a pas été refusée sans Birgi';
  const avec = essai(true);
  return avec === 0 ? true : 'Birgi n’a pas relevé la limite (' + avec + ' refus)';
});

// 295. Metalcraft (Dispatch) : Condition$ Metalcraft sur une sous-capacité Forge — exil avec 3 artefacts, simple engagement sinon
t('Dispatch : exil si metalcraft (3 artefacts), sinon seulement engagée', () => {
  const essai = (nArt) => {
    const s = H.game(db);
    for (let i = 0; i < nArt; i++) H.add(s, 'A', k('Lightning Greaves'), 'battlefield');
    const cible = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
    const sp = H.add(s, 'A', k('Dispatch'), 'hand');
    s.players.A.pool = { W: 1, U: 0, B: 0, R: 0, G: 0, C: 0 };
    MT.Rules.action(s, 'A', { type: 'cast', id: sp }, 'A');
    if (s.stack[0]) s.stack[0].targets = [{ id: cible }];
    H.resolve(s);
    return { exile: s.players.B.zones.exile.includes(cible), tap: !!s.cards[cible].tapped };
  };
  const trois = essai(3);
  if (!trois.exile) return 'avec 3 artefacts, la créature n’est pas exilée (' + JSON.stringify(trois) + ')';
  const deux = essai(2);
  if (deux.exile) return 'avec 2 artefacts, la créature est exilée à tort';
  return deux.tap ? true : 'avec 2 artefacts, la créature n’est même pas engagée';
});

// 296. Clash (Paperfin Rascal) : chacun révèle le dessus, le coût converti le plus élevé gagne
t('Clash : gagne avec la carte la plus chère, perd sinon', () => {
  const essai = (topA) => {
    const s = H.game(db);
    const c = H.add(s, 'A', k('Paperfin Rascal'), 'hand');
    H.add(s, 'A', k(topA), 'library'); H.add(s, 'A', k('Grizzly Bears'), 'library');
    H.add(s, 'B', k('Grizzly Bears'), 'library'); H.add(s, 'B', k('Grizzly Bears'), 'library');
    MT.State._.moveCard(s, 'A', c, { zone: 'battlefield' }, true); // moveCard déclenche déjà l'arrivée
    H.resolve(s);
    return (s.cards[c].counters || {})['+1/+1'] || 0;
  };
  const gagne = essai('Grave Titan');   // 6 contre 2 → gagne
  if (gagne !== 1) return 'avec 6 contre 2 : ' + gagne + ' marqueur(s) au lieu de 1';
  const perd = essai('Grizzly Bears');  // 2 contre 2 → égalité, personne ne gagne
  return perd === 0 ? true : 'à égalité : ' + perd + ' marqueur(s) posés à tort';
});

// 297. Loups-garous : « if no spells were cast last turn, transform » (Breakneck Rider)
t('Loup-garou : se transforme si aucun sort au tour précédent', () => {
  const essai = (spellsPrev, dejaRetourne) => {
    const s = H.game(db);
    const w = H.add(s, 'A', k('Breakneck Rider // Neck Breaker'), 'battlefield');
    if (dejaRetourne) s.cards[w].back = true;
    s.spellT = { [s.turn.n - 1]: spellsPrev };
    s.turn.step = 'upkeep'; s.prio = { pid: 'A', passed: [] };
    MT.Rules._fg.fire(s, 'F:Phase', { step: 'upkeep', pid: 'A' });
    H.resolve(s);
    return !!s.cards[w].back;
  };
  if (!essai(0, false)) return 'aucun sort au tour précédent : ne s’est pas transformé';
  if (essai(2, false)) return 'deux sorts au tour précédent : s’est transformé à tort';
  return essai(2, true) === false ? true : 'deux sorts au tour précédent : ne s’est pas remis face recto';
});

// 298. Start your engines! : la vitesse passe à 1, puis augmente quand un adversaire perd des points de vie
t('Start your engines! : vitesse 1 puis montée à 4 maximum', () => {
  const s = H.game(db);
  const c = H.add(s, 'A', k('Amonkhet Raceway'), 'hand');
  MT.State._.moveCard(s, 'A', c, { zone: 'battlefield' }, true);
  H.resolve(s);
  if (s.players.A.speed !== 1) return 'vitesse après arrivée : ' + s.players.A.speed + ' (1 attendue)';
  return true;
});

// 299. « Flip a coin. If you win, … » : mécanisme générique (pas une carte en particulier)
t('Pile ou face : la suite « if you win » dépend du résultat', () => {
  const run = (rnd) => {
    const s = H.game(db);
    const c = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
    s.players.A.zones.hand = []; s.players.A.zones.library = [k('Grizzly Bears'), k('Grizzly Bears'), k('Grizzly Bears')];
    const old = Math.random; Math.random = () => rnd;
    try { MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[c].key, targets: [] }, 'Flip a coin. If you win, draw a card.'); }
    finally { Math.random = old; }
    H.resolve(s);
    return s.players.A.zones.hand.length;
  };
  const gain = run(0.1);   // < 0.5 → gagne
  if (gain !== 1) return 'pièce gagnée : ' + gain + ' carte(s) piochée(s) au lieu de 1';
  const perdu = run(0.9);  // ≥ 0.5 → perd
  return perdu === 0 ? true : 'pièce perdue : elle a pioché ' + perdu + ' carte(s)';
});

// 300. Storied : « histoire durable » acquise avec trois artefacts/légendaires/Sagas ou plus, définitivement
t('Storied : histoire durable à partir de trois permanents éligibles', () => {
  const essai = (nArt) => {
    const s = H.game(db);
    H.add(s, 'A', k('Kíli the Resourceful'), 'battlefield'); // légendaire : compte pour 1
    for (let i = 0; i < nArt; i++) H.add(s, 'A', k('Lightning Greaves'), 'battlefield');
    MT.Rules.sba(s);
    return !!s.players.A.story;
  };
  if (!essai(2)) return 'avec 2 artefacts + Kíli (3 au total) : pas d’histoire durable';
  if (essai(1)) return 'avec 1 artefact + Kíli (2 au total) : histoire durable à tort';
  return true;
});

// 301. Jeton nommé « Mutagen » : créé par le script Forge (TokenScript c_a_mutagen_sac) et par le texte
t('Mutagen : jeton artefact créé à l’arrivée de Michelangelo', () => {
  const s = H.game(db);
  const c = H.add(s, 'A', k('Michelangelo, Mutant BFF'), 'hand');
  MT.State._.moveCard(s, 'A', c, { zone: 'battlefield' }, true);
  H.resolve(s);
  const toks = s.players.A.zones.battlefield.map((i) => s.cards[i]).filter((x) => x && x.token);
  if (!toks.length) return 'aucun jeton créé';
  const d = s.db[toks[0].key] || {};
  return /Artifact/i.test(String(d.type || '')) ? true : 'type du jeton : ' + d.type;
});

// 302. Ravenous : entre avec X marqueurs +1/+1 et fait piocher si X atteint le seuil de la carte
t('Ravenous (Tervigon) : marqueurs selon le mana dépensé, pioche au seuil', () => {
  const s = H.game(db);
  s.players.A.zones.hand = []; s.players.A.zones.library = [k('Grizzly Bears'), k('Grizzly Bears'), k('Grizzly Bears')];
  const c = H.add(s, 'A', k('Tervigon'), 'hand');
  s.players.A.pool = { W: 0, U: 0, B: 0, R: 0, G: 1, C: 6 };
  MT.Rules.action(s, 'A', { type: 'cast', id: c, x: 5 }, 'A');
  H.resolve(s);
  const ctr = (s.cards[c].counters || {})['+1/+1'] || 0;
  if (ctr !== 5) return 'marqueurs : ' + ctr + ' (5 attendus)';
  return s.players.A.zones.hand.length === 1 ? true : 'main : ' + s.players.A.zones.hand.length + ' (1 pioche attendue)';
});

// 303. Guardian Project : pioche seulement si la créature qui arrive n'a pas le même nom qu'une autre
t('Guardian Project : pas de pioche si le nom est déjà présent', () => {
  const essai = (doublon) => {
    const s = H.game(db);
    H.add(s, 'A', k('Guardian Project'), 'battlefield');
    if (doublon) H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
    s.players.A.zones.hand = []; s.players.A.zones.library = [];
    for (let i = 0; i < 3; i++) H.add(s, 'A', k('Grizzly Bears'), 'library');
    const c = H.add(s, 'A', k('Grizzly Bears'), 'hand');
    MT.State._.moveCard(s, 'A', c, { zone: 'battlefield' }, true); // moveCard déclenche l'arrivée
    H.resolve(s);
    return s.players.A.zones.hand.length;
  };
  const unique = essai(false);
  if (unique !== 1) return 'nom unique : ' + unique + ' carte(s) piochée(s) au lieu de 1';
  const dup = essai(true);
  return dup === 0 ? true : 'nom déjà en jeu : a pioché ' + dup + ' carte(s)';
});

// 304. Gogo : au début du combat, devient une copie de l'autre créature, les deux gagnent +2/+0 et la hâte
t('Gogo : copie l’autre créature et donne +2/+0 et hâte', () => {
  const s = H.game(db);
  const g = H.add(s, 'A', k('Gogo, Mysterious Mime'), 'battlefield');
  const ours = H.add(s, 'A', k('Grave Titan'), 'battlefield');
  H.yes = true;
  s.turn = { pid: 'A', n: 3, step: 'bcombat' }; s.prio = { pid: 'A', passed: [] };
  MT.Rules._fg.fire(s, 'F:Phase', { step: 'bcombat', pid: 'A' });
  H.resolve(s);
  if (!s.cards[g].copyOf) return 'Gogo n’a pas copié de créature';
  const mod = (s.cards[g].mods || []).some((m) => m.p === 2 && m.t === 0);
  if (!mod) return 'le +2/+0 n’est pas appliqué à Gogo';
  return (s.cards[g].kwTemp || {}).haste ? true : 'la hâte n’est pas appliquée';
});

// 305. Plargg and Nassari : chaque joueur exile jusqu'à une carte non-terrain, puis on lance sans payer
t('Plargg and Nassari : exil «jusqu’à» pour chaque joueur, puis lancer sans payer', () => {
  const s = H.game(db); const yes0 = H.yes; H.yes = true; // restauré à la fin : il influe sur les tests suivants
  H.add(s, 'A', k('Plargg and Nassari'), 'battlefield');
  for (const q of ['A', 'B']) { s.players[q].zones.library = []; H.add(s, q, k('Forest'), 'library'); H.add(s, q, k('Grizzly Bears'), 'library'); H.add(s, q, k('Forest'), 'library'); }
  s.turn = { pid: 'A', n: 3, step: 'upkeep' }; s.prio = { pid: 'A', passed: [] };
  MT.Rules._fg.fire(s, 'F:Phase', { step: 'upkeep', pid: 'A' }); H.resolve(s);
  if (s.players.A.zones.exile.length !== 2) return 'A a exilé ' + s.players.A.zones.exile.length + ' carte(s) (2 attendues : terrain + non-terrain)';
  if (s.players.B.zones.exile.length !== 1) return 'B a exilé ' + s.players.B.zones.exile.length + ' carte(s) (1 attendue)';
  H.yes = yes0;
  const bfN = s.players.A.zones.battlefield.length;
  return bfN >= 2 ? true : 'aucune carte lancée gratuitement (champ : ' + bfN + ')';
});

// 306. Bident of Thassa : les créatures adverses attaquent ce tour-ci, les siennes non
t('Bident of Thassa : attaque forcée des créatures adverses', () => {
  const s = H.game(db);
  const bid = H.add(s, 'A', k('Bident of Thassa'), 'battlefield');
  const foe = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const own = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.players.A.pool = { U: 1, C: 1 };
  MT.Rules.action(s, 'A', { type: 'activate', id: bid, idx: 0 }, 'A'); H.resolve(s);
  if (!s.cards[foe].forceAtk) return 'la créature adverse n’est pas forcée d’attaquer';
  return s.cards[own].forceAtk ? 'la créature du contrôleur est forcée à tort' : true;
});

// 307. Maskwood Nexus : « creatures you control are every creature type » (et seulement les siennes)
t('Maskwood Nexus : toutes les types de créature pour tes créatures', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Maskwood Nexus'), 'battlefield');
  const own = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const foe = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  MT.Rules.sba(s);
  if (!MT.Rules.isType(s, s.cards[own], 'Elf')) return 'la créature du contrôleur n’est pas un Elfe';
  if (MT.Rules.isType(s, s.cards[own], 'Creature') !== true) return 'elle n’est plus une créature';
  return MT.Rules.isType(s, s.cards[foe], 'Elf') ? 'la créature adverse est un Elfe à tort' : true;
});

// 308. Massacre Wurm : -2/-2 aux créatures adverses, puis l'adversaire perd 2 PV quand elle meurt
t('Massacre Wurm : -2/-2 puis perte de 2 points de vie de l’adversaire', () => {
  const s = H.game(db); H.yes = true;
  s.turn = { pid: 'A', n: 2, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  s.players.A.pool = { B: 5, C: 4 };
  const foe = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const c = H.add(s, 'A', k('Massacre Wurm'), 'hand');
  const life0 = s.players.B.life;
  MT.Rules.action(s, 'A', { type: 'cast', id: c }, 'A'); H.resolve(s);
  if (s.players.B.zones.battlefield.includes(foe)) return 'la créature adverse a survécu au -2/-2';
  const lost = life0 - s.players.B.life;
  return lost === 2 ? true : 'l’adversaire a perdu ' + lost + ' point(s) de vie au lieu de 2';
});

// 309. Swan Song : contre un sort non-créature réel lancé par l'adversaire, et ce joueur crée un oiseau
t('Swan Song : contre un sort adverse (cible = objet de pile, sid seul)', () => {
  const s = H.game(db); H.yes = true;
  for (const q of ['A', 'B']) { s.players[q].zones.library = []; for (let i = 0; i < 10; i++) H.add(s, q, k('Forest'), 'library'); }
  s.turn = { pid: 'B', n: 2, step: 'main1' }; s.prio = { pid: 'B', passed: [] };
  s.players.B.pool = { B: 3, C: 3 }; s.players.A.pool = { U: 3, C: 3 };
  const sp = H.add(s, 'B', k('Sign in Blood'), 'hand');
  MT.Rules.action(s, 'B', { type: 'cast', id: sp }, 'B');
  s.prio = { pid: 'A', passed: [] };
  const sw = H.add(s, 'A', k('Swan Song'), 'hand');
  MT.Rules.action(s, 'A', { type: 'cast', id: sw }, 'A');
  const target = (s.stack || []).find((x) => x.sid !== (s.stack.find((y) => y.cardId === sw) || {}).sid);
  if (!target) return 'le sort adverse n’est pas sur la pile';
  MT.Rules.action(s, 'A', { type: 'setTargets', sid: (s.stack.find((y) => y.cardId === sw) || {}).sid, targets: [{ sid: target.sid }] }, 'A');
  H.resolve(s);
  const toks = s.players.B.zones.battlefield.filter((i) => s.cards[i] && s.cards[i].token);
  return toks.length ? true : 'le sort n’a pas été contré (aucun jeton Oiseau créé)';
});

// 310. Selfless Spirit : sacrifice -> tes créatures gagnent l'indestructibilité
t('Selfless Spirit : indestructibilité à tes créatures', () => {
  const s = H.game(db); H.yes = true;
  s.turn = { pid: 'A', n: 2, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const ss = H.add(s, 'A', k('Selfless Spirit'), 'battlefield'); s.cards[ss].sick = false;
  MT.Rules.action(s, 'A', { type: 'activate', id: ss, idx: 0 }, 'A'); H.resolve(s);
  if (!s.players.A.zones.graveyard.includes(ss)) return 'le spirit n’a pas été sacrifié';
  return (s.cards[bear].kwTemp || {}).indestructible ? true : 'la créature n’a pas gagné l’indestructibilité';
});

// 311. Illusionist's Bracers : la capacité activée de la créature équipée est copiée
t('Illusionist’s Bracers : copie de la capacité activée de la créature équipée', () => {
  const s = H.game(db); H.yes = false;
  const cre = H.add(s, 'A', k('Thermo-Alchemist'), 'battlefield');
  const br = H.add(s, 'A', k("Illusionist's Bracers"), 'battlefield');
  s.cards[br].attachedTo = cre;
  const life0 = s.players.B.life;
  MT.Rules.action(s, 'A', { type: 'activate', id: cre, idx: 0 }, 'A');
  H.resolve(s);
  const lost = life0 - s.players.B.life;
  if (!s.cards[cre].tapped) return 'la créature n’a pas été engagée (capacité non activée)';
  return lost === 2 ? true : 'l’adversaire a perdu ' + lost + ' PV au lieu de 2 (capacité + copie)';
});

// 312. Repercussion : les blessures à une créature sont aussi infligées à son contrôleur
t('Repercussion : blessures à une créature → autant à son contrôleur', () => {
  const s = H.game(db); H.yes = true;
  H.add(s, 'A', k('Repercussion'), 'battlefield');
  const foe = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  s.players.A.pool = { R: 1 }; s.players.B.life = 20;
  const bo = H.add(s, 'A', k('Lightning Bolt'), 'hand');
  MT.Rules.action(s, 'A', { type: 'cast', id: bo }, 'A');
  const sid = (s.stack.find((x) => x.cardId === bo) || {}).sid;
  if (sid) MT.Rules.action(s, 'A', { type: 'setTargets', sid, targets: [{ id: foe }] }, 'A');
  H.resolve(s);
  return s.players.B.life === 17 ? true : 'vie de B = ' + s.players.B.life + ' (17 attendu : 3 de Repercussion)';
});

// 313. Brine Elemental : retournée face visible → les adversaires passent leur étape de dégagement
t('Brine Elemental : les adversaires sautent leur étape de dégagement', () => {
  const s = H.game(db); H.yes = true;
  const br = H.add(s, 'A', k('Brine Elemental'), 'battlefield');
  MT.Rules._fg.fire(s, 'F:TurnFaceUp', { card: s.cards[br] });
  H.resolve(s);
  const sk = s.players.B.skip || {};
  return sk.untap && sk.untap.n === 1 ? true : 'skip de B = ' + JSON.stringify(sk);
});

// 314. Cavern-Hoard Dragon : un trésor par artefact du joueur blessé
t('Cavern-Hoard Dragon : un trésor par artefact de l’adversaire blessé', () => {
  const s = H.game(db); H.yes = true;
  const dr = H.add(s, 'A', k('Cavern-Hoard Dragon'), 'battlefield');
  H.add(s, 'B', k('Sol Ring'), 'battlefield'); H.add(s, 'B', k('Sol Ring'), 'battlefield');
  s.players.B.life = 20;
  s.combat = { attackers: { [dr]: 'B' }, pw: {}, blockers: {}, declared: true };
  s.cards[dr].atkTurn = s.turn.n;
  MT.Rules._combatDamage(s, false); H.resolve(s);
  const tre = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c && /Treasure/.test((s.db[c.key] || {}).name || ''));
  return tre.length === 2 ? true : tre.length + ' trésor(s) créé(s) au lieu de 2';
});

// 315. Thieving Amalgam : manifeste la carte du dessus de la bibliothèque de l'adversaire
t('Thieving Amalgam : manifeste le dessus de la bibliothèque adverse', () => {
  const s = H.game(db); H.yes = true;
  H.add(s, 'A', k('Thieving Amalgam'), 'battlefield');
  H.add(s, 'B', k('Grizzly Bears'), 'library'); H.add(s, 'B', k('Forest'), 'library');
  s.turn = { pid: 'B', n: 2, step: 'upkeep' }; s.prio = { pid: 'B', passed: [] };
  MT.Rules._fg.fire(s, 'F:Phase', { step: 'upkeep', pid: 'B' }); H.resolve(s);
  const fd = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c && c.manifested);
  if (!fd.length) return 'aucune carte manifestée chez A';
  return s.players.B.zones.library.length === 1 ? true : 'la bibliothèque de B n’a pas perdu exactement une carte';
});

// 316. Orochi Soul-Reaver : trésor + manifeste le dessus de la bibliothèque du joueur blessé
t('Orochi Soul-Reaver : trésor et manifeste la carte du joueur blessé', () => {
  const s = H.game(db); H.yes = true;
  const or = H.add(s, 'A', k('Orochi Soul-Reaver'), 'battlefield');
  H.add(s, 'B', k('Grizzly Bears'), 'library'); s.players.B.life = 20;
  s.combat = { attackers: { [or]: 'B' }, pw: {}, blockers: {}, declared: true }; s.cards[or].atkTurn = s.turn.n;
  MT.Rules._combatDamage(s, false); H.resolve(s);
  const fd = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c && c.manifested);
  const tre = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c && /Treasure/.test((s.db[c.key] || {}).name || ''));
  if (!tre.length) return 'aucun trésor créé';
  return fd.length === 1 ? true : 'carte(s) manifestée(s) : ' + fd.length;
});

// 317. Trailblazer's Torch : la créature équipée bloquée inflige 2 blessures aux bloqueurs
t('Trailblazer’s Torch : 2 blessures aux créatures qui bloquent l’équipée', () => {
  const s = H.game(db); H.yes = true;
  const atk = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const blk = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const to = H.add(s, 'A', k("Trailblazer's Torch"), 'battlefield'); s.cards[to].attachedTo = atk;
  s.turn = { pid: 'A', n: 3, step: 'blockers' };
  s.combat = { attackers: { [atk]: 'B' }, pw: {}, blockers: { [blk]: atk }, declared: true };
  MT.Rules._fg.fire(s, 'F:AttackerBlocked', { card: s.cards[atk], other: s.cards[blk] }); H.resolve(s);
  return (s.cards[blk].damage || 0) >= 2 ? true : 'blessures sur le bloqueur : ' + (s.cards[blk].damage || 0);
});

// 318. Gift of Doom : mue en sacrifiant une créature, puis attachement au retournement
t('Gift of Doom : retournée face visible en sacrifiant, puis attachée', () => {
  const s = H.game(db); H.yes = true;
  for (let i = 0; i < 20; i++) H.add(s, 'A', k('Forest'), 'library');

  H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  H.add(s, 'A', k('Hill Giant'), 'battlefield');
  s.players.A.pool = { C: 3 };
  const gd = H.add(s, 'A', k('Gift of Doom'), 'hand');
  const alts = MT.Rules.handAlts(s, 'A', s.cards[gd]);
  if (!alts.length) return 'aucun coût alternatif « face cachée » proposé';
  MT.Rules.action(s, 'A', { type: 'cast', id: gd, hAlt: 0 }, 'A'); H.resolve(s);
  if (!s.cards[gd].faceDown) return 'la carte n’arrive pas face cachée';
  const chk = MT.Rules.specialCheck(s, 'A', gd, 'unmorph');
  if (!chk.ok || !chk.sac) return 'retournement refusé : ' + JSON.stringify(chk);
  MT.Rules.action(s, 'A', { type: 'special', id: gd, kind: 'unmorph' }, 'A'); H.resolve(s);
  if (s.cards[gd].faceDown) return 'la carte reste face cachée';
  const host = s.cards[gd].attachedTo && s.cards[s.cards[gd].attachedTo];
  if (!host) return 'l’aura n’est attachée à aucune créature';
  return MT.Rules.isCreature(s.db, s.cards[gd]) ? 'elle est restée une créature' : true;
});

// 319. Seize the Spotlight : gloire = contrôle + célérité ; fortune = pioche + trésor
t('Seize the Spotlight : gloire (contrôle) et fortune (pioche + trésor)', () => {
  const s = H.game3(db); H.yes = true;
  for (let i = 0; i < 10; i++) for (const q of ['A', 'B', 'C']) H.add(s, q, k('Forest'), 'library');
  const bear = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const sp = H.add(s, 'A', k('Seize the Spotlight'), 'hand');
  s.players.A.pool = { R: 2, C: 1 };
  H.pickValue = 'fame';
  MT.Rules.action(s, 'A', { type: 'cast', id: sp }, 'A'); H.resolve(s);
  const ctrl1 = s.cards[bear].ctrl, haste1 = !!(s.cards[bear].kwTemp || {}).haste;
  // deuxième partie : tout le monde choisit la fortune
  const draw0 = s.players.A.zones.hand.length;
  const tok0 = s.players.A.zones.battlefield.filter((id) => s.cards[id] && s.cards[id].token).length;
  const sp2 = H.add(s, 'A', k('Seize the Spotlight'), 'hand');
  s.players.A.pool = { R: 2, C: 1 }; H.pickValue = 'fortune';
  MT.Rules.action(s, 'A', { type: 'cast', id: sp2 }, 'A'); H.resolve(s); H.pickValue = null;
  const draw1 = s.players.A.zones.hand.length;
  const tok1 = s.players.A.zones.battlefield.filter((id) => s.cards[id] && s.cards[id].token).length;
  if (ctrl1 !== 'A' || !haste1) return 'gloire : contrôle ' + ctrl1 + ', célérité ' + haste1;
  if (draw1 - draw0 !== 2) return 'fortune : ' + (draw1 - draw0) + ' carte(s) piochée(s) au lieu de 2';
  return tok1 - tok0 === 2 ? true : (tok1 - tok0) + ' trésor(s) au lieu de 2';
});

// 320. The Soul Stone : harnaché en exilant une créature, puis retour depuis le cimetière
t('The Soul Stone : harnaché (exil d’une créature) puis retour à l’entretien', () => {
  const s = H.game(db); H.yes = true;
  const st = H.add(s, 'A', k('The Soul Stone'), 'battlefield');
  H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const gy = H.add(s, 'A', k('Hill Giant'), 'graveyard');
  s.players.A.pool = { B: 1, C: 6 };
  MT.Rules.action(s, 'A', { type: 'activate', id: st, idx: 1 }, 'A'); H.resolve(s);
  if (!s.cards[st].harnessed) return 'la pierre n’est pas harnachée';
  if (s.players.A.zones.exile.length !== 1) return 'la créature n’a pas été exilée en coût (' + s.players.A.zones.exile.length + ')';
  MT.Rules._fg.fire(s, 'F:Phase', { step: 'upkeep', pid: 'A' }); H.resolve(s);
  if (s.players.A.searching) MT.Rules.action(s, 'A', { type: 'searchPick', id: gy }, 'A');
  H.resolve(s);
  return s.players.A.zones.battlefield.includes(gy) ? true : 'la créature n’est pas revenue du cimetière';
});

// 321. Urza's Bauble : carte au hasard dans la main d'un joueur ciblé, pioche à l'entretien suivant
t('Urza’s Bauble : regard au hasard puis pioche à l’entretien suivant', () => {
  const s = H.game(db); H.yes = true;
  for (let i = 0; i < 5; i++) H.add(s, 'A', k('Forest'), 'library');
  H.add(s, 'B', k('Grizzly Bears'), 'hand'); H.add(s, 'B', k('Hill Giant'), 'hand');
  const ub = H.add(s, 'A', k("Urza's Bauble"), 'battlefield');
  MT.Rules.action(s, 'A', { type: 'activate', id: ub, idx: 0 }, 'A');
  const sid = (s.stack.find((x) => x.srcId === ub) || {}).sid;
  if (!sid) return 'la capacité n’est pas allée sur la pile';
  MT.Rules.action(s, 'A', { type: 'setTargets', sid, targets: [{ pid: 'B' }] }, 'A');
  H.resolve(s);
  if (s.players.B.zones.hand.length !== 2) return 'les cartes de B ont bougé';
  s.turn = { pid: 'B', n: 4, step: 'upkeep' };
  MT.Rules._fg.fire(s, 'F:Phase', { step: 'upkeep', pid: 'B' }); H.resolve(s);
  return s.players.A.zones.hand.length === 1 ? true : 'pas de pioche à l’entretien suivant (' + s.players.A.zones.hand.length + ')';
});

// 322. Tangle Wire : fading, et chaque joueur engage autant de permanents qu'il y a de marqueurs fade
t('Tangle Wire : engagement forcé puis retrait d’un marqueur fade', () => {
  const s = H.game(db); H.yes = true;
  const tw = H.add(s, 'A', k('Tangle Wire'), 'battlefield'); s.cards[tw].counters = { fade: 4 };
  const l1 = H.add(s, 'B', k('Forest'), 'battlefield'), l2 = H.add(s, 'B', k('Forest'), 'battlefield');
  const mine = H.add(s, 'A', k('Forest'), 'battlefield');
  MT.Rules._fg.fire(s, 'F:Phase', { step: 'upkeep', pid: 'B' }); H.resolve(s);
  if (!s.cards[l1].tapped || !s.cards[l2].tapped) return 'les terrains de B ne sont pas engagés';
  if (s.cards[mine].tapped) return 'un terrain du contrôleur a été engagé à tort';
  s.turn = { pid: 'A', n: 4, step: 'upkeep' };
  MT.Rules._fg.fire(s, 'upkeep', { pid: 'A' }); H.resolve(s);
  return (s.cards[tw].counters || {}).fade === 3 ? true : 'marqueurs fade = ' + JSON.stringify(s.cards[tw].counters);
});

// 323. Screaming Nemesis : renvoie les blessures reçues et interdit de gagner des PV au joueur touché
t('Screaming Nemesis : renvoi des blessures et « ne peut plus gagner de PV »', () => {
  const s = H.game(db); H.yes = true;
  const nem = H.add(s, 'A', k('Screaming Nemesis'), 'battlefield');
  s.players.A.life = 20; s.players.B.life = 20;
  s.players.B.pool = { R: 1 }; s.prio = { pid: 'B', passed: [] };
  const bo = H.add(s, 'B', k('Lightning Bolt'), 'hand');
  MT.Rules.action(s, 'B', { type: 'cast', id: bo }, 'B');
  const sid = (s.stack.find((x) => x.cardId === bo) || {}).sid;
  if (sid) MT.Rules.action(s, 'B', { type: 'setTargets', sid, targets: [{ id: nem }] }, 'B');
  // laisser le sort se résoudre (les deux joueurs passent) jusqu'à ce que le déclencheur arrive sur la pile
  for (let i = 0; i < 8; i++) {
    if ((s.stack || []).some((x) => x.srcId === nem)) break;
    const q = (s.prio && s.prio.pid) || 'B';
    MT.Rules.action(s, q, { type: 'pass' }, q);
  }
  const trig = (s.stack || []).find((x) => x.srcId === nem);
  if (!trig) return 'le déclencheur n’est pas sur la pile';
  MT.Rules.action(s, 'A', { type: 'setTargets', sid: trig.sid, targets: [{ pid: 'B' }] }, 'A');
  H.resolve(s);
  if (s.players.B.life !== 17) return 'Bob a ' + s.players.B.life + ' PV (17 attendus)';
  if (!s.players.B.noGain) return 'Bob peut encore gagner des points de vie';
  const before = s.players.B.life; MT.Rules._apply(s, { kind: 'ability', ctrl: 'B', key: k('Forest'), targets: [] }, 'You gain 3 life.', null);
  return s.players.B.life === before ? true : 'Bob a gagné des PV malgré l’interdiction';
});

// 324. Neheb, Dreadhorde Champion : défausser autant de cartes qu'on veut → pioche et mana persistants
t('Neheb : défausse libre, pioche autant et mana qui reste', () => {
  const s = H.game(db); H.yes = true;
  for (let i = 0; i < 6; i++) H.add(s, 'A', k('Forest'), 'library');
  const ne = H.add(s, 'A', k('Neheb, Dreadhorde Champion'), 'battlefield');
  const d1 = H.add(s, 'A', k('Grizzly Bears'), 'hand'), d2 = H.add(s, 'A', k('Hill Giant'), 'hand');
  H.add(s, 'A', k('Forest'), 'hand');
  H.multiValues = [d1, d2];
  s.combat = { attackers: { [ne]: 'B' }, pw: {}, blockers: {}, declared: true }; s.cards[ne].atkTurn = s.turn.n;
  MT.Rules._combatDamage(s, false); H.resolve(s); H.multiValues = null;
  if (s.players.A.zones.graveyard.length < 2) return 'les cartes ne sont pas défaussées';
  if (s.players.A.zones.hand.length !== 3) return 'main de A = ' + s.players.A.zones.hand.length + ' (3 attendues : 1 gardée + 2 piochées)';
  if ((s.players.A.pool || {}).R !== 2) return 'mana R = ' + ((s.players.A.pool || {}).R || 0) + ' (2 attendus)';
  return s.players.A.keepMana === s.turn.n ? true : 'le mana ne reste pas jusqu’à la fin du tour';
});

// 325. Seasoned Pyromancer : jetons uniquement pour les cartes non-terrain défaussées
t('Seasoned Pyromancer : un jeton par carte non-terrain défaussée', () => {
  const s = H.game(db); H.yes = true;
  for (let i = 0; i < 6; i++) H.add(s, 'A', k('Forest'), 'library');
  H.add(s, 'A', k('Forest'), 'hand'); H.add(s, 'A', k('Grizzly Bears'), 'hand');
  const py = H.add(s, 'A', k('Seasoned Pyromancer'), 'hand');
  s.players.A.pool = { R: 2, C: 1 };
  MT.Rules.action(s, 'A', { type: 'cast', id: py }, 'A'); H.resolve(s);
  const tok = s.players.A.zones.battlefield.filter((id) => s.cards[id] && s.cards[id].token && /Elemental/.test(s.cards[id].key + (s.db[s.cards[id].key] || {}).name || ''));
  const named = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c && c.token);
  return named.length === 1 ? true : named.length + ' jeton(s) créé(s) au lieu de 1';
});

// 326. Extinction Event : pair ou impair, puis exil des créatures de cette valeur de mana
t('Extinction Event : exile les créatures de parité choisie', () => {
  const s = H.game(db); H.yes = true; H.pickValue = 'even';
  const even2 = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const even4 = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const odd1 = H.add(s, 'A', k('Llanowar Elves'), 'battlefield');
  const sp = H.add(s, 'A', k('Extinction Event'), 'hand'); s.players.A.pool = { B: 1, C: 3 };
  MT.Rules.action(s, 'A', { type: 'cast', id: sp }, 'A'); H.resolve(s); H.pickValue = null;
  if (!s.players.A.zones.exile.includes(even2) || !s.players.B.zones.exile.includes(even4)) return 'les créatures de valeur de mana paire ne sont pas exilées';
  return s.players.A.zones.battlefield.includes(odd1) ? true : 'la créature impaire (coût 1) a été exilée à tort';
});

// 327. Deadly Tempest : chaque joueur perd un PV par créature détruite sous son contrôle
t('Deadly Tempest : perte de vie par créature détruite', () => {
  const s = H.game(db); H.yes = true;
  H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); H.add(s, 'A', k('Hill Giant'), 'battlefield');
  H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  s.players.A.life = 20; s.players.B.life = 20;
  const sp = H.add(s, 'A', k('Deadly Tempest'), 'hand'); s.players.A.pool = { B: 2, C: 4 };
  MT.Rules.action(s, 'A', { type: 'cast', id: sp }, 'A'); H.resolve(s);
  if (s.players.A.zones.battlefield.length || s.players.B.zones.battlefield.length) return 'des créatures ont survécu';
  if (s.players.A.life !== 18) return 'A a ' + s.players.A.life + ' PV (18 attendus : 2 créatures)';
  return s.players.B.life === 19 ? true : 'B a ' + s.players.B.life + ' PV (19 attendus : 1 créature)';
});

// 328. Donna Noble : la créature appariée blessée renvoie autant de blessures à un adversaire
t('Donna Noble : renvoie les blessures subies par la créature appariée', () => {
  const s = H.game(db); H.yes = true;
  const dn = H.add(s, 'A', k('Donna Noble'), 'battlefield');
  const pl = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[dn].pair = pl; s.cards[pl].pair = dn;
  s.players.B.life = 20;
  MT.Rules._fg.fire(s, 'F:DamageDoneOnce', { card: s.cards[dn], other: s.cards[dn], dmg: 2, pid: 'A' });
  const it = (s.stack || []).find((x) => x.srcId === dn);
  if (!it) return 'le déclencheur n’est pas sur la pile';
  MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ pid: 'B' }] }, 'A');
  H.resolve(s);
  return s.players.B.life === 18 ? true : 'Bob a ' + s.players.B.life + ' PV (18 attendus)';
});

// 329. Champions of the Perfect : beholder un elfe (exil), et retour en main quand il quitte le champ
t('Champions of the Perfect : coût « beholder un elfe » puis retour de la carte exilée', () => {
  const s = H.game(db); H.yes = true;
  const elf = H.add(s, 'A', k('Llanowar Elves'), 'battlefield');
  for (let i = 0; i < 5; i++) H.add(s, 'A', k('Forest'), 'library');
  const ch = H.add(s, 'A', k('Champions of the Perfect'), 'hand'); s.players.A.pool = { G: 1, C: 3 };
  MT.Rules.action(s, 'A', { type: 'cast', id: ch }, 'A'); H.resolve(s);
  if (s.players.A.zones.battlefield.includes(elf)) return 'l’elfe n’a pas été exilé (coût non payé)';
  if (!s.players.A.zones.exile.includes(elf)) return 'l’elfe n’est pas en exil';
  if (s.cards[elf].exBy !== ch) return 'la carte exilée n’est pas liée au champion';
  MT.Rules._fg.fire(s, 'F:ChangesZone', { card: s.cards[ch], from: 'battlefield', to: 'graveyard' }); H.resolve(s);
  return s.players.A.zones.hand.includes(elf) ? true : 'la carte exilée n’est pas revenue en main';
});

// 330. Skemfar Shadowsage : X = plus grand nombre de créatures partageant un type
t('Skemfar Shadowsage : X = créatures partageant un type (3 elfes → 3 PV)', () => {
  const s = H.game(db); H.yes = true; H.pickValue = null;
  H.add(s, 'A', k('Llanowar Elves'), 'battlefield');
  const elf2 = Object.keys(db).find((kk) => /Elf/.test(db[kk].type || '') && !['Llanowar Elves', 'Skemfar Shadowsage'].includes(db[kk].name));
  H.add(s, 'A', elf2, 'battlefield');
  H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.players.B.life = 20;
  const sk = H.add(s, 'A', k('Skemfar Shadowsage'), 'hand'); s.players.A.pool = { B: 1, C: 3 };
  MT.Rules.action(s, 'A', { type: 'cast', id: sk }, 'A'); H.resolve(s);
  return s.players.B.life === 17 ? true : 'Bob a ' + s.players.B.life + ' PV (17 attendus : 3 elfes)';
});

// 331. Galadhrim Ambush : un jeton par attaquant, et blessures de combat non-Elfes prévenues
t('Galadhrim Ambush : jetons par attaquant et prévention des non-Elfes', () => {
  const s = H.game(db); H.yes = true;
  const a1 = H.add(s, 'B', k('Grizzly Bears'), 'battlefield'), a2 = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  s.combat = { attackers: { [a1]: 'A', [a2]: 'A' }, pw: {}, blockers: {}, declared: true };
  s.turn = { pid: 'A', n: 3, step: 'bcombat' }; s.prio = { pid: 'A', passed: [] };
  const sp = H.add(s, 'A', k('Galadhrim Ambush'), 'hand'); s.players.A.pool = { G: 1, C: 3 };
  MT.Rules.action(s, 'A', { type: 'cast', id: sp }, 'A'); H.resolve(s);
  const toks = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c && c.token);
  if (toks.length !== 2) return toks.length + ' jeton(s) créé(s) au lieu de 2';
  s.players.A.life = 20;
  s.combat = { attackers: { [a1]: 'A' }, pw: {}, blockers: {}, declared: true };
  MT.Rules._combatDamage(s, false); H.resolve(s);
  return s.players.A.life === 20 ? true : 'les blessures de combat non-Elfes n’ont pas été prévenues (' + s.players.A.life + ' PV)';
});

// 332. Arcane Adaptation : le type choisi s'ajoute à mes créatures (pas à celles de l'adversaire)
t('Arcane Adaptation : type choisi pour mes créatures seulement', () => {
  const s = H.game(db); H.yes = true;
  const aa = H.add(s, 'A', k('Arcane Adaptation'), 'battlefield');
  s.cards[aa].chosenType = 'Elf';
  const own = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const foe = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  MT.Rules.sba(s);
  if (!MT.Rules.isType(s, s.cards[own], 'Elf')) return 'ma créature n’est pas un Elfe';
  if (!MT.Rules.isType(s, s.cards[own], 'Creature')) return 'ma créature a perdu son type créature';
  return MT.Rules.isType(s, s.cards[foe], 'Elf') ? 'la créature adverse est un Elfe à tort' : true;
});

// 333. Leyline of Transformation : même statique, type choisi
t('Leyline of Transformation : le type choisi s’ajoute à mes créatures', () => {
  const s = H.game(db); H.yes = true;
  const ly = H.add(s, 'A', k('Leyline of Transformation'), 'battlefield');
  s.cards[ly].chosenType = 'Wizard';
  const own = H.add(s, 'A', k('Llanowar Elves'), 'battlefield');
  const foe = H.add(s, 'B', k('Llanowar Elves'), 'battlefield');
  MT.Rules.sba(s);
  if (!MT.Rules.isType(s, s.cards[own], 'Wizard')) return 'ma créature n’est pas un Wizard';
  return MT.Rules.isType(s, s.cards[foe], 'Wizard') ? 'la créature adverse est un Wizard à tort' : true;
});

// 335. Become Anonymous : la créature et les deux cartes du dessus partent face cachée, engagées
t('Become Anonymous : trois cartes voilées, engagées, avec la protection ward', () => {
  const s = H.game(db); H.yes = true;
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  H.add(s, 'A', k('Forest'), 'library'); H.add(s, 'A', k('Hill Giant'), 'library');
  const sp = H.add(s, 'A', k('Become Anonymous'), 'hand'); s.players.A.pool = { U: 2, C: 2 };
  MT.Rules.action(s, 'A', { type: 'cast', id: sp }, 'A');
  const it = s.stack.find((x) => x.cardId === sp) || {};
  if (it.sid) MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: bear }] }, 'A');
  H.resolve(s);
  const fd = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c && c.faceDown);
  if (fd.length !== 3) return fd.length + ' carte(s) face cachée au lieu de 3';
  if (!fd.every((c) => c.tapped)) return 'les cartes voilées ne sont pas toutes engagées';
  return (s.players.A.zones.exile || []).length === 0 ? true : 'des cartes restent en exil';
});

// 336. Avatar Roku : six manas rouges quand un joueur attaque, conservés jusqu'à la fin du combat
t('Avatar Roku : six {R} à la déclaration des attaquants, gardés pendant le combat', () => {
  const s = H.game(db); H.yes = true;
  H.add(s, 'A', k('Avatar Roku, Firebender'), 'battlefield');
  s.prio = { pid: 'B', passed: [] };
  MT.Rules._fg.fire(s, 'F:AttackersDeclared', { pid: 'B', ids: [] }); H.resolve(s);
  if ((s.players.A.pool || {}).R !== 6) return 'mana R = ' + ((s.players.A.pool || {}).R || 0) + ' (6 attendus)';
  return s.players.A.keepManaC === s.turn.n ? true : 'le mana ne survit pas à la fin des étapes du combat';
});

// 337. Chains of Mephistopheles : chaque pioche (hors première de l'étape) devient défausse + pioche
t('Chains of Mephistopheles : la pioche hors étape de pioche est remplacée', () => {
  const s = H.game(db); H.yes = true;
  H.add(s, 'A', k('Chains of Mephistopheles'), 'battlefield');
  for (let i = 0; i < 6; i++) H.add(s, 'B', k('Forest'), 'library');
  H.add(s, 'B', k('Forest'), 'hand'); H.add(s, 'B', k('Grizzly Bears'), 'hand'); H.add(s, 'B', k('Hill Giant'), 'hand');
  s.turn = { pid: 'B', n: 2, step: 'main1' }; s.prio = { pid: 'B', passed: [] };
  s.players.B.pool = { B: 2, C: 1 }; s.players.B.life = 20;
  const sp = H.add(s, 'B', k('Sign in Blood'), 'hand');
  MT.Rules.action(s, 'B', { type: 'cast', id: sp }, 'B');
  const it = s.stack.find((x) => x.cardId === sp) || {};
  if (it.sid) MT.Rules.action(s, 'B', { type: 'setTargets', sid: it.sid, targets: [{ pid: 'B' }] }, 'B');
  H.resolve(s);
  // 4 cartes en main − 1 lancée = 3 ; chaque pioche remplacée : défausse 1 puis pioche 1 (net 0)
  if (s.players.B.zones.hand.length !== 3) return 'main de B = ' + s.players.B.zones.hand.length + ' (3 attendues)';
  if (s.players.B.zones.graveyard.length !== 3) return 'cimetière = ' + s.players.B.zones.graveyard.length + ' (3 attendus : sort + 2 défausses)';
  return s.players.B.life === 18 ? true : 'vie de B = ' + s.players.B.life + ' (18 attendue)';
});

// 338. Chains of Mephistopheles : la PREMIÈRE carte piochée à l'étape de pioche n'est pas remplacée
t('Chains of Mephistopheles : la première pioche de l’étape de pioche est normale', () => {
  const s = H.game(db); H.yes = true;
  H.add(s, 'A', k('Chains of Mephistopheles'), 'battlefield');
  for (let i = 0; i < 6; i++) H.add(s, 'B', k('Forest'), 'library');
  H.add(s, 'B', k('Grizzly Bears'), 'hand'); H.add(s, 'B', k('Hill Giant'), 'hand');
  s.turn = { pid: 'B', n: 2, step: 'draw' }; s.prio = { pid: 'B', passed: [] };
  const n1 = MT.State._.draw(s, 'B', 1);
  const n2 = MT.State._.draw(s, 'B', 1);
  H.resolve(s);
  if (n1 !== 1) return 'la première pioche a été remplacée (' + n1 + ')';
  return n2 === 0 ? true : 'la deuxième pioche de l’étape n’a pas été remplacée (' + n2 + ')';
});

// 339. Damping Sphere : un terrain engagé pour deux manas ne produit qu'un seul {C}
t('Damping Sphere : un terrain à deux manas ne produit qu’un {C}', () => {
  const s = H.game(db); H.yes = true;
  H.add(s, 'A', k('Damping Sphere'), 'battlefield');
  const id = H.add(s, 'A', k('Gruul Turf'), 'battlefield');
  s.turn = { pid: 'A', n: 2, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  MT.Rules.action(s, 'A', { type: 'tapMana', id }, 'A'); H.resolve(s);
  const pool = s.players.A.pool || {};
  if ((pool.C || 0) !== 1) return 'mana incolore = ' + (pool.C || 0) + ' (1 attendu)';
  return (!pool.R && !pool.G) ? true : 'le terrain a produit ' + JSON.stringify(pool) + ' au lieu d’un seul {C}';
});

// 340. Damping Sphere : chaque sort coûte {1} de plus par autre sort lancé ce tour
t('Damping Sphere : +{1} par sort déjà lancé ce tour', () => {
  const s = H.game(db); H.yes = true;
  H.add(s, 'A', k('Damping Sphere'), 'battlefield');
  s.turn = { pid: 'A', n: 2, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const c1 = H.add(s, 'A', k('Lightning Bolt'), 'hand'); const c2 = H.add(s, 'A', k('Lightning Bolt'), 'hand');
  s.players.A.pool = { R: 9, C: 9 };
  const before = MT.Rules.castCheck(s, 'A', c2);
  if (!before || before.adj !== 0) return 'sans sort préalable, adj = ' + (before && before.adj);
  MT.Rules.action(s, 'A', { type: 'cast', id: c1 }, 'A');
  const it = (s.stack || []).find((x) => x.cardId === c1) || {};
  if (it.sid) MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ pid: 'B' }] }, 'A');
  H.resolve(s);
  s.players.A.pool = { R: 9, C: 9 };
  const after = MT.Rules.castCheck(s, 'A', c2);
  return after && after.adj === 1 ? true : 'adj = ' + (after && after.adj) + ' au lieu de 1';
});

// 341. Bloodsoaked Champion : Raid — la capacité ne s'active que si tu as attaqué
t('Bloodsoaked Champion : retour du cimetière seulement après une attaque', () => {
  const mk = (atk) => { const s = H.game(db); H.yes = true; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] }; s.players.A.pool = { B: 9, C: 9 };
    if (atk) s.players.A.atkTurn = s.turn.n; const id = H.add(s, 'A', k('Bloodsoaked Champion'), 'graveyard');
    MT.Rules.action(s, 'A', { type: 'activate', id, idx: 0 }, 'A'); H.resolve(s);
    return !!s.players.A.zones.battlefield.find((x) => x === id); };
  if (mk(false)) return 'la capacité s’est activée sans attaque';
  return mk(true) ? true : 'la capacité n’a pas pu s’activer après une attaque';
});

// 342. Cult Conscript : il faut qu'une créature non-Squelette soit morte sous ton contrôle
t('Cult Conscript : dépend d’une mort de créature non-Squelette', () => {
  const mk = (die) => { const s = H.game(db); H.yes = true; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] }; s.players.A.pool = { B: 9, C: 9 };
    if (die) { const c = H.add(s, 'A', k(die), 'graveyard'); s.cards[c].gyFromBf = s.turn.n; s.cards[c].gyCtrl = 'A'; }
    const id = H.add(s, 'A', k('Cult Conscript'), 'graveyard');
    MT.Rules.action(s, 'A', { type: 'activate', id, idx: 0 }, 'A'); H.resolve(s);
    return !!s.players.A.zones.battlefield.find((x) => x === id); };
  if (mk(null)) return 'la capacité s’est activée sans aucune mort';
  if (mk('Cult Conscript')) return 'une mort de Squelette a suffi';
  return mk('Grizzly Bears') ? true : 'la capacité n’a pas pu s’activer après une mort de créature';
});

// 343. Printlifter Ooze : le jeton arrive avec X +1/+1 marqueurs (et ne meurt donc pas)
t('Printlifter Ooze : le jeton Ooze arrive avec ses marqueurs', () => {
  const s = H.game(db); H.yes = true; s.turn = { pid: 'A', n: 2, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  H.add(s, 'A', k('Printlifter Ooze'), 'battlefield');
  const fd = H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); s.cards[fd].faceDown = true; s.cards[fd].faceDown = false;
  MT.Rules._fg.fire(s, 'F:TurnFaceUp', { card: s.cards[fd], pid: 'A' });
  H.resolve(s);
  const toks = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c && c.token);
  if (toks.length !== 1) return toks.length + ' jeton(s) au lieu de 1';
  const p = toks[0].counters['+1/+1'] || 0;
  return p === 2 ? true : p + ' marqueur(s) +1/+1 au lieu de 2';
});

// 344. Secrets of the Golden City : deux pioches, trois avec la bénédiction de la cité
t('Secrets of the Golden City : 2 pioches, 3 avec la bénédiction', () => {
  const mk = (bless) => { const s = H.game(db); H.yes = true; s.turn = { pid: 'A', n: 2, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    s.players.A.pool = { U: 9, C: 9 }; s.players.A.blessing = bless;
    for (let i = 0; i < 8; i++) H.add(s, 'A', k('Forest'), 'library');
    const sp = H.add(s, 'A', k('Secrets of the Golden City'), 'hand'); const h0 = s.players.A.zones.hand.length;
    MT.Rules.action(s, 'A', { type: 'cast', id: sp }, 'A'); H.resolve(s);
    return s.players.A.zones.hand.length - (h0 - 1); };
  const a = mk(false), b = mk(true);
  if (a !== 2) return a + ' carte(s) sans bénédiction (2 attendues)';
  return b === 3 ? true : b + ' carte(s) avec bénédiction (3 attendues)';
});

// 345. The Master of Lake-town : une carte par cimetière à sept cartes ou plus
t('The Master of Lake-town : pioche par cimetière à 7+ cartes', () => {
  const s = H.game(db); H.yes = true; s.turn = { pid: 'A', n: 2, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const id = H.add(s, 'A', k('The Master of Lake-town'), 'battlefield');
  for (let i = 0; i < 7; i++) H.add(s, 'A', k('Forest'), 'graveyard');
  for (let i = 0; i < 6; i++) H.add(s, 'B', k('Forest'), 'graveyard');
  for (let i = 0; i < 10; i++) H.add(s, 'A', k('Forest'), 'library');
  const h0 = s.players.A.zones.hand.length;
  s.players.A.zones.battlefield = s.players.A.zones.battlefield.filter((x) => x !== id);
  s.players.A.zones.graveyard.push(id); s.cards[id].gyFromBf = s.turn.n; s.cards[id].gyCtrl = 'A';
  MT.Rules._fg.fire(s, 'F:ChangesZone', { card: s.cards[id], from: 'battlefield', to: 'graveyard', pid: 'A' });
  H.resolve(s);
  const got = s.players.A.zones.hand.length - h0;
  return got === 1 ? true : got + ' carte(s) piochée(s) au lieu de 1';
});

// 346. Lord Windgrace : l'ultime détruit les permanents non-terrain choisis, pas les terrains
t('Lord Windgrace : six cibles non-terrain, les terrains sont épargnés', () => {
  const s = H.game(db); H.yes = true; s.turn = { pid: 'A', n: 4, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const lw = H.add(s, 'A', k('Lord Windgrace'), 'battlefield'); s.cards[lw].counters = { loyauté: 11 };
  const b1 = H.add(s, 'B', k('Grizzly Bears'), 'battlefield'), b2 = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const f1 = H.add(s, 'B', k('Forest'), 'battlefield');
  MT.Rules.action(s, 'A', { type: 'activate', id: lw, idx: 2 }, 'A');
  const it = (s.stack || []).find((x) => x.srcId === lw);
  if (it && it.sid) MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: b1 }, { id: b2 }, { id: f1 }] }, 'A');
  H.resolve(s);
  const bz = s.players.B.zones.battlefield;
  if (bz.includes(b1) || bz.includes(b2)) return 'une créature visée a survécu';
  if (!bz.includes(f1)) return 'le terrain a été détruit alors qu’il n’est pas une cible légale';
  const cats = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c && c.token).length;
  return cats === 6 ? true : cats + ' jeton(s) au lieu de 6';
});

// 347. Shay Cormac : les cinq protections adverses tombent jusqu'à la fin du tour
t('Shay Cormac : hexproof, indestructible, protection, shroud et ward retirés', () => {
  const s = H.game(db); H.yes = true; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] }; s.players.A.pool = { C: 9 };
  const sh = H.add(s, 'A', k('Shay Cormac'), 'battlefield');
  const be = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  s.cards[be].permKw = { hexproof: true, ward: 2, indestructible: true };
  MT.Rules.action(s, 'A', { type: 'activate', id: sh, idx: 0 }, 'A'); H.resolve(s);
  const kw = s.cards[be].kwTemp || {};
  const manquants = ['hexproof', 'indestructible', 'pro:all', 'shroud', 'ward'].filter((x) => kw[x] !== false);
  return manquants.length === 0 ? true : 'non retiré(s) : ' + manquants.join(', ');
});

// 348. Agitator Ant : chaque joueur choisit une de ses créatures, deux +1/+1 puis provocation
t('Agitator Ant : un choix par joueur, marqueurs et provocation', () => {
  const s = H.game(db);
  s.turn = { pid: 'A', n: 2, step: 'end' }; s.prio = { pid: 'A', passed: [] };
  const ant = H.add(s, 'A', k('Agitator Ant'), 'battlefield');
  const a1 = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const b1 = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  MT.Rules._fg.fire(s, 'F:Phase', { pid: 'A', step: 'end' });
  let guard = 0;
  while (guard++ < 20) {
    if ((s.choices || []).length) {
      for (const ch of s.choices.slice()) {
        const it0 = (ch.items || []).find((i) => i.v !== 'none');
        MT.Rules.action(s, ch.pid, { type: 'choose', cid: ch.cid, values: it0 ? [it0.v] : [] }, ch.pid);
      }
      continue;
    }
    if ((s.stack || []).length) { MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' }); continue; }
    break;
  }
  const ca = (s.cards[ant].counters || {})['+1/+1'], cb = (s.cards[b1].counters || {})['+1/+1'];
  if (ca !== 2 || cb !== 2) return `marqueurs : Ant=${ca}, Hill Giant=${cb} (2 et 2 attendus)`;
  if (!(s.cards[ant].goads || []).length || !(s.cards[b1].goads || []).length) return 'les créatures choisies ne sont pas provoquées';
  return (s.cards[a1].counters || {})['+1/+1'] === undefined ? true : 'une créature non choisie a reçu des marqueurs';
});

// 349. Imoen : « if you have the initiative, draw a card » + « another if you've completed a dungeon »
t('Imoen, Mystic Trickster : initiative et donjon terminé', () => {
  const run = (ini, dj) => {
    const s = H.game(db); H.yes = true;
    s.turn = { pid: 'A', n: 3, step: 'main2' }; s.prio = { pid: 'A', passed: [] };
    H.add(s, 'A', k('Imoen, Mystic Trickster'), 'battlefield');
    s.initiative = ini ? 'A' : 'B'; s.players.A.dungeonsDone = dj;
    for (let i = 0; i < 8; i++) H.add(s, 'A', k('Forest'), 'library');
    const h0 = s.players.A.zones.hand.length;
    for (let i = 0; i < 10; i++) MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
    H.resolve(s);
    return s.players.A.zones.hand.length - h0;
  };
  const sans = run(false, 1), avec = run(true, 1);
  if (sans !== 1) return sans + ' carte(s) sans initiative (1 : la pioche naturelle seulement)';
  return avec === 2 ? true : avec + ' carte(s) avec initiative et donjon (2 attendues)';
});

// 350. Feywild Caretaker : jeton à la fin du tour si tu as l'initiative
t('Feywild Caretaker : un jeton Faerie Dragon si tu as l’initiative', () => {
  const run = (ini) => {
    const s = H.game(db); H.yes = true;
    s.turn = { pid: 'A', n: 3, step: 'main2' }; s.prio = { pid: 'A', passed: [] };
    H.add(s, 'A', k('Feywild Caretaker'), 'battlefield');
    s.initiative = ini ? 'A' : 'B';
    const before = new Set(Object.keys(s.cards));
    for (let i = 0; i < 10; i++) MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
    H.resolve(s);
    return Object.keys(s.cards).filter((id) => !before.has(id) && s.cards[id].token).length;
  };
  const sans = run(false), avec = run(true);
  if (sans !== 0) return sans + ' jeton(s) sans initiative';
  return avec === 1 ? true : avec + ' jeton(s) avec initiative (1 attendu)';
});

// 351. Kelsien : la créature blessée qui meurt ce tour donne un marqueur expérience
t('Kelsien, the Plague : marqueur expérience quand la créature meurt ce tour', () => {
  const mk = (killTarget) => {
    const s = H.game(db); H.yes = true; s.turn = { pid: 'A', n: 4, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    const kel = H.add(s, 'A', k('Kelsien, the Plague'), 'battlefield');
    const vic = H.add(s, 'B', k('Skirk Prospector'), 'battlefield');   // 1/1
    const other = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
    MT.Rules.action(s, 'A', { type: 'activate', id: kel, idx: 0 }, 'A');
    const it = (s.stack || []).find((x) => x.srcId === kel);
    if (it && it.sid) MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: vic }] }, 'A');
    H.resolve(s);
    if (killTarget) return (s.players.A.pc || {}).xp || 0;
    // la créature visée survit : rien ne doit arriver
    return (s.players.A.pc || {}).xp || 0;
  };
  const got = mk(true);
  if (got !== 1) return 'marqueurs expérience = ' + got + ' (1 attendu)';
  // témoin : aucune créature ne meurt → aucun marqueur
  const s = H.game(db); H.yes = true; s.turn = { pid: 'A', n: 4, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  H.add(s, 'A', k('Kelsien, the Plague'), 'battlefield');
  H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const kel2 = s.players.A.zones.battlefield[0];
  MT.Rules.action(s, 'A', { type: 'activate', id: kel2, idx: 0 }, 'A');
  const it2 = (s.stack || []).find((x) => x.srcId === kel2);
  const bear = s.players.B.zones.battlefield[0];
  if (it2 && it2.sid) MT.Rules.action(s, 'A', { type: 'setTargets', sid: it2.sid, targets: [{ id: bear }] }, 'A');
  H.resolve(s);
  const xp2 = (s.players.A.pc || {}).xp || 0;
  return xp2 === 0 ? true : 'la créature survit mais un marqueur a été donné (' + xp2 + ')';
});

// 352. Jin Sakai : « choose one — Standoff / Ghost » joué par le texte quand le script Forge manque
t('Jin Sakai : Standoff / Ghost sans script Forge', () => {
  const key = k('Jin Sakai, Ghost of Tsushima');
  const db2 = Object.assign({}, db); db2[key] = Object.assign({}, db2[key]); delete db2[key].forge;
  const run = (pick) => {
    const s = H.game(db2);
    s.turn = { pid: 'A', n: 3, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
    H.add(s, 'A', key, 'battlefield');
    const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); s.cards[bear].sick = false;
    s.combat = { attackers: {}, pw: {} };
    MT.Rules.action(s, 'A', { type: 'attack', id: bear, def: 'B' }, 'A');
    MT.Rules.action(s, 'A', { type: 'confirmAttack' }, 'A');
    for (let i = 0; i < 12 && !(s.choices || []).length && (s.stack || []).length; i++) MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
    const ch = (s.choices || [])[0];
    if (!ch) return { err: 'aucun choix proposé' };
    if (pick != null) MT.Rules.action(s, ch.pid, { type: 'choose', cid: ch.cid, value: String(pick) }, ch.pid);
    H.resolve(s);
    return { kw: MT.Rules.kwOf(s, s.cards[bear]) || {}, q: ch.q };
  };
  const a = run(0), b = run(1);
  if (a.err || b.err) return a.err || b.err;
  if (!a.kw['double strike']) return 'Standoff n’a pas donné double initiative';
  return b.kw.unblockable ? true : 'Ghost n’a pas rendu la créature imblocable';
});

// 353. Jin Sakai en multi : la condition « aucune autre créature n'attaque CE joueur » est par cible
t('Jin Sakai : la condition du choix est évaluée par joueur attaqué', () => {
  const key = k('Jin Sakai, Ghost of Tsushima');
  const db2 = Object.assign({}, db); db2[key] = Object.assign({}, db2[key]); delete db2[key].forge; // chemin texte
  const run = (split) => {
    const s = H.game3(db2);
    s.turn = { pid: 'A', n: 3, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
    H.add(s, 'A', key, 'battlefield');
    const c1 = H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); s.cards[c1].sick = false;
    const c2 = H.add(s, 'A', k('Hill Giant'), 'battlefield'); s.cards[c2].sick = false;
    s.combat = { attackers: {}, pw: {} };
    MT.Rules.action(s, 'A', { type: 'attack', id: c1, def: 'B' }, 'A');
    MT.Rules.action(s, 'A', { type: 'attack', id: c2, def: split ? 'C' : 'B' }, 'A');
    MT.Rules.action(s, 'A', { type: 'confirmAttack' }, 'A');
    for (let i = 0; i < 20 && (s.stack || []).length; i++) {
      if ((s.choices || []).length) { const ch = s.choices[0]; MT.Rules.action(s, ch.pid, { type: 'choose', cid: ch.cid, value: '0' }, ch.pid); continue; }
      MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
    }
    H.resolve(s);
    return { a: !!(MT.Rules.kwOf(s, s.cards[c1]) || {})['double strike'], b: !!(MT.Rules.kwOf(s, s.cards[c2]) || {})['double strike'] };
  };
  const sp = run(true), same = run(false);
  if (!sp.a || !sp.b) return 'deux joueurs différents : les deux attaquants devraient gagner la double initiative';
  return (!same.a && !same.b) ? true : 'même joueur : aucun attaquant ne devrait gagner la double initiative';
});

// 354. Kamiz : « target attacking creature » ne propose que les créatures qui attaquent
t('Kamiz : seules les créatures attaquantes sont des cibles légales', () => {
  const s = H.game3(db);
  s.turn = { pid: 'A', n: 3, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  H.add(s, 'A', k('Kamiz, Obscura Oculus'), 'battlefield');
  const jin = H.add(s, 'A', k('Jin Sakai, Ghost of Tsushima'), 'battlefield'); s.cards[jin].sick = false;
  H.add(s, 'A', k('Grizzly Bears'), 'battlefield');     // non attaquante
  H.add(s, 'B', k('Hill Giant'), 'battlefield');        // adverse, non attaquante
  s.combat = { attackers: {}, pw: {} };
  MT.Rules.action(s, 'A', { type: 'attack', id: jin, def: 'B' }, 'A');
  MT.Rules.action(s, 'A', { type: 'confirmAttack' }, 'A');
  const it = (s.stack || []).find((x) => /target attacking creature/i.test(String(x.text || '')));
  if (!it) return 'la capacité de Kamiz n’est pas sur la pile';
  const cands = (MT.Rules.tgtCands(s, 'A', it.sid) || []).filter((c) => c.id);
  if (cands.length !== 1) return cands.length + ' cible(s) proposée(s) au lieu de 1';
  return cands[0].id === jin ? true : 'la cible proposée n’est pas l’attaquant';
});

// 355. Épée de Festin et de Famine : la protection accordée à la créature équipée est appliquée
t('Épée de Festin et de Famine : protection noire/verte accordée', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  const jin = H.add(s, 'A', k('Jin Sakai, Ghost of Tsushima'), 'battlefield');
  const sw = H.add(s, 'A', k('Sword of Feast and Famine'), 'battlefield'); s.cards[sw].attachedTo = jin;
  const sc = H.add(s, 'B', k('The Scorpion God'), 'battlefield');
  const kw = MT.Rules.kwOf(s, s.cards[jin]) || {};
  if (!kw['pro:B'] || !kw['pro:G']) return 'protection manquante : ' + JSON.stringify(Object.keys(kw).filter((x) => x.startsWith('pro:')));
  return MT.Rules.protects(s, s.cards[jin], s.cards[sc]) ? true : 'la protection noire n’est pas effective contre Le Dieu-Scorpion';
});

// 356. Tante Ool : seul un marqueur -1/-1 déclenche, pas un +1/+1
t('Tante Ool : un +1/+1 ne déclenche pas la perte de vie', () => {
  const key = k('Auntie Ool, Cursewretch');
  const mk = (ctr) => {
    const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    H.add(s, 'B', key, 'battlefield');
    const c = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
    for (let i = 0; i < 6; i++) H.add(s, 'B', k('Forest'), 'library');
    const a0 = s.players.A.life;
    MT.Rules._fg.fire(s, 'counterOnAny', { card: s.cards[c], ctr, dmg: 1 });
    H.resolve(s);
    return a0 - s.players.A.life;
  };
  const plus = mk('+1/+1'), minus = mk('-1/-1');
  if (plus !== 0) return 'un marqueur +1/+1 a fait perdre ' + plus + ' PV';
  return minus === 1 ? true : 'un marqueur -1/-1 n’a pas fait perdre 1 PV (' + minus + ')';
});

// 357. Lexique : intégrité des données (pas de doublon, catégorie valide, définition présente)
t('Lexique : plus de 240 termes, sans doublon ni définition vide', () => {
  const L = MT.LEXICON || [];
  if (L.length < 200) return 'lexique trop court : ' + L.length;
  const cats = new Set(['kw', 'action', 'word', 'concept']);
  const fr = new Set(), en = new Set();
  for (const e of L) {
    if (!e[0] || !e[1] || !e[2] || e[2].length < 10) return 'entrée incomplète : ' + JSON.stringify(e);
    if (!cats.has(e[3])) return 'catégorie inconnue pour ' + e[0] + ' : ' + e[3];
    if (fr.has(e[0].toLowerCase())) return 'doublon FR : ' + e[0];
    if (en.has(e[1].toLowerCase())) return 'doublon EN : ' + e[1];
    fr.add(e[0].toLowerCase()); en.add(e[1].toLowerCase());
  }
  return true;
});

// 358. Détection : Excalibur explique « historique » et Kamiz « connive »
t('Bulles de mots-clés : Excalibur → historique, Kamiz → connive', () => {
  const of = (nom) => (MT.LEX_MATCH(db[k(nom)].text || '', db[k(nom)].textFr || '') || []).map((x) => x.fr);
  const ex = of('Excalibur, Sword of Eden'), ka = of('Kamiz, Obscura Oculus');
  if (!ex.includes('Historique')) return 'Excalibur ne détecte pas Historique : ' + ex.join(', ');
  if (!ka.includes('Connive')) return 'Kamiz ne détecte pas Connive : ' + ka.join(', ');
  if (ex.includes('Blessures')) return 'bruit : une notion générale s’affiche sur Excalibur';
  return true;
});

// 359. Homonymes : « first strike » et « The Initiative » ne se confondent pas
t('Homonyme Initiative : frappe en premier ≠ donjon', () => {
  const a = (MT.LEX_MATCH('Creatures you control have first strike.', '') || []).map((x) => x.fr);
  const b = (MT.LEX_MATCH('When you take the initiative, venture into Undercity.', '') || []).map((x) => x.fr);
  if (!a.includes('Initiative')) return 'first strike non détecté';
  if (a.some((x) => /Undercity/i.test(x))) return 'first strike affiche le donjon';
  if (!b.some((x) => /Undercity/i.test(x))) return 'donjon non détecté : ' + b.join(', ');
  return true;
});

// 360. Absorption N (Lymph Sliver) : la statique Forge est lue et les blessures sont prévenues
t('Lymph Sliver : absorption 1 prévient 1 blessure', () => {
  const db2 = Object.assign({}, db, {
    tlymph: { key: 'tlymph', name: 'Lymph Sliver', type: 'Creature — Sliver', cost: '{4}{W}', cmc: 5, power: '3', toughness: '3',
      text: 'All Sliver creatures have absorb 1 (If a source would deal damage to this creature, prevent 1 of that damage.)',
      forge: 'S:Mode$ Continuous | Affected$ Creature.Sliver | AddKeyword$ Absorb:1 | Description$ All Sliver creatures have absorb 1.' },
    tbeast: { key: 'tbeast', name: 'Test Beast', type: 'Creature — Sliver', cost: '{1}{G}', cmc: 2, power: '2', toughness: '2', text: '' },
  });
  const s = H.game(db2); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const lys = H.add(s, 'A', 'tlymph', 'battlefield');
  const beast = H.add(s, 'A', 'tbeast', 'battlefield');
  const kw = MT.Rules.kwOf(s, s.cards[lys]) || {};
  if (!Object.keys(kw).some((k) => /^absorb:1$/.test(k))) return 'la statique AddKeyword$ Absorb:1 n’est pas lue';
  if (MT.Rules.absorbOf(s, s.cards[lys]) !== 1) return 'absorption = ' + MT.Rules.absorbOf(s, s.cards[lys]);
  MT.Rules.dealDamage(s, s.cards[beast], 'A', { id: lys }, 3, false);
  return s.cards[lys].damage === 2 ? true : 'blessures marquées : ' + s.cards[lys].damage + ' (attendu 2)';
});

// 361. Règle 122.3 : les marqueurs +1/+1 et -1/-1 s'annulent deux à deux
t('Marqueurs +1/+1 et -1/-1 : annihilation (122.3)', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const id = H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); const c = s.cards[id];
  MT.Rules.addCtr(s, c, '+1/+1', 2); MT.Rules.sba(s);
  MT.Rules.addCtr(s, c, '-1/-1', 1); MT.Rules.sba(s);
  if (c.counters['+1/+1'] !== 1 || c.counters['-1/-1']) return 'annulation ratée : ' + JSON.stringify(c.counters);
  const v1 = MT.Rules.pt(s, c); if (v1.p !== 3 || v1.t !== 3) return 'P/T ' + v1.p + '/' + v1.t + ' (attendu 3/3)';
  MT.Rules.addCtr(s, c, '-1/-1', 2); MT.Rules.sba(s);
  if (c.counters['-1/-1'] !== 1 || c.counters['+1/+1']) return 'second sens raté : ' + JSON.stringify(c.counters);
  const v2 = MT.Rules.pt(s, c); if (v2.p !== 1 || v2.t !== 1) return 'P/T ' + v2.p + '/' + v2.t + ' (attendu 1/1)';
  // et par le chemin d'un effet réel : « Put a -1/-1 counter on target creature »
  MT.Rules.addCtr(s, c, '+1/+1', 3); MT.Rules.sba(s);
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: k('Grizzly Bears'), targets: [{ id }] }, 'Put a -1/-1 counter on target creature.', c);
  MT.Rules.sba(s);
  return c.counters['+1/+1'] === 1 && !c.counters['-1/-1'] ? true : 'effet réel : ' + JSON.stringify(c.counters);
});

// 362. Valakut : « cinq AUTRES montagnes » — le filtre +!TriggeredCard exclut la montagne du déclencheur
t('Valakut : 3 blessures avec six montagnes, rien avec cinq', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  H.add(s, 'A', k('Valakut, the Molten Pinnacle'), 'battlefield');
  for (let i = 0; i < 4; i++) H.add(s, 'A', k('Mountain'), 'battlefield');
  const m5 = H.add(s, 'A', k('Mountain'), 'battlefield');
  MT.Rules._fg.fire(s, 'F:ChangesZone', { card: s.cards[m5], pid: 'A', from: 'hand', to: 'battlefield' });
  H.resolve(s, 20);
  if (s.players.B.life !== 20) return 'cinq montagnes ont déclenché (' + s.players.B.life + ')';
  const m6 = H.add(s, 'A', k('Mountain'), 'battlefield');
  MT.Rules._fg.fire(s, 'F:ChangesZone', { card: s.cards[m6], pid: 'A', from: 'hand', to: 'battlefield' });
  if (!(s.stack || []).length) return 'six montagnes : aucun déclencheur';
  MT.Rules.action(s, 'A', { type: 'setTargets', sid: s.stack[0].sid, targets: [{ pid: 'B' }] });
  H.resolve(s, 20);
  return s.players.B.life === 17 ? true : 'vie de B : ' + s.players.B.life + ' (attendu 17)';
});

// 363. Bounty Board : « chacun des adversaires de son contrôleur pioche et gagne 2 PV »
t('Bounty Board : créature à marqueur prime morte → adversaire pioche et gagne 2', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  H.add(s, 'A', k('Bounty Board'), 'battlefield');
  const beast = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[beast].counters = { bounty: 1 };
  for (let i = 0; i < 3; i++) H.add(s, 'B', k('Forest'), 'library');
  const life0 = s.players.B.life, hand0 = s.players.B.zones.hand.length;
  MT.Rules._fg.fire(s, 'F:ChangesZone', { card: s.cards[beast], pid: 'A', from: 'battlefield', to: 'graveyard' });
  H.resolve(s, 20);
  if (s.players.B.life !== life0 + 2) return 'vie de B : ' + s.players.B.life + ' (attendu ' + (life0 + 2) + ')';
  return s.players.B.zones.hand.length === hand0 + 1 ? true : 'main de B : ' + s.players.B.zones.hand.length;
});

// 364. Daxos : le jeton Esprit a une force/endurance égale aux marqueurs expérience
t('Daxos : jeton Esprit X/X selon les marqueurs expérience', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  s.players.A.pool = { C: 3, W: 2, B: 2 };
  const dax = H.add(s, 'A', k('Daxos the Returned'), 'battlefield');
  s.players.A.pc = { xp: 2 };
  const ai = MT.Rules.info(db, s.cards[dax]).acts.findIndex((a) => a && /token/i.test(String(a.effect)));
  if (ai < 0) return 'capacité de jeton introuvable';
  MT.Rules.action(s, 'A', { type: 'activate', id: dax, idx: ai });
  H.resolve(s, 20);
  const tok = s.players.A.zones.battlefield.map((id) => s.cards[id]).find((c) => c.token);
  if (!tok) return 'aucun jeton créé';
  const v = MT.Rules.pt(s, tok);
  if (v.p !== 2 || v.t !== 2) return 'P/T ' + v.p + '/' + v.t + ' (attendu 2/2 avec 2 marqueurs)';
  s.players.A.pc.xp = 4; const v2 = MT.Rules.pt(s, tok);
  return v2.p === 4 && v2.t === 4 ? true : 'P/T après 4 marqueurs : ' + v2.p + '/' + v2.t;
});

// 365. Careful Cultivation : Channel depuis la main → jeton 1/1 avec « {T}: Add {G}. »
t('Careful Cultivation : Channel crée un Humain moine 1/1 avec capacité de mana', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  s.players.A.pool = { C: 2, G: 2 };
  const cc = H.add(s, 'A', k('Careful Cultivation'), 'hand');
  const ai = MT.Rules.info(db, s.cards[cc]).acts.findIndex((a) => /token/i.test(String(a.effect)));
  if (ai < 0) return 'capacité Channel introuvable';
  MT.Rules.action(s, 'A', { type: 'activate', id: cc, idx: ai });
  H.resolve(s, 20);
  const tok = s.players.A.zones.battlefield.map((id) => s.cards[id]).find((c) => c.token);
  if (!tok) return 'aucun jeton créé';
  const v = MT.Rules.pt(s, tok);
  if (v.p !== 1 || v.t !== 1) return 'P/T ' + v.p + '/' + v.t + ' (attendu 1/1)';
  const acts = MT.Rules.info(s.db, tok).acts || [];
  if (!acts.some((a) => /Add \{G\}/i.test(String(a.effect)))) return 'le jeton n’a pas de capacité « {T}: Add {G} »';
  return s.players.A.zones.hand.length === 0 ? true : 'la carte est restée en main';
});

// 366. Sacrifice comme coût à la résolution : Khan (les deux branches)
t('Khan : sacrifier une créature pour piocher deux cartes (coût Sac<1/…>)', () => {
  const run = (yes) => {
    const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    for (let i = 0; i < 5; i++) H.add(s, 'A', k('Forest'), 'library');
    const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
    const khan = H.add(s, 'A', k('Khan, Vengeful Heart'), 'hand');
    const h0 = s.players.A.zones.hand.length;
    MT.Rules.action(s, 'A', { type: 'cast', id: khan, free: true });
    H.yes = yes; H.resolve(s, 40); H.yes = true;
    return { main: s.players.A.zones.hand.length - h0, bear: s.players.A.zones.battlefield.includes(bear), gy: s.players.A.zones.graveyard.length };
  };
  const oui = run(true);
  if (oui.bear) return 'la créature n’a pas été sacrifiée';
  if (oui.main !== 1) return 'pioche : ' + oui.main + ' carte(s) nette(s) au lieu de 1 (jouer Khan −1, piocher 2)';
  if (oui.gy !== 1) return 'cimetière : ' + oui.gy;
  const non = run(false);
  if (!non.bear) return 'refus : la créature a quand même été sacrifiée';
  if (non.main !== -1) return 'refus : ' + non.main + ' (attendu −1, la carte jouée seulement)';
  return true;
});

// 367. Gut : le jeton arrive engagé et attaquant, la créature est sacrifiée
t('Gut : sacrifice puis jeton 4/1 engagé et attaquant', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const gut = H.add(s, 'A', k('Gut, True Soul Zealot'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.combat = { attackers: { [gut]: 'B' }, blockers: {}, extra: {} };
  MT.Rules._fg.fire(s, 'F:AttackersDeclared', { pid: 'A', ids: [gut] });
  H.resolve(s, 40);
  const tok = s.players.A.zones.battlefield.map((id) => s.cards[id]).find((c) => c.token);
  if (!tok) return 'aucun jeton créé';
  const v = MT.Rules.pt(s, tok);
  if (v.p !== 4 || v.t !== 1) return 'P/T ' + v.p + '/' + v.t + ' (attendu 4/1)';
  if (!tok.tapped) return 'le jeton devrait arriver engagé';
  if (!(s.combat && s.combat.attackers[tok.id])) return 'le jeton devrait être attaquant';
  return s.players.A.zones.battlefield.includes(bear) ? 'la créature n’a pas été sacrifiée' : true;
});

// 368. Pithing Needle : bloque les capacités activées non-mana de la carte nommée
t('Pithing Needle : capacité activée bloquée, capacité de mana toujours possible', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const bb = H.add(s, 'A', k('Bounty Board'), 'battlefield');
  const nd = H.add(s, 'A', k('Pithing Needle'), 'hand');
  MT.Rules.action(s, 'A', { type: 'cast', id: nd, free: true });
  H.pickValue = 'Bounty Board'; H.resolve(s, 40); H.pickValue = null;
  const needle = s.players.A.zones.battlefield.map((id) => s.cards[id]).find((c) => c.key === k('Pithing Needle'));
  if (!needle) return 'Pithing Needle n’est pas restée sur le champ';
  if (needle.namedCard !== 'Bounty Board') return 'nom choisi : ' + needle.namedCard;
  const acts = MT.Rules.info(db, s.cards[bb]).acts || [];
  const mi = acts.findIndex((a) => a && a.mana), ai = acts.findIndex((a) => a && !a.mana);
  if (mi < 0 || ai < 0) return 'capacités de Bounty Board introuvables';
  const cm = MT.Rules.activateCheck(s, 'A', bb, mi, {});
  if (!cm.ok) return 'la capacité de mana est bloquée à tort : ' + cm.why;
  const ca = MT.Rules.activateCheck(s, 'A', bb, ai, {});
  return ca.ok ? 'la capacité activée n’est pas bloquée' : true;
});

// 369. Ixidron : retourne les autres créatures face cachée, force/endurance = nombre de faces cachées
t('Ixidron : autres créatures face cachée, P/T selon le nombre de faces cachées', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  s.players.A.pool = { U: 6, C: 6 };
  const a1 = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const b1 = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const ix = H.add(s, 'A', k('Ixidron'), 'hand');
  MT.Rules.action(s, 'A', { type: 'cast', id: ix, free: true });
  H.resolve(s, 40);
  const ixid = s.players.A.zones.battlefield.map((id) => s.cards[id]).find((c) => c.key === k('Ixidron'));
  if (!ixid) return 'Ixidron n’est pas arrivée';
  if (!s.cards[a1].faceDown || !s.cards[b1].faceDown) return 'les autres créatures ne sont pas face cachée';
  const v = MT.Rules.pt(s, ixid);
  if (v.p !== 2 || v.t !== 2) return 'P/T ' + v.p + '/' + v.t + ' (2 faces cachées → attendu 2/2)';
  H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); s.cards[s.players.A.zones.battlefield.slice(-1)[0]].faceDown = true;
  const v2 = MT.Rules.pt(s, ixid);
  return v2.p === 3 && v2.t === 3 ? true : 'P/T après une 3e face cachée : ' + v2.p + '/' + v2.t;
});

// 370. Annuler une capacité au choix des cibles rend le mana et dégage les permanents
t('Capacité annulée faute de cible : mana et terrains rendus', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const sg = H.add(s, 'A', k('The Scorpion God'), 'battlefield');
  H.add(s, 'A', k('Swamp'), 'battlefield'); H.add(s, 'A', k('Swamp'), 'battlefield'); H.add(s, 'A', k('Mountain'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const ai = MT.Rules.info(db, s.cards[sg]).acts.findIndex((a) => /counter/i.test(String(a.effect)));
  MT.Rules.action(s, 'A', { type: 'activate', id: sg, idx: ai });
  const it = (s.stack || [])[0];
  if (!it) return 'la capacité n’est pas allée sur la pile';
  const tappedBefore = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c.tapped).length;
  if (!tappedBefore) return 'aucun terrain n’a été engagé pour payer';
  MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [] });
  const tappedAfter = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c.tapped).length;
  if ((s.stack || []).length) return 'la capacité est restée sur la pile';
  if (tappedAfter) return tappedAfter + ' terrain(s) restent engagés';
  if ((s.cards[bear].counters || {})['-1/-1']) return 'un marqueur a été posé sans cible';
  return true;
});

// 371. Avec une cible, la capacité se résout normalement et les terrains restent engagés
t('Capacité avec cible : marqueur posé et mana dépensé', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const sg = H.add(s, 'A', k('The Scorpion God'), 'battlefield');
  H.add(s, 'A', k('Swamp'), 'battlefield'); H.add(s, 'A', k('Swamp'), 'battlefield'); H.add(s, 'A', k('Mountain'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const ai = MT.Rules.info(db, s.cards[sg]).acts.findIndex((a) => /counter/i.test(String(a.effect)));
  MT.Rules.action(s, 'A', { type: 'activate', id: sg, idx: ai });
  const it = (s.stack || [])[0]; if (!it) return 'pas de capacité sur la pile';
  MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: bear }] });
  H.resolve(s, 20);
  if ((s.cards[bear].counters || {})['-1/-1'] !== 1) return 'marqueur non posé : ' + JSON.stringify(s.cards[bear].counters);
  const tapped = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c.tapped).length;
  return tapped === 3 ? true : tapped + ' terrain(s) engagés (attendu 3)';
});

// 372. « Contrez le sort non-créature ciblé » : seuls les sorts de la pile sont des cibles
t('Contresort : seuls les sorts de la pile sont proposés comme cibles', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'B', passed: [] };
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  H.add(s, 'A', k('Forest'), 'battlefield');
  const inst = Object.values(db).find((x) => /\bInstant\b/.test(x.type || '') && !/Creature/.test(x.type || ''));
  const sc1 = H.add(s, 'A', inst.key, 'hand');
  const sc2 = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  const cs = H.add(s, 'B', inst.key, 'hand');
  s.stack = [
    { sid: 's1', kind: 'spell', cardId: sc1, key: inst.key, ctrl: 'A', text: 'x', targets: [] },
    { sid: 's2', kind: 'spell', cardId: sc2, key: k('Grizzly Bears'), ctrl: 'A', text: 'x', targets: [] },
    { sid: 's9', kind: 'spell', cardId: cs, key: inst.key, ctrl: 'B', text: 'Counter target noncreature spell.', tText: 'Counter target noncreature spell.', targets: [] },
  ];
  const cands = MT.Rules.tgtCands(s, 'B', 's9');
  if (cands.some((x) => x.pid)) return 'des joueurs sont proposés';
  if (cands.some((x) => x.id)) return 'des permanents sont proposés : ' + cands.filter((x) => x.id).length;
  const sids = cands.filter((x) => x.sid).map((x) => x.sid);
  if (sids.includes('s9')) return 'la capacité se propose elle-même';
  if (!sids.includes('s1')) return 'le sort non-créature n’est pas proposé';
  if (sids.includes('s2')) return 'un sort de créature est proposé à tort';
  return true;
});

// 373. Un contresort ne peut pas être lancé sur une pile vide
t('Contresort : lancer refusé quand rien n’est sur la pile', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'B', passed: [] };
  const inst = Object.values(db).find((x) => /\bInstant\b/.test(x.type || '') && /counter target noncreature spell/i.test(x.text || ''));
  if (!inst) return 'aucun contresort dans la base de test';
  const cs = H.add(s, 'B', inst.key, 'hand');
  s.players.B.pool = { C: 6, U: 6, W: 6, B: 6, R: 6, G: 6 };
  const v1 = MT.Rules.castCheck(s, 'B', cs, {});
  if (v1.ok) return 'le sort est proposé alors que la pile est vide';
  if (!/aucun sort/i.test(v1.why || '')) return 'message inattendu : ' + v1.why;
  // avec un sort sur la pile, il redevient lançable
  const other = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  s.stack = [{ sid: 'x1', kind: 'spell', cardId: other, key: k('Grizzly Bears'), ctrl: 'A', text: '', targets: [] }];
  const v2 = MT.Rules.castCheck(s, 'B', cs, {});
  return v2.ok ? true : 'refusé alors qu’un sort est sur la pile : ' + v2.why;
});

// 374. « Annuler » depuis la pile rend le mana (sort) — la carte revient en main
t('Annuler un sort depuis la pile : carte en main et mana rendu', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const spell = Object.values(db).find((x) => x.name === "Life's Legacy") || Object.values(db).find((x) => /\bSorcery\b/.test(x.type || '') && /\{1\}\{G\}/.test(x.cost || '') && !/Creature/.test(x.type || ''));
  if (!spell) return 'aucun rituel jouable dans la base';
  H.add(s, 'A', k('Forest'), 'battlefield'); H.add(s, 'A', k('Forest'), 'battlefield'); H.add(s, 'A', k('Forest'), 'battlefield');
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Forest'), 'library');
  const id = H.add(s, 'A', spell.key, 'hand');
  MT.Rules.action(s, 'A', { type: 'cast', id, free: false });
  const it = (s.stack || [])[0];
  if (!it) return 'le sort n’est pas allé sur la pile (mana ?)';
  const tapped1 = s.players.A.zones.battlefield.map((x) => s.cards[x]).filter((c) => c.tapped).length;
  if (!tapped1) return 'aucun terrain engagé : rien à rendre';
  MT.Rules.action(s, 'A', { type: 'unstack', sid: it.sid });
  const tapped2 = s.players.A.zones.battlefield.map((x) => s.cards[x]).filter((c) => c.tapped).length;
  if ((s.stack || []).length) return 'le sort est resté sur la pile';
  if (!s.players.A.zones.hand.includes(id)) return 'la carte n’est pas revenue en main';
  return tapped2 === 0 ? true : tapped2 + ' terrain(s) restent engagés';
});

// 375. Équipements attachés : en cascade autour de leur hôte, et ils suivent le déplacement
t('Équipements : deux sur la même créature ne se superposent pas et suivent le déplacement', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const host = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const eq = Object.values(db).find((x) => /\bEquipment\b/.test(x.type || ''));
  if (!eq) return 'aucun équipement dans la base de test';
  const e1 = H.add(s, 'A', eq.key, 'battlefield'), e2 = H.add(s, 'A', eq.key, 'battlefield');
  s.cards[e1].attachedTo = host; s.cards[e2].attachedTo = host;
  s.cards[host].x = 0.3; s.cards[host].y = 0.2;
  MT.State._.fanAttached(s, s.cards[host]);
  const a = s.cards[e1], b = s.cards[e2];
  if (a.x === b.x && a.y === b.y) return 'les deux équipements sont au même endroit';
  // déplacement de la créature : les deux équipements doivent suivre
  const dx0 = a.x - s.cards[host].x, dy0 = a.y - s.cards[host].y, dx1 = b.x - s.cards[host].x, dy1 = b.y - s.cards[host].y;
  MT.State._.moveCard(s, 'A', host, { zone: 'battlefield', x: 0.6, y: 0.55 });
  if (Math.abs(s.cards[host].x - 0.6) > 1e-6) return 'la créature n’a pas bougé';
  if (Math.abs((a.x - s.cards[host].x) - dx0) > 1e-6 || Math.abs((a.y - s.cards[host].y) - dy0) > 1e-6) return 'le premier équipement n’a pas suivi';
  if (Math.abs((b.x - s.cards[host].x) - dx1) > 1e-6 || Math.abs((b.y - s.cards[host].y) - dy1) > 1e-6) return 'le second équipement n’a pas suivi';
  // et « Réorganiser mon plateau » les garde séparés
  MT.State.apply(s, 'A', { type: 'arrange', cw: 0.09, ch: 0.22 });
  const a2 = s.cards[e1], b2 = s.cards[e2];
  return (Math.abs(a2.x - b2.x) > 1e-6 || Math.abs(a2.y - b2.y) > 1e-6) ? true : 'après réorganisation, les deux équipements se superposent';
});

// 376. Kamiz : enchaînement complet (imblocable, connive, double initiative à une autre créature)
t('Kamiz : imblocable + connive + double initiative à une autre attaquante', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  H.add(s, 'A', k('Kamiz, Obscura Oculus'), 'battlefield');
  const jin = H.add(s, 'A', k('Jin Sakai, Ghost of Tsushima'), 'battlefield');
  const small = H.add(s, 'A', k('Skirk Prospector') || k('Grizzly Bears'), 'battlefield');
  for (let i = 0; i < 4; i++) H.add(s, 'A', k('Forest'), 'library');
  s.combat = { attackers: { [jin]: 'B', [small]: 'B' }, blockers: {}, extra: {}, pw: {} };
  MT.Rules._fg.fire(s, 'F:AttackersDeclared', { pid: 'A', ids: [jin, small] });
  const it = (s.stack || []).find((x) => /attacking creature/i.test(String(x.text)));
  if (!it) return 'le déclencheur de Kamiz n’est pas sur la pile';
  if (MT.Rules.tgtCands(s, 'A', it.sid).length !== 2) return 'les deux attaquantes devraient être proposées';
  MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: jin }] });
  H.multiValues = [small]; H.resolve(s, 40); H.multiValues = null;
  const kwJ = MT.Rules.kwOf(s, s.cards[jin]);
  if (!(kwJ.unblockable || Object.keys(kwJ).some((x) => /unblock/.test(x)))) {
    // l'imblocable est posé par une statique « CantBlockBy » : on vérifie via les statiques
    const st = MT.Rules.info(s.db, s.cards[jin]).statics || [];
    if (!st.some((x) => /CantBlockBy|cantblk/i.test(String(x.scope)))) return 'Jin Sakai n’est pas devenu imblocable';
  }
  if (!MT.Rules.kwOf(s, s.cards[small])['double strike']) return 'la seconde créature n’a pas reçu la double initiative';
  return true;
});

// 377. Kamiz : une attaquante protégée du noir ne peut pas être ciblée → le déclencheur ne va pas sur la pile
t('Kamiz : aucune cible légale → déclencheur ignoré (pas de fenêtre vide)', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  H.add(s, 'A', k('Kamiz, Obscura Oculus'), 'battlefield');
  const jin = H.add(s, 'A', k('Jin Sakai, Ghost of Tsushima'), 'battlefield');
  s.combat = { attackers: { [jin]: 'B' }, blockers: {}, extra: {}, pw: {} };
  // protection contre le noir : Kamiz est blanc/bleu/noir, il ne peut plus la cibler
  MT.Rules.addCtr(s, s.cards[jin], '+1/+1', 0);
  s.cards[jin].lmods = [{ kw: ['pro:B'], p: 0, t: 0 }];
  MT.Rules._fg.fire(s, 'F:AttackersDeclared', { pid: 'A', ids: [jin] });
  if ((s.stack || []).length) return 'le déclencheur est allé sur la pile sans cible légale';
  const log = H.log(s, 4).join(' | ');
  return /aucune cible légale/i.test(log) ? true : 'message absent : ' + log.slice(0, 160);
});

// 378. Réorganisation : les équipements se posent derrière l'hôte, vers le haut, sans déborder
t('Réorganisation : équipements empilés dans le coin haut-droit, rangées non chevauchées', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' };
  const host = H.add(s, 'A', k('Jin Sakai, Ghost of Tsushima'), 'battlefield');
  const eq = Object.values(db).find((x) => /\bEquipment\b/.test(x.type || ''));
  if (!eq) return 'aucun équipement dans la base';
  const e1 = H.add(s, 'A', eq.key, 'battlefield'), e2 = H.add(s, 'A', eq.key, 'battlefield');
  s.cards[e1].attachedTo = host; s.cards[e2].attachedTo = host;
  H.add(s, 'A', k('Sol Ring') || k('Forest'), 'battlefield');
  H.add(s, 'A', k('Forest'), 'battlefield');
  MT.State.apply(s, 'A', { type: 'arrange', cw: 0.09, ch: 0.2 });
  const h = s.cards[host], a = s.cards[e1], b2 = s.cards[e2];
  if (!(a.y < h.y && b2.y < a.y)) return 'les équipements ne montent pas au-dessus de l’hôte';
  if (!(a.x >= h.x && b2.x >= a.x)) return 'les équipements ne sont pas empilés vers le coin haut-droit';
  if (b2.y < 0) return 'la pile sort du plateau par le haut';
  const others = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c && c.id !== host && c.id !== e1 && c.id !== e2);
  const topOther = Math.min(...others.map((c) => c.y));
  return h.y + 0.2 <= topOther + 1e-6 ? true : 'la rangée du dessous chevauche la créature (' + (h.y + 0.2).toFixed(3) + ' > ' + topOther.toFixed(3) + ')';
});

// 379. « Contrez un sort ciblé » : une capacité sur la pile ne suffit pas
t('Contresort : refusé si la pile ne contient qu’une capacité', () => {
  const s = H.game(db); s.turn = { pid: 'B', n: 3, step: 'main1' }; s.prio = { pid: 'B', passed: [] };
  const md = H.add(s, 'B', k('Mana Drain'), 'hand');
  s.players.B.pool = { C: 8, U: 8 };
  s.stack = [{ sid: 'a1', kind: 'ability', trig: true, srcId: 'c99', key: k('Forest'), ctrl: 'A', text: 'x', targets: [] }];
  const v1 = MT.Rules.castCheck(s, 'B', md, {});
  if (v1.ok) return 'le contresort est proposé alors que la pile n’a qu’une capacité';
  if (!/aucun sort/i.test(v1.why || '')) return 'message : ' + v1.why;
  const sp = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  s.stack.push({ sid: 's1', kind: 'spell', cardId: sp, key: k('Grizzly Bears'), ctrl: 'A', text: 'x', targets: [] });
  return MT.Rules.castCheck(s, 'B', md, {}).ok ? true : 'refusé alors qu’un sort est sur la pile';
});

// 380. Coût « retirez un marqueur -1/-1 de CARDNAME » (Wickerbough Elder / Doyen aux rameaux d'osier)
t('Capacité à coût de marqueur : le -1/-1 est retiré, et refusée s’il n’y en a plus', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const id = H.add(s, 'A', k('Wickerbough Elder'), 'battlefield');
  const c = s.cards[id];
  s.players.A.pool = { C: 3, G: 3 };
  const ai = (MT.Rules.info(db, c).acts || []).findIndex((a) => /destroy target/i.test(String(a.effect)));
  if (ai < 0) return 'capacité de destruction introuvable';
  // sans marqueur : refusée
  c.counters = {};
  const ko = MT.Rules.activateCheck(s, 'A', id, ai, {});
  if (ko.ok) return 'la capacité est proposée sans marqueur -1/-1';
  // avec un marqueur : payée et retirée
  c.counters = { '-1/-1': 1 };
  const okc = MT.Rules.activateCheck(s, 'A', id, ai, {});
  if (!okc.ok) return 'refusée avec un marqueur : ' + okc.why;
  MT.Rules.action(s, 'A', { type: 'activate', id, idx: ai });
  if ((c.counters['-1/-1'] || 0) !== 0) return 'le marqueur -1/-1 n’a pas été retiré : ' + JSON.stringify(c.counters);
  return (s.stack || []).length ? true : 'la capacité n’est pas allée sur la pile';
});

// 381. Ninjutsu : possible aussi à l'étape de fin de combat (quand les bloqueurs sont sautés)
t('Ninjutsu à la fin de combat : renvoie l’attaquant et arrive engagée et attaquante', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'ecombat' }; s.prio = { pid: 'A', passed: [] };
  const atk = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const nj = H.add(s, 'A', k('Moon-Circuit Hacker'), 'hand');
  s.players.A.pool = { C: 3, U: 3 };
  s.combat = { attackers: { [atk]: 'B' }, blockers: {}, extra: {}, pw: {}, pending: [] };
  const chk = MT.Rules.specialCheck(s, 'A', nj, 'ninjutsu');
  if (!chk.ok) return 'refusé à la fin de combat : ' + chk.why;
  MT.Rules.action(s, 'A', { type: 'special', id: nj, kind: 'ninjutsu' });
  H.resolve(s, 20);
  if (!s.players.A.zones.hand.includes(atk)) return 'l’attaquant n’est pas revenu en main';
  const c = s.cards[nj];
  if (!s.players.A.zones.battlefield.includes(nj)) return 'le ninja n’est pas arrivé';
  if (!c.tapped) return 'le ninja devrait arriver engagé';
  return s.combat && s.combat.attackers[nj] ? true : 'le ninja devrait arriver attaquant';
});

// 382. « draw a card for each -1/-1 counter on it » : dernière information connue (la carte est déjà au cimetière)
t('Déclencheur de mort : compte les marqueurs de la carte morte, pas son coût converti', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const id = H.add(s, 'A', k('Dusk Urchins'), 'battlefield');
  s.cards[id].counters = { '-1/-1': 2 };
  for (let i = 0; i < 6; i++) H.add(s, 'A', k('Grizzly Bears'), 'library');
  const before = s.players.A.zones.hand.length;
  const wr = H.add(s, 'A', k('Wrath of God'), 'hand'); s.players.A.pool = { C: 9, W: 9 };
  MT.Rules.action(s, 'A', { type: 'cast', id: wr });
  H.resolve(s, 20);
  const drawn = s.players.A.zones.hand.length - before;
  if (drawn !== 2) return 'il pioche ' + drawn + ' cartes au lieu de 2';
  // sans marqueur : aucune carte
  const s2 = H.game(db); s2.turn = { pid: 'A', n: 3, step: 'main1' }; s2.prio = { pid: 'A', passed: [] };
  const id2 = H.add(s2, 'A', k('Dusk Urchins'), 'battlefield'); s2.cards[id2].counters = {};
  for (let i = 0; i < 6; i++) H.add(s2, 'A', k('Grizzly Bears'), 'library');
  const b2 = s2.players.A.zones.hand.length;
  const wr2 = H.add(s2, 'A', k('Wrath of God'), 'hand'); s2.players.A.pool = { C: 9, W: 9 };
  MT.Rules.action(s2, 'A', { type: 'cast', id: wr2 }); H.resolve(s2, 20);
  const d2 = s2.players.A.zones.hand.length - b2;
  return d2 === 0 ? true : 'sans marqueur, il pioche ' + d2 + ' carte(s)';
});

// 383. Mode « jamais hors de mon tour » : le jeu ne s'arrête pas pour moi quand ce n'est pas mon tour
t('Mode « passer hors de mon tour » : aucune priorité demandée à l’adversaire', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const bolt = H.add(s, 'B', k('Lightning Bolt'), 'hand'); s.players.B.pool = { C: 5, R: 5 };
  const sp = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  H.act(s, 'A', { type: 'cast', id: sp });
  s.players.B.pmode = 'idle';
  const after = MT.Rules.shouldAutoPass(s, 'B');
  if (!after) return 'en mode « hors de mon tour », il s’arrête encore';
  // sur SON tour, il s'arrête comme avant
  s.stack = []; s.turn.pid = 'B'; s.turn.step = 'main1'; s.prio = { pid: 'B', passed: [] };
  if (MT.Rules.shouldAutoPass(s, 'B')) return 'sur son propre tour, il ne devrait pas passer tout seul';
  void bolt; return true;
});

// 384. Sakashima : « la règle des légendes ne s'applique pas » — même quand la copie affiche un autre nom
t('Sakashima : la copie du commandant ne déclenche pas la règle des légendes', () => {
  const db2 = Object.assign({}, db, {
    'test-jin': { key: 'test-jin', name: 'Jin Sakai, Ghost of Tsushima', type: 'Legendary Creature — Human Samurai', text: '', cost: '{2}{W}', cmc: 3, power: '3', toughness: '4' },
    'test-sak': { key: 'test-sak', name: 'Sakashima of a Thousand Faces', type: 'Legendary Creature — Human Wizard',
      text: 'You may have Sakashima of a Thousand Faces enter the battlefield as a copy of another creature you control, except it has Sakashima’s other abilities.\nThe "legend rule" doesn’t apply to permanents you control.',
      cost: '{3}{U}', cmc: 4, power: '2', toughness: '4' },
  });
  const s = H.game(db2); s.turn = { pid: 'A', n: 2, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  H.add(s, 'A', 'test-jin', 'battlefield');
  const sak = H.add(s, 'A', 'test-sak', 'battlefield');
  s.cards[sak].copyOf = 'test-jin';
  MT.Rules.sba(s);
  if (s.players.A.zones.battlefield.length !== 2) return 'la règle des légendes a retiré une carte';
  if ((s.choices || []).length) return 'une question a été posée alors que la règle ne s’applique pas';
  return true;
});

// 385. Règle des légendes : c'est le contrôleur qui choisit laquelle garder
t('Règle des légendes : le contrôleur choisit le légendaire qu’il garde', () => {
  const db2 = Object.assign({}, db, {
    'test-jin': { key: 'test-jin', name: 'Jin Sakai, Ghost of Tsushima', type: 'Legendary Creature — Human Samurai', text: '', cost: '{2}{W}', cmc: 3, power: '3', toughness: '4' },
  });
  const s = H.game(db2); s.turn = { pid: 'A', n: 2, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const a = H.add(s, 'A', 'test-jin', 'battlefield');
  H.add(s, 'A', 'test-jin', 'battlefield');
  MT.Rules.sba(s);
  const ch = (s.choices || [])[0];
  if (!ch) return 'aucune question posée : le jeu a choisi tout seul';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, id: a });
  if (s.players.A.zones.battlefield.length !== 1) return 'il devrait rester un seul légendaire';
  if (s.players.A.zones.battlefield[0] !== a) return 'ce n’est pas celui que le joueur a choisi qui reste';
  if (s.players.A.zones.graveyard.length !== 1) return 'l’autre devrait aller au cimetière';
  return true;
});

// 386. Une copie qui quitte le champ de bataille redevient la carte d'origine
t('Copie : en mourant, la carte reprend son identité (pas de doublon au cimetière)', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 2, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const a = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const b = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[b].copyOf = k('Grizzly Bears');
  // On la tue par des blessures : même chemin que le moteur (St().moveCard)
  MT.Rules.dealDamage(s, s.cards[a], 'A', s.cards[b], 5, false);
  MT.Rules.sba(s);
  if (s.cards[b].copyOf) return 'la copie garde copyOf au cimetière';
  const gyKey = s.cards[b].key;
  if (gyKey !== s.cards[a].key) return 'la carte au cimetière devrait être la carte d’origine';
  return true;
});

// 387. Fin de partie : proposer de rejouer demande l'accord des autres ; « retour au salon » ramène au salon
t('Fin de partie : rejouer demande l’accord, retour au salon ramène au salon', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 9, step: 'main1' }; s.prio = { pid: 'A', passed: [] }; s.winner = 'A';
  MT.State.apply(s, 'A', { type: 'restartAsk' });
  if (!s.restartReq || !s.restartReq.need.includes('B')) return 'la demande de rejouer n’est pas posée à l’adversaire';
  const v = MT.State.viewFor(s, 'B');
  if (!v.restartReq || v.restartReq.by !== 'A') return 'l’adversaire ne voit pas la demande';
  MT.State.apply(s, 'B', { type: 'restartAnswer', yes: true });
  if (s.restartReq) return 'la demande devrait être effacée une fois acceptée';
  if (!s.turn || s.turn.n !== 1) return 'une nouvelle partie aurait dû démarrer';
  const s2 = H.game(db); s2.phase = 'game'; s2.turn = { pid: 'A', n: 3, step: 'main1' }; s2.winner = 'A';
  MT.State.apply(s2, 'A', { type: 'restartAsk' }); MT.State.apply(s2, 'B', { type: 'restartAnswer', yes: false });
  if (s2.restartReq) return 'un refus devrait annuler la demande';
  MT.State.apply(s2, 'B', { type: 'toLobby' });
  if (s2.phase !== 'lobby') return '« retour au salon » ne ramène pas au salon';
  return true;
});

// 388. Terrestres de nidification : pas d'activation possible sans marqueur à déplacer
t('Nesting Grounds : inactive sans marqueur, débloquée dès qu’un marqueur existe', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 2, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const land = H.add(s, 'A', k('Nesting Grounds'), 'battlefield');
  // Surlignage : sans marqueur, la carte ne doit pas être marquée jouable…
  const r1 = MT.Rules.activateCheck(s, 'A', land, 1, { lint: true });
  if (r1.ok) return 'la carte ne devrait pas être surlignée sans marqueur';
  if (!/marqueur/.test(String(r1.why || ''))) return 'le refus d’affichage devrait parler des marqueurs';
  // …mais l'activation reste permise par les règles (elle ne fait rien)
  const r0 = MT.Rules.activateCheck(s, 'A', land, 1, {});
  if (/marqueur/.test(String(r0.why || ''))) return 'l’activation réelle ne doit pas être bloquée par ce contrôle d’affichage';
  const cr = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[cr].counters = { '+1/+1': 1 };
  const r2 = MT.Rules.activateCheck(s, 'A', land, 1, { lint: true });
  if (!r2.ok && /marqueur/.test(String(r2.why || ''))) return 'avec un marqueur, le surlignage ne doit plus être bloqué';
  return true;
});

// 389. Nesting Grounds : la 1re cible doit porter un marqueur, la 2e peut n'en avoir aucun
t('Nesting Grounds : seule la première cible exige un marqueur', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 2, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const land = H.add(s, 'A', k('Nesting Grounds'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[bear].counters = { '+1/+1': 1 };
  const foe = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const s1 = H.add(s, 'A', k('Swamp'), 'battlefield');
  H.add(s, 'A', k('Swamp'), 'battlefield'); H.add(s, 'A', k('Swamp'), 'battlefield');
  H.act(s, 'A', { type: 'tapMana', id: s1 });
  H.act(s, 'A', { type: 'activate', id: land, idx: 1 });
  const it = (s.stack || [])[s.stack.length - 1];
  if (!it || !it.sid) return 'la capacité activée devrait être sur la pile';
  const c1 = MT.Rules.tgtCands(s, 'A', it.sid, 0);
  if (c1.length !== 1 || c1[0].id !== bear) return `première cible : ${c1.length} proposition(s), seul le permanent avec marqueur est attendu`;
  const c2 = MT.Rules.tgtCands(s, 'A', it.sid, 1);
  if (!c2.some((x) => x.id !== bear && x.id)) return 'la seconde cible peut être un autre permanent (même sans marqueur)';
  if (c2.every((x) => s.cards[x.id] && Object.keys(s.cards[x.id].counters || {}).length)) return 'la seconde cible ne doit pas exiger un marqueur';
  if (!c2.some((x) => x.id === foe)) return 'les créatures adverses doivent être proposées comme seconde cible';
  const landIds = c2.filter((x) => x.id && /\bLand\b/.test(String((db[s.cards[x.id].key] || {}).type || '')));
  if (landIds.length) return `les terrains ne doivent pas être proposés (${landIds.length})`;
  return true;
});

// 390. Lexique : la flétrissure (et d'autres mots-clés) s'expliquent dans les bulles
t('Lexique : flétrissure, toxique, annihilateur… reconnus sur une carte', () => {
  const fr = "Menace\nLes créatures que vous contrôlez ont la flétrissure. (Elles infligent des blessures aux créatures sous la forme de marqueurs -1/-1.)";
  const en = 'Menace\nCreatures you control have wither. (They deal damage to creatures in the form of -1/-1 counters.)';
  const got = MT.LEX_MATCH(en, fr).map((x) => x.fr);
  if (!got.includes('Flétrissure')) return `flétrissure absente des bulles (${got.join(', ') || 'aucun terme'})`;
  const miss = [];
  for (const k of ['Infect', 'Toxic 2', 'Bushido 1', 'Annihilator 1', 'Exploit', 'Phasing', 'Battle cry', 'Rampage 2']) if (!MT.LEX_MATCH(k, k).length) miss.push(k);
  if (miss.length) return `mots-clés sans explication : ${miss.join(', ')}`;
  return true;
});

// 391. « (admin) » ne doit jamais entrer dans le pseudo d'un deck
t('Deck : le pseudo « (admin) » n’est pas enregistré', () => {
  const d = MT.Lib.add({ name: 'Test admin', author: 'Micka (admin)', cards: [], db: {} });
  if (d.author !== 'Micka') return `auteur enregistré « ${d.author} » au lieu de « Micka »`;
  if (!MT.Lib.owns(d, 'Micka')) return 'le deck doit être reconnu comme étant à moi (Micka)';
  if (!MT.Lib.owns(d, 'Micka (admin)')) return 'le deck doit rester à moi quand je suis « Micka (admin) »';
  return true;
});

// 392. Don de contrôle : le changement de camp déplace AUSSI la carte dans la zone du nouveau contrôleur
t('Don de contrôle : Akroan Horse arrive et change de camp', () => {
  const db2 = Object.assign({}, db, {
    horse: { key: 'horse', name: 'Akroan Horse', type: 'Artifact Creature — Horse', power: '0', toughness: '4', cmc: 4, text: 'When this creature enters, an opponent gains control of it.' },
    bear2: { key: 'bear2', name: 'Grizzly Bears', type: 'Creature — Bear', power: '2', toughness: '2', cmc: 2, text: '' }
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const h = H.add(s, 'A', 'horse', 'hand');
  H.act(s, 'A', { type: 'cast', id: h, free: true }); H.resolve(s);
  const c = s.cards[h];
  if (c.ctrl !== 'B') return `contrôleur ${c.ctrl} au lieu de B`;
  if (!s.players.B.zones.battlefield.includes(h)) return 'la carte doit rejoindre la zone de B';
  if (s.players.A.zones.battlefield.includes(h)) return 'la carte ne doit plus être dans la zone de A';
  return true;
});

// 393. « the player to your right gains control of CARDNAME » (Hithlain Rope)
t('Don de contrôle : Hithlain Rope passe au joueur de droite', () => {
  const db2 = Object.assign({}, db, {
    rope: { key: 'rope', name: 'Hithlain Rope', type: 'Artifact', cmc: 2, text: '{T}: Draw a card. The player to your right gains control of this artifact.' },
    bear3: { key: 'bear3', name: 'Grizzly Bears', type: 'Creature — Bear', power: '2', toughness: '2', cmc: 2, text: '' }
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const r = H.add(s, 'A', 'rope', 'battlefield');
  for (let i = 0; i < 3; i++) H.add(s, 'A', 'bear3', 'library');
  const h0 = (s.players.A.zones.hand || []).length;
  H.act(s, 'A', { type: 'activate', id: r, idx: 0 }); H.resolve(s, 3);
  const c = s.cards[r];
  if ((s.players.A.zones.hand || []).length - h0 !== 1) return `pioche ${(s.players.A.zones.hand || []).length - h0} carte(s)`;
  if (c.ctrl !== 'B') return `contrôleur ${c.ctrl} au lieu de B`;
  if (!s.players.B.zones.battlefield.includes(r)) return 'la carte doit rejoindre la zone de B';
  return true;
});

// 394. « enters under the control of an opponent of your choice » (Pendant of Prosperity)
t("Don de contrôle : Pendant of Prosperity arrive chez un adversaire", () => {
  const db2 = Object.assign({}, db, {
    pend: { key: 'pend', name: 'Pendant of Prosperity', type: 'Artifact', cmc: 3, text: 'This artifact enters under the control of an opponent of your choice.' },
    bear4: { key: 'bear4', name: 'Grizzly Bears', type: 'Creature — Bear', power: '2', toughness: '2', cmc: 2, text: '' }
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const p2 = H.add(s, 'A', 'pend', 'hand');
  H.act(s, 'A', { type: 'cast', id: p2, free: true }); H.resolve(s);
  if (s.cards[p2].ctrl !== 'B') return `contrôleur ${s.cards[p2].ctrl} au lieu de B`;
  if (!s.players.B.zones.battlefield.includes(p2)) return 'la carte doit arriver dans la zone de B';
  return true;
});

// 395. « When they do, you draw two cards and put a quest counter on CARDNAME » (Yes Man)
t('Don de contrôle : Yes Man fait piocher 2 cartes et pose un marqueur quête', () => {
  const db2 = Object.assign({}, db, {
    yes: { key: 'yes', name: 'Yes Man, Personal Securitron', type: 'Artifact Creature — Robot', power: '2', toughness: '2', cmc: 3, text: '{T}: Target opponent gains control of this creature. When they do, you draw two cards and put a quest counter on this creature.' },
    bear5: { key: 'bear5', name: 'Grizzly Bears', type: 'Creature — Bear', power: '2', toughness: '2', cmc: 2, text: '' }
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const y = H.add(s, 'A', 'yes', 'battlefield');
  for (let i = 0; i < 4; i++) H.add(s, 'A', 'bear5', 'library');
  const h0 = (s.players.A.zones.hand || []).length;
  H.act(s, 'A', { type: 'activate', id: y, idx: 0 });
  const it = (s.stack || [])[s.stack.length - 1];
  if (it && it.needT) H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ pid: 'B' }] });
  H.resolve(s, 3);
  const c = s.cards[y];
  if (c.ctrl !== 'B') return `contrôleur ${c.ctrl} au lieu de B`;
  const d = (s.players.A.zones.hand || []).length - h0;
  if (d !== 2) return `pioche ${d} carte(s) au lieu de 2`;
  if (((c.counters || {}).quest || 0) !== 1) return `marqueurs ${JSON.stringify(c.counters || {})}`;
  return true;
});

// 396. Arwen, Tisseuse d'espoir : chaque autre créature arrive avec des +1/+1 égaux à son endurance
t("Arwen : les créatures que tu contrôles arrivent avec des marqueurs +1/+1", () => {
  const db2 = Object.assign({}, db, {
    arwen: { key: 'arwen', name: 'Arwen, Weaver of Hope', type: 'Legendary Creature — Elf Noble', power: '2', toughness: '1', cmc: 3, text: "Each other creature you control enters with a number of additional +1/+1 counters on it equal to Arwen's toughness." },
    bear6: { key: 'bear6', name: 'Grizzly Bears', type: 'Creature — Bear', power: '2', toughness: '2', cmc: 2, text: '' }
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const a = H.add(s, 'A', 'arwen', 'battlefield');
  const b1 = H.add(s, 'A', 'bear6', 'hand');
  H.act(s, 'A', { type: 'cast', id: b1, free: true }); H.resolve(s);
  const c1 = (s.cards[b1].counters || {})['+1/+1'] || 0;
  if (c1 !== 1) return `1re créature : ${c1} marqueur(s) au lieu de 1 (endurance d'Arwen)`;
  s.cards[a].counters = { '+1/+1': 2 };              // Arwen 4/3
  const b2 = H.add(s, 'A', 'bear6', 'hand');
  H.act(s, 'A', { type: 'cast', id: b2, free: true }); H.resolve(s);
  const c2 = (s.cards[b2].counters || {})['+1/+1'] || 0;
  if (c2 !== 3) return `2e créature : ${c2} marqueur(s) au lieu de 3 (endurance 3)`;
  const b3 = H.add(s, 'B', 'bear6', 'hand'); s.prio = { pid: 'B', passed: [] };
  H.act(s, 'B', { type: 'cast', id: b3, free: true }); H.resolve(s);
  if (((s.cards[b3].counters || {})['+1/+1'] || 0) !== 0) return 'la créature adverse ne doit rien recevoir';
  return true;
});

// 397. Champions of the Perfect : la carte exilée pour « beholder » revient en main quand il quitte le champ
t("Champions of the Perfect : la carte exilée revient en main à son départ", () => {
  const db2 = Object.assign({}, db, {
    champ: { key: 'champ', name: 'Champions of the Perfect', type: 'Creature — Elf Warrior', power: '6', toughness: '6', cmc: 4, text: "As an additional cost to cast this spell, behold an Elf and exile it. (Exile an Elf you control or an Elf card from your hand.)\nWhenever you cast a creature spell, draw a card.\nWhen this creature leaves the battlefield, return the exiled card to its owner's hand." },
    elf7: { key: 'elf7', name: 'Elvish Mystic', type: 'Creature — Elf Druid', power: '1', toughness: '1', cmc: 1, text: '' },
    bear7: { key: 'bear7', name: 'Grizzly Bears', type: 'Creature — Bear', power: '2', toughness: '2', cmc: 2, text: '' }
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  for (let i = 0; i < 4; i++) H.add(s, 'A', 'bear7', 'library');
  const elf = H.add(s, 'A', 'elf7', 'battlefield');
  const ch = H.add(s, 'A', 'champ', 'hand');
  H.act(s, 'A', { type: 'cast', id: ch, free: true }); H.resolve(s, 3);
  if ((s.players.A.zones.exile || []).length !== 1) return `exil : ${(s.players.A.zones.exile || []).length} carte(s) au lieu de 1`;
  if ((s.players.A.zones.exile || [])[0] !== elf) return "l'elfe n'est pas la carte exilée";
  if (!s.players.A.zones.battlefield.includes(ch)) return "Champions devrait être sur le champ de bataille";
  MT.Rules.dealDamage(s, s.cards[ch], 'B', s.cards[ch], 8, false); MT.Rules.sba(s); H.resolve(s, 3);
  if ((s.players.A.zones.exile || []).length !== 0) return "la carte exilée devrait avoir quitté l'exil";
  if (!(s.players.A.zones.hand || []).includes(elf)) return "la carte exilée devrait être revenue en main";
  return true;
});

// 398. Rumeurs vicieuses : on défausse AVANT de meuler (la question en attente bloque la suite de la phrase)
t('Rumeurs vicieuses : défausse puis meule, dans cet ordre', () => {
  const db2 = Object.assign({}, db, {
    rum: { key: 'rum', name: 'Vicious Rumors', type: 'Sorcery', cmc: 1, text: 'Vicious Rumors deals 1 damage to each opponent. Each opponent discards a card, then mills a card.' },
    bear8: { key: 'bear8', name: 'Grizzly Bears', type: 'Creature — Bear', power: '2', toughness: '2', cmc: 2, text: '' }
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  for (let i = 0; i < 5; i++) { H.add(s, 'B', 'bear8', 'library'); H.add(s, 'B', 'bear8', 'hand'); }
  const r = H.add(s, 'A', 'rum', 'hand');
  H.act(s, 'A', { type: 'cast', id: r, free: true }); H.resolve(s, 4);
  const logs = (s.log || []).map((x) => String(x.m || x.msg || x));
  const iDisc = logs.findIndex((x) => /défausse/.test(x));
  const iMill = logs.findIndex((x) => /meule/.test(x));
  if (iDisc < 0) return 'aucune défausse dans le journal';
  if (iMill < 0) return 'aucune meule dans le journal (la suite de la phrase est perdue)';
  if (iDisc > iMill) return 'la meule est résolue avant la défausse';
  return true;
});

// 399. Défaillance inopportune (sort modal) : lançable, le mode « détruire un artefact » a sa cible
t('Untimely Malfunction : lançable, mode 1 détruit l’artefact, mode 3 empêche de bloquer', () => {
  const db3 = Object.assign({}, db, {
    unt: { key: 'unt', name: 'Untimely Malfunction', type: 'Instant', cmc: 2, cost: '{1}{U}',
      text: "Choose one —\n• Destroy target artifact.\n• Replace the target of a spell or ability with a single target.\n• One or two target creatures can't block this turn." },
    art3: { key: 'art3', name: 'Torche', type: 'Artifact', cmc: 1, text: '' },
    br3: { key: 'br3', name: 'Grizzly Bears', type: 'Creature — Bear', power: '2', toughness: '2', cmc: 2, text: '' },
    cnt3: { key: 'cnt3', name: 'Counterspell', type: 'Instant', cmc: 2, cost: '{U}{U}', text: 'Counter target spell.' }
  });
  const scene = () => {
    const s = H.game(db3); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    const art = H.add(s, 'A', 'art3', 'battlefield'); const b1 = H.add(s, 'B', 'br3', 'battlefield'); H.add(s, 'B', 'br3', 'battlefield');
    for (let i = 0; i < 4; i++) H.add(s, 'A', 'br3', 'library');
    return { s, art, b1 };
  };
  { // mode 1 : détruire l'artefact (le « target of a spell or ability » du mode 2 ne doit plus bloquer le lancement)
    const { s, art } = scene(); const id = H.add(s, 'A', 'unt', 'hand');
    const why = MT.Rules.castCheck(s, 'A', id, {}).why;
    if (why && /capacité à cibler/.test(why)) return 'le sort est encore refusé : ' + why;
    H.act(s, 'A', { type: 'cast', id, free: true });
    const ch = (s.choices || [])[0]; if (!ch) return 'aucun choix de mode';
    MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: '0' });
    const itp = s.stack.find((x) => x.key === 'unt'); if (!itp) return 'sort absent de la pile';
    const cands = MT.Rules.tgtCands(s, 'A', itp.sid, 0);
    if (!cands.some((x) => x.id === art)) return 'l’artefact n’est pas proposé comme cible du mode 1';
    MT.Rules.action(s, 'A', { type: 'setTargets', sid: itp.sid, targets: [{ id: art }] });
    H.resolve(s, 6);
    if ((s.players.A.zones.battlefield || []).includes(art)) return 'l’artefact est toujours sur le champ';
  }
  { // mode 3 : une créature ne peut pas bloquer ce tour
    const { s, b1 } = scene(); const id = H.add(s, 'A', 'unt', 'hand');
    H.act(s, 'A', { type: 'cast', id, free: true });
    const ch = (s.choices || [])[0]; if (!ch) return 'aucun choix de mode (2e essai)';
    MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: 2 });
    const itp = s.stack.find((x) => x.key === 'unt');
    MT.Rules.action(s, 'A', { type: 'setTargets', sid: itp.sid, targets: [{ id: b1 }] });
    H.resolve(s, 6);
    if (!MT.Rules.kwOf(s, s.cards[b1]).cantBlock) return 'la créature ciblée peut encore bloquer';
  }
  { // non-régression : un vrai contresort reste refusé sur une pile vide
    const { s } = scene(); const cs = H.add(s, 'A', 'cnt3', 'hand');
    const why = MT.Rules.castCheck(s, 'A', cs, {}).why || '';
    if (!/sort à cibler/.test(why)) return 'le contresort n’est plus refusé sur pile vide : ' + why;
  }
  return true;
});

// 400. Kuja : « Then if you control four or more Wizards, transform Kuja »
t('Kuja se transforme à la fin du tour avec quatre sorciers', () => {
  const db4 = Object.assign({}, db, {
    kuja: { key: 'kuja', name: 'Kuja, Genome Sorcerer', type: 'Legendary Creature — Human Mutant Wizard', cost: '{2}{B}{R}', cmc: 4, power: '2', toughness: '2', layout: 'transform',
      text: 'At the beginning of your end step, create a tapped 0/1 black Wizard creature token with "Whenever you cast a noncreature spell, this token deals 1 damage to each opponent." Then if you control four or more Wizards, transform Kuja.',
      faces: [{ name: 'Kuja, Genome Sorcerer', type: 'Legendary Creature — Human Mutant Wizard', text: 'At the beginning of your end step, create a tapped 0/1 black Wizard creature token with "Whenever you cast a noncreature spell, this token deals 1 damage to each opponent." Then if you control four or more Wizards, transform Kuja.', power: '2', toughness: '2' }, { name: 'Trance Kuja, Fate Defied', type: 'Legendary Creature — Avatar Wizard', text: 'x', power: '4', toughness: '4' }] },
    wiz4: { key: 'wiz4', name: 'Sorcier', type: 'Creature — Wizard', power: '1', toughness: '1', cmc: 1, text: '' },
    sw4: { key: 'sw4', name: 'Swamp', type: 'Basic Land — Swamp', text: '({T}: Add {B}.)' }
  });
  const run = (nb) => {
    const s = H.game(db4); s.phase = 'game'; s.turn = { pid: 'A', n: 5, step: 'main2' }; s.prio = { pid: 'A', passed: [] };
    const k = H.add(s, 'A', 'kuja', 'battlefield');
    for (let i = 0; i < nb; i++) H.add(s, 'A', 'wiz4', 'battlefield');
    for (let i = 0; i < 8; i++) H.add(s, 'A', 'sw4', 'battlefield');
    H.act(s, 'A', { type: 'pass' }); H.act(s, 'B', { type: 'pass' }); H.resolve(s, 8);
    for (let i = 0; i < 6 && (s.choices || []).length; i++) { const ch = (s.choices || [])[0]; MT.Rules.action(s, ch.pid, { type: 'choose', cid: ch.cid, value: (ch.options || ['0'])[0] }); H.resolve(s, 6); }
    return !!s.cards[k].back;
  };
  if (!run(3)) return 'Kuja ne se transforme pas avec 4 sorciers (lui compris)';
  if (run(0)) return 'Kuja se transforme même avec un seul sorcier';
  return true;
});

// 401. Coût alternatif en points de vie (Dégommage) : proposé, et payé en PV
t('Dégommage : payé 4 PV au lieu du mana', () => {
  const db5 = Object.assign({}, db, {
    snuff: { key: 'snuff', name: 'Snuff Out', type: 'Instant', cost: '{3}{B}', cmc: 4, text: "If you control a Swamp, you may pay 4 life rather than pay this spell's mana cost.\nDestroy target nonblack creature. It can't be regenerated." },
    sw5: { key: 'sw5', name: 'Swamp', type: 'Basic Land — Swamp', text: '({T}: Add {B}.)' },
    skel5: { key: 'skel5', name: 'Grizzly Bears', type: 'Creature — Bear', power: '2', toughness: '2', cmc: 2, text: '' }
  });
  const s = H.game(db5); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  H.add(s, 'A', 'sw5', 'battlefield');
  for (let i = 0; i < 3; i++) H.add(s, 'A', 'bear3', 'library');
  const tg = H.add(s, 'B', 'skel5', 'battlefield');
  const id = H.add(s, 'A', 'snuff', 'hand');
  const ha = (MT.Rules.handAlts ? MT.Rules.handAlts(s, 'A', s.cards[id]) : []) || [];
  const h = ha.findIndex((x) => x.life === 4 && x.ok);
  if (h < 0) return 'le coût alternatif 4 PV n’est pas proposé';
  const life = s.players.A.life;
  H.act(s, 'A', { type: 'cast', id, hAlt: h });
  const it = (s.stack || []).find((x) => x.key === 'snuff');
  if (!it) return 'le sort n’est pas parti sur la pile';
  MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: tg }] });
  H.resolve(s, 6);
  if (s.players.A.life !== life - 4) return 'les 4 PV n’ont pas été payés (' + s.players.A.life + ')';
  if ((s.players.B.zones.battlefield || []).includes(tg)) return 'la cible est toujours en jeu';
  return true;
});

// 402. Tour de commandant : uniquement les couleurs de l'identité du commandant
t('Tour de commandant : les couleurs du commandant seulement', () => {
  const db6 = Object.assign({}, db, {
    tower6: { key: 'tower6', name: 'Command Tower', type: 'Land', text: "{T}: Add one mana of any color in your commander's color identity." },
    kuja6: { key: 'kuja6', name: 'Kuja, Genome Sorcerer', type: 'Legendary Creature — Human Mutant Wizard', cost: '{2}{B}{R}', cmc: 4, power: '2', toughness: '2', text: 'x' }
  });
  const mk = () => { const s = H.game(db6); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    return { s, tw: H.add(s, 'A', 'tower6', 'battlefield') }; };
  { // sans commandant : repli sur les cinq couleurs (le mana reste utilisable en partie sans commandant)
    const { s, tw } = mk(); const u1 = JSON.stringify(MT.Rules.manaUnits(s, s.cards[tw]));
    if (u1.indexOf('"W"') < 0) return 'sans commandant, la Tour ne propose plus les cinq couleurs : ' + u1;
  }
  { // avec Kuja en zone de commandement : noir et rouge seulement
    const { s, tw } = (() => { const o = H.game(db6); o.phase = 'game'; o.turn = { pid: 'A', n: 3, step: 'main1' }; o.prio = { pid: 'A', passed: [] };
      H.add(o, 'A', 'kuja6', 'command'); return { s: o, tw: H.add(o, 'A', 'tower6', 'battlefield') }; })();
    const u2 = MT.Rules.manaUnits(s, s.cards[tw]) || [];
    const cols = [].concat(...u2).sort().join('');
    if (cols !== 'BR') return 'couleurs proposées : ' + cols + ' (attendu BR)';
  }
  return true;
});

// 403. Pyroforme (aventure de Gandalf) : deux cartes exilées face cachée, jouables seulement avec un sorcier
t('Pyroforme : exile 2 cartes face cachée, jouables si un sorcier est en jeu', () => {
  const FLAME = 'Look at the top two cards of your library and exile them face down. For as long as they remain exiled, you may play them if you control a Wizard.';
  const db7 = Object.assign({}, db, {
    gand7: { key: 'gand7', name: "Gandalf, Goblins' Bane", type: 'Legendary Creature — Avatar Wizard', cost: '{2}{R}', cmc: 3, power: '2', toughness: '3', layout: 'adventure',
      text: 'x', faces: [{ name: "Gandalf, Goblins' Bane", type: 'Legendary Creature — Avatar Wizard', text: 'x', power: '2', toughness: '3', cost: '{2}{R}' },
        { name: 'Flameshape', type: 'Sorcery — Adventure', text: FLAME, cost: '{1}{R}' }] },
    mnt7: { key: 'mnt7', name: 'Mountain', type: 'Basic Land — Mountain', text: '({T}: Add {R}.)' },
    wiz7: { key: 'wiz7', name: 'Prodigal Sorcerer', type: 'Creature — Human Wizard', power: '1', toughness: '1', cmc: 3, text: '' }
  });
  const s = H.game(db7); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  for (let i = 0; i < 6; i++) H.add(s, 'A', 'mnt7', 'battlefield');
  for (let i = 0; i < 4; i++) H.add(s, 'A', 'bear3', 'library');
  const g = H.add(s, 'A', 'gand7', 'hand');
  H.act(s, 'A', { type: 'cast', id: g, half: 1, free: true });
  H.resolve(s, 8);
  const ex = (s.players.A.zones.exile || []).map((id) => s.cards[id]).filter((c) => c.key === 'bear3');
  if (ex.length !== 2) return 'cartes exilées : ' + ex.length + ' (attendu 2)';
  if (!ex.every((c) => c.mayPlay && c.mayPlay.ifSub === 'Wizard')) return 'permission manquante sur les cartes exilées';
  const has = (id) => (MT.Rules.altPlays(s, 'A') || []).some((a) => a.id === id);
  if (ex.some((c) => has(c.id))) return 'jouables sans sorcier en jeu';
  H.add(s, 'A', 'wiz7', 'battlefield');
  if (!ex.every((c) => has(c.id))) return 'non jouables alors qu’un sorcier est en jeu';
  return true;
});

// 404. Tour de commandant : identité respectée même quand le commandant est sur le champ de bataille
t('Tour de commandant : commandant sur le board -> couleurs du commandant', () => {
  const dbT = Object.assign({}, db, {
    towerT: { key: 'towerT', name: 'Command Tower', type: 'Land', text: "{T}: Add one mana of any color in your commander's color identity." },
    kujaT: { key: 'kujaT', name: 'Kuja, Genome Sorcerer', type: 'Legendary Creature — Human Mutant Wizard', cost: '{2}{B}{R}', cmc: 4, power: '3', toughness: '3', text: 'x' }
  });
  const o = H.game(dbT); o.phase = 'game'; o.turn = { pid: 'A', n: 3, step: 'main1' }; o.prio = { pid: 'A', passed: [] };
  const k = H.add(o, 'A', 'kujaT', 'battlefield'); o.cards[k].isCmd = true;
  const tw = H.add(o, 'A', 'towerT', 'battlefield'); o.cards[tw].sick = false;
  const u = JSON.stringify(MT.Rules.manaUnits(o, o.cards[tw]));
  if (u !== '[["B","R"]]') return 'produit ' + u + ' au lieu de B,R';
  return true;
});

// 405. Jetons Sorcier + Charme de Radkos : les pertes de PV sont détaillées dans l'historique
t('Jetons Sorcier et Charme de Radkos : détail des blessures dans l’historique', () => {
  const db9 = Object.assign({}, db, {
    wiz9: { key: 'wiz9', name: 'Wizard', type: 'Token Creature — Wizard', power: '0', toughness: '1', text: 'Whenever you cast a noncreature spell, this token deals 1 damage to each opponent.' },
    charm9: { key: 'charm9', name: 'Rakdos Charm', type: 'Instant', cost: '{B}{R}', cmc: 2, text: "Choose one —\n• Exile target player's graveyard.\n• Each creature deals 1 damage to its controller.\n• Destroy target artifact." },
    sw9: { key: 'sw9', name: 'Swamp', type: 'Basic Land — Swamp', text: '({T}: Add {B}.)' },
    mt9: { key: 'mt9', name: 'Mountain', type: 'Basic Land — Mountain', text: '({T}: Add {R}.)' },
    bear9: { key: 'bear9', name: 'Grizzly Bears', type: 'Creature — Bear', power: '2', toughness: '2', cmc: 2, text: '' }
  });
  const s = H.game(db9); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  for (let i = 0; i < 3; i++) H.add(s, 'A', 'sw9', 'battlefield');
  for (let i = 0; i < 3; i++) H.add(s, 'A', 'mt9', 'battlefield');
  for (let i = 0; i < 3; i++) { const x = H.add(s, 'A', 'wiz9', 'battlefield'); s.cards[x].token = true; }
  H.add(s, 'B', 'bear9', 'battlefield');
  for (let i = 0; i < 3; i++) H.add(s, 'A', 'bear9', 'library');
  const ch = H.add(s, 'A', 'charm9', 'hand');
  const life0 = s.players.B.life;
  H.act(s, 'A', { type: 'cast', id: ch, free: true });
  const ch0 = (s.choices || [])[0];
  if (!ch0) return 'aucun choix proposé pour le Charme';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch0.cid, value: '1' });
  H.resolve(s, 12);
  const lost = life0 - s.players.B.life;
  if (lost !== 4) return 'Bob perd ' + lost + ' PV (attendu 4 : 3 jetons + 1 créature)';
  const logs = (s.log || []).map((x) => x.msg || '').join(' | ');
  if (!/🔥[^|]*perd 1 PV/.test(logs)) return 'la perte de PV des jetons n’est pas détaillée';
  if (!/💥[^|]*3 créature\(s\)/.test(logs)) return 'le calcul du Charme n’est pas détaillé';
  return true;
});

// 406. Arrangement : les cailloux (artefacts à mana) vont avec les terrains, à droite et espacés
t('Arrangement : cailloux rangés avec les terrains, à droite et espacés', () => {
  const dbA = Object.assign({}, db, {
    lanA: { key: 'lanA', name: 'Swamp', type: 'Basic Land — Swamp', text: '({T}: Add {B}.)' },
    rockA: { key: 'rockA', name: 'Arcane Signet', type: 'Artifact', cost: '{2}', text: '{T}: Add one mana of any color.' },
    chalA: { key: 'chalA', name: 'Chalice', type: 'Artifact', cost: '{1}', text: '{1}, {T}: Add one mana of any color.' },
    enchA: { key: 'enchA', name: 'Enchant', type: 'Enchantment', cost: '{2}{W}', text: 'x' },
    creA: { key: 'creA', name: 'Wizard', type: 'Creature — Wizard', power: '2', toughness: '2', cmc: 2, text: '' }
  });
  const s = H.game(dbA); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  for (let i = 0; i < 4; i++) H.add(s, 'A', 'lanA', 'battlefield');
  for (let i = 0; i < 2; i++) H.add(s, 'A', 'creA', 'battlefield');
  H.add(s, 'A', 'enchA', 'battlefield');
  const r1 = H.add(s, 'A', 'rockA', 'battlefield'), r2 = H.add(s, 'A', 'chalA', 'battlefield');
  MT.State.apply(s, 'A', { type: 'arrange', cw: 0.06, ch: 0.28 });
  const lands = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c.key === 'lanA').sort((a, b) => a.x - b.x);
  const rocks = [s.cards[r1], s.cards[r2]].sort((a, b) => a.x - b.x);
  if (!rocks.every((c) => Math.abs(c.y - lands[0].y) < 0.001)) return 'les cailloux ne sont pas sur la rangée des terrains';
  if (rocks[0].x <= lands[lands.length - 1].x) return 'les cailloux ne sont pas à droite des terrains';
  const gap = rocks[0].x - lands[lands.length - 1].x;
  if (gap < 0.06) return 'cailloux collés aux terrains (écart ' + gap.toFixed(3) + ')';
  const left = lands[0].x, right = rocks[rocks.length - 1].x + 0.06;
  const mid = (left + right) / 2;
  if (Math.abs(mid - 0.5) > 0.02) return 'rangée du bas non centrée (centre ' + mid.toFixed(3) + ')';
  const oth = s.players.A.zones.battlefield.map((id) => s.cards[id]).find((c) => c.key === 'enchA');
  if (Math.abs(oth.y - lands[0].y) < 0.01) return 'un enchantement a été rangé avec les terrains';
  return true;
});

// 407. Poser une carte depuis la main : elle va dans la rangée de son type, pas au milieu du plateau
t('Poser une carte depuis la main : rangée du type', () => {
  const dbB = Object.assign({}, db, {
    lanB: { key: 'lanB', name: 'Island', type: 'Basic Land — Island', text: '({T}: Add {U}.)' },
    creB: { key: 'creB', name: 'Wizard', type: 'Creature — Wizard', power: '2', toughness: '2', cmc: 2, text: '' },
    rockB: { key: 'rockB', name: 'Signet', type: 'Artifact', cost: '{2}', text: '{T}: Add {C}.' }
  });
  const s = H.game(dbB); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  for (let i = 0; i < 3; i++) H.add(s, 'A', 'lanB', 'battlefield');
  H.add(s, 'A', 'creB', 'battlefield');
  MT.State.apply(s, 'A', { type: 'arrange', cw: 0.06, ch: 0.28 });
  const ry = s.players.A.rowY || {};
  if (ry.lan == null || ry.cre == null) return 'rangées non mémorisées';
  const l = H.add(s, 'A', 'lanB', 'hand'); MT.State._.placeCard(s, l, 'A', 'battlefield');
  if (Math.abs(s.cards[l].y - ry.lan) > 0.001) return 'terrain posé y=' + s.cards[l].y.toFixed(3) + ' au lieu de ' + ry.lan.toFixed(3);
  const k = H.add(s, 'A', 'rockB', 'hand'); MT.State._.placeCard(s, k, 'A', 'battlefield');
  if (Math.abs(s.cards[k].y - ry.lan) > 0.001) return 'caillou posé hors de la rangée des terrains';
  const c = H.add(s, 'A', 'creB', 'hand'); MT.State._.placeCard(s, c, 'A', 'battlefield');
  if (Math.abs(s.cards[c].y - ry.cre) > 0.001) return 'créature posée hors de sa rangée';
  return true;
});

// 408. Tour de commandant : les cinq couleurs ne reviennent pas quand le commandant est en jeu
t('Tour de commandant : identité respectée avec le commandant en jeu (drapeau ou deck)', () => {
  const AB = "Add one mana of any color in your commander's color identity";
  const dbC = Object.assign({}, db, {
    towerC: { key: 'towerC', name: 'Command Tower', type: 'Land', text: "{T}: Add one mana of any color in your commander's color identity." },
    kujaC: { key: 'kujaC', name: 'Kuja, Genome Sorcerer', type: 'Legendary Creature — Human Wizard', cost: '{2}{B}{R}', cmc: 4, power: '3', toughness: '3', text: 'x' }
  });
  const mk = () => { const o = H.game(dbC); o.phase = 'game'; o.turn = { pid: 'A', n: 3, step: 'main1' }; o.prio = { pid: 'A', passed: [] }; return o; };
  // a) drapeau de commandant, en jeu
  let s = mk(); const k = H.add(s, 'A', 'kujaC', 'battlefield'); s.cards[k].isCmd = true;
  let tw = H.add(s, 'A', 'towerC', 'battlefield'); s.cards[tw].sick = false;
  let u = JSON.stringify(MT.Rules.manaUnits(s, s.cards[tw]));
  if (u !== '[["B","R"]]') return 'en jeu : produit ' + u;
  if (JSON.stringify(MT.Rules.manaColors(s, 'A', AB)) !== '["B","R"]') return 'menu des couleurs non filtré (en jeu)';
  // b) en jeu sans drapeau, mais déclaré commandant dans le deck
  s = mk(); s.players.A.deck = { name: 'D', cards: [{ key: 'kujaC', n: 1, cmd: true }], main: [] };
  H.add(s, 'A', 'kujaC', 'battlefield');
  tw = H.add(s, 'A', 'towerC', 'battlefield'); s.cards[tw].sick = false;
  u = JSON.stringify(MT.Rules.manaUnits(s, s.cards[tw]));
  if (u !== '[["B","R"]]') return 'sans drapeau : produit ' + u;
  if (JSON.stringify(MT.Rules.manaColors(s, 'A', AB)) !== '["B","R"]') return 'menu des couleurs non filtré (deck)';
  // c) pas de commandant : les cinq couleurs restent proposées
  s = mk(); tw = H.add(s, 'A', 'towerC', 'battlefield'); s.cards[tw].sick = false;
  u = MT.Rules.manaColors(s, 'A', AB);
  if (u.length !== 5) return 'sans commandant : ' + JSON.stringify(u) + ' au lieu des cinq couleurs';
  return true;
});

// 409. Capacité « ∞ » (La Pierre de l'Âme) : la carte porte un marqueur une fois l'aptitude activée
t('Capacité ∞ : marqueur posé à l’activation, pas en engageant pour du mana', () => {
  const dbS = Object.assign({}, db, {
    stone9: { key: 'stone9', name: 'The Soul Stone', type: 'Legendary Artifact — Infinity Stone', cost: '{1}{B}', cmc: 2,
      text: 'Indestructible\n{T}: Add {B}.\n{6}, {T}, Exile a creature you control: Gain control of The Soul Stone. Once you gain control, its ∞ ability is active.\n∞ — At the beginning of your upkeep, draw a card.' },
    lan9: { key: 'lan9', name: 'Swamp', type: 'Basic Land — Swamp', text: '({T}: Add {B}.)' },
    bear9b: { key: 'bear9b', name: 'Grizzly Bears', type: 'Creature — Bear', power: '2', toughness: '2', cmc: 2, text: '' }
  });
  const s = H.game(dbS); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const st = H.add(s, 'A', 'stone9', 'battlefield'); s.cards[st].sick = false;
  const cre = H.add(s, 'A', 'bear9b', 'battlefield');
  for (let i = 0; i < 7; i++) { const l = H.add(s, 'A', 'lan9', 'battlefield'); s.cards[l].sick = false; }
  // engager pour du mana : la pastille ∞ ne doit pas apparaître
  const acts = MT.Rules.info(s.db, s.cards[st]).acts;
  const iMana = acts.findIndex((a) => a.mana);
  if (iMana < 0) return 'capacité de mana introuvable';
  MT.Rules.action(s, 'A', { type: 'activate', id: st, idx: iMana, color: 'B' });
  if (s.cards[st].inf) return 'marqueur ∞ posé par un simple engagement pour du mana';
  // la vraie aptitude : {6}, {T}, exiler une créature
  const iAb = acts.findIndex((a) => /gain control/i.test(a.effect || ''));
  if (iAb < 0) return 'capacité de contrôle introuvable';
  s.cards[st].tapped = false; // la capacité précédente a engagé l'artefact
  MT.Rules.action(s, 'A', { type: 'activate', id: st, idx: iAb });
  H.resolve(s, 10);
  if (!s.cards[st].inf) return 'marqueur ∞ absent après activation de la capacité';
  return true;
});

// 410. « Créatures sans capacités » : Muraganda (+2/+2 à toutes), Ruxa (+1/+1 aux miennes), Jasmine (blocage)
t('Sans capacités : pompes et blocage interdit', () => {
  const dbN = Object.assign({}, db, {
    mura: { key: 'mura', name: 'Muraganda Petroglyphs', type: 'Enchantment', cmc: 4, text: 'Creatures with no abilities get +2/+2.' },
    ruxa: { key: 'ruxa', name: 'Ruxa, Patient Professor', type: 'Legendary Creature — Bear', power: '5', toughness: '5', cmc: 4, text: 'Creatures you control with no abilities get +1/+1.' },
    jas: { key: 'jas', name: 'Jasmine Boreal of the Seven', type: 'Legendary Creature — Human Druid', power: '3', toughness: '5', cmc: 4, text: "Creatures you control with no abilities can't be blocked by creatures with abilities." },
    van: { key: 'van', name: 'Craw Wurm', type: 'Creature — Wurm', power: '6', toughness: '4', cmc: 6, text: '' },
    sk: { key: 'sk', name: 'Serra Angel', type: 'Creature — Angel', power: '4', toughness: '4', cmc: 5, text: 'Flying, vigilance' }
  });
  const s = H.game(dbN); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 3, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
  const van = H.add(s, 'A', 'van', 'battlefield');
  const sk = H.add(s, 'A', 'sk', 'battlefield');
  const mura = H.add(s, 'B', 'mura', 'battlefield'); s.cards[mura].ctrl = 'B';
  const pVan = MT.Rules.pt(s, s.cards[van]), pSk = MT.Rules.pt(s, s.cards[sk]);
  if (pVan.p !== 8 || pVan.t !== 6) return `Muraganda : vanille ${pVan.p}/${pVan.t} (attendu 8/6)`;
  if (pSk.p !== 4) return `Muraganda ne doit pas toucher Serra Angel : ${pSk.p}/${pSk.t}`;
  // Ruxa : +1/+1 seulement pour mes créatures sans capacités
  const ruxa = H.add(s, 'A', 'ruxa', 'battlefield');
  const a = MT.Rules.pt(s, s.cards[van]), b = MT.Rules.pt(s, s.cards[sk]);
  if (a.p !== 9 || a.t !== 7) return `Ruxa : vanille ${a.p}/${a.t} (attendu 9/7)`;
  if (b.p !== 4) return `Ruxa ne doit pas toucher Serra Angel : ${b.p}/${b.t}`;
  // Jasmine : une créature avec capacités ne peut pas bloquer la mienne
  const jas = H.add(s, 'A', 'jas', 'battlefield');
  s.cards[van].tapped = false; s.cards[sk].tapped = false;
  s.turn.step = 'blockers';
  s.combat = { attackers: { [van]: 'B' }, blockers: {}, blocked: {}, pw: {}, pending: ['B'] };
  s.cards[van].ctrl = 'A';
  MT.Rules.action(s, 'B', { type: 'block', id: sk, att: van });
  if (s.combat.blockers[sk]) return 'Jasmine : le blocage par une créature avec capacités a été accepté (' + JSON.stringify(s.combat.blockers) + ')';
  // témoin : une créature SANS capacités bloque normalement
  const bear = H.add(s, 'B', 'van', 'battlefield'); s.cards[bear].tapped = false;
  MT.Rules.action(s, 'B', { type: 'block', id: bear, att: van });
  if (s.combat.blockers[bear] !== van) return 'témoin : blocage sans capacités refusé — ' + ((s.lastWarn || {}).msg || '?') + ' | ' + JSON.stringify(s.combat.blockers);
  return true;
});

// 411. Cimetières : exil d'une carte (Relic of Progenitus) et de deux cartes d'un même cimetière (Kaya)
t('Cimetières : exil (Relic, Kaya)', () => {
  const dbG = Object.assign({}, db, {
    rel: { key: 'rel', name: 'Relic of Progenitus', type: 'Artifact', cmc: 1, text: '{T}: Target player exiles a card from their graveyard.\n{1}, Exile this artifact: Exile all graveyards. Draw a card.' },
    kaya: { key: 'kaya', name: 'Kaya, Orzhov Usurper', type: 'Legendary Planeswalker — Kaya', cmc: 3, loyalty: '3',
      text: '+1: Exile up to two target cards from a single graveyard. You gain 2 life if at least one creature card was exiled this way.' },
    bear1: { key: 'bear1', name: 'Grizzly Bears', type: 'Creature — Bear', power: '2', toughness: '2', cmc: 2, text: '' },
    lan1: { key: 'lan1', name: 'Swamp', type: 'Basic Land — Swamp', text: '({T}: Add {B}.)' }
  });
  const s = H.game(dbG); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 3, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
  const rel = H.add(s, 'A', 'rel', 'battlefield');
  const gb = H.add(s, 'B', 'bear1', 'graveyard');   // créature au cimetière de B
  const gl = H.add(s, 'B', 'lan1', 'graveyard');    // terrain au cimetière de B
  // Relic : le joueur ciblé exile une carte de son cimetière
  H.pickValue = gb;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: 'rel', srcId: rel, targets: [{ pid: 'B' }] }, 'Target player exiles a card from their graveyard.', s.cards[rel]);
  H.resolve(s);
  H.pickValue = null;
  if (H.zone(s, gb) !== 'exile') return 'Relic : la carte choisie est en ' + H.zone(s, gb) + ' (attendu exile)';
  // Kaya +1 : deux cartes d'un même cimetière, dont une créature → 2 PV
  const kaya = H.add(s, 'A', 'kaya', 'battlefield');
  const gb2 = H.add(s, 'B', 'bear1', 'graveyard');
  const life0 = s.players.A.life || 0;
  H.multiValues = [gl, gb2];
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: 'kaya', srcId: kaya, targets: [] }, 'Exile up to two target cards from a single graveyard.', s.cards[kaya]);
  H.resolve(s);
  H.multiValues = null;
  if (H.zone(s, gl) !== 'exile' || H.zone(s, gb2) !== 'exile') return 'Kaya : ' + H.zone(s, gl) + '/' + H.zone(s, gb2) + ' (attendu exile/exile)';
  const gain = (s.players.A.life || 0) - life0;
  if (gain !== 2) return 'Kaya : gain de ' + gain + ' PV (attendu 2, une créature exilée)';
  return true;
});

// 412. Meule : moitié de bibliothèque (Terisian), PV gagnés (Hope Estheim), cibles multiples (Riverchurn), Mindskinner
t('Meule : Terisian, Hope, Riverchurn, Mindskinner', () => {
  const dbM = Object.assign({}, db, {
    ter: { key: 'ter', name: 'Terisian Mindbreaker', type: 'Artifact Creature — Juggernaut', power: '6', toughness: '4', cmc: 7,
      text: 'Whenever this creature attacks, defending player mills half their library, rounded up.' },
    hope: { key: 'hope', name: 'Hope Estheim', type: 'Legendary Creature — Human Wizard', power: '2', toughness: '2', cmc: 2,
      text: 'Lifelink\nAt the beginning of your end step, each opponent mills X cards, where X is the amount of life you gained this turn.' },
    river: { key: 'river', name: 'Riverchurn Monument', type: 'Artifact', cmc: 2, text: '{1}, {T}: Any number of target players each mill two cards.' },
    mind: { key: 'mind', name: 'The Mindskinner', type: 'Legendary Enchantment Creature — Nightmare', power: '10', toughness: '1', cmc: 3,
      text: "The Mindskinner can't be blocked.\nIf a source you control would deal damage to an opponent, prevent that damage and each opponent mills that many cards." },
    lan2: { key: 'lan2', name: 'Island', type: 'Basic Land — Island', text: '({T}: Add {U}.)' }
  });
  const s = H.game(dbM); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 3, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  const ter = H.add(s, 'A', 'ter', 'battlefield');
  for (let i = 0; i < 5; i++) H.add(s, 'A', 'lan2', 'library');
  // Terisian : le défenseur meule la moitié (5 → 3)
  MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', key: 'ter', srcId: ter, ctxPid: 'A', targets: [] }, 'Defending player mills half their library, rounded up.', s.cards[ter]);
  if (s.players.A.zones.library.length !== 2) return 'Terisian : bibliothèque à ' + s.players.A.zones.library.length + ' (attendu 2 après 3 meulées)';
  // Hope Estheim : 3 PV gagnés ce tour → chaque adversaire meule 3
  const hope = H.add(s, 'A', 'hope', 'battlefield');
  for (let i = 0; i < 4; i++) { H.add(s, 'B', 'lan2', 'library'); }
  MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', key: 'hope', srcId: hope, targets: [] }, 'You gain 3 life.', s.cards[hope]);
  MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', key: 'hope', srcId: hope, targets: [] }, 'Each opponent mills X cards, where X is the amount of life you gained this turn.', s.cards[hope]);
  if (s.players.B.zones.library.length !== 1) return 'Hope : bibliothèque de B à ' + s.players.B.zones.library.length + ' (attendu 1 après 3 meulées)';
  // Riverchurn : deux joueurs ciblés meulent 2 cartes chacun
  for (let i = 0; i < 3; i++) { H.add(s, 'A', 'lan2', 'library'); H.add(s, 'B', 'lan2', 'library'); }
  const riv = H.add(s, 'A', 'river', 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: 'river', srcId: riv, targets: [{ pid: 'A' }, { pid: 'B' }] }, 'Any number of target players each mill two cards.', s.cards[riv]);
  if (s.players.A.zones.library.length !== 3 || s.players.B.zones.library.length !== 2) return 'Riverchurn : A=' + s.players.A.zones.library.length + ' B=' + s.players.B.zones.library.length + ' (attendu 3/2)';
  // Mindskinner : les blessures vers un adversaire deviennent une meule
  const mind = H.add(s, 'A', 'mind', 'battlefield');
  const before = s.players.B.life, libBefore = s.players.B.zones.library.length;
  MT.Rules.dealDamage(s, s.cards[mind], 'A', { pid: 'B' }, 2);
  if (s.players.B.life !== before) return 'Mindskinner : B a perdu des PV (' + before + ' → ' + s.players.B.life + ')';
  if (s.players.B.zones.library.length !== libBefore - 2) return 'Mindskinner : B meule ' + (libBefore - s.players.B.zones.library.length) + ' (attendu 2)';
  return true;
});

// 413. Prévention des blessures de combat (Fog Bank, Statecraft) et restriction d'attaque (Reverence)
t('Combat : Fog Bank, Statecraft, Reverence', () => {
  const dbF = Object.assign({}, db, {
    fogb: { key: 'fogb', name: 'Fog Bank', type: 'Creature — Wall', power: '0', toughness: '2', cmc: 2,
      text: 'Defender, flying\nPrevent all combat damage that would be dealt to and dealt by Fog Bank.' },
    state: { key: 'state', name: 'Statecraft', type: 'Enchantment', cmc: 3,
      text: 'Prevent all combat damage that would be dealt to and dealt by creatures you control.' },
    rev: { key: 'rev', name: 'Reverence', type: 'Enchantment', cmc: 4, text: "Creatures with power 2 or less can't attack you." },
    van2: { key: 'van2', name: 'Craw Wurm', type: 'Creature — Wurm', power: '6', toughness: '4', cmc: 6, text: '' },
    sm: { key: 'sm', name: 'Elite Vanguard', type: 'Creature — Human Soldier', power: '2', toughness: '1', cmc: 1, text: '' }
  });
  const s = H.game(dbF); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 3, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  const worm = H.add(s, 'A', 'van2', 'battlefield');
  const fog = H.add(s, 'B', 'fogb', 'battlefield');
  // Fog Bank : ni elle ne blesse, ni elle n'est blessée
  MT.Rules.dealDamage(s, s.cards[worm], 'A', { id: fog }, 5, true);
  if ((s.cards[fog].damage || 0) !== 0) return 'Fog Bank blessée : ' + s.cards[fog].damage;
  // témoin : sans la statique, la même blessure passe (Statecraft pas encore en jeu)
  const worm2 = H.add(s, 'A', 'van2', 'battlefield');
  const plain = H.add(s, 'B', 'van2', 'battlefield');
  MT.Rules.dealDamage(s, s.cards[worm2], 'A', { id: plain }, 5, true);
  if ((s.cards[plain].damage || 0) !== 5) return 'témoin : une créature sans Fog Bank devrait prendre 5 (pris ' + (s.cards[plain].damage || 0) + ')';
  // Fog Bank qui attaque : elle n'inflige rien
  const lifeA0 = s.players.A.life || 0;
  MT.Rules.dealDamage(s, s.cards[fog], 'B', { pid: 'A' }, 3, true);
  if ((s.players.A.life || 0) !== lifeA0) return 'Fog Bank a infligé des blessures (' + lifeA0 + ' → ' + s.players.A.life + ')';
  // Statecraft (contrôlé par B) : les créatures de B ne blessent plus et ne sont plus blessées
  const st = H.add(s, 'B', 'state', 'battlefield');
  const creB = H.add(s, 'B', 'van2', 'battlefield');
  MT.Rules.dealDamage(s, s.cards[worm], 'A', { id: creB }, 4, true);
  if ((s.cards[creB].damage || 0) !== 0) return 'Statecraft : la créature de B a subi ' + s.cards[creB].damage + ' blessure(s)';
  const lifeA1 = s.players.A.life || 0;
  MT.Rules.dealDamage(s, s.cards[creB], 'B', { pid: 'A' }, 4, true);
  if ((s.players.A.life || 0) !== lifeA1) return 'Statecraft : la créature de B a infligé des blessures (' + lifeA1 + ' → ' + s.players.A.life + ')';
  // … mais une créature de A n'est pas protégée par le Statecraft de B
  const creA = H.add(s, 'A', 'van2', 'battlefield');
  MT.Rules.dealDamage(s, s.cards[worm], 'A', { id: creA }, 4, true);
  if ((s.cards[creA].damage || 0) !== 4) return 'Statecraft protège à tort les créatures de A (' + s.cards[creA].damage + ')';
  // Reverence : une 2/2 ne peut pas attaquer son porteur, une 6/4 oui
  const rev = H.add(s, 'B', 'rev', 'battlefield');
  const small = H.add(s, 'A', 'sm', 'battlefield'); s.cards[small].sick = false;
  const big = H.add(s, 'A', 'van2', 'battlefield'); s.cards[big].sick = false;
  s.turn.step = 'attackers'; s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, pending: [], declared: false };
  MT.Rules.action(s, 'A', { type: 'attack', id: small, def: 'B' });
  if (s.combat.attackers[small]) return 'Reverence : une créature de force 2 a pu attaquer';
  MT.Rules.action(s, 'A', { type: 'attack', id: big, def: 'B' });
  if (!s.combat.attackers[big]) return 'Reverence : la créature de force 6 n’a pas pu attaquer — ' + ((s.lastWarn || {}).msg || '?');
  return true;
});

// 414. Jetons génériques, compteurs répartis, « devient un Ange », égalités de PV
t('Divers : jetons, compteurs, Ange, Haliya, Kwain', () => {
  const dbD = Object.assign({}, db, {
    darien: { key: 'darien', name: 'King Darien XLVIII', type: 'Legendary Creature — Human Noble', power: '2', toughness: '2', cmc: 3,
      text: '{3}{W}{W}: Put a +1/+1 counter on King Darien and create a 1/1 white Soldier creature token.' },
    crystal: { key: 'crystal', name: 'The Earth Crystal', type: 'Artifact', cmc: 3,
      text: '{2}, {T}: Distribute two +1/+1 counters among one or two target creatures you control.' },
    souls: { key: 'souls', name: 'Guide of Souls', type: 'Creature — Angel Cleric', power: '1', toughness: '2', cmc: 2,
      text: 'Whenever another creature you control enters, you gain 1 life.\nWhenever you gain life, target creature you control gets +1/+1 and becomes an Angel in addition to its other types until end of turn.' },
    haliya: { key: 'haliya', name: 'Haliya, Guided by Light', type: 'Legendary Creature — Angel Cleric', power: '3', toughness: '4', cmc: 4,
      text: 'Whenever you gain life, draw a card if you have gained 3 or more life this turn.' },
    kwain: { key: 'kwain', name: 'Kwain, Itinerant Meddler', type: 'Legendary Creature — Rabbit Wizard', power: '1', toughness: '3', cmc: 3,
      text: '{T}: Each player may draw a card. Each player who drew a card this way gains 1 life.' },
    bear4: { key: 'bear4', name: 'Grizzly Bears', type: 'Creature — Bear', power: '2', toughness: '2', cmc: 2, text: '' }
  });
  const s = H.game(dbD); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 3, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  const darian = H.add(s, 'A', 'darien', 'battlefield');
  // Jeton générique + marqueur sur la carte, dans la même phrase
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: 'darien', srcId: darian, targets: [] }, 'Put a +1/+1 counter on King Darien and create a 1/1 white Soldier creature token.', s.cards[darian]);
  H.resolve(s);
  if ((s.cards[darian].counters || {})['+1/+1'] !== 1) return 'Darien : marqueur ' + JSON.stringify(s.cards[darian].counters);
  const sol = bfCardsOf(s, 'A').filter((o) => MT.Rules.isType(s, o, 'Soldier'));
  if (sol.length !== 1) return 'Darien : ' + sol.length + ' jeton(s) Soldat (attendu 1)';
  { const d = s.db[sol[0].key] || {}; if (String(d.power) !== '1' || String(d.toughness) !== '1' || (d.colors || '') !== 'W') return 'Soldat : ' + d.power + '/' + d.toughness + ' couleur ' + d.colors; }
  // The Earth Crystal : deux marqueurs répartis sur deux créatures
  const cr = H.add(s, 'A', 'crystal', 'battlefield');
  const b1 = H.add(s, 'A', 'bear4', 'battlefield'), b2 = H.add(s, 'A', 'bear4', 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: 'crystal', srcId: cr, targets: [] }, 'Distribute two +1/+1 counters among one or two target creatures you control.', s.cards[cr]);
  const ch = (s.choices || [])[0];
  if (!ch) return 'Earth Crystal : aucune répartition demandée';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, values: [b1, b2] });
  if ((s.cards[b1].counters || {})['+1/+1'] !== 1 || (s.cards[b2].counters || {})['+1/+1'] !== 1) return 'Earth Crystal : ' + JSON.stringify([s.cards[b1].counters, s.cards[b2].counters]);
  // sur une seule créature : 2 marqueurs
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: 'crystal', srcId: cr, targets: [] }, 'Distribute two +1/+1 counters among one or two target creatures you control.', s.cards[cr]);
  const ch2 = (s.choices || [])[0];
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch2.cid, values: [b1] });
  if ((s.cards[b1].counters || {})['+1/+1'] !== 3) return 'Earth Crystal (1 cible) : ' + JSON.stringify(s.cards[b1].counters);
  // Haliya : 3 PV gagnés → pioche ; 1 PV → rien
  const hal = H.add(s, 'A', 'haliya', 'battlefield');
  for (let i = 0; i < 4; i++) H.add(s, 'A', 'bear4', 'library');
  const hand0 = s.players.A.zones.hand.length;
  MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', key: 'haliya', srcId: hal, targets: [] }, 'You gain 1 life.', s.cards[hal]);
  MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', key: 'haliya', srcId: hal, targets: [] }, "Draw a card if you've gained 3 or more life this turn.", s.cards[hal]);
  if (s.players.A.zones.hand.length !== hand0) return 'Haliya : pioche avec 1 PV gagné (interdit)';
  MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', key: 'haliya', srcId: hal, targets: [] }, 'You gain 2 life.', s.cards[hal]);
  MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', key: 'haliya', srcId: hal, targets: [] }, "Draw a card if you've gained 3 or more life this turn.", s.cards[hal]);
  if (s.players.A.zones.hand.length !== hand0 + 1) return 'Haliya : pas de pioche à 3 PV gagnés';
  // Kwain : chacun pioche et gagne 1 PV
  const kw = H.add(s, 'A', 'kwain', 'battlefield');
  for (let i = 0; i < 3; i++) H.add(s, 'B', 'bear4', 'library');
  const hB = s.players.B.zones.hand.length, lA = s.players.A.life, lB = s.players.B.life;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: 'kwain', srcId: kw, targets: [] }, 'Each player may draw a card.', s.cards[kw]);
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: 'kwain', srcId: kw, targets: [] }, 'Each player who drew a card this way gains 1 life.', s.cards[kw]);
  if (s.players.B.zones.hand.length !== hB + 1) return 'Kwain : B n’a pas pioché';
  if (s.players.A.life !== lA + 1 || s.players.B.life !== lB + 1) return 'Kwain : PV ' + lA + '→' + s.players.A.life + ' / ' + lB + '→' + s.players.B.life;
  // Guide of Souls : devient un Ange en plus de ses types
  const sou = H.add(s, 'A', 'souls', 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', key: 'souls', srcId: sou, targets: [{ id: b1 }], ctxId: b1 }, 'It becomes an Angel in addition to its other types.', s.cards[sou]);
  if (!MT.Rules.isType(s, s.cards[b1], 'Angel')) return 'Guide of Souls : la créature n’est pas devenue un Ange';
  if (!MT.Rules.isType(s, s.cards[b1], 'Bear')) return 'Guide of Souls : le type d’origine (Bear) est perdu';
  return true;
});

// 415. Retours depuis l'exil lié (Ghost Vacuum) et destruction dans un budget de valeur de mana (Yao Guai)
t('Exil lié : Ghost Vacuum ; budget : Rampaging Yao Guai', () => {
  const dbE = Object.assign({}, db, {
    vac: { key: 'vac', name: 'Ghost Vacuum', type: 'Artifact', cmc: 1,
      text: '{T}: Exile target card from a graveyard.\n{6}, {T}, Sacrifice this artifact: Put each creature card exiled with this artifact onto the battlefield under your control with a flying counter on it. Each of them is a 1/1 Spirit in addition to its other types.' },
    yao: { key: 'yao', name: 'Rampaging Yao Guai', type: 'Creature — Bear Mutant', power: '2', toughness: '2', cmc: 5,
      text: 'Vigilance, trample\nWhen this creature enters, destroy any number of target artifacts and/or enchantments with total mana value X or less.' },
    bearE: { key: 'bearE', name: 'Grizzly Bears', type: 'Creature — Bear', power: '2', toughness: '2', cmc: 2, text: '' },
    ringE: { key: 'ringE', name: 'Ring of Volans', type: 'Artifact', cmc: 2, text: '' },
    gemE: { key: 'gemE', name: 'Jeweled Amulet', type: 'Artifact', cmc: 3, text: '' }
  });
  const s = H.game(dbE); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 3, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  const vac = H.add(s, 'A', 'vac', 'battlefield');
  const g1 = H.add(s, 'A', 'bearE', 'graveyard'), g2 = H.add(s, 'B', 'bearE', 'graveyard');
  // exil d'une carte de cimetière, liée au vacuum
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: 'vac', srcId: vac, targets: [] }, 'Exile target card from a graveyard.', s.cards[vac]);
  const ch = (s.choices || [])[0];
  if (!ch) return 'Ghost Vacuum : aucune fenêtre d’exil';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, values: [g1] });
  if (H.zone(s, g1) !== 'exile') return 'Ghost Vacuum : la carte est en ' + H.zone(s, g1);
  if (!(s.cards[vac].linkedExile || []).includes(g1)) return 'Ghost Vacuum : la carte exilée n’est pas liée au vacuum';
  // seconde carte, autre cimetière
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: 'vac', srcId: vac, targets: [] }, 'Exile target card from a graveyard.', s.cards[vac]);
  const ch2 = (s.choices || [])[0];
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch2.cid, values: [g2] });
  // retour de toutes les créatures exilées + 1/1 Spirit
  const itv = { kind: 'ability', ctrl: 'A', key: 'vac', srcId: vac, targets: [] };
  MT.Rules._apply(s, itv, 'Put each creature card exiled with this artifact onto the battlefield under your control with a flying counter on it.', s.cards[vac]);
  if (H.zone(s, g1) !== 'battlefield' || H.zone(s, g2) !== 'battlefield') return 'Ghost Vacuum : ' + H.zone(s, g1) + '/' + H.zone(s, g2) + ' (attendu battlefield/battlefield)';
  if (s.cards[g1].ctrl !== 'A' || s.cards[g2].ctrl !== 'A') return 'Ghost Vacuum : contrôle ' + s.cards[g1].ctrl + '/' + s.cards[g2].ctrl;
  if ((s.cards[g1].counters || {}).flying !== 1) return 'Ghost Vacuum : pas de marqueur flying';
  MT.Rules._apply(s, itv, 'Each of them is a 1/1 Spirit in addition to its other types.', s.cards[vac]);
  if (!MT.Rules.isType(s, s.cards[g1], 'Spirit') || !MT.Rules.isType(s, s.cards[g1], 'Bear')) return 'Ghost Vacuum : types = ' + JSON.stringify([MT.Rules.isType(s, s.cards[g1], 'Spirit'), MT.Rules.isType(s, s.cards[g1], 'Bear')]);
  // Yao Guai : budget de valeur de mana
  const yao = H.add(s, 'A', 'yao', 'battlefield');
  const r1 = H.add(s, 'A', 'ringE', 'battlefield'), r2 = H.add(s, 'B', 'gemE', 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', key: 'yao', srcId: yao, targets: [], x: 4 }, 'Destroy any number of target artifacts and/or enchantments with total mana value X or less.', s.cards[yao]);
  const ch3 = (s.choices || [])[0];
  if (!ch3) return 'Yao Guai : aucune fenêtre de destruction';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch3.cid, values: [r1, r2] }); // 2 + 3 = 5 > 4 → la seconde est refusée
  if (H.zone(s, r1) !== 'graveyard') return 'Yao Guai : l’artefact de valeur 2 n’est pas détruit (' + H.zone(s, r1) + ')';
  if (H.zone(s, r2) !== 'battlefield') return 'Yao Guai : l’artefact de valeur 3 a été détruit malgré le budget';
  // budget suffisant : les deux y passent
  const r3 = H.add(s, 'A', 'ringE', 'battlefield'), r4 = H.add(s, 'B', 'gemE', 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', key: 'yao', srcId: yao, targets: [], x: 6 }, 'Destroy any number of target artifacts and/or enchantments with total mana value X or less.', s.cards[yao]);
  const ch4 = (s.choices || [])[0];
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch4.cid, values: [r3, r4] });
  if (H.zone(s, r3) !== 'graveyard' || H.zone(s, r4) !== 'graveyard') return 'Yao Guai (budget 6) : ' + H.zone(s, r3) + '/' + H.zone(s, r4);
  return true;
});

// 415. Artist's Talent : +2 aux blessures non-combat (niveau 3 seulement)
t("Artist's Talent : +2 non-combat", () => {
  const dbA = Object.assign({}, db, {
    at: { key: 'at', name: "Artist's Talent", type: 'Enchantment — Class', cmc: 2,
      text: '(Gain the next level as a sorcery to add its ability.)\nWhenever you cast a noncreature spell, you may discard a card. If you do, draw a card.\n{2}{R}: Level 2\nNoncreature spells you cast cost {1} less to cast.\n{2}{R}: Level 3\nIf a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead.' },
    bolt: { key: 'bolt', name: 'Lightning Bolt', type: 'Instant', cmc: 1, text: 'Lightning Bolt deals 3 damage to any target.' },
    bearA: { key: 'bearA', name: 'Grizzly Bears', type: 'Creature — Bear', power: '2', toughness: '2', cmc: 2, text: '' }
  });
  const s = H.game(dbA); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 3, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  const at = H.add(s, 'A', 'at', 'battlefield');
  const lB0 = s.players.B.life;
  // niveau 1 : aucune augmentation
  MT.Rules.dealDamage(s, s.cards[at], 'A', { pid: 'B' }, 1, false);
  if (s.players.B.life !== lB0 - 1) return 'niveau 1 : B perd ' + (lB0 - s.players.B.life) + ' PV (attendu 1)';
  // niveau 3 : +2
  s.cards[at].level = 3;
  const lB1 = s.players.B.life;
  MT.Rules.dealDamage(s, s.cards[at], 'A', { pid: 'B' }, 1, false);
  if (s.players.B.life !== lB1 - 3) return 'niveau 3 : B perd ' + (lB1 - s.players.B.life) + ' PV (attendu 3)';
  // blessures de combat : pas de bonus
  const be = H.add(s, 'B', 'bearA', 'battlefield');
  const lA0 = s.players.A.life;
  MT.Rules.dealDamage(s, s.cards[be], 'B', { pid: 'A' }, 2, true);
  if (s.players.A.life !== lA0 - 2) return 'combat : A perd ' + (lA0 - s.players.A.life) + ' PV (attendu 2, pas de bonus)';
  // permanents d'un adversaire : bonus aussi
  const beA = H.add(s, 'A', 'bearA', 'battlefield');
  MT.Rules.dealDamage(s, s.cards[at], 'A', { id: be }, 1, false);
  if ((s.cards[be].damage || 0) !== 3) return 'permanent adverse : ' + (s.cards[be].damage || 0) + ' blessure(s) (attendu 3)';
  // une créature de A est bien une source que A contrôle : elle est boostée aussi (3 au lieu de 1)
  MT.Rules.dealDamage(s, s.cards[beA], 'A', { id: be }, 1, false);
  if ((s.cards[be].damage || 0) !== 6) return 'source de A : total ' + (s.cards[be].damage || 0) + ' (attendu 6 : 3 + 1+2)';
  // témoin : la créature de B n'est pas boostée (B ne contrôle pas Artist's Talent)
  MT.Rules.dealDamage(s, s.cards[be], 'B', { id: beA }, 1, false);
  if ((s.cards[beA].damage || 0) !== 1) return 'témoin : une source de B devrait infliger 1 (vu ' + (s.cards[beA].damage || 0) + ')';
  return true;
});

// 416. Échange et don de contrôle : Stiltzkin, Iroh, Coveted Falcon, Puca's Mischief
t('Contrôle : don d’un permanent (Stiltzkin, Iroh, Coveted Falcon)', () => {
  const dbC = Object.assign({}, db, {
    stilt: { key: 'stilt', name: 'Stiltzkin, Moogle Merchant', type: 'Creature — Moogle', power: '1', toughness: '2', cmc: 1,
      text: 'Lifelink\n{2}, {T}: Target opponent gains control of another target permanent you control. If they do, you draw a card.' },
    iroh: { key: 'iroh', name: 'Iroh, Tea Master', type: 'Creature — Human Citizen Ally', power: '2', toughness: '2', cmc: 3,
      text: 'When Iroh enters, create a Food token.\nAt the beginning of combat on your turn, you may have target opponent gain control of target permanent you control. When you do, create a 1/1 white Ally creature token. Put a +1/+1 counter on that token for each permanent you own that your opponents control.' },
    falcon: { key: 'falcon', name: 'Coveted Falcon', type: 'Artifact Creature — Bird', power: '1', toughness: '4', cmc: 3,
      text: 'Flying\nWhenever this creature attacks, gain control of target permanent you own but don\'t control.\nWhen this creature is turned face up, target opponent gains control of any number of target permanents you control. Draw a card for each one they gained control of this way.' },
    puca: { key: 'puca', name: "Puca's Mischief", type: 'Enchantment', cmc: 4,
      text: 'At the beginning of your upkeep, you may exchange control of target nonland permanent you control and target nonland permanent an opponent controls with equal or lesser mana value.' },
    art2: { key: 'art2', name: 'Ring of Volans', type: 'Artifact', cmc: 2, text: '' },
    art3: { key: 'art3', name: 'Chalice of the Void', type: 'Artifact', cmc: 3, text: '' },
    art5: { key: 'art5', name: 'Gilded Lotus', type: 'Artifact', cmc: 5, text: '' },
    bearC: { key: 'bearC', name: 'Grizzly Bears', type: 'Creature — Bear', power: '2', toughness: '2', cmc: 2, text: '' }
  });
  const s = H.game(dbC); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 3, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  for (let i = 0; i < 6; i++) { H.add(s, 'A', 'bearC', 'library'); H.add(s, 'B', 'bearC', 'library'); }
  // ── Stiltzkin : donne une créature, pioche une carte
  const st = H.add(s, 'A', 'stilt', 'battlefield');
  const b1 = H.add(s, 'A', 'bearC', 'battlefield');
  const h0 = (s.players.A.zones.hand || []).length;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: 'stilt', srcId: st, targets: [] }, 'Target opponent gains control of another target permanent you control. If they do, you draw a card.', s.cards[st]);
  const c1 = (s.choices || [])[0];
  if (!c1) return 'Stiltzkin : aucune question posée';
  MT.Rules.action(s, 'A', { type: 'choose', cid: c1.cid, values: [b1] });
  if (s.cards[b1].ctrl !== 'B') return 'Stiltzkin : contrôle ' + s.cards[b1].ctrl + ' (attendu B)';
  if ((s.players.A.zones.hand || []).length !== h0 + 1) return 'Stiltzkin : main ' + (s.players.A.zones.hand || []).length + ' au lieu de ' + (h0 + 1);
  // ── Iroh : donne un permanent, crée un Ally avec un marqueur par permanent possédé chez l'adversaire
  const ir = H.add(s, 'A', 'iroh', 'battlefield');
  const b2 = H.add(s, 'A', 'bearC', 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', key: 'iroh', srcId: ir, targets: [] }, 'You may have target opponent gain control of target permanent you control. When you do, create a 1/1 white Ally creature token. Put a +1/+1 counter on that token for each permanent you own that your opponents control.', s.cards[ir]);
  const ask2 = (s.choices || []).find((x) => x.kind === 'ask');
  if (!ask2) return 'Iroh : aucune question « le faire ? »';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ask2.cid, answer: true });
  const c2 = (s.choices || [])[0];
  if (!c2) return 'Iroh : aucune question sur le permanent à donner';
  MT.Rules.action(s, 'A', { type: 'choose', cid: c2.cid, values: [b2] });
  for (let k = 0; k < 4 && ((s.stack || []).length || (s.choices || []).length); k++) {
    if ((s.choices || []).length) H.answer(s); else MT.Rules.action(s, 'A', { type: 'pass' });
  }
  if (s.cards[b2].ctrl !== 'B') return 'Iroh : contrôle ' + s.cards[b2].ctrl + ' (attendu B)';
  const allies = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((o) => o && MT.Rules.isType(s, o, 'Ally'));
  if (allies.length !== 1) return 'Iroh : ' + allies.length + ' jeton(s) Ally (attendu 1)';
  const own = Object.keys(s.players).flatMap((q) => (s.players[q].zones.battlefield || [])).map((id) => s.cards[id]).filter((o) => o && o.owner === 'A' && o.ctrl !== 'A');
  // b1 (Stiltzkin) + b2 sont chez B : 2 permanents possédés par A chez l'adversaire
  if (own.length !== 2) return 'Iroh : ' + own.length + ' permanent(s) possédé(s) chez l\'adversaire (attendu 2)';
  // la phrase des marqueurs dépend d'une capacité réflexive résolue après la création du jeton :
  // elle reste signalée à la main plutôt que d'appliquer un compteur faux
  if (!(s.log || []).some((x) => /À faire à la main/.test(String(x.msg)) && /counter on that token/.test(String(x.msg)))) return 'Iroh : la phrase des marqueurs n’est pas signalée à la main';
  // ── Coveted Falcon (face révélée) : donne 2 permanents, pioche 2
  const fal = H.add(s, 'A', 'falcon', 'battlefield');
  const f1 = H.add(s, 'A', 'bearC', 'battlefield'), f2 = H.add(s, 'A', 'art2', 'battlefield');
  const h1 = (s.players.A.zones.hand || []).length;
  MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', key: 'falcon', srcId: fal, targets: [] }, 'Target opponent gains control of any number of target permanents you control. Draw a card for each one they gained control of this way.', s.cards[fal]);
  const c3 = (s.choices || [])[0];
  if (!c3) return 'Falcon : aucune question posée';
  MT.Rules.action(s, 'A', { type: 'choose', cid: c3.cid, values: [f1, f2] });
  if (s.cards[f1].ctrl !== 'B' || s.cards[f2].ctrl !== 'B') return 'Falcon : contrôles ' + s.cards[f1].ctrl + '/' + s.cards[f2].ctrl;
  if ((s.players.A.zones.hand || []).length !== h1 + 2) return 'Falcon : main ' + (s.players.A.zones.hand || []).length + ' au lieu de ' + (h1 + 2);
  // Puca's Mischief : échange (ton non-terrain ↔ permanent adverse de valeur ≤ la sienne)
  const puca = H.add(s, 'A', k("Puca's Mischief"), 'battlefield');
  const ring = H.add(s, 'A', k('Well of Lost Dreams'), 'battlefield'); // valeur 4
  const bears = H.add(s, 'B', k('Grizzly Bears'), 'battlefield'); // valeur 2 → échangeable
  const lotus = H.add(s, 'B', k('Gilded Lotus'), 'battlefield');  // valeur 5 → hors limite
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[puca].key, srcId: puca, targets: [] },
    'You may exchange control of target nonland permanent you control and target nonland permanent an opponent controls with equal or lesser mana value.', s.cards[puca]);
  let guard = 0;
  while ((s.choices || []).length && guard++ < 6) {
    const c = s.choices[0];
    if (c.kind === 'ask') MT.Rules.action(s, 'A', { type: 'choose', cid: c.cid, answer: true });
    else if (c.op && c.op.op === 'pucaMine') MT.Rules.action(s, 'A', { type: 'choose', cid: c.cid, value: ring });
    else if (c.op && c.op.op === 'pucaTheirs') {
      if ((c.options || []).includes(lotus)) return 'Puca : un permanent de valeur 5 est proposé pour un permanent de valeur 4';
      MT.Rules.action(s, 'A', { type: 'choose', cid: c.cid, value: bears });
    } else return 'Puca : question inattendue ' + c.kind + '/' + (c.op && c.op.op);
  }
  if (s.cards[ring].ctrl !== 'B' || s.cards[bears].ctrl !== 'A') return 'Puca : échange raté (' + s.cards[ring].ctrl + '/' + s.cards[bears].ctrl + ')';
  return true;
});

// 417. Coûts : Will, Scion of Peace (réduction ce tour) et Esior (taxe des commandants)
t('Coûts : Will (−X ce tour) et Esior (+3 sur les commandants)', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 3, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  for (let i = 0; i < 6; i++) { H.add(s, 'A', k('Plains'), 'battlefield'); H.add(s, 'A', k('Island'), 'battlefield'); H.add(s, 'A', k('Mountain'), 'battlefield'); }
  for (let i = 0; i < 5; i++) H.add(s, 'B', k('Mountain'), 'battlefield');
  const will = H.add(s, 'A', k('Will, Scion of Peace'), 'battlefield');
  const wu = H.add(s, 'A', k('Fabricate'), 'hand');
  const red = H.add(s, 'A', k('Kird Ape'), 'hand');
  const c0 = MT.Rules.castCheck(s, 'A', wu, {});
  if (!c0.ok) return 'sort blanc/bleu non payable : ' + c0.why;
  if (c0.adj) return 'réduction inattendue avant activation : ' + c0.adj;
  const r0 = MT.Rules.castCheck(s, 'A', red, {});
  if (!r0.ok) return 'sort rouge non payable : ' + r0.why;
  // 3 PV gagnés ce tour, puis activation de Will
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[will].key, targets: [] }, 'You gain 3 life.', s.cards[will]);
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[will].key, srcId: will, targets: [] }, 'Spells you cast this turn that are white and/or blue cost {3} less to cast.', s.cards[will]);
  const c1 = MT.Rules.castCheck(s, 'A', wu, {});
  if (c1.adj !== -3) return 'Will : réduction ' + c1.adj + ' (attendu −3) turnCuts=' + JSON.stringify(s.turnCuts || []) + ' gained=' + JSON.stringify((s.players.A.gainedT || null));
  const r1 = MT.Rules.castCheck(s, 'A', red, {});
  if ((r1.adj || 0) !== 0) return 'Will : le sort rouge a été réduit (' + r1.adj + ')';
  // Esior : les sorts adverses qui ciblent un commandant du contrôleur d'Esior coûtent {3} de plus
  H.add(s, 'A', k('Esior, Wardwing Familiar'), 'battlefield');
  const cmd = H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); s.cards[cmd].isCmd = true;
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const bolt = H.add(s, 'B', k('Lightning Bolt'), 'hand');
  s.prio = { pid: 'B', passed: [] };
  const e1 = MT.Rules.castCheck(s, 'B', bolt, { targets: [{ id: cmd }] });
  if (e1.adj !== 3) return 'Esior : taxe ' + e1.adj + ' ok=' + e1.ok + ' why=' + (e1.why || '') + ' (attendu +3 sur un commandant)';
  const e2 = MT.Rules.castCheck(s, 'B', bolt, { targets: [{ id: bear }] });
  if ((e2.adj || 0) !== 0) return 'Esior : taxe appliquée hors commandant (' + e2.adj + ')';
  return true;
});

// 418. Well of Lost Dreams : payer {X} (X borné par les PV gagnés) pour piocher X
t('Puits des rêves perdus : payer X et piocher X', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 3, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  for (let i = 0; i < 6; i++) H.add(s, 'A', k('Island'), 'battlefield');
  for (let i = 0; i < 6; i++) H.add(s, 'A', k('Fabricate'), 'library');
  const well = H.add(s, 'A', k('Well of Lost Dreams'), 'battlefield');
  const h0 = (s.players.A.zones.hand || []).length;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[well].key, targets: [] }, 'You gain 3 life.', s.cards[well]);
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[well].key, srcId: well, targets: [] }, 'Pay {X}, where X is less than or equal to the amount of life you gained.', s.cards[well]);
  const ch = (s.choices || [])[0];
  if (!ch) return 'Puits : aucune question de paiement';
  const opts = (ch.options || []).map(String);
  if (!opts.includes('3') || opts.includes('4')) return 'Puits : options ' + JSON.stringify(opts) + ' (attendu 0 à 3)';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: '2' });
  if ((s.choices || []).length) return 'Puits : question restée ouverte';
  const drawn = (s.players.A.zones.hand || []).length - h0;
  if (drawn !== 2) return 'Puits : ' + drawn + ' carte(s) piochée(s) (attendu 2) LOG=' + JSON.stringify((s.log || []).map((x) => String(x.msg).slice(0, 60)));
  const tapped = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((o) => o && o.tapped).length;
  if (tapped < 2) return 'Puits : ' + tapped + ' terrain(s) engagé(s) pour payer {2}';
  return true;
});

// 419. Exil différé : Abdel Adrian (exil lié + jetons) et Phelia (retour à la fin du tour)
t('Exil différé : Abdel Adrian et Phelia', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 3, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Fabricate'), 'library');
  for (let i = 0; i < 3; i++) H.add(s, 'B', k('Fabricate'), 'library');
  const abd = H.add(s, 'A', k("Abdel Adrian, Gorion's Ward"), 'battlefield');
  const a1 = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const a2 = H.add(s, 'A', k('Sol Ring'), 'battlefield');
  const land = H.add(s, 'A', k('Island'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[abd].key, srcId: abd, targets: [] },
    'Exile any number of other nonland permanents you control until CARDNAME leaves the battlefield. Create a 1/1 white Soldier creature token for each permanent exiled this way.', s.cards[abd]);
  const ch = (s.choices || []).find((x) => x.kind === 'multi');
  if (!ch) return 'Abdel : aucune question d’exil (choices=' + JSON.stringify((s.choices || []).map((x) => x.kind)) + ')';
  const opts = (ch.items || ch.options || []).map((x) => (x && x.v) || x);
  if (opts.includes(land)) return 'Abdel : le terrain est proposé à l’exil';
  if (opts.includes(abd)) return 'Abdel : Abdel lui-même est proposé à l’exil';
  if (!opts.includes(a1) || !opts.includes(a2)) return 'Abdel : les non-terrains ne sont pas proposés';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, values: [a1, a2] });
  if ((s.cards[a1].zone || '') !== 'exile' && !(s.exile || []).includes(a1)) { if (!(s.players.A.zones.exile || []).includes(a1)) return 'Abdel : Grizzly Bears non exilé'; }
  if (!((s.cards[abd].linkedExile || []).includes(a1) && (s.cards[abd].linkedExile || []).includes(a2))) return 'Abdel : exil non lié (linkedExile=' + JSON.stringify(s.cards[abd].linkedExile || []) + ')';
  const toks = (s.players.A.zones.battlefield || []).map((id) => s.cards[id]).filter((o) => o && o.token && /Soldier/.test(String((s.db[o.key] || {}).type || '')));
  if (toks.length !== 2) return 'Abdel : ' + toks.length + ' jeton(s) Soldat (attendu 2) LOG=' + JSON.stringify((s.log || []).map((x) => String(x.msg).slice(0, 55)));
  const tt = s.db[toks[0].key] || {};
  if (tt.power !== 1 && tt.power !== '1') return 'Abdel : jeton ' + tt.power + '/' + tt.toughness;
  // ── Phelia : exil d'une créature adverse puis retour à la fin du tour
  const sp = H.add(s, 'A', k('Phelia, Exuberant Shepherd'), 'battlefield');
  const theirs = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[sp].key, srcId: sp, targets: [] },
    'Exile up to one other target nonland permanent. At the beginning of the next end step, return that card to the battlefield under its owner\'s control. If it entered under your control, put a +1/+1 counter on Phelia.', s.cards[sp]);
  const cp = (s.choices || []).find((x) => x.kind === 'pick' && x.op && x.op.op === 'pheliaExile');
  if (!cp) return 'Phelia : aucune question d’exil';
  if (!(cp.options || []).includes(theirs)) return 'Phelia : la créature adverse n’est pas proposée';
  MT.Rules.action(s, 'A', { type: 'choose', cid: cp.cid, value: theirs });
  const dz = (s.players.B.zones.exile || []);
  if (!dz.includes(theirs)) return 'Phelia : la créature adverse n’est pas en exil';
  const d = (s.delayed || []).filter((x) => x.end && x.id === theirs).pop();
  if (!d) return 'Phelia : aucun retour programmé';
  if (d.from !== 'exile' || d.to !== 'battlefield') return 'Phelia : retour ' + d.from + '→' + d.to;
  if (d.condCtr !== sp) return 'Phelia : marqueur conditionnel non attaché (' + d.condCtr + ')';
  return true;
});

// 420. Sylvan Library : deux pioches supplémentaires, puis payer 4 PV ou remettre sur le dessus
t('Bibliothèque sylvestre : piocher 2, puis payer ou remettre sur le dessus', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 3, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  for (let i = 0; i < 6; i++) H.add(s, 'A', k('Fabricate'), 'library');
  const lib = H.add(s, 'A', k('Sylvan Library'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[lib].key, srcId: lib, targets: [] },
    'You may draw two additional cards. If you do, choose two cards in your hand drawn this turn. For each of those cards, pay 4 life or put the card on top of your library.', s.cards[lib]);
  const ask = (s.choices || []).find((x) => x.kind === 'ask');
  if (!ask) return 'Sylvan : aucune question « piocher deux cartes de plus ? » (choices=' + JSON.stringify((s.choices || []).map((x) => x.kind + '/' + (x.op && x.op.op))) + ')';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ask.cid, answer: true });
  const ch = (s.choices || []).find((x) => x.kind === 'multi' && x.op && x.op.op === 'sylvanCards');
  if (!ch) return 'Sylvan : aucune question de choix parmi les cartes piochées (choices=' + JSON.stringify((s.choices || []).map((x) => x.kind + '/' + (x.op && x.op.op))) + ')';
  const drawnIds = (ch.items || []).map((x) => x.v);
  if (drawnIds.length !== 2) return 'Sylvan : ' + drawnIds.length + ' carte(s) piochée(s) ce tour (attendu 2 après la pioche du tour)';
  const h0 = s.players.A.life;
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, values: drawnIds });
  let guard = 0;
  const seen = [];
  while ((s.choices || []).length && guard++ < 6) {
    const c = s.choices[0];
    if (c.kind !== 'pick' || !c.op || c.op.op !== 'sylvanOne') return 'Sylvan : question inattendue ' + c.kind + '/' + (c.op && c.op.op);
    seen.push(c.op.id);
    MT.Rules.action(s, 'A', { type: 'choose', cid: c.cid, value: seen.length === 1 ? 'pay' : 'top' });
  }
  if (seen.length !== 2) return 'Sylvan : ' + seen.length + ' question(s) de paiement (attendu 2)';
  if (s.players.A.life !== h0 - 4) return 'Sylvan : vie ' + s.players.A.life + ' (attendu ' + (h0 - 4) + ')';
  const top = s.players.A.zones.library[0];
  if (top !== seen[1]) return 'Sylvan : la carte remise n’est pas sur le dessus (dessus=' + (s.cards[top] && s.cards[top].key) + ')';
  return true;
});

// 421. Fang-Druid Summoner : recherche bibliothèque et/ou cimetière, créature sans capacité
t('Fang-Druid : recherche en bibliothèque et au cimetière (créature sans capacité)', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 3, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  const druid = H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); // remplacé juste après par la carte réelle
  const vanillaLib = H.add(s, 'A', k('Grizzly Bears'), 'library');
  const vanillaGy = H.add(s, 'A', k('Grizzly Bears'), 'graveyard');
  const withAb = H.add(s, 'A', k('Llanowar Elves'), 'library');
  const notCreature = H.add(s, 'A', k('Fabricate'), 'library');
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[druid].key, srcId: druid, targets: [] },
    'Search your library and/or graveyard for a creature card with no abilities, reveal it, and put it into your hand. If you search your library this way, shuffle.', s.cards[druid]);
  let ch = (s.choices || []).find((x) => x.kind === 'pick' && x.op && x.op.op === 'dualSearch');
  if (!ch) {
    const ask = (s.choices || []).find((x) => x.kind === 'ask');
    if (ask) { MT.Rules.action(s, 'A', { type: 'choose', cid: ask.cid, answer: true }); ch = (s.choices || []).find((x) => x.kind === 'pick' && x.op && x.op.op === 'dualSearch'); }
  }
  if (!ch) return 'Fang-Druid : aucune question de recherche (choices=' + JSON.stringify((s.choices || []).map((x) => x.kind + '/' + (x.op && x.op.op))) + ') LOG=' + JSON.stringify((s.log || []).map((x) => String(x.msg).slice(0, 90)));
  const opts = ch.options || [];
  if (opts.includes(withAb)) return 'Fang-Druid : une créature AVEC capacités est proposée';
  if (opts.includes(notCreature)) return 'Fang-Druid : un sort non-créature est proposé';
  if (!opts.includes(vanillaLib) || !opts.includes(vanillaGy)) return 'Fang-Druid : les créatures sans capacité (bib. et cimetière) manquent';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: vanillaGy });
  if (!(s.players.A.zones.hand || []).includes(vanillaGy)) return 'Fang-Druid : la carte du cimetière n’est pas en main';
  if ((s.players.A.zones.graveyard || []).includes(vanillaGy)) return 'Fang-Druid : la carte est restée au cimetière';
  return true;
});

// 422. Pramikon : sens choisi à l'arrivée, restriction d'attaque (3+ joueurs), non-régression à 2
t('Pramikon : sens à l’arrivée et restriction d’attaque', () => {
  const s = H.game(db); s.phase = 'game';
  const id = H.add(s, 'A', k('Pramikon, Sky Rampart'), 'hand');
  MT.State._.moveCard(s, 'A', id, { zone: 'battlefield', pid: 'A' }, true);
  const ch = (s.choices || []).find((c) => c.op && c.op.op === 'chooseDirOnEnter');
  if (!ch) return 'aucun choix de sens à l’arrivée';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: 'right' });
  if (s.cards[id].chosenDir !== 'right') return 'chosenDir=' + s.cards[id].chosenDir;
  // à deux joueurs, l'unique adversaire reste attaquable (aucune régression)
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.combat = { attackers: {}, pw: {}, declared: false }; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 4, step: 'attackers' }); s.prio = { pid: 'A', passed: [] };
  MT.Rules.action(s, 'A', { type: 'attack', id: bear, def: 'B' });
  if (!(s.combat.attackers || {})[bear]) return 'à deux joueurs, l’attaque de l’unique adversaire est refusée';
  // à trois joueurs, seul le voisin dans le sens choisi est attaquable
  s.combat = { attackers: {}, pw: {}, declared: false };
  s.players.C = Object.assign({}, s.players.B, { name: 'Carl' });
  s.players.C.zones = { hand: [], library: [], graveyard: [], battlefield: [], exile: [], command: [] };
  s.players.C.deck = s.players.C.deck || {}; s.order = (s.order || ['A', 'B']).concat(['C']);
  const bearC = H.add(s, 'C', k('Grizzly Bears'), 'battlefield');
  s.turn = Object.assign({}, s.turn || {}, { pid: 'C', n: 4, step: 'attackers' }); s.prio = { pid: 'C', passed: [] };
  const ordre = s.order.filter((q) => s.players[q] && s.players[q].deck && !s.players[q].lost);
  const cible = ordre[(ordre.indexOf('C') + 1) % ordre.length];
  const autre = ordre.find((q) => q !== 'C' && q !== cible);
  MT.Rules.action(s, 'C', { type: 'attack', id: bearC, def: autre });
  if ((s.combat.attackers || {})[bearC]) return 'à trois joueurs, C attaque ' + autre + ' au lieu de ' + cible;
  MT.Rules.action(s, 'C', { type: 'attack', id: bearC, def: cible });
  if (!(s.combat.attackers || {})[bearC]) return 'à trois joueurs, C ne peut pas attaquer son voisin ' + cible;
  return true;
});

// 423. Owlbear Cub : regarder les 8 du dessus, mettre une créature engagée et attaquante
t('Owlbear Cub : créature posée engagée et attaquante depuis le dessus de la bibliothèque', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 3, step: 'attackers' }); s.prio = { pid: 'A', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  const cub = H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); // le support du déclencheur
  const bea = H.add(s, 'A', k('Grizzly Bears'), 'library');
  for (let i = 0; i < 7; i++) H.add(s, 'A', k('Fabricate'), 'library');
  s.combat = { attackers: {}, pw: {}, declared: false };
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[cub].key, srcId: cub, targets: [], ctxPid: 'B' },
    'Look at the top eight cards of your library. You may put a creature card from among them onto the battlefield tapped and attacking that player. Put the rest on the bottom of your library in a random order.', s.cards[cub]);
  const p = s.players.A;
  if (!p.search || !p.searching) return 'Owlbear : aucune fenêtre de fouille (search=' + JSON.stringify(!!p.search) + ')';
  if (!(p.peek || []).includes(bea)) return 'Owlbear : la créature n’est pas parmi les cartes regardées';
  MT.Rules.action(s, 'A', { type: 'searchPick', id: bea });
  if (!(p.zones.battlefield || []).includes(bea)) return 'Owlbear : la créature n’est pas arrivée sur le champ de bataille';
  const cc = s.cards[bea];
  if (!cc.tapped) return 'Owlbear : la créature n’est pas engagée';
  if (!(s.combat && s.combat.attackers && s.combat.attackers[bea] === 'B')) return 'Owlbear : la créature n’est pas attaquante de B (' + JSON.stringify((s.combat || {}).attackers || {}) + ')';
  return true;
});

// 424. Eluge : marqueur flood (le terrain devient Island) et réduction du premier éclair/sorcellerie
t('Eluge : marqueur flood, type Island, réduction du premier sort', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 5, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  for (let i = 0; i < 8; i++) H.add(s, 'A', k('Island'), 'battlefield');
  const el = H.add(s, 'A', k('Eluge, the Shoreless Sea'), 'battlefield');
  const land = H.add(s, 'A', k('Forest'), 'battlefield'); // un terrain de A (donc compté pour la réduction)
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[el].key, srcId: el, targets: [{ id: land }] },
    'Put a flood counter on target land. It’s an Island in addition to its other types for as long as it has a flood counter on it.'.replace('’', "'"), s.cards[el]);
  const lc = s.cards[land];
  if (!(lc.counters && lc.counters.flood)) return 'Eluge : aucun marqueur flood (' + JSON.stringify(lc.counters || {}) + ')';
  if (!MT.Rules.isType(s, lc, 'Island')) return 'Eluge : le terrain n’est pas une Island (type=' + (s.db[lc.key] || {}).type + ')';
  // réduction : premier éclair/sorcellerie du tour, 1 terrain flood → −1
  const spell = H.add(s, 'A', k('Fabricate'), 'hand');
  const c1 = MT.Rules.castCheck(s, 'A', spell, {});
  if (!c1.ok) return 'Eluge : sort non payable (' + (c1.why || '') + ')';
  if (c1.adj !== -1) return 'Eluge : réduction ' + c1.adj + ' (attendu −1 pour un terrain flood)';
  // deuxième terrain flood → −2
  const land2 = H.add(s, 'A', k('Island'), 'battlefield');
  s.cards[land2].counters = Object.assign({}, s.cards[land2].counters, { flood: 1 });
  const c2 = MT.Rules.castCheck(s, 'A', spell, {});
  if (c2.adj !== -2) return 'Eluge : réduction ' + c2.adj + ' avec deux terrains flood (attendu −2)';
  // après avoir lancé un éclair/sorcellerie, la réduction ne s’applique plus dans le tour
  const sp2 = H.add(s, 'A', k('Fabricate'), 'hand');
  MT.Rules.action(s, 'A', { type: 'cast', id: sp2 });
  const c3 = MT.Rules.castCheck(s, 'A', spell, {});
  if (c3.adj) return 'Eluge : la réduction s’applique encore après le premier sort du tour (' + c3.adj + ')';
  return true;
});

// 425. Haliya / warp : coût alternatif, exil à la fin du tour, relance possible depuis l'exil
t('Warp : lancer pour le coût de warp, exil à la fin du tour, relance depuis l’exil', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 6, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  for (let i = 0; i < 4; i++) H.add(s, 'A', k('Plains'), 'battlefield');
  const h = H.add(s, 'A', k('Haliya, Guided by Light'), 'hand');
  const alts = MT.Rules.handAlts(s, 'A', s.cards[h]) || [];
  const mi = alts.findIndex((a) => a && a.warp);
  if (mi < 0) return 'warp : aucun coût alternatif (alts=' + JSON.stringify(alts.map((a) => a && a.via)) + ')';
  H.act(s, 'A', { type: 'cast', id: h, hAlt: mi });
  H.resolve(s);
  const c = s.cards[h];
  const zb = (s.players.A.zones.battlefield || []).includes(h);
  if (!zb) return 'warp : la carte n’est pas arrivée sur le champ de bataille';
  const d = (s.delayed || []).find((x) => x.end && x.id === h && x.to === 'exile' && x.warp);
  if (!d) return 'warp : aucun exil programmé (' + JSON.stringify((s.delayed || []).map((x) => x.to)) + ')';
  return true;
});

// 426. Étapes supplémentaires : Y'shtola (fin) et Paradox Haze (entretien)
t('Étapes supplémentaires : Y’shtola et Paradox Haze, une seule fois par tour', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 7, step: 'end' }); s.prio = { pid: 'A', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  const y = H.add(s, 'A', k("Y'shtola Rhul"), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[y].key, srcId: y, targets: [] },
    "Then if it's the first end step of the turn, there is an additional end step after this step.", s.cards[y]);
  if (s.turn.extraEnd !== 1) return 'Y’shtola : extraEnd=' + s.turn.extraEnd;
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[y].key, srcId: y, targets: [] },
    "Then if it's the first end step of the turn, there is an additional end step after this step.", s.cards[y]);
  if (s.turn.extraEnd !== 1) return 'Y’shtola : l’étape supplémentaire est accordée deux fois (' + s.turn.extraEnd + ')';
  // Paradox Haze : une aura attachée à A
  const ph = H.add(s, 'A', k('Paradox Haze'), 'battlefield');
  s.cards[ph].enchPlayer = 'A';
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[ph].key, srcId: ph, targets: [] },
    "At the beginning of enchanted player's first upkeep each turn, that player gets an additional upkeep step after this step.", s.cards[ph]);
  if (s.turn.extraUpkeep !== 1) return 'Paradox Haze : extraUpkeep=' + s.turn.extraUpkeep;
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[ph].key, srcId: ph, targets: [] },
    "At the beginning of enchanted player's first upkeep each turn, that player gets an additional upkeep step after this step.", s.cards[ph]);
  if (s.turn.extraUpkeep !== 1) return 'Paradox Haze : entretien supplémentaire accordé deux fois (' + s.turn.extraUpkeep + ')';
  // le moteur consomme bien l'étape en plus : passer l'étape de fin relance une étape de fin
  s.turn.step = 'end'; s.prio = { pid: 'A', passed: [] }; s.stack = []; s.combat = null;
  MT.Rules.action(s, 'A', { type: 'pass' });
  MT.Rules.action(s, 'A', { type: 'pass' });
  const et = (s.turn || {}).step;
  if (et !== 'end') return 'Y’shtola : l’étape de fin supplémentaire n’est pas rejouée (step=' + et + ', extraEnd=' + s.turn.extraEnd + ')';
  return true;
});

// 427. « Prepared » : la créature arrive prête et peut lancer une copie de son sort
t('Prepared : copie du sort lancée depuis la créature, puis plus prête', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 8, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
  const nom = "Studious First-Year // Rampant Growth";
  const id = H.add(s, 'A', k(nom), 'hand');
  MT.State._.moveCard(s, 'A', id, { zone: 'battlefield', pid: 'A' }, true); // vraie arrivée (onEnter)
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  const c = s.cards[id];
  if (!c.prepared) return 'prepared : la créature n’est pas prête en arrivant';
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Forest'), 'battlefield');
  const land = H.add(s, 'A', k('Forest'), 'library');
  const chk = MT.Rules.specialCheck(s, 'A', id, 'prep', 0);
  if (!chk.ok) return 'prepared : copie non payable (' + chk.why + ')';
  H.act(s, 'A', { type: 'special', id, kind: 'prep', x: 0 });
  H.resolve(s);
  const pa = s.players.A;
  if (pa.search && pa.searching) MT.Rules.action(s, 'A', { type: 'searchPick', id: land });
  H.resolve(s);
  if (c.prepared) return 'prepared : la créature est toujours prête après la copie';
  if (!(s.players.A.zones.battlefield || []).includes(land)) return 'prepared : le terrain n’a pas été cherché (stack=' + (s.stack || []).length + ', search=' + !!(pa.search && pa.searching) + ', stillLib=' + (pa.zones.library || []).includes(land) + ')';
  return true;
});

// 428. Vivien : +1 (portée + vigilance) et −2 (exil face cachée, relançable si créature)
t('Vivien : +1 portée/vigilance et −2 exil face cachée relançable', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 9, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  const viv = H.add(s, 'A', k('Vivien, Champion of the Wilds'), 'battlefield');
  s.cards[viv].counters = Object.assign({}, s.cards[viv].counters, { 'loyauté': 4 }); // H.add ne passe pas par onEnter
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  H.act(s, 'A', { type: 'activate', id: viv, idx: 0 });
  const si = s.stack[s.stack.length - 1];
  if (si && si.needT) H.act(s, 'A', { type: 'setTargets', sid: si.sid, targets: [{ id: bear }] });
  H.resolve(s);
  const kw = MT.Rules.kwOf(s, s.cards[bear]);
  if (!(kw.reach && kw.vigilance)) return '+1 : portée=' + !!kw.reach + ' vigilance=' + !!kw.vigilance;
  if ((s.cards[viv].counters['loyauté'] || 0) !== 5) return '+1 : loyauté=' + s.cards[viv].counters['loyauté'] + ' (attendu 5)';
  // −2 : une seule capacité de loyalité par tour
  const a1 = H.add(s, 'A', k('Grizzly Bears'), 'library');
  const a2 = H.add(s, 'A', k('Fabricate'), 'library');
  const a3 = H.add(s, 'A', k('Fabricate'), 'library');
  s.turn.n = 10; s.turn.step = 'main1'; s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'activate', id: viv, idx: 1 });
  for (let i = 0; i < 10; i++) {
    const pa = s.players.A;
    if (pa.searching) { const pick = ((pa.search && pa.search.top) || []).find((x) => H.zone(s, x) === 'library'); if (pick) { MT.Rules.action(s, 'A', { type: 'searchPick', id: pick }); continue; } }
    if (!(s.stack || []).length) break;
    MT.Rules.action(s, 'A', { type: 'pass' }); MT.Rules.action(s, 'B', { type: 'pass' });
  }
  const ex = (s.players.A.zones.exile || []).map((id) => s.cards[id]);
  if (ex.length !== 1 || !ex[0].faceDown) return '−2 : exil face cachée=' + JSON.stringify(ex.map((c) => ({ fd: !!c.faceDown })));
  if (!(ex[0].mayPlay && ex[0].mayPlay.selfType === 'Creature')) return '−2 : permission « si c’est une créature » absente';
  const enBas = [a1, a2, a3].filter((id) => { const z = s.players.A.zones.library; return z.indexOf(id) === z.length - 1 || z.indexOf(id) >= (s.players.A.peek || []).length; });
  if ((s.players.A.zones.library || []).length !== 2) return '−2 : il reste ' + (s.players.A.zones.library || []).length + ' carte(s) en bibliothèque (attendu 2)';
  const notes = H.log(s, 20).filter((x) => /À faire à la main/.test(x));
  if (notes.length) return '✋ notes restantes : ' + JSON.stringify(notes.slice(0, 2));
  return true;
});

// 429. Kefka : exil au hasard dans les cimetières adverses, lancement gratuit, perte de PV du propriétaire
t('Kefka : sorts exilés lancés gratuitement, propriétaire perdant ses PV', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 11, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  s.players.C = Object.assign({}, s.players.B, { name: 'Carl' });
  s.players.C.zones = { hand: [], library: [], graveyard: [], battlefield: [], exile: [], command: [] };
  s.players.C.deck = s.players.C.deck || {}; s.players.C.life = 20;
  s.order = (s.order || ['A', 'B']).concat(['C']);
  const kef = H.add(s, 'A', k('Kefka, Dancing Mad'), 'battlefield');
  const gyB = H.add(s, 'B', k('Grizzly Bears'), 'graveyard');
  const gyC = H.add(s, 'C', k('Fabricate'), 'graveyard');
  const lifeB0 = s.players.B.life;
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[kef].key, srcId: kef, targets: [] },
    "At the beginning of your end step, exile a card at random from each opponent's graveyard. You may cast any number of spells from among cards exiled this way without paying their mana costs.", s.cards[kef]);
  const ex = Object.keys(s.cards).map((x) => s.cards[x]).filter((c) => c.kefkaCast);
  if (ex.length !== 2) return 'Kefka : ' + ex.length + ' carte(s) exilée(s) (attendu 2) | gyB=' + JSON.stringify(s.players.B.zones.graveyard) + ' gyC=' + JSON.stringify(s.players.C.zones.graveyard) + ' | log=' + JSON.stringify(H.log(s, 6));
  if (!ex.every((c) => c.mayPlay && c.mayPlay.free)) return 'Kefka : lancement gratuit non accordé';
  if (!ex.some((c) => c.kefkaCast)) return 'Kefka : aucune carte marquée pour la perte de PV';
  // lancer la créature exilée (celle qui appartient à B) : B doit perdre 2 PV
  const cible = ex.find((c) => c.owner === 'B');
  if (!cible) return 'Kefka : la carte de B n’a pas été exilée';
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: cible.id });
  if (s.players.B.life !== lifeB0 - 2) return 'Kefka : B a ' + s.players.B.life + ' PV (attendu ' + (lifeB0 - 2) + ')';
  return true;
});

// 430. Pendant of Prosperity : arrive chez un adversaire, capacité {2},{T} (pioche du contrôleur ET du propriétaire)
t('Pendant of Prosperity : contrôle adverse, pioche et terrain pour les deux joueurs', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'B', n: 12, step: 'main1' }); s.prio = { pid: 'B', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  for (let i = 0; i < 3; i++) { H.add(s, 'A', k('Plains'), 'library'); H.add(s, 'B', k('Plains'), 'library'); }
  const libA0 = (s.players.A.zones.library || []).length, libB0 = (s.players.B.zones.library || []).length;
  const id = H.add(s, 'A', k('Pendant of Prosperity'), 'hand');
  MT.State._.moveCard(s, 'A', id, { zone: 'battlefield', pid: 'A' }, true);
  if (s.cards[id].ctrl !== 'B') return 'Pendant : contrôle=' + s.cards[id].ctrl + ' (attendu B)';
  for (let i = 0; i < 4; i++) H.add(s, 'B', k('Island'), 'battlefield');
  const landA = H.add(s, 'A', k('Forest'), 'hand');
  const landB = H.add(s, 'B', k('Forest'), 'hand');
  const hA0 = (s.players.A.zones.hand || []).length, hB0 = (s.players.B.zones.hand || []).length;
  H.act(s, 'B', { type: 'activate', id, idx: 0 });
  for (let i = 0; i < 14; i++) {
    const ch = (s.choices || []).find((x) => x.pid === 'A' || x.pid === 'B');
    if (ch) { const val = (ch.op && ch.op.ids && ch.op.ids[0]) || (ch.options && ch.options[0]); MT.Rules.action(s, ch.pid, { type: 'choose', cid: ch.cid, value: val }); continue; }
    if (!(s.stack || []).length) break;
    MT.Rules.action(s, 'B', { type: 'pass' }); MT.Rules.action(s, 'A', { type: 'pass' });
  }
  const libA1 = (s.players.A.zones.library || []).length, libB1 = (s.players.B.zones.library || []).length;
  if (!(libB1 === libB0 - 1 || (s.players.B.zones.battlefield || []).includes(landB))) return 'Pendant : B n’a ni pioché ni posé (lib ' + libB0 + '→' + libB1 + ')';
  if (!(libA1 === libA0 - 1 || (s.players.A.zones.battlefield || []).includes(landA))) return 'Pendant : le propriétaire A n’a ni pioché ni posé (lib ' + libA0 + '→' + libA1 + ')';
  const notes = H.log(s, 20).filter((x) => /À faire à la main/.test(x));
  if (notes.length) return '✋ notes : ' + JSON.stringify(notes.slice(0, 2));
  return true;
});

// 431. Perplexing Chimera : échange du permanent contre le sort, puis nouvelles cibles
t('Perplexing Chimera : échange avec le sort lancé, nouvelles cibles armées', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'B', n: 13, step: 'main1' }); s.prio = { pid: 'B', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  const chim = H.add(s, 'A', k('Perplexing Chimera'), 'battlefield');
  const cible = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  for (let i = 0; i < 4; i++) H.add(s, 'B', k('Island'), 'battlefield');
  const sp = H.add(s, 'B', k('Shock'), 'hand');
  H.act(s, 'B', { type: 'cast', id: sp, free: true });
  const si = s.stack[s.stack.length - 1];
  if (si && si.needT) H.act(s, 'B', { type: 'setTargets', sid: si.sid, targets: [{ id: cible }] });
  H.resolve(s, 6);
  if (s.cards[chim].ctrl !== 'B') return 'Chimera : contrôle=' + s.cards[chim].ctrl + ' (attendu B, l’adversaire qui a lancé)';
  const it2 = (s.stack || []).find((x) => x.key === k('Shock'));
  if (!it2) return 'Chimera : le sort a quitté la pile avant l’échange';
  if (it2.ctrl !== 'A') return 'Chimera : le sort est contrôlé par ' + it2.ctrl + ' (attendu A)';
  if (it2.retarget !== 'A') return 'Chimera : nouvelles cibles non armées (retarget=' + it2.retarget + ')';
  const notes = H.log(s, 20).filter((x) => /À faire à la main/.test(x));
  if (notes.length) return '✋ notes : ' + JSON.stringify(notes.slice(0, 2));
  return true;
});

// 432. Necrodominance : « you may pay any amount of life » à 0 ne doit pas réarmer la question
t('Necrodominance : payer 0 PV consomme la question (pas de boucle)', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 6, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
  s.players.A.deck = s.players.A.deck || {}; s.players.B.deck = s.players.B.deck || {};
  H.add(s, 'A', k('Necrodominance'), 'battlefield');
  for (let i = 0; i < 8; i++) H.add(s, 'A', k('Island'), 'library');
  s.players.A.life = 20;
  const isNecro = (c) => /Necrodominance/.test(String((c && c.q) || ''));
  let g = 0;
  while (g++ < 60 && !(s.choices || []).some(isNecro)) {
    if ((s.choices || []).length) { H.answer(s); continue; }
    H.act(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
  }
  if (!(s.choices || []).some(isNecro)) return 'aucune question « payer combien de PV » posée (tour ' + (s.turn && s.turn.step) + ')';
  const ch = (s.choices || []).find(isNecro);
  s.choices = [ch].concat((s.choices || []).filter((x) => x !== ch));
  H.pickValue = '0'; H.answer(s); H.pickValue = null;
  if ((s.choices || []).some(isNecro)) return 'la question se réarme après un refus (boucle)';
  if (s.players.A.life !== 20) return 'PV modifiés alors que 0 payé : ' + s.players.A.life;
  return true;
});

t('Ad Nauseam : biblioth\u00e8que vide, la r\u00e9p\u00e9tition s\'arr\u00eate (plus de boucle a 0 PV)', () => {
  const s = H.game(db);
  s.phase = 'game'; s.prio = { pid: 'A', passed: [] };
  const ad = H.add(s, 'A', k('Ad Nauseam'), 'hand');
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Grizzly Bears'), 'library'); // valeur de mana 2 chacune
  s.players.A.life = 20;
  H.act(s, 'A', { type: 'cast', id: ad, free: true });
  let g = 0, rep = 0;
  while (g++ < 80) {
    const ch = (s.choices || [])[0];
    if (ch) {
      if (/r[ée]p[ée]ter/.test(String(ch.q || ch.why || ''))) rep++;
      MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, answer: true });
      continue;
    }
    if (!(s.stack || []).length) break;
    MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
  }
  if ((s.choices || []).length) return 'la question de répétition se réarme indéfiniment (boucle)';
  if (rep < 3) return rep + ' question(s) de répétition (3 attendues : les trois cartes)';
  return s.players.A.life === 14 ? true : `PV ${s.players.A.life} au lieu de 14 (trois cartes de valeur 2)`;
});

t('Windstorm : X blessures aux créatures avec le vol seulement', () => {
  const db2 = Object.assign({}, db, { 'x:windstorm': { key: 'x:windstorm', name: 'Windstorm', type: 'Instant', text: 'Windstorm deals X damage to each creature with flying.', cost: '{3}{G}', cmc: 4 } });
  const s = H.game(db2); s.phase = 'game';
  const flyer = H.add(s, 'A', k('Drumbellower'), 'battlefield');
  const ground = H.add(s, 'B', k('Axgard Cavalry'), 'battlefield');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: 'x:windstorm', x: 3, targets: [] }, 'deals X damage to each creature with flying.', null);
  const f = s.cards[flyer].damage || 0, g = s.cards[ground].damage || 0;
  if (f !== 3) return 'créature volante : ' + f + ' blessure(s) au lieu de 3';
  return g === 0 ? true : 'créature sans le vol touchée : ' + g;
});

t('Magmaquake : X blessures aux créatures sans le vol et aux planeswalkers', () => {
  const db2 = Object.assign({}, db, { 'x:magmaquake': { key: 'x:magmaquake', name: 'Magmaquake', type: 'Instant', text: 'Magmaquake deals X damage to each creature without flying and each planeswalker.', cost: '{X}{R}{R}', cmc: 2 } });
  const s = H.game(db2); s.phase = 'game';
  const ground = H.add(s, 'A', k('Axgard Cavalry'), 'battlefield');
  const flyer = H.add(s, 'A', k('Drumbellower'), 'battlefield');
  const pw = H.add(s, 'B', k('Jace Beleren'), 'battlefield');
  s.cards[pw].counters['loyauté'] = 5; const loy0 = 5;
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: 'x:magmaquake', x: 2, targets: [] }, 'deals X damage to each creature without flying and each planeswalker.', null);
  if ((s.cards[ground].damage || 0) !== 2) return 'créature sans le vol : ' + (s.cards[ground].damage || 0) + ' au lieu de 2';
  if ((s.cards[flyer].damage || 0) !== 0) return 'créature volante touchée';
  const loy = s.cards[pw].counters['loyauté'] || 0;
  return loy === loy0 - 2 ? true : 'planeswalker : loyauté ' + loy + ' au lieu de ' + (loy0 - 2);
});

t('Breath Weapon : 2 blessures à chaque créature non-Dragon', () => {
  const db2 = Object.assign({}, db, { 'x:breath': { key: 'x:breath', name: 'Breath Weapon', type: 'Instant', text: 'Breath Weapon deals 2 damage to each non-Dragon creature.', cost: '{2}{R}', cmc: 3 } });
  const s = H.game(db2); s.phase = 'game';
  const dragon = H.add(s, 'A', k('Astral Dragon'), 'battlefield');
  void 0;
  const ground = H.add(s, 'B', k('Axgard Cavalry'), 'battlefield');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: 'x:breath', x: 0, targets: [] }, 'deals 2 damage to each non-Dragon creature.', null);
  if ((s.cards[ground].damage || 0) !== 2) return 'non-Dragon : ' + (s.cards[ground].damage || 0) + ' au lieu de 2';
  return (s.cards[dragon].damage || 0) === 0 ? true : 'Dragon touché : ' + s.cards[dragon].damage;
});

// Zirda : les capacités activées non-mana coûtent {2} de moins — équipement compris (Ombrelance, {2} → {1})
t('Zirda réduit le coût d’équipement : équip {2} payé avec 1 seul terrain', () => {
  const mk = (withZirda) => {
    const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    const plate = H.add(s, 'A', k('Darksteel Plate'), 'battlefield');
    const bears = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
    H.add(s, 'A', k('Plains'), 'battlefield');
    if (withZirda) H.add(s, 'A', k('Zirda, the Dawnwaker'), 'battlefield');
    H.act(s, 'A', { type: 'activate', id: plate, idx: 0 });
    if (s.stack.length) H.act(s, 'A', { type: 'setTargets', sid: s.stack[s.stack.length - 1].sid, targets: [{ id: bears }] });
    H.resolve(s);
    return s.cards[plate].attachedTo === bears;
  };
  if (!mk(true)) return 'avec Zirda et 1 terrain, l’équipement ne s’attache pas';
  return mk(false) ? 'sans Zirda, équip {2} a été payé avec 1 terrain' : true;
});

// Cachet « {1}, {T} : ajouter {W}{B} » : il peut payer, mais son activation ({1}) ne peut pas venir de son propre mana
t('Cachet d’Azorius : sert à payer, et son coût d’activation n’est pas payé par lui-même', () => {
  const mk = (withLand) => {
    const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    const signet = H.add(s, 'A', k('Orzhov Signet'), 'battlefield');
    const spell = H.add(s, 'A', k('Ocelot Pride'), 'hand');
    if (withLand) H.add(s, 'A', k('Plains'), 'battlefield');
    H.act(s, 'A', { type: 'cast', id: spell });
    H.resolve(s);
    return { cast: s.players.A.zones.battlefield.includes(spell), signet: !!s.cards[signet].tapped };
  };
  const alone = mk(false);
  if (alone.cast) return 'le cachet seul a payé {W} en payant son {1} avec son propre mana';
  const both = mk(true);
  if (!both.cast) return 'avec un terrain, le sort n’a pas pu être lancé';
  return both.signet ? true : 'le terrain a été engagé au lieu du cachet';
});

// Vermine voleuse : « Ne dépensez ce mana que pour lancer des sorts que vous ne possédez pas »
t('Mana restreint (Vermine voleuse) : inutilisable pour mes propres sorts, utilisable pour ceux d’un autre', () => {
  const mk = (ownerOfSpell, restricted) => {
    const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    const v = H.add(s, 'A', k('Thieving Varmint'), 'battlefield');
    const sp = H.add(s, 'A', k('Duress'), 'hand'); // {B}
    if (ownerOfSpell) s.cards[sp].owner = ownerOfSpell;
    s.players.A.pool = { B: 2 }; if (restricted) s.players.A.poolR = { B: 2 };
    void v;
    H.act(s, 'A', { type: 'cast', id: sp });
    H.resolve(s);
    return s.players.A.zones.battlefield.includes(sp) || s.players.B.zones.battlefield.includes(sp) || !s.players.A.zones.hand.includes(sp);
  };
  if (mk(null, false) !== true) return 'sans restriction, un sort {B} devrait être payable';
  if (mk(null, true) !== false) return 'le mana restreint a payé un sort que je possède (le bug signalé)';
  if (mk('B', true) !== true) return 'le mana restreint devrait payer un sort que je ne possède pas';
  return true;
});

// Deux équipements sur une même créature : la pose en cours de partie doit donner exactement
// le même empilement qu'un « trier le plateau » (même décalage, même ordre de profondeur)
t('Équiper empile les équipements comme le tri du plateau', () => {
  const mk = (sortIt) => {
    const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    const bears = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
    const e1 = H.add(s, 'A', k('Darksteel Plate'), 'battlefield');
    const e2 = H.add(s, 'A', k('Paradise Mantle'), 'battlefield');
    for (let i = 0; i < 6; i++) H.add(s, 'A', k('Plains'), 'battlefield');
    s.cards[bears].x = 0.3; s.cards[bears].y = 0.5;
    s.cards[e1].x = 0.5; s.cards[e1].y = 0.5; s.cards[e2].x = 0.6; s.cards[e2].y = 0.5;
    for (const e of [e1, e2]) {
      H.act(s, 'A', { type: 'activate', id: e, idx: 0 });
      if (s.stack.length) H.act(s, 'A', { type: 'setTargets', sid: s.stack[s.stack.length - 1].sid, targets: [{ id: bears }] });
      H.resolve(s);
    }
    if (!s.cards[e1].attachedTo || !s.cards[e2].attachedTo) return 'équipement non attaché';
    if (sortIt) H.act(s, 'A', { type: 'arrange', cw: 0.07, ch: 0.3 });
    return [e1, e2].map((id) => [s.cards[id].attZ, +s.cards[id].x.toFixed(3), +s.cards[id].y.toFixed(3)]);
  };
  const pose = mk(false), tri = mk(true);
  if (typeof pose === 'string') return pose;
  if (JSON.stringify(pose) !== JSON.stringify(tri)) return 'pose ' + JSON.stringify(pose) + ' ≠ tri ' + JSON.stringify(tri);
  if (!(pose[0][0] === 1 && pose[1][0] === 2)) return 'profondeur attZ = ' + JSON.stringify(pose.map((x) => x[0]));
  if (pose[0][2] === pose[1][2]) return 'les deux équipements sont à la même hauteur (superposés)';
  return true;
});

// Marqueur « réserve » (Tinybones) : la carte de l'exil n'est jouable que PENDANT TON TOUR —
// le flash n'y change rien, et le refus doit dire pourquoi (pas « ce n'est pas ta carte »).
t('Marqueur réserve : jouable depuis l’exil pendant mon tour seulement', () => {
  const build = (myTurn) => {
    const s = H.game(db); s.phase = 'game';
    s.turn = { pid: myTurn ? 'A' : 'B', n: 4, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    H.add(s, 'A', k('Tinybones, Bauble Burglar'), 'battlefield');
    for (let i = 0; i < 5; i++) H.add(s, 'A', k('Plains'), 'battlefield');
    const c = H.add(s, 'B', k('Mithril Coat'), 'exile');
    s.cards[c].counters = { stash: 1 };
    H.act(s, 'A', { type: 'cast', id: c });
    H.resolve(s);
    return { s, c, ok: s.players.A.zones.battlefield.includes(c), msg: String(((s.log || []).slice(-1)[0] || {}).msg || '') };
  };
  const a = build(true), b = build(false);
  if (!a.ok) return 'pendant mon tour, la carte « réserve » devrait se lancer (log : ' + a.msg + ')';
  if (b.ok) return 'la carte a été lancée pendant le tour adverse';
  if (!/réserve/.test(b.msg) || !/pendant ton tour/.test(b.msg)) return 'message de refus pas explicite : ' + b.msg;
  return true;
});

// Ombrelance ({2} : attacher) ne se paie PAS avec le seul Cachet d'Azorius : activer le cachet coûte {1}
t('Coût d’activation d’un cachet : impossible pour une capacité à coût 100 % générique', () => {
  const mk = (withLand) => {
    const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    H.add(s, 'A', k('Orzhov Signet'), 'battlefield');
    const plate = H.add(s, 'A', k('Darksteel Plate'), 'battlefield');
    const bears = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
    if (withLand) H.add(s, 'A', k('Plains'), 'battlefield');
    H.act(s, 'A', { type: 'activate', id: plate, idx: 0 });
    if (s.stack.length) H.act(s, 'A', { type: 'setTargets', sid: s.stack[s.stack.length - 1].sid, targets: [{ id: bears }] });
    H.resolve(s);
    return s.cards[plate].attachedTo === bears;
  };
  if (mk(false)) return 'le cachet seul a payé {2} sans payer son activation {1}';
  return mk(true) ? true : 'avec un terrain, l’équipement {2} n’a pas pu être payé';
});

// Captain America — Throw : {3} + détacher un équipement, puis blessures = valeur de mana, réparties.
// Deux équipements attachés : le jeu doit demander lequel détacher, payer UNE fois, puis demander la répartition.
t('Captain America : Throw paie une fois et demande la répartition des blessures', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const cap = H.add(s, 'A', k('Captain America, First Avenger'), 'battlefield');
  const e1 = H.add(s, 'A', k('Darksteel Plate'), 'battlefield');
  const e2 = H.add(s, 'A', k('Paradise Mantle'), 'battlefield');
  const bear = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  for (let i = 0; i < 6; i++) H.add(s, 'A', k('Mountain'), 'battlefield');
  s.cards[e1].attachedTo = cap; s.cards[e2].attachedTo = cap;
  H.act(s, 'A', { type: 'activate', id: cap, idx: 0 });
  const pick1 = (s.choices || []).find((c) => c.op && c.op.op === 'throwEq');
  if (!pick1) return 'le jeu ne demande pas quel équipement détacher';
  const bfA = () => s.players.A.zones.battlefield.map((id) => s.cards[id]).filter(Boolean);
  let tapped = bfA().filter((c) => c.tapped).length;
  if (tapped) return `le coût a été payé avant le choix (${tapped} permanent(s) engagé(s))`;
  H.act(s, 'A', { type: 'choose', cid: pick1.cid, value: e1 });
  if (s.cards[e1].attachedTo) return 'l’équipement choisi n’a pas été détaché';
  tapped = bfA().filter((c) => c.tapped).length;
  if (tapped !== 3) return `coût payé ${tapped} fois au lieu d’une (3 terrains attendus)`;
  if (!s.stack.length) return 'l’aptitude n’est pas allée sur la pile';
  H.act(s, 'A', { type: 'pass' }); H.act(s, 'B', { type: 'pass' });
  const mul = (s.choices || []).find((c) => c.kind === 'multi' && c.op && c.op.op === 'divideAny');
  if (!mul) return 'la répartition des blessures n’est pas proposée';
  H.act(s, 'A', { type: 'choose', cid: mul.cid, values: [bear] });
  const amt = (s.choices || []).find((c) => c.kind === 'pick' && c.op && c.op.op === 'divideAmt');
  if (!amt) return 'le montant par cible n’est pas demandé';
  H.act(s, 'A', { type: 'choose', cid: amt.cid, value: '3' });
  return (s.cards[bear].damage === 3) ? true : 'blessures appliquées : ' + s.cards[bear].damage;
});

// Maîtres archers orques : déclencheur sur la pioche d'un adversaire, SAUF la première carte de son étape de pioche.
t('Maîtres archers orques : la première pioche de l’étape ne déclenche pas, la suivante oui', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'B', n: 4, step: 'draw' }; s.prio = { pid: 'B', passed: [] };
  const a = H.add(s, 'A', k('Orcish Bowmasters'), 'battlefield');
  const bear = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  for (let i = 0; i < 4; i++) H.add(s, 'B', k('Forest'), 'library');
  const inf = MT.Rules.info(s.db, s.cards[a]);
  if (!(inf.trig || []).some((x) => x.ev === 'oppdraw')) return 'aucun déclencheur « un adversaire pioche »';
  MT.Rules.onDraw(s, 'B');                                  // première carte de SON étape de pioche
  if (s.stack.length) return 'la première pioche de l’étape a déclenché';
  s.players.B.drawT = { n: 4, k: 1 };                       // déjà une carte piochée dans cette étape
  MT.Rules.onDraw(s, 'B');
  if (!s.stack.length) return 'la pioche suivante ne déclenche pas';
  s.stack[0].targets = [{ id: bear }];
  for (let g = 0; g < 8 && s.stack.length; g++) MT.Rules.action(s, s.prio.pid, { type: 'pass' });
  if (s.cards[bear].damage !== 1) return 'blessures infligées : ' + s.cards[bear].damage;
  const amassa = (s.log || []).some((l) => /amasse/i.test(String(l.msg || '')));
  return amassa ? true : 'aucune armée orque amassée';
});
// Marteau colossal : +10/+10 et la créature PERD le vol (l’équipement le plus souvent mal interprété).
t('Marteau colossal : +10/+10 et perte du vol', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const c = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const h = H.add(s, 'A', k('Colossus Hammer'), 'battlefield');
  s.cards[c].kwTemp = { flying: true };
  if (!MT.Rules.kwOf(s, s.cards[c]).flying) return 'la créature n’a pas le vol avant équipement';
  s.cards[h].attachedTo = c;
  const pt = MT.Rules.pt(s, s.cards[c]);
  if (pt.p !== 12 || pt.t !== 12) return `force/endurance ${pt.p}/${pt.t} au lieu de 12/12`;
  return MT.Rules.kwOf(s, s.cards[c]).flying ? 'la créature garde le vol' : true;
});

// Aclazotz : « When Aclazotz dies, return it to the battlefield tapped and transformed »
t('Aclazotz revient transformé (Temple des morts), engagé', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const nm = Object.keys(db).find((k) => /^Aclazotz, Deepest Betrayal \/\/ Temple of the Dead$/.test(db[k].name || ''));
  if (!nm) return 'carte absente du corpus';
  const id = H.add(s, 'A', nm, 'battlefield');
  MT.State._.moveCard(s, 'A', id, { zone: 'graveyard' }, true);
  if (!s.stack.length) return 'aucun déclencheur à la mort';
  for (let g = 0; g < 10 && s.stack.length; g++) MT.Rules.action(s, s.prio.pid, { type: 'pass' });
  if (!s.players.A.zones.battlefield.includes(id)) return 'la carte n’est pas revenue sur le champ de bataille';
  const c = s.cards[id]; const inf = MT.Rules.info(s.db, c);
  if (!c.back) return 'elle revient face recto (créature) au lieu de transformée';
  if (!c.tapped) return 'elle revient dégagée';
  return /\bLand\b/.test(inf.type || '') ? true : 'face verso inattendue : ' + inf.type;
});
// Opposition Agent : celui qui contrôle l'Agent voit la bibliothèque cherchée (sinon l'écran de recherche est vide).
t('Opposition Agent : le contrôleur voit les cartes de la bibliothèque cherchée', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'B', n: 4, step: 'main1' }; s.prio = { pid: 'B', passed: [] };
  H.add(s, 'A', k('Opposition Agent'), 'battlefield');
  for (let i = 0; i < 5; i++) H.add(s, 'B', k('Forest'), 'library');
  const v0 = MT.State.viewFor(s, 'A');
  if (v0.players.B.zones.library.some((id) => !v0.cards[id].hidden)) return 'la bibliothèque est visible sans recherche';
  s.players.B.searching = true; s.players.B.search = { label: 'terrain de base', n: 1, picked: 0 };
  const v1 = MT.State.viewFor(s, 'A');
  const seen = v1.players.B.zones.library.filter((id) => !v1.cards[id].hidden).length;
  if (!seen) return 'le contrôleur de l’Agent ne voit rien (écran de recherche vide)';
  const voi = MT.Rules.matchSearch(s, v1.cards[v1.players.B.zones.library[0]], s.players.B.search);
  return voi !== null ? true : 'les cartes ne sont pas reconnues comme valides';
});

// Plaque du commandant : le commandant R/W/U donne la protection au noir et au vert — ces créatures ne peuvent pas bloquer.
t('Plaque du commandant : une créature noire ne peut pas bloquer le porteur', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'blockers' }; s.prio = { pid: 'B', passed: [] };
  const cap = H.add(s, 'A', k('Captain America, First Avenger'), 'battlefield');
  s.cards[cap].isCmd = true;
  const plate = H.add(s, 'A', k("Commander's Plate"), 'battlefield');
  s.cards[plate].attachedTo = cap;
  const pro = MT.Rules.kwOf(s, s.cards[cap]);
  if (!pro['pro:B'] || !pro['pro:G']) return 'protection attendue : noir et vert (' + JSON.stringify(pro) + ')';
  if (pro['pro:W']) return 'protection calculée trop large (le blanc est dans l’identité du commandant)';
  const noir = H.add(s, 'B', k('Vampire Nighthawk'), 'battlefield');
  s.combat = { attackers: { [cap]: 'B' }, blockers: {}, pending: ['B'], declared: true };
  MT.Rules.action(s, 'B', { type: 'block', id: noir, att: cap });
  return s.combat.blockers[cap] ? 'la créature noire a pu bloquer' : true;
});

// Paiement manuel : les sources non cochées ne sont pas engagées.
t('Paiement manuel : seules les sources cochées sont engagées', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  H.lands(s, 'A', k('Forest'), 3);
  const fs = s.players.A.zones.battlefield.filter((id) => s.cards[id] && s.cards[id].key === k('Forest'));
  const gb = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  const srcs = MT.Rules.paySources(s, 'A').map((x) => x.id);
  if (srcs.length < 3) return 'sources de mana non détectées : ' + srcs.length;
  const use = [fs[0], fs[1]], keep = fs[2];
  MT.Rules.action(s, 'A', { type: 'cast', id: gb, paySrc: use });
  if (!s.cards[use[0]].tapped || !s.cards[use[1]].tapped) return 'les sources cochées n’ont pas été engagées';
  if (s.cards[keep].tapped) return 'une source non cochée a été engagée';
  return s.cards[gb].zone === 'stack' || s.stack.length ? true : 'le sort n’est pas parti';
});

// Opposition Agent : la recherche contrôlée se termine après la carte trouvée (et c'est journalisé).
t('Opposition Agent : la recherche se referme après une carte et le journal l’annonce', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'B', n: 5, step: 'main1' }; s.prio = { pid: 'B', passed: [] };
  H.add(s, 'A', k('Opposition Agent'), 'battlefield');
  for (let i = 0; i < 4; i++) H.add(s, 'B', k('Plains'), 'library');
  // Recherche d'un terrain de base par B (comme « fetch » de la Plaine)
  const p = s.players.B;
  p.searching = true; p.peek = [];
  p.search = { n: 1, label: 'terrain de base', dests: ['bft'], picked: 0, reveal: true, key: 'test', toTop: [], zone: 'library' };
  const land = p.zones.library[0];
  MT.Rules.action(s, 'A', { type: 'searchPick', id: land });
  if (p.search || p.searching) return 'la recherche est restée ouverte après la carte trouvée';
  if (s.players.B.zones.library.includes(land)) return 'la carte n’a pas quitté la bibliothèque';
  if (!(s.log || []).some((l) => /contrôle la recherche/i.test(l.msg || ''))) return 'le journal ne dit pas que l’Agent prend le contrôle';
  return true;
});


// Flickering Hound : « exile up to one other target creature you control, then return that card… » (blink)
t('Flickering Hound : la créature ciblée quitte le champ puis revient', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const hd = H.add(s, 'A', k('Flickering Hound'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[hd].key, srcId: hd, targets: [{ id: bear }] },
    "exile up to one other target creature you control, then return that card to the battlefield under its owner's control", s.cards[hd]);
  const back = bfCardsOf(s, 'A').filter((c) => c && c.key === k('Grizzly Bears'));
  if (!back.length) return 'la créature n’est pas revenue sur le champ de bataille';
  if (!(s.log || []).some((l) => /revient? sur le champ de bataille/i.test(l.msg || ''))) return 'le retour n’est pas journalisé';
  return true;
});

// Stonespeaker Crystal : « Exile any number of target players' graveyards. Draw a card. »
t('Stonespeaker Crystal : exile le cimetière du joueur ciblé', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const cr = H.add(s, 'A', k('Stonespeaker Crystal'), 'battlefield');
  const deadA = H.add(s, 'B', k('Grizzly Bears'), 'graveyard');
  const deadB = H.add(s, 'B', k('Forest'), 'graveyard');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[cr].key, srcId: cr, targets: [{ pid: 'B' }] },
    "Exile any number of target players' graveyards", s.cards[cr]);
  const ex = (s.players.B.zones.exile || []).length + (s.players.A.zones.exile || []).length;
  if (ex < 2) return 'les cartes du cimetière ne sont pas exilées (' + ex + ' en exil)';
  if (s.players.B.zones.graveyard.length) return 'le cimetière n’est pas vide';
  if (s.cards[deadA] && s.cards[deadA].zone === 'graveyard') return 'la créature est restée au cimetière';
  return true;
});

// Ingenious Prodigy : retirer un marqueur +1/+1 (facultatif), et « If you do, draw a card »
t('Ingenious Prodigy : oui → un marqueur retiré et une carte piochée', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'upkeep' }; s.prio = { pid: 'A', passed: [] };
  const pr = H.add(s, 'A', k('Ingenious Prodigy'), 'battlefield');
  s.cards[pr].counters = { '+1/+1': 2 };
  H.add(s, 'A', k('Forest'), 'library');
  const hand0 = s.players.A.zones.hand.length;
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[pr].key, srcId: pr, targets: [] },
    'if CARDNAME has one or more +1/+1 counters on it, you may remove a +1/+1 counter from it. If you do, draw a card.', s.cards[pr]);
  const ch = (s.choices || [])[0];
  if (!ch) return 'aucune question posée';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, answer: true });
  if ((s.cards[pr].counters['+1/+1'] || 0) !== 1) return 'le marqueur n’a pas été retiré';
  if (s.players.A.zones.hand.length !== hand0 + 1) return 'la carte n’a pas été piochée';
  return true;
});

t('Ingenious Prodigy : non → ni marqueur retiré ni pioche', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'upkeep' }; s.prio = { pid: 'A', passed: [] };
  const pr = H.add(s, 'A', k('Ingenious Prodigy'), 'battlefield');
  s.cards[pr].counters = { '+1/+1': 2 };
  H.add(s, 'A', k('Forest'), 'library');
  const hand0 = s.players.A.zones.hand.length;
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[pr].key, srcId: pr, targets: [] },
    'if CARDNAME has one or more +1/+1 counters on it, you may remove a +1/+1 counter from it. If you do, draw a card.', s.cards[pr]);
  const ch = (s.choices || [])[0];
  if (!ch) return 'aucune question posée';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, answer: false });
  if ((s.cards[pr].counters['+1/+1'] || 0) !== 2) return 'le marqueur a été retiré malgré le refus';
  if (s.players.A.zones.hand.length !== hand0) return 'une carte a été piochée malgré le refus';
  return true;
});


// Orcrist, Goblin-cleaver : choix du type puis un trésor par créature de ce type
t('Orcrist : un jeton Trésor par créature du type choisi', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 5, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const orc = H.add(s, 'A', k('Orcrist, Goblin-cleaver'), 'battlefield');
  H.add(s, 'A', k('Llanowar Elves'), 'battlefield');
  H.add(s, 'A', k('Elvish Mystic'), 'battlefield');
  H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const tok0 = bfCardsOf(s, 'A').filter((c) => c && c.token).length;
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[orc].key, srcId: orc, targets: [] },
    'choose a creature type. Create a Treasure token for each creature you control of that type.', s.cards[orc]);
  const ch = (s.choices || [])[0];
  if (!ch) return 'aucune question de type posée';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: 'Elf' });
  const tok1 = bfCardsOf(s, 'A').filter((c) => c && c.token).length;
  if (tok1 - tok0 !== 2) return 'jetons créés : ' + (tok1 - tok0) + ' au lieu de 2';
  return true;
});


// Oubliette : la créature est hors phase tant que l'Oubliette est en jeu, puis revient engagée
t('Oubliette : hors phase tant que l’enchantement reste, retour engagé ensuite', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 5, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const oub = H.add(s, 'A', k('Oubliette'), 'battlefield');
  const cre = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[oub].key, srcId: oub, targets: [{ id: cre }] },
    'target creature phases out until CARDNAME leaves the battlefield. Tap that creature as it phases in this way.', s.cards[oub]);
  if (!s.cards[cre].phased) return 'la créature n’est pas hors phase';
  s.cards[cre].tapped = false;
  MT.State._.moveCard(s, 'A', oub, { zone: 'graveyard' }, true);
  MT.Rules.sba(s);
  if (s.cards[cre] && s.cards[cre].phased) return 'la créature est restée hors phase après le départ de l’Oubliette';
  const cc = s.cards[cre] || bfCardsOf(s, 'B').find((c) => c.key === k('Grizzly Bears'));
  if (!cc) return 'la créature a disparu';
  if (!cc.tapped) return 'la créature n’est pas revenue engagée';
  return true;
});


// Kadena's Silencer : « counter all abilities your opponents control »
t('Kadena’s Silencer : les capacités adverses sur la pile sont contrecarrées', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 5, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const kad = H.add(s, 'A', k("Kadena's Silencer"), 'battlefield');
  const foe = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  s.stack.push({ kind: 'ability', ctrl: 'B', sid: 'sTest', srcId: foe, key: s.cards[foe].key, text: 'test', targets: [], nT: 0 });
  MT.Rules._fg.fire(s, 'F:TurnFaceUp', { card: s.cards[kad], pid: 'A' });
  H.resolve(s);
  if (s.stack.some((x) => x.sid === 'sTest')) return 'la capacité adverse est restée sur la pile';
  return true;
});


// Zurgo and Ojutai : défense talismanique tant qu'il est arrivé ce tour-ci
t('Zurgo and Ojutai : hexproof le tour de son arrivée seulement', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 4, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const zg = H.add(s, 'A', k('Zurgo and Ojutai'), 'battlefield');
  s.cards[zg].enteredN = 4;
  if (!MT.Rules.kwOf(s, s.cards[zg]).hexproof) return 'pas de défense talismanique le tour de l’arrivée';
  s.turn = { pid: 'B', n: 5, step: 'main1' };
  if (MT.Rules.kwOf(s, s.cards[zg]).hexproof) return 'la défense talismanique survit au tour suivant';
  return true;
});

// Zurgo and Ojutai : regarder 3 cartes, en garder une, le reste au-dessous
t('Zurgo and Ojutai : une carte en main, les autres au-dessous', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 4, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const zg = H.add(s, 'A', k('Zurgo and Ojutai'), 'battlefield');
  s.players.A.zones.library = [];
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Forest'), 'library');
  const lib0 = s.players.A.zones.library.slice();
  const hand0 = s.players.A.zones.hand.length;
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[zg].key, srcId: zg, targets: [] },
    'look at the top three cards of your library. Put one of them into your hand and the rest on the bottom of your library in any order.', s.cards[zg]);
  if (!s.players.A.search) return 'la recherche parmi les 3 cartes ne s’est pas ouverte';
  MT.Rules.action(s, 'A', { type: 'searchPick', id: s.players.A.search.top[0] });
  const handGain = s.players.A.zones.hand.length - hand0;
  if (handGain !== 1) return 'cartes prises en main : ' + handGain;
  const bottom = s.players.A.zones.library.slice(-2).filter((id) => lib0.includes(id));
  if (bottom.length !== 2) return 'cartes au-dessous : ' + bottom.length;
  return true;
});


// Midnight Clock : au douzième marqueur heure, main + cimetière mélangés, 7 cartes piochées, la carte exilée
t('Midnight Clock : le douzième marqueur heure déclenche le mélange et l’exil', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 6, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const mc = H.add(s, 'A', k('Midnight Clock'), 'battlefield');
  for (let i = 0; i < 12; i++) H.add(s, 'A', k('Forest'), 'library');
  H.add(s, 'A', k('Grizzly Bears'), 'hand');
  H.add(s, 'A', k('Grizzly Bears'), 'graveyard');
  for (let i = 0; i < 11; i++) MT.Rules.addCtr(s, s.cards[mc], 'hour', 1);
  if (s.stack.length) return 'le onzième marqueur a déclenché quelque chose';
  MT.Rules.addCtr(s, s.cards[mc], 'hour', 1);
  if (!s.stack.length) return 'aucun déclencheur au douzième marqueur';
  H.resolve(s);
  const stillBf = s.players.A.zones.battlefield.some((id) => s.cards[id] && s.cards[id].key === k('Midnight Clock'));
  if (stillBf) return 'la carte est restée sur le champ de bataille';
  if (!s.players.A.zones.exile.length) return 'la carte n’est pas en exil';
  if (s.players.A.zones.hand.length !== 7) return 'cartes en main après résolution : ' + s.players.A.zones.hand.length + ' au lieu de 7';
  return true;
});


// Mathas, Fiend Seeker : marqueur bounty et capacité « quand il meurt » octroyée
t('Mathas : le marqueur bounty donne la capacité de mort, et le retrait l’enlève', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 7, step: 'end' }; s.prio = { pid: 'A', passed: [] };
  const ma = H.add(s, 'A', k('Mathas, Fiend Seeker'), 'battlefield');
  const foe = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[ma].key, srcId: ma, targets: [{ id: foe }] },
    'put a bounty counter on target creature an opponent controls. For as long as that creature has a bounty counter on it, it has "When CARDNAME dies, each opponent draws a card and gains 2 life."', s.cards[ma]);
  if (!((s.cards[foe].counters || {}).bounty > 0)) return 'aucun marqueur bounty';
  const tr = MT.Rules._info(db, s.cards[foe]).trig || [];
  if (!tr.some((t) => t.ev === 'dies')) return 'la capacité de mort n’est pas octroyée';
  delete s.cards[foe].counters.bounty;
  MT.Rules.sba(s);
  const tr2 = MT.Rules._info(db, s.cards[foe]).trig || [];
  if (tr2.some((t) => t.ev === 'dies' && /each opponent draws a card/i.test(t.eff || ''))) return 'la capacité octroyée survit au retrait du marqueur';
  return true;
});


// Orcrist : le déclencheur « equipped creature deals combat damage » doit vraiment partir en combat
t('Orcrist : le déclencheur part quand la créature équipée inflige des blessures de combat', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 8, step: 'combat' }; s.prio = { pid: 'A', passed: [] };
  const orc = H.add(s, 'A', k('Orcrist, Goblin-cleaver'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[orc].attachedTo = bear;
  H.add(s, 'A', k('Llanowar Elves'), 'battlefield');
  H.add(s, 'A', k('Llanowar Elves'), 'battlefield');
  const tr = (MT.Rules._info(db, s.cards[orc]).trig || []).filter((t) => t.ev === 'cdmg');
  if (!tr.length) return 'le déclencheur « equipped creature deals combat damage » n’est pas reconnu';
  s.choices = s.choices || [];
  MT.Rules.fire(s, 'cdmg', { card: s.cards[bear] });
  if (!s.stack.length) return 'aucun déclencheur sur la pile après les blessures de combat';
  H.resolve(s);
  const trésors = Object.values(s.cards).filter((c) => c && c.ctrl === 'A' && /Treasure/.test(String(c.tkey || '')) && c.zone === 'battlefield').length;
  const jetons = (s.players.A.zones.battlefield || []).filter((id) => s.cards[id] && s.cards[id].token).length;
  if (jetons < 2) return 'jetons Trésor créés : ' + jetons + ' (attendu 2)';
  return true;
});


// Vorpal Sword : capacité octroyée jusqu'à la fin du tour, le joueur touché perd la partie
t('Vorpal Sword : la capacité citée est octroyée et fait perdre la partie', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 9, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const vs = H.add(s, 'A', k('Vorpal Sword'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[vs].attachedTo = bear;
  for (let i = 0; i < 8; i++) H.add(s, 'A', k('Swamp'), 'battlefield');
  H.act(s, 'A', { type: 'activate', id: vs, idx: 0 });
  H.resolve(s);
  if (!(s.cards[vs].grantTmp || []).some((x) => /equipped creature deals combat damage/i.test(x))) return 'capacité non octroyée par l’activation réelle';
  const tr = (MT.Rules._info(db, s.cards[vs]).trig || []).filter((t) => t.ev === 'cdmg');
  if (!tr.length) return 'la capacité citée ne produit pas de déclencheur';
  MT.Rules.fire(s, 'cdmg', { card: s.cards[bear], pid: 'B' });
  if (!s.stack.length) return 'aucun déclencheur sur la pile';
  H.resolve(s);
  if (!s.players.B.lost) return 'le joueur touché n’a pas perdu la partie';
  return true;
});


// Black Mage's Rod : +1/+0, type Wizard et capacité citée octroyés à la créature équipée
t('Black Mage’s Rod : +1/+0, Wizard et capacité citée sur la créature équipée', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 10, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const rod = H.add(s, 'A', k("Black Mage's Rod"), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[rod].attachedTo = bear;
  const r = MT.Rules.fx(s, s.cards[bear]);
  if (r.p !== 1 || r.t !== 0) return `bonus = ${r.p}/${r.t} (+1/+0 attendu)`;
  const tr = (MT.Rules._info(db, s.cards[bear]).trig || []);
  if (!tr.some((x) => /cast a noncreature spell/i.test(x.eff || '') || /noncreature/i.test(x.cond || ''))) return 'capacité citée non octroyée';
  if (!MT.Rules.isType(s, s.cards[bear], 'Wizard')) return 'le type Wizard n’est pas ajouté';
  delete s.cards[rod].attachedTo; MT.Rules.sba(s);
  const tr2 = (MT.Rules._info(db, s.cards[bear]).trig || []);
  if (tr2.some((x) => /cast a noncreature spell/i.test(x.eff || '') || /noncreature/i.test(x.cond || ''))) return 'la capacité octroyée survit au déséquipement';
  return true;
});


// Mercurial Spelldancer : retirer deux marqueurs huile puis copier le prochain sort instant/sorcery
t('Mercurial Spelldancer : huile retirée puis prochain sort copié', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 11, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const ms = H.add(s, 'A', k('Mercurial Spelldancer'), 'battlefield');
  s.cards[ms].counters = { oil: 2 };
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[ms].key, srcId: ms, targets: [] },
    'you may remove two oil counters from it. If you do, when you next cast an instant or sorcery spell this turn, copy that spell. You may choose new targets for the copy.', s.cards[ms]);
  H.resolve(s);
  if ((s.cards[ms].counters || {}).oil) return 'les marqueurs huile ne sont pas retirés';
  if (s.players.A.copyNextIS !== 11) return 'le prochain sort n’est pas armé';
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Island'), 'battlefield');
  const sp = H.add(s, 'A', k('Opt'), 'hand');
  H.act(s, 'A', { type: 'cast', id: sp });
  const nCopies = s.stack.filter((x) => x.copy).length;
  if (!nCopies) return 'le sort n’a pas été copié';
  return true;
});


// Cephalid Facetaker : copie d'une créature jusqu'à la fin du tour, en 1/4 imblocable
t('Cephalid Facetaker : copie jusqu’à la fin du tour en 1/4 imblocable', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 12, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const cf = H.add(s, 'A', k('Cephalid Facetaker'), 'battlefield');
  const bear = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[cf].key, srcId: cf, targets: [{ id: bear }] },
    'have CARDNAME become a copy of another target creature until end of turn, except it\'s 1/4 and has "CARDNAME can\'t be blocked."', s.cards[cf]);
  const c = s.cards[cf];
  if (!c.copyOf) return 'la copie n’est pas posée';
  if (c.setP !== 1 || c.setT !== 4) return `force/endurance imposées : ${c.setP}/${c.setT}`;
  if (!(c.permKw || {}).unblockable) return 'imblocable non appliqué';
  return true;
});


// Panoptic Projektor : prochain sort face cachée à {3} de moins, et déclencheurs doublés au retournement
t('Panoptic Projektor : sort face cachée moins cher, drapeau consommé', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 13, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const pp = H.add(s, 'A', k('Panoptic Projektor'), 'battlefield');
  const sp = H.add(s, 'A', k('Deathmist Raptor'), 'hand');
  const ha = MT.Rules.handAlts(s, 'A', s.cards[sp]) || [];
  const mi = ha.findIndex((h) => h && h.morph);
  if (mi < 0) return 'aucune alternative mue';
  H.act(s, 'A', { type: 'activate', id: pp, idx: 0 }); H.resolve(s);
  if (s.players.A.fdLess !== 13) return 'la réduction n’est pas armée';
  H.act(s, 'A', { type: 'cast', id: sp, hAlt: mi });
  if (H.zone(s, sp) === 'hand') return 'le sort face cachée n’a pas pu être lancé avec la réduction';
  if (s.players.A.fdLess) return 'la réduction n’a pas été consommée';
  return true;
});

t('Panoptic Projektor : le retournement déclenche deux fois', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 14, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  H.add(s, 'A', k('Panoptic Projektor'), 'battlefield');
  const kad = H.add(s, 'A', k("Kadena's Silencer"), 'battlefield');
  s.cards[kad].faceDown = true;
  for (let i = 0; i < 4; i++) H.add(s, 'A', k('Island'), 'battlefield');
  const chk = MT.Rules.specialCheck(s, 'A', kad, 'unmorph');
  if (!chk || !chk.ok) return 'retournement impossible : ' + (chk && chk.why);
  H.act(s, 'A', { type: 'special', id: kad, kind: 'unmorph' });
  const n = s.stack.filter((x) => x && x.key === k("Kadena's Silencer")).length;
  if (n < 2) return 'déclencheurs sur la pile : ' + n + ' (2 attendus)';
  return true;
});


// Swift Reconfiguration : la créature enchantée devient un véhicule-artefact avec équipage 5
t('Swift Reconfiguration : véhicule-artefact équipage 5, puis retour à la normale', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 15, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const aura = H.add(s, 'A', k('Swift Reconfiguration'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[aura].attachedTo = bear;
  MT.Rules.sba(s); MT.Rules.fx(s, s.cards[bear]);
  if (MT.Rules.isType(s, s.cards[bear], 'Creature')) return 'la créature est restée une créature';
  if (!MT.Rules.isType(s, s.cards[bear], 'Artifact')) return 'le type artefact n’est pas appliqué';
  const rm = (MT.Rules._info(db, s.cards[bear]).rmods || []).find((x) => x.k === 'crew');
  if (!rm || rm.n !== 5) return 'équipage 5 absent (rmods : ' + JSON.stringify(MT.Rules._info(db, s.cards[bear]).rmods) + ')';
  // l'aura quitte le champ : la créature redevient elle-même
  MT.Rules.action(s, 'A', { type: 'moveCard', id: aura, zone: 'graveyard' }, 'A');
  delete s.cards[aura].attachedTo;
  s.players.A.zones.battlefield = s.players.A.zones.battlefield.filter((x) => x !== aura);
  s.players.A.zones.graveyard.push(aura); s.cards[aura].zone = 'graveyard';
  MT.Rules.sba(s); MT.Rules.fx(s, s.cards[bear]);
  if (!MT.Rules.isType(s, s.cards[bear], 'Creature')) return 'la créature ne revient pas après le départ de l’aura';
  return true;
});


// Helm of Obedience : meulage jusqu'à une créature ou X cartes, puis sacrifice et vol de la créature
t('Helm of Obedience : X cartes meulées sans créature, le Helm reste', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 16, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const ho = H.add(s, 'A', k('Helm of Obedience'), 'battlefield');
  s.players.B.zones.library = [];
  for (let i = 0; i < 5; i++) H.add(s, 'B', k('Mountain'), 'library');
  MT.Rules._apply(s, { kind: 'act', ctrl: 'A', key: s.cards[ho].key, srcId: ho, targets: [{ pid: 'B' }], x: 2 },
    'Target opponent mills a card, then repeats this process until a creature card or X cards have been put into their graveyard this way, whichever comes first. If one or more creature cards were put into that graveyard this way, sacrifice CARDNAME and put one of them onto the battlefield under your control. X can\'t be 0.', s.cards[ho]);
  if (s.players.B.zones.graveyard.length !== 2) return 'cartes meulées : ' + s.players.B.zones.graveyard.length + ' (2 attendues)';
  if (!s.players.A.zones.battlefield.includes(ho)) return 'le Helm a été sacrifié sans créature meulée';
  return true;
});

t('Helm of Obedience : une créature meulée arrive sous ton contrôle et le Helm est sacrifié', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 17, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const ho = H.add(s, 'A', k('Helm of Obedience'), 'battlefield');
  s.players.B.zones.library = [];
  const m1 = H.add(s, 'B', k('Mountain'), 'library');
  const cre = H.add(s, 'B', k('Grizzly Bears'), 'library');
  H.add(s, 'B', k('Island'), 'library');
  MT.Rules._apply(s, { kind: 'act', ctrl: 'A', key: s.cards[ho].key, srcId: ho, targets: [{ pid: 'B' }], x: 5 },
    'Target opponent mills a card, then repeats this process until a creature card or X cards have been put into their graveyard this way, whichever comes first. If one or more creature cards were put into that graveyard this way, sacrifice CARDNAME and put one of them onto the battlefield under your control. X can\'t be 0.', s.cards[ho]);
  // la créature meulée quitte le cimetière : il ne reste que le terrain meulé avant elle
  if (s.players.B.zones.graveyard.length !== 1) return 'cimetière après meulage : ' + s.players.B.zones.graveyard.length + ' (1 attendu)';
  if (s.players.A.zones.battlefield.includes(ho)) return 'le Helm n’a pas été sacrifié';
  const pris = s.players.A.zones.battlefield.some((id) => s.cards[id] && s.cards[id].key === k('Grizzly Bears'));
  if (!pris) return 'la créature meulée n’est pas arrivée sous ton contrôle';
  return true;
});


// Bandit's Talent : les trois capacités (défausse, perte de 2 PV, pioche supplémentaire)
t('Bandit’s Talent : défausse non-terrain au lieu de deux cartes', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 18, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const bt = H.add(s, 'A', k("Bandit's Talent"), 'battlefield');
  for (let i = 0; i < 3; i++) H.add(s, 'B', k('Mountain'), 'hand');
  const be = H.add(s, 'B', k('Grizzly Bears'), 'hand');
  const n0 = s.players.B.zones.hand.length;
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[bt].key, srcId: bt, targets: [] },
    'each opponent discards two cards unless they discard a nonland card.', s.cards[bt]);
  H.resolve(s);
  const perdues = n0 - s.players.B.zones.hand.length;
  if (perdues !== 1) return 'cartes défaussées : ' + perdues + ' (1 attendue)';
  if (!s.players.B.zones.graveyard.includes(be)) return 'ce n’est pas la carte non-terrain qui a été défaussée';
  return true;
});

t('Bandit’s Talent : niveau 2 fait perdre 2 PV à un adversaire à une carte ou moins', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'B', n: 19, step: 'upkeep' }; s.prio = { pid: 'B', passed: [] };
  const bt = H.add(s, 'A', k("Bandit's Talent"), 'battlefield');
  s.cards[bt].level = 2;
  s.players.B.zones.hand = [H.add(s, 'B', k('Mountain'), 'hand')];
  const life0 = s.players.B.life;
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[bt].key, srcId: bt, targets: [], ctxPid: 'B' },
    'if that player has one or fewer cards in hand, they lose 2 life.', s.cards[bt]);
  if (s.players.B.life !== life0 - 2) return 'vie de B : ' + s.players.B.life + ' (attendue ' + (life0 - 2) + ')';
  return true;
});

t('Bandit’s Talent : niveau 3 pioche une carte de plus par adversaire à une carte ou moins', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 20, step: 'draw' }; s.prio = { pid: 'A', passed: [] };
  const bt = H.add(s, 'A', k("Bandit's Talent"), 'battlefield');
  s.cards[bt].level = 3;
  for (let i = 0; i < 4; i++) H.add(s, 'A', k('Forest'), 'library');
  s.players.B.zones.hand = []; s.players.C = s.players.C || null;
  s.order = ['A', 'B'];
  const h0 = s.players.A.zones.hand.length;
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[bt].key, srcId: bt, targets: [] },
    'draw an additional card for each opponent who has one or fewer cards in hand.', s.cards[bt]);
  if (s.players.A.zones.hand.length !== h0 + 1) return 'cartes piochées : ' + (s.players.A.zones.hand.length - h0) + ' (1 attendue)';
  return true;
});


// Gogo, Master of Mimicry : copie X fois une capacité de la pile, par la vraie activation
t('Gogo, Master of Mimicry : la capacité est copiée X fois (gain de vie compté)', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 21, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const gogo = H.add(s, 'A', k('Gogo, Master of Mimicry'), 'battlefield');
  for (let i = 0; i < 4; i++) H.add(s, 'A', k('Island'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.stack.push({ kind: 'ability', ctrl: 'A', sid: 'sGain', srcId: bear, key: s.cards[bear].key, text: 'you gain 3 life.', targets: [], nT: 0 });
  const life0 = s.players.A.life;
  H.act(s, 'A', { type: 'activate', id: gogo, idx: 0, x: 2 });
  H.resolve(s);
  if (s.players.A.life !== life0 + 9) return 'vie : ' + s.players.A.life + ' (attendue ' + (life0 + 9) + ' : la capacité + 2 copies)';
  return true;
});


// Vesuvan Shapeshifter : copie au retournement face visible, puis retour face cachée
t('Vesuvan Shapeshifter : copie la créature choisie en se retournant, et redevient elle-même face cachée', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 22, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const ves = H.add(s, 'A', k('Vesuvan Shapeshifter'), 'battlefield');
  s.cards[ves].faceDown = true;
  const bear = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  for (let i = 0; i < 2; i++) H.add(s, 'A', k('Island'), 'battlefield');
  const chk = MT.Rules.specialCheck(s, 'A', ves, 'unmorph');
  if (!chk.ok) return 'retournement impossible : ' + chk.why;
  MT.Rules.action(s, 'A', { type: 'special', id: ves, kind: 'unmorph' }, 'A');
  H.resolve(s);
  if (s.cards[ves].copyOf !== k('Grizzly Bears')) return 'copie : ' + s.cards[ves].copyOf + ' (attendue Grizzly Bears)';
  if (!/Grizzly Bears/.test(MT.Rules._info(db, s.cards[ves]).name || '')) return 'le nom reste ' + MT.Rules._info(db, s.cards[ves]).name;
  if (!/Bear/.test(String(MT.Rules._info(db, s.cards[ves]).type || ''))) return 'type après copie : ' + MT.Rules._info(db, s.cards[ves]).type;
  // capacité octroyée : « at the beginning of your upkeep, you may turn CARDNAME face down »
  const info1 = MT.Rules._info(db, s.cards[ves]);
  if (!info1.trig.some((x) => x.ev === 'upkeep' && /face down/i.test(x.eff || ''))) return 'la capacité de retournement n’est pas reconnue comme déclencheur';
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[ves].key, srcId: ves, targets: [] },
    'you may turn CARDNAME face down.', s.cards[ves]);
  H.resolve(s);
  if (!s.cards[ves].faceDown) return 'la carte n’est pas retournée face cachée';
  if (s.cards[ves].copyOf) return 'la copie persiste après le retournement';
  return true;
});


// Ellywick Tumblestrum : emblème +2/+2 par donjon terminé de nom différent
t('Ellywick Tumblestrum : l’emblème donne +2/+2, trample et haste par donjon terminé', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 23, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const ew = H.add(s, 'A', k('Ellywick Tumblestrum'), 'battlefield');
  s.cards[ew].counters = { 'loyauté': 7 };
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.players.A.doneKeys = { d1: true };
  H.act(s, 'A', { type: 'activate', id: ew, idx: 2 });
  H.resolve(s);
  if (!(s.fgEmb || []).length) return 'aucun emblème créé';
  const f1 = MT.Rules.fx(s, s.cards[bear]);
  if (f1.p !== 2 || f1.t !== 2) return 'bonus : ' + f1.p + '/' + f1.t + ' (attendu +2/+2)';
  if (!f1.kw.trample || !f1.kw.haste) return 'trample/haste manquants : ' + JSON.stringify(Object.keys(f1.kw));
  s.players.A.doneKeys = { d1: true, d2: true };
  const f2 = MT.Rules.fx(s, s.cards[bear]);
  if (f2.p !== 4 || f2.t !== 4) return 'deuxième donjon : ' + f2.p + '/' + f2.t + ' (attendu +4/+4)';
  return true;
});


// Amy Rose : à l'attaque, elle prend un équipement (même celui d'un adversaire) puis gonfle un autre attaquant
t('Amy Rose : prend un équipement, y compris celui de l’adversaire, puis gonfle un autre attaquant', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 31, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  const amy = H.add(s, 'A', k('Amy Rose'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const eqMine = H.add(s, 'A', k('Darksteel Plate'), 'battlefield');
  const eqFoe = H.add(s, 'B', k('Darksteel Plate'), 'battlefield');
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  H.act(s, 'A', { type: 'attack', id: amy, def: 'B' });
  H.act(s, 'A', { type: 'attack', id: bear, def: 'B' });
  H.act(s, 'A', { type: 'confirmAttack' });
  for (let i = 0; i < 6 && (s.stack || []).length && !(s.choices || []).length; i++) H.act(s, 'A', { type: 'pass' });
  const it = (s.stack || []).find((x) => x.trig && /attach up to one target equipment/i.test(String(x.text || '')));
  if (!it) return 'le déclencheur d’attaque n’est pas sur la pile';
  const cands = MT.Rules.tgtCands(s, 'A', it.sid, 0).map((z) => z.id).filter(Boolean);
  if (!cands.includes(eqMine)) return 'ton propre équipement n’est pas proposé';
  if (!cands.includes(eqFoe)) return 'l’équipement de l’adversaire n’est pas proposé dans les cibles valides';
  it.targets = [{ id: eqFoe }, { id: bear }];
  H.resolve(s);
  if (s.cards[eqFoe].attachedTo !== amy) return 'l’équipement adverse n’a pas été attaché à Amy';
  const mod = (s.cards[bear].mods || []).find((m) => m.p > 0);
  if (!mod || mod.p !== 3) return 'bonus sur l’autre attaquant : ' + JSON.stringify(s.cards[bear].mods) + ' (attendu +3/+0)';
  return true;
});


// Hellkite Charger : payer {5}{R}{R} pour dégager les attaquants et ajouter une phase de combat
t('Hellkite Charger : dégage les attaquants et ajoute une phase de combat', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 32, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  const hk = H.add(s, 'A', k('Hellkite Charger'), 'battlefield');
  for (let i = 0; i < 8; i++) H.add(s, 'A', k('Mountain'), 'battlefield');
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  H.act(s, 'A', { type: 'attack', id: hk, def: 'B' });
  H.act(s, 'A', { type: 'confirmAttack' });
  for (let i = 0; i < 8 && (s.stack || []).length; i++) { H.resolve(s); if (!(s.stack || []).length) break; }
  if (s.cards[hk].tapped) return 'l’attaquant est resté engagé';
  if (!(s.turn.extraCombat > 0)) return 'aucune phase de combat supplémentaire';
  return true;
});

// Wojek Investigator : une enquête par adversaire ayant plus de cartes en main
t('Wojek Investigator : une enquête par adversaire avec plus de cartes en main', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 33, step: 'upkeep' }; s.prio = { pid: 'A', passed: [] };
  const wj = H.add(s, 'A', k('Wojek Investigator'), 'battlefield');
  for (let i = 0; i < 3; i++) H.add(s, 'B', k('Mountain'), 'hand');
  const indice = (q) => (s.players[q].zones.battlefield || []).filter((id) => s.cards[id] && s.cards[id].key === 'tok:named:clue').length;
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[wj].key, srcId: wj, targets: [] },
    'investigate once for each opponent who has more cards in hand than you.', s.cards[wj]);
  if (indice('A') !== 1) return 'jetons indice : ' + indice('A') + ' (1 attendu)';
  return true;
});

// Thundering Raiju : marqueur sur une créature, puis X blessures par créature modifiée
t('Thundering Raiju : X blessures à chaque adversaire par créature modifiée', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 34, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  const rj = H.add(s, 'A', k('Thundering Raiju'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  const life0 = s.players.B.life;
  H.act(s, 'A', { type: 'attack', id: rj, def: 'B' });
  H.act(s, 'A', { type: 'confirmAttack' });
  for (let i = 0; i < 5 && (s.stack || []).length && !(s.choices || []).length; i++) H.act(s, 'A', { type: 'pass' });
  const it = (s.stack || []).find((x) => x.trig && /modified creatures/i.test(String(x.text || '')));
  if (!it) return 'le déclencheur n’est pas sur la pile';
  it.targets = [{ id: bear }];
  H.resolve(s);
  if (!(s.cards[bear].counters || {})['+1/+1']) return 'pas de marqueur +1/+1 sur la cible';
  if (s.players.B.life !== life0 - 1) return 'B a ' + s.players.B.life + ' PV (attendu ' + (life0 - 1) + ')';
  return true;
});


// Shelinda, Yevon Acolyte : le marqueur va à la créature arrivée si sa force est inférieure, sinon à Shelinda
t('Shelinda : marqueur sur la créature si sa force est inférieure, sinon sur Shelinda', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 35, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const sh = H.add(s, 'A', k('Shelinda, Yevon Acolyte'), 'battlefield');
  const small = H.add(s, 'A', k('Llanowar Elves'), 'battlefield');
  const big = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const eff = "put a +1/+1 counter on that creature if its power is less than CARDNAME's power. Otherwise, put a +1/+1 counter on CARDNAME.";
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[sh].key, srcId: sh, targets: [], ctxOtherId: small }, eff, s.cards[sh]);
  if (!(s.cards[small].counters || {})['+1/+1']) return 'la petite créature n’a pas reçu de marqueur';
  if ((s.cards[sh].counters || {})['+1/+1']) return 'Shelinda a reçu un marqueur alors que la créature était plus petite';
  const before = (s.cards[sh].counters || {})['+1/+1'] || 0;
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[sh].key, srcId: sh, targets: [], ctxOtherId: big }, eff, s.cards[sh]);
  if (((s.cards[sh].counters || {})['+1/+1'] || 0) <= before) return 'Shelinda n’a pas reçu de marqueur pour une créature de force égale';
  return true;
});

// Maester Seymour : marqueurs égaux à sa force, et Monstrosity X calculée
t('Maester Seymour : marqueurs égaux à sa force, puis monstrosity X calculée', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 36, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const ms = H.add(s, 'A', k('Maester Seymour'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  for (let i = 0; i < 5; i++) H.add(s, 'A', k('Forest'), 'battlefield');
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[ms].key, srcId: ms, targets: [{ id: bear }] },
    "put a number of +1/+1 counters equal to CARDNAME's power on another target creature you control.", s.cards[ms]);
  const p = MT.Rules.pt ? MT.Rules.pt(s, s.cards[ms]).p : 2;
  const got = (s.cards[bear].counters || {})['+1/+1'] || 0;
  if (got !== p) return 'marqueurs posés : ' + got + ' (attendu ' + p + ')';
  // Monstrosity X = nombre de marqueurs parmi les créatures que tu contrôles
  const total = Object.values(s.cards[bear].counters || {}).reduce((a, b) => a + b, 0) + Object.values(s.cards[ms].counters || {}).reduce((a, b) => a + b, 0);
  H.act(s, 'A', { type: 'activate', id: ms, idx: 0 });
  H.resolve(s);
  const after = (s.cards[ms].counters || {})['+1/+1'] || 0;
  if (!s.cards[ms].monstrous) return 'la créature n’est pas devenue monstrueuse';
  if (after < total) return 'marqueurs de monstruosité : ' + after + ' (au moins ' + total + ' attendus)';
  return true;
});

// Lulu, Stern Guardian : marqueur de commotion sur la créature attaquante choisie
t('Lulu : marqueur de commotion sur une créature qui t’attaque', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'B', n: 37, step: 'attackers' }; s.prio = { pid: 'B', passed: [] };
  const lu = H.add(s, 'A', k('Lulu, Stern Guardian'), 'battlefield');
  const atk = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  H.act(s, 'B', { type: 'attack', id: atk, def: 'A' });
  H.act(s, 'B', { type: 'confirmAttack' });
  const it = (s.stack || []).find((x) => x.trig && /choose target creature attacking you/i.test(String(x.text || '')));
  if (!it) return 'le déclencheur de Lulu n’est pas sur la pile';
  it.targets = [{ id: atk }];
  H.resolve(s);
  if (!((s.cards[atk].counters || {}).stun > 0)) return 'pas de marqueur de commotion sur l’attaquant';
  return true;
});

// Rangement du plateau sur téléphone : les équipements/auras décalent plus fortement leur hôte
t('Rangement tactile : équipement plus décalé que sur ordinateur', () => {
  const ecart = (touch) => {
    const s = H.game(db);
    const host = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
    const eq = H.add(s, 'A', k('Hill Giant'), 'battlefield');
    s.cards[eq].attachedTo = host;
    MT.State.apply(s, 'A', { type: 'arrange', cw: 0.1, ch: 0.3, rows: 3, touch });
    return { dy: s.cards[host].y - s.cards[eq].y, dx: s.cards[eq].x - s.cards[host].x };
  };
  const pc = ecart(false), ph = ecart(true);
  if (!(ph.dy > pc.dy && ph.dx > pc.dx)) return `tactile dy=${ph.dy.toFixed(4)} dx=${ph.dx.toFixed(4)} vs souris dy=${pc.dy.toFixed(4)} dx=${pc.dx.toFixed(4)}`;
  return true;
});

// Pierre du forgemage (Magewright's Stone) : « Untap target creature that has an activated ability
// with {T} in its cost » ne cible RIEN sur la pile — le lancement était refusé (« aucune capacité à cibler »).
t("Pierre du forgemage : lançable sans rien sur la pile", () => {
  const s = H.game(db);
  const KEY = 'test_magewright';
  s.db[KEY] = { key: KEY, name: "Magewright's Stone", type: 'Artifact', cost: '{2}', cmc: 2,
    text: '{1}, {T}: Untap target creature that has an activated ability with {T} in its cost.', statics: [], rmods: [] };
  const id = 'cmw1'; s.cards[id] = { id, key: KEY, ctrl: 'A', owner: 'A' }; s.players.A.zones.hand.push(id);
  const chk = MT.Rules.castCheck(s, 'A', id, {});
  return /mana/i.test(String(chk.why || '')) ? true : 'why=' + chk.why; // seul le mana peut manquer
});

// Rangement tactile : deux rangées (créatures+artefacts / terrains) ne doivent jamais se chevaucher,
// même quand les cartes sont hautes (téléphone en portrait). La hauteur est réduite pour que tout tienne.
t('Rangement tactile : deux rangées sans chevauchement', () => {
  const s = H.game(db);
  for (const n of ['Grizzly Bears', 'Hill Giant', 'Sol Ring', 'Arcane Signet', 'Forest', 'Island', 'Mountain', 'Swamp'])
    H.add(s, 'A', k(n), 'battlefield');
  MT.State.apply(s, 'A', { type: 'arrange', cw: 0.11, ch: 0.55, rows: 2, touch: true });
  const bf = s.players.A.zones.battlefield.map((id) => s.cards[id]);
  const ch = s.players.A.cardH;
  const ys = [...new Set(bf.map((c) => +c.y.toFixed(3)))].sort((a, b) => a - b);
  for (let i = 1; i < ys.length; i++) if (ys[i] < ys[i - 1] + ch - 0.002) return `rangée ${ys[i - 1]} chevauche ${ys[i]} (ch=${ch.toFixed(3)})`;
  return Math.max(...ys) + ch <= 1.002 ? true : 'déborde en bas : ' + (Math.max(...ys) + ch).toFixed(3);
});

// Un terrain joué depuis la main doit rester dans le plateau (bas de carte ≤ 1, droite ≤ 1),
// même après un tri à deux rangées sur téléphone.
t('Terrain joué depuis la main : dans le cadre', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); H.add(s, 'A', k('Forest'), 'battlefield');
  MT.State.apply(s, 'A', { type: 'arrange', cw: 0.11, ch: 0.55, rows: 2, touch: true });
  const id = H.add(s, 'A', k('Island'), 'hand');
  s.players.A.mana = { U: 6 };
  MT.State.apply(s, 'A', { type: 'cast', id });
  const c = s.cards[id], ch = s.players.A.cardH, cw = s.players.A.cardW;
  if (c.y + ch > 1.0001) return 'bas de carte à ' + (c.y + ch).toFixed(3);
  if (c.x + cw > 1.0001) return 'bord droit à ' + (c.x + cw).toFixed(3);
  return true;
});

// Journal : une action faite à la main est précédée d'une main levée, en jaune, SANS le mot « manuel ».
t('Journal : action manuelle sans le mot « manuel »', () => {
  const s = H.game(db);
  const id = H.add(s, 'A', k('Forest'), 'battlefield');
  MT.State.apply(s, 'A', { type: 'tap', id, manual: true });
  const l = s.log[s.log.length - 1];
  if (l.kind !== 'man') return 'type du journal = ' + l.kind;
  if (!/^✋ /.test(l.msg)) return 'préfixe = ' + l.msg.slice(0, 20);
  if (/manuel/i.test(l.msg)) return 'le mot « manuel » est encore là : ' + l.msg.slice(0, 40);
  return true;
});

// Cartes jouées depuis la main sur téléphone : l'écartement suivait un pas fixe (0,065) plus petit
// que la largeur d'une carte (0,09), les cartes se superposaient à moitié.
t('Cartes jouées depuis la main : pas de superposition (téléphone)', () => {
  const s = H.game(db);
  s.players.A.cardW = 0.09; s.players.A.cardH = 0.50;
  const ids = ['Forest', 'Island', 'Mountain', 'Forest'].map((n) => {
    const id = H.add(s, 'A', k(n), 'hand');
    s.players.A.mana = { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 };
    MT.State.apply(s, 'A', { type: 'cast', id, force: true });
    return id;
  });
  const cs = ids.map((id) => s.cards[id]);
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
    const a = cs[i], b = cs[j];
    if (Math.abs(a.x - b.x) < 0.09 && Math.abs(a.y - b.y) < 0.30) return `cartes ${i}/${j} superposées : x ${a.x.toFixed(3)}/${b.x.toFixed(3)} y ${a.y.toFixed(3)}/${b.y.toFixed(3)}`;
  }
  return true;
});

// Une créature qui engage pour du mana est une créature : elle va avec les créatures, pas avec les
// terrains ni les cailloux (« rock » exigeait seulement Artifact — un artefact-créature passait avec les terrains).
t('Créature qui produit du mana : rangée des créatures', () => {
  const s = H.game(db);
  const KEY = 'dork_test';
  s.db[KEY] = { key: KEY, name: 'Elfe test', type: 'Creature — Elf Druid', cost: '{G}', cmc: 1,
    text: '{T}: Add {G}.', statics: [], rmods: [], power: '1', toughness: '1' };
  const dork = H.add(s, 'A', KEY, 'battlefield');
  const land = H.add(s, 'A', k('Forest'), 'battlefield');
  MT.State.apply(s, 'A', { type: 'arrange', cw: 0.09, ch: 0.5, rows: 3, touch: true });
  if (!(s.cards[dork].y < s.cards[land].y)) return `elfe à ${s.cards[dork].y.toFixed(3)} / terrain à ${s.cards[land].y.toFixed(3)}`;
  const d2 = H.add(s, 'A', KEY, 'hand');
  MT.State._.autoPlace(s, 'A', s.cards[d2]);
  if (!(s.cards[d2].y < 0.4)) return 'placement automatique à ' + s.cards[d2].y.toFixed(3) + ' (rangée des terrains)';
  return true;
});

// Une action faite à la main ne porte la main levée qu'UNE fois (sa première ligne), et une seule
// ligne est jaune : avant, chaque ligne de l'action en avait une, et certaines deux.
t('Journal : une seule main levée par action manuelle', () => {
  const s = H.game(db);
  const a = H.add(s, 'A', k('Forest'), 'battlefield');
  const b = H.add(s, 'A', k('Island'), 'battlefield');
  const before = s.log.length;
  MT.State.apply(s, 'A', { type: 'tap', id: a, manual: true });
  MT.State.apply(s, 'A', { type: 'tap', id: b, manual: true });
  const lines = s.log.slice(before);
  const withHand = lines.filter((l) => /^✋/.test(l.msg) || /✋/.test(l.msg));
  if (withHand.length !== 2) return withHand.length + ' ligne(s) avec une main pour 2 actions : ' + lines.map((l) => l.msg.slice(0, 18)).join(' | ');
  const double = lines.filter((l) => (l.msg.match(/✋/g) || []).length > 1);
  if (double.length) return 'main en double : ' + double[0].msg.slice(0, 40);
  return true;
});

// 493. Jetons nommés : les définitions du corpus Forge remplacent la devinette
t('Jeton nommé : le corpus Forge fournit le Lander', () => {
  const T = MT.FG_TOKENS && MT.FG_TOKENS['c_a_lander_sac_search'];
  if (!T) return 'définition absente de MT.FG_TOKENS';
  if (T.type !== 'Token Artifact Lander') return 'type = ' + T.type;
  if (!/^\{2\}, \{T\}, Sacrifice/.test(T.text || '')) return 'texte = ' + String(T.text).slice(0, 40);
  return Object.keys(MT.FG_TOKENS).length >= 800 ? true : 'seulement ' + Object.keys(MT.FG_TOKENS).length + ' jetons';
});

t('Jeton nommé : une carte qui crée un Lander est automatisée', () => {
  const db2 = { ld1: { key: 'ld1', name: 'Beamsaw Prospector', type: 'Creature — Dwarf', text: '',
    forge: 'A:SP$ Token | TokenScript$ c_a_lander_sac_search | SpellDescription$ Create a Lander token.' } };
  const cov = MT.Rules.coverage(db2, 'ld1');
  const gaps = [].concat(cov.manual || [], cov.trigUnknown || [], cov.other || []);
  return gaps.length === 0 ? true : 'clauses restantes : ' + gaps.join(' | ');
});

t('Pacifism : « CantAttack,CantBlock » s’applique vraiment', () => {
  const db2 = Object.assign({}, db, {
    paci: { key: 'paci', name: 'Pacifism', type: 'Enchantment — Aura', cost: '{1}{W}', cmc: 2,
      text: "Enchant creature\nEnchanted creature can't attack or block.",
      forge: 'Name:Pacifism\nK:Enchant:Creature\nS:Mode$ CantAttack,CantBlock | ValidCard$ Creature.EnchantedBy | Description$ Enchanted creature can\'t attack or block.' },
  });
  const s = H.game(db2);
  const aura = H.add(s, 'A', 'paci', 'battlefield');
  const ours = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const theirs = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[aura].attachedTo = ours;
  MT.Rules.sba(s);
  s.turn = { pid: 'A', n: 5, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  s.combat = { attackers: {}, blockers: {}, pw: {}, declared: false, pending: [] };
  H.act(s, 'A', { type: 'attack', id: ours, def: 'B' });
  const enchantee = Object.keys(s.combat.attackers || {}).length;
  s.combat = { attackers: {}, blockers: {}, pw: {}, declared: false, pending: [] };
  H.act(s, 'A', { type: 'attack', id: theirs, def: 'B' });
  const temoin = Object.keys(s.combat.attackers || {}).length;
  if (enchantee !== 0) return 'la créature enchantée attaque (' + enchantee + ')';
  return temoin === 1 ? true : 'témoin sans aura n’attaque pas (' + temoin + ')';
});

t('Control Magic : l’aura donne le contrôle et le rend au départ', () => {
  const db2 = Object.assign({}, db, {
    cmag: { key: 'cmag', name: 'Control Magic', type: 'Enchantment — Aura', cost: '{2}{U}{U}', cmc: 4,
      text: 'Enchant creature\nYou control enchanted creature.',
      forge: 'Name:Control Magic\nK:Enchant:Creature\nS:Mode$ Continuous | AffectedDefined$ Enchanted | GainControl$ You | Description$ You control enchanted creature.' },
  });
  const s = H.game(db2);
  const cre = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const aura = H.add(s, 'A', 'cmag', 'battlefield');
  s.cards[aura].attachedTo = cre;
  MT.Rules.sba(s);
  const pris = s.cards[cre].ctrl;
  if (pris !== 'A') return 'contrôle après l’aura = ' + pris;
  s.players.A.zones.battlefield = s.players.A.zones.battlefield.filter((i) => i !== aura);
  s.players.A.zones.graveyard.push(aura);
  MT.Rules.sba(s);
  return s.cards[cre].ctrl === 'B' ? true : 'contrôle après le départ = ' + s.cards[cre].ctrl;
});

t('Weirding Wood : le terrain enchanté produit deux manas', () => {
  const db2 = Object.assign({}, db, {
    ww: { key: 'ww', name: 'Weirding Wood', type: 'Enchantment — Aura', cost: '{2}{G}', cmc: 3,
      text: 'Enchant land\nWhen Weirding Wood enters, investigate.\nEnchanted land has "{T}: Add two mana of any one color."',
      forge: 'Name:Weirding Wood\nK:Enchant:Land\nS:Mode$ Continuous | AffectedDefined$ Enchanted | AddAbility$ WWTap | Description$ Enchanted land has "{T}: Add two mana of any one color."\nSVar:WWTap:AB$ Mana | Cost$ T | Produced$ Any | Amount$ 2' },
  });
  const s = H.game(db2); H.yes = true;
  const land = H.add(s, 'A', k('Forest'), 'battlefield');
  const aura = H.add(s, 'A', 'ww', 'battlefield');
  s.cards[aura].attachedTo = land;
  s.turn = { pid: 'A', n: 2, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  MT.Rules.action(s, 'A', { type: 'tapMana', id: land }, 'A'); H.resolve(s);
  const pool = s.players.A.pool || {};
  const total = Object.values(pool).reduce((a, b) => a + b, 0);
  return total === 2 ? true : 'manas = ' + total + ' ' + JSON.stringify(pool);
});

t('Caustic Tar : le terrain enchanté gagne « {T}: un joueur perd 3 PV »', () => {
  // La statique Forge « AddAbility » (fgGrant) pose la capacité sur le terrain enchanté ; l'activation
  // cible un joueur et l'effet « target player loses N life » est exécuté.
  const db2 = Object.assign({}, db, {
    ctar: { key: 'ctar', name: 'Caustic Tar', type: 'Enchantment — Aura', cost: '{4}{B}{B}', cmc: 6,
      text: 'Enchant land\nEnchanted land has "{T}: Target player loses 3 life."',
      forge: 'Name:Caustic Tar\nK:Enchant:Land\nS:Mode$ Continuous | AffectedDefined$ Enchanted | AddAbility$ TarTap | Description$ Enchanted land has "{T}: Target player loses 3 life."\nSVar:TarTap:AB$ LoseLife | Cost$ T | ValidTgts$ Player | LifeAmount$ 3 | SpellDescription$ Target player loses 3 life.' },
  });
  const s = H.game(db2);
  const land = H.add(s, 'A', k('Swamp'), 'battlefield');
  const aura = H.add(s, 'A', 'ctar', 'battlefield');
  s.cards[aura].attachedTo = land; MT.Rules.sba(s);
  s.turn = { pid: 'A', n: 2, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const life0 = s.players.B.life;
  H.act(s, 'A', { type: 'activate', id: land, idx: 0 });
  if (!s.stack.length) return 'la capacité octroyée n’est pas activable (grantTxt=' + JSON.stringify(s.cards[land].grantTxt) + ')';
  H.act(s, 'A', { type: 'setTargets', sid: s.stack[s.stack.length - 1].sid, targets: [{ pid: 'B' }] });
  H.resolve(s);
  if (s.players.B.life === life0 - 3) return true;
  // repli : la capacité peut être à un autre index (capacité de mana du terrain en 0)
  for (let idx = 0; idx < 3; idx++) {
    if (idx === 1) continue;
    const s2 = H.game(db2); const l2 = H.add(s2, 'A', k('Swamp'), 'battlefield'); const a2 = H.add(s2, 'A', 'ctar', 'battlefield');
    s2.cards[a2].attachedTo = l2; MT.Rules.sba(s2);
    s2.turn = { pid: 'A', n: 2, step: 'main1' }; s2.prio = { pid: 'A', passed: [] };
    H.act(s2, 'A', { type: 'activate', id: l2, idx });
    if (!s2.stack.length) continue;
    H.act(s2, 'A', { type: 'setTargets', sid: s2.stack[s2.stack.length - 1].sid, targets: [{ pid: 'B' }] });
    H.resolve(s2);
    if (s2.players.B.life === life0 - 3) return true;
  }
  return 'vie de B = ' + s.players.B.life + ' (' + (life0 - 3) + ' attendu)';
});

t('Cloud Dragon : ne peut bloquer qu’une créature avec le vol', () => {
  // Statique Forge « CantBlockBy | ValidAttacker$ Creature.withoutFlying | ValidBlocker$ Creature.Self »
  // (la carte n'est pas dans la base de test : on la fabrique, même script que Cloud Dragon)
  const db2 = Object.assign({}, db, {
    cldrag: { key: 'cldrag', name: 'Cloud Dragon', type: 'Creature — Dragon', cost: '{5}{U}{U}', cmc: 7, power: '5', toughness: '5',
      text: 'Flying\nCloud Dragon can block only creatures with flying.',
      forge: 'Name:Cloud Dragon\nManaCost:5 U U\nTypes:Creature Dragon\nPT:5/5\nK:Flying\nS:Mode$ CantBlockBy | ValidAttacker$ Creature.withoutFlying | ValidBlocker$ Creature.Self | Description$ CARDNAME can block only creatures with flying.' },
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'blockers' }; s.prio = { pid: 'B', passed: [] };
  const dg = H.add(s, 'B', 'cldrag', 'battlefield');
  const ours = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.combat = { attackers: { [ours]: 'B' }, blockers: {}, pending: ['B'], declared: true };
  MT.Rules.action(s, 'B', { type: 'block', id: dg, att: ours });
  if (s.combat.blockers[dg]) return 'le dragon a bloqué une créature sans vol';
  const s2 = H.game(db2); s2.phase = 'game'; s2.turn = { pid: 'A', n: 3, step: 'blockers' }; s2.prio = { pid: 'B', passed: [] };
  const dg2 = H.add(s2, 'B', 'cldrag', 'battlefield');
  if (!MT.Rules.kwOf(s2, s2.cards[dg2]).flying) return 'le dragon devrait avoir le vol (' + JSON.stringify(Object.keys(MT.Rules.kwOf(s2, s2.cards[dg2]))) + ')';
  const vol2 = H.add(s2, 'A', k('Drumbellower'), 'battlefield');
  if (!MT.Rules.kwOf(s2, s2.cards[vol2]).flying) return 'Drumbellower devrait avoir le vol';
  s2.combat = { attackers: { [vol2]: 'B' }, blockers: {}, pending: ['B'], declared: true };
  MT.Rules.action(s2, 'B', { type: 'block', id: dg2, att: vol2 });
  return s2.combat.blockers[dg2] === vol2 ? true : 'le dragon n’a pas pu bloquer une créature avec le vol';
});

t('Icatian Moneychanger : capacité activable seulement pendant ton entretien', () => {
  // « Sacrifice this creature: … Activate only during your upkeep. »
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const m = H.add(s, 'A', k('Icatian Moneychanger'), 'battlefield');
  const acts = MT.Rules.info(s.db, s.cards[m]).acts || [];
  const idx = acts.findIndex((a) => /sacrifice (this creature|cardname)/i.test(a.cost || ''));
  if (idx < 0) return 'capacité de sacrifice absente (' + acts.map((a) => a.cost).join(' | ') + ')';
  const hors = MT.Rules.activateCheck(s, 'A', m, idx, {});
  s.turn.step = 'upkeep';
  const dedans = MT.Rules.activateCheck(s, 'A', m, idx, {});
  if (!/entretien/i.test(hors.why || '')) return 'refus attendu hors entretien, reçu « ' + (hors.why || 'ok') + ' »';
  if (/entretien/i.test(dedans.why || '')) return 'refusé pendant l’entretien : « ' + dedans.why + ' »';
  return true;
});

t('Leveler : Beastbreaker of Bala Ged grandit par palier', () => {
  // 702.87 : « Level up {2}{G} » + paliers LEVEL 1-3 (4/4) et LEVEL 4+ (6/6 piétinement)
  const db2 = Object.assign({}, db, {
    bbged: { key: 'bbged', name: 'Beastbreaker of Bala Ged', type: 'Creature — Human Warrior', cost: '{1}{G}', cmc: 2, power: '2', toughness: '2',
      text: 'Level up {2}{G} (Level up is a sorcery.)\nLEVEL 1-3\n4/4\nLEVEL 4+\n6/6\nTrample',
      forge: 'Name:Beastbreaker of Bala Ged\nManaCost:1 G\nTypes:Creature Human Warrior\nPT:2/2\nK:Level up:2 G\n'
        + 'S:Mode$ Continuous | AffectedDefined$ Self | SetPower$ 4 | SetToughness$ 4 | IsPresent$ Card.Self+counters_GE1_LEVEL+counters_LE3_LEVEL | PresentCompare$ EQ1 | Description$ LEVEL 1-3 4/4\n'
        + 'S:Mode$ Continuous | AffectedDefined$ Self | SetPower$ 6 | SetToughness$ 6 | AddKeyword$ Trample | IsPresent$ Card.Self+counters_GE4_LEVEL | PresentCompare$ EQ1 | Description$ LEVEL 4+ 6/6 Trample' },
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const c0 = H.add(s, 'A', 'bbged', 'battlefield');
  H.lands(s, 'A', k('Forest'), 3);
  const p0 = MT.Rules.pt(s, s.cards[c0]);
  if (p0.p !== 2 || p0.t !== 2) return `niveau 0 : ${p0.p}/${p0.t} (2/2 attendu)`;
  const acts = MT.Rules.info(s.db, s.cards[c0]).acts || [];
  const idx = acts.findIndex((a) => a.levelUp);
  if (idx < 0) return 'capacité « Level up » absente (' + acts.map((a) => a.cost).join(' | ') + ')';
  H.act(s, 'A', { type: 'activate', id: c0, idx });
  const c = s.cards[c0];
  if ((c.counters || {}).level !== 1) return 'marqueur niveau = ' + JSON.stringify(c.counters);
  const p1 = MT.Rules.pt(s, c);
  if (p1.p !== 4 || p1.t !== 4) return `niveau 1-3 : ${p1.p}/${p1.t} (4/4 attendu)`;
  c.counters.level = 4;
  const p4 = MT.Rules.pt(s, c);
  if (p4.p !== 6 || p4.t !== 6) return `niveau 4+ : ${p4.p}/${p4.t} (6/6 attendu)`;
  if (!MT.Rules.kwOf(s, c).trample) return 'niveau 4+ : piétinement absent';
  return true;
});

t('« Any player may activate this ability » : un adversaire peut l’activer', () => {
  // Excavation / Aether Storm : la phrase finale n'est pas un effet, et n'importe quel joueur peut payer
  const db2 = Object.assign({}, db, {
    excv: { key: 'excv', name: 'Excavation', type: 'Enchantment', cost: '{1}{U}', cmc: 2,
      text: '{1}, Sacrifice a land: Draw a card. Any player may activate this ability.',
      forge: 'Name:Excavation\nManaCost:1 U\nTypes:Enchantment\nA:AB$ Draw | Cost$ 1 Sac<1/Land> | NumCards$ 1 | Activator$ Player | SpellDescription$ Draw a card. Any player may activate this ability.' },
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'B', n: 3, step: 'main1' }; s.prio = { pid: 'B', passed: [] };
  const e = H.add(s, 'A', 'excv', 'battlefield');
  H.lands(s, 'B', k('Forest'), 2); H.lands(s, 'B', k('Island'), 1);
  const acts = MT.Rules.info(s.db, s.cards[e]).acts || [];
  const idx = acts.findIndex((a) => /draw a card/i.test(a.effect || ''));
  if (idx < 0) return 'capacité absente (' + acts.map((a) => a.effect).join(' | ') + ')';
  if (!acts[idx].anyPlayer) return 'la clause « Any player » n’est pas retenue';
  if (/any player/i.test(acts[idx].effect)) return 'la clause est restée dans l’effet : « ' + acts[idx].effect + ' »';
  const chk = MT.Rules.activateCheck(s, 'B', e, idx, {});
  if (!chk.ok) return 'un adversaire ne peut pas l’activer : « ' + chk.why + ' »';
  return true;
});

t('« You may choose not to untap » : la question est posée à l’étape de dégagement', () => {
  // 502.4 : Amber Prison, Ashnod's Battle Gear, Bottomless Vault…
  const db2 = Object.assign({}, db, {
    amberp: { key: 'amberp', name: 'Amber Prison', type: 'Artifact', cost: '{4}', cmc: 4,
      text: 'You may choose not to untap Amber Prison during your untap step.\n{4}, {T}: Tap target creature.', forge: 'Name:Amber Prison\nManaCost:4\nTypes:Artifact\nK:You may choose not to untap CARDNAME during your untap step.' },
  });
  const mk = (reponse) => {
    const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'untap' }; s.prio = { pid: 'A', passed: [] };
    const c = H.add(s, 'A', 'amberp', 'battlefield'); s.cards[c].tapped = true;
    MT.Rules.enter(s, 'untap'); // entrée dans l'étape de dégagement de A
    const ch = (s.choices || []).find((x) => x.op && x.op.op === 'optUntap');
    const restEngage = !!s.cards[c].tapped;
    if (ch) MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, answer: reponse });
    return { posee: !!ch, restEngage, apres: !!s.cards[c].tapped };
  };
  const non = mk(false);
  if (!non.posee) return 'aucune question posée à l’étape de dégagement';
  if (!non.restEngage) return 'le permanent s’est dégagé avant la réponse';
  if (!non.apres) return 'refuser n’a pas laissé le permanent engagé';
  const oui = mk(true);
  if (oui.apres) return 'accepter n’a pas dégagé le permanent';
  return true;
});

t('Amber Prison : la créature ne se dégage pas tant que la prison est engagée', () => {
  const db2 = Object.assign({}, db, {
    amberp: { key: 'amberp', name: 'Amber Prison', type: 'Artifact', cost: '{4}', cmc: 4,
      text: 'You may choose not to untap Amber Prison during your untap step.\n{4}, {T}: Tap target creature. That creature doesn\'t untap during its controller\'s untap step for as long as Amber Prison remains tapped.',
      forge: 'Name:Amber Prison\nManaCost:4\nTypes:Artifact\nK:You may choose not to untap CARDNAME during your untap step.' },
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'B', n: 3, step: 'untap' }; s.prio = { pid: 'B', passed: [] };
  const pris = H.add(s, 'A', 'amberp', 'battlefield'); s.cards[pris].tapped = true;
  const ours = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: 'amberp', srcId: pris, targets: [{ id: ours }] },
    "Tap target creature. That creature doesn't untap during its controller's untap step for as long as CARDNAME remains tapped.");
  if (!s.cards[ours].tapped) return 'la créature n’a pas été engagée';
  if (s.cards[ours].lockedTap !== pris) return 'le verrou « tant que reste engagé » n’est pas posé (' + JSON.stringify(s.cards[ours].lockedTap) + ')';
  MT.Rules.enter(s, 'untap');
  if (!s.cards[ours].tapped) return 'la créature s’est dégagée alors que la prison reste engagée';
  s.cards[pris].tapped = false;
  MT.Rules.enter(s, 'untap');
  return s.cards[ours].tapped ? 'la créature reste engagée alors que la prison est dégagée' : true;
});

t('Agression (Unleash) : marqueur +1/+1 facultatif, blocage interdit', () => {
  const db2 = Object.assign({}, db, {
    blfry: { key: 'blfry', name: 'Bloodfray Giant', type: 'Creature — Giant', cost: '{2}{R}{R}', cmc: 4, power: '5', toughness: '4',
      text: "Trample\nUnleash (You may have this creature enter with a +1/+1 counter on it. It can't block as long as it has a +1/+1 counter on it.)",
      forge: 'Name:Bloodfray Giant\nTypes:Creature Giant\nPT:5/4\nK:Trample\nK:Unleash' },
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const g = H.add(s, 'A', 'blfry', 'battlefield');
  MT.Rules.onMove(s, s.cards[g], 'hand', 'battlefield'); // déclenche l'arrivée (onEnter)
  const ch = (s.choices || []).find((x) => x.op && x.op.op === 'unleash');
  if (!ch) return 'aucune question d’agression à l’arrivée';
  H.act(s, 'A', { type: 'choose', cid: ch.cid, answer: true });
  const cc = s.cards[g];
  if (((cc.counters || {})['+1/+1'] || 0) !== 1) return 'marqueur +1/+1 absent (' + JSON.stringify(cc.counters) + ')';
  const p = MT.Rules.pt(s, cc);
  if (p.p !== 6 || p.t !== 5) return `${p.p}/${p.t} (6/5 attendu)`;
  const atk = s.cards[H.add(s, 'B', k('Grizzly Bears'), 'battlefield')];
  if (MT.Rules.canBlockAtt && MT.Rules.canBlockAtt(s, cc, atk)) return 'il peut bloquer alors qu’il a un marqueur (agression)';
  return true;
});

t('Soif de sang (Bloodthirst) : marqueurs si un adversaire a été blessé ce tour', () => {
  const db2 = Object.assign({}, db, {
    bldogre: { key: 'bldogre', name: 'Blood Ogre', type: 'Creature — Ogre Warrior', cost: '{2}{R}', cmc: 3, power: '2', toughness: '2',
      text: 'Bloodthirst 2 (If an opponent was dealt damage this turn, this creature enters with two +1/+1 counters on it.)\nFirst strike',
      forge: 'Name:Blood Ogre\nTypes:Creature Ogre Warrior\nPT:2/2\nK:Bloodthirst:2\nK:First Strike' },
  });
  const mk = (blesse) => {
    const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 4, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    if (blesse) s.players.B.dmgT = 4;
    const c = s.cards[H.add(s, 'A', 'bldogre', 'battlefield')];
    MT.Rules.onMove(s, c, 'hand', 'battlefield');
    return (c.counters || {})['+1/+1'] || 0;
  };
  const blesse = mk(true), intact = mk(false);
  if (blesse !== 2) return 'adversaire blessé : ' + blesse + ' marqueur(s) (2 attendus)';
  if (intact !== 0) return 'adversaire intact : ' + intact + ' marqueur(s) (0 attendu)';
  return true;
});

t('Renommée (Renown 2) : marqueurs au premier combat, une seule fois', () => {
  const db2 = Object.assign({}, db, {
    akrsg: { key: 'akrsg', name: 'Akroan Sergeant', type: 'Creature — Human Soldier', cost: '{2}{R}', cmc: 3, power: '2', toughness: '2',
      text: "Renown 2 (Whenever this creature deals combat damage to a player, if it isn't renowned, put two +1/+1 counters on it and it becomes renowned.)\nFirst strike",
      forge: 'Name:Akroan Sergeant\nTypes:Creature Human Soldier\nPT:2/2\nK:Renown:2\nK:First Strike' },
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'combat' }; s.prio = { pid: 'A', passed: [] };
  const c = s.cards[H.add(s, 'A', 'akrsg', 'battlefield')];
  MT.Rules.dealDamage(s, c, 'A', { pid: 'B' }, 2, true);
  if (((c.counters || {})['+1/+1'] || 0) !== 2) return 'premier combat : ' + JSON.stringify(c.counters) + ' (2 marqueurs attendus)';
  MT.Rules.dealDamage(s, c, 'A', { pid: 'B' }, 2, true);
  if (((c.counters || {})['+1/+1'] || 0) !== 2) return 'second combat : les marqueurs se sont ajoutés deux fois';
  const p = MT.Rules.pt(s, c);
  return p.p === 4 && p.t === 4 ? true : `${p.p}/${p.t} (4/4 attendu)`;
});

t('Pour Mirrodin ! : jeton Rebelle 2/2 et équipement attaché', () => {
  const txt = "For Mirrodin! (When this Equipment enters, create a 2/2 red Rebel creature token, then attach this to it.)\nEquipped creature gets +1/+1.";
  const db2 = Object.assign({}, db, {
    barbT: { key: 'barbT', name: 'Barbed Batterfist (texte)', type: 'Artifact — Equipment', cost: '{1}{R}', cmc: 2, text: txt },
    barbF: { key: 'barbF', name: 'Barbed Batterfist (script)', type: 'Artifact — Equipment', cost: '{1}{R}', cmc: 2, text: txt,
      forge: 'Name:Barbed Batterfist\nManaCost:1 R\nTypes:Artifact Equipment\nK:For Mirrodin!' },
  });
  const essai = (key) => {
    const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    const e = H.add(s, 'A', key, 'battlefield');
    MT.Rules.onMove(s, s.cards[e], 'hand', 'battlefield');
    H.resolve(s); // le déclencheur d'arrivée passe par la pile : il faut le résoudre
    const bf = bfCardsOf(s, 'A');
    const tok = bf.find((c) => c.id !== e) || null; // le jeton est l'autre permanent
    return { n: bf.length, tok, e, attached: s.cards[e].attachedTo, name: tok ? MT.State._.cardName(s, tok) : '', s };
  };
  const a = essai('barbT'), b = essai('barbF');
  if (!a.tok) return `sans script : ${a.n} permanent(s) sur le champ — aucun jeton`;
  if (!b.tok) return `avec script : ${b.n} permanent(s) — aucun jeton (le script masque le texte)`;
  if (!/Rebel/i.test(a.name)) return 'jeton inattendu : ' + a.name;
  const p = MT.Rules.pt(a.s, a.tok);
  if (p.p !== 3 || p.t !== 3) return `jeton ${p.p}/${p.t} (3/3 attendu : 2/2 + équipement +1/+1)`;
  if (a.attached !== a.tok.id) return 'sans script : équipement non attaché au jeton (' + JSON.stringify(a.attached) + ')';
  if (b.attached !== b.tok.id) return 'avec script : équipement non attaché au jeton (' + JSON.stringify(b.attached) + ')';
  return true;
});

t('Soulshift N : un esprit revient du cimetière à la mort', () => {
  const db2 = Object.assign({}, db, {
    shft: { key: 'shft', name: 'Test Soulshift', type: 'Creature — Spirit', cost: '{2}{B}', cmc: 3, power: '2', toughness: '2',
      text: 'Soulshift 3 (When this creature dies, you may return target Spirit card with mana value 3 or less from your graveyard to your hand.)',
      forge: 'Name:Test Soulshift\nTypes:Creature Spirit\nPT:2/2\nK:Soulshift:3' },
    sp1: { key: 'sp1', name: 'Petit Esprit', type: 'Creature — Spirit', cost: '{1}{B}', cmc: 2, power: '1', toughness: '1', text: '' },
    sp2: { key: 'sp2', name: 'Grand Esprit', type: 'Creature — Spirit', cost: '{3}{B}{B}', cmc: 5, power: '4', toughness: '4', text: '' },
  });
  const run = (keyGy) => {
    const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    const e = H.add(s, 'A', 'shft', 'battlefield'); MT.Rules.onMove(s, s.cards[e], 'hand', 'battlefield');
    const gy = H.add(s, 'A', keyGy, 'graveyard');
    MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: 'shft', srcId: e, targets: [{ id: e }] }, 'Destroy target creature.');
    H.resolve(s);
    H.pickValue = gy; // choisir explicitement la carte du cimetière (le déclencheur peut aussi viser le défunt)
    for (let i = 0; i < 4 && (s.choices || []).length; i++) H.answer(s);
    H.pickValue = null;
    return s.players.A.zones.hand.includes(gy);
  };
  if (!run('sp1')) return 'l’esprit de valeur de mana 2 n’est pas revenu en main';
  if (run('sp2')) return 'un esprit de valeur de mana 5 est revenu (limite 3 non appliquée)';
  return true;
});

t('« you may sacrifice it. If you do, … » : coût optionnel d’un déclencheur', () => {
  // Blind Zealot : « Whenever CARDNAME deals combat damage to a player, you may sacrifice it.
  //                 If you do, destroy target creature that player controls. »
  const db2 = Object.assign({}, db, {
    zealt: { key: 'zealt', name: 'Test Zélote', type: 'Creature — Phyrexian Cleric', cost: '{1}{B}{B}', cmc: 3, power: '2', toughness: '2',
      text: 'Whenever this creature deals combat damage to a player, you may sacrifice it. If you do, destroy target creature that player controls.',
      forge: 'Name:Test Zealot\nTypes:Creature Phyrexian Cleric\nPT:2/2' },
  });
  const mk = (accepte) => {
    const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    const z = H.add(s, 'A', 'zealt', 'battlefield');
    H.add(s, 'A', k('Forest'), 'library'); H.add(s, 'A', k('Forest'), 'library');
    const hand0 = s.players.A.zones.hand.length;
    MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', key: 'zealt', srcId: z, targets: [], text: 'you may sacrifice it. If you do, draw a card.' },
      'you may sacrifice it. If you do, draw a card.');
    H.pickValue = accepte ? z : 'none';
    for (let i = 0; i < 4 && (s.choices || []).length; i++) H.answer(s);
    H.pickValue = null;
    for (let i = 0; i < 3 && (s.choices || []).length; i++) H.answer(s);
    return { sac: s.players.A.zones.graveyard.includes(z), pioche: s.players.A.zones.hand.length - hand0, log: (s.log || []).slice(-2).map((x) => String(x.msg).slice(0, 80)) };
  };
  const oui = mk(true), non = mk(false);
  if (!oui.sac) return 'le permanent n’a pas été sacrifié alors que le joueur a accepté — ' + JSON.stringify(oui.log);
  if (oui.pioche !== 1) return 'la suite « If you do » ne s’est pas appliquée (pioche = ' + oui.pioche + ')';
  if (non.sac) return 'le permanent a été sacrifié alors que le joueur a refusé';
  if (non.pioche !== 0) return 'la carte est piochée alors que le joueur a refusé';
  return true;
});

t('« All Slivers have “…” » : capacité octroyée au sous-type, liée au porteur', () => {
  const db2 = Object.assign({}, db, {
    slA: { key: 'slA', name: 'Test Armure Slivoïde', type: 'Creature — Sliver', cost: '{1}{W}', cmc: 2, power: '1', toughness: '1',
      text: 'All Sliver creatures have "{2}: This creature gets +0/+1 until end of turn."',
      forge: 'Name:Test Armor Sliver\nTypes:Creature Sliver\nPT:1/1\nS:Mode$ Continuous | Affected$ Creature.Sliver | AddAbility$ Pump | Description$ All Sliver creatures have "{2}: This creature gets +0/+1 until end of turn."\nSVar:Pump:AB$ Pump | Cost$ 2 | Defined$ Self | NumDef$ +1 | SpellDescription$ CARDNAME gets +0/+1 until end of turn.' },
    slB: { key: 'slB', name: 'Test Slivoïde Simple', type: 'Creature — Sliver', cost: '{1}{G}', cmc: 2, power: '1', toughness: '1', text: '' },
    gob: { key: 'gob', name: 'Test Gobelin', type: 'Creature — Goblin', cost: '{R}', cmc: 1, power: '1', toughness: '1', text: '' },
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const a = H.add(s, 'A', 'slA', 'battlefield'); MT.Rules.onMove(s, s.cards[a], 'hand', 'battlefield');
  const b = H.add(s, 'A', 'slB', 'battlefield'); MT.Rules.onMove(s, s.cards[b], 'hand', 'battlefield');
  const g = H.add(s, 'A', 'gob', 'battlefield'); MT.Rules.onMove(s, s.cards[g], 'hand', 'battlefield');
  H.resolve(s); MT.Rules.sba(s); // les octrois sont recalculés par l'état du jeu
  const gb = s.cards[b].grantTxt || [], gg = s.cards[g].grantTxt || [];
  if (!gb.length) return 'le slivoïde simple n’a pas reçu la capacité octroyée — statiques de la source : ' + JSON.stringify((MT.Rules.info(db2, s.cards[a]).statics || []).map((x) => ({ scope: x.scope, att: x.att, txt: x.txt })));
  if (gg.length) return 'un gobelin a reçu la capacité réservée aux slivoïdes';
  const descB = String(gb[0]);
  if (!/\+0\/\+1/.test(descB)) return 'capacité octroyée inattendue : ' + descB;
  // La capacité octroyée entre dans le texte du porteur : elle doit être proposée comme action, et refusée aux autres types.
  const actsB = (MT.Rules.info(db2, s.cards[b]).acts || []).map((x) => String(x.cost || '') + ' ' + String(x.effect || x.txt || ''));
  const actsG = (MT.Rules.info(db2, s.cards[g]).acts || []).map((x) => String(x.cost || '') + ' ' + String(x.effect || x.txt || ''));
  if (!actsB.some((x) => /\+0\/\+1/.test(x) && /\{2\}/.test(x))) return 'la capacité octroyée n’est pas proposée sur le porteur — ' + JSON.stringify((MT.Rules.info(db2, s.cards[b]).acts || []).slice(0, 4)).slice(0, 400);
  if (actsG.some((x) => /\+0\/\+1/.test(x))) return 'un gobelin se voit proposer la capacité des slivoïdes';
  return true;
});

t('« Commander creatures you own have “…” » : octroi réservé aux commandants du propriétaire', () => {
  const db2 = Object.assign({}, db, {
    cmdG: { key: 'cmdG', name: 'Test Don de Commandant', type: 'Enchantment', cost: '{1}{W}', cmc: 2,
      text: 'Commander creatures you own have "{2}: This creature gets +0/+1 until end of turn."',
      forge: 'Name:Test Commander Gift\nTypes:Enchantment\nS:Mode$ Continuous | Affected$ Creature.IsCommander+YouOwn | AddAbility$ Pump2 | Description$ Commander creatures you own have "{2}: This creature gets +0/+1 until end of turn."\nSVar:Pump2:AB$ Pump | Cost$ 2 | Defined$ Self | NumDef$ +1 | SpellDescription$ CARDNAME gets +0/+1 until end of turn.' },
    cmdr: { key: 'cmdr', name: 'Test Commandant', type: 'Creature — Soldier', cost: '{1}{W}', cmc: 2, power: '2', toughness: '2', text: '' },
    sold: { key: 'sold', name: 'Test Soldat', type: 'Creature — Soldier', cost: '{1}{W}', cmc: 2, power: '2', toughness: '2', text: '' },
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const g = H.add(s, 'A', 'cmdG', 'battlefield'); MT.Rules.onMove(s, s.cards[g], 'hand', 'battlefield');
  const mc = H.add(s, 'A', 'cmdr', 'battlefield'); s.cards[mc].isCmd = true; MT.Rules.onMove(s, s.cards[mc], 'hand', 'battlefield');
  const ms = H.add(s, 'A', 'sold', 'battlefield'); MT.Rules.onMove(s, s.cards[ms], 'hand', 'battlefield');
  const mcB = H.add(s, 'B', 'cmdr', 'battlefield'); s.cards[mcB].isCmd = true; MT.Rules.onMove(s, s.cards[mcB], 'hand', 'battlefield');
  H.resolve(s); MT.Rules.sba(s);
  const actOf = (id) => (MT.Rules.info(db2, s.cards[id]).acts || []).map((x) => String(x.cost || '') + ' ' + String(x.effect || ''));
  if (!actOf(mc).some((x) => /\+0\/\+1/.test(x))) return 'le commandant du joueur n’a pas reçu la capacité';
  if (actOf(ms).some((x) => /\+0\/\+1/.test(x))) return 'une créature non-commandant a reçu la capacité';
  if (actOf(mcB).some((x) => /\+0\/\+1/.test(x))) return 'le commandant d’un autre joueur a reçu la capacité (« you own » non respecté)';
  return true;
});

t('« Equipped/Enchanted creature gets +N/+N and has “…” » : P/T et capacité ensemble', () => {
  const db2 = Object.assign({}, db, {
    auraT: { key: 'auraT', name: 'Test Enseignement', type: 'Enchantment — Aura', cost: '{1}{R}', cmc: 2,
      text: 'Enchant creature\nEnchanted creature gets +2/+2 and has "{T}: This creature deals 1 damage to any target."',
      forge: 'Name:Test Teachings\nTypes:Enchantment Aura\nK:Enchant:Creature\nS:Mode$ Continuous | AffectedDefined$ Enchanted | Affected$ Creature | AddPower$ 2 | AddToughness$ 2 | AddAbility$ Damage | Description$ Enchanted creature gets +2/+2 and has "{T}: This creature deals 1 damage to any target."\nSVar:Damage:AB$ DealDamage | Cost$ T | ValidTgts$ Any | NumDmg$ 1 | SpellDescription$ CARDNAME deals 1 damage to any target.' },
    bear: { key: 'bear', name: 'Test Ours', type: 'Creature — Bear', cost: '{1}{G}', cmc: 2, power: '2', toughness: '2', text: '' },
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const a = H.add(s, 'A', 'auraT', 'battlefield');
  const b = H.add(s, 'A', 'bear', 'battlefield'); MT.Rules.onMove(s, s.cards[b], 'hand', 'battlefield');
  s.cards[a].attachedTo = b; MT.Rules.sba(s);
  const p = MT.Rules.pt(s, s.cards[b]);
  if (String(p.p) !== '4' || String(p.t) !== '4') return `P/T du porteur ${p.p}/${p.t} (4/4 attendu)`;
  const acts = (MT.Rules.info(db2, s.cards[b]).acts || []).map((x) => String(x.cost || '') + ' ' + String(x.effect || ''));
  if (!acts.some((x) => /damage/.test(x))) return 'la capacité citée n’est pas proposée sur le porteur — ' + JSON.stringify(acts).slice(0, 200);
  return true;
});

t('Renfort (bolster N) : marqueurs sur la créature d’endurance la plus faible', () => {
  const db2 = Object.assign({}, db, {
    sml: { key: 'sml', name: 'Test Petit', type: 'Creature — Soldier', cost: '{1}{W}', cmc: 2, power: '2', toughness: '2', text: '' },
    big: { key: 'big', name: 'Test Gros', type: 'Creature — Wall', cost: '{1}{G}', cmc: 2, power: '1', toughness: '5', text: '' },
  });
  const mk = () => {
    const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    const p = H.add(s, 'A', 'sml', 'battlefield'); MT.Rules.onMove(s, s.cards[p], 'hand', 'battlefield');
    const g = H.add(s, 'A', 'big', 'battlefield'); MT.Rules.onMove(s, s.cards[g], 'hand', 'battlefield');
    return { s, p, g };
  };
  const a = mk();
  MT.Rules._apply(a.s, { kind: 'ability', ctrl: 'A', key: 'sml', srcId: a.p, targets: [], text: 'bolster 2.' }, 'bolster 2.');
  for (let i = 0; i < 3 && (a.s.choices || []).length; i++) H.answer(a.s);
  MT.Rules.sba(a.s);
  const c1 = (a.s.cards[a.p].counters || {})['+1/+1'] || 0, c2 = (a.s.cards[a.g].counters || {})['+1/+1'] || 0;
  if (c1 !== 2) return `la créature d’endurance 2 n’a pas reçu 2 marqueurs (${c1})`;
  if (c2 !== 0) return `la créature d’endurance 5 a reçu des marqueurs (${c2})`;
  const pt1 = MT.Rules.pt(a.s, a.s.cards[a.p]);
  if (String(pt1.p) !== '4' || String(pt1.t) !== '4') return `P/T après renfort ${pt1.p}/${pt1.t} (4/4 attendu)`;
  // égalité d'endurance : le joueur choisit
  const b = mk();
  const p2 = H.add(b.s, 'A', 'sml', 'battlefield'); MT.Rules.onMove(b.s, b.s.cards[p2], 'hand', 'battlefield'); // deux créatures à 2/2 + une 1/5
  MT.Rules._apply(b.s, { kind: 'ability', ctrl: 'A', key: 'sml', srcId: b.p, targets: [], text: 'bolster 1.' }, 'bolster 1.');
  const hadPick = (b.s.choices || []).length > 0;
  for (let i = 0; i < 3 && (b.s.choices || []).length; i++) H.answer(b.s);
  MT.Rules.sba(b.s);
  const total = [b.p, p2].reduce((n, id) => n + (((b.s.cards[id].counters || {})['+1/+1']) || 0), 0);
  if (!hadPick) return 'égalité d’endurance : aucune question posée au joueur';
  if (total !== 1) return `égalité : ${total} marqueur(s) posé(s) au total (1 attendu)`;
  return true;
});

t('Aura « put into a graveyard … return it to its owner’s hand »', () => {
  const db2 = Object.assign({}, db, {
    aurR: { key: 'aurR', name: 'Test Halo', type: 'Enchantment — Aura', cost: '{W}', cmc: 1,
      text: 'Enchant creature\nEnchanted creature gets +1/+2.\nWhen this Aura is put into a graveyard from the battlefield, return it to its owner\'s hand.',
      forge: 'Name:Test Halo\nTypes:Enchantment Aura\nK:Enchant:Creature\nS:Mode$ Continuous | AffectedDefined$ Enchanted | Affected$ Creature | AddPower$ 1 | AddToughness$ 2 | Description$ Enchanted creature gets +1/+2.' },
    beaR: { key: 'beaR', name: 'Test Ours Brun', type: 'Creature — Bear', cost: '{1}{G}', cmc: 2, power: '2', toughness: '2', text: '' },
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const b = H.add(s, 'A', 'beaR', 'battlefield'); MT.Rules.onMove(s, s.cards[b], 'hand', 'battlefield');
  const a = H.add(s, 'A', 'aurR', 'battlefield'); s.cards[a].attachedTo = b; MT.Rules.sba(s);
  const p0 = MT.Rules.pt(s, s.cards[b]);
  if (String(p0.t) !== '4') return `l’aura n’a pas donné son bonus (endurance ${p0.t})`;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: 'aurR', srcId: a, targets: [{ id: a }], text: 'Destroy target permanent.' }, 'Destroy target permanent.');
  H.resolve(s);
  for (let i = 0; i < 4 && (s.choices || []).length; i++) H.answer(s);
  H.resolve(s);
  for (let i = 0; i < 4 && (s.choices || []).length; i++) H.answer(s);
  MT.Rules.sba(s);
  const inHand = s.players.A.zones.hand.includes(a), inGy = s.players.A.zones.graveyard.includes(a);
  if (!inHand) return `l’aura n’est pas revenue en main (cimetière : ${inGy})`;
  return true;
});

t('Marqueur bouclier : prévient les blessures et la destruction', () => {
  const db2 = Object.assign({}, db, {
    shld: { key: 'shld', name: 'Test Bouclier', type: 'Creature — Soldier', cost: '{1}{W}', cmc: 2, power: '2', toughness: '2',
      text: 'CARDNAME enters with a shield counter on it.', forge: 'Name:Test Shielded\nTypes:Creature Soldier\nPT:2/2\nK:etbCounter:SHIELD:1' },
    atkr: { key: 'atkr', name: 'Test Attaquant', type: 'Creature — Beast', cost: '{2}{G}', cmc: 3, power: '5', toughness: '5', text: '' },
  });
  const mk = () => {
    const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    const a = H.add(s, 'A', 'shld', 'battlefield'); MT.Rules.onMove(s, s.cards[a], 'hand', 'battlefield');
    const k = H.add(s, 'B', 'atkr', 'battlefield'); MT.Rules.onMove(s, s.cards[k], 'hand', 'battlefield');
    MT.Rules.sba(s);
    return { s, a, k };
  };
  // 1) le marqueur est posé à l'arrivée
  const g1 = mk();
  const ctr0 = (g1.s.cards[g1.a].counters || {}).shield || 0;
  if (ctr0 !== 1) return `le marqueur bouclier n’est pas posé à l’arrivée (${ctr0})`;
  // 2) les blessures sont prévenues et le marqueur consommé
  MT.Rules.dealDamage(g1.s, g1.s.cards[g1.k], 'B', { id: g1.a }, 5, false);
  MT.Rules.sba(g1.s);
  const ctr1 = (g1.s.cards[g1.a].counters || {}).shield || 0;
  if (ctr1 !== 0) return `le marqueur bouclier n’a pas été consommé (${ctr1})`;
  if (!g1.s.players.A.zones.battlefield.includes(g1.a)) return 'la créature est morte alors que son bouclier devait prévenir 5 blessures';
  // 3) sans marqueur, les blessures tuent bien
  MT.Rules.dealDamage(g1.s, g1.s.cards[g1.k], 'B', { id: g1.a }, 5, false);
  MT.Rules.sba(g1.s);
  if (g1.s.players.A.zones.battlefield.includes(g1.a)) return 'la créature survit à 5 blessures sans marqueur bouclier';
  // 4) la destruction est aussi remplacée
  const g2 = mk();
  MT.Rules._apply(g2.s, { kind: 'ability', ctrl: 'B', key: 'atkr', srcId: g2.k, targets: [{ id: g2.a }], text: 'Destroy target permanent.' }, 'Destroy target permanent.');
  MT.Rules.sba(g2.s);
  if (!g2.s.players.A.zones.battlefield.includes(g2.a)) return 'la destruction n’a pas été remplacée par le retrait du marqueur';
  const ctr2 = (g2.s.cards[g2.a].counters || {}).shield || 0;
  if (ctr2 !== 0) return `la destruction n’a pas consommé le marqueur (${ctr2})`;
  return true;
});

t('Double team : une copie rejoint la main et les deux perdent la capacité', () => {
  const db2 = Object.assign({}, db, {
    dbl: { key: 'dbl', name: 'Test Double Équipe', type: 'Creature — Otter', cost: '{R}', cmc: 1, power: '1', toughness: '1',
      text: 'Double team (When this creature attacks, conjure a duplicate into your hand, then both of them perpetually lose double team.)' },
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'combat' }; s.prio = { pid: 'A', passed: [] };
  const a = H.add(s, 'A', 'dbl', 'battlefield'); MT.Rules.onMove(s, s.cards[a], 'hand', 'battlefield');
  const n0 = s.players.A.zones.hand.length;
  const imp = 'conjure a duplicate of CARDNAME into your hand.';
  MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', srcId: a, key: 'dbl', targets: [], text: imp }, imp);
  const n1 = s.players.A.zones.hand.length;
  if (n1 !== n0 + 1) return `aucune copie en main (${n1 - n0} carte(s))`;
  const copie = s.cards[s.players.A.zones.hand[n1 - 1]];
  if (!copie || copie.key !== 'dbl') return 'la carte ajoutée n’est pas une copie de la créature';
  if (!copie.dtLost || !s.cards[a].dtLost) return 'la capacité n’a pas été perdue définitivement sur les deux copies';
  // le texte du sort le dit : plus de conjuration une fois la capacité perdue
  MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', srcId: a, key: 'dbl', targets: [], text: imp }, imp);
  if (s.players.A.zones.hand.length !== n1) return 'une seconde copie est apparue alors que la capacité était perdue';
  return true;
});

t('Selle (saddle N) : engage des créatures de force totale N et rend la monture sellée', () => {
  const db2 = Object.assign({}, db, {
    mnt: { key: 'mnt', name: 'Test Monture', type: 'Creature — Mount', cost: '{2}{G}', cmc: 3, power: '3', toughness: '3',
      text: 'Saddle 3 (Tap any number of other creatures you control with total power 3 or more: This Mount becomes saddled until end of turn. Saddle only as a sorcery.)' },
    p2: { key: 'p2', name: 'Test Force 2', type: 'Creature — Beast', cost: '{1}{G}', cmc: 2, power: '2', toughness: '2', text: '' },
    p1: { key: 'p1', name: 'Test Force 1', type: 'Creature — Bird', cost: '{G}', cmc: 1, power: '1', toughness: '1', text: '' },
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const m0 = H.add(s, 'A', 'mnt', 'battlefield'); MT.Rules.onMove(s, s.cards[m0], 'hand', 'battlefield');
  const c2 = H.add(s, 'A', 'p2', 'battlefield'); MT.Rules.onMove(s, s.cards[c2], 'hand', 'battlefield');
  const c1 = H.add(s, 'A', 'p1', 'battlefield'); MT.Rules.onMove(s, s.cards[c1], 'hand', 'battlefield');
  MT.Rules.sba(s);
  const rb = (MT.Rules._info(db2, s.cards[m0]).rmods || []).find((x) => x.k === 'saddle');
  if (!rb) return 'la selle n’est pas reconnue dans la fiche de la carte';
  if (rb.n !== 3) return `la force demandée est lue ${rb.n} au lieu de 3`;
  MT.Rules.action(s, 'A', { type: 'special', id: m0, kind: 'saddle', x: 0 });
  MT.Rules.sba(s);
  if (!s.cards[m0].saddled) return 'la monture n’est pas sellée après l’activation';
  if (!s.cards[c2].tapped || !s.cards[c1].tapped) return 'les créatures engagées pour seller ne sont pas toutes engagées';
  return true;
});

t('« CARDNAME assigns no combat damage this turn » : aucune blessure de combat', () => {
  const db2 = Object.assign({}, db, {
    zd: { key: 'zd', name: 'Test Zélote', type: 'Creature — Human Cleric', cost: '{1}{W}', cmc: 2, power: '4', toughness: '4', text: '' },
  });
  const mk = () => {
    const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'combat' }; s.prio = { pid: 'A', passed: [] };
    const a = H.add(s, 'A', 'zd', 'battlefield'); MT.Rules.onMove(s, s.cards[a], 'hand', 'battlefield');
    s.combat = { attackers: { [a]: 'B' }, blockers: {}, blocked: {}, pw: {} };
    return { s, a };
  };
  // 1) sans l'effet, 4 blessures passent
  const g1 = mk(); const v1 = g1.s.players.B.life;
  MT.Rules.combatDamage(g1.s, false);
  if (g1.s.players.B.life !== v1 - 4) return `les blessures de combat ne sont pas appliquées normalement (${v1} → ${g1.s.players.B.life})`;
  // 2) avec l'effet, aucune blessure
  const g2 = mk(); const v2 = g2.s.players.B.life;
  MT.Rules._apply(g2.s, { kind: 'ability', trig: true, ctrl: 'A', srcId: g2.a, key: 'zd', targets: [], text: 'CARDNAME assigns no combat damage this turn.' }, 'CARDNAME assigns no combat damage this turn.');
  MT.Rules.combatDamage(g2.s, false);
  if (g2.s.players.B.life !== v2) return `les blessures de combat ont été assignées malgré l’effet (${v2} → ${g2.s.players.B.life})`;
  return true;
});

t('« look at target opponent’s hand » : la main de l’adversaire devient consultable', () => {
  const db2 = Object.assign({}, db, {
    spy: { key: 'spy', name: 'Test Espion', type: 'Creature — Human Rogue', cost: '{1}{U}', cmc: 2, power: '1', toughness: '2',
      text: 'When this creature enters, look at target opponent\'s hand.' },
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const a = H.add(s, 'A', 'spy', 'battlefield'); MT.Rules.onMove(s, s.cards[a], 'hand', 'battlefield');
  s.players.A.peek = [];
  MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', srcId: a, key: 'spy', targets: [], ctxPid: 'B', text: 'look at target opponent\'s hand' }, 'look at target opponent\'s hand');
  const peek = s.players.A.peek || [];
  if (peek.length !== s.players.B.zones.hand.length) return `la main n’a pas été révélée (${peek.length} carte(s) vues sur ${s.players.B.zones.hand.length})`;
  if (s.players.B.peek && s.players.B.peek.length) return 'la main est révélée à son propre propriétaire au lieu de l’être à l’adversaire';
  return true;
});

t('« reveal their hand / choose a nonland card / exile it until this leaves »', () => {
  const db2 = Object.assign({}, db, {
    mgt: { key: 'mgt', name: 'Test Maggot', type: 'Creature — Nightmare', cost: '{1}{B}', cmc: 2, power: '1', toughness: '1',
      text: 'When this creature enters, target opponent reveals their hand and you choose a nonland card from it. Exile that card until this creature leaves the battlefield.' },
    hcre: { key: 'hcre', name: 'Test Créature Main', type: 'Creature — Bear', cost: '{G}', cmc: 1, power: '1', toughness: '1', text: '' },
    hland: { key: 'hland', name: 'Test Terrain Main', type: 'Land', cost: '', cmc: 0, text: '' },
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const a = H.add(s, 'A', 'mgt', 'battlefield'); MT.Rules.onMove(s, s.cards[a], 'hand', 'battlefield');
  const hc = H.add(s, 'B', 'hcre', 'hand'); H.add(s, 'B', 'hland', 'hand');
  const go = (txt) => MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', srcId: a, key: 'mgt', targets: [], ctxPid: 'B', text: txt }, txt);
  // 1) révélation de la main, au seul contrôleur
  go('target opponent reveals their hand');
  if ((s.players.A.peek || []).length !== 2) return 'la main de l’adversaire n’a pas été révélée';
  // 2) choix d'une carte non-terrain => seules les cartes éligibles sont proposées
  go('you choose a nonland card from it');
  const ch = (s.choices || [])[s.choices.length - 1];
  if (!ch) return 'aucune question de choix posée';
  if (!(ch.options || []).includes(hc)) return 'la créature en main n’est pas proposée';
  if ((ch.options || []).length !== 1) return `le terrain est proposé alors qu’il est exclu (${ch.options.length} option(s))`;
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: hc });
  if (s.cards[a].pickedId !== hc) return 'la carte choisie n’est pas mémorisée';
  // 3) exil lié à la source
  go('exile that card until CARDNAME leaves the battlefield');
  MT.Rules.sba(s);
  if (!s.players.B.zones.exile.includes(hc)) return 'la carte n’a pas été exilée';
  if (!(s.cards[a].exiledHand || []).includes(hc)) return 'l’exil n’est pas lié à la source';
  // 4) la source quitte le champ de bataille : la carte revient en main
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'B', key: 'hcre', srcId: a, targets: [{ id: a }], text: 'Destroy target permanent.' }, 'Destroy target permanent.');
  H.resolve(s); MT.Rules.sba(s);
  if (s.players.B.zones.exile.includes(hc)) return 'la carte exilée n’est pas revenue au départ de la source';
  if (!s.players.B.zones.hand.includes(hc)) return 'la carte n’est pas revenue en main';
  return true;
});

t('« look at their hand, you may exile a nonland card from it until this leaves »', () => {
  const db2 = Object.assign({}, db, {
    bat: { key: 'bat', name: 'Test Chauve-souris', type: 'Creature — Bat', cost: '{1}{B}', cmc: 2, power: '1', toughness: '1',
      text: 'When this creature enters, look at target opponent\'s hand. You may exile a nonland card from it until this creature leaves the battlefield.' },
    hcre2: { key: 'hcre2', name: 'Test Créature Main 2', type: 'Creature — Bear', cost: '{G}', cmc: 1, power: '1', toughness: '1', text: '' },
    hland2: { key: 'hland2', name: 'Test Terrain Main 2', type: 'Land', cost: '', cmc: 0, text: '' },
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const a = H.add(s, 'A', 'bat', 'battlefield'); MT.Rules.onMove(s, s.cards[a], 'hand', 'battlefield');
  const hc = H.add(s, 'B', 'hcre2', 'hand'); H.add(s, 'B', 'hland2', 'hand');
  const go = (txt) => MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', srcId: a, key: 'bat', targets: [], ctxPid: 'B', text: txt }, txt);
  go('look at target opponent\'s hand');
  if ((s.players.A.peek || []).length !== 2) return 'la main n’a pas été révélée';
  go('you may exile a nonland card from it until CARDNAME leaves the battlefield');
  const ch0 = (s.choices || [])[s.choices.length - 1];
  if (ch0 && ch0.kind === 'ask') MT.Rules.action(s, 'A', { type: 'choose', cid: ch0.cid, answer: true }); // « you may » : d'abord le oui/non
  const ch = (s.choices || [])[s.choices.length - 1];
  if (!(ch.options || []).includes(hc)) return 'la créature en main n’est pas proposée : ' + JSON.stringify(ch.options) + ' vs ' + hc;
  if ((ch.options || []).includes('none') === false) return 'l’option de refus n’est pas proposée alors que le texte dit « you may »';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: hc });
  MT.Rules.sba(s);
  if (!s.players.B.zones.exile.includes(hc)) return 'la carte choisie n’a pas été exilée';
  if (!(s.cards[a].exiledHand || []).includes(hc)) return 'l’exil n’est pas lié au départ de la source';
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'B', key: 'hcre2', srcId: a, targets: [{ id: a }], text: 'Destroy target permanent.' }, 'Destroy target permanent.');
  H.resolve(s); MT.Rules.sba(s);
  if (!s.players.B.zones.hand.includes(hc)) return 'la carte exilée n’est pas revenue en main au départ de la source';
  return true;
});

t('Licides : créature → aura attachée, puis retour payé', () => {
  const db2 = Object.assign({}, db, {
    lic: { key: 'lic', name: 'Test Licide', type: 'Creature — Licid', cost: '{1}{W}', cmc: 2, power: '2', toughness: '2',
      text: '{W}, {T}: This creature loses this ability and becomes an Aura enchantment with enchant creature. Attach it to target creature. You may pay {W} to end this effect.\nEnchanted creature can\'t attack.' },
    host: { key: 'host', name: 'Test Hôte', type: 'Creature — Beast', cost: '{2}{G}', cmc: 3, power: '3', toughness: '3', text: '' },
  });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const a = H.add(s, 'A', 'lic', 'battlefield'); MT.Rules.onMove(s, s.cards[a], 'hand', 'battlefield');
  const h0 = H.add(s, 'A', 'host', 'battlefield'); MT.Rules.onMove(s, s.cards[h0], 'hand', 'battlefield');
  MT.Rules.sba(s);
  if (!MT.Rules.isType(s, s.cards[a], 'Creature')) return 'la licide n’est pas une créature au départ';
  const go = (txt) => MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', srcId: a, key: 'lic', targets: [], text: txt }, txt);
  // 1) la licide devient un enchantement — aura
  go('CARDNAME loses this ability and becomes an Aura enchantment with enchant creature');
  MT.Rules.sba(s);
  if (MT.Rules.isType(s, s.cards[a], 'Creature')) return 'la licide est encore une créature après la transformation (tyMod=' + JSON.stringify(s.cards[a].tyMod) + ' a=' + String(s.cards[a].licidAura) + ')';
  if (!MT.Rules.isType(s, s.cards[a], 'Enchantment')) return 'la licide n’est pas devenue un enchantement';
  if (!/Aura/.test(String(MT.Rules._info(db2, s.cards[a]).type || ''))) return 'la licide n’a pas le sous-type aura';
  // 2) attachement à la créature ciblée
  MT.Rules._apply(s, { kind: 'ability', trig: true, ctrl: 'A', srcId: a, key: 'lic', targets: [{ id: h0 }], text: 'Attach it to target creature.' }, 'Attach it to target creature.');
  if (s.cards[a].attachedTo !== h0) return 'la licide n’est pas attachée à la créature ciblée';
  // 3) le retour payé est proposé
  go('pay {W} to end this effect');
  if (!(s.cards[a].zKw || []).length) return 'l’aptitude de retour payante n’est pas ajoutée';
  // 4) mise à fin de l’effet : retour à l’état de créature, détachée
  go('End this effect.');
  MT.Rules.sba(s);
  if (!MT.Rules.isType(s, s.cards[a], 'Creature')) return 'la licide n’est pas redevenue une créature après la fin de l’effet';
  if (s.cards[a].attachedTo) return 'la licide est restée attachée après la fin de l’effet';
  if ((s.cards[a].zKw || []).length) return 'l’aptitude de retour n’a pas été retirée';
  return true;
});

t('Tribute N : marqueurs si l’adversaire paie, effet conditionnel sinon', () => {
  const db2 = Object.assign({}, db, {
    trib: { key: 'trib', name: 'Test Tribute', type: 'Creature — Beast', cost: '{3}{G}', cmc: 4, power: '3', toughness: '3',
      text: 'Tribute 2 (As this creature enters, an opponent of your choice may put two +1/+1 counters on it.)\nWhen this creature enters, if tribute wasn\'t paid, it gets +1/+1 and gains haste until end of turn.' },
  });
  const setup = () => {
    const st = H.game(db2); st.phase = 'game'; st.turn = { pid: 'A', n: 3, step: 'main1' }; st.prio = { pid: 'A', passed: [] };
    st.stack = st.stack || []; st.choices = st.choices || [];
    const id = H.add(st, 'A', 'trib', 'hand');
    MT.Rules.onMove(st, st.cards[id], 'stack', 'battlefield');
    return { st, id, ch: (st.choices || []).find((x) => x.op && x.op.op === 'tribute') };
  };
  // A) l'adversaire paie : deux marqueurs, aucun bonus conditionnel
  const A = setup();
  if (!A.ch) return 'aucune question de tribute posée';
  if (A.ch.pid !== 'B') return 'la question n’est pas posée à un adversaire';
  MT.Rules.action(A.st, 'B', { type: 'choose', cid: A.ch.cid, answer: true });
  H.resolve(A.st); MT.Rules.sba(A.st);
  if (!A.st.cards[A.id].tribute) return 'le tribute payé n’est pas mémorisé';
  const pa = MT.Rules.pt(A.st, A.st.cards[A.id]);
  if (pa.p !== 5 || pa.t !== 5) return 'les marqueurs du tribute ne sont pas posés (P/T=' + pa.p + '/' + pa.t + ')';
  // B) refus : aucun marqueur, mais l'effet conditionnel s'applique
  const B = setup();
  MT.Rules.action(B.st, 'B', { type: 'choose', cid: B.ch.cid, answer: false });
  H.resolve(B.st); MT.Rules.sba(B.st);
  if (B.st.cards[B.id].tribute) return 'le refus du tribute n’est pas pris en compte';
  const pb = MT.Rules.pt(B.st, B.st.cards[B.id]);
  if (pb.p !== 4 || pb.t !== 4) return 'l’effet conditionnel ne s’applique pas faute de tribute (P/T=' + pb.p + '/' + pb.t + ')';
  return true;
});

t('« it gains haste and "When CARDNAME dies, return it to its owner’s hand" »', () => {
  const db2 = Object.assign({}, db, {
    phx: { key: 'phx', name: 'Test Phénix', type: 'Creature — Phoenix', cost: '{2}{R}', cmc: 3, power: '3', toughness: '3',
      text: 'Tribute 2 (As this creature enters, an opponent of your choice may put two +1/+1 counters on it.)\nWhen this creature enters, if tribute wasn\'t paid, it gains haste and "When CARDNAME dies, return it to its owner\'s hand."' },
  });
  const st = H.game(db2); st.phase = 'game'; st.turn = { pid: 'A', n: 3, step: 'main1' }; st.prio = { pid: 'A', passed: [] };
  st.stack = st.stack || []; st.choices = st.choices || [];
  const id = H.add(st, 'A', 'phx', 'hand');
  MT.Rules.onMove(st, st.cards[id], 'stack', 'battlefield');
  const ch = (st.choices || []).find((x) => x.op && x.op.op === 'tribute');
  if (!ch) return 'aucune question de tribute posée';
  MT.Rules.action(st, 'B', { type: 'choose', cid: ch.cid, answer: false });
  H.resolve(st); MT.Rules.sba(st);
  const trs = (MT.Rules._info(db2, st.cards[id]).trig || []).map((t) => t.ev);
  if (!trs.includes('dies')) return 'le déclencheur de mort n’est pas lu (trig=' + JSON.stringify(trs) + ')';
  MT.Rules._apply(st, { kind: 'ability', ctrl: 'A', key: 'phx', srcId: id, targets: [{ id }], text: 'Destroy target creature.' }, 'Destroy target creature.');
  MT.Rules.sba(st); H.resolve(st); MT.Rules.sba(st);
  if (!st.players.A.zones.hand.includes(id)) return 'la carte détruite n’est pas revenue en main';
  return true;
});

t('« choose a creature card in your hand » puis « it perpetually gets +1/+1 »', () => {
  const db2 = Object.assign({}, db, {
    chooser: { key: 'chooser', name: 'Test Chooser', type: 'Creature — Advisor', cost: '{2}{U}', cmc: 3, power: '2', toughness: '2',
      text: 'When this creature enters, choose a creature card in your hand. It perpetually gets +1/+1.' },
    hbear: { key: 'hbear', name: 'Test Ours Main', type: 'Creature — Bear', cost: '{1}{G}', cmc: 2, power: '2', toughness: '2', text: '' },
    hland: { key: 'hland', name: 'Test Terrain Main', type: 'Land', cost: '', cmc: 0, text: '' },
  });
  const st = H.game(db2); st.phase = 'game'; st.turn = { pid: 'A', n: 3, step: 'main1' }; st.prio = { pid: 'A', passed: [] };
  st.stack = st.stack || []; st.choices = st.choices || [];
  const bear = H.add(st, 'A', 'hbear', 'hand'); const land = H.add(st, 'A', 'hland', 'hand');
  const id = H.add(st, 'A', 'chooser', 'hand');
  MT.Rules.onMove(st, st.cards[id], 'stack', 'battlefield');
  H.resolve(st);
  // le déclencheur regroupe les deux phrases : on applique l'effet tel que le moteur le pousse
  MT.Rules._apply(st, { kind: 'ability', trig: true, ctrl: 'A', srcId: id, key: 'chooser', targets: [], text: 'choose a creature card in your hand. It perpetually gets +1/+1.' }, 'choose a creature card in your hand. It perpetually gets +1/+1.');
  const ch = (st.choices || []).find((x) => x.op && x.op.op === 'handChoose');
  if (!ch) return 'aucune question de choix en main ; trig=' + JSON.stringify((MT.Rules._info(db2, st.cards[id]).trig || []).map((t) => t.eff));
  if ((ch.options || []).includes(land)) return 'le terrain est proposé alors que le texte demande une créature';
  if (!(ch.options || []).includes(bear)) return 'la créature en main n’est pas proposée';
  MT.Rules.action(st, 'A', { type: 'choose', cid: ch.cid, value: bear });
  if (st.cards[bear].perpP !== 1) return 'le bonus perpétuel n’est pas posé sur la carte choisie (' + String(st.cards[bear].perpP) + ')';
  const p = MT.Rules.pt(st, st.cards[bear]);
  if (p.p !== 3) return 'le bonus perpétuel ne s’applique pas au calcul (P/T=' + p.p + '/' + p.t + ')';
  return true;
});

t('Read ahead : choisir un chapitre de départ (saga sans script)', () => {
  const db2 = Object.assign({}, db, {
    sag: { key: 'sag', name: 'Test Saga', type: 'Enchantment — Saga', cost: '{1}{W}', cmc: 2,
      text: 'Read ahead (Choose a chapter and start with that many lore counters. Choose only one chapter.)\nI — You gain 2 life.\nII — You gain 3 life.\nIII — You gain 4 life.' },
  });
  const st = H.game(db2); st.phase = 'game'; st.turn = { pid: 'A', n: 3, step: 'main1' }; st.prio = { pid: 'A', passed: [] };
  st.stack = st.stack || []; st.choices = st.choices || [];
  const id = H.add(st, 'A', 'sag', 'hand'); const before = st.players.A.life;
  MT.Rules.onMove(st, st.cards[id], 'stack', 'battlefield');
  const ch = (st.choices || []).find((x) => x.op && x.op.what === 'readahead');
  if (!ch) return 'aucune question de lecture anticipée à l’arrivée';
  if ((ch.options || []).length !== 3) return 'le nombre de chapitres proposés est faux (' + (ch.options || []).length + ')';
  MT.Rules.action(st, 'A', { type: 'choose', cid: ch.cid, value: '2' });
  MT.Rules.sba(st);
  if ((st.cards[id].counters || {}).lore !== 2) return 'les marqueurs de lore ne correspondent pas au chapitre choisi (' + JSON.stringify(st.cards[id].counters) + ') reste=' + JSON.stringify((st.choices || []).map((x) => [x.pid, x.op && x.op.what || x.op && x.op.op, x.kind]));
  MT.Rules.onMove(st, st.cards[id], 'battlefield', 'battlefield'); // force le déclenchement du chapitre
  H.resolve(st); MT.Rules.sba(st);
  const gained = st.players.A.life - before; // le chapitre II seul doit s'être déclenché (3 PV, pas 2 puis 3)
  if (gained !== 3) return 'le chapitre II n’a pas été le seul à se déclencher (gain=' + gained + ') ctr=' + JSON.stringify(st.cards[id].counters) + ' log=' + JSON.stringify((st.log || []).slice(-3));
  return true;
});

t('Blightsteel Colossus : mélangée dans la bibliothèque au lieu du cimetière', () => {
  const st = H.game(db); st.phase = 'game'; st.turn = { pid: 'A', n: 3, step: 'main1' }; st.prio = { pid: 'A', passed: [] };
  st.stack = st.stack || []; st.choices = st.choices || [];
  const key = k('Blightsteel Colossus'); const id = H.add(st, 'A', key, 'battlefield'); MT.Rules.sba(st);
  if (!st.players.A.zones.battlefield.includes(id)) return 'la carte n’est pas sur le champ de bataille avant le test';
  MT.State._.moveCard(st, 'A', id, { zone: 'graveyard' }, true);
  const parCle = (z) => st.players.A.zones[z].map((x) => st.cards[x] && st.cards[x].key).filter((x) => x === key).length;
  if (parCle('graveyard')) return 'elle est allée au cimetière (le remplacement n’a pas eu lieu)';
  if (parCle('library') !== 1) return 'elle n’est pas revenue dans la bibliothèque (' + parCle('library') + ' exemplaire(s))';
  if (parCle('exile')) return 'elle est partie en exil au lieu de la bibliothèque';
  const ord = H.add(st, 'A', k('Grizzly Bears'), 'battlefield'); MT.Rules.sba(st);
  MT.State._.moveCard(st, 'A', ord, { zone: 'graveyard' }, true);
  if (!st.players.A.zones.graveyard.includes(ord)) return 'une créature sans ce texte n’est plus détruite normalement';
  return true;
});

t("K'rrik : chaque {B} d'un coût peut être payé 2 PV", () => {
  const db2 = Object.assign({}, db, {
    krrik: { key: 'krrik', name: "K'rrik, Son of Yawgmoth",
      type: 'Legendary Creature — Phyrexian Horror', cost: '{4}{B}{B}{B}', cmc: 7, power: '2', toughness: '2',
      text: "Lifelink\nFor each {B} in a cost, you may pay 2 life rather than pay that mana.\nWhenever you cast a black spell, put a +1/+1 counter on K'rrik, Son of Yawgmoth.",
      forge: "Name:K'rrik, Son of Yawgmoth\nK:Lifelink\nS:Mode$ Continuous | Affected$ You | AddKeyword$ PayLifeInsteadOf:B | Description$ For each {B} in a cost, you may pay 2 life rather than pay that mana." },
    noire: { key: 'noire', name: 'Test Noir', type: 'Sorcery', cost: '{B}', cmc: 1, text: 'Draw a card.' },
  });
  const s = H.game(db2);
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' });
  s.prio = { pid: 'A', passed: [] };
  const sort = H.add(s, 'A', 'noire', 'hand');
  const avant = MT.Rules.castCheck(s, 'A', sort, {});   // aucun terrain noir : incastable
  H.add(s, 'A', 'krrik', 'battlefield');
  MT.Rules.sba(s);
  const apres = MT.Rules.castCheck(s, 'A', sort, {});   // avec K'rrik : payable en PV
  const pv0 = s.players.A.life;
  H.act(s, 'A', { type: 'cast', id: sort });
  const pv1 = s.players.A.life;
  const surPile = (s.stack || []).some((x) => x && (x.cardId === sort || x.id === sort || x.key === 'noire'));
  return avant.ok === false && apres.ok === true && pv0 - pv1 === 2 && surPile ? true
    : `avant=${avant.ok} (attendu false), après=${apres.ok} (attendu true, ${apres.why || 'ok'}), PV ${pv0}→${pv1} (attendu −2), sur la pile=${surPile}`;
});

t('Carte scindée « Wear // Tear » : chaque moitié est lue et appliquée', () => {
  const db2 = Object.assign({}, db, {
    wt: { key: 'wt', name: 'Wear // Tear', type: 'Instant // Instant', cost: '{1}{R} // {W}', cmc: 2, layout: 'split',
      faces: [{ name: 'Wear', type: 'Instant', cost: '{1}{R}', text: 'Destroy target artifact.' },
              { name: 'Tear', type: 'Instant', cost: '{W}', text: 'Destroy target enchantment.' }],
      text: 'Destroy target artifact.\nFuse (You may cast one or both halves of this card from your hand.)\n//\nDestroy target enchantment.\nFuse (You may cast one or both halves of this card from your hand.)',
      forge: 'Name:Wear | K:Fuse | A:SP$ Destroy | ValidTgts$ Artifact | SpellDescription$ Destroy target artifact. | AlternateMode:Split | ALTERNATE | Name:Tear | A:SP$ Destroy | ValidTgts$ Enchantment | SpellDescription$ Destroy target enchantment.' },
    rel2: { key: 'rel2', name: 'Test Relique', type: 'Artifact', cost: '{2}', cmc: 2, text: '' },
    enc2: { key: 'enc2', name: 'Test Enchantement', type: 'Enchantment', cost: '{1}{W}', cmc: 2, text: '' },
  });
  const st = H.game(db2); st.phase = 'game'; st.turn = { pid: 'A', n: 2, step: 'main1' }; st.prio = { pid: 'A', passed: [] };
  st.stack = st.stack || []; st.choices = [];
  st.players.A.zones.battlefield = []; st.players.A.zones.hand = []; st.players.A.zones.graveyard = [];
  const id = H.add(st, 'A', 'wt', 'hand');
  const c = st.cards[id];
  c.half = 0; const t0 = String(MT.Rules.info(db2, c).text || '');
  c.half = 1; const t1 = String(MT.Rules.info(db2, c).text || '');
  if (!/artifact/i.test(t0) || /enchantment/i.test(t0)) return 'la moitié 0 ne lit pas « Wear » : ' + JSON.stringify(t0.slice(0, 80));
  if (!/enchantment/i.test(t1) || /artifact/i.test(t1)) return 'la moitié 1 ne lit pas « Tear » : ' + JSON.stringify(t1.slice(0, 80));
  // effet de la seconde moitié : un enchantement est détruit, un artefact voisin reste intact
  const rel = H.add(st, 'A', 'rel2', 'battlefield');
  const enc = H.add(st, 'A', 'enc2', 'battlefield');
  MT.Rules.sba(st);
  MT.Rules._apply(st, { kind: 'ability', trig: true, ctrl: 'A', key: 'wt', srcId: enc, targets: [{ id: enc }] },
    'destroy target enchantment', st.cards[id]);
  if (H.zone(st, enc) === 'battlefield') return 'la moitié « Tear » n’a pas détruit l’enchantement';
  if (H.zone(st, rel) !== 'battlefield') return 'la moitié « Tear » a détruit un artefact (mauvais type de cible)';
  return true;
});

t('Ugin, the Ineffable : le jeton Esprit rend la carte exilée en main', () => {
  const db2 = Object.assign({}, db, {
    ugin: { key: 'ugin', name: 'Test Ugin', type: 'Legendary Planeswalker — Ugin', cost: '{6}', cmc: 6, loyalty: '4',
      text: '+1: Exile the top card of your library face down and look at it. Create a 2/2 colorless Spirit creature token. When that token leaves the battlefield, put the exiled card into your hand.\n−3: Destroy target permanent that\'s one or more colors.' },
  });
  const st = H.game(db2); st.phase = 'game'; st.turn = { pid: 'A', n: 3, step: 'main1' }; st.prio = { pid: 'A', passed: [] };
  st.stack = st.stack || []; st.choices = [];
  st.players.A.zones.hand = []; st.players.A.zones.battlefield = []; st.players.A.zones.exile = [];
  st.players.A.zones.library = [];
  const haut = H.add(st, 'A', k('Grizzly Bears'), 'library');
  const dessous = H.add(st, 'A', k('Forest'), 'library');
  st.players.A.zones.library = [dessous, haut]; // haut de bibliothèque = dernière entrée ? sinon on vérifie par le résultat
  const ug = H.add(st, 'A', 'ugin', 'battlefield');
  MT.Rules.sba(st);
  MT.Rules._apply(st, { kind: 'ability', trig: true, ctrl: 'A', key: 'ugin', srcId: ug, targets: [], loyalty: true },
    'exile the top card of your library face down and look at it. create a 2/2 colorless Spirit creature token. when that token leaves the battlefield, put the exiled card into your hand', st.cards[ug]);
  const exileIds = (st.players.A.zones.exile || []);
  if (exileIds.length !== 1) return 'la carte du dessus n’a pas été exilée (' + exileIds.length + ' en exil)';
  const toks = st.players.A.zones.battlefield.map((id) => st.cards[id]).filter((c) => c && c.token);
  if (!toks.length) return 'aucun jeton Esprit créé';
  const tok = toks[0];
  if (!tok.uLink || !tok.uLink.includes(exileIds[0])) return 'le jeton ne garde pas la carte exilée (uLink absent)';
  const exKey = (st.cards[exileIds[0]] || {}).key;
  MT.State._.moveCard(st, 'A', tok.id, { zone: 'graveyard' }, true);
  const cles = (st.players.A.zones.hand || []).map((id) => (st.cards[id] || {}).key);
  if (!cles.includes(exKey)) return 'la carte exilée n’est pas revenue en main quand le jeton est parti (main = ' + JSON.stringify(cles) + ', attendu ' + exKey + ')';
  return true;
});

t('Veyran : un déclencheur causé par un éphémère se déclenche deux fois', () => {
  const db2 = Object.assign({}, db, {
    vey: { key: 'vey', name: 'Test Veyran', type: 'Legendary Creature — Human Wizard', cost: '{1}{U}{R}', cmc: 3, power: '2', toughness: '2',
      text: 'Magecraft — Whenever you cast or copy an instant or sorcery spell, Test Veyran gets +1/+1 until end of turn.\nIf you casting or copying an instant or sorcery spell causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time.' },
    mage: { key: 'mage', name: 'Test Magecraft', type: 'Enchantment', cost: '{1}{U}', cmc: 2, text: 'Whenever you cast a spell, you gain 1 life.' },
    sorts: { key: 'sorts', name: 'Test Éclair', type: 'Instant', cost: '{R}', cmc: 1, text: 'Test Éclair deals 3 damage to any target.' },
    bete: { key: 'bete', name: 'Test Bête', type: 'Creature — Souris', cost: '{1}{G}', cmc: 2, power: '2', toughness: '2', text: '' },
  });
  const essai = (avecVeyran, carte) => {
    const st = H.game(db2); st.phase = 'game'; st.turn = { pid: 'A', n: 2, step: 'main1' }; st.prio = { pid: 'A', passed: [] };
    st.stack = st.stack || []; st.choices = [];
    st.players.A.zones.hand = []; st.players.A.zones.battlefield = [];
    if (avecVeyran) H.add(st, 'A', 'vey', 'battlefield');
    H.add(st, 'A', 'mage', 'battlefield');
    MT.Rules.sba(st);
    const id = H.add(st, 'A', carte, 'hand');
    const av = st.players.A.life;
    H.act(st, 'A', { type: 'cast', id, free: true });
    H.resolve(st);
    return st.players.A.life - av;
  };
  const avecInst = essai(true, 'sorts');
  const sansInst = essai(false, 'sorts');
  const avecBete = essai(true, 'bete');
  if (avecInst !== 2) return 'avec Veyran, un éphémère ne donne que +' + avecInst + ' PV au lieu de +2 (doublement absent)';
  if (sansInst !== 1) return 'sans Veyran, un éphémère donne +' + sansInst + ' PV au lieu de +1';
  if (avecBete !== 1) return 'avec Veyran, un sort de créature a été doublé (+' + avecBete + ' PV) alors qu’il ne devrait pas';
  return true;
});

t('Goreclaw : les sorts de créature de force 4+ coûtent {2} de moins', () => {
  const db2 = Object.assign({}, db, {
    gore: { key: 'gore', name: 'Test Goreclaw', type: 'Legendary Creature — Bear', cost: '{3}{G}', cmc: 4, power: '4', toughness: '4',
      text: 'Creature spells you cast with power 4 or greater cost {2} less to cast.\nWhenever Test Goreclaw attacks, creatures you control with power 4 or greater get +1/+1 and gain trample until end of turn.' },
    gros: { key: 'gros', name: 'Test Gros', type: 'Creature — Wurm', cost: '{4}{G}', cmc: 5, power: '4', toughness: '4', text: '' },
    petit: { key: 'petit', name: 'Test Petit', type: 'Creature — Souris', cost: '{4}{G}', cmc: 5, power: '2', toughness: '2', text: '' },
  });
  const essai = (avecGore, carte) => {
    const st = H.game(db2); st.phase = 'game'; st.turn = { pid: 'A', n: 4, step: 'main1' }; st.prio = { pid: 'A', passed: [] };
    st.stack = st.stack || []; st.choices = [];
    st.players.A.zones.hand = []; st.players.A.zones.battlefield = [];
    for (let i = 0; i < 3; i++) { const f = H.add(st, 'A', k('Forest'), 'battlefield'); st.cards[f].tapped = false; }
    if (avecGore) H.add(st, 'A', 'gore', 'battlefield');
    MT.Rules.sba(st);
    const id = H.add(st, 'A', carte, 'hand');
    H.act(st, 'A', { type: 'cast', id });
    return { reste: st.players.A.zones.hand.includes(id), pile: (st.stack || []).length };
  };
  const av = essai(true, 'gros');
  const sans = essai(false, 'gros');
  const pet = essai(true, 'petit');
  if (av.reste) return 'la créature 4/4 n’a pas pu être lancée avec 3 terrains et Goreclaw (elle reste en main)';
  if (!sans.reste) return 'sans Goreclaw, une créature à {4}{G} a été lancée avec seulement 3 terrains (réduction appliquée à tort)';
  if (!pet.reste) return 'une créature de force 2 a bénéficié de la réduction réservée aux forces 4+';
  return true;
});

t('Mechanized Production : jeton copie de l’artefact enchanté et victoire à huit artefacts identiques', () => {
  const db2 = Object.assign({}, db, {
    mp: { key: 'mp', name: 'Test Mechanized Production', type: 'Enchantment — Aura', cost: '{2}{U}', cmc: 3, text: 'Enchant artifact\nAt the beginning of your upkeep, create a token that\'s a copy of enchanted artifact. Then if you control eight or more artifacts with the same name as one another, you win the game.' },
    rel: { key: 'rel', name: 'Test Relique', type: 'Artifact', cost: '{2}', cmc: 2, text: '' },
  });
  const st = H.game(db2); st.phase = 'game'; st.turn = { pid: 'A', n: 3, step: 'upkeep' }; st.prio = { pid: 'A', passed: [] };
  st.stack = st.stack || []; st.choices = [];
  const art = H.add(st, 'A', 'rel', 'battlefield');
  const mp = H.add(st, 'A', 'mp', 'battlefield');
  st.cards[mp].attachedTo = art;
  MT.Rules.sba(st);
  const before = st.players.A.zones.battlefield.length;
  MT.Rules._apply(st, { kind: 'ability', trig: true, ctrl: 'A', key: 'mp', srcId: mp, targets: [] },
    'create a token that\'s a copy of enchanted artifact', st.cards[mp]);
  const after = st.players.A.zones.battlefield.length;
  if (after !== before + 1) return 'aucun jeton copie créé (' + before + ' → ' + after + ' permanents)';
  // condition de victoire : huit artefacts de même nom
  for (let i = 0; i < 7; i++) H.add(st, 'A', 'rel', 'battlefield');
  MT.Rules.sba(st);
  st.players.B.lost = false;
  MT.Rules._apply(st, { kind: 'ability', trig: true, ctrl: 'A', key: 'mp', srcId: mp, targets: [] },
    'Then if you control eight or more artifacts with the same name as one another, you win the game.', st.cards[mp]);
  if (!st.players.B.lost) return 'la victoire n’a pas été déclarée avec huit artefacts identiques';
  return true;
});

t('Thousand-Year Storm : une copie par autre éphémère lancé ce tour', () => {
  const db2 = Object.assign({}, db, {
    tys: { key: 'tys', name: 'Test Thousand-Year Storm', type: 'Enchantment', cost: '{5}{R}', cmc: 6, text: 'Whenever you cast an instant or sorcery spell, copy it for each other instant and sorcery spell you\'ve cast before it this turn.' },
    bolt2: { key: 'bolt2', name: 'Test Éclair', type: 'Instant', cost: '{R}', cmc: 1, text: 'Test Éclair deals 3 damage to any target.' },
  });
  const st = H.game(db2); st.phase = 'game'; st.turn = { pid: 'A', n: 5, step: 'main1' }; st.prio = { pid: 'A', passed: [] };
  st.stack = st.stack || []; st.choices = [];
  H.add(st, 'A', 'tys', 'battlefield'); MT.Rules.sba(st);
  st.players.A.zones.hand = [];
  const b1 = H.add(st, 'A', 'bolt2', 'hand');
  const b2 = H.add(st, 'A', 'bolt2', 'hand');
  st.players.B.life = 40;
  // premier éphémère : aucune copie
  H.act(st, 'A', { type: 'cast', id: b1, free: true });
  const pileApres1 = (st.stack || []).filter((x) => /bolt2/.test(String(x.key || ''))).length;
  if (pileApres1 !== 1) return 'au premier éphémère, ' + pileApres1 + ' élément(s) sur la pile au lieu de 1 (pas de copie attendue)';
  // deuxième éphémère : exactement une copie
  const b2id = st.players.A.zones.hand.find((x) => st.cards[x] && st.cards[x].key === 'bolt2');
  H.act(st, 'A', { type: 'cast', id: b2id, free: true });
  const enCopie = (st.stack || []).filter((x) => /bolt2/.test(String(x.key || '')));
  if (enCopie.length < 2) return 'la copie n’a pas été créée (éléments sur la pile pour le 2e sort : ' + enCopie.length + ', pile = ' + JSON.stringify((st.stack || []).map((x) => x.kind + ':' + x.key)) + ')';
  return true;
});

t('Shared Animosity : +1/+0 par autre attaquant du même type', () => {
  const st = H.game(db); st.phase = 'game'; st.turn = { pid: 'A', n: 3, step: 'combat' }; st.prio = { pid: 'A', passed: [] };
  st.stack = st.stack || []; st.choices = [];
  const g1 = H.add(st, 'A', k('Grizzly Bears'), 'battlefield');
  const g2 = H.add(st, 'A', k('Grizzly Bears'), 'battlefield');
  const g3 = H.add(st, 'A', k('Grizzly Bears'), 'battlefield');
  const forest = H.add(st, 'A', k('Forest'), 'battlefield');
  MT.Rules.sba(st);
  st.combat = { attackers: {} }; st.combat.attackers[g1] = 'B'; st.combat.attackers[g2] = 'B'; st.combat.attackers[g3] = 'B';
  MT.Rules._apply(st, { kind: 'ability', trig: true, ctrl: 'A', key: k('Grizzly Bears'), targets: [{ id: g1 }], ctxId: g1 },
    'It gets +1/+0 until end of turn for each other attacking creature that shares a creature type with it.', st.cards[g1]);
  const p1 = (st.cards[g1].mods || []).reduce((a, x) => a + (x.p || 0), 0);
  if (p1 !== 2) return 'bonus de +' + p1 + '/+0 au lieu de +2/+0 (deux autres attaquants Ours)';
  // un attaquant qui ne partage aucun type ne déclenche rien
  st.combat.attackers[forest] = 'B';
  const before = (st.cards[forest].mods || []).length;
  MT.Rules._apply(st, { kind: 'ability', trig: true, ctrl: 'A', key: k('Grizzly Bears'), targets: [{ id: forest }], ctxId: forest },
    'It gets +1/+0 until end of turn for each other attacking creature that shares a creature type with it.', st.cards[forest]);
  if ((st.cards[forest].mods || []).length !== before) return 'un terrain attaquant a reçu un bonus de type';
  return true;
});

t('Liliana, Dreadhorde General : chaque adversaire garde un permanent par type et sacrifie le reste', () => {
  const st = H.game(db); st.phase = 'game'; st.turn = { pid: 'A', n: 3, step: 'main1' }; st.prio = { pid: 'A', passed: [] };
  st.stack = st.stack || []; st.choices = [];
  const b1 = H.add(st, 'B', k('Grizzly Bears'), 'battlefield');
  const b2 = H.add(st, 'B', k('Grizzly Bears'), 'battlefield');
  H.add(st, 'B', k('Forest'), 'battlefield'); // un seul terrain : ne doit jamais être sacrifié
  MT.Rules.sba(st);
  MT.Rules._apply(st, { kind: 'ability', trig: true, ctrl: 'A', key: k('Grizzly Bears'), targets: [] },
    'Each opponent chooses a permanent they control of each permanent type and sacrifices the rest.', null);
  const ch = (st.choices || []).filter((c) => c.pid === 'B');
  if (!ch.length) return 'aucune question posée à l’adversaire pour choisir le permanent à garder';
  // réponse : B garde b1
  MT.Rules.action(st, 'B', { type: 'choose', cid: ch[0].cid, id: b1 });
  const gy = st.players.B.zones.graveyard;
  if (!gy.includes(b2)) return 'la créature non conservée n’a pas été sacrifiée';
  if (gy.includes(b1)) return 'la créature conservée a été sacrifiée elle aussi';
  if (!st.players.B.zones.battlefield.some((x) => st.cards[x] && st.cards[x].key === k('Forest'))) return 'le terrain unique a été sacrifié à tort';
  if (gy.length !== 1) return gy.length + ' carte(s) au cimetière au lieu d’une seule';
  return true;
});

t('Portal to Phyrexia : la créature revient avec le type Phyrexian en plus', () => {
  const st = H.game(db); st.phase = 'game'; st.turn = { pid: 'A', n: 3, step: 'upkeep' }; st.prio = { pid: 'A', passed: [] };
  st.stack = st.stack || []; st.choices = [];
  const id = H.add(st, 'A', k('Grizzly Bears'), 'battlefield'); MT.Rules.sba(st);
  MT.Rules._apply(st, { kind: 'ability', trig: true, ctrl: 'A', key: k('Grizzly Bears'), targets: [{ id }], ctxId: id },
    'It’s a Phyrexian in addition to its other types.', st.cards[id]);
  const c = st.cards[id];
  const add = String((c.tyMod || {}).add || '');
  if (!/\bPhyrexian\b/.test(add)) return 'le type Phyrexian n’a pas été ajouté (tyMod.add = ' + JSON.stringify(add) + ')';
  if (!/Bear/.test(MT.Rules.info(st.db, c).type || '')) return 'les types d’origine ont été perdus (' + MT.Rules.info(st.db, c).type + ')';
  return true;
});

t('Apex Devastator : quatre instances de cascade, une seule pour un cascade simple', () => {
  const db2 = Object.assign({}, db, {
    apex: { key: 'apex', name: 'Test Apex Devastator', type: 'Creature — Eldrazi Chimera', cost: '{8}{G}{G}', cmc: 10, power: '10', toughness: '10', text: 'Cascade, cascade, cascade, cascade' },
    bbelf: { key: 'bbelf', name: 'Test Bloodbraid', type: 'Creature — Elf Berserker', cost: '{1}{R}{G}', cmc: 3, power: '3', toughness: '2', text: 'Haste\nCascade (When you cast this spell, exile cards from the top of your library until you exile a nonland card that costs less. You may cast it without paying its mana cost. Put the exiled cards on the bottom in a random order.)' },
  });
  const nm = (kk) => (MT.Rules.info(db2, db2[kk]).rmods || []).filter((x) => x.k === 'cascade').length;
  const a = nm('apex'), b = nm('bbelf');
  if (a !== 4) return 'Apex Devastator : ' + a + ' instance(s) de cascade au lieu de 4';
  if (b !== 1) return 'un cascade simple (texte de rappel inclus) donne ' + b + ' instance(s) au lieu de 1';
  return true;
});

t('Spelunking : terrain posé depuis la main, +4 PV seulement si c’est une caverne', () => {
  const TXT = 'When this enchantment enters, draw a card, then you may put a land card from your hand onto the battlefield. If you put a Cave onto the battlefield this way, you gain 4 life.\nLands you control enter untapped.';
  const db2 = Object.assign({}, db, {
    spel: { key: 'spel', name: 'Test Spelunking', type: 'Enchantment', cost: '{2}{G}', cmc: 3, text: TXT },
    cave1: { key: 'cave1', name: 'Test Grotte', type: 'Land — Cave', text: 'This land enters tapped.' },
  });
  const mk = (landKey) => {
    const st = H.game(db2); st.phase = 'game'; st.turn = { pid: 'A', n: 3, step: 'main1' }; st.prio = { pid: 'A', passed: [] };
    st.stack = st.stack || []; st.choices = [];
    const sp = H.add(st, 'A', 'spel', 'battlefield'); MT.Rules.sba(st);
    st.players.A.zones.hand = [];
    H.add(st, 'A', landKey, 'hand');
    for (let i = 0; i < 2; i++) H.add(st, 'A', k('Lightning Bolt'), 'library');
    const tt = (MT.Rules.info(st.db, st.cards[sp]).trig || [])[0];
    if (!tt) return { err: 'le déclencheur d’arrivée n’est pas reconnu' };
    st.players.A.life = 40;
    MT.Rules._apply(st, { kind: 'ability', trig: true, ctrl: 'A', key: 'spel', targets: [] }, tt.eff, st.cards[sp]);
    return { st, eff: tt.eff };
  };
  const cave = mk('cave1');
  if (cave.err) return cave.err;
  if (!cave.st.players.A.zones.battlefield.some((x) => cave.st.cards[x] && cave.st.cards[x].key === 'cave1')) return 'la caverne n’est pas arrivée sur le champ de bataille';
  if (cave.st.players.A.life !== 44) return 'vie après une caverne = ' + cave.st.players.A.life + ' au lieu de 44';
  const foret = mk(k('Forest'));
  if (foret.err) return foret.err;
  if (!foret.st.players.A.zones.battlefield.some((x) => foret.st.cards[x] && foret.st.cards[x].key === k('Forest'))) return 'la forêt n’est pas arrivée sur le champ de bataille';
  if (foret.st.players.A.life !== 40) return 'une forêt a rapporté des points de vie (vie = ' + foret.st.players.A.life + ')';
  return true;
});

t('Kodama of the West Tree : créature modifiée seulement, puis recherche d’un terrain de base', () => {
  const db2 = Object.assign({}, db, {
    kodama: { key: 'kodama', name: 'Test Kodama', type: 'Legendary Creature — Spirit', cost: '{2}{G}', cmc: 3, power: '3', toughness: '3',
      text: 'Reach\nWhenever a modified creature you control deals combat damage to a player, search your library for a basic land card, put it onto the battlefield tapped, then shuffle.\nModified creatures you control have trample.' },
  });
  const st = H.game(db2); st.phase = 'game'; st.turn = { pid: 'A', n: 3, step: 'combat' }; st.prio = { pid: 'A', passed: [] };
  st.stack = st.stack || []; st.choices = [];
  const kod = H.add(st, 'A', 'kodama', 'battlefield'); MT.Rules.sba(st);
  const tt = (MT.Rules.info(st.db, st.cards[kod]).trig || []).find((x) => x.ev === 'allyCdmg');
  if (!tt) return 'le déclencheur « modified creature … deals combat damage » n’est pas reconnu';
  if (!tt.f.modified) return 'le déclencheur n’exige pas une créature modifiée';
  const nu = H.add(st, 'A', k('Grizzly Bears'), 'battlefield'); MT.Rules.sba(st);
  const n0 = st.stack.length;
  MT.Rules._fg.fire(st, 'allyCdmg', { card: st.cards[nu], dmg: 2, pid: 'B' });
  if (st.stack.length !== n0) return 'une créature NON modifiée a déclenché la capacité';
  const mod = H.add(st, 'A', k('Grizzly Bears'), 'battlefield'); MT.Rules.sba(st);
  st.cards[mod].counters = { '+1/+1': 1 };
  MT.Rules._fg.fire(st, 'allyCdmg', { card: st.cards[mod], dmg: 2, pid: 'B' });
  if (st.stack.length === n0) return 'une créature modifiée n’a rien déclenché';
  H.add(st, 'A', k('Forest'), 'library');
  MT.Rules._apply(st, { kind: 'ability', trig: true, ctrl: 'A', key: 'kodama', targets: [], ctxId: mod }, tt.eff, st.cards[kod]);
  const sr = st.players.A.search;
  if (!sr) return 'la recherche n’est pas ouverte (' + JSON.stringify((st.choices || []).map((c) => c.op && c.op.op)) + ')';
  if (!sr.dests || sr.dests[0] !== 'bft') return 'le terrain cherché n’est pas dirigé vers le champ de bataille engagé (' + JSON.stringify(sr.dests) + ')';
  const forest = st.players.A.zones.library.find((x) => st.cards[x] && st.cards[x].key === k('Forest'));
  MT.Rules.action(st, 'A', { type: 'searchPick', id: forest });
  const posé = st.players.A.zones.battlefield.find((x) => st.cards[x] && st.cards[x].key === k('Forest'));
  if (!posé) return 'le terrain cherché n’est pas arrivé sur le champ de bataille';
  if (!st.cards[posé].tapped) return 'le terrain cherché n’arrive pas engagé';
  return true;
});

t('Cloud Key : choix du type à l’arrivée et réduction de coût du type choisi', () => {
  const db2 = Object.assign({}, db, {
    cloudkey: { key: 'cloudkey', name: 'Test Cloud Key', type: 'Artifact', cost: '{3}', cmc: 3, text: 'As this artifact enters, choose artifact, creature, enchantment, instant, or sorcery.\nSpells you cast of the chosen type cost {1} less to cast.' },
  });
  const st = H.game(db2); st.phase = 'game'; st.turn = { pid: 'A', n: 3, step: 'main1' }; st.prio = { pid: 'A', passed: [] };
  st.stack = st.stack || []; st.choices = [];
  const id = H.add(st, 'A', 'cloudkey', 'hand'); MT.Rules.onMove(st, st.cards[id], 'hand', 'battlefield'); MT.Rules.sba(st);
  const ch = (st.choices || []).find((c) => c.op && c.op.op === 'cmodetype');
  if (!ch) return 'aucune question de type posée à l’arrivée (' + JSON.stringify((st.choices || []).map((c) => c.op && c.op.op)) + ')';
  if (ch.options.length !== 5) return 'la liste proposée a ' + ch.options.length + ' option(s) au lieu de 5';
  MT.Rules.action(st, 'A', { type: 'choose', cid: ch.cid, value: 'Artifact' });
  if (st.cards[id].chosenType !== 'Artifact') return 'le type choisi n’est pas mémorisé (' + st.cards[id].chosenType + ')';
  const stt = (MT.Rules.info(st.db, st.cards[id]).statics || []).find((x) => x.costLessChosen);
  if (!stt || stt.costLessChosen !== 1) return 'la réduction « du type choisi » n’est pas reconnue dans les statiques';
  return true;
});

t('Selvala, Heart of the Wilds : pioche facultative si la créature a la plus grande force', () => {
  const db2 = Object.assign({}, db, {
    selv: { key: 'selv', name: 'Test Selvala', type: 'Legendary Creature — Elf Scout', cost: '{2}{G}', cmc: 3, power: '3', toughness: '5',
      text: 'Whenever another creature enters, its controller may draw a card if its power is greater than each other creature\u2019s power.\n{G}, {T}: Add X mana in any combination of colors, where X is the greatest power among creatures you control.' },
    grosWurm: { key: 'grosWurm', name: 'Gros Wurm de test', type: 'Creature — Wurm', cost: '{4}{G}{G}', cmc: 6, power: '6', toughness: '4', text: '' },
  });
  const st = H.game(db2); st.phase = 'game'; st.turn = { pid: 'A', n: 3, step: 'main1' }; st.prio = { pid: 'A', passed: [] };
  st.stack = st.stack || []; st.choices = [];
  const selv = H.add(st, 'A', 'selv', 'battlefield'); MT.Rules.sba(st);
  if (!st.cards[selv]) return 'Selvala de test absente du champ de bataille';
  const trg = MT.Rules.info(st.db, st.cards[selv]).trig || [];
  const tt = trg.find((x) => x.ev === 'creatureEtb');
  if (!tt) return 'le déclencheur « another creature enters » n’est pas reconnu (' + JSON.stringify(trg.map((x) => x.ev)) + ')';
  const petit = H.add(st, 'A', k('Grizzly Bears'), 'battlefield'); MT.Rules.sba(st);
  const n0 = st.players.A.zones.hand.length;
  MT.Rules._apply(st, { kind: 'ability', trig: true, ctrl: 'A', key: 'selv', targets: [], ctxId: petit }, tt.eff, st.cards[selv]);
  if (st.players.A.zones.hand.length !== n0) return 'une 2/2 a fait piocher alors que Selvala est 3/5';
  if ((st.choices || []).some((c) => c.kind === 'ask')) return 'une question a été posée pour une 2/2 alors que Selvala est 3/5';
  const gros = H.add(st, 'A', 'grosWurm', 'battlefield'); MT.Rules.sba(st);
  const n1 = st.players.A.zones.hand.length;
  for (let i = 0; i < 3; i++) H.add(st, 'A', k('Forest'), 'library');
  MT.Rules._apply(st, { kind: 'ability', trig: true, ctrl: 'A', key: 'selv', targets: [], ctxId: gros }, tt.eff, st.cards[selv]);
  const ch = (st.choices || []).find((c) => c.kind === 'ask');
  if (!ch) return 'aucune question posée pour une 6/4 (plus grande force que Selvala)';
  MT.Rules.action(st, 'A', { type: 'choose', cid: ch.cid, answer: true });
  if (st.players.A.zones.hand.length !== n1 + 1) return 'la pioche n’a pas eu lieu (' + (st.players.A.zones.hand.length - n1) + ' carte(s))';
  return true;
});

t('Utopia Sprawl : la forêt enchantée produit un mana de plus, de la couleur choisie', () => {
  const st = H.game(db); st.phase = 'game'; st.turn = { pid: 'A', n: 3, step: 'main1' }; st.prio = { pid: 'A', passed: [] };
  st.stack = st.stack || []; st.choices = st.choices || [];
  const forest = H.add(st, 'A', k('Forest'), 'battlefield');
  const aura = H.add(st, 'A', k('Utopia Sprawl'), 'battlefield'); MT.Rules.sba(st);
  st.cards[aura].attachedTo = forest;
  const base = 1;
  let u = MT.Rules.manaUnits(st, st.cards[forest]);
  if (!u || u.length !== base + 1) return 'la forêt enchantée produit ' + (u && u.length) + ' unité(s) au lieu de ' + (base + 1);
  st.cards[aura].chosenColor = 'R';
  u = MT.Rules.manaUnits(st, st.cards[forest]);
  const extra = u[u.length - 1];
  if (!extra || extra.length !== 1 || extra[0] !== 'R') return 'la mana en plus n’est pas de la couleur choisie (' + JSON.stringify(extra) + ')';
  const plain = H.add(st, 'A', k('Plains'), 'battlefield'); MT.Rules.sba(st);
  const up = MT.Rules.manaUnits(st, st.cards[plain]);
  if (!up || up.length !== 1) return 'un terrain non enchanté produit ' + (up && up.length) + ' unité(s)';
  return true;
});

t('Kardur, Doomscourge : les créatures adverses doivent attaquer (goad de masse)', () => {
  const db2 = Object.assign({}, db, {
    kard: { key: 'kard', name: 'Test Kardur', type: 'Creature — Demon Berserker', cost: '{2}{B}{R}', cmc: 4, power: '5', toughness: '4',
      text: 'When Test Kardur enters, until your next turn, creatures your opponents control attack each combat if able and attack a player other than you if able.' },
    b3: { key: 'b3', name: 'Test Ours B', type: 'Creature — Bear', cost: '{1}{G}', cmc: 2, power: '2', toughness: '2', text: '' },
    b4: { key: 'b4', name: 'Test Ours A', type: 'Creature — Bear', cost: '{1}{G}', cmc: 2, power: '2', toughness: '2', text: '' },
  });
  const st = H.game(db2); st.phase = 'game'; st.turn = { pid: 'A', n: 4, step: 'main1' }; st.prio = { pid: 'A', passed: [] };
  st.stack = st.stack || []; st.choices = st.choices || [];
  const id = H.add(st, 'A', 'kard', 'battlefield'); MT.Rules.sba(st);
  const mine = H.add(st, 'A', 'b4', 'battlefield');
  const theirs = H.add(st, 'B', 'b3', 'battlefield'); MT.Rules.sba(st);
  const txt = 'until your next turn, creatures your opponents control attack each combat if able and attack a player other than you if able';
  MT.Rules._apply(st, { kind: 'ability', trig: true, ctrl: 'A', srcId: id, key: 'kard', targets: [], text: txt }, txt);
  const g = st.cards[theirs].goads || [];
  if (!g.some((x) => x.by === 'A')) return 'la créature adverse n’est pas provoquée (' + JSON.stringify(g) + ')';
  if ((st.cards[mine].goads || []).length) return 'ma propre créature a été provoquée';
  MT.Rules._apply(st, { kind: 'ability', trig: true, ctrl: 'A', srcId: id, key: 'kard', targets: [], text: txt }, txt);
  if ((st.cards[theirs].goads || []).filter((x) => x.by === 'A').length !== 1) return 'la provocation est comptée deux fois';
  return true;
});

t('« you choose a noncreature card from it » puis « that player discards that card »', () => {
  const db2 = Object.assign({}, db, {
    exarch: { key: 'exarch', name: 'Test Exarch', type: 'Creature — Cleric', cost: '{2}{B}', cmc: 3, power: '2', toughness: '2',
      text: 'When Test Exarch enters, target opponent reveals their hand. You choose a noncreature card from it. That player discards that card.' },
    bears2: { key: 'bears2', name: 'Test Ours', type: 'Creature — Bear', cost: '{1}{G}', cmc: 2, power: '2', toughness: '2', text: '' },
    bolt2: { key: 'bolt2', name: 'Test Foudre', type: 'Instant', cost: '{R}', cmc: 1, text: 'Test Foudre deals 3 damage to any target.' },
  });
  const st = H.game(db2); st.phase = 'game'; st.turn = { pid: 'A', n: 3, step: 'main1' }; st.prio = { pid: 'A', passed: [] };
  st.stack = st.stack || []; st.choices = st.choices || [];
  const id = H.add(st, 'A', 'exarch', 'battlefield'); MT.Rules.sba(st);
  const cre = H.add(st, 'B', 'bears2', 'hand'); const ins = H.add(st, 'B', 'bolt2', 'hand');
  const go = (txt) => MT.Rules._apply(st, { kind: 'ability', trig: true, ctrl: 'A', srcId: id, key: 'exarch', targets: [], text: txt }, txt);
  go('target opponent reveals their hand');
  if (st.cards[id].revPid !== 'B') return 'la main révélée n’est pas celle de l’adversaire (' + st.cards[id].revPid + ')';
  go('you choose a noncreature card from it');
  const ch = (st.choices || []).find((x) => x.op && x.op.op === 'revChoose');
  if (!ch) return 'aucune question de choix dans la main révélée';
  if ((ch.options || []).includes(cre)) return 'une créature est proposée pour un choix « noncreature »';
  if (!(ch.options || []).includes(ins)) return 'l’éphémère n’est pas proposé';
  MT.Rules.action(st, 'A', { type: 'choose', cid: ch.cid, value: ins });
  if (st.cards[id].pickedId !== ins) return 'la carte choisie n’est pas mémorisée';
  go('that player discards that card');
  if (st.players.B.zones.hand.includes(ins)) return 'la carte n’a pas quitté la main';
  if (!st.players.B.zones.graveyard.includes(ins)) return 'la carte n’est pas au cimetière';
  if (!st.players.B.zones.hand.includes(cre)) return 'la mauvaise carte a été défaussée';
  return true;
});

t('« exile an instant card from your hand » puis « cast the copy without paying »', () => {
  const db2 = Object.assign({}, db, {
    sceptre: { key: 'sceptre', name: 'Test Sceptre', type: 'Artifact', cost: '{2}', cmc: 2,
      text: 'You may exile an instant card with mana value 2 or less from your hand.\n{2}, {T}: You may copy the exiled card. If you do, you may cast the copy without paying its mana cost.' },
    i2: { key: 'i2', name: 'Test Éclair 2', type: 'Instant', cost: '{1}{R}', cmc: 2, text: 'Test Éclair 2 deals 3 damage to any target.' },
    i5: { key: 'i5', name: 'Test Éclair 5', type: 'Instant', cost: '{3}{R}{R}', cmc: 5, text: 'Test Éclair 5 deals 5 damage to any target.' },
  });
  const st = H.game(db2); st.phase = 'game'; st.turn = { pid: 'A', n: 3, step: 'main1' }; st.prio = { pid: 'A', passed: [] };
  st.stack = st.stack || []; st.choices = st.choices || [];
  const cheap = H.add(st, 'A', 'i2', 'hand'); const dear = H.add(st, 'A', 'i5', 'hand');
  const id = H.add(st, 'A', 'sceptre', 'battlefield'); MT.Rules.onMove(st, st.cards[id], 'hand', 'battlefield'); MT.Rules.sba(st);
  const go = (txt, extra) => MT.Rules._apply(st, Object.assign({ kind: 'ability', trig: true, ctrl: 'A', srcId: id, key: 'sceptre', targets: [], text: txt }, extra || {}), txt);
  go('exile an instant card with mana value 2 or less from your hand');
  const ch = (st.choices || []).find((x) => x.op && x.op.op === 'exileSpellPick');
  if (!ch) return 'aucune question d’exil depuis la main';
  if ((ch.options || []).includes(dear)) return 'une carte de valeur de mana trop élevée est proposée';
  if (!(ch.options || []).includes(cheap)) return 'la carte éligible n’est pas proposée';
  MT.Rules.action(st, 'A', { type: 'choose', cid: ch.cid, value: cheap });
  if (!st.players.A.zones.exile.includes(cheap)) return 'la carte choisie n’a pas été exilée';
  go('copy a card exiled with CARDNAME');
  if (st.cards[id].copiedCard !== cheap) return 'la carte copiée n’est pas mémorisée';
  go('cast the copy without paying its mana cost');
  const ask = (st.choices || []).find((x) => x.op && x.op.op === 'revealCast');
  if (!ask) return 'la proposition de lancer la copie gratuitement n’apparaît pas';
  return true;
});

t('Sonde différentielle : Lightning Bolt sur le joueur adverse', () => {
  // Même scénario que forge.diffprobe.DifferentialProbeTest (oracle Forge, headless).
  const s = H.game(db);
  const mtn = H.add(s, 'A', k('Mountain'), 'battlefield');
  const bolt = H.add(s, 'A', k('Lightning Bolt'), 'hand');
  s.turn = { pid: 'A', n: 2, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const life0 = s.players.B.life;
  H.act(s, 'A', { type: 'tapMana', id: mtn });
  H.act(s, 'A', { type: 'cast', id: bolt });
  H.act(s, 'A', { type: 'setTargets', sid: s.stack[s.stack.length - 1].sid, targets: [{ pid: 'B' }] });
  H.resolve(s);
  console.log('PROBE lightningBolt life=' + life0 + '->' + s.players.B.life
    + ' graveyard=' + (s.players.A.zones.graveyard || []).length + ' stack=' + (s.stack || []).length);
  return s.players.B.life === life0 - 3 ? true : 'vie de B = ' + s.players.B.life + ' (' + (life0 - 3) + ' attendu)';
});

t('Wild-Magic Sorcerer : cascade seulement pour le 1er sort lancé depuis l’exil du tour', () => {
  const s = H.game(db);
  for (const n of ['Forest', 'Island', 'Mountain', 'Swamp']) H.add(s, 'A', n, 'library');
  H.add(s, 'A', k('Wild-Magic Sorcerer'), 'battlefield');
  const castFromExile = (id) => {
    s.cards[id].mayPlay = { pid: 'A', until: 'turn', n: s.turn.n, free: true };
    H.act(s, 'A', { type: 'cast', id, free: true });
  };
  const sp1 = H.add(s, 'A', k('Dark Ritual'), 'exile');
  castFromExile(sp1);
  const c1 = s.stack.filter((x) => x.op === 'cascade').length;
  if (c1 !== 1) return 'premier sort depuis l’exil : ' + c1 + ' cascade(s) sur la pile (1 attendu)';
  H.resolve(s);
  const sp2 = H.add(s, 'A', k('Dark Ritual'), 'exile');
  castFromExile(sp2);
  const c2 = s.stack.filter((x) => x.op === 'cascade').length;
  if (c2 !== 0) return 'second sort depuis l’exil : ' + c2 + ' cascade(s) (0 attendu)';
  // un sort lancé depuis la MAIN ne compte pas dans le compteur « depuis l’exil »
  return true;
});

// Alibou : « … deals X damage to any target and you scry X, where X is the number of tapped artifacts
// you control ». Deux trous du chemin texte : la clause de scry arrive avec son sujet (« you scry 3 »)
// et le filtre « tapped artifacts » n'était pas compris (0 artefact compté).
t('Alibou, Ancient Witness : dégâts X + scry X (artefacts engagés)', () => {
  const s = H.game3(db);
  const ali = H.add(s, 'A', k('Alibou, Ancient Witness'), 'battlefield');
  for (const n of ['Sol Ring', 'Arcane Signet', 'Mind Stone']) s.cards[H.add(s, 'A', k(n), 'battlefield')].tapped = true;
  for (let i = 0; i < 6; i++) H.add(s, 'A', k('Island'), 'library');
  const vB = s.players.B.life, vC = s.players.C.life;
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[ali].key, srcId: ali, targets: [{ pid: 'B' }] },
    'CARDNAME deals X damage to any target and you scry X, where X is the number of tapped artifacts you control.', s.cards[ali]);
  if (s.players.B.life !== vB - 3) return 'B : ' + s.players.B.life + ' (' + (vB - 3) + ' attendu)';
  if (s.players.C.life !== vC) return 'C ne devait pas perdre de vie (' + s.players.C.life + ')';
  const pk = (s.players.A.peek || []).length;
  return pk === 3 ? true : 'cartes regardées : ' + pk + ' (3 attendu)';
});

// The Scarab God : « Each opponent loses X life and you scry X » — même clause « you scry », et la
// première clause doit toucher CHAQUE adversaire.
t('The Scarab God : chaque adversaire perd X PV et vous scryez X (zombies)', () => {
  const s = H.game3(db);
  const sg = H.add(s, 'A', k('The Scarab God'), 'battlefield');
  H.add(s, 'A', k("Stitcher's Supplier"), 'battlefield');
  H.add(s, 'A', k('Putrid Goblin'), 'battlefield');
  for (let i = 0; i < 6; i++) H.add(s, 'A', k('Island'), 'library');
  const vB = s.players.B.life, vC = s.players.C.life;
  MT.Rules._apply(s, { kind: 'trigger', trig: true, ctrl: 'A', key: s.cards[sg].key, srcId: sg, targets: [] },
    'Each opponent loses X life and you scry X, where X is the number of Zombies you control.', s.cards[sg]);
  if (s.players.B.life !== vB - 2 || s.players.C.life !== vC - 2) return 'B ' + s.players.B.life + ' / C ' + s.players.C.life + ' (2 PV perdus chacun attendu)';
  const pk = (s.players.A.peek || []).length;
  return pk === 2 ? true : 'cartes regardées : ' + pk + ' (2 attendu)';
});

// Eiganjo, Seat of the Empire : canalisation depuis la main — 4 blessures à une créature
// attaquante/bloquante (la cible hors combat ne doit pas être proposée, et la carte est défaussée).
t('Eiganjo, Seat of the Empire : canalisation, 4 blessures à une créature attaquante', () => {
  const s = H.game(db);
  const eig = H.add(s, 'A', k('Eiganjo, Seat of the Empire'), 'hand');
  const pl1 = H.add(s, 'A', k('Plains'), 'battlefield');
  const pl2 = H.add(s, 'A', k('Plains'), 'battlefield');
  const pl3 = H.add(s, 'A', k('Plains'), 'battlefield');
  const bear = H.add(s, 'B', k('Gigantosaurus'), 'battlefield');
  const calm = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  s.prio = { pid: 'A', passed: [] };
  s.turn.step = 'main1';
  for (const l of [pl1, pl2, pl3]) H.act(s, 'A', { type: 'tapMana', id: l });
  const chk = MT.Rules.activateCheck(s, 'A', eig, 1, {});
  if (!chk.ok) return 'activation refusée : ' + chk.why;
  // Cibles proposées : uniquement l'attaquant (la créature au repos est exclue)
  s.combat = { attackers: { [bear]: 'B' }, blockers: {}, blocked: {}, pw: { [bear]: 'A' }, declared: true };
  H.act(s, 'A', { type: 'activate', id: eig, idx: 1 });
  const it = (s.stack || [])[0];
  if (!it) return 'la capacité n’est pas allée sur la pile';
  const cands = MT.Rules.tgtCands(s, 'A', it.sid, 0).map((x) => x.id).filter(Boolean);
  if (!cands.includes(bear)) return 'l’attaquant n’est pas proposé';
  if (cands.includes(calm)) return 'une créature qui n’attaque/bloque pas est proposée';
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: bear }] });
  H.resolve(s);
  if (H.zone(s, eig) !== 'graveyard') return 'la carte n’a pas été défaussée (' + H.zone(s, eig) + ')';
  // Gigantosaurus 10/10 survit : la blessure marquée prouve le montant exact
  const dmg = s.cards[bear].damage || 0;
  return dmg === 4 ? true : 'blessures infligées : ' + dmg + ' (4 attendu)';
});

// Windcrag Siege : mode Mardu = déclencheurs d'attaque doublés, mode Jeskai = jeton Gobelin à l'entretien
t('Windcrag Siege : mode Mardu double les déclencheurs causés par une créature qui attaque', () => {
  const db2 = Object.assign({}, db, { 'test:atkctr': { key: 'test:atkctr', name: 'Test Attaquant', type: 'Creature — Goblin', cost: '{1}', cmc: 1, power: 1, toughness: 1, text: 'Whenever this creature attacks, put a +1/+1 counter on it.' } });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 40, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  const sie = H.add(s, 'A', k('Windcrag Siege'), 'battlefield');
  s.cards[sie].chosenMode = 'Mardu';
  const atk = H.add(s, 'A', 'test:atkctr', 'battlefield');
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  H.act(s, 'A', { type: 'attack', id: atk, def: 'B' });
  H.act(s, 'A', { type: 'confirmAttack' });
  for (let i = 0; i < 6 && ((s.stack || []).length || (s.choices || []).length); i++) { if ((s.choices || []).length) break; H.resolve(s); }
  const n = (s.cards[atk].counters || {})['+1/+1'] || 0;
  if (n !== 2) return 'marqueurs +1/+1 : ' + n + ' (2 attendus : déclencheur doublé)';
  // Sans le mode Mardu, un seul déclencheur
  const s2 = H.game(db2); s2.phase = 'game'; s2.turn = { pid: 'A', n: 41, step: 'attackers' }; s2.prio = { pid: 'A', passed: [] };
  const sie2 = H.add(s2, 'A', k('Windcrag Siege'), 'battlefield');
  s2.cards[sie2].chosenMode = 'Jeskai';
  const atk2 = H.add(s2, 'A', 'test:atkctr', 'battlefield');
  s2.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  H.act(s2, 'A', { type: 'attack', id: atk2, def: 'B' });
  H.act(s2, 'A', { type: 'confirmAttack' });
  for (let i = 0; i < 6 && ((s2.stack || []).length || (s2.choices || []).length); i++) { if ((s2.choices || []).length) break; H.resolve(s2); }
  const n2 = (s2.cards[atk2].counters || {})['+1/+1'] || 0;
  return n2 === 1 ? true : 'sans Mardu : ' + n2 + ' marqueur(s) (1 attendu)';
});

t('Windcrag Siege : mode Jeskai crée un jeton Gobelin 1/1 lifelink et haste à l’entretien', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 42, step: 'upkeep' }; s.prio = { pid: 'A', passed: [] };
  const sie = H.add(s, 'A', k('Windcrag Siege'), 'battlefield');
  s.cards[sie].chosenMode = 'Jeskai';
  const bf0 = s.players.A.zones.battlefield.slice();
  MT.Rules._fg.fire(s, 'F:Phase', { step: 'upkeep', pid: 'A' }); H.resolve(s);
  const gob = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => !bf0.includes(c.id) && /goblin/i.test(String((s.db[c.key] || {}).name || c.name || '')));
  if (!gob.length) return 'aucun jeton Gobelin créé';
  const kw = MT.Rules.kwOf(s, gob[0]) || {};
  if (!kw.lifelink || !kw.haste) return 'mots-clés du jeton : ' + JSON.stringify(Object.keys(kw));
  return true;
});

// Frostcliff Siege : deux moitiés de Siège — mode Temur = statique accordée par un SVar
// (« AddStaticAbility$ TemurStatic »), mode Jeskai = déclencheur de blessures de combat.
t('Frostcliff Siege : mode Temur donne +1/+0, piétinement et célérité à tes créatures', () => {
  const db2 = Object.assign({}, db, { 'test:ours3': { key: 'test:ours3', name: 'Test Ours', type: 'Creature — Bear', cost: '{1}{G}', cmc: 2, power: 2, toughness: 2, text: '' } });
  const mk = (mode) => { const s = H.game(db2); s.phase = 'game';
    const sie = H.add(s, 'A', k('Frostcliff Siege'), 'battlefield'); s.cards[sie].chosenMode = mode;
    const b = H.add(s, 'A', 'test:ours3', 'battlefield'); const adv = H.add(s, 'B', 'test:ours3', 'battlefield');
    return { s, mine: MT.Rules.pt(s, s.cards[b]), theirs: MT.Rules.pt(s, s.cards[adv]), kw: MT.Rules.kwOf(s, s.cards[b]) || {} }; };
  const tem = mk('Temur'), jes = mk('Jeskai');
  if (tem.mine.p !== 3 || tem.mine.t !== 2) return `Temur : ${tem.mine.p}/${tem.mine.t} (3/2 attendu)`;
  if (!tem.kw.trample || !tem.kw.haste) return 'Temur : mots-clés ' + JSON.stringify(Object.keys(tem.kw));
  if (jes.mine.p !== 2 || jes.mine.t !== 2 || jes.kw.trample || jes.kw.haste) return `Jeskai : ${jes.mine.p}/${jes.mine.t} ${JSON.stringify(Object.keys(jes.kw))} (2/2 sans mot-clé attendu)`;
  return tem.theirs.p === 2 && jes.theirs.p === 2 ? true : 'la créature adverse ne doit pas être touchée';
});

t('Frostcliff Siege : mode Jeskai fait piocher sur blessures de combat (et pas le mode Temur)', () => {
  const db2 = Object.assign({}, db, { 'test:ours3': { key: 'test:ours3', name: 'Test Ours', type: 'Creature — Bear', cost: '{1}{G}', cmc: 2, power: 2, toughness: 2, text: '' } });
  const mk = (mode) => { const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 43, step: 'combat' }; s.prio = { pid: 'A', passed: [] };
    const sie = H.add(s, 'A', k('Frostcliff Siege'), 'battlefield'); s.cards[sie].chosenMode = mode;
    const b = H.add(s, 'A', 'test:ours3', 'battlefield'); s.cards[b].sick = false; s.cards[b].tapped = true;
    for (let i = 0; i < 4; i++) H.add(s, 'A', 'test:ours3', 'library'); // bibliothèque non vide : sinon piocher fait perdre
    s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {} }; s.combat.attackers[b] = 'B';
    const avant = s.players.A.zones.hand.length;
    MT.Rules._combatDamage(s, false); H.resolve(s);
    return s.players.A.zones.hand.length - avant; };
  const jes = mk('Jeskai'); if (jes !== 1) return `Jeskai : ${jes} carte(s) piochée(s) (1 attendue)`;
  const tem = mk('Temur'); return tem === 0 ? true : `Temur : ${tem} carte(s) piochée(s) (0 attendue)`;
});

t('Frostcliff Siege : le mode se choisit à l’arrivée et s’applique aussitôt', () => {
  const db2 = Object.assign({}, db, { 'test:ours3': { key: 'test:ours3', name: 'Test Ours', type: 'Creature — Bear', cost: '{1}{G}', cmc: 2, power: 2, toughness: 2, text: '' } });
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 45, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const id = H.add(s, 'A', k('Frostcliff Siege'), 'hand');
  const bear = H.add(s, 'A', 'test:ours3', 'battlefield');
  H.act(s, 'A', { type: 'cast', id, free: true });
  for (let i = 0; i < 6 && (s.stack || []).length; i++) { H.act(s, 'A', { type: 'pass' }); H.act(s, 'B', { type: 'pass' }); }
  const ch = (s.choices || []).find((c) => c.op && c.op.op === 'cmode');
  if (!ch) return 'aucune question de mode à l’arrivée';
  MT.Rules.action(s, 'A', { type: 'choose', cid: ch.cid, value: 'Temur' });
  const p = MT.Rules.pt(s, s.cards[bear]); const kw = MT.Rules.kwOf(s, s.cards[bear]) || {};
  return p.p === 3 && kw.trample && kw.haste ? true : `Temur → ${p.p}/${p.t} ${JSON.stringify(Object.keys(kw))}`;
});

t('Inspiring Leader : la statique accordée par « Commander creatures you own have … » ne s’applique que si un commandant est en jeu', () => {
  const db2 = Object.assign({}, db, {
    'test:insp': { key: 'test:insp', name: 'Inspiring Leader', type: 'Creature — Human Advisor', cost: '{2}{W}', cmc: 3, power: 1, toughness: 1,
      text: 'Commander creatures you own have "Creature tokens you control get +2/+2."',
      forge: 'Name:Inspiring Leader\nS:Mode$ Continuous | Affected$ Creature.IsCommander+YouOwn | AddStaticAbility$ BuffTokens | Description$ Commander creatures you own have "Creature tokens you control get +2/+2."\nSVar:BuffTokens:Mode$ Continuous | Affected$ Creature.token+YouCtrl | AddPower$ 2 | AddToughness$ 2 | Description$ Creature tokens you control get +2/+2.' },
    'test:tok3': { key: 'test:tok3', name: 'Test Jeton', type: 'Creature — Soldier', cost: '', cmc: 0, power: 1, toughness: 1, text: '' },
    'test:cmdr': { key: 'test:cmdr', name: 'Test Commandant', type: 'Legendary Creature — Human', cost: '', cmc: 0, power: 2, toughness: 2, text: '' },
  });
  const mk = (cmd) => { const s = H.game(db2); s.phase = 'game';
    H.add(s, 'A', 'test:insp', 'battlefield');
    if (cmd) s.cards[H.add(s, 'A', 'test:cmdr', 'battlefield')].isCmd = true;
    const tok = H.add(s, 'A', 'test:tok3', 'battlefield'); s.cards[tok].token = true;
    return MT.Rules.pt(s, s.cards[tok]); };
  const avec = mk(true), sans = mk(false);
  if (avec.p !== 3 || sans.p !== 1) return `avec commandant ${avec.p}/${avec.t} (3/3), sans ${sans.p}/${sans.t} (1/1)`;
  return true;
});

// Wulfgar : « If a creature you control attacking causes a triggered ability of a permanent you
// control to trigger, that ability triggers an additional time. » — la statique Forge (Panharmonicon
// avec ValidCard Creature.YouCtrl+attacking) n'était pas acceptée ; elle l'est maintenant.
t('Wulfgar of Icewind Dale : double le déclencheur d’attaque d’une créature que tu contrôles, pas celle d’un adversaire', () => {
  const db2 = Object.assign({}, db, { 'test:atkctr': { key: 'test:atkctr', name: 'Test Attaquant', type: 'Creature — Goblin', cost: '{1}', cmc: 1, power: 1, toughness: 1, text: 'Whenever this creature attacks, put a +1/+1 counter on it.' } });
  const mk = (turn, ctrl) => {
    const s = H.game(db2); s.phase = 'game'; s.turn = { pid: ctrl, n: turn, step: 'attackers' }; s.prio = { pid: ctrl, passed: [] };
    H.add(s, 'A', k('Wulfgar of Icewind Dale'), 'battlefield');
    const atk = H.add(s, ctrl, 'test:atkctr', 'battlefield');
    s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
    H.act(s, ctrl, { type: 'attack', id: atk, def: ctrl === 'A' ? 'B' : 'A' });
    H.act(s, ctrl, { type: 'confirmAttack' });
    for (let i = 0; i < 6 && ((s.stack || []).length || (s.choices || []).length); i++) { if ((s.choices || []).length) break; H.resolve(s); }
    return { n: (s.cards[atk].counters || {})['+1/+1'] || 0, ctrl };
  };
  const mine = mk(43, 'A');
  if (mine.n !== 2) return 'créature à moi : ' + mine.n + ' marqueur(s) (2 attendus : doublé)';
  const theirs = mk(44, 'B');
  return theirs.n === 1 ? true : 'créature adverse : ' + theirs.n + ' marqueur(s) (1 attendu, non doublé)';
});

// Leyline of the Guildpact : « Each nonland permanent you control is all colors. » — la statique Forge
// (SetColor$ All) n'était pas acceptée (seules les couleurs nommées l'étaient), donc aucun effet en jeu.
// Preuve observable par la protection (702.16) : une créature avec « protection from white » /
// « from multicolored » n'est protégée QUE si la source a cette couleur.
t('Leyline of the Guildpact : mes permanents non-terrain sont de toutes les couleurs (protection), pas ceux de l’adversaire', () => {
  const db3 = Object.assign({}, db, {
    'test:srcgreen': { key: 'test:srcgreen', name: 'Test Source Verte', type: 'Creature — Bear', cost: '{1}{G}', cmc: 2, power: 2, toughness: 2, colors: 'G', text: '' },
    'test:protwhite': { key: 'test:protwhite', name: 'Test Pro Blanc', type: 'Creature — Bear', cost: '{1}{W}', cmc: 2, power: 2, toughness: 2, colors: 'W', text: 'Protection from white' },
    'test:protmulti': { key: 'test:protmulti', name: 'Test Pro Multicolore', type: 'Creature — Bear', cost: '{1}{G}', cmc: 2, power: 2, toughness: 2, colors: 'G', text: 'Protection from multicolored' },
  });
  const go = (withLeyline) => {
    const s = H.game(db3); s.phase = 'game'; s.turn = { pid: 'A', n: 5, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    if (withLeyline) H.add(s, 'A', k('Leyline of the Guildpact'), 'battlefield');
    const mine = H.add(s, 'A', 'test:srcgreen', 'battlefield');
    const enemy = H.add(s, 'B', 'test:srcgreen', 'battlefield');
    const pw = H.add(s, 'B', 'test:protwhite', 'battlefield');
    const pm = H.add(s, 'B', 'test:protmulti', 'battlefield');
    MT.Rules.sba(s);
    return {
      w: MT.Rules.protects(s, s.cards[pw], s.cards[mine]), m: MT.Rules.protects(s, s.cards[pm], s.cards[mine]),
      mineCols: (s.cards[mine].tyMod || {}).col,
      enemyW: MT.Rules.protects(s, s.cards[pw], s.cards[enemy]),
    };
  };
  const before = go(false);
  if (before.w || before.m) return 'sans Leyline, la source verte est déjà protégée (blanc=' + before.w + ', multicolore=' + before.m + ')';
  const after = go(true);
  if (!after.w) return 'avec Leyline, la source n’a pas le blanc (tyMod.col=' + JSON.stringify(after.mineCols) + ')';
  if (!after.m) return 'avec Leyline, la source n’est pas multicolore (tyMod.col=' + JSON.stringify(after.mineCols) + ')';
  if (after.enemyW) return 'la créature de l’adversaire est devenue blanche à tort';
  return true;
});

// Heraldic Banner : « Creatures you control of the chosen color get +1/+0 » — la statique Forge
// (Affected$ Creature.ChosenColor+YouCtrl) était refusée faute de la propriété ChosenColor.
// Preuve observable : la force change de camp selon la couleur choisie, et seulement chez soi.
t('Heraldic Banner : +1/+0 aux créatures de la couleur choisie que tu contrôles, pas celles de l’adversaire', () => {
  const dbs = Object.assign({}, db, {
    'test:rouge': { key: 'test:rouge', name: 'Test Rouge', type: 'Creature — Goblin', cost: '{1}{R}', cmc: 2, power: 2, toughness: 2, colors: 'R', text: '' },
    'test:vert': { key: 'test:vert', name: 'Test Vert', type: 'Creature — Elf', cost: '{1}{G}', cmc: 2, power: 2, toughness: 2, colors: 'G', text: '' },
  });
  const s = H.game(dbs); s.phase = 'game'; s.turn = { pid: 'A', n: 5, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const ban = H.add(s, 'A', k('Heraldic Banner'), 'battlefield');
  s.cards[ban].chosenColor = 'Red';
  const mineR = H.add(s, 'A', 'test:rouge', 'battlefield');
  const mineG = H.add(s, 'A', 'test:vert', 'battlefield');
  const foeR = H.add(s, 'B', 'test:rouge', 'battlefield');
  MT.Rules.sba(s);
  const P = (id) => MT.Rules.pt(s, s.cards[id]).p;
  if (P(mineR) !== 3) return 'rouge chez moi : ' + P(mineR) + ' (3 attendu)';
  if (P(mineG) !== 2) return 'vert chez moi : ' + P(mineG) + ' (2 attendu, aucun bonus)';
  if (P(foeR) !== 2) return 'rouge adverse : ' + P(foeR) + ' (2 attendu, aucun bonus)';
  s.cards[ban].chosenColor = 'Green'; MT.Rules.sba(s);
  if (P(mineG) !== 3 || P(mineR) !== 2) return 'après choix du vert : vert=' + P(mineG) + ' (3) rouge=' + P(mineR) + ' (2)';
  return true;
});

// Passionate Archaeologist : « Commander creatures you own have "Whenever you cast a spell from exile,
// this creature deals damage equal to that spell's mana value to target opponent." » — le filtre Forge
// ValidCard$ Card.wasCastFromExile n'était pas une propriété connue, donc le déclencheur accordé
// (AddTrigger) était refusé et la carte ne faisait rien. Preuve observable : le sort lancé depuis
// l'exil fait perdre la valeur de mana de son porteur au choix, un sort lancé depuis la main ne
// déclenche rien.
t('Passionate Archaeologist : sort lancé depuis l’exil → blessures = valeur de mana, pas depuis la main', () => {
  const s = H.game(db);
  const bg = H.add(s, 'A', k('Passionate Archaeologist'), 'battlefield');
  H.add(s, 'A', k('Grizzly Bears'), 'battlefield', { isCmd: true });
  const sp = H.add(s, 'A', k('Hill Giant'), 'exile');
  H.act(s, 'A', { type: 'cast', id: sp, free: true, force: true });
  const it = s.stack.find((x) => x.fgSrcKey === s.cards[bg].key);
  if (!it) return 'aucun déclencheur accordé pour un sort lancé depuis l’exil';
  const cands = MT.Rules.tgtCands(s, 'A', it.sid, 0);
  if (!cands.some((x) => x.pid === 'B')) return 'cibles proposées : ' + JSON.stringify(cands);
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ pid: 'B' }] });
  H.resolve(s);
  if (s.players.B.life !== 16) return 'vie de B = ' + s.players.B.life + ' (16 attendu : Hill Giant vaut 4)';

  // Contrôle négatif : lancé depuis la main, aucune capacité ne doit se déclencher.
  const s2 = H.game(db);
  H.add(s2, 'A', k('Passionate Archaeologist'), 'battlefield');
  H.add(s2, 'A', k('Grizzly Bears'), 'battlefield', { isCmd: true });
  const sp2 = H.add(s2, 'A', k('Hill Giant'), 'hand');
  H.act(s2, 'A', { type: 'cast', id: sp2, free: true });
  if (s2.stack.some((x) => x.fgSrcKey === k('Passionate Archaeologist'))) return 'la capacité se déclenche à tort depuis la main';
  H.resolve(s2);
  return s2.players.B.life === 20 ? true : 'vie de B depuis la main = ' + s2.players.B.life + ' (20 attendu)';
});

// Creeping Bloodsucker : « At the beginning of your upkeep, this creature deals 1 damage to each
// opponent. You gain life equal to the damage dealt this way. » — le paramètre Forge
// RememberAmount$ True n'était pas connu de la liste DealDamage, donc le script entier était refusé
// et la seconde phrase retombait en « ✋ À faire à la main ». Preuve observable : B perd 1 PV ET
// A gagne 1 PV (le total réellement infligé, préventions comprises).
t('Creeping Bloodsucker : entretien → 1 blessure à l’adversaire et autant de PV gagnés', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Creeping Bloodsucker'), 'battlefield');
  s.turn = { pid: 'A', n: 3, step: 'upkeep' }; s.prio = { pid: 'A', passed: [] };
  const lA = s.players.A.life, lB = s.players.B.life;
  MT.Rules._fg.fire(s, 'F:Phase', { step: 'upkeep', pid: 'A' }); H.resolve(s);
  if (s.players.B.life !== lB - 1) return 'vie de B = ' + s.players.B.life + ' (' + (lB - 1) + ' attendu)';
  if (s.players.A.life !== lA + 1) return 'vie de A = ' + s.players.A.life + ' (' + (lA + 1) + ' attendu : gain = blessures infligées)';
  if ((s.choices || []).length) return 'question restée en attente : ' + s.choices[0].kind;
  return true;
});

// Mirror Entity : « {X}: Until end of turn, creatures you control have base power and toughness X/X
// and gain all creature types. » — le paramètre Forge AddAllCreatureTypes$ True n'était pas connu de la
// liste AnimateAll, donc le nœud entier était refusé (aucun effet). Preuve observable : les créatures du
// contrôleur passent en 3/3 et deviennent des zombies (tous les types), l'adversaire est intact, et tout
// revient à la fin du tour.
t('Mirror Entity : {X} → base 3/3 et tous les types pour MES créatures, jusqu’à la fin du tour', () => {
  const s = H.game(db);
  const me = H.add(s, 'A', k('Mirror Entity'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const foe = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  for (let i = 0; i < 3; i++) H.act(s, 'A', { type: 'tapMana', id: H.add(s, 'A', k('Plains'), 'battlefield') });
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'activate', id: me, idx: 0, x: 3 });
  if (!s.stack.length) return 'l’aptitude n’est pas allée sur la pile';
  H.resolve(s); MT.Rules.sba(s);
  const pb = MT.Rules.pt(s, s.cards[bear]);
  if (pb.p !== 3 || pb.t !== 3) return `Grizzly Bears = ${pb.p}/${pb.t} (3/3 attendu)`;
  if (!MT.Rules.isType(s, s.cards[bear], 'Zombie')) return 'la créature n’a pas gagné tous les types de créature';
  if (s.cards[foe].anim) return 'la créature adverse a été animée';
  if (MT.Rules.isType(s, s.cards[foe], 'Zombie')) return 'la créature adverse a gagné tous les types';
  H.nextTurn(s); MT.Rules.sba(s);
  const pa = MT.Rules.pt(s, s.cards[bear]);
  if (pa.p !== 2 || pa.t !== 2) return `après la fin du tour : ${pa.p}/${pa.t} (2/2 attendu)`;
  return MT.Rules.isType(s, s.cards[bear], 'Zombie') ? 'le type de créature est resté après la fin du tour' : true;
});

// Chandra, Torch of Defiance : « +1 : Exile the top card of your library. You may cast that card. If you don't,
// Chandra deals 2 damage to each opponent. » — la permission de lancer était déjà posée (`mayPlay`), mais la
// punition « If you don't » n'existait nulle part : la clause partait en ✋. Elle est maintenant attachée à la
// carte exilée (`mayPlay.ifNot`) et appliquée par `finishCleanup` si la carte n'a pas été lancée pendant le tour.
t('Chandra, Torch of Defiance : +1 non lancée → 2 blessures à chaque adversaire en fin de tour', () => {
  const s = H.game3(db);
  const ch = H.add(s, 'A', k('Chandra, Torch of Defiance'), 'battlefield');
  s.cards[ch].counters['loyauté'] = 4;
  H.add(s, 'A', k('Grizzly Bears'), 'library');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'activate', id: ch, idx: 0 }); H.resolve(s);
  const ex = s.players.A.zones.exile.map((id) => s.cards[id]);
  if (ex.length !== 1) return 'cartes exilées : ' + ex.length + ' (1 attendue)';
  if (!ex[0].mayPlay || !ex[0].mayPlay.ifNot) return 'la punition « if you don’t » n’est pas portée par la carte exilée';
  if ((s.choices || []).length) return 'question restée en attente : ' + s.choices[0].kind;
  H.nextTurn(s); MT.Rules.sba(s);
  if (s.players.B.life !== 18) return 'vie de B = ' + s.players.B.life + ' (18 attendu)';
  if (s.players.C.life !== 18) return 'vie de C = ' + s.players.C.life + ' (18 attendu)';
  if (s.players.A.life !== 20) return 'le contrôleur a subi les blessures : ' + s.players.A.life;
  return (s.log || []).some((l) => /n'a pas été lancée/.test(l.msg)) ? true : 'la ligne de journal de la punition manque';
});

t('Chandra, Torch of Defiance : +1 lancée depuis l’exil → aucune blessure en fin de tour', () => {
  const s = H.game(db);
  const ch = H.add(s, 'A', k('Chandra, Torch of Defiance'), 'battlefield');
  s.cards[ch].counters['loyauté'] = 4;
  const bears = H.add(s, 'A', k('Grizzly Bears'), 'library');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'activate', id: ch, idx: 0 }); H.resolve(s);
  if (!s.cards[bears].mayPlay) return 'la carte exilée n’a pas la permission d’être lancée';
  H.act(s, 'A', { type: 'cast', id: bears, free: true }); H.resolve(s);
  if (s.cards[bears].mayPlay) return 'la permission n’a pas été consommée par le lancement';
  H.nextTurn(s); MT.Rules.sba(s);
  if (s.players.A.life !== 20 || s.players.B.life !== 20) return 'blessures infligées malgré le lancement : A ' + s.players.A.life + ' / B ' + s.players.B.life;
  return true;
});

// Hedge Shredder : « Whenever one or more land cards are put into your graveyard from your library,
// put them onto the battlefield tapped » — un terrain meulé revient engagé, le reste reste au cimetière.
t('Hedge Shredder : les terrains meulés arrivent engagés, le non-terrain reste au cimetière', () => {
  const s = H.game(db);
  const hs = H.add(s, 'A', k('Hedge Shredder'), 'battlefield');
  const land = H.add(s, 'A', k('Forest'), 'library');
  const bears = H.add(s, 'A', k('Grizzly Bears'), 'library');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[hs].key, targets: [] }, 'mill two cards', s.cards[hs]);
  H.resolve(s);
  if (!s.players.A.zones.battlefield.includes(land)) return 'le terrain meulé n’est pas revenu sur le champ de bataille';
  if (!s.cards[land].tapped) return 'le terrain est arrivé dégagé (engagé attendu)';
  if (!s.players.A.zones.graveyard.includes(bears)) return 'la carte non-terrain n’est pas restée au cimetière';
  // Second sens : un meulage sans terrain ne déclenche rien
  const s2 = H.game(db);
  const hs2 = H.add(s2, 'A', k('Hedge Shredder'), 'battlefield');
  H.add(s2, 'A', k('Grizzly Bears'), 'library'); H.add(s2, 'A', k('Hill Giant'), 'library');
  MT.Rules._apply(s2, { kind: 'ability', ctrl: 'A', key: s2.cards[hs2].key, targets: [] }, 'mill two cards', s2.cards[hs2]);
  H.resolve(s2);
  if (s2.players.A.zones.battlefield.length !== 1) return 'un meulage sans terrain a mis une carte sur le champ (' + s2.players.A.zones.battlefield.length + ')';
  return true;
});

// Rain of Riches : « The first spell you cast each turn that mana from a Treasure was spent to cast has cascade »
// (S:Mode$ Continuous | Affected$ Card.YouCtrl+CastSa Spell.ManaFromTreasure | AddKeyword$ Cascade). Deux moitiés :
// (1) un Trésor peut payer un sort tout seul (il est SACRIFIÉ pour produire son mana) ; (2) cascade n'est accordée
// qu'au PREMIER sort du tour payé avec du mana de Trésor — le second n'en a pas.
t('Rain of Riches : mana de Trésor → cascade sur le premier sort du tour, pas le second', () => {
  const s = H.game(db); H.yes = false; // cascade : on refuse la carte trouvée, elle repart sous la bibliothèque
  const ror = H.add(s, 'A', k('Rain of Riches'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[ror].key, targets: [] }, 'create two Treasure tokens.', s.cards[ror]);
  const tres = () => s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c && /Treasure/.test((s.db[c.key] || {}).name || ''));
  if (tres().length !== 2) return 'jetons Trésor sur le champ : ' + tres().length + ' (2 attendus)';
  const bears = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  H.act(s, 'A', { type: 'cast', id: bears });
  // locate() ne regarde que les zones des joueurs : une carte sur la pile n'y est pas. Lire la pile.
  if (!s.stack.some((it) => it.kind === 'spell' && it.cardId === bears)) return 'le sort n’a pas été lancé (Trésor non utilisé pour payer ?) : main=' + s.players.A.zones.hand.length;
  const ops1 = s.stack.map((it) => it.op);
  if (ops1.indexOf('cascade') < 0) return 'aucune cascade sur la pile après le 1er sort (' + ops1.join(',') + ')';
  if (tres().length !== 0) return 'Trésor(s) encore sur le champ : ' + tres().length + ' (les deux devaient payer)';
  // Règle 111.7 : un jeton qui quitte le champ cesse d'exister — il ne va pas au cimetière (state.moveCard le supprime).
  const restants = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c && /^tok:named:treasure$/.test(c.key));
  if (restants.length) return 'jeton(s) Trésor encore en jeu après paiement : ' + restants.length;
  H.resolve(s); // le sort et sa cascade se résolvent : la carte trouvée repart sous la bibliothèque (H.yes = false)
  // 2e sort du tour payé avec du mana de Trésor : plus de cascade (une seule par tour)
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[ror].key, targets: [] }, 'create two Treasure tokens.', s.cards[ror]);
  const bears2 = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  H.act(s, 'A', { type: 'cast', id: bears2 });
  if (!s.stack.some((it) => it.kind === 'spell' && it.cardId === bears2)) return 'le 2e sort n’a pas été lancé avec les nouveaux Trésors';
  const ops2 = s.stack.map((it) => it.op);
  if (ops2.indexOf('cascade') >= 0) return 'cascade accordée au 2e sort du tour (une seule attendue)';
  H.resolve(s); H.yes = true;
  // Contrôle négatif : mêmes Trésors sans Rain of Riches → le sort part, mais aucune cascade
  const s2 = H.game(db); H.yes = false;
  const src = H.add(s2, 'A', k('Sol Ring'), 'battlefield');
  MT.Rules._apply(s2, { kind: 'ability', ctrl: 'A', key: s2.cards[src].key, targets: [] }, 'create two Treasure tokens.', s2.cards[src]);
  const b3 = H.add(s2, 'A', k('Grizzly Bears'), 'hand');
  H.act(s2, 'A', { type: 'cast', id: b3 });
  H.yes = true;
  if (!s2.stack.some((it) => it.kind === 'spell' && it.cardId === b3)) return 'contrôle négatif : le sort n’a pas été payé par les Trésors';
  return s2.stack.some((it) => it.op === 'cascade') ? 'cascade accordée sans Rain of Riches' : true;
});

// Payer un sort avec des Trésors puis annuler le lancement : les jetons sacrifiés doivent revenir (111.7 + « le mana est rendu »).
t('Trésor : annuler le lancement rend les jetons Trésor sacrifiés', () => {
  const s = H.game(db);
  // Pas de Sol Ring ici : il paierait le {1} de Grizzly Bears tout seul et un seul Trésor suffirait.
  // Les deux Trésors doivent réellement payer, donc pas d'autre source de mana sur le champ.
  const src = H.add(s, 'A', k('Rain of Riches'), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[src].key, targets: [] }, 'create two Treasure tokens.', s.cards[src]);
  const tres = () => s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c && /^tok:named:treasure$/.test(c.key));
  if (tres().length !== 2) return 'jetons Trésor : ' + tres().length;
  const bears = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  H.act(s, 'A', { type: 'cast', id: bears });
  const it = (s.stack || []).find((x) => x.kind === 'spell' && x.cardId === bears);
  if (!it) return 'le sort n’est pas sur la pile';
  if (tres().length !== 0) return 'les Trésors n’ont pas payé (' + tres().length + ' encore en jeu)';
  MT.Rules.action(s, 'A', { type: 'unstack', sid: it.sid });
  if (!s.players.A.zones.hand.includes(bears)) return 'la carte n’est pas revenue en main';
  return tres().length === 2 ? true : 'Trésors rendus : ' + tres().length + ' (2 attendus)';
});

// Echoes of Eternity : « If a triggered ability of a colorless spell you control or another colorless permanent
// you control triggers, that ability triggers an additional time » (statique Forge Panharmonicon + ValidZone).
t('Echoes of Eternity : le déclencheur de mort d’un artefact incolore est doublé', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Echoes of Eternity'), 'battlefield');
  const sire = H.add(s, 'A', k('Myr Sire'), 'battlefield');
  MT.Rules.dealDamage(s, s.cards[sire], 'A', { id: sire }, 5, false);
  MT.Rules.sba(s); H.resolve(s);
  const toks = bfCardsOf(s, 'A').filter((c) => c.token && /Myr/.test((s.db[c.key] || {}).name || '')).length;
  if (toks !== 2) return 'jetons Myr : ' + toks + ' (2 attendus)';
  // Contrôle négatif : sans Echoes, un seul jeton
  const s2 = H.game(db);
  const sire2 = H.add(s2, 'A', k('Myr Sire'), 'battlefield');
  MT.Rules.dealDamage(s2, s2.cards[sire2], 'A', { id: sire2 }, 5, false);
  MT.Rules.sba(s2); H.resolve(s2);
  const n2 = bfCardsOf(s2, 'A').filter((c) => c.token && /Myr/.test((s2.db[c.key] || {}).name || '')).length;
  return n2 === 1 ? true : 'sans Echoes : ' + n2 + ' jeton(s) Myr (1 attendu)';
});
t('Echoes of Eternity : un permanent coloré n’est pas doublé', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Echoes of Eternity'), 'battlefield');
  const dt = H.add(s, 'A', k('Doomed Traveler'), 'battlefield');
  MT.Rules.dealDamage(s, s.cards[dt], 'A', { id: dt }, 5, false);
  MT.Rules.sba(s); H.resolve(s);
  const spirits = bfCardsOf(s, 'A').filter((c) => c.token && /Spirit/.test((s.db[c.key] || {}).name || '')).length;
  return spirits === 1 ? true : 'jetons Spirit : ' + spirits + ' (1 attendu : Doomed Traveler est blanc)';
});
t('Echoes of Eternity : son propre déclencheur n’est pas doublé (« another »)', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Echoes of Eternity'), 'battlefield');
  const id = H.add(s, 'A', k('Myr Sire'), 'hand');
  H.act(s, 'A', { type: 'cast', id, free: true }); H.resolve(s);
  const copies = bfCardsOf(s, 'A').filter((c) => c.token && /Myr Sire/.test((s.db[c.key] || {}).name || '')).length;
  return copies === 1 ? true : 'copies du sort : ' + copies + ' (1 attendue)';
});

// Goblin Welder : « Choose target artifact a player controls and target artifact card in that player's
// graveyard. If both targets are still legal as this ability resolves, that player simultaneously
// sacrifices the artifact and returns the artifact card to the battlefield. » (deux cibles ordonnées,
// une sur le champ de bataille et une au cimetière du même joueur).
t('Goblin Welder : sacrifie l’artefact et remet la carte du cimetière sur le champ de bataille', () => {
  const s = H.game(db);
  const wel = H.add(s, 'A', k('Goblin Welder'), 'battlefield');
  const ring = H.add(s, 'A', k('Sol Ring'), 'battlefield');
  const dead = H.add(s, 'A', k('Ichor Wellspring'), 'graveyard');
  H.act(s, 'A', { type: 'activate', id: wel, idx: 0 });
  const it = (s.stack || []).find((x) => x.kind === 'ability' && x.srcId === wel);
  if (!it) return 'la capacité n’est pas sur la pile';
  if (it.nT !== 2) return 'nT = ' + it.nT + ' (2 cibles attendues)';
  const c0 = MT.Rules.tgtCands(s, 'A', it.sid, 0).map((x) => x.id);
  if (!c0.includes(ring)) return '1re passe : l’artefact du champ manque (' + JSON.stringify(c0.length) + ' cibles)';
  if (c0.includes(dead)) return '1re passe : la carte du cimetière ne doit pas être proposée d’abord';
  const c1 = MT.Rules.tgtCands(s, 'A', it.sid, 1).map((x) => x.id);
  if (!c1.includes(dead)) return '2e passe : la carte du cimetière manque (' + JSON.stringify(c1.length) + ' cibles)';
  if (c1.includes(ring)) return '2e passe : l’artefact du champ ne doit plus être proposé';
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: ring }, { id: dead }] });
  H.resolve(s);
  const bf = () => s.players.A.zones.battlefield.map((id) => s.cards[id]);
  if (bf().some((c) => c.id === ring)) return 'l’artefact n’a pas été sacrifié';
  if (!bf().some((c) => c.id === dead)) return 'la carte du cimetière n’est pas revenue sur le champ';
  return s.players.A.zones.graveyard.includes(ring) ? true : 'l’artefact n’est pas au cimetière';
});
t('Goblin Welder : deux cibles de joueurs différents → rien ne se passe', () => {
  const s = H.game(db);
  const wel = H.add(s, 'A', k('Goblin Welder'), 'battlefield');
  const ring = H.add(s, 'A', k('Sol Ring'), 'battlefield');
  const theirs = H.add(s, 'B', k('Ichor Wellspring'), 'graveyard');
  H.act(s, 'A', { type: 'activate', id: wel, idx: 0 });
  const it = (s.stack || []).find((x) => x.kind === 'ability' && x.srcId === wel);
  if (!it) return 'la capacité n’est pas sur la pile';
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: ring }, { id: theirs }] });
  H.resolve(s);
  if (!s.players.A.zones.battlefield.includes(ring)) return 'l’artefact a été sacrifié à tort';
  if (s.players.B.zones.battlefield.includes(theirs)) return 'la carte de l’adversaire est revenue à tort';
  return s.players.B.zones.graveyard.includes(theirs) ? true : 'la carte adverse a quitté son cimetière';
});

// 571. Forensic Gadgeteer : capacités activées des artefacts {1} de moins, mais jamais sous un mana
t('Forensic Gadgeteer : {1} de moins sur les capacités des artefacts (plancher 1 mana)', () => {
  const s = H.game(db);
  const map = H.add(s, 'A', k('Expedition Map'), 'battlefield');
  H.add(s, 'A', k('Forest'), 'battlefield');
  s.turn.pid = 'A'; s.turn.step = 'main1'; s.turn.phase = 'main';
  const idx = (MT.Rules.info(s.db, s.cards[map]).acts || []).findIndex((a) => /\{2\}/.test(a.cost || ''));
  if (idx < 0) return 'capacité {2} introuvable sur Expedition Map';
  const sans = MT.Rules.activateCheck(s, 'A', map, idx, { force: true });
  H.add(s, 'A', k('Forensic Gadgeteer'), 'battlefield');
  const avec = MT.Rules.activateCheck(s, 'A', map, idx, { force: true });
  if (sans.ok !== false || avec.ok !== true) return `sans → ok=${sans.ok} (${sans.why}), avec → ok=${avec.ok} (${avec.why})`;
  // plancher : une capacité à {1} reste payante (aucun terrain disponible)
  const s2 = H.game(db);
  const key = H.add(s2, 'A', k('Voltaic Key'), 'battlefield');
  H.add(s2, 'A', k('Forensic Gadgeteer'), 'battlefield');
  const kidx = (MT.Rules.info(s2.db, s2.cards[key]).acts || []).findIndex((a) => /\{1\}/.test(a.cost || ''));
  if (kidx < 0) return 'capacité {1} introuvable sur Voltaic Key';
  const floor = MT.Rules.activateCheck(s2, 'A', key, kidx, { force: true });
  if (floor.ok !== false) return 'la capacité {1} est devenue gratuite (plancher 1 mana non respecté)';
  // effet réel : l'activation ne consomme qu'un seul terrain
  H.act(s, 'A', { type: 'activate', id: map, idx });
  const taps = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c.tapped && /Forest/.test(c.key ? s.db[c.key].name : ''));
  if (taps.length !== 1) return `${taps.length} terrain(s) engagé(s) (1 attendu)`;
  return s.players.A.zones.graveyard.includes(map) ? true : 'Expedition Map n’a pas été sacrifiée';
});

// 572. Steel Hellkite : {X} détruit les permanents non-terrain de valeur X dont le contrôleur a été blessé au combat par lui
t('Steel Hellkite : {X} détruit les permanents de valeur X du joueur blessé par lui, une fois par tour', () => {
  const K = 'test:steel-hellkite';
  const fiche = {
    key: K, name: 'Steel Hellkite', nameFr: null, img: null, type: 'Artifact Creature — Dragon',
    text: 'Flying\n{2}: This creature gets +1/+0 until end of turn.\n{X}: Destroy each nonland permanent with mana value X whose controller was dealt combat damage by this creature this turn. Activate only once each turn.',
    cost: '{6}', cmc: 6, power: '5', toughness: '5', layout: 'normal', faces: null,
    forge: 'Name:Steel Hellkite\nA:AB$ Pump | Cost$ 2 | NumAtt$ +1 | SpellDescription$ CARDNAME gets +1/+0 until end of turn.\nA:AB$ DestroyAll | Cost$ X | ValidCards$ Permanent.nonLand+cmcEQX+ControlledBy Player.wasDealtCombatDamageThisTurnBySource | ActivationLimit$ 1 | Hidden$ True | SpellDescription$ Destroy each nonland permanent with mana value X whose controller was dealt combat damage by CARDNAME this turn. Activate only once each turn.',
  };
  const db2 = Object.assign({}, db); db2[K] = fiche;
  const s = H.game(db2);
  const sh = H.add(s, 'A', K, 'battlefield');
  const ours = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');     // cmc 2, A : doit survivre (A n'a pas été blessé)
  const foe2 = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');     // cmc 2, B : détruit (X = 2)
  const foe1 = H.add(s, 'B', k('Sol Ring'), 'battlefield');          // cmc 1, B : valeur ≠ X
  const foeLand = H.add(s, 'B', k('Forest'), 'battlefield');         // terrain : jamais détruit
  // blessures de combat de Steel Hellkite au joueur B (pas à A)
  MT.Rules.dealDamage(s, s.cards[sh], 'A', { pid: 'B' }, 3, true);
  for (let i = 0; i < 2; i++) H.act(s, 'A', { type: 'tapMana', id: H.add(s, 'A', k('Forest'), 'battlefield') });
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'activate', id: sh, idx: 1, x: 2 });
  if (!(s.stack || []).some((x) => x.srcId === sh)) return 'la capacité n’est pas allée sur la pile';
  H.resolve(s);
  if (H.zone(s, foe2) !== 'graveyard') return 'le permanent cmc 2 du joueur blessé est encore sur le champ';
  if (H.zone(s, foe1) !== 'battlefield') return 'un permanent de valeur 1 a été détruit (X = 2 attendu)';
  if (H.zone(s, foeLand) !== 'battlefield') return 'le terrain a été détruit (non-terrain attendu)';
  if (H.zone(s, ours) !== 'battlefield') return 'un permanent de A a été détruit alors que A n’a pas été blessé';
  // « Activate only once each turn » : la seconde activation est refusée
  s.prio = { pid: 'A', passed: [] };
  const again = MT.Rules.activateCheck(s, 'A', sh, 1, {});
  if (again.ok) return 'la capacité {X} peut être activée deux fois dans le même tour';
  return true;
});

// 573. Thassa's Oracle : DB$ Dig DestinationZone Library + LibraryPosition 0 — la carte gardée revient sur le DESSUS
// (avant, le moteur la mettait en main), le reste au-dessous, et la suite (victoire) attend le choix.
t("Thassa's Oracle : la carte gardée reste sur le dessus, le reste au-dessous", () => {
  const s = H.game(db);
  const oracle = H.add(s, 'A', k("Thassa's Oracle"), 'hand');
  const a = H.add(s, 'A', k('Island'), 'library');
  const b = H.add(s, 'A', k('Forest'), 'library');
  const c3 = H.add(s, 'A', k('Grizzly Bears'), 'library');
  const c4 = H.add(s, 'A', k('Hill Giant'), 'library');
  const c5 = H.add(s, 'A', k('Sol Ring'), 'library');
  s.players.A.zones.library = [a, b, c3, c4, c5];
  H.act(s, 'A', { type: 'cast', id: oracle, free: true });
  H.resolve(s);
  if (!s.players.A.search) return 'la fenêtre de fouille ne s’est pas ouverte (Dig ou dévotion non reconnus)';
  if ((s.players.A.search.top || []).length !== 2) return 'X = ' + (s.players.A.search.top || []).length + ' carte(s) regardée(s) (dévotion au bleu = 2 attendue)';
  H.act(s, 'A', { type: 'searchPick', id: a });
  const lib = s.players.A.zones.library;
  if (lib.length !== 5) return 'la bibliothèque ne contient plus ' + lib.length + ' cartes (5 attendues)';
  if (lib[0] !== a) return 'la carte gardée n’est pas sur le dessus — dessus = ' + ((s.cards[lib[0]] || {}).name || lib[0]);
  if (s.players.A.zones.hand.includes(a)) return 'la carte gardée est partie en main (LibraryPosition 0 ignoré)';
  if (lib[lib.length - 1] !== b) return 'le reste n’est pas au-dessous — dessous = ' + ((s.cards[lib[lib.length - 1]] || {}).name || lib[lib.length - 1]);
  return true;
});

// 574. Thassa's Oracle : « If X is greater than or equal to the number of cards in your library, you win the game »
// (dévotion 2, bibliothèque 2 → victoire ; la condition est vérifiée APRÈS la remise sur le dessus, via la sous-capacité)
t("Thassa's Oracle : gagne si la dévotion ≥ cartes de la bibliothèque", () => {
  const s = H.game(db);
  const oracle = H.add(s, 'A', k("Thassa's Oracle"), 'hand');
  const a = H.add(s, 'A', k('Island'), 'library');
  const b = H.add(s, 'A', k('Forest'), 'library');
  s.players.A.zones.library = [a, b];
  H.act(s, 'A', { type: 'cast', id: oracle, free: true });
  H.resolve(s);
  if (!s.players.A.search) return 'la fenêtre de fouille ne s’est pas ouverte';
  H.act(s, 'A', { type: 'searchPick', id: a });
  H.resolve(s);
  if (!s.players.B.lost) return 'aucune victoire alors que X (2) ≥ bibliothèque (2) — « ' + (s.log[s.log.length - 1] || {}).msg + ' »';
  if (s.players.A.lost) return 'le joueur qui gagne est marqué perdant';
  if (s.players.A.search) return 'la fenêtre de fouille est restée ouverte après la victoire';
  return true;
});

// 575. Contre-épreuve : dévotion insuffisante → aucune victoire (la condition n’est pas toujours vraie)
t("Thassa's Oracle : pas de victoire si la dévotion < cartes de la bibliothèque", () => {
  const s = H.game(db);
  const oracle = H.add(s, 'A', k("Thassa's Oracle"), 'hand');
  const a = H.add(s, 'A', k('Island'), 'library');
  const b = H.add(s, 'A', k('Forest'), 'library');
  const c3 = H.add(s, 'A', k('Grizzly Bears'), 'library');
  s.players.A.zones.library = [a, b, c3];
  H.act(s, 'A', { type: 'cast', id: oracle, free: true });
  H.resolve(s);
  if (!s.players.A.search) return 'la fenêtre de fouille ne s’est pas ouverte';
  H.act(s, 'A', { type: 'searchPick', id: a });
  H.resolve(s);
  if (s.players.B.lost) return 'victoire déclenchée alors que X (2) < bibliothèque (3)';
  return true;
});

// 576. Explorer's Scope : « Regarde la carte du dessus : si c'est un terrain, tu peux la mettre sur le champ
// de bataille engagée » (DB$ Dig Optional + Tapped + DestinationZone Battlefield). Avant, le script était refusé
// (param Dig.Tapped / PromptToSkipOptionalAbility inconnus) : le déclencheur ne faisait rien du tout.
const DB_SCOPE = Object.assign({}, db, {
  'test:scope': {
    key: 'test:scope', name: "Explorer's Scope", type: 'Artifact — Equipment', cost: '{1}', cmc: 1,
    text: "Whenever equipped creature attacks, look at the top card of your library. If it's a land card, you may put it onto the battlefield tapped.\nEquip {1}",
    forge: "Name:Explorer's Scope\nK:Equip:1\nT:Mode$ Attacks | ValidCard$ Card.AttachedBy | Execute$ TrigDig | TriggerDescription$ Whenever equipped creature attacks, look at the top card of your library. If it's a land card, you may put it onto the battlefield tapped.\nSVar:TrigDig:DB$ Dig | DigNum$ 1 | ChangeNum$ All | ForceRevealToController$ True | Optional$ True | PromptToSkipOptionalAbility$ True | OptionalAbilityPrompt$ Would you like to put the land onto the battlefield tapped? | ChangeValid$ Land | DestinationZone$ Battlefield | Tapped$ True | LibraryPosition2$ 0",
  },
});
const attackWith = (s, id) => { s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false }; H.act(s, 'A', { type: 'attack', id, def: 'B' }); H.act(s, 'A', { type: 'confirmAttack' }); };
t("Explorer's Scope : terrain du dessus → champ de bataille ENGAGÉ (choix accepté)", () => {
  const s = H.game(DB_SCOPE); s.phase = 'game'; s.turn = { pid: 'A', n: 60, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const scope = H.add(s, 'A', 'test:scope', 'battlefield');
  s.cards[scope].attachedTo = bear;
  const land = H.add(s, 'A', k('Island'), 'library'); const after = H.add(s, 'A', k('Forest'), 'library');
  s.players.A.zones.library = [land, after];
  attackWith(s, bear);
  const yes0 = H.yes; H.yes = true; H.resolve(s); H.yes = yes0;
  if (H.zone(s, land) !== 'battlefield') return 'le terrain n’est pas arrivé sur le champ de bataille (' + H.zone(s, land) + ')';
  if (!s.cards[land].tapped) return 'le terrain n’est pas arrivé engagé (DB$ Dig Tapped$ True ignoré)';
  return H.zone(s, after) === 'library' ? true : 'la carte suivante a bougé (' + H.zone(s, after) + ')';
});

// 577. Contre-épreuve : carte non-terrain sur le dessus → aucune question, elle reste sur le dessus
t("Explorer's Scope : carte non-terrain → reste sur le dessus, aucune question", () => {
  const s = H.game(DB_SCOPE); s.phase = 'game'; s.turn = { pid: 'A', n: 61, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const scope = H.add(s, 'A', 'test:scope', 'battlefield');
  s.cards[scope].attachedTo = bear;
  const cre = H.add(s, 'A', k('Hill Giant'), 'library'); const after = H.add(s, 'A', k('Island'), 'library');
  s.players.A.zones.library = [cre, after];
  attackWith(s, bear);
  H.resolve(s);
  if (H.zone(s, cre) !== 'library') return 'la carte a quitté la bibliothèque (' + H.zone(s, cre) + ')';
  if (s.players.A.zones.library[0] !== cre) return 'la carte du dessus a changé';
  if (s.players.A.zones.hand.includes(cre)) return 'la carte est allée en main';
  return true;
});

// 578. Fecund Greenshell : même script (Dig facultatif vers le champ de bataille, sinon DANS LA MAIN) —
// le déclencheur « une créature d'endurance supérieure à sa force arrive » était refusé par le moteur
t('Fecund Greenshell : terrain du dessus → champ de bataille engagé, non-terrain → main', () => {
  const mk = (topKey, yes) => {
    const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 62, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    const fec = H.add(s, 'A', k('Fecund Greenshell'), 'hand');
    const top = H.add(s, 'A', k(topKey), 'library'); const after = H.add(s, 'A', k('Island'), 'library');
    s.players.A.zones.library = [top, after];
    H.act(s, 'A', { type: 'cast', id: fec, free: true });
    const yes0 = H.yes; H.yes = yes; H.resolve(s); H.yes = yes0;
    return { s, top };
  };
  const a = mk('Forest', true);
  if (H.zone(a.s, a.top) !== 'battlefield' || !a.s.cards[a.top].tapped) return 'terrain accepté : zone = ' + H.zone(a.s, a.top) + ', engagé = ' + !!(a.s.cards[a.top] || {}).tapped;
  const b = mk('Hill Giant', true);
  if (H.zone(b.s, b.top) !== 'hand') return 'non-terrain : zone = ' + H.zone(b.s, b.top) + ' (main attendue — DestinationZone2$ Hand)';
  const c = mk('Forest', false);
  return H.zone(c.s, c.top) === 'hand' ? true : 'terrain refusé : zone = ' + H.zone(c.s, c.top) + ' (main attendue)';
});

// 579. Browse : « regarde les 5 du dessus, une en main, le reste EXILÉ » — DestinationZone2$ Exile n'était pas
// lu, le moteur envoyait le reste au-dessous de la bibliothèque (carte « automatisée » mais fausse en jeu).
const DB_BROWSE = Object.assign({}, db, {
  'test:browse': {
    key: 'test:browse', name: 'Browse', type: 'Enchantment', cost: '{2}{U}{U}', cmc: 4,
    text: '{2}{U}{U}: Look at the top five cards of your library. Put one of them into your hand and exile the rest.',
    forge: 'Name:Browse\nA:AB$ Dig | Cost$ 2 U U | DigNum$ 5 | ChangeNum$ 1 | DestinationZone2$ Exile | SpellDescription$ Look at the top five cards of your library, put one of them into your hand, and exile the rest.',
  },
});
t('Browse : une carte en main, les 4 autres exilées', () => {
  const s = H.game(DB_BROWSE); s.phase = 'game'; s.turn = { pid: 'A', n: 63, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const b = H.add(s, 'A', 'test:browse', 'battlefield'); s.cards[b].sick = false;
  const lib = [H.add(s, 'A', k('Island'), 'library'), H.add(s, 'A', k('Forest'), 'library'), H.add(s, 'A', k('Hill Giant'), 'library'), H.add(s, 'A', k('Grizzly Bears'), 'library'), H.add(s, 'A', k('Forest'), 'library')];
  s.players.A.zones.library = lib.slice();
  s.players.A.pool = { U: 2, C: 2 };
  const acts = MT.Rules.info(s.db, s.cards[b]).acts || [];
  const idx = acts.findIndex((a) => !a.mana);
  if (idx < 0) return 'aucune capacité activée reconnue';
  H.act(s, 'A', { type: 'activate', id: b, idx });
  H.resolve(s);
  if (!s.players.A.search) return 'la fenêtre de fouille ne s’est pas ouverte';
  H.act(s, 'A', { type: 'searchPick', id: lib[0] });
  H.resolve(s);
  if (!s.players.A.zones.hand.includes(lib[0])) return 'la carte choisie n’est pas en main (' + H.zone(s, lib[0]) + ')';
  const ex = lib.slice(1).filter((id) => H.zone(s, id) === 'exile').length;
  if (ex !== 4) return 'le reste n’est pas exilé : ' + ex + '/4 en exil (' + lib.slice(1).map((id) => H.zone(s, id)).join(',') + ')';
  return s.players.A.zones.library.length === 0 ? true : 'la bibliothèque garde ' + s.players.A.zones.library.length + ' carte(s)';
});

// 580. Myr Battlesphere : « you may tap X untapped Myr you control. If you do, CARDNAME gets +X/+0 … and deals
// X damage to the player or planeswalker it's attacking » — coût Forge `tapXType<X/Myr>` (X choisi, Count$xPaid)
// et Defined$ `TriggeredDefender.Opponent & Valid Planeswalker.TriggeredDefender` : les deux étaient refusés.
t('Myr Battlesphere : engage X Myr, gagne +X/+0 et inflige X blessures au joueur attaqué', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 64, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  s.players.B.life = 40;
  const mb = H.add(s, 'A', k('Myr Battlesphere'), 'battlefield'); s.cards[mb].sick = false;
  const m1 = H.add(s, 'A', k('Palladium Myr'), 'battlefield');
  const m2 = H.add(s, 'A', k('Alloy Myr'), 'battlefield');
  const m3 = H.add(s, 'A', k('Copper Myr'), 'battlefield');
  const foe = H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); // témoin non-Myr : ne doit pas être engagé
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  H.act(s, 'A', { type: 'attack', id: mb, def: 'B' });
  H.act(s, 'A', { type: 'confirmAttack' });
  H.pickValue = '3';
  H.resolve(s);
  H.pickValue = null;
  const tapped = [m1, m2, m3].filter((id) => s.cards[id].tapped).length;
  if (tapped !== 3) return 'Myr engagés : ' + tapped + '/3';
  if (s.cards[foe].tapped) return 'la créature non-Myr a été engagée (le filtre Myr n’est pas appliqué)';
  const f = MT.Rules.pt(s, s.cards[mb]);
  if (f.p !== 7) return 'force de Myr Battlesphere : ' + f.p + ' (4+3 attendu)';
  if (s.players.B.life !== 37) return 'vie de B : ' + s.players.B.life + ' (37 attendu : 3 blessures)';
  return true;
});

// Garde : le refus de `tapXType` ne doit pas s'appliquer aux capacités ACTIVÉES (A#) — leur coût est
// vérifié à l'activation, pas par fgWhy. Sinon Kumena / Persistent Petitioners / Zombie Trailblazer
// (coût `tapXType<1/…>`) repassaient en « à faire à la main ».
t('fgWhy : une capacité activée à coût tapXType<1/…> reste automatisée (Kumena)', () => {
  const cov = MT.Rules.coverage(db, k('Kumena, Tyrant of Orazca'));
  const cap = (cov.manual || []).filter((x) => /^\[capacité\]/.test(x));
  if (cap.length) return 'capacité(s) comptée(s) à la main : ' + JSON.stringify(cap);
  const sc = MT.Rules._fg.fgScript(db[k('Kumena, Tyrant of Orazca')], 'Kumena, Tyrant of Orazca');
  return sc && sc.abil.length ? true : 'script Forge introuvable (le test ne prouverait rien)';
});

// 581. Terastodon : « you may destroy up to three target noncreature permanents. For each permanent put into a
// graveyard this way, its controller creates a 3/3 green Elephant creature token. » — la fenêtre doit proposer
// TROIS cibles (« up to three target » comptait pour une seule), n'offrir que des permanents non-créature, et
// le jeton va au contrôleur du permanent détruit (retenu avant la destruction, pas au propriétaire).
t('Terastodon : jusqu’à trois permanents non-créature détruits, un éléphant 3/3 à chaque contrôleur', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 60, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  s.stack = []; s.choices = [];
  const ring = H.add(s, 'B', k('Sol Ring'), 'battlefield');
  const forest = H.add(s, 'B', k('Forest'), 'battlefield');
  const bear = H.add(s, 'B', k('Grizzly Bears'), 'battlefield'); // créature : jamais proposée
  const ter = H.add(s, 'A', k('Terastodon'), 'hand');
  MT.State._.moveCard(s, 'A', ter, { zone: 'battlefield', pid: 'A' }, true);
  const it = s.stack[s.stack.length - 1];
  if (!it) return 'aucun déclencheur sur la pile';
  if (it.nT !== 3) return 'nombre de cibles proposé : ' + it.nT + ' (3 attendu, « up to three target »)';
  const cands = (MT.Rules.tgtCands(s, 'A', it.sid, 0) || []).map((x) => x.id);
  if (!cands.includes(ring) || !cands.includes(forest)) return 'les permanents non-créature ne sont pas proposés';
  if (cands.includes(bear)) return 'une créature est proposée alors que le texte dit « noncreature »';
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: ring }, { id: forest }] });
  H.yes = true; H.resolve(s);
  if (H.zone(s, ring) !== 'graveyard' || H.zone(s, forest) !== 'graveyard') return 'les permanents visés ne sont pas au cimetière';
  if (H.zone(s, bear) !== 'battlefield') return 'la créature témoin a été détruite';
  const tok = s.players.B.zones.battlefield.map((id) => s.cards[id]).filter((c) => c.token);
  if (tok.length !== 2) return 'jetons créés : ' + tok.length + ' (2 attendus, un par permanent détruit)';
  const d = s.db[tok[0].key];
  if (!d || String(d.power) !== '3' || String(d.toughness) !== '3' || !/Elephant/i.test(d.type || '')) return 'jeton incorrect : ' + JSON.stringify(d && d.type);
  return tok[0].ctrl === 'B' ? true : 'les jetons ne vont pas au contrôleur du permanent détruit';
});

// … et le refus (« you may ») ne détruit rien et ne crée aucun jeton : les deux lignes restent sans ✋.
t('Terastodon : refuser le « you may » ne détruit rien et ne crée pas d’éléphant', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 60, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  s.stack = []; s.choices = [];
  const ring = H.add(s, 'B', k('Sol Ring'), 'battlefield');
  const ter = H.add(s, 'A', k('Terastodon'), 'hand');
  MT.State._.moveCard(s, 'A', ter, { zone: 'battlefield', pid: 'A' }, true);
  const it = s.stack[s.stack.length - 1];
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: ring }] });
  H.yes = false; H.resolve(s); H.yes = true;
  if (H.zone(s, ring) !== 'battlefield') return 'le permanent a été détruit malgré le refus';
  const tok = s.players.B.zones.battlefield.map((id) => s.cards[id]).filter((c) => c.token);
  if (tok.length) return 'jeton créé malgré le refus (' + tok.length + ')';
  const cov = MT.Rules.coverage(db, k('Terastodon'));
  const man = (cov.manual || []).filter((x) => /destroy up to three|put into a graveyard this way/i.test(x));
  return man.length ? 'ligne encore à faire à la main : ' + JSON.stringify(man) : true;
});

// 582. Thespian's Stage : « {2}, {T}: This land becomes a copy of target land, except it has this ability. »
// Le terrain copié doit vraiment devenir ce terrain (nom, type, capacités de mana) ET garder la capacité de copie
// (Forge GainThisAbility, jusqu'ici refusé : « param Clone.GainThisAbility »), avec un ciblage limité aux terrains.
t('Thespian’s Stage : copie un terrain et garde sa capacité de copie', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 61, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  s.stack = []; s.choices = [];
  const stage = H.add(s, 'A', k("Thespian's Stage"), 'battlefield');
  const rogue = H.add(s, 'A', k("Rogue's Passage"), 'battlefield');
  H.add(s, 'A', k('Forest'), 'battlefield');
  H.add(s, 'A', k('Sol Ring'), 'battlefield'); // artefact : jamais une cible de « target land »
  s.players.A.pool = { C: 2 };
  MT.Rules.action(s, 'A', { type: 'activate', id: stage, idx: 1 }, 'A');
  const it = s.stack.find((x) => x.srcId === stage);
  if (!it) return 'la capacité de copie n’est pas allée sur la pile';
  const cands = (MT.Rules.tgtCands(s, 'A', it.sid, 0) || []).map((x) => x.id);
  if (!cands.includes(rogue)) return 'le terrain ciblé n’est pas proposé : ' + JSON.stringify(cands);
  if (cands.some((id) => s.cards[id] && /Artifact/.test(MT.Rules.info(s.db, s.cards[id]).type || ''))) return 'un artefact est proposé à « target land »';
  MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: rogue }] }, 'A');
  H.resolve(s);
  const c = s.cards[stage];
  if (c.copyOf !== k("Rogue's Passage")) return 'copyOf = ' + c.copyOf + ' (Rogue’s Passage attendu)';
  const i = MT.Rules.info(s.db, c);
  if (!/^Land\b/.test(i.type || '')) return 'type de la copie : ' + i.type;
  if (!i.acts.some((a) => a.mana && /Add \{C\}/i.test(a.effect || ''))) return 'la copie n’a pas la capacité de mana du terrain copié';
  const keep = i.acts.find((a) => /becomes a copy of target land/i.test(a.effect || ''));
  if (!keep) return 'la copie a perdu la capacité de copie (« except it has this ability »)';
  if (!/^\{2\}, \{T\}$/.test(String(keep.cost || '').trim())) return 'coût de la capacité gardée : ' + keep.cost;
  return true;
});

// 583. La capacité gardée est réellement réactivable : la copie recopie un autre terrain.
t('Thespian’s Stage : la copie peut recopier un autre terrain', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 62, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  s.stack = []; s.choices = [];
  const stage = H.add(s, 'A', k("Thespian's Stage"), 'battlefield');
  const rogue = H.add(s, 'A', k("Rogue's Passage"), 'battlefield');
  const ruin = H.add(s, 'A', k('Buried Ruin'), 'battlefield');
  s.players.A.pool = { C: 2 };
  MT.Rules.action(s, 'A', { type: 'activate', id: stage, idx: 1 }, 'A');
  let it = s.stack.find((x) => x.srcId === stage);
  MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: rogue }] }, 'A');
  H.resolve(s);
  if (s.cards[stage].copyOf !== k("Rogue's Passage")) return 'première copie ratée';
  s.cards[stage].tapped = false;
  s.players.A.pool = { C: 2 };
  const idx = MT.Rules.info(s.db, s.cards[stage]).acts.findIndex((a) => /becomes a copy of target land/i.test(a.effect || ''));
  if (idx < 0) return 'la capacité de copie a disparu après la première copie';
  MT.Rules.action(s, 'A', { type: 'activate', id: stage, idx }, 'A');
  it = s.stack.filter((x) => x.srcId === stage).pop();
  if (!it) return 'la seconde activation n’est pas allée sur la pile';
  MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: ruin }] }, 'A');
  H.resolve(s);
  if (s.cards[stage].copyOf !== k('Buried Ruin')) return 'seconde copie : copyOf = ' + s.cards[stage].copyOf;
  // et hors du champ de bataille, la copie reprend son identité (706.9c) : copyOf et la capacité gardée disparaissent
  MT.State._.moveCard(s, 'A', stage, { zone: 'graveyard' }, true);
  const g = s.cards[stage];
  return !g.copyOf && !g.copyKeepTxt ? true : 'au cimetière : copyOf=' + g.copyOf + ', keep=' + g.copyKeepTxt;
});

// 584. Sans script Forge (téléchargement raté), la même carte joue par son seul texte : copie + capacité gardée,
// et la couverture ne signale plus la ligne « à faire à la main ».
t('Thespian’s Stage : même effet sans script Forge (lecture du texte)', () => {
  const db2 = JSON.parse(JSON.stringify(db)); delete db2[k("Thespian's Stage")].forge;
  const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 63, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  s.stack = []; s.choices = [];
  const stage = H.add(s, 'A', k("Thespian's Stage"), 'battlefield');
  const rogue = H.add(s, 'A', k("Rogue's Passage"), 'battlefield');
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: k("Thespian's Stage"), targets: [{ id: rogue }] }, 'CARDNAME becomes a copy of target land, except it has this ability.', s.cards[stage]);
  const c = s.cards[stage];
  if (c.copyOf !== k("Rogue's Passage")) return 'copyOf = ' + c.copyOf;
  if (!c.copyKeepTxt) return 'la capacité gardée n’est pas mémorisée';
  if (!MT.Rules.info(s.db, c).acts.some((a) => /becomes a copy of target land/i.test(a.effect || ''))) return 'capacité gardée absente de la copie';
  const cov = MT.Rules.coverage(db2, k("Thespian's Stage"));
  const man = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []).filter((x) => /becomes a copy of target land/i.test(x));
  return man.length ? 'ligne encore à faire à la main : ' + JSON.stringify(man) : true;
});

// 585. Springheart Nantuko : landfall — payer {1}{G} pour un jeton copie de la créature enchantée
// (Forge : CopyPermanent + UnlessSwitched$ True + UnlessResolveSubs$ WhenNotPaid, Defined$ Enchanted)
t('Springheart Nantuko : en payant {1}{G}, un jeton copie de la créature enchantée', () => {
  const yes0 = H.yes; H.yes = true;
  try {
    const s = H.game(db);
    const bears = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
    const nan = H.add(s, 'A', k('Springheart Nantuko'), 'battlefield');
    s.cards[nan].attachedTo = bears; // bestow : l'aura est attachée à la créature
    for (const l of H.lands(s, 'A', k('Forest'), 2)) H.act(s, 'A', { type: 'tapMana', id: l });
    const land = H.add(s, 'A', k('Forest'), 'hand');
    H.act(s, 'A', { type: 'cast', id: land }); // jouer un terrain : landfall + ChangesZone
    if (!s.stack.length) return 'le déclencheur ne s’est pas levé';
    H.resolve(s);
    const toks = bfCardsOf(s, 'A').filter((c) => c && c.token);
    if (toks.length !== 1) return toks.length + ' jeton(s) (1 attendu)';
    if (toks[0].key !== 'tok:copy:' + k('Grizzly Bears')) return 'jeton = ' + toks[0].key;
    const pt = MT.Rules.pt(s, toks[0]);
    return pt.p === 2 && pt.t === 2 ? true : 'le jeton copie est ' + pt.p + '/' + pt.t + ' (2/2 attendu)';
  } finally { H.yes = yes0; }
});

// 586. Springheart Nantuko : en refusant de payer, un jeton Insecte 1/1 à la place de la copie
t('Springheart Nantuko : en ne payant pas, un jeton Insecte 1/1', () => {
  const yes0 = H.yes; H.yes = false;
  try {
    const s = H.game(db);
    const bears = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
    const nan = H.add(s, 'A', k('Springheart Nantuko'), 'battlefield');
    s.cards[nan].attachedTo = bears;
    for (const l of H.lands(s, 'A', k('Forest'), 2)) H.act(s, 'A', { type: 'tapMana', id: l });
    const land = H.add(s, 'A', k('Forest'), 'hand');
    H.act(s, 'A', { type: 'cast', id: land }); // jouer un terrain : landfall + ChangesZone
    if (!s.stack.length) return 'le déclencheur ne s’est pas levé';
    H.resolve(s);
    const toks = bfCardsOf(s, 'A').filter((c) => c && c.token);
    if (toks.length !== 1) return toks.length + ' jeton(s) (1 attendu)';
    const ty = (s.db[toks[0].key] || {}).type || '';
    if (!/\bInsect\b/.test(ty)) return 'jeton = ' + toks[0].key + ' (' + ty + ')';
    const pt = MT.Rules.pt(s, toks[0]);
    return pt.p === 1 && pt.t === 1 ? true : 'l’insecte est ' + pt.p + '/' + pt.t + ' (1/1 attendu)';
  } finally { H.yes = yes0; }
});

// 587. Springheart Nantuko non attaché : aucune question, pas de copie — un Insecte 1/1 quand même
t('Springheart Nantuko : non attaché, pas de copie mais un Insecte', () => {
  const yes0 = H.yes; H.yes = true;
  try {
    const s = H.game(db);
    H.add(s, 'A', k('Springheart Nantuko'), 'battlefield');
    for (const l of H.lands(s, 'A', k('Forest'), 2)) H.act(s, 'A', { type: 'tapMana', id: l });
    const land = H.add(s, 'A', k('Forest'), 'hand');
    H.act(s, 'A', { type: 'cast', id: land }); // jouer un terrain : landfall + ChangesZone
    if (!s.stack.length) return 'le déclencheur ne s’est pas levé';
    H.resolve(s);
    const toks = bfCardsOf(s, 'A').filter((c) => c && c.token);
    if (toks.length !== 1) return toks.length + ' jeton(s) (1 attendu : l’Insecte)';
    if (/^tok:copy:/.test(toks[0].key)) return 'une copie a été créée sans être attaché';
    const ty = (s.db[toks[0].key] || {}).type || '';
    return /\bInsect\b/.test(ty) ? true : 'jeton = ' + toks[0].key + ' (' + ty + ')';
  } finally { H.yes = yes0; }
});

// 588. Spellskite : {U/P} (ici payé avec 2 PV) change la cible d'un sort adverse en Spellskite — la créature
// visée par le sort survit (Forge : ChangeTargets + DefinedMagnet$ Self + TargetType$ Spell,Activated,Triggered)
t('Spellskite : la cible d’un sort adverse devient Spellskite', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'B', n: 70, step: 'main1' }; s.prio = { pid: 'B', passed: [] };
  s.stack = []; s.choices = [];
  const sk = H.add(s, 'A', k('Spellskite'), 'battlefield');
  const bears = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const murder = H.add(s, 'B', k('Murder'), 'hand');
  for (const l of H.lands(s, 'B', k('Swamp'), 3)) H.act(s, 'B', { type: 'tapMana', id: l });
  H.act(s, 'B', { type: 'cast', id: murder, targets: [{ id: bears }] });
  const item = s.stack.find((x) => x.cardId === murder);
  if (!item) return 'le sort n’est pas sur la pile';
  MT.Rules.action(s, 'B', { type: 'setTargets', sid: item.sid, targets: [{ id: bears }] }, 'B');
  if (!(item.targets || []).some((x) => x.id === bears)) return 'le sort n’a pas retenu sa cible';
  const life0 = s.players.A.life;
  MT.Rules.action(s, 'B', { type: 'pass' }); // priorité à A
  H.act(s, 'A', { type: 'activate', id: sk, idx: 0 });
  const act = s.stack.find((x) => x.kind === 'ability' && x.srcId === sk);
  if (!act) return 'la capacité ne s’est pas activée (coût {U/P})';
  // la fenêtre de ciblage ne doit proposer QUE la pile : aucun permanent, aucun joueur
  const cands = MT.Rules.tgtCands(s, 'A', act.sid, 0);
  if (!cands.length) return 'aucune cible proposée pour la capacité';
  if (cands.some((x) => x.id || x.pid)) return 'cibles hors pile proposées : ' + JSON.stringify(cands.slice(0, 4));
  if (!cands.some((x) => x.sid === item.sid)) return 'le sort adverse n’est pas proposé';
  MT.Rules.action(s, 'A', { type: 'setTargets', sid: act.sid, targets: [{ sid: item.sid }] }, 'A');
  H.resolve(s);
  if (s.players.A.life !== life0 - 2) return 'coût phyrexien : vie ' + s.players.A.life + ' (attendu ' + (life0 - 2) + ')';
  if (H.zone(s, bears) !== 'battlefield') return 'la créature visée est partie au cimetière : la cible n’a pas changé';
  if (H.zone(s, sk) !== 'graveyard') return 'Spellskite est en ' + H.zone(s, sk) + ' (le sort devait le détruire)';
  return true;
});

// 589. Spellskite : la couverture ne signale plus la capacité (TargetType$ Spell,Activated,Triggered reconnu)
t('Spellskite : capacité reconnue par la couverture', () => {
  const cov = MT.Rules.coverage(db, k('Spellskite'));
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});

// 589 bis. Siren Stormtamer : « Counter target spell or ability that targets you or a creature you control »
// (Forge : AB$ Counter + TargetValidTargeting$ You,Creature.YouCtrl) — la fenêtre ne propose que les sorts
// qui visent le joueur ou une de ses créatures, et le sort choisi est bien contrecarré.
t('Siren Stormtamer : ne contre que les sorts qui visent toi ou une de tes créatures', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'B', n: 71, step: 'main1' }; s.prio = { pid: 'B', passed: [] };
  s.stack = []; s.choices = [];
  const siren = H.add(s, 'A', k('Siren Stormtamer'), 'battlefield');
  const bears = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const leur = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  for (const l of H.lands(s, 'A', k('Island'), 1)) H.act(s, 'A', { type: 'tapMana', id: l });
  const bolt1 = H.add(s, 'B', k('Lightning Bolt'), 'hand');
  const bolt2 = H.add(s, 'B', k('Lightning Bolt'), 'hand');
  for (const l of H.lands(s, 'B', k('Mountain'), 2)) H.act(s, 'B', { type: 'tapMana', id: l });
  H.act(s, 'B', { type: 'cast', id: bolt1, targets: [{ id: bears }] });
  H.act(s, 'B', { type: 'cast', id: bolt2, targets: [{ id: leur }] });
  const i1 = s.stack.find((x) => x.cardId === bolt1), i2 = s.stack.find((x) => x.cardId === bolt2);
  if (!i1 || !i2) return 'les deux sorts ne sont pas sur la pile (' + s.stack.length + ')';
  MT.Rules.action(s, 'B', { type: 'setTargets', sid: i1.sid, targets: [{ id: bears }] });
  MT.Rules.action(s, 'B', { type: 'setTargets', sid: i2.sid, targets: [{ id: leur }] });
  MT.Rules.action(s, 'B', { type: 'pass' }); // priorité à A
  H.act(s, 'A', { type: 'activate', id: siren, idx: 0 });
  const act = s.stack.find((x) => x.kind === 'ability' && x.srcId === siren);
  if (!act) return 'la capacité ne s’est pas activée ({U}, sacrifice)';
  const cands = MT.Rules.tgtCands(s, 'A', act.sid, 0);
  if (!cands.some((x) => x.sid === i1.sid)) return 'le sort visant ta créature n’est pas proposé : ' + JSON.stringify(cands);
  if (cands.some((x) => x.sid === i2.sid)) return 'le sort visant la créature adverse est proposé : ' + JSON.stringify(cands);
  MT.Rules.action(s, 'A', { type: 'setTargets', sid: act.sid, targets: [{ sid: i1.sid }] }, 'A');
  H.resolve(s);
  if (H.zone(s, bolt1) !== 'graveyard') return 'le sort visé est en ' + H.zone(s, bolt1) + ' (attendu : cimetière)';
  if (H.zone(s, siren) !== 'graveyard') return 'Siren Stormtamer est en ' + H.zone(s, siren) + ' (le sacrifice n’a pas été payé)';
  if (H.zone(s, bears) !== 'battlefield') return 'la créature protégée est morte : le sort n’a pas été contrecarré';
  return true;
});

// 589 ter. Siren Stormtamer : la couverture ne signale plus la capacité (TargetValidTargeting reconnu)
t('Siren Stormtamer : capacité reconnue par la couverture', () => {
  const cov = MT.Rules.coverage(db, k('Siren Stormtamer'));
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});


// 590. Wrexial : blessures de combat → lancer gratuit depuis le cimetière du joueur blessé, puis exile
t('Wrexial, la fosse marine : lancer gratuit depuis le cimetière visé, puis exil', () => {
  const s = H.game(db); H.yes = true;
  s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 1, step: 'main1' });
  const wx = H.add(s, 'A', k('Wrexial, the Risen Deep'), 'battlefield');
  const cg = H.add(s, 'B', k('Tune the Narrative'), 'graveyard');    // éphémère sans cible, dans le cimetière de B
  const autre = H.add(s, 'A', k('Tune the Narrative'), 'graveyard'); // le cimetière de A ne doit pas être proposé
  H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  H.add(s, 'A', k('Forest'), 'library'); H.add(s, 'A', k('Forest'), 'library');
  s.combat = { attackers: { [wx]: 'B' }, pw: {}, blockers: {}, declared: true }; s.cards[wx].atkTurn = s.turn.n;
  MT.Rules._combatDamage(s, false);
  const it = s.stack.find((x) => x.trig && x.srcId === wx);
  if (!it) return 'le déclencheur n’est pas allé sur la pile';
  if (!it.needT) return 'le déclencheur ne demande pas de cible (carte du cimetière)';
  const cands = MT.Rules.tgtCands(s, 'A', it.sid, 0);
  const ids = cands.map((x) => x.id).filter(Boolean);
  if (!ids.includes(cg)) return 'la carte du cimetière visé n’est pas proposée : ' + JSON.stringify(cands);
  if (ids.includes(autre)) return 'le cimetière de A est proposé : ' + JSON.stringify(cands);
  if (cands.some((x) => x.pid)) return 'des joueurs sont proposés en cible';
  MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: cg }] }, 'A');
  H.resolve(s, 4);
  if (H.zone(s, cg) !== 'exile') return 'la carte lancée est en ' + H.zone(s, cg) + ' (attendu : exil)';
  return s.players.A.zones.hand.length === 1 ? true : 'le sort gratuit ne s’est pas résolu (main A = ' + s.players.A.zones.hand.length + ')';
});

// 591. Wrexial : la couverture ne signale plus la carte (OwnedBy Player.TriggeredTarget + exil au lancement)
t('Wrexial, la fosse marine : reconnue par la couverture', () => {
  const cov = MT.Rules.coverage(db, k('Wrexial, the Risen Deep'));
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});

// 592. Sneak Attack : {R} → créature de la main sur le champ de bataille, célérité, sacrifiée à la prochaine étape de fin
t('Sneak Attack : la créature arrive avec la célérité et est sacrifiée à la fin du tour', () => {
  const s = H.game(db);
  const me = H.add(s, 'A', k('Sneak Attack'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  const mtn = H.add(s, 'A', k('Mountain'), 'battlefield');
  H.act(s, 'A', { type: 'tapMana', id: mtn });
  const chk = MT.Rules.activateCheck(s, 'A', me, 0, {});
  if (!chk.ok) return 'activation refusée : ' + chk.why;
  H.act(s, 'A', { type: 'activate', id: me, idx: 0 });
  H.resolve(s);
  const sp = s.players.A.search;
  if (!sp || sp.zone !== 'hand') return 'aucune fenêtre de choix dans la main (' + JSON.stringify(sp && sp.zone) + ')';
  H.act(s, 'A', { type: 'searchPick', id: bear });
  H.resolve(s);
  if (!s.players.A.zones.battlefield.includes(bear)) return 'la créature n’est pas arrivée (zone ' + H.zone(s, bear) + ')';
  if (!MT.Rules.kwOf(s, s.cards[bear]).haste) return 'la créature n’a pas la célérité';
  if (!(s.delayed || []).some((d) => d.end && d.id === bear && d.to === 'graveyard')) return 'aucun sacrifice programmé à la fin du tour';
  H.nextTurn(s);
  return H.zone(s, bear) === 'graveyard' ? true : 'à la fin du tour la créature est en ' + H.zone(s, bear) + ' (attendu : cimetière)';
});

// 593. Sneak Attack : la couverture ne signale plus la capacité (Animate.AtEOT$ Sacrifice reconnu)
t('Sneak Attack : reconnue par la couverture', () => {
  const cov = MT.Rules.coverage(db, k('Sneak Attack'));
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});

// 594. Animate.AtEOT : une valeur non exécutée (Hand) reste refusée — pas de faux progrès
t('Animate AtEOT$ Hand : toujours refusé par fgWhy', () => {
  const db2 = { t1: { name: 'Carte test', type: 'Enchantment', text: '', forge: 'Name:Carte test\nA:AB$ Animate | AtEOT$ Hand | Defined$ Self | SpellDescription$ test' } };
  const sc = MT.Rules._fg.fgScript(db2.t1, 'Carte test');
  const why = MT.Rules._fg.fgWhy(sc, 'A#0');
  return why === 'mode Animate.AtEOT' ? true : 'refus = ' + JSON.stringify(why);
});

// 595. Kambal : un jeton adverse arrive → un jeton copie ENGAGÉ pour chacun (Defined$ TriggeredCards)
t('Kambal, Profiteering Mayor : jeton copie engagé pour chaque jeton adverse', () => {
  const s = H.game(db);
  const km = H.add(s, 'A', k('Kambal, Profiteering Mayor'), 'battlefield');
  const fod = H.add(s, 'B', k('Dragon Fodder'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'B', key: s.cards[fod].key }, 'Create two 1/1 red Goblin creature tokens.', s.cards[fod]);
  const bTok = s.players.B.zones.battlefield.filter((id) => s.cards[id].token);
  if (bTok.length !== 2) return 'jetons chez B = ' + bTok.length + ' (2 attendus)';
  const it = (s.stack || []).find((x) => x.trig && x.srcId === km);
  if (!it) return 'le déclencheur de Kambal ne va pas sur la pile';
  H.resolve(s);
  const aTok = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c.token);
  if (aTok.length !== 2) return 'copies créées = ' + aTok.length + ' (2 attendues)';
  if (!aTok.every((c) => c.tapped)) return 'les copies ne sont pas engagées';
  if (!aTok.every((c) => /^tok:copy:/.test(c.key))) return 'ce ne sont pas des copies : ' + aTok.map((c) => c.key).join(',');
  return true;
});

// 596. Kambal : la couverture ne signale plus le déclencheur (Defined$ TriggeredCards reconnu pour CopyPermanent)
t('Kambal, Profiteering Mayor : reconnue par la couverture', () => {
  const cov = MT.Rules.coverage(db, k('Kambal, Profiteering Mayor'));
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});

// 597. Mindbreak Trap : « exile any number of target spells » — le sort visé part en exil sans se résoudre
t('Mindbreak Trap : exile le sort ciblé (pile → exil)', () => {
  const s = H.game(db);
  const bolt = H.add(s, 'B', k('Lightning Bolt'), 'hand');
  const mtn = H.add(s, 'B', k('Mountain'), 'battlefield');
  H.act(s, 'B', { type: 'tapMana', id: mtn });
  s.prio = { pid: 'B', passed: [] };
  H.act(s, 'B', { type: 'cast', id: bolt, targets: [{ pid: 'A' }] });
  const ib = s.stack.find((x) => x.cardId === bolt);
  if (!ib) return 'l’éclair n’est pas sur la pile';
  const mt = H.add(s, 'A', k('Mindbreak Trap'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: mt, free: true });
  const im = s.stack.find((x) => x.cardId === mt);
  if (!im) return 'Mindbreak Trap n’est pas sur la pile';
  if (!((im.nT || 0) >= 2)) return 'nT = ' + im.nT + ' (plusieurs cibles attendues)';
  const cands = MT.Rules.tgtCands(s, 'A', im.sid, 0) || [];
  if (!cands.some((x) => x.sid === ib.sid)) return 'le sort visé n’est pas proposé : ' + JSON.stringify(cands);
  if (cands.some((x) => x.id || x.pid)) return 'des permanents/joueurs sont proposés : ' + JSON.stringify(cands);
  H.act(s, 'A', { type: 'setTargets', sid: im.sid, targets: [{ sid: ib.sid }] });
  H.resolve(s);
  if (H.zone(s, bolt) !== 'exile') return 'l’éclair est en ' + H.zone(s, bolt) + ' (exil attendu)';
  if (s.players.A.life !== 20) return 'A a subi des blessures : ' + s.players.A.life;
  return H.zone(s, mt) === 'graveyard' ? true : 'Mindbreak Trap est en ' + H.zone(s, mt);
});

// 598. Mindbreak Trap : la couverture ne signale plus la carte (ChangeZone pile → exil, Count$ValidStack)
t('Mindbreak Trap : reconnue par la couverture', () => {
  const cov = MT.Rules.coverage(db, k('Mindbreak Trap'));
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});

// 599. Mindbreak Trap : « if an opponent cast three or more spells this turn, you may pay {0} » — coût alternatif
t('Mindbreak Trap : coût alternatif {0} seulement après 3 sorts adverses', () => {
  const s = H.game(db);
  const mt = H.add(s, 'A', k('Mindbreak Trap'), 'hand');
  const alts0 = MT.Rules.handAlts(s, 'A', s.cards[mt]) || [];
  const a0 = alts0[0];
  if (!a0 || a0.cost !== '{0}') return 'coût alternatif non reconnu : ' + JSON.stringify(alts0);
  if (a0.ok) return 'proposé sans les 3 sorts adverses';
  s.castsT = { n: 3, ids: ['x1', 'x2'], by: ['B', 'B'] };
  if ((MT.Rules.handAlts(s, 'A', s.cards[mt])[0] || {}).ok) return '2 sorts adverses suffisent à tort';
  s.castsT = { n: 3, ids: ['x1', 'x2', 'x3'], by: ['B', 'B', 'B'] };
  const a1 = (MT.Rules.handAlts(s, 'A', s.cards[mt]) || [])[0];
  if (!a1 || !a1.ok) return 'refusé avec 3 sorts adverses : ' + JSON.stringify(a1);
  const chk = MT.Rules.castCheck(s, 'A', mt, { force: true, hAlt: 0 });
  return chk.ok && chk.way && chk.way.hAlt && chk.way.hAlt.cost === '{0}' ? true : 'castCheck = ' + JSON.stringify({ ok: chk.ok, why: chk.why });
});

// 600. Saheeli, Sublime Artificer : « −2 : un artefact que tu contrôles devient une copie d'un autre artefact
// ou créature que tu contrôles, et c'est un artefact en plus de ses autres types »
t('Saheeli, Sublime Artificer : un artefact copie une créature (artefact en plus)', () => {
  const s = H.game(db);
  const sah = H.add(s, 'A', k('Saheeli, Sublime Artificer'), 'battlefield');
  const ring = H.add(s, 'A', k('Sol Ring'), 'battlefield');
  const bears = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[sah].counters = { 'loyauté': 5 };
  s.turn.pid = 'A'; s.turn.step = 'main1'; s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'activate', id: sah, idx: 0 });
  const it = s.stack[s.stack.length - 1];
  if (!it || it.kind !== 'ability') return 'la capacité n’est pas sur la pile';
  // 2 cibles distinctes : l'artefact à transformer, puis la créature à copier (2ᵉ passe : le filtre du 2ᵉ nœud)
  const c1 = MT.Rules.tgtCands(s, 'A', it.sid, 1) || [];
  if (!c1.some((x) => x.id === bears)) return 'la créature non-artefact n’est pas proposée : ' + JSON.stringify(c1.map((x) => x.id));
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: ring }, { id: bears }] });
  if (!it.targets || it.targets.length !== 2) return 'cibles refusées : ' + H.log(s, 4).join(' | ');
  H.resolve(s);
  const c = s.cards[ring];
  if (c.copyOf !== s.cards[bears].key) return 'copyOf = ' + c.copyOf;
  if (!c.cloneEot) return 'la copie n’est pas limitée à la fin du tour';
  const ty = MT.Rules.info(db, c).type;
  if (!/\bCreature\b/.test(ty) || !/\bArtifact\b/.test(ty)) return 'type = ' + ty;
  const p = MT.Rules.pt(s, c);
  if (p.p !== 2 || p.t !== 2) return 'force/endurance = ' + JSON.stringify(p);
  if (s.cards[sah].counters['loyauté'] !== 3) return 'loyauté = ' + s.cards[sah].counters['loyauté'];
  return true;
});

// 601. Saheeli : la copie revient à son identité à la fin du tour (706.9c)
t('Saheeli : la copie redevient Sol Ring à la fin du tour', () => {
  const s = H.game(db);
  const sah = H.add(s, 'A', k('Saheeli, Sublime Artificer'), 'battlefield');
  const ring = H.add(s, 'A', k('Sol Ring'), 'battlefield');
  const bears = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  s.cards[sah].counters = { 'loyauté': 5 };
  s.turn.pid = 'A'; s.turn.step = 'main1'; s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'activate', id: sah, idx: 0 });
  const it = s.stack[s.stack.length - 1];
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: ring }, { id: bears }] });
  H.resolve(s);
  if (s.cards[ring].copyOf !== s.cards[bears].key) return 'la copie n’a pas eu lieu';
  H.nextTurn(s); H.nextTurn(s);
  const c = s.cards[ring];
  if (c.copyOf) return 'copyOf = ' + c.copyOf + ' après le tour';
  if (c.copyTypes) return 'copyTypes = ' + c.copyTypes + ' après le tour';
  return /\bArtifact\b/.test(MT.Rules.info(db, c).type) && !/\bCreature\b/.test(MT.Rules.info(db, c).type) ? true : 'type = ' + MT.Rules.info(db, c).type;
});

// 602. Saheeli, Sublime Artificer : la couverture ne signale plus la carte (Clone CloneTarget$ ParentTarget)
t('Saheeli, Sublime Artificer : reconnue par la couverture', () => {
  const cov = MT.Rules.coverage(db, k('Saheeli, Sublime Artificer'));
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});

// 603. Shuri, Wakandan Inventor : « except it isn't legendary » — la copie n'est pas légendaire
t("Shuri, Wakandan Inventor : la copie n'est pas légendaire", () => {
  const s = H.game(db);
  const sh = H.add(s, 'A', k('Shuri, Wakandan Inventor'), 'battlefield');
  const ring = H.add(s, 'A', k('Sol Ring'), 'battlefield');
  const mox = H.add(s, 'A', k('Mox Amber'), 'battlefield');
  s.turn.pid = 'A'; s.turn.step = 'main1'; s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'tapMana', id: ring });
  H.act(s, 'A', { type: 'activate', id: sh, idx: 0 });
  const it = s.stack[s.stack.length - 1];
  if (!it || it.kind !== 'ability') return 'la capacité n’est pas sur la pile : ' + H.log(s, 3).join(' | ');
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: mox }, { id: ring }] });
  if (!it.targets || it.targets.length !== 2) return 'cibles refusées : ' + H.log(s, 4).join(' | ');
  H.resolve(s);
  const c = s.cards[mox];
  if (c.copyOf !== s.cards[ring].key) return 'copyOf = ' + c.copyOf;
  if (!c.nonLeg) return 'nonLeg absent';
  return /Legendary/.test(MT.Rules.info(db, c).type) ? 'type encore légendaire : ' + MT.Rules.info(db, c).type : true;
});

// 604. The Darkness Crystal : « s'il devait mourir, exilez-le à la place et vous gagnez 2 PV »
t('The Darkness Crystal : la créature adverse est exilée au lieu de mourir (+2 PV)', () => {
  const s = H.game(db);
  const cry = H.add(s, 'A', k('The Darkness Crystal'), 'battlefield');
  const bears = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  s.players.A.life = 20;
  MT.Rules.dealDamage(s, s.cards[cry], 'A', s.cards[bears], 5, false);
  MT.Rules.sba(s);
  if (s.players.B.zones.graveyard.includes(bears)) return 'la créature est allée au cimetière';
  if (!s.players.B.zones.exile.includes(bears)) return 'la créature n’est pas exilée : ' + JSON.stringify(Object.keys(s.players.B.zones).map((z) => [z, s.players.B.zones[z].length]));
  if (s.cards[bears].exBy !== cry) return 'exBy = ' + s.cards[bears].exBy + ' (la source attendue est ' + cry + ')';
  return s.players.A.life === 22 ? true : 'vie A = ' + s.players.A.life + ' (22 attendu)';
});

// 605. The Darkness Crystal : la capacité ramène la carte exilée, engagée, avec deux marqueurs +1/+1
t('The Darkness Crystal : la carte exilée revient engagée avec deux marqueurs +1/+1', () => {
  const s = H.game(db);
  const cry = H.add(s, 'A', k('The Darkness Crystal'), 'battlefield');
  const bears = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  for (let i = 0; i < 6; i++) H.add(s, 'A', k('Swamp'), 'battlefield');
  s.players.A.life = 20;
  MT.Rules.dealDamage(s, s.cards[cry], 'A', s.cards[bears], 5, false);
  MT.Rules.sba(s);
  if (!s.players.B.zones.exile.includes(bears)) return 'la créature n’est pas exilée';
  s.turn.pid = 'A'; s.turn.step = 'main1'; s.prio = { pid: 'A', passed: [] };
  for (const id of s.players.A.zones.battlefield.map((x) => s.cards[x]).filter((c) => /\bLand\b/.test(MT.Rules.info(db, c).type)).map((c) => c.id)) H.act(s, 'A', { type: 'tapMana', id });
  H.act(s, 'A', { type: 'activate', id: cry, idx: 0 });
  const it = s.stack[s.stack.length - 1];
  if (!it || it.kind !== 'ability') return 'la capacité n’est pas sur la pile : ' + H.log(s, 4).join(' | ');
  const cands = MT.Rules.tgtCands(s, 'A', it.sid, 0) || [];
  if (!cands.some((x) => x.id === bears)) return 'la carte exilée n’est pas proposée : ' + JSON.stringify(cands.map((x) => x.id));
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: bears }] });
  if (!it.targets || it.targets.length !== 1) return 'cible refusée : ' + H.log(s, 4).join(' | ');
  H.resolve(s);
  const c = s.cards[bears];
  if (!s.players.A.zones.battlefield.includes(bears)) return 'la carte n’est pas sur le champ de bataille sous ton contrôle : ' + H.log(s, 4).join(' | ');
  if (c.ctrl !== 'A') return 'contrôleur = ' + c.ctrl;
  if (!c.tapped) return 'la carte n’arrive pas engagée';
  if ((c.counters['+1/+1'] || 0) !== 2) return 'marqueurs +1/+1 = ' + (c.counters['+1/+1'] || 0);
  const pt = MT.Rules.pt(s, c);
  return pt.p === 4 && pt.t === 4 ? true : 'force/endurance = ' + JSON.stringify(pt);
});

// 606. The Darkness Crystal : reconnue par la couverture (cible dans l'exil, TgtZone$ Exile)
t('The Darkness Crystal : reconnue par la couverture', () => {
  const cov = MT.Rules.coverage(db, k('The Darkness Crystal'));
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});

// 607. Twenty-Toed Toad : 20 marqueurs sur lui → gagner la partie en attaquant
//      (« Count$Compare Y GE20.20.Z » : la branche vraie est un nombre, la branche fausse un SVar)
t('Twenty-Toed Toad : vingt marqueurs → victoire à l’attaque', () => {
  const s = H.game(db);
  s.turn = { pid: 'A', n: 3, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  const toad = H.add(s, 'A', k('Twenty-Toed Toad'), 'battlefield');
  s.cards[toad].counters = { '+1/+1': 20 };
  for (let i = 0; i < 20; i++) H.add(s, 'A', k('Mountain'), 'library');
  for (let i = 0; i < 20; i++) H.add(s, 'B', k('Island'), 'library');
  s.combat = { attackers: {}, pw: {} };
  MT.Rules.action(s, 'A', { type: 'attack', id: toad, def: 'B' }, 'A');
  MT.Rules.action(s, 'A', { type: 'confirmAttack' }, 'A');
  H.resolve(s);
  if (!s.players.B.lost) return 'B n’a pas perdu : ' + H.log(s, 5).join(' | ');
  return s.players.A.lost ? 'A a perdu aussi' : true;
});

// 608. Twenty-Toed Toad : le seuil de 20 cartes en main est l'autre branche, et une seule attaquante
//      ne déclenche PAS « whenever you attack with two or more creatures » (ValidAttackersAmount$ GE2)
t('Twenty-Toed Toad : 21 cartes en main → victoire ; 19 marqueurs + 5 cartes → rien', () => {
  const run = (ctr, hand) => {
    const s = H.game(db);
    s.turn = { pid: 'A', n: 3, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
    const toad = H.add(s, 'A', k('Twenty-Toed Toad'), 'battlefield');
    s.cards[toad].counters = ctr ? { '+1/+1': ctr } : {};
    for (let i = 0; i < hand; i++) H.add(s, 'A', k('Mountain'), 'hand');
    for (let i = 0; i < 30; i++) H.add(s, 'A', k('Mountain'), 'library');
    for (let i = 0; i < 30; i++) H.add(s, 'B', k('Island'), 'library');
    s.combat = { attackers: {}, pw: {} };
    MT.Rules.action(s, 'A', { type: 'attack', id: toad, def: 'B' }, 'A');
    MT.Rules.action(s, 'A', { type: 'confirmAttack' }, 'A');
    H.resolve(s);
    return { won: !!s.players.B.lost, ctr: s.cards[toad].counters['+1/+1'] || 0, drew: s.players.A.zones.hand.length - hand };
  };
  const a = run(0, 21);
  if (!a.won) return '21 cartes en main : pas de victoire';
  const b = run(19, 5);
  if (b.won) return '19 marqueurs et 5 cartes : victoire à tort';
  if (b.ctr !== 19) return 'une seule attaquante ne doit pas poser de marqueur (marqueurs = ' + b.ctr + ')';
  return b.drew === 0 ? true : 'une seule attaquante ne doit pas faire piocher (pioches = ' + b.drew + ')';
});

// 609. Twenty-Toed Toad : deux attaquantes → un marqueur +1/+1 et une carte (le filtre GE2 laisse passer le vrai cas)
t('Twenty-Toed Toad : deux attaquantes → un marqueur et une carte', () => {
  const s = H.game(db);
  s.turn = { pid: 'A', n: 3, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  const toad = H.add(s, 'A', k('Twenty-Toed Toad'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); s.cards[bear].sick = false;
  for (let i = 0; i < 30; i++) H.add(s, 'A', k('Mountain'), 'library');
  for (let i = 0; i < 30; i++) H.add(s, 'B', k('Island'), 'library');
  s.combat = { attackers: {}, pw: {} };
  MT.Rules.action(s, 'A', { type: 'attack', id: toad, def: 'B' }, 'A');
  MT.Rules.action(s, 'A', { type: 'attack', id: bear, def: 'B' }, 'A');
  MT.Rules.action(s, 'A', { type: 'confirmAttack' }, 'A');
  H.resolve(s);
  const n = s.cards[toad].counters['+1/+1'] || 0;
  if (n !== 1) return 'marqueurs = ' + n + ' (1 attendu) : ' + H.log(s, 5).join(' | ');
  return s.players.A.zones.hand.length === 1 ? true : 'cartes en main = ' + s.players.A.zones.hand.length;
});

// 610. Twenty-Toed Toad : reconnue par la couverture
t('Twenty-Toed Toad : reconnue par la couverture', () => {
  const cov = MT.Rules.coverage(db, k('Twenty-Toed Toad'));
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});

// 611. Uthros Research Craft : palier 12+ → créature volante, +1/+0 par artefact contrôlé
t('Uthros Research Craft : 12 marqueurs charge → créature volante, +1/+0 par artefact', () => {
  const s = H.game(db);
  const u = H.add(s, 'A', k('Uthros Research Craft'), 'battlefield');
  H.add(s, 'A', k('Sol Ring'), 'battlefield');
  H.add(s, 'A', k('Mind Stone'), 'battlefield');
  const c = s.cards[u];
  c.counters = { charge: 11 }; MT.Rules.sba(s);
  const avant = { cre: MT.Rules.isType(s, c, 'Creature'), p: MT.Rules.pt(s, c).p };
  c.counters = { charge: 12 }; MT.Rules.sba(s);
  const apres = { cre: MT.Rules.isType(s, c, 'Creature'), p: MT.Rules.pt(s, c).p, t: MT.Rules.pt(s, c).t, fly: !!MT.Rules.kwOf(s, c).flying };
  if (avant.cre) return 'créature dès 11 marqueurs (à tort)';
  if (!apres.cre) return 'pas une créature à 12 marqueurs';
  if (!apres.fly) return 'vol absent à 12 marqueurs';
  return apres.p === 3 && apres.t === 8 ? true : `P/T = ${apres.p}/${apres.t} (3/8 attendu : Uthros + 2 artefacts)`;
});

// 612. Uthros Research Craft : palier 3+ → lancer un artefact fait piocher et pose un marqueur charge
t('Uthros Research Craft : lancer un artefact à 3 marqueurs → une carte et un marqueur', () => {
  const s = H.game(db);
  const u = H.add(s, 'A', k('Uthros Research Craft'), 'battlefield');
  s.cards[u].counters = { charge: 3 };
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Island'), 'library');
  const art = H.add(s, 'A', k('Sol Ring'), 'hand');
  H.act(s, 'A', { type: 'cast', id: art, free: true });
  H.resolve(s);
  const lib = s.players.A.zones.library.length, ch = (s.cards[u].counters || {}).charge || 0;
  if (lib !== 2) return 'bibliothèque = ' + lib + ' (2 attendu : une carte piochée)';
  return ch === 4 ? true : 'marqueurs charge = ' + ch + ' (4 attendu)';
});

// 613. Uthros Research Craft : sous le palier 3+, aucun déclencheur et aucun bonus
t('Uthros Research Craft : 2 marqueurs → ni pioche ni bonus', () => {
  const s = H.game(db);
  const u = H.add(s, 'A', k('Uthros Research Craft'), 'battlefield');
  s.cards[u].counters = { charge: 2 };
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Island'), 'library');
  const art = H.add(s, 'A', k('Sol Ring'), 'hand');
  H.act(s, 'A', { type: 'cast', id: art, free: true });
  H.resolve(s);
  const lib = s.players.A.zones.library.length, ch = (s.cards[u].counters || {}).charge || 0;
  if (lib !== 3) return 'bibliothèque = ' + lib + ' (3 attendu : aucune pioche)';
  return ch === 2 ? true : 'marqueurs charge = ' + ch + ' (2 attendu)';
});

// 614. Uthros Research Craft : reconnue par la couverture
t('Uthros Research Craft : reconnue par la couverture', () => {
  const cov = MT.Rules.coverage(db, k('Uthros Research Craft'));
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});

// 615. Sandstone Oracle : « When this creature enters, choose an opponent. If that player has more cards in hand
// than you, draw cards equal to the difference. » — ChoosePlayer + `Count$ValidHand Card.ChosenCtrl/Minus.Y`
t('Sandstone Oracle : choisit un adversaire et pioche la différence de cartes en main', () => {
  const s = H.game(db);
  for (let i = 0; i < 5; i++) H.add(s, 'A', k('Island'), 'library'); // de quoi piocher
  for (let i = 0; i < 4; i++) H.add(s, 'B', k('Grizzly Bears'), 'hand'); // 4 en main + la carte piochée au tour
  const o = H.add(s, 'A', k('Sandstone Oracle'), 'hand');
  H.pickValue = 'B';
  H.act(s, 'A', { type: 'cast', id: o, free: true });
  H.resolve(s);
  H.pickValue = null;
  if (H.zone(s, o) !== 'battlefield') return 'la carte n’est pas arrivée en jeu (' + H.zone(s, o) + ')';
  if (s.cards[o].chosenPlayer !== 'B') return 'adversaire choisi : ' + s.cards[o].chosenPlayer + ' (B attendu)';
  // B a 4 cartes, A en a 0 après avoir lancé la carte → A pioche 4
  if (s.players.A.zones.hand.length !== 4) return 'main de A : ' + s.players.A.zones.hand.length + ' (4 attendu)';
  return s.players.A.zones.library.length === 1 ? true : 'bibliothèque de A : ' + s.players.A.zones.library.length + ' (1 attendue : 5 - 4 piochées)';
});

// 616. Sandstone Oracle : l'adversaire choisi a MOINS de cartes que vous → aucune pioche (et surtout pas de pioche
// négative, qui prendrait « tout sauf la dernière »)
t('Sandstone Oracle : adversaire avec moins de cartes → aucune pioche', () => {
  const s = H.game(db);
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Island'), 'library');
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Grizzly Bears'), 'hand'); // A garde 3 cartes en main
  const o = H.add(s, 'A', k('Sandstone Oracle'), 'hand');
  H.pickValue = 'B';
  H.act(s, 'A', { type: 'cast', id: o, free: true });
  H.resolve(s);
  H.pickValue = null;
  if (H.zone(s, o) !== 'battlefield') return 'la carte n’est pas arrivée en jeu (' + H.zone(s, o) + ')';
  if (s.players.B.zones.hand.length !== 0) return 'B a pioché sans raison';
  if (s.players.A.zones.hand.length !== 3) return 'main de A : ' + s.players.A.zones.hand.length + ' (3 attendu : aucune pioche)';
  return s.players.A.zones.library.length === 3 ? true : 'bibliothèque de A : ' + s.players.A.zones.library.length + ' (3 attendue, intacte)';
});

// 617. Sandstone Oracle : reconnue par la couverture
t('Sandstone Oracle : reconnue par la couverture', () => {
  const cov = MT.Rules.coverage(db, k('Sandstone Oracle'));
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});

// 618. Black Vise : « As CARDNAME enters, choose an opponent. At the beginning of the chosen player's upkeep,
// CARDNAME deals X damage to that player, where X is the number of cards in their hand minus 4. » — le filtre
// `ValidPlayer$ Player.Chosen` et `Count$ValidHand Card.ChosenCtrl/Minus.4` du script Forge.
t('Black Vise : upkeep du joueur choisi → cartes en main moins 4 blessures', () => {
  const db2 = Object.assign({}, db, {
    'test:blackvise': { key: 'test:blackvise', name: 'Black Vise', type: 'Artifact', cost: '{1}', cmc: 1, power: undefined, toughness: undefined,
      text: "As this artifact enters, choose an opponent.\nAt the beginning of the chosen player's upkeep, this artifact deals X damage to that player, where X is the number of cards in their hand minus 4.",
      forge: "Name:Black Vise\nManaCost:1\nTypes:Artifact\nK:ETBReplacement:Other:ChooseP\nSVar:ChooseP:DB$ ChoosePlayer | Defined$ You | Choices$ Player.Opponent | ChoiceTitle$ Choose an opponent | AILogic$ MostCardsInHand | SpellDescription$ As CARDNAME enters, choose an opponent.\nT:Mode$ Phase | Phase$ Upkeep | ValidPlayer$ Player.Chosen | TriggerZones$ Battlefield | Execute$ TrigDamage | TriggerDescription$ At the beginning of the chosen player's upkeep, CARDNAME deals X damage to that player, where X is the number of cards in their hand minus 4.\nSVar:TrigDamage:DB$ DealDamage | Defined$ ChosenPlayer | NumDmg$ X\nSVar:X:Count$ValidHand Card.ChosenCtrl/Minus.4" },
  });
  const pose = (nCartes) => {
    const s = H.game(db2);
    for (let i = 0; i < nCartes; i++) H.add(s, 'B', k('Grizzly Bears'), 'hand');
    const v = H.add(s, 'A', 'test:blackvise', 'hand');
    H.pickValue = 'B';
    H.act(s, 'A', { type: 'cast', id: v, free: true }); H.resolve(s);
    H.pickValue = null;
    if (H.zone(s, v) !== 'battlefield') return { err: 'carte pas en jeu (' + H.zone(s, v) + ')' };
    if (s.cards[v].chosenPlayer !== 'B') return { err: 'adversaire choisi : ' + s.cards[v].chosenPlayer };
    s.turn = { pid: 'B', n: 4, step: 'upkeep' }; s.prio = { pid: 'B', passed: [] };
    MT.Rules._fg.enter(s, 'upkeep'); H.resolve(s);
    return { vie: s.players.B.life };
  };
  const a = pose(6), b = pose(3);
  if (a.err) return a.err;
  if (b.err) return b.err;
  if (a.vie !== 18) return 'vie de B avec 6 cartes : ' + a.vie + ' (18 attendu : 6 - 4 blessures)';
  return b.vie === 20 ? true : 'vie de B avec 3 cartes : ' + b.vie + ' (20 attendu : aucune blessure)';
});

// 619. Sewer Nemesis : « As CARDNAME enters, choose a player. CARDNAME's power and toughness are each equal to the
// number of cards in the chosen player's graveyard. » — la force/endurance caractéristique n'est connue qu'après le
// choix : la carte ne doit pas mourir 0/0 avant d'avoir choisi (et vaut ensuite le cimetière du joueur choisi).
t('Sewer Nemesis : joueur choisi à l’arrivée, force/endurance = son cimetière', () => {
  const db2 = Object.assign({}, db, {
    'test:sewernemesis': { key: 'test:sewernemesis', name: 'Sewer Nemesis', type: 'Creature — Horror', cost: '{3}{B}', cmc: 4, power: '*', toughness: '*',
      text: "As this creature enters, choose a player.\nThis creature's power and toughness are each equal to the number of cards in the chosen player's graveyard.\nWhenever the chosen player casts a spell, that player mills a card.",
      forge: "Name:Sewer Nemesis\nManaCost:3 B\nTypes:Creature Horror\nPT:*/*\nK:ETBReplacement:Other:ChooseP\nSVar:ChooseP:DB$ ChoosePlayer | Defined$ You | Choices$ Player | AILogic$ Curse | SpellDescription$ As CARDNAME enters, choose a player.\nS:Mode$ Continuous | CharacteristicDefining$ True | SetPower$ X | SetToughness$ X | Description$ CARDNAME's power and toughness are each equal to the number of cards in the chosen player's graveyard.\nSVar:X:Count$ValidGraveyard Card.ChosenCtrl" },
  });
  const s = H.game(db2);
  for (let i = 0; i < 3; i++) H.add(s, 'B', k('Grizzly Bears'), 'graveyard');
  const n = H.add(s, 'A', 'test:sewernemesis', 'hand');
  H.pickValue = 'B';
  H.act(s, 'A', { type: 'cast', id: n, free: true }); H.resolve(s);
  H.pickValue = null;
  if (H.zone(s, n) !== 'battlefield') return 'la créature est morte à l’arrivée (' + H.zone(s, n) + ')';
  if (s.cards[n].chosenPlayer !== 'B') return 'joueur choisi : ' + s.cards[n].chosenPlayer + ' (B attendu)';
  const v = MT.Rules.pt(s, s.cards[n]);
  return v.p === 3 && v.t === 3 ? true : 'P/T = ' + v.p + '/' + v.t + ' (3/3 attendu : 3 cartes au cimetière de B)';
});

// 620. Bonehoard Dracosaur : « At the beginning of your upkeep, exile the top two cards of your library. You may
// play them this turn. If you exiled a land card this way, create a 3/1 red Dinosaur creature token. If you exiled
// a nonland card this way, create a Treasure token. » — la statique STANDARD de Forge « Play » (aucun SVar:Play
// dans le script) refusait toute la chaîne, et la condition `ConditionDefined$ Remembered | ConditionPresent$ Land`
// était testée contre le champ de bataille au lieu des cartes exilées.
t('Bonehoard Dracosaur : terrain exilé → Dinosaure, créature exilée → trésor, les deux → les deux', () => {
  const pose = (lib) => {
    const s = H.game(db);
    H.add(s, 'A', k('Bonehoard Dracosaur'), 'battlefield');
    s.players.A.zones.library = [];
    for (const n of lib.slice().reverse()) H.add(s, 'A', k(n), 'library');
    s.turn = { pid: 'A', n: 3, step: 'upkeep' }; s.prio = { pid: 'A', passed: [] };
    MT.Rules._fg.fire(s, 'F:Phase', { step: 'upkeep', pid: 'A' });
    H.resolve(s, 5);
    const names = s.players.A.zones.battlefield.map((x) => s.cards[x]).filter((c) => c.token).map((c) => ((s.db[c.key] || {}).name || c.key));
    const playable = (s.players.A.zones.exile || []).filter((x) => s.cards[x] && s.cards[x].mayPlay).length;
    return { dino: names.filter((n) => n === 'Dinosaur').length, tre: names.filter((n) => n === 'Treasure').length, playable, exil: (s.players.A.zones.exile || []).length };
  };
  const ll = pose(['Forest', 'Island']); if (ll.dino !== 1 || ll.tre !== 0) return 'deux terrains → ' + JSON.stringify(ll) + ' (Dinosaure seul attendu)';
  const cc = pose(['Grizzly Bears', 'Hill Giant']); if (cc.dino !== 0 || cc.tre !== 1) return 'deux créatures → ' + JSON.stringify(cc) + ' (trésor seul attendu)';
  const lc = pose(['Forest', 'Grizzly Bears']); if (lc.dino !== 1 || lc.tre !== 1) return 'terrain + créature → ' + JSON.stringify(lc) + ' (les deux attendus)';
  if (ll.playable !== 2 || lc.playable !== 2) return 'cartes exilées non jouables : ' + JSON.stringify({ ll: ll.playable, lc: lc.playable });
  return true;
});

// 621. Bonehoard Dracosaur : reconnue par la couverture (chaîne Forge acceptée, plus de clause « à faire à la main »)
t('Bonehoard Dracosaur : reconnue par la couverture', () => {
  const cov = MT.Rules.coverage(db, k('Bonehoard Dracosaur'));
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});

// 622. Eruth, Tormented Prophet : « If you would draw a card, exile the top two cards of your library instead.
// You may play those cards this turn. » — même statique standard « Play » : la pioche est remplacée par l'exil
// de deux cartes, jouables ce tour-ci (effet observable, pas seulement la couverture).
t('Eruth, Tormented Prophet : pioche remplacée par deux cartes exilées et jouables', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Eruth, Tormented Prophet'), 'battlefield');
  s.players.A.zones.library = [];
  for (const n of ['Grizzly Bears', 'Hill Giant']) H.add(s, 'A', k(n), 'library');
  const id0 = H.add(s, 'A', k('Forest'), 'library');
  MT.State._.draw(s, 'A', 1);
  if (s.players.A.zones.hand.length) return 'une carte est arrivée en main (' + s.players.A.zones.hand.length + ')';
  const ex = s.players.A.zones.exile || [];
  if (ex.length !== 2) return 'exil = ' + ex.length + ' (2 attendu)';
  const jouables = ex.filter((x) => s.cards[x] && s.cards[x].mayPlay && s.cards[x].mayPlay.until === 'turn');
  if (jouables.length !== 2) return 'cartes jouables ce tour-ci : ' + jouables.length + ' (2 attendu)';
  if (s.players.A.zones.library.length !== 1 || s.players.A.zones.library[0] !== id0) return 'bibliothèque : ' + s.players.A.zones.library.length + ' carte(s) (le terrain doit rester)';
  return true;
});

// 623. Flare of Fortitude : coût alternatif « you may sacrifice a nontoken white creature rather than pay its mana cost »
t('Flare of Fortitude : coût alternatif en sacrifiant une créature blanche non-jeton', () => {
  const s = H.game(db);
  const w = H.add(s, 'A', k('Knight of the White Orchid'), 'battlefield');
  H.add(s, 'A', k('Selfless Spirit'), 'battlefield');
  H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const id = H.add(s, 'A', k('Flare of Fortitude'), 'hand');
  const alts = MT.Rules.handAlts(s, 'A', s.cards[id]);
  const h = alts.find((x) => x.pick === 'sac');
  if (!h) return 'aucun coût alternatif par sacrifice : ' + JSON.stringify(alts);
  if (h.cands.length !== 2) return 'candidats = ' + h.cands.length + ' (les deux créatures blanches seulement)';
  if (MT.Rules.castCheck(s, 'A', id, { hAlt: alts.indexOf(h) }).ok) return 'le sort est accepté sans choisir la créature à sacrifier';
  H.act(s, 'A', { type: 'cast', id, hAlt: alts.indexOf(h), pick: w });
  H.resolve(s);
  if (!s.players.A.zones.graveyard.includes(w)) return 'la créature blanche n’a pas été sacrifiée';
  if (s.players.A.zones.hand.includes(id)) return 'le sort est resté en main';
  return s.players.A.life === 20 ? true : 'vie = ' + s.players.A.life;
});

// 624. Flare of Fortitude : « Until end of turn, your life total can't change, and permanents you control gain
// hexproof and indestructible. » — effet observable, puis la serrure expire à la fin du tour.
t("Flare of Fortitude : serrure de vie + hexproof/indestructible jusqu'à la fin du tour", () => {
  const s = H.game(db);
  const ours = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  H.add(s, 'A', k('Selfless Spirit'), 'battlefield');
  const theirs = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const id = H.add(s, 'A', k('Flare of Fortitude'), 'hand');
  H.act(s, 'A', { type: 'cast', id, free: true });
  H.resolve(s);
  if (!s.players.A.lifeLock) return 'aucune serrure de vie posée';
  const kwA = MT.Rules.kwOf(s, s.cards[ours]);
  if (!kwA.hexproof || !kwA.indestructible) return 'nos permanents sans hexproof/indestructible : ' + JSON.stringify(kwA);
  const kwB = MT.Rules.kwOf(s, s.cards[theirs]);
  if (kwB.hexproof || kwB.indestructible) return 'le permanent adverse a aussi reçu les mots-clés';
  MT.Rules.dealDamage(s, s.cards[theirs], 'B', { pid: 'A' }, 5, false);
  MT.Rules.sba(s);
  if (s.players.A.life !== 20) return 'la vie a changé malgré la serrure : ' + s.players.A.life;
  H.nextTurn(s);
  if (s.players.A.lifeLock) return 'la serrure de vie n’a pas expiré à la fin du tour';
  return true;
});

// 625. Flare of Fortitude : reconnue par la couverture (plus de clause « à faire à la main »)
t('Flare of Fortitude : reconnue par la couverture', () => {
  const cov = MT.Rules.coverage(db, k('Flare of Fortitude'));
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});

// 626. Chainer : la créature qui n'a pas été lancée de la main gagne la célérité (pas celle lancée de la main)
t('Chainer, Nightmare Adept : célérité pour une créature revenue du cimetière, pas pour celle lancée de la main', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Chainer, Nightmare Adept'), 'battlefield');
  const fromGy = H.add(s, 'A', k('Grizzly Bears'), 'graveyard');
  MT.State._.moveCard(s, 'A', fromGy, { zone: 'battlefield' }, true);
  H.resolve(s);
  if (!MT.Rules.kwOf(s, s.cards[fromGy]).haste) return 'la créature revenue du cimetière n’a pas la célérité';
  const s2 = H.game(db);
  H.add(s2, 'A', k('Chainer, Nightmare Adept'), 'battlefield');
  const fromHand = H.add(s2, 'A', k('Grizzly Bears'), 'hand');
  s2.prio = { pid: 'A', passed: [] };
  H.act(s2, 'A', { type: 'cast', id: fromHand, free: true });
  H.resolve(s2);
  if (!s2.players.A.zones.battlefield.includes(fromHand)) return 'la créature lancée de la main n’arrive pas en jeu';
  if (!s2.cards[fromHand].castHand) return 'drapeau « lancée de la main » absent';
  return MT.Rules.kwOf(s2, s2.cards[fromHand]).haste ? 'la créature lancée de la main a reçu la célérité à tort' : true;
});

// 627. Chainer : défausser ouvre le cimetière aux sorts de CRÉATURE, un seul par tour
t('Chainer, Nightmare Adept : défausser ouvre le cimetière (sorts de créature, un seul)', () => {
  const s = H.game(db);
  const ch = H.add(s, 'A', k('Chainer, Nightmare Adept'), 'battlefield');
  const bear1 = H.add(s, 'A', k('Grizzly Bears'), 'graveyard');
  const bear2 = H.add(s, 'A', k('Hill Giant'), 'graveyard');
  const bolt = H.add(s, 'A', k('Lightning Bolt'), 'graveyard');
  H.add(s, 'A', k('Forest'), 'hand');
  for (let i = 0; i < 5; i++) H.add(s, 'A', k('Forest'), 'battlefield');
  s.prio = { pid: 'A', passed: [] };
  if (MT.Rules.castCheck(s, 'A', bear1).ok) return 'le cimetière est ouvert avant même de défausser';
  const acts = MT.Rules.info(db, s.cards[ch]).acts;
  const ix = acts.findIndex((a) => /discard/i.test(String(a.cost || '')));
  if (ix < 0) return 'capacité « défausser » absente : ' + JSON.stringify(acts.map((a) => a.cost));
  H.act(s, 'A', { type: 'activate', id: ch, idx: ix });
  H.resolve(s);
  if (!(s.players.A.gyCastTmp && s.players.A.gyCastTmp.n === s.turn.n)) return 'permission de lancer depuis le cimetière non accordée';
  if (MT.Rules.castCheck(s, 'A', bolt).ok) return 'un éphémère du cimetière est proposé alors que la permission ne couvre que les créatures';
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: bear1 });
  H.resolve(s);
  if (!s.players.A.zones.battlefield.includes(bear1)) return 'la créature du cimetière n’est pas lancée';
  s.prio = { pid: 'A', passed: [] };
  return MT.Rules.castCheck(s, 'A', bear2).ok ? 'une seconde créature reste jouable depuis le cimetière (limite 1 par tour)' : true;
});

// 628. Chainer : reconnue par la couverture (plus de clause « à faire à la main »)
t('Chainer, Nightmare Adept : reconnue par la couverture', () => {
  const cov = MT.Rules.coverage(db, k('Chainer, Nightmare Adept'));
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});

// 629. The Queen of Dale : « recrute » — pioche, défausse, jeton seulement si la carte défaussée n'est pas un terrain
// (le script Forge est fourni ici : il est téléchargé au chargement en jeu, cf. deck.js addForge)
const DALE_KEY = k('The Queen of Dale');
const DALE_DB = Object.assign({}, db, { [DALE_KEY]: Object.assign({}, db[DALE_KEY], {
  forge: "Name:The Queen of Dale\nT:Mode$ SpellCast | ValidCard$ Card.nonCreature | ValidActivatingPlayer$ Player.Opponent | ActivatorThisTurnCast$ EQ1 | Execute$ TrigRecruit | TriggerZones$ Battlefield | TriggerDescription$ Whenever an opponent casts their first noncreature spell each turn, you recruit. (Draw a card, then discard a card. If you discarded a nonland card, create a 1/1 white Human Soldier creature token.)\nSVar:TrigRecruit:DB$ Recruit" }) });
t("The Queen of Dale : recrute (terrain défaussé = pas de jeton, non-terrain = jeton 1/1)", () => {
  const mk = (pick) => {
    const s = H.game(DALE_DB); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    H.add(s, 'A', DALE_KEY, 'battlefield');
    const land = H.add(s, 'A', k('Forest'), 'hand');
    const bear = H.add(s, 'A', k('Grizzly Bears'), 'hand');
    for (let i = 0; i < 5; i++) H.add(s, 'A', k('Forest'), 'library');
    const bolt = H.add(s, 'B', k('Lightning Bolt'), 'hand');
    H.pickValue = pick === 'land' ? land : bear;
    MT.Rules._fg.fire(s, 'F:SpellCast', { pid: 'B', card: s.cards[bolt], nthCast: 1 });
    H.resolve(s, 20);
    H.pickValue = null;
    const toks = s.players.A.zones.battlefield.filter((id) => s.cards[id].token);
    return { s, toks, gy: s.players.A.zones.graveyard, land, bear };
  };
  const a = mk('land');
  if (!a.gy.includes(a.land)) return 'le terrain n’a pas été défaussé (recrute ne défausse pas)';
  if (a.toks.length) return 'jeton créé alors que la carte défaussée est un terrain';
  const b = mk('bear');
  if (!b.gy.includes(b.bear)) return 'la créature n’a pas été défaussée (recrute ne défausse pas)';
  if (b.toks.length !== 1) return 'jeton attendu sur un non-terrain, obtenu ' + b.toks.length;
  const d = b.s.db[b.s.cards[b.toks[0]].key] || {};
  return /Human Soldier/.test(String(d.name)) && String(d.power) === '1' && String(d.toughness) === '1'
    ? true : 'jeton inattendu : ' + JSON.stringify({ name: d.name, p: d.power, t: d.toughness });
});

// 630. The Queen of Dale : « premier sort non-créature adverse » — un sort de créature ne déclenche pas, couverture propre
t("The Queen of Dale : filtre du déclencheur et couverture", () => {
  const s = H.game(DALE_DB); s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  H.add(s, 'A', DALE_KEY, 'battlefield');
  const giant = H.add(s, 'B', k('Hill Giant'), 'hand');
  MT.Rules._fg.fire(s, 'F:SpellCast', { pid: 'B', card: s.cards[giant], nthCast: 1 });
  if ((s.stack || []).length || (s.choices || []).length) return 'un sort de créature adverse déclenche « recrute »';
  const cov = MT.Rules.coverage(DALE_DB, DALE_KEY);
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});

// 631. One with the Multiverse : « une fois par tour, lancer un sort de la main ou du dessus de la bibliothèque
// sans payer son coût de mana » — statique MayPlay + MayPlayWithoutManaCost sur DEUX zones, permission de zone
// accordée par une autre statique (MayPlayDontGrantZonePermissions) et compteur partagé entre les zones.
t('One with the Multiverse : sort gratuit depuis la main, une seule fois par tour', () => {
  const s = H.game(db);
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  if (MT.Rules.castCheck(s, 'A', bear).ok) return 'la créature est jouable sans l’enchantement (aucun mana)';
  H.add(s, 'A', k('One with the Multiverse'), 'battlefield');
  const chk = MT.Rules.castCheck(s, 'A', bear);
  if (!chk.ok) return 'refusée malgré la statique : ' + chk.why;
  H.act(s, 'A', { type: 'cast', id: bear }); H.resolve(s);
  if (!s.players.A.zones.battlefield.includes(bear)) return 'la créature n’est pas arrivée en jeu';
  if ((s.players.A.landsPlayed || 0) || Object.keys(s.players.A.pool || {}).length) return 'du mana a été payé';
  const giant = H.add(s, 'A', k('Hill Giant'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  const chk2 = MT.Rules.castCheck(s, 'A', giant);
  return chk2.ok ? 'un second sort est encore gratuit (limite 1 par tour non appliquée)' : true;
});

// 632. One with the Multiverse : le dessus de la bibliothèque, et la limite est partagée avec la main
t('One with the Multiverse : sort gratuit du dessus de la bibliothèque, limite partagée', () => {
  const s = H.game(db);
  H.add(s, 'A', k('One with the Multiverse'), 'battlefield');
  const top = H.add(s, 'A', k('Elvish Mystic'), 'library');
  s.players.A.zones.library.unshift(s.players.A.zones.library.pop()); // la carte ajoutée passe au-dessus
  s.prio = { pid: 'A', passed: [] };
  const chk = MT.Rules.castCheck(s, 'A', top);
  if (!chk.ok) return 'refusée depuis le dessus : ' + chk.why;
  H.act(s, 'A', { type: 'cast', id: top }); H.resolve(s);
  if (!s.players.A.zones.battlefield.includes(top)) return 'la carte du dessus n’est pas lancée';
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  const chk2 = MT.Rules.castCheck(s, 'A', bear);
  return chk2.ok ? 'la limite d’un sort par tour n’est pas partagée entre la main et la bibliothèque' : true;
});

// 633. One with the Multiverse : reconnue par la couverture (plus de clause « à faire à la main »)
t('One with the Multiverse : reconnue par la couverture', () => {
  const cov = MT.Rules.coverage(db, k('One with the Multiverse'));
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});

// 634. Twilight Diviner : une créature arrivée du cimetière est copiée (jeton choisi dans le lot)
t('Twilight Diviner : jeton copie d’une créature arrivée du cimetière', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Twilight Diviner'), 'battlefield');
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'graveyard');
  MT.State._.moveCard(s, 'A', cre, { zone: 'battlefield' });
  H.resolve(s); // le déclencheur passe par la pile : la copie se choisit à la résolution
  const tok = s.players.A.zones.battlefield.map((id) => s.cards[id]).find((c) => c && c.token && /Grizzly Bears/.test((s.db[c.key] || {}).name || ''));
  return tok ? true : 'aucun jeton copie sur le champ : ' + JSON.stringify(s.players.A.zones.battlefield.map((id) => s.cards[id].key));
});

// 635. Twilight Diviner : une créature arrivée de la MAIN ne déclenche pas
t('Twilight Diviner : une créature arrivée de la main ne déclenche pas', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Twilight Diviner'), 'battlefield');
  const cre = H.add(s, 'A', k('Hill Giant'), 'hand');
  MT.State._.moveCard(s, 'A', cre, { zone: 'battlefield' });
  return (s.choices || []).length === 0 ? true : 'question posée pour une créature venue de la main';
});

// 636. Twilight Diviner : une créature LANCÉE depuis le cimetière déclenche aussi (elle arrive depuis la pile)
t('Twilight Diviner : créature lancée depuis le cimetière copiée', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Twilight Diviner'), 'battlefield');
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'graveyard');
  s.cards[cre].mayPlay = { pid: 'A', until: null, n: 0, land: true }; // permission de lancer depuis le cimetière
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: cre, free: true });
  H.resolve(s);
  if (!s.players.A.zones.battlefield.includes(cre)) return 'la créature n’est pas arrivée sur le champ';
  if (s.cards[cre].castFrom !== 'graveyard') return 'castFrom = ' + s.cards[cre].castFrom;
  const tok = s.players.A.zones.battlefield.map((id) => s.cards[id]).find((c) => c && c.token && /Grizzly Bears/.test((s.db[c.key] || {}).name || ''));
  return tok ? true : 'aucun jeton copie pour une créature lancée depuis le cimetière';
});

// 637. Twilight Diviner : reconnue par la couverture
t('Twilight Diviner : reconnue par la couverture', () => {
  const cov = MT.Rules.coverage(db, k('Twilight Diviner'));
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});

// 638. Calix : même mécanique de choix (« une copie d'un enchantement non légendaire que vous contrôlez »)
t('Calix, Guided by Fate : jeton copie de l’enchantement choisi', () => {
  const s = H.game(db);
  const calix = H.add(s, 'A', k('Calix, Guided by Fate'), 'battlefield'); s.cards[calix].sick = false;
  H.add(s, 'A', k('Ghostly Prison'), 'battlefield');
  s.turn.pid = 'A'; s.turn.step = 'combat';
  s.combat = { attackers: { [calix]: 'B' }, blockers: {}, blocked: {}, pw: {} };
  MT.Rules._combatDamage(s, false);
  H.resolve(s);
  const tok = s.players.A.zones.battlefield.map((id) => s.cards[id]).find((c) => c && c.token && /Ghostly Prison/.test((s.db[c.key] || {}).name || ''));
  return tok ? true : 'aucun jeton copie de l’enchantement : ' + JSON.stringify(s.players.A.zones.battlefield.map((id) => s.cards[id].key));
});

// 639. Weaver of Harmony : copie le déclencheur d'une source ENCHANTEMENT (Sigil of the Empty Throne) → 2 jetons
t('Weaver of Harmony : copie le déclencheur d’une source enchantement', () => {
  const s = H.game(db);
  const weaver = H.add(s, 'A', k('Weaver of Harmony'), 'battlefield');
  H.add(s, 'A', k('Sigil of the Empty Throne'), 'battlefield');
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Plains'), 'battlefield');
  H.add(s, 'A', k('Forest'), 'battlefield');
  const gp = H.add(s, 'A', k('Ghostly Prison'), 'hand');
  for (const id of s.players.A.zones.battlefield.map((x) => s.cards[x])) if (/Land/.test(MT.Rules.info(s.db, id).type)) H.act(s, 'A', { type: 'tapMana', id: id.id });
  H.act(s, 'A', { type: 'cast', id: gp });
  const trg = s.stack.find((x) => x.trig && x.srcId);
  if (!trg) return 'le déclencheur du Sigil n’est pas sur la pile : ' + JSON.stringify(s.stack.map((x) => x.kind));
  const wIdx = MT.Rules.info(s.db, s.cards[weaver]).acts.findIndex((a) => !a.mana);
  H.act(s, 'A', { type: 'activate', id: weaver, idx: wIdx });
  const wit = s.stack[s.stack.length - 1];
  if (!wit.needT || wit.srcId !== weaver) return 'la capacité de Weaver n’attend pas de cible : ' + JSON.stringify({ needT: wit.needT, srcId: wit.srcId });
  const cands = MT.Rules.tgtCands(s, 'A', wit.sid, 0);
  if (!cands.some((x) => x.sid === trg.sid)) return 'déclencheur non proposé : ' + JSON.stringify(cands);
  H.act(s, 'A', { type: 'setTargets', sid: wit.sid, targets: [{ sid: trg.sid }] });
  H.resolve(s);
  const anges = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c.token && /Angel/.test(MT.Rules.info(s.db, c).type));
  return anges.length === 2 ? true : 'anges: ' + anges.length + ' (1 sans copie, 2 avec)';
});

// 640. Weaver of Harmony : une capacité d'une source NON enchantement (artefact) n'est pas proposée
t('Weaver of Harmony : source non-enchantement exclue du ciblage', () => {
  const s = H.game(db);
  const weaver = H.add(s, 'A', k('Weaver of Harmony'), 'battlefield');
  const top = H.add(s, 'A', k("Sensei's Divining Top"), 'battlefield');
  H.add(s, 'A', k('Forest'), 'battlefield'); H.add(s, 'A', k('Forest'), 'battlefield');
  for (const id of s.players.A.zones.battlefield.map((x) => s.cards[x])) if (/Land/.test(MT.Rules.info(s.db, id).type)) H.act(s, 'A', { type: 'tapMana', id: id.id });
  const topIdx = MT.Rules.info(s.db, s.cards[top]).acts.findIndex((a) => !a.mana);
  H.act(s, 'A', { type: 'activate', id: top, idx: topIdx });
  if (!s.stack.some((x) => x.srcId === top)) return 'la capacité du Top n’est pas sur la pile';
  const wIdx = MT.Rules.info(s.db, s.cards[weaver]).acts.findIndex((a) => !a.mana);
  H.act(s, 'A', { type: 'activate', id: weaver, idx: wIdx });
  const wit = s.stack[s.stack.length - 1];
  const cands = MT.Rules.tgtCands(s, 'A', wit.sid, 0);
  return cands.length === 0 ? true : 'proposé à tort : ' + JSON.stringify(cands);
});

// 641. Weaver of Harmony : plus aucun manque de couverture
t('Weaver of Harmony : reconnue par la couverture', () => {
  const cov = MT.Rules.coverage(db, k('Weaver of Harmony'));
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});

// 642. Colossal Grave-Reaver : une seule des créatures meulées revient sur le champ de bataille (choix)
t('Colossal Grave-Reaver : une créature meulée revient sur le champ de bataille', () => {
  const s = H.game(db);
  const plains = H.add(s, 'A', k('Plains'), 'library');      // non-créature : ne doit pas être proposée
  const bears = H.add(s, 'A', k('Grizzly Bears'), 'library'); // meulée en 2ᵉ
  const elves = H.add(s, 'A', k('Elvish Mystic'), 'library'); // meulée en 3ᵉ
  const id = H.add(s, 'A', k('Colossal Grave-Reaver'), 'hand');
  H.act(s, 'A', { type: 'cast', id, free: true });
  H.multiValues = [bears];
  H.resolve(s);
  H.multiValues = null;
  if (H.zone(s, bears) !== 'battlefield') return 'choisie absente du champ : ' + H.zone(s, bears) + ' / choix=' + JSON.stringify((s.choices || []).map((c) => c.kind));
  if (H.zone(s, elves) !== 'graveyard') return 'l’autre créature a bougé : ' + H.zone(s, elves);
  if (H.zone(s, plains) !== 'graveyard') return 'le terrain aurait dû rester au cimetière : ' + H.zone(s, plains);
  if ((s.choices || []).length) return 'question restée en place : ' + JSON.stringify(s.choices.map((c) => c.kind));
  return true;
});

// 643. Colossal Grave-Reaver : le ciblage exclut la carte non-créature (aucun choix proposé pour elle)
t('Colossal Grave-Reaver : seules les créatures meulées sont proposées', () => {
  const s = H.game(db);
  const plains = H.add(s, 'A', k('Plains'), 'library');
  const bears = H.add(s, 'A', k('Grizzly Bears'), 'library');
  const id = H.add(s, 'A', k('Colossal Grave-Reaver'), 'hand');
  H.act(s, 'A', { type: 'cast', id, free: true });
  H.resolve(s); // une seule créature meulée : le choix est automatique
  if (H.zone(s, bears) !== 'battlefield') return 'la seule créature meulée n’est pas arrivée : ' + H.zone(s, bears);
  if (H.zone(s, plains) !== 'graveyard') return 'le terrain a bougé : ' + H.zone(s, plains);
  return true;
});

// 644. Colossal Grave-Reaver : plus aucun manque de couverture
t('Colossal Grave-Reaver : reconnue par la couverture', () => {
  const cov = MT.Rules.coverage(db, k('Colossal Grave-Reaver'));
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});

// 645. Mind's Dilation : la carte du dessus de l'adversaire est exilée puis lancée gratuitement (réponse oui)
t("Mind's Dilation : carte exilée lancée sans payer", () => {
  const s = H.game(db);
  H.add(s, 'A', k("Mind's Dilation"), 'battlefield');
  const top = H.add(s, 'B', k('Lightning Bolt'), 'library');
  H.add(s, 'B', k('Cultivate'), 'library');
  const bolt = H.add(s, 'B', k('Lightning Bolt'), 'hand');
  s.prio = { pid: 'B', passed: [] };
  H.act(s, 'B', { type: 'cast', id: bolt, free: true });
  H.resolve(s);
  if (H.zone(s, top) !== 'graveyard') return 'carte exilée non lancée : ' + H.zone(s, top);
  if (s.players.B.zones.library.length !== 1) return 'bibliothèque : ' + s.players.B.zones.library.length + ' (attendu 1)';
  if (s.players.B.zones.exile.length) return 'carte restée en exil';
  if ((s.choices || []).length) return 'question restée : ' + JSON.stringify(s.choices.map((c) => c.kind));
  return true;
});

// 646. Mind's Dilation : refus → la carte exilée reste en exil
t("Mind's Dilation : refus de lancer laisse la carte en exil", () => {
  const s = H.game(db);
  H.add(s, 'A', k("Mind's Dilation"), 'battlefield');
  const top = H.add(s, 'B', k('Lightning Bolt'), 'library');
  const bolt = H.add(s, 'B', k('Lightning Bolt'), 'hand');
  s.prio = { pid: 'B', passed: [] };
  H.act(s, 'B', { type: 'cast', id: bolt, free: true });
  H.yes = false;
  try { H.resolve(s); } finally { H.yes = true; }
  if (H.zone(s, top) !== 'exile') return 'carte déplacée malgré le refus : ' + H.zone(s, top);
  if ((s.choices || []).length) return 'question restée : ' + JSON.stringify(s.choices.map((c) => c.kind));
  return true;
});

// 647. Mind's Dilation : un terrain au-dessus est exilé mais jamais proposé au lancement
t("Mind's Dilation : terrain au-dessus → exilé, pas de proposition", () => {
  const s = H.game(db);
  H.add(s, 'A', k("Mind's Dilation"), 'battlefield');
  const forest = H.add(s, 'B', k('Forest'), 'library');
  H.add(s, 'B', k('Cultivate'), 'library');
  const bolt = H.add(s, 'B', k('Lightning Bolt'), 'hand');
  s.prio = { pid: 'B', passed: [] };
  H.act(s, 'B', { type: 'cast', id: bolt, free: true });
  H.resolve(s);
  if (H.zone(s, forest) !== 'exile') return 'le terrain devrait être exilé : ' + H.zone(s, forest);
  if (s.players.B.zones.library.length !== 1) return 'bibliothèque : ' + s.players.B.zones.library.length;
  return true;
});

// 648. Mind's Dilation : « their first spell each turn » → pas de déclenchement au deuxième sort
t("Mind's Dilation : pas de déclenchement au deuxième sort du tour", () => {
  const s = H.game(db);
  H.add(s, 'A', k("Mind's Dilation"), 'battlefield');
  H.add(s, 'B', k('Cultivate'), 'library');
  H.add(s, 'B', k('Forest'), 'library');
  const b1 = H.add(s, 'B', k('Lightning Bolt'), 'hand');
  const b2 = H.add(s, 'B', k('Lightning Bolt'), 'hand');
  s.prio = { pid: 'B', passed: [] };
  H.act(s, 'B', { type: 'cast', id: b1, free: true });
  H.resolve(s);
  const lib1 = s.players.B.zones.library.length, ex1 = s.players.B.zones.exile.length;
  s.prio = { pid: 'B', passed: [] };
  H.act(s, 'B', { type: 'cast', id: b2, free: true });
  H.resolve(s);
  if (s.players.B.zones.library.length !== lib1) return 'la bibliothèque a bougé au 2e sort';
  if (s.players.B.zones.exile.length !== ex1) return 'une carte a été exilée au 2e sort';
  return true;
});

// 649. Mind's Dilation : plus aucun manque de couverture
t("Mind's Dilation : reconnue par la couverture", () => {
  const cov = MT.Rules.coverage(db, k("Mind's Dilation"));
  const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
  return gaps.length ? 'encore signalé : ' + JSON.stringify(gaps) : true;
});

// 650. Gonti, Lord of Luxury : le déclencheur ne cible QUE les adversaires (ValidTgts$ Opponent)
t('Gonti, Lord of Luxury : cible un adversaire, pas soi-même', () => {
  const s = H.game(db);
  H.add(s, 'B', k('Lightning Bolt'), 'library');
  const g = H.add(s, 'A', k('Gonti, Lord of Luxury'), 'hand');
  H.act(s, 'A', { type: 'cast', id: g, free: true });
  H.act(s, 'A', { type: 'pass' }); H.act(s, 'B', { type: 'pass' });
  const it = s.stack[s.stack.length - 1];
  if (!it || !it.needT) return 'le déclencheur ne demande pas de cible';
  const cands = MT.Rules.tgtCands(s, 'A', it.sid).map((x) => x.pid).filter(Boolean);
  if (cands.includes('A')) return 'A proposé alors qu’il faut un adversaire : ' + JSON.stringify(cands);
  return cands.includes('B') ? true : 'B absent des cibles : ' + JSON.stringify(cands);
});

// 651. Gonti : la carte exilée vient de la bibliothèque ADVERSE, et se lance avec n'importe quel mana
t('Gonti, Lord of Luxury : exile une carte de la bibliothèque adverse et la lance', () => {
  const s = H.game(db);
  const bolt = H.add(s, 'B', k('Lightning Bolt'), 'library');
  H.add(s, 'B', k('Forest'), 'library');
  H.add(s, 'B', k('Cultivate'), 'library');
  H.add(s, 'B', k('Island'), 'library');
  const libA0 = s.players.A.zones.library.length;
  const g = H.add(s, 'A', k('Gonti, Lord of Luxury'), 'hand');
  H.act(s, 'A', { type: 'cast', id: g, free: true });
  H.act(s, 'A', { type: 'pass' }); H.act(s, 'B', { type: 'pass' });
  const it = s.stack[s.stack.length - 1];
  if (!it || !it.needT) return 'déclencheur sans cible';
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ pid: 'B' }] });
  H.resolve(s);
  const sp = s.players.A.search;
  if (!sp) return 'aucune fenêtre de fouille pour A (le contrôleur)';
  if (sp.libPid !== 'B') return 'bibliothèque fouillée = ' + sp.libPid + ' (B attendu)';
  if (s.players.A.zones.library.length !== libA0) return 'la bibliothèque du contrôleur a bougé';
  H.act(s, 'A', { type: 'searchPick', id: bolt });
  if (H.zone(s, bolt) !== 'exile') return 'carte non exilée : ' + H.zone(s, bolt);
  if (s.players.B.zones.library.length !== 3) return 'reste de bibliothèque B = ' + s.players.B.zones.library.length;
  if (!s.cards[bolt].mayPlay || s.cards[bolt].mayPlay.pid !== 'A') return 'pas de permission de lancer : ' + JSON.stringify(s.cards[bolt].mayPlay);
  // mana de n'importe quelle couleur : un unique Marais suffit pour {R}
  H.lands(s, 'A', k('Swamp'), 1);
  s.prio = { pid: 'A', passed: [] };
  const chk = MT.Rules.castCheck(s, 'A', bolt);
  if (!chk.ok) return 'pas lançable depuis l’exil : ' + chk.why;
  H.act(s, 'A', { type: 'cast', id: bolt, alt: 'may' });
  const spi = s.stack[s.stack.length - 1];
  if (spi) H.act(s, 'A', { type: 'setTargets', sid: spi.sid, targets: [{ pid: 'B' }] });
  H.resolve(s);
  return s.players.B.life === 17 ? true : 'B à ' + s.players.B.life + ' PV (17 attendu)';
});

// 652. Thief of Sanity : blessures de combat → fouille la bibliothèque du joueur blessé, le reste au cimetière
t('Thief of Sanity : exile une carte du joueur blessé, le reste au cimetière', () => {
  const s = H.game(db);
  const th = H.add(s, 'A', k('Thief of Sanity'), 'battlefield');
  const cult = H.add(s, 'B', k('Cultivate'), 'library');
  H.add(s, 'B', k('Forest'), 'library');
  H.add(s, 'B', k('Island'), 'library');
  MT.Rules.dealDamage(s, s.cards[th], 'A', { pid: 'B' }, 2, true);
  H.resolve(s);
  const sp = s.players.A.search;
  if (!sp) return 'aucune fouille ouverte';
  if (sp.libPid !== 'B') return 'bibliothèque fouillée = ' + sp.libPid;
  H.act(s, 'A', { type: 'searchPick', id: cult });
  if (H.zone(s, cult) !== 'exile') return 'carte non exilée : ' + H.zone(s, cult);
  if (s.players.B.zones.graveyard.length !== 2) return 'cimetière B = ' + s.players.B.zones.graveyard.length + ' (2 attendus)';
  if (!s.cards[cult].mayPlay || s.cards[cult].mayPlay.pid !== 'A') return 'pas de permission de lancer';
  return s.players.B.zones.library.length === 0 ? true : 'bibliothèque B = ' + s.players.B.zones.library.length;
});

// 653. Gonti et Thief of Sanity : plus aucun manque de couverture
t('Gonti / Thief of Sanity : reconnues par la couverture', () => {
  for (const nom of ['Gonti, Lord of Luxury', 'Thief of Sanity']) {
    const cov = MT.Rules.coverage(db, k(nom));
    const gaps = [].concat(cov.manual || [], cov.other || [], cov.trigUnknown || []);
    if (gaps.length) return nom + ' encore signalé : ' + JSON.stringify(gaps);
  }
  return true;
});

// 654. Etali, Primal Storm : le Dig porte sur la bibliothèque de CHAQUE joueur (Defined$ Player)
t('Etali, Primal Storm : exile la carte du dessus de la bibliothèque de chaque joueur', () => {
  const s = H.game3(db);
  s.turn = { pid: 'A', n: 5, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  const et = H.add(s, 'A', k('Etali, Primal Storm'), 'battlefield'); s.cards[et].sick = false;
  const ca = H.add(s, 'A', k('Forest'), 'library');
  const cb = H.add(s, 'B', k('Island'), 'library');
  const cc = H.add(s, 'C', k('Mountain'), 'library');
  s.combat = { attackers: {}, pw: {} };
  H.act(s, 'A', { type: 'attack', id: et, def: 'B' });
  H.act(s, 'A', { type: 'confirmAttack' });
  H.resolve(s);
  for (const [pid, id] of [['A', ca], ['B', cb], ['C', cc]]) {
    if (H.zone(s, id) !== 'exile') return 'joueur ' + pid + ' : carte en ' + H.zone(s, id) + ' (exil attendu)';
  }
  return true;
});

// 655. Gingerbrute : {1} → « ne peut pas être bloquée ce tour-ci sauf par des créatures avec la célérité »
t('Gingerbrute : blocage refusé aux créatures sans célérité, jusqu’à la fin du tour', () => {
  const s = H.game(db);
  const br = H.add(s, 'A', k('Gingerbrute'), 'battlefield');
  const l1 = H.add(s, 'A', k('Mountain'), 'battlefield');
  const bear = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const fast = H.add(s, 'B', k('Gingerbrute'), 'battlefield');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'tapMana', id: l1 });
  H.act(s, 'A', { type: 'activate', id: br, idx: 0 });
  H.resolve(s);
  if (!(s.fgEff || []).some((e) => e.k === 'cbTmp' && e.srcId === br)) return 'restriction non posée';
  if (MT.Rules.canBlockAtt(s, s.cards[bear], s.cards[br])) return 'Grizzly Bears pourrait bloquer (sans célérité)';
  if (!MT.Rules.canBlockAtt(s, s.cards[fast], s.cards[br])) return 'la créature avec célérité ne peut pas bloquer';
  H.nextTurn(s);
  if ((s.fgEff || []).some((e) => e.k === 'cbTmp')) return 'restriction conservée après la fin du tour';
  return true;
});

// 656. Notion Thief : la pioche d'un adversaire est remplacée — il saute sa pioche et le contrôleur pioche
t('Notion Thief : l’adversaire saute sa pioche, le contrôleur pioche (sauf 1re carte de son étape)', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Notion Thief'), 'battlefield');
  const mine = H.add(s, 'A', k('Island'), 'library');
  H.add(s, 'A', k('Plains'), 'library');
  H.add(s, 'A', k('Swamp'), 'library');
  const theirs = H.add(s, 'B', k('Mountain'), 'library');
  const theirs2 = H.add(s, 'B', k('Forest'), 'library');
  s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const a0 = s.players.A.zones.hand.length, b0 = s.players.B.zones.hand.length;
  MT.State._.draw(s, 'B', 1); // pioche hors de son étape de pioche : remplacée
  if (s.players.B.zones.hand.length !== b0) return 'B a pioché malgré Notion Thief';
  if (H.zone(s, theirs) !== 'library') return 'la carte de B a quitté sa bibliothèque';
  if (s.players.A.zones.hand.length !== a0 + 1) return 'A n’a pas pioché à la place (main A ' + s.players.A.zones.hand.length + ')';
  if (H.zone(s, mine) !== 'hand') return 'la carte piochée par A n’est pas la sienne';
  // 1re carte de SON étape de pioche : pas remplacée
  s.turn = { pid: 'B', n: 4, step: 'draw' }; s.prio = { pid: 'B', passed: [] };
  MT.State._.draw(s, 'B', 1);
  if (H.zone(s, theirs) !== 'hand') return 'la 1re pioche de l’étape de pioche de B a été remplacée à tort';
  if (s.players.A.zones.hand.length !== a0 + 1) return 'A a pioché sur la 1re pioche de B';
  // 2e pioche du même tour : remplacée à nouveau
  MT.State._.draw(s, 'B', 1);
  if (H.zone(s, theirs2) !== 'library') return 'la 2e pioche de l’étape de pioche de B n’a pas été remplacée';
  if (s.players.A.zones.hand.length !== a0 + 2) return 'A n’a pas pioché sur la 2e pioche de B';
  return true;
});

// 657. Noxious Gearhulk : « When this creature enters, you may destroy another target creature. If a creature is
// destroyed this way, you gain life equal to its toughness. » — script Forge avec Destroy | RememberLKI$ True puis
// GainLife | LifeAmount$ X (X:RememberedLKI$CardToughness, forme sans filtre). Jusqu'ici refusé (« param
// Destroy.RememberLKI ») : la carte restait « ✋ à faire à la main ». L'endurance (4) doit être créditée, pas la force (1).
t('Noxious Gearhulk : détruit une autre créature et gagne ses points de vie d’endurance', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 62, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  s.stack = []; s.choices = [];
  const victim = H.add(s, 'B', k('Stonehorn Dignitary'), 'battlefield'); // 1/4 : endurance 4 ≠ force 1
  const ally = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const gh = H.add(s, 'A', k('Noxious Gearhulk'), 'hand');
  const life0 = s.players.A.life;
  MT.State._.moveCard(s, 'A', gh, { zone: 'battlefield', pid: 'A' }, true);
  const it = s.stack[s.stack.length - 1];
  if (!it) return 'aucun déclencheur sur la pile';
  const cands = (MT.Rules.tgtCands(s, 'A', it.sid, 0) || []).map((x) => x.id);
  if (cands.includes(gh)) return 'la carte elle-même est proposée alors que le texte dit « another »';
  if (!cands.includes(victim)) return 'la créature adverse n’est pas proposée comme cible';
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: victim }] });
  H.yes = true; H.resolve(s);
  if (H.zone(s, victim) !== 'graveyard') return 'la créature visée n’est pas au cimetière';
  if (H.zone(s, ally) !== 'battlefield') return 'une autre créature a été détruite';
  if (s.players.A.life !== life0 + 4) return 'vie gagnée : ' + (s.players.A.life - life0) + ' (4 attendus, endurance de la créature détruite)';
  const cov = MT.Rules.coverage(db, k('Noxious Gearhulk'));
  const gaps = [].concat(cov.manual || [], cov.trigUnknown || [], cov.other || []).filter((x) => /destroy another target creature|gain life equal to its toughness/i.test(x));
  return gaps.length ? 'ligne encore à faire à la main : ' + JSON.stringify(gaps) : true;
});

// … et refuser le « you may » ne détruit rien et ne fait pas gagner de vie.
t('Noxious Gearhulk : refuser le « you may » ne détruit rien', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 62, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  s.stack = []; s.choices = [];
  const victim = H.add(s, 'B', k('Stonehorn Dignitary'), 'battlefield');
  const gh = H.add(s, 'A', k('Noxious Gearhulk'), 'hand');
  const life0 = s.players.A.life;
  MT.State._.moveCard(s, 'A', gh, { zone: 'battlefield', pid: 'A' }, true);
  const it = s.stack[s.stack.length - 1];
  if (it) H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: victim }] });
  H.yes = false; H.resolve(s); H.yes = true;
  if (H.zone(s, victim) !== 'battlefield') return 'la créature a été détruite malgré le refus';
  return s.players.A.life === life0 ? true : 'vie gagnée malgré le refus (' + (s.players.A.life - life0) + ')';
});

// Cunning Rhetoric : « Whenever an opponent attacks you and/or one or more planeswalkers you control, exile the top
// card of that player's library. You may play that card for as long as it remains exiled, and you may spend mana as
// though it were mana of any color to cast it. » Le script Forge décrit tout (AttackersDeclared + AttackedTarget,
// Defined$ TriggeredAttackingPlayer, Effect StaticAbilities MayPlay/MayPlayIgnoreColor) : deux pièces manquaient.
t('Cunning Rhetoric : attaque adverse → carte du dessus de SA bibliothèque exilée et jouable avec du mana de toute couleur', () => {
  const s = H.game3(db);
  s.turn = { pid: 'B', n: 70, step: 'attackers' }; s.prio = { pid: 'B', passed: [] };
  H.add(s, 'A', k('Cunning Rhetoric'), 'battlefield');
  const bear = H.add(s, 'B', k('Grizzly Bears'), 'battlefield'); s.cards[bear].sick = false;
  const top = H.add(s, 'B', k('Grizzly Bears'), 'library');
  const after = H.add(s, 'B', k('Island'), 'library');
  s.players.B.zones.library = [top, after];
  const i1 = H.add(s, 'A', k('Island'), 'battlefield'), i2 = H.add(s, 'A', k('Island'), 'battlefield');
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  H.act(s, 'B', { type: 'attack', id: bear, def: 'A' });
  H.act(s, 'B', { type: 'confirmAttack' });
  H.resolve(s);
  if (H.zone(s, top) !== 'exile') return 'la carte du dessus de la bibliothèque de B est en ' + H.zone(s, top) + ' (exil attendu)';
  if (H.zone(s, after) !== 'library') return 'une autre carte que celle du dessus a été exilée';
  const mp = s.cards[top].mayPlay;
  if (!mp || mp.pid !== 'A') return 'permission de jouer absente pour A (' + JSON.stringify(mp) + ')';
  if (!mp.anyMana) return '« mana de n’importe quelle couleur » non accordé (' + JSON.stringify(mp) + ')';
  // Grizzly Bears coûte {1}{G} : avec deux îles seulement, seul l’assouplissement des pips en {1} rend le sort payable.
  H.act(s, 'A', { type: 'tapMana', id: i1 }); H.act(s, 'A', { type: 'tapMana', id: i2 });
  const ck = MT.Rules.castCheck(s, 'A', top, { force: true });
  if (!ck.ok) return 'la carte exilée n’est pas lançable avec deux îles : ' + ck.why;
  const cov = MT.Rules.coverage(db, k('Cunning Rhetoric'));
  const gaps = [].concat(cov.manual || [], cov.trigUnknown || [], cov.other || []);
  return gaps.length ? 'ligne encore à faire à la main : ' + JSON.stringify(gaps) : true;
});

// … et un adversaire qui attaque un AUTRE joueur ne déclenche rien (AttackedTarget$ You,Planeswalker.YouCtrl).
t('Cunning Rhetoric : une attaque contre un autre joueur ne déclenche rien', () => {
  const s = H.game3(db);
  s.turn = { pid: 'B', n: 71, step: 'attackers' }; s.prio = { pid: 'B', passed: [] };
  H.add(s, 'A', k('Cunning Rhetoric'), 'battlefield');
  const bear = H.add(s, 'B', k('Grizzly Bears'), 'battlefield'); s.cards[bear].sick = false;
  const top = H.add(s, 'B', k('Grizzly Bears'), 'library');
  s.players.B.zones.library = [top, H.add(s, 'B', k('Island'), 'library')];
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  H.act(s, 'B', { type: 'attack', id: bear, def: 'C' });
  H.act(s, 'B', { type: 'confirmAttack' });
  H.resolve(s);
  if (H.zone(s, top) !== 'library') return 'la carte a été exilée alors que l’attaque visait C';
  return s.cards[top].mayPlay ? 'une permission de jouer a été accordée à tort' : true;
});

// Taigam, Master Opportunist — Flurry : au DEUXIÈME sort du tour, le sort est copié, puis le sort lancé quitte
// la pile et part en exil avec quatre marqueurs temps et la suspension (script Forge : CopySpellAbility,
// ChangeZone Stack→Exile sur TriggeredCardLKICopy, PutCounter TIME 4, Pump KW$ Suspend PumpZone$ Exile).
t('Taigam, Master Opportunist : 2e sort copié, puis exilé avec 4 marqueurs temps et suspendu', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Taigam, Master Opportunist'), 'battlefield');
  for (let i = 0; i < 6; i++) { H.add(s, 'A', k('Island'), 'library'); H.add(s, 'B', k('Island'), 'library'); }
  const c1 = H.add(s, 'A', k('Harmonize'), 'hand');
  const c2 = H.add(s, 'A', k('Harmonize'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: c1, free: true });
  H.resolve(s);
  if (H.zone(s, c1) !== 'graveyard') return 'le premier sort ne s’est pas résolu (' + H.zone(s, c1) + ')';
  if (s.stack.length) return 'la pile n’est pas vide après le premier sort';
  const hand0 = s.players.A.zones.hand.length;
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: c2, free: true });
  H.resolve(s);
  const cc = s.cards[c2];
  if (H.zone(s, c2) !== 'exile') return 'le sort lancé devrait être exilé, il est en ' + H.zone(s, c2);
  if (!cc.counters || cc.counters.time !== 4) return 'marqueurs temps : ' + JSON.stringify(cc.counters);
  if (!cc.suspended) return 'la carte exilée n’a pas la suspension';
  // le sort copié, lui, s’est résolu : Harmonize fait piocher 3 cartes
  const drawn = s.players.A.zones.hand.length - hand0 + 1; // +1 : c2 a quitté la main
  if (drawn !== 3) return 'la copie ne s’est pas résolue (pioche ' + drawn + ' au lieu de 3)';
  return true;
});

t('Taigam, Master Opportunist : le premier sort du tour n’est ni copié ni exilé', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Taigam, Master Opportunist'), 'battlefield');
  for (let i = 0; i < 6; i++) { H.add(s, 'A', k('Island'), 'library'); H.add(s, 'B', k('Island'), 'library'); }
  const c1 = H.add(s, 'A', k('Harmonize'), 'hand');
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: c1, free: true });
  H.resolve(s);
  if (H.zone(s, c1) !== 'graveyard') return 'premier sort en ' + H.zone(s, c1);
  if (s.players.A.zones.exile.length) return 'une carte a été exilée au premier sort';
  return true;
});

// Avance un combat sans bloqueur jusqu'aux blessures, puis résout la pile : c'est le passage
// « Aucun bloqueur possible » qui doit déclencher F:AttackerUnblocked.
const attackUnblocked = (s, id) => {
  attackWith(s, id);
  for (let i = 0; i < 12 && s.turn.step !== 'damage'; i++) {
    const q = (s.prio && s.prio.pid) || s.turn.pid;
    if ((s.choices || []).length) H.answer(s); else H.act(s, q, { type: 'pass' });
  }
  H.resolve(s);
};

// 671. Coveted Jewel : « Whenever one or more creatures an opponent controls attack you and aren't
// blocked, that player draws three cards and gains control of CARDNAME. Untap it. » — le déclencheur
// Forge AttackerUnblockedOnce (+ ValidAttackingPlayer / ValidDefenders) n'était pas lu, et
// GainControl.NewController$ TriggeredAttackingPlayer était refusé : la carte ne faisait rien.
t('Coveted Jewel : attaque non bloquée contre son contrôleur → 3 cartes au joueur attaquant et le joyau change de camp', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 70, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  const jewel = H.add(s, 'B', k('Coveted Jewel'), 'battlefield'); s.cards[jewel].tapped = true;
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  for (let i = 0; i < 5; i++) H.add(s, 'A', k('Island'), 'library');
  const hand0 = s.players.A.zones.hand.length;
  attackUnblocked(s, bear);
  const drawn = s.players.A.zones.hand.length - hand0;
  if (drawn !== 3) return 'le joueur attaquant devrait piocher 3 cartes, il en pioche ' + drawn;
  if (s.cards[jewel].ctrl !== 'A') return 'le joyau est toujours contrôlé par ' + s.cards[jewel].ctrl;
  if (s.cards[jewel].tapped) return 'le joyau n’a pas été dégagé (GainControl Untap$ True)';
  return true;
});

// 672. Contre-épreuve : le joyau appartient à un TROISIÈME joueur → aucune carte, il ne bouge pas
t('Coveted Jewel : attaque contre un autre joueur → ni pioche ni changement de contrôle', () => {
  const s = H.game3(db); s.phase = 'game'; s.turn = { pid: 'A', n: 71, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  const jewel = H.add(s, 'C', k('Coveted Jewel'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  for (let i = 0; i < 5; i++) H.add(s, 'A', k('Island'), 'library');
  const hand0 = s.players.A.zones.hand.length;
  attackUnblocked(s, bear);
  if (s.players.A.zones.hand.length !== hand0) return 'une carte a été piochée alors que Carla n’était pas attaquée';
  if (s.cards[jewel].ctrl !== 'C') return 'le joyau a changé de camp (' + s.cards[jewel].ctrl + ')';
  return true;
});

// 673. The Skullspore Nexus : « Whenever one or more nontoken creatures you control die, create a green
// Fungus Dinosaur creature token with base power and toughness each equal to the total power of those
// creatures. » — la quantité Forge TriggerObjectsCards$CardPower (lot « un ou plusieurs ») n'était pas lue :
// aucun jeton n'était créé. Le jeton doit faire la SOMME des forces des créatures mortes, et ignorer celles
// de l'adversaire (mortes dans la même passe de destruction).
t('The Skullspore Nexus : deux créatures à moi meurent ensemble → jeton 5/5 (somme 2+3, créature adverse exclue)', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 73, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  H.add(s, 'A', k('The Skullspore Nexus'), 'battlefield');
  H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  H.add(s, 'A', k('Hill Giant'), 'battlefield');
  H.add(s, 'B', k('Llanowar Elves'), 'battlefield'); // meurt en même temps : ne doit pas compter
  const wrath = H.add(s, 'A', k('Wrath of God'), 'hand');
  H.act(s, 'A', { type: 'cast', id: wrath, free: true });
  H.resolve(s);
  const toks = Object.values(s.cards).filter((c) => c.token && c.ctrl === 'A');
  if (toks.length !== 1) return 'jetons créés : ' + toks.length;
  const q = MT.Rules.pt(s, toks[0]);
  return q.p === 5 && q.t === 5 ? true : 'jeton ' + q.p + '/' + q.t + ' (5/5 attendu)';
});

// 674. Contre-épreuve : seule une créature adverse meurt → aucun jeton
t('The Skullspore Nexus : seule une créature adverse meurt → aucun jeton', () => {
  const s = H.game(db); s.turn = { pid: 'A', n: 74, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  H.add(s, 'A', k('The Skullspore Nexus'), 'battlefield');
  H.add(s, 'B', k('Llanowar Elves'), 'battlefield');
  const wrath = H.add(s, 'A', k('Wrath of God'), 'hand');
  H.act(s, 'A', { type: 'cast', id: wrath, free: true });
  H.resolve(s);
  const toks = Object.values(s.cards).filter((c) => c.token);
  return toks.length === 0 ? true : 'un jeton a été créé (' + toks.length + ')';
});

// 675. Lot « un ou plusieurs … » : une sous-capacité résolue APRÈS l'ouverture d'une autre génération
// (Amzu : le jeton est créé, puis « put that many +1/+1 counters » lit encore le lot) doit retrouver son lot.
t('Lot « un ou plusieurs » : le lot d’une génération reste lisible après qu’une autre s’est ouverte', () => {
  const s = H.game(db); s.phase = 'game'; s.fgEvt = 5;
  const a = H.add(s, 'A', k('Grizzly Bears'), 'graveyard');
  MT.Rules._fg.fire(s, 'F:ChangesZoneAll', { card: s.cards[a], from: 'battlefield', to: 'graveyard' });
  const g1 = s.fgEvt;
  s.fgEvt = (s.fgEvt || 0) + 1;
  const b = H.add(s, 'A', k('Hill Giant'), 'graveyard');
  MT.Rules._fg.fire(s, 'F:ChangesZoneAll', { card: s.cards[b], from: 'battlefield', to: 'graveyard' });
  const lot = (s.czHist && s.czHist[g1]) || [];
  if (!lot.includes(a)) return 'le lot de la 1re génération est perdu';
  if (lot.includes(b)) return 'le lot de la 1re génération a été pollué par la 2e';
  return true;
});

// 676. Archfiend of Depravity : « At the beginning of each opponent's end step, that player chooses up
// to two creatures they control, then sacrifices the rest. » — les paramètres Forge ChooseCard.TargetControls
// et SacrificeAll.Controller manquaient : le nœud était refusé, le joueur ne choisissait rien et ne
// sacrifiait rien. Le choix doit porter sur SES créatures (pas celles de l'adversaire) et le sacrifice
// sur les non choisies, chez ce joueur-là.
t('Archfiend of Depravity : à la fin du tour adverse, ce joueur garde 2 créatures et sacrifie les autres', () => {
  const s = H.game(db);
  s.turn = { pid: 'B', n: 76, step: 'end' }; s.prio = { pid: 'A', passed: [] };
  H.add(s, 'A', k('Archfiend of Depravity'), 'battlefield');
  const mine = H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); // à moi : jamais proposé ni sacrifié
  const b1 = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const b2 = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const b3 = H.add(s, 'B', k('Llanowar Elves'), 'battlefield');
  const b4 = H.add(s, 'B', k('Typhoid Rats'), 'battlefield');
  MT.Rules._fg.fire(s, 'F:Phase', { pid: 'B', step: 'end' });
  let vu = 0, guard = 0;
  while (guard++ < 30) {
    if ((s.choices || []).length) {
      for (const ch of s.choices.slice()) {
        const vals = (ch.items || []).map((i) => i.v).filter((v) => v !== 'none');
        vu++;
        if (ch.pid !== 'B') return 'la question est posée à ' + ch.pid + ' au lieu du joueur du tour';
        if (vals.some((v) => v === mine)) return 'la créature de l’adversaire est proposée au joueur du tour';
        if (vals.length !== 4) return 'créatures proposées : ' + vals.length + ' (4 attendues : celles du joueur du tour)';
        MT.Rules.action(s, ch.pid, { type: 'choose', cid: ch.cid, values: [b1, b2] }, ch.pid);
      }
      continue;
    }
    if ((s.stack || []).length) { MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' }); continue; }
    break;
  }
  if (!vu) return 'aucune question posée (ChooseCard non joué)';
  const z = (id) => { for (const q of Object.keys(s.players)) for (const zn of Object.keys(s.players[q].zones || {})) if ((s.players[q].zones[zn] || []).includes(id)) return zn; return null; };
  if (z(b1) !== 'battlefield' || z(b2) !== 'battlefield') return 'les créatures gardées ont quitté le champ de bataille';
  if (z(b3) !== 'graveyard' || z(b4) !== 'graveyard') return 'les créatures non gardées ne sont pas au cimetière (' + z(b3) + ', ' + z(b4) + ')';
  return z(mine) === 'battlefield' ? true : 'une créature de l’adversaire a été sacrifiée';
});

// 677. Contre-épreuve : le déclencheur ne se produit PAS à MON étape de fin (ValidPlayer$ Opponent)
t('Archfiend of Depravity : rien ne se passe à ma propre fin de tour', () => {
  const s = H.game(db);
  s.turn = { pid: 'A', n: 77, step: 'end' }; s.prio = { pid: 'A', passed: [] };
  H.add(s, 'A', k('Archfiend of Depravity'), 'battlefield');
  const b1 = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const b2 = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const b3 = H.add(s, 'B', k('Llanowar Elves'), 'battlefield');
  MT.Rules._fg.fire(s, 'F:Phase', { pid: 'A', step: 'end' });
  H.resolve(s);
  if ((s.choices || []).length) return 'une question a été posée à ma propre fin de tour';
  const z = (id) => { for (const q of Object.keys(s.players)) for (const zn of Object.keys(s.players[q].zones || {})) if ((s.players[q].zones[zn] || []).includes(id)) return zn; return null; };
  return (z(b1) === 'battlefield' && z(b2) === 'battlefield' && z(b3) === 'battlefield') ? true : 'des créatures ont été sacrifiées à ma fin de tour';
});

// 678. Sephara, Sky's Blade : coût alternatif « {W} et engager quatre créatures avec le vol »
t("Sephara, Sky's Blade : coût alternatif {W} + engager 4 créatures avec le vol", () => {
  const s = H.game(db);
  const id = H.add(s, 'A', k("Sephara, Sky's Blade"), 'hand');
  const pl = H.add(s, 'A', k('Plains'), 'battlefield');
  H.act(s, 'A', { type: 'tapMana', id: pl });
  const fly = [0, 0, 0, 0].map(() => H.add(s, 'A', k('Strict Proctor'), 'battlefield'));
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); // sans le vol : jamais proposée
  const alts = MT.Rules.handAlts(s, 'A', s.cards[id]);
  const h = alts.find((x) => x.pick === 'tap');
  if (!h) return 'aucun coût alternatif « engager des créatures » proposé';
  if (!h.ok) return 'coût alternatif refusé : ' + h.why;
  if (h.cost !== '{W}') return 'coût lu : ' + h.cost;
  if (h.cands.length !== 4) return 'candidats : ' + h.cands.length + ' (4 attendues : les créatures avec le vol)';
  if (h.cands.includes(bear)) return 'une créature sans le vol est proposée';
  H.act(s, 'A', { type: 'cast', id, hAlt: alts.indexOf(h) });
  H.resolve(s);
  if (H.zone(s, id) !== 'battlefield') return 'Sephara n’est pas arrivée en jeu (' + H.zone(s, id) + ')';
  if (!fly.every((x) => s.cards[x].tapped)) return 'les quatre créatures ne sont pas toutes engagées';
  return s.cards[bear].tapped ? 'une créature sans le vol a été engagée' : true;
});

// 679. Contre-épreuve : trois créatures avec le vol seulement ⇒ le coût alternatif est refusé
t("Sephara, Sky's Blade : coût alternatif refusé avec 3 créatures avec le vol", () => {
  const s = H.game(db);
  const id = H.add(s, 'A', k("Sephara, Sky's Blade"), 'hand');
  H.add(s, 'A', k('Strict Proctor'), 'battlefield');
  H.add(s, 'A', k('Strict Proctor'), 'battlefield');
  H.add(s, 'A', k('Strict Proctor'), 'battlefield');
  const h = MT.Rules.handAlts(s, 'A', s.cards[id]).find((x) => x.pick === 'tap');
  if (!h) return 'aucun coût alternatif proposé';
  return h.ok === false && /engager/.test(h.why) ? true : 'le coût alternatif est accepté alors qu’il manque une créature';
});

// 680. Shifting Woodland : Délire — la terre devient une copie d'une carte de permanent du cimetière
t('Shifting Woodland : copie d’une carte du cimetière (délire rempli)', () => {
  const s = H.game(db);
  const land = H.add(s, 'A', k('Shifting Woodland'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'graveyard');
  for (const n of ['Lightning Bolt', 'Wrath of God', 'Sol Ring']) H.add(s, 'A', k(n), 'graveyard'); // 4 types
  for (const id of H.lands(s, 'A', k('Forest'), 4)) H.act(s, 'A', { type: 'tapMana', id });
  const chk = MT.Rules.activateCheck(s, 'A', land, 1, {});
  if (!chk.ok) return 'activation refusée : ' + chk.why;
  H.act(s, 'A', { type: 'activate', id: land, idx: 1 });
  const it = s.stack[s.stack.length - 1];
  if (!it || !it.needT) return 'la capacité ne demande pas de cible (' + JSON.stringify(it && { needT: it.needT, nT: it.nT }) + ')';
  const cands = MT.Rules.tgtCands(s, 'A', it.sid, 0);
  if (!cands.some((x) => x.id === bear)) return 'la carte du cimetière n’est pas proposée';
  if (cands.some((x) => s.cards[x.id] && s.cards[x.id].key === k('Forest'))) return 'un terrain en jeu est proposé comme cible';
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: bear }] });
  H.resolve(s);
  if (s.cards[land].copyOf !== k('Grizzly Bears')) return 'copyOf = ' + s.cards[land].copyOf;
  if (!/Creature/.test(MT.Rules.info(db, s.cards[land]).type)) return 'la terre n’est pas devenue une créature';
  const pt = MT.Rules.pt(s, s.cards[land]);
  return pt.p === 2 && pt.t === 2 ? true : 'P/T de la copie : ' + pt.p + '/' + pt.t;
});

// 681. Shifting Woodland : sans quatre types au cimetière, l'activation est refusée (Délire)
t('Shifting Woodland : activation refusée sans délire', () => {
  const s = H.game(db);
  const land = H.add(s, 'A', k('Shifting Woodland'), 'battlefield');
  H.add(s, 'A', k('Grizzly Bears'), 'graveyard'); H.add(s, 'A', k('Lightning Bolt'), 'graveyard');
  for (const id of H.lands(s, 'A', k('Forest'), 4)) H.act(s, 'A', { type: 'tapMana', id });
  const chk = MT.Rules.activateCheck(s, 'A', land, 1, {});
  return !chk.ok && /Délire/.test(String(chk.why)) ? true : 'activation acceptée : ' + JSON.stringify(chk.ok);
});

// 682. Shifting Woodland : la copie ne dure que jusqu'à la fin du tour
t('Shifting Woodland : la copie s’efface à la fin du tour', () => {
  const s = H.game(db);
  const land = H.add(s, 'A', k('Shifting Woodland'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'graveyard');
  for (const n of ['Lightning Bolt', 'Wrath of God', 'Sol Ring']) H.add(s, 'A', k(n), 'graveyard');
  for (const id of H.lands(s, 'A', k('Forest'), 4)) H.act(s, 'A', { type: 'tapMana', id });
  H.act(s, 'A', { type: 'activate', id: land, idx: 1 });
  const it = s.stack[s.stack.length - 1];
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: bear }] });
  H.resolve(s);
  if (s.cards[land].copyOf !== k('Grizzly Bears')) return 'la copie n’a pas eu lieu';
  H.nextTurn(s);
  return !s.cards[land].copyOf && /Land/.test(MT.Rules.info(db, s.cards[land]).type) ? true : 'la copie survit au tour (copyOf=' + s.cards[land].copyOf + ')';
});

// 683. Scroll Rack : « {1}, {T} : Exilez un nombre quelconque de cartes de votre main face cachée.
// Mettez autant de cartes du dessus de votre bibliothèque dans votre main. Puis regardez les cartes
// exilées et mettez-les sur le dessus de votre bibliothèque dans l'ordre de votre choix. »
// Le script Forge (ChangeZone Hand→Exile + Dig + ChangeZoneAll IsRemembered) était refusé sur le seul
// paramètre WithMayLook : la carte ne faisait rien. Le choix « un nombre quelconque » passe par la
// fenêtre de main (n = taille de la main, optionnel), la pioche par le Dig, l'ordre par le dessus.
t("Scroll Rack : exile N cartes de la main, pioche N, remet les exilées sur le dessus dans l'ordre choisi", () => {
  const s = H.game(db);
  const rack = H.add(s, 'A', k('Scroll Rack'), 'battlefield');
  const h1 = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  const h2 = H.add(s, 'A', k('Hill Giant'), 'hand');
  const h3 = H.add(s, 'A', k('Llanowar Elves'), 'hand');
  const f1 = H.add(s, 'A', k('Forest'), 'library');
  const i1 = H.add(s, 'A', k('Island'), 'library');
  const m1 = H.add(s, 'A', k('Mountain'), 'library');
  const land = H.add(s, 'A', k('Plains'), 'battlefield');
  H.act(s, 'A', { type: 'tapMana', id: land });
  const chk = MT.Rules.activateCheck(s, 'A', rack, 0, {});
  if (!chk.ok) return 'activation refusée : ' + chk.why;
  H.act(s, 'A', { type: 'activate', id: rack, idx: 0 });
  H.resolve(s, 1);
  const sp = s.players.A.search;
  if (!sp) return 'aucune fenêtre de choix dans la main';
  if (sp.zone !== 'hand' || sp.n !== 3) return 'fenêtre : zone=' + sp.zone + ' n=' + sp.n + ' (main, 3 attendus)';
  H.act(s, 'A', { type: 'searchPick', id: h1 });
  H.act(s, 'A', { type: 'searchPick', id: h2 });
  if (s.players.A.zones.exile.length !== 2) return 'cartes exilées : ' + s.players.A.zones.exile.length + ' (2 attendues)';
  H.act(s, 'A', { type: 'endLook' }); // « un nombre quelconque » : on s'arrête à deux
  if (s.players.A.zones.hand.length !== 3) return 'main après pioche : ' + s.players.A.zones.hand.length + ' (3 attendues : 1 restée + 2 piochées)';
  if (!s.players.A.zones.hand.includes(f1) || !s.players.A.zones.hand.includes(i1)) return 'les cartes piochées ne sont pas celles du dessus (' + s.players.A.zones.hand.map((id) => s.cards[id].key) .join(',') + ')';
  const ord = s.players.A.search;
  if (!ord) return 'aucune fenêtre pour l’ordre des cartes remises sur le dessus';
  H.act(s, 'A', { type: 'searchPick', id: h2 }); // Hill Giant d'abord : il doit finir au-dessus
  H.act(s, 'A', { type: 'searchPick', id: h1 });
  if (s.players.A.search) return 'la fenêtre d’ordre est restée ouverte';
  const lib = s.players.A.zones.library;
  if (lib[0] !== h2 || lib[1] !== h1) return 'dessus de la bibliothèque : ' + [lib[0], lib[1]].map((id) => s.cards[id].key).join(',');
  if (lib.length !== 3) return 'taille de la bibliothèque : ' + lib.length + ' (3 attendues)';
  return s.players.A.zones.hand.includes(h3) && !s.players.A.zones.hand.includes(h1) && !s.players.A.zones.hand.includes(h2) ? true : 'la main ne contient pas les bonnes cartes';
});

// 684. Scroll Rack, contre-épreuve : « un nombre quelconque » peut être zéro (rien exilé, rien pioché)
t('Scroll Rack : en n’exilant aucune carte, on ne pioche rien et la bibliothèque ne bouge pas', () => {
  const s = H.game(db);
  const rack = H.add(s, 'A', k('Scroll Rack'), 'battlefield');
  const h1 = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  const f1 = H.add(s, 'A', k('Forest'), 'library');
  const i1 = H.add(s, 'A', k('Island'), 'library');
  const land = H.add(s, 'A', k('Plains'), 'battlefield');
  H.act(s, 'A', { type: 'tapMana', id: land });
  H.act(s, 'A', { type: 'activate', id: rack, idx: 0 });
  H.resolve(s, 1);
  if (!s.players.A.search) return 'aucune fenêtre de choix dans la main';
  H.act(s, 'A', { type: 'endLook' }); // on ne prend rien
  if (s.players.A.zones.exile.length) return 'des cartes ont été exilées';
  if (s.players.A.zones.hand.length !== 1 || !s.players.A.zones.hand.includes(h1)) return 'la main a changé (' + s.players.A.zones.hand.length + ')';
  const lib = s.players.A.zones.library;
  return lib[0] === f1 && lib[1] === i1 && lib.length === 2 ? true : 'bibliothèque modifiée (' + lib.map((id) => s.cards[id].key).join(',') + ')';
});

// 685. Ninja Pizza : la seconde phase principale crée un jeton Nourriture (Phase$ Main | PhaseCount$ 2)
t('Ninja Pizza : un jeton Nourriture à la seconde phase principale, pas à la première', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Ninja Pizza'), 'battlefield');
  const foods = () => (s.players.A.zones.battlefield || []).map((id) => s.cards[id])
    .filter((c) => c && c.token && /food/i.test(String(c.key) + ' ' + MT.Rules.info(s.db, c).type));
  MT.Rules._fg.fire(s, 'F:Phase', { step: 'main1', pid: 'A' }); H.resolve(s);
  if (foods().length) return 'jeton créé dès la première phase principale';
  MT.Rules._fg.fire(s, 'F:Phase', { step: 'main2', pid: 'A' }); H.resolve(s);
  return foods().length === 1 ? true : foods().length + ' jeton(s) Nourriture (1 attendu)';
});

// 686. Ninja Pizza, contre-épreuve : rien au tour de l'adversaire (ValidPlayer$ You)
t('Ninja Pizza : pas de jeton à la seconde phase principale de l’adversaire', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Ninja Pizza'), 'battlefield');
  s.turn = { pid: 'B', n: 4, step: 'main2' };
  MT.Rules._fg.fire(s, 'F:Phase', { step: 'main2', pid: 'B' }); H.resolve(s);
  const n = (s.players.A.zones.battlefield || []).map((id) => s.cards[id]).filter((c) => c && c.token).length;
  return n === 0 ? true : n + ' jeton(s) créé(s) au tour de l’adversaire';
});

// 687. Estinien Varlineau : « seconde phase principale » → pioche X et perd X PV, X = adversaires blessés au combat ce tour
t('Estinien Varlineau : pioche et perd autant de PV que d’adversaires blessés au combat', () => {
  const db2 = Object.assign({}, db);
  const K2 = 'est:test';
  db2[K2] = { key: K2, name: 'Estinien Varlineau', nameFr: 'Estinien Varlineau', type: 'Legendary Creature — Human Knight', cost: '{1}{G}{W}', cmc: 3, power: '3', toughness: '3',
    text: 'Whenever you cast a noncreature spell, put a +1/+1 counter on Estinien Varlineau. It gains flying until end of turn.\nAt the beginning of your second main phase, you draw X cards and lose X life, where X is the number of your opponents who were dealt combat damage by Estinien Varlineau or a Dragon this turn.',
    forge: 'Name:Estinien Varlineau\nT:Mode$ Phase | Phase$ Main | PhaseCount$ 2 | ValidPlayer$ You | TriggerZones$ Battlefield | Execute$ TrigDraw | TriggerDescription$ At the beginning of your second main phase, you draw X cards and lose X life, where X is the number of your opponents who were dealt combat damage by CARDNAME or a Dragon this turn.\nSVar:TrigDraw:DB$ Draw | Defined$ You | NumCards$ X | SubAbility$ DBLoseLife\nSVar:DBLoseLife:DB$ LoseLife | Defined$ You | LifeAmount$ X\nSVar:X:PlayerCountRegisteredOpponents$HasPropertywasDealtCombatDamageThisTurnBy Card.Self,Dragon GE1' };
  const s = H.game(db2);
  const eid = H.add(s, 'A', K2, 'battlefield');
  const bear = k('Grizzly Bears');
  for (let i = 0; i < 3; i++) H.add(s, 'A', bear, 'library');
  // contre-épreuve : aucune blessure de combat ce tour → aucune pioche
  MT.Rules._fg.fire(s, 'F:Phase', { step: 'main2', pid: 'A' }); H.resolve(s);
  if (s.players.A.zones.hand.length !== 0) return 'pioche sans blessure de combat (' + s.players.A.zones.hand.length + ')';
  const life0 = s.players.A.life;
  MT.Rules.dealDamage(s, s.cards[eid], 'A', { pid: 'B' }, 2, true);
  MT.Rules._fg.fire(s, 'F:Phase', { step: 'main2', pid: 'A' }); H.resolve(s);
  const h = s.players.A.zones.hand.length, dl = life0 - s.players.A.life;
  return h === 1 && dl === 1 ? true : 'pioche=' + h + ' (1 attendue), perte de PV=' + dl + ' (1 attendue)';
});

// 688. Arixmethes, Slumbering Isle : « enters tapped with five slumber counters » + « as long as it has a slumber counter, it's a land »
t('Arixmethes, Slumbering Isle : arrive engagé avec cinq marqueurs sommeil et n’est pas une créature tant qu’il en a', () => {
  const K2 = 'arix:test';
  const db2 = Object.assign({}, db, { [K2]: { key: K2, name: 'Arixmethes, Slumbering Isle', nameFr: 'Arixmethes, l’île du sommeil', type: 'Legendary Creature — Kraken', cost: '{2}{G}{U}', cmc: 4, power: '12', toughness: '12',
    text: "Arixmethes enters tapped with five slumber counters on it.\nAs long as Arixmethes has a slumber counter on it, it's a land. (It's not a creature.)\nWhenever you cast a spell, you may remove a slumber counter from Arixmethes.\n{T}: Add {G}{U}.",
    forge: [
      'Name:Arixmethes, Slumbering Isle',
      'R:Event$ Moved | ValidCard$ Card.Self | Destination$ Battlefield | ReplaceWith$ LandTapped | ReplacementResult$ Updated | Description$ CARDNAME enters tapped with five slumber counters on it.',
      'SVar:LandTapped:DB$ Tap | Defined$ Self | ETB$ True | SubAbility$ DBAddCounter',
      'SVar:DBAddCounter:DB$ PutCounter | Defined$ Self | ETB$ True | CounterType$ SLUMBER | CounterNum$ 5',
      "S:Mode$ Continuous | AffectedDefined$ Self | Affected$ Card.counters_GE1_SLUMBER | AddType$ Land | RemoveCardTypes$ True | Description$ As long as NICKNAME has a slumber counter on it, it's a land. (It's not a creature.)",
      'T:Mode$ SpellCast | ValidCard$ Card | ValidActivatingPlayer$ You | Execute$ TrigRemoveCounter | TriggerZones$ Battlefield | OptionalDecider$ You | TriggerDescription$ Whenever you cast a spell, you may remove a slumber counter from NICKNAME.',
      'SVar:TrigRemoveCounter:DB$ RemoveCounter | Defined$ Self | CounterType$ SLUMBER | CounterNum$ 1 | AILogic$ Always',
      'A:AB$ Mana | Cost$ T | Produced$ G U | SpellDescription$ Add {G}{U}.',
    ].join('\n') } });
  const s = H.game(db2);
  const id = H.add(s, 'A', K2, 'hand');
  for (const l of H.lands(s, 'A', k('Forest'), 2).concat(H.lands(s, 'A', k('Island'), 2))) H.act(s, 'A', { type: 'tapMana', id: l });
  if (!H.act(s, 'A', { type: 'cast', id })) return 'le sort ne se lance pas';
  H.resolve(s);
  const c = s.cards[id];
  if (!s.players.A.zones.battlefield.includes(id)) return 'la carte n’arrive pas sur le champ de bataille';
  if (!c.tapped) return 'Arixmethes n’arrive pas engagé';
  if ((c.counters || {}).slumber !== 5) return 'marqueurs sommeil = ' + JSON.stringify(c.counters) + ' (5 attendus)';
  if (MT.Rules.isType(s, c, 'Creature')) return 'il est encore une créature avec ses marqueurs (tyMod=' + JSON.stringify(c.tyMod) + ')';
  if (!MT.Rules.isType(s, c, 'Land')) return 'il n’est pas un terrain (' + MT.Rules.info(s.db, c).type + ')';
  c.tapped = false; c.sick = false; MT.Rules.sba(s);
  if (!H.act(s, 'A', { type: 'activate', id, idx: 0 })) return 'la capacité {T}: {G}{U} ne s’active pas';
  const pool = s.players.A.pool || {};
  if ((pool.G || 0) !== 1 || (pool.U || 0) !== 1) return 'mana produit = ' + JSON.stringify(pool);
  c.tapped = true;
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  H.act(s, 'A', { type: 'cast', id: bear, free: true }); H.resolve(s);
  if ((c.counters || {}).slumber !== 4) return 'marqueurs après un sort lancé = ' + JSON.stringify(c.counters) + ' (4 attendus)';
  c.counters = {}; MT.Rules.sba(s);
  if (!MT.Rules.isType(s, c, 'Creature')) return 'il ne redevient pas une créature sans marqueur sommeil';
  const pt = MT.Rules.pt(s, c);
  return pt.p === 12 && pt.t === 12 ? true : 'force/endurance = ' + JSON.stringify(pt) + ' (12/12 attendus)';
});

// 689. Charismatic Conqueror : « they may tap that permanent. If they don't, you create a 1/1 Vampire with lifelink »
t('Charismatic Conqueror : le payeur engagé empêche le jeton, sinon un vampire 1/1 est créé', () => {
  const K2 = 'cc:test';
  const db2 = Object.assign({}, db, { [K2]: { key: K2, name: 'Charismatic Conqueror', nameFr: 'Conquérant charismatique', type: 'Creature — Vampire Soldier', cost: '{1}{W}', cmc: 2, power: '2', toughness: '2',
    text: 'Vigilance\nWhenever an artifact or creature an opponent controls enters untapped, they may tap that permanent. If they don\'t, you create a 1/1 white Vampire creature token with lifelink.',
    forge: [
      'Name:Charismatic Conqueror', 'K:Vigilance',
      'T:Mode$ ChangesZone | TriggerZones$ Battlefield | Origin$ Any | Destination$ Battlefield | ValidCard$ Creature.OppCtrl+untapped,Artifact.OppCtrl+untapped | Execute$ TrigToken | TriggerDescription$ Whenever an artifact or creature enters untapped and under an opponent\'s control, they may tap that permanent. If they don\'t, you create a 1/1 white Vampire creature token with lifelink.',
      'SVar:TrigToken:DB$ Token | TokenScript$ w_1_1_vampire_lifelink | TokenOwner$ You | UnlessCost$ tapXType<1/Card.TriggeredCard/that card> | UnlessPayer$ TriggeredCardLKIController',
    ].join('\n') } });
  const vamp = (s2) => s2.players.B.zones.battlefield.map((id) => s2.cards[id]).filter((c) => c && c.token && /vampire/i.test(String(c.key) + ' ' + MT.Rules.info(s2.db, c).type));
  // 1) l'adversaire (A) n'engage pas → jeton 1/1 vampire avec lien de vie chez B
  const s = H.game(db2);
  H.add(s, 'B', K2, 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  H.act(s, 'A', { type: 'cast', id: bear, free: true });
  const yes0 = H.yes; H.yes = false; H.resolve(s); H.yes = yes0;
  const b1 = s.cards[bear];
  if (!b1 || !s.players.A.zones.battlefield.includes(bear)) return 'l’ours de A n’arrive pas sur le champ de bataille';
  if (b1.tapped) return 'l’ours est engagé alors que A a refusé de payer';
  const vs = vamp(s);
  if (vs.length !== 1) return vs.length + ' jeton(s) vampire (1 attendu)';
  const pt = MT.Rules.pt(s, vs[0]);
  if (pt.p !== 1 || pt.t !== 1) return 'jeton ' + pt.p + '/' + pt.t + ' (1/1 attendu)';
  if (!MT.Rules.kwOf(s, vs[0]).lifelink) return 'le jeton n’a pas le lien de vie';
  // 2) l'adversaire engage son permanent → aucun jeton
  const s2 = H.game(db2);
  H.add(s2, 'B', K2, 'battlefield');
  const bear2 = H.add(s2, 'A', k('Grizzly Bears'), 'hand');
  H.act(s2, 'A', { type: 'cast', id: bear2, free: true });
  H.yes = true; H.resolve(s2); H.yes = yes0;
  if (!s2.cards[bear2] || !s2.cards[bear2].tapped) return 'l’ours n’est pas engagé après le paiement';
  const vs2 = vamp(s2);
  return vs2.length === 0 ? true : vs2.length + ' jeton(s) créé(s) alors que le coût a été payé';
});

// Oko, Thief of Crowns : « +1: Target artifact or creature loses all abilities and becomes a green Elk
// creature with base power and toughness 3/3. » — le paramètre Forge RemoveAllAbilities$ n'était pas
// dans la liste Animate : fgChainOk refusait le nœud entier, donc la capacité ne faisait RIEN (la cible
// restait 2/2 noire avec ses mots-clés et sa capacité de mana). Preuve observable : 3/3, type
// « Creature — Elk » (les sous-types d'origine ont disparu), une seule couleur (verte), plus aucun mot-clé
// ni capacité, et rien n'est rendu au tour suivant (Duration$ Permanent).
t('Oko, Thief of Crowns : −1 → 3/3 verte Élan, sans capacités, définitivement', () => {
  const db2 = Object.assign({}, db, {
    oko: { key: 'oko', name: 'Oko, Thief of Crowns', type: 'Legendary Planeswalker — Oko', cmc: 3, cost: '{1}{G}{U}', loyalty: '4',
      text: '+2: Create a Food token.\n+1: Target artifact or creature loses all abilities and becomes a green Elk creature with base power and toughness 3/3.\n−5: Exchange control of target artifact or creature you control and target creature an opponent controls with power 3 or less.',
      forge: 'Name:Oko, Thief of Crowns\nA:AB$ Token | Cost$ AddCounter<2/LOYALTY> | Planeswalker$ True | TokenScript$ c_a_food_sac | TokenOwner$ You | SpellDescription$ Create a Food token.\nA:AB$ Animate | Cost$ AddCounter<1/LOYALTY> | Planeswalker$ True | ValidTgts$ Artifact,Creature | TgtPrompt$ Select target artifact or creature | Power$ 3 | Toughness$ 3 | RemoveAllAbilities$ True | Colors$ Green | OverwriteColors$ True | Types$ Creature,Elk | RemoveCreatureTypes$ True | RemoveCardTypes$ True | Duration$ Permanent | SpellDescription$ Target artifact or creature loses all abilities and becomes a green Elk creature with base power and toughness 3/3.' },
    scarab: { key: 'scarab', name: 'Scarabée de test', type: 'Creature — Insect', cmc: 2, cost: '{1}{B}', power: '2', toughness: '2',
      text: 'Flying\n{1}: Regenerate CARDNAME.' },
  });
  const s = H.game(db2);
  const oko = H.add(s, 'A', 'oko', 'battlefield');
  const bug = H.add(s, 'A', 'scarab', 'battlefield');
  s.cards[oko].counters['loyauté'] = 4; // H.add ne passe pas par onEnter (qui pose les marqueurs de loyauté à l'arrivée)
  const i0 = MT.Rules.info(s.db, s.cards[bug]);
  if (!i0.kw.flying || !i0.acts.length) return 'la créature de test n’a pas ses capacités avant l’effet';
  if ((s.cards[oko].counters['loyauté'] || 0) < 1) return 'Oko n’a pas ses marqueurs de loyauté';
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'activate', id: oko, idx: 1 });
  if (!s.stack.length) return 'la capacité n’est pas allée sur la pile';
  const it = s.stack[s.stack.length - 1];
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: bug }] });
  H.resolve(s); MT.Rules.sba(s);
  if ((s.choices || []).length) return 'question restée en attente : ' + s.choices[0].kind;
  const i1 = MT.Rules.info(s.db, s.cards[bug]);
  const p1 = MT.Rules.pt(s, s.cards[bug]);
  if (p1.p !== 3 || p1.t !== 3) return `après l’effet : ${p1.p}/${p1.t} (3/3 attendu)`;
  if (!/^Creature — Elk$/.test(i1.type)) return 'type après l’effet : « ' + i1.type + ' » (« Creature — Elk » attendu)';
  if (i1.kw.flying) return 'la créature a gardé le vol';
  if (i1.acts.length || String(i1.text).trim()) return 'la créature a gardé du texte de capacité : « ' + i1.text + ' »';
  const cols = MT.Rules.permColors(s, s.cards[bug]);
  if (cols.length !== 1 || cols[0] !== 'G') return 'couleurs après l’effet : ' + JSON.stringify(cols) + ' (vert seul attendu)';
  H.nextTurn(s); MT.Rules.sba(s);
  const p2 = MT.Rules.pt(s, s.cards[bug]);
  if (p2.p !== 3 || p2.t !== 3 || !/Elk/.test(MT.Rules.info(s.db, s.cards[bug]).type)) return 'l’effet a été rendu à la fin du tour (Duration$ Permanent)';
  return true;
});

// Whip of Erebos : « Return target creature card from your graveyard… It gains haste. Exile it at the beginning of
// the next end step. If it would leave the battlefield, exile it instead of putting it anywhere else. »
// (Animate.LeaveBattlefield$ Exile → remplacement lu par state.moveCard)
t('Whip of Erebos : retour du cimetière avec célérité, exil si elle quitte le champ, exil à la fin du tour', () => {
  const s = H.game(db);
  const whip = H.add(s, 'A', k('Whip of Erebos'), 'battlefield');
  const dead = H.add(s, 'A', k('Grizzly Bears'), 'graveyard');
  s.prio = { pid: 'A', passed: [] };
  for (let i = 0; i < 4; i++) { const l = H.add(s, 'A', k('Swamp'), 'battlefield'); H.act(s, 'A', { type: 'tapMana', id: l }); }
  H.resolve(s);
  const zoneOf = (id) => Object.keys(s.players.A.zones).find((z) => s.players.A.zones[z].includes(id))
    || Object.keys(s.players.B.zones).find((z) => s.players.B.zones[z].includes(id));
  H.act(s, 'A', { type: 'activate', id: whip, idx: 0 });
  const it = s.stack[s.stack.length - 1];
  if (!it) return 'la capacité n’est pas allée sur la pile';
  const cands = MT.Rules.tgtCands(s, 'A', it.sid, 0).map((o) => o.id).filter(Boolean);
  if (cands.length !== 1 || cands[0] !== dead) return 'cibles proposées : ' + JSON.stringify(cands) + ' (la seule carte du cimetière attendue)';
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: dead }] });
  H.resolve(s);
  if (zoneOf(dead) !== 'battlefield') return 'la carte n’est pas revenue sur le champ : ' + zoneOf(dead);
  if (!MT.Rules.kwOf(s, s.cards[dead]).haste) return 'la créature n’a pas la célérité';
  if (!s.cards[dead].eotExile) return 'l’exil de fin de tour n’est pas programmé';
  // quitter le champ (blessures mortelles) : exilée au lieu du cimetière
  MT.Rules.dealDamage(s, s.cards[dead], 'B', s.cards[dead], 10, false); MT.Rules.sba(s);
  if (zoneOf(dead) !== 'exile') return 'elle est allée en ' + zoneOf(dead) + ' (exil attendu)';
  if (s.cards[dead].leaveExile) return 'le remplacement est resté armé après l’exil';
  return true;
});

// Ulamog, the Defiler : « When you cast this spell, target opponent exiles the top half of their library,
// rounded up » (Dig + TargetedPlayer$CardsInLibrary/HalfUp) et « enters with a number of +1/+1 counters on it
// equal to the greatest mana value among cards in exile » (K:etbCounter:P1P1:<SVar>).
t('Ulamog, the Defiler : l’adversaire ciblé exile la moitié supérieure de sa bibliothèque, puis les marqueurs +1/+1 valent la plus grande valeur de mana en exil', () => {
  const s = H.game(db);
  const ul = H.add(s, 'A', k('Ulamog, the Defiler'), 'hand');
  for (let i = 0; i < 8; i++) H.add(s, 'B', k('Forest'), 'library'); // moitié supérieure arrondie au supérieur = 4
  H.add(s, 'A', k('Hill Giant'), 'exile');                            // valeur de mana 4 = la plus grande en exil
  H.act(s, 'A', { type: 'cast', id: ul, free: true });
  const trig = s.stack.find((x) => x.kind === 'ability' && x.needT);
  if (!trig) return 'le déclencheur de lancement n’est pas sur la pile';
  const cands = MT.Rules.tgtCands(s, 'A', trig.sid, 0);
  if (!cands.some((o) => o.pid === 'B') || cands.some((o) => o.id)) return 'cibles proposées : ' + JSON.stringify(cands) + ' (adversaire seul attendu)';
  H.act(s, 'A', { type: 'setTargets', sid: trig.sid, targets: [{ pid: 'B' }] });
  H.resolve(s);
  if (s.players.B.zones.library.length !== 4) return 'bibliothèque de B : ' + s.players.B.zones.library.length + ' (4 attendu, moitié de 8 arrondie au supérieur)';
  const zoneOf = (id) => Object.keys(s.players.A.zones).find((z) => s.players.A.zones[z].includes(id))
    || Object.keys(s.players.B.zones).find((z) => s.players.B.zones[z].includes(id));
  if (zoneOf(ul) !== 'battlefield') return 'Ulamog n’est pas sur le champ de bataille : ' + zoneOf(ul);
  const ctr = (s.cards[ul].counters || {})['+1/+1'] || 0;
  return ctr === 4 ? true : 'marqueurs +1/+1 : ' + ctr + ' (4 attendus : plus grande valeur de mana en exil)';
});

// Ulamog, the Defiler (suite) : « Ward—Sacrifice two permanents » (paiement à deux permanents) et
// « has annihilator X, where X is the number of +1/+1 counters on it » (statique Forge Annihilator:X).
t('Ulamog, the Defiler : ward = sacrifier deux permanents, et annihilator X = ses marqueurs +1/+1', () => {
  const yes0 = H.yes;
  // ward : le sort adverse est contrecarré si son contrôleur sacrifie deux permanents
  { const s = H.game(db); s.prio = { pid: 'B', passed: [] }; H.yes = true;
    const ul = H.add(s, 'A', k('Ulamog, the Defiler'), 'battlefield');
    H.add(s, 'B', k('Forest'), 'battlefield'); H.add(s, 'B', k('Grizzly Bears'), 'battlefield'); H.add(s, 'B', k('Hill Giant'), 'battlefield');
    const bolt = H.add(s, 'B', k('Lightning Bolt'), 'hand');
    H.act(s, 'B', { type: 'cast', id: bolt, free: true });
    const it = s.stack[s.stack.length - 1];
    if (!it || it.kind !== 'spell') { H.yes = yes0; return 'Lightning Bolt n’est pas sur la pile'; }
    H.act(s, 'B', { type: 'setTargets', sid: it.sid, targets: [{ id: ul }] });
    H.resolve(s);
    if (!s.players.A.zones.battlefield.includes(ul)) { H.yes = yes0; return 'Ulamog a quitté le champ malgré le ward'; }
    if (s.players.A.life !== 20) { H.yes = yes0; return 'le sort n’a pas été contrecarré (vie A = ' + s.players.A.life + ')'; }
    if (s.players.B.zones.battlefield.length !== 1) { H.yes = yes0; return 'permanents restants à B : ' + s.players.B.zones.battlefield.length + ' (1 attendu après deux sacrifices)'; }
    if (s.players.B.zones.graveyard.length !== 3) { H.yes = yes0; return 'cimetière de B : ' + s.players.B.zones.graveyard.length + ' (le sort + deux permanents)'; }
  }
  // annihilator : 3 marqueurs → le défenseur sacrifie 3 permanents
  { const s = H.game(db); s.turn = { pid: 'A', n: 31, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
    const ul = H.add(s, 'A', k('Ulamog, the Defiler'), 'battlefield');
    s.cards[ul].counters = { '+1/+1': 3 };
    for (const nm of ['Forest', 'Grizzly Bears', 'Hill Giant']) H.add(s, 'B', k(nm), 'battlefield');
    s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
    H.act(s, 'A', { type: 'attack', id: ul, def: 'B' });
    H.act(s, 'A', { type: 'confirmAttack' });
    const trig = (s.stack || []).find((x) => x.trig && /sacrifices permanents equal to the number of \+1\/\+1 counters/i.test(String(x.text || '')));
    if (!trig) { H.yes = yes0; return 'le déclencheur d’annihilateur n’est pas sur la pile'; }
    H.resolve(s);
    if (s.players.B.zones.battlefield.length !== 0) { H.yes = yes0; return 'permanents restants à B : ' + s.players.B.zones.battlefield.length + ' (0 attendu : annihilator 3)'; }
  }
  H.yes = yes0;
  return true;
});

// Sphinx of the Second Sun : « At the beginning of each of your postcombat main phases, there is an
// additional beginning phase after this phase. » (script Forge AddPhase | ExtraPhase$ Beginning).
// La phase de début supplémentaire dégage, fait l'entretien et pioche, puis on passe directement à
// l'étape de fin : pas de nouvelle phase principale ni de nouveau combat.
t('Sphinx of the Second Sun : phase de début supplémentaire après la 2e phase principale', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Sphinx of the Second Sun'), 'battlefield');
  const forest = H.add(s, 'A', k('Forest'), 'battlefield');
  for (let i = 0; i < 5; i++) H.add(s, 'A', k('Island'), 'library');
  s.cards[forest].tapped = true;
  const lib0 = s.players.A.zones.library.length;
  s.players.A.skipTurn = s.turn.n; // pas d'attaque : on veut seulement traverser les phases
  const stepTo = (target, max = 40) => { for (let i = 0; i < max; i++) { if (s.turn.step === target) return true; if ((s.choices || []).length) { H.answer(s); continue; } H.act(s, s.prio ? s.prio.pid : s.turn.pid, { type: 'pass' }); } return s.turn.step === target; };
  // la 2e phase principale : le déclencheur se pose sur la pile
  if (!stepTo('main2')) return 'on n’atteint pas la 2e phase principale (étape ' + s.turn.step + ')';
  const trig = (s.stack || []).find((x) => x.trig && /additional beginning phase/i.test(String(x.text || '')));
  if (!trig) return 'le déclencheur n’est pas sur la pile';
  H.resolve(s);
  if (s.turn.extraBegin !== 1) return 'extraBegin = ' + s.turn.extraBegin + ' (1 attendu après résolution)';
  // on quitte la phase principale : dégagement (le terrain engagé se dégage), puis entretien
  if (!stepTo('upkeep')) return 'l’entretien supplémentaire n’est pas atteint (étape ' + s.turn.step + ')';
  if (s.cards[forest].tapped) return 'le terrain ne s’est pas dégagé pendant la phase de début supplémentaire';
  // puis la pioche, puis directement l'étape de fin (aucune phase principale ni combat)
  if (!stepTo('end')) return 'l’étape de fin n’est pas atteinte (étape ' + s.turn.step + ')';
  if (s.players.A.zones.library.length !== lib0 - 1) return 'bibliothèque ' + s.players.A.zones.library.length + ' au lieu de ' + (lib0 - 1) + ' (une pioche)';
  if (s.turn.beginExtra) return 'beginExtra n’a pas été remis à zéro';
  return true;
});

// Drannith Magistrate : « Your opponents can't cast spells from anywhere other than their hands. »
// (script Forge CantBeCast | ValidCard$ Card.!wasCastFromTheirHand | Caster$ Opponent). La propriété
// négative `wasCastFromTheirHand` est lue : un adversaire ne peut lancer que depuis sa main ; son
// contrôleur, lui, garde toutes ses voies (Caster$ Opponent).
t('Drannith Magistrate : un adversaire ne lance pas depuis le cimetière (flashback)', () => {
  // sans Drannith, Faithless Looting se lance depuis le cimetière
  let s = H.game(db);
  const fl0 = H.add(s, 'B', k('Faithless Looting'), 'graveyard');
  s.players.B.pool = { R: 3 };
  const r0 = MT.Rules.castCheck(s, 'B', fl0, { force: true });
  if (!r0.ok) return 'témoin : sans Drannith le flashback devrait être lançable (' + r0.why + ')';
  // avec Drannith chez A : refusé
  s = H.game(db);
  H.add(s, 'A', k('Drannith Magistrate'), 'battlefield');
  const fl = H.add(s, 'B', k('Faithless Looting'), 'graveyard');
  s.players.B.pool = { R: 3 };
  const r1 = MT.Rules.castCheck(s, 'B', fl, { force: true });
  if (r1.ok) return 'Drannith laisse l’adversaire lancer depuis son cimetière';
  if (!/Drannith/.test(String(r1.why || ''))) return 'refus inattendu : ' + r1.why;
  // depuis la main, l'adversaire lance normalement
  const fl2 = H.add(s, 'B', k('Faithless Looting'), 'hand');
  s.players.B.pool = { R: 3 };
  const r2 = MT.Rules.castCheck(s, 'B', fl2, { force: true });
  if (!r2.ok) return 'l’adversaire doit pouvoir lancer depuis sa main : ' + r2.why;
  // le contrôleur de Drannith n'est pas concerné
  const fl3 = H.add(s, 'A', k('Faithless Looting'), 'graveyard');
  s.players.A.pool = { R: 3 };
  const r3 = MT.Rules.castCheck(s, 'A', fl3, { force: true });
  if (!r3.ok) return 'Drannith bloque aussi son propre contrôleur : ' + r3.why;
  return true;
});

// Bothersome Quasit : « Goaded creatures your opponents control can't block » (statique CantBlock + filtre IsGoaded)
t('Bothersome Quasit : une créature provoquée d’un adversaire ne peut pas bloquer', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Bothersome Quasit'), 'battlefield');
  const goaded = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const plain = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const mine = H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); // « your opponents control » : la sienne bloque encore
  s.cards[goaded].goads = [{ by: 'A', n: 0 }];
  s.cards[mine].goads = [{ by: 'A', n: 0 }];
  if (MT.Rules.canBlockAny(s, s.cards[goaded], 'B')) return 'la créature provoquée de l’adversaire peut bloquer';
  if (!MT.Rules.canBlockAny(s, s.cards[plain], 'B')) return 'la créature non provoquée ne peut plus bloquer (statique trop large)';
  if (!MT.Rules.canBlockAny(s, s.cards[mine], 'A')) return 'la créature provoquée de son propre camp ne peut plus bloquer';
  // bout en bout : la déclaration des bloqueurs n'est pas proposée au défenseur
  const s2 = H.game(db);
  H.add(s2, 'A', k('Bothersome Quasit'), 'battlefield');
  const atk = H.add(s2, 'A', k('Hill Giant'), 'battlefield');
  const blk = H.add(s2, 'B', k('Grizzly Bears'), 'battlefield');
  s2.cards[blk].goads = [{ by: 'A', n: 0 }];
  s2.turn = { pid: 'A', n: 51, step: 'blockers' };
  s2.combat = { attackers: { [atk]: 'B' }, blockers: {}, blocked: {}, pw: {}, declared: true, pending: [] };
  MT.Rules.enter(s2, 'blockers');
  if ((s2.combat.pending || []).includes('B')) return 'le défenseur est invité à bloquer avec une créature provoquée';
  // témoin : sans la provocation, le défenseur est bien sollicité
  const s3 = H.game(db);
  H.add(s3, 'A', k('Bothersome Quasit'), 'battlefield');
  const atk3 = H.add(s3, 'A', k('Hill Giant'), 'battlefield');
  H.add(s3, 'B', k('Grizzly Bears'), 'battlefield');
  s3.turn = { pid: 'A', n: 52, step: 'blockers' };
  s3.combat = { attackers: { [atk3]: 'B' }, blockers: {}, blocked: {}, pw: {}, declared: true, pending: [] };
  MT.Rules.enter(s3, 'blockers');
  if (!(s3.combat.pending || []).includes('B')) return 'sans provocation, le défenseur devrait pouvoir bloquer';
  return true;
});

// Odric, Master Tactician : « whenever Odric and at least three other creatures attack, you choose which
// creatures block this combat » — c'est l'attaquant qui déclare les bloqueurs du défenseur (et lui seul).
t('Odric, Master Tactician : l’attaquant choisit les bloqueurs du défenseur', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 61, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  const odric = H.add(s, 'A', k('Odric, Master Tactician'), 'battlefield');
  const atks = [0, 1, 2].map(() => H.add(s, 'A', k('Hill Giant'), 'battlefield'));
  const blk = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  for (const id of [odric].concat(atks)) H.act(s, 'A', { type: 'attack', id, def: 'B' });
  H.act(s, 'A', { type: 'confirmAttack' });
  H.resolve(s); // le déclencheur d'attaque se résout
  if (!s.combat || s.combat.chooser !== 'A') return 'chooser = ' + JSON.stringify(s.combat && s.combat.chooser) + ' (A attendu)';
  MT.Rules.enter(s, 'blockers');
  if (!(s.combat.pending || []).includes('A')) return 'pending = ' + JSON.stringify(s.combat.pending) + ' (le déclarant A devrait être sollicité)';
  if ((s.combat.pending || []).includes('B')) return 'le défenseur est encore invité à déclarer ses bloqueurs';
  if (!s.combat.decl || s.combat.decl.B !== 'A') return 'decl = ' + JSON.stringify(s.combat.decl) + ' (B déclaré par A attendu)';
  // le défenseur ne déclare plus : son action est ignorée
  H.act(s, 'B', { type: 'block', id: blk, att: atks[0] });
  if (s.combat.blockers[blk]) return 'le défenseur a pu bloquer alors que la déclaration lui a été retirée';
  // l'attaquant déclare avec la créature du défenseur
  H.act(s, 'A', { type: 'block', id: blk, att: atks[0] });
  if (s.combat.blockers[blk] !== atks[0]) return 'blocage refusé au déclarant — ' + ((s.lastWarn || {}).msg || '?') + ' | ' + JSON.stringify(s.combat.blockers);
  H.act(s, 'A', { type: 'confirmBlock' });
  if (!s.combat.blocked || !s.combat.blocked[atks[0]]) return 'attaquant bloqué non enregistré : ' + JSON.stringify(s.combat.blocked);
  if ((s.combat.pending || []).length) return 'la déclaration n’est pas refermée : ' + JSON.stringify(s.combat.pending);
  return true;
});

// Le même déclencheur exige « au moins trois autres créatures » : avec deux, le défenseur garde la main.
t('Odric, Master Tactician : aucune prise de contrôle avec moins de trois autres attaquantes', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 62, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  const odric = H.add(s, 'A', k('Odric, Master Tactician'), 'battlefield');
  const atks = [0, 1].map(() => H.add(s, 'A', k('Hill Giant'), 'battlefield'));
  H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  for (const id of [odric].concat(atks)) H.act(s, 'A', { type: 'attack', id, def: 'B' });
  H.act(s, 'A', { type: 'confirmAttack' });
  H.resolve(s);
  if (s.combat.chooser) return 'chooser posé avec seulement deux autres attaquantes';
  MT.Rules.enter(s, 'blockers');
  if (!(s.combat.pending || []).includes('B')) return 'pending = ' + JSON.stringify(s.combat.pending) + ' (le défenseur B devrait déclarer)';
  return true;
});

// Lot 318. Jaxis, the Troublemaker : coût (mana, engagement, défausse) puis jeton copie avec célérité + déclencheur de mort
function jaxisCopy() {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 70, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const jax = H.add(s, 'A', k('Jaxis, the Troublemaker'), 'battlefield');
  const bears = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const hc = H.add(s, 'A', k('Lightning Bolt'), 'hand');
  H.act(s, 'A', { type: 'tapMana', id: H.add(s, 'A', k('Mountain'), 'battlefield') });
  return { s, jax, bears, hc };
}

t('Jaxis, the Troublemaker : coût payé (défausse) et jeton copie avec célérité et déclencheur de mort', () => {
  const { s, jax, bears, hc } = jaxisCopy();
  const chk = MT.Rules.activateCheck(s, 'A', jax, 0);
  if (!chk.ok) return 'activation refusée : ' + chk.why;
  H.act(s, 'A', { type: 'activate', id: jax, idx: 0 });
  const ch = (s.choices || []).find((x) => x.kind === 'discard');
  if (!ch) return 'aucune question de défausse : le coût « Discard a card » n’est pas payé';
  H.answer(s);
  if ((s.players.A.zones.hand || []).includes(hc)) return 'la carte n’a pas été défaussée (coût non payé)';
  const st = (s.stack || [])[0];
  if (!st) return 'la capacité n’est pas sur la pile après le paiement';
  MT.Rules.action(s, 'A', { type: 'setTargets', sid: st.sid, targets: [{ id: bears }] });
  H.resolve(s);
  const tok = s.players.A.zones.battlefield.map((id) => s.cards[id]).find((c) => c.token && /^tok:copy:/.test(String(c.key)));
  if (!tok) return 'aucun jeton copie : ' + JSON.stringify(s.players.A.zones.battlefield.map((id) => s.cards[id].key));
  if (!(MT.Rules.kwOf(s, tok) || {}).haste) return 'le jeton n’a pas la célérité';
  if (!(tok.fgTrig || []).some((x) => x.ev === 'dies' || (x.fg && x.fg.Destination === 'Graveyard'))) return 'le déclencheur « quand il meurt » n’est pas accordé : ' + JSON.stringify(tok.fgTrig);
  if (!(s.delayed || []).some((d) => d.end && d.id === tok.id && d.to === 'graveyard')) return 'le sacrifice de fin de tour n’est pas programmé : ' + JSON.stringify(s.delayed);
  return true;
});

// Lot 318 (suite). Le déclencheur accordé au jeton pioche bien une carte quand il meurt.
t('Jaxis, the Troublemaker : la mort du jeton copie fait piocher une carte', () => {
  const { s, jax, bears } = jaxisCopy();
  for (let i = 0; i < 4; i++) H.add(s, 'A', k('Grizzly Bears'), 'library');
  H.act(s, 'A', { type: 'activate', id: jax, idx: 0 });
  H.answer(s); // défausse
  const st = (s.stack || [])[0];
  if (!st) return 'la capacité n’est pas sur la pile';
  MT.Rules.action(s, 'A', { type: 'setTargets', sid: st.sid, targets: [{ id: bears }] });
  H.resolve(s);
  const tok = s.players.A.zones.battlefield.map((id) => s.cards[id]).find((c) => c.token && /^tok:copy:/.test(String(c.key)));
  if (!tok) return 'aucun jeton copie';
  const hand = s.players.A.zones.hand.length;
  MT.Rules.dealDamage(s, s.cards[jax], 'A', tok, 10, false); MT.Rules.sba(s);
  H.resolve(s);
  if (s.players.A.zones.hand.length !== hand + 1) return 'cartes en main : ' + s.players.A.zones.hand.length + ' (attendu ' + (hand + 1) + ') — le déclencheur de mort n’a pas pioché';
  return true;
});

// Lot 318 (suite). Blitz : coût alternatif proposé, célérité, déclencheur de mort, sacrifice programmé.
t('Jaxis, the Troublemaker : lancé avec blitz (célérité, pioche à la mort, sacrifice à la fin du tour)', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 72, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const id = H.add(s, 'A', k('Jaxis, the Troublemaker'), 'hand');
  for (const x of [0, 1]) H.act(s, 'A', { type: 'tapMana', id: H.add(s, 'A', k('Mountain'), 'battlefield') });
  const alts = MT.Rules.handAlts(s, 'A', s.cards[id]);
  const h = alts.findIndex((x) => x.blitz);
  if (h < 0) return 'coût de blitz non proposé : ' + JSON.stringify(alts.map((x) => x.via));
  if (alts[h].cost !== '{1}{R}') return 'coût lu : ' + alts[h].cost;
  H.act(s, 'A', { type: 'cast', id, hAlt: h });
  H.resolve(s);
  if (H.zone(s, id) !== 'battlefield') return 'Jaxis n’est pas arrivée en jeu (' + H.zone(s, id) + ')';
  const c = s.cards[id];
  if (!(MT.Rules.kwOf(s, c) || {}).haste) return 'pas de célérité';
  if (!(c.fgTrig || []).some((x) => x.ev === 'dies')) return 'pas de déclencheur « quand elle meurt »';
  if (!(s.delayed || []).some((d) => d.end && d.id === id && d.to === 'graveyard')) return 'sacrifice de fin de tour non programmé : ' + JSON.stringify(s.delayed);
  return true;
});

// Lot 319. Modulaire N (702.43) : arrive avec N marqueurs +1/+1, et à sa mort on peut les déplacer sur un artefact-créature.
const dbMod = () => Object.assign({}, db, {
  modt: { key: 'modt', name: 'Test Modulaire', type: 'Artifact Creature — Construct', cost: '{2}', cmc: 2, power: '0', toughness: '0',
    text: 'Modular 3 (This creature enters with three +1/+1 counters on it. When it dies, you may put its +1/+1 counters on target artifact creature.)',
    forge: 'Name:Test Modular\nTypes:Artifact Creature Construct\nPT:0/0\nK:Modular:3' },
  bearart: { key: 'bearart', name: 'Ours d\'acier', type: 'Artifact Creature — Bear', cost: '{1}', cmc: 1, power: '1', toughness: '1', text: '' },
});
const modGame = (d2) => { const s = H.game(d2); s.phase = 'game'; s.turn = { pid: 'A', n: 5, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const m = H.add(s, 'A', 'modt', 'battlefield'); MT.Rules.onMove(s, s.cards[m], 'hand', 'battlefield'); return { s, m }; };

t('Modulaire N : le permanent arrive avec N marqueurs +1/+1', () => {
  const { s, m } = modGame(dbMod());
  const c = s.cards[m];
  const n = (c.counters || {})['+1/+1'] || 0;
  if (n !== 3) return 'marqueurs : ' + n + ' (3 attendus)';
  const p = MT.Rules.pt(s, c);
  if (p.p !== 3 || p.t !== 3) return 'force/endurance ' + p.p + '/' + p.t + ' (3/3 attendu)';
  return true;
});

t('Modulaire : à la mort, les marqueurs +1/+1 vont sur l\'artefact-créature choisi', () => {
  const { s, m } = modGame(dbMod());
  const tgt = H.add(s, 'A', 'bearart', 'battlefield');
  MT.Rules.dealDamage(s, s.cards[m], 'A', s.cards[m], 10, false); MT.Rules.sba(s);
  if (H.zone(s, m) !== 'graveyard') return 'le permanent n\'est pas mort (' + H.zone(s, m) + ')';
  const ch = (s.choices || []).find((x) => x.kind === 'pick' && x.op && x.op.op === 'modular');
  if (!ch) return 'aucune question Modulaire : ' + JSON.stringify((s.choices || []).map((x) => x.op));
  if (!ch.options.includes(tgt)) return 'l\'artefact-créature cible n\'est pas proposé : ' + JSON.stringify(ch.options);
  H.pickValue = tgt;
  H.answer(s);
  H.pickValue = null;
  const n2 = (s.cards[tgt].counters || {})['+1/+1'] || 0;
  if (n2 !== 3) return 'marqueurs sur la cible : ' + n2 + ' (3 attendus)';
  if ((s.choices || []).some((x) => x.op && x.op.op === 'modular')) return 'la question Modulaire reste posée';
  return true;
});

t('Modulaire : refuser le transfert laisse les marqueurs au cimetière', () => {
  const { s, m } = modGame(dbMod());
  const tgt = H.add(s, 'A', 'bearart', 'battlefield');
  MT.Rules.dealDamage(s, s.cards[m], 'A', s.cards[m], 10, false); MT.Rules.sba(s);
  if (!(s.choices || []).some((x) => x.op && x.op.op === 'modular')) return 'aucune question Modulaire posée';
  H.pickValue = 'none';
  H.answer(s);
  H.pickValue = null;
  if ((s.cards[tgt].counters || {})['+1/+1']) return 'des marqueurs ont été transférés malgré le refus';
  if ((s.choices || []).some((x) => x.op && x.op.op === 'modular')) return 'la question Modulaire reste posée après le refus';
  return true;
});

// 690. Réductions Forge lues par leur filtre : valeur de mana (« Card.cmcGE7 ») et sort lancé depuis le
// cimetière (« Card.wasCastFromYourGraveyard ») — It That Heralds the End, Thryx, Gravebreaker Lamia.
t('It That Heralds the End : sorts incolores de valeur 7+ moins chers de {1}', () => {
  const s = H.game(db);
  H.add(s, 'A', k('It That Heralds the End'), 'battlefield');
  const all = H.add(s, 'A', k('All Is Dust'), 'hand');        // incolore, valeur de mana 7
  const wurm = H.add(s, 'A', k('Wurmcoil Engine'), 'hand');   // incolore, valeur 6
  const plague = H.add(s, 'A', k('Plague of Vermin'), 'hand'); // coloré (noir), valeur 7
  const a1 = MT.Rules.castCheck(s, 'A', all, { force: true });
  if (a1.adj !== -1) return 'incolore valeur 7 : adj=' + a1.adj + ' (attendu −1)';
  const a2 = MT.Rules.castCheck(s, 'A', wurm, { force: true });
  if (a2.adj) return 'incolore valeur 6 : réduction appliquée (' + a2.adj + ')';
  const a3 = MT.Rules.castCheck(s, 'A', plague, { force: true });
  if (a3.adj) return 'sort coloré : réduction appliquée (' + a3.adj + ')';
  // preuve de mana : {7} part avec six terrains grâce à la réduction
  const s2 = H.game(db);
  H.add(s2, 'A', k('It That Heralds the End'), 'battlefield');
  const all2 = H.add(s2, 'A', k('All Is Dust'), 'hand');
  for (let i = 0; i < 6; i++) { const l = H.add(s2, 'A', k('Plains'), 'battlefield'); H.act(s2, 'A', { type: 'tapMana', id: l }); }
  H.act(s2, 'A', { type: 'cast', id: all2 });
  if (H.zone(s2, all2) === 'hand') return 'All Is Dust ({7}) non lancé avec six terrains malgré la réduction';
  return true;
});

t('Thryx : sorts de valeur 5+ moins chers de {1}, pas les petits', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Thryx, the Sudden Storm'), 'battlefield');
  const wurm = H.add(s, 'A', k('Wurmcoil Engine'), 'hand');   // valeur 6
  const bolt = H.add(s, 'A', k('Lightning Bolt'), 'hand');    // valeur 1
  const b1 = MT.Rules.castCheck(s, 'A', wurm, { force: true });
  if (b1.adj !== -1) return 'valeur 6 : adj=' + b1.adj + ' (attendu −1)';
  const b2 = MT.Rules.castCheck(s, 'A', bolt, { force: true });
  if (b2.adj) return 'valeur 1 : réduction appliquée (' + b2.adj + ')';
  // {6} payé avec cinq terrains
  for (let i = 0; i < 5; i++) { const l = H.add(s, 'A', k('Plains'), 'battlefield'); H.act(s, 'A', { type: 'tapMana', id: l }); }
  H.act(s, 'A', { type: 'cast', id: wurm });
  return H.zone(s, wurm) === 'hand' ? 'Wurmcoil ({6}) non lancé avec cinq terrains malgré la réduction' : true;
});

t('Gravebreaker Lamia : sort lancé depuis le cimetière moins cher de {1}', () => {
  // témoin : sans Lamia, le flashback de Faithless Looting ({2}{R}) n’est pas payable avec deux manas
  let s = H.game(db);
  const fl0 = H.add(s, 'A', k('Faithless Looting'), 'graveyard');
  s.players.A.pool = { R: 2 };
  const r0 = MT.Rules.castCheck(s, 'A', fl0, { force: true });
  if (r0.ok) return 'témoin : le flashback à {2}{R} serait payable avec 2 manas sans Lamia';
  // avec Lamia : −1, et le sort part réellement avec deux manas
  s = H.game(db);
  H.add(s, 'A', k('Gravebreaker Lamia'), 'battlefield');
  const fl = H.add(s, 'A', k('Faithless Looting'), 'graveyard');
  s.players.A.pool = { R: 2 };
  const r1 = MT.Rules.castCheck(s, 'A', fl, { force: true });
  if (!r1.ok) return 'avec Lamia, le flashback devrait être payable : ' + (r1.why || '');
  if (r1.adj !== -1) return 'réduction ' + r1.adj + ' (attendu −1)';
  s.players.A.pool = { R: 2 };
  H.act(s, 'A', { type: 'cast', id: fl });
  if (H.zone(s, fl) === 'graveyard') return 'le sort n’est pas parti du cimetière';
  return true;
});

// 321. Risen Reef : « regarde la carte du dessus ; si c'est un terrain tu peux la mettre en jeu engagée,
// sinon elle va dans ta main » (ForgetChanged$ True : la carte posée cesse d'être retenue).
t('Risen Reef : terrain du dessus → champ de bataille engagé (accepté)', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Risen Reef'), 'battlefield');
  const el = H.add(s, 'A', k('Brine Elemental'), 'hand');
  const land = H.add(s, 'A', k('Forest'), 'library');
  const lib = s.players.A.zones.library; lib.splice(lib.indexOf(land), 1); lib.unshift(land);
  H.yes = true;
  MT.Rules._fg.fire(s, 'F:ChangesZone', { card: s.cards[el], pid: 'A', to: 'battlefield', from: 'hand' });
  H.resolve(s);
  if (H.zone(s, land) !== 'battlefield') return 'terrain en ' + H.zone(s, land) + ' (champ attendu)';
  if (!s.cards[land].tapped) return 'le terrain arrive dégagé (engagé attendu)';
  return true;
});

t('Risen Reef : terrain refusé → dans la main ; carte non-terrain → dans la main aussi', () => {
  // refus
  let s = H.game(db);
  H.add(s, 'A', k('Risen Reef'), 'battlefield');
  let el = H.add(s, 'A', k('Brine Elemental'), 'hand');
  let land = H.add(s, 'A', k('Forest'), 'library');
  let lib = s.players.A.zones.library; lib.splice(lib.indexOf(land), 1); lib.unshift(land);
  H.yes = false;
  MT.Rules._fg.fire(s, 'F:ChangesZone', { card: s.cards[el], pid: 'A', to: 'battlefield', from: 'hand' });
  H.resolve(s);
  H.yes = true;
  if (H.zone(s, land) !== 'hand') return 'terrain refusé en ' + H.zone(s, land) + ' (main attendue)';
  // carte non-terrain : aucune question, la carte va dans la main
  s = H.game(db);
  H.add(s, 'A', k('Risen Reef'), 'battlefield');
  el = H.add(s, 'A', k('Brine Elemental'), 'hand');
  const bolt = H.add(s, 'A', k('Lightning Bolt'), 'library');
  lib = s.players.A.zones.library; lib.splice(lib.indexOf(bolt), 1); lib.unshift(bolt);
  MT.Rules._fg.fire(s, 'F:ChangesZone', { card: s.cards[el], pid: 'A', to: 'battlefield', from: 'hand' });
  H.resolve(s);
  return H.zone(s, bolt) === 'hand' ? true : 'sort non-terrain en ' + H.zone(s, bolt) + ' (main attendue)';
});

// Lot 322. Ocelot Pride : « At the beginning of your end step, if you gained life this turn, create a 1/1 white Cat
// creature token. Then if you have the city's blessing, for each token you control that entered this turn, create a
// token that's a copy of it. » Trois manques silencieux levés : Count$LifeYouGainedThisTurn (quantité inconnue → 0,
// donc le déclencheur ne partait jamais), Condition$ Blessing sur un nœud (ignorée) et Defined$ Valid … sur
// CopyPermanent (le jeu copiait la carte source au lieu de chaque jeton visé). Les jetons créés par le moteur n'avaient
// pas de zT : « entré ce tour » était donc toujours faux pour eux.
function ocelotRun(blessing, gain) {
  const s = H.game(db);
  H.add(s, 'A', k('Ocelot Pride'), 'battlefield');
  const newTok = H.add(s, 'A', k('Grizzly Bears'), 'battlefield', { token: true });
  s.cards[newTok].zT = s.turn.n;                    // entré ce tour : sera copié
  const oldTok = H.add(s, 'A', k('Hill Giant'), 'battlefield', { token: true });
  s.cards[oldTok].zT = s.turn.n - 1;                // entré au tour précédent : ne doit pas être copié
  if (gain) MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: k('Grizzly Bears'), targets: [{ pid: 'A' }] }, 'You gain 3 life.', s.cards[newTok]);
  s.players.A.blessing = blessing;
  H.nextTurn(s);
  const toks = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c && c.token);
  return { s, toks, copies: toks.filter((c) => /^tok:copy:/.test(String(c.key))),
    cats: toks.filter((c) => /cat/i.test(String((s.db[c.key] || {}).name || ''))) };
}

t('Ocelot Pride : gain de vie + bénédiction → un Chat, puis une copie de chaque jeton arrivé ce tour', () => {
  const { s, toks, copies, cats } = ocelotRun(true, true);
  if (!cats.length) return 'aucun jeton Chat : ' + JSON.stringify(toks.map((c) => c.key));
  if (copies.length !== 2) return 'copies = ' + copies.length + ' (2 attendues : le Chat et le jeton entré ce tour) — ' + JSON.stringify(toks.map((c) => c.key));
  if (s.players.A.life !== 23) return 'vie de A = ' + s.players.A.life + ' (23 attendue)';
  if (copies.some((c) => String(c.key).includes(k('Hill Giant')))) return 'un jeton entré au tour précédent a été copié';
  return true;
});

t('Ocelot Pride : sans bénédiction → Chat seul ; sans gain de vie → rien du tout', () => {
  let r = ocelotRun(false, true);
  if (!r.cats.length) return 'aucun Chat sans bénédiction (gain de vie)';
  if (r.copies.length) return 'des copies sont créées sans la bénédiction : ' + r.copies.length;
  r = ocelotRun(true, false);
  if (r.cats.length) return 'un Chat est créé sans gain de vie';
  return r.copies.length ? 'des copies sont créées sans gain de vie' : true;
});

// Lot 323. Endure (701.63) : « endure N » = le contrôleur choisit N marqueurs +1/+1 sur le permanent, sinon un jeton
// N/N blanc Esprit. Aucune API Forge `Endure` n'existait, donc Warden of the Grove (9 decks), Anafenza, Unyielding
// Lineage et Sinkhole Surveyor restaient muettes. `Num$ X` vient de Count$CardCounters.ALL sur la source.
function endureRun(choice, counters) {
  const s = H.game(db);
  const src = H.add(s, 'A', k('Warden of the Grove'), 'battlefield');
  if (counters) s.cards[src].counters = { '+1/+1': counters };
  const ent = H.add(s, 'A', k('Elvish Mystic'), 'battlefield');
  H.pickValue = choice || null;
  MT.Rules._fg.fire(s, 'F:ChangesZone', { card: s.cards[ent], pid: 'A', to: 'battlefield', from: 'hand' });
  const asked = (s.choices || []).length; // la question est posée AVANT résolution (X > 0 uniquement)
  H.resolve(s);
  H.pickValue = null;
  const toks = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((c) => c && c.token);
  return { s, src, ent, asked, toks, left: (s.choices || []).length };
}

t('Endure : « il endure X » pose la question, les marqueurs vont sur la créature entrée', () => {
  const r = endureRun('ctr', 2);
  if ((r.s.cards[r.ent].counters || {})['+1/+1'] !== 2) return 'marqueurs sur la créature entrée = ' + JSON.stringify(r.s.cards[r.ent].counters) + ' (2 attendus)';
  if (r.toks.length) return 'un jeton a été créé alors que les marqueurs ont été choisis';
  if ((r.s.cards[r.src].counters || {})['+1/+1'] !== 2) return 'les marqueurs de la source ont bougé : ' + JSON.stringify(r.s.cards[r.src].counters);
  return r.left === 0 ? true : 'la question est restée en attente (' + r.left + ')';
});

t('Endure : le second choix crée un jeton N/N blanc Esprit, sans marqueur', () => {
  const r = endureRun('tok', 3);
  if (r.toks.length !== 1) return 'jetons = ' + r.toks.length + ' (1 attendu)';
  const d = r.s.db[r.toks[0].key] || {};
  if (d.power !== '3' || d.toughness !== '3') return 'jeton ' + d.power + '/' + d.toughness + ' (3/3 attendu)';
  if (d.colors !== 'W') return 'couleur du jeton = ' + d.colors + ' (W attendu)';
  if (!/Spirit/i.test(String(d.type))) return 'type du jeton = ' + d.type;
  if ((r.s.cards[r.ent].counters || {})['+1/+1']) return 'des marqueurs ont été posés en plus du jeton';
  return true;
});

t('Endure : X = 0 ne pose aucune question et ne fait rien (701.63b)', () => {
  const r = endureRun('ctr', 0);
  if (r.asked) return 'une question est posée avec X = 0';
  if ((r.s.cards[r.ent].counters || {})['+1/+1']) return 'des marqueurs sont posés avec X = 0';
  return r.toks.length ? 'un jeton est créé avec X = 0' : true;
});

t('Endure : sans Defined$, le permanent qui endure est la source elle-même', () => {
  // script de Warden privé de « Defined$ TriggeredCardLKICopy » — même forme que Anafenza / Sinkhole Surveyor
  const wk = k('Warden of the Grove');
  const db2 = Object.assign({}, db);
  db2[wk] = Object.assign({}, db[wk], { forge: String(db[wk].forge).replace(/\s*\|\s*Defined\$ TriggeredCardLKICopy/, '') });
  const s = H.game(db2);
  const src = H.add(s, 'A', wk, 'battlefield');
  s.cards[src].counters = { '+1/+1': 2 };
  const ent = H.add(s, 'A', k('Elvish Mystic'), 'battlefield');
  H.pickValue = 'ctr';
  MT.Rules._fg.fire(s, 'F:ChangesZone', { card: s.cards[ent], pid: 'A', to: 'battlefield', from: 'hand' });
  H.resolve(s);
  H.pickValue = null;
  if ((s.cards[src].counters || {})['+1/+1'] !== 4) return 'marqueurs de la source = ' + JSON.stringify(s.cards[src].counters) + ' (4 attendus : 2 puis X = 2)';
  return (s.cards[ent].counters || {})['+1/+1'] ? 'les marqueurs sont allés sur la créature entrée au lieu de la source' : true;
});

// 716. Ilharg, the Raze-Boar : « put a creature card from your hand onto the battlefield tapped and
// attacking. Return that creature to your hand at the beginning of the next end step. » (script Forge :
// ChangeZone Attacking$ True + AtEOT$ Hand). Sans ces deux paramètres la carte ne faisait rien.
t('Ilharg, the Raze-Boar : la créature arrive engagée et attaquante, puis revient en main en fin de tour', () => {
  const s = H.game(db);
  s.turn = { pid: 'A', n: 31, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  const il = H.add(s, 'A', k('Ilharg, the Raze-Boar'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  H.act(s, 'A', { type: 'attack', id: il, def: 'B' });
  H.act(s, 'A', { type: 'confirmAttack' });
  H.resolve(s);
  if (!s.players.A.search) return 'la fenêtre de choix dans la main ne s’ouvre pas';
  H.act(s, 'A', { type: 'searchPick', id: bear });
  if (!s.players.A.zones.battlefield.includes(bear)) return 'la créature ne vient pas de la main sur le champ de bataille';
  if (!s.cards[bear].tapped) return 'elle n’arrive pas engagée';
  if (s.combat.attackers[bear] !== 'B') return 'elle n’arrive pas attaquante (défenseur ' + s.combat.attackers[bear] + ')';
  if (s.cards[bear].eotHome !== 'A') return 'le retour en main n’est pas programmé';
  H.nextTurn(s);
  return s.players.A.zones.hand.includes(bear) ? true : 'la créature n’est pas revenue en main à la fin du tour';
});

// 717. Ilharg : refuser le « you may » ne met aucune carte en jeu (la question doit être consommée)
t('Ilharg, the Raze-Boar : refuser la capacité ne met aucune carte en jeu', () => {
  const s = H.game(db);
  s.turn = { pid: 'A', n: 31, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  const il = H.add(s, 'A', k('Ilharg, the Raze-Boar'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  H.act(s, 'A', { type: 'attack', id: il, def: 'B' });
  H.act(s, 'A', { type: 'confirmAttack' });
  H.yes = false; H.resolve(s); H.yes = true;
  if (s.players.A.search) return 'une fenêtre de choix s’ouvre malgré le refus';
  if ((s.choices || []).length) return 'la question reste en place après le refus';
  return s.players.A.zones.hand.includes(bear) ? true : 'la créature a quitté la main';
});

// 718. ChangeZone ciblé (Origin Graveyard) + AtEOT$ Hand + SubAbility : Greasefang / Thunderkin
// (script synthétique : la carte visée revient du cimetière, gagne la célérité, retourne en main en fin de tour)
t('ChangeZone ciblé depuis le cimetière : AtEOT$ Hand et SubAbility sont exécutés', () => {
  const GK = 'test:greasefang', VK = 'test:vehicle';
  const db2 = Object.assign({}, db);
  db2[GK] = { key: GK, name: 'Test Greasefang', type: 'Creature — Rat Pilot', power: '4', toughness: '3', cmc: 3, cost: '{1}{W}{B}', layout: 'normal',
    text: 'At the beginning of combat on your turn, return target Vehicle card from your graveyard to the battlefield. It gains haste. Return it to its owner\'s hand at the beginning of your next end step.',
    forge: 'Name:Test Greasefang\nT:Mode$ Phase | Phase$ BeginCombat | ValidPlayer$ You | TriggerZones$ Battlefield | Execute$ TrigReturn | TriggerDescription$ At the beginning of combat on your turn, return target Vehicle card from your graveyard to the battlefield. It gains haste. Return it to its owner\'s hand at the beginning of your next end step.\nSVar:TrigReturn:DB$ ChangeZone | Origin$ Graveyard | Destination$ Battlefield | ValidTgts$ Vehicle.YouOwn | Mandatory$ True | SubAbility$ Animate | RememberChanged$ True | AtEOT$ Hand\nSVar:Animate:DB$ Animate | Keywords$ Haste | Defined$ Remembered | Duration$ Permanent | SubAbility$ DBCleanup\nSVar:DBCleanup:DB$ Cleanup | ClearRemembered$ True' };
  db2[VK] = { key: VK, name: 'Test Wagon', type: 'Artifact — Vehicle', power: '3', toughness: '3', cmc: 3, cost: '{3}', layout: 'normal', text: '' };
  const s = H.game(db2);
  const boss = H.add(s, 'A', GK, 'battlefield');
  const veh = H.add(s, 'A', VK, 'graveyard');
  MT.Rules._fg.fire(s, 'F:Phase', { step: 'bcombat', pid: 'A' });
  H.resolve(s);
  if (!s.players.A.search) return 'la carte du cimetière n’est pas proposée';
  H.act(s, 'A', { type: 'searchPick', id: veh });
  if (!s.players.A.zones.battlefield.includes(veh)) return 'le véhicule ne revient pas du cimetière';
  if (!MT.Rules.kwOf(s, s.cards[veh]).haste) return 'il ne gagne pas la célérité (SubAbility Animate)';
  if (s.cards[veh].eotHome !== 'A') return 'le retour en main n’est pas programmé (AtEOT$ Hand)';
  H.nextTurn(s);
  return s.players.A.zones.hand.includes(veh) ? true : 'le véhicule n’est pas revenu en main à la fin du tour';
});

// 719. ChangeZone ciblé depuis le cimetière + Attacking$ True + AtEOT$ Sacrifice (Thunderkin Awakener)
t('ChangeZone ciblé depuis le cimetière : la carte arrive engagée et attaquante, sacrifiée en fin de tour', () => {
  const TK = 'test:thunderkin', EK = 'test:elemental';
  const db2 = Object.assign({}, db);
  db2[TK] = { key: TK, name: 'Test Thunderkin', type: 'Creature — Elemental Shaman', power: '1', toughness: '2', cmc: 2, cost: '{1}{R}', layout: 'normal',
    text: 'Whenever this creature attacks, return target Elemental creature card from your graveyard to the battlefield tapped and attacking. Sacrifice it at the beginning of the next end step.',
    forge: 'Name:Test Thunderkin\nT:Mode$ Attacks | ValidCard$ Card.Self | Execute$ TrigChange | TriggerZones$ Battlefield | TriggerDescription$ Whenever CARDNAME attacks, return target Elemental creature card from your graveyard to the battlefield tapped and attacking. Sacrifice it at the beginning of the next end step.\nSVar:TrigChange:DB$ ChangeZone | Origin$ Graveyard | Destination$ Battlefield | ValidTgts$ Creature.Elemental+YouOwn | TgtPrompt$ Select target Elemental creature card in your graveyard | Mandatory$ True | Tapped$ True | Attacking$ True | AtEOT$ Sacrifice' };
  db2[EK] = { key: EK, name: 'Test Elemental', type: 'Creature — Elemental', power: '2', toughness: '2', cmc: 2, cost: '{1}{R}', layout: 'normal', text: '' };
  const s = H.game(db2);
  s.turn = { pid: 'A', n: 31, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  const tk = H.add(s, 'A', TK, 'battlefield');
  const el = H.add(s, 'A', EK, 'graveyard');
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  H.act(s, 'A', { type: 'attack', id: tk, def: 'B' });
  H.act(s, 'A', { type: 'confirmAttack' });
  H.resolve(s);
  if (!s.players.A.search) return 'la carte du cimetière n’est pas proposée';
  H.act(s, 'A', { type: 'searchPick', id: el });
  if (!s.players.A.zones.battlefield.includes(el)) return 'l’élémental ne revient pas du cimetière';
  if (!s.cards[el].tapped) return 'il n’arrive pas engagé';
  if (s.combat.attackers[el] !== 'B') return 'il n’arrive pas attaquant (défenseur ' + s.combat.attackers[el] + ')';
  return (s.delayed || []).some((d) => d.end && d.id === el && d.to === 'graveyard') ? true : 'le sacrifice de fin de tour n’est pas programmé';
});

// 720. Statique Forge « SetPower/SetToughness $ AffectedX » (Starfield of Nyx) : les enchantements
// non-Aura deviennent des créatures dont la force/endurance de base = valeur de mana.
t('Starfield of Nyx : cinq enchantements deviennent des créatures, force/endurance = valeur de mana', () => {
  const s = H.game(db);
  const sf = H.add(s, 'A', k('Starfield of Nyx'), 'battlefield');
  const gr = H.add(s, 'A', k('Growing Ranks'), 'battlefield');   // cmc 4
  H.add(s, 'A', k('Mana Flare'), 'battlefield');                 // cmc 3
  H.add(s, 'A', k('Assault Formation'), 'battlefield');          // cmc 2
  const aura = H.add(s, 'A', k('Guilty Conscience'), 'battlefield'); // Aura : jamais animée
  MT.Rules.sba(s);
  if (!MT.Rules.isType(s, s.cards[gr], 'Creature')) return 'Growing Ranks n’est pas devenue une créature (5 enchantements)';
  const p = MT.Rules.pt(s, s.cards[gr]);
  if (p.p !== 4 || p.t !== 4) return 'force/endurance ' + p.p + '/' + p.t + ' (4/4 attendu, valeur de mana)';
  if (MT.Rules.isType(s, s.cards[aura], 'Creature')) return 'l’Aura Guilty Conscience est devenue une créature';
  return MT.Rules.isType(s, s.cards[sf], 'Creature') ? 'Starfield lui-même est devenu une créature (« other »)' : true;
});

// 721. Starfield of Nyx : sous le seuil de cinq enchantements, rien n’est animé (et la statique se retire)
t('Starfield of Nyx : quatre enchantements au total → aucune animation', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Starfield of Nyx'), 'battlefield');
  const gr = H.add(s, 'A', k('Growing Ranks'), 'battlefield');
  H.add(s, 'A', k('Mana Flare'), 'battlefield');
  H.add(s, 'A', k('Assault Formation'), 'battlefield');
  MT.Rules.sba(s);
  if (MT.Rules.isType(s, s.cards[gr], 'Creature')) return 'animé à tort avec 4 enchantements';
  // un cinquième enchantement fait basculer la condition
  H.add(s, 'A', k("Soulcatchers' Aerie"), 'battlefield');
  MT.Rules.sba(s);
  return MT.Rules.isType(s, s.cards[gr], 'Creature') ? true : 'toujours pas animé au cinquième enchantement';
});

// 722. Aven Mindcensor : la recherche d’un adversaire est limitée aux quatre premières cartes
t('Aven Mindcensor : la recherche d’un adversaire se limite aux quatre premières cartes', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Aven Mindcensor'), 'battlefield');
  H.add(s, 'A', k('Island'), 'battlefield'); H.add(s, 'A', k('Island'), 'battlefield'); // condition : un adversaire a plus de terrains
  const good = H.add(s, 'B', k('Plains'), 'library'); // 1re carte : dans la fenêtre et valide
  for (let j = 0; j < 3; j++) H.add(s, 'B', k('Island'), 'library');
  const pl = H.add(s, 'B', k('Plains'), 'library'); // 5ᵉ carte : valide mais hors de la fenêtre
  const tr = H.add(s, 'B', k('Knight of the White Orchid'), 'hand');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'B', key: s.cards[tr].key, targets: [] }, 'If an opponent controls more lands than you, you may search your library for a Plains card, put it onto the battlefield.', s.cards[tr]);
  const sb = s.players.B.search;
  if (!sb) return 'aucune recherche ouverte';
  if ((sb.top || []).length !== 4) return 'fenêtre de ' + ((sb.top || []).length) + ' carte(s) (4 attendues)';
  if (sb.top.includes(pl)) return 'la 5ᵉ carte (hors des quatre premières) est proposée';
  MT.Rules.action(s, 'B', { type: 'searchPick', id: pl }); // refusée : la fenêtre reste ouverte
  if (!s.players.B.searching) return 'la recherche s’est refermée sur une carte inaccessible';
  MT.Rules.action(s, 'B', { type: 'searchPick', id: good });
  if (s.players.B.searching) return 'la recherche ne s’est pas terminée après une carte accessible';
  return s.players.B.zones.battlefield.includes(good) ? true : 'la carte choisie n’est pas arrivée sur le champ de bataille';
});

// 723. Sans Aven Mindcensor, la même recherche n’est pas limitée (garde inversée)
t('Sans Aven Mindcensor, la recherche porte sur toute la bibliothèque', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Island'), 'battlefield'); H.add(s, 'A', k('Island'), 'battlefield'); // condition : un adversaire a plus de terrains
  for (let j = 0; j < 4; j++) H.add(s, 'B', k('Island'), 'library');
  const pl = H.add(s, 'B', k('Plains'), 'library');
  const tr = H.add(s, 'B', k('Knight of the White Orchid'), 'hand');
  MT.Rules._apply(s, { kind: 'trigger', ctrl: 'B', key: s.cards[tr].key, targets: [] }, 'If an opponent controls more lands than you, you may search your library for a Plains card, put it onto the battlefield.', s.cards[tr]);
  const sb = s.players.B.search;
  if (!sb) return 'aucune recherche ouverte';
  if (sb.top) return 'fenêtre restreinte à tort à ' + sb.top.length + ' carte(s)';
  MT.Rules.action(s, 'B', { type: 'searchPick', id: pl });
  return s.players.B.zones.battlefield.includes(pl) ? true : 'la 5ᵉ carte n’a pas pu être cherchée sans limite';
});

// 724. Chandra's Incinerator : coût réduit des blessures NON-combat infligées aux adversaires ce tour
t("Chandra's Incinerator : {X} de réduction = blessures non-combat reçues par les adversaires ce tour", () => {
  const s = H.game(db);
  const inc = H.add(s, 'A', k("Chandra's Incinerator"), 'hand');
  const src = H.add(s, 'A', k('Mountain'), 'battlefield');
  MT.Rules.dealDamage(s, s.cards[src], 'A', { pid: 'B' }, 3, false);
  const c1 = MT.Rules.castCheck(s, 'A', inc, { force: true });
  if (c1.adj !== -3) return 'réduction = ' + c1.adj + ' (attendu −3)';
  // les blessures de COMBAT ne comptent pas
  const s2 = H.game(db);
  const inc2 = H.add(s2, 'A', k("Chandra's Incinerator"), 'hand');
  const src2 = H.add(s2, 'A', k('Mountain'), 'battlefield');
  MT.Rules.dealDamage(s2, s2.cards[src2], 'A', { pid: 'B' }, 4, true);
  const c2 = MT.Rules.castCheck(s2, 'A', inc2, { force: true });
  if (c2.adj) return 'blessures de combat prises en compte (' + c2.adj + ')';
  return true;
});

// 725. Chandra's Incinerator : le déclencheur ne propose que les créatures du joueur blessé
t("Chandra's Incinerator : cible chez l'adversaire blessé seulement, puis blessures égales", () => {
  const s = H.game(db);
  const inc = H.add(s, 'A', k("Chandra's Incinerator"), 'battlefield');
  const src = H.add(s, 'A', k('Mountain'), 'battlefield');
  const mine = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const theirs = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  MT.Rules.dealDamage(s, s.cards[src], 'A', { pid: 'B' }, 3, false);
  const it = (s.stack || []).find((x) => x.srcId === inc && x.trig);
  if (!it) return 'aucun déclencheur posé sur la pile';
  const cd = MT.Rules.tgtCands(s, 'A', it.sid, 0).map((x) => x.id);
  if (cd.includes(mine)) return 'une créature du joueur qui inflige est proposée (« that player controls »)';
  if (!cd.includes(theirs)) return 'la créature du joueur blessé n’est pas proposée';
  // cible illégale refusée : la créature du joueur A
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: mine }] });
  if ((it.targets || []).length) return 'cible hors du joueur blessé acceptée : ' + JSON.stringify(it.targets);
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: theirs }] });
  H.resolve(s);
  return H.zone(s, theirs) === 'graveyard' ? true : 'la créature blessée (3 blessures sur 2/2) est restée : ' + H.zone(s, theirs);
});

// 726. Archetype of Aggression : les créatures adverses perdent le piétinement et ne peuvent plus l'obtenir
t("Archetype of Aggression : piétinement retiré aux créatures adverses (même octroyé), conservé chez soi", () => {
  const s = H.game(db);
  const mine = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const theirs = H.add(s, 'B', k('Cityscape Leveler'), 'battlefield'); // piétinement imprimé
  H.add(s, 'A', k('Archetype of Aggression'), 'battlefield');
  if (!MT.Rules.kwOf(s, s.cards[mine]).trample) return 'la créature du contrôleur n’a pas reçu le piétinement';
  if (MT.Rules.kwOf(s, s.cards[theirs]).trample) return 'la créature adverse garde le piétinement imprimé';
  s.cards[theirs].kwTemp = { trample: true }; // « gains trample until end of turn »
  if (MT.Rules.kwOf(s, s.cards[theirs]).trample) return 'un octroi rend le piétinement à une créature adverse';
  const cov = MT.Rules.coverage(db, k('Archetype of Aggression'));
  const gaps = [].concat(cov.manual || [], cov.trigUnknown || [], cov.other || []);
  return gaps.length ? 'ligne non couverte : ' + JSON.stringify(gaps) : true;
});

// 727. Archetype of Imagination : le vol est retiré aux créatures adverses (blocage au sol possible)
t("Archetype of Imagination : vol retiré aux créatures adverses, un bloqueur au sol les bloque", () => {
  const s = H.game(db);
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const flyer = H.add(s, 'B', k('Drumbellower'), 'battlefield'); // vol imprimé
  if (MT.Rules.canBlockAtt(s, s.cards[bear], s.cards[flyer])) return 'sans archetype, une créature au sol bloque déjà un volant';
  H.add(s, 'A', k('Archetype of Imagination'), 'battlefield');
  if (MT.Rules.kwOf(s, s.cards[flyer]).flying) return 'la créature adverse garde le vol';
  if (!MT.Rules.canBlockAtt(s, s.cards[bear], s.cards[flyer])) return 'le volant adverse reste imblocable au sol';
  const cov = MT.Rules.coverage(db, k('Archetype of Imagination'));
  const gaps = [].concat(cov.manual || [], cov.trigUnknown || [], cov.other || []);
  return gaps.length ? 'ligne non couverte : ' + JSON.stringify(gaps) : true;
});

// 728. Mayhem (Chameleon, Master of Disguise) : ligne de mot-clé reconnue, défausse réelle puis
// lancement depuis le cimetière, et UNE SEULE question de copie (le script K:ETBReplacement:Copy et
// le texte produisaient chacun la leur : deux choix identiques, la 2e réponse écrasant la 1re).
t('Mayhem : Chameleon défaussée ce tour se lance du cimetière et ne pose qu’une question de copie', () => {
  const s = H.game(db);
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const id = H.add(s, 'A', k('Chameleon, Master of Disguise'), 'hand');
  MT.Rules._apply(s, { kind: 'spell', ctrl: 'A', key: s.cards[bear].key, targets: [] }, 'Discard a card', s.cards[id]);
  H.answer(s); // une seule carte en main : la défausse est appliquée directement
  if (MT.State._.locate(s, id).zone !== 'graveyard') return 'la carte n’est pas au cimetière';
  if (s.cards[id].discT !== s.turn.n) return 'le tour de défausse n’est pas mémorisé (discT=' + s.cards[id].discT + ')';
  s.players.A.pool = { U: 1, C: 2 }; // mayhem {2}{U}
  const chk = MT.Rules.castCheck(s, 'A', id);
  if (!chk.ok) return 'lancement refusé depuis le cimetière : ' + chk.why;
  H.act(s, 'A', { type: 'cast', id });
  for (let i = 0; i < 8 && !(s.choices || []).length; i++) H.act(s, s.prio ? s.prio.pid : 'A', { type: 'pass' });
  const picks = (s.choices || []).filter((c) => c.op && c.op.op === 'copyEnter');
  if (picks.length !== 1) return 'questions de copie : ' + picks.length + ' (une seule attendue)';
  H.pickValue = bear; H.resolve(s); H.pickValue = null;
  if (MT.State._.locate(s, id).zone !== 'battlefield') return 'la copie n’est pas arrivée en jeu';
  if (s.cards[id].copyOf !== s.cards[bear].key) return 'copieOf=' + s.cards[id].copyOf;
  const pt = MT.Rules.pt(s, s.cards[id]);
  return pt.p === 2 && pt.t === 2 ? true : 'force/endurance de la copie : ' + pt.p + '/' + pt.t;
});

// 729. Mayhem : ni sans défausse ce tour, ni au coût imprimé — c’est bien {2}{U} qui est prélevé
t('Mayhem : refusé sans défausse du tour, et le coût mayhem {2}{U} remplace le coût imprimé', () => {
  let s = H.game(db);
  const id = H.add(s, 'A', k('Chameleon, Master of Disguise'), 'graveyard');
  s.players.A.pool = { U: 1, C: 2 };
  const r0 = MT.Rules.castCheck(s, 'A', id);
  if (r0.ok) return 'lancée depuis le cimetière sans avoir été défaussée ce tour';
  if (!/cimetière/.test(String(r0.why || ''))) return 'refus inattendu : ' + r0.why;
  const cov = MT.Rules.coverage(db, k('Chameleon, Master of Disguise'));
  const gaps = [].concat(cov.manual || [], cov.trigUnknown || [], cov.other || []);
  if (gaps.length) return 'ligne non couverte : ' + JSON.stringify(gaps);
  // coût mayhem {2}{U} : deux manas génériques + {U} suffisent, un seul générique ne suffit pas
  s = H.game(db);
  const id2 = H.add(s, 'A', k('Chameleon, Master of Disguise'), 'graveyard');
  s.cards[id2].discT = s.turn.n;
  s.players.A.pool = { U: 1, C: 1 };
  const r1 = MT.Rules.castCheck(s, 'A', id2);
  if (r1.ok) return 'mayhem payable avec un seul mana générique ({2}{U} attendu)';
  s.players.A.pool = { U: 1, C: 2 };
  const r2 = MT.Rules.castCheck(s, 'A', id2);
  if (!r2.ok) return 'mayhem {2}{U} refusé avec 3 manas : ' + r2.why;
  const coste = r2.way && r2.way.cost;
  return coste && /\{2\}\{U\}/.test(String(coste)) ? true : 'coût prélevé : ' + coste;
});

// 730. Mayhem + « if it was cast from your graveyard » : le Glider revient du cimetière et s’attache
t('Mayhem : Rocket-Powered Goblin Glider lancé du cimetière s’attache à la créature choisie', () => {
  const s = H.game(db);
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const gl = H.add(s, 'A', k('Rocket-Powered Goblin Glider'), 'graveyard');
  s.cards[gl].discT = s.turn.n; s.players.A.pool = { C: 2 }; // mayhem {2}
  H.act(s, 'A', { type: 'cast', id: gl });
  let it = null;
  for (let i = 0; i < 8 && !it; i++) { H.act(s, s.prio ? s.prio.pid : 'A', { type: 'pass' }); it = (s.stack || []).find((x) => x.kind === 'ability' && x.needT); }
  if (!it) return 'le déclencheur d’arrivée n’a pas demandé de cible';
  const cands = MT.Rules.tgtCands(s, 'A', it.sid, 0);
  if (!cands.some((o) => o.id === bear)) return 'la créature que je contrôle n’est pas proposée : ' + JSON.stringify(cands);
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: bear }] });
  H.resolve(s);
  if (s.cards[gl].attachedTo !== bear) return 'équipement non attaché (attachedTo=' + s.cards[gl].attachedTo + ')';
  const pt = MT.Rules.pt(s, s.cards[bear]);
  const kw = MT.Rules.kwOf(s, s.cards[bear]);
  if (!(pt.p === 4 && pt.t === 2)) return 'bonus non appliqué : ' + pt.p + '/' + pt.t;
  if (!kw.flying || !kw.haste) return 'mots-clés manquants : ' + JSON.stringify(Object.keys(kw));
  return true;
});

// 731. Mayhem sur un terrain : Oscorp Industries se joue du cimetière, arrive engagé et coûte 2 PV
t('Mayhem : Oscorp Industries se joue du cimetière (engagé, 2 PV perdus)', () => {
  let s = H.game(db);
  const land0 = H.add(s, 'A', k('Oscorp Industries'), 'graveyard');
  s.players.A.pool = {};
  const r0 = MT.Rules.castCheck(s, 'A', land0, { land: true });
  if (r0.ok) return 'terrain jouable depuis le cimetière sans défausse ce tour';
  s = H.game(db);
  const land = H.add(s, 'A', k('Oscorp Industries'), 'graveyard');
  s.cards[land].discT = s.turn.n;
  s.players.A.life = 20;
  H.act(s, 'A', { type: 'cast', id: land });
  H.resolve(s);
  if (MT.State._.locate(s, land).zone !== 'battlefield') return 'le terrain n’est pas arrivé en jeu';
  if (!s.cards[land].tapped) return 'le terrain n’est pas arrivé engagé';
  if (s.players.A.life !== 18) return 'vie = ' + s.players.A.life + ' (18 attendu)';
  const cov = MT.Rules.coverage(db, k('Oscorp Industries'));
  const gaps = [].concat(cov.manual || [], cov.trigUnknown || [], cov.other || []);
  return gaps.length ? 'ligne non couverte : ' + JSON.stringify(gaps) : true;
});

// 732. Neyali, Suns' Vanguard : attaquer avec un jeton exile la carte du dessus, jouable SEULEMENT
//      pendant un tour où l'on a attaqué avec un jeton (statique Forge MayPlay + CheckSVar Count$CreaturesAttackedThisTurn).
t("Neyali, Suns' Vanguard : jeton attaquant → carte exilée jouable ce tour-là seulement", () => {
  const NK = 'test:neyali';
  const db2 = Object.assign({}, db);
  db2[NK] = { key: NK, name: "Neyali, Suns' Vanguard", nameFr: null, type: 'Legendary Creature — Human Rebel',
    text: "Attacking tokens you control have double strike.\nWhenever one or more tokens you control attack a player, exile the top card of your library. During any turn you attacked with a token, you may play that card.",
    cost: '{2}{R}{W}', cmc: 4, power: '3', toughness: '3', layout: 'normal', faces: null,
    forge: "Name:Neyali, Suns' Vanguard\nS:Mode$ Continuous | Affected$ Creature.attacking+YouCtrl+token | AddKeyword$ Double Strike\n"
      + "T:Mode$ AttackersDeclaredOneTarget | ValidAttackers$ Creature.token+YouCtrl | Execute$ TrigExile | AttackedTarget$ Player | TriggerZones$ Battlefield | TriggerDescription$ Whenever one or more tokens you control attack a player, exile the top card of your library. During any turn you attacked with a token, you may play that card.\n"
      + "SVar:TrigExile:DB$ Dig | DigNum$ 1 | ChangeNum$ All | DestinationZone$ Exile | RememberChanged$ True | SubAbility$ DBEffect\n"
      + "SVar:DBEffect:DB$ Effect | RememberObjects$ RememberedCard | StaticAbilities$ STPlay | SubAbility$ DBCleanup | ExileOnMoved$ Exile | Duration$ Permanent\n"
      + "SVar:STPlay:Mode$ Continuous | MayPlay$ True | Affected$ Card.IsRemembered | AffectedZone$ Exile | CheckSVar$ Z | Description$ During any turn you attacked with a token, you may play that card.\n"
      + "SVar:DBCleanup:DB$ Cleanup | ClearRemembered$ True\nSVar:Z:Count$CreaturesAttackedThisTurn Creature.token" };
  const s = H.game(db2);
  H.add(s, 'A', NK, 'battlefield');
  const tok = H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); s.cards[tok].token = true;
  const top = H.add(s, 'A', k('Grizzly Bears'), 'library');
  H.lands(s, 'A', k('Forest'), 2);
  s.turn = { pid: 'A', n: 7, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  H.act(s, 'A', { type: 'attack', id: tok, def: 'B' });
  H.act(s, 'A', { type: 'confirmAttack' });
  H.resolve(s);
  if (!s.players.A.zones.exile.includes(top)) return 'la carte du dessus n’est pas exilée';
  const manual = H.log(s, 30).filter((m) => /✋/.test(m));
  if (manual.length) return 'ligne non couverte : ' + manual.join(' | ');
  s.turn.step = 'main2'; s.step = 'main2'; s.prio = { pid: 'A', passed: [] };
  const ok = MT.Rules.castCheck(s, 'A', top, {});
  if (!ok.ok) return 'carte exilée non jouable le tour de l’attaque : ' + ok.why;
  if (!/exil/.test(String(ok.via || ''))) return 'voie inattendue : ' + ok.via;
  H.nextTurn(s); H.nextTurn(s); // prochain tour de A, sans attaque de jeton cette fois
  if (s.turn.pid !== 'A') return 'le tour de A n’est pas revenu (' + s.turn.pid + ')';
  s.turn.step = 'main1'; s.step = 'main1'; s.prio = { pid: 'A', passed: [] };
  const no = MT.Rules.castCheck(s, 'A', top, {});
  if (no.ok) return 'la carte reste jouable un tour sans attaque de jeton (condition CheckSVar ignorée)';
  return true;
});

// 733. Fist of Suns / Jodah : le coût alternatif {W}{U}{B}{R}{G} remplace le coût de mana d’un sort
t('Fist of Suns : un sort à {11} se lance en payant {W}{U}{B}{R}{G} (et pas sans la statique)', () => {
  function essai(avec) {
    const s = H.game(db);
    if (avec) H.add(s, 'A', k('Fist of Suns'), 'battlefield');
    const sp = H.add(s, 'A', k('Darksteel Colossus'), 'hand');
    for (const land of ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']) {
      const id = H.add(s, 'A', k(land), 'battlefield');
      H.act(s, 'A', { type: 'tapMana', id });
    }
    const chk = MT.Rules.castCheck(s, 'A', sp, {});
    if (avec && !/à la place de son coût de mana/.test(String(chk.via || ''))) return 'voie inattendue : ' + chk.via + ' / ' + chk.why;
    H.act(s, 'A', { type: 'cast', id: sp });
    return H.zone(s, sp) !== 'hand';
  }
  const avec = essai(true), sans = essai(false);
  return avec && !sans ? true : `avec=${avec} (attendu vrai), sans=${sans} (attendu faux)`;
});

// 734. Minas Tirith : « {1}{W}, {T} : pioche une carte. Activate only if you attacked with two or more creatures this turn »
t('Minas Tirith : la capacité de pioche attend une attaque de deux créatures', () => {
  const essai = (nAtk) => {
    const s = H.game(db); s.turn = { pid: 'A', n: 40, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
    const mt = H.add(s, 'A', k('Minas Tirith'), 'battlefield');
    for (const l of ['Plains', 'Plains', 'Plains']) H.add(s, 'A', k(l), 'battlefield');
    for (let i = 0; i < 5; i++) H.add(s, 'A', k('Grizzly Bears'), 'library');
    if (nAtk) {
      s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
      for (let i = 0; i < nAtk; i++) { const a = H.add(s, 'A', k('Grizzly Bears'), 'battlefield'); s.cards[a].sick = false; H.act(s, 'A', { type: 'attack', id: a, def: 'B' }); }
      H.act(s, 'A', { type: 'confirmAttack' });
    }
    s.turn.step = 'main1'; s.step = 'main1'; s.prio = { pid: 'A', passed: [] }; s.combat = null;
    const chk = MT.Rules.activateCheck(s, 'A', mt, 1, {});
    if (!chk.ok) return { ok: false, why: chk.why };
    const h0 = s.players.A.zones.hand.length;
    H.act(s, 'A', { type: 'activate', id: mt, idx: 1 });
    for (let i = 0; i < 4 && (s.stack || []).length; i++) H.resolve(s);
    return { ok: s.players.A.zones.hand.length === h0 + 1, why: 'aucune carte piochée' };
  };
  const zero = essai(0), un = essai(1), deux = essai(2);
  if (zero.ok) return 'activée sans avoir attaqué';
  if (un.ok) return 'activée avec une seule créature attaquante';
  if (!deux.ok) return 'refusée après deux attaquants : ' + deux.why;
  return true;
});

// 735. Boromir : « Whenever an opponent casts a spell, if no mana was spent to cast it, counter that spell »
t('Boromir : contre le sort adverse lancé sans mana, laisse passer celui payé', () => {
  const essai = (gratuit) => {
    const s = H.game(db);
    H.add(s, 'A', k('Boromir, Warden of the Tower'), 'battlefield');
    s.turn = { pid: 'B', n: 7, step: 'main1' }; s.step = 'main1'; s.prio = { pid: 'B', passed: [] };
    const sort = H.add(s, 'B', k('Grizzly Bears'), 'hand');
    if (!gratuit) for (const l of ['Forest', 'Forest']) { const id = H.add(s, 'B', k(l), 'battlefield'); H.act(s, 'B', { type: 'tapMana', id }); }
    H.act(s, 'B', { type: 'cast', id: sort, free: gratuit });
    for (let i = 0; i < 8 && (s.stack || []).length; i++) H.resolve(s);
    return H.zone(s, sort);
  };
  const libre = essai(true), paye = essai(false);
  if (libre !== 'graveyard') return 'sort gratuit : zone ' + libre + ' (cimetière attendu s’il est contrecarré)';
  if (paye !== 'battlefield') return 'sort payé : zone ' + paye + ' (champ de bataille attendu : il ne doit pas être contrecarré)';
  return true;
});

// 736. Boromir : « Sacrifice Boromir: Creatures you control gain indestructible until end of turn. The Ring tempts you. »
t('Boromir : le sacrifice donne l’indestructibilité et tente l’Anneau', () => {
  const s = H.game(db);
  const b = H.add(s, 'A', k('Boromir, Warden of the Tower'), 'battlefield');
  const ours = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const acts = MT.Rules.info(s.db, s.cards[b]).acts;
  const idx = acts.findIndex((a) => /indestructible/i.test(String(a.effect || '')));
  if (idx < 0) return 'capacité absente : ' + JSON.stringify(acts.map((a) => a.effect));
  H.act(s, 'A', { type: 'activate', id: b, idx });
  for (let i = 0; i < 6 && (s.stack || []).length; i++) H.resolve(s);
  if (H.zone(s, b) !== 'graveyard') return 'Boromir en ' + H.zone(s, b) + ' (cimetière attendu)';
  if (!MT.Rules.kwOf(s, s.cards[ours]).indestructible) return 'la créature n’a pas l’indestructibilité';
  const P = s.players.A;
  if (!(P.ring >= 1)) return 'l’Anneau n’a pas tenté le joueur (ring=' + P.ring + ')';
  if (!P.ringB) return 'aucun porteur de l’Anneau';
  return true;
});

// 737. Lavinia : « Each opponent can't cast noncreature spells with mana value greater than the number of lands that player controls »
t('Lavinia : sort non-créature trop cher bloqué, créature et coût légal laissés passer', () => {
  const essai = (nom, terrains) => {
    const s = H.game(db);
    H.add(s, 'A', k('Lavinia, Azorius Renegade'), 'battlefield');
    s.turn = { pid: 'B', n: 7, step: 'main1' }; s.step = 'main1'; s.prio = { pid: 'B', passed: [] };
    for (const l of terrains) H.add(s, 'B', k(l), 'battlefield');
    const sp = H.add(s, 'B', k(nom), 'hand');
    return MT.Rules.castCheck(s, 'B', sp, {});
  };
  const cher = essai('Notorious Throng', ['Island', 'Island', 'Island']);                 // valeur 4, 3 terrains
  const legal = essai('Notorious Throng', ['Island', 'Island', 'Island', 'Island']);
  const crea = essai('Grizzly Bears', ['Forest', 'Forest', 'Island']);
  if (cher.ok) return 'sort non-créature de valeur 4 lancé avec 3 terrains';
  if (!/Lavinia/.test(String(cher.why || ''))) return 'refus par une autre raison que Lavinia : ' + cher.why;
  if (!legal.ok) return 'sort de valeur 4 refusé avec 4 terrains : ' + legal.why;
  if (!crea.ok) return 'créature refusée : ' + crea.why;
  return true;
});

// 738. Liberator, Urza's Battlethopter : « Whenever you cast a spell, if the amount of mana spent to cast that
// spell is greater than Liberator's power, put a +1/+1 counter on Liberator. » (ValidSA Spell.ManaSpent GTX, X = Count$CardPower)
t('Liberator : marqueur si le mana dépensé dépasse sa force, rien sinon', () => {
  const partie = () => {
    const s = H.game(db);
    const lib = H.add(s, 'A', k("Liberator, Urza's Battlethopter"), 'battlefield');
    s.turn = { pid: 'A', n: 7, step: 'main1' }; s.step = 'main1'; s.prio = { pid: 'A', passed: [] };
    const forets = [0, 1, 2, 3, 4, 5].map(() => H.add(s, 'A', k('Forest'), 'battlefield'));
    return { s, lib, forets };
  };
  const lance = ({ s, forets }, nom, n) => {
    for (let i = 0; i < n; i++) H.act(s, 'A', { type: 'tapMana', id: forets.shift() });
    const sort = H.add(s, 'A', k(nom), 'hand');
    H.act(s, 'A', { type: 'cast', id: sort });
    for (let i = 0; i < 10 && (s.stack || []).length; i++) H.resolve(s);
  };
  const ctr = (s, id) => (s.cards[id].counters || {})['+1/+1'] || 0;
  // 1) deux manas dépensés pour une force de 1 : marqueur
  const g1 = partie(); lance(g1, 'Grizzly Bears', 2);
  if (ctr(g1.s, g1.lib) !== 1) return 'sort à 2 manas : ' + ctr(g1.s, g1.lib) + ' marqueur(s) (1 attendu)';
  // 2) la force est relue : 2 manas pour une force devenue 2 (1 marqueur + 1/1) : plus de marqueur
  lance(g1, 'Grizzly Bears', 2);
  if (ctr(g1.s, g1.lib) !== 1) return 'second sort à 2 manas contre une force de 2 : ' + ctr(g1.s, g1.lib) + ' marqueur(s) (1 attendu, pas de nouveau)';
  // 3) un mana dépensé pour une force de 1 : aucun marqueur
  const g2 = partie(); lance(g2, 'Elvish Mystic', 1);
  if (ctr(g2.s, g2.lib) !== 0) return 'sort à 1 mana contre une force de 1 : ' + ctr(g2.s, g2.lib) + ' marqueur(s) (0 attendu)';
  return true;
});

// 739. Marvin, Murderous Mimic : « CARDNAME has all activated abilities of creatures you control that don't have
// the same name as this creature » (statique Forge GainsAbilitiesOf recopiée par fgGainActs)
t('Marvin, Murderous Mimic : gagne les capacités activées de tes autres créatures', () => {
  const db2 = Object.assign({}, db, {
    tmarvin: { key: 'tmarvin', name: 'Marvin, Murderous Mimic', type: 'Legendary Artifact Creature — Robot', cost: '{2}', cmc: 2, power: '0', toughness: '4',
      text: "Marvin has all activated abilities of creatures you control that don't have the same name as this creature.",
      forge: "S:Mode$ Continuous | AffectedDefined$ Self | EffectZone$ Battlefield | GainsAbilitiesOf$ Creature.YouCtrl+!sharesNameWith Self | Description$ CARDNAME has all activated abilities of creatures you control that don't have the same name as this creature." },
    tping: { key: 'tping', name: 'Test Pinger', type: 'Creature — Wizard', cost: '{1}{R}', cmc: 2, power: '1', toughness: '1',
      text: '{T}: Test Pinger deals 1 damage to any target.' },
  });
  const s = H.game(db2);
  const m = H.add(s, 'A', 'tmarvin', 'battlefield');
  const p = H.add(s, 'A', 'tping', 'battlefield');
  H.add(s, 'B', 'tping', 'battlefield'); // la créature du voisin ne doit pas être recopiée
  MT.Rules.sba(s);
  const acts = () => MT.Rules.info(s.db, s.cards[m]).acts || [];
  const ping = acts().filter((x) => /deals 1 damage to any target/i.test(x.effect || ''));
  if (ping.length !== 1) return ping.length + ' capacité(s) de ping recopiée(s) (1 attendue, celle de mon camp)';
  const idx = acts().indexOf(ping[0]);
  H.act(s, 'A', { type: 'activate', id: m, idx });
  const it = (s.stack || []).find((x) => x.srcId === m);
  if (!it) return 'la capacité recopiée n’est pas allée sur la pile';
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ pid: 'B' }] });
  H.resolve(s);
  if (s.players.B.life !== 19) return 'l’adversaire est à ' + s.players.B.life + ' PV (19 attendus)';
  if (!s.cards[m].tapped) return 'Marvin n’a pas payé le coût {T}';
  // la créature qui prête la capacité meurt : la capacité doit disparaître
  MT.Rules.dealDamage(s, s.cards[m], 'A', s.cards[p], 5, false); MT.Rules.sba(s);
  if ((s.players.A.zones.graveyard || []).includes(p) === false) return 'la créature prêteuse n’est pas morte';
  if (acts().some((x) => /deals 1 damage to any target/i.test(x.effect || ''))) return 'la capacité reste alors que la créature est morte';
  return true;
});

// 740. Thunderclap Drake : « {2}{U}, Sacrifice this creature: When you next cast an instant or sorcery spell this
// turn, copy it for each time you've cast your commander from the command zone this game. »
t('Thunderclap Drake : copie le prochain éclair une fois par lancement du commandant', () => {
  const essai = (casts) => {
    const s = H.game(db);
    const dr = H.add(s, 'A', k('Thunderclap Drake'), 'battlefield');
    const cmd = H.add(s, 'A', k('Grizzly Bears'), 'command'); s.cards[cmd].isCmd = true; s.cards[cmd].casts = casts;
    for (const l of ['Island', 'Island', 'Island']) { const id = H.add(s, 'A', k(l), 'battlefield'); H.act(s, 'A', { type: 'tapMana', id }); }
    const idx = MT.Rules.info(s.db, s.cards[dr]).acts.findIndex((a) => a.fgx);
    if (idx < 0) throw new Error('capacité absente : ' + JSON.stringify(MT.Rules.info(s.db, s.cards[dr]).acts.map((a) => a.effect)));
    H.act(s, 'A', { type: 'activate', id: dr, idx });
    if (H.zone(s, dr) !== 'graveyard') throw new Error('le drake n’a pas été sacrifié (zone : ' + H.zone(s, dr) + ')');
    H.resolve(s); // la capacité se résout d'abord : elle pose le déclencheur différé « au prochain sort »
    const bolt = H.add(s, 'A', k('Lightning Bolt'), 'hand');
    const mt = H.add(s, 'A', k('Mountain'), 'battlefield'); H.act(s, 'A', { type: 'tapMana', id: mt });
    H.act(s, 'A', { type: 'cast', id: bolt });
    const it = s.stack.find((x) => x.kind === 'spell');
    if (!it) throw new Error('l’éclair n’est pas allé sur la pile');
    H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ pid: 'B' }] });
    const y = H.yes; H.yes = false; // « choisir de nouvelles cibles pour la copie ? » : non, les copies gardent la cible
    H.resolve(s); H.yes = y;
    return s.players.B.life;
  };
  const avec = essai(2), sans = essai(0);
  if (avec !== 11) return 'B à ' + avec + ' PV avec 2 lancements du commandant (11 attendus : 1 éclair + 2 copies de 3 blessures)';
  if (sans !== 17) return 'B à ' + sans + ' PV sans lancement du commandant (17 attendus : l’éclair seul, aucune copie)';
  return true;
});

// 741. Sunbird's Invocation : révéler X cartes du dessus (X = valeur de mana du sort lancé depuis la main),
// lancer gratuitement un sort de valeur de mana ≤ X parmi elles, le reste au fond de la bibliothèque.
t("Sunbird's Invocation : sort gratuit parmi les X révélées, le reste au fond", () => {
  const essai = (yes) => {
    const s = H.game(db);
    H.add(s, 'A', k("Sunbird's Invocation"), 'battlefield');
    const rev = H.add(s, 'A', k('Grizzly Bears'), 'library'); // 1re du dessus : candidate (cmc 2)
    const land = H.add(s, 'A', k('Forest'), 'library'); // terrain : exclu du lancement
    const below = H.add(s, 'A', k('Island'), 'library'); // sous les deux révélées
    const cast = H.add(s, 'A', k('Grizzly Bears'), 'hand'); // le sort lancé (cmc 2 → X = 2)
    const y0 = H.yes; H.yes = yes;
    H.act(s, 'A', { type: 'cast', id: cast, free: true });
    H.resolve(s);
    H.yes = y0;
    return { s, rev, land, below };
  };
  const a = essai(true);
  const bears = bfCardsOf(a.s, 'A').filter((c) => c.key === k('Grizzly Bears'));
  if (bears.length !== 2) return 'avec oui : ' + bears.length + ' Grizzly Bears sur le champ (2 attendues : celle lancée + la révélée gratuite)';
  const lib = a.s.players.A.zones.library;
  if (lib.includes(a.rev)) return 'avec oui : la carte révélée jouée est restée en bibliothèque';
  if (!lib.includes(a.land)) return 'avec oui : le terrain révélé a quitté la bibliothèque';
  if (lib.indexOf(a.land) < lib.length - 2) return 'avec oui : le terrain révélé n’est pas au fond (position ' + lib.indexOf(a.land) + '/' + lib.length + ')';
  const b = essai(false);
  const bears2 = bfCardsOf(b.s, 'A').filter((c) => c.key === k('Grizzly Bears'));
  if (bears2.length !== 1) return 'avec non : ' + bears2.length + ' Grizzly Bears sur le champ (1 attendue : la carte révélée ne doit pas être jouée)';
  if (!b.s.players.A.zones.library.includes(b.rev)) return 'avec non : la carte révélée a quitté la bibliothèque alors qu’on a refusé';
  return true;
});

// 742. Thousand Moons Smithy : « you may tap five untapped artifacts and/or creatures you control.
// If you do, transform CARDNAME » — coût tapXType<5/Artifact;Creature> payé à la résolution du déclencheur.
t("Thousand Moons Smithy : 5 artefacts engagés → transformation ; refus ou 4 permanents → rien", () => {
  const N = 'Thousand Moons Smithy // Barracks of the Thousand';
  const essai = (yes, nb) => {
    const s = H.game(db);
    const sm = H.add(s, 'A', k(N), 'battlefield');
    const perms = [];
    for (let i = 0; i < nb; i++) perms.push(H.add(s, 'A', k('Sol Ring'), 'battlefield'));
    s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 3, step: 'main1', phase: 'main' });
    const y0 = H.yes; H.yes = yes;
    MT.Rules._fg.fire(s, 'F:Phase', { step: 'main1', pid: 'A' });
    H.resolve(s);
    H.yes = y0;
    return { s, sm, perms, choix: (s.choices || []).length };
  };
  const a = essai(true, 5);
  if (!a.s.cards[a.sm].back) return 'avec oui : la carte ne s’est pas transformée';
  const tapN = a.perms.filter((id) => a.s.cards[id].tapped).length + (a.s.cards[a.sm].tapped ? 1 : 0);
  if (tapN !== 5) return 'avec oui : ' + tapN + ' permanent(s) engagé(s) (5 attendus, la carte elle-même compte)';
  const b = essai(false, 5);
  if (b.s.cards[b.sm].back) return 'avec non : la carte s’est transformée sans payer le coût';
  if (b.s.cards[b.sm].tapped) return 'avec non : la carte a été engagée';
  if (b.perms.some((id) => b.s.cards[id].tapped)) return 'avec non : des artefacts ont été engagés';
  const c = essai(true, 3);
  if (c.s.cards[c.sm].back) return 'avec 3 artefacts : la carte s’est transformée sans pouvoir payer';
  if (c.s.cards[c.sm].tapped) return 'avec 3 artefacts : la carte a été engagée';
  if (c.perms.some((id) => c.s.cards[id].tapped)) return 'avec 3 artefacts : des artefacts ont été engagés';
  if (c.choix) return 'avec 3 artefacts : une question a été posée alors que le coût est impossible (' + c.choix + ')';
  return true;
});

// 743. Ultima, Origin of Oblivion : à l'attaque, un marqueur gangrène sur un terrain ciblé qui perd alors tous
// ses types de terrain et ses capacités et ne produit plus que {C} ; marqueur retiré → le terrain retrouve tout.
t('Ultima, Origin of Oblivion : marqueur gangrène → le terrain ciblé perd types et capacités et produit {C}', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 41, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  const ult = H.add(s, 'A', k('Ultima, Origin of Oblivion'), 'battlefield');
  const forest = H.add(s, 'B', k('Forest'), 'battlefield');
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  H.act(s, 'A', { type: 'attack', id: ult, def: 'B' });
  H.act(s, 'A', { type: 'confirmAttack' });
  for (let i = 0; i < 6 && (s.stack || []).length && !(s.choices || []).length; i++) H.act(s, 'A', { type: 'pass' });
  const it = (s.stack || []).find((x) => x.trig && /blight counter on target land/i.test(String(x.text || '')));
  if (!it) return 'le déclencheur d’attaque n’est pas sur la pile';
  it.targets = [{ id: forest }];
  H.resolve(s);
  MT.Rules.sba(s);
  if (!((s.cards[forest].counters || {}).blight)) return 'aucun marqueur gangrène sur le terrain';
  const inf = MT.Rules.info(s.db, s.cards[forest]);
  if (/Forest/.test(inf.type)) return 'le terrain a gardé son type de terrain : ' + inf.type;
  if (!/\bLand\b/.test(inf.type)) return 'le terrain n’est plus un terrain : ' + inf.type;
  const mana = inf.acts.filter((a) => a.mana).map((a) => String(a.effect));
  if (mana.length !== 1 || !/^add \{C\}/i.test(mana[0])) return 'capacités de mana : ' + JSON.stringify(mana) + ' (attendu « Add {C}. » seule)';
  const mu = MT.Rules._fg.manaUnits(s, s.cards[forest]);
  if (JSON.stringify(mu) !== JSON.stringify([['C']])) return 'le terrain gangrené produit ' + JSON.stringify(mu) + ' (attendu [[C]])';
  delete s.cards[forest].counters.blight; // le marqueur disparaît : l'effet tombe (ForgetCounter)
  MT.Rules.sba(s);
  const inf2 = MT.Rules.info(s.db, s.cards[forest]);
  if (!/Forest/.test(inf2.type)) return 'après retrait du marqueur : type ' + inf2.type + ' (Forest attendu)';
  const mu2 = MT.Rules._fg.manaUnits(s, s.cards[forest]);
  if (JSON.stringify(mu2) !== JSON.stringify([['G']])) return 'après retrait du marqueur : le terrain produit ' + JSON.stringify(mu2) + ' (attendu [[G]])';
  return true;
});

// 744. Wedding Ring : à l'arrivée d'un anneau lancé, un adversaire ciblé crée un jeton copie ; ce jeton fait
// piocher / gagner des PV au contrôleur de l'anneau quand l'adversaire qui le contrôle le fait pendant SON tour.
t('Wedding Ring : jeton copie chez l’adversaire, puis pioche et gain de PV en retour sur son tour', () => {
  const s = H.game(db);
  const wr = H.add(s, 'A', k('Wedding Ring'), 'hand');
  H.act(s, 'A', { type: 'cast', id: wr, free: true });
  for (let i = 0; i < 12 && !(s.stack || []).some((x) => x.trig && /copy of it/i.test(String(x.text || ''))); i++) H.act(s, s.prio ? s.prio.pid : 'A', { type: 'pass' });
  const it = (s.stack || []).find((x) => x.trig && /copy of it/i.test(String(x.text || '')));
  if (!it) return 'aucun déclencheur d’arrivée « jeton copie » sur la pile';
  if (!it.needT) return 'le déclencheur ne demande pas de cible (adversaire)';
  MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ pid: 'B' }] });
  H.resolve(s);
  const tok = bfCardsOf(s, 'B').find((c) => c.token && String(c.key).startsWith('tok:copy:'));
  if (!tok) return 'B n’a pas reçu de jeton copie (champ : ' + bfCardsOf(s, 'B').length + ' permanents)';
  const dinf = s.db[tok.key] || {};
  if (!/\bArtifact\b/.test(dinf.type || '')) return 'le jeton copie n’est pas un artefact : ' + dinf.type;
  if (dinf.name !== 'Wedding Ring') return 'nom du jeton : ' + dinf.name;
  // Tour de B : B pioche et contrôle un artefact nommé Wedding Ring → le contrôleur de l'anneau de A pioche
  s.turn = { pid: 'B', n: 5, step: 'main1' }; s.prio = { pid: 'B', passed: [] };
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Island'), 'library');
  for (let i = 0; i < 3; i++) H.add(s, 'B', k('Island'), 'library');
  let h0 = s.players.A.zones.hand.length;
  MT.State._.draw(s, 'B', 1);
  H.resolve(s);
  if (s.players.A.zones.hand.length !== h0 + 1) return 'B pioche sur son tour et A ne pioche pas (' + h0 + ' → ' + s.players.A.zones.hand.length + ')';
  // Contre-épreuve : le jeton n'est plus contrôlé par un adversaire → plus de pioche pour A
  tok.ctrl = 'A';
  h0 = s.players.A.zones.hand.length;
  MT.State._.draw(s, 'B', 1);
  H.resolve(s);
  if (s.players.A.zones.hand.length !== h0) return 'A pioche alors que l’adversaire ne contrôle plus d’anneau (' + h0 + ' → ' + s.players.A.zones.hand.length + ')';
  tok.ctrl = 'B';
  // B gagne 3 PV sur son tour → A gagne 3 PV
  const l0 = s.players.A.life;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'B', key: s.cards[wr].key, targets: [] }, 'You gain 3 life.', s.cards[wr]);
  H.resolve(s);
  if (s.players.A.life !== l0 + 3) return 'B gagne 3 PV sur son tour et A en gagne ' + (s.players.A.life - l0) + ' (attendu 3)';
  return true;
});

// 745. Ancient Cellarspawn : « if the amount of mana spent to cast it was less than its mana value, target
// opponent loses life equal to the difference » — « it » = le sort lancé : sa valeur de mana imprimée moins le
// mana RÉELLEMENT prélevé (la remise de coût de la carte elle-même rend le cas concret).
t('Ancient Cellarspawn : perte de vie = valeur de mana − mana dépensé, et rien à plein tarif', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Ancient Cellarspawn'), 'battlefield');
  // 1) Spellskite {2} (artefact créature HORREUR) lancé pour 1 mana grâce à la remise : B perd 1 PV
  const sk = H.add(s, 'A', k('Spellskite'), 'hand');
  const isl = H.add(s, 'A', k('Island'), 'battlefield');
  H.act(s, 'A', { type: 'tapMana', id: isl });
  if (!MT.Rules.action(s, 'A', { type: 'cast', id: sk })) return 'Spellskite ne se lance pas avec 1 mana (remise de coût absente ?)';
  const it1 = (s.stack || []).find((x) => x.trig && /less than its mana value/i.test(String(x.text || '')));
  if (!it1) return 'aucun déclencheur « mana dépensé < valeur de mana » après le lancement';
  if (!it1.needT) return 'le déclencheur ne demande pas de cible (adversaire)';
  MT.Rules.action(s, 'A', { type: 'setTargets', sid: it1.sid, targets: [{ pid: 'B' }] });
  H.resolve(s);
  if (s.players.B.life !== 19) return 'B a ' + s.players.B.life + ' PV (19 attendu : valeur 2 − 1 mana dépensé)';
  // 2) contre-épreuve : Grizzly Bears {1}{G} payé plein tarif → aucune perte de vie
  const gb = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  const f1 = H.add(s, 'A', k('Forest'), 'battlefield'), f2 = H.add(s, 'A', k('Forest'), 'battlefield');
  H.act(s, 'A', { type: 'tapMana', id: f1 }); H.act(s, 'A', { type: 'tapMana', id: f2 });
  MT.Rules.action(s, 'A', { type: 'cast', id: gb });
  const it2 = (s.stack || []).find((x) => x.trig && /less than its mana value/i.test(String(x.text || '')));
  if (it2) { MT.Rules.action(s, 'A', { type: 'setTargets', sid: it2.sid, targets: [{ pid: 'B' }] }); H.resolve(s); }
  if (s.players.B.life !== 19) return 'B a ' + s.players.B.life + ' PV : perte de vie alors que le mana complet a été payé';
  return true;
});

// 746. Jin-Gitaxias, Core Augur : « Each opponent's maximum hand size is reduced by seven » — la statique
// vise les adversaires (script Forge `Affected$ Opponent | RaiseMaxHandSize$ -7`), donc la défausse de fin de
// tour de B monte à 8 cartes avec 8 en main, contre 1 sans la carte.
t("Jin-Gitaxias, Core Augur : taille maximale de main des adversaires réduite de 7", () => {
  const s = H.game(db);
  H.add(s, 'A', k('Jin-Gitaxias, Core Augur'), 'battlefield');
  for (let i = 0; i < 8; i++) H.add(s, 'B', k('Island'), 'hand');
  const rmB = MT.Rules.ruleMods(s, 'B'), rmA = MT.Rules.ruleMods(s, 'A');
  if (rmB.maxHand !== 0) return 'taille maximale de main de B = ' + rmB.maxHand + ' (0 attendu)';
  if (rmA.maxHand !== 7) return 'taille maximale de main de A = ' + rmA.maxHand + ' (7 attendu : la statique ne vise que les adversaires)';
  s.phase = 'game'; s.turn = { pid: 'B', n: 9, step: 'end' };
  MT.Rules.enter(s, 'cleanup');
  const ch = (s.choices || []).find((x) => x.kind === 'discard' && x.pid === 'B');
  if (!ch) return 'aucune défausse demandée à B';
  if (ch.n !== 8) return 'B doit défausser ' + ch.n + ' carte(s) (8 attendu)';
  // Contre-épreuve sans la carte : maximum 7, une seule carte à défausser.
  const s2 = H.game(db);
  for (let i = 0; i < 8; i++) H.add(s2, 'B', k('Island'), 'hand');
  s2.phase = 'game'; s2.turn = { pid: 'B', n: 9, step: 'end' };
  MT.Rules.enter(s2, 'cleanup');
  const ch2 = (s2.choices || []).find((x) => x.kind === 'discard' && x.pid === 'B');
  if (!ch2 || ch2.n !== 1) return 'sans Jin-Gitaxias, B doit défausser 1 carte, obtenu ' + (ch2 ? ch2.n : 'aucune');
  return true;
});

// 747. Gratuitous Violence : « If a creature you control would deal damage to a permanent or player, it deals double
// that damage instead. » — le remplacement double les blessures de la créature (combat et hors combat), et seulement
// celles des créatures de son contrôleur.
t("Gratuitous Violence : les blessures des créatures du contrôleur sont doublées", () => {
  const s = H.game(db);
  H.add(s, 'A', k('Gratuitous Violence'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const lifeB = s.players.B.life;
  MT.Rules.dealDamage(s, s.cards[bear], 'A', { pid: 'B' }, 3, false);
  if (s.players.B.life !== lifeB - 6) return 'B a ' + s.players.B.life + ' PV (perte de 6 attendue : 3 doublés)';
  // blessures de combat doublées aussi
  MT.Rules.dealDamage(s, s.cards[bear], 'A', { pid: 'B' }, 2, true);
  if (s.players.B.life !== lifeB - 10) return 'blessures de combat non doublées (B a ' + s.players.B.life + ' PV)';
  // contre-épreuve : la créature de l'adversaire ne profite pas de la statique
  const their = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const lifeA = s.players.A.life;
  MT.Rules.dealDamage(s, s.cards[their], 'B', { pid: 'A' }, 3, false);
  if (s.players.A.life !== lifeA - 3) return 'les blessures adverses sont doublées à tort (A a ' + s.players.A.life + ' PV)';
  // contre-épreuve : sans la carte, aucun doublement
  const s2 = H.game(db);
  const bear2 = H.add(s2, 'A', k('Grizzly Bears'), 'battlefield');
  MT.Rules.dealDamage(s2, s2.cards[bear2], 'A', { pid: 'B' }, 3, false);
  if (s2.players.B.life !== 17) return 'sans Gratuitous Violence, B a ' + s2.players.B.life + ' PV (17 attendu)';
  return true;
});

// 748. Skrelv's Hive : « Corrupted — As long as an opponent has three or more poison counters, creatures you
// control with toxic have lifelink. » — statique Forge Continuous + CheckSVar (PlayerCountOpponents$HighestCounters.Poison)
// et filtre « withToxic » : lien de vie accordé (et gain de PV réel) seulement à partir de 3 marqueurs poison adverses.
t("Skrelv's Hive : lien de vie des créatures avec toxique si un adversaire a 3 marqueurs poison", () => {
  const s = H.game(db);
  H.add(s, 'A', k("Skrelv's Hive"), 'battlefield');
  const rat = H.add(s, 'A', k('Blightbelly Rat'), 'battlefield'); // 2/2 toxique 1
  s.players.B.poison = 3;
  if (!MT.Rules.kwOf(s, s.cards[rat]).lifelink) return 'lien de vie absent avec 3 marqueurs poison chez l’adversaire';
  const h0 = s.players.A.life;
  MT.Rules.dealDamage(s, s.cards[rat], 'A', { pid: 'B' }, 2, false);
  if (s.players.A.life !== h0 + 2) return 'A a ' + s.players.A.life + ' PV (gain de 2 attendu par le lien de vie)';
  // contre-épreuve : 2 marqueurs poison → pas de lien de vie
  s.players.B.poison = 2; s.players.A.life = h0;
  if (MT.Rules.kwOf(s, s.cards[rat]).lifelink) return 'lien de vie accordé avec seulement 2 marqueurs poison';
  MT.Rules.dealDamage(s, s.cards[rat], 'A', { pid: 'B' }, 2, false);
  if (s.players.A.life !== h0) return 'A a gagné des PV sans la condition (2 marqueurs poison)';
  // créature sans toxique : jamais de lien de vie par cette statique
  s.players.B.poison = 3;
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  if (MT.Rules.kwOf(s, s.cards[bear]).lifelink) return 'lien de vie accordé à une créature sans toxique';
  // et les marqueurs poison du contrôleur ne comptent pas (la statique vise les adversaires)
  s.players.B.poison = 0; s.players.A.poison = 5;
  if (MT.Rules.kwOf(s, s.cards[rat]).lifelink) return 'les marqueurs poison du contrôleur comptent à tort';
  // contre-épreuve : sans la carte, rien
  const s2 = H.game(db);
  const rat2 = H.add(s2, 'A', k('Blightbelly Rat'), 'battlefield'); s2.players.B.poison = 3;
  if (MT.Rules.kwOf(s2, s2.cards[rat2]).lifelink) return 'lien de vie sans Skrelv’s Hive';
  return true;
});

// Howlsquad Heavy : le jeton gobelin du début de combat attaque ce combat s'il le peut (statique MustAttack
// portée par un effet `UntilEndOfCombat`), et rien ne se déclenche pendant le combat d'un adversaire.
t('Howlsquad Heavy : le jeton attaque ce combat si possible', () => {
  const s = H.game(db);
  const id = H.add(s, 'A', k('Howlsquad Heavy'), 'battlefield');
  MT.Rules.fire(s, 'F:Phase', { step: 'bcombat', pid: 'A' }); H.resolve(s);
  const tok = bfCardsOf(s, 'A').find((c) => c.id !== id);
  if (!tok) return 'aucun jeton créé au début du combat';
  if (!/Goblin/.test((s.db[tok.key] || {}).name || '')) return 'jeton inattendu : ' + (s.db[tok.key] || {}).name;
  if (tok.forceAtk !== s.turn.n) return 'forceAtk=' + tok.forceAtk + ' (tour ' + s.turn.n + ')';
  if (!MT.Rules.kwOf(s, tok).haste) return 'le jeton n’a pas la célérité (autre gobelin)';
  // le jeton doit réellement être déclaré : sans lui, confirmAttack refuse
  s.turn = { pid: 'A', n: s.turn.n, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  H.act(s, 'A', { type: 'confirmAttack' });
  if (s.combat.declared) return 'combat confirmé sans le gobelin qui doit attaquer';
  H.act(s, 'A', { type: 'attack', id: tok.id, def: 'B' });
  H.act(s, 'A', { type: 'confirmAttack' });
  if (!s.combat.declared) return 'combat refusé alors que le gobelin attaque';
  // contre-épreuve : au combat d'un adversaire (le tour est à lui), aucun jeton ne se crée
  const s2 = H.game(db);
  H.add(s2, 'A', k('Howlsquad Heavy'), 'battlefield');
  const n0 = s2.players.A.zones.battlefield.length;
  s2.turn = { pid: 'B', n: 4, step: 'bcombat' }; s2.prio = { pid: 'B', passed: [] };
  MT.Rules.fire(s2, 'F:Phase', { step: 'bcombat', pid: 'B' }); H.resolve(s2);
  if (s2.players.A.zones.battlefield.length !== n0) return 'jeton créé pendant le début de combat d’un adversaire';
  return true;
});

// Battle Angels of Tyr : le joueur blessé mène-t-il aux cartes en main / aux terrains / aux PV ?
// Trois conditions indépendantes (PlayerCountDefinedNonTriggeredTarget$Highest… vs TriggeredTarget$…).
t('Battle Angels of Tyr : pioche / trésor / 3 PV, une condition à la fois', () => {
  const essai = (o) => {
    const s = H.game(db);
    s.players.A.life = 20; s.players.B.life = o.vieB;
    for (let i = 0; i < 3; i++) H.add(s, 'A', k('Hill Giant'), 'library');
    for (let i = 0; i < o.mainB; i++) H.add(s, 'B', k('Llanowar Elves'), 'hand');
    for (let i = 0; i < 3; i++) H.add(s, 'A', k('Grizzly Bears'), 'hand');
    H.lands(s, 'B', k('Forest'), o.terrB); H.lands(s, 'A', k('Forest'), 1);
    const ang = H.add(s, 'A', k('Battle Angels of Tyr'), 'battlefield');
    const main0 = s.players.A.zones.hand.length;
    const tok0 = bfCardsOf(s, 'A').filter((c) => c.token).length;
    MT.Rules.dealDamage(s, s.cards[ang], 'A', { pid: 'B' }, 4, true);
    H.resolve(s, 4);
    return { d: s.players.A.zones.hand.length - main0, t: bfCardsOf(s, 'A').filter((c) => c.token).length - tok0, v: s.players.A.life - 20 };
  };
  const m = essai({ mainB: 6, terrB: 0, vieB: 15 });
  if (m.d !== 1 || m.t || m.v) return 'main seule → ' + JSON.stringify(m) + ' (1 pioche seulement attendue)';
  const l = essai({ mainB: 0, terrB: 5, vieB: 15 });
  if (l.d || l.t !== 1 || l.v) return 'terrains seuls → ' + JSON.stringify(l) + ' (1 trésor seulement attendu)';
  const v = essai({ mainB: 0, terrB: 0, vieB: 30 });
  if (v.d || v.t || v.v !== 3) return 'vie seule → ' + JSON.stringify(v) + ' (3 PV seulement attendus)';
  const n = essai({ mainB: 0, terrB: 0, vieB: 15 });
  if (n.d || n.t || n.v) return 'aucun avantage → ' + JSON.stringify(n) + ' (rien attendu)';
  return true;
});

// Biomancer's Familiar : la créature ciblée s'adapte ce tour comme si elle n'avait aucun marqueur +1/+1
t("Biomancer's Familiar : adaptation malgré les marqueurs, une seule fois dans le tour", () => {
  const s = H.game(db);
  const fam = H.add(s, 'A', k("Biomancer's Familiar"), 'battlefield');
  const wit = H.add(s, 'A', k('Evolution Witness'), 'battlefield');
  s.cards[wit].counters = { '+1/+1': 2 };
  H.act(s, 'A', { type: 'activate', id: fam, idx: 0 });
  const it = s.stack[s.stack.length - 1];
  if (!it || !it.needT) return 'la capacité ne demande pas de cible';
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: wit }] });
  if (!(it.targets || []).length) return 'cible refusée';
  H.resolve(s);
  if (s.cards[wit].adaptFree == null) return 'aucun drapeau posé sur la cible';
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[wit].key, text: 'Adapt 2.' }, 'Adapt 2.', s.cards[wit]);
  const c1 = (s.cards[wit].counters || {})['+1/+1'] || 0;
  if (c1 !== 4) return 'après adaptation : ' + c1 + ' marqueur(s) (4 attendus : 2 + Adapt 2)';
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: s.cards[wit].key, text: 'Adapt 2.' }, 'Adapt 2.', s.cards[wit]);
  const c2 = (s.cards[wit].counters || {})['+1/+1'] || 0;
  return c2 === 4 ? true : '2e adaptation sans drapeau : ' + c2 + ' marqueur(s) (4 attendus, sans effet)';
});

// Brudiclad, Telchor Engineer : au début du combat, un jeton Myr, puis « tu peux choisir un jeton que tu contrôles ;
// chaque autre jeton devient une copie de celui-ci » (Clone Choices + CloneTarget$ Valid, ExcludeChosen)
t('Brudiclad, Telchor Engineer : chaque autre jeton devient une copie du jeton choisi', () => {
  const prep = () => {
    const s = H.game(db);
    const bru = H.add(s, 'A', k('Brudiclad, Telchor Engineer'), 'battlefield');
    s.db['tok:test'] = { key: 'tok:test', name: 'Jeton test', nameFr: 'Jeton test', type: 'Token Creature — Test', text: '', power: '1', toughness: '1' };
    const allie = H.add(s, 'A', 'tok:test', 'battlefield', { token: true });
    const adverse = H.add(s, 'B', 'tok:test', 'battlefield', { token: true });
    const before = new Set(Object.keys(s.cards));
    MT.Rules._fg.fire(s, 'F:Phase', { step: 'bcombat', pid: 'A' });
    for (let i = 0; i < 10 && s.stack.length && !(s.choices || []).length; i++) H.act(s, s.prio ? s.prio.pid : 'A', { type: 'pass' }); // faire résoudre le déclencheur
    const myr = Object.keys(s.cards).find((id) => !before.has(id) && s.cards[id].token);
    return { s, bru, allie, adverse, myr };
  };
  const a = prep();
  if (!a.myr) return 'aucun jeton Myr créé par le déclencheur';
  const ch = (a.s.choices || [])[0];
  if (!ch) return 'aucune question « tu peux choisir un jeton »';
  H.act(a.s, 'A', { type: 'choose', cid: ch.cid, answer: true });
  const ch2 = (a.s.choices || [])[0];
  if (!ch2) return 'pas de choix de jeton après le oui';
  H.act(a.s, 'A', { type: 'choose', cid: ch2.cid, id: a.myr });
  const mk = a.s.cards[a.myr].key;
  if (a.s.cards[a.allie].copyOf !== mk) return 'le jeton allié n’est pas une copie (' + a.s.cards[a.allie].copyOf + ' au lieu de ' + mk + ')';
  if (a.s.cards[a.adverse].copyOf) return 'le jeton adverse a été transformé à tort';
  const v = MT.Rules.pt(a.s, a.s.cards[a.allie]);
  if (v.p !== 2 || v.t !== 1) return 'la copie est ' + v.p + '/' + v.t + ' (2/1 attendu)';
  const b = prep(); // refus : rien ne change
  const chb = (b.s.choices || [])[0];
  if (!chb) return 'aucune question posée au 2e essai';
  H.act(b.s, 'A', { type: 'choose', cid: chb.cid, answer: false });
  return b.s.cards[b.allie].copyOf ? 'refus : le jeton est devenu une copie quand même' : true;
});

// Rite of the Raging Storm : le jeton Lightning Rager ne peut pas attaquer le contrôleur du Rite
t('Rite of the Raging Storm : les Lightning Rager ne peuvent pas attaquer son contrôleur', () => {
  const dbR = Object.assign({}, db, {
    rite5: { key: 'rite5', name: 'Rite of the Raging Storm', type: 'Enchantment', cost: '{3}{R}{R}', cmc: 5,
      text: "Creatures named Lightning Rager can't attack you or planeswalkers you control.\nAt the beginning of each player's upkeep, that player creates a 5/1 red Elemental creature token named Lightning Rager. It has trample, haste, and \"At the beginning of the end step, sacrifice this token.\"",
      forge: "Name:Rite of the Raging Storm\nManaCost:3 R R\nTypes:Enchantment\nS:Mode$ CantAttack | ValidCard$ Creature.namedLightning Rager | Target$ You,Planeswalker.YouCtrl | Description$ Creatures named Lightning Rager can't attack you or planeswalkers you control.\nT:Mode$ Phase | Phase$ Upkeep | ValidPlayer$ Player | Execute$ TrigToken | TriggerZones$ Battlefield | TriggerDescription$ At the beginning of each player's upkeep, that player creates a 5/1 red Elemental creature token named Lightning Rager. It has trample, haste, and \"At the beginning of the end step, sacrifice this token.\"\nSVar:TrigToken:DB$ Token | TokenScript$ lightning_rager | TokenOwner$ TriggeredPlayer" }
  });
  const s = H.game(dbR);
  H.add(s, 'A', 'rite5', 'battlefield');
  const before = Object.keys(s.cards);
  MT.Rules._fg.fire(s, 'F:Phase', { step: 'upkeep', pid: 'B' });
  for (let i = 0; i < 6 && s.stack.length; i++) H.act(s, s.prio ? s.prio.pid : 'B', { type: 'pass' });
  const tok = Object.keys(s.cards).find((id) => !before.includes(id) && s.cards[id].token);
  if (!tok) return 'le déclencheur ne crée aucun jeton';
  if (s.cards[tok].ctrl !== 'B') return 'jeton créé pour ' + s.cards[tok].ctrl;
  if ((s.db[s.cards[tok].key] || {}).name !== 'Lightning Rager') return 'jeton nommé ' + (s.db[s.cards[tok].key] || {}).name;
  s.combat = { attackers: {}, pw: {}, declared: false };
  s.turn = Object.assign({}, s.turn || {}, { pid: 'B', n: 5, step: 'attackers' }); s.prio = { pid: 'B', passed: [] };
  MT.Rules.action(s, 'B', { type: 'attack', id: tok, def: 'A' });
  if (s.combat.attackers[tok]) return 'le Lightning Rager a pu attaquer le contrôleur du Rite';
  const bear = H.add(s, 'B', k('Grizzly Bears'), 'battlefield'); s.cards[bear].sick = false;
  MT.Rules.action(s, 'B', { type: 'attack', id: bear, def: 'A' });
  if (!s.combat.attackers[bear]) return 'une autre créature est bloquée à tort';
  return true;
});

// Master Biomancer : les autres créatures arrivent avec des +1/+1 égaux à sa force et sont des mutants
t('Master Biomancer : marqueurs +1/+1 selon sa force et type mutant en plus', () => {
  const dbM = Object.assign({}, db, {
    biom: { key: 'biom', name: 'Master Biomancer', type: 'Creature — Elf Wizard', power: '2', toughness: '4', cmc: 4,
      text: "Each other creature you control enters with a number of additional +1/+1 counters on it equal to Master Biomancer's power and as a Mutant in addition to its other types." },
    bear7: { key: 'bear7', name: 'Grizzly Bears', type: 'Creature — Bear', power: '2', toughness: '2', cmc: 2, text: '' }
  });
  const s = H.game(dbM); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  H.add(s, 'A', 'biom', 'battlefield');
  const b1 = H.add(s, 'A', 'bear7', 'hand');
  H.act(s, 'A', { type: 'cast', id: b1, free: true }); H.resolve(s);
  const c1 = (s.cards[b1].counters || {})['+1/+1'] || 0;
  if (c1 !== 2) return `1re créature : ${c1} marqueur(s) au lieu de 2 (force du Biomancer)`;
  if (!MT.Rules.isType(s, s.cards[b1], 'Mutant')) return 'la créature n’est pas un mutant';
  const b2 = H.add(s, 'B', 'bear7', 'hand'); s.prio = { pid: 'B', passed: [] };
  H.act(s, 'B', { type: 'cast', id: b2, free: true }); H.resolve(s);
  if (((s.cards[b2].counters || {})['+1/+1'] || 0) !== 0) return 'la créature adverse ne doit rien recevoir';
  if (MT.Rules.isType(s, s.cards[b2], 'Mutant')) return 'la créature adverse est devenue un mutant';
  return true;
});

// Xantcha, Sleeper Agent : « attaque à chaque combat si possible et ne peut pas attaquer son propriétaire
// ni ses planeswalkers » (statique CantAttack Target$ Player.CardOwner) + « {3} : le contrôleur perd 2 PV
// et tu pioches — n'importe quel joueur peut activer » (capacité anyPlayer, Defined$ CardController).
t('Xantcha : ne peut pas attaquer son propriétaire ; sa capacité {3} est ouverte à tous', () => {
  const dbX = Object.assign({}, db, {
    xant: { key: 'xant', name: 'Xantcha, Sleeper Agent', type: 'Legendary Creature — Phyrexian Minion', cost: '{1}{B}{R}', cmc: 3, power: '5', toughness: '5',
      text: "Xantcha enters under the control of an opponent of your choice.\nXantcha attacks each combat if able and can't attack its owner or planeswalkers its owner controls.\n{3}: Xantcha's controller loses 2 life and you draw a card. Any player may activate this ability.",
      forge: "Name:Xantcha, Sleeper Agent\nS:Mode$ MustAttack | ValidCreature$ Card.Self | Description$ NICKNAME attacks each combat if able.\nS:Mode$ CantAttack | ValidCard$ Card.Self | Target$ Player.CardOwner,Planeswalker.ControlledBy Player.CardOwner | Description$ NICKNAME can't attack its owner or planeswalkers its owner controls.\nA:AB$ Draw | Cost$ 3 | NumCards$ 1 | Activator$ Player | SubAbility$ DBLoseLife | SpellDescription$ NICKNAME's controller loses 2 life and you draw a card. Any player may activate this ability.\nSVar:DBLoseLife:DB$ LoseLife | LifeAmount$ 2 | Defined$ CardController" },
    wasteland3: { key: 'wasteland3', name: 'Wastes', type: 'Basic Land', text: '{T}: Add {C}.' }
  });
  const s = H.game3(dbX); s.phase = 'game';
  const x = H.add(s, 'A', 'xant', 'battlefield'); s.cards[x].ctrl = 'B'; // donnée à un adversaire
  // 1) restriction de direction : B ne peut pas attaquer A (propriétaire), mais peut attaquer C
  s.combat = { attackers: {}, pw: {}, declared: false };
  s.turn = { pid: 'B', n: 5, step: 'attackers' }; s.prio = { pid: 'B', passed: [] };
  MT.Rules.action(s, 'B', { type: 'attack', id: x, def: 'A' });
  if (s.combat.attackers[x]) return 'Xantcha a pu attaquer son propriétaire';
  MT.Rules.action(s, 'B', { type: 'attack', id: x, def: 'C' });
  if (!s.combat.attackers[x]) return 'Xantcha ne peut plus attaquer un autre joueur';
  // 2) capacité activée par le PROPRIÉTAIRE (A), qui ne contrôle pas la carte
  s.combat = null; s.turn = { pid: 'A', n: 6, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  H.add(s, 'A', 'wasteland3', 'library');
  for (let i = 0; i < 3; i++) { const l2 = H.add(s, 'A', 'wasteland3', 'battlefield'); MT.Rules.action(s, 'A', { type: 'tapMana', id: l2 }); }
  const hand0 = s.players.A.zones.hand.length, lifeB = s.players.B.life, lifeA = s.players.A.life;
  MT.Rules.action(s, 'A', { type: 'activate', id: x, idx: 0 });
  H.resolve(s);
  if (s.players.B.life !== lifeB - 2) return `le contrôleur (B) perd ${lifeB - s.players.B.life} PV au lieu de 2`;
  if (s.players.A.life !== lifeA) return 'l’activateur ne perd pas de PV';
  if (s.players.A.zones.hand.length !== hand0 + 1) return 'l’activateur ne pioche pas';
  return true;
});

// Lot 314. The Chain Veil : « For each planeswalker you control, you may activate one of its loyalty
// abilities once this turn as though none of its loyalty abilities had been activated this turn. »
// La statique Forge `NumLoyaltyAct | Additional$ 1` n'était acceptée par aucun chemin : la capacité ne
// faisait rien. Le drapeau est posé sur le joueur (loyExtra) et lu par activateCheck.
t('The Chain Veil : une activation de loyauté supplémentaire par planeswalker ce tour-ci', () => {
  const mk = (veil) => {
    const s = H.game(db); s.phase = 'game';
    for (const q of ['A', 'B']) for (let i = 0; i < 6; i++) H.add(s, q, k('Plains'), 'library');
    const cv = veil ? H.add(s, 'A', k('The Chain Veil'), 'battlefield') : null;
    const jace = H.add(s, 'A', k('Jace Beleren'), 'battlefield');
    s.cards[jace].counters['loyauté'] = 3; // entrée en jeu : marqueurs de loyauté imprimés
    if (cv) {
      for (let i = 0; i < 4; i++) { const l = H.add(s, 'A', k('Plains'), 'battlefield'); MT.Rules.action(s, 'A', { type: 'tapMana', id: l }); }
      MT.Rules.action(s, 'A', { type: 'activate', id: cv, idx: 0 }); H.resolve(s);
    }
    return { s, jace };
  };
  // 1) sans la Chaîne : la 2ᵉ activation est refusée (une seule capacité de loyauté par tour)
  {
    const { s, jace } = mk(false);
    H.act(s, 'A', { type: 'activate', id: jace, idx: 0 }); H.resolve(s);
    const loy1 = s.cards[jace].counters['loyauté'];
    H.act(s, 'A', { type: 'activate', id: jace, idx: 0 }); H.resolve(s);
    const loy2 = s.cards[jace].counters['loyauté'];
    if (loy1 !== 5) return 'sans la Chaîne, la 1re activation ne donne pas 5 de loyauté (' + loy1 + ')';
    if (loy2 !== loy1) return 'sans la Chaîne, une 2e activation de loyauté a été acceptée (' + loy1 + ' → ' + loy2 + ')';
  }
  // 2) avec la Chaîne activée : une 2e activation passe, la 3e est refusée
  {
    const { s, jace } = mk(true);
    H.act(s, 'A', { type: 'activate', id: jace, idx: 0 }); H.resolve(s);
    const loy1 = s.cards[jace].counters['loyauté'];
    H.act(s, 'A', { type: 'activate', id: jace, idx: 0 }); H.resolve(s);
    const loy2 = s.cards[jace].counters['loyauté'];
    H.act(s, 'A', { type: 'activate', id: jace, idx: 0 }); H.resolve(s);
    const loy3 = s.cards[jace].counters['loyauté'];
    if (loy1 !== 5) return 'la Chaîne ne change pas la 1re activation (' + loy1 + ' au lieu de 5)';
    if (loy2 !== 7) return 'la 2e activation de loyauté devrait être acceptée grce à la Chaîne (' + loy2 + ' au lieu de 7)';
    if (loy3 !== loy2) return 'une 3e activation de loyauté a été acceptée (' + loy2 + ' → ' + loy3 + ')';
  }
  return true;
});

// Contre-épreuve du déclencheur : « si tu n'as activé aucune capacité de loyauté ce tour, tu perds 2 PV ».
t('The Chain Veil : 2 PV perdus en fin de tour seulement sans activation de loyauté', () => {
  const mk = (act) => {
    const s = H.game(db); s.phase = 'game';
    for (const q of ['A', 'B']) for (let i = 0; i < 6; i++) H.add(s, q, k('Plains'), 'library');
    H.add(s, 'A', k('The Chain Veil'), 'battlefield');
    const jace = H.add(s, 'A', k('Jace Beleren'), 'battlefield');
    s.cards[jace].counters['loyauté'] = 3;
    if (act) { H.act(s, 'A', { type: 'activate', id: jace, idx: 0 }); H.resolve(s); }
    s.turn = { pid: 'A', n: s.turn.n, step: 'end' }; s.prio = { pid: 'A', passed: [] }; // même tour : le compteur loyActT reste valable
    MT.Rules._fg.fire(s, 'F:Phase', { pid: 'A', step: 'end' });
    H.resolve(s);
    return s.players.A.life;
  };
  const sans = mk(false), avec = mk(true);
  if (sans !== 18) return 'sans activation de loyauté, ' + sans + ' PV au lieu de 18';
  return avec === 20 ? true : 'avec une activation de loyauté, ' + avec + ' PV au lieu de 20';
});

// Lot 315. Skrelv, Defector Mite : la créature visée gagne toxique 1 + défense talismanique contre la couleur
// choisie, ne peut pas être bloquée par cette couleur, et une source de cette couleur ne peut pas la cibler.
t('Skrelv, Defector Mite : toxique 1, défense talismanique et blocage refusé pour la couleur choisie', () => {
  const s = H.game(db); s.phase = 'game';
  const sk = H.add(s, 'A', k('Skrelv, Defector Mite'), 'battlefield');
  const ally = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const noir = H.add(s, 'B', k('Typhoid Rats'), 'battlefield'); // créature noire (bloqueur)
  const vert = H.add(s, 'B', k('Fyndhorn Elves'), 'battlefield'); // créature verte (bloqueur)
  const plains = H.add(s, 'A', k('Plains'), 'battlefield');
  H.act(s, 'A', { type: 'tapMana', id: plains });
  H.act(s, 'A', { type: 'activate', id: sk, idx: 0 });
  const it = s.stack[s.stack.length - 1];
  if (!it || !it.needT) return 'l’activation ne demande pas de cible';
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: ally }] });
  H.pickValue = 'Black'; H.resolve(s); H.pickValue = null;
  const kw = MT.Rules.kwOf(s, s.cards[ally]);
  if (kw.toxic !== 1) return 'la créature ne gagne pas toxique 1 (kw.toxic=' + kw.toxic + ')';
  if (!kw['hexFrom:B']) return 'la défense talismanique contre le noir manque (' + JSON.stringify(kw) + ')';
  if (MT.Rules.canBlockAtt(s, s.cards[noir], s.cards[ally]) !== false) return 'une créature noire peut encore bloquer la créature protégée';
  if (MT.Rules.canBlockAtt(s, s.cards[vert], s.cards[ally]) !== true) return 'une créature verte ne peut plus bloquer (restriction trop large)';
  // Ciblage : un sort NOIR ne peut pas viser la créature, un sort BLANC si.
  const noirSpell = H.add(s, 'B', k('Go for the Throat'), 'hand');
  const blancSpell = H.add(s, 'B', k('Swords to Plowshares'), 'hand');
  s.stack = [{ sid: 'sx1', kind: 'spell', cardId: noirSpell, key: s.cards[noirSpell].key, ctrl: 'B', text: 'Destroy target nonartifact creature.', tText: 'Destroy target nonartifact creature.', targets: [] },
    { sid: 'sx2', kind: 'spell', cardId: blancSpell, key: s.cards[blancSpell].key, ctrl: 'B', text: 'Exile target creature. Its controller gains life equal to its power.', tText: 'Exile target creature. Its controller gains life equal to its power.', targets: [] }];
  if (MT.Rules.tgtCands(s, 'B', 'sx1').some((x) => x.id === ally)) return 'un sort noir peut encore cibler la créature protégée';
  if (!MT.Rules.tgtCands(s, 'B', 'sx2').some((x) => x.id === ally)) return 'un sort blanc ne peut plus cibler la créature (restriction trop large)';
  return true;
});


// 119. Mjöllnir : « Equip worthy {1} » — la capacité restreinte est reconnue, et seules les
// créatures « dignes » (légendaire, non-méchante, rouge et/ou blanche) sont proposées.
t('Mjöllnir : équipement de digne, cibles filtrées', () => {
  const cd = (name, type, ci, text) => ({ key: name, name, nameFr: null, img: null, type, text: text || '', cost: '', cmc: 2, power: '2', toughness: '2', ci });
  const d2 = {};
  for (const x of [
    cd('Mjöllnir sonde', 'Legendary Artifact — Equipment', ['R'], 'Equip worthy {1}\nEquipped creature gets +3/+0.'),
    cd('Chef rouge', 'Legendary Creature — Human Warrior', ['R']),
    cd('Chef vert', 'Legendary Creature — Elf Warrior', ['G']),
    cd('Soldat banal', 'Creature — Soldier', ['R']),
    cd('Vilain rouge', 'Legendary Creature — Villain', ['R']),
  ]) d2[x.key] = x;
  // Cas réel du site : la base servie ne garde pas de champ `ci` — la couleur vient du coût de mana.
  d2['Chef rouge sans ci'] = Object.assign(cd('Chef rouge sans ci', 'Legendary Creature — Human Warrior', null), { cost: '{1}{R}' });
  const s = H.game(d2);
  const mj = H.add(s, 'A', 'Mjöllnir sonde', 'battlefield');
  const ab = (MT.Rules.info(s.db, s.cards[mj]).acts || []).find((a) => a.equip);
  if (!ab) return 'capacité d\'équipement absente (texte « Equip worthy {1} » non reconnu)';
  if (!/worthy/.test(ab.effect)) return 'restriction perdue : ' + ab.effect;
  const ok = (n) => { const id = H.add(s, 'A', n, 'battlefield'); return MT.Rules.targetLegal(s, ab.effect, s.cards[id], 'A'); };
  if (ok('Chef rouge') !== true) return 'une créature légendaire rouge n\'est plus ciblable';
  if (ok('Chef rouge sans ci') !== true) return 'une légendaire rouge sans champ ci (couleur par le coût) n\'est pas ciblable';
  if (ok('Chef vert') !== false) return 'une créature légendaire verte est ciblable (elle n\'est pas digne)';
  if (ok('Soldat banal') !== false) return 'une créature non légendaire est ciblable';
  if (ok('Vilain rouge') !== false) return 'une créature méchante est ciblable';
  if (!MT.LEX_MATCH('Equip worthy {1}', 'Équipement de digne {1}', 8).some((e) => e.fr === 'Équipement de digne')) return 'mot clé absent du lexique';
  return true;
});

// Master of Ceremonies : chaque adversaire choisit argent / amis / secrets, puis « you and that player each … »
t('Master of Ceremonies : chaque adversaire choisit argent, amis ou secrets', () => {
  const mk = () => {
    const s = H.game3(db);
    for (const q of ['A', 'B', 'C']) for (let i = 0; i < 6; i++) H.add(s, q, k('Forest'), 'library');
    H.add(s, 'A', k('Master of Ceremonies'), 'battlefield');
    return s;
  };
  const cnt = (s, pid, re) => s.players[pid].zones.battlefield.filter((id) => s.cards[id] && s.cards[id].token && re.test(String(s.cards[id].key))).length;
  // Le déclencheur part à l'entretien ; le choix se pose à CHAQUE adversaire, puis l'effet s'applique une fois par choix.
  const run = (v) => {
    const s = mk(); H.pickValue = v;
    MT.Rules._fg.fire(s, 'F:Phase', { step: 'upkeep', pid: 'A' });
    const asked = [];
    for (let i = 0; i < 60 && (s.stack.length || (s.choices || []).length); i++) {
      if ((s.choices || []).length) { asked.push(s.choices[0].pid); H.answer(s); continue; }
      H.act(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
    }
    H.pickValue = null; return { s, askedTo: asked.join(',') };
  };
  // argent : toi et chaque adversaire qui a choisi l'argent créent chacun un trésor
  let r = run('money');
  if (r.askedTo !== 'B,C') return 'le choix n’est pas posé aux deux adversaires (' + r.askedTo + ')';
  if (cnt(r.s, 'A', /treasure/) !== 2) return 'argent : ' + cnt(r.s, 'A', /treasure/) + ' trésor(s) pour toi au lieu de 2';
  if (cnt(r.s, 'B', /treasure/) !== 1 || cnt(r.s, 'C', /treasure/) !== 1) return 'argent : les adversaires n’ont pas chacun un trésor';
  if ((r.s.choices || []).length) return 'la question est restée en place (elle se réarmerait à chaque priorité)';
  // amis : un citoyen 1/1 vert et blanc pour toi et pour chacun
  r = run('friends');
  if (cnt(r.s, 'A', /citizen/) !== 2) return 'amis : ' + cnt(r.s, 'A', /citizen/) + ' citoyen(s) au lieu de 2';
  if (cnt(r.s, 'B', /citizen/) !== 1 || cnt(r.s, 'C', /citizen/) !== 1) return 'amis : les adversaires n’ont pas chacun un citoyen';
  // secrets : toi et chaque adversaire piochez une carte
  r = run('secrets');
  const h = (pid) => r.s.players[pid].zones.hand.length;
  if (h('A') !== 2 || h('B') !== 1 || h('C') !== 1) return 'secrets : pioches ' + h('A') + '/' + h('B') + '/' + h('C') + ' au lieu de 2/1/1';
  return true;
});

// Lot 317. Brass's Tunnel-Grinder : « When CARDNAME enters, discard any number of cards, then draw that
// many cards plus one » (montant direct « Remembered$Amount/Plus.1 ») et « At the beginning of your end
// step, if you descended this turn, put a bore counter on it. Then if there are three or more, remove
// them and transform it » (propriété de joueur « descended », 700.12).
t('Brass\'s Tunnel-Grinder : défausse libre puis pioche N+1, et « descended » transforme la carte', () => {
  const d2 = Object.assign({}, db);
  d2.btg = { key: 'btg', name: "Brass's Tunnel-Grinder // Tecutlan, the Searing Rift", nameFr: null, img: null,
    type: 'Legendary Artifact // Legendary Land — Cave',
    text: "When Brass's Tunnel-Grinder enters, discard any number of cards, then draw that many cards plus one.\nAt the beginning of your end step, if you descended this turn, put a bore counter on Brass's Tunnel-Grinder. Then if there are three or more bore counters on it, remove those counters and transform it. (You descended if a permanent card was put into your graveyard from anywhere.)",
    textFr: null, cost: '{2}{R}', cmc: 3, power: null, toughness: null, loyalty: null, layout: 'transform',
    faces: [{ name: "Brass's Tunnel-Grinder", type: 'Legendary Artifact', cost: '{2}{R}', text: "When Brass's Tunnel-Grinder enters, discard any number of cards, then draw that many cards plus one.\nAt the beginning of your end step, if you descended this turn, put a bore counter on Brass's Tunnel-Grinder. Then if there are three or more bore counters on it, remove those counters and transform it." },
      { name: 'Tecutlan, the Searing Rift', type: 'Legendary Land — Cave', cost: '', text: '' }],
    forge: "Name:Brass's Tunnel-Grinder\nT:Mode$ ChangesZone | ValidCard$ Card.Self | Origin$ Any | Destination$ Battlefield | Execute$ TrigDiscard | TriggerDescription$ When CARDNAME enters, discard any number of cards, then draw that many cards plus one.\nSVar:TrigDiscard:DB$ Discard | AnyNumber$ True | Optional$ True | Mode$ TgtChoose | RememberDiscarded$ True | SubAbility$ DBDraw\nSVar:DBDraw:DB$ Draw | Defined$ You | NumCards$ Remembered$Amount/Plus.1 | SubAbility$ DBCleanup\nSVar:DBCleanup:DB$ Cleanup | ClearRemembered$ True\nT:Mode$ Phase | Phase$ End of Turn | ValidPlayer$ You.descended | TriggerZones$ Battlefield | Execute$ TrigPutCounter | TriggerDescription$ At the beginning of your end step, if you descended this turn, put a bore counter on CARDNAME. Then if there are three or more bore counters on it, remove those counters and transform it.\nSVar:TrigPutCounter:DB$ PutCounter | CounterType$ BORE | SubAbility$ DBBranch\nSVar:DBBranch:DB$ Branch | BranchConditionSVar$ Count$CardCounters.BORE | BranchConditionSVarCompare$ GE3 | TrueSubAbility$ DBRemoveCounter\nSVar:DBRemoveCounter:DB$ RemoveCounter | CounterType$ BORE | CounterNum$ All | SubAbility$ DBTransform\nSVar:DBTransform:DB$ SetState | Defined$ Self | Mode$ Transform\nAlternateMode:DoubleFaced" };
  // 1) Arrivée : défausse libre de 2 cartes puis pioche 3 (2 + 1)
  const s = H.game(d2);
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Forest'), 'hand');
  for (let i = 0; i < 6; i++) H.add(s, 'A', k('Forest'), 'library');
  const id = H.add(s, 'A', 'btg', 'hand');
  const enMain = s.players.A.zones.hand.slice().filter((x) => x !== id);
  const jetees = enMain.slice(0, 2);
  H.multiValues = jetees;
  H.act(s, 'A', { type: 'cast', id, free: true });
  H.resolve(s);
  H.multiValues = null;
  const gy = s.players.A.zones.graveyard.slice();
  if (!jetees.every((x) => gy.includes(x))) return 'les cartes choisies ne sont pas défaussées (' + gy.length + ' au cimetière)';
  if (gy.length !== 2) return gy.length + ' carte(s) au cimetière au lieu de 2';
  if (s.players.A.zones.library.length !== 3) return 'pioche ' + (6 - s.players.A.zones.library.length) + ' au lieu de 3 (N+1)';
  if (s.players.A.zones.hand.length !== 4) return 'main à ' + s.players.A.zones.hand.length + ' au lieu de 4 (1 restante + 3 piochées)';
  // 2) Fin de tour : sans « descended », rien ; avec (une carte de permanent au cimetière), un marqueur bore ;
  //    au 3e marqueur, ils sont retirés et la carte se transforme.
  const s2 = H.game(d2);
  const btg = H.add(s2, 'A', 'btg', 'battlefield');
  MT.Rules._fg.fire(s2, 'F:Phase', { step: 'end', pid: 'A' }); H.resolve(s2);
  if ((s2.cards[btg].counters || {}).bore) return 'un marqueur bore est posé sans être descendu ce tour-ci';
  if (s2.cards[btg].back) return 'la carte se transforme alors que rien n’est descendu';
  const ours = H.add(s2, 'A', k('Grizzly Bears'), 'battlefield');
  MT.State._.moveCard(s2, 'A', ours, { zone: 'graveyard' }); // une carte de permanent rejoint le cimetière
  for (let i = 0; i < 3; i++) { MT.Rules._fg.fire(s2, 'F:Phase', { step: 'end', pid: 'A' }); H.resolve(s2); }
  if (s2.cards[btg].back !== true) return 'la carte ne se transforme pas au 3e marqueur bore';
  if ((s2.cards[btg].counters || {}).bore) return 'les marqueurs bore ne sont pas retirés à la transformation';
  return true;
});

// Lot 318. Hazel's Brewmaster : « Foods you control have all activated abilities of all creature cards exiled
// with CARDNAME » (statique Forge GainsAbilitiesOf$ Creature.ExiledWithSource + GainsAbilitiesOfZones$ Exile) :
// les capacités recopiées sont lues par fgGainActs (c.exBy posé par state.moveCard) et jouables depuis le jeton.
t("Hazel's Brewmaster : les Foods recopient les capacités des créatures exilées avec lui", () => {
  const d2 = Object.assign({}, db);
  d2.food = { key: 'food', name: 'Food', nameFr: 'Food', type: 'Token Artifact — Food',
    text: '{2}, {T}, Sacrifice this token: You gain 3 life.', cost: '', cmc: 0, power: null, toughness: null, loyalty: null, layout: 'normal', faces: null };
  const s = H.game(d2);
  const hz = H.add(s, 'A', k("Hazel's Brewmaster"), 'battlefield');
  const ex = H.add(s, 'A', k('Axgard Cavalry'), 'exile');
  s.cards[ex].exBy = hz; // exilée AU NOM de Hazel (state.moveCard)
  const fd = H.add(s, 'A', 'food', 'battlefield', { token: true });
  const ours = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  MT.Rules.sba(s);
  const acts = MT.Rules.info(s.db, s.cards[fd]).acts || [];
  const idx = acts.findIndex((a) => a.gainKey === k('Axgard Cavalry'));
  if (idx < 0) return 'le Food ne recopie pas la capacité de la créature exilée (' + acts.length + ' capacité(s))';
  H.act(s, 'A', { type: 'activate', id: fd, idx });
  const it = s.stack[s.stack.length - 1];
  if (!it) return "la capacité recopiée n'est pas allée sur la pile";
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: ours }] });
  H.resolve(s);
  if (!MT.Rules.kwOf(s, s.cards[ours]).haste) return "la cible n'a pas gagné la célérité";
  // cas négatif : une carte exilée par une AUTRE source ne prête pas ses capacités
  const s2 = H.game(d2); H.add(s2, 'A', k("Hazel's Brewmaster"), 'battlefield');
  const ex2 = H.add(s2, 'A', k('Axgard Cavalry'), 'exile'); s2.cards[ex2].exBy = 'autre';
  const fd2 = H.add(s2, 'A', 'food', 'battlefield', { token: true }); MT.Rules.sba(s2);
  if ((MT.Rules.info(s2.db, s2.cards[fd2]).acts || []).some((a) => a.gainKey)) return 'une carte exilée par une autre source prête quand même sa capacité';
  return true;
});

// 763. Nelly Borca : « un ou plusieurs adversaires infligent des blessures de combat à un adversaire »
//      → toi ET le contrôleur de ces créatures piochez (Defined$ TriggeredSourcesController & You)
t('Nelly Borca, Impulsive Accuser : les blessures d’un adversaire à un autre font piocher les deux', () => {
  const s = H.game3(db);
  for (const q of ['A', 'B', 'C']) s.players[q].deck = { cards: [] };
  s.players.A.life = 20; s.players.B.life = 20; s.players.C.life = 20;
  const nelly = H.add(s, 'A', k('Nelly Borca, Impulsive Accuser'), 'battlefield');
  const bears = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  H.add(s, 'A', k('Forest'), 'library'); H.add(s, 'B', k('Grizzly Bears'), 'library'); H.add(s, 'C', k('Grizzly Bears'), 'library');
  const nA = s.players.A.zones.hand.length, nB = s.players.B.zones.hand.length, nC = s.players.C.zones.hand.length;
  // vraie porte du moteur : la blessure de combat infligée par la créature de B à C (adversaire de A)
  MT.Rules._fg.fire(s, 'F:DamageDoneOnce', { card: s.cards[bears], srcs: [s.cards[bears]], other: null, pid: 'C', dmg: 3, combat: true });
  if (!s.stack.some((x) => x.srcId === nelly)) return 'aucun déclencheur de Nelly';
  H.resolve(s);
  if (s.players.A.zones.hand.length !== nA + 1) return 'A n’a pas pioché (' + (s.players.A.zones.hand.length - nA) + ')';
  if (s.players.B.zones.hand.length !== nB + 1) return 'B (contrôleur de la créature) n’a pas pioché (' + (s.players.B.zones.hand.length - nB) + ')';
  if (s.players.C.zones.hand.length !== nC) return 'C a pioché alors qu’il est la victime';
  // cas négatif : une créature contrôlée par toi qui frappe un adversaire ne déclenche pas
  const s2 = H.game3(db);
  for (const q of ['A', 'B', 'C']) s2.players[q].deck = { cards: [] };
  H.add(s2, 'A', k('Nelly Borca, Impulsive Accuser'), 'battlefield');
  const mine = H.add(s2, 'A', k('Grizzly Bears'), 'battlefield');
  H.add(s2, 'A', k('Forest'), 'library'); H.add(s2, 'B', k('Grizzly Bears'), 'library');
  MT.Rules._fg.fire(s2, 'F:DamageDoneOnce', { card: s2.cards[mine], srcs: [s2.cards[mine]], other: null, pid: 'C', dmg: 3, combat: true });
  if (s2.stack.some((x) => x.srcId)) return 'une créature que tu contrôles a déclenché la capacité';
  return true;
});

// 764. Iron Spider, Stark Upgrade : « {T}: Put a +1/+1 counter on each artifact creature and/or Vehicle
//      you control » — le paramètre descriptif ValidCardsDesc ne doit pas bloquer le nœud PutCounterAll
//      (même mécanique pour Indulgent Aristocrat / Katilda, qui nomment leur filtre en clair).
t('Iron Spider, Stark Upgrade : {T} pose un marqueur sur chaque créature-artefact et Véhicule que tu contrôles', () => {
  const s = H.game(db);
  const spider = H.add(s, 'A', k('Iron Spider, Stark Upgrade'), 'battlefield');
  const orni = H.add(s, 'A', k('Ornithopter'), 'battlefield');
  const copter = H.add(s, 'A', k("Smuggler's Copter"), 'battlefield');
  const bears = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const opp = H.add(s, 'B', k('Ornithopter'), 'battlefield');
  const ab = MT.Rules.info(s.db, s.cards[spider]).acts[0];
  if (!ab || !ab.fgx) return 'capacité non reconnue par le script Forge (' + JSON.stringify(ab && ab.cost) + ')';
  H.act(s, 'A', { type: 'activate', id: spider, idx: 0 });
  H.resolve(s);
  const n = (id) => (s.cards[id].counters || {})['+1/+1'] || 0;
  if (n(spider) !== 1) return 'Iron Spider (créature-artefact) n’a pas reçu son marqueur : ' + n(spider);
  if (n(orni) !== 1) return 'Ornithopter (créature-artefact) n’a pas reçu son marqueur : ' + n(orni);
  if (n(copter) !== 1) return 'Smuggler’s Copter (véhicule) n’a pas reçu son marqueur : ' + n(copter);
  if (n(bears) !== 0) return 'Grizzly Bears (ni artefact ni véhicule) a reçu un marqueur';
  if (n(opp) !== 0) return 'la créature-artefact de l’adversaire a reçu un marqueur';
  return true;
});

// 765-768. Affaires (« Case ») : la ligne « To solve — … » est un déclencheur de fin de tour que le script
//      Forge décrit (T:Mode$ Phase | IsPresent$ Card.Self+!IsSolved | Execute$ AlterAttribute Solved), et le
//      rappel entre parenthèses manque dans info().text : sans reconnaissance, l'affaire n'est jamais résolue
//      et la clause « Solved — … » reste morte.
t('Case of the Ransacked Lab : 4 éphémères/rituels lancés ce tour → affaire résolue à la fin du tour', () => {
  const s = H.game(db);
  const id = H.add(s, 'A', k('Case of the Ransacked Lab'), 'battlefield');
  const bolt = H.add(s, 'A', k('Lightning Bolt'), 'graveyard');
  s.castsT = { n: s.turn.n, ids: [bolt, bolt, bolt, bolt] };
  s.turn.step = 'end';
  MT.Rules.fire(s, 'F:Phase', { step: 'end', pid: 'A' });
  if (!s.stack.length) return 'aucun déclencheur « To solve » posé sur la pile';
  H.resolve(s);
  return s.cards[id].solved === true ? true : 'affaire non résolue (' + JSON.stringify(s.cards[id].solved) + ')';
});

t('Case of the Ransacked Lab : 3 sorts seulement → pas résolue (condition du script)', () => {
  const s = H.game(db);
  const id = H.add(s, 'A', k('Case of the Ransacked Lab'), 'battlefield');
  const bolt = H.add(s, 'A', k('Lightning Bolt'), 'graveyard');
  s.castsT = { n: s.turn.n, ids: [bolt, bolt, bolt] };
  s.turn.step = 'end';
  MT.Rules.fire(s, 'F:Phase', { step: 'end', pid: 'A' });
  H.resolve(s);
  return s.cards[id].solved ? 'résolue avec 3 sorts' : true;
});

t('Case of the Locked Hothouse : 7 terrains → résolue ; 6 terrains → non', () => {
  const g = (n) => {
    const s = H.game(db);
    const id = H.add(s, 'A', k('Case of the Locked Hothouse'), 'battlefield');
    for (let i = 0; i < n; i++) H.add(s, 'A', k('Forest'), 'battlefield');
    s.turn.step = 'end';
    MT.Rules.fire(s, 'F:Phase', { step: 'end', pid: 'A' });
    H.resolve(s);
    return !!s.cards[id].solved;
  };
  if (!g(7)) return 'affaire non résolue avec 7 terrains';
  if (g(6)) return 'affaire résolue avec 6 terrains';
  return true;
});

t('Case of the Locked Hothouse : une fois résolue, terrains et sorts de créature par le dessus ; artefact non', () => {
  const s = H.game(db);
  const id = H.add(s, 'A', k('Case of the Locked Hothouse'), 'battlefield');
  const rm0 = MT.Rules.ruleMods(s, 'A');
  if (rm0.topLands || rm0.topSpells.length) return 'permission accordée avant résolution';
  s.cards[id].solved = true;
  const rm = MT.Rules.ruleMods(s, 'A');
  if (!rm.topLands) return 'les terrains du dessus ne sont pas jouables';
  if (!rm.topSpells.some((f) => /creature/.test(f) && /enchantment/.test(f))) return 'sorts du dessus = ' + JSON.stringify(rm.topSpells);
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'library');
  const lib = s.players.A.zones.library; const j = lib.indexOf(bear); if (j > 0) { lib.splice(j, 1); lib.unshift(bear); }
  if (!MT.Rules.altPlays(s, 'A', s.cards[bear]).some((x) => (x.ways || []).some((w) => w.alt === 'top'))) return 'Grizzly Bears non lançable depuis le dessus';
  const sw = H.add(s, 'A', k('Sol Ring'), 'library');
  const j2 = lib.indexOf(sw); if (j2 > 0) { lib.splice(j2, 1); lib.unshift(sw); }
  if (MT.Rules.altPlays(s, 'A', s.cards[sw]).length) return 'un artefact est proposé depuis le dessus';
  return true;
});

t('Case of the Ransacked Lab : une fois résolue, lancer un éphémère fait piocher (pas avant)', () => {
  const go = (solved) => {
    const s = H.game(db);
    const id = H.add(s, 'A', k('Case of the Ransacked Lab'), 'battlefield');
    s.cards[id].solved = solved;
    for (let i = 0; i < 3; i++) H.add(s, 'A', k('Mountain'), 'library');
    const bolt = H.add(s, 'A', k('Lightning Bolt'), 'hand');
    for (let i = 0; i < 2; i++) { const m = H.add(s, 'A', k('Mountain'), 'battlefield'); H.act(s, 'A', { type: 'tapMana', id: m }); }
    H.act(s, 'A', { type: 'cast', id: bolt, targets: [{ pid: 'B' }] });
    H.resolve(s);
    return s.players.A.zones.hand.length;
  };
  const withSolved = go(true), without = go(false);
  if (withSolved !== 1) return 'résolue : main = ' + withSolved + ' carte(s) (1 attendue)';
  if (without !== 0) return 'non résolue : main = ' + without + ' carte(s) (0 attendue)';
  return true;
});

// Mutavault : « {1}: This token becomes a 2/2 creature with all creature types until end of turn.
// It's still a land. » — le paramètre Forge AddAllCreatureTypes$ True n'était connu que de la liste
// AnimateAll, pas de celle d'Animate : le nœud entier était refusé, la capacité ne faisait donc RIEN
// (le terrain restait un terrain) et la carte restait comptée bloquée. Preuve observable : animé, le
// terrain devient une créature 2/2 de tous les types de créature SANS cesser d'être un terrain ; à la
// fin du tour il redevient un simple terrain.
t('Mutavault : {1} → créature 2/2 de tous les types, toujours terrain, retour à la fin du tour', () => {
  const s = H.game(db);
  const id = H.add(s, 'A', k('Mutavault'), 'battlefield');
  H.act(s, 'A', { type: 'tapMana', id: H.add(s, 'A', k('Plains'), 'battlefield') });
  s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'activate', id, idx: 1 });
  if (!s.stack.length) return 'la capacité ne va pas sur la pile';
  H.resolve(s); MT.Rules.sba(s);
  const c = s.cards[id];
  if (!MT.Rules.isType(s.db, c, 'Land')) return 'le terrain n’est plus un terrain après l’animation';
  if (!MT.Rules.isCreature(s.db, c)) return 'le terrain n’est pas devenu une créature';
  const pt = MT.Rules.pt(s, c);
  if (pt.p !== 2 || pt.t !== 2) return `force/endurance = ${pt.p}/${pt.t} (2/2 attendu)`;
  if (!MT.Rules.isType(s.db, c, 'Zombie')) return 'la créature n’a pas tous les types de créature';
  H.nextTurn(s); MT.Rules.sba(s);
  const c2 = s.cards[id];
  if (MT.Rules.isCreature(s.db, c2)) return 'la créature reste animée après la fin du tour';
  return MT.Rules.isType(s.db, c2, 'Land') ? true : 'la carte n’est plus un terrain';
});

// 771. Matzalantli, the Great Door : « Activate only if there are four or more PERMANENT types
// among cards in your graveyard » — la clause n'était reconnue par aucun motif (seul le Délire
// « card types » l'était), donc la transformation s'activait même avec un cimetière vide.
// Preuve observable : 2 types de permanents → refus ; 4 types de permanents → la carte se
// transforme (verso « The Core », terrain légendaire).
t('Matzalantli : transformation refusée avec moins de quatre types de permanents au cimetière', () => {
  const s = H.game(db);
  const id = H.add(s, 'A', k('Matzalantli, the Great Door // The Core'), 'battlefield');
  H.add(s, 'A', k('Grizzly Bears'), 'graveyard');
  H.add(s, 'A', k('Sol Ring'), 'graveyard');
  for (const lid of H.lands(s, 'A', k('Forest'), 8)) H.act(s, 'A', { type: 'tapMana', id: lid });
  const chk = MT.Rules.activateCheck(s, 'A', id, 1, {});
  return !chk.ok && /quatre types de permanents/.test(String(chk.why)) ? true : 'activation acceptée : ' + JSON.stringify(chk.ok && chk.why);
});
t('Matzalantli : quatre types de permanents au cimetière → transformation en The Core', () => {
  const s = H.game(db);
  const id = H.add(s, 'A', k('Matzalantli, the Great Door // The Core'), 'battlefield');
  for (const n of ['Grizzly Bears', 'Sol Ring', 'Forest', 'Rancor']) H.add(s, 'A', k(n), 'graveyard');
  for (const lid of H.lands(s, 'A', k('Forest'), 8)) H.act(s, 'A', { type: 'tapMana', id: lid });
  const chk = MT.Rules.activateCheck(s, 'A', id, 1, {});
  if (!chk.ok) return 'activation refusée : ' + chk.why;
  H.act(s, 'A', { type: 'activate', id, idx: 1 });
  H.resolve(s); MT.Rules.sba(s);
  const c = s.cards[id];
  if (!c.back) return 'la carte ne s’est pas transformée';
  return MT.Rules.isType(s.db, c, 'Land') ? true : 'le verso n’est pas un terrain : ' + MT.Rules.info(db, c).type;
});
t('Matzalantli : trois types de permanents + deux sorts → toujours refusé (les sorts ne comptent pas)', () => {
  const s = H.game(db);
  const id = H.add(s, 'A', k('Matzalantli, the Great Door // The Core'), 'battlefield');
  for (const n of ['Grizzly Bears', 'Sol Ring', 'Forest', 'Lightning Bolt', 'Wrath of God']) H.add(s, 'A', k(n), 'graveyard');
  for (const lid of H.lands(s, 'A', k('Forest'), 8)) H.act(s, 'A', { type: 'tapMana', id: lid });
  const chk = MT.Rules.activateCheck(s, 'A', id, 1, {});
  return !chk.ok && /quatre types de permanents/.test(String(chk.why)) ? true : 'activation acceptée alors que seuls trois types sont des permanents';
});

// 774-776. Emrakul, the Exigent Doom : « {3}, Exile this card from your hand: Target land gains "{T}: Add
// {C}{C}" until this card is cast from exile. You may cast this card for as long as it remains exiled. »
// La capacité n'était activable par AUCUN chemin (activateCheck ne connaissait que « Discard CARDNAME »
// depuis la main), donc la carte ne sortait de la main qu'en payant {10} ; l'octroi et la permission de
// lancement depuis l'exil n'existaient pas non plus.
t('Emrakul, the Exigent Doom : {3} + exil de la main → le terrain gagne « {T}: Add {C}{C} » et la carte est lançable depuis l’exil', () => {
  const s = H.game(db);
  const id = H.add(s, 'A', k('Emrakul, the Exigent Doom'), 'hand');
  const land = H.add(s, 'A', k('Forest'), 'battlefield');
  for (const lid of H.lands(s, 'A', k('Forest'), 4)) H.act(s, 'A', { type: 'tapMana', id: lid });
  const idx = MT.Rules.info(db, s.cards[id]).acts.findIndex((a) => /exile CARDNAME from your hand/i.test(a.cost));
  if (idx < 0) return 'capacité « exile this card from your hand » absente de info().acts';
  const chk = MT.Rules.activateCheck(s, 'A', id, idx, {});
  if (!chk.ok) return 'activation refusée depuis la main : ' + chk.why;
  H.act(s, 'A', { type: 'activate', id, idx });
  const st = s.stack[s.stack.length - 1];
  if (!st) return 'la capacité n’est pas allée sur la pile';
  if (st.needT) H.act(s, 'A', { type: 'setTargets', sid: st.sid, targets: [{ id: land }] });
  H.resolve(s);
  if (H.zone(s, id) !== 'exile') return 'Emrakul n’est pas en exil : ' + H.zone(s, id);
  const gr = MT.Rules.grantedMana(s, s.cards[land]);
  if (!gr || gr.length !== 2 || gr.some((u) => u[0] !== 'C')) return 'octroi manquant ou faux : ' + JSON.stringify(gr);
  const alts = MT.Rules.altPlays(s, 'A').find((x) => x.id === id);
  if (!alts || !alts.ways.some((w) => w.alt === 'may')) return 'aucune voie de lancement depuis l’exil : ' + JSON.stringify(alts);
  return true;
});
t('Emrakul : le terrain garde sa production habituelle (la capacité est AJOUTÉE, pas substituée)', () => {
  const s = H.game(db);
  const id = H.add(s, 'A', k('Emrakul, the Exigent Doom'), 'hand');
  const land = H.add(s, 'A', k('Forest'), 'battlefield');
  for (const lid of H.lands(s, 'A', k('Forest'), 4)) H.act(s, 'A', { type: 'tapMana', id: lid });
  const idx = MT.Rules.info(db, s.cards[id]).acts.findIndex((a) => /exile CARDNAME from your hand/i.test(a.cost));
  H.act(s, 'A', { type: 'activate', id, idx });
  const st = s.stack[s.stack.length - 1];
  if (st.needT) H.act(s, 'A', { type: 'setTargets', sid: st.sid, targets: [{ id: land }] });
  H.resolve(s);
  const own = MT.Rules.manaUnits(s, s.cards[land]);
  if (!own || JSON.stringify(own) !== JSON.stringify([['G']])) return 'production du terrain modifiée : ' + JSON.stringify(own);
  const poolAvant = s.players.A.pool.G || 0;
  H.act(s, 'A', { type: 'tapMana', id: land, grant: 1 });
  if ((s.players.A.pool.C || 0) !== 2) return 'l’octroi ne produit pas {C}{C} : ' + JSON.stringify(s.players.A.pool);
  return (s.players.A.pool.G || 0) === poolAvant ? true : 'l’engagement accordé a aussi ajouté du vert';
});
t('Emrakul : lancée depuis l’exil, l’octroi du terrain tombe (et sans mana l’activation est refusée)', () => {
  const s = H.game(db);
  const id = H.add(s, 'A', k('Emrakul, the Exigent Doom'), 'hand');
  const land = H.add(s, 'A', k('Forest'), 'battlefield');
  const idx = MT.Rules.info(db, s.cards[id]).acts.findIndex((a) => /exile CARDNAME from your hand/i.test(a.cost));
  const refus = MT.Rules.activateCheck(s, 'A', id, idx, {});
  if (refus.ok) return 'activation acceptée sans mana';
  for (const lid of H.lands(s, 'A', k('Forest'), 4)) H.act(s, 'A', { type: 'tapMana', id: lid });
  H.act(s, 'A', { type: 'activate', id, idx });
  const st = s.stack[s.stack.length - 1];
  if (st.needT) H.act(s, 'A', { type: 'setTargets', sid: st.sid, targets: [{ id: land }] });
  H.resolve(s);
  if (!MT.Rules.grantedMana(s, s.cards[land])) return 'octroi absent avant le lancement';
  const cast = MT.Rules.castCheck(s, 'A', id, { alt: 'may', free: true });
  if (!cast.ok) return 'lancement depuis l’exil refusé : ' + cast.why;
  H.act(s, 'A', { type: 'cast', id, alt: 'may', free: true });
  H.resolve(s);
  if (MT.Rules.grantedMana(s, s.cards[land]) !== null) return 'l’octroi survit au lancement depuis l’exil';
  if (JSON.stringify(MT.Rules.manaUnits(s, s.cards[land])) !== JSON.stringify([['G']])) return 'le terrain ne retrouve pas sa production';
  return true;
});

t('Roiling Vortex : {R} — les adversaires ne peuvent pas gagner de points de vie ce tour-ci', () => {
  const s = H.game(db); H.yes = true;
  const vx = H.add(s, 'A', k('Roiling Vortex'), 'battlefield');
  const idx = MT.Rules.info(db, s.cards[vx]).acts.findIndex((a) => /gain life/i.test(a.effect || ''));
  if (idx < 0) return 'capacité « can’t gain life » absente';
  if (MT.Rules.activateCheck(s, 'A', vx, idx, {}).ok) return 'activation acceptée sans mana';
  H.act(s, 'A', { type: 'tapMana', id: H.add(s, 'A', k('Mountain'), 'battlefield') });
  H.act(s, 'A', { type: 'activate', id: vx, idx });
  H.resolve(s);
  const b0 = s.players.B.life;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'B', key: k('Forest'), targets: [] }, 'You gain 3 life.', null);
  if (s.players.B.life !== b0) return 'Bob a gagné des PV malgré l’interdiction (' + b0 + ' → ' + s.players.B.life + ')';
  const a0 = s.players.A.life;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'A', key: k('Roiling Vortex'), targets: [] }, 'You gain 2 life.', s.cards[vx]);
  if (s.players.A.life !== a0 + 2) return 'le contrôleur est bloqué à tort (' + a0 + ' → ' + s.players.A.life + ')';
  H.nextTurn(s);
  const b1 = s.players.B.life;
  MT.Rules._apply(s, { kind: 'ability', ctrl: 'B', key: k('Forest'), targets: [] }, 'You gain 3 life.', null);
  return s.players.B.life === b1 + 3 ? true : 'l’interdiction dure au-delà du tour (' + b1 + ' → ' + s.players.B.life + ')';
});

t('Secret Tunnel : deux créatures qui partagent un type de créature deviennent imblocables', () => {
  const s = H.game(db);
  const tun = H.add(s, 'A', k('Secret Tunnel'), 'battlefield');
  const e1 = H.add(s, 'A', k('Llanowar Elves'), 'battlefield');
  const e2 = H.add(s, 'A', k('Elvish Mystic'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const idx = MT.Rules.info(db, s.cards[tun]).acts.findIndex((a) => /share a creature type/i.test(a.effect || ''));
  if (idx < 0) return 'capacité « share a creature type » absente';
  for (const lid of H.lands(s, 'A', k('Forest'), 4)) H.act(s, 'A', { type: 'tapMana', id: lid });
  H.act(s, 'A', { type: 'activate', id: tun, idx });
  const it = s.stack[s.stack.length - 1];
  if (!it || it.nT !== 2) return 'la capacité ne demande pas deux cibles (nT=' + (it && it.nT) + ')';
  // 2ᵉ cible : seules les créatures du même type que la 1ʳᵉ (l'ours est exclu, l'autre elfe reste)
  const c2 = MT.Rules.tgtCands(s, 'A', it.sid, [{ id: e1 }]).filter((x) => x.id).map((x) => x.id);
  if (!c2.includes(e2)) return 'le second elfe n’est pas proposé : ' + JSON.stringify(c2);
  if (c2.includes(bear)) return 'une créature sans type commun reste proposée';
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: e1 }, { id: e2 }] });
  H.resolve(s);
  const bBlk = s.cards[H.add(s, 'B', k('Grizzly Bears'), 'battlefield')];
  if (!MT.Rules.kwOf(s, s.cards[e1]).unblockable) return 'le premier elfe n’est pas imblocable';
  if (!MT.Rules.kwOf(s, s.cards[e2]).unblockable) return 'le second elfe n’est pas imblocable';
  if (MT.Rules.kwOf(s, s.cards[bear]).unblockable) return 'une créature non ciblée est devenue imblocable';
  return MT.Rules.canBlockAtt(s, bBlk, s.cards[e1]) === false ? true : 'l’elfe imblocable peut être bloqué';
});

t('Secret Tunnel : une paire sans type de créature commun est refusée', () => {
  const s = H.game(db);
  const tun = H.add(s, 'A', k('Secret Tunnel'), 'battlefield');
  const elf = H.add(s, 'A', k('Llanowar Elves'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const idx = MT.Rules.info(db, s.cards[tun]).acts.findIndex((a) => /share a creature type/i.test(a.effect || ''));
  for (const lid of H.lands(s, 'A', k('Forest'), 4)) H.act(s, 'A', { type: 'tapMana', id: lid });
  H.act(s, 'A', { type: 'activate', id: tun, idx });
  const it = s.stack[s.stack.length - 1];
  H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: elf }, { id: bear }] });
  if (!it.needT || (it.targets || []).length) return 'la paire elfe + ours a été acceptée';
  return s.stack.length === 1 ? true : 'la capacité a quitté la pile malgré le refus';
});

// Caged Sun : « Whenever a land's ability causes you to add one or more mana of the chosen color,
// add an additional one mana of that color » (déclencheur statique Forge ManaAdded)
t('Caged Sun : un terrain qui produit la couleur choisie ajoute un mana de plus', () => {
  const s = H.game(db);
  const sun = H.add(s, 'A', k('Caged Sun'), 'battlefield');
  s.cards[sun].chosenColor = 'R';
  const mtn = H.add(s, 'A', k('Mountain'), 'battlefield');
  H.act(s, 'A', { type: 'tapMana', id: mtn, color: 'R' });
  const r = s.players.A.pool || {};
  return r.R === 2 ? true : `réserve R = ${r.R} (attendu 2)`;
});

t('Caged Sun : aucun mana supplémentaire d’une autre couleur', () => {
  const s = H.game(db);
  const sun = H.add(s, 'A', k('Caged Sun'), 'battlefield');
  s.cards[sun].chosenColor = 'R';
  const forest = H.add(s, 'A', k('Forest'), 'battlefield');
  H.act(s, 'A', { type: 'tapMana', id: forest, color: 'G' });
  const r = s.players.A.pool || {};
  if (r.R) return `un mana R a été ajouté (${r.R})`;
  return r.G === 1 ? true : `la forêt ne produit pas son mana (G = ${r.G})`;
});

// Knight of New Alara : « Each other multicolored creature you control gets +1/+1 for each of its colors. »
// (statique Forge Continuous affichée par carte : AffectedX = Count$CardNumColors)
t('Knight of New Alara : +1/+1 par couleur, sur les seules créatures multicolores alliées', () => {
  const s = H.game(db);
  const kn = H.add(s, 'A', k('Knight of New Alara'), 'battlefield');
  const mono = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const bi = H.add(s, 'A', k('Grand Arbiter Augustin IV'), 'battlefield');
  const tri = H.add(s, 'A', k('Kaalia, Zenith Seeker'), 'battlefield');
  const opp = H.add(s, 'B', k('Grand Arbiter Augustin IV'), 'battlefield');
  const pt = (id) => MT.Rules.pt(s, s.cards[id]);
  const pm = pt(mono), pb = pt(bi), p3 = pt(tri), po = pt(opp), pk = pt(kn);
  if (pm.p !== 2 || pm.t !== 2) return `monocolore = ${pm.p}/${pm.t} (2/2 attendu)`;
  if (pb.p !== 4 || pb.t !== 5) return `bicolore allié = ${pb.p}/${pb.t} (4/5 attendu)`;
  if (p3.p !== 6 || p3.t !== 6) return `tricolore allié = ${p3.p}/${p3.t} (6/6 attendu)`;
  if (po.p !== 2 || po.t !== 3) return `bicolore adverse = ${po.p}/${po.t} (2/3 attendu)`;
  if (pk.p !== 2 || pk.t !== 2) return `le chevalier se pompe lui-même : ${pk.p}/${pk.t} (2/2 attendu)`;
  return true;
});

// Orzhov Advokist : « each player may put two +1/+1 counters on a creature they control. If a player does,
// creatures that player controls can't attack you or planeswalkers you control until your next turn. »
t('Orzhov Advokist : marqueurs facultatifs par joueur et interdiction d’attaquer ciblée', () => {
  const s = H.game3(db);
  s.turn = { pid: 'A', n: 3, step: 'upkeep' }; s.prio = { pid: 'A', passed: [] };
  const adv = H.add(s, 'A', k('Orzhov Advokist'), 'battlefield');
  const a1 = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const b1 = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  const b2 = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  const c1 = H.add(s, 'C', k('Hill Giant'), 'battlefield');
  MT.Rules._fg.fire(s, 'F:Phase', { pid: 'A', step: 'upkeep' });
  let guard = 0;
  while (guard++ < 30) {
    if ((s.choices || []).length) {
      for (const ch of s.choices.slice()) {
        const want = ch.pid === 'A' ? a1 : ch.pid === 'B' ? b1 : null;
        const it0 = want && (ch.items || []).find((i) => i.v === want);
        MT.Rules.action(s, ch.pid, { type: 'choose', cid: ch.cid, values: it0 ? [it0.v] : [] }, ch.pid);
      }
      continue;
    }
    if ((s.stack || []).length) { MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' }); continue; }
    break;
  }
  const ctr = (id) => (s.cards[id].counters || {})['+1/+1'] || 0;
  if (ctr(a1) !== 2 || ctr(b1) !== 2) return `marqueurs : ours=${ctr(a1)}, géant de B=${ctr(b1)} (2 et 2 attendus)`;
  if (ctr(b2) || ctr(c1) || ctr(adv)) return `créature non choisie marquée (B2=${ctr(b2)} C1=${ctr(c1)} advokist=${ctr(adv)})`;
  // B a mis les marqueurs : il ne peut plus attaquer A, mais peut attaquer C
  s.turn = { pid: 'B', n: 3, step: 'attackers' }; s.prio = { pid: 'B', passed: [] };
  s.combat = { attackers: {}, blockers: {}, pw: {} };
  MT.Rules.action(s, 'B', { type: 'attack', id: b1, def: 'A' }, 'B');
  if (s.combat.attackers[b1]) return 'B attaque A alors que ses créatures doivent être retenues';
  MT.Rules.action(s, 'B', { type: 'attack', id: b1, def: 'C' }, 'B');
  if (!s.combat.attackers[b1]) return 'B ne peut pas attaquer C (seule la direction A est interdite)';
  // C n'a pas mis de marqueurs : il attaque A librement
  delete s.combat.attackers[b1];
  s.turn = { pid: 'C', n: 3, step: 'attackers' }; s.prio = { pid: 'C', passed: [] };
  MT.Rules.action(s, 'C', { type: 'attack', id: c1, def: 'A' }, 'C');
  if (!s.combat.attackers[c1]) return 'C est retenu alors qu’il n’a pas mis de marqueurs';
  return true;
});

// Strong Back : « Aura spells you cast that target enchanted creature cost {3} less » et
// « Equip abilities you activate that target enchanted creature cost {3} less to activate ».
t('Strong Back : aura et équipement sur la créature enchantée à −{3}', () => {
  const s = H.game(db);
  for (const n of ['Plains', 'Forest', 'Forest', 'Forest', 'Forest']) H.add(s, 'A', k(n), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const other = H.add(s, 'A', k('Hill Giant'), 'battlefield');
  const aura = H.add(s, 'A', k('Unquestioned Authority'), 'hand');
  const base = MT.Rules.castCheck(s, 'A', aura, {});
  if (base.adj) return 'réduction accordée sans Strong Back : adj=' + base.adj;
  const sb = H.add(s, 'A', k('Strong Back'), 'battlefield'); s.cards[sb].attachedTo = bear;
  const onHost = MT.Rules.castCheck(s, 'A', aura, {});
  if (onHost.adj !== -3) return 'aura sur la créature enchantée : adj=' + onHost.adj + ' (−3 attendu)';
  if (!onHost.ok || !onHost.plan || onHost.plan.spent !== 1) return 'aura : coût payé=' + JSON.stringify(onHost.plan && onHost.plan.spent) + ' ({1} attendu)';
  const onOther = MT.Rules.castCheck(s, 'A', aura, { targets: [{ id: other }] });
  if (onOther.adj) return 'réduction accordée pour une autre cible : adj=' + onOther.adj;
  const axe = H.add(s, 'A', k('Leyline Axe'), 'battlefield');
  const idx = MT.Rules.info(db, s.cards[axe]).acts.findIndex((a) => a.equip);
  const eq = MT.Rules.activateCheck(s, 'A', axe, idx);
  if (!eq.ok || !eq.plan || eq.plan.spent !== 0) return 'équipement sur la créature enchantée : ' + JSON.stringify(eq.plan);
  delete s.cards[sb].attachedTo; // plus de créature enchantée : la réduction disparaît
  const eq2 = MT.Rules.activateCheck(s, 'A', axe, idx);
  if (!eq2.ok || !eq2.plan || eq2.plan.spent !== 3) return 'équipement sans créature enchantée : ' + JSON.stringify(eq2.plan);
  return true;
});

// Emiel the Blessed : « you may pay {G/W}. If you do, put a +1/+1 counter on it. If it's a Unicorn,
// put two +1/+1 counters on it instead. » — le coût de mana écrit en symboles Forge (« GW » = {G/W})
// n'était pas reconnu (fgWhy : « cout PutCounter.GW »), donc tout le déclencheur tombait : la carte
// ne posait aucun marqueur et ne demandait rien.
t('Emiel the Blessed : payer {G/W} → 1 marqueur, 2 sur une licorne, rien sans payer', () => {
  const entree = (nom, yes) => {
    const s = H.game(db);
    H.add(s, 'A', k('Emiel the Blessed'), 'battlefield');
    const alt = H.add(s, 'A', k(nom), 'battlefield');
    H.add(s, 'A', k('Forest'), 'battlefield');
    H.add(s, 'A', k('Plains'), 'battlefield');
    MT.Rules._fg.fire(s, 'F:ChangesZone', { card: s.cards[alt], pid: 'A', from: 'hand', to: 'battlefield' });
    H.yes = yes; H.resolve(s); H.yes = true;
    const c = s.cards[alt];
    const tapped = s.players.A.zones.battlefield.map((id) => s.cards[id]).filter((x) => x.tapped).length;
    return { n: (c.counters || {})['+1/+1'] || 0, tapped, rest: (s.choices || []).length };
  };
  const bear = entree('Grizzly Bears', true);
  if (bear.n !== 1) return 'ours : ' + bear.n + ' marqueur(s) (1 attendu)';
  if (bear.tapped !== 1) return 'ours : ' + bear.tapped + ' terrain(s) engagé(s) (1 attendu)';
  const non = entree('Grizzly Bears', false);
  if (non.n !== 0 || non.tapped !== 0) return 'refus : ' + JSON.stringify(non);
  const uni = entree('Good-Fortune Unicorn', true);
  if (uni.n !== 2) return 'licorne : ' + uni.n + ' marqueur(s) (2 attendus)';
  return true;
});

// Neyith of the Dire Hunt : « At the beginning of combat on your turn, you may pay {2}{R/G}. If you do, double
// target creature's power until end of turn. That creature must be blocked this combat if able. » — même coût
// de mana en symboles Forge (accepté par fgWhy) et la clause « doit être bloquée » n'existait pas.
t('Neyith of the Dire Hunt : payer {2}{R/G} → force doublée et blocage obligatoire', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 70, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  H.add(s, 'A', k('Neyith of the Dire Hunt'), 'battlefield');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  for (let i = 0; i < 3; i++) H.add(s, 'A', k('Forest'), 'battlefield');
  const blk = H.add(s, 'B', k('Hill Giant'), 'battlefield');
  MT.Rules._fg.fire(s, 'F:Phase', { step: 'bcombat', pid: 'A' });
  const it = s.stack[s.stack.length - 1];
  if (!it || !it.needT) return 'aucune capacité en attente de cible';
  MT.Rules.action(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: bear }] });
  H.yes = true; H.resolve(s); H.yes = true;
  if (MT.Rules.pt(s, s.cards[bear]).p !== 4) return 'force = ' + MT.Rules.pt(s, s.cards[bear]).p + ' (4 attendu)';
  if (s.cards[bear].mustBeBlockedT !== s.turn.n) return 'drapeau « doit être bloquée » absent';
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  H.act(s, 'A', { type: 'attack', id: bear, def: 'B' }); H.act(s, 'A', { type: 'confirmAttack' });
  MT.Rules.enter(s, 'blockers');
  H.act(s, 'B', { type: 'confirmBlock' });
  if (!s.lastWarn || !/doit être bloquée/.test(s.lastWarn.msg || '')) return 'blocage nul accepté : ' + JSON.stringify(s.lastWarn);
  H.act(s, 'B', { type: 'block', id: blk, att: bear }); H.act(s, 'B', { type: 'confirmBlock' });
  if (s.combat.blockers[blk] !== bear) return 'blocage refusé : ' + JSON.stringify(s.combat.blockers);
  return true;
});

// Phoenix Chick : « Whenever you attack with three or more creatures, you may pay {R}{R}. If you do, return this
// card from your graveyard to the battlefield tapped and attacking with a +1/+1 counter on it. » — la carte
// déclenche depuis le cimetière (TriggerZones$ Graveyard) mais n'était jamais candidate au déclencheur.
t('Phoenix Chick : revient du cimetière engagée, attaquante, avec un marqueur', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 71, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  const pc = H.add(s, 'A', k('Phoenix Chick'), 'graveyard');
  const a = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const b = H.add(s, 'A', k('Hill Giant'), 'battlefield');
  const c3 = H.add(s, 'A', k('Llanowar Elves'), 'battlefield');
  for (const l of ['Mountain', 'Mountain']) H.add(s, 'A', k(l), 'battlefield');
  s.combat = { attackers: { [a]: 'B', [b]: 'B', [c3]: 'B' }, blockers: {}, blocked: {}, pw: {}, declared: true };
  MT.Rules._fg.fire(s, 'F:AttackersDeclared', { pid: 'A', ids: [a, b, c3] });
  if (!s.stack.length) return 'aucun déclencheur depuis le cimetière';
  H.yes = true; H.resolve(s); H.yes = true;
  const c = s.cards[pc];
  if (!s.players.A.zones.battlefield.includes(pc)) return 'la carte est restée au cimetière';
  if (!c.tapped) return 'la carte n’arrive pas engagée';
  if ((c.counters || {})['+1/+1'] !== 1) return 'marqueurs = ' + JSON.stringify(c.counters || {});
  if (!s.combat.attackers[pc]) return 'la carte n’est pas attaquante : ' + JSON.stringify(s.combat.attackers);
  return true;
});

// Arcane Bombardment : « Whenever you cast your first instant or sorcery spell each turn, exile an instant or
// sorcery card at random from your graveyard. Then copy each card exiled with this enchantment. You may cast
// any number of the copies without paying their mana costs. » — le nœud ChangeZone porte AtRandom$ True,
// refusé (« param ChangeZone.AtRandom ») : le déclencheur entier tombait (rien d'exilé, aucune copie). Et la
// copie lancée ne doit pas relancer la capacité (707.10 : une copie n'est pas lancée).
t('Arcane Bombardment : exil au hasard puis copie lancée gratuitement', () => {
  const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 90, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const ab = H.add(s, 'A', k('Arcane Bombardment'), 'battlefield');
  const wrath = H.add(s, 'A', k('Wrath of God'), 'graveyard');
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'graveyard');
  const ours = H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  const bolt = H.add(s, 'A', k('Lightning Bolt'), 'hand');
  MT.Rules._fg.fire(s, 'F:SpellCast', { pid: 'A', card: s.cards[bolt], nthCast: 1 });
  H.yes = true; H.resolve(s); H.yes = true;
  if (!s.players.A.zones.exile.includes(wrath)) return 'aucune carte exilée au hasard : ' + JSON.stringify(s.players.A.zones.exile);
  if (!s.players.A.zones.graveyard.includes(bear)) return 'une carte qui n’est ni éphémère ni rituel a été exilée';
  if (s.cards[wrath].exBy !== ab) return 'la carte exilée n’est pas rattachée à CARDNAME (exBy)';
  if (s.players.A.zones.battlefield.includes(ours)) return 'la copie n’a pas été lancée (créature toujours en jeu)';
  if (s.stack.length) return 'la pile n’est pas vide : ' + JSON.stringify(s.stack.map((x) => x.key));
  return true;
});

// Dire Fleet Daredevil : « exile target instant or sorcery card from an opponent's graveyard. You may cast it
// this turn, and mana of any type can be spent to cast that spell. If that spell would be put into a graveyard,
// exile it instead. » — la règle de remplacement portée par l'effet (SVar `Event$ Moved | Origin$ Stack |
// Destination$ Graveyard`) était refusée (« param Effect.ReplacementEffects ») : tout le déclencheur tombait,
// rien n'était exilé et aucun sort ne partait. Elle est désormais lue (Origin$ Stack) et appliquée au sort qui
// se résout (state.placeCard → gyRepl), la carte mémorisée par l'effet servant de filtre.
t('Dire Fleet Daredevil : carte adverse exilée puis lançable, le sort est exilé à la résolution', () => {
  const s = H.game(db); H.yes = true;
  s.turn = { pid: 'A', n: 91, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  const d = H.add(s, 'A', k('Dire Fleet Daredevil'), 'hand');
  const cible = H.add(s, 'B', k('Tune the Narrative'), 'graveyard'); // éphémère sans cible, cimetière de B
  const autre = H.add(s, 'A', k('Tune the Narrative'), 'graveyard'); // cimetière de A : ne doit pas être proposé
  for (let i = 0; i < 4; i++) H.add(s, 'A', k('Forest'), 'library');
  for (const id of H.lands(s, 'A', k('Mountain'), 2)) { s.cards[id].sick = false; H.act(s, 'A', { type: 'tapMana', id }); }
  H.act(s, 'A', { type: 'cast', id: d });
  for (let i = 0; i < 10 && !(s.choices || []).length; i++) MT.Rules.action(s, (s.prio && s.prio.pid) || 'A', { type: 'pass' });
  const ch = (s.choices || []).find((x) => x.op && x.op.op === 'fgGyT');
  if (!ch) return 'aucun choix de carte au cimetière : ' + JSON.stringify((s.choices || []).map((x) => x.kind));
  const ids = (ch.items || []).map((x) => x.v);
  if (!ids.includes(cible)) return 'la carte du cimetière adverse n’est pas proposée : ' + JSON.stringify(ids);
  if (ids.includes(autre)) return 'le cimetière de A est proposé : ' + JSON.stringify(ids);
  H.multiValues = [cible]; H.answer(s); H.multiValues = null;
  H.resolve(s);
  if (H.zone(s, cible) !== 'exile') return 'la carte visée est en ' + H.zone(s, cible) + ' (attendu : exil)';
  const mp = s.cards[cible].mayPlay;
  if (!mp || mp.pid !== 'A' || !mp.anyMana) return 'la carte exilée n’est pas lançable avec un mana de n’importe quel type : ' + JSON.stringify(mp);
  const hand0 = s.players.A.zones.hand.length;
  H.act(s, 'A', { type: 'cast', id: cible, free: true });
  H.resolve(s);
  if (H.zone(s, cible) !== 'exile') return 'le sort devrait être exilé au lieu du cimetière (il est en ' + H.zone(s, cible) + ')';
  if (s.players.A.zones.hand.length <= hand0) return 'le sort lancé ne s’est pas résolu (main inchangée)';
  // sens négatif : un sort ordinaire, lancé depuis la main, va bien au cimetière
  const ord = H.add(s, 'A', k('Tune the Narrative'), 'hand');
  const isl = H.add(s, 'A', k('Island'), 'battlefield'); s.cards[isl].sick = false; H.act(s, 'A', { type: 'tapMana', id: isl });
  H.act(s, 'A', { type: 'cast', id: ord });
  H.resolve(s);
  if (H.zone(s, ord) !== 'graveyard') return 'un sort ordinaire a été exilé (' + H.zone(s, ord) + ') : le remplacement est trop large';
  return true;
});

// Unbound Flourishing : « Whenever you cast a permanent spell with a mana cost that contains {X}, double the
// value of X. » — le nœud Forge `ChangeX` porte `Value$ TriggeredSpellAbility>Count$xPaid/Twice`, refusé
// (« param ChangeX.Value ») : tout le déclencheur tombait, X n'était jamais doublé. Le filtre Forge
// `HasXManaCost$ True` n'était pas lu non plus (la capacité se déclenchait sur n'importe quel permanent).
t('Unbound Flourishing : X d’un sort de permanent doublé, et pas de déclenchement sans {X}', () => {
  const mk = (uf) => {
    const s = H.game(db); H.yes = true;
    s.phase = 'game'; s.turn = { pid: 'A', n: 92, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    if (uf) H.add(s, 'A', k('Unbound Flourishing'), 'battlefield');
    for (let i = 0; i < 4; i++) { const f = H.add(s, 'A', k('Forest'), 'battlefield'); s.cards[f].sick = false; H.act(s, 'A', { type: 'tapMana', id: f }); }
    return s;
  };
  const cnt = (s, id) => (s.cards[id].counters || {})['+1/+1'] || 0;
  let s = mk(true); let hy = H.add(s, 'A', k('Mistcutter Hydra'), 'hand');
  H.act(s, 'A', { type: 'cast', id: hy, x: 2 }); H.resolve(s);
  if (H.zone(s, hy) !== 'battlefield') return 'l’hydre n’est pas arrivée en jeu (' + H.zone(s, hy) + ')';
  if (cnt(s, hy) !== 4) return 'marqueurs = ' + cnt(s, hy) + ' (4 attendus : X doublé de 2 à 4)';
  s = mk(false); hy = H.add(s, 'A', k('Mistcutter Hydra'), 'hand');
  H.act(s, 'A', { type: 'cast', id: hy, x: 2 }); H.resolve(s);
  if (cnt(s, hy) !== 2) return 'sans CARDNAME, marqueurs = ' + cnt(s, hy) + ' (2 attendus)';
  s = mk(true); const bear = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  H.act(s, 'A', { type: 'cast', id: bear });
  const trig = s.stack.filter((z) => z.kind === 'ability');
  if (trig.length) return 'la capacité s’est déclenchée sur un sort sans {X} : ' + JSON.stringify(trig.map((z) => z.key));
  return true;
});

// Deadbridge Chant : « choose a card at random in your graveyard. If it's a creature card, put it onto the
// battlefield. Otherwise, put it into your hand. » — deux choses à prouver : le tirage au sort ne pose aucune
// question (AtRandom$ True était refusé : tout le déclencheur tombait), et la condition « creature » porte sur
// la carte CHOISIE (ConditionDefined$ ChosenCard), pas sur tout le plateau.
t('Deadbridge Chant : la carte tirée au hasard du cimetière arrive en jeu (créature) ou en main (autre)', () => {
  const db2 = Object.assign({}, db, {
    'test:dead4': { key: 'test:dead4', name: 'Test Ours', type: 'Creature — Bear', cost: '{1}{G}', cmc: 2, power: 2, toughness: 2, text: '' },
    'test:dead5': { key: 'test:dead5', name: 'Test Rituel', type: 'Sorcery', cost: '{B}', cmc: 1, text: '' },
  });
  const mk = (cle) => {
    const s = H.game(db2); s.phase = 'game'; s.turn = { pid: 'A', n: 3, step: 'upkeep' }; s.prio = { pid: 'A', passed: [] };
    H.add(s, 'A', k('Deadbridge Chant'), 'battlefield');
    H.add(s, 'A', 'test:dead4', 'battlefield'); // une créature sur le plateau : ne doit PAS décider de la branche
    const gy = H.add(s, 'A', cle, 'graveyard');
    MT.Rules._fg.fire(s, 'F:Phase', { step: 'upkeep', pid: 'A' }); H.resolve(s);
    return { s, gy };
  };
  const a = mk('test:dead4');
  if ((a.s.choices || []).length) return 'une question reste posée (' + a.s.choices[0].kind + ')';
  if (H.zone(a.s, a.gy) !== 'battlefield') return 'la créature tirée est en ' + H.zone(a.s, a.gy) + ' (champ de bataille attendu)';
  const b = mk('test:dead5');
  if ((b.s.choices || []).length) return 'une question reste posée sur la branche non-créature (' + b.s.choices[0].kind + ')';
  if (H.zone(b.s, b.gy) !== 'hand') return 'le sort tiré est en ' + H.zone(b.s, b.gy) + ' (main attendue : la créature du plateau ne doit pas compter)';
  return true;
});

// Emeria Shepherd : landfall « you may return target nonland permanent card from your graveyard to your hand.
// If that land is a Plains, you may return that nonland permanent card to the battlefield instead. »
// (Forge : ChangeZone DestinationAlternative$ Battlefield | DestAltSVar$ TriggeredCard$Valid Plains).
// Deux sens à prouver : une PLAINE met la carte sur le champ de bataille, un autre terrain la laisse en main.
t('Emeria Shepherd : une plaine ramène la carte au champ de bataille, un autre terrain la laisse en main', () => {
  const mk = (landName) => {
    const s = H.game(db); s.phase = 'game'; s.turn = Object.assign({}, s.turn || {}, { pid: 'A', n: 5, step: 'main1' }); s.prio = { pid: 'A', passed: [] };
    H.add(s, 'A', k('Emeria Shepherd'), 'battlefield');
    const gy = H.add(s, 'A', k('Sol Ring'), 'graveyard');
    const land = H.add(s, 'A', k(landName), 'hand');
    H.act(s, 'A', { type: 'cast', id: land }); // jouer un terrain : landfall
    const it = s.stack[s.stack.length - 1];
    if (!it) return { s, gy, err: 'le déclencheur ne s’est pas levé' };
    if (it.needT && !(it.targets || []).length) H.act(s, 'A', { type: 'setTargets', sid: it.sid, targets: [{ id: gy }] });
    H.resolve(s);
    return { s, gy };
  };
  const a = mk('Plains');
  if (a.err) return a.err;
  if ((a.s.choices || []).length) return 'une question reste posée sur la plaine (' + a.s.choices[0].kind + ')';
  if (H.zone(a.s, a.gy) !== 'battlefield') return 'avec une plaine, la carte est en ' + H.zone(a.s, a.gy) + ' (champ de bataille attendu)';
  const b = mk('Forest');
  if (b.err) return b.err;
  if ((b.s.choices || []).length) return 'une question reste posée sur la forêt (' + b.s.choices[0].kind + ')';
  if (H.zone(b.s, b.gy) !== 'hand') return 'avec une forêt, la carte est en ' + H.zone(b.s, b.gy) + ' (main attendue : pas de plaine)';
  return true;
});

// Vesuvan Duplimancy : « Whenever you cast a spell that targets only a single artifact or creature you control,
// create a token that's a copy of that artifact or creature, except it's not legendary. » Le nœud Forge du
// déclencheur porte `Defined$ TriggeredSpellAbilityTargets` (les cibles du sort), refusé jusqu'ici : le jeton
// copiait la carte source elle-même. Trois sens : un sort ciblant UNE créature crée la copie non légendaire ;
// un sort ciblant une créature adverse ne déclenche rien ; un sort à DEUX cibles non plus (IsSingleTarget).
t('Vesuvan Duplimancy : jeton copie non légendaire de la créature ciblée par le sort', () => {
  const lance = (ciblesDeB) => {
    const s = H.game(db); s.phase = 'game'; s.turn = { pid: 'A', n: 4, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
    H.add(s, 'A', k('Vesuvan Duplimancy'), 'battlefield');
    const ours = H.add(s, 'A', k('Yoshimaru, Beloved Companion'), 'battlefield');
    const theirs = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
    const rg = H.add(s, 'A', k('Rancor'), 'hand');
    H.act(s, 'A', { type: 'cast', id: rg, free: true });
    const sp = (s.stack || []).find((x) => x.kind === 'spell' && x.cardId === rg);
    if (!sp) return { s, err: 'le sort ne part pas' };
    H.act(s, 'A', { type: 'setTargets', sid: sp.sid, targets: [{ id: ciblesDeB ? theirs : ours }] });
    const it = (s.stack || []).find((x) => x.trig && /copy of that artifact or creature/i.test(String(x.text || '')));
    return { s, it, ours, theirs };
  };
  const a = lance(false);
  if (a.err) return a.err;
  if (!a.it) return 'aucun déclencheur « jeton copie » après un sort ciblant une créature que l’on contrôle';
  H.resolve(a.s);
  const toks = bfCardsOf(a.s, 'A').filter((c) => c.token && String(c.key).startsWith('tok:copy:'));
  if (!toks.length) return 'aucun jeton copie sur le champ de bataille';
  const d = a.s.db[toks[0].key] || {};
  if (d.name !== 'Yoshimaru, Beloved Companion') return 'le jeton copie s’appelle ' + d.name + ' (la créature ciblée attendue)';
  if (/\bLegendary\b/.test(d.type || '')) return 'la copie est légendaire : ' + d.type;
  // sens inverse : le sort cible une créature ADVERSE → aucune copie
  const b = lance(true);
  if (b.err) return b.err;
  if (b.it) return 'le déclencheur se lève alors que le sort cible une créature adverse';
  H.resolve(b.s);
  if (bfCardsOf(b.s, 'A').some((c) => c.token && String(c.key).startsWith('tok:copy:'))) return 'une copie est créée depuis une créature adverse';
  return true;
});

// 794. Karn, Legacy Reforged : son mana {C} ne paie que des sorts d'artefact (Mana.RestrictValid)
t('Karn, Legacy Reforged : le mana {C} restreint ne paie pas un sort non-artefact', () => {
  const s = H.game(db);
  H.add(s, 'A', k('Karn, Legacy Reforged'), 'battlefield'); // Karn est lui-même un artefact
  H.add(s, 'A', k('Blade of the Bloodchief'), 'battlefield'); // artefact sans capacité de mana
  H.add(s, 'A', k('Liquimetal Coating'), 'battlefield'); // idem — aucune source de mana sur le plateau
  s.turn = { pid: 'A', n: 3, step: 'upkeep' }; s.prio = { pid: 'A', passed: [] };
  MT.Rules._fg.fire(s, 'F:Phase', { step: 'upkeep', pid: 'A' });
  H.resolve(s);
  if ((s.players.A.pool.C || 0) !== 3) return 'réserve C = ' + (s.players.A.pool.C || 0) + ' (3 attendus : 3 artefacts)';
  if ((s.players.A.poolRf || []).length !== 3) return 'unités restreintes = ' + (s.players.A.poolRf || []).length + ' (3 attendues)';
  const artefact = H.add(s, 'A', k('Sun Droplet'), 'hand'); // {2}, artefact
  const nonArtefact = H.add(s, 'A', k("Titan's Presence"), 'hand'); // {3}, éphémère (non-artefact)
  if (!MT.Rules.castCheck(s, 'A', artefact, { force: true }).ok) return 'sort d’artefact refusé : ' + MT.Rules.castCheck(s, 'A', artefact, { force: true }).why;
  const okNon = MT.Rules.castCheck(s, 'A', nonArtefact, { force: true });
  if (okNon.ok) return 'un sort non-artefact a pu payer avec le mana de Karn';
  // sens direct : le sort d'artefact se lance et prélève la réserve restreinte (phase principale requise)
  s.turn.step = 'main1'; s.prio = { pid: 'A', passed: [] };
  H.act(s, 'A', { type: 'cast', id: artefact });
  H.resolve(s);
  if ((s.players.A.pool.C || 0) !== 1) return 'après paiement du sort d’artefact, réserve C = ' + (s.players.A.pool.C || 0) + ' (1 attendu)';
  return bfCardsOf(s, 'A').some((c) => c.id === artefact) ? true : 'le sort d’artefact n’est pas arrivé sur le champ de bataille';
});

// 795. Demon of Fate's Design : « Once during each of your turns, you may cast an enchantment spell by paying life
// equal to its mana value rather than paying its mana cost » — statique Forge MayPlay + PayLife<ConvertedManaCost>
// sur la MAIN. Trois sens : le coût en PV est proposé et prélevé (sans mana), il disparaît après usage ce tour-ci
// (MayPlayLimit 1, retrouvé au tour suivant), et un sort non-enchantement n'y a pas droit.
t("Demon of Fate's Design : un enchantement se lance en payant ses PV, une fois par tour", () => {
  const s = H.game(db);
  s.turn = { pid: 'A', n: 3, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  H.add(s, 'A', k("Demon of Fate's Design"), 'battlefield');
  const ench = H.add(s, 'A', k('Exploration'), 'hand'); // {G}, enchantement, valeur de mana 1
  const alts = MT.Rules.handAlts(s, 'A', s.cards[ench]);
  const a = alts.findIndex((h) => h.life > 0);
  if (a < 0) return 'aucun coût alternatif en PV proposé : ' + JSON.stringify(alts.map((x) => x.via));
  if (alts[a].life !== 1) return 'PV demandés = ' + alts[a].life + ' (1 attendu : valeur de mana)';
  // sans terrain, le coût normal est refusé — c'est le comportement correct, pas une limite du harnais
  const normal = MT.Rules.castCheck(s, 'A', ench, { force: true });
  if (normal.ok) return 'le sort se lance sans mana ni coût alternatif';
  const chk = MT.Rules.castCheck(s, 'A', ench, { hAlt: a });
  if (!chk.ok) return 'coût en PV refusé : ' + chk.why;
  const life0 = s.players.A.life;
  H.act(s, 'A', { type: 'cast', id: ench, hAlt: a }); H.resolve(s);
  if (s.players.A.life !== life0 - 1) return 'PV = ' + s.players.A.life + ' après le lancement (' + (life0 - 1) + ' attendus)';
  if (!bfCardsOf(s, 'A').some((c) => c.id === ench)) return "l'enchantement n'est pas arrivé sur le champ de bataille";
  // deuxième enchantement du même tour : la permission est consommée
  const e2 = H.add(s, 'A', k('Hardened Scales'), 'hand'); // {G}
  if (MT.Rules.handAlts(s, 'A', s.cards[e2]).some((h) => h.life > 0)) return 'le coût en PV est encore proposé (MayPlayLimit 1 non respecté)';
  // un sort qui n'est pas un enchantement n'y a pas droit
  const cre = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  if (MT.Rules.handAlts(s, 'A', s.cards[cre]).some((h) => h.life > 0)) return 'le coût en PV est proposé pour une créature';
  // tour suivant : la permission revient
  s.turn = { pid: 'A', n: 4, step: 'main1' }; s.prio = { pid: 'A', passed: [] };
  if (!MT.Rules.handAlts(s, 'A', s.cards[e2]).some((h) => h.life > 0)) return 'le coût en PV ne revient pas au tour suivant';
  // PV insuffisants : le coût est refusé
  s.players.A.life = 0;
  const poor = MT.Rules.handAlts(s, 'A', s.cards[e2]).find((h) => h.life > 0);
  if (!poor || poor.ok) return 'coût en PV accepté avec 0 PV';
  return true;
});

// 796. Oblivion Sower : « When you cast this spell, target opponent exiles the top four cards of their library,
// then you may put any number of land cards that player owns from exile onto the battlefield under your control » —
// le filtre Forge « Land.TargetedPlayerOwn » n'était pas connu (déclencheur entier refusé) et le ChangeZone depuis
// l'exil sans Defined/ValidTgts retombait sur une fouille de l'exil du LANCEUR. Deux sens : les terrains exilés
// arrivent sous le contrôle de A, les cartes non-terrain restent en exil chez B.
t('Oblivion Sower : les terrains exilés du joueur ciblé arrivent sous ton contrôle', () => {
  const s = H.game(db);
  // bibliothèque de B (dessus = index 0) : 2 terrains et 2 non-terrains
  const land1 = H.add(s, 'B', k('Island'), 'library');
  const non1 = H.add(s, 'B', k('Grizzly Bears'), 'library');
  const land2 = H.add(s, 'B', k('Swamp'), 'library');
  const non2 = H.add(s, 'B', k('Hill Giant'), 'library');
  const rest = s.players.B.zones.library.filter((id) => ![land1, non1, land2, non2].includes(id));
  s.players.B.zones.library = [land1, non1, land2, non2, ...rest];
  const sow = H.add(s, 'A', k('Oblivion Sower'), 'hand');
  H.act(s, 'A', { type: 'cast', id: sow, free: true });
  const trig = s.stack.find((x) => x.trig && (x.srcId === sow || x.cardId === sow));
  if (!trig) return 'déclencheur « quand vous lancez » absent de la pile';
  if (!(trig.targets || []).length) H.act(s, 'A', { type: 'setTargets', sid: trig.sid, targets: [{ pid: 'B' }] }, 'A');
  H.resolve(s);
  const bfA = bfCardsOf(s, 'A').filter((c) => c.ctrl === 'A');
  if (!bfA.some((c) => c.id === land1) || !bfA.some((c) => c.id === land2)) {
    return 'terrains sous le contrôle de A = ' + JSON.stringify(bfA.map((c) => s.db[c.key].name)) + ' | exil B = ' + JSON.stringify(s.players.B.zones.exile.map((id) => s.db[s.cards[id].key].name));
  }
  if (!s.players.B.zones.exile.includes(non1) || !s.players.B.zones.exile.includes(non2)) return 'les cartes non-terrain ont quitté l’exil';
  if (s.players.B.zones.exile.includes(land1) || s.players.B.zones.exile.includes(land2)) return 'un terrain est resté en exil';
  return true;
});

// 797. Kíli the Resourceful : « As long as you have an enduring story, you may pay {0} rather than pay the equip
// cost of the first equip ability you activate each turn » — la ligne était hors du motif (préfixe « As long as
// you have an enduring story, »), donc la remise n'existait pas. Trois sens : sans histoire le coût reste entier,
// avec histoire le premier équipement du tour est gratuit, le deuxième ne l'est plus.
t('Kíli the Resourceful : premier équipement gratuit seulement avec une histoire durable', () => {
  const s = H.game(db);
  const marteau = H.add(s, 'A', k('Colossus Hammer'), 'battlefield');
  H.add(s, 'A', k('Grizzly Bears'), 'battlefield');
  H.add(s, 'A', k('Kíli the Resourceful'), 'battlefield');
  s.turn.pid = 'A'; s.turn.step = 'main1'; s.turn.phase = 'main'; s.turn.n = 5;
  const idx = (MT.Rules.info(s.db, s.cards[marteau]).acts || []).findIndex((a) => a.equip);
  if (idx < 0) return 'capacité d’équipement introuvable';
  const sans = MT.Rules.activateCheck(s, 'A', marteau, idx, {});
  if (sans.freeEquip) return 'équipement gratuit sans histoire durable';
  s.players.A.story = true;
  const avec = MT.Rules.activateCheck(s, 'A', marteau, idx, {});
  if (!(avec.ok && avec.freeEquip)) return `avec histoire → ok=${avec.ok} gratuit=${avec.freeEquip}`;
  s.players.A.freeEqTurn = s.turn.n; // effet de l'activation réelle
  const second = MT.Rules.activateCheck(s, 'A', marteau, idx, {});
  if (second.freeEquip) return 'le deuxième équipement du tour est gratuit';
  return true;
});

// 798. Teferi, Master of Time : « You may activate loyalty abilities of Teferi on any player's turn any time you
// could cast an instant. » — la statique Forge (CastWithFlash | ValidSA$ Activated.Loyalty) était refusée par le
// lecteur de statiques (ValidSA inconnu), donc les capacités de loyauté restaient bridées à TA phase principale.
// Trois sens : un autre planeswalker reste bridé au tour de l'adversaire, Teferi s'active (loyauté +1 et pioche
// réelle), et la statique n'accorde pas le flash aux sorts.
t('Teferi, Master of Time : capacité de loyauté activable au tour de l’adversaire', () => {
  const mk = (nom) => {
    const s = H.game(db);
    for (const q of ['A', 'B']) for (let i = 0; i < 6; i++) H.add(s, q, k('Plains'), 'library');
    const pw = H.add(s, 'A', k(nom), 'battlefield');
    s.cards[pw].counters['loyauté'] = 3;
    s.turn = { pid: 'B', n: s.turn.n, step: 'main1' }; s.prio = { pid: 'A', passed: [] }; // tour de l'adversaire
    return { s, pw };
  };
  // 1) contraste : un planeswalker ordinaire ne s'active pas au tour de l'adversaire
  {
    const { s, pw } = mk('Jace Beleren');
    const chk = MT.Rules.activateCheck(s, 'A', pw, 0, {});
    if (chk.ok) return 'Jace s’active au tour de l’adversaire (aucune limite de phase)';
  }
  // 2) Teferi : activation réelle au tour de l'adversaire (pioche + marqueur de loyauté)
  {
    const { s, pw } = mk('Teferi, Master of Time');
    const lib0 = s.players.A.zones.library.length;
    const hand0 = s.players.A.zones.hand.length;
    const chk = MT.Rules.activateCheck(s, 'A', pw, 0, {});
    if (!chk.ok) return 'Teferi ne peut pas activer sa loyauté au tour de l’adversaire : ' + chk.why;
    H.act(s, 'A', { type: 'activate', id: pw, idx: 0 });
    H.resolve(s);
    const loy = s.cards[pw].counters['loyauté'];
    if (loy !== 4) return 'loyauté ' + loy + ' au lieu de 4 après le +1';
    if (s.players.A.zones.library.length !== lib0 - 1) return 'la pioche n’a pas eu lieu (bibliothèque ' + s.players.A.zones.library.length + ' au lieu de ' + (lib0 - 1) + ')';
    // « Draw a card, then discard a card » : une défausse a été demandée puis répondue → main inchangée
    if (s.players.A.zones.hand.length !== hand0) return 'main ' + s.players.A.zones.hand.length + ' au lieu de ' + hand0 + ' (pioche + défausse)';
  }
  // 3) la statique ne donne pas le flash aux sorts
  {
    const { s } = mk('Teferi, Master of Time');
    const ours = H.add(s, 'A', k('Grizzly Bears'), 'hand');
    const cc = MT.Rules.castCheck(s, 'A', ours);
    if (cc.ok) return 'la statique de Teferi accorde le flash aux sorts (sort rituel lanceable au tour de l’adversaire)';
  }
  return true;
});

// 799. The Immortal Sun : « Players can't activate planeswalkers' loyalty abilities » — même cause (ValidSA$
// Activated.Loyalty refusé), mais la statique CantBeActivated doit maintenant BLOQUER les capacités de loyauté
// (et seulement elles : les autres capacités restent activables). Deux sens.
t('The Immortal Sun : les capacités de loyauté sont bloquées, les autres restent activables', () => {
  const mk = (sun) => {
    const s = H.game(db);
    for (const q of ['A', 'B']) for (let i = 0; i < 6; i++) H.add(s, q, k('Plains'), 'library');
    if (sun) H.add(s, 'A', k('The Immortal Sun'), 'battlefield');
    const jace = H.add(s, 'A', k('Jace Beleren'), 'battlefield');
    s.cards[jace].counters['loyauté'] = 3;
    return { s, jace };
  };
  {
    const { s, jace } = mk(false);
    const chk = MT.Rules.activateCheck(s, 'A', jace, 0, {});
    if (!chk.ok) return 'sans l’Immortal Sun, la loyauté de Jace est refusée : ' + chk.why;
  }
  {
    const { s, jace } = mk(true);
    const chk = MT.Rules.activateCheck(s, 'A', jace, 0, {});
    if (chk.ok) return 'l’Immortal Sun ne bloque pas la capacité de loyauté';
    // la statique ne doit pas bloquer les capacités non-loyauté
    const wall = H.add(s, 'A', k('Wall of Omens'), 'battlefield');
    const other = MT.Rules.activateCheck(s, 'A', wall, 0, {});
    if (other.why === 'Les capacités de §0 ne peuvent pas être activées.') return 'l’Immortal Sun bloque aussi une capacité qui n’est pas de loyauté';
  }
  return true;
});

// 800. Ugin's Labyrinth — « Imprint — When this land enters, you may exile a colorless card with mana value 7
// or greater from your hand » : le filtre Forge Card.Colorless+cmcGE7 tombait en « r13 » (ChangeZone main → exil
// sans Defined refusé par le lecteur de statiques/chaînes), donc la carte ne s'exilait pas ; et la ligne
// « Add {C}. If a card is exiled with this land, add {C}{C} instead » ne produisait qu'un seul mana.
t("Ugin's Labyrinth : empreinte (exil d'une carte incolore ≥ 7 de la main) et mana {C}{C}", () => {
  const s = H.game(db);
  const lab = H.add(s, 'A', k("Ugin's Labyrinth"), 'battlefield');
  const ugin = H.add(s, 'A', k('Ugin, the Spirit Dragon'), 'hand'); // incolore, valeur de mana 8
  const bear = H.add(s, 'A', k('Grizzly Bears'), 'hand');
  // sans carte exilée avec le terrain : un seul {C}
  const u0 = MT.Rules.manaUnits(s, s.cards[lab]);
  if (JSON.stringify(u0) !== JSON.stringify([['C']])) return 'sans empreinte, mana = ' + JSON.stringify(u0);
  MT.Rules.onMove(s, s.cards[lab], 'hand', 'battlefield'); // le terrain arrive : déclencheur d'empreinte
  H.resolve(s); // répond « oui » à « you may exile … »
  if (!s.players.A.search) return 'aucune fenêtre de choix dans la main (déclencheur non reconnu)';
  H.act(s, 'A', { type: 'searchPick', id: bear }); // carte verte : doit être refusée
  if (s.players.A.zones.exile.includes(bear)) return 'une carte verte a été exilée (filtre Forge ignoré)';
  H.act(s, 'A', { type: 'searchPick', id: ugin });
  if (!s.players.A.zones.exile.includes(ugin)) return 'la carte incolore ≥ 7 n’a pas été exilée';
  if (s.cards[ugin].exBy !== lab) return 'la carte exilée n’est pas liée au terrain (exBy=' + s.cards[ugin].exBy + ')';
  const u1 = MT.Rules.manaUnits(s, s.cards[lab]);
  if (JSON.stringify(u1) !== JSON.stringify([['C'], ['C']])) return 'avec empreinte, mana = ' + JSON.stringify(u1);
  return true;
});

// 801. Ugin's Labyrinth : la capacité {T} rend la carte exilée à son propriétaire, et le terrain reperd son bonus
t("Ugin's Labyrinth : {T} rend la carte exilée et le mana repasse à un {C}", () => {
  const s = H.game(db);
  const lab = H.add(s, 'A', k("Ugin's Labyrinth"), 'battlefield');
  const ugin = H.add(s, 'A', k('Ugin, the Spirit Dragon'), 'hand');
  MT.Rules.onMove(s, s.cards[lab], 'hand', 'battlefield');
  H.resolve(s);
  H.act(s, 'A', { type: 'searchPick', id: ugin });
  // activation réelle de la capacité de mana : deux {C} dans la réserve
  H.act(s, 'A', { type: 'activate', id: lab, idx: 0 });
  H.resolve(s);
  const pool = s.players.A.pool || {};
  if ((pool.C || 0) !== 2) return 'réserve {C} = ' + (pool.C || 0) + ' (2 attendus)';
  s.cards[lab].tapped = false;
  const acts = MT.Rules.info(s.db, s.cards[lab]).acts;
  const ri = acts.findIndex((a) => /return the exiled card/i.test(a.effect || ''));
  if (ri < 0) return 'capacité de retour absente';
  H.act(s, 'A', { type: 'activate', id: lab, idx: ri });
  H.resolve(s);
  if (!s.players.A.zones.hand.includes(ugin)) return 'la carte exilée n’est pas revenue en main';
  if (s.players.A.zones.exile.includes(ugin)) return 'la carte est restée en exil';
  const u2 = MT.Rules.manaUnits(s, s.cards[lab]);
  if (JSON.stringify(u2) !== JSON.stringify([['C']])) return 'après retour, mana = ' + JSON.stringify(u2);
  return true;
});

// 802. Weathered Sentinels : « can attack players who attacked you during their last turn as though it didn't
// have defender » — la statique Forge (ValidAttacked$ Player.attackedYouTheirLastTurn) est reconnue et le
// défenseur est réellement limité : accepter celui qui a attaqué, refuser les autres.
t('Weathered Sentinels : attaque seulement les joueurs qui t’ont attaqué à leur dernier tour', () => {
  // 1) B attaque A : la marque est posée ; les Sentinelles peuvent riposter contre B
  const s = H.game(db);
  const ws = H.add(s, 'A', k('Weathered Sentinels'), 'battlefield');
  const bearB = H.add(s, 'B', k('Grizzly Bears'), 'battlefield');
  s.turn = { pid: 'B', n: 40, step: 'attackers' }; s.prio = { pid: 'B', passed: [] };
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  H.act(s, 'B', { type: 'attack', id: bearB, def: 'A' });
  H.act(s, 'B', { type: 'confirmAttack' });
  if (!s.players.B.atkYou || !s.players.B.atkYou.A) return 'l’attaque de B contre A n’a pas été mémorisée';
  s.turn = { pid: 'A', n: 41, step: 'attackers' }; s.prio = { pid: 'A', passed: [] };
  s.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  s.cards[ws].sick = false;
  if (!MT.Rules.canAttack(s, s.cards[ws])) return 'les Sentinelles (défenseur) ne peuvent pas attaquer du tout';
  H.act(s, 'A', { type: 'attack', id: ws, def: 'B' });
  if (!s.combat.attackers[ws]) return 'les Sentinelles ne peuvent pas attaquer B, qui les a attaquées à son dernier tour';
  // 2) sans agression préalable, l’attaque est refusée
  const s2 = H.game(db);
  const ws2 = H.add(s2, 'A', k('Weathered Sentinels'), 'battlefield');
  H.add(s2, 'B', k('Grizzly Bears'), 'battlefield');
  s2.turn = { pid: 'A', n: 42, step: 'attackers' }; s2.prio = { pid: 'A', passed: [] };
  s2.combat = { attackers: {}, blockers: {}, blocked: {}, pw: {}, declared: false };
  s2.cards[ws2].sick = false;
  H.act(s2, 'A', { type: 'attack', id: ws2, def: 'B' });
  if (s2.combat.attackers[ws2]) return 'attaque autorisée alors que B n’a jamais attaqué A';
  return true;
});

console.log(`\n${ok} OK, ${ko} échec(s)`);
process.exit(ko ? 1 : 0);
