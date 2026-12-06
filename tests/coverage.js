// Mesure de couverture du moteur sur les decks EDHREC : await import('./tests/coverage.js') puis await COV.run('decks-year.json')
(function () {
  const norm = (x) => String(x).replace(/\{[^}]+\}/g, '{C}').replace(/\b\d+\b/g, 'N').replace(/\b(one|two|three|four|five|six|seven)\b/gi, 'N').replace(/\s+/g, ' ').trim().slice(0, 140);
  window.COV = {
    async run(file, dbFile) { // dbFile : 'db-forge.json' pour la base avec scripts Forge
      const db = await fetch('./tests/' + (dbFile || 'db.json') + '?' + Date.now()).then((r) => r.json());
      const decks = await fetch('./tests/' + (file || 'decks-year.json') + '?' + Date.now()).then((r) => r.json());
      const byName = {}; for (const d of Object.values(db)) { byName[d.name] = d.key; byName[d.name.split(' // ')[0]] = d.key; }
      const cov = {}; const issues = {}; let cards = 0, okCards = 0; const perDeck = [];
      for (const deck of decks) {
        let n = 0, ok = 0; const seen = new Set();
        for (const e of deck.cards.concat((deck.cmd || []).map((name) => ({ name, n: 1 })))) {
          const k = byName[e.name] || byName[e.name.split(' // ')[0]]; if (!k || seen.has(k)) continue; seen.add(k);
          if (!cov[k]) { try { cov[k] = MT.Rules.coverage(db, k); } catch (err) { cov[k] = { name: e.name, manual: ['(erreur) ' + err.message], trigUnknown: [], other: [] }; } }
          const r = cov[k]; const bad = [...r.manual.map((x) => 'M ' + x), ...r.trigUnknown.map((x) => 'T ' + x), ...r.other.map((x) => 'O ' + x)];
          n++; if (!bad.length) ok++;
          for (const b of bad) { const key = norm(b); const I = (issues[key] = issues[key] || { decks: new Set(), cards: new Set(), ex: b }); I.decks.add(deck.commander); I.cards.add(r.name); }
        }
        cards += n; okCards += ok; perDeck.push({ c: deck.commander, n, ok });
      }
      const list = Object.entries(issues).map(([k, v]) => ({ k, decks: v.decks.size, cards: [...v.cards].slice(0, 4).join(' | '), nCards: v.cards.size, ex: v.ex })).sort((a, b) => b.decks - a.decks || b.nCards - a.nCards);
      const uniq = Object.keys(cov).length, uniqOk = Object.values(cov).filter((r) => !r.manual.length && !r.trigUnknown.length && !r.other.length).length;
      window.COVRES = { list, perDeck, cov, db };
      return { decks: decks.length, cardsInDecks: cards, okInDecks: okCards, pct: Math.round(1000 * okCards / cards) / 10, uniq, uniqOk, pctUniq: Math.round(1000 * uniqOk / uniq) / 10, issues: list.length };
    },
    top(n, from) { return (window.COVRES.list || []).slice(from || 0, (from || 0) + (n || 50)).map((x) => `${x.decks}d ${x.nCards}c | ${x.ex.slice(0, 150)} [${x.cards}]`).join('\n'); },
  };
})();
