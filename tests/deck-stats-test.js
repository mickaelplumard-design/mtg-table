// Tests des fonctions pures d'analyse de deck (js/deck.js) : courbe, coût, bracket.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const window = {};
new Function('window', fs.readFileSync(path.join(__dirname, '..', 'js', 'deck.js'), 'utf8'))(window);
const D = window.MT.Deck;

const db = {
  bear: { name: 'Grizzly Bears', nameFr: 'Ours brun', type: 'Creature — Bear', cmc: 2, text: '' },
  elf: { name: 'Llanowar Elves', nameFr: 'Elfes de Llanowar', type: 'Creature — Elf Druid', cmc: 1, text: '' },
  ring: { name: 'Sol Ring', nameFr: 'Anneau de mana', type: 'Artifact', cmc: 1, text: '' },
  cult: { name: 'Cultivate', nameFr: 'Cultiver', type: 'Sorcery', cmc: 3, text: '' },
  forest: { name: 'Forest', nameFr: 'Forêt', type: 'Basic Land — Forest', cmc: 0, text: '' },
  // MDFC : recto créature / verso terrain -> sort (recto), pas un terrain.
  trawler: { name: 'Boggart Trawler // Boggart Bog', nameFr: 'Boggart Trawler // Boggart Bog', type: 'Creature — Goblin // Land', cmc: 3, faces: [{ type: 'Creature — Goblin' }, { type: 'Land' }], text: '' },
  // MDFC : recto terrain / verso sort -> terrain.
  mire: { name: 'Fell the Profane // Fell Mire', nameFr: 'Fell the Profane // Fell Mire', type: 'Sorcery // Land', cmc: 4, faces: [{ type: 'Land' }, { type: 'Sorcery' }], text: '' },
  companion: { name: 'Lurrus of the Dream-Den', type: 'Legendary Creature', cmc: 3, text: '' },
  // Game Changers du 14 décembre 2026
  tithe: { name: 'Smothering Tithe', nameFr: 'Tithe Étouffant', type: 'Enchantment', cmc: 4, text: '' },
  study: { name: 'Rhystic Study', nameFr: 'Étude rhystique', type: 'Enchantment', cmc: 3, text: '' },
  rift: { name: 'Cyclonic Rift', nameFr: 'Faille cyclonique', type: 'Instant', cmc: 2, text: '' },
  tutor: { name: 'Demonic Tutor', nameFr: 'Tuteur démoniaque', type: 'Sorcery', cmc: 2, text: '' },
  grisel: { name: 'Griselbrand', type: 'Legendary Creature', cmc: 8, text: '' },
  biorhythm: { name: 'Biorhythm', type: 'Sorcery', cmc: 8, text: '' }, // retiré de la liste GC le 14/12/2026
  chrome: { name: 'Chrome Mox', type: 'Artifact', cmc: 0, text: '' },
  crypt: { name: 'Gemstone Caverns', type: 'Land', cmc: 0, text: '' },
  geddon: { name: 'Armageddon', nameFr: 'Armageddon', type: 'Sorcery', cmc: 4, text: 'Destroy all lands.' },
  warp: { name: 'Time Warp', type: 'Sorcery', cmc: 5, text: 'Take an extra turn after this one.' },
  mastery: { name: 'Temporal Mastery', type: 'Sorcery', cmc: 7, text: 'Take an extra turn after this one.' },
  customLandWipe: { name: 'Test Cataclysme', type: 'Sorcery', cmc: 5, text: 'Destroy all lands. They can’t be regenerated.' },
  // 4e carte GC non fast mana
  kit: { name: 'Displacer Kitten', type: 'Creature', cmc: 4, text: '' },
  // 7e carte GC
  oracle: { name: "Thassa's Oracle", type: 'Creature', cmc: 2, text: '' },
  breach: { name: 'Underworld Breach', type: 'Enchantment', cmc: 2, text: '' },
};

// 1. Courbe et statistiques : 2 ours (2), 1 elfe (1), 1 anneau (1), 1 cultivate (3), 10 forêts ; compagnon exclu.
const cards = [
  { key: 'bear', n: 2 }, { key: 'elf', n: 1 }, { key: 'ring', n: 1 }, { key: 'cult', n: 1 },
  { key: 'trawler', n: 1 }, { key: 'mire', n: 1 }, { key: 'forest', n: 10 },
];
const st = D.deckStats(cards, db);
assert.strictEqual(st.totalCards, 17, 'total sans compagnon');
assert.strictEqual(st.landCount, 11, 'forêts + MDFC terrain recto');
assert.strictEqual(st.spellCount, 6, 'sorts = 2 ours + elfe + anneau + cultivate + trawler');
assert.strictEqual(st.modes.spells[0], 0);
assert.strictEqual(st.modes.spells[1], 2, 'elfe + anneau');
assert.strictEqual(st.modes.spells[2], 2, '2 ours');
assert.strictEqual(st.modes.spells[3], 2, 'cultivate + trawler (cmc 3)');
assert.strictEqual(st.modes.creatures[2], 2);
assert.strictEqual(st.modes.creatures[1], 1);
assert.strictEqual(st.modes.permanents[1], 2);
assert.strictEqual(st.modes.permanents[3], 1, 'cultivate n’est pas un permanent');
assert.strictEqual(st.totalMv, 2 * 2 + 1 + 1 + 3 + 3, 'total valeur de mana');
assert.ok(Math.abs(st.avgWithoutLands - 12 / 6) < 1e-9);
assert.ok(Math.abs(st.avgWithLands - 12 / 17) < 1e-9);
assert.strictEqual(st.medianWithoutLands, 2);
assert.strictEqual(st.medianWithLands, 0);
const withComp = D.deckStats(cards.concat([{ key: 'companion', n: 1, comp: true }]), db);
assert.strictEqual(withComp.totalCards, 17, 'le compagnon est exclu');
// la sélection par coût garde le nom français et les exemplaires
assert.deepStrictEqual(st.byMv.spells[2].map((x) => [x.name, x.n]), [['Ours brun', 2]]);

