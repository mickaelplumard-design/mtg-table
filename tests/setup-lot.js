// Banc d'essai : charge le harnais et les cartes des tests du lot en cours (non publié).
window.setupLot = async (extra) => {
  await import('./harness.js?' + Date.now());
  const DB = await fetch('./tests/db.json').then((r) => r.json());
  const L = await H.load(['Call the Spirit Dragons', 'Ancient Bronze Dragon', 'Ancient Copper Dragon', 'Ancient Silver Dragon', 'Ancient Gold Dragon', 'Ancient Brass Dragon', 'Forest', 'Island', 'Swamp', 'Mountain', 'Plains', 'Grizzly Bears', 'Llanowar Elves', 'Elvish Mystic', 'Kindred Dominance', 'Pact of the Serpent', 'Kindred Summons', 'Contagion Clasp', 'Lightning Bolt', 'Deflecting Swat', 'Enduring Vitality', 'Murder', 'Black Market Connections', 'Scute Swarm', 'Mosswort Bridge', 'Exploration Broodship', 'Nykthos, Shrine to Nyx', 'Hill Giant', 'Shivan Dragon'].concat(extra || []));
  Object.assign(DB, L.db); window.TDB = DB; const BY = {}; for (const d of Object.values(DB)) BY[d.name] = d.key; window.BY = BY;
  window.run = (s) => { for (let k = 0; k < 30 && (s.stack.length || (s.choices || []).length); k++) { if ((s.choices || []).length) H.answer(s); else H.act(s, s.prio.pid, { type: 'pass' }); } };
  window.nm = (s, ids) => ids.map((id) => s.db[s.cards[id].key].name);
  window.passUntilChoice = (s) => { for (let k = 0; k < 6 && s.stack.length && !(s.choices || []).length; k++) H.act(s, s.prio.pid, { type: 'pass' }); return (s.choices || [])[0]; };
  return L.missing;
};
