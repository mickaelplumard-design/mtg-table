'use strict';
const assert = require('node:assert/strict');
global.window = { MT: {} };
require('../js/combo-index.js');
require('../js/deck.js');
function themes(...rows) {
  const db = {}, cards = rows.map(([n, text, type = 'Sorcery', cmd = false, name], i) => {
    db[i] = { text, type, name }; return { key: String(i), n, cmd };
  });
  const result = window.MT.Deck.deckMechanics(cards, db);
  assert.ok(result.length <= 3);
  return result.map(x => x.label);
}
function has(label, ...rows) { const got = themes(...rows); assert.ok(got.includes(label), `${label} absent : ${got}`); }
const fynn = themes([1,'Whenever a creature you control with deathtouch deals combat damage to a player, that player gets two poison counters.', 'Creature — Human', true], [10,'Deathtouch','Creature — Elf'], [12,'Deathtouch','Creature — Snake'], [7,'Proliferate.']);
assert.deepEqual(fynn.sort(), ['Contact mortel','Poison','Prolifération'].sort());
assert.ok(!themes([12,'Infect','Creature — Horror']).includes('Contact mortel'));
assert.ok(!themes([10,'','Creature — Elf'],[21,'','Creature — Human']).includes('Tribal elfes'));
has('Tribal elfes', [1,'Other Elves you control get +1/+1.', 'Creature — Elf', true], [10,'','Creature — Elf'], [21,'','Creature — Human']);
has('Vol de créatures',[1,'Gain control of target creature until end of turn.', 'Creature', true],[5,'Gain control of target creature.'],[12,'Sacrifice a creature: Draw a card.']);
has('Aristocrate',[1,'Whenever you sacrifice a land, draw a card.', 'Creature', true], [6,'Sacrifice a land: Add {G}.']);
for (const [label, text] of [
  ['Indices', 'Investigate.'], ['Wheels', 'Each player discards their hand, then draws seven cards.'],
  ['Folie', 'Madness {R}'], ['Clones', 'You may have this creature enter as a copy of any creature on the battlefield.'],
  ['Copies', 'Copy target instant or sorcery spell.'], ['Storm', 'Storm'],
  ['Group Slug', 'Whenever an opponent casts a spell, this enchantment deals 2 damage to that player.'],
  ['Stax', 'Noncreature spells cost {1} more to cast.'], ['Prison', 'Creatures can’t attack you unless their controller pays {2}.'],
  ['Chaos', 'Each player chooses a permanent at random.'], ['Monarque', 'You become the monarch.'],
  ['Vote', 'Will of the council — Each player votes for a creature.'], ['Incitation', 'Goad target creature.'],
  ['Victoire alternative', 'At the beginning of your upkeep, if you have 50 or more life, you win the game.'],
  ['Tours supplémentaires', 'Take an extra turn after this one.'], ['Combats supplémentaires', 'After this phase, there is an additional combat phase.']
]) has(label, [8, text]);
has('Go-wide', [12,'Create a 1/1 green Saproling creature token.'], [6,'Creatures you control get +1/+1.']);
has('Pioche',[1,'Whenever you draw a card, you gain 1 life.', 'Creature', true],[12,'Draw two cards.']);
has('Ramp',[1,'Whenever you tap a land for mana, add one mana of any type that land produced.', 'Creature', true],[12,'{T}: Add {G}.','Creature']);
assert.ok(!themes([10,'{T}: Add {G}.','Artifact']).includes('Ramp'));
assert.ok(!themes([12,'Draw a card.']).includes('Pioche'));
has('Combo', [1,'','Artifact',false,'Basalt Monolith'],[1,'','Artifact',false,'Rings of Brighthearth']);
assert.ok(!themes([1,'','Artifact',false,'Basalt Monolith']).includes('Combo'));
has('Spellslinger', [1,'Whenever you cast a noncreature spell, draw a card.', 'Creature', true], [19,'Draw a card.']);
has('Blink',[7,'Exile target creature you own. Return it to the battlefield under your control.']);
assert.ok(!themes([20, 'You may play an additional land on each of your turns.']).includes('Landfall'));
assert.ok(!themes([20,'Create a Treasure token.']).includes('Go-wide'));
assert.ok(!themes([10,'Create a 1/1 green Elf creature token.'], [11,'','Creature — Elf'],[14,'','Creature — Wizard']).includes('Tribal elfes'));
const incidental = themes([1,'','Artifact',false,'Basalt Monolith'],[1,'','Artifact',false,'Rings of Brighthearth'],[20,'Mill two cards.'],[12,'','Creature — Bird']);
assert.deepEqual(incidental, ['Meule']);
has('Politique', [5,'Join forces — Each player may pay any amount of mana.'], [5,'Goad target creature.']);
has('Contrôle',[6,'Counter target spell.'], [4,'Destroy all creatures.']);
assert.ok(!themes([8,'Target opponent gains control of target permanent you control.']).includes('Vol de créatures'));
has('Landfall',[8,'Landfall — Whenever a land enters under your control, draw a card.']);
has('Défausse',[9,'Each opponent discards a card.']);
has('Réanimation',[7,'Return target creature card from your graveyard to the battlefield.']);
has('Lifegain',[4,'Whenever you gain life, draw a card.'],[9,'You gain 3 life.']);
has('Voltron',[11,'Equip {2}', 'Artifact — Equipment']);
has('Superfriends',[6,'','Legendary Planeswalker']);
has('Marqueurs +1/+1',[11,'Put a +1/+1 counter on target creature.']);
has('Artefacts',[11,'Affinity for artifacts']);
has('Enchantress',[7,'Whenever you cast an enchantment spell, draw a card.']);
has('Nourriture',[10,'Create a Food token.']);
has('Trésors',[10,'Create a Treasure token.']);
has('Jetons',[11,'Create a 1/1 green Saproling creature token.']);
console.log('Mécaniques : OK');