// 2. Bracket : plancher et règles du 14 décembre 2026
const br = (extra) => D.deckBracket(cards.concat(extra || []), db);
assert.strictEqual(br([]).bracket, 1);
assert.strictEqual(br([]).label, 'Exhibition');
assert.strictEqual(br([{ key: 'grisel', n: 1 }]).bracket, 3, 'Griselbrand est bien un Game Changer actuel');
assert.strictEqual(br([{ key: 'biorhythm', n: 1 }]).bracket, 1, 'Biorhythm ne doit plus compter comme Game Changer');
assert.strictEqual(br([{ key: 'chrome', n: 1 }]).bracket, 4, 'Permanent Fast Mana interdit en bracket 3');
assert.strictEqual(br([{ key: 'crypt', n: 1 }]).bracket, 4, 'Gemstone Caverns = fast mana');
assert.strictEqual(br([{ key: 'tithe', n: 1 }, { key: 'study', n: 1 }, { key: 'rift', n: 1 }]).bracket, 3);
assert.strictEqual(br([{ key: 'tithe', n: 1 }, { key: 'study', n: 1 }, { key: 'rift', n: 1 }, { key: 'tutor', n: 1 }]).bracket, 4, '4 Game Changers');
assert.strictEqual(br([{ key: 'tithe', n: 1 }, { key: 'study', n: 1 }, { key: 'rift', n: 1 }, { key: 'tutor', n: 1 }, { key: 'kit', n: 1 }, { key: 'oracle', n: 1 }, { key: 'breach', n: 1 }]).bracket, 5, '7 Game Changers');
assert.strictEqual(br([{ key: 'geddon', n: 1 }]).bracket, 5, 'terrain denial massive');
assert.strictEqual(br([{ key: 'customLandWipe', n: 1 }]).bracket, 5, 'détection par texte');
assert.strictEqual(br([{ key: 'warp', n: 1 }]).bracket, 1, 'un seul tour supplémentaire autorisé');
assert.strictEqual(br([{ key: 'warp', n: 1 }, { key: 'mastery', n: 1 }]).bracket, 4, '2 tours supplémentaires');
// fast mana + 4-6 GC reste 4 ; 4 fast mana passe 5
assert.strictEqual(br([{ key: 'tithe', n: 1 }, { key: 'study', n: 1 }, { key: 'rift', n: 1 }, { key: 'chrome', n: 1 }]).bracket, 4);
assert.strictEqual(D.deckBracket([{ key: 'chrome', n: 1 }, { key: 'crypt', n: 1 }, { key: 'tithe', n: 1 }, { key: 'study', n: 1 }, { key: 'rift', n: 1 }], db).bracket, 4, '2 fast mana + 5 GC');
// 3. Mana : production par couleur (sources) et symboles colorés dans les coûts
const manaDb = {
  cmd: { name: 'Cmd', type: 'Legendary Creature', cost: '{G}{W}', text: '' },
  forest: { name: 'Forest', type: 'Basic Land — Forest', cost: '', text: '' },
  garden: { name: 'Temple Garden', type: 'Land — Forest Plains', cost: '', text: '' },
  tower: { name: 'Command Tower', type: 'Land', cost: '', text: "{T}: Add one mana of any color in your commander's color identity.",
    forge: 'Name:Command Tower\nA:AB$ Mana | Cost$ T | Produced$ Combo ColorIdentity | SpellDescription$ Add one mana of any color in your commander\'s color identity.' },
  birds: { name: 'Birds of Paradise', type: 'Creature — Bird', cost: '{G}', text: '{T}: Add one mana of any color.',
    forge: 'Name:Birds of Paradise\nA:AB$ Mana | Cost$ T | Produced$ Any | SpellDescription$ Add one mana of any color.' },
  sol: { name: 'Sol Ring', type: 'Artifact', cost: '{1}', text: '', forge: 'Name:Sol Ring\nA:AB$ Mana | Cost$ T | Produced$ C | Amount$ 2' },
  hybrid: { name: 'Hybrid', type: 'Creature', cost: '{W/U}{2/R}{B/P}{C}', text: '' },
  comp: { name: 'Comp', type: 'Creature', cost: '{U}{U}{U}', text: '' },
};
const ms = D.manaStats([
  { key: 'cmd', n: 1, cmd: true }, { key: 'forest', n: 2 }, { key: 'garden', n: 1 },
  { key: 'tower', n: 1 }, { key: 'birds', n: 1 }, { key: 'sol', n: 1 }, { key: 'hybrid', n: 1 },
  { key: 'comp', n: 1, comp: true },
], manaDb);
assert.deepStrictEqual([ms.identity.sort().join(''), ms.production.G, ms.production.W, ms.production.C], ['GW', 5, 3, 1], 'production : identité GW, forêts, double, tour, oiseaux, anneau ; compagnon exclu');
assert.strictEqual(ms.production.U, 0, 'aucune source bleue hors any-color limitée à l’identité');
assert.deepStrictEqual([ms.pips.W, ms.pips.U, ms.pips.B, ms.pips.R, ms.pips.G, ms.pips.C], [1.5, 0.5, 1, 0.5, 2, 1], 'coûts : hybride, phyrexien, incolore, générique ignoré');
console.log('Tests analyse de deck : OK');
