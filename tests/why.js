// Diagnostic : pourquoi les cartes des decks ne sont pas automatisées par Forge. await import('/tests/why.js?'+Date.now()); await WHY()
window.WHY = async function (file) {
  const db = window.__dbf || (window.__dbf = await fetch('/tests/db-forge.json').then((r) => r.json()));
  const decks = await fetch('/tests/' + (file || 'decks-year.json')).then((r) => r.json());
  const byName = {}; for (const d of Object.values(db)) { byName[d.name] = d.key; byName[d.name.split(' // ')[0]] = d.key; }
  const F = MT.Rules._fg; const cnt = {}; const ex = {};
  const add = (k, name) => { cnt[k] = (cnt[k] || 0) + 1; (ex[k] = ex[k] || []).length < 4 && !ex[k].includes(name) && ex[k].push(name); };
  const seen = {};
  for (const deck of decks) for (const e of deck.cards) {
    const k = byName[e.name] || byName[e.name.split(' // ')[0]]; if (!k) continue;
    if (!(k in seen)) seen[k] = MT.Rules.coverage(db, k);
    const r = seen[k]; if (!r.manual.length && !r.trigUnknown.length) continue;
    const i = MT.Rules.info(db, { key: k }); const sc = F.fgScript(db[k], i.name);
    if (!sc) { add('pas de script', i.name); continue; }
    if (r.manual.some((x) => !/^\[/.test(x))) { const refs = sc.abil.map((p, j) => p.SP ? 'A#' + j : null).filter(Boolean); add(refs.length !== 1 ? 'sort: ' + refs.length + ' SP' : 'sort: ' + (F.fgWhy(sc, refs[0]) || 'ok?'), i.name); }
    for (const t of i.trig) if (r.manual.some((x) => x.startsWith('[déclencheur]'))) { if (t.fgx) { const w = F.fgWhy(sc, t.fgx); if (w) add('trig: ' + w, i.name); } }
    for (const x of r.manual.filter((x) => x.startsWith('[déclencheur]'))) { const t = i.trig.find((t) => x); }
    if (r.manual.some((x) => x.startsWith('[capacité]'))) for (const a of i.acts) if (!a.mana) { if (!a.fgx) add('cap: pas de ligne A', i.name); else { const w = F.fgWhy(sc, a.fgx); if (w) add('cap: ' + w, i.name); } }
    for (const l of r.trigUnknown) {
      const fts = sc.trig; const bad = new Set();
      for (const p of fts) { if (!F.FG_MODES.has(p.Mode)) bad.add('mode ' + p.Mode); for (const q of Object.keys(p)) if (!F.FG_PARAMS.has(q)) bad.add('tparam ' + q); }
      add('trigInconnu: ' + ([...bad].slice(0, 3).join(' ') || 'desc/filtre'), i.name);
    }
    // déclencheurs avec effet manuel mais sans fgx (condition cachée)
    for (const t of i.trig) if (!t.fgx && r.manual.some((x) => x === '[déclencheur] ' + x.slice(14))) {}
  }
  return Object.entries(cnt).sort((a, b) => b[1] - a[1]).filter(([k]) => !window.WHYF || new RegExp(window.WHYF).test(k)).slice(0, window.WHYN || 70).map(([k, v]) => v + ' ' + k + ' | ' + ex[k].join(', ')).join('\n');
};
