// Données partagées du serveur (VPS) : sauvegardes de partie et bibliothèque de decks.
// L'hôte reste maître de la partie, mais le serveur en garde une copie : si son ordinateur
// tombe, n'importe quel autre joueur peut rouvrir la salle et reprendre la partie.
// Sans /api (GitHub Pages, fichier local, hors ligne) tout retombe en silence sur le
// stockage du navigateur : le comportement d'avant est conservé.
(function () {
  const MT = (window.MT = window.MT || {});
  let absent = false;
  let liste = [];                       // dernières sauvegardes connues (sans les états)
  let srvSupprimees = {};               // codes supprimés côté serveur → date (ms)
  const SAVES_CACHE = 'mt.srvSavesCache';
  // Dernière liste connue du serveur : pendant une rafale de 429 (F5) ou une coupure réseau,
  // les salles déjà vues restent affichées avec leurs couleurs au lieu de disparaître.
  try {
    const c = JSON.parse(localStorage.getItem(SAVES_CACHE) || 'null');
    if (c && Array.isArray(c.saves)) { liste = c.saves; srvSupprimees = (c.supprimees && typeof c.supprimees === 'object') ? c.supprimees : {}; }
  } catch (e) { /* cache illisible */ }
  const etats = new Map();              // code -> { code, t, state } prêts à reprendre
  let minuterie = null, dernierEnvoi = 0;
  const MAX_ETAT = 3 * 1024 * 1024;     // au-delà, on ne pousse pas (le serveur accepte 8 Mo)
  const MAX_DECKS = 6 * 1024 * 1024;

  async function appeler(chemin, opts) {
    if (absent) return null;
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 30000);
    try {
      const r = await fetch('/api' + chemin, Object.assign({ cache: 'no-store' }, opts || {}, { signal: ctrl.signal }));
      // Un 404 ne veut pas dire « API absente » : /api/saves/CODE répond 404 quand la sauvegarde
      // a été oubliée. Seule une panne réseau ou une 5xx coupe l'appel serveur pour la session.
      if (r.status === 404) return null;
      if (r.status >= 500) { absent = true; return null; }
      if (!r.ok) return null;
      return await r.json();
    } catch (e) { return null; }        // hors ligne : on garde son stockage local
    finally { clearTimeout(tid); }
  }

  // Envoi de l'état de la partie, au plus toutes les 5 s : l'hôte sauvegarde à chaque action,
  // on ne veut pas un aller-retour réseau par carte posée.
  function sauver(code, state) {
    if (absent || !code || !state) return null;
    clearTimeout(minuterie);
    const delai = Math.max(0, 5000 - (Date.now() - dernierEnvoi));
    minuterie = setTimeout(async () => {
      dernierEnvoi = Date.now();
      let corps;
      try { corps = JSON.stringify({ code, state }); } catch (e) { return; } // état cyclique : on n'envoie pas
      if (corps.length > MAX_ETAT) return;
      await appeler('/saves', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corps });
    }, delai);
    return delai;
  }

  async function oublier(code) {
    if (!code) return false;
    const cle = String(code).toUpperCase();
    const oublierLocal = () => {
      etats.delete(code); etats.delete(cle);
      liste = liste.filter((x) => String(x.code || '').toUpperCase() !== cle);
      srvSupprimees[cle] = Date.now();
      try { localStorage.setItem(SAVES_CACHE, JSON.stringify({ saves: liste, supprimees: srvSupprimees })); } catch (e) { /* stockage plein */ }
      clearTimeout(minuterie); // un envoi déjà programmé recreerait la sauvegarde qu'on supprime
    };
    if (absent) { oublierLocal(); return true; } // API absente (GitHub Pages, hors ligne) : stockage local
    try {
      const r = await fetch('/api/saves/' + encodeURIComponent(code), { method: 'DELETE', cache: 'no-store' });
      if (r.status === 403) return false; // seul l'hôte (ou un admin) peut supprimer
      if (r.ok || r.status === 404) { oublierLocal(); return true; }
      if (r.status >= 500) { absent = true; oublierLocal(); return true; }
      return false;
    } catch (e) {
      // Serveur injoignable : on garde le comportement local historique (l'annonce de fermeture partira aussi)
      oublierLocal(); return true;
    }
  }

  // Liste des parties en cours + états des plus récentes, pour que « Reprendre » marche
  // même quand la sauvegarde vient d'un autre ordinateur.
  // Sans limite de temps : une partie reste reprenable des mois plus tard (elle n'est oubliée
  // que si on la supprime, ou quand elle est terminée).
  async function charger() {
    const j = await appeler('/saves?days=3650');
    if (!j || !Array.isArray(j.saves)) return etatsListe();
    liste = j.saves;
    srvSupprimees = (j.supprimees && typeof j.supprimees === 'object') ? j.supprimees : {};
    try { localStorage.setItem(SAVES_CACHE, JSON.stringify({ saves: liste, supprimees: srvSupprimees })); } catch (e) { /* stockage plein */ }
    // Les états complets ne sont demandés que pour « Reprendre » : la liste reste légère.
    return etatsListe();
  }

  const etatsListe = () => [...etats.values()].sort((a, b) => b.t - a.t);
  // Liste des parties gardées par le serveur (sans les états) : l'écran des salons s'en sert
  const listeSaves = () => liste.slice();
  const supprimeesSrv = () => srvSupprimees;
  // État complet d'une partie, demandé au moment où l'on clique « Reprendre »
  async function etat(code, frais) {
    const cle = String(code || '').toUpperCase();
    if (!cle) return null;
    if (!frais && etats.has(cle)) return etats.get(cle);
    const d = await appeler('/saves/' + encodeURIComponent(cle));
    if (!d || !d.state) return null;
    const e = { code: d.code || cle, t: d.updated_at || Date.now(), state: d.state };
    etats.set(e.code, e);
    return e;
  }

  // Decks : on pousse seulement les versions qui ont changé, on tire ce que les autres ont publié.
  // Envoi par lots : autrefois seuls les 60 premiers partaient, et un deck importé au-delà
  // (bibliothèque de plus de 60 entrées en comptant les suppressions) n'arrivait jamais au serveur.
  const pousses = new Map();            // id -> dernière version envoyée
  const MAX_ENVOI_DECKS = 7 * 1024 * 1024;
  async function pousserDecks(decks) {
    if (absent || !Array.isArray(decks)) return null;
    const neufs = decks.filter((d) => d && d.id && d.v > (pousses.get(d.id) || -1));
    if (!neufs.length) return null;
    let lot = [], taille = 0, dernier = null;
    const envoyer = async () => {
      if (!lot.length) return true;
      let corps;
      try { corps = JSON.stringify({ decks: lot }); } catch (e) { lot = []; taille = 0; return false; }
      const j = await appeler('/decks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corps });
      if (j) for (const d of lot) pousses.set(d.id, d.v);
      lot = []; taille = 0; dernier = j;
      return true;
    };
    for (const d of neufs) {
      let s;
      try { s = JSON.stringify(d).length; } catch (e) { continue; }
      if (lot.length && (lot.length >= 60 || taille + s > MAX_ENVOI_DECKS)) {
        if (!(await envoyer())) return null;
      }
      if (s > MAX_ENVOI_DECKS) continue;
      lot.push(d); taille += s + 1;
    }
    if (lot.length && !(await envoyer())) return null;
    return dernier;
  }

  async function tirerDecks() {
    const j = await appeler('/decks');
    return j && Array.isArray(j.decks) ? j.decks : null;
  }

  // Cookie de connexion : le serveur retient le pseudo et la couleur choisis. Sert au retour
  // sur une machine vierge (autre PC, navigateur nettoyé) et donne une identité stable.
  async function profil() {
    const j = await appeler('/session');
    return j && j.name ? { name: j.name, color: j.color || '' } : null;
  }
  // Prévient l'interface quand l'identité serveur vient d'être établie (le pseudo est enregistré) :
  // avant cela, la liste des parties du joueur est vide, on la redemande donc tout de suite après.
  let surProfil = null;
  const quandProfil = (fn) => { surProfil = fn; };
  async function garderProfil(name, color) {
    if (!name || String(name).trim().length < 2) return null;
    const j = await appeler('/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, color: color || '' }) });
    if (j && j.ok) {
      try { await charger(); } catch (e) { /* hors ligne */ }
      if (surProfil) { try { surProfil(); } catch (e) { /* ignore */ } }
    }
    return j;
  }

  // Déconnexion : efface le cookie du serveur (la fiche est supprimée) et le pseudo local.
  // Le prochain chargement redemande le pseudo et la couleur, comme après un « logout ».
  function deconnecter() {
    try { localStorage.removeItem('mt.name'); localStorage.removeItem('mt.accent'); } catch (e) { /* ignore */ }
    // keepalive : la requête doit aboutir même si la page se recharge juste après
    try { return fetch('/api/session', { method: 'DELETE', keepalive: true, cache: 'no-store' }); } catch (e) { return null; }
  }

  // Script Forge d'une carte, servi par le serveur (base locale du corpus Forge, tools/forge-base.js).
  // null : pas de serveur (GitHub Pages), carte inconnue (404) ou panne — l'appelant retombe sur GitHub.
  const forgeMemo = new Map();
  async function forge(nom) {
    const n = String(nom || '').trim();
    if (!n || absent) return null;
    if (forgeMemo.has(n)) return forgeMemo.get(n);
    const r = await appeler('/forge?n=' + encodeURIComponent(n));
    const t = r && r.ok && typeof r.script === 'string' && r.script ? r.script : null;
    forgeMemo.set(n, t);
    return t;
  }

  // Flux en direct du serveur : prévient dès qu'une sauvegarde change (créée, mise à jour, effacée),
  // au lieu d'attendre la relecture périodique. Une seule connexion par page ; si le navigateur
  // refuse ou si le réseau la coupe, la relecture périodique prend le relais (le navigateur
  // relance d'ailleurs l'abonnement tout seul).
  let fluxEs = null;
  const fluxAbonnes = [];
  function flux(cb) {
    if (typeof cb === 'function') fluxAbonnes.push(cb);
    if (absent || fluxEs || typeof EventSource === 'undefined') return false;
    try {
      fluxEs = new EventSource('/api/flux');
      fluxEs.addEventListener('saves', () => { for (const f of fluxAbonnes) { try { f(); } catch (e) { /* ignore */ } } });
      return true;
    } catch (e) { fluxEs = null; return false; }
  }

  MT.Srv = {
    sauver, oublier, charger, flux, etats: etatsListe, liste: listeSaves, supprimees: supprimeesSrv, etat, quandProfil, pousserDecks, tirerDecks, profil, garderProfil, deconnecter,
    dispo: () => (absent ? 'absent' : 'ok'),
    forge,
  };
})();
