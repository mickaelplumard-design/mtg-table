// Historique partagé des parties : la base vit sur le VPS (serveur/server.js).
// Sans /api — GitHub Pages, fichier local, hors ligne — tout retombe en silence sur le localStorage.
(function () {
  const MT = (window.MT = window.MT || {});
  let cache = null;          // { hist, pstats, colors } venus du serveur
  let etat = 'inconnu';      // 'inconnu' | 'ok' | 'absent'
  const cle = (h) => JSON.stringify([h.t, h.p, h.w, h.d]);

  async function appeler(chemin, opts) {
    if (etat === 'absent') return null;
    try {
      const r = await fetch('/api' + chemin, Object.assign({ cache: 'no-store' }, opts || {}));
      if (r.status === 404) { etat = 'absent'; return null; }
      if (!r.ok) return null;
      etat = 'ok';
      return await r.json();
    } catch (e) { return null; }   // hors ligne : on garde le local
  }

  async function push(entree) {
    if (!entree || etat === 'absent') return null;
    return appeler('/games', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entree) });
  }

  async function load() {
    const j = await appeler('/stats?days=1100');
    if (j) cache = { hist: j.hist || [], pstats: j.pstats || {}, colors: j.colors || {} };
    return cache;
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
    hist: () => (cache && cache.hist) || [],
    pstats: () => (cache && cache.pstats) || null,
    colors: () => (cache && cache.colors) || null,
    etat: () => etat,
  };
})();
