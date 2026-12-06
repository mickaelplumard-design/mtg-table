const fs = require('fs');
const d = JSON.parse(fs.readFileSync('/root/mtg-table/tests/audit.json', 'utf8'));
const CHOIX = /\bchoose\b|any number|up to one|up to two|up to five|of their choice|in any order|divided as you choose|piles?\b|look at|reveal cards from the top|search your library for up to|another attacking creature/i;
const MECA = /manifest|blight|fuse|copy target triggered|delayed|move a counter|incubate|empower|paradigm|round up|become a copy|you win the game|an additional combat|poison|vow|chorus|hit counter|luck|ripple/i;
const STAT = /cost \{|can't attack|can't be blocked|gets \+|have protection|as long as|instead exile|you may (cast|play)|toxic|ward \{|evoke|flash|attacks each combat|don't lose|prevent/i;
const cards = [];
for (const deck of d.decks) for (const p of deck.probs) {
  const txt = p.bad.join(' | ');
  const cats = new Set();
  for (const b of p.bad) { if (b.startsWith('T ')) cats.add('T'); else if (b.startsWith('O ')) cats.add('O'); }
  cards.push({ deck: deck.commander, name: p.name, nfrag: p.bad.length, cats: [...cats],
    choix: CHOIX.test(txt), meca: MECA.test(txt), stat: STAT.test(txt) || cats.has('O'), ex: p.bad[0].slice(0, 70) });
}
console.log('cartes problematiques:', cards.length);
console.log('fragments:', cards.reduce((a, c) => a + c.nfrag, 0));
console.log('avec CHOIX a proposer:', cards.filter((c) => c.choix).length);
console.log('avec declencheur T inconnu:', cards.filter((c) => c.cats.includes('T')).length);
console.log('avec statique continue (O):', cards.filter((c) => c.cats.includes('O')).length);
const byDeck = {};
for (const c of cards) { const b = (byDeck[c.deck] = byDeck[c.deck] || { n: 0, choix: 0, t: 0 }); b.n++; if (c.choix) b.choix++; if (c.cats.includes('T')) b.t++; }
console.log('PAR DECK', JSON.stringify(byDeck));
fs.writeFileSync('/root/mtg-table/tests/audit-cards.json', JSON.stringify(cards, null, 1));
console.log('CHOIX:', cards.filter((c) => c.choix).map((c) => c.name).join(' | '));
console.log('T:', cards.filter((c) => c.cats.includes('T')).map((c) => c.name).join(' | '));
console.log('O:', cards.filter((c) => c.cats.includes('O')).map((c) => c.name).join(' | '));
