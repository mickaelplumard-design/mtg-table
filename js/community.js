// Bibliothèque commune : elle vit dans la base du serveur (/api/decks).
// MT.Lib.load() y lit les decks de tout le monde et y pousse chaque changement ; il n'y a donc
// plus ni feuille Google, ni envoi séparé, ni deck « abrégé » à compléter ensuite.
// Ce module ne garde que le signalement des cartes que le moteur ne joue pas entièrement.
(function () {
  const MT = (window.MT = window.MT || {});
  let loaded = false;

  // La bibliothèque est déjà synchronisée par MT.Lib : on attend seulement la lecture initiale
  // du serveur (pour ne pas compléter un vieux stub déjà remplacé côté serveur).
  const sync = () => {
    const p = MT.Lib.whenSynced ? MT.Lib.whenSynced() : Promise.resolve(true);
    return Promise.resolve(p).then(() => { loaded = true; return true; }, () => { loaded = true; return true; });
  };
  const watch = () => { /* MT.Lib pousse chaque changement au serveur : aucun abonnement à poser */ };
  // Un deck peut encore arriver en version abrégée (publié ainsi par une ancienne version du site) :
  // on le complète à la demande, puis MT.Lib.fill() le repousse complet au serveur.
  const pending = new Map();
  function full(d, progress) {
    if (!d || !d.stub) return Promise.resolve(d);
    const cur0 = MT.Lib.get(d.id);
    if (cur0 && !cur0.stub) return Promise.resolve(cur0);
    if (pending.has(d.id)) return pending.get(d.id);
    const p = (async () => {
      // Laisser une chance à la synchro serveur : elle remplace les vieux abrégés par le deck complet.
      try {
        const ws = MT.Lib.whenSynced ? MT.Lib.whenSynced() : null;
        if (ws) await Promise.race([ws, new Promise((r) => setTimeout(r, 4000))]);
      } catch (e) { /* rien */ }
      const cur = MT.Lib.get(d.id);
      if (cur && !cur.stub) return cur;
      const entries = (d.cards || []).map((c) => ({ n: c.n, name: (d.names || {})[c.key] || '', cmd: !!c.cmd })).filter((e) => e.name);
      if (!entries.length) throw new Error('deck abrégé sans nom de carte');
      const res = await MT.Deck.resolve(entries, progress);
      if (!res || !Array.isArray(res.cards) || !res.cards.length) throw new Error('aucune carte reconnue');
      return MT.Lib.fill(d.id, { cards: res.cards, db: Object.assign({}, res.db), stub: false });
    })();
    pending.set(d.id, p);
    p.then(() => pending.delete(d.id), () => pending.delete(d.id));
    return p;
  }
  const isMine = (d) => !!d && MT.Lib.owns(d, MT.Lib.myName());

  // Cartes non automatisées : elles arrivent en base (/api/cartes) pour compléter les scripts Forge.
  function reportCards(rows, deckName) {
    if (!rows || !rows.length) return Promise.resolve(false);
    return fetch('/api/cartes', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pseudo: MT.Lib.myName() || null, deck: String(deckName || '').slice(0, 80), cards: rows.slice(0, 400) }),
    }).then((r) => r.ok).catch(() => false);
  }

  MT.Community = { sync, full, watch, isLoaded: () => loaded, isMine, reportCards };
})();
