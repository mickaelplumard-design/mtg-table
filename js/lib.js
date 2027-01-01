// Bibliothèque de decks partagée : tous les decks importés par n'importe qui restent en mémoire
// (IndexedDB du navigateur) et se copient automatiquement entre amis quand ils sont dans la même salle.
(function () {
  const MT = (window.MT = window.MT || {});
  const DBN = 'mtgtable', STORE = 'kv', KEY = 'decks';
  let decks = [];          // {id, v, name, author, authorUid, cards, db, text, count} ou {id, v, deleted:true}
  const listeners = [];
  let idb = null, saveT = null, syncP = null;

  function uid() {
    let u = localStorage.getItem('mt.uid');
    if (!u) { u = 'u' + Math.random().toString(36).slice(2, 12); localStorage.setItem('mt.uid', u); }
    return u;
  }
  function openDb() {
    return new Promise((res) => {
      try {
        const r = indexedDB.open(DBN, 1);
        r.onupgradeneeded = () => r.result.createObjectStore(STORE);
        r.onsuccess = () => res(r.result);
        r.onerror = () => res(null);
      } catch (e) { res(null); }
    });
  }
  function readAll() {
    return new Promise((res) => {
      if (!idb) return res(null);
      try {
        const r = idb.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
        r.onsuccess = () => res(r.result || null); r.onerror = () => res(null);
      } catch (e) { res(null); }
    });
  }
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(() => {
      if (idb) { try { idb.transaction(STORE, 'readwrite').objectStore(STORE).put(decks, KEY); } catch (e) { /* repli */ } }
      else { try { localStorage.setItem('mt.lib', JSON.stringify(decks)); } catch (e) { console.warn('Stockage plein', e); } }
      // Copie serveur : un changement d'ordinateur ou de navigateur ne perd plus la bibliothèque
      if (MT.Srv) MT.Srv.pousserDecks(decks);
    }, 200);
  }
  const notify = () => listeners.forEach((f) => { try { f(); } catch (e) { console.warn(e); } });
  const count = (d) => (d.cards || []).reduce((t, e) => t + e.n, 0);

  // Noms français manquants (cartes sans impression FR chez Scryfall) : complétés une fois pour toutes,
  // y compris sur les decks déjà enregistrés qui n'ont jamais été re-résolus.
  function franciser(list) {
    const f = MT.Deck && MT.Deck.frName, clean = MT.cleanDoubled;
    for (const d of list || []) {
      if (!d || !d.db) continue;
      for (const k of Object.keys(d.db)) {
        const c = d.db[k];
        if (!c) continue;
        if (clean) {
          if (c.nameFr) c.nameFr = clean(c.nameFr);
          if (c.typeFr) c.typeFr = clean(c.typeFr);
        }
        if (!c.nameFr && f) { const n = f(c.name); if (n) { c.nameFr = n; c.frManuel = 1; } }
        if (c.faces && clean) for (const fc of c.faces) {
          if (!fc || !fc.nameFr) continue;
          const s = clean(fc.nameFr);
          fc.nameFr = (s === c.nameFr) ? null : s; // « Dusk // Dawn » n'est pas le nom de la face
        }
      }
    }
  }

  async function load() {
    idb = await openDb();
    let list = await readAll();
    if (!list) { try { list = JSON.parse(localStorage.getItem('mt.lib') || 'null'); } catch (e) { list = null; } }
    decks = Array.isArray(list) ? list : [];
    // La bibliothèque du serveur fait foi : une copie locale plus « récente » (un deck dont une
    // réparation a vidé les versos, par exemple) ne doit pas survivre à un rechargement.
    for (const d of decks) if (d && typeof d.v === 'number') d.v = 0;
    franciser(decks);
    // Reprise des anciens decks (version précédente du site)
    let old = null; try { old = JSON.parse(localStorage.getItem('mt.decks') || 'null'); } catch (e) { /* ignore */ }
    if (Array.isArray(old) && old.length) {
      const me = (() => { try { return JSON.parse(localStorage.getItem('mt.name')) || 'Moi'; } catch (e) { return 'Moi'; } })();
      for (const d of old) if (!decks.some((x) => x.id === d.id)) decks.push(Object.assign({}, d, { v: +String(d.id).slice(1) || Date.now(), author: me, authorUid: uid(), count: count(d) }));
      try { localStorage.removeItem('mt.decks'); } catch (e) { /* ignore */ }
      save();
    }
    // Anciens decks enregistrés avec « (admin) » dans le pseudo : on les remet au pseudo public
    let mig = false;
    for (const d of decks) { if (d.author && bare(d.author) !== d.author) { d.author = bare(d.author); mig = true; } }
    if (mig) save();
    notify();
    // Bibliothèque du serveur : ce que les autres machines ont publié, puis on pousse la nôtre.
    // Le serveur fait foi (trusted) : un vieux deck abrégé local est remplacé par sa version complète
    // même si le pseudo de l'auteur a changé, et un abrégé qui n'existe plus côté serveur est retiré
    // (sinon un clic dessus relance indéfiniment Scryfall, « Chargement du deck… » sans fin).
    if (MT.Srv) {
      syncP = Promise.resolve(MT.Srv.tirerDecks()).then((liste) => {
        if (Array.isArray(liste)) {
          if (liste.length) merge(liste, true);
          const ids = new Set(liste.map((x) => x && x.id));
          let drop = false;
          for (let i = decks.length - 1; i >= 0; i--) {
            const d = decks[i];
            if (d && d.stub && !d.deleted && !ids.has(d.id)) { decks.splice(i, 1); drop = true; }
          }
          if (drop) { save(); notify(); }
        }
        MT.Srv.pousserDecks(decks);
        return Array.isArray(liste);
      }).catch(() => false);
    } else syncP = Promise.resolve(false);
    return decks;
  }

  function all() { return decks.filter((d) => !d.deleted); }
  function get(id) { return decks.find((d) => d.id === id && !d.deleted) || null; }
  // Pseudo « Mickey (admin) » → « Mickey » : un deck est toujours enregistré sous le pseudo public
  const bare = (x) => String(x || '').replace(/\s*\(admin\)\s*$/i, '').trim();
  function add(d) {
    const deck = Object.assign({}, d, { id: d.id || 'd' + Date.now() + Math.random().toString(36).slice(2, 6), v: Date.now(), author: bare(d.author), authorUid: uid(), count: count(d) });
    decks.push(deck); save(); notify();
    return deck;
  }
  // Modifie un deck (nouvelle version, qui sera partagée)
  function update(id, patch) {
    const i = decks.findIndex((d) => d.id === id && !d.deleted); if (i < 0) return null;
    const d = Object.assign({}, decks[i], patch, { v: Date.now() });
    d.count = count(d);
    decks[i] = d; save(); notify();
    return d;
  }
  // Est-ce mon deck ? (créé sur cet appareil, ou même pseudo que moi)
  // « Micka (admin) » est le même joueur que « Micka » (même pseudo une fois « (admin) » retiré)
  const ADM = /\s*\(admin\)\s*$/i;
  const norm = (x) => String(x || '').replace(ADM, '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  // « Micka » est toujours administrateur, avec ou sans « (admin) » — sauf mode admin coupé
  // dans les options (mt.admin, même préférence locale que js/app.js).
  const adminModeOn = () => { try { return (localStorage.getItem('mt.admin') || 'true') !== 'false'; } catch (e) { return true; } };
  const estAdminNom = (x) => adminModeOn() && (ADM.test(String(x || '')) || norm(x) === 'micka');
  const myName = () => { try { return JSON.parse(localStorage.getItem('mt.name')) || ''; } catch (e) { return ''; } };
  // Un deck appartient au pseudo qui l'a publié ; l'appareil ne compte que pour les decks sans pseudo
  // (sinon, en changeant de pseudo sur le même ordinateur, on verrait les decks de l'ancien pseudo).
  const owns = (d, name) => !!d && (d.author && norm(name) ? norm(d.author) === norm(name) : d.authorUid === uid());
  // Pseudo terminé par « (admin) » : peut modifier / supprimer les decks de tout le monde.
  // Pseudo « (admin) » : droits d'édition, voulu ainsi.
  const canEdit = (d, name) => !!d && (owns(d, name) || estAdminNom(name));
  function remove(id, name) {
    const i = decks.findIndex((d) => d.id === id); if (i < 0) return null;
    const d = decks[i];
    if (!canEdit(d, name === undefined ? myName() : name)) return null; // ses propres decks (ou admin)
    decks[i] = { id, v: Date.now(), deleted: true, author: d.author, authorUid: d.authorUid, owner: d.owner };
    save(); notify();
    return decks[i];
  }
  // Index pour la synchro : [[id, version], …]
  function index() { return decks.map((d) => [d.id, d.v]); }
  // Decks que l'autre n'a pas (ou en version plus ancienne)
  function missingFor(idx) {
    const theirs = new Map((idx || []).map(([id, v]) => [id, v]));
    return decks.filter((d) => !(theirs.get(d.id) >= d.v));
  }
  // Fusionne des decks reçus ; renvoie ceux qui étaient nouveaux.
  // trusted = vient de la bibliothèque commune (signatures vérifiées) ; sinon (copie entre joueurs d'une salle)
  // on refuse qu'un deck change d'auteur, et une suppression ne compte que si elle vient de l'auteur.
  function merge(list, trusted) {
    const changed = [];
    for (const d of list || []) {
      if (!d || typeof d.id !== 'string' || typeof d.v !== 'number') continue;
      if (!d.deleted && (!Array.isArray(d.cards) || !d.db || typeof d.db !== 'object')) continue;
      const i = decks.findIndex((x) => x.id === d.id);
      if (!trusted && i >= 0) {
        const o = decks[i];
        if (o.author && norm(d.author) !== norm(o.author)) continue;
      }
      if (!trusted && i < 0 && d.deleted) continue; // suppression d'un deck inconnu : rien à faire
      if (i < 0) { decks.push(d); changed.push(d); }
      else if (d.v > decks[i].v) { decks[i] = d; changed.push(d); }
    }
    if (changed.length) { franciser(changed); save(); notify(); }
    return changed;
  }
  function onChange(fn) { listeners.push(fn); }
  // Complète un deck reçu en version abrégée (stub) sans changer sa version.
  function fill(id, patch) {
    const i = decks.findIndex((d) => d.id === id && !d.deleted); if (i < 0) return null;
    // Nouvelle version : sans elle le serveur refuserait la version complétée (même `v`) et les
    // autres navigateurs resteraient sur l'abrégé, à re-résoudre chez chacun.
    decks[i] = Object.assign({}, decks[i], patch, { v: Date.now() }); decks[i].count = count(decks[i]);
    save(); notify();
    return decks[i];
  }
  const raw = () => decks;
  // Promesse de la première lecture de la bibliothèque du serveur (résolue true si elle a abouti).
  const whenSynced = () => syncP || Promise.resolve(false);

  MT.Lib = { load, all, get, add, update, remove, index, missingFor, merge, onChange, uid, fill, raw, owns, canEdit, norm, myName, whenSynced };
})();
