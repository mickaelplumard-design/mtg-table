// Historique partagé des parties : la base vit sur le VPS (serveur/server.js).
// Sans /api — GitHub Pages, fichier local, hors ligne — tout retombe en silence sur le localStorage.
(function () {
  const MT = (window.MT = window.MT || {});
  let cache = null;          // { hist, pstats, colors } venus du serveur
  let etat = 'inconnu';      // 'inconnu' | 'ok' | 'absent'
  let retryT = 0, essais = 0;
  const abonnes = [];
  const CACHE_KEY = 'mt.statsSrvCache';
  // Dernier état connu du serveur : un rechargement (F5) pendant une rafale de 429/panne réseau
  // ne doit ni effacer les statistiques ni changer les couleurs des joueurs en attendant la réponse.
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (c && Array.isArray(c.hist)) { cache = { hist: c.hist, pstats: c.pstats || {}, colors: c.colors || {} }; etat = 'ok'; }
  } catch (e) { /* cache illisible */ }
  function garderCache() {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(cache)); } catch (e) { /* stockage plein */ }
  }
  function notifier() {
    for (const f of abonnes) { try { f(); } catch (e) { /* interface */ } }
  }
  const cle = (h) => JSON.stringify([h.t, h.p, h.w, h.d]);

  async function appeler(chemin, opts) {
    if (etat === 'absent') return null;
    try {
      const r = await fetch('/api' + chemin, Object.assign({ cache: 'no-store' }, opts || {}));
      if (r.status === 404) { etat = 'absent'; return null; }
      if (!r.ok) return null; // 429 (rafale de F5) ou autre : on garde le cache et on réessaiera
      etat = 'ok';
      return await r.json();
    } catch (e) { return null; }   // hors ligne : on garde le cache / le local
  }

  async function push(entree) {
    if (!entree || etat === 'absent') return null;
    return appeler('/games', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entree) });
  }

  async function chargerStats() {
    const j = await appeler('/stats?days=1100');
    if (j) {
      clearTimeout(retryT); retryT = 0; essais = 0;
      cache = { hist: j.hist || [], pstats: j.pstats || {}, colors: j.colors || {} };
      garderCache(); notifier();
      return cache;
    }
    // Réessai automatique avec délai croissant (429 : le quota se libère en ~1 min, sans F5).
    // Ne pas repousser un réessai déjà programmé : un second appel au chargement le ferait glisser.
    if (etat !== 'absent' && !retryT) {
      essais++;
      retryT = setTimeout(() => { retryT = 0; load().catch(() => {}); }, Math.min(15000, 3000 * essais));
    }
    return cache;
  }
  let enCours = null;
  function load() {
    if (enCours) return enCours; // plusieurs appels au chargement : un seul fetch et un seul réessai
    enCours = chargerStats();
    enCours.then(() => { enCours = null; }, () => { enCours = null; });
    return enCours;
  }

  // Fusion local + serveur, sans compter deux fois la même partie (l'hôte la poste ET la garde chez lui).
  function fusion(local, srv) {
    const base = local || [];
    const serveur = srv || (cache && cache.hist) || [];
    if (!serveur.length) return base;
    const vus = new Set(serveur.map(cle));
    return base.filter((h) => !vus.has(cle(h))).concat(serveur).sort((a, b) => (a.t || 0) - (b.t || 0));
  }

  MT.StatsSrv = {
    push, load, fusion,
    sur: (cb) => { if (typeof cb === 'function') abonnes.push(cb); },
    hist: () => (cache && cache.hist) || [],
    pstats: () => (cache && cache.pstats) || null,
    colors: () => (cache && cache.colors) || null,
    etat: () => etat,
  };
})();
