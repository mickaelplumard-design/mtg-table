// Bibliothèque commune : elle vit dans la base du serveur (/api/decks).
// MT.Lib.load() y lit les decks de tout le monde et y pousse chaque changement ; il n'y a donc
// plus ni feuille Google, ni envoi séparé, ni deck « abrégé » à compléter ensuite.
// Ce module ne garde que le signalement des cartes que le moteur ne joue pas entièrement.
(function () {
  const MT = (window.MT = window.MT || {});
  let loaded = false;

  // La bibliothèque est déjà synchronisée par MT.Lib : rien à attendre, rien à publier.
  const sync = () => { loaded = true; return Promise.resolve(true); };
  const watch = () => { /* MT.Lib pousse chaque changement au serveur : aucun abonnement à poser */ };
  // Un deck peut encore arriver en version abrégée (publié ainsi par une ancienne version du site) :
  // on le complète à la demande, puis MT.Lib.fill() le repousse complet au serveur.
  async function full(d) {
    if (!d || !d.stub) return d;
    const entries = (d.cards || []).map((c) => ({ n: c.n, name: (d.names || {})[c.key] || '', cmd: !!c.cmd })).filter((e) => e.name);
    const res = await MT.Deck.resolve(entries, arguments[1]);
    return MT.Lib.fill(d.id, { cards: res.cards, db: Object.assign({}, res.db), stub: false });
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
