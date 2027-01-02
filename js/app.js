// Interface : accueil, salon, table de jeu.
(function () {
  const MT = window.MT;
  // Cible obligatoire sans cible légale : le moteur vérifiait le mana et le moment, pas l'existence d'une
  // cible, si bien qu'Éphémérer (ou tout sort à cible) apparaissait jouable sans aucune cible valable.
  // On enveloppe castCheck : la carte n'est plus proposée et le lancement est refusé avec la raison.
  (function filtreCiblesCastCheck() {
    const R0 = MT && MT.Rules; if (!R0 || !R0.castCheck || R0.__filtreCibles) return;
    const orig = R0.castCheck;
    const cibleSansObjet = (s, pid, id) => {
      try {
        const c = s.cards && s.cards[id]; if (!c) return false;
        const d = (s.db && s.db[c.key]) || {};
        const ty = String(d.type || '');
        if (d.faces || /\bAura\b/.test(ty) || !/\b(?:Instant|Sorcery)\b/.test(ty)) return false;
        const tx = String(d.text || '').replace(/\bup to (?:one|two|three|four|five|six|seven|eight|nine|ten|\d+) (?:additional )?target\b/gi, ' ')
          .replace(/\bany number of (?:other )?target\b/gi, ' ').replace(/\b(?:a|an|the )?target of\b[^.]*/gi, ' ');
        if (!/\btarget\b/i.test(tx)) return false;
        const fake = { sid: '__filtreCible', kind: 'spell', cardId: id, key: c.key, ctrl: pid, text: d.text };
        const sh2 = Object.assign({}, s, { stack: (s.stack || []).concat([fake]) });
        return (MT.Rules.tgtCands ? MT.Rules.tgtCands(sh2, pid, fake.sid, 0) || [] : [1]).length === 0;
      } catch (e) { return false; }
    };
    R0.castCheck = function (s, pid, id, opts) {
      const r = orig.call(this, s, pid, id, opts);
      if (r && r.ok && !r.land && !(opts && (opts.force || opts.manual)) && cibleSansObjet(s, pid, id))
        return { ok: false, why: 'Aucune cible légale pour ce sort.' };
      return r;
    };
    R0.__filtreCibles = true;
  })();
  const $ = (s, r) => (r || document).querySelector(s);
  // Point séparateur des salles et des statistiques : plus gros qu'un « · » et toujours blanc.
  const DOT = '<span class="dotsep" aria-hidden="true"></span>';
  // Symboles de jeu qui n'ont pas de texte dans nos chaînes (« {T} ») : la flèche sens horaire des cartes
  // Scryfall renvoie une vignette « Reverse face not yet available » quand le verso n'est pas révélé :
  // ce n'est pas une face, elle ne doit jamais s'afficher.
  const realBack = (u) => (/(^|\/)(back|back-face)\.png(\?|#|$)/i.test(String(u || '')) ? '' : String(u || ''));
  // Verso non révélé : Scryfall donne deux faces portant le MÊME nom (et une image générique) — il n'y a rien à montrer
  const sameFaceName = (d) => { const F = d && Array.isArray(d.faces) ? d.faces : null; return !!(F && F.length > 1 && String(F[0] && F[0].name || '') === String(F[1] && F[1].name || '')); };
  // Carte réellement à deux faces ? (sinon un verso déduit en remplaçant /front/ par /back/ n'existe pas)
  const estDoubleFace = (d) => {
    const F = d && Array.isArray(d.faces) ? d.faces : [];
    const lay = String((d && d.layout) || '');
    return F.length > 1 || /transform|modal_dfc|meld|battle|double_faced/i.test(lay) || !!(d && (d.mdfc || d.mdfcB || d.dfc));
  };
  // Identifiant de carte dans une adresse Scryfall : /front/<a>/<b>/<uuid>.jpg — le verso d'une vraie carte
  // à deux faces porte le MÊME identifiant ; un verso fabriqué pointe sur une autre carte (une « art series »).
  const idDeUrl = (u) => (String(u || '').match(/\/(?:front|back)\/[0-9a-z]\/[0-9a-z]\/([0-9a-f-]{36})\.(?:jpg|png)/i) || [])[1] || '';
  const backOf = (d, art) => {
    const face = String((art && art.img) || (d && d.img) || '');
    // Une carte réellement à deux faces a toujours son dos à la même adresse que le recto, en /back/ :
    // même si la fiche gardée par le navigateur a perdu son « imgBack », le verso reste affichable.
    const deduit = (estDoubleFace(d) && /\/front\//i.test(face)) ? face.replace('/front/', '/back/') : '';
    // Le verso doit suivre l'illustration AFFICHÉE : si l'impression choisie a son propre verso (même
    // identifiant Scryfall), c'est lui ; sinon celui de la fiche ne correspond pas (autre impression) et
    // on déduit le verso de l'image affichée. Sans ça, une carte transformable avec une illustration
    // choisie n'avait plus de verso (« /back/ » d'une AUTRE impression, rejeté juste en dessous).
    const faceId = idDeUrl(face);
    const propose = realBack((art && art.imgBack) || (d && d.imgBack) || '');
    const pId = idDeUrl(propose);
    const u = (propose && (!pId || !faceId || pId === faceId)) ? propose : deduit;
    if (!u || sameFaceName(d)) return '';
    // Fiche qui déclare une seule face : pas de verso (la vignette « Reverse face not yet available » de
    // Scryfall s'affichait pour une carte normale dont l'imgBack avait été fabriqué). Une fiche sans
    // « layout » (carte en jeu, salon) est crue sur parole : sinon le verso des transformables disparaissait.
    const layoutConnu = d && typeof d.layout === 'string' && d.layout;
    if (layoutConnu && !estDoubleFace(d)) return '';
    // Verso pointant sur une autre carte (illustration de collection, art series…) : ce n'est pas la face arrière
    const idu = idDeUrl(u), idf = idDeUrl((art && art.img) || (d && d.img));
    if (idu && idf && idu !== idf) return '';
    return u;
  };
  const symTxt = (s) => String(s == null ? '' : s).replace(/\{T\}/g, '⟳').replace(/\{Q\}/g, '⟲').replace(/\{E\}/g, '⚡');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { toast('Stockage du navigateur plein.'); } },
  };
  let PID = sessionStorage.getItem('mt.pid');
  if (!PID) { PID = 'p' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem('mt.pid', PID); }
  const setPid = (id) => { PID = id; sessionStorage.setItem('mt.pid', id); };

  let net = null, V = null, DB = {}, modal = null, hoverId = null, lastLogSeq = -1, autoDeckSent = false, artsSent = new Set();
  let finRetourT = 0;
  MT.Lib.load().then(() => { try { loadArtsCloud(); renderDeckList(); } catch (e) { /* écran pas prêt */ } MT.Community.watch(); MT.Community.sync().then(() => { prefetchDecks(); }); setInterval(() => MT.Community.sync(), 5 * 60000); forgeAll(); try { MT.Deck.synchroniserBase(); } catch (e) { /* base indisponible : Scryfall prend le relais */ } });
  // Tous les decks du site sont complétés en arrière-plan dès l'arrivée : un clic dans la bibliothèque est instantané.
  let prefetching = false;
  async function prefetchDecks() {
    if (prefetching) return;
    const stubs = MT.Lib.all().filter((d) => d.stub);
    if (!stubs.length) return;
    prefetching = true;
    const tag = $('#deckLoad');
    let done = 0, total = stubs.length, errs = 0;
    // Le moteur appelle progress() pour chaque carte : sans ce garde-fou, on réécrit le DOM
    // des milliers de fois et le chargement devient plus lent que le réseau.
    let lastShow = 0;
    const show = (txt) => {
      const now = Date.now();
      if (now - lastShow < 200 && txt) return;
      lastShow = now;
      if (tag) tag.textContent = txt;
    };
    // 1) Une seule passe sur l'union des cartes de tous les decks : une carte présente dans
    //    dix decks n'est demandée qu'une fois, le cache de MT.Deck étant partagé par nom.
    const seen = new Set(), union = [];
    for (const s0 of stubs) {
      const d = MT.Lib.get(s0.id) || s0;
      for (const c of (d.cards || [])) {
        const nm = (d.names || {})[c.key]; if (!nm) continue;
        const k = MT.Lib.norm ? MT.Lib.norm(nm) : nm.toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k); union.push({ n: c.n, name: nm, cmd: !!c.cmd });
      }
    }
    if (union.length) {
      show(`cartes ${union.length}…`);
      try { await MT.Deck.resolve(union, (m) => show(String(m || 'cartes…'))); } catch (e) { /* on tentera deck par deck */ }
    }
    // 2) Remplissage des decks : tout est déjà en cache, presque plus de réseau.
    for (const s0 of stubs) {
      const d = MT.Lib.get(s0.id);
      if (!d || !d.stub) { done++; continue; }
      show(`deck ${done + 1}/${total}…`);
      try { await MT.Community.full(d); } catch (e) { errs++; }
      done++;
      if (done % 5 === 0) { try { renderDeckList(); } catch (e) { /* écran pas prêt */ } }
    }
    show('');
    prefetching = false;
    try { renderDeckList(); } catch (e) { /* écran pas prêt */ }
    if (!errs) toast(`${total} decks chargés : la bibliothèque est prête.`);
  }

  // Decks déjà enregistrés : on ajoute en arrière-plan les scripts Forge qui manquent (sans changer la version du deck).
  async function forgeAll() {
    for (const d of MT.Lib.all()) {
      if (d.stub) continue;
      const noType = MT.Deck.missingType ? MT.Deck.missingType(d.db).length : 0;
      if (!MT.Deck.needsForge(d.db) && !noType) continue;
      const db = JSON.parse(JSON.stringify(d.db));
      try {
        if (noType) await MT.Deck.repairTypes(db);   // fiches sans type : plus ciblables sinon
        if (MT.Deck.needsForge(db)) await MT.Deck.addForge(db);
      } catch (e) { continue; }
      const nd = MT.Lib.fill(d.id, { db }); if (!nd) continue;
      if (LS.get('mt.selDeck', null) === d.id && V && V.phase === 'lobby') act({ type: 'setDeck', id: nd.id, name: nd.name, author: nd.author, cards: nd.cards, db: nd.db });
    }
  }

  // ---------- Petits utilitaires ----------
  let toastT;
  function toast(msg, illustration = false) { const t = $('#toast'); t.classList.toggle('art-count', illustration === true); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2200); }
  function show(id) {
    for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id; fitPhone();
    // Accueil : le bouton « Entrer » suit le champ, et le curseur va dans le champ s'il est vide
    if (id === 'home') { try { majEntrer(); if (!$('#nameInput').value.trim()) setTimeout(() => { try { $('#nameInput').focus({ preventScroll: true }); } catch (e) { /* rien */ } }, 80); } catch (e) { /* rien */ } try { refreshStats(); } catch (e) { /* rien */ } }
    // Les messages de connexion de l'écran précédent ne doivent pas réapparaître en bulle en jeu
    if (id === 'game') lastStatus = ['', ''];
    majBulleNet();
  }
  // Message de connexion en partie : bulle centrée par-dessus les plateaux (plus de texte en haut à droite)
  function majBulleNet() {
    const b = $('#netBulle'); if (!b) return;
    const enJeu = !document.getElementById('game').hidden;
    const txt = enJeu ? String(lastStatus[0] || '').trim() : '';
    if (txt) { clearTimeout(bulleInfoT); bulleInfoT = 0; b.className = lastStatus[1] || ''; b.firstElementChild.textContent = txt; b.hidden = false; }
    else if (!bulleInfoT) { b.hidden = true; }
    const gs = $('#gameStatus'); if (gs) { gs.textContent = ''; gs.className = 'status'; }
  }
  // Bulle d'information passagère au même endroit (ex. pourquoi « Finir le tour » s'arrête) ;
  // un vrai message de connexion la remplace immédiatement.
  let bulleInfoT = 0;
  function bulleInfo(msg, ms) {
    const b = $('#netBulle'); if (!b || document.getElementById('game').hidden) return;
    clearTimeout(bulleInfoT);
    b.className = 'info'; b.firstElementChild.textContent = msg; b.hidden = false;
    bulleInfoT = setTimeout(() => { bulleInfoT = 0; try { majBulleNet(); } catch (e) { /* rien */ } }, ms || 3200);
  }
  // Téléphone / tablette : la table est prévue pour un écran d'ordinateur. En partie et en paysage, on élargit la page « virtuelle »
  // (le navigateur réduit tout à l'écran) pour qu'elle fasse ~560 px de haut ; en portrait, on demande de tourner l'appareil.
  // Pincer à deux doigts zoome la page (le plateau) comme d'habitude.
  const PHONE = matchMedia('(pointer: coarse)').matches;
  // Petit écran physique (téléphone) : `screen` donne la taille réelle, alors qu'en partie le viewport
  // est élargi à ~1390 px par fitPhone — les media queries de largeur/hauteur y sont donc inutilisables.
  document.documentElement.classList.toggle('petitecran', Math.min(screen.width || 9999, screen.height || 9999) <= 640);
  document.documentElement.classList.toggle('touch', PHONE); // tactile : pas de sélection de texte à l'appui long
  // Réglage ⚙ « Taille du texte » (normal / grande) : classe globale posée dès le chargement
  function majTexte() { document.documentElement.classList.toggle('txt-grand', LS.get('mt.txtSize', 'normal') === 'grand'); }
  majTexte();
  // Réglage ⚙ « Hachures du tour en cours » : nulle part / bandeau seul / bandeau + plateau
  function majHachures() {
    const mode = LS.get('mt.hatch', 'all');
    document.documentElement.classList.toggle('hatch-none', mode === 'none');
    document.documentElement.classList.toggle('hatch-band', mode === 'band');
  }
  majHachures();
  const landQ = matchMedia('(orientation: landscape)');
  // Android : plein écran + paysage verrouillé au premier toucher en partie (impossible sur iPhone : message « tourne »)
  document.addEventListener('pointerdown', (e) => {
    if (!PHONE || e.pointerType !== 'touch' || document.getElementById('game').hidden || document.fullscreenElement || !document.documentElement.requestFullscreen) return;
    document.documentElement.requestFullscreen().then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape')).catch(() => {});
  }, true);
  function fitPhone() {
    if (!PHONE) return;
    const game = !document.getElementById('game').hidden, land = landQ.matches;
    const app = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches; // ouvert depuis l'écran d'accueil : pas de barres
    const long = Math.max(screen.width, screen.height), short = Math.min(screen.width, screen.height) - (app ? 0 : 50); // - barres du navigateur
    // Hors partie, le pincement à deux doigts ne sert à rien : il ne doit pas laisser la page zoomée
    // (une fois zoomée, l'écran du salon restait agrandi et coupé à droite).
    const want = game && land ? `width=${Math.round(Math.max(long, 980, long * 560 / short))}` : 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no';
    const vp = document.querySelector('meta[name=viewport]');
    if (vp.content !== want) {
      vp.content = want;
      // La nouvelle largeur n'est prise en compte qu'au prochain calcul de mise en page : le rendu
      // qui suit (reprise de partie, rotation) mesure encore l'ancien plateau et fige un tri
      // automatique minuscule (cartes de 15 px). On redessine une fois la vue stabilisée.
      if (game) {
        clearTimeout(relayoutT);
        relayoutT = setTimeout(() => { try { if (V && V.phase === 'game' && !document.getElementById('game').hidden) { LOC = {}; locPending = 0; renderGame(); } } catch (e) { /* ignore */ } }, 160);
      }
    }
    document.body.classList.toggle('rotate', game && !land);
    // Téléphone (pas tablette) tenu en paysage hors partie : connexion et salle d'attente bloquées en portrait.
    const telPaysage = PHONE && land && Math.min(window.innerWidth, window.innerHeight) <= 560;
    document.body.classList.toggle('rotateP', !game && telPaysage);
  }
  let relayoutT = 0;
  landQ.addEventListener('change', fitPhone);
  // Safari iOS : le geste de pincement zoome la page même quand il est accidentel. En partie, le zoom
  // des plateaux est géré par le jeu ; ailleurs, on l'annule.
  for (const g of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(g, (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  }
  // Appli de l'écran d'accueil (iPhone) : la page reste en mémoire et ne se met pas à jour seule. Hors partie, à l'ouverture et
  // au retour dans l'appli, on compare avec la version en ligne (numéro ajouté par deploy.ps1) et on recharge si elle est plus récente.
  // En partie : pas de rechargement automatique, un bandeau « Mise à jour disponible » propose de recharger.
  let updLater = null;
  let reloadOk = false; // rechargement demandé par nous : pas d'avertissement « quitter le site ? »
  // Avant un rechargement (mise à jour), on note l'écran exact où l'on était :
  // accueil, salon ou table — et le siège occupé, pour retrouver la bonne partie quand plusieurs tournent.
  let ecranVoulu = null;   // « home » | « room » | « game », consommé une seule fois au retour
  let siegeVoulu = '';     // siège local à reprendre (deux joueurs sur le même écran)
  function keepPlace() {
    try {
      const inRoom = !!net || !document.getElementById('room').hidden;
      const enJeu = !!net && !!(V && V.phase && V.phase !== 'lobby');
      const code = (net && net.code) || ((LS.get('mt.lastroom', null) || {}).code) || '';
      const seat = (net && net.viewPid) || '';
      if (inRoom) sessionStorage.setItem('mt.backToRoom', '1'); else sessionStorage.removeItem('mt.backToRoom');
      sessionStorage.setItem('mt.retour', JSON.stringify({ ecran: enJeu ? 'game' : (inRoom ? 'room' : 'home'), code, seat }));
    } catch (e) { /* ignore */ }
  }
  function updBanner(v) {
    if (updLater === v || document.getElementById('updBar')) return;
    const b = document.createElement('div'); b.id = 'updBar'; b.setAttribute('role', 'status');
    b.innerHTML = '<span>🔄 Mise à jour disponible.</span><button type="button" class="small primary" data-upd-go>Recharger</button><button type="button" class="small ghost" data-upd-later>Plus tard</button>';
    b.querySelector('[data-upd-go]').onclick = () => { keepPlace(); reloadOk = true; location.replace(location.pathname + '?v=' + v); };
    b.querySelector('[data-upd-later]').onclick = () => { updLater = v; b.remove(); };
    document.body.appendChild(b);
  }
  async function checkUpdate(manual) {
    checkUpdate.last = Date.now();
    const say = (msg) => { if (manual) toast(msg); };
    if (location.hostname === 'localhost') return;
    const VER = /v=([0-9A-Za-z._-]+)/; // format AAAA.MM.JJ-NNN : comparable comme du texte
    const cur = ((document.querySelector('script[src*="js/app.js"]') || {}).src || '').match(VER);
    if (!cur) return;
    try {
      const html = await (await fetch(location.pathname + '?u=' + Date.now(), { cache: 'no-store' })).text();
      const m = html.match(/js\/app\.js\?v=([0-9A-Za-z._-]+)/);
      if (!m) return say('Réponse inattendue en vérifiant la version.');
      if (!(m[1] > cur[1])) return say('À jour (v' + String(cur[1]).split('-').pop() + ').');
      say('Mise à jour trouvée : v' + String(m[1]).split('-').pop() + '.');
      // Toujours par le bandeau : l'utilisateur décide quand recharger (un rechargement silencieux passait inaperçu)
      try { sessionStorage.setItem('mt.upd', m[1]); } catch (e) { /* ignore */ }
      keepPlace(); updBanner(m[1]);
    } catch (e) {
      say('Vérification impossible (hors ligne ?).');
      // Réseau capricieux (iPhone qui sort de veille) : une tentative plus tard, sinon le bandeau ne
      // revenait qu'à la vérification suivante — parfois jamais pendant la partie.
      setTimeout(() => checkUpdate(manual), 20000);
    }
  }
  checkUpdate();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkUpdate(); loadArtsCloud(true); } });
  // Illustrations personnelles : un changement fait sur un autre appareil du même pseudo arrive
  // au bout de 30 s — sans quitter l'écran (accueil, bibliothèque, salon ou partie).
  setInterval(() => { try { loadArtsCloud(); } catch (e) { /* écran pas prêt */ } }, 30000);
  document.addEventListener('pageshow', (e) => { if (e.persisted) checkUpdate(); });
  // Le numéro de version est cliquable : vérification à la demande, avec une réponse visible
  {
    const rv = document.getElementById('roomVer');
    if (rv) {
      rv.style.cursor = 'pointer'; rv.title = 'Vérifier les mises à jour';
      rv.addEventListener('click', () => checkUpdate(true));
    }
  }
  setInterval(() => { if (!document.hidden) checkUpdate(); }, 90 * 1000);
  // Certains retours d'arrière-plan sur iPhone ne déclenchent pas visibilitychange : on revérifie
  // aussi au premier appui après un moment sans vérification.
  document.addEventListener('pointerdown', () => {
    if (checkUpdate.last && Date.now() - checkUpdate.last < 90 * 1000) return;
    checkUpdate.last = Date.now(); checkUpdate();
  }, { passive: true });
  let manualNext = false;
  let forceOn = false; // « ⚡ Forcé » : équivalent d'une touche Maj maintenue (actions hors règles)
  // Maj enfoncée pendant une action : elle passe outre les règles (correction manuelle, signalée à tous), sans message d'erreur.
  let shiftDown = false;
  addEventListener('keydown', (e) => { if (e.key === 'Shift') shiftDown = true; });
  addEventListener('keyup', (e) => { if (e.key === 'Shift') shiftDown = false; });
  addEventListener('blur', () => { shiftDown = false; });
  const inGame = () => V && V.phase === 'game' && V.turn && V.turn.step !== 'mulligan';
  let reprendreVoulu = false; // clic sur « Reprendre » : entrer directement à la table même si la partie était au salon
  // Cartes retirées de l'affichage de la main dès l'envoi d'une action au serveur (voir actRaw), le temps que
  // l'état fasse l'aller-retour : évite qu'un appui rapide vise une carte déjà jouée.
  const enVol = new Map();
  function marquerEnVol(id) {
    if (!id) return;
    const old = enVol.get(id); if (old && old.timer) clearTimeout(old.timer);
    const e = { pid: PID, warn: V && V.lastWarn ? V.lastWarn.t : 0 };
    e.timer = setTimeout(() => {
      if (enVol.get(id) !== e) return;
      enVol.delete(id);
      try { if (V && V.phase === 'game' && !$('#game').hidden) renderGame(); } catch (err) { /* ignore */ }
    }, 15000);
    enVol.set(id, e);
    try { if (V && V.phase === 'game' && !$('#game').hidden) renderGame(); } catch (err) { /* ignore */ }
  }
  let MIND_AS = null, MIND_SEEN = null; // 722 : joueur contrôlé dont on prend les décisions
  function annulerEnVol(id) {
    const e = enVol.get(id); if (!e) return;
    if (e.timer) clearTimeout(e.timer);
    enVol.delete(id);
    try { if (V && V.phase === 'game' && !$('#game').hidden) renderGame(); } catch (err) { /* ignore */ }
  }
  const mindWrap = (a) => (MIND_AS && PID === MIND_AS && a ? Object.assign({ as: MIND_AS }, a) : a);
  let pendingAutoTarget = null; // cible choisie par glisser-déposer (équipement ou aura), appliquée dès que la pile demande sa cible
  let reapplyDrag = () => {}; // réapplique l'aspect « en cours de glissement » après un rendu/synchro
  const autoTargeted = new Set(); // déclencheurs déjà ouverts en ciblage (évite de rouvrir la fenêtre en boucle)
  const act = (a0) => {
    let a = mindWrap(a0);
    // Annuler / rejouer le tour restaure la pile avec les mêmes identifiants de déclencheur : sans vider ce
    // marquage, le déclencheur rejoué ne rouvrait plus sa fenêtre de ciblage tout seul.
    if (a && ['undo', 'undoTurn', 'undoAnswer', 'restartAsk', 'unstack'].includes(a.type)) autoTargeted.clear();
    if (a && (a.type === 'cast' || a.type === 'activate')) {
      if (a.autoTargetId != null) { pendingAutoTarget = { cardId: a.id, targetId: a.autoTargetId, until: Date.now() + 15000 }; a = Object.assign({}, a); delete a.autoTargetId; }
      else pendingAutoTarget = null;
    }
    if (V && V.mind && V.mind.active && V.mind.q === PID && !MIND_AS && a && !['chat', 'toLobby', 'undoAnswer', 'concede'].includes(a.type)) { toast('Un autre joueur prend tes décisions en ce moment.'); return; }
    return actRaw(a);
  };
  const MANUAL_EXCL = ['pass', 'skipTurn', 'undo', 'undoAnswer', 'chat'];
  const actRaw = (a) => {
    // Spectateur : on regarde, on ne joue pas (les cartes ne doivent pas répondre au clic ni au glisser)
    if (net && net.spectator && a && !['chat', 'emote'].includes(a.type)) { toast('Tu regardes la partie : tu ne peux pas jouer.'); return; }
    // Forçage : touche Maj au clavier, ou pastille « Forcer » sur téléphone. Une seule action, puis retour à la normale.
    const forced = !a.manual && !MANUAL_EXCL.includes(a.type) && (manualNext || (forceOn && inGame()) || (shiftDown && inGame()));
    if (forced && manualNext) manualNext = false; // le forçage ponctuel se désarme, la bascule reste
    const aa = forced ? Object.assign({ manual: true }, a) : a;
    // Serveur maître : l'état ne revient qu'après un aller-retour réseau. En attendant, on retire tout de suite
    // de la main la carte qu'on vient de lancer ou de déplacer, sinon un second appui rapide visait encore
    // l'ancienne carte (celle qui est déjà au cimetière) et le serveur répondait « il faut flashback… ».
    if (net && net.serveur && aa && V && V.phase === 'game' && V.players[PID]) {
      const hand = V.players[PID].zones.hand || [];
      if (aa.id && hand.includes(aa.id) && (aa.type === 'cast' || (aa.type === 'move' && aa.to && aa.to.zone !== 'hand'))) marquerEnVol(aa.id);
    }
    return net && net.dispatch && net.dispatch(aa);
  };
  const actM = (a) => act(Object.assign({ manual: true }, a));
  // Exécute une action de menu comme « correction manuelle »
  const asManual = (fn) => () => { manualNext = true; try { fn(); } finally { manualNext = false; } };
  const strict = () => V && V.phase === 'game' && V.strict !== false;
  const me = () => V && V.players[PID];

  // Opposition Agent : le contrôleur de l'Agent fait la recherche à la place de l'adversaire.
  const searchCtx = () => {
    const m = me(); if (!m) return null;
    if (m.searching && m.search) return { p: m, other: false };
    if (!V || !MT.Rules || !MT.Rules._fg || !MT.Rules._fg.oaCtrl) return { p: m, other: false };
    const oa = MT.Rules._fg.oaCtrl(Object.assign({}, V, { db: DB })); // la vue n'a pas db : oaCtrl en a besoin
    if (oa && oa === PID) {
      const q = Object.keys(V.players).find((x) => x !== PID && V.players[x] && V.players[x].searching && V.players[x].search);
      if (q) return { p: V.players[q], other: true, pid: q };
    }
    return { p: m, other: false };
  };
  const isHost = () => net && net.isHost;
  const cname = (key) => { const d = DB[key]; if (!d) return 'carte inconnue'; let n = d.nameFr || d.name; if (n === d.name && /^tok:gen:/.test(key || '') && MT.Rules && MT.Rules.tokNameFr) { const f = MT.Rules.tokNameFr(key); if (f) n = f; } return n; };

  // ---------- Signalement de bugs : enregistré en base par le serveur (/api/bug) ----------
  const envoyerSignalement = (pseudo, desc, ctx) => fetch('/api/bug', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pseudo, desc, ctx }),
  }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return true; });
  const jsErrors = [];
  window.addEventListener('error', (e) => { jsErrors.push(`${e.message} @ ${(e.filename || '').split('/').pop()}:${e.lineno}:${e.colno}`); if (jsErrors.length > 10) jsErrors.shift(); });
  window.addEventListener('unhandledrejection', (e) => { jsErrors.push('Promise : ' + String(e.reason && (e.reason.stack || e.reason.message) || e.reason).slice(0, 300)); if (jsErrors.length > 10) jsErrors.shift(); });
  function bugContext() {
    const L = [];
    L.push('Page : ' + location.href.split('#')[0] + ' · ' + new Date().toISOString() + ' · ' + navigator.userAgent.slice(0, 120));
    const scr = [...document.querySelectorAll('.screen')].find((s) => !s.hidden);
    L.push('Écran : ' + (scr ? scr.id : '?') + (V ? ' · phase ' + V.phase : '') + (net && net.code ? ' · salle ' + net.code + (isHost() ? ' (hôte)' : '') : ''));
    try { // la taille réelle de la fenêtre : c'est ce qui casse une disposition, jamais « l'ordinateur »
      const bd0 = document.querySelector('.board.me .bbody') || document.querySelector('.board .bbody');
      const cw0 = (getComputedStyle(document.documentElement).getPropertyValue('--cw') || '').trim();
      L.push('Fenêtre : ' + innerWidth + '×' + innerHeight + ' px · écran ' + (screen.width || 0) + '×' + (screen.height || 0) + ' · densité ' + (devicePixelRatio || 1)
        + ' · zoom page ' + Math.round((outerWidth / (screen.width || outerWidth)) * 100) + '%'
        + (cw0 ? ' · --cw ' + cw0 : '') + (bd0 ? ' · plateau ' + bd0.offsetWidth + '×' + bd0.offsetHeight : '')
        + (document.documentElement.scrollHeight > innerHeight + 2 ? ' · ⚠ DÉBORDEMENT vertical' : ''));
    } catch (e) { /* un contexte de bug ne doit jamais échouer */ }
    try { // aperçu d'illustration : ce qui est réellement à l'écran (vignette en trop, taille, échelle)
      const z = document.querySelector('#zoom'), zc = document.querySelector('#zoomCopy');
      if (z) {
        const r = z.getBoundingClientRect(), rc = zc ? zc.getBoundingClientRect() : null;
        L.push('Aperçu : ' + (z.hidden ? 'masqué' : `${Math.round(r.width)}×${Math.round(r.height)}@${Math.round(r.left)},${Math.round(r.top)} classe="${z.className}" échelle="${z.style.scale || '1'}"`)
          + ' · copie ' + (zc && !zc.hidden && rc ? `${Math.round(rc.width)}×${Math.round(rc.height)}@${Math.round(rc.left)},${Math.round(rc.top)}` : 'masquée'));
      }
      const dl = document.querySelector('#deckList'), dp = document.querySelector('#deckPanel');
      if (dl && dp && !dp.hidden) { // largeur réelle du bloc et de ses lignes (liste trop courte, gouttière…)
        const r1 = dl.getBoundingClientRect(), r2 = dp.getBoundingClientRect(), l1 = dl.querySelector('li:not(.muted)');
        const r3 = l1 ? l1.getBoundingClientRect() : null, cs = getComputedStyle(dl);
        L.push('Bibliothèque : bloc ' + Math.round(r2.left) + '→' + Math.round(r2.right) + ' (' + Math.round(r2.width) + ')'
          + ' · liste ' + Math.round(r1.left) + '→' + Math.round(r1.right) + ' (client ' + dl.clientWidth + ')'
          + (r3 ? ' · ligne ' + Math.round(r3.left) + '→' + Math.round(r3.right) : '')
          + ' · pad-right ' + cs.paddingRight + ' · gutter ' + cs.scrollbarGutter
          + ' · lignes ' + dl.children.length + ' · hauteur ' + Math.round(r1.height));
      }
      const fx = [...document.body.children].filter((e) => !e.hidden && getComputedStyle(e).position === 'fixed')
        .map((e) => { const b = e.getBoundingClientRect(); return `${e.id || e.className || e.tagName}:${Math.round(b.width)}×${Math.round(b.height)}`; })
        .filter((s) => !s.includes(':0×0'));
      if (fx.length) L.push('Éléments fixes : ' + fx.join(' | '));
    } catch (e) { /* un contexte de bug ne doit jamais échouer */ }
    const st = ['#homeStatus', '#roomStatus', '#importStatus', '#gameStatus'].map((s) => $(s) && $(s).textContent.trim()).filter(Boolean);
    if (st.length) L.push('Messages affichés : ' + st.join(' | '));
    if (jsErrors.length) L.push('Erreurs JS :\n' + jsErrors.join('\n'));
    if (!V) return L.join('\n');
    if (V.phase !== 'game') {
      for (const pid of V.order || Object.keys(V.players || {})) {
        const p = V.players[pid]; if (!p) continue;
        L.push(`${pid === PID ? '[MOI] ' : ''}${p.name} : deck ${p.deck ? JSON.stringify(p.deck).slice(0, 160) : '(aucun)'}`);
      }
      L.push('Decks dans ma bibliothèque : ' + (MT.Lib && MT.Lib.all ? MT.Lib.all().length : '?'));
    }
    if (V.turn) L.push('Tour : ' + JSON.stringify(V.turn).slice(0, 400));
    for (const pid of V.phase === 'game' ? V.order || Object.keys(V.players || {}) : []) {
      const p = V.players[pid]; if (!p) continue;
      const bf = (p.zones.battlefield || []).map((id) => { const c = V.cards[id]; if (!c) return '?'; const d = DB[c.key] || {}; return (d.name || cname(c.key)) + (c.tapped ? ' (engagé)' : ''); });
      L.push(`${pid === PID ? '[MOI] ' : ''}${p.name} : ${p.life} PV · main ${(p.zones.hand || []).length} · champ de bataille : ${bf.join(', ') || '-'}`);
    }
    L.push('--- Journal ---');
    for (const l of (V.log || []).slice(-60)) {
      L.push(String(l.msg || '').replace(/§(\d+)/g, (_, n) => { const k = (l.refs || [])[+n]; const d = DB[k] || {}; return d.name && d.nameFr && d.name !== d.nameFr ? `${d.nameFr} [${d.name}]` : cname(k); }));
    }
    return L.join('\n').slice(0, 12000);
  }
  async function sendBug(desc) {
    const name = $('#bugName').value.trim() || 'Anonyme';
    await envoyerSignalement(name, desc, bugContext());
  }
  // Effets « ✋ à faire à la main » : envoyés automatiquement (par l'hôte, une fois par effet) pour être automatisés ensuite.
  const manSent = new Set(LS.get('mt.manSent', []));
  let manCount = 0;
  function reportManual() {
    if (!V || V.phase !== 'game' || !isHost() || !Array.isArray(V.log) || location.hostname === 'localhost') return;
    for (const l of V.log) {
      if (l.kind !== 'manual' || !/^✋ (À faire|Mana à ajouter)/.test(l.msg || '')) continue;
      const en = (k) => (DB[k] && DB[k].name) || k;
      const txt = String(l.msg).replace(/§(\d+)/g, (_, n) => en((l.refs || [])[+n]));
      if (manSent.has(txt) || manCount >= 30) continue;
      manSent.add(txt); manCount++;
      const cards = (l.refs || []).filter((k) => DB[k]).map((k) => `${DB[k].name} (${DB[k].nameFr || '-'}) — ${DB[k].type || ''}\n${DB[k].text || ''}`).join('\n\n');
      envoyerSignalement((me() && me().name) || 'auto', '#MANUEL ' + txt,
        cards + '\n\nSalle ' + (net && net.code) + ' · ' + new Date().toISOString()).catch(() => {});
    }
    LS.set('mt.manSent', [...manSent].slice(-500));
  }
  const bugBox = $('#bugBox');
  function openBugReport() {
    const known = (V && V.players && V.players[PID] && V.players[PID].name) || LS.get('mt.name', '') || nameInput.value.trim();
    if (!$('#bugName').value.trim()) $('#bugName').value = pubN(known) || '';
    bugBox.classList.add('open'); setTimeout(() => $(known ? '#bugDesc' : '#bugName').focus(), 30);
  }
  $('#bugTab').addEventListener('click', openBugReport);
  $('#bugMin').addEventListener('click', () => bugBox.classList.remove('open'));
  $('#bugSend').addEventListener('click', async () => {
    const desc = $('#bugDesc').value.trim();
    if (desc.length < 5) { toast('Décris le problème en quelques mots.'); return; }
    $('#bugSend').disabled = true; $('#bugStatus').textContent = 'Envoi…';
    try {
      await sendBug(desc);
      $('#bugDesc').value = ''; $('#bugStatus').textContent = ''; bugBox.classList.remove('open'); toast('Merci ! Bug envoyé.');
    } catch (e) { $('#bugStatus').textContent = 'Échec de l’envoi (connexion ?). Réessaie.'; }
    $('#bugSend').disabled = false;
  });
  const inviteLink = () => location.origin + location.pathname + '?join=' + net.code;
  function locate(id) {
    for (const pid of V.order) { const z = V.players[pid].zones; for (const k in z) { const i = z[k].indexOf(id); if (i >= 0) return { pid, zone: k, i }; } }
    return null;
  }
  const askNum = (q, d) => { const r = prompt(q, d); if (r == null) return null; const n = parseInt(r, 10); return n > 0 ? n : null; };

  // ---------- Accueil ----------
  const nameInput = $('#nameInput');
  // Le champ de connexion reste vide : le dernier pseudo n'est pas réécrit automatiquement
  // (retour depuis la salle d'attente ou après une mise à jour).
  // Pseudo déjà connu ici : on rafraîchit la fiche serveur (et le cookie) sans rien demander.
  // Le cas « aucun pseudo en local » est traité plus bas, avec la fiche du cookie.
  { const connu = majPseudo(LS.get('mt.name', ''));
    if (MT.Srv && connu) MT.Srv.garderProfil(connu, LS.get('mt.accent', '') || ''); }
  const qs = new URLSearchParams(location.search);
  if (qs.get('join')) { $('#codeInput').value = qs.get('join').toUpperCase(); }
  function homeTab(t) {
    document.querySelectorAll('[data-htab]').forEach((b) => {
      const on = b.dataset.htab === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on);
      // Un seul bouton affiché : on propose toujours l'autre action (Créer ⇄ Rejoindre).
      b.hidden = on;
    });
    document.querySelectorAll('[data-hpane]').forEach((p) => { p.hidden = p.dataset.hpane !== t; });
    LS.set('mt.homeTab', t);
  }
  document.querySelectorAll('[data-htab]').forEach((b) => b.addEventListener('click', () => {
    homeTab(b.dataset.htab);
    if (b.dataset.htab === 'join' && nameInput.value.trim()) $('#codeInput').focus();
  }));
  // Couleur retenue pour un pseudo (comparaison insensible à la casse et aux espaces)
  // Forme « publique » d'un pseudo : la mention (admin) ne compte pas pour la couleur
  const pubKey = (n) => norm(pubN(String(n || '')));
  // « Micka » est toujours administrateur, avec ou sans la mention « (admin) », SAUF s'il a coupé
  // le mode admin dans les options (préférence locale mt.admin, vraie par défaut).
  const adminModeOn = () => LS.get('mt.admin', true) !== false;
  const estAdminNomBrut = (n) => /\s*\(admin\)\s*$/i.test(String(n || '')) || pubKey(n) === 'micka';
  const estAdminNom = (n) => adminModeOn() && estAdminNomBrut(n);
  function colorMemo(name) {
    if (!name) return '';
    const m = LS.get('mt.colors', {}) || {};
    // Ma propre couleur : l'accent choisi fait foi (sinon un bleu d'une ancienne session revient)
    const base = LS.get('mt.accent', '');
    if (base && pubKey(name) === pubKey(LS.get('mt.name', ''))) return base;
    if (m[name]) return m[name];
    const k = norm(name);
    for (const key of Object.keys(m)) if (norm(key) === k) return m[key];
    // « Micka (admin) » et « Micka » doivent partager la même couleur
    const pk = pubKey(name);
    for (const key of Object.keys(m)) if (pubKey(key) === pk) return m[key];
    return '';
  }
  function rememberColor(name, col) {
    if (!name || !col) return;
    const m = LS.get('mt.colors', {}) || {};
    const k = pubKey(name);
    for (const key of Object.keys(m)) if (pubKey(key) === k) delete m[key]; // une seule entrée par pseudo (mention (admin) ignorée)
    m[pubN(name)] = col;
    LS.set('mt.colors', m);
    // L'accent global reste MA couleur : ajouter un 2ᵉ joueur (ou voir un invité choisir la sienne)
    // ne doit pas repeindre tout le salon avec cette couleur.
    const myName = LS.get('mt.name', '') || '';
    if (!myName || pubKey(name) === pubKey(myName)) LS.set('mt.accent', col);
  }
  // Couleur choisie depuis le menu ⚙ : mémorisée pour ce pseudo et appliquée tout de suite à mon siège
  function setMyColor(col) {
    const c = PALETTE_REMAP[String(col || '').toUpperCase()] || String(col || '');
    if (!/^#[0-9a-f]{6}$/i.test(c)) return;
    const nm = majPseudo((LS.get('mt.name', '') || '').trim());
    if (nm.length < 2) { pendingColor = c; LS.set('mt.accent', c); return; }
    rememberColor(nm, c); LS.set('mt.accent', c);
    // Toute l'interface (pas seulement les pseudos) : racine, salon et accueil partagent la couleur.
    try {
      applyAccentTo(document.documentElement, c);
      const roomEl = $('#room'); if (roomEl) { applyAccentTo(roomEl, c); roomEl.classList.add('own-color'); }
      applyAccentTo($('#home'), c);
    } catch (e) { /* ignore */ }
    try { refreshHomeColors(); } catch (e) { /* accueil déjà refermé */ }
    if (MT.Srv) { try { MT.Srv.garderProfil(nm, c); } catch (e) { /* hors ligne */ } }
    try {
      colorAppliedFor = '';
      for (const k in colorTries) delete colorTries[k];
      if (net && net.code) renderRoom();
    } catch (e) { /* pas en salle */ }
    try { if (V && V.phase === 'game') renderGame(); } catch (e) { /* pas en partie */ }
  }
  // Couleurs d'affichage : si plusieurs joueurs ont choisi la même, chacun reçoit une teinte voisine
  // (calcul déterministe d'après l'ordre de la table : même résultat sur tous les écrans).
  let effColSig = '', effColMap = {};
  function tintHex(hex, k) {
    const m = /^#([0-9a-f]{6})$/i.exec(String(hex || '')); if (!m) return hex;
    const r = parseInt(m[1].slice(0, 2), 16) / 255, g = parseInt(m[1].slice(2, 4), 16) / 255, b = parseInt(m[1].slice(4, 6), 16) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    let h = 0, sat = 0;
    if (mx !== mn) {
      const d = mx - mn;
      sat = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === r) h = (g - b) / d + (g < b ? 6 : 0); else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
      h /= 6;
    }
    h = (h + k * 0.085) % 1;
    const dl = [0, 0.18, -0.16, 0.30, -0.26, 0.12, -0.11, 0.24, -0.22][k] || (k % 2 ? 0.14 : -0.14);
    const nl = Math.max(0.32, Math.min(0.80, l + dl));
    const ns = Math.max(0.42, Math.min(1, sat * (k % 2 ? 0.82 : 1.08)));
    const q = nl < 0.5 ? nl * (1 + ns) : nl + ns - nl * ns, p0 = 2 * nl - q;
    const f = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p0 + (q - p0) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p0 + (q - p0) * (2 / 3 - t) * 6 : p0; };
    const x = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0');
    return '#' + x(f(h + 1 / 3)) + x(f(h)) + x(f(h - 1 / 3));
  }
  function effColorsMap() {
    if (!V || !V.players) return {};
    const ids = (V.order && V.order.length) ? V.order : Object.keys(V.players);
    const sig = ids.map((q) => (V.players[q] || {}).color || '').join(',') + '|' + ids.join(',');
    if (sig === effColSig) return effColMap;
    effColSig = sig; effColMap = {};
    const used = new Set(), cnt = {};
    for (const q of ids) {
      const p = V.players[q]; if (!p) continue;
      const base = String(p.color || '').toLowerCase();
      if (!/^#[0-9a-f]{6}$/.test(base)) { effColMap[q] = p.color || ''; continue; }
      let col = base;
      if (used.has(col)) {
        let k = cnt[base] || 1, guard = 0;
        do { col = tintHex(base, k); k++; guard++; } while (used.has(col) && guard < 20);
        cnt[base] = k;
      }
      used.add(col); effColMap[q] = col;
    }
    return effColMap;
  }
  // Couleur affichée d'un joueur (par identifiant interne, ou par objet joueur)
  function pcol(pid) {
    if (!V || !V.players || !V.players[pid]) return '';
    return effColorsMap()[pid] || V.players[pid].color || '';
  }
  function pcolOf(p) {
    if (!p) return '';
    if (V && V.players) {
      for (const q of (V.order && V.order.length ? V.order : Object.keys(V.players))) if (V.players[q] === p) return pcol(q);
    }
    if (p.name && V && V.players) for (const q of (V.order || [])) { const x = V.players[q]; if (x && norm(x.name || '') === norm(p.name)) return pcol(q); }
    return String(p.color || '');
  }
  homeTab(qs.get('join') ? 'join' : 'create');

  // Choix de la couleur dès l'écran du pseudo (elle colore aussi cette page)
  // Palette rangée par teinte (du marron à l'orange, puis le beige et le jaune, les bleus-verts, les
  // bleus, les violets, le rose et le rouge). Le blanc et le gris ne ressortaient pas sur le fond sombre :
  // remplacés par un rouge et un bleu ciel. Les 4 teintes en plus servent aux sièges du salon.
  const HOME_ROW = ['#9E5D3B', '#CE8B5C', '#8B7D6B', '#E8D5A9', '#D6C36B', '#5DB36B', '#00C8B4',
    '#7DD3FC', '#2F6BFF', '#B39DFF', '#FF69B4', '#E5484D'];
  // Même ordre que le nuancier du moteur : les teintes franches d'abord (voir COLORS dans state.js).
  const HOME_COLORS = ['#CE8B5C', '#2F6BFF', '#E5484D', '#00C8B4', '#B39DFF', '#D6C36B', '#5DB36B', '#FF69B4',
    '#7DD3FC', '#5f8fb0', '#8a5a8f', '#9E5D3B', '#9a9a5f', '#d0b0d8', '#8B7D6B', '#E8D5A9'];
  // Palette du menu ⚙ : les 12 teintes du salon puis les 4 teintes de sièges, toutes sur une ligne.
  const MENU_COLORS = HOME_ROW.concat(HOME_COLORS.filter((c) => !HOME_ROW.includes(c)));
  // Anciennes teintes du nuancier remplacées (orange vif, jaune vif, violet vif).
  const PALETTE_REMAP = { '#FF8000': '#CE8B5C', '#FFD700': '#D6C36B', '#7F00FF': '#5DB36B', '#A0522D': '#9E5D3B' };
  try {
    const acc = LS.get('mt.accent', '');
    if (acc && PALETTE_REMAP[String(acc).toUpperCase()]) LS.set('mt.accent', PALETTE_REMAP[String(acc).toUpperCase()]);
    const m = LS.get('mt.colors', {}) || {};
    let changed = false;
    if (m && typeof m === 'object') for (const k of Object.keys(m)) {
      const nc = PALETTE_REMAP[String(m[k] || '').toUpperCase()];
      if (nc) { m[k] = nc; changed = true; }
    }
    if (changed) LS.set('mt.colors', m);
  } catch (e) { /* stockage indisponible */ }
  // Texte des titres de blocs selon la couleur d'accent : sombre sur les teintes claires
  // (jaune, beige, or…), blanc sur les teintes foncées et sur les violets soutenus.
  const accentInk = (hex) => {
    const h = String(hex || '').trim().replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return '#1b1407';
    const r = parseInt(h.slice(0, 2), 16) / 255, g = parseInt(h.slice(2, 4), 16) / 255, b = parseInt(h.slice(4, 6), 16) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, L = (mx + mn) / 2;
    let hu = 0;
    if (d) {
      if (mx === r) hu = 60 * (((g - b) / d) % 6);
      else if (mx === g) hu = 60 * ((b - r) / d + 2);
      else hu = 60 * ((r - g) / d + 4);
      if (hu < 0) hu += 360;
    }
    const sat = d ? d / (1 - Math.abs(2 * L - 1)) : 0;
    const lin = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    // Violet soutenu (#B39DFF…) : le blanc ressort mieux que le noir
    if (hu >= 235 && hu <= 285 && sat >= 0.5 && L >= 0.45) return '#fff';
    const cw = 1.05 / (lum + 0.05);
    const cd = (lum + 0.05) / (0.2126 * lin(27 / 255) + 0.7152 * lin(20 / 255) + 0.0722 * lin(7 / 255) + 0.05);
    return cw > cd ? '#fff' : '#1b1407';
  };
  // Applique la couleur d'accent à une portée donnée (racine, #room, #home…). #room porte sa propre
  // variable inline : sans mise à jour ici, changer sa couleur dans ⚙ ne repeignait que les pseudos.
  function applyAccentTo(el, col) {
    if (!el) return;
    if (col) { el.style.setProperty('--accent', col); el.style.setProperty('--accent-ink', accentInk(col)); }
    else { el.style.removeProperty('--accent'); el.style.removeProperty('--accent-ink'); }
  }
  let pendingColor = ''; // couleur choisie avant d'avoir écrit le pseudo
  function refreshHomeColors() {
    const box = $('#homeColors'); if (!box) return;
    const nm = (($('#nameInput') || {}).value || LS.get('mt.name', '') || '').trim();
    // Ordre voulu : la couleur que je viens de choisir > celle mémorisée pour ce pseudo > la dernière utilisée
    const cur = pendingColor || colorMemo(nm) || LS.get('mt.accent', '') || '';
    box.innerHTML = HOME_ROW.map((c) => `<button type="button" class="sw${c === cur ? ' on' : ''}" data-hcol="${c}" title="Choisir cette couleur · ${c}" aria-label="Choisir la couleur ${c}" style="--c:${c}"></button>`).join('');
    const he = $('#home');
    if (he) { if (cur) { he.style.setProperty('--accent', cur); he.style.setProperty('--accent-ink', accentInk(cur)); } else { he.style.removeProperty('--accent'); he.style.removeProperty('--accent-ink'); } }
    // La couleur du joueur colore toute la page (la bibliothèque est hors de #home, elle restait verte)
    const rt = document.documentElement;
    if (cur) { rt.style.setProperty('--accent', cur); rt.style.setProperty('--accent-ink', accentInk(cur)); } else { rt.style.removeProperty('--accent'); rt.style.removeProperty('--accent-ink'); }
  }
  { const hc = $('#homeColors'); if (hc) hc.onclick = (e) => {
      const b = e.target.closest('[data-hcol]'); if (!b) return;
      const nm = majPseudo((($('#nameInput') || {}).value || '').trim());
      // Pas encore de pseudo : la couleur est retenue et s'appliquera dès qu'il sera validé
      if (nm.length < 2) {
        pendingColor = b.dataset.hcol; LS.set('mt.accent', pendingColor); refreshHomeColors();
        return;
      }
      if ($('#nameInput')) $('#nameInput').value = nm;
      LS.set('mt.name', nm); rememberColor(nm, b.dataset.hcol); refreshHomeColors();
      // Cookie de connexion : la couleur choisie suit le joueur d'un appareil à l'autre
      if (MT.Srv) MT.Srv.garderProfil(nm, b.dataset.hcol);
    }; }
  { const ni = $('#nameInput'); if (ni) ni.addEventListener('input', () => { refreshHomeColors(); setNameOk(ni.value.trim().length >= 2); majEntrer(); }); }
  refreshHomeColors();
  setNameOk(nameInput.value.trim().length >= 2); // pseudo déjà connu : le ✓ est là dès l'ouverture
  // Bouton « Entrer » grisé tant que le pseudo fait moins de 2 caractères ; curseur placé dans le champ
  // à l'ouverture (jamais quand on revient d'un écran où l'on était en train de taper ailleurs).
  function majEntrer() {
    const b = $('#enterBtn'); if (!b) return;
    const ok = String((($('#nameInput') || {}).value) || '').trim().length >= 2;
    b.disabled = !ok;
    majHomeSaved();
  }
  // Ligne discrète sous le bouton quand le pseudo est déjà mémorisé sur cet appareil
  function majHomeSaved() {
    const el = $('#homeSaved'); if (!el) return;
    const connu = majPseudo(LS.get('mt.name', '') || '');
    const saisi = String((($('#nameInput') || {}).value) || '').trim();
    const meme = connu.length >= 2 && !!saisi && saisi.toLowerCase() === connu.toLowerCase();
    el.hidden = !meme;
    el.textContent = meme ? 'Pseudo enregistré sur cet appareil — tu n’auras pas à le retaper.' : '';
  }
  majEntrer();
  if (!nameInput.value.trim()) setTimeout(() => { try { nameInput.focus({ preventScroll: true }); } catch (e) { /* rien */ } }, 250);
  // Pas de salle tout de suite : on entre dans le salon, où l'on crée la salle ou rejoint par code
  function syncNoRoom() {
    const box = $('#noRoom'); if (!box) return;
    box.hidden = !!(net && net.code);
    const ht = $('#homeTabs'); if (ht) ht.hidden = !!(net && net.code); // les onglets Créer/Rejoindre vivent dans le titre du bloc
    const cn = $('#cancelBtn'); if (cn) cn.hidden = !(net && net.code);
    const sb = $('#startBtn'); if (sb) {
      let hp = false, ready = false;
      try { hp = !!net && !!net.code && isHost(); } catch (e) { hp = false; }
      // Le bouton « Go » n'apparaît que si la partie peut réellement démarrer (deux decks choisis)
      try { ready = !!V && V.order.filter((pid) => V.players[pid] && V.players[pid].deck).length >= 2; } catch (e) { ready = false; }
      sb.hidden = !(hp && ready);
    }
    const rc = $('#roomCode'); const has = !!(net && net.code);
    if (rc) { if (!has) rc.textContent = '—'; const h2 = rc.closest('h2'); if (h2) h2.hidden = !has; }
  }
  function enterRoomScreen() {
    if (!saveName()) return;
    try { if (MT.Live) MT.Live.attacher(null, LS.get('mt.name', '')); } catch (e) { /* ignore */ }
    show('room');
    const rm = $('#roomMe'); if (rm) rm.textContent = pubN(LS.get('mt.name', ''));
    if ($('#codeInput') && $('#codeInput').value.trim()) homeTab('join');
    // À la connexion, la bibliothèque s'ouvre sur « Decks de <moi> » (pas « Tous les decks »).
    try { LS.set('mt.deckWho', 'mine'); const ws = $('#deckWhoSel'); if (ws) ws.value = 'mine'; } catch (e) { /* pas encore de bibliothèque */ }
    try { renderRoom(); } catch (e) { /* pas encore de partie */ }
    try { renderDeckList(); } catch (e) { /* pas encore de bibliothèque */ }
    try { chargerFavs(); } catch (e) { /* réglages serveur indisponibles */ }
    syncNoRoom();
    try { statsTab(); } catch (e) { /* avant init */ }
    try { refreshRooms(); } catch (e) { /* réseau indisponible */ }
  }
  { const eb = $('#enterBtn'); if (eb) eb.onclick = enterRoomScreen; }
  // ---- Retour automatique : on ne repasse pas par l'écran de connexion quand on est déjà connu ----
  // Identité : le pseudo local, sinon la fiche derrière le cookie `mtg_uid` du serveur.
  // Puis : la partie en cours si on y était, sinon le salon (salles + decks).
  (function retourAuto() {
    const pseudo = () => { const n = String(LS.get('mt.name', '') || '').trim(); return n.length >= 2 ? n : ''; };
    const marque = () => sessionStorage.getItem('mt.backToRoom') === '1';
    // Écran mémorisé par keepPlace() au moment du rechargement : on y revient tel quel.
    const memoire = (() => {
      try {
        const j = JSON.parse(sessionStorage.getItem('mt.retour') || 'null');
        sessionStorage.removeItem('mt.retour');
        if (!j || !j.ecran) return null;
        ecranVoulu = j.ecran; siegeVoulu = j.seat || '';
        return j;
      } catch (e) { return null; }
    })();
    if (memoire && memoire.ecran === 'home') { ecranVoulu = null; return; } // on était à l'accueil : on y reste
    const lien = String(qs.get('join') || '').toUpperCase().trim();
    const accueilVoulu = !!(qs.get('r') || qs.get('accueil')); // « Quitter » mène ici : on respecte
    const entrer = () => {
      if (!nameInput.value.trim() && pseudo()) nameInput.value = majPseudo(pseudo());
      const lr0 = LS.get('mt.lastroom', null);
      const lr = (memoire && memoire.code) ? { code: memoire.code, role: (lr0 && lr0.code === memoire.code ? lr0.role : 'host') } : lr0;
      if ((lien || (lr && lr.code)) && $('#codeInput')) $('#codeInput').value = lien || lr.code;
      if (!lien && lr && lr.code) {
        if (lr.role === 'host') {
          // L'hôte retrouve sa partie en cours : copie locale, sinon copie du serveur (autre PC).
          // Un simple salon (phase « lobby ») n'est PAS réouvert tout seul : il apparaissait dans la
          // liste comme une salle ouverte alors qu'on n'avait jamais cliqué sur « Créer la salle ».
          try {
            const g = MT.Net.savedHost(lr.code);
            const enJeu = !!(g && g.state && g.state.phase === 'game');
            // On respecte l'écran mémorisé : « room » rouvre la salle (le salon) et non la table
            // Après une mise à jour, un F5 ou un Alt+F4 : on revient dans le SALON (salle d'attente), jamais
            // directement à la table — la partie se reprend d'un clic sur « Reprendre ».
            void g; void enJeu; void memoire;
          } catch (e) { /* on retombe sur le salon */ }
        } else if (lr.role === 'guest') {
          // L'invité aussi revient au salon : « Rejoindre » rend son siège, sans retomber sur la table
          // au milieu d'une partie (c'était le cas après un Alt+F4 ou une mise à jour).
        }
      }
      try { enterRoomScreen(); } catch (e) { sessionStorage.setItem('mt.backToRoom', '1'); }
      // Rechargement (F5, mise à jour) dans la salle d'attente : on réintègre la salle tout seul
      // pour retrouver le Vocal / la radio dans ⚙ sans avoir à cliquer sur « Rejoindre ».
      // Une partie en cours n'est pas concernée : on ne retombe pas directement à la table.
      if (memoire && memoire.ecran === 'room' && !lien && !accueilVoulu && lr && lr.code) {
        const codeReload = lr.code, roleReload = lr.role;
        setTimeout(() => {
          try {
            if (roleReload === 'guest') joinRoom(codeReload, false);
            else reprendreSalonApresReload(codeReload);
          } catch (e) { /* on reste sur le salon */ }
        }, 50);
      }
    };
    const lancer = () => setTimeout(entrer, 0); // les déclarations du module ne sont pas encore passées ici
    if (pseudo()) {
      if (marque() || lien || !accueilVoulu) lancer();
      return;
    }
    // Aucun pseudo local : le cookie du serveur peut nous reconnaître (autre PC, navigateur nettoyé)
    if (!MT.Srv || !MT.Srv.profil) return;
    MT.Srv.profil().then((p) => {
      if (!p || !p.name || accueilVoulu) return; // jamais vu, ou retour volontaire à la connexion : on ne réécrit pas le pseudo
      LS.set('mt.name', p.name);
      if (p.color) { try { LS.set('mt.accent', p.color); rememberColor(p.name, p.color); } catch (e) { /* ignore */ } }
      try { refreshHomeColors(); } catch (e) { /* ignore */ }
      if (marque() || lien || !accueilVoulu) lancer();
    }).catch(() => { /* hors ligne */ });
  })();
  // ✓ vert à côté du pseudo : remplace la phrase de confirmation « Pseudo enregistré »
  function setNameOk(on) { const el = $('#nameOk'); if (el) el.classList.toggle('on', !!on); }
  // Première lettre du pseudo forcée en majuscule : le pseudo est la clé des decks, des stats et du profil
  function majPseudo(n) { const t = String(n == null ? '' : n).trim(); return t ? t.charAt(0).toUpperCase() + t.slice(1) : t; }
  // Le pseudo est enregistré dès qu'il est saisi (et validé) : les decks, les stats et l'édition s'y rattachent
  function saveName(quiet) {
    const brut = nameInput.value.trim();
    if (brut.length < 2) { if (!quiet) { $('#homeStatus').textContent = 'Choisis un pseudo d’au moins 2 caractères.'; $('#homeStatus').className = 'status warn'; } return false; }
    const n = majPseudo(brut);
    if (nameInput.value !== n) nameInput.value = n; // on remet la majuscule dans le champ, tout de suite visible
    const old = LS.get('mt.name', '');
    LS.set('mt.name', n);
    try { if (MT.AudioPrefs && MT.AudioPrefs.utiliser) MT.AudioPrefs.utiliser(n); } catch (e) { /* ignore */ }
    // Couleur choisie avant le pseudo : elle s'applique maintenant
    if (pendingColor) { rememberColor(n, pendingColor); if (MT.Srv) MT.Srv.garderProfil(n, pendingColor); pendingColor = ''; try { refreshHomeColors(); } catch (e) { /* accueil déjà refermé */ } }
    else if (MT.Srv) MT.Srv.garderProfil(n, colorMemo(n) || LS.get('mt.accent', '') || '');
    setNameOk(true);
    try { majEntrer(); } catch (e) { /* fonctions de l'accueil pas encore prêtes */ }
    // Le ✓ vert près du champ remplace la phrase de confirmation
    const hs = $('#homeStatus'); if (hs) { hs.textContent = ''; hs.className = 'status'; }
    const hs2 = $('#homeStatus2'); if (hs2) { hs2.textContent = ''; hs2.className = 'status'; }
    if (!quiet && old !== n) { try { renderDeckList(); } catch (e) { /* pas de liste ouverte */ } }
    return true;
  }
  nameInput.addEventListener('blur', () => { if (nameInput.value.trim()) saveName(true); });
  nameInput.addEventListener('change', () => { if (nameInput.value.trim()) saveName(true); });
  // Entrée n'importe où sur la page d'accueil (souris ou pas dans le champ) : on entre
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey) return;
    const home = $('#home'); if (!home || home.hidden) return;
    if (document.querySelector('#modalWrap:not([hidden])')) return;
    e.preventDefault(); enterRoomScreen();
  });
  function getName() {
    const n = majPseudo(nameInput.value);
    if (!n) { $('#homeStatus').textContent = 'Choisis d’abord un pseudo.'; $('#homeStatus').className = 'status warn'; nameInput.focus(); return null; }
    if (n.length < 2) { $('#homeStatus').textContent = 'Choisis un pseudo d’au moins 2 caractères.'; $('#homeStatus').className = 'status warn'; nameInput.focus(); setNameOk(false); return null; }
    if (nameInput.value !== n) nameInput.value = n;
    const old = LS.get('mt.name', '');
    LS.set('mt.name', n);
    try { if (MT.AudioPrefs && MT.AudioPrefs.utiliser) MT.AudioPrefs.utiliser(n); } catch (e) { /* ignore */ }
    setNameOk(true);
    if (pendingColor) { rememberColor(n, pendingColor); if (MT.Srv) MT.Srv.garderProfil(n, pendingColor); pendingColor = ''; }
    else if (MT.Srv && old !== n) MT.Srv.garderProfil(n, colorMemo(n) || LS.get('mt.accent', '') || '');
    return pubN(n);
  }
  // « (admin) » reste dans le pseudo enregistré (droits d'édition) mais n'est jamais montré aux autres
  function pubN(n) { return String(n || '').replace(/\s*\(admin\)\s*$/i, '').trim() || String(n || ''); }
  let lastStatus = ['', ''];
  function status(text, kind) {
    // « Partie ouverte » / « Connecté » : bruits techniques, on ne les affiche plus
    if (/^(Partie ouverte|Connecté|Connectée|En ligne)$/i.test(String(text || '').trim())) { lastStatus = ['', '']; for (const el of [$('#homeStatus'), $('#homeStatus2'), $('#roomStatus')]) if (el) { el.textContent = ''; el.className = 'status'; } majBulleNet(); return; }
    lastStatus = [text, kind];
    for (const el of [$('#homeStatus'), $('#homeStatus2'), $('#roomStatus')]) if (el) { el.textContent = text; el.className = 'status ' + (kind || ''); }
    majBulleNet();
  }
  let colFixDone = false; // ma couleur d'accent a-t-elle déjà été réappliquée à ce siège ?
  function startHost(code, state) {
    // Reprendre une salle existante exige son état : sans ça, un « Reprendre » sans sauvegarde
    // locale ouvrait un salon vide sous le même code et écrasait la partie en cours sur le serveur.
    if (code && !state) { toast('Aucune sauvegarde à reprendre pour cette salle.'); return; }
    const prev = state && state.hostPid && state.players[state.hostPid];
    const name = prev ? prev.name : getName(); if (!name) return;
    // Déjà dans une salle : on la referme avant d'en ouvrir/reprendre une autre
    if (net) { try { if (net.close) net.close(); } catch (e) { /* ignore */ } net = null; V = null; }
    if (prev) setPid(state.hostPid);
    colFixDone = false; // on réapplique ma couleur actuelle dès la première image de la partie
    // Reprise : on reprend ma couleur ACTUELLE (le pseudo peut être le même, la couleur non)
    const myCol = colorMemo(name) || LS.get('mt.accent', '') || '';
    if (prev && myCol && prev.color !== myCol) prev.color = myCol;
    if (!code) code = MT.Net.genCode(new Set([...lastRooms.map((r) => r.code), ...MT.Net.savedGames().map((g) => g.code)])); // mot pas déjà pris
    if (MT.Srv) MT.Srv.garderProfil(name, colorMemo(name) || LS.get('mt.accent', '') || '');
    try { net = MT.Net.host({ code, state, pid: PID, name, color: colorMemo(name) || LS.get('mt.accent', '') || '', onState, onStatus: status, onRefus: (a) => { if (a && a.id) annulerEnVol(a.id); } }); }
    catch (e) { net = null; toast('Impossible de reprendre la partie. Recharge la page et réessaie.'); return; }
    try { if (MT.Live) MT.Live.attacher(net, name); } catch (e) { /* ignore */ }
    try { LS.set('mt.lastroom', { code, role: 'host' }); } catch (e) { /* stockage plein : la reprise reste ouverte */ }
    sessionStorage.setItem('mt.backToRoom', '1'); // un F5 ramène ici (et reprend la partie)
    history.replaceState(null, '', location.pathname);
  }
  $('#createBtn').onclick = () => startHost(null, null);
  // Reprise d'une salle sauvegardée : le serveur fait foi dès qu'il a une version plus récente
  // (ou une partie en cours alors que la sauvegarde locale est restée au salon). On ne relance
  // JAMAIS l'hôte sur un état local périmé sous le même code.
  function reprendreSauvegarde(code, videMsg) {
    const cle = String(code || '').toUpperCase();
    const g = MT.Net.savedHost(cle);
    // Lance la reprise sans jamais laisser une exception bloquer le clic ni afficher un faux « serveur injoignable ».
    const lancer = (c, s) => {
      if (!c || !s) return false;
      try { clearInterval(roomsTimer); startHost(c, s); return true; } catch (e) { toast('Impossible de reprendre la partie. Recharge la page et réessaie.'); return false; }
    };
    if (g && g.state && !g.srvNewer) { lancer(g.code, g.state); return; }
    if (MT.Srv && MT.Srv.etat) {
      toast('Reprise de la partie…');
      // État frais du serveur : le cache local peut dater d'avant la dernière action.
      MT.Srv.etat(cle, true).then((e) => {
        if (e && e.state) { if (!lancer(e.code || cle, e.state) && g && g.state) lancer(g.code, g.state); }
        else if (g && g.state) { if (!lancer(g.code, g.state)) toast(videMsg || 'Impossible de reprendre cette partie.'); }
        else toast(videMsg || 'Cette partie n’est plus disponible sur le serveur.');
      }).catch(() => {
        if (g && g.state) { if (!lancer(g.code, g.state)) toast('Impossible de reprendre cette partie.'); }
        else toast('Serveur injoignable : impossible de reprendre cette partie.');
      });
      return;
    }
    if (g && g.state) { lancer(g.code, g.state); return; }
    toast(videMsg || 'Aucune sauvegarde à reprendre pour cette salle.');
  }
  // Rechargement comme hôte dans la salle d'attente : le serveur fait foi. On reprend la main
  // sur la salle seulement si elle est encore en phase « lobby » (jamais sur une partie en cours).
  function reprendreSalonApresReload(code) {
    const cle = String(code || '').toUpperCase();
    if (!(MT.Srv && MT.Srv.etat)) return;
    MT.Srv.etat(cle).then((e) => {
      if (e && e.state && e.state.phase === 'lobby') { clearInterval(roomsTimer); startHost(e.code || cle, e.state); }
    }).catch(() => { /* serveur injoignable : on reste sur l'écran du salon */ });
  }
  function joinRoom(code, spectator) {
    // Rejoindre sa propre salle faisait planter : on refuse avant tout le reste
    // Seul l'hôte de cette salle est renvoyé : un invité dont la connexion a échoué garde le code
    // dans `net` et se voyait répondre « c'est ta propre salle » alors qu'il n'hébergeait rien.
    if (net && net.isHost && net.code && String(net.code).toUpperCase() === String(code || '').trim().toUpperCase()) { toast('C’est ta propre salle : tu en es déjà l’hôte.'); return; }
    { // Salle annoncée à mon nom (autre onglet/appareil) : sans serveur maître on se connectait en boucle
      const meKey0 = pubKey(LS.get('mt.name', ''));
      const r0 = (lastRooms || []).find((x) => String(x.code || '').toUpperCase() === String(code || '').trim().toUpperCase());
      // Avec le serveur maître, rouvrir sa propre salle est le chemin normal pour reprendre son siège
      // (y compris depuis un autre appareil ou après avoir fermé l'onglet).
      const srvMaitre = !!(MT.Net && MT.Net.serveur && MT.Net.serveur());
      if (meKey0 && r0 && r0.host && pubKey(String(r0.host)) === meKey0 && !srvMaitre) {
        const g = MT.Net.savedHost(String(code).toUpperCase());
        if (g) { reprendreSauvegarde(String(code).toUpperCase(), 'Cette salle est la tienne : aucune sauvegarde locale ici. Ouvre-la depuis « Créer une salle ».'); return; }
        toast('Cette salle est la tienne : aucune sauvegarde locale ici. Ouvre-la depuis « Créer une salle ».');
        return;
      }
    }
    const name = getName(); if (!name) return;
    code = String(code || '').trim().toUpperCase();
    if (code.length < 4) { $('#homeStatus').textContent = 'Entre le code de la partie.'; return; }
    if (!spectator) {
      const last = LS.get('mt.lastjoin', null);
      if (last && last.code === code && !sessionStorage.getItem('mt.joined')) setPid(last.pid);
      sessionStorage.setItem('mt.joined', '1');
      LS.set('mt.lastjoin', { code, pid: PID });
    }
    // Déjà dans une salle (hôte ou joueur) : on la ferme proprement avant d'en rejoindre une autre.
    // C'est aussi ce qui permet de réessayer après une tentative restée en attente. On garde V jusqu'au
    // nouvel état : le mettre à null faisait planter les rendus encore en vol.
    if (net) { try { if (net.close) net.close(); } catch (e) { /* ignore */ } net = null; }
    clearInterval(roomsTimer);
    status(spectator ? 'Connexion en spectateur…' : 'Connexion à la partie…', 'warn');
    // Rejoindre une autre salle alors qu'on est déjà dans une salle plantait : la fermeture de l'ancienne
    // connexion pouvait lever, et l'appli restait figée sur l'ancienne salle sans plus rien recevoir.
    try {
    if (MT.Srv) MT.Srv.garderProfil(name, colorMemo(name) || LS.get('mt.accent', '') || '');
    net = MT.Net.join({ code, pid: PID, name, color: colorMemo(name) || LS.get('mt.accent', '') || '', spectator, onState, onStatus: status, onRefus: (a) => { if (a && a.id) annulerEnVol(a.id); },
      onPid: (pid) => setPid(pid), // même personne : l'hôte me rend mon siège, j'adopte son identifiant
      // Salle annoncée mais hôte absent (onglet fermé) : on la retire de la liste au lieu de laisser
      // « partie introuvable » à l'écran et de réessayer sans fin.
      onGone: () => { const g = LS.get('mt.gone', {}); g[code] = Date.now(); LS.set('mt.gone', g); try { net && net.close && net.close(); } catch (e) { /* ignore */ } net = null; toast('Cette salle n’a plus d’hôte : elle est retirée de la liste.'); refreshRooms(); } });
    try { if (MT.Live) MT.Live.attacher(net, name); } catch (e) { /* ignore */ }
    } catch (err) {
      net = null;
      status('Connexion impossible : réessaie dans un instant.', 'err');
      return;
    }
    if (!spectator) { LS.set('mt.lastroom', { code, role: 'guest' }); sessionStorage.setItem('mt.backToRoom', '1'); }
  }
  $('#joinBtn').onclick = () => joinRoom($('#codeInput').value, false);

  // Salles annoncées (ouvertes ou en cours) : liste sur l'accueil, actualisée toutes les 20 s
  let roomsTimer = null, lastRooms = [];
  // Salles fermées à l'instant (bouton « Annuler ») : masquées le temps que le serveur les oublie
  const sallesFermees = new Set();
  // Rendu de la liste à partir de salles déjà obtenues (aucune attente réseau ici)
  // Signature d'une salle : ce qu'elle annonce (phase, joueurs, tour). Une salle supprimée reste masquée
  // tant que rien n'a changé ; dès qu'une partie démarre ou qu'un joueur arrive, c'est une autre partie :
  // elle réapparaît. Sinon les suppressions ne tenaient que 30 minutes.
  // Signature d'une salle pour le masquage local : code, phase et hôte. La liste des joueurs n'y entre
  // plus — un simple départ ou une arrivée faisait réapparaître une salle qu'on venait de supprimer ;
  // seule une nouvelle manche (phase qui change) la ramène, comme l'annonce le message.
  const roomSig = (r) => [String(r.code || '').toUpperCase(), String(r.phase || ''), String(r.host || '')].join('|');
  function roomGone(r) {
    const e = (LS.get('mt.gone', {}) || {})[String(r.code || '').toUpperCase()];
    if (!e) return false;
    if (typeof e === 'number') return Date.now() - e < 30 * 60000; // anciennes entrées (30 min)
    const at = Number(e.at || 0);
    if (Date.now() - at > 7 * 864e5) return false; // une semaine : la salle peut revenir
    if (e.sig && e.sig !== roomSig(r)) return false; // la salle a changé : autre partie
    return true;
  }
  // ---------- Infobulle des salles ouvertes : résumé au survol du nom de la salle ----------
  let roomTips = new Map();
  let roomTipEl = null, roomTipCode = '', roomTipShowT = null, roomTipHideT = null;
  const roomStateCache = new Map();
  function tipArt(k, i, deckId) { try { return artResolue(k || '', i || '', deckId || ''); } catch (e) { return i || ''; } }
  function roomTipPlayers(pl, names, cols) {
    const list = Array.isArray(pl) && pl.length ? pl : (Array.isArray(names) ? names : []).map((n) => ({ n, c: '' }));
    return list.filter((x) => x && x.n).map((x) => {
      const c = nameColor(x.n) || (/^#[0-9a-f]{6}$/i.test(x.col || '') ? x.col : '') || ((cols && cols[x.n]) || '');
      const ks = Array.isArray(x.ks) && x.ks.length ? x.ks.slice() : (x.k ? [x.k] : []);
      const is = Array.isArray(x.is) ? x.is.slice() : (x.i ? [x.i] : []);
      const cmds = [];
      for (let i = 0; i < Math.max(ks.length, is.length); i++) {
        const im = x.d ? tipArt(ks[i] || '', is[i] || '', x.d) : (artUniqDeck(ks[i]) || tipArt(ks[i] || '', is[i] || ''));
        if (im) cmds.push(im);
      }
      const pv = (x.pv !== undefined && x.pv !== null && x.pv !== '') ? Number(x.pv) : null;
      const bf = Array.isArray(x.bf) ? x.bf.filter(Boolean) : null;
      return { n: x.n, c, pv: Number.isFinite(pv) ? pv : null, cmds, bf };
    });
  }
  function roomStateTip(st) {
    const out = [];
    if (!st || !st.players) return out;
    for (const q of (st.order || Object.keys(st.players))) {
      const p = st.players[q]; if (!p || !p.name) continue;
      const d = p.deck || {};
      const keys = []; const add = (k) => { if (k && !keys.includes(k)) keys.push(k); };
      for (const cid of ((p.zones && p.zones.command) || [])) add(((st.cards || {})[cid] || {}).key);
      if (!keys.length && Array.isArray(d.cards)) for (const e of d.cards) if (e && e.cmd && e.key) add(e.key);
      if (!keys.length) for (const e of (d.cmds || [])) if (e && e.key) add(e.key);
      const cmds = keys.map((k) => {
        const ent = (st.db || {})[k] || (d.db || {})[k] || {};
        return ((d.id && ((artOverrideDeck(d.id, k) || {}).img)) || ent.img || ent.imgSmall || tipArt(k, '', d.id || ''));
      }).filter(Boolean);
      const bf = [];
      for (const cid of ((p.zones && p.zones.battlefield) || [])) {
        const c = st.cards && st.cards[cid]; const k = c && c.key;
        const ent = (st.db || {})[k] || {};
        const im = ent.img || ent.imgSmall || (k ? tipArt(k, '') : '');
        if (im) bf.push(im);
      }
      const pv = (p.life !== undefined && p.life !== null && p.life !== '') ? Number(p.life) : (Number(st.startLife) || 40);
      out.push({ n: p.name, c: p.color || '', pv: Number.isFinite(pv) ? pv : 40, cmds, bf });
    }
    return out;
  }
  function fetchRoomState(code) {
    const cle = String(code || '').toUpperCase();
    const c = roomStateCache.get(cle);
    if (c && Date.now() - c.t < 5000) return Promise.resolve(c.players);
    return fetch('/api/saves/' + encodeURIComponent(cle), { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const arr = (j && j.state) ? roomStateTip(j.state) : [];
        roomStateCache.set(cle, { t: Date.now(), players: arr });
        return arr;
      }).catch(() => []);
  }
  function mergeRoomTip(d, arr) {
    for (const sp of (arr || [])) {
      const p = d.players.find((x) => pubKey(String(x.n || '')) === pubKey(String(sp.n || '')));
      if (!p) { d.players.push(sp); continue; }
      if (sp.pv !== null && sp.pv !== undefined) p.pv = sp.pv;
      if (sp.c && !p.c) p.c = sp.c;
      if ((!p.cmds || !p.cmds.length) && sp.cmds && sp.cmds.length) p.cmds = sp.cmds;
      if (sp.bf) p.bf = sp.bf;
    }
  }
  function roomTipHTML(d) {
    const h = [`<div class="rtip-hd"><b>${esc(d.code)}</b></div>`];
    for (const p of d.players) {
      h.push('<div class="rtip-pl"><div class="rtip-line">');
      h.push(`<span class="rtip-nm"${p.c ? ` style="color:${esc(p.c)};font-weight:600"` : ''}>${esc(p.n)}</span>`);
      if (p.pv !== null && p.pv !== undefined) h.push(`<span class="rtip-pv">❤ ${esc(String(p.pv))} PV</span>`);
      for (const im of (p.cmds || []).slice(0, 2)) h.push(`<span class="rtip-cmd"><img src="${esc(im)}" alt="" draggable="false"></span>`);
      h.push('</div>');
      if (d.phase === 'game') {
        if (p.bf === null || p.bf === undefined) h.push(`<div class="rtip-bf rtip-wait">${d.noState ? 'Aperçu indisponible' : 'Chargement de l’aperçu…'}</div>`);
        else if (!p.bf.length) h.push('<div class="rtip-bf rtip-empty">Plateau vide</div>');
        else {
          const show = p.bf.slice(0, 10);
          h.push(`<div class="rtip-bf">${show.map((im) => `<img src="${esc(im)}" alt="" draggable="false">`).join('')}${p.bf.length > show.length ? `<span class="rtip-more">+${p.bf.length - show.length}</span>` : ''}</div>`);
        }
      }
      h.push('</div>');
    }
    if (!d.players.length) h.push('<div class="rtip-empty">Aucun joueur</div>');
    return `<div class="rtip">${h.join('')}</div>`;
  }
  function positionRoomTip(anchor) {
    if (!roomTipEl || roomTipEl.hidden) return;
    const r = roomTipEl.getBoundingClientRect();
    const a = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
    let x = a ? a.left : (innerWidth - r.width) / 2;
    let y = a ? a.bottom + 8 : 80;
    if (a && y + r.height > innerHeight - 8) y = Math.max(8, a.top - r.height - 8);
    x = Math.max(8, Math.min(x, innerWidth - r.width - 8));
    roomTipEl.style.left = x + 'px'; roomTipEl.style.top = y + 'px';
  }
  function hideRoomTip() {
    roomTipCode = '';
    if (roomTipEl) { roomTipEl.hidden = true; roomTipEl.innerHTML = ''; }
  }
  function showRoomTip(code, anchor) {
    const d = roomTips.get(code); if (!d) return;
    if (!roomTipEl) { roomTipEl = document.getElementById('roomTip'); if (!roomTipEl) { roomTipEl = document.createElement('div'); roomTipEl.id = 'roomTip'; roomTipEl.setAttribute('role', 'tooltip'); document.body.appendChild(roomTipEl); } }
    roomTipCode = code;
    roomTipEl.innerHTML = roomTipHTML(d);
    roomTipEl.hidden = false;
    positionRoomTip(anchor);
    if (d.needState) {
      const code0 = code;
      fetchRoomState(code).then((arr) => {
        d.needState = false;
        if (arr && arr.length) mergeRoomTip(d, arr); else d.noState = true;
        if (!roomTipEl.hidden && roomTipCode === code0) { roomTipEl.innerHTML = roomTipHTML(d); positionRoomTip(anchor); }
      });
    }
  }
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const t = e.target.closest && e.target.closest('#roomsList [data-rtip]');
    if (t) {
      clearTimeout(roomTipHideT);
      clearTimeout(roomTipShowT);
      roomTipShowT = setTimeout(() => { if (t.isConnected) showRoomTip(t.dataset.rtip, t); }, 100);
    }
  });
  document.addEventListener('pointerout', (e) => {
    if (e.pointerType === 'touch') return;
    const t = e.target.closest && e.target.closest('#roomsList [data-rtip]');
    if (t) { clearTimeout(roomTipShowT); roomTipHideT = setTimeout(hideRoomTip, 60); }
  });
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    const t = e.target.closest && e.target.closest('#roomsList [data-rtip]'); if (!t) return;
    clearTimeout(roomTipShowT);
    roomTipShowT = setTimeout(() => { if (t.isConnected) showRoomTip(t.dataset.rtip, t); }, 450);
  });
  ['pointerup', 'pointercancel'].forEach((ev) => document.addEventListener(ev, (e) => { if (e.pointerType === 'touch') { clearTimeout(roomTipShowT); hideRoomTip(); } }));
  document.addEventListener('scroll', () => hideRoomTip(), true);

  function renderRooms(rooms) {
    // Une salle que je viens de fermer avec « Annuler » disparaît tout de suite, même si le serveur
    // l'annonce encore quelques secondes (sinon on voit une salle ouverte impossible à rejoindre).
    if (sallesFermees.size) rooms = (Array.isArray(rooms) ? rooms : []).filter((r) => !sallesFermees.has(String(r.code || '').toUpperCase()));
    rooms = rooms || [];
    // Sur iPhone, « Reprendre » devient un simple ▶️ pour laisser plus de place aux noms des joueurs.
    const lblReprendre = '<span class="rr-full">Reprendre</span><span class="rr-ico" aria-hidden="true">▶️</span>';
    const tips = new Map();
    const last = LS.get('mt.lastjoin', null);
    let saves = MT.Net.savedGames();
    if (sallesFermees.size) saves = saves.filter((g) => !sallesFermees.has(String(g.code || '').toUpperCase()));
    const curCode = String((net && net.code) || '').trim().toUpperCase();
    const liveCodes = new Set(rooms.map((r) => String(r.code || '').toUpperCase())); // parties en ligne en ce moment
    if (curCode) liveCodes.add(curCode); // la salle où je suis n'apparaît pas une deuxième fois comme sauvegarde
    const savesParCode = new Map(saves.map((g) => [String(g.code || '').toUpperCase(), g]));
    // Salles supprimées depuis un autre appareil (gardées sur disque par net.js) et suppressions
    // connues du serveur : on ne montre plus une copie locale antérieure à la suppression.
    const fermeesDisque = (MT.Net && MT.Net.fermees) ? MT.Net.fermees() : {};
    const supprimeesSrv = (MT.Srv && MT.Srv.supprimees) ? MT.Srv.supprimees() : {};
    const effacee = (g) => {
      const c = String(g && g.code || '').toUpperCase();
      const at = Math.max(Number(fermeesDisque[c]) || 0, Number(supprimeesSrv[c]) || 0);
      return !!at && !((Number(g && g.t) || 0) > at); // une sauvegarde plus récente (même code relancé) reste visible
    };
    // Apprend la dernière couleur vue pour chaque joueur (salles annoncées et parties enregistrées) :
    // elle reste ainsi appliquée au pseudo dans les statistiques et la bibliothèque, même après la partie.
    let couleursApprises = false;
    const apprendre = (n, c) => {
      if (!n || !c || !/^#[0-9a-f]{6}$/i.test(String(c))) return;
      c = PALETTE_REMAP[String(c).toUpperCase()] || String(c);
      if (pubKey(n) === pubKey(LS.get('mt.name', '') || '')) return;
      if (String(colorMemo(n) || '').toLowerCase() === String(c).toLowerCase()) return;
      rememberColor(String(n), String(c)); couleursApprises = true;
    };
    for (const r of rooms) for (const x of (Array.isArray(r.pl) ? r.pl : [])) apprendre(x && x.n, x && x.col);
    for (const g of saves) {
      for (const x of (Array.isArray(g.pl) ? g.pl : [])) apprendre(x && x.n, x && x.col);
      const st = g.state;
      if (st && st.players) for (const q of (st.order || [])) { const p = st.players[q]; if (p) apprendre(p.name, p.color); }
    }
    if (couleursApprises) {
      try { renderDeckList(); } catch (e) { /* écran pas prêt */ }
      try { statsTab(); } catch (e) { /* écran pas prêt */ }
    }
    const plTxt = (names, cols) => names.map((n) => {
      const c = nameColor(n) || (cols && cols[n]) || ''; // ma couleur actuelle prime sur celle annoncée par une ancienne salle
      return `<span${c ? ` style="color:${esc(c)};font-weight:600"` : ''}>${esc(n)}</span>`;
    }).join(', ') || '-';
    // Pastille ronde de la couleur d'identité du commandant (deux couleurs = moitié/moitié)
    const CMD_COL = { W: '#f2ecd0', U: '#4f8fe6', B: '#3a3a44', R: '#e0563f', G: '#3fa66a', C: '#c9c9c9' };
    // Bulle ronde du commandant : la même que dans les blocs « Jouer » et « Bibliothèque » (illustration),
    // avec la pastille de couleur en repli quand l'image n'est pas connue.
    const cmdDot = (colSpec, art, key) => {
      const groups = String(colSpec || '').split('|').filter(Boolean);
      const cs = [...new Set(groups.join('').split(''))].filter((x) => CMD_COL[x]);
      const bg = !cs.length ? '' : cs.length === 1 ? CMD_COL[cs[0]]
        : `conic-gradient(${cs.map((x, i) => `${CMD_COL[x]} ${Math.round(i * 100 / cs.length)}% ${Math.round((i + 1) * 100 / cs.length)}%`).join(',')})`;
      const tip = cs.length ? `Commandant : ${cs.join('')}` : 'Commandant';
      // data-key : la clé du commandant, pour que les flèches ← → du zoom puissent changer
      // l'illustration depuis les « Salles ouvertes » comme depuis la bibliothèque.
      if (art) return `<span class="cmdart" title="${tip}" data-zimg="${esc(art)}"${key ? ` data-key="${esc(key)}" data-cmdkey="${esc(key)}"` : ''}><img src="${esc(art)}" alt="" draggable="false"></span>`;
      if (!bg) return '';
      return `<span class="cmddot" style="background:${bg}" title="${tip}"></span>`;
    };
    // Liste des joueurs d'une partie en cours : pastille du commandant + « vs » entre les joueurs
    // Couleurs des pseudos annoncées par la salle (le nom doit garder sa couleur partout, même chez l'adversaire)
    const colsOf = (r) => { const m = {}; (Array.isArray(r.pl) ? r.pl : []).forEach((x) => { if (x && x.n && x.col) m[x.n] = x.col; }); return m; };
    // Commandants relus dans la sauvegarde locale de la salle (annonce incomplète : partie quittée tôt,
    // ou ancien hôte qui n'annonçait qu'un commandant alors que le deck en a deux).
    const cmdsDuSave = (code, nom) => {
      try {
        const cle = String(code || '').toUpperCase();
        const g = (MT.Net && MT.Net.savedGames ? MT.Net.savedGames() : []).find((s) => String(s.code || '').toUpperCase() === cle);
        const st = g && g.state; if (!st || !st.players) return null;
        const cible = pubKey(String(nom || ''));
        const q = (st.order || []).find((pid) => { const p = st.players[pid]; return p && p.name && pubKey(String(p.name)) === cible; });
        const p = q && st.players[q]; if (!p) return null;
        const keys = [];
        const add = (k) => { if (k && !keys.includes(k)) keys.push(k); };
        // 1) zone de commandement : la source la plus sûre une fois la partie lancée
        for (const cid of ((p.zones && p.zones.command) || [])) {
          const k = st.cards && st.cards[cid] && st.cards[cid].key; if (k) add(k);
        }
        // 2) deck : cartes marquées commandant, puis cmds
        if (!keys.length) {
          const d = p.deck || {};
          if (Array.isArray(d.cards)) for (const e of d.cards) if (e && e.cmd && e.key) add(e.key);
          if (!keys.length) for (const e of (d.cmds || [])) if (e && e.key) add(e.key);
        }
        if (!keys.length) return null;
        const img = (k) => {
          const d = p.deck || {};
          const ent = (st.db && st.db[k]) || (d.db && d.db[k]) || (Array.isArray(d.cards) ? d.cards.find((e) => e && e.key === k) : null) || {};
          return ent.img || artResolue(k || '', '');
        };
        return { keys, imgs: keys.map(img), deckId: (p.deck && p.deck.id) || '' };
      } catch (e) { return null; }
    };
    const plTxtGame = (r) => {
      const list = Array.isArray(r.pl) && r.pl.length ? r.pl : (r.players || []).map((n) => ({ n, c: '' }));
      if (!list.length) return '-';
      return list.map((x) => {
        const c = nameColor(x.n) || (/^#[0-9a-f]{6}$/i.test(x.col || '') ? x.col : '');
        const cs = String(x.c || '').split('|');
        // Nouvelle annonce : ks/is contient tous les commandants (partenaires compris).
        // Ancienne annonce (un seul k/i, ou hôte pas encore rechargé) : on complète avec la sauvegarde locale.
        let keys = Array.isArray(x.ks) && x.ks.length ? x.ks.slice() : (x.k ? [x.k] : []);
        let imgs = Array.isArray(x.is) ? x.is.slice() : (x.i ? [x.i] : []);
        const sv = (keys.length < 2 || !imgs.some(Boolean)) ? cmdsDuSave(r.code, x.n) : null;
        if (sv && sv.keys.length > keys.length) { keys = sv.keys.slice(); imgs = sv.imgs.slice(); }
        const nDots = Math.max(keys.length, imgs.length, 1);
        const dk = String(x.d || (sv && sv.deckId) || '');
        let dots = '';
        for (let i = 0; i < nDots; i++) {
          const key = keys[i] || '';
          let art = dk ? artResolue(key, imgs[i] || '', dk) : (artUniqDeck(key) || artResolue(key, imgs[i] || ''));
          if (!art && sv && sv.keys[i] === key && sv.imgs[i]) art = sv.imgs[i];
          if (!art && i === 0 && !key && imgs[0]) art = artResolue('', imgs[0], dk);
          dots += cmdDot(cs[i] || '', art, key);
        }
        return `<span class="plg">${dots}<span${c ? ` style="color:${esc(c)};font-weight:600"` : ''}>${esc(x.n)}</span></span>`;
      }).join(' ' + DOT + ' ');
    };
    // Joueurs d'une partie complète (état sauvegardé ou partie en cours) avec leurs commandants :
    // sert aux parties enregistrées et à la partie en pause dans la salle où je suis.
    const plTxtJeu = (st) => (!st || !Array.isArray(st.order) ? [] : st.order.map((q) => {
      const p = (st.players && st.players[q]) || {}; const d = p.deck || {};
      // Tous les commandants (partenaires compris) : d'abord la zone de commandement (source sûre
      // en partie), puis les cartes marquées « cmd » du deck, puis « deck.cmds ».
      const keys = []; const add = (k) => { if (k && !keys.includes(k)) keys.push(k); };
      for (const cid of ((p.zones && p.zones.command) || [])) add(st.cards && st.cards[cid] && st.cards[cid].key);
      if (!keys.length && Array.isArray(d.cards)) for (const e of d.cards) if (e && e.cmd && e.key) add(e.key);
      if (!keys.length) for (const e of (d.cmds || [])) if (e && e.key) add(e.key);
      const infos = keys.map((k) => {
        const ent = (st.db || {})[k] || (d.db || {})[k] || {};
        const dc = (Array.isArray(d.cards) ? d.cards.find((x) => x && x.key === k) : null) || null;
        const img = (d.id && ((artOverrideDeck(d.id, k) || {}).img)) || (ent && ent.img) || (dc && dc.img) || artResolue(k, '', d.id || '');
        const raw = (ent && (ent.ci || ent.colors || ent.colorIdentity)) || '';
        const ci = typeof raw === 'string' ? raw : (Array.isArray(raw) ? raw.join('') : '');
        return { k, i: img, c: ci };
      });
      const bf = [];
      for (const cid of ((p.zones && p.zones.battlefield) || [])) {
        const k = st.cards && st.cards[cid] && st.cards[cid].key;
        const ent = (k && (st.db || {})[k]) || (d.db || {})[k] || {};
        const im = ent.img || ent.imgSmall || (k ? artResolue(k, '') : '');
        if (im) bf.push(im);
      }
      const pv = (p.life !== undefined && p.life !== null && p.life !== '') ? Number(p.life) : (Number(st.startLife) || 40);
      return { n: p.name, c: infos.map((x) => x.c).join('|'), i: (infos[0] && infos[0].i) || '',
        k: keys[0] || '', ks: keys, is: infos.map((x) => x.i), d: (d.id || ''), col: p.color || '', pv: Number.isFinite(pv) ? pv : 40, bf };
    }).filter((x) => x.n));
    // 1) Mes parties sauvegardées (je suis l'hôte) : je peux les rouvrir ou les supprimer
    // Une partie enregistrée qui tourne en ce moment apparaît dans les salles en ligne, pas deux fois
    // Une salle de SALON qui n'est plus annoncée n'existe plus : elle ne doit pas traîner dans la
    // liste (elle n'apparaissait que sur l'appareil qui l'avait ouverte, d'où des listes différentes
    // d'un appareil à l'autre). Seules les parties commencées restent, pour pouvoir les reprendre.
    const mineRows = saves.filter((g) => {
      if (liveCodes.has(String(g.code || '').toUpperCase())) return false;
      if (effacee(g)) return false;   // supprimée par l'hôte (ou sur un autre appareil)
      const st = g.state || null;
      return (st ? st.phase : g.phase) === 'game';
    }).map((g) => {
      const st = g.state || null;
      const paused = st ? st.phase === 'game' : g.phase === 'game';
      const host = st ? ((st.players[st.hostPid] || {}).name || '') : (g.host || '');
      const names = st
        ? st.order.map((q) => st.players[q] && st.players[q].name).filter(Boolean)
        : (Array.isArray(g.players) ? g.players : []);
      // Suis-je joueur de cette partie ? (l'hôte qui reprend sa partie joue, il n'est pas spectateur)
      const meKey = pubKey(LS.get('mt.name', ''));
      const estAdmin = estAdminNom(LS.get('mt.name', ''));
      const estHote = g.hote === true || (!!host && !!meKey && pubKey(host) === meKey);
      const cannotPlay = paused && !!meKey && !names.some((n) => {
        const t = String(n); return pubKey(t) === meKey || pubKey(t.replace(/\s*\([^)]*\)\s*$/, '')) === meKey;
      });
      const cols = {}; if (st) st.order.forEach((q) => { const p = st.players[q]; if (p && p.name) cols[p.name] = p.color || ''; });
      // Une partie commencée affiche les pastilles de commandant, comme les salles en ligne :
      // on les relit dans l'état sauvegardé (clé du commandant → illustration connue du site).
      // Sans etat local (l'appareil n'a jamais ouvert cette partie), le serveur fournit les
      // commandants : la liste doit être la même sur l'iPhone et sur l'ordinateur.
      const plSave = !st ? (Array.isArray(g.pl) ? g.pl : []) : plTxtJeu(st);
      const who = plSave.length ? plTxtGame({ pl: plSave, host, players: names, code: g.code }) : plTxt(names, cols);
      const codeCle = String(g.code || '').toUpperCase();
      const playersTip = roomTipPlayers(paused ? plSave : [], names, cols);
      tips.set(codeCle, { code: g.code, phase: paused ? 'game' : 'lobby', turn: (st && st.turn ? st.turn.n : (g.turn || 1)), players: playersTip,
        needState: paused && (!st || playersTip.some((p) => p.bf === null)) });
      return `<li class="mine"><span class="grow"><b class="room-name" data-rtip="${esc(codeCle)}">${esc(g.code)}</b>
        <span class="muted">${who}</span></span>
        <button class="small primary" data-rresume="${esc(g.code)}"${cannotPlay ? ' data-rspec="1"' : ''}${(paused && !cannotPlay) ? ' data-rrep="1"' : ''} title="${cannotPlay ? 'Regarder la partie sans jouer' : (paused ? 'Reprendre cette partie' : 'Rejoindre cette partie')}">${cannotPlay ? '<span class="spec-lbl">Spectateur</span><span class="spec-eye" aria-hidden="true">👁</span>' : (paused ? lblReprendre : 'Rejoindre')}</button>
        ${(estHote || estAdmin) ? `<button class="small ghost" data-rdel="${esc(g.code)}" title="Supprimer cette partie sauvegardée">🗑</button>` : ''}</li>`;
    });
    // 2) Salles ouvertes par d'autres
    const mineCodes = new Set(saves.map((g) => g.code));
    // Toutes les salles annoncées sont visibles par tout le monde : plus de masquage local.
    // L'annonce d'une salle peut être plus ancienne que la partie (hôte sur un onglet non rechargé) :
    // si la sauvegarde serveur connaît plus de commandants pour un joueur (deck partenaire), on la préfère.
    const plSalle = (r) => {
      const pl0 = Array.isArray(r.pl) ? r.pl : [];
      const sg = savesParCode.get(String(r.code || '').toUpperCase());
      const plS = sg && Array.isArray(sg.pl) ? sg.pl : null;
      if (!plS || !plS.length) return r;
      const nb = (p) => (Array.isArray(p && p.ks) && p.ks.length ? p.ks.length : (p && p.k ? 1 : 0));
      const pl = (pl0.length ? pl0.map((p) => {
        const q = plS.find((x) => pubKey(String((x && x.n) || '')) === pubKey(String((p && p.n) || '')));
        return q && nb(q) > nb(p) ? q : p;
      }) : plS);
      return Object.assign({}, r, { pl });
    };
    const otherRows = rooms.filter((r) => !(curCode && String(r.code || '').toUpperCase() === curCode)).map((r) => {
      const inGame = r.phase === 'game';
      // Salle créée avec mon pseudo (la mention « (admin) » ne compte pas) : je dois pouvoir la reprendre,
      // et la rejoindre en violet comme mes parties sauvegardées. Un admin peut supprimer n'importe laquelle.
      const meKey = pubKey(LS.get('mt.name', ''));
      const hostedByMe = !!meKey && !!r.host && pubKey(String(r.host)) === meKey;
      // Suis-je déjà joueur de cette partie ? (« Reprendre » plutôt que « Rejoindre »)
      const inPlayers = (r.players || []).some((n) => meKey && pubKey(String(n)) === meKey);
      const isAdmin = estAdminNom(LS.get('mt.name', ''));
      const back = (last && last.code === r.code) || hostedByMe;
      const plRoom = inGame ? (Array.isArray(plSalle(r).pl) ? plSalle(r).pl : []) : (Array.isArray(r.pl) ? r.pl : []);
      const playersTip = roomTipPlayers(plRoom, r.players || [], colsOf(r));
      const roomCle = String(r.code || '').toUpperCase();
      tips.set(roomCle, { code: r.code, phase: r.phase || 'lobby', turn: r.turn, players: playersTip,
        needState: inGame || playersTip.some((p) => p.pv === null) });
      return `<li><span class="grow"><b class="room-name" data-rtip="${esc(roomCle)}">${esc(r.code)}</b>
        <span class="muted">${plTxtGame({ pl: plRoom, players: r.players || [], code: r.code })}</span></span>
        ${inGame
          // Une partie en cours ne s'ouvre qu'à ses joueurs (ou à son hôte) : on ne rejoint pas la table
          // de quelqu'un d'autre par erreur, on la regarde (👁).
          ? ((inPlayers || hostedByMe ? `<button class="small${back ? ' primary' : ''}" data-rjoin="${esc(r.code)}"${hostedByMe ? ' data-rmine="1"' : ''}${inPlayers ? ' data-rrep="1" title="Reprendre" aria-label="Reprendre"' : ''}>${inPlayers ? lblReprendre : 'Rejoindre'}</button>` : '')
            + (hostedByMe ? '' : `<button class="small ghost" data-rspec="${esc(r.code)}" title="Regarder la partie sans jouer">👁</button>`))
          : `<button class="small primary" data-rjoin="${esc(r.code)}">Rejoindre</button>`}${(isAdmin || hostedByMe) ? `<button class="small ghost" data-rdelroom="${esc(r.code)}" title="Supprimer cette salle de la liste">🗑</button>` : ''}</li>`;
    });
    // La salle où je suis n'occupe pas une ligne de « Salles ouvertes » : son code est déjà dans
    // l'en-tête du salon ; les 4 lignes servent aux 4 salles ouvertes que je peux rejoindre.
    // Partie en cours ramenée au salon (« Quitter » en partie) : elle reste dans Salles ouvertes,
    // avec un bouton « Reprendre » (au lieu d'un bouton séparé dans le bloc Jouer).
    const pausedHereOk = !!(V && V.phase === 'game' && V.auSalon && /^[A-Z0-9]{4,}$/.test(curCode));
    if (pausedHereOk) {
      tips.set(curCode, { code: curCode, phase: 'game', turn: (V.turn && V.turn.n) || 1,
        players: roomTipPlayers(plTxtJeu(V)), needState: false });
    }
    const pausedHere = pausedHereOk
      ? `<li class="here"><span class="grow"><b class="room-name" data-rtip="${esc(curCode)}">${esc(curCode)}</b>
        <span class="muted">${plTxtGame({ pl: plTxtJeu(V), code: curCode })}</span></span>
        <button class="small primary" data-rreprendre="1" title="Reprendre la partie là où elle en était">${lblReprendre}</button></li>` : '';
    const rl = $('#roomsList');
    // La liste est bloquée à 4 salles ouvertes visibles (salles annoncées et mes parties sauvegardées,
    // hors salle où je suis déjà). Ma partie en pause dans la salle courante reste au-dessus sans
    // manger une des 4 places, sinon il n'en restait toujours que 3.
    const openRows = otherRows.concat(mineRows).filter(Boolean).slice(0, 4);
    const shownRows = [pausedHere].concat(openRows).filter(Boolean);
    const html = shownRows.join('') || '<li class="muted">Aucune salle ouverte.</li>';
    roomTips = tips;
    // On ne redessine que si le contenu change : une annonce reçue entre les deux appuis d'une poubelle
    // reconstruisait la liste et effaçait le ✓ armé, la suppression ne partait jamais.
    if (rl && rl.dataset.html !== html) {
      hideRoomTip(); rl.innerHTML = html; rl.dataset.html = html; appliquerArmes(rl);
      // iPhone : le texte d'une ligne défile horizontalement au doigt ; tant qu'on n'a pas
      // défilé il montre « … », une fois défilé on retire l'ellipse pour lire la fin.
      rl.querySelectorAll('.grow').forEach((g) => {
        g.addEventListener('scroll', () => g.classList.toggle('scrolled', g.scrollLeft > 1), { passive: true });
      });
    }
  }
  // Codes dont la poubelle est armée (✓) : conservés hors du HTML pour survivre à un redessin
  const armes = new Map();
  function armer(b, code) {
    armes.set(code, Date.now());
    b.dataset.arm = String(Date.now()); b.textContent = '✓'; b.classList.add('armed');
    b.title = `Appuie encore pour supprimer ${code}`;
    setTimeout(() => {
      if (armes.get(code) === undefined) return;
      if (Date.now() - (armes.get(code) || 0) < 4500) return;
      armes.delete(code);
      if (b.isConnected) { b.textContent = '🗑'; b.classList.remove('armed'); delete b.dataset.arm; b.title = 'Supprimer cette salle de la liste'; }
    }, 5000);
  }
  function appliquerArmes(rl) {
    const now = Date.now();
    for (const [code, t] of [...armes]) {
      if (now - t > 5000) { armes.delete(code); continue; }
      const b = rl.querySelector(`[data-rdelroom="${code}"],[data-rdel="${code}"]`);
      if (!b) continue;
      b.dataset.arm = String(t); b.textContent = '✓'; b.classList.add('armed');
      b.title = `Appuie encore pour supprimer ${code}`;
    }
  }
  let roomsBusy = false;
  // « Actualiser » : la liste se redessine tout de suite avec ce qu'on a, puis le réseau complète
  // (6 s au maximum). Si le réseau ne répond pas, les salles annoncées disparaissent au lieu de rester.
  async function refreshRooms(manuel) {
    if (!$('#roomsList') || $('#room').hidden) return;
    const btn = $('#roomsRefresh');
    renderRooms(lastRooms);
    if (roomsBusy) return;
    roomsBusy = true; if (btn && manuel) btn.classList.add('busy');
    // Parties gardées par le serveur : c'est ce qui fait apparaître ici une partie ouverte sur un autre appareil.
    // Les deux sources partent ensemble et chacune rafraîchit la liste dès qu'elle arrive : attendre
    // le serveur (jusqu'à 4 s) avant d'interroger ntfy (jusqu'à 6 s) faisait apparaître les salles
    // ouvertes par vagues, plusieurs secondes après l'écran.
    const pSrv = (MT.Srv && MT.Srv.charger)
      ? Promise.race([MT.Srv.charger().catch(() => {}), new Promise((r) => setTimeout(r, 4000))]).then(() => { if (!$('#room').hidden) renderRooms(lastRooms); })
      : Promise.resolve();
    const pRooms = Promise.race([MT.Net.listRooms().catch(() => null), new Promise((res) => setTimeout(() => res(null), 6000))]).then((rooms) => {
      if (Array.isArray(rooms)) { lastRooms = rooms; if (!$('#room').hidden) renderRooms(lastRooms); }
    });
    await Promise.all([pSrv, pRooms]);
    roomsBusy = false; if (btn) btn.classList.remove('busy');
    renderRooms(lastRooms);
  }
  const roomsListEl = $('#roomsList');
  if (roomsListEl) roomsListEl.onclick = async (e) => {
    const rp = e.target.closest('[data-rreprendre]');
    const j = e.target.closest('[data-rjoin]'), sp = e.target.closest('[data-rspec]');
    const rs = e.target.closest('[data-rresume]'), del = e.target.closest('[data-rdel]');
    const dr = e.target.closest('[data-rdelroom]');
    if (rp) {
      e.preventDefault();
      try { act({ type: 'reprendre' }); } catch (err) { /* sans salle */ }
      return;
    }
    if (dr) {
      // Supprimer une salle de la liste : même convention que la poubelle des parties sauvegardées (deux appuis)
      const code = dr.dataset.rdelroom;
      if (dr.dataset.arm && Date.now() - Number(dr.dataset.arm) < 5000) {
        armes.delete(code);
        // Effacement réel : la sauvegarde part du serveur, sinon n'importe quel appareil pouvait
        // relancer la partie en la reprenant (forgetSave annonce aussi la fermeture à tout le monde).
        const ok = await MT.Net.forgetSave(code);
        if (!ok) { toast('Seul l’hôte (ou un admin) peut supprimer cette salle.'); refreshRooms(); return; }
        const r0 = (lastRooms || []).find((x) => String(x.code || '').toUpperCase() === String(code).toUpperCase());
        const gone = LS.get('mt.gone', {});
        gone[code] = { at: Date.now(), sig: r0 ? roomSig(r0) : '' }; LS.set('mt.gone', gone);
        toast(`${code} supprimée pour tout le monde.`);
        refreshRooms();
      } else {
        armer(dr, code);
        toast(`Supprimer ${code} ? Appuie encore sur ✓ (5 s).`);
      }
      return;
    }
    if (rs) {
      const code = rs.dataset.rresume;
      // Bouton « Spectateur » : on regarde la partie, on ne la joue pas. Il ne prenait pas la salle
      // en main (ce qui donnait un siège de joueur à qui voulait seulement regarder).
      if (rs.dataset.rspec === '1') {
        const vivante = (lastRooms || []).find((x) => String(x.code || '').toUpperCase() === String(code).toUpperCase());
        if (vivante) { clearInterval(roomsTimer); joinRoom(vivante.code, true); return; }
        toast('Personne ne joue cette partie en ce moment : impossible de la regarder.');
        return;
      }
      if (rs.dataset.rrep === '1') reprendreVoulu = true;
      reprendreSauvegarde(code);
      return;
    }
    if (del) {
      // Deux appuis dans le bouton : la poubelle devient ✓ (pas de boîte de dialogue native)
      const code = del.dataset.rdel;
      if (del.dataset.arm && Date.now() - Number(del.dataset.arm) < 5000) {
        armes.delete(code);
        const ok = await MT.Net.forgetSave(code);
        if (!ok) { toast('Seul l’hôte de cette partie peut la supprimer.'); refreshRooms(); return; }
        const gone = LS.get('mt.gone', {}); gone[code] = { at: Date.now(), sig: '' }; LS.set('mt.gone', gone); refreshRooms();
      } else {
        armer(del, code);
        del.title = `Appuie encore pour supprimer définitivement ${code}`;
        toast(`Supprimer ${code} ? Appuie encore sur ✓ (5 s).`);
      }
      return;
    }
    const ownCode = (c) => !!(net && net.isHost && net.code && String(net.code).toUpperCase() === String(c || '').toUpperCase());
    if (j) {
      if (j.dataset.rrep === '1') reprendreVoulu = true;
      if (ownCode(j.dataset.rjoin)) { toast('C’est ta propre salle : tu en es déjà l’hôte.'); return; } // rejoindre sa salle plantait
      // Salle que j'ai créée : on ne peut pas s'y connecter comme invité (c'est mon propre identifiant réseau).
      // « Reprendre » recharge la sauvegarde locale et rouvre la salle sous le même code.
      if (j.dataset.rmine) {
        reprendreSauvegarde(j.dataset.rjoin, 'Cette salle est la tienne : aucune sauvegarde de cette partie sur cet appareil. Rouvre-la avec « Créer une salle ».');
        return;
      }
      $('#codeInput').value = j.dataset.rjoin; joinRoom(j.dataset.rjoin, false); return;
    }
    if (sp) {
      if (ownCode(sp.dataset.rspec)) { toast('C’est ta propre salle : tu en es déjà l’hôte.'); return; }
      joinRoom(sp.dataset.rspec, true);
    }
  };
  { const rr = $('#roomsRefresh'); if (rr) rr.onclick = () => refreshRooms(true); }
  // Bloc « Statistiques des joueurs » du salon
  // Les statistiques communes vivent sur le serveur. On efface une seule fois les anciennes
  // statistiques locales de base (jeu d'essai fictif, parties solo d'avant) qui différaient
  // d'un ordinateur à l'autre.
  if (!LS.get('mt.statsBaseCleared', false)) {
    LS.set('mt.hist', []); LS.set('mt.pstats', {}); LS.set('mt.stats', {}); LS.set('mt.statLast', '');
    LS.set('mt.statsBaseCleared', true);
  }
  if ($('#statsBox')) {
    $('#statsBox').addEventListener('click', (e) => {
      const b = e.target.closest('[data-sttab]');
      if (b) { statsWin = b.dataset.sttab; LS.set('mt.statsWin', statsWin); statsTab(); return; }
    });
    // après la fin de l'initialisation : les constantes des stats sont déclarées plus bas
    setTimeout(() => { try { statsTab(); } catch (e) { /* avant init */ } }, 0);
  }
  // Statistiques partagees du serveur (VPS) : le bloc se recharge quand elles arrivent ; sans /api, rien ne change
  if (MT.StatsSrv) MT.StatsSrv.load().then(() => { try { statsTab(); } catch (e) { /* avant init */ } }).catch(() => {});
  if (MT.StatsSrv && MT.StatsSrv.sur) MT.StatsSrv.sur(() => { try { statsTab(); } catch (e) { /* avant init */ } });
  refreshRooms();
  // Les annonces arrivent en direct (SSE) : la liste se met à jour seule. Le sondage reste en secours,
  // toutes les 90 s, pour les réseaux qui coupent les connexions longues.
  // Le flux ne transporte que les annonces récentes : on complète la liste déjà affichée au lieu de la
  // remplacer. Sinon une partie silencieuse (téléphone en veille) disparaissait, puis revenait au sondage.
  try {
    MT.Net.subscribeRooms((rooms) => {
      const map = new Map();
      for (const r of (lastRooms || [])) map.set(String(r.code || '').toUpperCase(), r);
      for (const r of (rooms || [])) {
        const c = String(r.code || '').toUpperCase();
        if (r.closed) map.delete(c); else map.set(c, r);
      }
      lastRooms = [...map.values()].sort((x, y) => (y.time || 0) - (x.time || 0));
      if ($('#roomsList') && !$('#room').hidden) renderRooms(lastRooms);
      try { loadArtsCloud(); } catch (e) { /* pas de serveur */ }
    });
  } catch (e) { /* pas de flux */ }
  // La liste des salles se relit souvent (30 s) : une partie ouverte sur un autre appareil doit
  // apparaître vite. Et surtout, on la relit TOUT DE SUITE au retour sur l'onglet ou sur la page :
  // un navigateur ralentit les minuteurs d'un onglet en arrière-plan, d'où des salles qui
  // n'apparaissaient qu'au bout de plusieurs minutes.
  roomsTimer = setInterval(refreshRooms, 30000);
  const rafraichirSiSalon = () => { try { if (!$('#room').hidden) refreshRooms(); } catch (e) { /* ignore */ } };
  // Flux en direct : le serveur pousse « une sauvegarde a changé » à chaque fois — la liste se
  // met à jour à l'instant, le minuteur de 30 s ne sert plus que de filet de sécurité.
  try { if (MT.Srv && MT.Srv.flux) MT.Srv.flux(() => rafraichirSiSalon()); } catch (e) { /* minuteur seulement */ }
  try {
    addEventListener('focus', rafraichirSiSalon);
    addEventListener('pageshow', rafraichirSiSalon);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') rafraichirSiSalon(); });
  } catch (e) { /* navigateur ancien */ }
  // L'identité serveur vient d'être enregistrée : la liste des parties du joueur est enfin lisible
  if (MT.Srv && MT.Srv.quandProfil) MT.Srv.quandProfil(() => {
    if (typeof refreshRooms === 'function' && !$('#room').hidden) refreshRooms();
    // L'identité serveur vient d'être créée : les illustrations personnelles liées au pseudo arrivent tout de suite
    try { loadArtsCloud(true); } catch (e) { /* écran pas prêt */ }
  });
  $('#codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#joinBtn').click(); });

  // Jetons créés par le moteur : l'hôte va chercher leur illustration sur Scryfall.
  const tokArtTried = new Set();
  function fetchTokenArts() {
    for (const k in DB) {
      const d = DB[k];
      if (!/^tok:/.test(k) || !d || d.img || tokArtTried.has(k)) continue;
      tokArtTried.add(k);
      MT.Deck.findTokenArt(d).then((img) => { if (img) act({ type: 'tokenArt', key: k, img }); }).catch(() => {});
    }
  }
  // Statistiques des decks (dans ce navigateur) : victoires / défaites / égalités des parties jouées ici
  function statsHTML(id) {
    const st = LS.get('mt.stats', {})[id]; if (!st || !(st.w + st.l + st.d)) return '';
    return ` <span class="dstats"><span class="sw">${st.w} Victoire${st.w > 1 ? 's' : ''}</span> ${DOT} <span class="sl">${st.l} Défaite${st.l > 1 ? 's' : ''}</span>${st.d ? ` ${DOT} <span class="sd">${st.d} Nulle${st.d > 1 ? 's' : ''}</span>` : ''}</span>`;
  }
  let statKey = null;
  function recordStats() {
    if (!V || V.phase !== 'game' || !V.turn) return;
    if (V.turn.step === 'mulligan') { statKey = null; return; }
    // Une partie ne compte que si un joueur a GAGNÉ (PV à 0, poison, pioche vide, abandon, effet de
    // carte qui fait perdre). Sans vainqueur — table quittée, tout le monde éliminé en même temps — il
    // n'y a pas de partie à enregistrer.
    if (!V.winner) return;
    // Les parties solos (sièges J2/J3 joués sur le même appareil) ne comptent jamais dans les stats.
    const solo = (V.order || []).some((q) => V.players[q] && V.players[q].local) || !!(net && net.localPids && net.localPids().length > 1);
    if (solo) return;
    const key = (net && net.code) + ':' + (V.log[0] ? V.log[0].t || V.log[0].i : '') + ':' + V.turn.n;
    if (statKey === key || LS.get('mt.statLast', '') === key) return;
    statKey = key; LS.set('mt.statLast', key);
    const all = LS.get('mt.stats', {});
    for (const q of V.order) {
      const p = V.players[q]; if (!p.deck || !p.deck.id) continue;
      const st = all[p.deck.id] = all[p.deck.id] || { w: 0, l: 0, d: 0 };
      if (!V.winner) st.d++; else if (V.winner === q) st.w++; else st.l++;
    }
    LS.set('mt.stats', all);
    // Statistiques par joueur (cet appareil) : parties, victoires, défaites, et le détail contre chaque adversaire
    const ps = LS.get('mt.pstats', {});
    for (const q of V.order) {
      const p = V.players[q]; if (!p.deck) continue;
      const rec = ps[p.name] = ps[p.name] || { g: 0, w: 0, l: 0, d: 0, vs: {} };
      rec.g++;
      if (!V.winner) rec.d++; else if (V.winner === q) rec.w++; else rec.l++;
      for (const r of V.order) {
        if (r === q) continue; const rp = V.players[r]; if (!rp.deck) continue;
        const h = rec.vs[rp.name] = rec.vs[rp.name] || { w: 0, l: 0, d: 0 };
        if (!V.winner) h.d++; else if (V.winner === q) h.w++; else h.l++;
      }
    }
    LS.set('mt.pstats', ps);
    // Historique des parties : une entrée par partie terminée, pour les statistiques par période
    try {
      const hist = LS.get('mt.hist', []);
      const decksUsed = {}; for (const q of V.order) { const pl = V.players[q]; if (pl && pl.name && pl.deck) decksUsed[pl.name] = pl.deck.name; }
      const couleurs = {}; for (const q of V.order) { const pl = V.players[q]; if (pl && pl.name && pl.color) couleurs[pl.name] = pl.color; }
      const entree = { t: Date.now(), p: V.order.filter((q) => V.players[q].deck).map((q) => V.players[q].name), w: V.winner ? ((V.players[V.winner] || {}).name || null) : null, d: decksUsed, c: couleurs };
      hist.push(entree);
      LS.set('mt.hist', hist.slice(-4000));
      // Meme entree sur le serveur (cle = celle qui empeche deja de compter deux fois la meme partie)
      try {
        if (MT.StatsSrv) MT.StatsSrv.push(Object.assign({ key, code: net && net.code }, entree))
          .then((r) => (r && r.ok ? MT.StatsSrv.load() : null))
          .then(() => { try { statsTab(); } catch (e3) { /* avant init */ } })
          .catch(() => {});
      } catch (e2) { /* jamais bloquant */ }
    } catch (e) { /* jamais bloquant */ }
  }

  // ---- Statistiques par période (bloc du salon) ----
  let statsWin = LS.get('mt.statsWin', 'y') || 'y';
  // Période par défaut : 2 ans. Les appareils qui gardaient l'ancien défaut (« semaine ») sont
  // basculés une seule fois ; ensuite le choix fait par l'utilisateur reste respecté.
  if (!LS.get('mt.statsDefaut2ans', '')) {
    statsWin = 'y';
    LS.set('mt.statsWin', 'y');
    LS.set('mt.statsDefaut2ans', '1');
  }
  const STATS_WIN = { w: 7 * 864e5, m: 31 * 864e5, y: 730 * 864e5 };
  // Infobulle des statistiques : détail par deck et par adversaire
  const statsTipEl = document.createElement('div'); statsTipEl.id = 'statsTip'; statsTipEl.hidden = true; document.body.appendChild(statsTipEl);
  function statsTipHtml(name) {
    const d = statsDetail[name]; if (!d) return '';
    const lab = statsLabel[name] || name;
    const table = (title, map, empty) => {
      const list = Object.keys(map).map((k) => [k, map[k]]).filter(([, v]) => v.w || v.l || v.d)
        .sort((a, b2) => (b2[1].w + b2[1].l) - (a[1].w + a[1].l) || a[0].localeCompare(b2[0]));
      const body = list.length ? list.map(([k, v]) => `<tr><td${k === 'deck non enregistré' ? ' class="muted"' : ''}>${esc(k)}</td><td class="n v">${v.w}</td><td class="n d">${v.l}</td>${v.d ? `<td class="n">${v.d}</td>` : '<td></td>'}</tr>`).join('')
        : `<tr><td colspan="4" class="muted">${esc(empty)}</td></tr>`;
      return `<div><h6>${esc(title)}</h6><table><colgroup><col><col class="w"><col class="w"><col class="w"></colgroup>
        <thead><tr><th>${title === 'Par adversaire' ? 'Adversaire' : 'Deck'}</th><th class="n">V</th><th class="n">D</th><th class="n">N</th></tr></thead><tbody>${body}</tbody></table></div>`;
    };
    const col = nameColor(lab);
    return `<h5><span class="sname"${col ? ` style="color:${esc(col)}"` : ''}>${esc(lab)}</span> ${DOT} ${d.w} Victoire${d.w > 1 ? 's' : ''} ${DOT} ${d.l} Défaite${d.l > 1 ? 's' : ''}${d.d ? ` ${DOT} ${d.d} Nulle${d.d > 1 ? 's' : ''}` : ''}</h5>
      <div class="cols">${table('Par deck', d.decks, 'Aucun deck enregistré.')}${table('Par adversaire', d.opps, 'Aucun adversaire.')}</div>`;
  }
  // Ajuste la bulle au contenu : largeur naturelle des deux tables, plafonnée à 620 px ; si les noms
  // sont trop longs, les colonnes se partagent la place et les noms sont coupés par ellipse.
  function fitStatsTip() {
    const cols = statsTipEl.querySelector('.cols'); if (!cols) return;
    const tables = [...cols.querySelectorAll('table')]; if (tables.length !== 2) return;
    const prevCols = cols.style.gridTemplateColumns, prevW = statsTipEl.style.width, prevMax = statsTipEl.style.maxWidth;
    statsTipEl.style.width = 'max-content'; statsTipEl.style.maxWidth = 'none';
    cols.style.gridTemplateColumns = 'max-content max-content';
    tables.forEach((t) => { t.style.width = 'auto'; });
    const nat = tables.map((t) => Math.ceil(t.getBoundingClientRect().width));
    tables.forEach((t) => { t.style.width = ''; });
    cols.style.gridTemplateColumns = prevCols;
    statsTipEl.style.width = prevW; statsTipEl.style.maxWidth = prevMax;
    const gap = parseFloat(getComputedStyle(cols).columnGap) || 0;
    const cs = getComputedStyle(statsTipEl);
    const chrome = ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'].reduce((s, k) => s + (parseFloat(cs[k]) || 0), 0);
    const budget = Math.max(200, 620 - chrome - gap);
    let w1, w2;
    if (nat[0] + nat[1] <= budget) { w1 = nat[0]; w2 = nat[1]; }
    else {
      w1 = Math.min(Math.max(140, Math.round(budget * nat[0] / (nat[0] + nat[1]))), budget - 120);
      w2 = budget - w1;
    }
    cols.style.gridTemplateColumns = `${w1}px ${w2}px`;
  }
  function placeStatsTip(x, y) {
    const r = statsTipEl.getBoundingClientRect();
    let left = x + 16, top = y - 12;
    if (left + r.width > innerWidth - 8) left = x - r.width - 16;
    top = Math.max(8, Math.min(innerHeight - r.height - 8, top));
    statsTipEl.style.left = Math.max(8, left) + 'px'; statsTipEl.style.top = top + 'px';
  }
  document.addEventListener('mouseover', (e) => {
    const li = e.target.closest('#statsList li[data-p]');
    if (!li) return;
    const html = statsTipHtml(li.dataset.p); if (!html) return;
    statsTipEl.innerHTML = html; statsTipEl.hidden = false; fitStatsTip(); placeStatsTip(e.clientX, e.clientY);
  });
  document.addEventListener('mousemove', (e) => {
    if (statsTipEl.hidden) return;
    // La liste a pu être réaffichée pendant le survol (sa ligne est alors remplacée dans la page,
    // sans événement de sortie) : l'infobulle restait accrochée au curseur. On la referme dès que
    // le curseur n'est plus sur une ligne de statistiques.
    if (!(e.target && e.target.closest && e.target.closest('#statsList li[data-p]'))) { statsTipEl.hidden = true; return; }
    placeStatsTip(e.clientX, e.clientY);
  });
  // iPhone : pas de survol au doigt. Un appui maintenu (400 ms) sur une ligne ouvre la même infobulle.
  let tipTouche = 0;
  document.addEventListener('touchstart', (e) => {
    const li = e.target.closest('#statsList li[data-p]');
    // Comme l'aperçu des cartes : l'infobulle reste affichée jusqu'au toucher suivant.
    if (!statsTipEl.hidden && !e.target.closest('#statsTip')) statsTipEl.hidden = true;
    if (!li) return;
    const t = e.touches && e.touches[0]; if (!t) return;
    const x = t.clientX, y = t.clientY;
    clearTimeout(tipTouche);
    tipTouche = setTimeout(() => {
      const html = statsTipHtml(li.dataset.p); if (!html) return;
      statsTipEl.innerHTML = html; statsTipEl.hidden = false; fitStatsTip(); placeStatsTip(x, y);
    }, 400);
  }, { passive: true });
  document.addEventListener('touchmove', () => clearTimeout(tipTouche), { passive: true });
  document.addEventListener('touchend', () => { clearTimeout(tipTouche); }, { passive: true });
  document.addEventListener('mouseout', (e) => {
    const li = e.target.closest('#statsList li[data-p]');
    if (li && !(e.relatedTarget && li.contains(e.relatedTarget))) statsTipEl.hidden = true;
  });
  let statsDetail = {};
  let statsLabel = {};
  // Pseudos saisis librement : « julien » et « Julien » sont le même joueur.
  // On regroupe sur une clé insensible à la casse et aux espaces, et on affiche la variante la plus fréquente.
  const nomCle = (n) => String(n == null ? '' : n).trim().replace(/\s+/g, ' ').toLowerCase();
  // Sièges du mode solo reconnaissables à leur nom automatique : « Joueur 2 », « J3 », « Micka (2) »…
  const nomSeatSolo = (n) => { const s = String(n == null ? '' : n).trim(); return /^(?:joueur|j)\s*\d+$/i.test(s) || /\s*\(\d+\)$/.test(s); };
  const partieSoloHist = (h) => !!(h && Array.isArray(h.p) && h.p.some(nomSeatSolo));
  function statsRows(winKey) {
    const since = Date.now() - (STATS_WIN[winKey] || STATS_WIN.y);
    // Statistiques communes : dès que le serveur répond, il est la seule source (mêmes chiffres
    // sur tous les ordinateurs). Sans serveur (GitHub Pages, hors ligne), on retombe sur l'historique local.
    const srvOk = !!(MT.StatsSrv && MT.StatsSrv.etat() === 'ok');
    const brutes = (LS.get('mt.hist', []) || []).filter((h) => h && !h.demo && !h.solo && !partieSoloHist(h));
    const hist = (srvOk ? MT.StatsSrv.hist() : brutes)
      .filter((h) => h && !h.demo && !h.solo && !partieSoloHist(h) && (h.t || 0) >= since);
    const variantes = new Map();
    const voir = (n) => { const k = nomCle(n); let m = variantes.get(k); if (!m) variantes.set(k, (m = new Map())); m.set(String(n), (m.get(String(n)) || 0) + 1); return k; };
    // Orthographe la plus lisible : majuscule d'abord, puis la plus fréquente, puis l'ordre alphabétique
    // et, si personne n'a jamais écrit de majuscule, on la force à l'affichage (« testeur » → « Testeur »)
    const cap = (v) => String(v).replace(/^([a-zà-öø-ÿ])/, (c) => c.toUpperCase());
    const libelle = (k) => { const m = variantes.get(k); if (!m) return cap(k);
      return cap([...m.entries()].sort((a, b) => ((/^[A-ZÀ-Ý]/.test(b[0]) ? 1 : 0) - (/^[A-ZÀ-Ý]/.test(a[0]) ? 1 : 0)) || (b[1] - a[1]) || a[0].localeCompare(b[0]))[0][0]); };
    const tab = {};
    for (const h of hist) {
      const w = h.w == null ? null : nomCle(h.w);
      for (const n of (h.p || [])) {
        const k = voir(n);
        const r = tab[k] = tab[k] || { g: 0, w: 0, l: 0, d: 0 };
        r.g++; if (!w) r.d++; else if (w === k) r.w++; else r.l++;
      }
    }
    // Détail pour l'infobulle : résultats par deck et par adversaire
    const det = {};
    for (const h of hist) {
      const w = h.w == null ? null : nomCle(h.w);
      const noms = (h.p || []).map((x) => ({ brut: x, k: voir(x) }));
      for (const { brut: me, k } of noms) {
        const o = det[k] || (det[k] = { decks: {}, opps: {}, g: 0, w: 0, l: 0, d: 0 });
        o.g++; if (!w) o.d++; else if (w === k) o.w++; else o.l++;
        const dk = (h.d && h.d[me]) || 'deck non enregistré';
        const a = o.decks[dk] || (o.decks[dk] = { w: 0, l: 0, d: 0 });
        if (!w) a.d++; else if (w === k) a.w++; else a.l++;
        for (const { k: ko } of noms) {
          if (ko === k) continue;
          const b2 = o.opps[ko] || (o.opps[ko] = { w: 0, l: 0, d: 0 });
          if (!w) b2.d++; else if (w === k) b2.w++; else b2.l++;
        }
      }
    }
    // Les adversaires sont stockés sous leur clé : on garde de quoi afficher la jolie variante
    statsLabel = {};
    // variantes est une Map : Object.keys() ne renvoie rien, on parcourt donc ses clés
    // (c'est ce qui laissait le pseudo en minuscules dans l'infobulle).
    for (const k of variantes.keys()) statsLabel[k] = libelle(k);
    for (const k of Object.keys(det)) {
      const opps = {};
      for (const [ko, v] of Object.entries(det[k].opps)) opps[libelle(ko)] = v;
      det[k].opps = opps;
    }
    statsDetail = det;
    const rows = Object.keys(tab).map((k) => { const r = tab[k]; const dec = Math.max(0, r.g - r.d); return { n: libelle(k), k, r, pct: dec ? Math.round(100 * r.w / dec) : 0 }; })
      .sort((x, y) => (y.pct - x.pct) || (y.r.g - x.r.g) || x.n.localeCompare(y.n));
    return { rows, n: hist.length };
  }
  function renderStats() {
    const box = $('#statsList'); if (!box) return;
    statsTipEl.hidden = true; // sinon une infobulle ouverte reste accrochée au curseur après réaffichage
    const { rows, n } = statsRows(statsWin);
    box.innerHTML = rows.length
      ? rows.map(({ n: name, k, r, pct }) => `<li data-p="${esc(k)}"><span class="grow"><b${(() => { const c = nameColor(name); return c ? ` style="color:${esc(c)}"` : ''; })()}>${esc(name)}</b> ${DOT} <span class="muted"><span class="sw">${r.w} Victoire${r.w > 1 ? 's' : ''}</span> ${DOT} <span class="sl">${r.l} Défaite${r.l > 1 ? 's' : ''}</span> ${DOT} <span class="sd">${r.d} Nulle${r.d > 1 ? 's' : ''}</span></span></span>
          <span class="pbar" title="${r.w} victoire(s) sur ${r.g - r.d} partie(s) décisive(s)"><i style="width:${pct}%"></i></span>
          <b class="pct">${pct}%</b></li>`).join('')
      : `<li class="muted">Aucune partie sur cette période : joue une partie, elle apparaîtra ici.</li>`;
  }
  // Couleurs des joueurs retenues par le serveur (dernière couleur utilisée de chacun) :
  // on les applique au pseudo partout (statistiques, bibliothèque, salles).
  function applyServerColors() {
    const src = (MT.StatsSrv && MT.StatsSrv.colors) ? MT.StatsSrv.colors() : null;
    if (!src || typeof src !== 'object') return false;
    const myKey = pubKey(LS.get('mt.name', '') || '');
    let changed = false;
    for (const k of Object.keys(src)) {
      const it = src[k] || {};
      const n = String(it.n || it.name || k || '').trim();
      let c = String(it.c || it.color || '').trim();
      if (!n || !/^#[0-9a-f]{6}$/i.test(c)) continue;
      c = PALETTE_REMAP[c.toUpperCase()] || c;
      if (myKey && pubKey(n) === myKey) continue; // ma couleur locale (accent) fait foi
      if (String(colorMemo(n) || '').toLowerCase() === c.toLowerCase()) continue;
      rememberColor(n, c); changed = true;
    }
    if (changed) { try { renderDeckList(); } catch (e) { /* écran pas prêt */ } }
    return changed;
  }
  function statsTab() {
    const box = $('#statsBox'); if (!box) return;
    for (const b of box.querySelectorAll('[data-sttab]')) b.classList.toggle('on', b.dataset.sttab === statsWin);
    try { applyServerColors(); } catch (e) { /* avant init */ }
    renderStats();
  }
  // Les statistiques partagées peuvent avoir changé (partie terminée sur un autre appareil, retour au
  // salon sans recharger la page) : on redemande le serveur en arrivant sur l'accueil / la fenêtre.
  let statsRefreshAt = 0;
  function refreshStats(force) {
    if (!MT.StatsSrv || typeof MT.StatsSrv.load !== 'function') return;
    const now = Date.now();
    if (!force && now - statsRefreshAt < 1500) return;
    statsRefreshAt = now;
    try {
      MT.StatsSrv.load().then(() => { try { statsTab(); } catch (e) { /* avant init */ } }).catch(() => {});
    } catch (e) { /* jamais bloquant */ }
  }
  function pstatsHTML() {
    const ps = (MT.StatsSrv && MT.StatsSrv.pstats()) || LS.get('mt.pstats', {});
    const rows = Object.keys(ps).map((n) => {
      const r = ps[n]; const dec = Math.max(0, r.g - r.d);
      return { n, r, pct: dec ? Math.round(100 * r.w / dec) : 0 };
    }).sort((x, y) => (y.pct - x.pct) || (y.r.g - x.r.g) || x.n.localeCompare(y.n));
    if (!rows.length) return `<div class="mb"><p class="muted" style="margin:0">Aucune partie terminée pour l’instant.<br>Les statistiques des parties multijoueur sont enregistrées sur le serveur et partagées entre tes ordinateurs.</p></div>`;
    return `<div class="mb"><table class="ptab"><thead><tr><th>Joueur</th><th>Parties</th><th>V</th><th>D</th><th>%</th><th>Détail</th></tr></thead><tbody>` +
      rows.map(({ n, r, pct }) => {
        const vs = Object.keys(r.vs || {}).sort().map((o) => { const h = r.vs[o]; return `<span class="vs"><b>${esc(o)}</b> ${h.w}-${h.l}${h.d ? '-' + h.d : ''}</span>`; }).join(' ');
        return `<tr><td><b>${esc(n)}</b></td><td>${r.g}</td><td class="sw">${r.w}</td><td class="sl">${r.l}</td><td>${pct} %</td><td class="vsd">${vs || '<span class="muted">—</span>'}</td></tr>`;
      }).join('') + `</tbody></table>` +
      `<p class="muted" style="margin:8px 0 0;font-size:11px">V-D : tes victoires et défaites contre chaque adversaire (Détail). Seules les parties terminées comptent ; un abandon compte comme une défaite.</p>` +
      `<div class="row" style="justify-content:flex-end;margin-top:8px"><button class="small ghost" data-pstats-reset>Réinitialiser</button></div></div>`;
  }
  // ---------- Mode solo (test) : l'hôte joue aussi un 2ᵉ joueur depuis le même ordinateur ----------
  // Déclaration (hissée) : renderRoom() peut être appelé pendant l'initialisation, avant cette ligne
  function soloOn() { return !!(net && net.isHost && net.localPids && net.localPids().length > 1); }
  function whoActs() {
    if (!V) return null;
    // Demande d'annulation / de rejouer le tour : en solo, l'écran passe au siège qui doit accepter
    // (sinon la fenêtre d'accord restait sur l'autre vue et personne ne la voyait).
    if (V.undoReq) { const q = (V.undoReq.need || []).find((x) => !(V.undoReq.ok || []).includes(x)); if (q) return q; }
    if (V.roll && !V.roll.done) { const n = (V.roll.need || []).find((q) => (V.roll.vals || {})[q] == null); if (n) return n; if (V.roll.chooser) return V.roll.chooser; }
    if (V.phase !== 'game' || !V.turn) return null;
    const ch = (V.choices || [])[0]; if (ch) return ch.pid;
    if (V.turn.step === 'mulligan') return V.order.find((q) => !(V.keep || []).includes(q)) || null;
    if (V.combat && V.turn.step === 'blockers' && (V.combat.pending || []).length) return V.combat.pending[0];
    if (V.prio) return V.prio.pid;
    return V.turn.pid;
  }
  let viewPin = null;
  // Clé du point d'action courant : fige la vue choisie à la main pour cette étape seulement.
  // Au mulligan, chaque « je garde » change le joueur qui doit agir : on l'inclut dans la clé,
  // sinon la vue restait figée sur le premier joueur et le second n'était jamais appelé.
  function actKey() { return V && V.turn ? (V.turn.n + '|' + V.turn.step + '|' + (V.prio ? V.prio.pid : '-') + '|' + ((V.keep || []).length)
    + (V.undoReq ? '|u' + (V.undoReq.by || '') + ':' + ((V.undoReq.need || []).join(',')) + ':' + ((V.undoReq.ok || []).length) : '')) : ''; }
  function soloSwitch(pid) {
    try {
      if (!net || !V || !V.players[pid]) { toast('Changement de joueur impossible ici.'); return; }
      const why = net.setView(pid);
      if (why === 'ok') {
        viewPin = { pid, key: actKey() }; // choix manuel : on le garde jusqu'au prochain point d'action
        setPid(pid);
        if (net.viewFor) onState(net.viewFor(pid), DB); // la vue du siège choisi, sans attendre une diffusion
        renderGame();
      }
      else if (why === 'pas_local') toast('Ce siège est joué sur un autre appareil : sa main reste cachée.');
      else toast('Changement de vue impossible (' + why + ').');
    } catch (err) { toast('Changement de joueur : ' + err.message); }
  }
  // (les boutons de siège du bandeau ont été retirés : on change de vue en cliquant la bulle nom/PV)
  // Choix du joueur affiché : les boutons du bandeau passent par `data-top="seat"` (même route que les
  // autres boutons de la barre) ; ce gestionnaire ne sert plus qu'aux lignes du salon.
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-solo-del]')) return; // retirer le 2ᵉ joueur a sa propre route
    const b = e.target.closest('[data-seat]'); if (!b || b.dataset.top) return;
    e.preventDefault(); e.stopPropagation(); soloSwitch(b.dataset.seat);
  }, true);
  function mindHTML() { const m = V && V.mind; if (!m || !m.active) return ''; const real = MIND_AS ? m.by : PID; if (real !== m.by) return m.q === PID ? `<span class="solo-seat">🧠 ${esc(V.players[m.by].name)} prend tes décisions</span>` : '';
    return `<span class="solo-seat">🧠 <button class="small ${MIND_AS ? 'primary' : 'ghost'}" data-mind="1">${esc(V.players[m.q].name)}</button><button class="small ${MIND_AS ? 'ghost' : 'primary'}" data-mind="0">${esc(V.players[m.by].name)}</button></span>`; }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-mind]'); if (!b || !V || !V.mind) return; MIND_AS = b.dataset.mind === '1' ? V.mind.q : null; onState(V, DB); });

  let etatN = 0; // compteur d'images reçues (voir finishTurn)
  function onState(view, db) {
    if (!view) return;
    // Invité qui rejoint une salle dont l'hôte n'a pas encore posé mon siège : on attend l'état
    // suivant au lieu de dessiner une table sans moi (c'était le plantage au moment de rejoindre).
    if (net && !net.isHost && !net.spectator && view.players && !view.players[PID]) {
      status('Connexion à la salle…', 'warn');
      return;
    }
    V = view; DB = db; etatN++;
    if (V.phase !== 'game') { try { reinitialiserSonsJeu(); } catch (e) { /* ignore */ } }
    // Cartes en vol : on les garde cachées tant que l'état reçu les montre encore dans la main (l'action
    // n'est pas encore arrivée au serveur) ; dès qu'elles en sont parties, ou que le serveur refuse
    // l'action (nouveau message d'attention), on libère l'affichage.
    if (enVol.size) {
      for (const [id, e] of [...enVol]) {
        const p = V.players && V.players[e.pid];
        const inHand = !!(p && p.zones && p.zones.hand && p.zones.hand.includes(id));
        const refus = view.lastWarn && view.lastWarn.t !== e.warn && view.lastWarn.pid === e.pid;
        if (!inHand || refus) { if (e.timer) clearTimeout(e.timer); enVol.delete(id); }
      }
    }
    // Le moteur lit les fiches de cartes dans l'état (V.db) : on y garantit la base complète
    // (type, texte, coût). Sans ça, V.db ne contient que des fiches allégées : les types sont
    // vides, donc aucun sort ciblé ne trouve de cible légale.
    if (V && DB) V.db = Object.assign({}, V.db || {}, DB);
    // Jetons créés avant la traduction : on remet leur nom et leur type en français dans la vue.
    if (V && V.db) {
      for (const k in V.db) {
        if (k.indexOf('tok:gen:') !== 0) continue;
        const d = V.db[k];
        if (!d || d.nameFr !== d.name || !(MT.Rules && MT.Rules.tokNameFr)) continue;
        const f = MT.Rules.tokNameFr(k);
        if (f) { d.nameFr = f; if (d.typeFr) d.typeFr = d.typeFr.replace(/— .*$/, '— ' + f); }
      }
    }
    // Une fiche sans type n'est jamais ciblable : on complète la vue avec la table de types
    // (données Forge/Scryfall) et on signale ce qui resterait vide.
    if (V && V.db) {
      try { MT.Rules.fillTypes && MT.Rules.fillTypes(V.db); } catch (e) { /* jamais bloquant */ }
      try {
        const miss = (MT.Rules.missingTypes && MT.Rules.missingTypes()) || [];
        if (miss.length && !window.__mtMissingTypes) { window.__mtMissingTypes = true; console.warn('[mtg-table] fiches sans type :', miss.slice(0, 12).join(', ')); }
      } catch (e) { /* jamais bloquant */ }
    }
    try { MT.Rules.setCards && MT.Rules.setCards(DB); } catch (e) { /* base indisponible : le moteur garde sa fiche */ }
    try { if (!menuStable) hideMenu(); } catch (e) { /* le menu ne survit pas à un changement d'état */ }
    if (net && net.isHost && net.viewPid) PID = net.viewPid; else if (!(net && net.isHost)) PID = sessionStorage.getItem('mt.pid') || PID;
    { const m = V.mind; const me0 = PID; // contrôle d'un autre joueur : on passe sur ses cartes au début, bouton pour revenir à soi
      if (m && m.active && m.by === me0) { const k = m.q + '#' + m.tn + m.kind; if (MIND_SEEN !== k) { MIND_SEEN = k; MIND_AS = m.q; } if (MIND_AS === m.q) PID = m.q; } else MIND_AS = null; }
    // Deux joueurs sur un écran : le siège qui doit agir passe à l'écran tout seul, comme avant. Un choix
    // fait à la main sur la bulle nom/PV tient jusqu'au prochain point d'action (étape / priorité / tour).
    if (reprendreVoulu) {
      reprendreVoulu = false;
      // « Reprendre » doit mener directement à la table : si la partie était restée au salon
      // (bouton Quitter ou retour automatique après rechargement), on envoie aussitôt la reprise.
      if (V.phase === 'game' && V.auSalon) act({ type: 'reprendre' });
    }
    if (soloOn()) {
      const w = whoActs();
      // Un siège choisi à la main sur sa bulle (soloSwitch) tient tant qu'on est au même point d'action.
      // Sans ça, l'état qui suit le changement annulait aussitôt la vue choisie : on ne pouvait ni voir
      // la main d'un autre siège local ni revenir au sien.
      const pin = viewPin && viewPin.pid && viewPin.key === actKey() && net.localPids().includes(viewPin.pid) ? viewPin.pid : null;
      if (!pin) viewPin = null;
      // En solo, le plateau affiché suit toujours la priorité : celui qui doit jouer est celui qu'on voit
      if (!pin && w && w !== PID && net.localPids().includes(w)) { net.setView(w); return; }
      if (pin && net.viewPid !== pin) net.setView(pin);
    }
    try { recordStats(); } catch (e) { /* jamais bloquant */ }
    if (isHost()) { fetchTokenArts(); try { reportManual(); } catch (e) { /* jamais bloquant */ } }
    // Reprise d'une ancienne partie : le siège peut porter une couleur d'une autre session, on remet la mienne
    { const acc = LS.get('mt.accent', ''); const m0 = me();
      if (!colFixDone && acc && m0 && V.phase !== 'lobby' && String(m0.color || '').toLowerCase() !== String(acc).toLowerCase()) { colFixDone = true; act({ type: 'setColor', color: acc }); } }
    // Sièges locaux : au retour après une mise à jour, on reprend le siège qu'on occupait
    if (siegeVoulu && net && net.localPids && net.localPids().includes(siegeVoulu) && net.viewPid !== siegeVoulu) { net.setView(siegeVoulu); }
    const ecranForce = ecranVoulu; ecranVoulu = null; siegeVoulu = '';
    if (ecranForce === 'room') { show('room'); renderRoom(); }   // on était dans le salon, pas à la table
    else if (V.phase === 'lobby') { show('room'); renderRoom(); }
    else if (V.auSalon) { show('room'); renderRoom(); }   // « Retour au salon » en cours de partie : la partie continue
    else { show('game'); renderGame(); }
    try { programmerRetourFin(); } catch (e) { /* ignore */ }
    if (V.lastWarn && V.lastWarn.pid === PID && V.lastWarn.t > lastWarnT) {
      lastWarnT = V.lastWarn.t;
      toast(String(V.lastWarn.msg || '').replace(/§\d+/g, 'la carte').replace(/Si une carte le permet : clic droit → « ✋ Correction manuelle »\./, 'Maintiens Maj pour le faire quand même (ou clic droit → « ✋ Correction manuelle »).'));
    }
    // Mode d'arrêt choisi (gardé d'une partie à l'autre)
    if (V.phase === 'game' && me() && (me().pmode || 'auto') !== LS.get('mt.pmode', 'auto') && pmodeSent !== (V.turn && V.turn.n)) { pmodeSent = V.turn && V.turn.n; act({ type: 'pmode', mode: LS.get('mt.pmode', 'auto') }); }
    if (V.phase !== 'game') artsSent.clear();
    else if (me() && !artsSent.has(PID)) { artsSent.add(PID); const a = artsPourPartie(); if (Object.keys(a).length) act({ type: 'setArts', arts: a, replace: true }); }
    if (V.phase === 'lobby' && me() && !autoDeckSent && (!me().deck || me().deck.id === LS.get('mt.selDeck', null))) {
      const d = MT.Lib.get(LS.get('mt.selDeck', null));
      if (d && !d.stub) pickDeck(d); else if (d) { autoDeckSent = true; fullDeck(d).then((f) => { if (f) pickDeck(f); }); }
    }
  }

  // ---------- Salon ----------
  // Couleur du joueur d'après son pseudo (les noms s'affichent dans leur couleur, comme sur le plateau)
  let roomColorShown = '';
  let colorAppliedFor = '';
  // Un joueur de plus joué sur cet appareil : on lui donne une couleur encore libre, choisie à l'ajout
  function freeSeatColors() {
    const used = new Set();
    for (const q of ((V && V.order) || [])) { const p = V.players[q]; if (p && p.color) used.add(String(p.color).toLowerCase()); }
    const mine = colorMemo(LS.get('mt.name', '') || '') || LS.get('mt.accent', '') || '';
    if (mine) used.add(String(mine).toLowerCase());
    return HOME_ROW.filter((c) => !used.has(c.toLowerCase()));
  }
  function openSeatPick(btn) {
    if (!btn || !net) return;
    const deja = btn.parentElement && btn.parentElement.querySelector('.seatpick');
    if (deja) { deja.remove(); return; } // second appui : on referme
    const nLoc = (net.localPids ? net.localPids() : []).length;
    const libres = freeSeatColors();
    const pick = document.createElement('span');
    pick.className = 'seatpick';
    pick.setAttribute('role', 'group');
    pick.setAttribute('aria-label', `Couleur du ${nLoc + 1}ᵉ joueur`);
    // Le sélecteur prend la place du bouton « + 2ᵉ joueur » : tout tient sur une seule ligne
    const fermer = () => { pick.remove(); if (btn.isConnected) btn.style.display = ''; };
    pick.innerHTML = (libres.length
      ? '<span class="swrow">' + libres.map((c) => `<button type="button" class="swatch" data-seatcol="${esc(c)}" style="background:${esc(c)}" aria-label="${esc(c)}" title="${esc(c)}"></button>`).join('') + '</span>'
      : '<span class="muted swnone">toutes sont prises</span>')
      + '<button type="button" class="seatx" data-seatcancel title="Annuler" aria-label="Annuler">✕</button>';
    btn.style.display = 'none';
    btn.insertAdjacentElement('afterend', pick);
    pick.onclick = (ev) => {
      const c = ev.target.closest('[data-seatcol]');
      if (c) { addSeatWithColor(c.dataset.seatcol); fermer(); return; }
      if (ev.target.closest('[data-seatcancel]')) fermer();
    };
  }
  // Ferme tous les sélecteurs de siège ouverts et rend le bouton « + 2ᵉ joueur »
  function fermerSeatPicks() {
    try { document.querySelectorAll('.seatpick').forEach((el) => el.remove()); } catch (e) { /* ignore */ }
    try { document.querySelectorAll('[data-solo-add]').forEach((b) => { b.style.display = ''; }); } catch (e) { /* ignore */ }
  }
  function addSeatWithColor(color) {
    // 3ᵉ joueur et plus : on passe en Multi (40 PV), sinon le duel reste à deux
    if (V.order.length >= 2 && (V.mode || (V.startLife < 30 ? 'duel' : 'multi')) === 'duel') act({ type: 'setMode', mode: 'multi' });
    const nLoc = (net.localPids ? net.localPids() : []).length;
    const pid = net.addLocal('Joueur ' + (nLoc + 1), color);
    if (pid) { net.setView(pid); toast('Joueur ' + (nLoc + 1) + ' ajouté : choisis maintenant son deck dans la liste.'); }
  }
  let lastRoomCode = '';
  const colorTries = {};
  // Palette du sélecteur de couleur : sert aussi à colorer un pseudo absent de la salle
  const NAME_COLORS = ['#9E5D3B', '#CE8B5C', '#8B7D6B', '#E8D5A9', '#D6C36B', '#5DB36B', '#9a9a5f', '#00C8B4', '#7DD3FC',
    '#5f8fb0', '#2F6BFF', '#B39DFF', '#d0b0d8', '#8a5a8f', '#FF69B4', '#E5484D'];
  function nameColor(name) {
    const inRoom = playerColor(name); if (inRoom) return inRoom;
    const memo = colorMemo(name); if (memo) return memo;
    // Mon propre pseudo : repli sur ma couleur retenue (mt.accent), même si l'entrée a été perdue
    const myn = norm(pubN(LS.get('mt.name', '') || ''));
    if (myn && norm(pubN(name || '')) === myn) { const a = LS.get('mt.accent', '') || ''; if (a) return a; }
    return ''; // pas de couleur inventée : un nom sans couleur choisie reste neutre
  }
  function playerColor(name) {
    const n = norm(name || ''); if (!n || !V || !V.players) return '';
    const ids = (V.order && V.order.length ? V.order : Object.keys(V.players));
    for (const pid of ids) { const p = V.players[pid]; if (p && norm(p.name || '') === n && p.color) return String(p.color); }
    return '';
  }
  function renderRoom() {
    // Le salon prend la couleur du joueur : bordures de sélection, onglets, boutons (importer, lancer, lancer la partie…)
    {
      const roomEl = $('#room');
      // La couleur du salon reste celle de MON joueur, même quand l'écran joue le 2ᵉ joueur (même ordinateur)
      const ownPid = (net && net.localPids && net.localPids()[0]) || PID;
      const meP = V && V.players && V.players[ownPid];
      // Couleur retenue pour ce pseudo : on la remet à l'arrivée (réessayé tant que l'état ne l'a pas prise)
      // Aussi en cours de partie : l'invité qui a choisi sa couleur après le lancement la gardait pour lui
      // seul et son pseudo restait neutre sur les autres appareils. Fait avant de lire la couleur du salon :
      // l'action d'état redessine le salon, et la couleur recalculée ensuite est bien la nouvelle.
      if (meP && meP.name && ownPid === PID) {
        const key = ((net && net.code) || '') + '|' + meP.name;
        if (colorAppliedFor !== key) {
          const want = colorMemo(meP.name);
          const has = String(meP.color || '').toLowerCase();
          if (!want || has === String(want).toLowerCase() || (colorTries[key] || 0) >= 4) colorAppliedFor = key;
          else { colorTries[key] = (colorTries[key] || 0) + 1; act({ type: 'setColor', color: want }); }
        }
      }
      if (roomEl) {
        // La couleur retenue pour ce pseudo passe avant celle de l'état (et s'applique dès l'écran créer/rejoindre)
        const myName = (meP && meP.name) || LS.get('mt.name', '') || '';
        const memoCol = colorMemo(myName);
        const col = memoCol || (ownPid ? pcol(ownPid) : '') || (meP && meP.color ? String(meP.color) : '') || LS.get('mt.accent', '') || '';
        // Nouvelle salle : on rafraîchit tout de suite « Parties en cours » (sinon il faut attendre 20 s)
        const rcNow = ((document.querySelector('#roomCode') || {}).textContent || '').trim();
        if (rcNow && rcNow !== lastRoomCode) { lastRoomCode = rcNow; setTimeout(() => { try { refreshRooms(); } catch (e) { /* pas prêt */ } }, 300); }
        if (col) { roomEl.style.setProperty('--accent', col); roomEl.style.setProperty('--accent-ink', accentInk(col)); roomEl.classList.add('own-color'); }
        else { roomEl.style.removeProperty('--accent'); roomEl.style.removeProperty('--accent-ink'); roomEl.classList.remove('own-color'); }
        const rt2 = document.documentElement;
        if (col) { rt2.style.setProperty('--accent', col); rt2.style.setProperty('--accent-ink', accentInk(col)); } else { rt2.style.removeProperty('--accent'); rt2.style.removeProperty('--accent-ink'); }
        // La salle fait foi : si l'état a retenu une couleur pour mon pseudo et que rien n'est mémorisé, on la garde
        // La partie en cours fait foi : si une couleur a changé, la mémoire locale se met à jour
        // (sinon une ancienne couleur, rose par exemple, revenait dans les autres listes).
        for (const q of (V.order || Object.keys(V.players || {}))) {
          const p = V.players && V.players[q];
          if (!p || !p.name || !p.color) continue;
          // Mon propre siège : tant que la couleur que je viens de choisir dans ⚙ n'est pas
          // encore revenue dans l'état, ne pas l'écraser avec l'ancienne couleur de l'état.
          if (ownPid && q === ownPid && meP && p.name === meP.name) {
            const key = ((net && net.code) || '') + '|' + p.name;
            if (colorAppliedFor !== key) continue;
          }
          if (String(colorMemo(p.name) || '').toLowerCase() !== String(p.color || '').toLowerCase()) rememberColor(p.name, String(p.color));
        }
        // Noms colorés : on redessine bibliothèque et statistiques quand joueurs ou couleurs changent
        const sig = (V && V.order ? V.order : []).map((pid) => { const p = V.players[pid] || {}; return (p.name || '') + ':' + (p.color || ''); }).join('|');
        if (sig !== roomColorShown) {
          roomColorShown = sig;
          try { renderDeckList(); } catch (e) { /* écran pas prêt */ }
          try { statsTab(); } catch (e) { /* écran pas prêt */ }
        }
      }
    }
    try { syncNoRoom(); } catch (e) { /* avant init */ }
    try { const rm = $('#roomMe'); if (rm) rm.textContent = pubN(LS.get('mt.name', '') || (me() && me().name) || ''); } catch (e) { /* ignore */ }
    $('#roomCode').textContent = net.code;
    const locals = (() => { try { return soloOn() ? net.localPids() : []; } catch (e) { return []; } })();
    const extraSeat = locals.length > 1 ? locals[locals.length - 1] : null;
    const viewSeat = (() => { try { return (net && net.viewPid) || PID; } catch (e) { return PID; } })();
    $('#playerList').innerHTML = V.order.map((pid) => {
      const p = V.players[pid];
      const local = locals.includes(pid); // un siège que je joue depuis cet appareil
      // Siège en cours : sa cellule prend sa couleur (et pas celle du salon) — c'est celle qu'on révise
      const on = local && pid === viewSeat;
      const seatCol = pcol(pid) || p.color || '';
      return `<li class="${p.online ? '' : 'off'} ${pid === PID ? 'me' : ''}${local ? ' local' : ''}${on ? ' on' : ''}"${local ? ` data-seat="${esc(pid)}"` : ''}${seatCol ? ` style="--seat:${esc(seatCol)}"` : ''}>
        <span class="grow"><b${pid === PID ? '' : ` style="color:${esc(pcol(pid) || p.color || 'inherit')}"`}>${esc(p.name)}</b></span>

        ${p.deck ? (() => {
          const lib = p.deck.id ? MT.Lib.get(p.deck.id) : null;
          const cards = (lib && lib.cards && lib.cards.length ? lib.cards : (p.deck.cards || []));
          // Le repère « cmd » peut manquer (deck ancien, état repris) : on retombe sur « deck.cmds ».
          // Deck partenaires : une bulle par commandant, la deuxième juste à côté de la première.
          let ceL = cards.filter((x) => x && x.cmd);
          if (!ceL.length) ceL = (p.deck.cmds || []).slice(0, 2);
          const dot = (ce) => {
            const ck = (ce && ce.key) || '';
            const cc = ck ? (DB[ck] || (V.db || {})[ck] || (lib && lib.db && lib.db[ck]) || {}) : {};
            // Illustration choisie par le joueur (état de la partie) prioritaire sur celle de la base
            const dkId = p.deck && p.deck.id;
            const ov0 = dkId ? artOverrideDeck(dkId, ck) : undefined;
            const art0 = ov0 !== undefined ? ov0
              : (pid === PID
                ? artPourDeck(dkId, ck)
                : (((p.arts || {})[ck] && (p.arts || {})[ck].img ? p.arts[ck] : null) || artCloud(ck)));
            const art = (art0 && art0.img) || cc.img || '';
            const nom = cc.nameFr || cc.name || '';
            return `<span class="pcmd${art ? '' : ' none'}" data-pdeck="${esc(pid)}" data-cmdkey="${esc(ck)}" title="${esc(p.deck.name)}${p.deck.author ? ` par ${esc(pubN(p.deck.author))}` : ''}${nom ? ` — ${esc(nom)}` : ''}">${art ? `<img src="${esc(art)}" alt="" loading="lazy" draggable="false">` : '🃏'}</span>`;
          };
          return `<span class="pdeck"><span class="pcmds">${ceL.length ? ceL.map(dot).join('') : dot(null)}</span>
            <span class="pinfo muted">${V.cmdMode && !p.deck.cmdN ? '<span class="warn">⚠ pas de commandant</span>' : ''}</span></span>`;
        })() : '<span class="muted">pas encore de deck</span>'}
        ${pid === extraSeat ? '<button class="small ghost del" data-solo-del title="Retirer ce 2ᵉ joueur">−</button>' : ''}
</li>`;
    }).join('');
    const plist = $('#playerList');
    if (plist) plist.onclick = (e) => {
      if (e.target.closest('[data-solo-del]')) { net.removeLocal(); return; }
      const seat = e.target.closest('[data-seat]');
      // Cliquer la ligne d'un joueur que je joue = prendre ce siège (le deck se choisit ensuite dans la liste)
      if (seat && !e.target.closest('[data-pdeck]')) { soloSwitch(seat.dataset.seat); return; }
      const sw = e.target.closest('[data-col]'); if (!sw) return;
      const p = me(); const col = sw.dataset.col;
      act({ type: 'setColor', color: col });
      const nmCol = (p && p.name) || LS.get('mt.name', '') || '';
      if (nmCol) rememberColor(nmCol, col); // retenu pour les prochaines sessions
    };
    const reglesRo = () => {
      // Invité (ou spectateur) : mêmes bulles que l'hôte, en lecture seule, avec les choix de l'hôte
      const duel = (V.mode || (V.startLife < 30 ? 'duel' : 'multi')) === 'duel';
      const mm = V.mullFree || 'first';
      const b = (txt, on) => `<button type="button" class="fmt ro${on ? ' on' : ''}" disabled>${txt}</button>`;
      return `<div class="fmt-row four modes">
          ${b('Duel', duel)}
          ${b('Multi', !duel)}
          <button type="button" class="fmt soon ro" disabled title="Moderne : mode à définir ensemble (pas encore jouable)">🚫 Moderne</button>
          <button type="button" class="fmt soon ro" disabled title="Troll à deux têtes : mode à développer ensemble (pas encore jouable)">🚫 Troll 2 têtes</button>
        </div>
        <div class="fmt-line">
          <div class="fmt-row two">
            ${b('20 PV', V.startLife < 30)}
            ${b('40 PV', V.startLife >= 30)}
          </div>
          <div class="fmt-row three">
            ${b('0 Mulligan', mm === 'none')}
            ${b('1 Mulligan', mm === 'first')}
            ${b('♾️ Mulligan', mm === 'all')}
          </div>
        </div>
        <p class="muted small-note" style="margin:4px 0 0">Règles de la salle.</p>`;
    };
    const hc = $('#hostControls');
    if (!net) {
      // Pas de salle : les réglages d'une salle annulée (PV, mulligans) ne doivent pas rester affichés
      hc.innerHTML = ''; delete hc.dataset.built;
    } else if (isHost()) {
      if (!hc.dataset.built) {
        hc.dataset.built = '1';
        hc.innerHTML = `<div class="fmt-row four modes">
            <button type="button" id="fmtDuel" class="fmt on">Duel</button>
            <button type="button" id="fmtMulti" class="fmt">Multi</button>
            <button type="button" id="fmtModern" class="fmt soon" disabled title="Moderne : mode à définir ensemble (pas encore jouable)">🚫 Moderne</button>
            <button type="button" id="fmtTroll" class="fmt soon" disabled title="Troll à deux têtes : mode à développer ensemble (pas encore jouable)">🚫 Troll 2 têtes</button>
          </div>
          <div class="fmt-line">
            <div class="fmt-row two">
              <button type="button" id="life20" class="fmt">20 PV</button>
              <button type="button" id="life40" class="fmt">40 PV</button>
            </div>
            <div class="fmt-row three">
              <button type="button" id="mull0" class="fmt">0 Mulligan</button>
              <button type="button" id="mull1" class="fmt">1 Mulligan</button>
              <button type="button" id="mullAllBtn" class="fmt">♾️ Mulligan</button>
            </div>
          </div>
          <select id="lifeSel" hidden><option value="20">Duel</option><option value="40">Multi</option></select>
          <input type="checkbox" id="mullFirst" hidden><input type="checkbox" id="mullAll" hidden>`;
        $('#soloBox').onclick = (e) => {
          if (e.target.closest('[data-solo-add]')) { openSeatPick(e.target.closest('[data-solo-add]')); return; }
          if (e.target.closest('[data-solo-del]')) net.removeLocal();
        };
        const setLife = (n) => { if (V.startLife !== n) act({ type: 'setLife', life: n }); };
        const setMode = (m) => { const cur = V.mode || (V.startLife < 30 ? 'duel' : 'multi'); if (cur !== m) act({ type: 'setMode', mode: m }); };
        // Choisir le format fixe aussi les PV de départ (20 en Duel, 40 en Multi) ; les bulles 20/40 restent modifiables après
        $('#fmtDuel').onclick = () => { setMode('duel'); setLife(20); };
        $('#fmtMulti').onclick = () => { setMode('multi'); setLife(40); };
        $('#life20').onclick = () => setLife(20);
        $('#life40').onclick = () => setLife(40);
        const setMull = (m) => { if ((V.mullFree || 'first') !== m) act({ type: 'setMull', mode: m }); };
        $('#mull0').onclick = () => setMull('none');
        $('#mull1').onclick = () => setMull('first');
        $('#mullAllBtn').onclick = () => setMull('all');
        $('#startBtn').onclick = () => {
          const withDeck = V.order.filter((pid) => V.players[pid].deck && !V.players[pid].spectator);
          if (V.order.length < 2) { toast('Il faut au moins 2 joueurs : envoie le lien d’invitation (code de la salle en haut) à un ami.'); return; }
          if (V.startLife >= 30 && V.order.length < 3) { toast('Format Multi : il faut au moins 3 joueurs (choisis « Duel » pour jouer à 2).'); return; }
          if (V.startLife < 30 && V.order.length > 2) { toast('Format Duel : 2 joueurs maximum (choisis « Multi » pour jouer à 3 ou 4).'); return; }
          if (withDeck.length < 2) { toast('Chaque joueur doit choisir un deck (au moins 2 joueurs avec un deck).'); return; }
          const cmdMode = V.cmdMode; const block = [], warnL = [];
          for (const pid of V.order) {
            const p = V.players[pid]; if (!p.deck) continue;
            if (cmdMode && !p.deck.cmdN) block.push(`${p.name} : le deck « ${p.deck.name} » n’a pas de commandant (👁 → « 👑 Changer le commandant »).`);
            else if (cmdMode && p.deck.cmdN > 2) block.push(`${p.name} : ${p.deck.cmdN} commandants (2 maximum).`);
            else if (cmdMode) {
              const dkS = p.deck.id ? MT.Lib.get(p.deck.id) : null;
              const regle = dkS ? MT.Deck.sizeRule(dkS.cards || [], dkS.db || {}, dkS.comp) : { min: 100, max: 100 };
              if (p.deck.count < regle.min) warnL.push(`${p.name} : ${p.deck.count} cartes (au moins ${regle.min}).`);
              else if (p.deck.count > regle.max) warnL.push(`${p.name} : ${p.deck.count} cartes (${regle.max} maximum).`);
            }
            else if (!cmdMode && p.deck.count < 60) warnL.push(`${p.name} : seulement ${p.deck.count} cartes (60 minimum).`);
          }
          if (block.length) { alert('Impossible de lancer la partie (format Commander) :\n\n' + block.join('\n')); return; }
          if (warnL.length && !confirm('Attention :\n\n' + warnL.join('\n') + '\n\nLancer quand même ?')) return;
          if (soloOn() && net.viewPid !== net.localPids()[0]) net.setView(net.localPids()[0]);
          act({ type: 'start' });
        };
      }
      const duel = V.startLife < 30;
      $('#lifeSel').value = duel ? '20' : '40';
      const mm = V.mullFree || 'first';
      const on = (id, v) => { const e = $(id); if (e) e.classList.toggle('on', !!v); };
      const isDuel = (V.mode || (V.startLife < 30 ? 'duel' : 'multi')) === 'duel';
      on('#fmtDuel', isDuel); on('#fmtMulti', !isDuel); on('#life20', duel); on('#life40', !duel);
      on('#mull0', mm === 'none'); on('#mull1', mm === 'first'); on('#mullAllBtn', mm === 'all');
      // Le choix du siège se fait en cliquant la ligne du joueur (le « − » de la 2ᵉ ligne le retire)
      // Un siège local de plus tant qu'il en reste (2ᵉ, 3ᵉ, 4ᵉ joueur sur cet appareil)
      {
        const nLoc = (() => { try { return net.localPids().length; } catch (e) { return 1; } })();
        const ORD = { 2: '2ᵉ', 3: '3ᵉ', 4: '4ᵉ' };
        const sb = $('#soloBox');
        const sbHtml = (nLoc < 4 && V.order.length < 4)
          ? `<button class="small ghost" data-solo-add title="Tu joues ce joueur depuis cet ordinateur (un deck par joueur)">＋ ${ORD[nLoc + 1] || (nLoc + 1) + 'ᵉ'} joueur</button>` : '';
        // Ne pas reconstruire la zone si rien n'a changé : un rendu venu du réseau effaçait le
        // sélecteur de couleur ouvert (« + 2ᵉ joueur ») avant qu'on ait pu choisir.
        if (sb && (sb.dataset.html !== sbHtml || (!sb.querySelector('.seatpick') && !sb.innerHTML.trim() && sbHtml))) {
          if (sb.querySelector('.seatpick')) fermerSeatPicks();
          sb.innerHTML = sbHtml; sb.dataset.html = sbHtml;
        }
      }
      const nReady = V.order.filter((pid) => V.players[pid].deck).length;
      const ready = nReady >= 2;
      const sb = $('#startBtn');
      sb.classList.toggle('disabled', !ready);
      sb.classList.toggle('soon', !ready);
      sb.disabled = !ready;
      sb.title = ''; // pas d'info-bulle : l'état du bouton suffit
      sb.textContent = 'Commencer la partie';
      // Rien à lancer tant que deux joueurs n'ont pas de deck : on n'affiche pas de bouton bloqué,
      // « Go » n'apparaît qu'au moment où la partie peut démarrer.
      sb.hidden = !(ready && !(net && net.spectator));
    } else hc.innerHTML = (net.spectator ? '<span class="spec-badge">👁 Tu regardes en spectateur</span> ' : '') + reglesRo()
      + `<p class="muted" style="margin:4px 0 0;font-size:12px">${net.spectator ? 'La partie n’a pas commencé.' : 'En attente du lancement…'}</p>`;
    // Partie en cours ramenée au salon (« Quitter » en partie) : « Go » disparaît pour ne pas écraser
    // la partie, et les réglages d'avant-partie (PV, mulligans) aussi. La partie se reprend depuis
    // la ligne de la salle dans « Salles ouvertes ».
    { const auSalon = !!(V && V.phase === 'game' && V.auSalon);
      if (auSalon) { const sb0 = $('#startBtn'); if (sb0) sb0.hidden = true; }
      // Le salon d'une partie en cours ne propose pas les réglages d'avant-partie (PV, mulligans) :
      // ils s'appliqueraient au milieu du jeu. Ils reviennent dès que la partie est reprise.
      if (hc) hc.hidden = auSalon; }
    renderDeckList();
    try { if ($('#roomsList') && !$('#room').hidden) renderRooms(lastRooms); } catch (e) { /* liste des salles pas prête */ }
  }
  // Déclaration (hissée) : renderDeckList() tourne dès le chargement, avant cette ligne
  function norm(x) { return String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  // Deck « armé » pour la suppression en deux appuis (🗑 → ✓) : l'état survit au redessin de la liste
  let deckArm = { id: '', t: 0 };
  let fmtHoldAt = 0;
  function renderDeckList() { try { renderDeckList_(...arguments); } catch (e) { console.error('deckList', e); try { const dl = $('#deckList'); if (dl) dl.innerHTML = `<li class="muted">Erreur d’affichage de la liste : ${esc(e && e.message || e)}</li>`; } catch (e2) { /* ignore */ } } }
  // Bracket affiché dans la bibliothèque pour tout le monde (même règle que l'analyse du deck).
  const deckBrCache = new Map();
  function deckBracketOf(d) {
    if (!d || d.stub || !Array.isArray(d.cards) || !d.db) return null;
    const k = d.id + ':' + d.v;
    let br = deckBrCache.get(k);
    if (br === undefined) {
      try { br = MT.Deck.deckBracket(d.cards, d.db) || null; } catch (e) { br = null; }
      if (br && deckBrCache.size < 300) deckBrCache.set(k, br);
    }
    return br;
  }
  function bracketBadgeHTML(d) {
    const br = deckBracketOf(d);
    if (!br) return '';
    return `<span class="dbr" title="Bracket ${br.bracket} · ${esc(br.label)} (estimation automatique)">B${br.bracket}</span>`;
  }
  // Bloc de référence Game Changers + règles des brackets, visible par tout le monde.
  const gcState = { tab: 'cards', type: 'all', color: 'all', q: '', banFmt: 'duel', banQ: '' };
  const GC_TYPE_OPTS = [['all', 'Tous les types'], ['creature', 'Créatures'], ['land', 'Terrains'], ['artifact', 'Artefacts'], ['enchantment', 'Enchantements'], ['instant', 'Éphémères'], ['sorcery', 'Rituels'], ['planeswalker', 'Planeswalkers']];
  const GC_COLOR_OPTS = [['all', 'Toutes les couleurs'], ['W', 'Blanc'], ['U', 'Bleu'], ['B', 'Noir'], ['R', 'Rouge'], ['G', 'Vert'], ['M', 'Multicolore'], ['C', 'Incolore']];
  const GC_COLOR_SYMS = { W: ['W'], U: ['U'], B: ['B'], R: ['R'], G: ['G'], M: ['W', 'U', 'B', 'R', 'G'], C: ['C'] };
  function gcColorHTML(v) {
    const o = GC_COLOR_OPTS.find((x) => x[0] === v) || GC_COLOR_OPTS[0];
    const syms = GC_COLOR_SYMS[v];
    if (!syms) return `<span class="gc-dd-lab">${esc(o[1])}</span>`;
    return `<span class="gc-dd-syms${syms.length > 1 ? ' multi' : ''}">${syms.map((k) => manaSymHTML(k)).join('')}</span><span class="gc-dd-lab">${esc(o[1])}</span>`;
  }
  function gcTypeFiche(c) {
    const front = String((c && c.t) || '').split(' // ')[0];
    if (/Creature/.test(front)) return 'creature';
    if (/Land/.test(front)) return 'land';
    if (/Artifact/.test(front)) return 'artifact';
    if (/Enchantment/.test(front)) return 'enchantment';
    if (/Instant/.test(front)) return 'instant';
    if (/Sorcery/.test(front)) return 'sorcery';
    if (/Planeswalker/.test(front)) return 'planeswalker';
    return '';
  }
  function renderGCList_() {
    const ul = $('#gcList'); if (!ul) return;
    const all = (MT.GAME_CHANGERS_CARDS || []);
    const q = norm(gcState.q || '').trim();
    const list = all.filter((c) => {
      if (q && !norm(c.nf || c.n).includes(q) && !norm(c.n || '').includes(q)) return false;
      if (gcState.type !== 'all' && gcTypeFiche(c) !== gcState.type) return false;
      if (gcState.color !== 'all') {
        const ci = c.ci || [];
        const k = !ci.length ? 'C' : (ci.length > 1 ? 'M' : ci[0]);
        if (k !== gcState.color) return false;
      }
      return true;
    }).sort((a, b) => String(a.nf || a.n).localeCompare(String(b.nf || b.n), 'fr', { sensitivity: 'base' }));
    ul.innerHTML = list.length ? list.map((c) => {
      const saved = (artCloud(c.key) || LS.get('mt.arts', {})[c.key] || {}).img;
      const img = saved || c.img;
      const meta = c.fast ? `<span class="gc-meta"><span class="gc-tag">⚡ Fast mana</span></span>` : '';
      return `<li class="gc-r">
        <span class="gc-art" data-zimg="${esc(img)}"${c.imgBack ? ` data-back="${esc(c.imgBack)}"` : ''} data-defimg="${esc(c.img)}" data-key="${esc(c.key || '')}" title="Survoler la miniature pour voir l’illustration"><img src="${esc(img)}" alt="" loading="lazy" draggable="false"></span>
        <span class="gc-info"><b class="gc-name">${esc(c.nf || c.n)}</b>${meta}</span></li>`;
    }).join('') : '<li class="muted gc-empty">Aucune carte ne correspond.</li>';
  }
  function renderBanList_() {
    const ul = $('#gcBanList'); if (!ul) return;
    const all = ((MT.BANNED_CARDS || {})[gcState.banFmt] || []);
    const sortKey = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^[^a-z0-9]+/i, '').toLowerCase();
    const q = norm(gcState.banQ || '').trim();
    const list = all.filter((c) => !q || norm(c.nf || c.n).includes(q) || norm(c.n || '').includes(q)).sort((a, b) => {
      const la = a.nf || a.n, lb = b.nf || b.n;
      return sortKey(la).localeCompare(sortKey(lb), 'fr', { sensitivity: 'base' }) || String(la).localeCompare(String(lb), 'fr', { sensitivity: 'base' });
    });
    ul.innerHTML = list.length ? list.map((c, i) => {
      const saved = (artCloud(c.key) || LS.get('mt.arts', {})[c.key] || {}).img;
      const img = saved || c.img;
      // Vignette : version « small » de Scryfall (même image, beaucoup plus légère) ; l'aperçu garde
      // l'image complète via data-zimg. Les 16 premières sont chargées d'emblée : dans un onglet
      // affiché après coup, les images lazy d'iOS Safari restaient bloquées en « ? ».
      const th = String(img || '').startsWith('https://cards.scryfall.io/normal/') ? String(img).replace('/normal/', '/small/') : img;
      const lab = c.nf || c.n;
      const tip = c.n && c.n !== lab ? `${lab} — ${c.n}` : lab;
      return `<li class="gc-r">
        <span class="gc-art" data-zimg="${esc(img)}" data-defimg="${esc(c.img)}" data-key="${esc(c.key || '')}" title="Survoler la miniature pour voir l’illustration"><img src="${esc(th)}" alt="" loading="${i < 16 ? 'eager' : 'lazy'}" draggable="false"></span>
        <span class="gc-info"><b class="gc-name" title="${esc(tip)}">${esc(lab)}</b></span></li>`;
    }).join('') : '<li class="muted gc-empty">Aucune carte.</li>';
  }
  function renderGCBox() {
    const box = $('#gcBox'); if (!box) return;
    box.hidden = false;
    if (box.dataset.built) return;
    const opt = (a) => a.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
    box.innerHTML = `<div class="panel-head gc-head">
        <h3><span class="blk-title">🃏 Règles</span></h3>
        <div class="gc-right">
        <div class="gc-filters gc-filters-cards"${gcState.tab === 'cards' ? '' : ' hidden'}>
          <input id="gcSearch" class="gc-search" placeholder="Recherche" autocomplete="off" aria-label="Rechercher une carte Game Changer" title="Rechercher une carte">
          <select id="gcType" aria-label="Filtrer par type">${opt(GC_TYPE_OPTS)}</select>
          <button type="button" id="gcColorBtn" class="gc-dd-btn${gcState.color !== 'all' ? ' fil-on' : ''}" aria-haspopup="listbox" aria-label="Filtrer par couleur">${gcColorHTML(gcState.color)}</button>
        </div>
        <div class="gc-filters gc-filters-bans"${gcState.tab === 'bans' ? '' : ' hidden'}>
          <input id="gcBanSearch" class="gc-search" placeholder="Recherche" autocomplete="off" aria-label="Rechercher une carte bannie" title="Rechercher une carte">
          <button type="button" class="gc-fmt${gcState.banFmt === 'duel' ? ' on' : ''}" data-banfmt="duel" aria-pressed="${gcState.banFmt === 'duel'}">Duel</button>
          <button type="button" class="gc-fmt${gcState.banFmt === 'multi' ? ' on' : ''}" data-banfmt="multi" aria-pressed="${gcState.banFmt === 'multi'}">Multi</button>
        </div>
        <span class="gc-tabs" role="tablist">
          <button type="button" data-gctab="cards" class="${gcState.tab === 'cards' ? 'on' : ''}">Game Changers</button>
          <button type="button" data-gctab="rules" class="${gcState.tab === 'rules' ? 'on' : ''}"><span class="gc-lbl-lg">Règles des Brackets</span><span class="gc-lbl-sm">Brackets</span></button>
          <button type="button" data-gctab="bans" class="${gcState.tab === 'bans' ? 'on' : ''}">Bans</button>
        </span>
        </div>
      </div>
      <div id="gcCards"${gcState.tab === 'cards' ? '' : ' hidden'}>
        <ul id="gcList" class="gc-list"></ul>
      </div>
      <div id="gcRules"${gcState.tab === 'rules' ? '' : ' hidden'}>
        <div class="gc-rule"><span class="gc-b">B1</span><div><b>Exhibition</b><p>0 Game Changer · 0–1 tour supplémentaire · pas de combo à deux cartes · pas de destruction massive de terrains.</p></div></div>
        <div class="gc-rule"><span class="gc-b">B2</span><div><b>Battlecruiser</b><p>0 Game Changer · 0–1 tour supplémentaire · pas de combo à deux cartes · pas de destruction massive de terrains.</p></div></div>
        <div class="gc-rule"><span class="gc-b">B3</span><div><b>Clash</b><p>0 à 3 Game Changers · aucun Permanent Fast Mana · 0–1 tour supplémentaire · pas de combo à deux cartes · pas de destruction massive de terrains.</p></div></div>
        <div class="gc-rule"><span class="gc-b">B4</span><div><b>High-Power</b><p>0 à 6 Game Changers, dont 3 Permanent Fast Mana maximum · pas de destruction massive de terrains · combos et tours supplémentaires autorisés.</p></div></div>
        <div class="gc-rule"><span class="gc-b">B5</span><div><b>Unlimited</b><p>Aucune restriction (cEDH inclus) : Game Changers, fast mana, combos, tours supplémentaires et destruction massive de terrains autorisés.</p></div></div>
        <p class="gc-note">Règles officielles Wizards du 14 décembre 2026. Estimation automatique : les combos à deux cartes ne sont pas détectés ; le bracket affiché est un plancher.</p>
      </div>
      <div id="gcBans"${gcState.tab === 'bans' ? '' : ' hidden'}>
        <ul id="gcBanList" class="gc-list"></ul>
      </div>`;
    $('#gcSearch').value = gcState.q; $('#gcBanSearch').value = gcState.banQ;
    $('#gcType').value = gcState.type;
    $('#gcType').classList.toggle('fil-on', gcState.type !== 'all');
    box.oninput = (e) => {
      const t = e.target;
      if (t.id === 'gcSearch') { gcState.q = t.value; renderGCList_(); }
      else if (t.id === 'gcBanSearch') { gcState.banQ = t.value; renderBanList_(); }
    };
    box.onclick = (e) => {
      const cbtn = e.target.closest('#gcColorBtn');
      if (cbtn) {
        const r = cbtn.getBoundingClientRect();
        showMenu(r.left, r.bottom + 4, GC_COLOR_OPTS.map(([v, l]) => ({ html: gcColorHTML(v), cls: gcState.color === v ? 'on' : '', fn: () => {
          gcState.color = v; const b = $('#gcColorBtn'); if (b) { b.innerHTML = gcColorHTML(v); b.classList.toggle('fil-on', v !== 'all'); } renderGCList_();
        } })), true, 700);
        return;
      }
      // Au doigt (iPhone), toucher la miniature ouvre l'aperçu comme le survol sur ordinateur
      // (l'appui long reste disponible aussi).
      const art = e.target.closest('#gcBanList .gc-art, #gcList .gc-art');
      if (art && document.documentElement.classList.contains('touch')) {
        const r = art.getBoundingClientRect();
        openTouchZoom(art, r.left + r.width / 2, r.top + r.height / 2, false);
        return;
      }
      const bf = e.target.closest('[data-banfmt]');
      if (bf) {
        gcState.banFmt = bf.dataset.banfmt;
        box.querySelectorAll('[data-banfmt]').forEach((x) => {
          const on = x.dataset.banfmt === gcState.banFmt;
          x.classList.toggle('on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        renderBanList_();
        return;
      }
      const b = e.target.closest('[data-gctab]'); if (!b) return;
      gcState.tab = b.dataset.gctab;
      box.querySelectorAll('[data-gctab]').forEach((x) => x.classList.toggle('on', x === b));
      const c = $('#gcCards'), r = $('#gcRules'), bn = $('#gcBans'), fc = box.querySelector('.gc-filters-cards'), fb = box.querySelector('.gc-filters-bans');
      if (c) c.hidden = gcState.tab !== 'cards';
      if (r) r.hidden = gcState.tab !== 'rules';
      if (bn) bn.hidden = gcState.tab !== 'bans';
      if (fc) fc.hidden = gcState.tab !== 'cards';
      if (fb) fb.hidden = gcState.tab !== 'bans';
      // Reconstruire la liste Bans quand elle devient visible : iOS Safari ne chargeait pas
      // toujours les images créées pendant que l'onglet était masqué.
      if (gcState.tab === 'bans') renderBanList_();
    };
    box.onchange = (e) => {
      const t = e.target;
      if (t.id === 'gcType') { gcState.type = t.value; t.classList.toggle('fil-on', t.value !== 'all'); renderGCList_(); }
      if (t && t.blur) t.blur();
    };
    box.dataset.built = '1';
    renderGCList_();
    renderBanList_();
  }
  // Favoris de la bibliothèque : épinglés avant les autres decks, synchronisés avec le pseudo
  // (préférence serveur « favDecks ») pour les retrouver sur l'ordinateur comme sur l'iPhone.
  const FAV_KEY = 'mt.favDecks';
  let favsVersion = 0, favsCharges = {};
  function favSet() {
    const a = LS.get(FAV_KEY, []);
    return new Set(Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []);
  }
  function estFav(id) { return favSet().has(id); }
  function posterFavs(nom, liste) {
    if (!nom || nom.length < 2) return;
    try {
      fetch('/api/prefs', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: nom, patch: { favDecks: liste } }), keepalive: true }).catch(() => {});
    } catch (e) { /* hors ligne */ }
  }
  function chargerFavs() {
    const nom = String(LS.get('mt.name', '') || '').trim();
    if (nom.length < 2) return;
    const cle = nom.toLowerCase();
    if (favsCharges[cle]) return;
    favsCharges[cle] = true;
    const v = favsVersion;
    try {
      fetch('/api/prefs?name=' + encodeURIComponent(nom), { headers: { Accept: 'application/json' }, cache: 'no-store' })
        .then((r) => (r && r.ok ? r.json() : null))
        .then((j) => {
          if (!j || !j.ok) return;
          if (v !== favsVersion) return; // l'utilisateur vient de modifier : ses choix priment
          const local = [...favSet()];
          const dist = j.prefs && Array.isArray(j.prefs.favDecks)
            ? j.prefs.favDecks.filter((x) => typeof x === 'string') : null;
          if (dist) {
            const pareil = dist.length === local.length && dist.every((x) => local.includes(x));
            if (!pareil) { LS.set(FAV_KEY, dist); try { renderDeckList_(); } catch (e) { /* liste pas prête */ } }
          } else if (local.length) {
            posterFavs(nom, local); // première fois : envoie les favoris déjà créés sur cet appareil
          }
        }).catch(() => { favsCharges[cle] = false; });
    } catch (e) { favsCharges[cle] = false; /* hors ligne */ }
  }
  function toggleFav(id) {
    const s = favSet(); const on = !s.has(id);
    if (on) s.add(id); else s.delete(id);
    const liste = [...s];
    LS.set(FAV_KEY, liste);
    favsVersion++;
    posterFavs(String(LS.get('mt.name', '') || '').trim(), liste);
    return on;
  }
  function renderDeckList_() {
    rebuildXDB(); preEnrichCmds();
    const Lib = MT.Lib; const all = Lib.all(); const myUid = Lib.uid();
    const sel = LS.get('mt.selDeck', null);
    const q = norm($('#deckSearch').value.trim());
    const favs = favSet();
    // Filtre : mes decks (créés ici ou avec mon pseudo) / tous / decks d'un joueur
    // « (admin) » ne fait pas partie du pseudo : les decks de « Micka (admin) » restent les decks de Micka
    const myRawName = String(LS.get('mt.name', '') || (me() && me().name) || '');
    const myName = pubN(myRawName);
    try { renderGCBox(); } catch (e) { console.error('gcBox', e); }
    const isMine = (d) => Lib.owns(d, myName);
    const authorMap = new Map();
    for (const d of all) if (d.author) authorMap.set(norm(pubN(d.author)), pubN(d.author));
    if (myName) authorMap.set(norm(myName), myName);
    const authors = [...authorMap.values()].sort((a, b) => norm(a).localeCompare(norm(b)));
    // Filtre par joueur : on n'affiche que le pseudo (« Micka », « Ali »…), pas « Decks de … »
    const mineLabel = myName || 'Moi';
    const selEl = $('#deckWhoSel'); const prevWho = selEl.value || LS.get('mt.deckWho', 'all');
    let opts = '<option value="all">Tous les decks</option><option disabled>────────────</option>' + authors.map((a) => {
      if (myName && norm(a) === norm(myName)) return `<option value="mine">${esc(mineLabel)}</option>`;
      return `<option value="a:${esc(norm(a))}">${esc(a)}</option>`;
    }).join('');
    if (!myName) opts += `<option value="mine">${esc(mineLabel)}</option>`;
    if (selEl.dataset.opts !== opts) { selEl.innerHTML = opts; selEl.dataset.opts = opts; selEl.value = prevWho; if (selEl.value !== prevWho) selEl.value = 'all'; }
    { const wb = $('#deckWho'); if (wb) { const o = selEl.options[selEl.selectedIndex] || selEl.options[0]; wb.textContent = o ? o.textContent : 'Tous les decks'; wb.classList.toggle('fil-on', selEl.value !== 'all'); } }
    const who = selEl.value;
    // Deck pris par un joueur : on retient SON nom et SA couleur (la ligne prend cette couleur,
    // plus de texte « joué par … » dans la bibliothèque)
    const inUse = {}; if (V) for (const pid of V.order) {
      const p = V.players[pid];
      if (p.deck && p.deck.id) (inUse[p.deck.id] = inUse[p.deck.id] || []).push({ n: p.name, c: pcol(pid) || p.color || nameColor(p.name) || '' });
    }
    // Les decks du filtre choisi (Mes decks / Tous / Decks de …), puis la recherche par-dessus :
    // « aucun résultat » et « pas encore de deck » ne sont pas la même chose.
    const scoped = all.filter((d) => (who === 'all' || (who === 'mine' ? isMine(d) : norm(pubN(d.author)) === who.slice(2))));
    // Recherche : par nom, par auteur, ou par bracket (« B2 », « b3 », « bracket 4 »).
    const qbr = /^(?:b|bracket\s*)([1-5])$/.exec(q);
    const list = scoped.filter((d) => {
      if (!q) return true;
      if (qbr) { const br = deckBracketOf(d); return !!br && br.bracket === Number(qbr[1]); }
      return norm(d.name).includes(q) || norm(d.author).includes(q);
    })
      .sort((a, b) => isMine(b) - isMine(a) || norm(a.name).localeCompare(norm(b.name)));
    // Le compteur suit ce qui est réellement affiché : filtre (Tous / mes decks / un joueur) puis recherche.
    try { const dc = $('#deckCount'); if (dc) dc.textContent = `(${list.length})`; } catch (e) { /* ignore */ }
    const triListe = (a, b) => isMine(b) - isMine(a) || norm(a.name).localeCompare(norm(b.name));
    const listNormale = list.filter((d) => !favs.has(d.id)).sort(triListe);
    const listEpinglee = list.filter((d) => favs.has(d.id)).sort(triListe);
    const nbFav = listEpinglee.length;
    const listeAffichee = nbFav ? listEpinglee.concat(listNormale) : listNormale;

    // 🎲 Deck au hasard parmi TOUS les decks disponibles (indépendamment du filtre affiché)
    if (!$('#deckRand')) {
      const b = document.createElement('button'); b.id = 'deckRand'; b.className = 'small ghost'; b.type = 'button';
      b.textContent = '🎲'; b.title = 'Deck au hasard parmi tous les decks disponibles';
      const whoBtn = $('#deckWho');
      if (whoBtn) whoBtn.insertAdjacentElement('afterend', b); else selEl.insertAdjacentElement('afterend', b);
      b.onclick = async () => {
        const ids = (MT.Lib.all() || []).filter((x) => x && (x.count || 0) > 0).map((x) => x.id);
        if (!ids.length) { toast('Aucun deck disponible.'); return; }
        const cur = me() && me().deck && me().deck.id; const pool = ids.length > 1 ? ids.filter((id) => id !== cur) : ids;
        const d = await fullDeck(MT.Lib.get(pool[Math.floor(Math.random() * pool.length)]));
        if (!d) return;
        pickDeck(d);
        // Si le deck tiré n'est pas visible avec le filtre courant, revenir sur « Tous les decks » pour le voir sélectionné
        const w = $('#deckWhoSel').value;
        const visible = w === 'all' || (w === 'mine' ? Lib.owns(d, myName) : norm(pubN(d.author)) === w.slice(2));
        if (!visible) { $('#deckWhoSel').value = 'all'; LS.set('mt.deckWho', 'all'); }
        renderDeckList(); // la ligne passe en surbrillance : pas de pop-up
        revealSelDeck(); // et la barre défile jusqu'à elle si besoin
      };
    }
    $('#deckList').innerHTML = list.length ? listeAffichee.map((d, idx) => {
      if (nbFav && idx === nbFav) return '<li class="deck-sep" aria-hidden="true"></li>';
      const mine = Lib.canEdit(d, myName);
      const cmds = d.cards.filter((e) => e.cmd).map((e) => (d.db[e.key] || {}).nameFr || (d.db[e.key] || {}).name).filter(Boolean);
      const cmdTxt = cmds.length ? '' : (d.count >= 90 || (V && V.cmdMode) ? ' · <span class="warn">⚠ pas de commandant</span>' : '');
      // Partenaires : une vignette par commandant, la deuxième juste à côté (mêmes taille, format, bordure)
      const cmdLs = (d.cards || []).filter((e) => e && e.cmd);
      const thumbOf = (cmdE) => {
        const cmdC = cmdE ? ((d.db || {})[cmdE.key] || {}) : {};
        const art = ((artEffectif(d.id, cmdE && cmdE.key, LS.get('mt.arts', {})) || cmdC).img) || cmdC.img || '';
        const nom = cmdC.nameFr || cmdC.name || '';
        return `<button type="button" class="dcmd${art ? '' : ' none'}${d.id === sel ? ' on' : ''}" data-deck="${esc(d.id)}" data-cmdkey="${esc(cmdE ? cmdE.key : '')}"
        title="${esc(nom)}">${art ? `<img src="${esc(art)}" alt="" loading="lazy" draggable="false">` : '🃏'}</button>`;
      };
      const thumb = `<span class="dcmds">${(cmdLs.length ? cmdLs : [null]).map(thumbOf).join('')}</span>`;
      const pris = inUse[d.id];
      const colPris = pris && pris.length ? (pris[0].c || '') : '';
      const brHtml = bracketBadgeHTML(d);
      return `<li class="${pris ? 'inuse' : ''}${d.id === sel ? ' sel' : ''}" data-deck="${esc(d.id)}"${colPris ? ` style="--used:${esc(colPris)}"` : ''}${pris ? ` title="Joué par ${esc(pris.map((x) => x.n).join(', '))}"` : ''}>
        ${thumb}
        <span class="grow"><b class="dname">${esc(d.name)}</b><span class="by">par <b${(() => { const c = nameColor(pubN(d.author)); return c ? ` style="color:${esc(c)}"` : ''; })()}>${esc(pubN(d.author) || '?')}</b> ${statsHTML(d.id)}${cmdTxt}</span></span>
        <button class="small ghost" data-view="${d.id}" title="${mine ? 'Voir et modifier le deck' : 'Voir le deck'}">Deck</button>
        <button class="small ghost dl-fav${favs.has(d.id) ? ' on' : ''}" type="button" data-dfav="${esc(d.id)}" title="${favs.has(d.id) ? 'Retirer des favoris' : 'Ajouter aux favoris'}" aria-label="${favs.has(d.id) ? 'Retirer des favoris' : 'Ajouter aux favoris'}" aria-pressed="${favs.has(d.id) ? 'true' : 'false'}">⭐</button>
        ${brHtml}</li>`;
    }).join('') : `<li class="muted">${scoped.length ? 'Aucun deck ne correspond.' : (who === 'mine' && all.length ? 'Tu n’as pas encore de deck : importe ta liste ci-dessous, ou choisis « Tous les decks ».' : 'Aucun deck. Importe ta liste ci-dessous.')}</li>`;
  }
  // Surbrillance des decks déjà pris : mise à jour SANS reconstruire la liste (pas de remontée du
  // défilement), appelée après le choix d'un deck. Avant, la ligne gardait la couleur de l'ancien
  // joueur jusqu'au rendu suivant (il fallait cliquer un troisième deck pour voir la bonne couleur).
  function syncDeckInUse() {
    const inUse = {};
    if (V) for (const pid of V.order) {
      const p = V.players[pid];
      if (p && p.deck && p.deck.id) (inUse[p.deck.id] = inUse[p.deck.id] || []).push({ n: p.name, c: pcol(pid) || p.color || nameColor(p.name) || '' });
    }
    for (const li of document.querySelectorAll('#deckList li[data-deck]')) {
      const pris = inUse[li.dataset.deck];
      li.classList.toggle('inuse', !!pris);
      if (pris && pris.length) {
        li.style.setProperty('--used', pris[0].c || '');
        li.title = 'Joué par ' + pris.map((x) => x.n).join(', ');
      } else { li.style.removeProperty('--used'); li.removeAttribute('title'); }
    }
  }
  $('#deckSearch').oninput = () => renderDeckList();
  // Filtre des auteurs : menu maison (même peau que les autres filtres du salon, surbrillance
  // dans la couleur du joueur, séparateur fin). Le <select id="deckWhoSel" hidden> garde la valeur.
  function setDeckWho(v) {
    const sel = $('#deckWhoSel'); if (!sel) return;
    sel.value = v; if (sel.value !== v) sel.value = 'all';
    LS.set('mt.deckWho', sel.value);
    const b = $('#deckWho'); if (b) { const o = sel.options[sel.selectedIndex] || sel.options[0]; b.textContent = o ? o.textContent : 'Tous les decks'; b.classList.toggle('fil-on', sel.value !== 'all'); }
    renderDeckList();
    try { const b = $('#deckWho'); if (b) b.blur(); } catch (e) { /* ignore */ }
  }
  if ($('#deckWho')) $('#deckWho').onclick = () => {
    const sel = $('#deckWhoSel'), b = $('#deckWho'); if (!sel || !b) return;
    const r = b.getBoundingClientRect(), cur = sel.value, items = [{ label: 'Tous les decks', cls: cur === 'all' ? 'on' : '', fn: () => setDeckWho('all') }, { sep: true }];
    for (const o of sel.options) {
      if (o.disabled || o.value === 'all') continue;
      items.push({ label: o.textContent, cls: cur === o.value ? 'on' : '', fn: () => setDeckWho(o.value) });
    }
    showMenu(r.left, r.bottom + 4, items, true, 700);
  };
  // Après le dé : faire défiler la liste (sans bouger la page) pour montrer la ligne surlignée.
  function revealSelDeck() {
    const l = $('#deckList'), li = l && l.querySelector('li.sel'); if (!l || !li) return;
    const lr = l.getBoundingClientRect(), r = li.getBoundingClientRect();
    if (r.top < lr.top) l.scrollTop -= Math.ceil(lr.top - r.top) + 6;
    else if (r.bottom > lr.bottom) l.scrollTop += Math.ceil(r.bottom - lr.bottom) + 6;
  }
  // Deck de la communauté en version abrégée : on charge toutes ses cartes avant de s'en servir
  async function fullDeck(d) {
    if (!d || !d.stub) return d;
    const st = $('#importStatus'); if (st) { st.className = 'status warn'; st.textContent = ''; }
    toast(`Chargement du deck « ${d.name} »…`);
    try {
      const f = await MT.Community.full(d, (m) => { if (st) st.textContent = m; });
      if (st) st.textContent = '';
      if (!f) throw new Error('deck introuvable');
      return f;
    } catch (e) {
      const msg = 'Impossible de charger ce deck : ' + ((e && e.message) || 'erreur réseau');
      if (st) { st.className = 'status err'; st.textContent = msg; }
      toast(`Deck « ${d.name} » non chargé — réessaie.`);
      return null;
    }
  }
  const frTried = new Set(), tyTried = new Set();
  let sentDeckV = null;
  function pickDeck(d) {
    // Depuis l'accueil (onglet « Mes decks ») il n'y a pas de partie : on retient juste le deck
    // Pas de toast : la ligne du deck passe simplement en surbrillance (.sel) et sera reprise à la partie suivante
    if (!V) { LS.set('mt.selDeck', d.id); try { renderDeckList(); } catch (e) { /* écran pas prêt */ } return; }
    LS.set('mt.selDeck', d.id); autoDeckSent = true; sentDeckV = d.v;
    // Fiches sans type : réparées avant/avec la partie, sinon ces cartes ne sont jamais ciblables
    const noT = (MT.Deck.missingType ? MT.Deck.missingType(d.db) : []);
    if (noT.length && !tyTried.has(d.id)) {
      tyTried.add(d.id);
      const db = JSON.parse(JSON.stringify(d.db));
      toast(`Réparation de ${noT.length} fiche(s) de carte sans type…`);
      MT.Deck.repairTypes(db).then((n) => {
        if (!n) return;
        const nd = MT.Lib.update(d.id, { db }); if (!nd) return;
        if (net && net.shareDecks) net.shareDecks([nd]);
        if (LS.get('mt.selDeck', null) === d.id && V && V.phase === 'lobby') act({ type: 'setDeck', id: nd.id, name: nd.name, author: nd.author, cards: nd.cards, db: nd.db });
        toast(`${n} fiche(s) de carte réparée(s).`);
      }).catch(() => {});
    }
    // Partie en cours (retour au salon) : cliquer un deck le sélectionne pour la prochaine partie, il
    // ne remplace pas le deck de la partie qui tourne.
    if (!(V && V.phase === 'game')) act({ type: 'setDeck', id: d.id, name: d.name, author: d.author, cards: d.cards, db: d.db });
    // La ligne prend tout de suite la couleur du joueur (sans attendre le prochain rendu)
    try { syncDeckInUse(); } catch (e) { /* liste pas encore dessinée */ }
    // Cartes restées en anglais : on retente la traduction en arrière-plan
    const en = Object.keys(d.db || {}).filter((k) => !/^tok:/.test(k) && d.db[k] && !d.db[k].nameFr && !(d.db[k].noFr && Date.now() - d.db[k].noFr < 30 * 864e5));
    if (en.length && !frTried.has(d.id)) {
      frTried.add(d.id);
      const db = JSON.parse(JSON.stringify(d.db));
      toast(`Traduction de ${en.length} carte(s) restée(s) en anglais…`);
      MT.Deck.refreshFr(db).then((fixed) => {
        const nd = MT.Lib.update(d.id, { db }); if (!nd) return;
        if (net && net.shareDecks) net.shareDecks([nd]);
        if (LS.get('mt.selDeck', null) === d.id && V && V.phase === 'lobby') act({ type: 'setDeck', id: nd.id, name: nd.name, author: nd.author, cards: nd.cards, db: nd.db });
        const still = Object.keys(db).filter((k) => !/^tok:/.test(k) && !db[k].nameFr).map((k) => db[k].name);
        if (fixed) toast(`${fixed} carte(s) traduite(s) en français.`);
        if (still.length) console.info('Sans version française sur Scryfall :', still);
      }).catch(() => {});
    }
  }
  $('#deckList').onclick = async (e) => {
    const pick = e.target.closest('[data-pick]'), view = e.target.closest('[data-view]'), cp = e.target.closest('[data-cmdpick]'), gp = e.target.closest('[data-gaps]'), artOf = e.target.closest('[data-art-of]'), favBtn = e.target.closest('[data-dfav]');
    if (favBtn) {
      const on = toggleFav(favBtn.dataset.dfav);
      toast(on ? 'Deck épinglé en favori.' : 'Deck retiré des favoris.');
      renderDeckList();
      return;
    }
    if (gp) {
      const d = await fullDeck(MT.Lib.get(gp.dataset.gaps)); if (!d) return;
      if (!MT.Rules || !MT.Rules.coverage) { toast('Le moteur n’est pas encore chargé.'); return; }
      gapReport = Object.assign({ name: d.name }, auditDeck(d.db, d.cards)); openModal({ type: 'gaps' }); return;
    }
    if (cp) { const d = await fullDeck(MT.Lib.get(cp.dataset.cmdpick)); if (d) openModal({ type: 'cmdPick', deckId: d.id, static: true }); return; }
    if (pick) { const d = await fullDeck(MT.Lib.get(pick.dataset.pick)); if (d) { pickDeck(d); renderDeckList(); } }
    else if (view) { const d = await fullDeck(MT.Lib.get(view.dataset.view)); if (d) openModal({ type: 'deckView', deck: d, static: true }); }
    else { // un clic n'importe où ailleurs sur la ligne choisit le deck
      const row = e.target.closest('li[data-deck]');
      if (row) { const d = await fullDeck(MT.Lib.get(row.dataset.deck)); if (d) { pickDeck(d); renderDeckList(); } }
    }
  };
  MT.Lib.onChange(() => {
    if (!$('#room').hidden) renderDeckList();
    // Mon deck choisi a été modifié (commandant, traduction…) : on renvoie la nouvelle version
    const d = MT.Lib.get(LS.get('mt.selDeck', null));
    if (d && V && V.phase === 'lobby' && me() && sentDeckV !== d.v) { if (!d.stub) pickDeck(d); else { sentDeckV = d.v; fullDeck(d).then((f) => { if (f) pickDeck(f); }); } }
  });
  // Bilan d'automatisation d'un deck importé : quelles cartes le moteur ne joue pas entièrement.
  // Les cartes concernées sont signalées dans la feuille Google (tag #CARTES v1) pour récupération.
  let gapReport = null; // dernier bilan d'automatisation affiché (panneau « 🔍 »)
  let gapBox = null;    // encadré du bilan dans le panneau d'import (un seul à la fois)
  // Quelles cartes du deck le moteur ne joue pas entièrement (une seule fois par nom de carte ; seuls les terrains de base sont exclus, les terrains spéciaux comptent comme les autres cartes)
  function auditDeck(db, cards) {
    const seen = new Set(); let total = 0, ok = 0; const gaps = [];
    for (const c of cards || []) {
      const d = db[c.key] || {};
      if ((/\bBasic\b/.test(d.type || '') && /\bLand\b/.test(d.type || '')) || seen.has(c.key)) continue;
      seen.add(c.key);
      if (!d.key) continue;
      total++;
      let iss = [];
      try { const r = MT.Rules.coverage(db, c.key); if (r) iss = [].concat(r.manual || [], r.trigUnknown || [], r.other || []); } catch (e) { iss = []; }
      if (iss.length) gaps.push({ n: d.name || '', w: String(iss[0]).slice(0, 160), k: c.key, img: d.img || '' }); else ok++;
    }
    return { total, ok, gaps };
  }
  function deckAutomation(db, cards, deck) {
    const st = $('#importStatus'); if (!st || !MT.Rules || !MT.Rules.coverage) return;
    const r0 = auditDeck(db, cards);
    const total = r0.total, ok = r0.ok, gaps = r0.gaps;
    if (!total) return;
    gapReport = { name: deck && deck.name, deckId: deck && deck.id, total, ok, gaps };
    // Un seul encadré à la fois : deux imports d'affilée empilaient deux rapports l'un sur l'autre.
    document.querySelectorAll('#importPanel .gapbox').forEach((x) => x.remove());
    const box = document.createElement('div');
    box.className = 'gapbox ' + (gaps.length ? 'warn' : 'ok');
    box.innerHTML = `<b>Automatisation : ${ok}/${total} cartes jouées entièrement :</b>` + (gaps.length
      ? '<ul>'
        + gaps.slice(0, 12).map((g) => {
          const def = g.img || (db[g.k] || {}).img || '';
          const saved = g.k ? (artEffectif((deck && deck.id) || '', g.k, LS.get('mt.arts', {})) || {}).img : '';
          const img = saved || def;
          return `<li>${img ? `<span class="gap-art" data-zimg="${esc(img)}"${g.k ? ` data-key="${esc(g.k)}"` : ''} data-defimg="${esc(def)}" title="Survoler pour l’aperçu · clic : changer l’illustration"><img src="${esc(img)}" alt="" loading="lazy" draggable="false"></span>` : ''}<span class="grow" title="Clic : liste complète"><b>${esc(g.n)}</b> — <i>${esc(g.w)}</i></span></li>`; }).join('') + '</ul>'
        + (gaps.length > 12 ? `<div class="gapnote">… et ${gaps.length - 12} autres.</div>` : '')
      : '');
    // Inséré AVANT la ligne d'état, qui est posée en bas du panneau : après elle, le rapport
    // débordait sous le panneau et se superposait au texte « Deck importé ».
    st.parentNode.insertBefore(box, st);
    gapBox = box;
    box.querySelectorAll('.gap-art').forEach((el) => {
      // Clic sur la miniature : choisir l'illustration (comme dans la liste du deck) ; le texte de la ligne ouvre la liste complète.
      el.onclick = (e) => { e.stopPropagation(); if (el.dataset.key) openArts(el.dataset.key, null, (deck && deck.id) || ''); else openModal({ type: 'gaps' }); };
    });
    box.querySelectorAll('li .grow').forEach((el) => { el.onclick = () => openModal({ type: 'gaps' }); });
    if (gaps.length && MT.Community && MT.Community.reportCards) {
      MT.Community.reportCards(gaps.map((g) => ({ n: g.n, w: g.w })), deck && deck.name).then((sent) => {
        if (!sent) return;
        const sm = document.createElement('small'); sm.textContent = ' — Cartes signalées pour amélioration automatique.';
        box.appendChild(sm); // pas innerHTML += : cela effacerait le bouton
      });
    }
  }
  // Le nom du deck se remplit tout seul avec le commandant, tant que l'auteur ne l'a pas écrit lui-même
  let deckNameTouched = false;
  const cleanName = (s) => String(s || '').replace(/^\s*\d+\s*[xX]?\s*/, '').replace(/\s*\([^)]*\)\s*$/, '').replace(/\s*\[[^\]]*\]\s*$/, '').trim();
  // Une carte mise dans la bulle « Commandant » ET dans la liste des cartes ne compte qu'une fois :
  // on la retire de la liste (même nom, aux accents/casse/quantité près).
  function retirerCmdsDesListes(ent) {
    const cmd = ent.filter((e) => e.cmd);
    if (!cmd.length) return ent;
    const reste = new Map();
    for (const c of cmd) { const k = norm(cleanName(c.name)); reste.set(k, (reste.get(k) || 0) + (c.n || 1)); }
    for (const e of ent) {
      if (e.cmd || e.comp) continue;
      const k = norm(cleanName(e.name)); const q = reste.get(k) || 0;
      if (q > 0) { const take = Math.min(e.n || 1, q); e.n = (e.n || 1) - take; reste.set(k, q - take); }
    }
    return ent.filter((e) => (e.n == null ? 1 : e.n) > 0);
  }
  $('#deckName').addEventListener('input', () => { deckNameTouched = !!$('#deckName').value.trim(); });
  $('#deckText').addEventListener('input', () => { try { majImportBtn(); } catch (e) { /* ignore */ } });
  $('#deckCmd').addEventListener('input', () => { try { majImportBtn(); } catch (e) { /* ignore */ } });
  const frCardName = (d) => {
    const en = String((d && d.name) || '').trim();
    const fr = String((d && d.nameFr) || '').trim();
    return (fr && fr !== en && !(d && d.noFr)) ? fr : '';
  };
  // Nom court d'un commandant : ce qui précède la première virgule (« Sam, serviteur loyal » → « Sam »).
  const nomCourtCmd = (s) => { const t = String(s || '').split(' // ')[0].trim(); const c = t.split(',')[0].trim(); return c || t; };
  // Nom de deck tiré des commandants : un seul commandant → son nom complet (français de préférence) ;
  // plusieurs commandants (partenaires…) → noms courts joints par « & » (« Sam & Frodon »), pour que
  // le nom reste lisible.
  const nomDeckDepuisCmds = (cards, db) => {
    const dbs = db || {}, seen = new Set(), out = [];
    for (const e of (cards || [])) {
      if (!e || !e.cmd || seen.has(e.key)) continue;
      seen.add(e.key);
      const d = dbs[e.key] || {};
      const c = frCardName(d) || cleanName(String(d.name || '').split(' // ')[0]);
      if (c) out.push(c);
    }
    return out.length > 1 ? out.map(nomCourtCmd).join(' & ') : (out[0] || '');
  };
  let cmdNameSeq = 0, cmdNameT = 0;
  const majNomDepuisCmd = () => {
    const seq = ++cmdNameSeq;
    clearTimeout(cmdNameT);
    if (deckNameTouched) return;
    const first = cleanName(($('#deckCmd').value || '').split(/[\n;]/).map((x) => x.trim()).filter(Boolean)[0] || '');
    $('#deckName').value = first;
    if (!first) return;
    cmdNameT = setTimeout(async () => {
      if (seq !== cmdNameSeq || deckNameTouched) return;
      try {
        const cur = cleanName(($('#deckCmd').value || '').split(/[\n;]/).map((x) => x.trim()).filter(Boolean)[0] || '');
        if (cur !== first) return;
        const res = await MT.Deck.resolve([{ n: 1, name: first, cmd: true }], () => {});
        if (seq !== cmdNameSeq || deckNameTouched) return;
        const card = (res.cards || []).find((c) => c.cmd) || (res.cards || [])[0];
        const fr = card ? frCardName(res.db && res.db[card.key]) : '';
        if (fr) $('#deckName').value = fr;
      } catch (e) { /* garde le nom saisi */ }
    }, 450);
  };
  $('#deckCmd').addEventListener('input', majNomDepuisCmd);
  // Bulle « Importer » : elle s'appelle « Valider » quand le deck fait exactement 100 cartes
  // (99 + 1 commandant ou 98 + 2 commandants) et « 🚫 Sens interdit » sinon. Un deck sans
  // commandant (60 cartes) reste importable comme avant : le contrôle ne vise que le Commander.
  function majImportBtn() {
    const b = $('#importBtn'); if (!b) return;
    try {
      const cmdTxt = String(($('#deckCmd') || {}).value || '').split(/[\n;]/).map((x) => x.trim()).filter(Boolean).join('\n');
      const txt = String(($('#deckText') || {}).value || '');
      if (!cmdTxt && !txt.trim()) { b.textContent = 'Importer'; b.classList.add('primary'); b.classList.remove('interdit'); delete b.dataset.bloque; return; }
      const ent = retirerCmdsDesListes(cmdTxt
        ? MT.Deck.parseList('Commandant\n' + cmdTxt).concat(MT.Deck.parseList(txt).map((e) => Object.assign(e, { cmd: false })))
        : MT.Deck.parseList(txt));
      let total = 0, cmd = 0;
      for (const e of ent) { if (e.comp) continue; total += (e.n || 1); if (e.cmd) cmd++; }
      if (!cmd) { // pas de commandant : deck classique, on ne bloque rien
        b.textContent = 'Importer'; b.classList.add('primary'); b.classList.remove('interdit'); delete b.dataset.bloque; return;
      }
      // 100 pile, ou davantage : seul Whtz, the Bibliophile (« aucune taille maximale de deck »)
      // autorise plus de 100, et l'import le vérifie ensuite.
      const ok = total >= 100 && total <= 200 && cmd <= 2;
      b.textContent = ok ? 'Valider' : '🚫';
      b.dataset.title = ok ? 'Importer ce deck' : `${total} cartes : il en faut 100 (99 + 1 commandant, ou 98 + 2)`;
      b.classList.toggle('interdit', !ok); b.classList.toggle('primary', ok);
      if (ok) delete b.dataset.bloque; else b.dataset.bloque = String(total);
    } catch (e) { /* parseur pas prêt : on garde le libellé actuel */ }
  }
  try { majImportBtn(); } catch (e) { /* parseur pas prêt */ }
  $('#importBtn').onclick = async () => {
    // Deux commandants peuvent être écrits sur la même ligne, séparés par un point-virgule
    const cmdText = String($('#deckCmd').value || '').split(/[\n;]/).map((x) => x.trim()).filter(Boolean).join('\n');
    const text = (cmdText ? 'Commandant\n' + cmdText + '\n\nDeck\n' : '') + $('#deckText').value;
    let name = $('#deckName').value.trim() || 'Mon deck';
    const st = $('#importStatus');
    // Liste incomplète (Commander) : la bulle affiche « Sens interdit », on ne valide pas.
    if ($('#importBtn').dataset.bloque) {
      st.className = 'status err';
      st.textContent = `Il faut 100 cartes : 99 + 1 commandant, ou 98 + 2 commandants (ta liste en compte ${$('#importBtn').dataset.bloque}).`;
      return;
    }
    // Avec un commandant saisi à part, la liste collée ne compte que comme « les autres cartes ».
    // Si une carte est aussi dans la liste, on l'en retire : elle n'existe qu'une fois, comme commandant.
    const entries = retirerCmdsDesListes(cmdText
      ? MT.Deck.parseList('Commandant\n' + cmdText).concat(MT.Deck.parseList($('#deckText').value).map((e) => Object.assign(e, { cmd: false })))
      : MT.Deck.parseList(text));
    if (!entries.length) { st.textContent = 'Aucune carte trouvée dans la liste.'; st.className = 'status err'; return; }
    $('#importBtn').disabled = true;
    st.className = 'status warn';
    try {
      const res = await MT.Deck.resolve(entries, (m) => { st.textContent = m; });
      if (!res.cards.length) throw new Error('Aucune carte reconnue.');
      // Commandant aussi présent dans la liste des 99 (export complet collé, ou nom différent
      // selon la langue avant résolution) : on le retire de la liste et on ne le compte qu'une fois.
      for (const c of res.cards.filter((x) => x.cmd)) {
        let left = c.n;
        for (const dup of res.cards.filter((x) => !x.cmd && !x.comp && x.key === c.key)) {
          if (left <= 0) break;
          const take = Math.min(dup.n, left); dup.n -= take; left -= take;
        }
      }
      res.cards = res.cards.filter((x) => x.n > 0);
      if (!deckNameTouched) {
        const cmdCard = res.cards.find((x) => x.cmd);
        if (cmdCard) {
          const cd = res.db[cmdCard.key] || {};
          const fr = frCardName(cd);
          const raw = $('#deckName').value.trim();
          const auto = !raw || /^(mon\s+)?deck$/i.test(raw) || (fr && (norm(raw) === norm(cd.name) || norm(raw) === norm(String(cd.name || '').split(' // ')[0])));
          if (auto) name = nomDeckDepuisCmds(res.cards, res.db) || name;
        }
      }
      // Le compagnon ne fait pas partie des 100 : il est rangé à part avec le deck
      const compCards = res.cards.filter((x) => x.comp);
      res.cards = res.cards.filter((x) => !x.comp);
      if (res.cards.some((x) => x.cmd) || compCards.length) {
        const chk = MT.Deck.checkCommander(res.cards, res.db, compCards);
        if (res.missing.length) chk.errors.push('Cartes introuvables : ' + res.missing.join(', ') + '.');
        if (chk.errors.length) {
          st.className = 'status err';
          st.innerHTML = '⚠ Deck Commander non valide :<br>• ' + chk.errors.map(esc).join('<br>• ');
          if (!confirm('Deck Commander non valide :\n\n• ' + chk.errors.join('\n• ') + '\n\nImporter quand même ?')) return;
        }
      }
      const author = pubN(LS.get('mt.name', '') || (me() && me().name) || 'Anonyme');
      const deck = MT.Lib.add({ name, author, text, cards: res.cards, db: res.db, comp: compCards });
      if (net && net.shareDecks) net.shareDecks([deck]);
      pickDeck(deck);
      const nCmd = deck.cards.filter((x) => x.cmd).length;
      if (!nCmd && (deck.count >= 90 || (V && V.cmdMode))) { openModal({ type: 'cmdPick', deckId: deck.id, static: true }); }
      const n = res.cards.reduce((t, e) => t + e.n, 0);
      const fr = Object.values(res.db).filter((d) => d.nameFr).length;
      st.className = res.missing.length ? 'status warn' : 'status ok';
      st.innerHTML = `Deck importé : ${n} cartes${compCards.length ? ' + 1 compagnon' : ''} (${fr}/${Object.keys(res.db).length} en français).` +
        (res.missing.length ? `<br>Introuvables : ${res.missing.map(esc).join(', ')}` : '');
      try { deckAutomation(res.db, res.cards, deck); } catch (e) { console.warn('[mtg-table] bilan automatisation', e); }
      cmdNameSeq++; clearTimeout(cmdNameT);
      $('#deckText').value = ''; $('#deckName').value = ''; $('#deckCmd').value = ''; deckNameTouched = false;
      renderDeckList();
    } catch (err) {
      st.className = 'status err'; st.textContent = 'Erreur : ' + err.message;
    } finally { $('#importBtn').disabled = false; try { majImportBtn(); } catch (e) { /* ignore */ } }
  };
  { const h2rc = $('#roomCode').closest('h2'); (h2rc || $('#roomCode')).onclick = () => copyLink(); }
  { const cb = $('#cancelBtn'); if (cb) cb.onclick = () => {
      if (isHost()) { /* la salle est fermée pour tout le monde, comme « Quitter » */ }
      const codeFerme = (net && net.code) || '';
      const enJeu = !!(V && V.phase === 'game');
      try { if (net) net.close(); } catch (e) { /* ignore */ }
      net = null; V = null;
      // On reste dans le salon : la salle est fermée, mais on ne repasse pas par l'écran de connexion.
      // Le salon fermé n'existe plus : sa sauvegarde de lobby part avec, sinon il resterait
      // une ligne « salle ouverte » impossible à rejoindre. Une partie commencée n'est jamais effacée.
      if (codeFerme && !enJeu && MT.Srv && MT.Srv.oublier) { try { MT.Srv.oublier(codeFerme); } catch (e) { /* ignore */ } }
      // ... et on l'enlève tout de suite de la liste affichée (le serveur peut encore l'annoncer un instant)
      if (codeFerme) {
        const cle = String(codeFerme).toUpperCase();
        sallesFermees.add(cle);
        setTimeout(() => { try { sallesFermees.delete(cle); } catch (e) { /* ignore */ } }, 30000);
      }
      try { lastRooms = (lastRooms || []).filter((r) => String(r.code || '').toUpperCase() !== String(codeFerme).toUpperCase()); renderRooms(lastRooms); } catch (e) { /* ignore */ }
      try { LS.set('mt.lastroom', null); } catch (e) { /* ignore */ }
      try { sessionStorage.setItem('mt.backToRoom', '1'); sessionStorage.removeItem('mt.retour'); } catch (e) { /* ignore */ }
      // Les pastilles de couleur et la bulle « joueur 2 » en attente disparaissent avec la salle
      try { fermerSeatPicks(); } catch (e) { /* ignore */ }
      try { const sb = $('#soloBox'); if (sb) sb.innerHTML = ''; } catch (e) { /* ignore */ }
      // Les sièges ajoutés (Joueur 2, 3…) appartiennent à la salle fermée : la liste des joueurs se vide
      try { const pl = $('#playerList'); if (pl) pl.innerHTML = ''; } catch (e) { /* ignore */ }
      // ... et les réglages (modes, PV, mulligans) de la salle annulée aussi
      try { const hc = $('#hostControls'); if (hc) { hc.innerHTML = ''; delete hc.dataset.built; } } catch (e) { /* ignore */ }
      try { renderRoom(); } catch (e) { /* ignore */ }
      try { syncNoRoom(); } catch (e) { /* ignore */ }
      try { renderDeckList(); } catch (e) { /* ignore */ }
      try { homeTab('create'); } catch (e) { /* ignore */ }
      try { statsTab(); } catch (e) { /* ignore */ }
      try { refreshRooms(); } catch (e) { /* réseau indisponible */ }
    }; }
  $('#homeBrand').onclick = (e) => { e.preventDefault(); leave(); };
  // « Quitter » : délégation + confirmation dans le bouton (aucune boîte de dialogue native,
  // que le navigateur peut bloquer : c'est ce qui faisait qu'un clic ne quittait pas le salon)
  let leaveArmed = 0;
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('#leaveBtn'); if (!b) return;
    e.preventDefault();
    if (leaveArmed && Date.now() - leaveArmed < 5000) {
      leaveArmed = 0; b.textContent = 'Quitter';
      // Seul CE bouton déconnecte (cookie effacé, pseudo oublié) : les autres « Quitter » de
      // l'interface ramènent simplement à l'accueil en gardant l'identité.
      let fin = null;
      try { if (MT.Srv && MT.Srv.deconnecter) fin = MT.Srv.deconnecter(); } catch (e) { /* ignore */ }
      // Laisse le temps d'effacer le cookie serveur avant de recharger l'écran de connexion
      Promise.race([Promise.resolve(fin).catch(() => {}), new Promise((r) => setTimeout(r, 700))]).then(() => leave(true));
      return;
    }
    // Libellé de confirmation, toujours court et identique depuis la salle d'attente : « Confirmer ? »
    leaveArmed = Date.now(); b.textContent = 'Confirmer ?';
    setTimeout(() => { if (leaveArmed) { leaveArmed = 0; b.textContent = 'Quitter'; } }, 5000);
  });
  // Confirmation en deux temps, dans le bouton : pas de boîte de dialogue native
  const armAt = { abandon: 0, lobby: 0, quit: 0, force: 0 };
  const ARM_MS = 8000; // délai pour confirmer au doigt (5 s était trop court sur iPhone)
  const isArmed = (k) => armAt[k] && Date.now() - armAt[k] < ARM_MS;
  // Libellé de confirmation : « Confirmer ? » quand la place le permet, « OK ? » sur écran étroit.
  // Sa largeur est réservée par le CSS (min-width) pour que la rangée de boutons ne se décale pas entre les deux appuis.
  const ARM_TXT = () => (window.innerWidth >= 1200 ? 'Confirmer ?' : 'OK ?');
  const armLabel = (k, base) => (isArmed(k) ? ARM_TXT() : base);
  const CONFIRM_MSG = {
    abandon: 'Appuie encore pour abandonner : tu perds tout de suite, les autres continuent.',
    lobby: 'Appuie encore pour revenir au salon : la partie en cours sera perdue.',
    quit: 'Appuie encore pour quitter la partie et revenir aux salles ouvertes.',
    force: 'Appuie encore : la prochaine action passera outre les règles (elle sera signalée aux autres joueurs).',
  };
  // Sur iPhone, un réaffichage complet pendant qu'un doigt est posé casse le second appui : on ne
  // touche ici qu'au libellé et à la classe des quatre boutons concernés.
  const ARM_TOP = { gForce: 'force', gAbandon: 'abandon', gQuit: 'quit' };
  function refreshArm() {
    document.querySelectorAll('#topbar [data-top]').forEach((b) => {
      const k = ARM_TOP[b.dataset.top]; if (!k) return;
      // Libellé et classe seulement sur ce bouton (aucun réaffichage de l'écran sous le doigt)
      if (isArmed(k)) { if (!b.dataset.orig) b.dataset.orig = b.innerHTML; b.classList.add('arm'); b.textContent = ARM_TXT(); }
      else if (b.dataset.orig) { b.innerHTML = b.dataset.orig; delete b.dataset.orig; b.classList.remove('arm'); }
      else b.classList.remove('arm');
    });
  }
  function confirmStep(k, fn) {
    if (isArmed(k)) { armAt[k] = 0; fn(); return; }
    armAt[k] = Date.now();
    if (V && V.phase === 'game') refreshArm();
    setTimeout(() => { if (armAt[k] && Date.now() - armAt[k] >= ARM_MS) { armAt[k] = 0; refreshArm(); } }, ARM_MS + 100);
  }
  // Ces quatre boutons demandent une confirmation sur place. Sur iPhone, le clic qui suit un
  // réaffichage n'arrive pas toujours : on traite donc aussi le doigt (pointerup), et le clic
  // est ignoré quand il l'a déjà été.
  let tapHandledAt = 0;
  // « Quitter » en partie : on quitte la table ET la salle pour revenir à l'écran d'arrivée, comme
  // à la connexion : aucune salle rejointe, onglets Créer / Rejoindre et « Salles ouvertes ».
  // La partie reste gardée sur le serveur : elle est reprenable depuis « Salles ouvertes ».
  // Fin de partie : plus de « Rejouer » ni de salon avec un gagnant ; on laisse voir le gagnant
  // un court instant, puis on quitte la salle (elle est supprimée côté serveur et local) et on
  // revient au salon. Un F5 sur l'écran de fin ne peut plus faire réapparaître la salle.
  function programmerRetourFin() {
    if (!(V && V.winner && net)) { if (finRetourT) { clearTimeout(finRetourT); finRetourT = 0; } return; }
    if (finRetourT) return;
    finRetourT = setTimeout(() => {
      finRetourT = 0;
      const nom = (V && V.players && V.players[V.winner] && V.players[V.winner].name) || '';
      quitterPartieVersSalon(true);
      if (nom) { try { toast(`🏆 ${nom} gagne la partie.`); } catch (e) { /* ignore */ } }
    }, 1800);
  }
  function quitterPartieVersSalon(finie) {
    if (!finie && V && V.winner) finie = true; // partie finie : même bouton, même nettoyage
    const codeFin = (net && net.code) || '';
    const hoteFin = !!(net && net.isHost);
    try {
      if (finie) {
        // Partie finie : l'hôte ferme et supprime la salle + sa sauvegarde ; l'invité se détache.
        if (hoteFin && net && net.forget) net.forget();
        else if (net && net.close) net.close();
      } else if (net && net.close) net.close(true);
    } catch (e) { /* ignore */ }
    if (finRetourT) { clearTimeout(finRetourT); finRetourT = 0; }
    if (finie && codeFin) {
      const cle = String(codeFin).toUpperCase();
      sallesFermees.add(cle);
      setTimeout(() => { try { sallesFermees.delete(cle); } catch (e) { /* ignore */ } }, 30000);
      try { lastRooms = (lastRooms || []).filter((r) => String(r.code || '').toUpperCase() !== cle); renderRooms(lastRooms); } catch (e) { /* ignore */ }
    }
    net = null; V = null;
    try { LS.set('mt.lastroom', null); } catch (e) { /* ignore */ }
    try { sessionStorage.removeItem('mt.joined'); } catch (e) { /* ignore */ }
    try { sessionStorage.setItem('mt.backToRoom', '1'); sessionStorage.removeItem('mt.retour'); } catch (e) { /* ignore */ }
    try { hideMenu(); } catch (e) { /* ignore */ }
    try { fermerSeatPicks(); } catch (e) { /* ignore */ }
    try { const sb = $('#soloBox'); if (sb) sb.innerHTML = ''; } catch (e) { /* ignore */ }
    try { const pl = $('#playerList'); if (pl) pl.innerHTML = ''; } catch (e) { /* ignore */ }
    try { const hc = $('#hostControls'); if (hc) { hc.innerHTML = ''; delete hc.dataset.built; } } catch (e) { /* ignore */ }
    try { const ci = $('#codeInput'); if (ci) ci.value = ''; } catch (e) { /* ignore */ }
    try { show('room'); } catch (e) { /* ignore */ }
    try { renderRoom(); } catch (e) { /* ignore */ }
    try { syncNoRoom(); } catch (e) { /* ignore */ }
    try { renderDeckList(); } catch (e) { /* ignore */ }
    try { homeTab('create'); } catch (e) { /* ignore */ }
    try { statsTab(); } catch (e) { /* ignore */ }
    try { refreshRooms(); } catch (e) { /* réseau indisponible */ }
  }
  function topConfirm(top) {
    if (top === 'gAbandon') return confirmStep('abandon', () => act({ type: 'concede' }));
    // Le bouton « Quitter » ramène à l'écran d'arrivée (salles ouvertes) : la partie reste reprenable.
    // C'est le « Quitter » de la salle d'attente qui, lui, déconnecte et revient à la page de connexion.
    if (top === 'gQuit') return confirmStep('quit', () => quitterPartieVersSalon());
    if (top === 'gForce') return confirmStep('force', () => {
      forceOn = !forceOn; manualNext = false;
      toast(forceOn ? '⚡ Forcé : les actions passent outre les règles (comme Maj maintenue). Appuie encore pour arrêter.' : 'Forçage arrêté : les règles s\'appliquent à nouveau.');
      renderGame();
    });
  }
  let tapFrom = null;
  // La roue crantée répond au posé du doigt (sur iPhone, son clic n'arrivait pas) ; le clic qui suit est ignoré.
  let moreBypass = 0;
  document.addEventListener('pointerdown', (e) => {
    tapFrom = e.pointerType === 'touch' ? { x: e.clientX, y: e.clientY } : null;
    // Les quatre boutons à confirmation réagissent dès que le doigt se pose : sur iPhone, l'appui
    // relâché était parfois perdu (défilement, geste avalé) et il fallait marteler le bouton.
    if (e.pointerType !== 'touch') return;
    const bt = e.target.closest && e.target.closest('button[data-top]');
    if (!bt) return;
    if (bt.dataset.top === 'more') { moreBypass = 1; tapHandledAt = Date.now(); bt.click(); return; }
    if (!ARM_TOP[bt.dataset.top]) return;
    tapHandledAt = Date.now();
    topConfirm(bt.dataset.top);
  }, true);
  document.addEventListener('pointerup', (e) => {
    const f = tapFrom; tapFrom = null;
    if (!f) return; // souris : le clic suffit
    if (Math.hypot(e.clientX - f.x, e.clientY - f.y) > 12) return; // c'était un glissement
    if (e.target.closest && e.target.closest('[data-solo-del]')) return; // idem au doigt
    const seat = e.target.closest && e.target.closest('[data-seat]');
    if (seat) { tapHandledAt = Date.now(); soloSwitch(seat.dataset.seat); return; } // iPhone : le clic est parfois avalé
    const b = e.target.closest && e.target.closest('button[data-top]');
    if (b && ['gAbandon', 'gLobby', 'gQuit', 'gForce'].includes(b.dataset.top)) tapHandledAt = Date.now(); // déjà traité au posé du doigt
  }, true);
  function copyLink() {
    const l = inviteLink();
    (navigator.clipboard ? navigator.clipboard.writeText(l) : Promise.reject()).then(() => toast('Lien copié : ' + l), () => prompt('Copie ce lien :', l));
  }
  // Retour à l'accueil : l'URL porte un paramètre unique, sinon le navigateur peut resservir une page
  // en cache (GitHub Pages garde le HTML dix minutes) qui recharge les anciens scripts — on revenait
  // alors sur une version périmée, avec le bandeau de mise à jour.
  function goHome() {
    try { sessionStorage.removeItem('mt.backToRoom'); } catch (e) { /* ignore */ } // on quitte vraiment : pas de retour auto
    location.replace(location.pathname + '?r=' + Date.now());
  }
  function leave(confirmed) {
    if (confirmed === false) return; // le bouton passe true après confirmation ; les autres appels quittent directement
    if (finRetourT) { clearTimeout(finRetourT); finRetourT = 0; }
    try { clearInterval(roomsTimer); } catch (e) { /* ignore */ }
    // Partie en cours : on part sans fermer la salle ni jeter la sauvegarde (on pourra la reprendre).
    // Un simple salon, lui, se referme : c'était une salle vide laissée ouverte.
    const enPartie = (() => { try { return !!(V && V.phase === 'game'); } catch (e) { return false; } })();
    try { if (MT.Live) MT.Live.detacher(); } catch (e) { /* ignore */ }
    try { if (net && net.close) net.close(enPartie); } catch (e) { /* la sortie ne doit jamais être bloquée */ }
    net = null; V = null;
    try { sessionStorage.removeItem('mt.joined'); } catch (e) { /* ignore */ }
    goHome(); // remplace l'entrée : on revient à l'accueil, sans code de salle dans l'URL
  }

  // ---------- Aucune infobulle native ----------
  // Tous les `title` sont déplacés dans `data-title` : plus de bulle grise au survol, nulle part.
  // Le surveillant attrape aussi les éléments que le jeu redessine ou dont le titre est posé après coup.
  function stripTitles(root) {
    const list = [];
    if (root.nodeType === 1 && root.hasAttribute && root.hasAttribute('title')) list.push(root);
    if (root.querySelectorAll) list.push.apply(list, root.querySelectorAll('[title]'));
    for (const el of list) { if (el.dataset.title) { el.removeAttribute('title'); continue; } el.dataset.title = el.getAttribute('title') || ''; el.removeAttribute('title'); }
  }
  stripTitles(document);
  try {
    new MutationObserver((ms) => {
      for (const m of ms) {
        if (m.type === 'attributes') { if (m.target.hasAttribute && m.target.hasAttribute('title')) stripTitles(m.target); continue; }
        for (const n of m.addedNodes) if (n.nodeType === 1) stripTitles(n);
      }
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['title'] });
  } catch (e) { /* navigateur ancien : on reste avec les bulles */ }
  // ---------- Infobulle des actions du deck (étoile, renommer, modifier, supprimer) ----------
  const dvTip = document.createElement('div');
  dvTip.id = 'dvTip'; dvTip.setAttribute('role', 'tooltip'); dvTip.hidden = true;
  document.body.appendChild(dvTip);
  let dvTipFor = null, dvTipHoldTimer = 0, dvTipHoldAt = 0;
  const dvTipBtn = (e) => (e.target && e.target.closest ? e.target.closest('.dv-acts button[data-tip], #modal .dv-mech[data-tip], #modal .dv-views button[data-tip]') : null);
  function dvTipPlace(btn) {
    const r = btn.getBoundingClientRect(), tr = dvTip.getBoundingClientRect();
    let left = r.left + r.width / 2 - tr.width / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - tr.width - 8));
    let top = r.top - tr.height - 8;
    if (top < 8) top = r.bottom + 8;
    dvTip.style.left = left + 'px'; dvTip.style.top = top + 'px';
  }
  function dvTipShow(btn) {
    const txt = btn && (btn.dataset.tip || btn.dataset.title || '');
    if (!txt) return;
    dvTipFor = btn; dvTip.textContent = txt; dvTip.hidden = false; dvTipPlace(btn);
  }
  function dvTipHide(btn) {
    if (btn && dvTipFor !== btn) return;
    dvTip.hidden = true; dvTipFor = null;
  }
  document.addEventListener('mouseover', (e) => { const b = dvTipBtn(e); if (b) dvTipShow(b); });
  document.addEventListener('mouseout', (e) => { const b = dvTipBtn(e); if (b && !(e.relatedTarget && b.contains(e.relatedTarget))) dvTipHide(b); });
  document.addEventListener('focusin', (e) => { const b = dvTipBtn(e); if (b) dvTipShow(b); });
  document.addEventListener('focusout', (e) => { const b = dvTipBtn(e); if (b) dvTipHide(b); });
  document.addEventListener('pointerdown', (e) => {
    const b = dvTipBtn(e);
    if (dvTipFor && dvTipFor !== b) dvTipHide();
    clearTimeout(dvTipHoldTimer);
    if (b && e.pointerType === 'touch') {
      dvTipHoldTimer = setTimeout(() => {
        if (!document.body.contains(b)) return;
        dvTipShow(b); dvTipHoldAt = Date.now();
      }, 450);
    }
  }, true);
  ['pointerup', 'pointercancel'].forEach((ev) => document.addEventListener(ev, () => clearTimeout(dvTipHoldTimer), true));
  document.addEventListener('click', (e) => {
    if (Date.now() - dvTipHoldAt < 1500) { e.preventDefault(); e.stopPropagation(); return; }
    if (dvTipFor) dvTipHide();
  }, true);
  // ---------- Rendu des cartes ----------
  // Illustrations personnelles : chaque joueur garde ses propres choix (stockés côté serveur
  // sous son cookie d'identité). Personne d'autre ne les reçoit ni ne peut les modifier.
  let XART = LS.get('mt.artCloudPerso', {}) || {};
  // Une illustration appartient à la CARTE (par son nom), pas à la place qu'elle occupe dans un deck :
  // Ayula doit porter la même image dans tous les decks, dans le bloc Jouer et dans les salles.
  const normNom = (s) => String(s || '').split(' // ')[0].toLowerCase().trim();
  let artNomParCle = null;
  function nomDeCle(key) {
    if (!key) return '';
    if (!artNomParCle || !artNomParCle.size) {
      artNomParCle = new Map();
      for (const dk of (MT.Lib && MT.Lib.all ? MT.Lib.all() : [])) for (const k in (dk.db || {})) { const e = dk.db[k]; if (e && e.name && !artNomParCle.has(k)) artNomParCle.set(k, e.name); }
      for (const k in XDB) { const e = XDB[k]; if (e && e.name && !artNomParCle.has(k)) artNomParCle.set(k, e.name); }
    }
    return artNomParCle.get(key) || '';
  }
  const cleArt = (key) => { const n = normNom(nomDeCle(key)); return n ? 'n:' + n : key; };
  const artCloud = (key) => (key && (XART[cleArt(key)] || XART[key])) || null;
  // Illustrations propres à un deck (perso, liées au pseudo) : { deckId: { cleArt: {img, imgBack} } }.
  // Une entrée à img vide est un choix explicite « illustration d'origine » : elle reste
  // prioritaire sur la référence pour ce deck.
  let DARTS = LS.get('mt.deckArtsPerso', {}) || {};
  function artOverrideDeck(deckId, key) {
    if (!deckId || !key) return undefined;
    const m = DARTS[deckId]; if (!m || typeof m !== 'object') return undefined;
    const ck = cleArt(key);
    if (Object.prototype.hasOwnProperty.call(m, ck)) { const a = m[ck]; return a && a.img ? a : null; }
    if (Object.prototype.hasOwnProperty.call(m, key)) { const a = m[key]; return a && a.img ? a : null; }
    return undefined;
  }
  function artEffectif(deckId, key, local) {
    const ov = artOverrideDeck(deckId, key);
    if (ov !== undefined) return ov || {};
    return artCloud(key) || (local && local[key]) || {};
  }
  function artPourDeck(deckId, key) {
    const ov = artOverrideDeck(deckId, key);
    if (ov !== undefined) return ov;
    return artCloud(key);
  }
  function contexteDeckArt() {
    if (modal && modal.type === 'deckView' && modal.deck) return modal.deck.id || '';
    if (modal && modal.type === 'myDeck') { const p = me(); return (p && p.deck && p.deck.id) || ''; }
    if (modal && modal.type === 'arts') return modal.deckId || '';
    if (V && V.phase === 'game') { const p = me(); return (p && p.deck && p.deck.id) || LS.get('mt.selDeck', '') || ''; }
    return '';
  }
  // Illustration annoncée par une salle tenue par une ancienne version (sans clé de carte) : on retrouve
  // la carte par son illustration de base, pour afficher partout la même — celle choisie sur le site.
  let artKeyByImg = null;
  function keyOfArt(img) {
    if (!img) return '';
    // l'adresse d'une même illustration varie par son paramètre de version (?1783912112) : on compare le chemin
    const sansVersion = (u) => String(u || '').split('?')[0];
    if (!artKeyByImg || !artKeyByImg.size) {
      artKeyByImg = new Map();
      const add = (k, e) => { if (!e) return; for (const u of [e.img, e.imgSmall, e.imgBack]) { const p = sansVersion(u); if (p && !artKeyByImg.has(p)) artKeyByImg.set(p, k); } };
      for (const dk of (MT.Lib && MT.Lib.all ? MT.Lib.all() : [])) { const b = dk && dk.db; if (!b) continue; for (const k in b) add(k, b[k]); }
      for (const k in XDB) add(k, XDB[k]);
    }
    return artKeyByImg.get(sansVersion(img)) || '';
  }
  // Anciennes annonces sans identifiant de deck : illustration de deck si elle est unique pour cette carte.
  function artUniqDeck(key) {
    if (!key) return '';
    const ck = cleArt(key); let img = '';
    for (const did in DARTS) {
      const m = DARTS[did]; if (!m || typeof m !== 'object') continue;
      const a = m[ck] || m[key]; if (!a || !a.img) continue;
      if (img && img !== a.img) return '';
      img = a.img;
    }
    return img;
  }
  function artResolue(k, i, deckId) {
    // Illustration choisie pour ce deck (ex. Kuja version Yu-Gi-Oh) : prioritaire sur la carte générique.
    if (k && deckId) {
      const ov = artOverrideDeck(deckId, k);
      if (ov !== undefined) return (ov && ov.img) || i || '';
    }
    const cl = k && artCloud(k); if (cl && cl.img) return cl.img;
    const k2 = k || keyOfArt(i);
    const cl2 = k2 && artCloud(k2); if (cl2 && cl2.img) return cl2.img;
    return i || '';
  }
  // Pastilles de deck du même commandant : elles suivent tout de suite le nouveau choix
  // Illustration de base d'une carte, prise dans la bibliothèque : sert quand on revient au choix par défaut
  function baseDeckArt(key) {
    try {
      for (const dk of (MT.Lib && MT.Lib.all ? MT.Lib.all() : [])) { const e = dk && dk.db && dk.db[key]; if (e && e.img) return e.img; }
    } catch (e) { /* bibliothèque pas prête */ }
    return '';
  }
  function refreshDeckArt(key, img, avant, deckId) {
    if (!key) return;
    // « Illustration par défaut » : on remet celle de la carte, jamais la pastille vide (le 🃏 du repli)
    const cible = img || baseDeckArt(key) || '';
    if (!cible) return;
    // Partout ailleurs la pastille ne porte que l'illustration (salles ouvertes, aperçus) : on la retrouve
    // par son ancienne adresse. Quand le choix vient d'un deck, les autres decks peuvent avoir leur
    // propre illustration : on laisse renderDeckList / renderGame les recalculer.
    if (avant && img && !deckId) {
      document.querySelectorAll('[data-zimg]').forEach((el) => {
        if (el.dataset.zimg !== avant) return;
        el.dataset.zimg = img;
        const im = el.querySelector('img'); if (im) im.src = img;
      });
    }
    // Les pastilles portent la clé de leur commandant : pas besoin de retrouver le deck dans la bibliothèque
    // (les decks annoncés sans fiche locale n'y sont pas forcément).
    const nomCard = normNom(nomDeCle(key));
    const btns = [...document.querySelectorAll('[data-cmdkey]')].filter((b) => (b.dataset.cmdkey === key
      || (nomCard && normNom(nomDeCle(b.dataset.cmdkey)) === nomCard))
      && (!deckId || !b.dataset.deck || b.dataset.deck === deckId));
    for (const b of btns) {
      b.classList.remove('none');
      const im = b.querySelector('img');
      if (im) im.src = cible; else b.innerHTML = `<img src="${esc(cible)}" alt="" loading="lazy">`;
    }
  }
  // File d'attente des illustrations en cours d'envoi : un choix est enregistré côté serveur DES que
  // la flèche/le clic est fait. Si l'envoi échoue (coupure, redéploiement, cookie pas encore posé) ou
  // n'est pas encore terminé quand le sondage /api/arts répond, on garde le choix local et on le
  // renvoie : le serveur (ancien) ne doit jamais écraser un choix récent non encore enregistré.
  const PENDING_ARTS = 'mt.artsPending';
  const artsPending = () => { const p = LS.get(PENDING_ARTS, {}); return p && typeof p === 'object' && !Array.isArray(p) ? p : {}; };
  let artsEnvoiEnCours = false, artsRetryT = null;
  function planifierArtsPending(delai) {
    if (artsRetryT) return;
    artsRetryT = setTimeout(() => { artsRetryT = null; viderArtsPending(); }, delai == null ? 4000 : delai);
  }
  async function viderArtsPending() {
    if (artsEnvoiEnCours) return;
    artsEnvoiEnCours = true;
    try {
      while (true) {
        const p = artsPending(); const pk = Object.keys(p)[0];
        if (!pk) break;
        const cur = p[pk] || {};
        const baseId = cur.canon || (pk.includes('|') ? pk.slice(pk.indexOf('|') + 1) : pk);
        const deckId = cur.deckId || '';
        const img = cur.img || '', imgBack = cur.imgBack || '', raw = cur.key || baseId;
        const envois = [{ key: baseId, img, imgBack, ...(deckId ? { deckId } : {}) }];
        // L'ancienne référence par identifiant de carte (UUID) suit aussi, mais ne touche
        // jamais l'illustration propre au deck.
        if (raw && raw !== baseId) envois.push({ key: raw, img, imgBack });
        const corps = envois.length > 1 ? { arts: envois } : envois[0];
        const envoyer = () => fetch('/api/arts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
        let r = null;
        try { r = await envoyer(); } catch (err) { r = null; }
        // Pseudo tout juste saisi sur un appareil vierge : le cookie d'identité n'est pas encore posé,
        // on le crée puis on renvoie le choix pour qu'il suive bien le pseudo.
        if (r && r.status === 401 && MT.Srv && LS.get('mt.name')) {
          try { await MT.Srv.garderProfil(LS.get('mt.name'), LS.get('mt.accent', '') || ''); } catch (err) { /* ignore */ }
          try { r = await envoyer(); } catch (err) { r = null; }
        }
        if (!r || !r.ok) { planifierArtsPending(4000); break; }
        const ap = artsPending(); const now = ap[pk];
        if (now && (now.canon || baseId) === baseId && (now.key || baseId) === raw
          && (now.deckId || '') === deckId
          && (now.img || '') === img && (now.imgBack || '') === imgBack) {
          delete ap[pk]; LS.set(PENDING_ARTS, ap);
        }
      }
    } catch (err) { planifierArtsPending(4000); }
    finally { artsEnvoiEnCours = false; }
  }
  function pushArt(key, img, imgBack, deckId) {
    if (!key) return;
    artKeyByImg = null; // l'index image -> carte n'est plus à jour
    const id = cleArt(key); // la carte : tous ses emplacements suivent
    const avant = (XART[id] || XART[key] || {}).img || '';
    // Le choix vaut pour la référence personnelle (tous les decks sans choix propre suivent)…
    if (img) { XART[id] = { img, imgBack: imgBack || null }; XART[key] = { img, imgBack: imgBack || null }; }
    else { delete XART[id]; delete XART[key]; }
    LS.set('mt.artCloudPerso', XART);
    // …et ce deck garde son propre choix, y compris le retour explicite à l'illustration d'origine.
    if (deckId) {
      const dm = DARTS[deckId] || (DARTS[deckId] = {});
      dm[id] = img ? { img, imgBack: imgBack || null } : { img: '', imgBack: null };
      LS.set('mt.deckArtsPerso', DARTS);
    }
    // Mis en file AVANT tout rendu : même si un rendu/sondage part tout de suite, le choix reste prioritaire.
    const pk = (deckId ? deckId + '|' : '') + id;
    const ap0 = artsPending(); ap0[pk] = { canon: id, key, deckId: deckId || '', img: img || '', imgBack: imgBack || '' }; LS.set(PENDING_ARTS, ap0);
    refreshDeckArt(key, img, avant, deckId);
    // les deux autres blocs : bibliothèque des decks, sièges du salon, salles ouvertes
    try { renderDeckList(); } catch (e) { /* pas encore dessinée */ }
    try { if (V && V.order) renderGame(); } catch (e) { /* pas de partie */ }
    try { if ($('#roomsList') && !$('#room').hidden) renderRooms(lastRooms); } catch (e) { /* liste fermée */ }
    try { if (net && net.announceNow) net.announceNow(); } catch (e) { /* salle pas encore ouverte */ }
    viderArtsPending();
  }
  let artCloudAt = 0;
  function loadArtsCloud(force) {
    if (!force && Date.now() - artCloudAt < 15000) return;
    artCloudAt = Date.now();
    try {
      fetch('/api/arts').then((r) => r.json()).then((j) => {
        if (j && j.ok && j.arts) {
          const lie = !j.anonyme; // pas encore de cookie : on ne touche ni au cache personnel ni à la migration
          // Les choix encore en cours d'envoi (ou dont l'envoi a échoué) sont superposés à la réponse
          // du serveur : ils sont plus récents et ne doivent jamais être écrasés par l'ancienne version.
          const deckSrv = {};
          for (const did in (j.deckArts || {})) {
            const src = j.deckArts[did]; if (!src || typeof src !== 'object') continue;
            deckSrv[did] = Object.assign({}, src);
          }
          const pend = artsPending();
          for (const pk in pend) {
            const e = pend[pk]; if (!e) continue;
            const baseId = e.canon || (pk.includes('|') ? pk.slice(pk.indexOf('|') + 1) : pk);
            if (e.deckId) {
              const dm = deckSrv[e.deckId] || (deckSrv[e.deckId] = {});
              dm[baseId] = e.img ? { img: e.img, imgBack: e.imgBack || null } : { img: '', imgBack: null };
            }
          }
          if (!lie) {
            // Sans identité, seules les illustrations publiques des decks sont appliquées.
            const deckChangeAnon = Object.keys(Object.assign({}, DARTS, deckSrv)).some((did) => JSON.stringify(DARTS[did]) !== JSON.stringify(deckSrv[did]));
            DARTS = deckSrv; LS.set('mt.deckArtsPerso', DARTS);
            if (deckChangeAnon) {
              try { renderDeckList(); } catch (e) { /* pas encore dessinée */ }
              try { if (V && V.order) renderGame(); } catch (e) { /* pas de partie */ }
              try { if ($('#roomsList') && !$('#room').hidden) renderRooms(lastRooms); } catch (e) { /* liste fermée */ }
              try { refreshHoverPreview(); } catch (e) { /* pas d'aperçu ouvert */ }
            }
            return;
          }
          const artsSrv = Object.assign({}, j.arts || {});
          for (const pk in pend) {
            const e = pend[pk]; if (!e) continue;
            const baseId = e.canon || (pk.includes('|') ? pk.slice(pk.indexOf('|') + 1) : pk);
            if (e.img) {
              artsSrv[baseId] = { img: e.img, imgBack: e.imgBack || null };
              if (e.key && e.key !== baseId) artsSrv[e.key] = { img: e.img, imgBack: e.imgBack || null };
            } else { delete artsSrv[baseId]; if (e.key) delete artsSrv[e.key]; }
          }
          // Uniquement MES illustrations personnelles, rattachées à mon pseudo (le serveur filtre
          // sur le cookie mtg_uid) : les choix d'un autre joueur ne changent jamais ce que je vois.
          const change = Object.keys(Object.assign({}, XART, artsSrv)).some((k) => JSON.stringify(XART[k]) !== JSON.stringify(artsSrv[k]));
          XART = Object.assign({}, artsSrv); LS.set('mt.artCloudPerso', XART);
          const deckChange = Object.keys(Object.assign({}, DARTS, deckSrv)).some((did) => JSON.stringify(DARTS[did]) !== JSON.stringify(deckSrv[did]));
          DARTS = deckSrv; LS.set('mt.deckArtsPerso', DARTS);
          // Le serveur fait foi pour mes choix personnels (même pseudo, autre appareil) : on aligne
          // aussi le choix local « mt.arts » pour que la partie en cours et l'accueil suivent.
          // (Les choix en attente d'envoi sont déjà dans artsSrv ci-dessus.)
          const locAvant = LS.get('mt.arts', {}) || {};
          const locSrv = {};
          for (const k in artsSrv) {
            if (k.slice(0, 2) === 'n:') continue;
            const a = artsSrv[k]; if (a && a.img) locSrv[k] = { img: a.img, imgBack: a.imgBack || null };
          }
          let locChanged = false;
          // Comparaison par carte (l'ordre des clés ne compte pas) : évite un faux changement à chaque sondage
          const memeArts = (a, b) => {
            const ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
            return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k].img === b[k].img && (a[k].imgBack || null) === (b[k].imgBack || null));
          };
          if (LS.get('mt.artsPersoPushed', false)) {
            if (!memeArts(locAvant, locSrv)) { LS.set('mt.arts', locSrv); locChanged = true; }
          } else {
            const fusion = Object.assign({}, locAvant, locSrv);
            if (!memeArts(fusion, locAvant)) { LS.set('mt.arts', fusion); locChanged = true; }
          }
          // Choix enregistrés par clé de carte (avant cette version) : recopiés sur l'identifiant de la
          // carte, pour qu'Ayula ait la même illustration dans tous les decks d'un coup.
          try {
            const migre = [];
            for (const k of Object.keys(XART)) {
              if (k.slice(0, 2) === 'n:') continue;
              const n = normNom(nomDeCle(k)); if (!n) continue;
              const id = 'n:' + n;
              if (XART[id] && XART[id].img) continue;
              if (XART[k] && XART[k].img) { XART[id] = XART[k]; migre.push({ key: id, img: XART[k].img, imgBack: XART[k].imgBack || '' }); }
            }
            if (migre.length) {
              LS.set('mt.artCloudPerso', XART);
              fetch('/api/arts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ arts: migre }) }).catch(() => {});
              try { renderDeckList(); } catch (e) { /* pas encore dessinée */ }
            }
          } catch (e) { /* migration sans effet */ }
          if (change || locChanged || deckChange) {
            try { renderDeckList(); } catch (e) { /* pas encore dessinée */ }
            try { if (V && V.order) renderGame(); } catch (e) { /* pas de partie */ }
            try { if ($('#roomsList') && !$('#room').hidden) renderRooms(lastRooms); } catch (e) { /* liste fermée */ }
            // La carte survolée au moment du re-rendu est un nouveau nœud : sans ça, la grande
            // illustration ouverte gardait l'ancienne image jusqu'à ce que la souris quitte la carte.
            try { refreshHoverPreview(); } catch (e) { /* pas d'aperçu ouvert */ }
            // Partie en cours : mes cartes suivent le choix retrouvé depuis mon pseudo.
            if ((locChanged || deckChange) && V && V.phase === 'game' && me()) {
              try { act({ type: 'setArts', arts: artsPourPartie(), replace: true }); } catch (e) { /* pas de réseau */ }
            }
          }
          // Les illustrations choisies avant cette version n'existaient que dans ce navigateur :
          // on les enregistre une fois dans MES illustrations personnelles, en un seul envoi.
          if (!LS.get('mt.artsPersoPushed', false)) {
            const loc = LS.get('mt.arts', {}) || {};
            const manque = Object.keys(loc).filter((k) => loc[k] && loc[k].img && !(artsSrv[k] && artsSrv[k].img))
              .map((k) => ({ key: k, img: loc[k].img, imgBack: loc[k].imgBack || '' }));
            if (manque.length) {
              try {
                fetch('/api/arts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ arts: manque }) })
                  .then((r) => r.json()).then((r) => { if (r && r.ok) LS.set('mt.artsPersoPushed', true); }).catch(() => {});
              } catch (e) { /* rien */ }
            } else LS.set('mt.artsPersoPushed', true);
          }
          // Réessaie les choix qui n'avaient pas encore atteint le serveur (coupure, redéploiement…).
          viderArtsPending();
        }
      }).catch(() => {});
    } catch (e) { /* vieux serveur : on garde le cache local */ }
  }
  // Mon choix personnel (artCloud, mis à jour tout de suite) passe avant l'état de la partie,
  // qui peut arriver un court instant après : la carte et son aperçu ne montrent jamais deux images.
  // En partie ou dans un deck ouvert, l'illustration propre au deck passe avant la référence.
  const artOf = (pid, key) => {
    const p = V && V.players[pid];
    // L'état de la partie porte l'illustration envoyée par le PROPRIÉTAIRE de la carte : elle est
    // la même pour tout le monde (ex. Jambières d'éclair de Kuja en Yugi-Oh, même vu du siège J2).
    if (p && p.arts && p.arts[key]) return p.arts[key];
    // Illustrations propres au deck du propriétaire (publiques, table user_deck_arts) : les mêmes
    // pour tous les sièges même si le propriétaire n'a pas encore envoyé ses illustrations
    // (siège local adverse du mode 2 joueurs sur un écran, adversaire dont le client n'a rien poussé).
    const dkAutre = p && p.deck && p.deck.id;
    if (dkAutre && dkAutre !== contexteDeckArt()) {
      const ovD = artOverrideDeck(dkAutre, key);
      if (ovD !== undefined) { if (ovD) return ovD; return null; }
    }
    const mien = !pid || pid === PID;
    // Mes illustrations de deck/référence ne s'appliquent qu'à MES cartes, jamais à celles d'un autre joueur.
    if (mien) {
      const ov = artOverrideDeck(contexteDeckArt(), key);
      if (ov !== undefined) { if (ov) return ov; }
      else { const cl = artCloud(key); if (cl) return cl; }
    }
    return null;
  };
  // Table des illustrations effectives du deck en cours de partie (clé = identifiant de carte du deck).
  function artsPourPartie(deckId) {
    const dkId = deckId || contexteDeckArt();
    const map = {};
    const p = me();
    let cards = (p && p.deck && p.deck.cards) || [];
    if (!cards.length && dkId && MT.Lib && MT.Lib.get) { const lib = MT.Lib.get(dkId); cards = (lib && lib.cards) || []; }
    for (const e of cards) {
      if (!e || !e.key) continue;
      const a = artPourDeck(dkId, e.key);
      if (a && a.img) map[e.key] = { img: a.img, imgBack: a.imgBack || null };
    }
    // Jetons et cartes d'aide : leur clé tok:… ne figure pas dans la liste du deck, mais l'adversaire
    // doit voir le même visuel que le propriétaire (les cartes voyageant dans p.arts, pas l'image locale).
    const clesTok = new Set();
    const parDeck = DARTS[dkId];
    if (parDeck && typeof parDeck === 'object') for (const k in parDeck) if (k.startsWith('tok:')) clesTok.add(k);
    for (const k in XART) if (k.startsWith('tok:')) clesTok.add(k);
    for (const k of clesTok) {
      const a = artPourDeck(dkId, k);
      if (a && a.img) map[k] = { img: a.img, imgBack: a.imgBack || null };
    }
    return map;
  }
  MT.artsPourPartie = artsPourPartie; // contrôle (navigateur) des illustrations envoyées aux autres joueurs
  MT.artOfKey = (key, deckId) => artPourDeck(deckId || contexteDeckArt(), key); // lu par net.js pour l'annonce des salles
  MT.backOf = backOf; // règle du verso (contrôlable depuis la console)
  // ---------- Modification d'un de ses decks (fenêtre « Deck ») ----------
  function deckEditSave(patch) {
    if (!modal || modal.type !== 'deckView') return;
    const avant = MT.Lib.get(modal.deck.id);
    const nd = MT.Lib.update(modal.deck.id, patch);
    if (!nd) { toast('Impossible de modifier ce deck.'); return; }
    if (patch && patch.name && avant && avant.name !== nd.name) {
      // Historique local de cet appareil (utilisé sans serveur) : même fusion que côté serveur.
      try {
        const auteur = String(avant.author || '').trim();
        const hist = LS.get('mt.hist', []);
        let change = false;
        if (auteur) for (const h of hist) {
          if (h && h.d && h.d[auteur] === avant.name) { h.d[auteur] = nd.name; change = true; }
        }
        if (change) LS.set('mt.hist', hist);
      } catch (e) { /* jamais bloquant */ }
      // Le serveur fusionne les parties du même auteur à la réception du deck : recharger les stats ensuite.
      setTimeout(() => { if (MT.StatsSrv && typeof MT.StatsSrv.load === 'function') MT.StatsSrv.load().catch(() => {}); }, 800);
    }
    if (net && net.shareDecks) net.shareDecks([nd]);
    modal.deck = nd; renderModal();
  }
  async function deckEditAdd() {
    const inp = $('#dvAdd'); const st = $('#dvAddSt'); const name = inp && inp.value.trim(); if (!name) return;
    const asCmd = (($('#dvAddMode') || {}).value || 'main') === 'cmd';
    st.textContent = 'Recherche…';
    try {
      const res = await MT.Deck.resolve([{ n: 1, name, cmd: asCmd }], (m) => { st.textContent = m; });
      if (!res.cards.length) { st.textContent = `« ${name} » introuvable.`; return; }
      const add = res.cards[0]; const d = res.db[add.key] || {}; const nm = d.nameFr || d.name || name;
      const cards = modal.deck.cards.map((x) => Object.assign({}, x));
      if (asCmd) {
        if (cards.some((x) => x.key === add.key && x.cmd)) { st.textContent = `${nm} est déjà le commandant.`; return; }
        const okCmd = (/Legendary/.test(d.type || '') && (/Creature/.test(d.type || '') || (/Vehicle|Spacecraft/.test(d.type || '') && d.power != null))) || /can be your commander/i.test(d.text || '');
        if (!okCmd) { st.textContent = `${nm} ne peut pas être commandant.`; return; }
        // « comme commandant » remplace le commandant actuel : il repasse au deck principal.
        cards.forEach((x) => { if (x.cmd) x.cmd = false; });
        const exMain = cards.find((x) => x.key === add.key && !x.cmd);
        if (exMain) { exMain.n--; if (exMain.n <= 0) cards.splice(cards.indexOf(exMain), 1); }
        cards.push({ key: add.key, n: 1, cmd: true });
        modal.focusAdd = true;
        deckEditSave({ cards, db: Object.assign({}, modal.deck.db, res.db) });
        toast(`${nm} est maintenant le commandant.`);
        return;
      }
      const ex = cards.find((x) => x.key === add.key && !x.cmd);
      const many = /\bBasic\b/.test(d.type || '') || /any number of cards named/i.test(d.text || '');
      if (cards.some((x) => x.key === add.key) && !many) { st.textContent = `${nm} est déjà dans le deck (un seul exemplaire).`; return; }
      if (ex) ex.n++; else cards.push({ key: add.key, n: 1, cmd: false });
      modal.focusAdd = true;
      deckEditSave({ cards, db: Object.assign({}, modal.deck.db, res.db) });
      toast(`${nm} ajouté(e).`);
    } catch (err) { st.textContent = 'Erreur : ' + err.message; }
  }
  function openArts(key, back, deckId) {
    if (!deckId) {
      if (back && back.type === 'deckView' && back.deck) deckId = back.deck.id || '';
      else if (back && back.type === 'myDeck') { const p = me(); deckId = (p && p.deck && p.deck.id) || ''; }
    }
    openModal({ type: 'arts', key, static: true, back, deckId: deckId || '' });
    MT.Deck.prints(key).then((list) => { if (modal && modal.type === 'arts' && modal.key === key) { modal.list = list; renderModal(); } })
      .catch(() => { toast('Impossible de charger les illustrations (connexion à Scryfall ?).'); });
  }
  // Jeton sans illustration en base : Scryfall fournit l'image du jeton par son nom anglais (Treasure, Clue, Soldier…)
  function tokArt(c, d) {
    if (!c || !(c.token || c.isToken) || !d || d.img || !d.name) return '';
    return `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(String(d.name))}&format=image&version=normal`;
  }
  function faceHTML(c, d, where) {
    if (c.hidden || !d) return '<div class="back"></div>';
    const art = artOf(c.owner, c.key);
    const img = c.back || c.mdfcB ? (backOf(d, art) || d.img) : ((art && art.img) || d.img || tokArt(c, d));
    // En partie, les illustrations doivent être peintes tout de suite : sur iOS Safari,
    // `loading="lazy"` dans la main (conteneur à défilement horizontal) faisait disparaître
    // puis réapparaître les cartes par intermittence. Seules les grandes grilles hors partie
    // (recherche, bibliothèque) gardent le chargement différé.
    const lazy = where === 'grid' ? ' loading="lazy"' : '';
    if (img) return `<img src="${esc(img)}" alt="${esc(d.nameFr || d.name)}"${lazy} draggable="false">`;
    return `<div class="tcard"><b>${esc(d.nameFr || d.name)}</b><span class="tt">${esc(d.typeFr || d.type || '')}</span><span>${manaTxt(d.textFr || d.text || '')}</span><span class="pt">${d.power != null ? esc(d.power + '/' + d.toughness) : ''}</span></div>`;
  }
  // Noms de marqueurs en français (le moteur les garde en anglais, comme Forge)
  // Émoji affiché sur la carte à la place du nom du marqueur (le nom reste dans l'infobulle)
  const CTR_EMO = { chorus: '🩷', charge: '⚡', oil: '🛢️', stun: '💫', shield: '🛡️', lore: '📖', quest: '🗺️', time: '⌛',
    ki: '🌀', experience: '✨', level: '⬆️', loyalty: '🛡️', poison: '☠️', finality: '💀', depletion: '🪫', age: '🕰️',
    corpse: '🧟', blood: '🩸', gold: '🪙', treasure: '💰', vitality: '💚', brick: '🧱', page: '📄', fuse: '🧨',
    flood: '💧', mining: '⛏️', wish: '🌟', ice: '❄️', feather: '🪶', sleep: '😴', study: '📚', stash: '📦', echo: '🔁',
    hoard: '💎', plague: '🦠', shell: '🐚', spore: '🍄', divinity: '✨', ember: '🔥', soul: '👻', pin: '📌',
    judgment: '⚖️', magnet: '🧲', omen: '🔮', corpse_counter: '🧟' };
  const CTR_FR = { chorus: 'chœur', chorus_counter: 'chœur', charge: 'charge', oil: 'huile', stun: 'commotion', shield: 'bouclier',
    lore: 'savoir', quest: 'quête', time: 'temps', ki: 'ki', experience: 'expérience', level: 'niveau', loyalty: 'loyauté',
    poison: 'poison', suspekt: 'suspect', finality: 'finitude', depletion: 'épuisement', age: 'âge', fade: 'déclin',
    corpse: 'cadavre', blood: 'sang', gold: 'or', treasure: 'trésor', vitality: 'vitalité', brick: 'brique', page: 'page', slumber: 'sommeil' };
  // Corrections manuelles visibles sur la carte : F/E réglée, types changés, mots-clés accordés, phasage
  function corrBadge(c) {
    const m = [];
    if (c.setP != null || c.setT != null) m.push(`⚖ ${c.setP != null ? c.setP : '?'}/${c.setT != null ? c.setT : '?'}`);
    if (c.anim && c.anim.types) m.push('🧩 ' + c.anim.types);
    const kw = Object.keys(c.kwTemp || {});
    for (const k of Object.keys(c.permKw || {})) if (!kw.includes(k)) kw.push(k);
    if (kw.length) m.push('🏷 ' + kw.length);
    if (c.phased) m.push('👻 phasé');
    if (!m.length) return '';
    return `<div class="corrbadge" title="${esc(m.join(' · '))}">${esc(m.join(' · '))}</div>`;
  }
  function countersHTML(c, ro) {
    const ct = c.counters || {};
    const plus = Number(ct['+1/+1'] || 0), minus = Number(ct['-1/-1'] || 0);
    const ks = Object.keys(ct).filter((k) => k !== '+1/+1' && k !== '-1/-1');
    // +X/+X et −X/−X : masqués sur les cartes du plateau (voir CSS .bfin), visibles dans l'aperçu.
    const pm = (plus ? `<span class="ctr p"${ro ? '' : ' data-ctr="+1/+1"'} title="Marqueurs +1/+1 — clic : +1, clic droit : −1">+${plus}/+${plus}</span>` : '')
      + (minus ? `<span class="ctr m"${ro ? '' : ' data-ctr="-1/-1"'} title="Marqueurs -1/-1 — clic : +1, clic droit : −1">−${minus}/−${minus}</span>` : '');
    if (!ks.length && !pm) return '';
    return '<div class="counters">' + pm + ks.map((k) => {
      const n = c.counters[k];
      const isLoy = k === 'loyalty' || k === 'loyauté';
      const cls = k === '+1/+1' ? 'p' : k === '-1/-1' ? 'm' : '';
      const emo = CTR_EMO[k];
      const label = k === '+1/+1' ? `+${n}/+${n}` : k === '-1/-1' ? `-${n}/-${n}` : emo ? `${emo} ${n}` : `${esc(CTR_FR[k] || k)} ${n}`;
      // Marqueur « réserve » (Tinybones) : rappelle la règle, c'est le seul marqueur qui autorise à jouer une carte
      const ttl = isLoy
        ? `${esc(CTR_FR[k] || k)} : ${n} — modifiable uniquement par les capacités de loyauté`
        : k === 'stash'
        ? `réserve : ${n} — cette carte peut être jouée depuis l’exil, mais seulement pendant ton tour`
        : `${esc(CTR_FR[k] || k)} : ${n} — clic : +1 · clic droit : −1`;
      if (ro) return `<span class="ctr ${cls}" title="${ttl}">${label}</span>`;
      if (isLoy) return `<span class="ctr ${cls}" title="${ttl}">${label}</span>`;
      return `<span class="ctr ${cls}" data-ctr="${esc(k)}" title="${ttl}">${label}</span>`;
    }).join('') + '</div>';
  }
  // Position affichée d'un permanent :
  //  - plateaux adverses affichés à l'envers (terrains en haut, créatures en bas, face à toi) ;
  //  - pendant un combat, les attaquants passent en première ligne et les bloqueurs se placent en face.
  let combatPos = null, combatPosKey = '';
  const blocksOf = (cb, bid) => (cb && cb.blockers[bid] ? [cb.blockers[bid], ...((cb.extra || {})[bid] || [])] : []);
  // Pendant un combat, on ne déplace plus les permanents : le plateau reste stable.
  // Les attaquants sont signalés par le liseré et la flèche ; les bloqueurs par leur liseré.
  const COMBAT_REFLOW = false;
  function computeCombatPos() {
    if (!COMBAT_REFLOW) { combatPosKey = ''; return (combatPos = null); }
    const cb = V.combat; if (!cb || !cb.attackers) { combatPosKey = ''; return (combatPos = null); }
    const key = JSON.stringify([cb.attackers, cb.blockers, cb.extra]);
    if (key === combatPosKey) return combatPos;
    combatPosKey = key; combatPos = null;
    const atk = Object.keys(cb.attackers).filter((id) => V.cards[id]);
    if (!atk.length) return null;
    atk.sort((a, b) => (V.cards[a].x || 0) - (V.cards[b].x || 0));
    const pos = {};
    const step = Math.min(0.13, 0.88 / atk.length), start = Math.max(0.01, 0.5 - (step * atk.length) / 2);
    atk.forEach((id, i) => { pos[id] = start + i * step; });
    const per = {};
    for (const bid of Object.keys(cb.blockers || {})) {
      const aid = cb.blockers[bid]; if (pos[aid] == null || !V.cards[bid]) continue;
      const j = per[aid] = (per[aid] || 0) + 1;
      pos[bid] = Math.min(0.9, pos[aid] + (j - 1) * 0.04);
    }
    combatPos = pos;
    return pos;
  }
  // ly = distance depuis le bord « avant » du plateau (celui qui fait face à l'adversaire), 0 → 1.
  // ── Disposition locale des plateaux : aucune carte ne se superpose ──────────────────
  // Le moteur range avec la taille du plateau de SON propriétaire. Sur un autre écran (plateau
  // adverse plus petit, autre format de fenêtre) les rangées se chevauchaient. On recalcule donc
  // la disposition ici, à partir de la taille RÉELLE du plateau affiché, et on réduit les cartes
  // s'il n'y a pas la place. Réglage : ⚙ « Tri automatique des plateaux » (actif par défaut).
  const CARD_AR = 1.396;   // hauteur / largeur d'une carte
  let autoSortOn = LS.get('mt.autoSort', true);   // ⚙ « Tri automatique des plateaux »
  let zoomOf = {};        // pid -> zoom de CE plateau (pincement à deux doigts)
  let LOC = {};            // pid -> { cw, pos: { id -> { x, ly } } }
  let locPending = 0;      // une mesure manquait : on redessine juste après (jamais plus de 2 fois)

  // ---------- Donjons : jeton de salle sur le plateau ----------
  // Cartes françaises haute résolution des quatre donjons ; la salle où se trouve le joueur
  // est encadrée sur la carte, à sa couleur (même encadré sur le plateau et au zoom).
  // boxes : [gauche, haut, largeur, hauteur] en fraction de la carte, dans l'ordre des salles.
  const DGN_VIS = {
    phandelver: { img: 'img/arts/donjon-phandelver-fr.webp',
      labels: ['Portail du donjon', 'Nuée d’insectes', 'Buryura, arachnide géante', 'Volonté de guérir', 'Ténacité', 'Soif de sang', 'Après la trahison'],
      boxes: [[0.0907, 0.1452, 0.828, 0.1005], [0.0907, 0.2576, 0.4007, 0.1786], [0.508, 0.2576, 0.4107, 0.1786], [0.0907, 0.4481, 0.2407, 0.2548], [0.348, 0.4481, 0.3033, 0.2548], [0.668, 0.4481, 0.2507, 0.2548], [0.0907, 0.7148, 0.828, 0.1395]] },
    madmage: { img: 'img/arts/donjon-madmage-fr.webp',
      labels: ['Portail maudit', 'Grotte inquiétante', 'Chacals du donjon', 'Armée des Hauts Orques', 'Salle du trône', 'Conseil orque', 'Soldats de l’ombre', 'Kargalgan, chef des Hauts Orques', 'Extraction de l’ombre'],
      boxes: [[0.0907, 0.1452, 0.828, 0.0619], [0.0907, 0.22, 0.828, 0.0624], [0.0907, 0.2967, 0.4007, 0.1395], [0.508, 0.2967, 0.4107, 0.1395], [0.0907, 0.451, 0.828, 0.0567], [0.0907, 0.5262, 0.4007, 0.1362], [0.508, 0.5262, 0.4107, 0.1362], [0.0907, 0.68, 0.828, 0.0595], [0.0907, 0.7538, 0.828, 0.099]] },
    tomb: { img: 'img/arts/donjon-tomb-fr.webp',
      labels: ['Île de Jeju', 'Entrée de la fourmilière', 'Périmètre sécurisé', 'Chambre de la reine des fourmis', '« Es-tu le roi des humains ? »'],
      boxes: [[0.0907, 0.1452, 0.828, 0.1386], [0.0907, 0.2957, 0.4007, 0.1771], [0.508, 0.2957, 0.4107, 0.369], [0.0907, 0.4862, 0.4007, 0.1786], [0.0907, 0.6767, 0.828, 0.1776]] },
    undercity: { img: 'img/arts/donjon-undercity-fr.webp',
      labels: ['Porte du château des démons', 'Cité en flammes', 'Labyrinthe maudit', 'Ruines du désespoir', 'Trône ardent', 'Terres putréfiées', 'Manoir Radiru', 'Cathédrale obscure', '100e étage'],
      boxes: [[0.0907, 0.1452, 0.828, 0.1005], [0.0907, 0.2576, 0.4007, 0.1452], [0.508, 0.2576, 0.4107, 0.1452], [0.0907, 0.41, 0.2407, 0.1405], [0.348, 0.41, 0.3033, 0.1405], [0.668, 0.41, 0.2507, 0.1405], [0.0907, 0.5624, 0.4007, 0.1405], [0.508, 0.5624, 0.4107, 0.1405], [0.0907, 0.7157, 0.828, 0.1276]] },
  };
  // Version de l'application ajoutée aux images de donjon : un nouveau build recharge les cartes sans vider le cache.
  const DGN_VER = (() => { try { const sc = [...document.querySelectorAll('script[src*="app.js"]')].pop(); return (sc && /\?v=([0-9A-Za-z._-]+)/.exec(sc.src) || [])[1] || ''; } catch (e) { return ''; } })();
  function dgnDefOf(key) {
    try { const D = MT.Rules && MT.Rules.dungeons; return (D && D[key]) || null; } catch (e) { return null; }
  }
  // Jeton posé sur le plateau du joueur qui est dans un donjon : la carte officielle du donjon
  // avec la salle courante encadrée à la couleur du joueur (pareil au zoom).
  function dgnInfos(pid) {
    const p = V && V.players && V.players[pid]; const dg = p && p.dungeon;
    if (!p || !dg) return null;
    const def = dgnDefOf(dg.key);
    const idx = def ? Math.max(0, Math.min(def.rooms.length - 1, dg.room | 0)) : 0;
    const r = def && def.rooms[idx];
    const col = pcol(pid) || p.color || '#c9ced4';
    const vis = DGN_VIS[dg.key] || null;
    const label = (vis && vis.labels && vis.labels[idx]) || (r && r.n) || dg.roomName || dg.name || 'Donjon';
    const box = vis && vis.boxes && vis.boxes[idx] ? vis.boxes[idx] : null;
    return { p, dg, def, idx, r, col, img: vis ? vis.img + (DGN_VER ? '?v=' + encodeURIComponent(DGN_VER) : '') : '', label, box };
  }
  function dgnFrameHTML(box) {
    if (!box) return '';
    return `<i class="dgn-frame" style="left:${box[0] * 100}%;top:${box[1] * 100}%;width:${box[2] * 100}%;height:${box[3] * 100}%"></i>`;
  }
  function dgnCardHTML(pid) {
    const I = dgnInfos(pid); if (!I) return '';
    return `<div class="dgncard" data-dgn-pid="${esc(pid)}" data-dgn-key="${esc(I.dg.key || '')}" style="--mk:${esc(I.col)}"><img src="${esc(I.img)}" alt="${esc(I.label)}" draggable="false">${dgnFrameHTML(I.box)}</div>`;
  }
  // Choix de la salle suivante : la décision se fait directement sur la carte agrandie du donjon.
  let dgnPickSel = null;     // { cid, room } : salle candidate sélectionnée
  let dgnPickAutoCid = '';   // dernier choix de salle pour lequel l'agrandissement a été ouvert
  function dgnRoomPick() {
    if (!V || !PID) return null;
    const ch = (V.choices || []).find((x) => x.pid === PID) || null;
    if (!ch || !ch.op || ch.op.op !== 'venture' || ch.op.kind !== 'room') return null;
    const p = V.players && V.players[PID]; const dg = p && p.dungeon;
    if (!p || !dg) return null;
    const def = dgnDefOf(dg.key); const vis = DGN_VIS[dg.key];
    if (!def || !vis || !Array.isArray(vis.boxes)) return null;
    const cur = def.rooms[Math.max(0, Math.min(def.rooms.length - 1, dg.room | 0))];
    const opts = (ch.options || []).map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < def.rooms.length && vis.boxes[i]);
    if (!opts.length) return null;
    if (cur && Array.isArray(cur.next) && cur.next.length && !opts.some((i) => cur.next.includes(i))) return null;
    return { ch, dg, def, vis, opts };
  }
  function dgnZoomHTML(pid) {
    const I = dgnInfos(pid); if (!I) return '';
    const pk = pid === PID ? dgnRoomPick() : null;
    const sel = pk && dgnPickSel && dgnPickSel.cid === pk.ch.cid ? dgnPickSel.room : null;
    const picks = pk ? pk.opts.map((i) => {
      const b = pk.vis.boxes[i]; const r = pk.def.rooms[i];
      const lab = (pk.vis.labels && pk.vis.labels[i]) || (r && r.n) || 'Salle';
      return `<button type="button" class="dgn-pick${sel === i ? ' sel' : ''}" data-dgn-room="${i}" style="left:${b[0] * 100}%;top:${b[1] * 100}%;width:${b[2] * 100}%;height:${b[3] * 100}%" aria-label="${esc(lab)}" title="${esc(lab)}"></button>`;
    }).join('') : '';
    const foot = pk ? `<div class="zdgn-foot"><div class="zdgn-hint">${sel != null ? 'Salle choisie : ' + esc((pk.vis.labels && pk.vis.labels[sel]) || pk.def.rooms[sel].n) : 'Choisis la prochaine salle'}</div><div class="zdgn-btns"><button type="button" class="primary" data-dgn-ok="1">Valider</button></div></div>` : '';
    return `<div class="zdgn${pk ? ' picking' : ''}" style="--mk:${esc(I.col)}"><div class="zdgn-art"><img src="${esc(I.img)}" alt="${esc(I.label)}" draggable="false">${dgnFrameHTML(I.box)}${picks}</div>${foot}</div>`;
  }

  function localLayout(pid, mine) {
    const p = V.players[pid]; if (!p || !p.zones) return null;
    const ids = (p.zones.battlefield || []).filter((id) => V.cards[id]);
    if (!ids.length) return { cw: 0, pos: {} };
    const el = document.querySelector('.bf[data-zone="battlefield"][data-pid="' + pid + '"]');
    const W = el ? el.clientWidth : 0, H = el ? el.clientHeight : 0;
    if (!W || !H) { if (locPending < 2) locPending++; return null; }   // pas encore affiché
    const GAP = 4, M = 2, MINCW = 16;
    const catOf = (id) => {
      const c = V.cards[id], d = c.hidden ? null : DB[c.key];
      const ty = (c.faceDown || c.hidden) ? 'Creature' : String((d && d.type) || '');
      return /\bCreature\b/.test(ty) ? 0 : /\bLand\b/.test(ty) ? 2 : 1;
    };
    const nameOf = (id) => { const c = V.cards[id], d = DB[c.key]; return String((d && (d.nameFr || d.name)) || ''); };
    const isAtt = (id) => { const c = V.cards[id]; return !!(c && c.attachedTo && ids.includes(c.attachedTo)); };
    const free = ids.filter((id) => !isAtt(id));
    const inCombat = !!(V.combat && V.combat.attackers);
    const front = inCombat ? free.filter((id) => V.combat.attackers[id]) : [];
    const rest = free.filter((id) => !front.includes(id));
    const rows = [];
    if (front.length) rows.push(front.slice().sort((a, b) => nameOf(a).localeCompare(nameOf(b))));
    for (const k of [0, 1, 2]) {
      const r = rest.filter((id) => catOf(id) === k).sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
      if (r.length) rows.push(r);
    }
    if (!rows.length) return { cw: 0, pos: {} };
    // Plateau bas (téléphone en paysage) : deux rangées au maximum, sinon les cartes deviennent
    // illisibles. On fusionne les rangées du bas (autres permanents + terrains).
    while (H < 300 && rows.length > 2) { const last = rows.pop(); rows[rows.length - 1] = rows[rows.length - 1].concat(last); }
    // Les rangées sont calculées « vues de haut en bas ». Le plateau adverse est un miroir : ses
    // créatures (son avant) doivent apparaître en bas de MON écran, ses terrains en haut.
    const visRows = mine ? rows : rows.slice().reverse();
    // Une carte engagée est tournée de 90° : elle occupe la hauteur d'une carte, en largeur.
    const slotOf = (id) => (V.cards[id].tapped && !V.cards[id].faceDown ? CARD_AR : 1);
    // Équipements/auras : cascade dans le coin HAUT-DROIT de l'hôte → on réserve la place au-dessus.
    const nAtt = {}; ids.forEach((id) => { if (isAtt(id)) { const h = V.cards[id].attachedTo; nAtt[h] = (nAtt[h] || 0) + 1; } });
    const attMax = Math.max(0, ...Object.values(nAtt));
    const baseCw = parseFloat(getComputedStyle(el).getPropertyValue('--cw')) || 84;
    // 1) hauteur : n rangées + la cascade d'équipements au-dessus de la première
    // Chaque rangée réserve au-dessus d'elle la place de la cascade d'équipements de ses cartes.
    const rowAtt = visRows.map((r) => Math.max(0, ...r.map((id) => nAtt[id] || 0)));
    const sumAtt = rowAtt.reduce((a, b) => a + b, 0);
    const hLimit = (H - (visRows.length - 1) * GAP - 2 * M) / (visRows.length * CARD_AR + 0.16 * sumAtt);
    // 2) largeur : la rangée la plus chargée décide
    // La cascade d'équipements déborde à DROITE de son hôte : sa place compte dans la rangée.
    const extOf = (id) => (nAtt[id] || 0) * 0.16;
    const fitCw = (avail) => {
      let k = Math.min(baseCw, hLimit);
      for (const r of visRows) {
        const f = r.reduce((s, id) => s + slotOf(id) + extOf(id), 0);
        if (f) k = Math.min(k, (avail - 2 * M - (r.length - 1) * GAP) / f);
      }
      return Math.max(MINCW, Math.floor(k));
    };
    let cw = fitCw(W), availW = W;
    // Jeton de donjon (carte de la salle) : une colonne à droite du plateau lui est réservée.
    if (p.dungeon) {
      const tw = Math.ceil(cw * 0.94) + 12;
      if (W - tw > 2 * MINCW + 2 * M + 28) { availW = W - tw; cw = fitCw(availW); }
    }
    const rowH = cw * CARD_AR;
    const stepAtt = 0.16 * cw;
    const totalH = visRows.length * rowH + sumAtt * stepAtt + (visRows.length - 1) * GAP;
    let yTop = Math.max(0, (H - totalH) / 2);
    const pos = {};
    visRows.forEach((r, i) => {
      const rowW = r.reduce((s, id) => s + (slotOf(id) + extOf(id)) * cw, 0) + (r.length - 1) * GAP;
      let x = (availW - rowW) / 2;
      const top = yTop + rowAtt[i] * stepAtt;   // la place de la cascade est au-dessus de la rangée
      for (const id of r) {
        const sl = slotOf(id) * cw, ext = extOf(id) * cw;
        pos[id] = { x: x + (sl - cw) / 2, y: top };   // la carte tournée est centrée dans sa case
        x += sl + ext + GAP;
      }
      yTop = top + rowH + GAP;
    });
    const kk = {};
    ids.filter(isAtt).sort((a, b) => (V.cards[a].attZ || 0) - (V.cards[b].attZ || 0)).forEach((id) => {
      const c = V.cards[id], host = pos[c.attachedTo]; if (!host) return;
      const k = (kk[c.attachedTo] = (kk[c.attachedTo] || 0) + 1);
      pos[id] = { x: Math.min(availW - cw, host.x + k * 0.16 * cw), y: Math.max(0, host.y - k * 0.16 * cw) };
    });
    // Conversion en coordonnées du moteur : `ly` mesure le haut de la carte pour mon plateau, et
    // l'avant (donc le bas) pour un plateau adverse, qui est dessiné en miroir (voir bfTop).
    const cardH = cw * CARD_AR;
    const out = {};
    for (const id in pos) {
      const t = Math.max(0, Math.min(H - cardH, pos[id].y));
      out[id] = { x: Math.max(0, Math.min(0.995, pos[id].x / W)), ly: mine ? t / H : 1 - (t + cardH) / H };
    }
    return { cw, pos: out };
  }

  function bfPos(c, id) {
    const L = autoSortOn ? LOC[c.ctrl || c.owner] : null;
    if (L && L.pos && L.pos[id]) {
      const atk = V.combat && V.combat.attackers && V.combat.attackers[id];
      return { x: L.pos[id].x, ly: L.pos[id].ly, combat: !!atk };
    }
    let ly = c.y || 0; const x = c.x || 0;
    const cp = computeCombatPos();
    if (cp) {
      if (cp[id] != null) return { x: cp[id], ly: 0.02, combat: true };
      ly = 0.34 + ly * 0.6; // on fait de la place pour la ligne de combat
    }
    return { x, ly };
  }
  // Mon plateau : l'avant est en haut. Plateaux adverses : miroir exact (l'avant est en bas).
  const bfTop = (ly, mine) => (mine ? `${(ly * 100).toFixed(2)}%` : `calc(${((1 - ly) * 100).toFixed(2)}% - var(--cw) * 1.396)`);
  // Vrais symboles de mana (SVG officiels Scryfall, fond transparent) : img/mana/<code>.svg
  // Codes : couleurs (W U B R G C), génériques 0..20, X, L (source légendaire), hybrides (WU WB UB UR BR BG RG RW GW GU),
  // hybrides phyresiens (2W…, CW…) et phyresiens (WP UP BP RP GP CP).
  const MANA_TITLE = {
    W: 'Blanc', U: 'Bleu', B: 'Noir', R: 'Rouge', G: 'Vert', C: 'Incolore',
    WU: 'Un mana blanc ou bleu', WB: 'Un mana blanc ou noir', UB: 'Un mana bleu ou noir',
    UR: 'Un mana bleu ou rouge', BR: 'Un mana noir ou rouge', BG: 'Un mana noir ou vert',
    RG: 'Un mana rouge ou vert', RW: 'Un mana rouge ou blanc', GW: 'Un mana vert ou blanc',
    GU: 'Un mana vert ou bleu',
    WP: 'Un mana blanc ou 2 points de vie', UP: 'Un mana bleu ou 2 points de vie',
    BP: 'Un mana noir ou 2 points de vie', RP: 'Un mana rouge ou 2 points de vie',
    GP: 'Un mana vert ou 2 points de vie', CP: 'Un mana incolore ou 2 points de vie',
    L: 'Un mana d’une source légendaire',
  };
  const MANA_SVGS = new Set(('W U B R G C X L ' + Array.from({ length: 21 }, (_, i) => String(i)).join(' ')
    + ' WU WB UB UR BR BG RG RW GW GU WP UP BP RP GP CP').split(' '));
  const manaSymKey = (k) => String(k == null ? '' : k).toUpperCase().replace(/\s+/g, '').replace(/\//g, '');
  function manaSymHTML(k, title) {
    const key = manaSymKey(k);
    if (!MANA_SVGS.has(key)) return '';
    const t = title != null ? title : (MANA_TITLE[key] || (key === 'X' ? 'X mana générique' : key + ' mana générique'));
    return `<span class="pip sym" style="background-image:url(img/mana/${key}.svg)" title="${esc(t)}"></span>`;
  }
  function costDots(cost) {
    // Une carte à deux coûts (aventure, scission) porte « {2}{R} // {1}{R} » : les deux coûts restent
    // affichés, séparés par « / » — les symboles sont dans des accolades, jamais coupées par le « / »
    const one = (str) => {
      const out = [];
      for (const m of String(str || '').matchAll(/\{([^}]+)\}/g)) {
        const key = manaSymKey(m[1]);
        if (key === '0') continue;
        const sym = manaSymHTML(key);
        if (sym) { out.push(sym); continue; }
        if (/^\d+$/.test(key) || key === 'X') { out.push(key); continue; }
        const col = key.replace(/[^WUBRGC]/g, '').charAt(0);
        if (col) out.push(manaSymHTML(col) || col);
      }
      return out.join('');
    };
    const parts = String(cost || '').split(/\s*\/\/\s*|\s+\/\s+/).map((x) => x.trim()).filter(Boolean);
    if (parts.length < 2) return one(parts[0] || '');
    return parts.map(one).join('<span class="costsep">/</span>');
  }

  function cardHTML(id, where, extra) {
    const c = V.cards[id]; if (!c) return '';
    // Une copie affiche la carte copiée (la carte d'origine reste visible au zoom), seulement en jeu
    const d = c.hidden ? null : (where === 'bf' && c.copyOf && DB[c.copyOf]) || DB[c.key];
    const cls = ['card']; if (extra && extra.cls) cls.push(extra.cls);
    if (where === 'bf' && c.tapped) cls.push('tapped');
    if (c.token) cls.push('token');
    if (where === 'bf' && c.faceDown && !c.hidden) cls.push('mine-hidden');
    const cb = V.combat;
    let tag = '';
    if (where === 'bf' && cb) {
      if (cb.attackers[id]) {
        cls.push('atk');
        const pwc = cb.pw && cb.pw[id] && V.cards[cb.pw[id]];
        tag = `<span class="tag atk">⚔ → ${pwc && !pwc.hidden ? '🌟 ' + esc(cname(pwc.key)) : esc(V.players[cb.attackers[id]].name)}</span>`;
      }
      if (selAtk === id) cls.push('sel');
      if (cb.blockers[id]) { cls.push('blk'); const ns = blocksOf(cb, id).map((x) => V.cards[x]).filter((a) => a && !a.hidden).map((a) => esc(cname(a.key))); tag = `<span class="tag blk">🛡 ${ns.join(' + ')}</span>`; }
    }
    // Déclaration des attaquantes : surligner celles qui peuvent attaquer
    if (where === 'bf' && attackMode() && c.ctrl === PID && !(cb && cb.attackers && cb.attackers[id])) {
      let okA = false; try { okA = R().canAttack(shim(), c); } catch (e) { okA = false; }
      if (okA) cls.push('canatk');
    }
    if (where === 'bf' && cb && !cb.blockers[id] && blockMode()) { // bloqueurs possibles / attaquants que le bloqueur choisi peut bloquer
      const S = shim(); const defs = declDefs(); const myAtk = Object.keys(cb.attackers).filter((a) => defs.includes(cb.attackers[a]) && V.cards[a]);
      if (!selBlocker && defs.includes(c.ctrl) && !c.hidden && R().canBlockAny(S, c, c.ctrl) && myAtk.some((a) => R().canBlockAtt(S, c, V.cards[a]))) cls.push('canblk');
      else if (selBlocker && V.cards[selBlocker] && myAtk.includes(id) && R().canBlockAtt(S, V.cards[selBlocker], c)) cls.push('canblk');
    }
    if (selBlocker === id || (targeting && targeting.list.some((x) => x.id === id))) cls.push('sel');
    const onlySpell = !!(targeting && targeting.onlySpell);
    if (targeting && where === 'bf' && !onlySpell) cls.push('targetable'); // « copier un sort éphémère/rituel » : pas les permanents
    // Terrains engagés : pile de secours contre le bord gauche SEULEMENT le temps que le tri
    // automatique soit calculé. Tri désactivé (positions manuelles) : un terrain engagé reste à SA
    // position, avec sa rotation, et peut donc être déplacé comme n'importe quelle autre carte.
    const isLandCard = (x) => x && /(^|\s)Land(\s|$)/.test(String((DB[x.key] || {}).type || ''));
    let stack = -1;
    if (where === 'bf' && c.tapped && d && isLandCard(c) && !c.faceDown && autoSortOn && !LOC[c.ctrl || c.owner]) {
      let cre = false; try { cre = R().isCreature(DB, c); } catch (e) { cre = false; }
      if (!cre) {
        stack = 0;
        for (const xid of ((V.players[c.ctrl] || { zones: {} }).zones.battlefield || [])) {
          if (xid === id) break; // rang dans la zone : stable, sinon toutes les cartes reçoivent le même décalage
          const xc = V.cards[xid]; if (!xc || !xc.tapped || !isLandCard(xc) || xc.faceDown) continue;
          let cr2 = false; try { cr2 = R().isCreature(DB, xc); } catch (e) { cr2 = false; }
          if (!cr2) stack++;
        }
        cls.push('stacked');
      }
    }
    // Plus d'infobulle native : les marqueurs sont dessinés sur la carte (pastilles verte / rouge)
    const ttl = '';
    let style = '';
    if (where === 'bf') {
      const pos = bfPos(c, id);
      if (pos.combat) cls.push('in-combat');
      const mine = !extra || extra.mine !== false;
      const sx = stack >= 0 ? 0.008 : pos.x;
      // un équipement/aura attaché passe DERRIÈRE son hôte (z-index 0)
      // hôte avec équipements : au-dessus d'eux (45), chaque équipement recule (39, 38…)
      const sz = pos.combat ? 200 : (c.attZ ? 40 - c.attZ : (c.hasAtt ? 45 : (stack >= 0 ? 2 + stack : ((extra && extra.z) || 1))));
      // pile de gauche : chaque carte remonte de 22 px pour laisser voir son haut, la dernière au-dessus
      // pile ancrée au coin « arrière » du plateau (bas pour moi, haut pour l'adversaire) ; chaque
      // carte est tournée à 90° (comme une carte engagée) et décalée de 20 px pour laisser voir son haut
      const top = stack < 0 ? bfTop(pos.ly, mine)
        : mine ? `calc(100% - 6px - ${(stack * 20).toFixed(0)}px)`
               : `calc(6px - var(--cw) * 1.396 + ${(stack * 20).toFixed(0)}px)`;
      style = `left:${(sx * 100).toFixed(2)}%;top:${top};z-index:${sz}`;
      if (stack >= 0) { // 90° : sens antihoraire pour moi (la carte monte), horaire pour l'adversaire (elle descend)
        style += mine ? ';transform:rotate(-90deg);transform-origin:0% 0%' : ';transform:rotate(90deg);transform-origin:0% 100%';
      }
    }
    let pt = '';
    // Carte face cachée sur le champ de bataille : toujours 2/2 (+ effets continus), quoi qu'en dise la vue
    const fdCard = !!(c.faceDown || c.hidden);
    if (where === 'bf' && fdCard) {
      // 2/2 de base + bonus continus « face cachée » + marqueurs, calculés par le moteur
      let pp = 2, tt = 2;
      try { const r1 = R().faceDownPT(shim(), c); if (r1) { pp = r1.p; tt = r1.t; } } catch (e) { /* 2/2 par défaut */ }
      pt = `<span class="ptbox fd ${pp > 2 || tt > 2 ? 'up' : ''}" title="Créature face cachée (2/2 + effets)">${pp}/${tt}${c.damage ? `<i class="dmgN" title="Blessures marquées">💥${c.damage}</i>` : ''}</span>`;
    }
    if (where === 'bf' && d && !fdCard && R().isCreature(DB, c)) {
      const r = R().pt(shim(), c);
      const P = parseInt(d.power, 10), T = parseInt(d.toughness, 10);
      // La force/endurance s'affiche toujours sur une créature ; la couleur ne change que si elle est modifiée
      const diff = !fdCard && !isNaN(P) && (r.p !== P || r.t !== T); // face cachée : 2/2, pas de coloration
      // Les blessures sont dans la même pastille que la force/endurance : les badges de marqueurs ne les masquent plus
      pt = `<span class="ptbox ${diff ? (r.p > P || r.t > T ? 'up' : 'down') : ''}${c.damage ? ' hurt' : ''}" title="${c.damage ? `Blessures marquées : ${c.damage}` : ''}">${r.p}/${r.t}${c.damage ? `<i class="dmgN">💥${c.damage}</i>` : ''}</span>`;
      if (c.sick && !R().kwOf(shim(), c).haste && V.turn && c.ctrl === V.turn.pid) pt += '<span class="zzz" title="Mal d’invocation">zz</span>';
      pt += kwTagsHTML(c);
    }
    if (c.phased && where === 'bf') cls.push('phased'); // le phasage n'existe que sur le champ de bataille
    if (where === 'alt' && d) { const a = altOf(id); const w = a && a.ways[0]; cls.push('alt');
      { // coût à payer : celui du mode alternatif s'il est connu, sinon le coût de mana de la carte
        const cst = (w && w.cost) || (d && d.cost) || '';
        if (cst) tag += `<span class="altcost" title="Coût à payer : ${esc(cst)}">${costDots(cst)}</span>`;
      }
      if (w && (w.special ? R().specialCheck(shim(), PID, id, w.alt).ok : R().castCheck(shim(), PID, id, { alt: w.alt, half: w.half }).ok)) cls.push('playable'); }
    if (where === 'hand' && d) {
      // La face visible fait foi (cartes à deux faces : la force est portée par la face, pas par la fiche)
      const fz = (c && c.face != null && d.faces && d.faces[c.face]) ? d.faces[c.face] : null;
      const ty = String((fz && fz.type) || d.type || '');
      const P0 = fz && fz.power != null ? fz.power : d.power, T0 = fz && fz.toughness != null ? fz.toughness : d.toughness;
      if (/\bCreature\b/.test(ty) && P0 != null && P0 !== '') tag += `<span class="ptbox" title="Force/endurance">${esc(String(P0))}/${esc(String(T0))}</span>`;
    }
    // Coût affiché = coût RÉEL (réductions d'Excalibur, de l'Ur-Dragon, des médaillons… + taxe de commandant)
    const effCost = (cost) => {
      let adj = 0;
      // force:true → l'aperçu de coût ne dépend pas de la priorité ni de la phase (sinon Excalibur restait à {12} pendant le combat)
      // le coût effectif est celui du PROPRIÉTAIRE (taxe de commandant incluse) : sinon, vu d'un autre
      // joueur, la carte s'affichait sans sa taxe
      try { const chk = R().castCheck(shim(), (c && c.owner) || PID, id, { force: true }); if (chk) adj = (chk.adj || 0) + (chk.tax || 0); } catch (e) {}
      if (!adj) return cost;
      const m = String(cost).match(/\{(\d+)\}/);
      if (!m) return adj < 0 ? cost : '{' + adj + '}' + cost;
      const g = Math.max(0, +m[1] + adj);
      return '{' + g + '}' + String(cost).replace(/\{\d+\}/, '');
    };
    let costb = '';
    // Coût alternatif en PV (« pay 4 life rather than pay this spell's mana cost ») : le prix réel s'affiche
    // sur la carte — « 3🔴 / 4 PV » — et la carte est surlignée jouable même sans mana
    let lifeAlt = null;
    if ((where === 'hand' || where === 'pile') && d && c.owner === PID && V.turn && V.turn.step !== 'mulligan' && R().handAlts) {
      try { lifeAlt = (R().handAlts(shim(), PID, c) || []).find((h) => h && h.ok && (h.life || 0) > 0 && !h.morph && !h.pick) || null; } catch (e) { lifeAlt = null; }
    }
    if ((where === 'hand' || where === 'pile' || where === 'grid') && d && d.cost) {
      const ec = effCost(d.cost);
      costb = `<span class="costbadge" title="${ec !== d.cost ? 'Coût réel ' + esc(ec) + ' (imprimé ' + esc(d.cost) + ')' : 'Coût ' + esc(d.cost)}${lifeAlt ? ' — ou ' + lifeAlt.life + ' PV' : ''}">${costDots(ec)}${lifeAlt ? `<span class="altpv" title="Ou payer ${lifeAlt.life} points de vie">/${lifeAlt.life} PV</span>` : ''}</span>`;
      tag += costb;
    }
    if ((where === 'hand' || where === 'pile') && d && c.owner === PID && V.turn && V.turn.step !== 'mulligan' && (R().castCheck(shim(), PID, id, {}).ok || !!lifeAlt || (where === 'hand' && canCycle(id)))) cls.push('playable');
    // Ninjutsu utilisable maintenant : on le montre (surlignage + pastille), sinon le moment passe inaperçu
    // Aussi depuis la zone de commandement (ninjutsu de commandant, Yuriko) : la carte y est en 'pile'.
    let ninOk = false;
    if ((where === 'hand' || where === 'pile') && d && c.owner === PID && V.turn && V.turn.step !== 'mulligan'
      && (R().info(DB, c).rmods || []).some((m) => m && m.k === 'ninjutsu' && R().specialCheck(shim(), PID, id, 'ninjutsu').ok)) {
      ninOk = true;
      if (!cls.includes('playable')) cls.push('playable');
      if (where === 'hand') tag += '<span class="nin-badge" title="Ninjutsu possible maintenant : renvoie un attaquant non bloqué en main">🥷</span>';
    }
    // Surbrillance : carte face cachée sous mon contrôle que je peux retourner face visible
    if (where === 'bf' && d && c.faceDown && c.ctrl === PID && !cls.includes('playable')
      && /^(Morph|Megamorph|Disguise) \{/m.test(String(d.text || ''))) cls.push('playable');
    // Surbrillance : vaisseau « Station » dont on peut engager une créature pour poser des charges
    if (where === 'bf' && d && c.ctrl === PID && V.turn && !cls.includes('playable')
      && (R().info(DB, c).rmods || []).some((m) => m.k === 'station')) {
      try { if (R().specialCheck(shim(), PID, id, 'station').ok) cls.push('playable'); } catch (e) { /* ignore */ }
    }
    // Surbrillance : un permanent dont une capacité activée (hors mana) est payable (fetchland, etc.)
    if (where === 'bf' && d && c.ctrl === PID && V.turn && V.turn.step !== 'mulligan' && !cls.includes('playable')) {
      const acts = R().info(DB, c).acts || [];
      // Une capacité de mana ne surligne pas les terrains (tout le plateau s'allumerait), mais elle
      // surligne les autres permanents : un mana dork est utilisable dès qu'on a de quoi payer.
      const isLandCard2 = /\bLand\b/.test(String((DB[c.key] || {}).type || ''));
      if (acts.some((ab, ai) => ab && (!ab.mana || !isLandCard2) && R().activateCheck(shim(), PID, id, ai, { lint: true }).ok)) cls.push('playable');
    }
    // Surbrillance : capacité de mana accordée par une statique (« Les jetons de créature que vous contrôlez
    // ont « {T} : Ajoutez un mana de la couleur de votre choix. » », Racines insidieuses). Elle n'est pas dans
    // info().acts : surligne le permanent non-terrain dès qu'il peut réellement s'engager pour du mana
    // (pas engagé, et pas de mal d'invocation pour une créature).
    if (where === 'bf' && d && c.ctrl === PID && V.turn && V.turn.step !== 'mulligan' && !cls.includes('playable')) {
      const isLandCard3 = /\bLand\b/.test(String((DB[c.key] || {}).type || ''));
      let tapManaOk = false; try { tapManaOk = !isLandCard3 && !!(R().canTapForMana && R().canTapForMana(shim(), c)); } catch (e) { tapManaOk = false; }
      if (tapManaOk) cls.push('playable');
    }
    // Classe : entourée de vert quand on peut payer le niveau suivant (clic droit → « ⚡ … : Level N »)
    if (where === 'bf' && d && c.ctrl === PID && /\bClass\b/.test(d.type || '') && V.turn) {
      const ai = R().info(DB, c).acts.findIndex((ab) => /^Level \d+$/i.test(ab.effect));
      if (ai >= 0 && R().activateCheck(shim(), PID, id, ai, {}).ok) { cls.push('playable'); tag += `<span class="lvl-up" data-lvl="${id}:${ai}" title="Passer au niveau suivant (${esc(R().info(DB, c).acts[ai].cost)})">⬆ Niv. ${(c.level || 1) + 1}</span>`; }
      if (c.level > 1) tag += `<span class="lvl-cur" title="Niveau actuel">Niv. ${c.level}</span>`;
    }
    // L'Anneau te tente : le porteur porte l'Anneau — pastille 💍 + niveau sur la carte elle-même
    if (where === 'bf' && c.ringB) {
      const lv = Math.max(1, Math.min(4, ((V.players[c.ctrl] || {}).ring) || 1));
      tag += `<span class="ringb lv${lv}">💍<b>${lv}</b></span>`;
    }
    // Créature incitée (goad) : liseré + pastille visible sur la carte, sinon l'état passe inaperçu.
    if (where === 'bf' && !fdCard) {
      let gds = [];
      try { gds = (R()._fg && R()._fg.goadsOf) ? R()._fg.goadsOf(shim(), c) : (c.goads || []); } catch (e) { gds = c.goads || []; }
      if (gds && gds.length) {
        cls.push('goad');
        const par = [...new Set(gds.map((g) => g && g.by).filter((q) => q && V.players[q]).map((q) => V.players[q].name))];
        tag += `<span class="goadb" title="Incitée${par.length ? ' par ' + esc(par.join(', ')) : ''} : doit attaquer à chaque combat si elle le peut${par.length ? ', et attaquer un autre joueur que ' + esc(par.join(', ')) + ' si possible' : ''}.">🎯 Incitée</span>`;
      }
    }
    // Capacité « ∞ » déjà utilisée (La Pierre de l'Âme) : pastille ∞ sur la carte, sinon son effet ne se voit pas
    if (where === 'bf' && c.inf) {
      tag += `<span class="infb" title="Capacité ∞ déjà résolue (dernière fois : tour ${c.inf})">∞</span>`;
    }
    // Commandant dans la zone de commandement : taxe affichée (+2 par lancement précédent)
    let pileTag = '';
    if (where === 'pile' && d && V.players[c.owner] && (V.players[c.owner].zones.command || []).includes(id) && (c.isCmd || R().isCreature(DB, c))) {
      // le badge de coût est construit plus haut pour 'pile' mais la ligne de retour ne rend, en pile, que pileTag : on le reprend ici
      pileTag = costb + `<span class="cmd-tax ${c.casts ? 'on' : ''}" title="Taxe de commandant : +2 par lancement depuis la zone de commandement">${c.casts ? 'Taxe +' + 2 * c.casts : 'Taxe 0'}</span>`;
      if (ninOk) pileTag += '<span class="nin-badge" title="Ninjutsu de commandant possible maintenant : renvoie un attaquant non bloqué en main">🥷</span>';
      if (cls.includes('playable')) cls.push('cmd-ok');
    }
    if (where === 'bf' && myChoice() && (((myChoice().kind === 'sacrifice' || myChoice().kind === 'bounce') && c.ctrl === PID) || (myChoice().kind === 'pickBf' && pickBfIds(myChoice()).includes(id)))) cls.push('targetable');
    // Station : la créature à engager se choisit directement sur le plateau
    if (where === 'bf' && myChoice() && myChoice().op && myChoice().op.op === 'station' && (myChoice().options || []).includes(id)) cls.push('targetable');
    if (where === 'hand' && myChoice() && (myChoice().kind === 'discard' || /[|]disc$/.test(myChoice().filter || '') || (myChoice().kind === 'pickBf' && pickBfIds(myChoice()).includes(id)))) cls.push('targetable');
    // Vu depuis une zone (exil, cimetière) : signaler les cartes réellement jouables MAINTENANT
    // (une carte « réserve » de l'exil adverse n'est jouable que pendant ton tour)
    if (where === 'grid' && V.phase === 'game' && altOf(id)) cls.push('castable');
    return `<div class="${cls.join(' ')}" data-id="${id}" ${d ? `data-key="${esc(c.key)}"` : ''}${ttl ? ` title="${esc(ttl)}"` : ''} style="${style}">${faceHTML(where === 'alt' && (altOf(id) || { ways: [] }).ways.some((w) => w.back) ? Object.assign({}, c, { back: true }) : c, d, where)}${where === 'bf' ? (fdCard ? '' : countersHTML(c) + corrBadge(c)) + pt + tag : ((where === 'alt' || where === 'hand') ? tag : pileTag) + (where === 'grid' ? countersHTML(c, true) : '')}${(extra && extra.inner) || ''}</div>`;
  }

  // Marqueurs du joueur : affichés seulement s'il en a (clic : +1, clic droit : −1) ; « ＋ » pour en ajouter
  const PCTR = [['poison', 'Marqueurs poison (10 = défaite)'], ['xp', 'Marqueurs expérience'], ['energy', 'Énergie {E}'], ['rad', 'Marqueurs rad (meule à ton premier écran principal)'], ['ticket', 'Tickets']];
  const PCTR_IC = { xp: '⭐', energy: '⚡', rad: '☢', ticket: '🎟' };
  // Emblème « The Ring » (l'Anneau te tente) : l'image vient de Scryfall, elle ne change jamais
  const RING_IMG = 'https://cards.scryfall.io/normal/front/7/2/7215460e-8c06-47d0-94e5-d1832d0218af.jpg';
  const pcVal = (p, k) => (k === 'poison' ? p.poison : (p.pc && p.pc[k])) || 0;
  function playerCtrsHTML(p, pid) {
    const chips = PCTR.filter(([k]) => pcVal(p, k) > 0).map(([k, t]) => `<span class="chip pctr pc-${k}" data-pc="${k}" data-pid="${pid}" title="${esc(t)} — clic : +1, clic droit : −1">${k === 'poison' ? POISON_SVG : PCTR_IC[k]}<b>${pcVal(p, k)}</b></span>`).join('');
    // Emblèmes / effets en cours de ce joueur (texte ; survol : la carte « emblème » en grand)
    const embs = (V.fgEmb || []).map((id) => V.cards[id]).filter((c) => c && c.emblem && c.ctrl === pid);
    // Une seule pastille, courte : le détail (lesquels) s'affiche au survol et à l'appui long.
    const embNoms = embs.map((c) => { const d = DB[c.key] || {}; const k = c.emblem.once ? '⏳' : c.emblem.until ? '⏳' : '✦';
      return k + ' ' + (d.nameFr || d.name || '?'); });
    const emb = embs.length ? `<span class="chip emb" data-emb="${embs[0].id}" title="${esc(embNoms.join(' · '))}">✦ Emblème${embs.length > 1 ? ' ×' + embs.length : ''}</span>` : '';
    // Plus de bulle « ＋ » : ses fonctions (PV, poison, expérience, énergie, rad, tickets) s'ouvrent
    // au clic droit, ou à l'appui long, sur le bandeau entier du joueur.
    return `${chips}${emb}`;
  }
  // Menu « PV et marqueurs » d'un joueur : ouvert au clic droit ou à l'appui long sur son bandeau.
  function pcMenu(q, x, y) {
    const askDelta = (titre) => {
      const r = prompt(titre, ''); if (r == null) return null;
      const t = String(r).trim().replace(/−/g, '-').replace(/\s+/g, '');
      if (!t || !/^[+-]?[0-9]+$/.test(t)) { toast('Nombre invalide : tape un nombre (ex. : 3, +2 ou -4).'); return null; }
      return parseInt(t, 10);
    };
    // Les 4 bulles rapides + « ? » : n'importe quel nombre, signe − ou + facultatif (sans signe = +x).
    const deltaRow = (label, plain, apply) => ({
      label,
      row: [
        ...[[-5, '−5'], [-1, '−1'], [1, '+1'], [5, '+5']].map(([d, tx]) => ({ label: tx, fn: () => apply(d) })),
        { label: '?', fn: () => { const n = askDelta(plain + ' : combien ? (ex. : -3, +2, 4)'); if (n != null && n !== 0) apply(n); } }
      ]
    });
    const p = V.players[q];
    const rows = [
      deltaRow('Points de vie', 'Points de vie', (d) => actM({ type: 'life', pid: q, d })),
      '-', { title: 'Marqueurs' },
      ...PCTR.map(([k]) => { const lab = { poison: 'Poison', xp: 'Expérience', energy: 'Énergie', rad: 'Rad', ticket: 'Tickets' }[k]; return deltaRow(`${k === 'poison' ? '🟢' : PCTR_IC[k]} ${lab}`, lab, (d) => actM(k === 'poison' ? { type: 'poison', pid: q, d } : { type: 'pctr', pid: q, k, d })); }),
      ...(V.cmdMode ? cmdersOf(V.order.filter((o) => o !== q)).map((c) => deltaRow(`⚔ Blessure ${cname(c.key)} (${(p && p.cmdBy && p.cmdBy[c.id]) || 0}/21)`, 'Blessure de commandant', (d) => actM({ type: 'cmdDmg', pid: q, cid: c.id, d }))) : []),
      '-', ...playerStatusItems(q)];
    showMenu(x, y, [{ title: (p ? p.name + ' — ' + p.life + ' PV' : 'Marqueurs') }, ...corr(rows)], true, 700);
  }
  // Statuts de partie d'un joueur (monarque, initiative…) : le même bloc dans son bandeau PV et son menu joueur.
  function playerStatusItems(q) {
    const p = V.players[q]; if (!p) return [];
    const num = (titre, def, fn) => ({ label: titre, fn: () => { const n = askNum(titre, def); if (n != null) fn(n); } });
    return [
      { title: 'Statuts de partie', cls: 'sub' },
      { label: V.monarch === q ? '👑 Retirer le monarque' : '👑 Donner le monarque', fn: () => actM({ type: 'status', k: 'monarch', pid: q }) },
      { label: V.initiative === q ? '⚔ Retirer l’initiative' : '⚔ Donner l’initiative', fn: () => actM({ type: 'status', k: 'initiative', pid: q }) },
      { label: `${p.blessing ? '✓ ' : ''}🏙 Bénédiction de la cité`, fn: () => actM({ type: 'status', k: 'blessing', pid: q }) },
      { label: `${p.story ? '✓ ' : ''}📖 Histoire accomplie`, fn: () => actM({ type: 'status', k: 'story', pid: q }) },
      num(`💍 Anneau — niveau (0 à 4, actuel ${p.ring || 0})`, p.ring || 0, (n) => actM({ type: 'status', k: 'ring', pid: q, n })),
      num(`🏎 Vitesse (0 à 4, actuelle ${p.speed || 0})`, p.speed || 0, (n) => actM({ type: 'status', k: 'speed', pid: q, n })),
    ];
  }
  // Étiquettes des mots-clés d'une créature en jeu (icône + abréviation ; le nom complet au survol)
  const KW_TAG = [['flying', '🪽', 'Vol', 'Vol'], ['reach', '🕸', 'Port', 'Portée'], ['haste', '⚡', 'Célé', 'Célérité'], ['vigilance', '👁', 'Vigi', 'Vigilance'],
    ['trample', '🦶', 'Piét', 'Piétinement'], ['first strike', '🗡', 'Init', 'Initiative'], ['double strike', '⚔', 'Dbl', 'Double initiative'], ['deathtouch', '☠', 'Mort', 'Contact mortel'],
    ['lifelink', '💗', 'Lien', 'Lien de vie'], ['menace', '👹', 'Men', 'Menace'], ['indestructible', '💎', 'Indes', 'Indestructible'], ['hexproof', '🛡', 'Talis', 'Défense talismanique'],
    ['shroud', '🌫', 'Linc', 'Linceul'], ['ward', '🔰', 'Ward', 'Protection (ward)'], ['defender', '🧱', 'Déf', 'Défenseur'], ['infect', '🧪', 'Inf', 'Infection'],
    ['wither', '🥀', 'Flét', 'Flétrissure'], ['prowess', '🔥', 'Prou', 'Prouesse'], ['unblockable', '👻', 'Imbl', 'Ne peut pas être bloquée'], ['regen', '♻', 'Régé', 'Bouclier de régénération'],
    ['protection', '🔒', 'Prot', 'Protection'], ['fear', '😨', 'Peur', 'Peur'], ['intimidate', '😱', 'Intim', 'Intimidation'],
    ['shadow', '🌑', 'Omb', 'Ombre'], ['flanking', '🐎', 'Flanc', 'Flanquement'], ['bushido', '🗾', 'Bush', 'Bushido'],
    ['absorb', '🫧', 'Abs', 'Absorption'], ['annihilator', '💥', 'Annih', 'Annihilateur'], ['melee', '🤺', 'Mêl', 'Mêlée'],
    ['skulk', '🕵️', 'Furt', 'Furtivité'], ['horsemanship', '🐴', 'Cav', 'Équitation'], ['rampage', '🐗', 'Sacc', 'Saccage'],
    ['exalted', '👑', 'Exalt', 'Exaltation'], ['exploit', '⚰️', 'Expl', 'Exploitation'], ['persist', '💠', 'Persist', 'Persistance'],
    ['undying', '🧿', 'Reven', 'Revenance'], ['phasing', '👓', 'Phase', 'Phasage'], ['battle cry', '📣', 'Cri', 'Cri de guerre']];
  function kwTagsHTML(c) {
    let kw = {}; try { kw = R().kwOf(shim(), c) || {}; } catch (e) { return ''; }
    const i = R().info(DB, c);
    if ((i.rmods || []).some((m) => m.k === 'ward')) kw.ward = true;
    if (c.regen > 0) kw.regen = true;
    const tags = KW_TAG.filter(([k]) => kw[k]);
    if (!tags.length) return '';
    const max = 4, shown = tags.length > max ? tags.slice(0, max - 1) : tags;
    const all = tags.map((t) => t[3]).join(', ');
    return `<span class="kwtags" title="${esc(all)}">${shown.map(([, ic, , full]) => `<span class="kwt" title="${esc(full)}"><i>${ic}</i></span>`).join('')}${tags.length > max ? `<span class="kwt more" title="${esc(all)}">+${tags.length - shown.length}</span>` : ''}</span>`;
  }
  // Bulles d'explication des mots-clés à droite du zoom (ceux du texte + ceux donnés par d'autres cartes)
  const KW_SKIP = new Set(['Rituel', 'Éphémère', 'Créature', 'Artefact', 'Enchantement', 'Planeswalker', 'Bataille', 'Terrain', 'Terrain de base', 'Permanent', 'Sort', 'Pile', 'Priorité', 'Cible', 'Champ de bataille', 'Cimetière', 'Bibliothèque', 'Zone de commandement', 'Commandant', 'Identité de couleur', 'Valeur de mana', 'Mana incolore', 'Réserve de mana', 'Mulligan', 'Force / endurance', 'Blessures', 'Mourir', 'Détruire', 'Renvoyer', 'Défausser', 'Révéler', 'Propriétaire / contrôleur', 'Copie', 'Défaite', 'Jeton', 'Légendaire', 'Engager / dégager', 'Sacrifier', 'Exiler', 'Contrecarrer', 'Mal d’invocation', 'Aura', 'Saga', 'Véhicule', 'Initiative (Souterrain)', 'Blessures de commandant', 'Taxe de commandant', 'Loyauté', 'Double face / transformer', 'Face cachée', 'Marqueur +1/+1', 'Marqueur -1/-1']);
  const KW_LEX = { 'Protection (ward)': 'Parade', 'Ne peut pas être bloquée': null, 'Bouclier de régénération': 'Régénération', 'Flétrissure': null };
  // Même emoji que la pastille de la carte, pour reconnaître le mot-clé d'un coup d'œil dans le zoom
  const KW_ICON = (() => {
    const m = new Map();
    for (const [, ic, , full] of KW_TAG) { m.set(full, ic); const alias = KW_LEX[full]; if (alias) m.set(alias, ic); }
    return m;
  })();
  // Hors partie, la base de cartes du jeu est vide : les decks de la bibliothèque portent la leur.
  let XDB = {};
  function rebuildXDB() {
    try {
      const next = Object.assign({}, XDB); // on garde les fiches déjà complétées
      for (const dk of (MT.Lib && MT.Lib.all ? MT.Lib.all() : [])) { const b = dk && dk.db; if (!b) continue; for (const k in b) if (!next[k]) next[k] = b[k]; }
      XDB = next;
    } catch (e) { /* jamais bloquant */ }
  }
  const cardData = (k) => {
    if (!k) return null;
    const a = DB[k], b = XDB[k];
    if (!a) return b || null;
    if (!b) return a;
    const ta = String(a.text || '').replace(/\s|\/\//g, ''), tb = String(b.text || '').replace(/\s|\/\//g, '');
    return (!ta && tb) ? b : a;
  };
  // Complète d'avance les commandants dont la fiche n'a pas de texte (impressions « art series »)
  function preEnrichCmds() {
    try {
      let n = 0;
      for (const dk of (MT.Lib && MT.Lib.all ? MT.Lib.all() : [])) {
        const db = dk && dk.db; if (!db) continue;
        for (const c of (dk.cards || [])) {
          if (!c.cmd) continue; const d = db[c.key]; if (!d || hasText(d)) continue;
          if (n++ > 20) return; enrichCard(c.key, d.name);
        }
      }
    } catch (e) { /* jamais bloquant */ }
  }
  // Fiche incomplète (impression « art series » sans texte, carte ajoutée à la main) : les mots-clés ne
  // peuvent pas être détectés. On complète une fois auprès de Scryfall, puis on redessine la vignette.
  const enrichBusy = new Set();
  const hasText = (d) => { const x = String((d && (d.text || d.textFr)) || '').replace(/\s|\/\//g, ''); return x.length > 0; };
  function enrichCard(key, name, again) {
    if (!key || enrichBusy.has(key)) return;
    const nm = String(name || '').split(' // ')[0].trim(); if (!nm) return;
    enrichBusy.add(key);
    fetch('https://api.scryfall.com/cards/named?exact=' + encodeURIComponent(nm))
      .then((r) => r.json())
      .then((j) => {
        if (!j || j.object === 'error' || j.layout === 'art_series') return;
        const txt = j.oracle_text || (j.card_faces || []).map((f) => f.oracle_text || '').join('\n//\n');
        if (!txt) return;
        const tf = (j.card_faces || []).map((f) => f.printed_text || '').join('\n//\n');
        const patch = {
          text: txt, textFr: j.printed_text || (/[a-z]/.test(tf) ? tf : null) || (XDB[key] || {}).textFr || null,
          type: j.type_line || (XDB[key] || {}).type, cost: j.mana_cost != null ? j.mana_cost : (XDB[key] || {}).cost,
          cmc: j.cmc != null ? j.cmc : (XDB[key] || {}).cmc, power: j.power, toughness: j.toughness, layout: j.layout,
        };
        XDB[key] = Object.assign({}, XDB[key] || {}, patch);
        if (DB[key]) { const t0 = String(DB[key].text || '').replace(/\s|\/\//g, ''); if (!t0) DB[key] = Object.assign({}, DB[key], patch); }
        if (again) again();
      })
      .catch(() => { /* hors ligne : on retentera au prochain survol */ })
      .finally(() => enrichBusy.delete(key));
  }
  // Le nom de la carte ne doit pas déclencher une bulle de mot-clé : « Fosse aux offrandes » n'a pas
  // le mot-clé Offrande. On retire aussi le nom court des légendaires (« Kratos, Stoic Father » → « Kratos »).
  function sansNomCarte(t, d) {
    if (!t) return '';
    if (!d) return String(t);
    const noms = new Set();
    for (const n of [d.name, d.nameFr]) {
      if (!n) continue;
      for (const p of String(n).split(' // ')) { noms.add(p); const c = p.indexOf(','); if (c > 0) noms.add(p.slice(0, c)); }
    }
    let r = String(t);
    for (const n of noms) {
      if (!n || n.length < 3) continue;
      const re = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      r = r.replace(new RegExp('(^|[^0-9A-Za-z\\u00C0-\\u024F])' + re + '(?=$|[^0-9A-Za-z\\u00C0-\\u024F])', 'gi'), '$1 ');
    }
    return r;
  }
  function kwBubblesHTML(key, c, data) {
    // Copie : les mots-clés affichés sont ceux de la carte copiée
    if (c && c.copyOf && cardData(c.copyOf)) key = c.copyOf;
    const d = cardData(key) || (data && (data.text || data.textFr) ? data : null); if (!d) return '';
    const inf = c ? (R().info(DB, c) || {}) : {};
    const enText = sansNomCarte(d.text || '', d);
    const frText = sansNomCarte(d.textFr || inf.textFr || (inf.text && inf.text !== d.text ? inf.text : '') || '', d);
    const out = new Map(); // nom → { desc, cat, granted }
    for (const e of (MT.LEX_MATCH ? MT.LEX_MATCH(enText, frText) : [])) out.set(e.fr, { desc: e.desc, cat: e.cat, granted: false });
    // Aventure : la mécanique est portée par la MISE EN PAGE (deux faces), aucun mot du texte ne la nomme
    // Anneau : la pastille 💍niveau du porteur doit s'expliquer au survol (les niveaux sont ceux du moteur)
    if (c && c.ringB) {
      const lvr = Math.max(1, Math.min(4, ((V && V.players && V.players[c.ctrl]) || {}).ring || 1));
      const RINGLV = [null,
        'Niveau 1 : ton porteur de l’Anneau est légendaire et ne peut pas être bloqué par une créature de force supérieure à la sienne.',
        'Niveau 2 : à chaque fois que ton porteur de l’Anneau attaque, pioche une carte puis défausse-toi d’une carte.',
        'Niveau 3 : à chaque fois que ton porteur de l’Anneau est bloqué par une créature, son contrôleur la sacrifie à la fin du combat.',
        'Niveau 4 : à chaque fois que ton porteur de l’Anneau inflige des blessures de combat à un joueur, chaque adversaire perd 3 points de vie.'];
      out.set(`Anneau ${lvr}`, { desc: `L’Anneau te tente (niveau ${lvr} sur 4). ${RINGLV[lvr]}`, cat: 'kw', granted: true });
    }
    if (String(d.layout || '') === 'adventure') {
      const e = (MT.LEXICON || []).find((x) => x[1] === 'Adventure');
      if (e) out.set(e[0], { desc: e[2], cat: e[3], granted: false });
    }
    if (c && V && V.cards[c.id]) { // sur le champ de bataille : mots-clés gagnés grâce à d'autres cartes
      const byFr = new Map((MT.LEXICON || []).map((x) => [x[0], x]));
      let kw = {}; try { kw = R().kwOf(shim(), c) || {}; } catch (e) { kw = {}; }
      for (const [k, , , full] of KW_TAG) {
        if (!kw[k]) continue;
        const fr = full in KW_LEX ? KW_LEX[full] : full; if (!fr || out.has(fr)) continue;
        const e = byFr.get(fr); if (e) out.set(fr, { desc: e[2], cat: e[3] || 'concept', granted: true });
      }
    }
    if (!out.size) return '';
    const CATS = (MT.LEX_CATS || { kw: 0, action: 1, word: 2, concept: 3 });
    const arr = [...out].sort((a, b) => ((CATS[a[1].cat] ?? 9) - (CATS[b[1].cat] ?? 9)));
    const shown = arr.slice(0, 8), extra = arr.length - shown.length;
    return `<div class="zkw">${shown.map(([fr, o]) => { const ic = KW_ICON.get(fr); return `<div class="kwb"><b>${ic ? ic + ' ' : ''}${esc(fr)}</b>${o.granted ? ' <i>(donné par une autre carte)</i>' : ''}<div>${manaTxt(o.desc)}</div></div>`; }).join('')}${extra > 0 ? `<div class="kwb more"><b>+${extra}</b><div>autre(s) terme(s) — onglet 📖 Lexique</div></div>` : ''}</div>`;
  }
  document.addEventListener('click', (e) => {
    const lv = e.target.closest('.lvl-up[data-lvl], .lvl-ghost[data-lvl]'); if (!lv) return;
    e.stopPropagation(); e.preventDefault();
    const [cid, ai] = lv.dataset.lvl.split(':'); activateAb(cid, +ai);
  }, true);
  let pmodeSent = null;
  let multiSel = null; // cases cochées du choix multiple en cours (prolifération…)
  let cardPickSel = null; // sélection du choix de cartes en fenêtre (sacrifice…) : { cid, set }
  const sacChoiceModal = (ch) => !!ch && ch.kind === 'sacrifice' && !/[|]disc$/.test(ch.filter || '');
  const sacChoiceText = (ch) => { const n = ch.n || 1, fl = String(ch.filter || 'permanent').replace(/_/g, ' '); return `Sacrifie ${n} ${/^permanent$/.test(fl) ? 'permanent(s)' : fl}${ch.why ? ` (${ch.why})` : ''} : choisis dans la fenêtre.`; };
  const cmdersOf = (pids) => Object.values(V.cards).filter((c) => c && c.isCmd && c.key && pids.includes(c.owner) && !c.token);
  // ---------- Bandeau des joueurs (bulle pleine largeur au-dessus des plateaux) ----------
  function headHTML(pid) {
    const p = V.players[pid], z = p.zones;
    const active = V.turn && V.turn.pid === pid;
    const others = V.order.filter((q) => q !== pid && V.players[q].deck);
    // Blessures de commandant : une pastille par commandant adverse qui en a infligé (21 d'un même commandant = défaite)
    const cmd = V.cmdMode ? cmdersOf(others).filter((c) => (p.cmdBy || {})[c.id] > 0).map((c) => {
      const n = p.cmdBy[c.id], o = V.players[c.owner];
      return `<span class="chip cmdd ${n >= 15 ? 'hot' : ''} cref" data-cmdc="${c.id}" data-pid="${pid}" data-key="${esc(c.key)}" style="--oc:${pcolOf(o)}" title="Blessures du commandant ${esc(cname(c.key))} (${esc(o.name)}) : ${n}/21 — à 21, ${esc(p.name)} perd la partie. Clic droit sur le bandeau pour modifier">⚔ <span class="cmdpt"><b>${n}</b>/21</span></span>`;
    }).join('') : '';
    const spec = net && net.spectator;
    const handInfo = `<span class="chip" ${p.handRevealed || spec ? `data-open="hand" data-pid="${pid}" style="cursor:pointer"` : ''}>✋ ${z.hand.length}${p.handRevealed && !spec ? ' (révélée, clic pour voir)' : ''}</span>`;
    return `<span class="pname ${targeting ? 'targetable' : ''} ${targeting && targeting.list.some((x) => x.pid === pid) ? 'sel' : ''}" data-tp="${pid}" title="${targeting ? 'Cliquer pour cibler ce joueur' : ''}">${esc(p.name)}</span>${(p.ring || 0) > 0 ? `<span class="chip ringchip" data-ring="${pid}" title="L’Anneau te tente — niveau ${p.ring} sur 4 (clic : voir l’emblème)">💍<b>${p.ring}</b>/4</span>` : ''}${p.online ? '' : '<span class="chip">déconnecté</span>'}${p.lost ? '<span class="chip" style="color:var(--danger)">a perdu</span>' : ''}
        <span class="life" title="Points de vie (clic droit ou appui long sur le bandeau : PV, poison, expérience, énergie, rad, tickets)"><b>${p.life}</b></span>
        <span class="hwrap">${playerCtrsHTML(p, pid)}
        ${handInfo}${cmd}
        ${V.monarch === pid ? '<span class="chip badge-gold" title="Monarque : pioche une carte à chaque étape de fin. Un joueur qui lui inflige des blessures de combat devient le monarque.">👑 Monarque</span>' : ''}
        ${V.initiative === pid ? '<span class="chip badge-gold" title="Initiative : s’aventure dans le Souterrain à son entretien. Un joueur qui lui inflige des blessures de combat la lui prend.">⚔ Initiative</span>' : ''}
        ${p.blessing ? '<span class="chip badge-gold" title="Bénédiction de la cité (ascend), pour toute la partie">🏙 Bénédiction de la cité</span>' : ''}
        ${p.dungeonsDone ? `<span class="chip" data-dungeons="${p.dungeonsDone}" title="Donjons terminés : ${p.dungeonsDone} — clic pour l’explication">🗺 ${p.dungeonsDone} donjon${p.dungeonsDone > 1 ? 's' : ''} terminé${p.dungeonsDone > 1 ? 's' : ''}</span>` : ''}${pipsHTML(p.pool) ? `<span class="pool" title="Réserve de mana (se vide à chaque étape)">${pipsHTML(p.pool)}</span>` : ''}</span>`;
  }
  function renderHud(seat, others) {
    const hud = $('#hud'); if (!hud) return;
    const main = seat || PID;
    if (V.phase !== 'game' || !V.players[main]) { hud.hidden = true; hud.innerHTML = ''; return; }
    hud.hidden = false;
    // Ordre fixe des bulles : le siège 1 à gauche, le siège 2 à droite, quelle que soit la vue du board.
    const shown = [main].concat(others.filter((q) => q !== main));
    const inOrder = (V.order || []).filter((q) => V.players[q] && shown.includes(q));
    const list = inOrder.length > 1 ? inOrder : shown;
    const c1 = pcol(list[0]) || '#8a8a8a';
    const c2 = list[1] && V.players[list[1]] ? (pcol(list[1]) || c1) : c1;
    hud.style.setProperty('--c1', c1); hud.style.setProperty('--c2', c2);
    const keep = {}; [...hud.querySelectorAll('.hudP')].forEach((d) => { const w = d.querySelector('.hwrap'); if (w && w.scrollLeft) keep[d.dataset.hud] = w.scrollLeft; });
    // « Deuz joueurs sur un écran » : la bulle d'un siège joué ici devient une commande de changement de vue
    const loc = soloOn() ? net.localPids() : [];
    const viewable = (pid) => loc.includes(pid) && pid !== PID;
    hud.innerHTML = list.map((pid) => `<div class="hudP ${pid === main ? 'mine' : ''}${V.turn && V.turn.pid === pid ? ' act' : ''}${V.prio && V.prio.pid === pid && !V.winner ? ' prio' : ''}${viewable(pid) ? ' canview' : ''}" data-hud="${pid}" style="--pc:${pcol(pid)}">${headHTML(pid, pid === main)}</div>`).join('');
    Object.keys(keep).forEach((pid) => { const w = hud.querySelector(`.hudP[data-hud="${pid}"] .hwrap`); if (w) w.scrollLeft = keep[pid]; });
    // Posé en direct (la délégation rate parfois l'appui sur iPhone) : un clic sur la bulle montre la vue
    // de ce siège, sauf s'il tombe sur une commande de la bulle.
    // Clic droit (ou appui long) sur le bandeau entier : PV et marqueurs du joueur.
    hud.querySelectorAll('.hudP[data-hud]').forEach((el) => {
      const pid = el.dataset.hud;
      const isSpec = !!(net && net.spectator);
      let hold = null, longPress = false;
      const stopHold = () => { if (hold) { clearTimeout(hold); hold = null; } };
      const onCtl = (t) => !!(t && t.closest && t.closest('button, a, input, select, [data-pc], [data-open], [data-cmdc], [data-tp], .ctr, .chip'));
      el.addEventListener('pointerdown', (ev) => {
        if (isSpec || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
        if (onCtl(ev.target)) return;
        longPress = false;
        hold = setTimeout(() => { hold = null; longPress = true; pcMenu(pid, ev.clientX, ev.clientY); }, 480);
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => el.addEventListener(t, stopHold));
      el.addEventListener('pointermove', (ev) => { if (hold && Math.abs(ev.movementX) + Math.abs(ev.movementY) > 6) stopHold(); });
      el.addEventListener('contextmenu', (ev) => { if (isSpec) return; ev.preventDefault(); stopHold(); pcMenu(pid, ev.clientX, ev.clientY); });
      if (viewable(pid)) el.onclick = (ev) => {
        if (longPress) { longPress = false; return; }   // l'appui long a ouvert le menu : pas de changement de vue
        if (ev.target.closest('button, a, input, select, [data-life], [data-pc], [data-open], [data-cmdc], .ctr')) return;
        soloSwitch(el.dataset.hud);
      };
    });
  }
  // Les phases du bandeau ne sont plus cliquables : on avance avec « Suivant » / « Finir le tour ».
  // Changer de vue en cliquant la bulle nom/PV : uniquement en mode deux joueurs sur un seul écran,
  // et seulement si le clic ne tombe pas sur une commande (points de vie, marqueurs, main révélée…).
  { const hudEl = $('#hud'); if (hudEl) hudEl.addEventListener('click', (e) => {
      if (e.target.closest('button, a, input, select, [data-life], [data-pc], [data-pcadd], [data-open], [data-cmdc], .ctr')) return;
      const b = e.target.closest('.hudP[data-hud]'); if (!b) return;
      const pid = b.dataset.hud;
      if (!soloOn() || !net || !net.localPids().includes(pid) || pid === PID) return;
      soloSwitch(pid);
    }); }
  // ---------- Table de jeu ----------
  // Piles repliées : une liste de joueurs (chacun replie son bloc indépendamment)
  const zcolOff = (pid) => (LS.get('mt.zcolOff', []) || []).includes(pid);
  function boardHTML(pid, mine) {
    const p = V.players[pid], z = p.zones;
    // Joueur eliminé : on retire tout son plateau (cartes comprises) pour liberer la place ; son bandeau
    // (nom, PV, commandants) reste affiche au-dessus.
    if (p.lost) return '';
    // Tri automatique : la disposition de ce plateau est calculée à la taille de MON écran.
    const lay = autoSortOn ? localLayout(pid, mine) : null;
    if (autoSortOn) LOC[pid] = lay; else delete LOC[pid];
    const zv = zoomOf[pid] != null ? zoomOf[pid] : (parseFloat(LS.get(mine ? 'mt.zoomMe' : 'mt.zoomOpp', 1)) || 1);
    const active = V.turn && V.turn.pid === pid;
    const others = V.order.filter((q) => q !== pid && V.players[q].deck);
    // Blessures de commandant : une pastille par commandant adverse qui en a infligé (21 d'un même commandant = défaite)
    const cmd = V.cmdMode ? cmdersOf(others).filter((c) => (p.cmdBy || {})[c.id] > 0).map((c) => {
      const n = p.cmdBy[c.id], o = V.players[c.owner];
      return `<span class="chip cmdd ${n >= 15 ? 'hot' : ''} cref" data-cmdc="${c.id}" data-pid="${pid}" data-key="${esc(c.key)}" style="--oc:${pcolOf(o)}" title="Blessures du commandant ${esc(cname(c.key))} (${esc(o.name)}) : ${n}/21 — à 21, ${esc(p.name)} perd la partie. Clic droit sur le bandeau pour modifier">⚔ <span class="cmdpt"><b>${n}</b>/21</span></span>`;
    }).join('') : '';
    const spec = net && net.spectator; // le spectateur voit toutes les mains
    const handInfo = mine ? '' : `<span class="chip" ${p.handRevealed || spec ? `data-open="hand" data-pid="${pid}" style="cursor:pointer"` : ''}>✋ ${z.hand.length}${p.handRevealed && !spec ? ' (révélée, clic pour voir)' : ''}</span>`;
    const top = (zone) => { const arr = z[zone]; return arr.length ? cardHTML(arr[zone === 'library' ? 0 : arr.length - 1], 'pile') : ''; };
    // Deck partenaire : deux commandants côte à côte tant que TOUS les commandants du joueur sont
    // encore dans la zone de commandement. Dès que l'un est joué sur le champ de bataille ou placé
    // dans une autre zone (exil, cimetière, main, bibliothèque…), on reprend l'affichage normal avec
    // le cimetière et l'exil séparés.
    const cmds = cmdersOf([pid]);
    const partner = cmds.length > 1 && cmds.every((c) => z.command.includes(c.id));
    return `<div class="board ${mine ? 'me' : 'opp'} ${active ? 'active' : ''}" style="--pc:${pcol(pid) || p.color};--zoom:${zv.toFixed(3)}" data-board="${pid}">
      <div class="bbody">
        <div class="bf" data-zone="battlefield" data-pid="${pid}"><div class="bfin"${lay && lay.cw ? ` style="--cw:${lay.cw}px"` : ''}>${z.battlefield.map((id, i) => cardHTML(id, 'bf', { z: i + 1, mine })).join('')}${p.dungeon ? dgnCardHTML(pid) : ''}</div></div>
        <div class="zcol${zcolOff(pid) ? ' off' : ''}${partner ? ' partner' : ''}"${mine ? ' id="myZcol"' : ''}>
          <button class="zmin" data-top="zcolToggle" data-pid="${pid}" title="${zcolOff(pid) ? 'Afficher les piles de cartes' : 'Replier les piles de cartes'}">${zcolOff(pid) ? '‹' : '›'}</button>
          <div class="pile" data-zone="library" data-pid="${pid}" title="Bibliothèque${mine ? ' : clic pour piocher, clic droit pour plus' : ''}">${top('library')}<span class="lbl">📚 ${z.library.length}</span></div>
          <div class="pile" data-zone="graveyard" data-pid="${pid}" title="Cimetière : clic pour voir">${top('graveyard')}<span class="lbl">🪦 ${z.graveyard.length}</span></div>
          <div class="pile" data-zone="exile" data-pid="${pid}" title="Exil : clic pour voir">${top('exile')}<span class="lbl">🌀 ${z.exile.length}</span></div>
          ${partner
            ? `<div class="cmdrow">${z.command.map((id) => `<div class="pile cmd" data-zone="command" data-pid="${pid}" title="Zone de commandement">${cardHTML(id, 'pile')}<span class="lbl">👑</span></div>`).join('')}</div>`
            : `<div class="pile cmd" data-zone="command" data-pid="${pid}" title="Zone de commandement">${z.command.map((id) => cardHTML(id, 'pile')).join('')}<span class="lbl">👑 ${z.command.length}</span></div>`}
        </div>
      </div>
    </div>`;
  }

  // Icône des marqueurs poison : goutte verte (symbole phyrexian stylisé)
  // Symbole phyrexian (marqueur poison) : un anneau traversé d'un trait vertical effilé, lueur verte
  const POISON_SVG = '<svg class="pz" viewBox="0 0 20 26" width="14" height="18" aria-hidden="true"><circle cx="10" cy="14" r="6.3" fill="none" stroke="#9cf06a" stroke-width="2.2"/><path d="M11.2 0.8 C10.6 6 10.9 10 10.4 14 C10 18 9.2 21.5 8.6 25.4 L9.6 25.2 C10.6 21.4 11.4 17.8 11.6 14 C11.9 9.8 11.6 5.6 11.2 0.8 Z" fill="#9cf06a" stroke="#9cf06a" stroke-width=".6" stroke-linejoin="round"/></svg>';
  // Drapeau blanc (abandon)
  const FLAG_SVG = '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M4 2v17" stroke="#cfd6df" stroke-width="1.8" stroke-linecap="round"/><path d="M4.8 3.2c3-1.6 5.2 1.4 8.2 0 1-.5 2-.6 3-.4v8c-1-.2-2 0-3 .4-3 1.4-5.2-1.6-8.2 0z" fill="#f4f6f8" stroke="#cfd6df" stroke-width=".8" stroke-linejoin="round"/></svg>';
  // Accès de débogage (console) : lecture de la vue et re-rendu.
  window.__mt = { get V() { return V; }, set V(x) { V = x; }, get DB() { return DB; }, render: () => renderGame(), feed: (v, db, spec) => { if (!net) net = { code: 'TEST', isHost: !spec, spectator: !!spec, send() {}, dispatch: (a) => { if (V && MT.Rules) { MT.Rules.action(V, PID, a); renderGame(); } }, close() {} }; onState(v, db); }, get PID() { return PID; }, setPID: (x) => setPid(x), act: (a) => act(a), openModal: (m) => openModal(m), closeModal: () => { modal = null; document.getElementById('modalWrap').hidden = true; }, status: (t, k) => status(t, k) };
  let specSeat = null; // spectateur : joueur affiché en bas
  // Libellé long + libellé court (le court sert sur téléphone en paysage, pour tenir sur une ligne)
  const alab = (full, sh) => `<span class="lf">${full}</span><span class="ls">${esc(sh)}</span>`;
  function renderGame() {
    const m = me();
    const spec0 = !m && net && net.spectator;
    // La main déborde souvent à droite : le rendu recrée #handCards, sans mémorisation la barre
    // revenait tout à gauche à chaque action (y compris un simple changement d'illustration).
    const hcAvant = document.getElementById('handCards');
    const mainScroll = hcAvant ? hcAvant.scrollLeft : 0;
    const mainSeat = spec0 ? specSeat : PID;
    const t = V.turn;
    const myTurn = t && t.pid === PID;
    try { signauxSons(m, t); } catch (e) { /* jamais bloquant */ }
    const canActNow = !!(m && !m.lost && !V.winner);
    $('#topbar').innerHTML = `
      <span class="tb-left">
      <a class="brand-mini" href="./" data-top="home" title="Retour à l’accueil (la partie reste enregistrée : « Reprendre »)"><img src="favicon.svg" alt="" width="26" height="26">Magic <span>entre amis</span></a><span id="gameVer" class="tb-chip" title="Version du site chargée par ton navigateur">${VER_TXT}</span>
      <span class="turn tb-chip" title="Numéro du tour">Tour ${t ? t.n : '-'}</span>
      </span>
      ${phaseBarHTML()}
      <span class="tb-acts"><span class="tb-g">${phaseCtlHTML()}
      ${net && net.spectator ? '<span class="spec-badge tb-chip">👁 Spectateur</span>' : ''}
</span>
      <!-- plus de bulle avec le code de la salle : il reste accessible par le menu ⚙ et le lien d'invitation -->
      <span class="tb-g tb-r">
      ${(!V.winner && !(net && net.spectator)) ? `<button class="ghost force-chip${(forceOn || manualNext) ? ' on' : ''}${isArmed('force') ? ' arm' : ''}" data-top="gForce" title="Forcer la prochaine action : elle passera outre les règles (à la place de la touche Maj)">${manualNext ? '⚡ Forcé' : armLabel('force', '🔓 Forcer')}</button>` : ''}
      ${canActNow ? `<button class="ghost${isArmed('abandon') ? ' arm' : ''}" data-top="gAbandon" title="Abandonner la partie">${alab(armLabel('abandon', 'Abandonner'), 'Abandon.')}</button>` : ''}
      <button class="ghost quit-ghost${isArmed('quit') ? ' arm' : ''}" data-top="gQuit" title="Quitter la partie">${armLabel('quit', 'Quitter')}</button>
      <span class="top-icons"><button data-top="more" title="Plus d'options">⚙</button></span></span></span>`;
    void myTurn;
    const order = V.order;
    // Spectateur : un joueur en bas (avec sa main), les autres en haut ; « Changer de vue » fait tourner
    const spec = !m && net && net.spectator;
    if (spec && !(V.players[specSeat] && V.players[specSeat].deck)) specSeat = order.find((q) => V.players[q].deck) || null;
    const seat = spec ? specSeat : PID;
    const i = order.indexOf(seat);
    const others = (i >= 0 ? order.slice(i + 1).concat(order.slice(0, i)) : order).filter((pid) => V.players[pid].deck || V.players[pid].zones.battlefield.length);
    const opp = $('#opponents');
    opp.className = others.length > 1 ? 'many' : '';
    opp.innerHTML = others.map((pid) => boardHTML(pid, false)).join('');

    renderHud(m ? PID : (spec && seat ? seat : null), others);
    $('#myBoard').innerHTML = m ? boardHTML(PID, true) : spec && seat ? boardHTML(seat, false) : '';
    // Main recréée pendant un survol : la nouvelle carte repartait du bas et rejouait la transition
    // de soulèvement à chaque mise à jour de l'état — la carte sous la souris « clignotait ».
    // On retient la carte survolée pour la reposer directement soulevée, sans transition.
    let mainSurvolee = '';
    { const h0 = document.getElementById('handCards'); const hv = h0 && h0.querySelector('.card:hover');
      if (hv && hv.dataset.id) mainSurvolee = hv.dataset.id; }
    if (spec && seat) {
      const sp = V.players[seat];
      $('#handBar').innerHTML = `<div class="tools specview"><button class="small${autoSortOn ? ' primary' : ''}" data-top="specSort" title="Ranger les plateaux de tous les joueurs (visuel du spectateur seulement : rien ne bouge chez les joueurs)"><span${autoSortOn ? ' class="off"' : ''}>🧹 Trier les boards</span><span${autoSortOn ? '' : ' class="off"'}>🧹 Boards triés</span></button><button class="small" data-top="specSwap" title="Mettre un autre joueur en bas">🔄 Changer de vue</button><span class="muted">Main de ${esc(sp.name)}</span></div><div id="handCards">${sp.zones.hand.map((id) => cardHTML(id, 'hand')).join('')}</div>`;
    }
    $('#handBar').dataset.zone = 'hand'; $('#handBar').dataset.pid = PID;
    if (!spec) $('#handBar').innerHTML = m ? `<div class="tools">
        <button class="small" data-top="finishTurn" title="Jouer ton tour jusqu’au bout : passé une phase ou validé les déclarations, tu ne t’arrêtes que si un effet demande une décision">⏭ Finir le tour</button>
        ${V.strict === false ? '<button class="small" data-top="untap" title="Dégage tous tes permanents (manuel)">Dégager tout</button>' : '<button class="small" data-top="undo" title="Annuler ta dernière action (Ctrl+Z)">↶ Annuler</button>'}
        <button class="small" data-top="sortHand" title="Trier ta main : terrains à gauche, puis par coût">🃏 Trier la main</button>
        <button class="small" data-top="sortBf" title="Ranger ton plateau : créatures en haut, autres au milieu, terrains en bas">🧹 Trier le board</button>
        <button class="small${nextStepPrimary() ? ' primary pulse' : ''}" data-top="nextStep" title="Étape suivante">${nextStepLabel()}</button>
      </div><div id="handCards">${m.zones.hand.filter((id) => !enVol.has(id)).map((id) => cardHTML(id, 'hand')).join('')}${altHTML()}</div>` : '';
    if (mainSurvolee) {
      const h1 = document.getElementById('handCards');
      const elH = h1 && Array.from(h1.querySelectorAll('.card')).find((x) => x.dataset.id === mainSurvolee);
      if (elH) {
        elH.classList.add('survol-maintenu');
        requestAnimationFrame(() => requestAnimationFrame(() => elH.classList.remove('survol-maintenu')));
      }
    }
    majBulleNet();
    renderStack();
    renderBanner();
    renderLog();
    renderTips();
    drawArrows();
    // Premier rendu : les plateaux n'ont pas encore de taille mesurable → on redessine une fois.
    if (locPending) { locPending = 0; requestAnimationFrame(() => { if (V.phase === 'game') renderGame(); }); }
    if (modal && !modal.static) renderModal();
    autoUI();
    // La fenêtre des cibles s'ouvre d'elle-même dès qu'un choix de cible est en attente
    if (targeting && !targeting.reduced && (!modal || modal.type !== 'targets') && targeting.list.length < targeting.n) openModal({ type: 'targets' });
    // Choix de cartes en fenêtre (sacrifice imposé…) : s'ouvre d'elle-même, se referme quand le choix est répondu
    { const mc0 = myChoice();
      if (mc0 && (mc0.pickModal || sacChoiceModal(mc0))) { if (!modal || modal.type !== 'cardsChoice' || modal.cid !== mc0.cid) openModal({ type: 'cardsChoice', cid: mc0.cid }); }
      else if (modal && modal.type === 'cardsChoice') { modal = null; $('#modalWrap').hidden = true; $('#modal').innerHTML = ''; } }
    // Le bandeau de l'adversaire vit dans la même bande que le mien, à sa droite
    { const mb = document.querySelector('.board.me'); const ob = document.querySelector('.board.opp > .bhead');
      if (mb && ob && ob.parentElement !== mb) { ob.classList.add('oppband'); mb.appendChild(ob); } }
    fitZones(); fitBoards();
    // Main : on remet le défilement horizontal là où il était avant ce rendu (même vue seulement)
    { const hcApres = document.getElementById('handCards');
      const memeVue = (spec0 === (!m && net && net.spectator)) && (!spec0 || mainSeat === specSeat);
      if (hcApres && mainScroll && memeVue) hcApres.scrollLeft = mainScroll; }
    bindSeats();
    try { refreshHoverPreview(); } catch (e) { /* aperçu pas encore en place */ }
    // Une synchro peut reconstruire le DOM pendant qu'on tient une carte : réappliquer le glissement.
    try { reapplyDrag(); } catch (e) { /* jamais bloquant */ }
  }
  // Les boutons de siège reçoivent leur gestionnaire en direct : la délégation du bandeau ne les atteint
  // pas toujours (sur iPhone l'appui part en pointerup, et le clic qui suit est parfois avalé).
  function bindSeats() {
    document.querySelectorAll('#topbar [data-seat]').forEach((el) => {
      el.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); soloSwitch(el.dataset.seat); };
    });
  }
  // Trois rangées (créatures / autres / terrains) doivent tenir dans la hauteur du plateau : sur un écran
  // bas, la dernière rangée sortait par le bas et les rangées se chevauchaient. On réduit la taille des
  // cartes du plateau juste assez pour que les rangées présentes tiennent.
  function fitBoards() {
    // Rangées nécessaires (créatures / autres / terrains réellement présents) sur un plateau
    const rowsOf = (pid) => {
      const p = V && V.players && V.players[pid]; if (!p) return 1;
      const cards = (p.zones.battlefield || []).map((id) => V.cards[id]).filter(Boolean);
      const ty = (c) => String((DB[c.key] || {}).type || '');
      // les cailloux (artefacts à mana) comptent avec les terrains : ils partagent la rangée du bas
      const isRock = (c) => /\bArtifact\b/.test(ty(c)) && !/\bCreature\b/.test(ty(c)) && /\{T\}[^\n]{0,60}?\bAdd\b/i.test(String((DB[c.key] || {}).text || ''));
      const isCre = (c) => /\bCreature\b/.test(ty(c)), isLand = (c) => /\bLand\b/.test(ty(c)) || isRock(c);
      return Math.max(1, (cards.some(isCre) ? 1 : 0) + (cards.some((c) => !isCre(c) && !isLand(c)) ? 1 : 0) + (cards.some(isLand) ? 1 : 0));
    };
    const bfs = [...document.querySelectorAll('.bf[data-pid]')].filter((bf) => bf.clientHeight > 0);
    if (!bfs.length) return;
    const base = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cw')) || 84;
    // une carte fait 1,396 fois sa largeur, 12 % d'écart entre deux rangées
    const fit = (rows, h) => Math.floor((h - 4) / (rows * 1.396 + (rows - 1) * 0.12 * 1.396));
    const need = bfs.map((bf) => ({ bf, h: bf.clientHeight, need: rowsOf(bf.dataset.pid) }));
    // Les cartes des deux plateaux doivent avoir la MÊME taille : on prend la plus petite qui convient à tous
    const sizeFor = (rows) => Math.min(...need.map((x) => fit(Math.min(x.need, rows), x.h)));
    const FIT_MIN = 54; // en dessous, deux rangées valent mieux que des cartes illisibles
    let rows = 3, cw = sizeFor(3);
    if (!(cw >= FIT_MIN)) { rows = 2; cw = sizeFor(2); }
    // Même sur deux rangées les cartes seraient illisibles (plateau très bas, iPhone en paysage) :
    // on garde la taille normale plutôt que des cartes de 30 px — le plateau se déplace au doigt.
    // C'est aussi ce que donne « Trier le board » (l'écran qu'il trouvait bon après reprise).
    if (!(cw >= FIT_MIN)) { rows = 2; cw = base; }
    cw = Math.max(30, Math.min(base, cw || 30));
    for (const x of need) { x.bf.style.setProperty('--cw', cw + 'px'); x.bf.dataset.rows = String(rows); }
  }
  // La colonne des zones (bibliothèque, cimetière, exil, commandement) est une grille de 2 rangées : si le
  // plateau est bas, la 2e rangée (le commandant) dépasse et se fait couper par `overflow:hidden`.
  // On réduit `--pw` (largeur des piles) pour que les deux rangées tiennent dans la hauteur disponible.
  function fitZones() {
    document.querySelectorAll('.zcol').forEach((z) => {
      if (z.classList.contains('off')) return;
      const host = z.parentElement; if (!host) return;
      const h = host.clientHeight - 8;                     // padding du .zcol
      if (h <= 0) return;
      const cw = parseFloat(getComputedStyle(z).getPropertyValue('--cw')) || 84;
      const fit = Math.floor((h - 4) / (2 * 1.396));        // 2 rangées + l'interligne
      z.style.setProperty('--pw', Math.max(34, Math.min(cw, fit)) + 'px');
    });
  }

  // Textes de capacités écrits en anglais par le moteur (affichage seulement : le moteur les analyse tels quels)
  const ABIL_FR = {
    'Put a +1/+1 counter on CARDNAME.': 'Met un marqueur +1/+1 sur ~.',
    'Sacrifice CARDNAME.': 'Sacrifie ~.',
    'Put a +1/+1 counter on target attacking creature with lesser power.': 'Met un marqueur +1/+1 sur une créature attaquante ciblée de force inférieure.',
    'You may sacrifice a creature.': 'Tu peux sacrifier une créature.',
    'Draw a card.': 'Pioche une carte.',
    'Target creature gets -1/-1 until end of turn.': 'Une créature ciblée gagne -1/-1 jusqu’à la fin du tour.',
    'Sacrifice this artifact: Add one mana of any color.': 'Sacrifie cet artefact : ajoute un mana de la couleur de ton choix.',
  };
  const frAbil = (t) => {
    const s0 = String(t || '');
    if (ABIL_FR[s0]) return ABIL_FR[s0];
    let out = s0;
    for (const [en, fr] of Object.entries(ABIL_FR)) if (out.includes(en)) out = out.split(en).join(fr);
    return out;
  };

  let lastRevIdx = 0; let pendingReveal = null;
  // Dans le journal, chaque pseudo connu prend sa couleur.
  // Un SEUL passage (alternation triée du plus long au plus court) : avec des remplacements
  // successifs, « Micka » venait se réinsérer dans « Micka (2) » déjà coloré et prenait sa couleur.
  function colorPlayerNames(html) {
    const ps = ((V && V.order) || []).map((q) => { const p = V.players[q]; return p ? { name: p.name, color: pcol(q) || p.color } : null; })
      .filter((p) => p && p.name && p.color && String(p.name).trim().length >= 2)
      .sort((a, b) => String(b.name).length - String(a.name).length);
    if (!ps.length) return String(html);
    const byEsc = new Map(ps.map((p) => [esc(p.name), esc(p.color)]));
    const alt = ps.map((p) => esc(p.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    const re = new RegExp('(^|[\\s(>·—,;:«"])(' + alt + ')(?=[\\s.,;:!?»)»—]|$)', 'g');
    // on laisse intactes les balises déjà présentes (références de cartes, etc.)
    return String(html).split(/(<[^>]*>)/).map((seg) => (seg && seg[0] === '<') ? seg
      : seg.replace(re, (m0, pre, nm) => `${pre}<b style="color:${byEsc.get(nm) || 'inherit'}">${nm}</b>`)).join('');
  }

  function renderLog() {
    if (V.seq === lastLogSeq) return;
    lastLogSeq = V.seq;
    // « révèle §0 » : la carte s'affiche en grand chez tout le monde, sauf chez celui qui la révèle
    try {
      if (lastRevIdx > V.log.length || !lastRevIdx) lastRevIdx = V.log.length;
      const rev = []; const revBy = new Set();
      for (let i = lastRevIdx; i < V.log.length; i++) {
        const l = V.log[i]; if (!l || !l.refs || !l.refs.length) continue;
        if (l.pid === PID) continue;
        // Un déclencheur dont le texte dit « … reveal it, put it into your hand » était traduit avec
        // « révèle » : son message contenait « révél » et la carte SOURCE (Mystique forgepierre) partait
        // dans la fenêtre « carte révélée » avec la carte réellement révélée. Un texte cité entre « » n'est
        // pas une révélation : seules les lignes de kind « reveal » (ou sans citation) comptent.
        if (l.kind === 'reveal' || (/révél/i.test(l.msg || '') && !/«/.test(l.msg || ''))) { rev.push(...l.refs); revBy.add(l.pid); }
      }
      lastRevIdx = V.log.length;
      if (rev.length) {
        const ks = [...new Set(rev)]; const by = revBy.size === 1 ? [...revBy][0] : null;
        if (!modal) openModal({ type: 'reveal', keys: ks, by });
        else if (modal.type === 'reveal') openModal({ type: 'reveal', keys: [...new Set((modal.keys || []).concat(ks))], by: modal.by != null && modal.by === by ? by : null });
        else pendingReveal = (pendingReveal || []).concat(ks.map((k) => ({ k, by }))); // une autre fenêtre est ouverte : on attend
      }
    } catch (e) { /* jamais bloquant */ }
    const el = $('#log');
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    const logTop0 = el.scrollTop, logLeft0 = el.scrollLeft;
    el.innerHTML = V.log.slice(-150).map((l) => {
      // Un texte d'aptitude resté en anglais entre guillemets (déclencheur sans traduction côté moteur) : on le traduit ici
      const localize = (m) => String(m).replace(/«\s*([^»]+?)\s*»/g, (all, inner) => {
        const q = inner.trim();
        if (q.length < 12 || !/[A-Za-z]{3}/.test(q) || /[àâçéèêëîïôûùüÿœ]/i.test(q)) return all;
        const c = trLine[q]; if (c) return `« ${c} »`;
        frLine(q); return all;
      });
      // Anciennes lignes du journal restées en anglais (avant la traduction des donjons et des jetons) :
      // on les remet en français à l'affichage pour ne pas laisser d'anglais dans l'historique.
      const legacyFr = (m) => String(m || '')
        .replace(/\bUndercity\b/g, 'Souterrain')
        .replace(/Search your library for a basic land card, reveal it, put it into your hand, then shuffle\.?/gi, 'Cherchez dans votre bibliothèque une carte de terrain de base, révélez-la, mettez-la dans votre main, puis mélangez.')
        .replace(/(\d+) jeton\(s\) (\d+\/\d+) ([A-Za-z ]+?) ([A-Za-z][A-Za-z' -]*?) créé\(s\)\./g, (all, n, p, col, nm) => {
          try { const f = MT.Rules && MT.Rules.frTokDesc ? MT.Rules.frTokDesc(col + ' ' + nm) : (col + ' ' + nm); return `${+n > 1 ? n + ' jetons' : 'un jeton'} ${p} ${f} ${+n > 1 ? 'créés' : 'créé'}.`; } catch (e) { return all; }
        });
      // Les coûts cités dans le journal passent par manaTxt : « {U} » devient une pastille bleue
      let msg = manaTxt(localize(legacyFr(frAbil(l.msg)))).replace(/§(\d+)/g, (_, n) => { const k = l.refs[+n]; return `<span class="cref" data-key="${esc(k)}">${esc(cname(k))}</span>`; });
      // La main du journal est celle à peau claire (✋🏻), pas la main jaune par défaut.
      msg = msg.replace(/\u270B(?!\u{1F3FB})/gu, '\u270B\u{1F3FB}');
      if (l.kind === 'chat') { const p = V.players[l.pid]; msg = `<b style="color:${p ? pcol(l.pid) : '#fff'}">${esc(p ? p.name : '?')}</b> : ${msg}`; }
      else msg = colorPlayerNames(msg); // y compris les lignes système : le pseudo garde sa couleur
      return `<div class="l ${l.kind}">${msg}</div>`;
    }).join('');
    // Si l'utilisateur lit le journal plus haut, réécrire innerHTML remettait scrollTop à 0 :
    // on remet sa position (et on ne suit le bas que s'il y était déjà).
    if (atBottom) el.scrollTop = el.scrollHeight;
    else { el.scrollTop = logTop0; el.scrollLeft = logLeft0; }
  }

  // ---------- Moteur de règles : interface ----------
  let selAtk = null;
  let selBlocker = null, targeting = null, attackDef = null, bottomLeft = null, lastWarnT = 0;
  let shimCache = null;
  function shim() { if (!shimCache || shimCache.V !== V || shimCache.DB !== DB) shimCache = { V, DB, s: Object.assign({}, V, { db: DB }) }; return shimCache.s; }
  const myChoice = () => V && (V.choices || []).find((ch) => ch.pid === PID);
  // Choix non destructif sur une carte (askPick : marqueurs, populate, terrain à poser…).
  // Le moteur envoie la liste exacte `ids` ; les anciennes sauvegardes sans `ids` retombent
  // sur les cartes visibles de la zone demandée, filtrées par le type cité dans la question.
  const pickBfIds = (ch) => {
    if (!ch || ch.kind !== 'pickBf' || !V) return [];
    if (Array.isArray(ch.ids) && ch.ids.length) return ch.ids;
    const p = V.players && V.players[ch.pid]; if (!p) return [];
    const z = ch.zone || 'battlefield';
    const ids = (((p.zones || {})[z]) || []).slice();
    const q = String(ch.q || '');
    return ids.filter((id) => {
      const c = V.cards && V.cards[id]; if (!c) return false;
      if (z === 'battlefield' && !ch.anyCtrl && c.ctrl !== ch.pid) return false;
      if (/créature/i.test(q) && !R().isCreature(DB, c)) return false;
      if (/terrain/i.test(q) && !R().isType(DB, c, 'Land')) return false;
      return true;
    });
  };
  // Mana disponible : réserve du joueur (p.pool, y compris l'incolore {C}) + sources cochées.
  // Renvoie les symboles colorés manquants et le générique restant à couvrir.
  function manqueMana(sel, srcs, costTxt) {
    const need = { W: 0, U: 0, B: 0, R: 0, G: 0 }; let gen = 0;
    for (const m of String(costTxt || '').matchAll(/\{([^}]+)\}/g)) {
      const t = m[1];
      if (/^\d+$/.test(t)) gen += +t;
      else if (t === 'X') continue;
      else if (t.length === 1 && /^[WUBRGC]$/i.test(t)) { if (t.toUpperCase() === 'C') gen++; else need[t.toUpperCase()]++; }
      else if (t.includes('/')) { const f = t.split('/')[0]; if (/^[WUBRG]$/i.test(f)) need[f.toUpperCase()]++; else gen++; }
      else gen++;
    }
    const units = [];
    for (const s of srcs) if (sel.has(s.id)) for (const y of s.syms) units.push(y.split(''));
    const pool = Object.assign({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 }, (me() && me().pool) || {});
    const used = new Set(); const miss = {};
    for (const col of 'WUBRG') {
      let n = need[col];
      const p = Math.min(n, pool[col] || 0); pool[col] -= p; n -= p;
      for (let i = 0; i < units.length && n > 0; i++) if (!used.has(i) && units[i].length === 1 && units[i][0] === col) { used.add(i); n--; }
      for (let i = 0; i < units.length && n > 0; i++) if (!used.has(i) && units[i].includes(col)) { used.add(i); n--; }
      if (n > 0) miss[col] = n;
    }
    const poolGen = Object.values(pool).reduce((a, b) => a + (b || 0), 0);
    const left = Math.max(0, gen - poolGen - (units.length - used.size));
    return { miss, gen: left };
  }
  // Le coût imprimé est-il payable avec les seules sources cochées (+ réserve de mana) ?
  function enoughFor(sel, srcs, costTxt) {
    try { const m = manqueMana(sel, srcs, costTxt); return !m.gen && !Object.keys(m.miss).length; } catch (e) { return false; }
  }
  const COLOR_FR = { W: 'Blanc', U: 'Bleu', B: 'Noir', R: 'Rouge', G: 'Vert', C: 'Incolore' };
  const COLOR_LABEL_KEY = { blanc: 'W', white: 'W', bleu: 'U', blue: 'U', noir: 'B', black: 'B', rouge: 'R', red: 'R', vert: 'G', green: 'G', incolore: 'C', colorless: 'C' };
  const colorSymOfLabel = (lab) => COLOR_LABEL_KEY[String(lab == null ? '' : lab).trim().toLowerCase()] || '';
  const manaLabelHTML = (lab) => {
    const raw = String(lab == null ? '' : lab);
    const col = /\{[^}]+\}/.test(raw) ? '' : colorSymOfLabel(raw);
    return col ? `${manaSymHTML(col, COLOR_FR[col])} ${esc(COLOR_FR[col])}` : manaTxt(raw);
  };
  // Ce qui manque pour payer le coût imprimé avec les seules sources cochées (+ réserve de mana) :
  // renvoie « {1}{G} » ou '' si tout est là (même logique que enoughFor).
  function missingFor(sel, srcs, costTxt) {
    try {
      const m = manqueMana(sel, srcs, costTxt);
      let txt = m.gen ? '{' + m.gen + '}' : '';
      for (const col of 'WUBRG') if (m.miss[col]) txt += ('{' + col + '}').repeat(m.miss[col]);
      return txt;
    } catch (e) { return ''; }
  }
  // Texte avec symboles de mana : « {2}{G} » → vrais symboles Magic (SVG à fond transparent)
  const manaTxt = (txt) => esc(txt).replace(/\{([^}]+)\}/g, (m0, raw) => {
    const k = String(raw).toUpperCase().trim();
    if (k === 'T') return '<span class="pip m-T" title="Engager">⟳</span>';
    if (k === 'Q') return '<span class="pip m-T" title="Dégager">⟲</span>';
    if (k === 'E') return '<span class="pip m-C" title="Énergie">⚡</span>';
    const key = manaSymKey(k);
    const sym = manaSymHTML(key);
    if (sym) return sym;
    return `<span class="symvar">${String(raw).trim()}</span>`;
  });
  // Valeur approximative d'un coût écrit (« {2}{U}{U} » → 4) : sert à proposer un coût alternatif MOINS cher
  // que le coût imprimé (Mindbreak Trap : « pay {0} rather than pay this spell's mana cost »).
  const cNum = (t) => (String(t || '').match(/\{[^}]+\}/g) || []).reduce((a, x) => a + (/^\{(\d+)\}$/.test(x) ? +x.slice(1, -1) : 1), 0);
  const pipsHTML = (pool) => Object.keys(COLOR_FR).filter((k) => pool && pool[k] > 0).map((k) => `<span class="mpool" title="${COLOR_FR[k]} : ${pool[k]}">${manaSymHTML(k, COLOR_FR[k])}<b>${pool[k]}</b></span>`).join('');
  // Lancer une carte (vérifie avant d'envoyer, demande X si besoin)
  // Cartes jouables depuis une autre zone : affichées à droite de la main, séparées et semi-transparentes.
  const ALT_IC = { graveyard: '🪦', exile: '🌀', library: '📚', hand: '✋' };
  const ALT_LBL = { flashback: 'Flashback', escape: 'Évasion', jumpstart: 'Saut', retrace: 'Rétrospection', disturb: 'Perturbation', harmonize: 'Harmonisation', gyCast: 'Cimetière', selfGy: 'Cimetière', gyLand: 'Cimetière', aftermath: 'Aftermath', adventure: 'Aventure', may: 'Jouable', foretell: 'Prédite', plot: 'Préparée', stash: 'Exil', top: 'Dessus', unearth: 'Exhumer', embalm: 'Embaumer', eternalize: 'Éterniser', mdfcBack: 'Verso', advHand: 'Aventure', vengeance: 'Vengeance' };
  let altCache = null;
  function altList() {
    if (!V || V.phase !== 'game' || !V.players[PID] || !V.turn || V.turn.step === 'mulligan') return [];
    if (!altCache || altCache.V !== V) {
      let list = []; try { list = R().altPlays(shim(), PID); } catch (e) { console.error(e); }
      // Une carte en MAIN est déjà visible dans la main : le panneau de droite ne sert qu'aux autres zones
      // (exil, cimetière, bibliothèque). L'aventure d'une carte en main ne s'y affiche donc pas.
      list = (list || []).filter((a) => a && a.zone !== 'hand');
      altCache = { V, list };
    }
    return altCache.list;
  }
  const altOf = (id) => altList().find((a) => a.id === id) || null;
  // Classes dont on peut payer le niveau suivant : rappelées au bout de la main (clic = monter de niveau)
  // « Dragon spells and artifact » → « Dragons et artefacts »
  const FX_W = { creature: 'créatures', artifact: 'artefacts', enchantment: 'enchantements', instant: 'éphémères', sorcery: 'rituels', planeswalker: 'planeswalkers', land: 'terrains', legendary: 'légendaires', noncreature: 'non-créatures', historic: 'historiques', white: 'blancs', blue: 'bleus', black: 'noirs', red: 'rouges', green: 'verts', colorless: 'incolores', multicolored: 'multicolores', permanent: 'permanents', aura: 'Auras', equipment: 'Équipements', vehicle: 'Véhicules' };
  function fxSpells(f) {
    f = (f || '').replace(/\bspells?\b/gi, '').trim(); if (!f) return 'sorts';
    return f.split(/\s+(?:and|or)\s+|,\s*/i).map((part) => part.trim().split(/\s+/).map((w) => FX_W[w.toLowerCase()] || (w.charAt(0).toUpperCase() + w.slice(1) + (/s$/.test(w) ? '' : 's'))).join(' ')).filter(Boolean).join(' et ');
  }
  function fxPhrase(x) {
    const m = x.m || x; const n = m.n;
    switch (x.k) {
      case 'flash': return `tu peux lancer tes ${esc(fxSpells(m.f))} comme s’ils avaient le flash`;
      case 'land': return x.txt ? manaTxt(x.txt) : `tu peux jouer ${n || 1} terrain${n > 1 ? 's' : ''} en plus à chacun de tes tours`;
      case 'nomax': return 'tu n’as pas de taille maximale de main';
      case 'maxhand': return `ta taille maximale de main est de ${n}`;
      case 'gyLands': return 'tu peux jouer des terrains depuis ton cimetière';
      case 'topLands': return 'tu peux jouer des terrains depuis le dessus de ta bibliothèque';
      case 'topAll': return 'tu peux jouer la carte du dessus de ta bibliothèque';
      case 'topSpells': return `tu peux lancer des ${esc(fxSpells(m.f))} depuis le dessus de ta bibliothèque`;
      case 'lookTop': return 'tu peux regarder la carte du dessus de ta bibliothèque à tout moment';
      case 'revealTop': return 'la carte du dessus de ta bibliothèque est révélée';
      case 'tax': return `les ${esc(fxSpells(m.f))}${m.opp ? ' de tes adversaires' : ''} coûtent ${n} de plus`;
      default: return null;
    }
  }
  function classLvls() {
    if (!V || V.phase !== 'game' || !V.turn || V.turn.step === 'mulligan' || !V.players[PID]) return [];
    const out = [];
    for (const id of V.players[PID].zones.battlefield) {
      const c = V.cards[id]; const d = c && DB[c.key]; if (!d || c.hidden || !/\bClass\b/.test(d.type || '')) continue;
      const ai = R().info(DB, c).acts.findIndex((ab) => /^Level \d+$/i.test(ab.effect));
      if (ai >= 0 && R().activateCheck(shim(), PID, id, ai, {}).ok) out.push({ id, ai, cost: R().info(DB, c).acts[ai].cost });
    }
    return out;
  }
  function altHTML() {
    const list = altList(); const lv = classLvls(); if (!list.length && !lv.length) return '';
    return `<div class="alt-zone" data-zone="altplay" data-pid="${PID}" title="Cartes jouables depuis le cimetière, l’exil ou la bibliothèque (double-clic pour jouer, clic droit pour les options)">${list.map((a) => cardHTML(a.id, 'alt', { inner: `<span class="alt-badge">${ALT_IC[a.zone] || ''} ${esc(a.ways.map((w) => ALT_LBL[w.alt] || w.alt).filter((x, k, arr) => arr.indexOf(x) === k).join(' / '))}</span>` })).join('')}${lv.map((x) => `<div class="lvl-ghost" data-lvl="${x.id}:${x.ai}" title="Clic : passer la Classe au niveau ${(V.cards[x.id].level || 1) + 1} (${esc(x.cost)})">${cardHTML(x.id, 'lvl', { inner: `<span class="alt-badge">⬆ Niveau ${(V.cards[x.id].level || 1) + 1}</span>` })}</div>`).join('')}</div>`;
  }
  function playAlt(id) {
    const a = altOf(id); if (!a) { toast('Cette carte n’est plus jouable.'); return; }
    const w = a.ways[0];
    if (w.special) { const chk = R().specialCheck(shim(), PID, id, w.alt); if (!chk.ok) { toast(chk.why); return; } act({ type: 'special', id, kind: w.alt }); return; }
    tryCast(id, { alt: w.alt, half: w.half });
  }
  // Cyclage depuis la main (cyclage, recyclage de terrain…)
  const ptr = { x: 200, y: 200 };
  document.addEventListener('pointermove', (e) => { ptr.x = e.clientX; ptr.y = e.clientY; }, true);
  const cycleMod = (id) => { const c = V.cards[id]; return c && c.key && DB[c.key] ? R().info(DB, c).rmods.find((m) => m.k === 'cycling') : null; };
  const canCycle = (id) => { const loc = V.players[PID] && V.players[PID].zones.hand.includes(id); return !!(loc && cycleMod(id) && R().specialCheck(shim(), PID, id, 'cycling').ok); };
  const cycleLabel = (m) => `♻ ${m.find ? 'Recycler (' + m.find + ')' : 'Recycler'} ${m.cost}`;
  function tryCast(id, opts) {
    opts = Object.assign({}, opts || {});
    const c = V.cards[id]; const d = c && DB[c.key]; if (!d) return;
    // Carte modale double face (712.12 : Clearwater Pathway // Murkwater Pathway, Shatterskull Smashing // …)
    // jouée depuis la main : demander quelle face jouer dès que les deux sont possibles.
    if (d.layout === 'modal_dfc' && d.faces && d.faces.length > 1
      && V.players[PID] && V.players[PID].zones.hand.includes(id)
      && opts.back == null && opts.alt !== 'mdfcBack' && !opts.noFace) {
      const cf = R().castCheck(shim(), PID, id, opts);
      const cr = R().castCheck(shim(), PID, id, Object.assign({}, opts, { back: true }));
      if (cf.ok && cr.ok) {
        const fl = (f) => {
          const land = /\bLand\b/.test(f.type || '') && !/\b(Instant|Sorcery|Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(f.type || '');
          return { land, nm: f.nameFr || f.name || '', cost: f.cost || '' };
        };
        const f0 = fl(d.faces[0]), f1 = fl(d.faces[1]);
        const row = (f, vers, back) => ({
          label: `${f.land ? '🌍 Jouer le terrain' : '✨ Lancer'} « ${f.nm} » (${vers})${f.cost ? ' ' + f.cost : ''}`,
          html: `${f.land ? '🌍 Jouer le terrain' : '✨ Lancer'} « ${esc(f.nm)} » (${vers})${f.cost ? ' ' + manaTxt(f.cost) : ''}`,
          fn: () => tryCast(id, Object.assign({}, opts, { back }))
        });
        setTimeout(() => showMenu(ptr.x, ptr.y, [{ title: cname(c.key) }, row(f0, 'recto', false), row(f1, 'verso', true)], true, 700), 0);
        return;
      }
      if (!cf.ok && cr.ok) opts.back = true;
      else if (cf.ok && !cr.ok) opts.back = false;
    }
    const faceD = (opts.back && d.faces && d.faces[1]) ? Object.assign({}, d, d.faces[1]) : d;
    // Carte avec cyclage en main : choix « la jouer » ou « la recycler » (ou recyclage direct si on ne peut pas la jouer)
    const cm = !opts.noCycle && V.players[PID].zones.hand.includes(id) && cycleMod(id);
    if (cm && canCycle(id)) {
      const ok = R().castCheck(shim(), PID, id, Object.assign({}, opts)).ok;
      if (!ok) { act({ type: 'special', id, kind: 'cycling' }); return; }
      const isLand = /\bLand\b/.test(faceD.type || '');
      setTimeout(() => showMenu(ptr.x, ptr.y, [{ title: cname(c.key) }, { label: isLand ? '🌍 Jouer le terrain' : '✨ Lancer le sort', fn: () => tryCast(id, Object.assign({}, opts, { noCycle: true })) }, { label: cycleLabel(cm), fn: () => act({ type: 'special', id, kind: 'cycling' }) }], true, 700), 0);
      return;
    }
    const cost = String(faceD.cost || '');
    if (/\{X\}/.test(cost) && opts.x == null && !/\bLand\b/.test(faceD.type || '')) { const x = askNum('Valeur de X ?', 1); if (x == null) return; opts.x = x; }
    let chk = R().castCheck(shim(), PID, id, opts);
    // Coût alternatif en points de vie (« If you control a Swamp, you may pay 4 life rather than pay this
    // spell's mana cost » — Dégommage) : sans ce choix, le sort était refusé faute de mana, ou payé en engageant.
    // Coût alternatif moins cher que le coût imprimé (points de vie — Dégommage — ou « pay {0} rather than
    // pay this spell's mana cost » — Mindbreak Trap) : sans ce choix, le sort était refusé faute de mana.
    const altWays = (V.players[PID] && V.players[PID].zones.hand.includes(id) && opts.hAlt == null && !opts.noAlt && R().handAlts)
      ? (R().handAlts(shim(), PID, c) || []).map((h, k) => ({ h, k })).filter((x) => x.h && x.h.ok && !x.h.morph
        && ((x.h.life || 0) > 0 || (x.h.cost && cNum(x.h.cost) < cNum(d.cost || '')) || (x.h.pick && x.h.cands.length))) : [];
    const lifeAlts = altWays.filter((x) => !x.h.pick);
    if (!chk.ok && !shiftDown && !forceOn && !altWays.length) {
      // Carte injouable mais qui a une autre façon d'arriver : ninjutsu (Yuriko), prédire, cyclage…
      // Le double-clic, geste naturel, ne doit pas se contenter d'un refus.
      const sp = (R().info(DB, c).rmods || []).filter((m) => m && ['ninjutsu', 'foretell'].includes(m.k)
        && R().specialCheck(shim(), PID, id, m.k).ok);
      if (sp.length === 1) { act({ type: 'special', id, kind: sp[0].k }); return; }
      if (sp.length > 1) {
        setTimeout(() => showMenu(ptr.x, ptr.y, [{ title: cname(c.key) }, ...sp.map((m) => ({ label: m.k === 'ninjutsu' ? `🥷 Ninjutsu ${m.cost}` : `🔮 Prédire (${m.cost})`, fn: () => act({ type: 'special', id, kind: m.k }) }))], true, 700), 0);
        return;
      }
      toast(chk.why + ' (⚡ Forcé, ou Maj maintenue, pour le faire quand même)'); return;
    }
    if (altWays.length && (opts.castAlt == null)) {
      const items = [{ title: cname(c.key) }];
      if (chk.ok) items.push({ label: `Payer le coût normal ${d.cost || ''}`, fn: () => tryCast(id, Object.assign({}, opts, { castAlt: false, noAlt: true })) });
      for (const { h, k } of lifeAlts.slice(0, 2)) items.push({ label: (h.life || 0) > 0 ? `🩸 Payer ${h.life} PV à la place du coût de mana` : `💠 Payer ${h.cost} à la place du coût de mana`, fn: () => tryCast(id, Object.assign({}, opts, { hAlt: k, castAlt: true })) });
      // Coût alternatif qui demande de sacrifier une créature (Flare of Fortitude) : une ligne par candidat
      const PICKV = { sac: 'Sacrifier', exile: 'Exiler', return: 'Renvoyer', mutate: 'Muter sur' };
      for (const { h, k } of altWays.filter((x) => x.h.pick)) {
        // Coût « engage N créatures » (Sephara) : une seule ligne, le choix des créatures se fait au lancement
        if (h.pick === 'tap') { items.push({ label: `💠 Payer ${h.cost || ''} et engager ${h.tapLbl || h.tapN + ' créatures'} à la place du coût de mana`, fn: () => tryCast(id, Object.assign({}, opts, { hAlt: k, castAlt: true })) }); continue; }
        for (const x of h.cands.slice(0, 8))
          items.push({ label: `🩸 ${PICKV[h.pick] || 'Choisir'} ${cname(V.cards[x].key)} à la place du coût de mana`, fn: () => tryCast(id, Object.assign({}, opts, { hAlt: k, pick: x, castAlt: true })) });
      }
      if (items.length > 1) { setTimeout(() => showMenu(ptr.x, ptr.y, items, true, 700), 0); return; }
    }
    // Aventure : le double-clic (geste naturel) doit demander « créature » ou « aventure »
    if (chk.ok && d.layout === 'adventure' && d.faces && d.faces[1] && opts.half == null) {
      const creOk = R().castCheck(shim(), PID, id, Object.assign({}, opts, { half: 0 })).ok;
      const advOk = R().castCheck(shim(), PID, id, Object.assign({}, opts, { half: 1 })).ok;
      if (creOk && advOk) {
        const n0 = d.faces[0].nameFr || d.faces[0].name, n1 = d.faces[1].nameFr || d.faces[1].name;
        setTimeout(() => showMenu(ptr.x, ptr.y, [{ title: cname(c.key) },
          { label: `Lancer « ${n0} » (créature)`, fn: () => tryCast(id, Object.assign({}, opts, { half: 0 })) },
          { label: `🗺 Lancer l’aventure « ${n1} » ${d.faces[1].cost || ''}`, html: `🗺 Lancer l’aventure « ${esc(n1)} » ${manaTxt(d.faces[1].cost || '')}`, fn: () => tryCast(id, Object.assign({}, opts, { half: 1 })) }], true, 700), 0);
        return;
      }
      if (advOk && !creOk) opts.half = 1;
    }
    // Kicker : si on peut aussi payer le coût de kicker, on demande
    const k0 = opts.kick == null && (R().info(DB, c).text || '').match(/^(Multikicker|Kicker|Offspring) ((?:\{[^}]+\})+)\s*(?:\(|$)/m);
    const km = k0 && { 1: k0[2], multi: k0[1] === 'Multikicker', lbl: k0[1] === 'Offspring' ? 'progéniture' : 'kicker' };
    if (km && km.multi && chk.ok) { const r = prompt(`Multikicker ${km[1]} : combien de fois ?`, 0); if (r == null) return; opts.kick = Math.max(0, parseInt(r, 10) || 0) || false; }
    else if (km && chk.ok && R().castCheck(shim(), PID, id, Object.assign({}, opts, { kick: true })).ok) {
      setTimeout(() => showMenu(ptr.x, ptr.y, [{ title: cname(c.key) }, { label: 'Avec ' + km.lbl, html: `✨ Avec ${km.lbl} (+${manaTxt(km[1])})`, fn: () => tryCast(id, Object.assign({}, opts, { kick: true })) }, { label: 'Sans ' + km.lbl, fn: () => tryCast(id, Object.assign({}, opts, { kick: false })) }], true, 700), 0);
      return;
    }
    // Coût additionnel facultatif (blight, waterbend, révéler un Dragon, Defiler of Vigor)
    const ocs = opts.opt == null && chk.ok && R().optCosts ? R().optCosts(shim(), PID, c) : [];
    if (ocs.length) { const items = [{ title: cname(c.key) }];
      for (const o of ocs) { if (o.k === 'reveal') { for (const x of o.cands.slice(0, 12)) items.push({ label: `Avec ${o.lab} : ${cname(V.cards[x].key)}`, fn: () => tryCast(id, Object.assign({}, opts, { opt: o.k, optPick: x })) }); }
        else if (R().castCheck(shim(), PID, id, Object.assign({}, opts, { opt: o.k })).ok) items.push({ label: `Avec ${o.lab}`, fn: () => tryCast(id, Object.assign({}, opts, { opt: o.k })) }); }
      if (items.length > 1) { items.push({ label: 'Sans coût additionnel', fn: () => tryCast(id, Object.assign({}, opts, { opt: false })) }); setTimeout(() => showMenu(ptr.x, ptr.y, items, true, 700), 0); return; } }
    // Sort à modes (Tiered, « Choisissez un mode », Spree, Entwine, modes conditionnels…) : choisir le mode AVANT de payer,
    // après le kicker / le coût additionnel (certains modes dépendent de « si le sort a été kické / si le coût a été payé »).
    if (opts.modeSel == null && chk.ok && R().castModeChoices) {
      let mc = null;
      try { mc = R().castModeChoices(shim(), PID, id, opts); } catch (e) { mc = null; }
      const okC = mc && mc.choices ? mc.choices.filter((x) => x.ok) : [];
      if (okC.length > 1) {
        const lab = (x) => { const suf = x.cost ? ' (' + x.cost + ')' : ''; let s2 = x.label || ''; if (suf && s2.endsWith(suf) && s2.slice(0, -suf.length).includes(x.cost)) s2 = s2.slice(0, -suf.length); return s2; };
        setTimeout(() => showMenu(ptr.x, ptr.y, [{ title: cname(c.key) }, ...okC.map((x) => ({ label: lab(x), html: manaTxt(lab(x)), fn: () => tryCast(id, Object.assign({}, opts, { modeSel: x.idx })) }))], true, 700), 0);
        return;
      }
      if (okC.length === 1) { opts.modeSel = okC[0].idx; chk = R().castCheck(shim(), PID, id, opts); }
    }
    // Mue / méga mue / déguisement : proposer la face cachée au lieu de jouer face visible d'office
    if (opts.hAlt == null && !opts.noMorph && V.players[PID] && V.players[PID].zones.hand.includes(id) && R().handAlts) {
      const ha = R().handAlts(shim(), PID, c) || [];
      const mi = ha.findIndex((h) => h && h.morph);
      if (mi >= 0) {
        const h = ha[mi];
        setTimeout(() => showMenu(ptr.x, ptr.y, [
          { title: cname(c.key) },
          { label: '🕶 Jouer face cachée', html: `🕶 Face cachée (${h.morph}) : ${manaTxt(h.cost || '{3}')} — créature 2/2 sans nom`, fn: () => tryCast(id, Object.assign({}, opts, { hAlt: mi })) },
          { label: '✨ Jouer face visible', html: `✨ Face visible : ${manaTxt(d.cost || '')}`, fn: () => tryCast(id, Object.assign({}, opts, { noMorph: true })) },
        ], true, 700), 0);
        return;
      }
    }
    // Paiement manuel : selon le réglage ⚙ « Sources pour payer », on demande quelles sources
    // engager (toujours, ou seulement quand plusieurs choix de sources sont possibles).
    try {
      const cc = V.cards[id]; const dd = cc && DB[cc.key]; const mine = V.players[PID] && V.players[PID].zones.hand.includes(id);
      if (mine && dd && /\{[^}]+\}/.test(dd.cost || '') && !opts.free && !opts.paySrc && !opts.opt) {
        const pm = payMode();
        if (pm !== 'auto') {
          const srcs = (R().paySources && R().paySources(shim(), PID)) || [];
          const auto = pm === 'smart' && paieSansChoix(shim(), PID, id, opts, chk);
          if (srcs.length && !auto) { openModal({ type: 'pay', id, opts }); return; }
        }
      }
    } catch (e) { /* en cas de souci, paiement automatique */ }
    act(Object.assign({ type: 'cast', id }, opts));
  }
  // Réglage des sources de mana : automatique, demander seulement s'il y a plusieurs choix, ou toujours demander.
  function payMode() {
    const m = LS.get('mt.payMode', null);
    if (m === 'auto' || m === 'smart' || m === 'always') return m;
    return LS.get('mt.manualPay', true) === false ? 'auto' : 'smart';
  }
  // Paiement sans choix : quand une seule combinaison de sources peut payer le coût,
  // la fenêtre « quelles sources engager ? » est inutile : le jeu paie directement.
  function paieSansChoix(sh, pid, id, opts, chk) {
    try {
      if (!chk || !chk.ok || !chk.plan) return false;
      const plan = chk.plan;
      if (plan.life || chk.convoke || chk.delve) return false;
      const use = [...new Set([...(plan.taps || []), ...(plan.sacs || [])])];
      // Déjà assez de mana dans la réserve (ex. terrain engagé à la main) : rien à choisir.
      if (!use.length) return true;
      const ids = ((R().paySources && R().paySources(sh, pid)) || []).map((x) => x.id);
      for (const s of use) {
        const allowed = ids.filter((x) => x !== s);
        if (!allowed.length) continue;
        if (R().castCheck(sh, pid, id, Object.assign({}, opts, { paySrc: allowed })).ok) return false;
      }
      return true;
    } catch (e) { return false; }
  }
  // Engager une source de mana (demande la couleur si plusieurs choix)
  function tapForMana(id, x, y) {
    const c = V.cards[id];
    if (R().canTapForMana && !R().canTapForMana(shim(), c)) {
      const why = c.tapped ? 'déjà engagé' : (c.sick && !(R().kwOf(shim(), c) || {}).haste ? 'mal d’invocation' : 'pas disponible');
      toast(`${cname(c.key)} ne peut pas produire de mana maintenant (${why}).`);
      return true;
    }
    const units = R().manaUnits(shim(), c);
    // Capacité de mana accordée à ce terrain par un effet (Emrakul, the Exigent Doom : « {T}: Add {C}{C} »
    // en plus de ses capacités) : le joueur choisit entre sa production habituelle et l'octroi.
    const gr = R().grantedMana ? R().grantedMana(shim(), c) : null;
    if (gr) {
      showMenu(x, y, [{ title: `Engager ${cname(c.key)}` },
        { label: 'Mana habituel' + (units ? ' (' + units.map((u) => u.join('/')).join(', ') + ')' : ''),
          html: 'Mana habituel' + (units ? ' — ' + manaTxt(units.map((u) => '{' + u[0] + '}').join('')) : ''), fn: () => act({ type: 'tapMana', id }) },
        { label: '💧 {T} : ajouter {C}{C}', html: '💧 {T} : ajouter {C}{C}', fn: () => act({ type: 'tapMana', id, grant: 1 }) },
        '-', { label: '✖ Annuler', cls: 'cancel', fn: () => hideMenu() }], true, 700);
      return true;
    }
    if (!units) return false;
    const multi = units.find((u) => u.length > 1);
    if (!multi) { act({ type: 'tapMana', id }); return true; }
    const item = (col) => ({ label: COLOR_FR[col], html: `${manaTxt('{' + col + '}')} ${COLOR_FR[col]}`, fn: () => act({ type: 'tapMana', id, color: col }) });
    // Couleurs « naturelles » de la carte (Montagne → rouge ; terrain bicolore → ses 2 couleurs) ;
    // les couleurs en plus données par un autre permanent (Lanterne chromatique…) restent sous « Autre couleur ».
    const own = ownColors(c).filter((col) => multi.includes(col));
    if (own.length && own.length < multi.length) {
      if (own.length === 1) { act({ type: 'tapMana', id, color: own[0] }); return true; }
      showMenu(x, y, [{ title: 'Quelle couleur ?' }, ...own.map(item), '-', { label: '🌈 Autre couleur…', fn: () => setTimeout(() => showMenu(x, y, [{ title: 'Quelle couleur ?' }, ...multi.map(item), '-', { label: '✖ Annuler', fn: () => hideMenu() }], true, 700), 0) },
        { label: '✖ Annuler', fn: () => hideMenu() }], true, 700);
      return true;
    }
    showMenu(x, y, [{ title: 'Quelle couleur ?' }, ...multi.map(item), '-', { label: '✖ Annuler', fn: () => hideMenu() }], true, 700);
    return true;
  }
  function ownColors(c) {
    const d = DB[c.key]; if (!d) return [];
    const type = d.type || '', text = R().info(DB, c).text || '';
    if (/any color|any type/i.test(text)) return [];
    const out = new Set();
    for (const [t, col] of [['Plains', 'W'], ['Island', 'U'], ['Swamp', 'B'], ['Mountain', 'R'], ['Forest', 'G']]) if (new RegExp('\\b' + t + '\\b').test(type)) out.add(col);
    for (const line of text.split('\n')) if (/\bAdd\b/.test(line)) for (const m of line.matchAll(/\{([WUBRGC])\}/g)) out.add(m[1]);
    return [...out];
  }
  function activateAb(id, idx) {
    const c = V.cards[id]; const ab = c && R().info(DB, c).acts[idx]; if (!ab) return;
    // X défini par la carte elle-même (« where X is the number of Islands you control ») :
    // le moteur le calcule, inutile de demander une valeur au joueur. Seul un coût {X} se demande.
    const eff = String(ab.effect || '');
    const xAuto = !/\{X\}/i.test(String(ab.cost || '')) && /\bX\s+(?:is|equals|est|étant)\b/i.test(eff);
    let x; if (!xAuto && /\{X\}|\bX\b/.test(ab.cost + ab.effect)) { x = askNum('Valeur de X ?', 1); if (x == null) return; }
    const any = /any color|any type|^choose a color/i.test(ab.effect);
    // « … in your commander's color identity » : les cinq couleurs ne sont jamais proposées (cf. Rules.manaColors)
    const cols = R().manaColors ? R().manaColors(shim(), PID, ab.effect + ' ' + (R().info(DB, c) || {}).text || '') : (any ? ['W', 'U', 'B', 'R', 'G'] : []);
    if (ab.mana && cols.length > 1) {
      setTimeout(() => showMenu(menuPos.x, menuPos.y, [{ title: 'Quelle couleur ?' }, ...cols.map((col) => ({ label: COLOR_FR[col], html: `${manaTxt('{' + col + '}')} ${COLOR_FR[col]}`, fn: () => act({ type: 'activate', id, idx, x, color: col }) })),
        '-', { label: '✖ Annuler', fn: () => hideMenu() }], true, 700), 0); // rien n'est payé tant que la couleur n'est pas choisie
      return;
    }
    act({ type: 'activate', id, idx, x });
  }

  // ---------- Flèches de combat (pointillés animés) ----------
  const arrowSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  arrowSvg.id = 'arrows'; document.body.appendChild(arrowSvg);
  function drawArrows() {
    const cb = V && V.phase === 'game' && V.combat;
    if (!cb || !cb.attackers || !Object.keys(cb.attackers).length) { arrowSvg.innerHTML = ''; return; }
    const center = (el, side) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: side === 'top' ? r.top + 4 : side === 'bottom' ? r.bottom - 4 : r.top + r.height / 2, ok: r.width > 0 }; };
    const cardEl = (id) => document.querySelector(`.bf .card[data-id="${CSS.escape(String(id))}"]`);
    const paths = [];
    const arrow = (a, b, cls) => {
      if (!a.ok || !b.ok) return;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - Math.min(80, Math.abs(b.x - a.x) * 0.25 + 20);
      paths.push(`<path class="${cls}" d="M${a.x},${a.y} Q${mx},${my} ${b.x},${b.y}" marker-end="url(#ah-${cls})"/>`);
    };
    for (const aid of Object.keys(cb.attackers)) {
      const ae = cardEl(aid); if (!ae) continue;
      // Bloquée : la flèche de l'attaquant va vers chacun de ses bloqueurs (2 bloqueurs → 2 flèches)
      const blks = Object.keys(cb.blockers || {}).filter((bid) => blocksOf(cb, bid).includes(aid)).map(cardEl).filter(Boolean);
      if (blks.length) { for (const be of blks) arrow(center(ae), center(be), 'atk'); continue; }
      const pwId = cb.pw && cb.pw[aid];
      if (pwId) { const te = cardEl(pwId); if (te) arrow(center(ae), center(te), 'atk'); continue; }
      // Attaque du joueur : la flèche va vers le centre de son plateau, côté joueur (loin de sa ligne de front).
      const bf = document.querySelector(`.board[data-board="${CSS.escape(cb.attackers[aid])}"] .bf`);
      if (bf) { const r = bf.getBoundingClientRect(); const mineB = cb.attackers[aid] === PID; arrow(center(ae), { x: r.left + r.width / 2, y: mineB ? r.bottom - 18 : r.top + 18, ok: r.width > 0 }, 'atk'); }
    }
    const mk = (c, col) => `<marker id="ah-${c}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${col}"/></marker>`;
    arrowSvg.setAttribute('width', innerWidth); arrowSvg.setAttribute('height', innerHeight);
    arrowSvg.innerHTML = `<defs>${mk('atk', '#ff5a4f')}${mk('blk', '#4fa8ff')}</defs>${paths.join('')}`;
  }
  let lastLargeur = innerWidth;
  addEventListener('resize', () => {
    drawArrows(); fitZones();
    // Largeur de la page changée (viewport élargi par fitPhone, barre du navigateur, rotation) :
    // les dispositions du tri automatique et fitBoards avaient été calculées pour l'ancienne largeur.
    if (innerWidth !== lastLargeur) {
      lastLargeur = innerWidth;
      if (V && V.phase === 'game' && !document.getElementById('game').hidden) {
        clearTimeout(relayoutT);
        relayoutT = setTimeout(() => { try { LOC = {}; locPending = 0; renderGame(); } catch (e) { /* ignore */ } }, 120);
      }
    }
  });
  document.addEventListener('scroll', () => drawArrows(), true);

  // ---------- Bulle de rappels ----------
  let tipActs = [];
  function computeTips() {
    const m = me(); const t = V.turn; const S = shim();
    if (!m || !m.deck || m.lost || !t || !t.step || t.step === 'mulligan' || V.winner) return [];
    const tips = []; tipActs = [];
    const ref = (key) => `<span class="cref" data-key="${esc(key)}">${esc(cname(key))}</span>`;
    const list = (keys, max) => keys.slice(0, max || 4).map(ref).join(', ') + (keys.length > (max || 4) ? '…' : '');
    const btn = (label, fn) => { tipActs.push(fn); return { label, i: tipActs.length - 1 }; };
    const myTurn = t.pid === PID;
    const prio = V.prio && V.prio.pid === PID && !(V.choices || []).length;
    const rm = R().ruleMods(S, PID);
    const card = (id) => V.cards[id];
    const isLandC = (id) => { const d = DB[card(id).key]; return d && /\bLand\b/.test(d.type || '') && !/\b(Instant|Sorcery|Creature)\b/.test(d.type || ''); };
    const hand = m.zones.hand.filter((id) => card(id) && !card(id).hidden);
    const playable = (id) => R().castCheck(S, PID, id, {}).ok;

    // À faire à la main (effets non reconnus ce tour-ci)
    const turnStart = V.log.map((l) => l.kind).lastIndexOf('turn');
    const recent = V.log.slice(Math.max(0, turnStart));
    // Un effet « à faire à la main » disparaît dès que tu as fait une correction manuelle après lui.
    const todo = recent.filter((l) => l.kind === 'manual' && l.pid === PID && !/doit (défausser|sacrifier)/.test(l.msg)
      && !recent.some((l2) => l2.i > l.i && l2.pid === PID && /^✋ /.test(l2.msg))).slice(-3);
    for (const l of todo) tips.push({ id: 'todo:' + l.i, cls: 'todo', ic: '✋', html: manaTxt(l.msg.replace(/^✋\s*/, '')).replace(/§(\d+)/g, (_, n) => ref(l.refs[+n])) });

    if (myTurn) {
      const landsLeft = rm.lands - (m.landsPlayed || 0);
      const before = ['upkeep', 'draw', 'main1', 'bcombat', 'attackers', 'blockers', 'fsdamage', 'damage', 'ecombat', 'main2'].includes(t.step);
      if (landsLeft > 0 && before) {
        const lands = hand.filter(isLandC);
        const extra = rm.src.filter((x) => x.k === 'land').map((x) => x.key).filter(Boolean);
        const other = [];
        if (rm.gyLands && m.zones.graveyard.some((id) => card(id) && !card(id).hidden && isLandC(id))) other.push('depuis ton cimetière');
        if ((rm.topLands || rm.topAll) && m.zones.library[0] && card(m.zones.library[0]) && !card(m.zones.library[0]).hidden && isLandC(m.zones.library[0])) other.push('du dessus de ta bibliothèque');
        if (lands.length || other.length) {
          const what = (m.landsPlayed || 0) === 0 ? 'Tu n’as pas encore joué de terrain ce tour-ci' : `Tu peux encore jouer <b>${landsLeft}</b> terrain(s) ce tour-ci`;
          tips.push({ id: 'land:' + (m.landsPlayed || 0), ic: '🌱', html: `${what}${extra.length ? ` (grâce à ${list([...new Set(extra)])})` : ''}${other.length ? ' — possible ' + other.join(' ou ') : ''}.` });
        }
      }
      if (t.step === 'main1' || t.step === 'upkeep' || t.step === 'draw' || t.step === 'bcombat') {
        const att = m.zones.battlefield.filter((id) => card(id) && !card(id).hidden && R().canAttack(S, card(id)));
        if (att.length) tips.push({ id: 'atk', ic: '⚔', html: `${att.length} créature(s) peuvent attaquer.`, btn: t.step === 'main1' && prio && !V.stack.length ? btn('Combat', () => act({ type: 'pass' })) : null });
      }
      if (t.step === 'main2' || t.step === 'end') {
        const over = rm.nomax ? 0 : m.zones.hand.length - rm.maxHand;
        if (over > 0) tips.push({ id: 'disc', ic: '🗑', html: `Tu as ${m.zones.hand.length} cartes en main : tu devras en défausser ${over} à la fin du tour${hand.some((id) => !isLandC(id) && playable(id)) ? ' (ou en jouer)' : ''}.` });
      }
    }
    // Réductions de coût et sorts gratuits sur les cartes en main (Éminence, Incubateur d'Urza, Dracogenèse…)
    {
      const reds = rm.src.filter((x) => x.k === 'reduce' && x.m);
      const frees = rm.src.filter((x) => x.k === 'free' && x.m);
      // Effet générique (« Tes sorts de Dragon coûtent ① de moins »), sans citer les cartes, s'il y a une carte concernée en main.
      const fFr = (f) => { f = String(f || '').trim(); if (!f) return 'Tes sorts'; return 'Tes sorts de ' + f.split(' ').map((w) => (TYPE_FR[w.charAt(0).toUpperCase() + w.slice(1)] || w).toLowerCase()).join(' '); };
      const groups = new Map();
      const addG = (x, free) => { const g = (free ? 'free|' : 'red|') + (x.m.f || ''); const o = groups.get(g) || { free, f: x.m.f, n: 0, ids: new Set() }; if (!o.ids.has(x.id + '|' + x.key)) { o.ids.add(x.id + '|' + x.key); o.n += x.m.n || 0; } groups.set(g, o); };
      for (const id of hand) {
        if (isLandC(id)) continue;
        const c = card(id);
        for (const x of frees) if (R().matchF(S, c, x.m.f)) addG(x, true);
        for (const x of reds) if (!(x.m.other && x.id === id) && R().matchF(S, c, x.m.f)) addG(x, false);
      }
      const lines = [...groups.values()].map((g) => g.free ? `${fFr(g.f)} sont <b>gratuits</b>` : `${fFr(g.f)} coûtent ${manaSymHTML(String(g.n), `${g.n} mana générique`) || `<span class="pip m-C" title="${g.n} mana générique">${g.n}</span>`} de moins`);
      if (lines.length) tips.push({ id: 'red', ic: '💰', html: lines.join('<br>') + '.' });
    }
    // Capacités déclenchées « de masse » de mes permanents (le moteur les fait, mais il faut y penser en jouant)
    {
      const EV = { allyAttacks: 1, youAttack: 1, creatureEtb: 1, creatureDies: 1, cast: 1, landfall: 1 };
      const seen = new Set(); const lines = [];
      const evFr = (t) => {
        const f = t.f || {}; const ff = f.filter ? esc(f.filter) : '';
        switch (t.ev) {
          case 'allyAttacks': return `quand ${ff ? 'un ' + ff : 'une de tes créatures'}${f.minPow ? ' (force ≥ ' + f.minPow + ')' : ''} attaque`;
          case 'youAttack': return 'quand tu attaques';
          case 'creatureEtb': return `quand ${f.another ? 'une autre' : 'une'} ${f.filter ? esc(TYPE_FR[f.filter.charAt(0).toUpperCase() + f.filter.slice(1)] || f.filter) : 'créature'}${f.you ? ' à toi' : ''}${f.minPow ? ' de force ≥ ' + f.minPow : ''} arrive`;
          case 'allyCdmg': return `quand ${f.filter ? 'un ' + esc(TYPE_FR[f.filter.charAt(0).toUpperCase() + f.filter.slice(1)] || f.filter) : 'une créature'} à toi blesse un joueur`;
          case 'creatureDies': return `quand ${f.another ? 'une autre' : 'une'} créature${f.you ? ' à toi' : ''} meurt`;
          case 'cast': return `quand tu lances un sort${ff ? ' « ' + ff + ' »' : ''}`;
          case 'landfall': return 'quand un terrain arrive sous ton contrôle';
        }
        return '';
      };
      for (const id of m.zones.battlefield.concat(m.zones.command || [])) {
        const c = card(id); if (!c || c.hidden || c.faceDown || !c.key) continue;
        const inCmd = (m.zones.command || []).includes(id);
        for (const t of R().info(DB, c).trig) {
          if (!EV[t.ev] || (inCmd && !/command zone/i.test(t.text))) continue;
          const k = c.key + '|' + t.text; if (seen.has(k)) continue; seen.add(k);
          const eff = effFr(t.eff.replace(/CARDNAME/g, '~').replace(/\.$/, ''));
          lines.push(`${ref(c.key)} — ${evFr(t)} : <i>${manaTxt(eff.length > 70 ? eff.slice(0, 68) + '…' : eff)}</i>`);
        }
      }
      if (lines.length) tips.push({ id: 'trig', cls: 'info', ic: '🔁', html: 'À ne pas oublier : ' + lines.slice(0, 6).join('<br>') });
    }
    if (prio) {
      const top = m.zones.library[0];
      if (top && card(top) && !card(top).hidden && playable(top)) tips.push({ id: 'top:' + top, ic: '📚', html: `Tu peux jouer la carte du dessus de ta bibliothèque : ${ref(card(top).key)}.`, btn: btn('Jouer', () => tryCast(top)) });
      for (const id of m.zones.graveyard) if (card(id) && !card(id).hidden && playable(id)) tips.push({ id: 'gy:' + id, ic: '🔥', html: `Jouable depuis ton cimetière : ${ref(card(id).key)}.`, btn: btn('Jouer', () => tryCast(id)) });
      let nAb = 0;
      for (const id of m.zones.battlefield) {
        const c = card(id); if (!c || c.hidden || c.faceDown) continue;
        R().info(DB, c).acts.forEach((ab, idx) => {
          if (ab.mana || nAb >= 4) return;
          if (ab.loyalty === undefined && !ab.loyX) return; // seulement les planeswalkers (faciles à oublier)
          if (!R().activateCheck(S, PID, id, idx, {}).ok) return;
          nAb++;
          const lbl = `${ab.cost} : ${ab.effect.replace(/CARDNAME/g, '~')}`;
          tips.push({ id: 'ab:' + id + ':' + idx, ic: ab.loyalty !== undefined || ab.loyX ? '🌟' : '⚡', html: `${ref(c.key)} — ${manaTxt(lbl.length > 80 ? lbl.slice(0, 78) + '…' : lbl)}`, btn: btn('Activer', () => activateAb(id, idx)) });
        });
      }
    }
    if (Object.values(m.pool || {}).some((n) => n > 0)) tips.push({ id: 'pool:' + t.step, ic: '💧', html: `Ta réserve contient ${pipsHTML(m.pool)} : elle se videra à la fin de l’étape.` });
    // Effets actifs qui changent les règles
    const FR = { land: 'terrain(s) en plus', flash: 'flash', nomax: 'pas de taille maximale de main', maxhand: 'taille de main modifiée', gyLands: 'terrains depuis le cimetière', topLands: 'terrains du dessus de la bibliothèque', topAll: 'joue le dessus de la bibliothèque', topSpells: 'sorts du dessus de la bibliothèque', lookTop: 'regarde le dessus de la bibliothèque', revealTop: 'dessus de la bibliothèque révélé', reduce: 'sorts moins chers', tax: 'sorts plus chers' };
    const act2 = rm.src.filter((x) => x.key && FR[x.k] && x.k !== 'reduce');
    if (act2.length) {
      // Une phrase par effet (les copies du même effet — jetons… — ne sont comptées qu'une fois)
      const byTxt = new Map();
      for (const x of act2) {
        const t = fxPhrase(x); if (!t) continue;
        if (!byTxt.has(t)) byTxt.set(t, new Set()); byTxt.get(t).add(x.key);
      }
      const lines = [...byTxt].slice(0, 6).map(([t, keys]) => `${t} (${[...keys].map((k) => ref(k)).join(', ')})`);
      if (lines.length) tips.push({ id: 'fx', cls: 'info', ic: '📜', html: lines.map((l) => l.charAt(0).toUpperCase() + l.slice(1) + '.').join('<br>') });
    }
    return tips;
  }
  // Petite traduction des effets les plus courants (pour les rappels) ; sinon texte anglais.
  const NUMFR = { a: 'un', an: 'un', one: 'un', two: 'deux', three: 'trois', four: 'quatre', five: 'cinq', x: 'X' };
  const COLFR = { white: 'blanc', blue: 'bleu', black: 'noir', red: 'rouge', green: 'vert', colorless: 'incolore' };
  const KWFR = { flying: 'le vol', haste: 'la célérité', trample: 'le piétinement', lifelink: 'le lien de vie', deathtouch: 'le contact mortel', vigilance: 'la vigilance', reach: 'la portée', menace: 'la menace' };
  function effFr(e) {
    const nf = (w) => NUMFR[String(w).toLowerCase()] || w;
    const pl = (w) => (/^(a|an|one|1)$/i.test(String(w)) ? '' : 's');
    const parts = e.split(/\.\s+/).map((x) => {
      let m;
      x = x.replace(/^you may /i, 'tu peux ');
      if ((m = x.match(/^(tu peux )?(?:you )?create (a|an|one|two|three|four|five|x|\d+) (tapped )?(\d+)\/(\d+) ([a-z ]+?) ([A-Z][\w ]*?) (?:artifact )?creature tokens?(?: with ([a-z, ]+))?$/i)))
        return `${m[1] ? 'tu peux créer' : 'crée'} ${nf(m[2])} jeton${pl(m[2])} ${m[7]} ${m[4]}/${m[5]} ${m[6].split(' ').map((c) => COLFR[c.toLowerCase()] || c).join(' et ')}${m[3] ? ' engagé' + pl(m[2]) : ''}${m[8] ? ' avec ' + m[8].split(/, | and /).map((k) => KWFR[k.trim().toLowerCase()] || k).join(', ') : ''}`;
      if ((m = x.match(/^(tu peux )?(?:you )?create (a|an|one|two|three|x|\d+) (treasure|food|clue|blood) tokens?$/i)))
        return `${m[1] ? 'tu peux créer' : 'crée'} ${nf(m[2])} ${{ treasure: 'Trésor', food: 'Nourriture', clue: 'Indice', blood: 'Sang' }[m[3].toLowerCase()]}`;
      if ((m = x.match(/^(tu peux )?draw (a|one|two|three|\d+) cards?$/i))) return `${m[1] ? 'tu peux piocher' : 'pioche'} ${nf(m[2]).replace(/^un$/, 'une')} carte${pl(m[2])}`;
      if ((m = x.match(/^(?:you )?gain (\d+|x) life$/i))) return `gagne ${m[1]} PV`;
      if ((m = x.match(/^each opponent loses (\d+|x) life$/i))) return `chaque adversaire perd ${m[1]} PV`;
      if ((m = x.match(/^put (a|one|two|\d+) \+1\/\+1 counters? on (.+)$/i))) return `met ${nf(m[1])} marqueur${pl(m[1])} +1/+1 sur ${m[2].replace(/^that creature$/i, 'cette créature').replace(/^target creature$/i, 'une créature ciblée')}`;
      return x;
    });
    return parts.join('. ');
  }
  function renderTips() {
    const el = $('#tips'); if (!el) return;
    const tips = (V && V.phase === 'game' ? computeTips() : []).filter((x) => !tipDone.has(tipKey(x.id)));
    const nEl = $('#tipsN'); if (nEl) { nEl.hidden = !tips.length; if (nEl.textContent !== String(tips.length)) { nEl.textContent = tips.length; nEl.classList.remove('bump'); void nEl.offsetWidth; if (tips.length) nEl.classList.add('bump'); } }
    if (!tips.length) { el.innerHTML = '<p class="muted" style="padding:10px">Rien à signaler pour l’instant.</p>'; return; }
    el.innerHTML = `<ul>${tips.map((x) => `<li class="${x.cls || ''}"><span class="ic">${x.ic}</span><span class="tx">${x.html}</span>${x.btn ? `<button class="small" data-tipbtn="${x.btn.i}" data-tipid="${esc(x.id)}">${esc(x.btn.label)}</button>` : ''}<button class="small ghost tip-ok" data-tipok="${esc(x.id)}" title="C’est fait / masquer jusqu’au prochain tour">✓</button></li>`).join('')}</ul>`;
  }
  // Rappels déjà faits (ou masqués) : cachés jusqu'au tour suivant.
  const tipDone = new Set();
  const tipKey = (id) => (V && V.turn ? V.turn.n : 0) + '|' + id;
  $('#tips').addEventListener('click', (e) => {
    const ok = e.target.closest('[data-tipok]');
    if (ok) { tipDone.add(tipKey(ok.dataset.tipok)); renderTips(); return; }
    const b = e.target.closest('[data-tipbtn]');
    if (b) { const fn = tipActs[+b.dataset.tipbtn]; tipDone.add(tipKey(b.dataset.tipid)); if (fn) { const r = b.getBoundingClientRect(); menuPos = { x: r.left, y: r.bottom }; fn(); } renderTips(); return; }
  });
  // Onglets du panneau de droite : historique, rappels, lexique
  function setSideTab(t) {
    LS.set('mt.sideTab', t);
    document.querySelectorAll('.side-tabs [data-stab]').forEach((b) => b.classList.toggle('on', b.dataset.stab === t));
    $('#log').hidden = t !== 'log'; $('#tips').hidden = t !== 'tips'; $('#lex').hidden = t !== 'lex'; $('#ask').hidden = t !== 'ask';
    if (t === 'log') { const el = $('#log'); el.scrollTop = el.scrollHeight; }
    if (t === 'lex') renderLex();
    if (t === 'ask') { const m = $('#askMsgs'); if (m) m.scrollTop = m.scrollHeight; const q = $('#askQ') || $('#askKey'); if (q) q.focus(); }
  }
  // 💬 Questions : résumé enrichi de la partie joint à la question (cartes visibles seulement, pas les mains adverses)
  function askContext(question) {
    if (!V || V.phase !== 'game' || !V.turn) return '';
    const MAX = 7000;
    const q = String(question || '');
    const ql = q.toLowerCase();
    const rr = MT.RulesRef || { kw: {}, core: {} };
    const dOf = (id) => { const c = V.cards[id]; if (!c || c.hidden) return null; const d = DB[c.key] || {}; return d && (d.name || d.nameFr) ? d : null; };
    const pname = (pid) => (V.players[pid] || {}).name || '?';
    const nm = (id, short) => {
      const c = V.cards[id]; if (!c || c.hidden) return null;
      const d = DB[c.key] || {}; const fr = d.nameFr || d.name || '?'; const en = d.name && d.name !== fr ? ` (${d.name})` : '';
      return short ? fr + en : fr + en;
    };
    const typeOf = (d) => (d && (d.typeFr || d.type)) || '';
    const oracleOf = (d) => String((d && (d.text || d.textFr)) || '').replace(/\s+/g, ' ').trim();
    const mentions = (d) => {
      if (!d) return false;
      const names = [d.nameFr, d.name].filter(Boolean).map((x) => String(x).toLowerCase());
      return names.some((n) => n.length >= 3 && ql.includes(n));
    };
    const isCreature = (d) => /creature/i.test((d && (d.type || d.typeFr)) || '');
    const lines = [];
    const step = (R().STEP_FR || {})[V.turn.step] || V.turn.step;
    lines.push(`Tour ${V.turn.n}, joueur actif : ${pname(V.turn.pid)}, étape : ${step}.`);
    const stackKeys = new Set((V.stack || []).map((x) => x.key));
    const visibleIds = Object.keys(V.cards).filter((id) => { const c = V.cards[id]; return c && !c.hidden; });
    const bfAll = [];
    for (const pid of V.order) for (const id of ((V.players[pid] || {}).zones || {}).battlefield || []) if (V.cards[id] && !V.cards[id].hidden) bfAll.push(id);
    const cb = V.combat || {};
    const combatIds = new Set();
    for (const aid of Object.keys(cb.attackers || {})) {
      if (!V.cards[aid]) continue;
      combatIds.add(aid);
      for (const bid of (blocksOf(cb, aid) || [])) if (V.cards[bid]) combatIds.add(bid);
    }
    // Cartes à détailler : celles de la question, de la pile, du combat et du journal récent.
    const rel = [];
    const addRel = (key, why, priority) => {
      const d = DB[key]; if (!d || rel.some((x) => x.key === key)) return;
      rel.push({ key, d, why, priority: priority || 5 });
    };
    for (const id of visibleIds) { const c = V.cards[id]; const d = dOf(id); if (d && mentions(d)) addRel(c.key, 'question', 0); }
    for (const it of (V.stack || [])) addRel(it.key, 'pile', 1);
    for (const id of combatIds) { const c = V.cards[id]; if (c && DB[c.key]) addRel(c.key, 'combat', 2); }
    const recent = (V.log || []).slice(-10);
    for (const l of recent) for (const k of (l.refs || [])) { if (typeof k === 'string' && DB[k]) addRel(k, 'journal', 3); }
    for (const pid of V.order) {
      const p = V.players[pid]; if (!p) continue;
      const z = p.zones || {};
      const hand = (z.hand || []).map((id) => nm(id)).filter(Boolean);
      const bf = (z.battlefield || []).map((id) => {
        const c = V.cards[id]; if (!c || c.hidden) return null; const d = DB[c.key] || {};
        const bits = [];
        const st = typeOf(d); if (st) bits.push(st);
        if (isCreature(d)) {
          let pt = '';
          try { const r = R().pt(shim(), c); if (r && r.p != null) pt = `${r.p}/${r.t}`; } catch (e) {}
          if (!pt && d.power != null) pt = `${d.power}/${d.toughness != null ? d.toughness : '?'}`;
          if (pt) bits.push(pt);
          if (c.damage) bits.push(`blessures marquées: ${c.damage}`);
        }
        if (c.tapped) bits.push('engagé');
        if (c.faceDown) bits.push('face cachée');
        const cs = c.counters && Object.keys(c.counters).filter((k) => c.counters[k]).map((k) => `${k}:${c.counters[k]}`);
        if (cs && cs.length) bits.push('marqueurs ' + cs.join(', '));
        if (c.attachedTo) { const h = nm(c.attachedTo); if (h) bits.push(`attaché à ${h}`); }
        const subs = bfAll.filter((x) => V.cards[x] && V.cards[x].attachedTo === id).map((x) => nm(x)).filter(Boolean);
        if (subs.length) bits.push('reçoit ' + subs.join(', '));
        if (mentions(d)) addRel(c.key, 'question', 0);
        return `${nm(id)}${bits.length ? ' [' + bits.join('; ') + ']' : ''}`;
      }).filter(Boolean);
      // Si le champ de bataille est très long, garder d'abord les cartes citées dans la question.
      let bfTxt = bf.join(', ') || 'rien';
      if (bfTxt.length > 1800) {
        const wanted = (z.battlefield || []).filter((id) => { const d = dOf(id); return d && (mentions(d) || combatIds.has(id) || stackKeys.has(V.cards[id] && V.cards[id].key)); }).map((id) => id);
        const rest = (z.battlefield || []).filter((id) => !wanted.includes(id));
        const keep = wanted.concat(rest).slice(0, 28);
        bfTxt = keep.map((id) => {
          const c = V.cards[id]; if (!c || c.hidden) return null; const d = DB[c.key] || {}; const bits = []; const st = typeOf(d); if (st) bits.push(st);
          if (isCreature(d)) { let pt = ''; try { const r = R().pt(shim(), c); if (r && r.p != null) pt = `${r.p}/${r.t}`; } catch (e) {} if (pt) bits.push(pt); }
          if (c.tapped) bits.push('engagé'); if (c.faceDown) bits.push('face cachée');
          return `${nm(id)}${bits.length ? ' [' + bits.join('; ') + ']' : ''}`;
        }).filter(Boolean).join(', ') + (keep.length < bf.length ? `, … (+${bf.length - keep.length} autres)` : '');
      }
      lines.push(`${p.name}${pid === PID ? ' (moi)' : ''} : ${p.life} PV${p.poison ? ', ' + p.poison + ' poison' : ''}${V.monarch === pid ? ', monarque' : ''}${V.initiative === pid ? ', initiative' : ''}; main ${(z.hand || []).length}, bibliothèque ${(z.library || []).length}, cimetière ${(z.graveyard || []).length}, exil ${(z.exile || []).length}. Champ de bataille : ${bfTxt}.`);
      if (pid === PID && hand.length) lines.push(`Ma main : ${hand.join(', ')}.`);
      if (pid === PID || /cimeti|grave|exil/.test(ql)) {
        const gy = (z.graveyard || []).map((id) => nm(id)).filter(Boolean).slice(-12);
        const ex = (z.exile || []).map((id) => nm(id)).filter(Boolean).slice(-12);
        if (gy.length && (/cimeti|grave/.test(ql) || pid === PID)) lines.push(`Cimetière de ${p.name} (dernières) : ${gy.join(', ')}.`);
        if (ex.length && /exil/.test(ql)) lines.push(`Exil de ${p.name} (dernières) : ${ex.join(', ')}.`);
      }
    }
    if (cb.attackers && Object.keys(cb.attackers).length) {
      const combat = [];
      for (const [aid, tgt] of Object.entries(cb.attackers)) {
        const an = nm(aid); if (!an) continue;
        const tn = V.players[tgt] ? pname(tgt) : (nm(tgt) || String(tgt || '?'));
        const bs = (blocksOf(cb, aid) || []).map((id) => nm(id)).filter(Boolean);
        combat.push(`${an} attaque ${tn}${bs.length ? ' ; bloqué par ' + bs.join(', ') : ''}`);
      }
      if (combat.length) lines.push('Combat : ' + combat.join(' | ') + '.');
    }
    if (V.stack && V.stack.length) {
      lines.push('Pile (du bas vers le haut) :');
      for (const it of V.stack) {
        const d = DB[it.key] || {};
        const nmC = d.nameFr || d.name || '?'; const en = d.name && d.name !== nmC ? ` (${d.name})` : '';
        const kind = it.kind === 'spell' ? 'sort' : (it.kind || 'capacité');
        const tgs = (it.targets || []).map((x) => {
          if (x && x.pid) return pname(x.pid);
          if (x && x.id) return nm(x.id) || 'carte';
          if (x && x.sid) { const o = (V.stack || []).find((y) => y.sid === x.sid); return o ? ((DB[o.key] || {}).nameFr || (DB[o.key] || {}).name || 'sort') + ' (pile)' : 'sort'; }
          return '?';
        });
        const extra = String(it.text || '').replace(/\s+/g, ' ').trim();
        lines.push(`- ${nmC}${en} [${kind}, contrôle ${pname(it.ctrl)}]${tgs.length ? ' → cible : ' + tgs.join(', ') : ''}${extra ? ' — ' + extra.slice(0, 180) + (extra.length > 180 ? '…' : '') : ''}`);
      }
    }
    if (recent.length) {
      const acts = recent.map((l) => {
        const msg = String(l.msg || '').replace(/§(\d+)/g, (_, n) => { const k = (l.refs || [])[+n]; const d = DB[k]; return d ? (d.nameFr || d.name || 'une carte') : 'une carte'; });
        return msg.replace(/\s+/g, ' ').trim().slice(0, 170);
      }).filter(Boolean);
      if (acts.length) lines.push('Actions récentes :\n' + acts.map((x) => '- ' + x).join('\n'));
    }
    // Extraits officiels des règles : mots-clés présents dans les textes concernés et règles de base utiles.
    const ruleLines = [];
    const scope = [q, ...rel.map((x) => oracleOf(x.d))].join(' ');
    const kwHits = [];
    if (rr.kw) for (const k of Object.keys(rr.kw)) {
      const e = rr.kw[k]; if (!e || !e.n) continue;
      const esc = e.n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp('(^|[^A-Za-z])' + esc + '([^A-Za-z]|$)', 'i').test(scope)) kwHits.push({ e, prio: new RegExp('(^|[^A-Za-z])' + esc + '([^A-Za-z]|$)', 'i').test(q) ? 0 : 1 });
    }
    kwHits.sort((a, b) => a.prio - b.prio);
    const coreKeys = [];
    const addCore = (k) => { if (rr.core && rr.core[k] && !coreKeys.includes(k)) coreKeys.push(k); };
    const combatNow = !!(cb.attackers && Object.keys(cb.attackers).length);
    if (/mour|mort|meurt|détrui|destruct|bless|dégât|degat|létale|letale|endurance|toughness|point de vie|\bpv\b/i.test(q) || combatNow) ['704.5f', '704.5g', '704.5h', '120.1'].forEach(addCore);
    if (combatNow || /combat|attaque|bloque|piétin|pietin|initiative|double|premier|contact mortel|dégât de combat|degat de combat/i.test(q)) ['510.1', '510.2', '510.3'].forEach(addCore);
    if ((V.stack && V.stack.length) || /pile|sort|capacit|cibl|résol|resol|priorit|contrer|contre|fizz/i.test(q)) ['608.2b', '608.2c', '117.1'].forEach(addCore);
    if (/remplac|remplacement|préven|preven|bouclier/i.test(q)) ['614.1', '615.1'].forEach(addCore);
    if (/légendaire|legend|marqueur|\+1\/\+1|-1\/-1/i.test(q)) ['704.5j', '704.5q'].forEach(addCore);
    if (kwHits.length) ruleLines.push('Mots-clés (Comprehensive Rules) :');
    for (const h of kwHits.slice(0, 4)) ruleLines.push(`- ${h.e.r} ${h.e.n} : ${String(h.e.x || '').slice(0, 260)}`);
    if (coreKeys.length) ruleLines.push('Règles de base (Comprehensive Rules) :');
    for (const k of coreKeys.slice(0, 6)) ruleLines.push(`- ${rr.core[k]}`);
    const rulesTxt = ruleLines.join('\n').slice(0, 2200);
    if (rulesTxt) lines.push('Règles officielles utiles :\n' + rulesTxt);
    // Textes Oracle : prioritaires pour les cartes citées, la pile, le combat et le journal récent.
    rel.sort((a, b) => a.priority - b.priority);
    const oracleLines = [];
    let used = lines.join('\n').length;
    for (const x of rel.slice(0, 10)) {
      const txt = oracleOf(x.d); if (!txt) continue;
      const line = `- ${x.d.nameFr || x.d.name || '?'}${x.d.name && x.d.name !== (x.d.nameFr || x.d.name) ? ' (' + x.d.name + ')' : ''} (${x.why}) : ${txt.slice(0, 600)}${txt.length > 600 ? '…' : ''}`;
      if (used + line.length + 30 > MAX) break;
      oracleLines.push(line); used += line.length + 1;
    }
    if (oracleLines.length) lines.push('Textes Oracle de référence :\n' + oracleLines.join('\n'));
    let out = lines.join('\n');
    if (out.length > MAX) out = out.slice(0, MAX - 80).replace(/\n[^\n]*$/, '') + '\n[Contexte tronqué pour rester lisible.]';
    return out;
  }
  if (MT.Ask) MT.Ask.init($('#ask'), askContext);
  document.querySelector('.side-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-stab]'); if (b) setSideTab(b.dataset.stab); });
  setSideTab(LS.get('mt.sideTab', 'log'));
  // Panneau de droite : la flèche est DANS la bulle ; replié, un onglet sur le bord droit permet de rouvrir
  const setSide = (off) => { $('#gamebody').classList.toggle('side-off', off); const o = $('#sideOpen'); if (o) o.hidden = !off; };
  $('#sideToggle').onclick = () => setSide(true);
  { const so = $('#sideOpen'); if (so) so.onclick = () => setSide(false); }
  setSide($('#gamebody').classList.contains('side-off'));
  // Main : molette (y compris les molettes latérales) pour défiler, uniquement si les cartes débordent
  (function () {
    const hc = document.getElementById('handCards');
    if (!hc) return;
    hc.addEventListener('wheel', (e) => {
      if (hc.scrollWidth <= hc.clientWidth + 2) return; // tout tient : on laisse la page défiler
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (!d) return;
      hc.scrollLeft += d; e.preventDefault();
    }, { passive: false });
  })();
  $('#sideBugBtn').onclick = () => $('#bugTab').click(); // en partie : le bouton flottant est caché, celui-ci le remplace
  { const rb = $('#roomBugBtn'); if (rb) rb.onclick = () => $('#bugTab').click(); } // salon : bouton dans le bandeau du haut
  // ⚙ du salon : même menu que la roue crantée en jeu (texte, zoom, couleur)
  { const rs = $('#roomSettingsBtn'); if (rs) {
      let at = 0;
      const ouvrir = () => { const r = rs.getBoundingClientRect(); openOptionsMenu(r.left, r.bottom + 4); };
      rs.onclick = () => { if (Date.now() - at < 700) return; ouvrir(); };
      rs.addEventListener('pointerdown', (ev) => { if (ev.pointerType !== 'touch') return; at = Date.now(); ev.preventDefault(); ouvrir(); });
    } }
  // Lexique complet : nos définitions (MT.LEXICON) + tous les mots de smfcorp.net (MT.LEXICON_SMF_ALL), sans doublons
  var lexAll = null; // var : renderLex peut être appelé avant cette ligne (onglet restauré au démarrage)
  function lexEntries() {
    if (lexAll) return lexAll;
    const ids = { ...(MT.LEXICON_SMF || {}) };
    const rows = (MT.LEXICON || []).map(([fr, en, d]) => [fr, en, d]);
    const key = (x) => norm(String(x || '')).replace(/\s*\(.*\)$/, '').replace(/[^a-z0-9]+/g, '');
    const byKey = new Map();
    for (const r of rows) for (const k of [...r[0].split(' / '), r[1]]) if (key(k)) byKey.set(key(k), r);
    for (const e of MT.LEXICON_SMF_ALL || []) {
      const hit = byKey.get(key(e.en)) || byKey.get(key(e.fr));
      if (hit) {
        const id = ids[hit[0]] || e.id; delete ids[hit[0]]; if (!hit[2] && e.d) hit[2] = e.d;
        if (!hit[0].split(' / ').some((f) => key(f) === key(e.fr))) hit[0] += ' / ' + e.fr; // nom smfcorp en plus du nôtre
        ids[hit[0]] = id;
        continue;
      }
      if (!e.d) continue;
      const r = [e.fr, e.en, e.d]; rows.push(r); ids[e.fr] = e.id;
      byKey.set(key(e.fr), r); if (key(e.en)) byKey.set(key(e.en), r);
    }
    lexAll = { rows, ids };
    return lexAll;
  }
  function renderLex() {
    const q = norm($('#lexQ').value.trim());
    const L = lexEntries();
    const rows = L.rows.filter(([fr, en, d]) => !q || norm(fr).includes(q) || norm(en).includes(q) || norm(d).includes(q))
      .sort((a, b) => a[0].localeCompare(b[0], 'fr'));
    // Clic sur le mot (en jaune) : sa fiche sur le lexique de smfcorp.net (lien direct si connu, sinon recherche)
    const smf = (fr, en) => { const id = L.ids[fr]; if (id) return `https://www.smfcorp.net/mtg-lexique-${/-/.test(id) ? id : id + '-' + (norm(fr.split(' / ')[0]).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x')}.html`; return 'https://www.google.com/search?q=' + encodeURIComponent(`site:smfcorp.net mtg-lexique "${fr.replace(/ \(.*\)$/, '')}"`); };
    $('#lexList').innerHTML = rows.map(([fr, en, d]) => `<div class="lx"><a class="lxw" href="${esc(smf(fr, en))}" target="_blank" rel="noopener" title="Voir la fiche sur smfcorp.net">${esc(fr)}</a>${en && norm(en) !== norm(fr) ? ` <span class="muted">(${esc(en)})</span>` : ''}<div>${manaTxt(d)}</div></div>`).join('') || '<p class="muted">Aucun mot-clé trouvé.</p>';
  }
  $('#lexQ').oninput = () => renderLex();

  const R = () => MT.Rules;
  // Version réellement chargée par le navigateur (paramètre ?v= du script app.js) — utile pour vérifier les mises à jour
  let VER_TXT = 'v?';
  try {
    const sc = [...document.querySelectorAll('script[src*="app.js"]')].pop();
    const vv = sc && (/\?v=([0-9A-Za-z._-]+)/.exec(sc.src) || [])[1];
    const vt = document.getElementById('verTag');
    if (vt) vt.textContent = vv ? 'v' + vv : 'v?';
    const vt2 = document.getElementById('verTag2');
    if (vt2) vt2.textContent = vv ? 'v' + vv : 'v?';
    VER_TXT = vv ? (PHONE ? 'v' + String(vv).split('-').pop() : 'v' + vv) : 'v?';
    const vt3 = document.getElementById('roomVer');
    // Sur téléphone la version complète ne tient pas à côté du nom et des boutons : on n'affiche que le numéro
    if (vt3) vt3.textContent = vv ? (PHONE ? 'v' + String(vv).split('-').pop() : 'v' + vv) : 'v?';
    if (vt3) vt3.title = vv ? 'v' + vv : '';
  } catch (e) { /* jamais bloquant */ }
  const attackMode = () => V.turn && V.turn.step === 'attackers' && V.combat && !V.combat.declared && V.turn.pid === PID;
  const blockMode = () => V.turn && V.turn.step === 'blockers' && V.combat && V.combat.pending && V.combat.pending.includes(PID);
  // Défenseurs dont JE déclare les bloqueurs : les miens, et ceux qu'un effet me confie (Odric, maître tacticien).
  // `combat.decl` porte le déclarant de chaque défenseur ; sans lui (état ancien), c'est le défenseur lui-même.
  const declDefs = () => {
    const cb = V.combat || {}; const d = cb.decl || {}; const keys = Object.keys(d);
    if (!keys.length) return (cb.pending || []).includes(PID) ? [PID] : [];
    return keys.filter((q) => d[q] === PID);
  };
  function defOptions() {
    const opts = [];
    livingOpps().forEach((q) => {
      opts.push({ v: q, l: V.players[q].name });
      V.players[q].zones.battlefield.forEach((cid) => { const c = V.cards[cid]; const d = c && DB[c.key]; if (d && /\b(Planeswalker|Battle)\b/.test(d.type || '') && !c.faceDown && !c.hidden) opts.push({ v: 'pw:' + cid, pw: true, l: `${cname(c.key)} (${V.players[q].name})` }); });
    });
    return opts;
  }
  const livingOpps = () => V.order.filter((q) => q !== PID && V.players[q].deck && !V.players[q].lost);

  // Le tour en cinq phases ; chacune porte ses étapes (le sous-menu affiché quand on y est).
  const TURN_PHASES = [
    { label: 'Début', steps: [['untap', 'Dégourdissement'], ['upkeep', 'Entretien'], ['draw', 'Pioche']] },
    { label: 'Principale 1', steps: [['main1', 'Principale 1']] },
    { label: 'Combat', steps: [['bcombat', 'Début du combat'], ['attackers', 'Attaquants'], ['blockers', 'Bloqueurs'], ['damage', 'Dégâts'], ['ecombat', 'Fin du combat']] },
    { label: 'Principale 2', steps: [['main2', 'Principale 2']] },
    { label: 'Fin', steps: [['end', 'Fin de tour'], ['cleanup', 'Nettoyage']] },
  ];
  // Le bouton « Suivant » du bas : il porte l'action principale, comme la barre d'espace
  function nextStepPrimary() {
    const t = V.turn; if (!t) return false;
    const cb = V.combat;
    if (t.step === 'attackers' && cb && !cb.declared) return t.pid === PID;
    if (t.step === 'blockers' && cb && cb.pending && cb.pending.length) return cb.pending.includes(PID);
    return !!(V.prio && V.prio.pid === PID);
  }
  function nextStepLabel() {
    const t = V.turn; if (!t) return '▶ Suivant';
    const cb = V.combat;
    if (t.step === 'mulligan') return '▶ Garder';
    if (t.step === 'attackers' && cb && !cb.declared && t.pid === PID) return `▶ Valider les attaquants (${Object.keys(cb.attackers).length})`;
    if (t.step === 'blockers' && cb && cb.pending && cb.pending.includes(PID)) return '▶ Valider les bloqueurs';
    if (V.prio && V.prio.pid === PID) return '▶ Suivant';
    return '▶ Suivant';
  }
  function phaseBarHTML() {
    const t = V.turn; if (!t || !t.step) return '';
    if (t.step === 'mulligan' && rollPending()) return `<span class="phases"><span class="ph on">🎲 Qui commence ?</span></span>`;
    if (t.step === 'mulligan') return `<span class="phases"><span class="ph on">Mulligans</span></span>`;
    const cur = t.step === 'fsdamage' ? 'damage' : t.step; // première frappe : même étape que les dégâts
    // Ce sont de vrais boutons : ils ont exactement la taille de Forcer / Abandonner / Quitter.
    // Ils ne sont pas cliquables : on avance avec « Suivant » ou « Finir le tour » en bas de l'écran.
    // Sur téléphone en paysage, les libellés courts suffisent pour tenir sur une ligne (voir .lf / .ls)
    const SHORT = { 'Début': 'Début', 'Principale 1': 'P1', 'Combat': 'Combat', 'Principale 2': 'P2', 'Fin': 'Fin' };
    const SHORT_ST = { untap: 'Dég.', upkeep: 'Entretien', draw: 'Pioche', main1: 'P1', bcombat: 'D. combat', attackers: 'Attaq.', blockers: 'Bloc.', damage: 'Dégâts', ecombat: 'F. combat', main2: 'P2', end: 'Fin tour', cleanup: 'Nett.' };
    const lab2 = (full, sh) => `<span class="lf">${full}</span><span class="ls">${esc(sh || full)}</span>`;
    const chips = TURN_PHASES.map((P) => {
      const on = P.steps.some(([k]) => k === cur);
      const sub = (on && P.steps.length > 1)
        ? P.steps.map(([k, lab]) => `<span class="ghost st${k === cur ? ' on' : ''}">${lab2(lab, SHORT_ST[k])}</span>`).join('')
        : '';
      return `<span class="ghost ph${on ? ' on' : ''}">${lab2(P.label, SHORT[P.label])}</span>${sub}`;
    }).join('');
    return `<span class="phases">${chips}</span><span class="brk"></span>`;
  }
  // Boutons d'action du bandeau (valider / passer / choisir le joueur), regroupés pour finir au bord droit
  function phaseCtlHTML() {
    const t = V.turn; if (!t || !t.step) return '';
    if (t.step === 'mulligan') {
      // Le dé « Qui commence ? » d'abord : tant qu'il reste un lancer à faire (ou un choix de premier
      // joueur), le bandeau dit déjà quoi faire — « En attente des autres joueurs » serait faux.
      const rl = V.roll;
      if (rl && !rl.done) return '';
      const kept = V.keep.includes(PID); return (kept || !me() || !me().deck) ? '' : '<span class="chip">En attente des autres joueurs…</span>';
    }
    let ctl = '';
    const pr = V.prio, cb = V.combat;
    // « Valider les attaquants / bloqueurs » n'est plus ici : c'est le bouton « Suivant » en bas de l'écran.
    if (t.step === 'attackers' && cb && !cb.declared) {
      ctl = t.pid === PID ? '' : `<span class="chip">${esc(V.players[t.pid].name)} choisit ses attaquants…</span>`;
    } else if (t.step === 'blockers' && cb && cb.pending && cb.pending.length) {
      const dd = cb.pending.includes(PID) ? declDefs().filter((q) => q !== PID) : [];
      ctl = cb.pending.includes(PID) ? (dd.length ? `<span class="chip">Tu choisis les bloqueurs de ${dd.map((q) => esc(V.players[q].name)).join(', ')}</span>` : '') : `<span class="chip">En attente des bloqueurs : ${cb.pending.map((q) => esc(V.players[q].name)).join(', ')}</span>`;
    } else if (pr && pr.pid !== PID) {
      ctl = `<span class="chip prioctl tb-chip">Priorité : <b>${esc(V.players[pr.pid].name)}</b></span>`;
    }
    // Pas de bouton « Aller au combat » ni « Passer le tour » : la barre d'espace fait avancer l'étape.
    // Pas de boutons de siège non plus : en mode deux joueurs sur un écran, on change de vue en cliquant
    // la bulle nom/PV du joueur (voir le gestionnaire de #hud).
    return `${ctl}${mindHTML()}`;
  }
  // Note : le bouton « Suivant » en bas de l'écran (et la barre d'espace) fait avancer l'étape.
  // Il n'y a plus de bouton d'action ni de titre dans le menu ⚙.
  // « Finir le tour » : on passe la priorité en boucle jusqu'à la fin du tour. Le jeu s'arrête net dès
  // qu'un effet réclame une décision (choix, cible, attaquants, bloqueurs) : c'est là qu'on reprend la main.
  let finTurnOn = false;
  async function finishTurn() {
    if (finTurnOn || !V || V.phase !== 'game' || !V.turn) return;
    const who = V.turn.pid, num = V.turn.n;
    finTurnOn = true;
    let stall = 0;
    try {
      for (let i = 0; i < 200; i++) {
        const t = V.turn;
        if (!t || V.winner || t.pid !== who || t.n !== num) break;      // tour terminé
        if (myChoice() || targeting) {                                   // un effet attend une décision
          // On dit pourquoi « Finir le tour » s'arrête (bulle centrée par-dessus les plateaux)
          let motif;
          if (targeting) motif = 'cible à choisir — ' + (targeting.name || 'un sort');
          else {
            const ch = myChoice();
            motif = ch.kind === 'order' ? 'ordre des capacités déclenchées à choisir'
              : ch.kind === 'discard' ? `défausse de ${ch.n || 1} carte(s)` + (ch.why ? ' — ' + ch.why : '')
              : ch.kind === 'bounce' ? 'permanent(s) à renvoyer en main' + (ch.why ? ' — ' + ch.why : '')
              : ch.kind === 'sacrifice' ? 'permanent(s) à sacrifier' + (ch.why ? ' — ' + ch.why : '')
              : 'choix à faire' + (ch.q ? ' — ' + String(ch.q).slice(0, 90) : (ch.why ? ' — ' + ch.why : ''));
          }
          bulleInfo('⏸ « Finir le tour » s’arrête : ' + motif);
          break;
        }
        // Déclaration d'attaquants / de bloqueurs : « Finir le tour » n'attaque pas et ne bloque pas,
        // il valide une déclaration vide (sinon le bouton s'arrêtait au début du combat).
        let a = null;
        if (attackMode()) a = { type: 'confirmAttack' };
        else if (blockMode()) { selBlocker = null; a = { type: 'confirmBlock' }; }
        else {
          const pr = V.prio;
          if (!pr) break;
          const loc = (net && net.localPids) ? net.localPids() : [];
          if (!(pr.pid === PID || loc.includes(pr.pid))) break; // c'est à un autre joueur de passer
          a = { type: 'pass' };
        }
        const n0 = etatN;
        act(a);
        // On attend l'image suivante au lieu d'un délai fixe : en ligne, un aller-retour dépasse
        // largement les 80 ms et la boucle s'arrêtait avant que la priorité ait bougé.
        const fin = Date.now() + 2500;
        while (etatN === n0 && Date.now() < fin) await new Promise((r) => setTimeout(r, 25));
        if (etatN === n0) { if (++stall > 2) break; } else stall = 0;
      }
    } finally { finTurnOn = false; }
  }
  // Espace : valide le choix ou l'action en attente (proposition d'annulation adverse, « Oui »/« Valider »
  // d'une question, ciblage, rejouer…). Renvoie false s'il n'y a rien à valider : on retombe sur l'action principale.
  function spaceValidate() {
    if (modal && modal.type === 'targets') {
      const b = document.querySelector('#modal [data-tgok]:not([disabled])');
      if (b) { b.click(); return true; }
      return true;
    }
    if (!V) return false;
    if (V.undoReq && V.undoReq.need.includes(PID) && !V.undoReq.ok.includes(PID)) {
      const b = document.querySelector('#banner [data-top="undoYes"]'); if (b) { b.click(); return true; }
    }
    const ch = myChoice();
    if (ch) {
      if (ch.kind === 'ask') { const b = document.querySelector('#banner [data-ask="1"]'); if (b) { b.click(); return true; } }
      if (ch.kind === 'multi') { const b = document.querySelector('#banner [data-mok]'); if (b) { b.click(); return true; } }
      if (ch.kind === 'pick') { const b = document.querySelector('#banner [data-pick="1"]'); if (b) { b.click(); return true; } }
    }
    if (V.turn && V.turn.step === 'mulligan' && rollPending() && V.roll && V.roll.chooser === PID) {
      const b = document.querySelector('#banner [data-top="first1"]'); if (b) { b.click(); return true; }
    }
    return false;
  }
  function primaryAction() {
    if (!V || !V.turn) return;
    const t = V.turn;
    if (targeting) { finishTargets(true); return; }
    if (myChoice()) { toast('Termine d’abord ton choix (voir le bandeau).'); return; }
    if (t.step === 'mulligan') { if (rollPending()) { rollMyDie(); return; } if (!V.keep.includes(PID)) startKeep(); return; }
    if (attackMode()) { act({ type: 'confirmAttack' }); return; }
    if (blockMode()) { selBlocker = null; act({ type: 'confirmBlock' }); return; }
    if (V.prio && V.prio.pid === PID) act({ type: 'pass' });
  }
  // ---------- Tirage au dé (qui commence) ----------
  const rollPending = () => !!(V && V.roll && !V.roll.done && V.turn && V.turn.step === 'mulligan');
  const dieSeen = {}; const dieAnim = {};
  // Lancer le dé, éventuellement pour l'autre siège joué sur le même appareil
  function rollMyDie(who) {
    const q = who || PID; const r = V.roll;
    if (!r || !r.need.includes(q) || r.vals[q] != null || r.chooser) return;
    dieAnim[q] = Date.now() + 1100; renderBanner(); setTimeout(renderBanner, 1150);
    act(q === PID ? { type: 'dieRoll' } : { type: 'dieRoll', as: q });
  }
  function rollHTML() {
    const r = V.roll; const now = Date.now();
    const pl = V.order.filter((q) => V.players[q].deck);
    // Les dés qui viennent d'avoir un résultat tournent d'abord ; on ne surligne le gagnant qu'après.
    for (const q of pl) { const key = q + ':' + r.round; if (r.vals[q] != null && r.need.includes(q) && !dieSeen[key]) { dieSeen[key] = 1; if (!(dieAnim[q] > now)) { dieAnim[q] = now + 900; setTimeout(renderBanner, 950); } } }
    const animating = Object.values(dieAnim).some((x) => x > now);
    const dice = pl.map((q) => {
      const p = V.players[q]; const val = r.vals[q]; const inRound = r.need.includes(q);
      const rolling = dieAnim[q] > now;
      const mine = (q === PID || (soloOn() && net && net.localPids().includes(q))) && inRound && val == null && !rolling;
      const shown = rolling ? 1 + Math.floor(Math.random() * 20) : val != null ? val : (inRound ? '?' : '–');
      return `<div class="die-box ${r.chooser === q && !animating ? 'win' : ''}"><button class="die ${rolling ? 'rolling' : ''} ${mine ? 'mine pulse' : ''} ${!inRound ? 'out' : ''}" ${mine ? `data-top="die" data-die="${q}" title="Lancer le dé"` : 'disabled'} style="--pc:${p.color}">${shown}</button><span>${esc(p.name)}</span></div>`;
    }).join('');
    let msg;
    if (r.chooser && !Object.values(dieAnim).some((x) => x > now)) {
      const nxt = pl[(pl.indexOf(r.chooser) + 1) % pl.length];
      msg = r.chooser === PID
        ? `Tu as le plus petit résultat : veux-tu commencer ?</div><div class="row"><button class="primary" data-top="first1">Je commence</button><button data-top="first0">${esc(V.players[nxt].name)} commence</button>`
        : `<b>${esc(V.players[r.chooser].name)}</b> a le plus petit résultat et choisit qui commence…`;
    } else if (r.need.includes(PID) && r.vals[PID] == null && !(dieAnim[PID] > now)) msg = `${r.round > 1 ? 'Égalité ! ' : ''}Clique sur ton dé pour le lancer (le plus petit résultat choisit s’il commence).`;
    else msg = 'En attente des autres joueurs…';
    return `<div>🎲 <b>Qui commence ?</b></div><div class="dice-row">${dice}</div><div>${msg}</div>`;
  }
  setInterval(() => { document.querySelectorAll('.die.rolling').forEach((el) => { el.textContent = 1 + Math.floor(Math.random() * 20); }); }, 70);

  function startKeep() {
    const m = me(); if (!m) return;
    if (MT.State.mullCost(V, m.mulls) > 0) { bottomLeft = Math.min(MT.State.mullCost(V, m.mulls), m.zones.hand.length); renderGame(); }
    else act({ type: 'keep' });
  }

  // Texte français d'un élément de pile (déclencheur + effet) : sert au panneau de pile ET au rappel
  // affiché dans la fenêtre de choix des cibles, pour qu'on lise la demande sans le panneau en fond.
  function spText(it) {
    const srcC0 = it.srcId ? V.cards[it.srcId] : (it.cardId ? V.cards[it.cardId] : null);
    const dd = (srcC0 && srcC0.copyOf && DB[srcC0.copyOf]) || DB[it.key] || {};
    const raw0 = String(it.text || '').replace(/CARDNAME/g, '~');
    // Sort/capacité à modes (Tiered, « choisissez un mode ») : n'afficher que le(s) mode(s) payé(s)
    const modesFR = (() => {
      const ms = it && it.modeSel;
      if (!ms || !ms.length) return '';
      const idx = (Array.isArray(ms) ? ms : [ms]).map(Number).filter((n) => Number.isFinite(n));
      if (!idx.length) return '';
      const bul = (t) => String(t || '').split('\n').map((x) => x.trim()).filter((x) => /^•/.test(x)).map((x) => x.replace(/^•\s*/, ''));
      const frB = bul(dd.textFr);
      if (frB.length) { const pk = idx.map((k) => frB[k]).filter(Boolean); if (pk.length) return pk.join('  ·  '); }
      const enB = bul(dd.text);
      const pk2 = idx.map((k) => enB[k]).filter(Boolean);
      if (pk2.length) return pk2.join('  ·  ');
      return String(it.tText || '');
    })();
    const frP = (() => {
      const tc = trCache[dd.name];
      const tf = String(dd.textFr || (tc && tc.x) || ''); if (!tf) return '';
      const en = String(dd.text || '').split('\n').map((x) => x.trim()).filter(Boolean);
      const fr = tf.split('\n').map((x) => x.trim()).filter(Boolean);
      const nrm = (x) => String(x).replace(/CARDNAME|NICKNAME/g, '~').replace(/\s+/g, ' ').trim();
      const rawN = nrm(raw0);
      let k2 = en.findIndex((x) => nrm(x) === rawN);
      if (k2 < 0) k2 = en.findIndex((x) => nrm(x).length > 20 && (rawN.startsWith(nrm(x).slice(0, 20)) || nrm(x).endsWith(rawN)));
      if (k2 < 0 && rawN.length > 20) k2 = en.findIndex((x) => nrm(x).includes(rawN));
      if (k2 < 0 || !fr[k2]) return '';
      let out = fr[k2].replace(/CARDNAME|NICKNAME/g, '~');
      // Élément de pile déclenché : le déclencheur (it.cond) est déjà affiché et traduit à part ;
      // retirer de la phrase française la proposition de déclenchement en tête (« Au début de …, »).
      if (it.cond && rawN && !/^(?:at|when|whenever|upon|as)\b/i.test(raw0.trim())) {
        out = out.replace(/^[^,]{1,140},\s*/, '');
        out = out.replace(/^./, (x) => x.toUpperCase());
      }
      return out;
    })();
    let condF = '';
    if (it.cond) {
      let cf = it.cond;
      try { cf = (dd && dd.key && R().frSentence(shim(), dd.key, it.cond)) || it.cond; } catch (e) { cf = it.cond; }
      condF = String(cf).split(',')[0].replace(/CARDNAME/g, '~') + ' : ';
      if (/^(at|when|whenever|upon|as)\b/i.test(String(cf))) {
        const auto = frLine(String(it.cond));
        if (auto) condF = auto.replace(/\s*:\s*$/, '') + ' : ';
      }
    }
    return (it.kind === 'spell' ? '' : condF) + frAbil(modesFR || frP || frLine(raw0) || raw0);
  }
  function renderStack() {
    const el = $('#stackPanel'); const st = V.stack || [];
    if (!st.length) { el.className = 'empty'; el.innerHTML = '<div class="sp-empty">Pile vide · glisse un sort ici (ou double-clic en main) pour le lancer</div>'; return; }
    el.className = '';
    const tname = (x) => {
      if (x.pid) return V.players[x.pid] ? esc(V.players[x.pid].name) : '?';
      if (x.id) { const c = V.cards[x.id]; return c && !c.hidden ? esc(cname(c.key)) : 'carte'; }
      if (x.sid) { const o = st.find((y) => y.sid === x.sid); return o ? esc(cname(o.key)) + ' (pile)' : 'sort'; }
      return '?';
    };
    // « déplacer un marqueur de la cible 1 sur la cible 2 » : afficher qui perd le marqueur et qui le reçoit.
    const estDeplacerMarqueur = (it) => (it.targets || []).length >= 2 && /(?:move (?:a|one|all|any number of) counters? from target|d[ée]place(?:r)? (?:un|une|tous les|n'importe quel nombre de) marqueurs? (?:d'un|d'une|du|de la|depuis une|depuis un) (?:permanent|cr[ée]ature) cibl[ée]e?)/i.test(String(it.tText || it.text || ''));
    el.innerHTML = `<div class="sp-title">Pile (${st.length}) · le haut se résout en premier</div>` + st.slice().reverse().map((it, i) => {
      // Copie : la pile parle de la carte copiée (nom, texte français), pas de la carte d'origine
      const srcC = it.srcId ? V.cards[it.srcId] : (it.cardId ? V.cards[it.cardId] : null);
      const d0 = (srcC && srcC.copyOf && DB[srcC.copyOf]) || DB[it.key] || {}; const p = V.players[it.ctrl]; const mine = it.ctrl === PID;
      const own = V.cards[it.cardId || it.srcId]; const art = artOf(own ? own.owner : it.ctrl, it.key);
      const d = art ? Object.assign({}, d0, { img: art.img }) : d0;
      const sel = targeting && targeting.list.some((x) => x.sid === it.sid);
      const raw = String(it.text || '').replace(/CARDNAME/g, '~');
      const txt = spText(it);
      return `<div class="sitem ${i === 0 ? 'top' : ''} ${sel ? 'sel' : ''}" data-sid="${it.sid}" data-key="${esc(it.key)}"${d.img ? ` data-zimg="${esc(d.img)}"` : ''} style="--pc:${p ? pcolOf(p) : '#888'}">
        ${d.img ? `<img src="${esc(d.img)}" alt="">` : '<div class="noimg"></div>'}
        <div class="sinfo"><b>${it.kind === 'spell' ? '' : '⚡ '}${esc(cname(it.key))}</b> <span class="sowner" style="color:${esc(p ? pcolOf(p) : '#9aa4b2')}">· ${esc(p ? p.name : '')}</span>
          <div class="stext">${manaTxt(txt)}</div>
          ${it.targets.length ? (estDeplacerMarqueur(it) ? `<div class="stg">🎯 ${tname(it.targets[0])} perd un marqueur → ${tname(it.targets[1])} le reçoit</div>` : `<div class="stg">🎯 ${it.targets.map(tname).join(', ')}</div>`) : ''}
          ${mine ? `<div class="sbtn">${it.nT || it.needT ? `<button class="small ${it.needT ? 'primary' : ''}" data-tgt="${it.sid}">🎯 ${it.needT ? 'Choisir les cibles' : 'Changer les cibles'}</button>` : ''}
            <button class="small ghost" data-unstack="${it.sid}" title="${it.kind === 'spell' ? 'Annuler le lancement : la carte revient en main et le mana est rendu' : 'Annuler cette capacité : le mana payé est rendu'}">✖ Annuler</button></div>` : it.retarget === PID ? `<div class="sbtn"><button class="small primary" data-tgt="${it.sid}">🎯 Choisir ses nouvelles cibles</button></div>` : ''}
        </div></div>`;
    }).join('');
  }

  const TYPE_FR = { Human: 'Humain', Elf: 'Elfe', Goblin: 'Gobelin', Zombie: 'Zombie', Vampire: 'Vampire', Dragon: 'Dragon', Angel: 'Ange', Merfolk: 'Ondin', Wizard: 'Sorcier', Soldier: 'Soldat', Warrior: 'Guerrier',
    Knight: 'Chevalier', Cleric: 'Clerc', Rogue: 'Gredin', Spirit: 'Esprit', Beast: 'Bête', Dinosaur: 'Dinosaure', Cat: 'Chat', Elemental: 'Élémental', Sliver: 'Slivoïde', Demon: 'Démon', Faerie: 'Faé',
    Pirate: 'Pirate', Squirrel: 'Écureuil', Rat: 'Rat', Snake: 'Serpent', Sphinx: 'Sphinx', Hydra: 'Hydre', Eldrazi: 'Eldrazi', Phyrexian: 'Phyrexian', Shaman: 'Shamane', Druid: 'Druide',
    Insect: 'Insecte', Bird: 'Oiseau', Horror: 'Horreur', Giant: 'Géant', Dwarf: 'Nain', Wolf: 'Loup', Werewolf: 'Loup-garou', Avatar: 'Avatar', Construct: 'Assemblage', Artificer: 'Artificier',
    Advisor: 'Conseiller', Noble: 'Noble', Assassin: 'Assassin', Ninja: 'Ninja', Monk: 'Moine', Berserker: 'Berserker', Scout: 'Éclaireur', Kithkin: 'Kithkin', Treefolk: 'Sylvin', Fungus: 'Fongus',
    Kraken: 'Kraken', Octopus: 'Pieuvre', Fish: 'Poisson', Crab: 'Crabe', Frog: 'Grenouille', Ooze: 'Limon', Golem: 'Golem', Thopter: 'Thoptère', Wurm: 'Guivre', Drake: 'Drakôn', Hound: 'Chien', Dog: 'Chien' };
  // Fenêtre de la pile : déplaçable en la saisissant par son titre (position mémorisée)
  (function () {
    const sp = $('#stackPanel'); if (!sp) return;
    const put = (x, y) => { sp.style.left = Math.round(x) + 'px'; sp.style.right = 'auto'; sp.style.top = Math.round(y) + 'px'; sp.style.transform = 'none'; };
    const save = LS.get('mt.stackPos', null);
    if (save && typeof save.x === 'number') put(save.x, save.y);
    let d = null;
    sp.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !e.target.closest('.sp-title')) return; // le corps reste une zone de dépôt
      const host = sp.offsetParent || document.body; const hb = host.getBoundingClientRect(); const pb = sp.getBoundingClientRect();
      d = { dx: e.clientX - pb.left, dy: e.clientY - pb.top, hw: hb.width, hh: hb.height, hx: hb.left, hy: hb.top };
      sp.classList.add('grabbing'); e.preventDefault();
    });
    document.addEventListener('pointermove', (e) => {
      if (!d) return;
      put(Math.max(0, Math.min(d.hw - 80, e.clientX - d.hx - d.dx)), Math.max(0, Math.min(d.hh - 40, e.clientY - d.hy - d.dy)));
    });
    document.addEventListener('pointerup', () => {
      if (!d) return; d = null; sp.classList.remove('grabbing');
      LS.set('mt.stackPos', { x: parseFloat(sp.style.left) || 0, y: parseFloat(sp.style.top) || 0 });
    });
  })();

  let bannerRO = null;
  // Bulle d'action (choix de salle, défausse/sacrifice…) : la placer au milieu du plateau, pile entre
  // le board adverse et le mien, plutôt que dans la barre du haut.
  function placeBanner() {
    const b = $('#banner'); if (!b) return;
    if (b.hidden || !b.classList.contains('seam')) { b.style.top = ''; return; }
    const tbl = $('#table'), opp = $('#opponents'), my = $('#myBoard');
    if (!tbl || !opp || !my) return;
    const tr = tbl.getBoundingClientRect(), o = opp.getBoundingClientRect(), m = my.getBoundingClientRect();
    if (!tr.height) return;
    const y = (o.height && m.height) ? ((o.bottom + m.top) / 2 - tr.top) : tr.height * 0.4;
    b.style.top = Math.max(10, Math.min(tr.height - 10, y)) + 'px';
    if (typeof ResizeObserver !== 'undefined' && !bannerRO) {
      bannerRO = new ResizeObserver(() => placeBanner());
      bannerRO.observe(tbl); bannerRO.observe(opp); bannerRO.observe(my);
    }
  }
  function renderBanner() {
    const b = $('#banner'); let h = ''; let big = false; let prioAsk = false; let waitAsk = false; let seam = false; let bAct = '';
    const t = V.turn; const m = me();
    if (V.winner) {
      big = true;
      h = `<div>🏆 <b>${esc(V.players[V.winner].name)}</b> gagne la partie !</div>
        <div class="muted">Retour au salon…</div>`;
    }
    else if (V.undoReq && V.undoReq.need.includes(PID) && !V.undoReq.ok.includes(PID)) {
      big = true;
      h = `<div>↶ <b>${esc(V.players[V.undoReq.by].name)}</b> veut annuler : « ${esc(V.undoReq.desc)} »</div><div class="row"><button class="primary" data-top="undoYes">Accepter</button><button data-top="undoNo">Refuser</button></div>`;
    } else if (V.undoReq && V.undoReq.by === PID) h = `↶ Demande d’annulation envoyée : en attente de l’accord des autres joueurs…`;
    else if (myChoice() && myChoice().kind === 'order') {
      big = true; const ch = myChoice();
      h = `<div>⚡ Plusieurs capacités se déclenchent en même temps.<br><b>Clique-les dans l’ordre où tu veux qu’elles se résolvent</b> (la 1re cliquée se résout en premier).</div>
        <div class="row pick-opts col">${ch.items.map((it) => { const k = ch.picked.indexOf(it.sid);
          let tx = String(it.text).replace(/~/g, (DB[it.key] && DB[it.key].name) || '~');
          try { tx = R().frSentence(V, it.key, tx) || frAbil(tx); } catch (e) { tx = frAbil(tx); }
          tx = String(tx).replace(/CARDNAME|~/g, cname(it.key)).slice(0, 200);
          return `<button ${k >= 0 ? 'disabled' : `data-order="${esc(it.sid)}"`} class="${k >= 0 ? 'primary' : ''}" data-key="${esc(it.key)}">${k >= 0 ? `<b>${k + 1}. ${esc(cname(it.key))}</b>` : `<b>${esc(cname(it.key))}</b>`}<span class="ch-tx">${esc(tx)}</span></button>`; }).join('')}</div>`;
    } else if (myChoice() && myChoice().kind === 'pickBf') {
      big = true; const ch = myChoice();
      const ids = pickBfIds(ch);
      h = `<div>❓ ${manaTxt(ch.q)}</div><div class="row pick-opts imgs">${ids.map((id) => {
        const cc = V.cards && V.cards[id]; const dd0 = cc ? (DB[cc.key] || {}) : null;
        const im = dd0 ? (((artOf(cc.owner || cc.ctrl, cc.key) || {}).img) || dd0.img || '') : '';
        const pnom = cc ? cname(cc.key) : '?';
        return `<button class="mvopt" data-pickid="${esc(id)}" aria-label="${esc(pnom)}"${im ? ` data-zimg="${esc(im)}" data-key="${esc(cc.key)}"` : ''}>${im ? `<img src="${esc(im)}" alt="">` : `<span>${esc(pnom)}</span>`}</button>`;
      }).join('')}</div>`;
    } else if (myChoice() && myChoice().kind === 'pick' && dgnRoomPick() && dgnRoomPick().ch.cid === myChoice().cid) {
      // Choix de la salle suivante : bulle au centre du plateau ; un clic rouvre le donjon agrandi.
      seam = true; bAct = 'dgn';
      h = `🗺 Choisis la prochaine salle sur le donjon. <span class="bn-go">Ouvrir ›</span>`;
    } else if (myChoice() && myChoice().kind === 'pick') {
      big = true; const ch = myChoice();
      // Choix portant sur des cartes (ou étiqueté) : on montre l'image, comme les menus à options multiples
      const pickImg = (o) => { const cc = V.cards && V.cards[o]; const dd0 = cc ? (DB[cc.key] || null) : null; return dd0 ? (((artOf(cc.owner || cc.ctrl, cc.key) || {}).img) || dd0.img || '') : ''; };
      // Une carte de la main adverse n'existe pas côté client : le moteur envoie les illustrations avec le choix
      const pickIm = (o, i) => (ch.imgs && ch.imgs[i]) || pickImg(o);
      const isColorPick = !ch.labels && !ch.imgs && (ch.options || []).length > 0 && (ch.options || []).every((o) => !!colorSymOfLabel(o));
      if (ch.labels || ch.imgs || isColorPick || (ch.options || []).some(pickImg)) {
        const optHTML = (o, i) => {
          const im = pickIm(o, i);
          const lab = ch.labels ? ch.labels[i] : (V.cards && V.cards[o] ? cname(V.cards[o].key) : String(o));
          const oc = V.cards && V.cards[o];
          return `<button data-pickv="${esc(o)}" class="${im ? 'mvopt' : ''}" aria-label="${esc(String(lab).replace(/[{}]/g, ''))}"${im ? ` data-zimg="${esc(im)}"` : ''}${im && oc ? ` data-key="${esc(oc.key)}"` : ''}>${im ? `<img src="${esc(im)}" alt="">` : `<span>${colorSymOfLabel(lab) ? manaLabelHTML(lab) : manaTxt(lab)}</span>`}</button>`;
        };
        // Avec des illustrations, les cartes s'alignent à l'horizontale (défilement si besoin) ;
        // sans image, on garde la liste verticale de boutons.
        const horiz = (ch.options || []).some((o, i) => pickIm(o, i));
        h = `<div>❓ ${manaTxt(ch.q)}</div><div class="row pick-opts ${horiz ? 'imgs' : 'col'}">${ch.options.map(optHTML).join('')}</div>`;
      }
      else h = `<div>❓ ${manaTxt(ch.q)}</div><div class="row"><input id="pickVal" list="pickList" placeholder="Tape ou choisis (en anglais : Dragon, Elf…)" style="min-width:240px">
        <datalist id="pickList">${(ch.options || []).map((o) => `<option value="${esc(o)}">`).join('')}</datalist><button class="primary" data-pick="1">Valider</button></div>
        ${ch.nMine ? `<div class="muted" style="font-size:13px">Types de créature de ton deck :</div>` : ''}
        <div class="row pick-opts">${(ch.options || []).slice(0, Math.max(ch.nMine || 0, ch.nMine ? 0 : 8)).map((o) => `<button class="small" data-pickv="${esc(o)}">${esc(TYPE_FR[o] ? TYPE_FR[o] + ' (' + o + ')' : o)}</button>`).join('')}</div>`;
    } else if (myChoice() && sacChoiceModal(myChoice())) {
      seam = true; bAct = 'cards';
      h = `💀 ${manaTxt(sacChoiceText(myChoice()))} <span class="bn-go">Ouvrir ›</span>`;
    } else if (myChoice() && myChoice().kind === 'multi' && myChoice().pickModal) {
      seam = true; bAct = 'cards';
      h = `💀 ${manaTxt(myChoice().q)} <span class="bn-go">Ouvrir ›</span>`;
    } else if (myChoice() && myChoice().kind === 'multi') {
      big = true; const ch = myChoice();
      if (!multiSel || multiSel.cid !== ch.cid) multiSel = { cid: ch.cid, set: new Set(ch.items.filter((x) => x.sel).map((x) => x.v)) };
      h = `<div>❓ ${manaTxt(ch.q)}</div><div class="row pick-opts imgs mvrow">${ch.items.map((x) => {
        const dl = x.key ? (DB[x.key] || {}) : null; const cc = V.cards && V.cards[x.v];
        const im = dl ? (((cc && (artOf(cc.owner || cc.ctrl, x.key) || {}).img)) || dl.img || dl.imgBack || '') : '';
        const sv = multiSel.set.has(x.v);
        return `<button class="mvopt ${sv ? 'primary' : ''}" data-mv="${esc(x.v)}" aria-label="${esc(x.label || '')}" ${x.key ? `data-key="${esc(x.key)}"` : ''}${im ? ` data-zimg="${esc(im)}"` : ''}>${im ? `<img src="${esc(im)}" alt="">` : `<span>${sv ? '☑' : '☐'} ${esc(x.label)}</span>`}</button>`;
      }).join('')}</div>
        <div class="row"><button class="primary" data-mok="1">Valider (${multiSel.set.size})</button><button data-mnone="1">Aucun</button></div>`;
    } else if (myChoice() && myChoice().kind === 'ask') {
      big = true;
      h = `<div>❓ ${manaTxt(myChoice().q)}</div><div class="row"><button class="primary" data-ask="1">Oui</button><button data-ask="0">Non</button></div>`;
    } else if (t && t.step === 'mulligan' && rollPending()) {
      big = true; h = rollHTML();
    } else if (t && t.step === 'mulligan' && m && m.deck && !bottomLeft) {
      big = true;
      const kept = V.keep.includes(PID);
      const waiting = V.order.filter((q) => V.players[q].deck && !V.players[q].lost && !V.keep.includes(q)).map((q) => esc(V.players[q].name));
      const nb = MT.State.mullCost(V, m.mulls); const nb2 = MT.State.mullCost(V, m.mulls + 1);
      const firstTxt = V.players[t.pid] ? `<span class="muted">${t.pid === PID ? 'Tu commences' : esc(V.players[t.pid].name) + ' commence'}${V.firstNoDraw ? ' (sans piocher au premier tour)' : ''}.</span><br>` : '';
      if (kept) h = `<div>✋ Main gardée. En attente de : <b>${waiting.join(', ') || '…'}</b></div>`;
      else h = `<div>${firstTxt}🃏 <b>Mulligans</b> — regarde ta main de ${m.zones.hand.length} cartes.${m.mulls ? `<br><span class="muted">Mulligan n°${m.mulls} : ${nb ? `en gardant, tu mettras ${nb} carte(s) au-dessous de ta bibliothèque.` : 'gratuit, aucune carte à remettre.'}</span>` : ''}</div>
        <div class="row"><button class="primary" data-top="keep">Garder ma main</button><button data-top="mull">Mulligan (${nb2 ? nb2 + ' carte(s) à remettre dessous' : 'gratuit'})</button></div>
        <div class="muted" style="font-size:13px">On ne peut rien jouer tant que tout le monde n’a pas gardé sa main.</div>`;
    }
    else if (targeting) h = ''; // pas de bandeau : la fenêtre de ciblage est la seule interface (bouton « Réduire » pour la ranger)
    else if (myChoice()) {
      const ch = myChoice();
      seam = true; bAct = 'pick';
      h = ch.kind === 'discard' ? `🗑 Défausse <b>${ch.n}</b> carte(s)${ch.why ? ` (${esc(ch.why)})` : ''} : clique sur des cartes de ta main. <span class="bn-go">Montrer ›</span>`
        : ch.kind === 'bounce' ? `↩ Renvoie <b>${ch.n}</b> ${ch.filter === 'land' ? 'terrain(s)' : 'permanent(s)'} en main${ch.why ? ` (${esc(ch.why)})` : ''} : clique sur tes permanents en surbrillance. <span class="bn-go">Montrer ›</span>`
        : `💀 Sacrifie <b>${ch.n}</b> ${/[|]disc$/.test(ch.filter || '') ? 'permanent(s) ou défausse une carte' : 'permanent(s)'}${ch.why ? ` (${esc(ch.why)})` : ''} : clique sur tes permanents en surbrillance. <span class="bn-go">Montrer ›</span>`;
    } else if ((V.choices || []).length) {
      // Attente du choix d'un autre joueur : grosse bulle au milieu de l'écran, sans bloquer les clics.
      big = true; waitAsk = true;
      h = `<div>⏳ En attente du choix de <b>${esc(V.players[V.choices[0].pid].name)}</b>…</div>`;
    }
    else if (bottomLeft) h = `Mulligan : clique sur <b>${bottomLeft}</b> carte(s) de ta main à mettre au-dessous de ta bibliothèque.`;
    else if (attackMode()) {
      const opts = defOptions();
      if (!attackDef || !opts.some((o) => o.v === attackDef)) attackDef = opts[0] && opts[0].v;
      if (selAtk && V.cards[selAtk]) {
        big = true;
        h = `<div>⚔ Qui attaque <b>${esc(cname(V.cards[selAtk].key))}</b> ?</div>
          <div class="row">${opts.map((o) => { const pc = (!o.pw && V.players[o.v] && (pcol(o.v) || V.players[o.v].color)) || ''; return `<button class="${o.pw ? '' : 'primary'}${pc ? ' pdef' : ''}"${pc ? ` style="--pc:${pc}"` : ''} data-atkdef="${esc(o.v)}">${o.pw ? '🌟 ' : '👤 '}${esc(o.l)}</button>`; }).join('')}<button class="ghost" data-atkdef="">Annuler</button></div>
          <div class="muted" style="font-size:13px">Tu peux aussi cliquer directement sur le planeswalker adverse.</div>`;
      } else h = ''; // plus de phrase d'explication : le bouton « Suivant » dit quoi faire
    } else if (blockMode()) h = '';
    // Priorité reçue pendant le tour adverse : même grande bulle centrée que « Main gardée », pour
    // demander explicitement au joueur s'il veut répondre (éphémère, capacité…) avant de passer.
    else if (!bottomLeft && V.prio && V.prio.pid === PID && t && t.pid !== PID && t.step && t.step !== 'mulligan') {
      big = true; prioAsk = true;
      const ph = (R().STEP_FR || {})[t.step] || '';
      const who = esc(V.players[t.pid] ? V.players[t.pid].name : '');
      const q = (V.stack && V.stack.length)
        ? 'Veux-tu répondre avec un éphémère ou une capacité ?'
        : 'Veux-tu lancer un éphémère ou activer une capacité ?';
      h = `<div>✋ <b>À toi de jouer</b> — tour de ${who}${ph ? ` (${esc(ph)})` : ''}</div>
        <div>${q}</div>
        <div class="row"><button class="primary" data-top="prioPass">Passer la priorité</button></div>`;
    }
    if (bottomLeft) big = true;
    b.hidden = !h; b.innerHTML = h; b.classList.toggle('big', big); b.classList.toggle('prioask', prioAsk); b.classList.toggle('waitask', waitAsk);
    b.classList.toggle('seam', seam); b.classList.toggle('clickable', !!bAct); b.dataset.bannerAct = bAct || '';
    syncDgnPickZoom();
    placeBanner();
    requestAnimationFrame(placeBanner);
  }

  function autoUI() {
    const m = me(); if (!m) return;
    // Un déclencheur qui a quitté la pile ne doit plus bloquer une future ouverture du même sid.
    { const live = new Set((V.stack || []).map((x) => x.sid)); for (const k0 of [...autoTargeted]) { const sx = k0.replace(/:r$/, ''); if (!live.has(sx)) autoTargeted.delete(k0); } }
    // Nouveau choix d'ordre (y compris après « Rejouer le tour ») : les déclencheurs rejoués doivent
    // rouvrir leur fenêtre de ciblage dès que l'ordre est validé, même si les sid sont réutilisés.
    { const ch0 = myChoice(); if (ch0 && ch0.kind === 'order') for (const x of (V.stack || [])) { autoTargeted.delete(x.sid); autoTargeted.delete(x.sid + ':r'); } }
    // Si un adversaire contrôle ma recherche (Opposition Agent), c'est lui qui a la fenêtre : pas moi
    let oaMe = null; try { oaMe = MT.Rules._fg && MT.Rules._fg.oaCtrl ? MT.Rules._fg.oaCtrl(Object.assign({}, V, { db: DB })) : null; } catch (e) { oaMe = null; }
    const mySearch = m.searching && (!oaMe || oaMe === PID);
    if (pendingReveal && pendingReveal.length && !modal) {
      const ks = [...new Set(pendingReveal.map((x) => (x && x.k) || x))];
      const bys = new Set(pendingReveal.map((x) => (x && x.by != null ? x.by : null)));
      openModal({ type: 'reveal', keys: ks, by: bys.size === 1 ? [...bys][0] : null }); pendingReveal = null;
    }
    const peekLive = (m.peek || []).filter((id) => m.zones && m.zones.library && m.zones.library.includes(id));
    if ((peekLive.length || mySearch) && !modal) openModal({ type: 'library' });
    { const scx = searchCtx(); if (scx && scx.other && !modal) openModal({ type: 'library' }); }
    // La fenêtre de bibliothèque ne sert qu'à chercher/regarder : dès qu'il n'y a plus de recherche
    // en cours (ni carte à regarder), elle doit disparaître — sans dépendre de wasSearch, qui restait
    // faux quand la fenêtre avait été ouverte avant l'arrivée de la recherche (fetchland).
    if (modal && modal.type === 'library' && !m.searching && !peekLive.length && !(searchCtx() && searchCtx().other)) {
      fermerModalSansAction();
    }
    if (modal && modal.type === 'library' && m.search) modal.wasSearch = true;
    if (targeting && !V.stack.some((x) => x.sid === targeting.sid)) { targeting = null; renderBanner(); }
    if (!targeting) {
      // Tant que l'ordre des déclencheurs simultanés n'est pas choisi, on n'ouvre pas la fenêtre de
      // ciblage : elle passait devant le choix d'ordre et le joueur ne pouvait pas décider.
      const ordreEnCours = myChoice() && myChoice().kind === 'order';
      // La pile se résout par le haut : on cible d'abord le déclencheur du dessus.
      const it = !ordreEnCours && V.stack.slice().reverse().find((x) => (x.retarget ? x.retarget === PID : x.ctrl === PID) && x.needT && !autoTargeted.has(x.sid + (x.retarget ? ':r' : '')));
      if (it) { autoTargeted.add(it.sid + (it.retarget ? ':r' : '')); startTargeting(it); }
    }
    if (selBlocker && !blockMode()) selBlocker = null;
    if (selAtk && (!attackMode() || !V.cards[selAtk])) selAtk = null;
    if (bottomLeft && V.turn && V.turn.step !== 'mulligan') bottomLeft = null;
  }
  function startTargeting(it) {
    const tx = String(it.text || '');
    const optionalT = /\bup to (?:one|two|three|\w+) target|any number of (?:other )?target/i.test(tx);
    targeting = { sid: it.sid, n: it.nT || 1, list: [], name: cname(it.key), onlySpell: /copy target (?:instant or sorcery |instant |sorcery )?spell/i.test(tx),
      retarget: !!it.retarget, mandatory: !it.retarget && !optionalT && (it.nT || 1) > 0 };
    // Glisser-déposer sur une créature : si la cible choisie est légale, on la valide tout de suite.
    const pa = pendingAutoTarget;
    if (pa && pa.cardId === (it.cardId || it.srcId) && it.ctrl === PID) {
      pendingAutoTarget = null;
      if (Date.now() <= pa.until) {
        let cand = null;
        try { cand = (MT.Rules.tgtCands(V, PID, it.sid, []) || []).find((x) => x && x.id === pa.targetId); } catch (e) { cand = null; }
        if (cand) { targeting.list = [cand]; finishTargets(true); return; }
      }
    }
    renderGame();
    openModal({ type: 'targets' }); // fenêtre des cibles (elle s'impose, même si une autre était ouverte)
  }
  function toggleTarget(tg) {
    const k = JSON.stringify(tg);
    const i = targeting.list.findIndex((x) => JSON.stringify(x) === k);
    if (i >= 0) targeting.list.splice(i, 1); else targeting.list.push(tg);
    // Toutes les cibles sont choisies → on valide tout de suite (avant, seule la cible unique se validait
    // automatiquement : avec 2 cibles il n'y avait aucun bouton pour confirmer et la capacité restait bloquée)
    if (targeting.list.length >= targeting.n) { finishTargets(true); return; }
    renderGame();
  }
  function finishTargets(ok) {
    if (!targeting) return;
    const tg = targeting;
    // Multi-cible obligatoire : ne jamais fermer la fenêtre tant qu'il manque une cible
    // (sinon le moteur refuse le choix partiel et la fenêtre ne se rouvrait plus).
    if (ok && tg.mandatory && tg.n > 1 && tg.list.length < tg.n) {
      toast(`Choisis encore ${tg.n - tg.list.length} cible${tg.n - tg.list.length > 1 ? 's' : ''}.`);
      return;
    }
    targeting = null; if (modal && modal.type === 'targets') closeModal();
    if (!ok) {
      // Cible(s) obligatoire(s) : « Annuler » annule le lancement (carte en main, mana rendu), pas un sort sans cible.
      if (!tg.retarget) act(tg.mandatory ? { type: 'unstack', sid: tg.sid } : { type: 'setTargets', sid: tg.sid, targets: [] });
    } else act({ type: 'setTargets', sid: tg.sid, targets: tg.list });
    renderGame();
  }
  document.addEventListener('change', (e) => {
    if (e.target.id === 'pmode') { act({ type: 'pmode', mode: e.target.value }); }
    if (e.target.id === 'atkDef') attackDef = e.target.value;
  });

  // ---------- Traduction automatique (cartes sans version française sur Scryfall) ----------
  const trCache = LS.get('mt.tr', {}); // nom anglais -> { n, t, x } (nom, type, texte traduits)
  const trBusy = new Set();
  const trLang = () => LS.get('mt.trLang2', 'en'); // défaut : on laisse le texte imprimé (anglais) — la traduction auto reste proposée par le bouton FR
  const needsTr = (d) => !!d && !d.nameFr && !!(d.text || d.type) && !!d.name;
  const TR_FIX = [[/\bVoler\b/g, 'Vol'], [/\bPiétiner\b/g, 'Piétinement'], [/\bToucher mortel\b/gi, 'Contact mortel'], [/\bPremière frappe\b/gi, 'Initiative'],
    [/\bDouble frappe\b/gi, 'Double initiative'], [/\bAtteindre\b/g, 'Portée'], [/\bLien vital\b/gi, 'Lien de vie'], [/\bHâte\b/g, 'Célérité'],
    [/\b(entre|entrent) sur le champ de bataille\b/g, (m, v) => (v === 'entre' ? 'arrive' : 'arrivent') + ' sur le champ de bataille']];
  // Traduction à la volée d'une ligne isolée (capacités de la pile), avec cache — même service que le zoom de carte
  const trLine = {}, trLineBusy = new Set(), trLineEchec = {};
  function frLine(txt) {
    const t = String(txt || '').trim(); if (!t) return null;
    if (trLine[t]) return trLine[t];
    // Déjà en français (accents) ou simple coût/nombre : inutile d'appeler le service
    if (!/[A-Za-z]{3}/.test(t) || /[àâçéèêëîïôûùüÿœ]/i.test(t)) return t;
    const n = trLineEchec[t] || 0;
    // Un échec (hors ligne, quota du service) ne fige plus la phrase en anglais : on réessaie
    // plus tard, de plus en plus espacé, au lieu de mémoriser l'anglais pour la session.
    if (n >= 3 || (n && Date.now() - (trLineEchec[t + '#t'] || 0) < 4000 * Math.pow(3, n - 1))) return null;
    if (!trLineBusy.has(t)) {
      trLineBusy.add(t);
      let out = '';
      fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=fr&dt=t&q=' + encodeURIComponent(t))
        .then((r) => r.json()).then((j) => { out = (j[0] || []).map((x) => x[0]).join('').trim(); if (!out || out.toLowerCase() === t.toLowerCase()) throw new Error('vide'); })
        .then(() => { for (const [re, to] of TR_FIX) out = out.replace(re, to); trLine[t] = out; delete trLineEchec[t];
          lastLogSeq = -1; try { renderStack(); renderLog(); if (modal && (modal.type === 'targets' || modal.type === 'stackitem')) renderModal(); } catch (e) {} })
        .catch(() => { trLineEchec[t] = (trLineEchec[t] || 0) + 1; trLineEchec[t + '#t'] = Date.now(); })
        .finally(() => trLineBusy.delete(t));
    }
    return null;
  }
  function trOf(d) {
    if (!needsTr(d)) return null;
    if (trCache[d.name]) return trCache[d.name];
    if (trBusy.has(d.name)) return null;
    trBusy.add(d.name);
    const lines = [d.name, d.type || '', d.text || ''];
    fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=fr&dt=t&q=' + encodeURIComponent(lines.join('\n')))
      .then((r) => r.json()).then((j) => {
        let out = (j[0] || []).map((x) => x[0]).join('');
        for (const [re, to] of TR_FIX) out = out.replace(re, to);
        const L = out.split('\n');
        trCache[d.name] = { n: (L[0] || '').trim(), t: (L[1] || '').trim(), x: L.slice(2).join('\n').trim() };
        const ks = Object.keys(trCache); if (ks.length > 400) delete trCache[ks[0]];
        LS.set('mt.tr', trCache);
      }).catch(() => {}).finally(() => trBusy.delete(d.name));
    return null;
  }

  // Marqueurs du permanent survolé : ce qui est réellement posé sur la carte (les +1/+1 et -1/-1
  // s'annulent d'après la règle 122.3, donc un seul des deux apparaît normalement)
  function markersInfo(key) {
    if (!hoverId || !V || !V.cards || !V.cards[hoverId]) return '';
    const c = V.cards[hoverId]; if (!c || c.key !== key) return '';
    const onBf = Object.keys(V.players || {}).some((q) => ((V.players[q].zones || {}).battlefield || []).includes(hoverId));
    if (!onBf) return '';
    const rows = [], ct = c.counters || {};
    const plus = Number(ct['+1/+1'] || 0), minus = Number(ct['-1/-1'] || 0);
    if (plus) rows.push(`<b>+${plus}/+${plus}</b> — marqueur(s) +1/+1`);
    if (minus) rows.push(`<b>−${minus}/−${minus}</b> — marqueur(s) −1/−1`);
    for (const k in ct) if (k !== '+1/+1' && k !== '-1/-1' && ct[k]) rows.push(`<b>${esc(k)} ${ct[k]}</b>`);
    if (c.damage) rows.push(`<b>💥 ${c.damage}</b> — blessures marquées`);
    try { if (R().isCreature(DB, c)) { const r = R().pt(shim(), c); rows.push(`Force / endurance : <b>${r.p}/${r.t}</b>`); } } catch (e) { /* ignore */ }
    if (!rows.length) return '';
    return `<div class="kwgloss mk"><b class="t">Marqueurs</b>${rows.map((x) => `<div>${x}</div>`).join('')}</div>`;
  }
  function autoInfo(key, back) {
    const i = R().info(DB, { key, back, counters: {} });
    if (!i.text) return '';
    const kw = Object.keys(i.kw).map((k) => R().KW_FR[k]).filter(Boolean);
    const parts = [];
    if (kw.length) parts.push(kw.join(', '));
    if (i.trig.length) parts.push(i.trig.length + ' capacité(s) déclenchée(s)');
    if (i.acts.length) parts.push(i.acts.length + ' capacité(s) activée(s)');
    const RM = { land: 'terrain(s) supplémentaire(s)', flash: 'flash pour tes sorts', nomax: 'pas de taille maximale de main', maxhand: 'taille de main', gyLands: 'terrains depuis le cimetière', topLands: 'terrains du dessus de la bibliothèque', topAll: 'joue le dessus de la bibliothèque', topSpells: 'sorts du dessus de la bibliothèque', lookTop: 'regarde le dessus de la bibliothèque', revealTop: 'dessus de la bibliothèque révélé', reduce: 'réduction de coût', tax: 'coût augmenté', selfGy: 'jouable depuis le cimetière', flashback: 'flashback' };
    for (const m of i.rmods || []) if (RM[m.k]) parts.push(RM[m.k]);
    const dd = DB[key] || {};
    const gl = (MT.LEX_MATCH ? MT.LEX_MATCH(sansNomCarte(dd.text || '', dd), sansNomCarte(dd.textFr || '', dd), 8) : []);
    const gloss = gl.length ? `<div class="kwgloss"><b class="t">Mots-clés</b>${gl.map((e) => `<div><b>${esc(e.fr)}</b> — ${manaTxt(e.desc)}</div>`).join('')}</div>` : '';
    return `<div class="auto">🤖 ${parts.length ? 'Géré par le moteur : ' + esc(parts.join(' · ')) : 'Effets à appliquer à la main (le moteur tente les effets simples à la résolution)'}</div>${gloss}`;
  }
  // Zoom flottant : la carte en grand à côté de la souris.
  const zoomEl = document.createElement('div'); zoomEl.id = 'zoom'; zoomEl.hidden = true; document.body.appendChild(zoomEl);
  // Copie : la carte d'origine s'affiche dans un panneau à part, de l'autre côté du curseur
  const zoomCopyEl = document.createElement('div'); zoomCopyEl.id = 'zoomCopy'; zoomCopyEl.hidden = true; document.body.appendChild(zoomCopyEl);
  function placeZoomCopy() {
    if (zoomEl.hidden) { zoomCopyEl.hidden = true; return; }
    // Même taille que la carte zoomée, quel que soit le mode (zoom simple, large, texte) : une copie
    // ou une face verso plus petite que l'original se lit comme un défaut d'affichage.
    const im = zoomEl.querySelector('img'), zt = zoomEl.querySelector('.ztext');
    const w = Math.round((im && im.getBoundingClientRect().width) || (zt && zt.getBoundingClientRect().width) || 300);
    const grp = zoomCopyEl.querySelector('.zatt');
    if (grp) {
      // Équipements / auras : toutes visibles, 2 par colonne, les colonnes en plus partent vers la gauche
      const n = grp.querySelectorAll('img').length;
      const cols = Math.max(1, Math.ceil(n / 2));
      const thumb = n === 1 ? w : Math.max(110, Math.round(w * 0.72));
      zoomCopyEl.style.width = 'auto';
      grp.style.gridTemplateColumns = `repeat(${cols}, ${thumb}px)`;
      grp.querySelectorAll('img').forEach((x) => { x.style.width = thumb + 'px'; x.style.height = 'auto'; });
    } else {
      // Face verso / copie : même largeur que la carte zoomée
      const za = zoomCopyEl.querySelectorAll('img');
      zoomCopyEl.style.width = w + 'px';
      za.forEach((x) => { x.style.width = w + 'px'; x.style.height = 'auto'; });
    }
    const r = zoomEl.getBoundingClientRect();
    const cw = Math.max(zoomCopyEl.offsetWidth || 0, grp ? 0 : w);
    const h = zoomCopyEl.offsetHeight || Math.round(w * 1.396);
    let left = r.left - cw - 12;
    const onLeft = left >= 8;
    if (!onLeft) left = Math.min(innerWidth - cw - 8, r.right + 12);
    // Aperçu à droite (pas de place à gauche) : les bulles de mots-clés passent à gauche pour ne pas être cachées
    zoomEl.classList.toggle('copyRight', !onLeft && !!cw);
    zoomCopyEl.style.left = Math.max(8, left) + 'px';
    zoomCopyEl.style.top = Math.max(8, Math.min(innerHeight - h - 8, r.top)) + 'px';
    // Largeur mesurée avant l'arrivée de l'image : on replace dès qu'elle est chargée (sinon le verso
    // débordait sur la carte au lieu de se poser à côté)
    const vi = zoomCopyEl.querySelector('img');
    if (vi && !vi.complete) vi.addEventListener('load', () => { if (!zoomCopyEl.hidden) placeZoomCopy(); }, { once: true });
  }
  // Tri des plateaux : c'est `localLayout()` qui s'en charge pour tout le monde (voir bfPos), à la
  // taille réelle de chaque plateau affiché — plus besoin de réécrire les positions ici.
  let zoomT = null, zoomFor = null, zoomCloseT = null;
  function annulerFermetureApercu() { if (zoomCloseT) { clearTimeout(zoomCloseT); zoomCloseT = null; } }
  function masquerApercu() { annulerFermetureApercu(); clearTimeout(zoomT); zoomFor = null; zoomEl.hidden = true; zoomCopyEl.hidden = true; }
  // Quitter une carte (bord, intervalle entre deux cartes) : laisser un court délai avant de
  // refermer, sinon le moindre tremblement du curseur masque puis rouvre l'aperçu en boucle.
  function apercuProche(marge) {
    const f = zoomFor; if (!f || !f.isConnected) return false;
    const r = f.getBoundingClientRect();
    return !!(r.width && r.height && lastMouse.x >= r.left - marge && lastMouse.x <= r.right + marge
      && lastMouse.y >= r.top - marge && lastMouse.y <= r.bottom + marge);
  }
  function fermerApercuDiffere() {
    annulerFermetureApercu();
    zoomCloseT = setTimeout(() => {
      zoomCloseT = null;
      if (!zoomFor) return;
      if (!zoomFor.isConnected) { masquerApercu(); return; }
      // Le curseur est resté au bord ou dans l'intervalle entre deux cartes : on garde l'aperçu
      // pour ne pas le fermer puis le rouvrir au pixel près.
      if (apercuProche(12)) return;
      masquerApercu();
    }, 120);
  }
  function zoomImg(card) {
    const c = card && V && V.cards[card.dataset.id]; const key = card.dataset.key || (c && c.key);
    if (!key || !DB[key] || (c && c.hidden) || card.classList.contains('ghost')) return null;
    // La carte affichée à l'écran fait foi : c'est la seule source toujours à jour, y compris quand
    // on vient de changer son illustration aux flèches (l'état du joueur peut arriver un instant après).
    const im = card.querySelector && card.querySelector('img');
    const src = im && im.getAttribute('src');
    if (src) return src;
    const art = artOf(c ? c.owner : null, key) || {}; const d = DB[key];
    return c && (c.back || c.mdfcB) ? (backOf(d, art) || d.img) : (art.img || d.img);
  }
  // Taille du zoom : molette sur la carte survolée (gardée en mémoire pour les cartes suivantes)
  // Sur un téléphone, l'échelle de la molette ne s'applique pas : une valeur gardée d'un usage
  // sur ordinateur (ou d'un vieux réglage) ouvrait l'aperçu minuscule, en plein milieu de l'écran.
  let zoomScale = document.documentElement.classList.contains('touch') ? 1 : LS.get('mt.zoomScale', 1);
  const applyZoomScale = () => { zoomEl.style.transform = zoomEl.classList.contains('pinned') ? '' : `scale(${zoomScale})`; };
  zoomEl.style.transformOrigin = '0 0';
  let lastMouse = { x: 0, y: 0 };
  document.addEventListener('wheel', (e) => {
    if (zoomEl.hidden || zoomEl.classList.contains('pinned') || !zoomFor || !zoomFor.matches('.card[data-id], .dgncard, .sitem[data-key], .cref[data-key], #deckList .dcmd[data-deck], [data-pdeck], [data-zimg], .cmdart, .pcmd') || e.ctrlKey) return;
    e.preventDefault();
    zoomScale = Math.max(0.6, Math.min(2.6, Math.round((zoomScale * (e.deltaY < 0 ? 1.1 : 1 / 1.1)) * 100) / 100));
    LS.set('mt.zoomScale', zoomScale); applyZoomScale(); placeZoom(e.clientX, e.clientY);
  }, { passive: false });

  let placeTimer = null;
  function placeZoom(x, y) { return placeZoom2(x, y, true); }
  function placeZoom2(x, y, replacer) {
    lastMouse = { x, y };
    const callPlace = () => placeZoom2(lastMouse.x, lastMouse.y, false);
    const sc = zoomEl.classList.contains('pinned') ? 1 : zoomScale;
    const carte = zoomEl.querySelector('.zcard'); // les illustrations, sans la colonne des mots-clés
    if (zoomEl.classList.contains('touch') || document.documentElement.classList.contains('touch')) {
      // Tactile : la vignette est centrée et ajustée, même si l'aperçu vient d'un survol simulé
      // par le navigateur après un appui long (sinon il s'affichait à la taille du curseur).
      zoomEl.classList.add('touch'); zoomBg.hidden = false;
      placeTouchZoom((zoomEl.offsetWidth || 300), (zoomEl.offsetHeight || 418)); return;
    }
    const kw = zoomEl.querySelector('.zkw');
    const kwW = kw ? kw.offsetWidth * sc + 8 : 0;
    const w = (carte ? carte.offsetWidth : zoomEl.offsetWidth || (zoomEl.classList.contains('wide') ? 520 : 300)) * sc;
    const h = (zoomEl.offsetHeight || (zoomEl.classList.contains('wide') ? 363 : 418)) * sc;
    // L'ILLUSTRATION est ancrée à la souris : à droite du curseur si elle y tient, sinon à sa gauche.
    let cardLeft = x + 24;
    if (cardLeft + w > innerWidth - 8) cardLeft = x - w - 24;
    cardLeft = Math.max(8, Math.min(innerWidth - w - 8, cardLeft));
    // Bulles de mots-clés : à droite de l'illustration si elles y tiennent, sinon à sa gauche. Elles ne
    // déplacent jamais la carte : elles se placent à côté, ou cèdent la place.
    let aGauche = false;
    if (kwW) {
      if (cardLeft + w + kwW <= innerWidth - 8) aGauche = false;
      else if (cardLeft - kwW >= 8) aGauche = true;
      zoomEl.classList.toggle('kwLeft', aGauche);
    }
    const left = Math.max(8, cardLeft - (aGauche ? kwW : 0));
    const top = Math.max(8, Math.min(innerHeight - h - 8, y - h / 2));
    zoomEl.style.left = left + 'px'; zoomEl.style.top = top + 'px';
    // La première mesure se fait avant l'arrivée de l'image : on replace une fois qu'elle est là, sinon la
    // carte reste en retrait pendant une seconde puis saute sous le curseur.
    if (replacer) {
      clearTimeout(placeTimer);
      placeTimer = setTimeout(() => {
        if (zoomEl.hidden) return;
        const im = zoomEl.querySelector('.zcard img, img');
        if (im && !im.complete) im.addEventListener('load', () => { if (!zoomEl.hidden) callPlace(); }, { once: true });
        callPlace();
      }, 80);
    }
    if (!zoomCopyEl.hidden) placeZoomCopy();
  }
  document.addEventListener('mousemove', (e) => { if (!zoomEl.hidden && !zoomEl.classList.contains('pinned')) placeZoom(e.clientX, e.clientY); });
  // Construit l'aperçu d'une illustration. Appelée par le survol (ordinateur) et directement par
  // l'appui long (téléphone) : au doigt on ne dépend plus d'un survol simulé, que le navigateur
  // bloquait ou retardait — l'aperçu restait alors absent, ou à la taille du curseur.
  // Instant du dernier toucher qui a FAIT quelque chose (jouer une carte, ouvrir une zone…) : pendant
  // la seconde qui suit, aucun aperçu ne s'ouvre — iOS simule un survol sur la carte qui vient d'être
  // posée au plateau, et l'illustration s'affichait en grand juste après le lancer.
  let dernierActeTactile = 0;
  function ouvrirApercu(cible, mx, my) {
    if (Date.now() - dernierActeTactile < 900) return;
    const e = { clientX: mx, clientY: my, target: cible };
    const card = cible && cible.closest ? cible.closest('.card[data-id], .dgncard, .sitem[data-key], .cref[data-key], #deckList .dcmd[data-deck], [data-pdeck], [data-zimg], [data-emb]') : null;
    if (e.clientX || e.clientY) lastMouse = { x: e.clientX, y: e.clientY };
    // Bord de carte / entre deux cartes : la souris quitte brièvement la carte. On garde l'aperçu
    // un instant au lieu de le masquer puis le rouvrir (c'était le clignotement de la grande image).
    if (!card) {
      if (!zoomFor) return;
      // Sortie franche de la carte : l'aperçu disparaît tout de suite. Seule une sortie de quelques
      // pixels (bord, intervalle entre deux cartes) attend un court instant pour éviter le clignotement.
      if (!apercuProche(12)) { masquerApercu(); return; }
      fermerApercuDiffere(); return;
    }
    annulerFermetureApercu();
    if (card === zoomFor) return;
    zoomFor = card; clearTimeout(zoomT);
    // L'aperçu précédent reste affiché jusqu'à ce que le nouveau soit prêt : pas de blanc entre deux cartes.
    // Les clés de l'aperçu précédent ne doivent pas survivre : les flèches ← → auraient changé
    // l'illustration de la carte du deck qu'on survolait juste avant (pas celle-ci).
    delete zoomEl.dataset.keys; delete zoomEl.dataset.defs;
    if (zoomEl.classList.contains('touch')) zoomBg.hidden = true; // pas d'écran assombri sans vignette
    if (!LS.get('mt.zoom', true) || drag) { masquerApercu(); return; }
    // Le verso, la copie ou les équipements de l'aperçu précédent ne doivent pas rester affichés :
    // seule la branche « carte » les remplit, les pastilles de commandant les laissaient en place.
    zoomCopyEl.hidden = true; zoomCopyEl.innerHTML = '';
    if (card.dataset.emb) { // emblème : carte emblème de Scryfall si elle existe, sinon une carte en texte
      const c = V && V.cards[card.dataset.emb]; const d = c && DB[c.key]; if (!d) { masquerApercu(); return; }
      const txt = (c.fgTrig || []).map((x) => String(x.text || '')).concat((c.fgCont || []).map((x) => String(x.Description || ''))).map((x) => x.replace(/CARDNAME|NICKNAME/g, d.name)).join('\n');
      const tmp = !!(c.emblem.until || c.emblem.once); const kind = c.emblem.once ? 'Capacité différée' : c.emblem.until ? 'Effet temporaire' : 'Emblème';
      const ztext = `<div class="ztext"${tmp ? '' : ' style="display:none"'}><div class="zt-name">${esc(kind)} — ${esc(d.nameFr || d.name)}</div><div class="zt-type">${esc(kind)}</div><div class="zt-body">${manaTxt(txt).replace(/\n/g, '<br>')}</div></div>`;
      const img = tmp ? '' : `<img src="https://api.scryfall.com/cards/named?exact=${encodeURIComponent(String(d.name).split(' // ')[0] + ' Emblem')}&format=image&version=normal" alt="" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">`;
      const x = e.clientX, y = e.clientY;
      zoomT = setTimeout(() => { if (zoomFor !== card) return; zoomEl.classList.remove('wide', 'pinned', 'haskw'); zoomEl.innerHTML = img + ztext; applyZoomScale(); placeZoom(x, y); zoomEl.hidden = false; fitTouchZoom(); }, 250);
      return;
    }
    if (card.classList.contains('dgncard')) { // jeton de donjon : la carte de la salle en grand, avec le marqueur
      if (card.dataset.dgnPid === PID && dgnRoomPick()) { openDgnPickZoom(); return; }
      const zhtml = dgnZoomHTML(card.dataset.dgnPid);
      if (!zhtml) { masquerApercu(); return; }
      const x = e.clientX, y = e.clientY;
      zoomT = setTimeout(() => { if (zoomFor !== card) return; zoomEl.classList.remove('wide', 'pinned'); zoomEl.classList.remove('haskw'); zoomEl.innerHTML = zhtml; applyZoomScale(); placeZoom(x, y); zoomEl.hidden = false; fitTouchZoom(); }, 250);
      return;
    }
    if (card.dataset.zimg) { // illustration seule, ou vignette de carte : les mots-clés s'expliquent aussi
      const key0 = card.dataset.key || '';
      if (key0) { const dd0 = cardData(key0); if (dd0 && !hasText(dd0)) enrichCard(key0, dd0.name, () => { const f = zoomFor; if (f !== card) return; zoomFor = null; ouvrirApercu(f, lastMouse.x, lastMouse.y); }); }
      const kb0 = key0 && cardData(key0) ? kwBubblesHTML(key0, null) : '';
      const back0 = card.dataset.back || '';
      const x = e.clientX, y = e.clientY;
      zoomT = setTimeout(() => { if (zoomFor !== card) return; zoomEl.classList.remove('wide', 'pinned'); zoomEl.classList.toggle('wide', !!back0); zoomEl.classList.toggle('haskw', !!kb0); zoomEl.innerHTML = `<div class="zcard"><img src="${esc(card.dataset.zimg)}" alt="">${back0 ? `<img class="zback" src="${esc(back0)}" alt="" onerror="this.remove()">` : ''}</div>` + kb0; applyZoomScale(); placeZoom(x, y); zoomEl.hidden = false; fitTouchZoom(); }, 250);
      return;
    }
    if (card.dataset.deck || card.dataset.pdeck) { // decks (bibliothèque ou liste des joueurs) : le ou les commandants, fixes à droite
      let cmds = [];
      const fromLib = (dk) => (dk && Array.isArray(dk.cards) && dk.db) ? dk.cards.filter((x) => x.cmd && dk.db[x.key]).map((x) => Object.assign({ key: x.key }, dk.db[x.key])) : [];
      if (card.dataset.deck) cmds = fromLib(MT.Lib.get(card.dataset.deck));
      else { const p = V && V.players[card.dataset.pdeck]; const dk = p && p.deck && MT.Lib.get(p.deck.id); cmds = dk && dk.cards ? fromLib(dk) : (p && p.deck && p.deck.cmds) || []; }
      // Commandants associés : la miniature touchée désigne SON commandant (sinon la 2e montrait toujours le 1er)
      const ck = card.dataset.cmdkey || '';
      if (ck) { const seul = cmds.filter((d) => (d.key || d) === ck); if (seul.length) cmds = seul; }
      if (!cmds.length) { // fiche de deck indisponible (adversaire, salon ouvert) : on montre l'illustration de la pastille
        const im = card.querySelector && card.querySelector('img');
        const zi = (im && im.getAttribute('src')) || card.dataset.zimg || '';
        if (!zi) { masquerApercu(); return; }
        const zx = e.clientX, zy = e.clientY;
        zoomT = setTimeout(() => { if (zoomFor !== card) return; zoomEl.classList.remove('wide', 'pinned', 'haskw'); zoomEl.innerHTML = `<img src="${esc(zi)}" alt="">`; applyZoomScale(); placeZoom(zx, zy); zoomEl.hidden = false; fitTouchZoom(); }, 200);
        return;
      }
      // Illustrations du propriétaire du deck (état), puis celles du deck courant / partagées entre
      // appareils (artCloud, comme les pastilles miniatures), puis la mienne, en dernier recours
      const artsJ = (V && V.players && V.players[card.dataset.pdeck] && V.players[card.dataset.pdeck].arts) || null;
      const pJoueur = card.dataset.pdeck && V && V.players ? V.players[card.dataset.pdeck] : null;
      const dkCtx = card.dataset.deck || (pJoueur && pJoueur.deck && pJoueur.deck.id) || contexteDeckArt();
      cmds = cmds.map((d) => { const k = d.key || Object.keys(DB).find((x) => DB[x] === d || (DB[x] && d.name && DB[x].name === d.name)); const ov = k ? artOverrideDeck(dkCtx, k) : undefined; const a = ov !== undefined ? ov : ((k && artsJ && artsJ[k]) || (k && artCloud(k)) || LS.get('mt.arts', {})[k]); return Object.assign({}, d, { key: k, def: d.img, img: (a && a.img) || d.img, imgB: (a && a.imgBack) || '' }); });
      zoomEl.dataset.keys = cmds.map((d) => d.key || '').join(','); zoomEl.dataset.defs = cmds.map((d) => d.def || '').join('|');
      // Verso (cartes à deux faces) et mots-clés, comme sur le plateau
      const backs = cmds.map((d) => backOf(d, { img: d.img, imgBack: d.imgB })).filter(Boolean);
      if (cmds[0] && !hasText(cmds[0]) && cmds[0].key) {
        enrichCard(cmds[0].key, cmds[0].name, () => {
          const f = zoomFor; if (!f || f !== card) return;
          zoomFor = null; // reconstruction directe, cette fois avec le texte
          ouvrirApercu(f, lastMouse.x, lastMouse.y);
        });
      }
      const kwH = cmds[0] ? kwBubblesHTML(cmds[0].key, null, cmds[0]) : '';
      const html = `<div class="zcard">` + cmds.map((d) => d.img ? `<img src="${esc(d.img)}" alt="">` : `<div class="ztext"><div class="zt-name">${esc(d.nameFr || d.name)}</div><div class="zt-type">${esc(d.typeFr || d.type || '')}</div></div>`).join('')
        + backs.map((b2) => `<img class="zback" src="${esc(b2)}" alt="" onerror="this.remove()">`).join('') + `</div>`;
      zoomT = setTimeout(() => {
        if (zoomFor !== card) return;
        zoomEl.innerHTML = html + kwH; zoomEl.classList.remove('pinned');
        // Deux commandants associés OU une carte à deux faces (recto verso) : les illustrations vont côte à côte
        const duo = cmds.length > 1 || backs.length > 0;
        zoomEl.classList.toggle('wide', duo); zoomEl.classList.toggle('haskw', !!kwH); applyZoomScale();
        // Toujours ancré à la souris, comme les autres cartes : placeZoom tient compte de la largeur des
        // bulles de mots-clés et bascule le bloc de l'autre côté du curseur quand il n'y a pas la place.
        const w = duo ? 520 : 300, h = duo ? 363 : 418;
        zoomEl.classList.remove('copyRight'); zoomEl.hidden = false;
        // Appui long (téléphone) : la vignette est centrée et réduite pour tenir dans l'écran
        if (zoomEl.classList.contains('touch')) { fitTouchZoom(); return; }
        placeZoom(e.clientX, e.clientY);
      }, 200);
      return;
    }
    let apercuLarge = false, apercuHaskw = false;
    // Une copie s'affiche comme la carte copiée (comme sur le champ de bataille) ; l'original apparaît en dessous
    const zc0 = V && V.cards && V.cards[card.dataset.id];
    const zcp = zc0 && zc0.copyOf && DB[zc0.copyOf] ? zc0.copyOf : null;
    const img = zcp ? (((artOf(zc0.owner, zcp) || {}).img) || DB[zcp].img || '')
      : card.classList.contains('sitem') || card.classList.contains('cref') ? (((artOf(null, card.dataset.key) || {}).img || (DB[card.dataset.key] || {}).img)) : (zoomImg(card) || (zc0 ? tokArt(zc0, DB[zc0.key]) : ''));
    let html = img ? `<img src="${esc(img)}" alt="">` : '';
    if (img) { // carte sans version française : traduction automatique par-dessus le texte anglais (bouton FR / EN dans l'aperçu)
      const c = V && V.cards[card.dataset.id]; const d = DB[card.dataset.key || (c && c.key)];
      const tr = !(c && c.back) && trLang() === 'fr' && trOf(d);
      if (tr) html += `<div class="ztr${d.power != null && d.power !== '' ? ' cre' : ''}">${manaTxt(tr.x).replace(/\n/g, '<br>')}<div class="ztr-note">🌐 traduction auto</div></div>`;
    }
    if (!img) { // pas d'illustration (jeton…) : carte en texte
      const c = V && V.cards[card.dataset.id]; const key = card.dataset.key || (c && c.key); const d = key && DB[key];
      if (!d || (c && c.hidden) || card.classList.contains('ghost')) { masquerApercu(); return; }
      const pt = d.power != null && d.power !== '' ? `<div class="zt-pt">${esc(d.power)}/${esc(d.toughness)}</div>` : '';
      html = `<div class="ztext"><div class="zt-name">${esc(d.nameFr || d.name || '')}</div><div class="zt-type">${esc(d.typeFr || d.type || '')}</div><div class="zt-body">${manaTxt(d.textFr || d.text || '').replace(/\n/g, '<br>')}</div>${pt}</div>`;
    }
    // Copie : la carte d'origine part dans le panneau voisin (côte à côte, pas l'une sous l'autre)
    let copyHtml = '';
    let dfcBackImg = '';
    { // Porteur de l'Anneau : l'emblème de l'Anneau s'affiche à côté, avec le niveau atteint
      const c = V && V.cards && V.cards[card.dataset.id];
      if (c && c.ringB) { const lv = Math.max(1, Math.min(4, ((V.players[c.ctrl] || {}).ring) || 1));
        copyHtml = `<div class="muted">💍 L’Anneau — niveau ${lv}/4</div><img src="${RING_IMG}" alt=""><div class="pname">Porté par ${esc(cname(c.key))}</div>`;
      }
    }
    { const c = V && V.cards && V.cards[card.dataset.id];
      if (!copyHtml && c && c.copyOf && DB[c.key] && DB[c.copyOf]) {
        const od = DB[c.key]; const oi = (artOf(c.owner, c.key) || {}).img || od.img || '';
        copyHtml = `<div class="muted">🪞 Copie de</div>${oi ? `<img src="${esc(oi)}" alt="">` : ''}<div class="pname">${esc(od.nameFr || od.name)}</div>`;
      }
    }
    // Créature équipée ou enchantée : les cartes attachées partent dans le panneau de gauche (comme une face verso)
    if (!copyHtml) { const c = V && V.cards && V.cards[card.dataset.id];
      if (c && c.id) {
        const att = Object.values(V.cards).filter((o) => o && o.attachedTo === c.id && !o.hidden && !o.faceDown)
          .sort((a, b) => (a.attZ || 99) - (b.attZ || 99)); // même ordre que l'empilement sur le plateau
        if (att.length) {
          const many = att.length > 1;
          copyHtml = `<div class="muted">${many ? '⚔ Équipements / auras' : '⚔ Équipement / aura'}</div><div class="zatt">` + att.map((o) => {
            const d0 = DB[o.key] || {}; const a0 = artOf(c.owner, o.key) || {}; const im = a0.img || d0.img || '';
            return (im ? `<img src="${esc(im)}" alt="">` : `<div class="ztext"><div class="zt-name">${esc(cname(o.key))}</div></div>`);
          }).join('') + `</div>`;
        }
      }
    }
    // Carte recto/verso : la face non affichée part dans le panneau voisin (même place que « Copie de »)
    if (!copyHtml) { const c = V && V.cards && V.cards[card.dataset.id]; const d = c && DB[c.key];
      const dfc = d && ['transform', 'modal_dfc', 'double_faced_token', 'meld'].includes(String(d.layout || ''));
      if (c && d && dfc && d.faces && d.faces.length > 1) {
        const cur = (c.back || c.mdfcB) ? 1 : 0, o = d.faces[1 - cur] || null;
        if (o) { const art = artOf(c.owner, c.key) || {};
          const oi = (1 - cur) === 1 ? (backOf(d, art) || '') : (art.img || d.img || '');
          dfcBackImg = oi;
          copyHtml = `<div class="muted">🔄 ${cur === 1 ? 'Face recto' : 'Face verso'}</div>${oi ? `<img src="${esc(oi)}" alt="">` : ''}<div class="pname">${esc(o.nameFr || o.name || '')}</div>`;
        }
      }
    }
    // Sur iPhone, la face verso d'une carte en jeu reste DANS l'aperçu (empilée sous le recto) : le panneau
    // voisin, positionné à gauche/droite, tombe hors écran sur un téléphone en portrait.
    if (dfcBackImg && zoomEl.classList.contains('touch')) {
      html += `<img class="zback" src="${esc(dfcBackImg)}" alt="" onerror="this.remove()">`;
      copyHtml = '';
      apercuLarge = true;
    }
    { // bulles des mots-clés
      const c = V && V.cards && V.cards[card.dataset.id]; const key = card.dataset.key || (c && c.key);
      const kb = key && !(c && (c.hidden || c.faceDown)) ? kwBubblesHTML(key, c && c.key === key ? c : null) : '';
      html += kb; apercuHaskw = !!kb;
    }
    { // marqueurs +X/+X et −X/−X, et bonus continus (emblème, effets) : sur l'illustration de l'aperçu
      const c = V && V.cards && V.cards[card.dataset.id];
      const ct = (c && c.counters) || {};
      const pl = Number(ct['+1/+1'] || 0), mi = Number(ct['-1/-1'] || 0);
      let bp = 0, bt = 0;
      if (c && c.id) {
        // Seulement sur le champ de bataille : un emblème ne modifie pas les créatures en main
        const onBf = V.players && Object.keys(V.players).some((q) => ((V.players[q].zones || {}).battlefield || []).includes(c.id));
        if (onBf) {
          try { const fxr = R().fx(shim(), c); bp += Number(fxr.p) || 0; bt += Number(fxr.t) || 0; } catch (e) { /* pas de bonus lisible */ }
          for (const m of (c.mods || []).concat(c.lmods || [])) { bp += Number(m.p) || 0; bt += Number(m.t) || 0; }
          if (c.perpP || c.perpT) { bp += Number(c.perpP) || 0; bt += Number(c.perpT) || 0; }
        }
      }
      const sgn = (v) => (v >= 0 ? '+' + v : '−' + Math.abs(v));
      if (pl || mi || bp || bt) html += `<div class="zctr">${pl ? `<span class="ctr p" title="Marqueur +1/+1">+${pl}/+${pl}</span>` : ''}${mi ? `<span class="ctr m" title="Marqueur −1/−1">−${mi}/−${mi}</span>` : ''}${(bp || bt) ? `<span class="ctr ${bp + bt < 0 ? 'm' : 'p'}" title="Bonus continu (emblème, effet)">${sgn(bp)}/${sgn(bt)}</span>` : ''}</div>`;
    }
    const x = e.clientX, y = e.clientY;
    zoomT = setTimeout(() => {
      if (zoomFor !== card) return;
      zoomEl.classList.remove('wide', 'pinned', 'haskw');
      if (apercuLarge) zoomEl.classList.add('wide'); if (apercuHaskw) zoomEl.classList.add('haskw');
      zoomEl.innerHTML = html; applyZoomScale(); placeZoom(x, y); zoomEl.hidden = false; fitTouchZoom();
      zoomCopyEl.innerHTML = copyHtml; zoomCopyEl.hidden = !copyHtml; if (copyHtml) placeZoomCopy();
    }, 250);
  }
  // Une illustration partagée vient de changer pendant un survol : `render()` a remplacé la carte
  // sous le curseur, mais le nouveau nœud n'émet pas de `mouseover` tant que la souris ne bouge pas.
  // On retrouve la carte réellement sous le curseur et on reconstruit l'aperçu avec la nouvelle image.
  function refreshHoverPreview() {
    if (!zoomEl || zoomEl.hidden || !zoomFor) return;
    if (zoomEl.classList.contains('touch')) return; // au doigt, pas de nouvelle ouverture parasite
    const el = document.elementFromPoint(lastMouse.x, lastMouse.y);
    if (!el || zoomEl.contains(el)) return;
    const card = el.closest && el.closest('.card[data-id], .dgncard, .sitem[data-key], .cref[data-key], #deckList .dcmd[data-deck], [data-pdeck], [data-zimg], [data-emb]');
    if (!card) return;
    if (card.dataset.deck || card.dataset.pdeck || card.dataset.emb || card.dataset.dgnPid) { zoomFor = card; return; }
    // Comparer l'image de l'aperçu à celle de la carte re-rendue : si seul le plateau a été
    // redessiné (tour, choix…), l'aperçu reste affiché tel quel et suit simplement le nouveau nœud.
    // Si l'illustration a changé, on rouvre l'aperçu pour afficher la nouvelle.
    const zIm = zoomEl.querySelector('.zcard img, img');
    const cIm = card.dataset.zimg ? null : card.querySelector('img');
    // Les lignes de la liste mon deck (.cref) n'ont pas de vignette : leur image est calculée comme
    // dans ouvrirApercu, sinon refreshHoverPreview rouvrait l'aperçu (et le remettait à l'original)
    // à chaque rendu pendant un survol — notamment juste après un changement d'illustration.
    const imgCref = card.classList.contains('cref') ? (((artEffectif(contexteDeckArt(), card.dataset.key, LS.get('mt.arts', {})) || {}).img) || (DB[card.dataset.key] || {}).img || '') : '';
    const attendu = card.dataset.zimg || (cIm && cIm.getAttribute('src')) || imgCref || '';
    if (attendu && zIm && zIm.getAttribute('src') === attendu) { zoomFor = card; return; }
    zoomFor = null; clearTimeout(zoomT);
    ouvrirApercu(card, lastMouse.x, lastMouse.y);
  }
  // Instant de la dernière touche : iOS simule un survol après chaque tap, qui rouvrait l'aperçu
  // juste après sa fermeture (il fallait donc taper deux fois pour s'en débarrasser).
  let dernierToucher = 0;
  // Instant du dernier déplacement réel de souris (les `mouseover` de synthèse après un tap n'en ont pas).
  let sourisBouge = 0;
  document.addEventListener('mousemove', (e) => { if (e.movementX || e.movementY) sourisBouge = Date.now(); }, { passive: true });
  document.addEventListener('mouseover', (e) => {
    // Vignette ouverte au doigt : elle reste jusqu'au toucher suivant (le survol simulé par le
    // navigateur après un appui long ne doit pas la refermer).
    if (zoomEl.classList.contains('touch') && e.target !== zoomAsk) return;
    // Après un tap qui joue la carte, iOS/Android émettent un `mouseover` de synthèse (l'élément sous
    // le doigt a changé) : la carte s'affichait en grand comme après un appui long. On n'ouvre donc
    // l'aperçu que si une vraie souris a bougé juste avant — jamais à la suite d'une touche (et sans
    // pénaliser un PC tactile, où la souris continue de fonctionner).
    if (Date.now() - sourisBouge > 400) return;
    if (Date.now() - dernierToucher < 800) return;
    if (e.clientX || e.clientY) lastMouse = { x: e.clientX, y: e.clientY };
    ouvrirApercu(e.target, e.clientX, e.clientY);
  });
  // iOS émet un `mousedown` de synthèse en relâchant un appui long : il refermait l'aperçu tout en
  // laissant le fond assombri (écran grisé, plus rien dessus). Au doigt, seule une nouvelle touche
  // referme — comme sur le fond `zoomBg`.
  document.addEventListener('mousedown', () => {
    if (zoomEl.classList.contains('touch')) return;
    annulerFermetureApercu(); clearTimeout(zoomT); zoomEl.hidden = true; zoomCopyEl.hidden = true;
  });
  // Pastille de l'Anneau : l'emblème en grand, au centre (se referme au clic suivant ou après 5 s)
  document.addEventListener('click', (e) => {
    const rc = e.target.closest('[data-ring]'); if (!rc || !V) return;
    const pid = rc.dataset.ring; const lv = Math.max(1, Math.min(4, ((V.players[pid] || {}).ring) || 1));
    const nm = (V.players[pid] || {}).name || '';
    zoomCopyEl.innerHTML = `<div class="muted">💍 L’Anneau — niveau ${lv}/4</div><img src="${RING_IMG}" alt=""><div class="pname">${esc(nm)}</div>`;
    zoomCopyEl.style.width = '300px';
    zoomCopyEl.querySelectorAll('img').forEach((x) => { x.style.width = '300px'; x.style.height = 'auto'; });
    zoomCopyEl.hidden = false;
    zoomCopyEl.style.left = Math.max(8, Math.round((innerWidth - 300) / 2)) + 'px';
    zoomCopyEl.style.top = Math.max(8, Math.round((innerHeight - 430) / 2)) + 'px';
    clearTimeout(zoomCopyEl._ringT);
    zoomCopyEl._ringT = setTimeout(() => { zoomCopyEl.hidden = true; }, 5000);
  });
  // Écran tactile (pas de survol) : toucher une carte en jeu ou en main = la carte en grand, avec « Utiliser » / « Plus… » ;
  // pincer l'agrandit ; toucher ailleurs ferme. Pour jouer ou déplacer : glisser la carte. Ailleurs (salon, historique) : appui long.
  const zoomBg = document.createElement('div'); zoomBg.id = 'zoomBg'; zoomBg.hidden = true; document.body.appendChild(zoomBg);
  const zoomBar = document.createElement('div'); zoomBar.id = 'zoomBar'; zoomBar.hidden = true;
  // Bouton « Correction manuel » sous la carte agrandie : c'est le seul accès au menu de la carte au doigt
  // (l'appui long ouvre l'agrandissement, il n'ouvre pas le menu).
  zoomBar.innerHTML = '<button class="small primary" data-zm="1">✋ Correction manuel</button>';
  document.body.appendChild(zoomBar);
  let zoomAsk = null; // élément dont l'appui long demande la vignette (mode tactile)
  let cmdT = null; // attente d'un éventuel double clic avant d'ouvrir la zone de commandement
  let lpT = null, lpAt = 0, lpOpenAt = 0, lpCard = null, lpX = 0, lpY = 0, pinch = null, zoomPinch = 1, zoomFit = 1, zoomWH = null;
  // Centrée dans la partie visible de l'écran (visualViewport : la page peut être zoomée aux doigts) et réduite pour y tenir.
  function placeTouchZoom(w, h) {
    // Les illustrations de l'aperçu ne doivent jamais partir en glisser natif iOS (vignette flottante)
    zoomEl.querySelectorAll('img').forEach((i) => { i.draggable = false; });
    const vv0 = window.visualViewport;
    // Pendant une transition iPhone (plein écran, barres Safari), visualViewport rapporte parfois 0
    // ou une hauteur aberrante : l'aperçu partait alors tout en haut (carte coupée) et le bouton
    // sous l'écran. On retombe sur innerWidth/innerHeight dans ce cas.
    let vw = vv0 && isFinite(vv0.width) ? vv0.width : innerWidth;
    let vh = vv0 && isFinite(vv0.height) ? vv0.height : innerHeight;
    if (!(vw > 0)) vw = innerWidth;
    if (!(vh > 0) || (innerHeight > 0 && vh < innerHeight * 0.4)) vh = innerHeight;
    const vx = vv0 && isFinite(vv0.offsetLeft) ? vv0.offsetLeft : 0;
    const vy = vv0 && isFinite(vv0.offsetTop) ? vv0.offsetTop : 0;
    const s = Math.max(0.1, Math.min(2, vw / Math.max(1, innerWidth))); // part de la page visible (< 1 quand on a zoomé aux doigts)
    // Boutons : centrés en bas de la partie visible, à 30 px du bord, même taille à l'écran que sans zoom
    zoomBar.style.left = vx + vw / 2 + 'px'; zoomBar.style.top = vy + vh - 30 * s + 'px'; zoomBar.style.bottom = 'auto';
    zoomBar.style.transform = `translate(-50%, -100%) scale(${s})`; zoomBar.style.transformOrigin = '50% 100%';
    if (w) zoomWH = [w, h]; if (!zoomWH) return; [w, h] = zoomWH;
    const barH = zoomBar.hidden ? 0 : 70 * s;
    zoomFit = Math.min(1, (vw - 16 * s) / Math.max(1, Math.min(w, 1400)), (vh - barH - 16 * s) / Math.max(1, Math.min(h, 2400)));
    // Une vignette au doigt ne descend jamais sous un demi-écran de carte : une mesure aberrante
    // (contenu très haut la première fois) la réduisait sinon à quelques dizaines de pixels.
    zoomFit = Math.max(0.5, zoomFit);
    zoomEl.style.left = vx + (vw - w) / 2 + 'px';
    zoomEl.style.top = vy + (vh - barH - h) / 2 + 'px';
    zoomEl.style.scale = zoomFit * zoomPinch;
  }
  // Un rendu du plateau peut remplacer la carte sous le doigt pendant les 450 ms de l'appui long
  // (plein écran, rotation, état reçu) : on retrouve la carte actuelle par son id au lieu de laisser
  // l'aperçu échouer sur l'ancien élément détaché.
  function cardUnderLongPress(card, x, y) {
    if (card && card.isConnected) return card;
    const id = card && card.dataset && card.dataset.id;
    if (!id) return card && card.isConnected ? card : null;
    const all = [...document.querySelectorAll(`.card[data-id="${CSS.escape(id)}"]`)];
    return all.find((c) => { const r = c.getBoundingClientRect(); return r.width && r.height && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; })
      || all.find((c) => !c.closest('#zoom')) || null;
  }
  // Au doigt, l'aperçu est toujours ajusté à l'écran d'après son contenu du moment. Sans ce
  // recalcul, une échelle laissée par un aperçu précédent (pincement, deux faces) restait
  // appliquée : la carte s'ouvrait minuscule et collée au bord de l'écran.
  const fitTouchZoom = () => {
    if (!zoomEl.classList.contains('touch')) return;
    // Les images (verso d'une carte à deux faces, second commandant) arrivent après la pose : sans
    // recalcul, la vignette restait centrée sur la seule hauteur du recto et le verso sortait de l'écran.
    zoomEl.querySelectorAll('img').forEach((im) => {
      if (im.complete || im.dataset.ztl) return;
      im.dataset.ztl = '1';
      im.addEventListener('load', () => { delete im.dataset.ztl; if (zoomEl.classList.contains('touch') && !zoomEl.hidden) placeTouchZoom(zoomEl.offsetWidth, zoomEl.offsetHeight); }, { once: true });
    });
    placeTouchZoom(zoomEl.offsetWidth, zoomEl.offsetHeight);
  };
  if (window.visualViewport) for (const t of ['resize', 'scroll']) visualViewport.addEventListener(t, () => { if (zoomEl.classList.contains('touch') && !zoomEl.hidden) placeTouchZoom(); });
  // Le doigt qui a ouvert l'agrandissement ne doit pas le refermer : seule une NOUVELLE touche le ferme.
  let zoomArmed = false;
  let swipe0 = null; // départ d'un glissement horizontal sur la carte agrandie (changement d'illustration)
  const closeTouchZoom = () => { clearTimeout(zoomT); zoomEl.hidden = true; zoomCopyEl.hidden = true; zoomEl.classList.remove('touch'); zoomEl.style.scale = ''; zoomBg.hidden = true; zoomBar.hidden = true; zoomFor = null; zoomArmed = false; };
  function openTouchZoom(card, x, y, bar) {
    // La carte touchée a été retirée de la page entre-temps (pioche, re-rendu du plateau) : pas d'aperçu.
    if (!card || !card.isConnected) return;
    // Les deux minuteries (pointerdown et touchstart) déclenchent le même appui long à 2 ms d'écart :
    // ne pas reconstruire l'aperçu une deuxième fois.
    if (lpCard === card && Date.now() - lpOpenAt < 300) return;
    // Un lancer au doigt vient d'avoir lieu (iOS simule alors un appui long juste après) : on n'assombrit
    // même pas l'écran, sinon on voyait un voile noir d'une seconde pour rien.
    if (Date.now() - dernierActeTactile < 900) return;
    lpAt = Date.now(); lpOpenAt = lpAt; lpCard = card; lpX = x; lpY = y; zoomFor = null; zoomPinch = 1; zoomWH = null;
    zoomArmed = false; // désarmé : le relâchement du doigt qui ouvre ne referme pas
    // Le bouton « Correction manuel » s'affiche pour toute carte de la partie : c'est le seul accès au
    // menu de la carte au doigt (l'appui long ouvre l'agrandissement, il n'ouvre pas le menu).
    const zc = card.closest && card.closest('[data-zone]');
    const inGame = !!(zc && ['battlefield', 'hand', 'graveyard', 'exile', 'command', 'library'].includes(zc.dataset.zone));
    zoomEl.classList.add('touch'); zoomBg.hidden = false; zoomBar.hidden = !(bar || inGame) || card.classList.contains('dgncard');
    zoomEl.style.scale = ''; // aucune échelle héritée de l'aperçu précédent
    placeTouchZoom();
    ouvrirApercu(card, x, y); // construction directe : aucun survol simulé n'est nécessaire
    // Rien n'a pu être construit (pastille sans illustration) : on ne laisse pas l'écran assombri
    setTimeout(() => { if (zoomEl.hidden && zoomEl.classList.contains('touch')) closeTouchZoom(); }, 800);
  }
  function openDgnPickZoom() {
    const pk = dgnRoomPick(); if (!pk) return false;
    if (dgnPickSel && dgnPickSel.cid !== pk.ch.cid) dgnPickSel = null;
    clearTimeout(zoomT); annulerFermetureApercu(); zoomFor = null;
    zoomCopyEl.hidden = true;
    zoomEl.classList.remove('wide', 'pinned', 'haskw');
    zoomEl.classList.add('touch');
    zoomEl.style.scale = '';
    zoomPinch = 1;
    zoomEl.innerHTML = dgnZoomHTML(PID);
    zoomBg.hidden = false; zoomBar.hidden = true;
    zoomEl.hidden = false;
    fitTouchZoom();
    zoomArmed = false; lpCard = null;
    return true;
  }
  // Ouvre l'agrandissement interactif dès qu'un choix de salle de donjon attend le joueur.
  function syncDgnPickZoom() {
    const pk = dgnRoomPick();
    if (!pk) {
      dgnPickAutoCid = ''; dgnPickSel = null;
      if (!zoomEl.hidden && zoomEl.classList.contains('touch') && zoomEl.querySelector('.zdgn.picking')) closeTouchZoom();
      return;
    }
    if (dgnPickAutoCid === pk.ch.cid) return;
    dgnPickAutoCid = pk.ch.cid; dgnPickSel = null;
    openDgnPickZoom();
  }
  // Toucher sans glisser une carte en jeu : aperçu, sauf pendant un choix (cible, attaque, blocage, défausse…) où le toucher agit.
  const touchActs = () => targeting || myChoice() || bottomLeft || attackMode() || blockMode() || selAtk;
  function touchTap(d, e) {
    const zone = d.from && d.from.dataset.zone;
    if (touchActs() || !['hand', 'battlefield', 'altplay', 'command'].includes(zone)) return false;
    // Toucher = ce que fait le clic gauche sur ordinateur ; l'agrandissement de la carte reste à l'appui long.
    const id = d.id, from = d.from;
    if (zone === 'hand') tryCast(id);
    else if (zone === 'altplay') playAlt(id);
    else if (zone === 'command') {
      // Mon commandant : au doigt, un simple toucher le lance (l'ordinateur, lui, demande un double clic).
      // Deux commandants (partenaires) : on demande lequel jouer, avec l'image de chaque carte.
      // Le commandant adverse ouvre la fenêtre de la zone comme avant.
      const c = V && V.cards[id];
      if (!c || c.owner !== PID) clickCard(id, from, { clientX: e.clientX, clientY: e.clientY });
      else {
        const cmds = ((V.players[PID] || {}).zones || {}).command || [];
        if (cmds.length > 1) openModal({ type: 'cmdPlay', ids: cmds.slice(), pick: id });
        else { clearTimeout(cmdT); cmdT = null; tryCast(id); }
      }
    }
    else clickCard(id, from, { clientX: e.clientX, clientY: e.clientY });
    dernierActeTactile = Date.now();
    return true;
  }
  zoomBar.addEventListener('click', (e) => {
    const b = e.target.closest('button'); const c0 = lpCard; if (!b || !c0) return;
    closeTouchZoom(); const c = cardUnderLongPress(c0, lpX, lpY); if (!c || !c.isConnected || !V || V.phase !== 'game') return;
    if (b.dataset.zm != null) { window.__corrDirect = true; c.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: lpX, clientY: lpY })); window.__corrDirect = false; return; }
    const id = c.dataset.id, from = c.closest('[data-zone]'), zone = from && from.dataset.zone;
    if (zone === 'hand') tryCast(id); else if (zone === 'altplay') playAlt(id);
    else if (zone === 'command' && V.cards[id] && V.cards[id].owner === PID) { clearTimeout(cmdT); cmdT = null; tryCast(id); }
    else clickCard(id, from, { clientX: lpX, clientY: lpY });
  });
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    // Le point de départ de l'appui long vaut pour TOUTES les branches (annuler, plateau vide,
    // pastille de bibliothèque…) : sans ça, lpX/lpY gardaient (0,0) et le moindre pointermove du
    // doigt (même 1 px) annulait le minuteur — l'appui long sur « ↶ Annuler » ne faisait rien au téléphone.
    lpX = e.clientX; lpY = e.clientY;
    // Appui long sur « ↶ Annuler » : le menu (dernière action / rejouer le tour depuis le début)
    const undoT = e.target.closest('[data-top="undo"]');
    if (undoT) {
      clearTimeout(lpT); undoLpAt = 0;
      const ex = e.clientX, ey = e.clientY, el = undoT;
      lpT = setTimeout(() => { lpT = null; undoLpAt = 1; if (el.isConnected) el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: ex, clientY: ey })); }, 450);
      return;
    }
    // Appui long sur une zone vide du plateau : le menu du clic droit (créer un jeton, correction manuelle…)
    const empty = !e.target.closest('.card[data-id], .dgncard') && e.target.closest('[data-zone], .board, #myBoard, #opponents, #table');
    if (empty) {
      clearTimeout(lpT);
      const ex = e.clientX, ey = e.clientY, el = e.target;
      lpT = setTimeout(() => {
        lpT = null;
        if (drag && drag.moved) return;
        if (el.isConnected) el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: ex, clientY: ey }));
      }, 450);
      return;
    }
    // Appui long sur la pastille « 📚 n » (téléphone, où la pile n'est pas toujours visible) : ma liste de deck
    const libChip = e.target.closest('[data-libn]');
    if (libChip) {
      clearTimeout(lpT);
      const pidL = libChip.dataset.libn;
      lpT = setTimeout(() => { lpT = null; if (drag && drag.moved) return; if (pidL === PID) openModal({ type: 'myDeck', static: true }); }, 450);
      return;
    }
    // Appui long sur ma bibliothèque : la liste de mon deck et des cartes restantes (le clic droit sur ordinateur)
    const libPile = e.target.closest('.pile[data-zone="library"]');
    if (libPile && libPile.dataset.pid === PID) {
      // Appui long = le menu du clic droit (corrections directes ; « Voir la liste de mon deck » est dedans).
      // Avant, la liste s'ouvrait d'elle-même et iOS agrandissait l'écran au passage.
      clearTimeout(lpT);
      const ex = e.clientX, ey = e.clientY, el = libPile;
      lpT = setTimeout(() => {
        lpT = null; if (drag && drag.moved) return; drag = null;
        if (el.isConnected) el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: ex, clientY: ey }));
      }, 450);
      return;
    }
    if (!LS.get('mt.zoom', true)) return;
    const card = e.target.closest('.card[data-id], .dgncard, .sitem[data-key], .cref[data-key], #deckList .dcmd[data-deck], [data-pdeck], [data-zimg]');
    if (!card || card.closest('#zoom')) return;
    const x = e.clientX, y = e.clientY; lpX = x; lpY = y; clearTimeout(lpT);
    lpT = setTimeout(() => {
      lpT = null; if (drag && drag.moved) return;
      const inPlay = drag && drag.el === card; drag = null; // le relâchement ne compte pas comme un clic
      const el2 = cardUnderLongPress(card, x, y); if (!el2) return;
      lpAt = Date.now();                                 // le relâchement ne doit plus jouer la carte
      openTouchZoom(el2, x, y, inPlay);
    }, 450);
  });
  // iOS : l'appui long sur une illustration perd parfois le PointerEvent (le navigateur ouvre son
  // propre menu d'image) et l'aperçu ne s'ouvre pas, ou s'ouvre à la taille du curseur. Une touche
  // maintenue ouvre donc aussi l'aperçu, indépendamment du pointeur. Rien pour la souris.
  let lpTouchT = null, lpTouchXY = null;
  document.addEventListener('touchstart', (e) => {
    if (!document.documentElement.classList.contains('touch')) return;
    dernierToucher = Date.now();
    if (!e.touches || e.touches.length !== 1) { clearTimeout(lpTouchT); lpTouchT = null; return; }
    if (!LS.get('mt.zoom', true)) return;
    const card = e.target.closest('.card[data-id], .dgncard, .sitem[data-key], .cref[data-key], #deckList .dcmd[data-deck], [data-pdeck], [data-zimg]');
    if (!card || card.closest('#zoom')) return;
    const x = e.touches[0].clientX, y = e.touches[0].clientY; lpTouchXY = { x, y };
    clearTimeout(lpTouchT);
    lpTouchT = setTimeout(() => {
      lpTouchT = null; if (drag && drag.moved) return;
      const inPlay = drag && drag.el === card; drag = null;
      const el2 = cardUnderLongPress(card, x, y); if (!el2) return;
      lpAt = Date.now();                                 // idem : c'est un appui long, pas un toucher
      openTouchZoom(el2, x, y, inPlay);
    }, 450);
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!lpTouchT || !e.touches || !e.touches[0]) return;
    if (Math.hypot(e.touches[0].clientX - lpTouchXY.x, e.touches[0].clientY - lpTouchXY.y) > 12) { clearTimeout(lpTouchT); lpTouchT = null; }
  }, { passive: true });
  for (const t of ['touchend', 'touchcancel']) document.addEventListener(t, () => { clearTimeout(lpTouchT); lpTouchT = null; }, { passive: true });
  document.addEventListener('pointermove', (e) => { if (lpT && Math.hypot(e.clientX - lpX, e.clientY - lpY) > 12) { clearTimeout(lpT); lpT = null; } });
  for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => { clearTimeout(lpT); lpT = null; });
  // Le menu natif de l'appui long (Android) est remplacé par le zoom
  document.addEventListener('contextmenu', (e) => { if (e.isTrusted && Date.now() - lpAt < 1500) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  // iPhone : au doigt, un bouton ne réagit parfois qu'à la 2e ou 3e tentative — le clic natif est perdu
  // dès que le doigt glisse de deux ou trois pixels (Safari croit à un défilement). On retient donc le
  // bouton touché au posé, et si aucun clic n'arrive au relâchement, on le déclenche nous-mêmes.
  let tapBtn = null, tapClicVu = 0;
  document.addEventListener('click', () => { tapClicVu = Date.now(); }, true);
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') { tapBtn = null; return; }
    const b = e.target.closest('button, [data-top], [data-close], [data-cmdcast]');
    tapBtn = b ? { el: b, x: e.clientX, y: e.clientY, t: Date.now() } : null;
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (tapBtn && (Math.abs(e.clientX - tapBtn.x) > 14 || Math.abs(e.clientY - tapBtn.y) > 14)) tapBtn = null;
  }, true);
  document.addEventListener('pointercancel', () => { tapBtn = null; }, true);
  document.addEventListener('pointerup', (e) => {
    const t = tapBtn; tapBtn = null;
    if (!t || e.pointerType !== 'touch' || Date.now() - t.t > 1200) return;
    if (Math.abs(e.clientX - t.x) > 14 || Math.abs(e.clientY - t.y) > 14) return;
    const vu = tapClicVu;
    setTimeout(() => {
      if (tapClicVu !== vu) return;              // le clic natif est bien arrivé
      if (!t.el.isConnected || t.el.disabled) return;
      t.el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    }, 340);
  }, true);
  // Sur la carte agrandie ou le fond : pincer = agrandir / réduire la carte ; un simple toucher = fermer.
  // touchend annulé : pas de clic fantôme sur ce qui se trouve sous le doigt.
  for (const el of [zoomBg, zoomEl]) {
    el.addEventListener('touchstart', (e) => {
      zoomArmed = true; // nouvelle touche : celle-ci peut fermer l'agrandissement
      if (e.touches.length === 2) { const [a, b] = e.touches; pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), s: zoomPinch }; }
      else if (e.touches.length === 1) { pinch = null; if (el === zoomEl) swipe0 = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }
    }, { passive: true });
    el.addEventListener('touchmove', (e) => {
      if (!pinch || e.touches.length !== 2) return; e.preventDefault();
      const [a, b] = e.touches; zoomPinch = Math.max(0.6, Math.min(3, pinch.s * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / pinch.d));
      pinch.used = true; zoomEl.style.scale = zoomFit * zoomPinch;
    }, { passive: false });
    el.addEventListener('touchend', (e) => {
      if (!zoomEl.classList.contains('touch') && el === zoomEl) return;
      // Salle de donjon / bouton Valider dans l'agrandissement : on laisse le clic natif faire son travail.
      if (el === zoomEl && e.target && e.target.closest && e.target.closest('.dgn-pick, [data-dgn-ok], .zdgn-foot')) { swipe0 = null; return; }
      e.preventDefault();
      // Glisser horizontalement sur la carte : illustration précédente / suivante (il n'y a pas de
      // flèches au doigt). Un glissement ne referme donc pas l'agrandissement.
      if (el === zoomEl && swipe0 && e.changedTouches && e.changedTouches[0] && !e.touches.length) {
        const dx = e.changedTouches[0].clientX - swipe0.x, dy = e.changedTouches[0].clientY - swipe0.y;
        swipe0 = null;
        if (Math.abs(dx) > 45 && Math.abs(dy) < 60) { cycleArt(dx < 0 ? 1 : -1); return; }
      }
      // Le doigt qui vient d'ouvrir l'agrandissement (appui long) le refermait aussitôt — même après une
      // longue hésitation : on ignore sa fin d'appui, seule une nouvelle touche ferme.
      // Une nouvelle touche sur le fond referme immédiatement : le délai de 800 ms obligeait à
      // taper plusieurs fois pour fermer un aperçu qu'on venait d'ouvrir.
      if (!zoomArmed) return;
      if (pinch && pinch.used) { if (!e.touches.length) pinch = null; return; }
      if (!e.touches.length) closeTouchZoom();
    }, { passive: false });
  }
  // ← → pendant le zoom d'une carte : illustration précédente / suivante (gardée comme pour « 🎨 Changer l'illustration »)
  const printsCache = new Map(), defImg = {};
  async function cycleArt(dir) { // +1 : illustration suivante, -1 : précédente
    if (zoomEl.hidden || !zoomFor) return;
    if (zoomFor.dataset.art != null) return; // fenêtre de choix des illustrations : rien à faire
    const c = V && V.cards && zoomFor.dataset.id ? V.cards[zoomFor.dataset.id] : null;
    const deckZoom = !!(zoomFor.dataset.deck || zoomFor.dataset.pdeck); // deck survolé au salon : son (1er) commandant
    let key = deckZoom ? ((zoomEl.dataset.keys || '').split(',').filter(Boolean)[0] || zoomFor.dataset.cmdkey || '') : zoomFor.dataset.key || zoomFor.dataset.pk || (c && c.key);
    if (!key) { // pastille ronde du commandant : sa clé se lit dans la ligne de deck qui la porte
      const row = zoomFor.closest && zoomFor.closest('[data-deck], [data-pdeck]');
      const dk = row && row.dataset.deck ? MT.Lib.get(row.dataset.deck) : null;
      const cmd0 = dk && Array.isArray(dk.cards) ? dk.cards.find((x) => x.cmd) : null;
      key = (cmd0 && cmd0.key) || '';
    }
    if (!key) return;
    if (c && (c.hidden || c.owner !== PID)) { toast('Tu ne peux changer l’illustration que de tes propres cartes.'); return; }
    let deckId = '';
    if (zoomFor.dataset.deck) deckId = zoomFor.dataset.deck;
    else if (zoomFor.dataset.pdeck) { const pp = V && V.players[zoomFor.dataset.pdeck]; deckId = (pp && pp.deck && pp.deck.id) || ''; }
    else {
      const row = zoomFor.closest && zoomFor.closest('[data-deck]');
      deckId = (row && row.dataset.deck) || contexteDeckArt();
    }
    const imgEl = zoomEl.querySelector('img'); const arts = LS.get('mt.arts', {});
    if (deckZoom && !defImg[key]) defImg[key] = (zoomEl.dataset.defs || '').split('|')[0] || null;
    // « Illustration d'origine » = celle de la carte dans sa bibliothèque, pas celle qui se trouve à
    // l'écran : sinon la flèche « défaut » effaçait le choix du site pour tout le monde.
    if (!defImg[key]) defImg[key] = zoomFor.dataset.defimg || (DB[key] || {}).img || baseDeckArt(key) || (!arts[key] && imgEl ? imgEl.src : null);
    // Jeton : on ne propose que les impressions du MÊME jeton (les flèches montraient des jetons « Giant », « Elf »…)
    const isTok = !!(c && (c.token || c.isToken)) || /^tok:/.test(key);
    let list = isTok ? await MT.Deck.tokenPrints(DB[key] || {}) : printsCache.get(key);
    if (!isTok && !list) { try { list = await MT.Deck.prints(key); } catch (err) { toast('Impossible de charger les illustrations (connexion à Scryfall ?).'); return; } printsCache.set(key, list); }
    // On ne garde que les entrées qui ont une illustration : une entrée vide (carte absente de la
    // bibliothèque locale) faisait « sauter » un appui de flèche sans rien changer à l'écran.
    const all = (isTok
      ? ((DB[key] || {}).img ? [{ img: DB[key].img, def: true }] : []).concat(list.filter((p) => p.img && p.img !== (DB[key] || {}).img))
      : [{ img: defImg[key], def: true }].concat(list.filter((p) => p.img && p.img !== defImg[key])))
      .filter((p) => p && p.img);
    if (all.length < 2) { toast('Pas d’autre illustration pour cette carte.'); return; }
    // Illustration affichée à l'écran : le choix local, sinon celui retenu pour tout le site
    // (le nuage des illustrations), sinon l'originale. Prendre le seul choix local faisait
    // « tourner » les flèches sur place : on retombait sur l'illustration déjà affichée.
    const ovCur = artOverrideDeck(deckId, key);
    const cur = (ovCur ? ovCur.img : (ovCur === null ? '' : ((arts[key] && arts[key].img) || (artCloud(key) || {}).img))) || defImg[key];
    let i = all.findIndex((p) => p.img === cur); if (i < 0) i = 0;
    i = (i + (dir || 1) + all.length) % all.length;
    const p = all[i];
    if (p.def) delete arts[key]; else arts[key] = { img: p.img, imgBack: p.imgBack };
    LS.set('mt.arts', arts);
    // L'aperçu suit tout de suite : si le rendu déclenché par act/setArt passe avant ce changement,
    // refreshHoverPreview relisait l'ancienne illustration et l'ancienne image restait affichée.
    // Met à jour sur place tous les endroits qui montrent cette carte : le plateau et la main
    // (.card[data-id]), les cimetières/exils (.sitem), les listes et vignettes (.dv-card, .dv-th-item,
    // .gc-art, .gap-art, .cmdart…) et les attributs data-zimg/data-img relus par l'aperçu.
    function majArtPartout(cle, p, source, owner) {
      if (!cle || !p || !p.img) return;
      const oldImgs = new Set();
      if (source) {
        if (source.dataset && source.dataset.zimg) oldImgs.add(source.dataset.zimg);
        const im0 = source.querySelector && source.querySelector('img');
        if (im0) oldImgs.add(im0.getAttribute('src') || '');
      }
      const d = DB[cle] || {};
      const monElement = (el) => {
        if (!el.classList || !el.classList.contains('card')) return true;
        const cc = V && V.cards && V.cards[el.dataset.id];
        if (!cc) return true;
        if (owner != null && cc.owner !== owner) return false;
        return true;
      };
      // 1) Cartes en jeu / main / pile : image directe (et verso s'il est affiché)
      document.querySelectorAll('.card[data-id]').forEach((el) => {
        const cc = V && V.cards && V.cards[el.dataset.id];
        if (!cc || cc.key !== cle || !monElement(el)) return;
        const im = el.querySelector('img'); if (!im) return;
        const showBack = !!(cc.back || cc.mdfcB);
        im.src = showBack ? (backOf(d, { img: p.img, imgBack: p.imgBack || '' }) || p.img) : p.img;
      });
      // 2) Miniatures, listes, cartes de règles, lignes de deck
      document.querySelectorAll('[data-zimg], [data-img], .sitem[data-key], .dv-th-item[data-key], .dv-card[data-key], .dv-r[data-key], .cref[data-key], .cmdart[data-key], .gc-art[data-key], .gap-art[data-key]').forEach((el) => {
        if (el.classList && el.classList.contains('card')) return; // déjà traité au 1)
        if (!monElement(el)) return;
        const kEl = el.dataset.key || el.dataset.cmdkey || '';
        const z = el.dataset.zimg || '';
        const memeCle = kEl === cle || el.dataset.cmdkey === cle;
        const memeImage = !kEl && z && oldImgs.has(z);
        if (!memeCle && !memeImage) return;
        if (el.dataset.zimg != null) el.dataset.zimg = p.img;
        if (el.dataset.img != null) el.dataset.img = p.img;
        const im = el.querySelector('img');
        if (im) {
          let src = p.img;
          // Garder la miniature légère des listes de règles (URL /small/)
          if (el.closest && el.closest('#gcBanList') && /\/normal\//.test(src) && /\/small\//.test(im.getAttribute('src') || '')) src = src.replace('/normal/', '/small/');
          im.src = src;
        }
        if (el.dataset.back != null) el.dataset.back = p.imgBack || (backOf(d, { img: p.img, imgBack: p.imgBack || '' }) || '');
      });
    }
    majArtPartout(key, p, zoomFor, c ? c.owner : PID);
    if (imgEl && p.img) imgEl.src = p.img;
    if (zoomFor.dataset.zimg != null && p.img) zoomFor.dataset.zimg = p.img;
    if (zoomFor.dataset.back != null && p.img) {
      const bImg = p.imgBack || (backOf(DB[key] || {}, { img: p.img, imgBack: p.imgBack || '' }) || (/\/front\//i.test(p.img) ? p.img.replace('/front/', '/back/') : ''));
      zoomFor.dataset.back = bImg;
      const bEl = zoomEl.querySelector('img.zback'); if (bEl && bImg) bEl.src = bImg; else if (bEl) bEl.remove();
    }
    if (zoomFor.dataset.img != null && p.img) zoomFor.dataset.img = p.img;
    pushArt(key, p.def ? '' : p.img, p.def ? '' : p.imgBack, deckId); // référence + choix propre à ce deck
    if (net) act({ type: 'setArt', key, img: p.def ? null : p.img, imgBack: p.def ? null : p.imgBack });
    toast(`Illustration ${i + 1} / ${all.length}${p.set ? ' · ' + p.set + ' ' + (p.year || '') : ''}`, true);
  }
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (!LS.get('mt.artArrows', true)) return;
    if (zoomEl.hidden || !zoomFor) return;
    const champ = e.target.closest && e.target.closest('input, textarea, select');
    // Un champ de saisie garde ses flèches… sauf s'il est resté le focus derrière la fenêtre
    // « liste des cartes » ouverte depuis la Bibliothèque : les flèches doivent alors changer
    // l'illustration de la carte survolée (et pas le curseur d'un champ caché).
    const champDerriere = !!((modal && (modal.type === 'deckView' || modal.type === 'myDeck')) && champ && !champ.closest('#modal'));
    // Dans la liste des cartes (deck en partie ou Bibliothèque), le champ de recherche prend le
    // focus à l'ouverture : quand une carte est survolée, ← → doivent changer SON illustration.
    const champListe = !!((modal && (modal.type === 'deckView' || modal.type === 'myDeck')) && champ && champ.closest('#modal') && zoomFor && zoomFor.closest && zoomFor.closest('#modal'));
    if (champ && !champDerriere && !champListe) return;
    if (zoomFor.dataset.art != null) return;
    // Rien tant qu'une fenêtre est ouverte (les flèches changeaient l'illustration du commandant
    // d'un AUTRE deck que celui qu'on venait d'ouvrir). Au salon, la pastille de deck survolée
    // garde ses flèches : la clé vient de l'aperçu courant, jamais du précédent.
    // Exception : la liste des cartes d'un deck ouverte depuis la Bibliothèque (deckView) — les
    // flèches ← → doivent changer l'illustration de la carte survolée dans cette fenêtre.
    if (modal) {
      // La carte survolée doit être DANS la fenêtre ouverte (liste de deck, regard, popup…) :
      // sinon une flèche changerait l'illustration de la carte restée derrière la fenêtre.
      const dansModal = zoomFor && zoomFor.closest && zoomFor.closest('#modal');
      if (!dansModal) return;
    }
    e.preventDefault(); e.stopPropagation();
    cycleArt(e.key === 'ArrowRight' ? 1 : -1);
  }, true);
  document.addEventListener('mouseover', (e) => {
    const card = e.target.closest('.card[data-id]');
    hoverId = card ? card.dataset.id : null;
  });

  // ---------- Glisser-déposer et clics ----------
  let drag = null;
  let pinching = false; // pincement à deux doigts en cours : le glisser-déposer est suspendu
  // Un rendu (synchro de l'état) reconstruit les cartes : garder la carte d'origine grisée sous le doigt
  // et continuer à nettoyer la BONNE carte au lâcher.
  reapplyDrag = () => {
    if (!drag) return;
    const els = Array.from(document.querySelectorAll('.card[data-id]'));
    const el2 = els.find((x) => x.dataset.id === drag.id && !x.classList.contains('ghost'));
    if (el2) { drag.el = el2; const z2 = el2.closest('[data-zone]'); if (z2) drag.from = z2; }
    if (!drag.moved) return;
    if (el2) el2.classList.add('dragging');
    if (drag.over && !drag.over.isConnected) drag.over = null;
    if (drag.cover && !drag.cover.isConnected) drag.cover = null;
    document.body.classList.add('dragging');
    document.body.classList.toggle('drag-spell', drag.from && ['hand', 'altplay'].includes(drag.from.dataset.zone || ''));
  };
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !V || V.phase !== 'game' || pinching) return;
    if (e.target.closest('.ctr')) return;
    const el = e.target.closest('.card[data-id]');
    if (!el || el.closest('#modal')) return;
    const c = V.cards[el.dataset.id];
    if (!c) return;
    drag = { id: c.id, el, sx: e.clientX, sy: e.clientY, moved: false, from: el.closest('[data-zone]') };
  });
  document.addEventListener('pointermove', (e) => {
    if (pinching) { cancelDrag(); return; }
    if (!drag) return;
    if (!drag.moved) {
      const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      if (Math.hypot(dx, dy) < 6) return;
      // Au doigt dans la main : un geste horizontal sert à FAIRE DÉFILER la main ; un geste vertical
      // (vers le haut, vers le plateau) soulève la carte pour la glisser-déposer et la jouer.
      if (e.pointerType === 'touch' && drag.from && drag.from.dataset.zone === 'hand' && Math.abs(dx) >= Math.abs(dy)) { drag = null; return; }
      const c = V.cards[drag.id];
      if (!(c.ctrl === PID || c.owner === PID) && !(drag.from && drag.from.dataset.zone === 'altplay')) { drag = null; return; }
      drag.moved = true;
      const r = drag.el.getBoundingClientRect();
      const g = drag.el.cloneNode(true);
      g.classList.add('ghost'); g.classList.remove('tapped');
      const w = drag.el.offsetWidth, h = drag.el.offsetHeight;
      g.style.width = w + 'px'; g.style.height = h + 'px';
      // On mémorise le coin haut-gauche RÉEL de la carte : le fantôme suivra ensuite le déplacement
      // du doigt (différence), sans recalcul d'accroche qui décalait la carte sous le doigt.
      drag.gx = r.left; drag.gy = r.top;
      drag.ox = drag.sx - drag.gx; drag.oy = drag.sy - drag.gy; // doigt dans la carte : sert au calcul du dépôt
      g.style.left = drag.gx + 'px'; g.style.top = drag.gy + 'px';
      document.body.appendChild(g); drag.ghost = g;
      drag.el.classList.add('dragging');
      document.body.classList.add('dragging');
      // L'indication « Pile vide · glisse un sort ici » ne sert que pour un sort venu de la main
      const fz = (drag.from && drag.from.dataset && drag.from.dataset.zone) || '';
      document.body.classList.toggle('drag-spell', fz === 'hand' || fz === 'altplay');
      hideMenu();
    }
    drag.ghost.style.left = (drag.gx + e.clientX - drag.sx) + 'px';
    drag.ghost.style.top = (drag.gy + e.clientY - drag.sy) + 'px';
    const t = dropTarget(e);
    if (t !== drag.over) { if (drag.over) drag.over.classList.remove('drop'); drag.over = t; if (t) t.classList.add('drop'); }
    // Survol d'une créature avec un équipement (plateau) ou une aura (main) : montrer la cible.
    const cv = dropCardAt(e, drag);
    if (cv !== drag.cover) { if (drag.cover) drag.cover.classList.remove('drop'); drag.cover = cv; if (cv) cv.classList.add('drop'); }
  });
  // Geste repris par le navigateur (pincement à deux doigts…) : on abandonne le glisser en cours
  function cancelDrag() {
    if (!drag) return; const d = drag; drag = null;
    document.body.classList.remove('drag-spell');
    if (d.over) d.over.classList.remove('drop');
    if (d.cover) d.cover.classList.remove('drop');
    if (d.ghost) { d.ghost.remove(); d.el.classList.remove('dragging'); document.body.classList.remove('dragging'); }
  }
  document.addEventListener('pointercancel', cancelDrag);
  function dropTarget(e) { const el = document.elementFromPoint(e.clientX, e.clientY); return el ? el.closest('[data-zone]') : null; }
  // Créature sous le pointeur (zone élargie autour de la carte) pour un équipement glissé du plateau
  // ou une aura glissée de la main : il n'est plus nécessaire d'être pile sur la créature.
  function dropCardAt(e, d) {
    if (!d || !V || !d.from) return null;
    const fz = d.from.dataset.zone, c = V.cards[d.id]; if (!c) return null;
    if (fz !== 'battlefield' && fz !== 'hand') return null;
    const ty = String((DB[c.key] || {}).type || (R().info(DB, c).type || ''));
    const eq = fz === 'battlefield' && c.ctrl === PID && /\bEquipment\b/i.test(ty);
    const aura = fz === 'hand' && /\bAura\b/i.test(ty);
    if (!eq && !aura) return null;
    const x = e.clientX, y = e.clientY;
    let best = null, bestD = Infinity;
    for (const ce of document.querySelectorAll('.card[data-id]')) {
      if (ce.dataset.id === d.id) continue;
      const z = ce.closest('[data-zone]'); if (!z || z.dataset.zone !== 'battlefield') continue;
      const tc = V.cards[ce.dataset.id]; if (!tc || !R().isCreature(DB, tc)) continue;
      if (eq && tc.ctrl !== PID) continue;
      const r = ce.getBoundingClientRect(); if (!(r.width > 0 && r.height > 0)) continue;
      const mx = Math.max(20, r.width * 0.38), my = Math.max(20, r.height * 0.32);
      if (x < r.left - mx || x > r.right + mx || y < r.top - my || y > r.bottom + my) continue;
      const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      const dist = Math.hypot(dx, dy) || 1e-4 * Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
      if (dist < bestD) { bestD = dist; best = ce; }
    }
    return best;
  }
  // Position du coin haut-gauche de la carte lâchée, en coordonnées du plateau (0..1).
  function dropPos(t, e, d) {
    const r = (t.querySelector('.bfin') || t).getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return null;
    let x = (e.clientX - d.ox - r.left) / r.width;
    let y = (e.clientY - d.oy - r.top) / r.height;
    if (t.dataset.pid !== PID) { const ch = (t.querySelector('.card') || {}).offsetHeight || 84; y = Math.max(0, 1 - y - ch / r.height); } // plateau adverse en miroir
    // La carte déposée doit tenir entièrement dans le plateau : sinon elle atterrissait à moitié hors du champ.
    const cwR = Math.min(0.6, (d.el.offsetWidth || 84) / r.width);
    const chR = Math.min(0.9, (d.el.offsetHeight || 117) / r.height);
    x = Math.max(0, Math.min(Math.max(0, 1 - cwR), x));
    y = Math.max(0, Math.min(Math.max(0, 1 - chR), y));
    return { x, y };
  }
  document.addEventListener('pointerup', (e) => {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.over) d.over.classList.remove('drop');
    if (!d.moved) {
      // Un appui long vient d'ouvrir l'aperçu (`lpAt`) : le relâchement ne joue pas la carte, sinon
      // elle partait ET s'affichait en grand, comme si on était resté appuyé.
      if (zoomEl && !zoomEl.hidden && Date.now() - lpAt < 600) return;
      if (e.pointerType === 'touch' && touchTap(d, e)) return; clickCard(d.id, d.from, e); return;
    }
    d.ghost.remove(); d.el.classList.remove('dragging'); document.body.classList.remove('dragging'); document.body.classList.remove('drag-spell');
    if (d.cover) d.cover.classList.remove('drop');
    const t = dropTarget(e);
    if (!t) return;
    const zone = t.dataset.zone, pid = t.dataset.pid;
    const fromZone = d.from && d.from.dataset.zone;
    const inGame = V.turn && V.turn.step !== 'mulligan';
    // Glisser un équipement du plateau ou une aura de la main sur une créature :
    // équiper (en payant le coût) ou lancer l'aura en ciblant cette créature.
    const cibleEl = dropCardAt(e, d);
    if (cibleEl && inGame) {
      const cibleId = cibleEl.dataset.id; const c = V.cards[d.id]; const ty = String((DB[c.key] || {}).type || (R().info(DB, c).type || ''));
      if (fromZone === 'battlefield' && /\bEquipment\b/i.test(ty)) {
        const idx = (R().info(DB, c).acts || []).findIndex((ab) => ab && ab.equip);
        if (idx >= 0) {
          const chk = R().activateCheck(shim(), PID, d.id, idx, {});
          if (!chk.ok) { toast(chk.why); return; }
          act({ type: 'activate', id: d.id, idx, autoTargetId: cibleId }); return;
        }
      }
      if (fromZone === 'hand' && /\bAura\b/i.test(ty)) { tryCast(d.id, { autoTargetId: cibleId }); return; }
    }
    // Trier sa main : glisser une carte à gauche / à droite dans la main
    if (fromZone === 'hand' && zone === 'hand' && e.pointerType === 'touch') return; // au doigt : on fait défiler, on ne réordonne pas
    if (fromZone === 'hand' && zone === 'hand') {
      const cards = [...document.querySelectorAll('#handCards .card[data-id]')].filter((el) => el.dataset.id !== d.id && !el.closest('.altplay, [data-zone="altplay"]'));
      let pos = cards.findIndex((el) => { const r = el.getBoundingClientRect(); return e.clientX < r.left + r.width / 2; });
      if (pos < 0) pos = cards.length;
      act({ type: 'handOrder', id: d.id, pos });
      return;
    }
    if (fromZone === 'altplay') { if (inGame && (zone === 'stack' || zone === 'battlefield')) playAlt(d.id); return; }
    if (zone === 'stack' || (zone === 'battlefield' && fromZone === 'hand' && inGame)) {
      // En tri manuel, un permanent lâché sur son plateau arrive exactement là où on le dépose.
      const drop = (zone === 'battlefield' && !autoSortOn && pid === PID) ? dropPos(t, e, d) : null;
      tryCast(d.id, drop ? { drop } : undefined); return;
    }
    // Depuis la bibliothèque / le cimetière : si une carte en jeu le permet, on joue normalement
    if (zone === 'battlefield' && inGame && (fromZone === 'library' || fromZone === 'graveyard' || fromZone === 'command') && R().castCheck(shim(), PID, d.id, {}).ok) { tryCast(d.id); return; }
    const to = { zone, pid };
    if (zone === 'battlefield') {
      const p = dropPos(t, e, d);
      if (p) { to.x = p.x; to.y = p.y; }
    }
    if (zone === 'library') to.pos = e.shiftKey ? 'bottom' : 'top';
    act({ type: 'move', id: d.id, to });
  });

  // ---------- Zoom par plateau : pincer à deux doigts change la taille des cartes de CE plateau seul ----------
  // (avant, le zoom et le glissement étaient posés sur #opponents : bouger un plateau adverse bougeait
  //  tous les autres). Chaque plateau porte désormais son propre --zoom / --panx / --pany.
  let panReset = () => {};
  {
    const ZMIN = 0.6, ZMAX = 1.8;
    const zoneOf = (el) => (el && el.closest('#myBoard, #opponents')) || null;
    const boardAt = (el) => {
      const zone = zoneOf(el); if (!zone) return null;
      return zone.id === 'myBoard' ? zone : el.closest('.board');
    };
    // Le plateau de SOI est aussi un `.board` : `boardHTML` lui pose un `--zoom` en style en ligne, qui
    // masquait le `--zoom-me` posé sur `#myBoard` — le pincement changeait la variable sans rien agrandir.
    // Tout le monde passe donc par le MÊME élément `.board`.
    const boardEl = (b) => (b && b.id === 'myBoard') ? (b.querySelector('.board') || b) : b;
    const zoomNow = (b) => parseFloat(getComputedStyle(boardEl(b)).getPropertyValue('--zoom')) || 1;
    const setZoom = (b, v, save) => {
      if (!b) return 1;
      const val = Math.min(ZMAX, Math.max(ZMIN, Number(v) || 1));
      const el = boardEl(b);
      el.style.setProperty('--zoom', val.toFixed(3));
      if (el.dataset.board) zoomOf[el.dataset.board] = val;
      if (b.id === 'myBoard') b.style.setProperty('--zoom-me', val.toFixed(3)); // valeur par défaut au prochain rendu
      if (save) LS.set((b.id === 'myBoard' || el.classList.contains('me')) ? 'mt.zoomMe' : 'mt.zoomOpp', Number(val.toFixed(3)));
      return val;
    };
    const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1;
    const tableEl = document.getElementById('table');
    let p = null, lastTap = { t: 0, b: null };
    if (tableEl) {
      tableEl.addEventListener('touchstart', (e) => {
        if (e.touches.length === 2) {
          const b = boardAt(e.target); if (!b) return;
          pinching = true; cancelDrag(); // pas de carte traînée pendant le pincement
          p = { b, d0: dist(e.touches), z0: zoomNow(b) };
        } else if (e.touches.length === 1) {
          const b = boardAt(e.target);
          if (!b || e.target.closest('.card')) { lastTap = { t: 0, b: null }; return; }
          const now = Date.now(); // double appui sur le fond du plateau : retour à 1× et recentrage
          if (lastTap.b === b && now - lastTap.t < 350) {
            setZoom(b, 1, true); panReset(b); lastTap = { t: 0, b: null };
          } else lastTap = { t: now, b };
        }
      }, { passive: true });
      tableEl.addEventListener('touchmove', (e) => {
        if (!p || e.touches.length !== 2) return;
        setZoom(p.b, p.z0 * (dist(e.touches) / p.d0), false);
        if (e.cancelable) e.preventDefault();
      }, { passive: false });
      const endPinch = (e) => {
        if (!p) return;
        if (e.touches.length >= 2) return;
        setZoom(p.b, zoomNow(p.b), true); p = null; pinching = false;
      };
      tableEl.addEventListener('touchend', endPinch, { passive: true });
      tableEl.addEventListener('touchcancel', endPinch, { passive: true });
    }
  }

  // ---------- Navigation dans un plateau : glisser sur une zone vide déplace CE plateau ----------
  {
    const pan = { b: null, x: 0, y: 0, sx: 0, sy: 0, axis: null };
    const boardAt = (el) => {
      const zone = el && el.closest('#myBoard, #opponents'); if (!zone) return null;
      return zone.id === 'myBoard' ? zone : el.closest('.board');
    };
    const setPan = (b, x, y) => {
      if (!b) return;
      b.style.setProperty('--panx', Math.round(x) + 'px');
      b.style.setProperty('--pany', Math.round(y) + 'px');
    };
    panReset = (b) => setPan(b, 0, 0);
    document.addEventListener('pointerdown', (e) => {
      if (!V || V.phase !== 'game' || pinching) return;
      if (!e.target.closest('.bf') || e.target.closest('.card, .dgncard')) return;
      const b = boardAt(e.target); if (!b) return;
      pan.b = b; pan.sx = e.clientX; pan.sy = e.clientY; pan.axis = null;
      pan.x = parseFloat(getComputedStyle(b).getPropertyValue('--panx')) || 0;
      pan.y = parseFloat(getComputedStyle(b).getPropertyValue('--pany')) || 0;
    });
    document.addEventListener('pointermove', (e) => {
      if (!pan.b) return;
      const dx = e.clientX - pan.sx, dy = e.clientY - pan.sy;
      // Axe verrouillé au premier mouvement : un geste pour naviguer en hauteur (même un peu
      // de travers) ne décale plus le plateau sur le côté, et inversement.
      if (!pan.axis) {
        if (Math.hypot(dx, dy) < 6) return;
        pan.axis = Math.abs(dy) >= Math.abs(dx) ? 'y' : 'x';
      }
      const r = pan.b.getBoundingClientRect();
      const lim = (v, max) => Math.max(-max, Math.min(max, v));
      const mx = pan.axis === 'y' ? 0 : dx, my = pan.axis === 'x' ? 0 : dy;
      setPan(pan.b, lim(pan.x + mx, r.width * 0.45), lim(pan.y + my, r.height * 0.45));
    });
    const endPan = () => { pan.b = null; pan.axis = null; };
    document.addEventListener('pointerup', endPan);
    document.addEventListener('pointercancel', endPan);
  }

  // ---------- L'écran de jeu ne glisse plus sous le doigt ----------
  // Sur iPhone la page est rendue dans un viewport plus large que l'écran : un doigt mal posé faisait
  // glisser tout le jeu. On bloque ce déplacement sauf dans les zones qui défilent réellement (journal…).
  document.addEventListener('touchmove', (e) => {
    if (!PHONE || !inGame() || e.touches.length > 1) return; // à deux doigts : c'est le zoom du plateau
    for (let el = e.target; el && el !== document.body; el = el.parentElement) {
      const cs = getComputedStyle(el);
      if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1) return;
      if (/(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1) return;
    }
    if (e.cancelable) e.preventDefault();
  }, { passive: false });

  function clickCard(id, fromEl, e) {
    const zone = fromEl && fromEl.dataset.zone, pid = fromEl && fromEl.dataset.pid;
    const c = V.cards[id];
    if (targeting && zone === 'battlefield') { toggleTarget({ id }); return; }
    const ch = myChoice();
    if (ch && ch.kind === 'pickBf' && pickBfIds(ch).includes(id)) { act({ type: 'choose', cid: ch.cid, id }); return; }
    if (ch && (((ch.kind === 'discard' || /[|]disc$/.test(ch.filter || '')) && zone === 'hand') || ((ch.kind === 'sacrifice' || ch.kind === 'bounce') && zone === 'battlefield' && c.ctrl === PID))) {
      act({ type: 'choose', cid: ch.cid, id }); return;
    }
    if (ch && ch.op && ch.op.op === 'station' && zone === 'battlefield' && (ch.options || []).includes(id)) {
      act({ type: 'choose', cid: ch.cid, id, value: id }); return; // clic direct sur la créature à engager
    }
    if (bottomLeft && zone === 'hand') {
      act({ type: 'move', id, to: { zone: 'library', pos: 'bottom' } });
      bottomLeft--; if (!bottomLeft) { bottomLeft = null; act({ type: 'keep' }); } else renderGame();
      return;
    }
    if (zone === 'battlefield' && attackMode() && c.ctrl === PID) {
      if (V.combat.attackers[id]) { if (selAtk === id) selAtk = null; act({ type: 'attack', id }); return; }
      const opts = defOptions();
      // Plusieurs cibles possibles (joueurs, planeswalkers, batailles) : on sélectionne la créature, puis sa cible.
      if (opts.length > 1) { selAtk = selAtk === id ? null : id; renderGame(); return; }
      act({ type: 'attack', id, def: attackDef });
      return;
    }
    // Créature sélectionnée : clic sur un planeswalker / une bataille adverse = l'attaquer.
    if (zone === 'battlefield' && attackMode() && selAtk && c.ctrl !== PID && defOptions().some((o) => o.v === 'pw:' + id)) {
      act({ type: 'attack', id: selAtk, def: 'pw:' + id }); selAtk = null; return;
    }
    if (zone === 'battlefield' && blockMode()) {
      if (declDefs().includes(c.ctrl)) {
        // Bloqueur qui peut bloquer plusieurs créatures (Wall of Glare) : on le sélectionne pour en ajouter / retirer
        const multi = R().blockCap(shim(), c) > 1;
        if (V.combat.blockers[id] && !multi) { act({ type: 'block', id }); selBlocker = null; }
        else if (V.combat.blockers[id] && selBlocker === id) { act({ type: 'block', id }); selBlocker = null; }
        else { selBlocker = selBlocker === id ? null : id; renderGame(); }
      } else if (V.combat.attackers[id] && declDefs().includes(V.combat.attackers[id]) && selBlocker) {
        const multi = R().blockCap(shim(), V.cards[selBlocker]) > 1;
        act({ type: 'block', id: selBlocker, att: id });
        if (!multi) selBlocker = null; else toast('Clique d’autres attaquants à bloquer, puis « Confirmer les bloqueurs ».');
      }
      return;
    }
    // Clic gauche sur un de mes permanents : ses capacités (menu avec « Annuler ») ; un terrain qui ne fait que du mana s'engage directement.
    if (zone === 'battlefield' && c.ctrl === PID && !c.hidden && !shiftDown) {
      const abs = abilityItems(id);
      // Reclic sur un permanent engagé qui produit du mana : le dégage et reprend son mana de la
      // réserve (le moteur refuse si son mana a déjà été dépensé : il reste alors engagé).
      if (c.tapped && !abs.length && (R().manaUnits(shim(), c) || (R().grantedMana && R().grantedMana(shim(), c)))) { act({ type: 'untapMana', id }); return; }
      if (abs.length === 1 && abs[0].mana) { tapForMana(id, e.clientX, e.clientY); return; }
      // Menu stable : un rafraîchissement de l'état (action de l'autre joueur) ne doit pas le refermer.
      if (abs.length) { const x = e.clientX, y = e.clientY; setTimeout(() => showMenu(x, y, [{ title: cname(c.key) }, ...abs, '-', { label: '✖ Annuler', cls: 'cancel', fn: () => {} }], true, 700), 0); return; }
    }
    if (zone === 'battlefield') {
      if (!(c.ctrl === PID || c.owner === PID)) return;
      if (strict() && !shiftDown) {
        if (!c.hidden && c.ctrl === PID) {
          if (c.tapped) toast('Tes permanents se dégagent au début de ton tour.');
          else if (R().isCreature(DB, c)) toast('Une créature s’engage en attaquant (bouton « ▶ Suivant » à l’étape des attaquants) ou pour payer une capacité.');
          else if (abilityItems(id).length === 0) toast('Cette carte n’a pas de capacité à activer : son effet s’applique tout seul.');
        }
        return;
      }
      act({ type: 'tap', id });
    }
    else if (zone === 'altplay') toast('Double-clic (ou glisser sur le champ de bataille) pour la jouer ; clic droit pour les autres façons.');
    else if (zone === 'library') { if (pid === PID && (shiftDown || forceOn || V.strict === false)) act({ type: 'draw', n: 1 }); else if (pid === PID) toast('On pioche à l’étape de pioche. Clic droit sur la bibliothèque pour les effets de carte.'); }
    else if (zone === 'graveyard' || zone === 'exile') openModal({ type: 'zone', pid, zone });
    else if (zone === 'command') {
      // Ma carte en zone de commandement : un double clic la lance. On laisse 230 ms au second clic
      // avant d'ouvrir la fenêtre de la zone (sinon le premier clic remplaçait la carte par la fenêtre
      // et le double clic n'existait plus).
      if (pid !== PID) { openModal({ type: 'zone', pid, zone }); return; }
      clearTimeout(cmdT);
      cmdT = setTimeout(() => { cmdT = null; openModal({ type: 'zone', pid, zone }); }, 230);
    }
  }
  document.addEventListener('dblclick', (e) => {
    // Double clic sur une carte ouverte depuis la zone de commandement (ou la main) : on la lance.
    // Le premier clic ouvre la fenêtre de la zone ; la carte est alors dans la fenêtre et non plus
    // dans la pile, donc l'ancien sélecteur ne la voyait plus.
    const pz = e.target.closest('.pile[data-zone="command"] .card[data-id]');
    if (pz && V.cards[pz.dataset.id] && V.cards[pz.dataset.id].owner === PID && !bottomLeft && !myChoice()) {
      clearTimeout(cmdT); cmdT = null; e.preventDefault(); tryCast(pz.dataset.id); return;
    }
    const mz = e.target.closest('#modal .card[data-id]');
    if (mz && modal && modal.type === 'zone' && (modal.zone === 'command' || modal.zone === 'hand') && !bottomLeft && !myChoice()) {
      e.preventDefault(); tryCast(mz.dataset.id); return;
    }
    const ae = e.target.closest('.alt-zone .card[data-id]');
    if (ae) { if (!bottomLeft && !myChoice()) playAlt(ae.dataset.id); return; }
    const el = e.target.closest('#handCards .card[data-id], .pile[data-zone="library"] .card[data-id], .pile[data-zone="command"] .card[data-id]');
    if (el && !bottomLeft && !myChoice()) tryCast(el.dataset.id);
  });

  // Clics sur boutons
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#ctxMenu') && !e.target.closest('#roomSettingsBtn') && !e.target.closest('[data-top="more"]')) {
      // Un même appui (surtout au doigt) peut envoyer son « click » APRÈS l'ouverture du menu :
      // ce click-là ne doit pas fermer le menu qu'il vient d'ouvrir (même règle que les options).
      const memeAppui = menuDownAt && Date.now() - menuDownAt < 2000 && menuDownAt <= menuOpenedAt;
      if (!memeAppui && Date.now() - menuOpenedAt > menuGuardMs) hideMenu();
    }
    if (!V) return;
    const bnClick = e.target.closest('#banner.clickable');
    if (bnClick) {
      const what = bnClick.dataset.bannerAct;
      if (what === 'dgn') { e.preventDefault(); openDgnPickZoom(); return; }
      if (what === 'cards') { e.preventDefault(); const mc = myChoice(); if (mc) openModal({ type: 'cardsChoice', cid: mc.cid }); return; }
      if (what === 'pick') {
        e.preventDefault();
        const els = document.querySelectorAll('.card.targetable');
        els.forEach((el) => { el.classList.remove('pick-focus'); void el.offsetWidth; el.classList.add('pick-focus'); setTimeout(() => el.classList.remove('pick-focus'), 1600); });
        if (els.length) toast('Choisis une carte en surbrillance.');
        return;
      }
    }
    const dgPick = e.target.closest('.dgn-pick');
    if (dgPick) {
      const pk = dgnRoomPick(); if (!pk) return;
      const r = +dgPick.dataset.dgnRoom;
      dgnPickSel = { cid: pk.ch.cid, room: r };
      zoomEl.querySelectorAll('.dgn-pick').forEach((x) => x.classList.toggle('sel', +x.dataset.dgnRoom === r));
      const hint = zoomEl.querySelector('.zdgn-hint');
      const lab = (pk.vis.labels && pk.vis.labels[r]) || (pk.def.rooms[r] && pk.def.rooms[r].n) || '';
      if (hint) hint.textContent = 'Salle choisie : ' + lab;
      const ok = zoomEl.querySelector('[data-dgn-ok]'); if (ok) ok.disabled = false;
      return;
    }
    const dgOk = e.target.closest('[data-dgn-ok]');
    if (dgOk) {
      const pk = dgnRoomPick();
      if (!pk) return;
      if (!dgnPickSel || dgnPickSel.cid !== pk.ch.cid) {
        const hint = zoomEl.querySelector('.zdgn-hint');
        if (hint) hint.textContent = 'Choisis d’abord une salle';
        return;
      }
      const room = dgnPickSel.room, cid = pk.ch.cid;
      dgnPickSel = null; dgnPickAutoCid = ''; closeTouchZoom();
      act({ type: 'choose', cid, value: String(room) });
      return;
    }
    const dgCard = e.target.closest('.dgncard');
    if (dgCard && dgnRoomPick() && dgCard.dataset.dgnPid === PID) { e.preventDefault(); openDgnPickZoom(); return; }
    const tb = e.target.closest('[data-tgt]');
    if (tb) { const it = V.stack.find((x) => x.sid === tb.dataset.tgt); if (it) { if (targeting) targeting.reduced = false; startTargeting(it); } return; }
    if (selAtk && attackMode()) {
      const pnm = e.target.closest('.pname[data-tp]');
      if (pnm && pnm.dataset.tp !== PID) { const id = selAtk; selAtk = null; act({ type: 'attack', id, def: pnm.dataset.tp }); return; }
    }
    const ob = e.target.closest('[data-order]');
    if (ob) { const ch = myChoice(); if (ch) act({ type: 'choose', cid: ch.cid, sid: ob.dataset.order }); return; }
    const ad = e.target.closest('[data-atkdef]');
    if (ad) { const id = selAtk; selAtk = null; if (id && ad.dataset.atkdef) { attackDef = ad.dataset.atkdef; act({ type: 'attack', id, def: ad.dataset.atkdef }); } else renderGame(); return; }
    const mv = e.target.closest('[data-mv], [data-mok], [data-mnone]');
    if (mv && myChoice() && myChoice().kind === 'multi' && multiSel) {
      const ch = myChoice();
      if (mv.dataset.mv) {
        const v = mv.dataset.mv;
        const cap = ch.op && ch.op.op === 'divideAny' ? 3 : 0; // « divisé entre une et trois cibles »
        if (multiSel.set.has(v)) multiSel.set.delete(v);
        else if (cap && multiSel.set.size >= cap) { toast(`Trois cibles au maximum.`); return; }
        else multiSel.set.add(v);
        renderBanner(); return;
      }
      act({ type: 'choose', cid: ch.cid, values: mv.dataset.mnone ? [] : [...multiSel.set] }); multiSel = null; return;
    }
    const pk = e.target.closest('[data-pick], [data-pickv]');
    if (pk) { const ch = myChoice(); const v = pk.dataset.pickv || ($('#pickVal') && $('#pickVal').value); if (ch && v) act({ type: 'choose', cid: ch.cid, value: v }); return; }
    const pickId = e.target.closest('[data-pickid]');
    if (pickId) { const ch = myChoice(); if (ch && ch.kind === 'pickBf') act({ type: 'choose', cid: ch.cid, id: pickId.dataset.pickid }); return; }
    const ab2 = e.target.closest('[data-ask]');
    if (ab2) { const ch = myChoice(); if (ch) act({ type: 'choose', cid: ch.cid, answer: ab2.dataset.ask === '1' }); return; }
    const ub = e.target.closest('[data-unstack]');
    if (ub) { act({ type: 'unstack', sid: ub.dataset.unstack }); return; }
    if (targeting) {
      const si = e.target.closest('.sitem[data-sid]');
      if (si && si.dataset.sid !== targeting.sid) { toggleTarget({ sid: si.dataset.sid }); return; }
      const pn = e.target.closest('.pname[data-tp]');
      if (pn) { toggleTarget({ pid: pn.dataset.tp }); return; }
    }
    if (e.target.closest('[data-top="home"]')) {
      e.preventDefault(); leave(); return;
    }
    const b = e.target.closest('button, [data-open], [data-pc], [data-dungeons], .ctr, .pile');
    if (!b) return;
    if (b.dataset.dungeons) {
      const n = +b.dataset.dungeons;
      toast(`${n} donjon${n > 1 ? 's' : ''} terminé${n > 1 ? 's' : ''} : un donjon déjà terminé ne peut pas être refait (règle des donjons).`);
      return;
    }
    if (b.dataset.life) { actM({ type: 'life', pid: b.dataset.pid, d: +b.dataset.life * (e.shiftKey ? 5 : 1) }); return; }
    if (b.dataset.poison) { actM({ type: 'poison', pid: b.dataset.pid, d: +b.dataset.poison }); return; }
    if (b.dataset.pc) { const k = b.dataset.pc; actM(k === 'poison' ? { type: 'poison', pid: b.dataset.pid, d: 1 } : { type: 'pctr', pid: b.dataset.pid, k, d: 1 }); return; }
    if (b.dataset.pcadd) { pcMenu(b.dataset.pcadd, e.clientX, e.clientY); return; }
    if (b.dataset.open) { openModal({ type: 'zone', pid: b.dataset.pid, zone: b.dataset.open }); return; }
    if (b.classList.contains('ctr')) {
      if (!b.dataset.ctr) return;
      const card = b.closest('.card'); actM({ type: 'counter', id: card.dataset.id, k: b.dataset.ctr, d: 1 }); return;
    }
    if (b.classList.contains('pile') && !e.target.closest('.card')) {
      const z = b.dataset.zone;
      if (z === 'graveyard' || z === 'exile' || z === 'command') openModal({ type: 'zone', pid: b.dataset.pid, zone: z });
      else if (z === 'library' && shiftDown && b.dataset.pid === PID) act({ type: 'draw', n: 1 });
      return;
    }
    const top = b.dataset.top;
    if (!top) return;
    // Après un clic droit / appui long sur « Annuler » (menu ouvert), le relâchement n'annule rien
    if (top === 'undo' && undoLpAt) { undoLpAt = 0; return; }
    switch (top) {
      case 'zcolToggle': { const q = b.dataset.pid || ''; const set = new Set(LS.get('mt.zcolOff', [])); if (set.has(q)) set.delete(q); else set.add(q);
        LS.set('mt.zcolOff', [...set]); renderGame(); break; }
      case 'specSwap': { const ps = V.order.filter((q) => V.players[q].deck); specSeat = ps[(ps.indexOf(specSeat) + 1) % ps.length]; renderGame(); break; }
      case 'specSort': {
        // Spectateur : tri purement visuel. On réordonne la vue reçue (positions x/y), la partie des
        // joueurs n'est pas touchée : rien n'est envoyé, la prochaine image du plateau revient seule.
        autoSortOn = !autoSortOn; LS.set('mt.autoSort', autoSortOn); renderGame(); break;
      }
      case 'next': if (confirm('Terminer le tour tout de suite ?')) act({ type: 'forceEnd' }); break;
      case 'pass': primaryAction(); break;
      case 'prioPass': act({ type: 'pass' }); break;
      case 'skipTurn': act({ type: 'skipTurn' }); break;
      case 'finishTurn': finishTurn(); break;
      case 'nextStep': primaryAction(); break;
      case 'keep': startKeep(); break;
      case 'confirmAttack': act({ type: 'confirmAttack' }); break;
      case 'confirmBlock': selBlocker = null; act({ type: 'confirmBlock' }); break;
      case 'tgtOk': finishTargets(true); break;
      case 'tgtNone': finishTargets(false); break;
      case 'tgtList': if (targeting) openModal({ type: 'targets' }); break;
      case 'untap': if (strict()) toast('Tes permanents se dégagent tout seuls au début de ton tour.'); else act({ type: 'untapAll' }); break;
      case 'undo': act({ type: 'undo' }); break;
      case 'undoYes': act({ type: 'undoAnswer', yes: true }); break;
      case 'undoNo': act({ type: 'undoAnswer', yes: false }); break;
      case 'token': openModal({ type: 'tokens', static: true }); break;
      case 'dice': { const n = askNum('Nombre de faces du dé ?', LS.get('mt.dice', 20)); if (n) { LS.set('mt.dice', n); act({ type: 'roll', sides: n }); } break; }
      case 'coin': act({ type: 'coin' }); break;
      case 'link': copyLink(); break;
      case 'quit': leave(); break;
      case 'seat': if (Date.now() - tapHandledAt > 800) soloSwitch(b.dataset.seat); break; // déjà fait au doigt
      case 'gAbandon': case 'gLobby': case 'gQuit': case 'gForce':
        // Sur iPhone l'appui a déjà été traité par pointerup ; on n'exécute pas deux fois
        if (Date.now() - tapHandledAt > 1200) topConfirm(b.dataset.top);
        break;
      case 'lobby': if (confirm('Retourner au salon (pour changer de deck) ? La partie en cours sera perdue.')) act({ type: 'toLobby' }); break;
      case 'help': openModal({ type: 'help', static: true }); break;
      case 'pstats': {
        openModal({ type: 'pstats' });
        if (MT.StatsSrv && typeof MT.StatsSrv.load === 'function') MT.StatsSrv.load().then(() => {
          if (modal && modal.type === 'pstats') { try { renderModal(); } catch (e) { /* ignore */ } }
          try { statsTab(); } catch (e) { /* ignore */ }
        }).catch(() => {});
        break;
      } case 'more': {
        // Appui au doigt : le premier passage vient de pointerdown, le second est le clic du navigateur
        if (moreBypass === 1) moreBypass = 2; else if (moreBypass === 2) { moreBypass = 0; break; }
        const r = b.getBoundingClientRect(); openOptionsMenu(r.left, r.bottom + 4);
        break;
      }
      case 'leave': leave(); break;
      case 'draw': act({ type: 'draw', n: 1 }); break;
      // Pas de boîte de dialogue native (le navigateur peut la bloquer) : le bouton « Mulligan »
      // fait directement le geste, il n'y a rien d'irréversible.
      case 'mull': act({ type: 'mulligan' }); break;
      case 'die': rollMyDie(b.dataset.die || PID); break;
      case 'first1': act({ type: 'chooseFirst', go: true }); break;
      case 'first0': act({ type: 'chooseFirst', go: false }); break;
      case 'reveal': act({ type: 'revealHand' }); break;
      case 'sortHand': act({ type: 'sortHand' }); break;
      case 'sortBf': { const el = document.querySelector('[data-zone="battlefield"][data-pid="' + PID + '"]'); if (el) arrangeBoard(el); break; }
    }
  });

  // ---------- Menus contextuels ----------
  const menu = $('#ctxMenu');
  let menuItems = [];
  function hideMenu() { menu.hidden = true; menuStable = false; }
  let menuPos = { x: 0, y: 0 };
  let menuOpenedAt = 0;
  let menuDownAt = 0;       // dernier pointerdown : distingue un nouveau clic du « click » retardé du même appui
  let menuStable = false;
  let menuGuardMs = 250;   // délai pendant lequel un clic ailleurs ne ferme pas le menu qui vient de s'ouvrir
  document.addEventListener('pointerdown', (ev) => { if (ev.pointerType === 'mouse' && Date.now() - dernierToucher < 900) return; menuDownAt = Date.now(); }, true);
  function showMenu(x, y, items, stable, guardMs, classe) {
    const etaitOuvert = !menu.hidden;
    menuStable = !!stable;
    menuGuardMs = guardMs || 250;
    menu.classList.toggle('opts', classe === 'opts');
    menuPos = { x, y }; menuOpenedAt = Date.now();
    menuItems = [];
    menu.innerHTML = items.map((it) => {
      if (it === '-') return '<div class="sep"></div>';
      if (it && it.sep) return '<div class="sep thin"></div>';
      if (it.fold) {
        // Sous-menus (niveau 1+) : titres fixes, toujours ouverts, pas rétractables (seuls les menus principaux se plient).
        if ((it.level || 0) >= 1) return `<div class="ttl fold lvl${it.level || 0} sub fixe"><span>${manaTxt(it.label)}</span></div>`;
        return `<div class="ttl fold lvl${it.level || 0}${it.sub ? ' sub' : ''}${it.open ? '' : ' closed'}" data-fold="${esc(it.fold)}" role="button" tabindex="0"><span class="ttl-lbl">${manaTxt(it.label)}</span><span class="chev">▾</span></div>`;
      }
      if (it.title) return `<div class="ttl ${it.cls || ''}">${esc(it.title)}</div>`;
      if (it.row) {
        const btns = it.row.map((r) => { menuItems.push(r.fn); return `<button class="small" data-mi="${menuItems.length - 1}">${manaTxt(r.label)}</button>`; }).join('');
        return `<div class="row"><span>${manaTxt(it.label)}</span>${btns}</div>`;
      }
      if (it.colors) {
        return `<div class="menu-colpick">${it.colors.map((c) => { menuItems.push(c.fn); return `<span class="sw${c.on ? ' on' : ''}" role="button" tabindex="0" data-mi="${menuItems.length - 1}" style="--c:${esc(c.c)}" title="Choisir cette couleur · ${esc(c.c)}" aria-label="Choisir la couleur ${esc(c.c)}"></span>`; }).join('')}</div>`;
      }
      if (it.slider != null) {
        const val = Math.max(0, Math.min(100, Math.round(Number(it.value) || 0)));
        return `<div class="it sld" data-sld="${esc(it.slider)}"><div class="sld-top"><span>${manaTxt(it.label)}</span><b class="sld-val">${val > 0 ? val + ' %' : 'Coupé'}</b></div><input type="range" min="0" max="100" step="1" value="${val}" style="--v:${val}%" aria-label="${esc(it.label)}" data-sl="${esc(it.slider)}">${it.hint ? `<small>${esc(it.hint)}</small>` : ''}</div>`;
      }
      menuItems.push(it.fn);
      if (it.check != null) return `<div class="it chk ${it.check ? 'on' : ''} ${it.cls || ''}" data-mi="${menuItems.length - 1}"${it.close ? ' data-close="1"' : ''}><span class="cbx"></span><span>${manaTxt(it.label)}</span>${it.hint ? `<small>${esc(it.hint)}</small>` : ''}</div>`;
      return `<div class="it ${it.cls || ''}" data-mi="${menuItems.length - 1}"${it.close ? ' data-close="1"' : ''}>${it.html || manaTxt(it.label)}</div>`;
    }).join('');
    menu.hidden = false;
    // Nouvelle ouverture : repartir du haut (sinon le menu gardait le défilement de la fois précédente
    // et, en salle d'attente, Vocal/Radio en tête restaient hors de vue).
    if (!etaitOuvert) { try { menu.scrollTop = 0; } catch (e) { /* ignore */ } }
    const r = menu.getBoundingClientRect();
    menu.style.left = Math.max(6, Math.min(x, innerWidth - r.width - 8)) + 'px';
    menu.style.top = Math.max(6, Math.min(y, innerHeight - r.height - 8)) + 'px';
  }
  // Replis des sections du menu Options (mémorisés pour cet appareil ; repliées par défaut).
  const OPT_FOLD_KEY = 'mt.optFold2';
  const optFoldOpen = (id) => String(id).includes('.') || LS.get(OPT_FOLD_KEY, {})[id] === true;
  function toggleOptFold(id) {
    const m = Object.assign({}, LS.get(OPT_FOLD_KEY, {}));
    m[id] = !(m[id] === true);
    LS.set(OPT_FOLD_KEY, m);
  }
  // ---------- Petits sons du jeu (tour / priorité) ----------
  // Sons synthétisés très courts (Web Audio), inspirés des notifications de téléphone sans reprendre
  // les sons d'Apple. Réglages locaux : interrupteur général + un motif par événement.
  const SON_DEFAUT = { tour: 'deux', prio: 'bulle' };
  const MOTIFS_SON = {
    deux: { label: 'Double note', hint: 'Deux notes montantes, très courtes.', notes: [{ f: 784, d: 0.08, v: 0.13 }, { t: 0.11, f: 1046.5, d: 0.13, v: 0.13 }] },
    cloche: { label: 'Cloche', hint: 'Une note de cloche douce et brève.', notes: [{ f: 1318.5, d: 0.3, v: 0.1 }, { t: 0.01, f: 2637, d: 0.16, v: 0.025 }] },
    bulle: { label: 'Bulle', hint: 'Deux bulles rondes, un peu plus graves.', notes: [{ f: 587.3, d: 0.08, v: 0.12 }, { t: 0.1, f: 784, d: 0.12, v: 0.11 }] },
    trille: { label: 'Trille', hint: 'Trois notes rapides.', notes: [{ f: 880, d: 0.055, v: 0.11 }, { t: 0.07, f: 1108.7, d: 0.055, v: 0.11 }, { t: 0.14, f: 1318.5, d: 0.07, v: 0.11 }] },
    bois: { label: 'Bois', hint: 'Deux coups sourds, façon bois.', notes: [{ f: 392, type: 'triangle', d: 0.06, v: 0.12 }, { t: 0.08, f: 329.6, type: 'triangle', d: 0.08, v: 0.11 }] },
    discret: { label: 'Discret', hint: 'Un simple petit tick.', notes: [{ f: 740, d: 0.07, v: 0.08 }] },
  };
  let sonContexte = null;
  function contexteSon() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!sonContexte) { try { sonContexte = new AC(); } catch (e) { return null; } }
    if (sonContexte.state === 'suspended') { try { sonContexte.resume(); } catch (e) { /* ignore */ } }
    return sonContexte;
  }
  function jouerMotifSon(cle) {
    const motif = MOTIFS_SON[cle];
    if (!motif) return;
    const vol = volumeSons();
    if (vol <= 0) return;
    const ac = contexteSon();
    if (!ac) return;
    try {
      const sortie = ac.createGain();
      sortie.gain.value = 0.6 * (vol / 100);
      sortie.connect(ac.destination);
      const t0 = ac.currentTime + 0.015;
      for (const n of motif.notes) {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = n.type || 'sine';
        const ti = t0 + (n.t || 0), d = n.d || 0.1;
        o.frequency.setValueAtTime(n.f || 440, ti);
        if (n.to) o.frequency.exponentialRampToValueAtTime(Math.max(40, n.to), ti + d * 0.85);
        g.gain.setValueAtTime(0.0001, ti);
        g.gain.exponentialRampToValueAtTime(n.v == null ? 0.13 : n.v, ti + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, ti + d);
        o.connect(g); g.connect(sortie);
        o.start(ti); o.stop(ti + d + 0.03);
      }
      setTimeout(() => { try { sortie.disconnect(); } catch (e) { /* ignore */ } }, 1200);
    } catch (e) { /* un son qui échoue ne doit jamais gêner le jeu */ }
  }
  // Autorise le navigateur à jouer les sons au premier geste (iPhone/Safari l'exige).
  window.addEventListener('pointerdown', () => { if (sonsDuJeuActifs()) { try { contexteSon(); } catch (e) { /* ignore */ } } }, { capture: true, passive: true });
  window.addEventListener('keydown', () => { if (sonsDuJeuActifs()) { try { contexteSon(); } catch (e) { /* ignore */ } } }, { capture: true });
  function prefAudioLire(champ, defaut) {
    try { if (window.MT && MT.AudioPrefs && typeof MT.AudioPrefs.lire === 'function') return MT.AudioPrefs.lire(champ, defaut); } catch (e) { /* ignore */ }
    return defaut;
  }
  function prefAudioEcrire(champ, valeur) {
    try { if (window.MT && MT.AudioPrefs && typeof MT.AudioPrefs.ecrire === 'function') return MT.AudioPrefs.ecrire(champ, valeur); } catch (e) { /* ignore */ }
    return valeur;
  }
  function volumeSons() {
    const stored = prefAudioLire('sonVol', null);
    if (stored != null) return Math.max(0, Math.min(100, Math.round(Number(stored) || 0)));
    return prefAudioLire('sonsActifs', true) === false ? 0 : 100;
  }
  function sonsDuJeuActifs() { return volumeSons() > 0; }
  // Volume des sons du jeu (0 à 100) : au minimum les sons sont coupés. Réglage par pseudo.
  function reglerVolumeSons(v, opts) {
    const o = opts || {};
    const n = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
    prefAudioEcrire('sonVol', n);
    prefAudioEcrire('sonsActifs', n > 0);
    if (o.ecouter && n > 0) {
      const k = motifChoisiSon('tour');
      if (k && k !== 'aucun') jouerMotifSon(k);
    }
  }
  function motifChoisiSon(type) {
    const def = type === 'prio' ? SON_DEFAUT.prio : SON_DEFAUT.tour;
    const v = prefAudioLire(type === 'prio' ? 'sonPrio' : 'sonTour', def);
    return (v === 'aucun' || MOTIFS_SON[v]) ? v : def;
  }
  function choisirMotifSon(type, k) {
    prefAudioEcrire(type === 'prio' ? 'sonPrio' : 'sonTour', k);
  }
  let sonPret = false, sonTourVu = '', sonPrioVu = '';
  function reinitialiserSonsJeu() { sonPret = false; sonTourVu = ''; sonPrioVu = ''; }
  // À appeler à chaque rendu de partie : ne sonne qu'au changement (fin de mulligan, début de MON
  // tour, ou priorité reçue pendant le tour adverse), jamais sur un simple rafraîchissement.
  function signauxSons(m, t) {
    if (!V || !t || !m || (net && net.spectator)) return;
    if (V.phase !== 'game') return;
    if (t.step === 'mulligan') { sonPret = true; sonTourVu = ''; sonPrioVu = ''; return; }
    const cleTour = String(t.n) + '|' + String(t.pid);
    const modePrio = m.pmode || LS.get('mt.pmode', 'auto');
    const attendPrio = !!(V.prio && V.prio.pid === PID && t.pid !== PID && modePrio !== 'idle' && !V.winner && !m.lost
      && !(V.choices || []).some((ch) => ch && ch.pid && ch.pid !== PID));
    const sigPrio = attendPrio ? [t.n, t.step, (V.stack || []).map((x) => x.sid).join('.'), (V.choices || []).map((c) => c.cid).join('.')].join('|') : '';
    if (!sonPret) { sonPret = true; sonTourVu = cleTour; sonPrioVu = sigPrio; return; } // au chargement : pas de son
    const actifs = sonsDuJeuActifs();
    if (cleTour !== sonTourVu) {
      sonTourVu = cleTour;
      if (actifs && !m.lost && !V.winner && t.pid === PID) {
        const k = motifChoisiSon('tour'); if (k) jouerMotifSon(k);
      }
    }
    if (attendPrio) {
      if (sigPrio !== sonPrioVu) {
        sonPrioVu = sigPrio;
        if (actifs && !m.lost && !V.winner) { const k = motifChoisiSon('prio'); if (k) jouerMotifSon(k); }
      }
    } else sonPrioVu = '';
  }
  try { if (window.__mt) window.__mt.sons = { jouer: jouerMotifSon, signaux: signauxSons, reinit: reinitialiserSonsJeu, motifs: MOTIFS_SON, defauts: SON_DEFAUT, volume: volumeSons, reglerVolume: reglerVolumeSons }; } catch (e) { /* ignore */ }
  // Les réglages audio (par pseudo) peuvent arriver du serveur : on rafraîchit le menu Options s'il est ouvert.
  try {
    if (MT.AudioPrefs && MT.AudioPrefs.surChangement) {
      MT.AudioPrefs.surChangement(() => { try { espaceSonsMaj(); } catch (e) { /* ignore */ } });
    }
  } catch (e) { /* ignore */ }
  function espaceSonsMaj() { try { rerendreOptions(); } catch (e) { /* menu fermé */ } }

  // Menu ⚙ : le même dans le bandeau de la partie et dans celui du salon (texte, zoom, couleur).
  // En salon, seules les options utiles hors partie sont proposées.
  function optionsItems() {
    const inGame = !!(V && V.phase === 'game' && me());
    const enJeu = !!(inGame && $('#game') && !$('#game').hidden);
    const fold = (id, label, level, sub) => ({ fold: id, label, level, sub: !!sub, open: optFoldOpen(id) });
    const items = [];
    // Vocal intégré et radio web commune : un seul direct pour TOUT le site, visible dès le salon
    // (avant même de créer/rejoindre une salle). En mode pair-à-pair sans serveur, on masque comme avant.
    if (MT.Live && (!net || typeof net.live === 'function')) {
      const live = MT.Live;
      const vs = live.etatVocal();
      const rad = live.etatRadio();
      items.push(fold('voice', '🎙 Vocal', 0));
      if (optFoldOpen('voice')) {
        items.push({ label: 'Un seul salon vocal pour tout le site.', cls: 'dim', fn: () => {} });
        if (vs.active) {
          const autres = (vs.members || []).filter((m) => m && m.cid !== live.monId());
          const noms = autres.map((m) => m.name + (m.muted ? ' (muet)' : ''));
          items.push({ label: noms.length ? 'Avec : ' + noms.join(', ') : 'Connecté · personne d’autre pour l’instant', cls: 'dim', fn: () => {} });
          items.push({ check: vs.muted, label: 'Couper mon micro', hint: vs.muted ? 'Les autres ne t’entendent plus.' : 'Ton micro est ouvert.', fn: () => live.basculerMute() });
          items.push({ label: 'Quitter le vocal', fn: () => live.quitterVocal() });
        } else {
          items.push({ check: false, label: vs.connecting ? 'Activation du micro…' : 'Rejoindre le vocal', hint: 'Ton micro sera utilisé ; tout le monde sur le site t’entend.', fn: () => live.rejoindreVocal() });
        }
        if (vs.error) items.push({ label: vs.error, cls: 'dim', fn: () => {} });
      }
      items.push(fold('radio', '📻 Radio', 0));
      if (optFoldOpen('radio')) {
        items.push({ label: rad.playing ? 'En cours : ' + rad.name : 'Aucune radio lancée', hint: 'La radio est commune à tout le site.', cls: 'dim', fn: () => {} });
        if (rad.playing) {
          if (rad.bloquee) items.push({ check: false, label: '▶ Écouter la radio', hint: 'Le navigateur a bloqué le son : touche ici pour l’autoriser.', fn: () => live.ecouterRadio() });
          const volR = rad.volume != null ? rad.volume : (rad.muet ? 0 : 100);
          items.push({ slider: 'radio', label: 'Volume de la radio', value: volR, hint: 'Au minimum, le son est coupé.' });
        }
        for (const st of live.stations()) items.push({ check: rad.playing && rad.key === st.key, cls: 'radio', label: st.name, hint: st.hint || '', fn: () => live.choisirRadio(st.key) });
        if (rad.playing) items.push({ label: '⏹ Couper la radio (tout le site)', fn: () => live.couperRadio() });
      }
    }
    items.push(fold('aff', '🖼️ Affichage', 0));
    if (optFoldOpen('aff')) {
      items.push(fold('aff.zoom', 'Zoom', 1, true));
      if (optFoldOpen('aff.zoom')) {
        items.push({ check: LS.get('mt.zoom', true), label: 'Zoom au survol', fn: () => LS.set('mt.zoom', !LS.get('mt.zoom', true)) });
        items.push({ check: LS.get('mt.artArrows', true), label: 'Changer d’illustration avec les flèches', hint: 'Avec ← → sur une carte affichée en grand.', fn: () => LS.set('mt.artArrows', !LS.get('mt.artArrows', true)) });
      }
      // Taille du texte : tout le texte de l'interface — mémorisée pour cet appareil
      const gr = LS.get('mt.txtSize', 'normal') === 'grand';
      items.push(fold('aff.txt', 'Taille du texte', 1, true));
      if (optFoldOpen('aff.txt')) {
        items.push({ check: !gr, cls: 'radio', label: 'Petit texte', hint: 'Taille d’origine.', fn: () => { LS.set('mt.txtSize', 'normal'); majTexte(); } });
        items.push({ check: gr, cls: 'radio', label: 'Grand texte', hint: 'Plus lisible : bandeau, phases, boutons, journal et fenêtres.', fn: () => { LS.set('mt.txtSize', 'grand'); majTexte(); } });
      }
    }
    // Ma couleur : la palette du salon (masquée en cours de partie)
    if (!enJeu) {
      items.push(fold('color', '🎨 Ma couleur', 0));
      if (optFoldOpen('color')) {
        const myN = majPseudo((LS.get('mt.name', '') || '').trim());
        const curC = String(pendingColor || colorMemo(myN) || LS.get('mt.accent', '') || '').toLowerCase();
        items.push({ colors: MENU_COLORS.map((c) => ({ c, on: c.toLowerCase() === curC, fn: () => setMyColor(c) })) });
      }
    }
    // Mode admin (Micka seulement) et rechargement de la page : entrées directes, pas dans un sous-menu,
    // juste sous « Ma couleur ». Le mode admin coupé masque les outils d'admin (poubelles des salles et
    // des parties des autres, édition des decks des autres).
    if (estAdminNomBrut(LS.get('mt.name', ''))) {
      const on = adminModeOn();
      items.push({ check: on, label: '🛡️ Mode admin', hint: on ? 'Droits d’administrateur activés.' : 'Droits d’administrateur désactivés sur cet appareil.',
        fn: () => { LS.set('mt.admin', !on); try { renderRooms(lastRooms); } catch (e) { /* ignore */ } try { renderDeckList(); } catch (e) { /* ignore */ } } });
    }
    items.push({ label: '🔄 Actualiser la page', hint: 'Recharge la page.', fn: () => location.reload() });
    if (inGame) {
      // Petits sons : début de mon tour et priorité reçue pendant le tour adverse
      items.push(fold('sons', '🔔 Sons', 0));
      if (optFoldOpen('sons')) {
        items.push({ slider: 'sons', label: 'Volume des sons', value: volumeSons(), hint: 'Au minimum, les sons sont coupés.' });
        const listeSon = (type, titre) => {
          const choisi = motifChoisiSon(type);
          items.push(fold('sons.' + type, titre, 1, true));
          items.push({ label: '▶ Écouter', hint: 'Joue le son sélectionné.', fn: () => { if (choisi && choisi !== 'aucun') jouerMotifSon(choisi); } });
          for (const [k, motif] of Object.entries(MOTIFS_SON)) {
            items.push({ check: choisi === k, cls: 'radio', label: motif.label, hint: motif.hint, fn: () => { choisirMotifSon(type, k); jouerMotifSon(k); } });
          }
          items.push({ check: choisi === 'aucun', cls: 'radio', label: 'Aucun son', hint: 'Silencieux pour ce cas.', fn: () => { choisirMotifSon(type, 'aucun'); } });
        };
        listeSon('tour', 'Son de mon tour');
        listeSon('prio', 'Son de priorité');
      }
      items.push(fold('play', '🎲 Plateau et tour', 0));
      if (optFoldOpen('play')) {
        items.push(fold('play.hatch', 'Hachures du tour en cours', 1, true));
        if (optFoldOpen('play.hatch')) {
          const hatch = LS.get('mt.hatch', 'all');
          items.push({ check: hatch === 'none', cls: 'radio', label: 'Nulle part', hint: 'Aucune hachure.', fn: () => { LS.set('mt.hatch', 'none'); majHachures(); } });
          items.push({ check: hatch === 'band', cls: 'radio', label: 'Bandeau seulement', hint: 'Seulement sur le bandeau du joueur actif.', fn: () => { LS.set('mt.hatch', 'band'); majHachures(); } });
          items.push({ check: hatch === 'all', cls: 'radio', label: 'Bandeau + plateau', hint: 'Bandeau et plateau (par défaut).', fn: () => { LS.set('mt.hatch', 'all'); majHachures(); } });
        }
        // Quand le jeu s'arrête pour me laisser jouer : auto (seulement si je peux faire quelque chose) ou partout
        const modeNow = LS.get('mt.pmode', (me() && me().pmode) || 'auto');
        const full = modeNow === 'full', idle = modeNow === 'idle';
        const setMode = (m) => { LS.set('mt.pmode', m); act({ type: 'pmode', mode: m }); };
        items.push(fold('play.pause', 'Quand le jeu s’arrête pour toi', 1, true));
        if (optFoldOpen('play.pause')) {
          items.push({ check: idle, cls: 'radio', label: 'Jamais hors de mon tour : je passe toujours', hint: 'Hors de ton tour, le jeu ne s’arrête jamais.', fn: () => setMode(idle ? 'auto' : 'idle') });
          items.push({ check: !full && !idle, cls: 'radio', label: 'Auto : quand tu peux jouer quelque chose', hint: 'Sort, terrain, capacité ou réponse à un sort.', fn: () => setMode('auto') });
          items.push({ check: full, cls: 'radio', label: 'Partout : à chaque priorité', hint: 'À chaque étape et chaque sort.', fn: () => setMode('full') });
        }
      }
      // Menu séparé pour le tri des plateaux
      items.push(fold('sort', '🧹 Tri des plateaux', 0));
      if (optFoldOpen('sort')) {
        const setSort = (v) => { autoSortOn = v; LS.set('mt.autoSort', v); renderGame(); };
        items.push({ check: autoSortOn, cls: 'radio', label: 'Automatique : rangé par type', hint: 'Créatures, permanents et terrains rangés par type, sans chevauchement.', fn: () => setSort(true) });
        items.push({ check: !autoSortOn, cls: 'radio', label: 'Manuel : garder les positions d’origine', hint: 'Garde les positions d’origine.', fn: () => setSort(false) });
      }
      // Menu séparé pour les sources qui paient les sorts
      items.push(fold('pay', '💧 Sources pour payer', 0));
      if (optFoldOpen('pay')) {
        const pm = payMode();
        const setPay = (m) => LS.set('mt.payMode', m);
        items.push({ check: pm === 'smart', cls: 'radio', label: 'Demander s’il y a plusieurs choix', hint: 'Automatique s’il n’y a qu’une façon de payer ; sinon, demande.', fn: () => setPay('smart') });
        items.push({ check: pm === 'always', cls: 'radio', label: 'Toujours demander', hint: 'Demande les sources avant chaque sort.', fn: () => setPay('always') });
        items.push({ check: pm === 'auto', cls: 'radio', label: 'Toujours automatique', hint: 'Le jeu choisit toujours seul.', fn: () => setPay('auto') });
      }
    }
    return items;
  }
  function rerendreOptions() {
    if (menu.hidden || !menu.classList.contains('opts')) return;
    const sc = menu.scrollTop;
    showMenu(menuPos.x, menuPos.y, optionsItems(), true, 700, 'opts');
    menu.scrollTop = sc;
  }
  function openOptionsMenu(x, y) {
    // Deuxième appui sur la bulle ⚙ : le menu Options déjà ouvert se referme.
    if (!menu.hidden && menu.classList.contains('opts')) { hideMenu(); return; }
    // `true` : menu stable — un rafraîchissement de l'état le refermait aussitôt.
    // 700 ms : sur iPhone le clic du même appui arrive après l'ouverture et refermait le menu.
    setTimeout(() => showMenu(x, y, optionsItems(), true, 700, 'opts'), 0);
  }
  // Le menu Vocal / Radio se redessine quand l'état change (autre joueur, micro, radio).
  try {
    if (MT.Live) {
      MT.Live.setChangeHandler(() => { try { rerendreOptions(); } catch (e) { /* menu fermé */ } });
      MT.Live.setNotifier((msg) => { try { toast(msg); } catch (e) { /* ignore */ } });
    }
  } catch (e) { /* ignore */ }
  menu.addEventListener('input', (e) => {
    const sl = e.target && e.target.closest ? e.target.closest('input[type=range][data-sl]') : null;
    if (!sl) return;
    e.stopPropagation();
    const val = Math.max(0, Math.min(100, Math.round(Number(sl.value) || 0)));
    const row = sl.closest('.it.sld');
    const b = row && row.querySelector('.sld-val');
    if (b) b.textContent = val > 0 ? val + ' %' : 'Coupé';
    try { sl.style.setProperty('--v', val + '%'); } catch (e2) { /* ignore */ }
    if (sl.dataset.sl === 'radio') {
      if (MT.Live && typeof MT.Live.reglerVolumeRadio === 'function') MT.Live.reglerVolumeRadio(val, { silencieux: true });
    } else if (sl.dataset.sl === 'sons') reglerVolumeSons(val);
  });
  menu.addEventListener('change', (e) => {
    const sl = e.target && e.target.closest ? e.target.closest('input[type=range][data-sl]') : null;
    if (!sl) return;
    e.stopPropagation();
    const val = Math.max(0, Math.min(100, Math.round(Number(sl.value) || 0)));
    if (sl.dataset.sl === 'radio') {
      if (MT.Live && typeof MT.Live.reglerVolumeRadio === 'function') MT.Live.reglerVolumeRadio(val, { relancer: true });
    } else if (sl.dataset.sl === 'sons') reglerVolumeSons(val, { ecouter: true });
  });
  menu.addEventListener('click', (e) => {
    const fold = e.target.closest('[data-fold]');
    if (fold) { e.stopPropagation(); toggleOptFold(fold.dataset.fold); rerendreOptions(); return; }
    const it = e.target.closest('[data-mi]'); if (!it) return;
    e.stopPropagation();
    const fn = menuItems[+it.dataset.mi];
    const opts = menu.classList.contains('opts');
    if (opts) {
      fn && fn();
      if (it.dataset.close === '1') hideMenu(); else rerendreOptions();
      return;
    }
    const keep = it.tagName === 'BUTTON';
    if (!keep) hideMenu();
    fn && fn();
  });

  function moveItems(id, current, bfPid) {
    const all = [
      ['hand', 'Main', { zone: 'hand' }], ['battlefield', 'Champ de bataille', { zone: 'battlefield', pid: bfPid || PID }],
      ['graveyard', 'Cimetière', { zone: 'graveyard' }], ['exile', 'Exil', { zone: 'exile' }],
      ['libTop', 'Dessus de la bibliothèque', { zone: 'library', pos: 'top' }], ['libBottom', 'Dessous de la bibliothèque', { zone: 'library', pos: 'bottom' }],
      ['command', 'Zone de commandement', { zone: 'command' }],
    ];
    const out = all.filter((m) => m[0] !== current).map((m) => ({ label: '→ ' + m[1], fn: () => act({ type: 'move', id, to: m[2] }) }));
    // Position précise dans la bibliothèque (1 = dessus) : utile pour une remise en place corrigée
    out.push({ label: '→ Bibliothèque, à une position précise…', fn: () => { const n = askNum('Position depuis le dessus (1 = dessus) ?', 1); if (n) act({ type: 'move', id, to: { zone: 'library', pos: Math.max(0, n - 1) } }); } });
    return out;
  }

  // Capacités d'un de mes permanents (menu du clic gauche) : mana, pilotage, station, capacités activées.
  function abilityItems(id) {
    const c = V.cards[id]; if (!c || c.hidden || c.ctrl !== PID) return [];
    // Carte face cachée : la seule action est de la retourner (mue / méga mue / déguisement)
    if (c.faceDown) {
      const dd0 = DB[c.key] || {};
      const mm = /^(Morph|Megamorph|Disguise) (\{[^}]+\})/m.exec(String(dd0.text || ''));
      if (!mm) { // voilée / manifestée : retournable en payant son coût de mana si c'est une créature
        if (!(c.cloaked || c.manifested) || !/\bCreature\b/.test(dd0.type || '')) return [];
        const cs = dd0.cost || '{0}';
        return [{ label: `🎭 Retourner face visible (${cs})`, html: `🎭 Retourner face visible — ${manaTxt(cs)}`,
          fn: () => { const chk = R().specialCheck(shim(), PID, id, 'unmorph'); if (!chk.ok) { toast(chk.why); return; } act({ type: 'special', id, kind: 'unmorph' }); } }];
      }
      return [{ label: `🎭 Retourner face visible (${mm[1]} ${mm[2]})`,
        html: `🎭 Retourner face visible — ${manaTxt(mm[2])}`,
        fn: () => { const chk = R().specialCheck(shim(), PID, id, 'unmorph'); if (!chk.ok) { toast(chk.why); return; } act({ type: 'special', id, kind: 'unmorph' }); } }];
    }
    const inf = R().info(DB, c); const items = [];
    if (!c.tapped && (R().manaUnits(shim(), c) || (R().grantedMana && R().grantedMana(shim(), c)))) items.push({ label: 'Engager pour du mana', html: `💧 Engager pour du mana`, fn: () => tapForMana(id, menuPos.x, menuPos.y), mana: true });
    const crew = inf.rmods.find((m) => m.k === 'crew');
    if (crew && !c.crewed) items.push({ label: `🚗 Piloter (équipage ${crew.n})`, fn: () => { const chk = R().specialCheck(shim(), PID, id, 'crew'); if (!chk.ok) { toast(chk.why); return; } act({ type: 'special', id, kind: 'crew' }); } });
    { const dd = DB[c.key] || {}; if (c.prepared && dd.layout === 'prepare' && dd.faces && dd.faces[1]) items.push({ label: `✨ Lancer une copie de « ${dd.faces[1].name} » (${dd.faces[1].cost || ''})`, fn: () => { let x = 0; if (/\{X\}/.test(dd.faces[1].cost || '')) { x = askNum('Valeur de X ?', 1); if (x == null) return; } const chk = R().specialCheck(shim(), PID, id, 'prep', x); if (!chk.ok) { toast(chk.why); return; } act({ type: 'special', id, kind: 'prep', x }); } }); }
    { const dd = DB[c.key] || {}; if (c.doors && dd.faces) [0, 1].forEach((i) => { if (!c.doors[i] && dd.faces[i]) items.push({ label: `🚪 Déverrouiller « ${dd.faces[i].name} » (${dd.faces[i].cost || ''})`, fn: () => { const chk = R().specialCheck(shim(), PID, id, 'unlock' + i); if (!chk.ok) { toast(chk.why); return; } act({ type: 'special', id, kind: 'unlock' + i }); } }); }); }
    if (inf.rmods.some((m) => m.k === 'station')) items.push({ label: `🛸 Station (engager une autre créature : marqueurs charge = sa force ; ${(c.counters && c.counters.charge) || 0} actuellement)`, fn: () => { const chk = R().specialCheck(shim(), PID, id, 'station'); if (!chk.ok) { toast(chk.why); return; } act({ type: 'special', id, kind: 'station' }); } });
    inf.acts.forEach((ab, idx) => {
      if (ab.mana && ab.cost.replace(/\s/g, '') === '{T}' && !/^choose a color/i.test(ab.effect)) return; // déjà couvert par « Engager pour du mana »
      const eff = ab.effect.replace(/CARDNAME/g, '~'); const short = eff.length > 90 ? eff.slice(0, 88) + '…' : eff;
      const ok = R().activateCheck(shim(), PID, id, idx, {}).ok;
      items.push({ label: `${ab.cost} : ${short}`, html: `⚡ ${manaTxt(ab.cost.replace(/CARDNAME/g, '~'))} : ${manaTxt(short)}`, cls: ok ? '' : 'dim', fn: () => activateAb(id, idx) });
    });
    return items;
  }
  // ── Corrections manuelles (menu appui long / clic droit) ─────────────────────────
  // Toutes passent par `actM` : elles sont signalées à tous et annulables (↩).
  function corrPTAsk(id) {
    const r = prompt('Force / endurance à appliquer (ex. : 5/5) ?', '1/1');
    const m = r && r.match(/(\d+)\s*\/\s*(\d+)/); if (!m) return;
    showMenu(menuPos.x, menuPos.y, [
      { title: `Régler ${m[1]}/${m[2]}` },
      { label: 'Jusqu’à la fin du tour', fn: () => actM({ type: 'corrPT', id, p: +m[1], t: +m[2] }) },
      { label: 'De façon durable (valeur de base)', fn: () => actM({ type: 'corrPT', id, p: +m[1], t: +m[2], perm: true }) },
    ], true, 700);
  }
  const CORR_KW_LIST = ['flying', 'reach', 'trample', 'haste', 'vigilance', 'indestructible', 'hexproof', 'deathtouch', 'lifelink', 'first strike', 'double strike', 'menace', 'ward', 'shroud', 'flash', 'defender', 'unblockable'];
  function kwMenu(id) {
    const c = V.cards[id]; if (!c) return;
    const have = Object.assign({}, c.permKw || {}, c.kwTemp || {});
    const FR = (k) => ((R() && R().KW_FR) || {})[k] || k;
    const items = [{ title: 'Mots-clés — jusqu’à la fin du tour' }];
    for (const k of CORR_KW_LIST) items.push({ label: `${have[k] ? '✓ ' : ''}${FR(k)}`, fn: () => actM({ type: 'corrKw', id, k, on: !have[k] }) });
    items.push('-', { title: 'Durable (ne s’efface pas en fin de tour)' });
    for (const k of ['flying', 'trample', 'haste', 'indestructible', 'hexproof', 'deathtouch', 'lifelink']) items.push({ label: `✓✓ ${FR(k)}`, fn: () => actM({ type: 'corrKw', id, k, on: true, perm: true }) });
    items.push('-', { label: 'Tout retirer (mots-clés manuels)', fn: () => actM({ type: 'corrKwClear', id }) });
    showMenu(menuPos.x, menuPos.y, items, true, 700);
  }
  function animAsk(id) {
    const r = prompt('Nouveaux types (ex. : Artifact Creature — Golem 3/3) ?', 'Creature 3/3');
    if (!r) return;
    const m = r.match(/(\d+)\s*\/\s*(\d+)/);
    const types = r.replace(/\s*\d+\s*\/\s*\d+\s*/, ' ').trim();
    if (!types) return;
    actM({ type: 'corrAnim', id, types, p: m ? +m[1] : null, t: m ? +m[2] : null });
  }
  function counterNAsk(id) {
    const k = prompt('Quel marqueur ? (+1/+1, -1/-1, loyalty, charge, time…)', '+1/+1'); if (!k) return;
    const n = askNum('Combien en ajouter ? (négatif pour en retirer)', 1);
    if (n == null) return;
    actM({ type: 'corrCounterN', id, k: k.trim(), n });
  }
  function replaceAsk(id) {
    const q = prompt('Nom de la carte qui doit remplacer celle-ci ?');
    if (!q || !q.trim()) return;
    toast('Recherche de la carte…');
    MT.Deck.resolve([{ n: 1, name: q.trim(), cmd: false }], () => {}).then((res) => {
      const e = res && res.cards && res.cards[0]; if (!e) { toast('Carte introuvable.'); return; }
      actM({ type: 'corrReplace', id, key: e.key, data: (res.db || {})[e.key] });
    }).catch(() => toast('Recherche impossible (connexion ?).'));
  }
  function stackMenu(sid) {
    const it = (V.stack || []).find((x) => x.sid === sid); if (!it) return [];
    return [{ title: cname(it.key) + ' (pile)' }, ...corr([
      { label: '▶ Faire résoudre maintenant', fn: () => actM({ type: 'stackOp', sid, op: 'resolve' }) },
      { label: '✖ Retirer de la pile (sans effet, au cimetière)', fn: () => actM({ type: 'stackOp', sid, op: 'remove' }) },
      { label: '🚫 Contrer (au cimetière)', fn: () => actM({ type: 'stackOp', sid, op: 'counter' }) },
      { label: '🎯 Faire choisir de nouvelles cibles…', fn: () => actM({ type: 'stackOp', sid, op: 'retarget', pid: PID }) },
      { label: '👥 Copier le sort', fn: () => actM({ type: 'stackOp', sid, op: 'copy' }) },
    ])];
  }
  // `surPlateau` : clic droit sur le plateau d'un AUTRE joueur — pas de PV ni de poison dans ce menu,
  // mais la meule (la correction des PV se fait par son bandeau).
  function playerMenu(pid, surPlateau) {
    const q = V.players[pid]; if (!q) return [];
    const num = (titre, def, fn) => ({ label: titre, fn: () => { const n = askNum(titre, def); if (n != null) fn(n); } });
    const items = [{ title: q.name }];
    if (!surPlateau) items.push(num('❤ Points de vie ?', q.life, (n) => actM({ type: 'setPLife', pid, n })));
    if (surPlateau) items.push({ label: '🪦 Meuler des cartes…', fn: () => { const n = askNum(`Combien de cartes meuler à ${q.name} ?`, 1); if (n) actM({ type: 'mill', pid, n }); } });
    items.push('-', ...playerStatusItems(pid));
    items.push('-', { label: q.lost ? '↩ Remettre en jeu' : '🏳 Déclarer perdant', fn: () => actM({ type: 'setLost', pid, on: !q.lost }) });
    return [{ title: q.name }, ...corr(items.slice(1))];
  }
  // Rapport de bug : état + dernières lignes du journal, copié dans le presse-papier
  function bugReport() {
    const lignes = (V.log || []).slice(-8).map((x) => `- ${String(x.msg || '').replace(/§\d/g, '…')}`);
    const t = V.turn ? `tour ${V.turn.n}, étape ${V.turn.step}, joueur ${(V.players[V.turn.pid] || {}).name || '?'}` : 'hors tour';
    const txt = [`Bug Magic entre amis — ${new Date().toLocaleString('fr-FR')}`,
      `version ${document.querySelector('link[href*="style.css"]') ? (document.querySelector('link[href*="style.css"]').href.split('v=')[1] || '?') : '?'}`,
      `partie ${V.code || '?'} · ${t} · mode ${V.mode || '?'}`,
      `joueurs : ${(V.order || []).map((q) => `${V.players[q].name} (${V.players[q].life} PV)`).join(', ')}`,
      '', 'Dernières actions :', ...lignes, '', `carte : ${(window.__corrBugCarte || 'aucune')}`].join('\n');
    const done = () => toast('Rapport copié : colle-le dans Discord.');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, () => toast(txt.slice(0, 120)));
    else { try { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); done(); } catch (e) { toast('Copie impossible.'); } }
  }
  function cardMenu(id, direct) {
    const c = V.cards[id]; const loc = locate(id); if (!c || !loc) return null;
    const mine = c.ctrl === PID || c.owner === PID;
    const d = DB[c.key];
    try { window.__corrBugCarte = (DB[c.key] || {}).name || c.key; } catch (e) {}
    const head = [{ title: c.hidden ? 'Carte cachée' : cname(c.key) }];
    if (!c.hidden && d) {
      const kw = Object.keys(R().kwOf(shim(), c)).map((k) => R().KW_FR[k]).filter(Boolean);
      if (kw.length) head.push({ title: kw.join(', ') });
    }
    const isLand = d && /\bLand\b/.test(d.type || '');
    const castItem = (label, extra) => ({ label, fn: () => tryCast(id, extra) });
    const artItem = c.owner === PID && !c.hidden && d && !/^tok:/.test(c.key) ? { label: '🎨 Changer l’illustration…', fn: () => openArts(c.key, null, contexteDeckArt()) } : null;
    const man = [], rest = [];
    const hosts = ((V.players[PID] || {}).zones.battlefield || []).map((hid) => V.cards[hid]).filter((x) => x && !x.phased).slice(0, 14);
    const linkItem = hosts.length && loc.zone !== 'battlefield' ? { label: '📥 Exiler sous un de mes permanents…', fn: () => {
      setTimeout(() => showMenu(menuPos.x, menuPos.y, [{ title: 'Sous quel permanent ?' }, ...hosts.map((h) => ({ label: cname(h.key), fn: () => actM({ type: 'corrLink', id, host: h.id }) }))], true, 700), 0);
    } } : null;
    const moveCorr = () => {
      const mv = moveItems(id, loc.zone === 'library' ? null : loc.zone, c.owner || PID);
      return loc.zone === 'library' ? mv.filter((m) => m === '-' || !(m.label.includes('Dessus') && loc.i === 0)) : mv;
    };
    if (artItem) man.push(artItem);
    if (loc.zone === 'battlefield') {
      // Les capacités se jouent au clic gauche ; le clic droit est réservé aux corrections.
      if (mine) {
        const mm = c.faceDown && d && /^(Morph|Megamorph|Disguise) ((?:\{[^}]+\})+)/m.exec(d.text || '');
        if (mm) man.push({ label: `🎭 Retourner face visible (${mm[1]} ${mm[2]})`, fn: () => act({ type: 'special', id, kind: 'unmorph' }) });
      }
      man.push({ label: c.tapped ? 'Dégager' : 'Engager', fn: () => act({ type: 'tap', id }) });
      man.push({ label: c.faceDown ? 'Retourner face visible' : 'Retourner face cachée', fn: () => act({ type: 'faceDown', id }) });
      if (d && backOf(d)) man.push({ label: 'Transformer (autre face)', fn: () => act({ type: 'transform', id }) });
      man.push('-');
      for (const [k, l] of [['+1/+1', '+1/+1'], ['-1/-1', '−1/−1'], ['loyauté', 'Loyauté'], ['charge', 'Charge']]) {
        man.push({ label: l, row: [{ label: '−', fn: () => act({ type: 'counter', id, k, d: -1 }) }, { label: '+', fn: () => act({ type: 'counter', id, k, d: 1 }) }] });
      }
      man.push({ label: 'Autre marqueur…', fn: () => { const k = prompt('Nom du marqueur ?', ''); if (k) act({ type: 'counter', id, k: k.trim().slice(0, 20), d: 1 }); } });
      man.push({ label: 'Infliger des blessures…', fn: () => { const n = askNum('Combien de blessures ?', 1); if (n) act({ type: 'damageCard', id, n }); } });
      man.push({ label: '+X/+X jusqu’à la fin du tour…', fn: () => {
        const r = prompt('Bonus (ex. : +2/+2 ou -1/-1) ?', '+1/+1'); const m2 = r && r.match(/([+-]?\d+)\s*\/\s*([+-]?\d+)/);
        if (m2) act({ type: 'pump', id, p: +m2[1], t: +m2[2] });
      } });
      man.push({ label: '⚖ Régler la force / endurance…', fn: () => corrPTAsk(id) });
      man.push({ label: '🏷 Mots-clés (ajouter / retirer)…', fn: () => kwMenu(id) });
      man.push({ label: '🧩 Animer / changer les types…', fn: () => animAsk(id) });
      man.push({ label: '🔢 Poser N marqueurs…', fn: () => counterNAsk(id) });
      man.push({ label: c.phased ? '↩ Revenir du phasage' : '👻 Phaser hors du jeu', fn: () => actM({ type: 'corrPhase', id }) });
      if (V.combat) man.push({ label: '🚪 Retirer du combat (blessures effacées)', fn: () => actM({ type: 'corrUncombat', id }) });
      man.push({ label: '⏳ Exiler avec des marqueurs temps…', fn: () => { const n = askNum('Combien de marqueurs temps ?', 3); if (n) actM({ type: 'corrExileTemps', id, n }); } });
      man.push({ label: '🔁 Remplacer par une autre carte…', fn: () => replaceAsk(id) });
      man.push('-', ...moveCorr(), '-');
      man.push({ label: 'Créer une copie (jeton)', fn: () => act({ type: 'clone', id }) });
      if (c.ctrl !== PID) man.push({ label: 'Prendre le contrôle', fn: () => act({ type: 'control', id, to: PID }) });
      for (const q of V.order) if (q !== c.ctrl && q !== PID) man.push({ label: `Donner le contrôle à ${V.players[q].name}`, fn: () => act({ type: 'control', id, to: q }) });
      return finishCardMenu(head, man, rest, direct);
    }
    // Cartes hors du champ de bataille : corrections d'abord, puis les actions normales
    man.push({ label: '🔁 Remplacer par une autre carte…', fn: () => replaceAsk(id) });
    man.push('-', ...moveCorr());
    if (linkItem) man.push('-', linkItem);
    // Cartes jouables hors de la main (flashback, aventure, exil « vous pouvez la jouer », évasion…)
    const alt = loc.zone !== 'hand' ? altOf(id) : null;
    if (alt) for (const w of alt.ways) rest.push(w.special ? { label: `⚱ ${{ unearth: 'Exhumer', embalm: 'Embaumer', eternalize: 'Éterniser' }[w.alt] || w.alt} (${w.cost || ''})`, fn: () => act({ type: 'special', id, kind: w.alt }) }
      : castItem(`${ALT_IC[alt.zone] || '▶'} ${R().info(DB, c).type && /\bLand\b/.test(R().info(DB, c).type) && !/Creature/.test(R().info(DB, c).type) ? 'Jouer' : 'Lancer'} ${w.via}`, { alt: w.alt, half: w.half }));
    if (!mine) return finishCardMenu(head, man, rest, direct);
    // Options hors règles, regroupées (pour les effets que le moteur ne reconnaît pas)
    const overrideItem = (withBf) => ({ label: '✨ Autre effet de carte…', fn: () => {
      const sub = [{ title: 'Effet de carte non reconnu (signalé à tous)' }];
      sub.push({ label: isLand ? 'Jouer ce terrain malgré la limite / le moment' : 'Lancer en ignorant le moment / la zone', fn: asManual(() => tryCast(id, { force: true, manual: true })) });
      if (!isLand) sub.push({ label: 'Lancer sans payer son coût', fn: asManual(() => tryCast(id, { force: true, free: true, manual: true })) });
      if (withBf) sub.push({ label: 'Mettre directement sur le champ de bataille', fn: () => actM({ type: 'move', id, to: { zone: 'battlefield', pid: PID } }) });
      sub.push({ label: 'Jouer face cachée', fn: () => actM({ type: 'move', id, to: { zone: 'battlefield', pid: PID, faceDown: true } }) });
      setTimeout(() => showMenu(menuPos.x, menuPos.y, sub, true, 700), 0);
    } });
    const normal = R().castCheck(shim(), PID, id, {});
    // Cartes doubles (« Dusk // Dawn ») : une ligne par moitié ; aftermath : la 2e moitié depuis le cimetière.
    const split = d && d.faces && d.faces.length > 1 && ['split', 'aftermath'].includes(d.layout) ? d.faces.map((f) => f.nameFr || f.name) : null;
    // Aventure : « Lancer la créature » / « Lancer l'aventure » depuis la main.
    if (d && d.layout === 'adventure' && d.faces && loc.zone === 'hand') {
      rest.push(castItem(`Lancer « ${d.faces[0].nameFr || d.faces[0].name} » (créature)`, { half: 0 }));
      rest.push(castItem(`🗺 Lancer l’aventure « ${d.faces[1].nameFr || d.faces[1].name} » ${d.faces[1].cost || ''}`, { half: 1 }));
    }
    // Commander ninjutsu (Yuriko) : aussi depuis la zone de commandement
    if (loc.zone === 'command' && d) for (const m of R().info(DB, c).rmods) if (m.k === 'ninjutsu' && m.cmd) rest.push({ label: `🥷 Ninjutsu de commandant ${m.cost} : renvoyer un attaquant non bloqué, ce commandant arrive engagé et attaquant`, fn: () => act({ type: 'special', id, kind: 'ninjutsu' }) });
    // Prédire / préparer depuis la main
    if (loc.zone === 'hand' && d) for (const m of R().info(DB, c).rmods) {
      if (m.k === 'ninjutsu') rest.push({ label: `🥷 Ninjutsu ${m.cost} : renvoyer un attaquant non bloqué, cette carte arrive engagée et attaquante`, fn: () => act({ type: 'special', id, kind: 'ninjutsu' }) });
      if (m.k === 'foretell') rest.push({ label: `🔮 Prédire (payer {2}, lancer plus tard pour ${m.cost})`, fn: () => act({ type: 'special', id, kind: 'foretell' }) });
      if (m.k === 'cycling') rest.push({ label: `♻ ${m.find ? 'Recycler (' + m.find + ')' : 'Recycler'} ${m.cost} : défausser${m.find ? ', chercher une carte « ' + m.find + ' »' : ' et piocher'}`, fn: () => act({ type: 'special', id, kind: 'cycling' }) });
      if (m.k === 'transmute') rest.push({ label: `⚗ Transmuter ${m.cost} : défausser, chercher une carte de même valeur de mana`, fn: () => act({ type: 'special', id, kind: 'transmute' }) });
      if (m.k === 'reinforce') rest.push({ label: `🛡 Renfort ${m.n} ${m.cost} : défausser, ${m.n} marqueur(s) +1/+1 sur une créature ciblée`, fn: () => act({ type: 'special', id, kind: 'reinforce' }) });
      if (m.k === 'suspend') rest.push({ label: `⏳ Suspendre ${m.cost} (${m.n} marqueur(s) temps, lancée gratuitement au dernier)`, fn: () => act({ type: 'special', id, kind: 'suspend' }) });
      if (m.k === 'plot') rest.push({ label: `📜 Préparer (plot ${m.cost}, lancer gratuitement à un prochain tour)`, fn: () => act({ type: 'special', id, kind: 'plot' }) });
    }
    // Coûts alternatifs (Force of Will, Snuff Out, Évocation…) : une ligne par carte à exiler / renvoyer
    if (loc.zone === 'hand' && d) R().handAlts(shim(), PID, c).forEach((h, k) => {
      const base = (h.evoke ? '🌀 Évoquer' : '✨ Lancer sans son coût de mana') + (h.cost ? ' ' + h.cost : '') + (h.life ? ` (${h.life} PV)` : '');
      if (!h.pick) { rest.push(castItem(base, { hAlt: k })); return; }
      for (const x of h.cands.slice(0, 12)) rest.push(castItem(`${base} — ${{ exile: 'exiler', mutate: 'sur', sac: 'sacrifier' }[h.pick] || 'renvoyer'} ${cname(V.cards[x].key)}`, { hAlt: k, pick: x }));
      if (!h.cands.length) rest.push({ label: base + ' — ' + h.why, fn: () => toast(h.why) });
    });
    // Canalisation (Boseiju, Otawara…) : capacité « Discard CARDNAME » activée depuis la main.
    if (loc.zone === 'graveyard' && d && c.owner === PID) R().info(DB, c).acts.forEach((ab, idx) => {
      if (!/\b(?:Exile|Return) (?:CARDNAME|this card|~) from your graveyard\b/i.test(ab.cost + ' ' + ab.effect)) return;
      const lbl = `⚡ ${ab.cost} : ${ab.effect}`.replace(/CARDNAME/g, '~'); rest.push({ label: lbl.length > 70 ? lbl.slice(0, 68) + '…' : lbl, fn: () => activateAb(id, idx) });
    });
    if (loc.zone === 'exile' && d && c.owner === PID) R().info(DB, c).acts.forEach((ab, idx) => {
      if (ab.zone !== 'exile') return;
      const lbl = `⚡ ${ab.cost} : ${ab.effect}`.replace(/CARDNAME/g, '~'); rest.push({ label: lbl.length > 70 ? lbl.slice(0, 68) + '…' : lbl, fn: () => activateAb(id, idx) });
    });
    if (loc.zone === 'hand' && d) R().info(DB, c).acts.forEach((ab, idx) => {
      if (!/discard CARDNAME/i.test(ab.cost) && !/exile CARDNAME from your hand/i.test(ab.cost)) return;
      const lbl = `⚡ ${ab.cost.replace(/^Channel/, 'Canalisation').replace(/Discard CARDNAME/i, 'défausser ~').replace(/Exile CARDNAME from your hand/i, 'exiler ~ de la main')} : ${ab.effect.replace(/CARDNAME/g, '~')}`;
      rest.push({ label: lbl.length > 70 ? lbl.slice(0, 68) + '…' : lbl, fn: () => activateAb(id, idx) });
    });
    if (split && (loc.zone === 'hand' || loc.zone === 'graveyard')) {
      const halves = d.layout === 'aftermath' ? (loc.zone === 'hand' ? [0] : [1]) : loc.zone === 'hand' ? [0, 1] : [];
      for (const h of halves) rest.push(castItem(`Lancer « ${split[h]} »${loc.zone === 'graveyard' ? ' depuis le cimetière (aftermath)' : ''}`, { half: h }));
      if (loc.zone === 'hand') {
        rest.push(overrideItem(true));
        rest.push({ label: 'Révéler à tous', fn: () => act({ type: 'reveal', id }) });
        return finishCardMenu(head, man, rest, direct);
      }
    }
    if (loc.zone === 'hand') {
      rest.push(castItem(isLand ? 'Jouer le terrain' : 'Lancer (sur la pile)'));
      rest.push(overrideItem(true));
      rest.push({ label: 'Révéler à tous', fn: () => act({ type: 'reveal', id }) });
      return finishCardMenu(head, man, rest, direct);
    }
    if (loc.zone === 'library') {
      if (!c.hidden) rest.push({ label: 'Révéler à tous', fn: () => act({ type: 'reveal', id }) });
      if (normal.ok || !/bibliothèque/.test(normal.why || '')) rest.push(castItem(isLand ? 'Jouer ce terrain (dessus de la bibliothèque)' : 'Lancer (dessus de la bibliothèque)'));
      rest.push(overrideItem(true));
      return finishCardMenu(head, man, rest, direct);
    }
    if (loc.zone === 'command') rest.push(castItem(`Lancer le commandant${c.casts ? ' (taxe +' + 2 * c.casts + ')' : ''}`));
    else if (loc.zone === 'graveyard' && !split && !alt && (normal.ok || !/cimetière/.test(normal.why || ''))) {
      const fb = R().info(DB, c).rmods.find((m) => m.k === 'flashback');
      rest.push(castItem(fb ? `Lancer avec flashback ${fb.cost}` : isLand ? 'Jouer ce terrain depuis le cimetière' : 'Lancer depuis le cimetière'));
    }
    rest.push(overrideItem(loc.zone !== 'command'));
    return finishCardMenu(head, man, rest, direct);
  }
  function finishCardMenu(head, man, rest, direct) {
    const c = man.length ? corr(man, direct) : [];
    return [...head, ...c, ...(c.length && rest.length ? ['-'] : []), ...rest];
  }
  // Regroupe des manipulations libres sous « ✋ Correction manuelle » ; elles sont signalées à tous.
  function corr(list, direct) {
    const wrap = (it) => (it === '-' || it.title ? it : Object.assign({}, it, it.fn ? { fn: asManual(it.fn) } : {}, it.row ? { row: it.row.map(wrap) } : {}));
    const w = list.map(wrap);
    if (direct) return w; // bouton « ✋ Corrections » de la carte agrandie (appui tactile) : la liste tout de suite
    return [{ label: '✋ Correction manuelle…', fn: () => setTimeout(() => showMenu(menuPos.x, menuPos.y, [{ title: 'Correction manuelle (signalée à tous)' }, ...w], true, 700), 0) }];
  }

  function libraryMenu() {
    // Clic droit sur MA bibliothèque : d'abord la correction manuelle, puis la consultation du deck.
    return [{ title: 'Ma bibliothèque' }, ...corr([
      { label: 'Piocher une carte (effet de carte)', fn: () => act({ type: 'draw', n: 1 }) },
      { label: 'Piocher X cartes (effet de carte)…', fn: () => { const n = askNum('Combien de cartes ?', 2); if (n) act({ type: 'draw', n }); } },
      { label: 'Mélanger', fn: () => act({ type: 'shuffle' }) },
      '-',
      { label: 'Regarder les X du dessus…', fn: () => { const n = askNum('Combien de cartes regarder ?', 3); if (n) { act({ type: 'peek', n }); openModal({ type: 'library' }); } } },
      { label: 'Chercher dans la bibliothèque', fn: () => { act({ type: 'search' }); openModal({ type: 'library' }); } },
      { label: 'Révéler la carte du dessus', fn: () => act({ type: 'revealTop' }) },
      { label: 'Meuler X cartes…', fn: () => { const n = askNum('Combien de cartes mettre au cimetière ?', 1); if (n) act({ type: 'mill', n }); } },
    ]), '-', { label: '📋 Voir la liste de mon deck (cartes restantes)', fn: () => openModal({ type: 'myDeck', static: true }) }];
  }

  // Rangement automatique : créatures devant (en haut), artefacts / enchantements / autres au milieu, terrains au fond (en bas).
  function arrangeBoard(bfEl) {
    const r = bfEl.getBoundingClientRect();
    const sample = bfEl.querySelector('.card');
    const cw = (sample ? sample.offsetWidth : 70) / r.width, ch = (sample ? sample.offsetHeight : 98) / r.height;
    act({ type: 'arrange', cw, ch, rows: +bfEl.dataset.rows || 3, touch: PHONE });
  }
  // Clic droit / appui long sur « ↶ Annuler » en jeu : menu pour annuler la dernière action ou
  // rejouer tout le tour depuis le début (l'état restauré est celui d'après dégagement et pioche).
  let undoLpAt = 0;
  function undoMenu() {
    const n = (V && V.undoN) | 0;
    return [
      { title: '↶ Annuler' },
      { label: 'Annuler la dernière action', fn: () => act({ type: 'undo' }) },
      { label: n ? `⏮ Rejouer mon tour depuis le début (${n} action${n > 1 ? 's' : ''})` : '⏮ Rejouer mon tour depuis le début', fn: () => act({ type: 'undoTurn' }) },
    ];
  }
  document.addEventListener('contextmenu', (e) => {
    const h = document.getElementById('home');
    const surConnexion = !!(h && !h.hidden);
    if (!surConnexion && e.target.closest('input, textarea, [contenteditable="true"]')) return;
    e.preventDefault();
    if (!V || V.phase !== 'game') return;
    // « Annuler » : le menu de l'annulation (dernière action / tout le tour)
    if (e.target.closest('[data-top="undo"]')) { showMenu(e.clientX, e.clientY, undoMenu(), true, 900); return; }
    const ctr = e.target.closest('.ctr');
    if (ctr) { if (!ctr.dataset.ctr) return; actM({ type: 'counter', id: ctr.closest('.card').dataset.id, k: ctr.dataset.ctr, d: -1 }); return; }
    const pcc = e.target.closest('[data-pc]');
    if (pcc) { const k = pcc.dataset.pc; actM(k === 'poison' ? { type: 'poison', pid: pcc.dataset.pid, d: -1 } : { type: 'pctr', pid: pcc.dataset.pid, k, d: -1 }); return; }
    if (e.target.closest('[data-cmdc]')) return; // les blessures se règlent par le clic droit sur le bandeau
    // Un sort sur la pile : résolution, retrait, contresort, nouvelles cibles, copie
    const si = e.target.closest('.sitem[data-sid]');
    if (si) { showMenu(e.clientX, e.clientY, stackMenu(si.dataset.sid), true, 900); return; }
    const card = e.target.closest('.card[data-id]');
    const zoneEl = e.target.closest('[data-zone]');
    if (card && !(zoneEl && ['library', 'graveyard', 'exile'].includes(zoneEl.dataset.zone) && !card.closest('#modal'))) {
      // Clic droit : le menu de la carte commence par « ✋ Correction manuelle… » (le bouton tactile
      // « Corrections » de la carte agrandie, lui, ouvre directement la liste via __corrDirect).
      const dansLibPeek = !!(modal && modal.type === 'library' && card.closest('#libGrid') && !card.closest('.grid.search'));
      const items = cardMenu(card.dataset.id, !!window.__corrDirect || dansLibPeek); if (items) showMenu(e.clientX, e.clientY, items, true, 900); window.__corrDirect = false; return;
    }
    if (zoneEl && zoneEl.dataset.zone === 'library') {
      const q = zoneEl.dataset.pid; const qp = V.players[q] || {};
      if (q === PID) { showMenu(e.clientX, e.clientY, libraryMenu(), true, 900); return; }
      showMenu(e.clientX, e.clientY, [{ title: 'Bibliothèque de ' + qp.name }, ...corr([
        { label: 'Meuler X cartes…', fn: () => { const n = askNum(`Combien de cartes meuler à ${qp.name} ?`, 1); if (n) actM({ type: 'mill', pid: q, n }); } },
        { label: '🔀 Mélanger sa bibliothèque', fn: () => actM({ type: 'corrShuffle', pid: q }) },
        { label: '👁 Révéler le dessus à tous', fn: () => actM({ type: 'corrRevealTop', pid: q }) },
        { label: '🃏 Lui faire piocher X cartes…', fn: () => { const n = askNum(`Combien de cartes piocher à ${qp.name} ?`, 1); if (n) actM({ type: 'corrDraw', pid: q, n }); } },
      ])], true, 900);
      return;
    }
    if (zoneEl && (zoneEl.dataset.zone === 'graveyard' || zoneEl.dataset.zone === 'exile')) {
      const z = zoneEl.dataset.zone, q = zoneEl.dataset.pid, qp = V.players[q] || {};
      const zName = z === 'graveyard' ? 'Cimetière' : 'Exil';
      const corrList = [{ label: '👁 Ouvrir la zone et choisir une carte', fn: () => openModal({ type: 'zone', pid: q, zone: z }) }];
      if (z === 'graveyard') {
        corrList.push({ label: '🌀 Tout exiler (vider le cimetière dans l’exil)', fn: () => actM({ type: 'corrZoneMove', pid: q, zone: 'graveyard', to: 'exile' }) });
        corrList.push({ label: '📚 Mélanger tout le cimetière dans la bibliothèque', fn: () => actM({ type: 'corrZoneMove', pid: q, zone: 'graveyard', to: 'library' }) });
      } else {
        corrList.push({ label: '📚 Tout renvoyer dans les bibliothèques (mélangé)', fn: () => actM({ type: 'corrZoneMove', pid: q, zone: 'exile', to: 'library' }) });
        corrList.push({ label: '🪦 Tout déplacer dans les cimetières', fn: () => actM({ type: 'corrZoneMove', pid: q, zone: 'exile', to: 'graveyard' }) });
      }
      showMenu(e.clientX, e.clientY, [{ title: zName + (q === PID ? '' : ' de ' + qp.name) }, ...corr(corrList)], true, 900);
      return;
    }
    if (zoneEl && zoneEl.dataset.zone === 'battlefield') {
      const r = zoneEl.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      const q = zoneEl.dataset.pid, qp = V.players[q] || {}, mineBf = q === PID;
      const boardCorr = [];
      if (mineBf) {
        boardCorr.push({ label: '🪙 Créer un jeton… (manuel)', fn: () => openModal({ type: 'tokens', static: true, x, y, pid: q }) });
        boardCorr.push({ label: 'Dégager tous mes permanents', fn: () => act({ type: 'untapAll' }) });
        boardCorr.push({ label: 'Engager tous mes permanents', fn: () => actM({ type: 'corrTapAll', pid: q, v: true }) });
      } else {
        boardCorr.push({ label: `🪙 Créer un jeton sur le plateau de ${qp.name}…`, fn: () => openModal({ type: 'tokens', static: true, x, y, pid: q }) });
        boardCorr.push({ label: 'Dégager tous ses permanents', fn: () => actM({ type: 'untapAll', pid: q }) });
        boardCorr.push({ label: 'Engager tous ses permanents', fn: () => actM({ type: 'corrTapAll', pid: q, v: true }) });
      }
      if (mineBf) {
        boardCorr.push('-');
        boardCorr.push({ label: 'Lancer un dé…', fn: () => { const n = askNum('Nombre de faces ?', 20); if (n) act({ type: 'roll', sides: n }); } });
        boardCorr.push({ label: 'Lancer une pièce', fn: () => act({ type: 'coin' }) });
      }
      boardCorr.push('-');
      boardCorr.push({ label: '🧽 Nettoyer les effets temporaires', fn: () => actM({ type: 'cleanTemp' }) });
      boardCorr.push('-');
      boardCorr.push({ label: '➡ Forcer l’étape suivante', fn: () => act({ type: 'forceStep', step: 'next' }) });
      boardCorr.push({ label: '⚔ Refaire la phase de combat', fn: () => act({ type: 'forceStep', step: 'bcombat', resetCombat: true }) });
      showMenu(e.clientX, e.clientY, [{ title: mineBf ? 'Mon champ de bataille' : 'Plateau de ' + qp.name }, ...corr(boardCorr)], true, 900);
      return;
    }
    // Panneau d'un joueur : PV, marqueurs, statuts de partie
    const pdEl = e.target.closest('[data-pid]');
    if (pdEl && V.players[pdEl.dataset.pid]) {
      const q2 = pdEl.dataset.pid;
      showMenu(e.clientX, e.clientY, playerMenu(q2, !!pdEl.closest('.board') && q2 !== PID), true, 900); return;
    }
  });

  // ---------- Fenêtres ----------
  const ZT = { graveyard: 'Cimetière', exile: 'Exil', command: 'Zone de commandement', hand: 'Main' };
  // iOS garde le zoom de page après le focus d'un champ : toute fenêtre s'ouvrait alors « en zoom »
  // (la liste de recherche d'un tutor notamment). On remet l'échelle à 1 à chaque ouverture, puis on
  // rend la main au pincement. Le procédé tient au changement du meta viewport lui-même.
  // iOS agrandit la page quand un champ de saisie prend le focus, et l'échelle reste après la fermeture
  // de la fenêtre. Le retour à 1 n'est pris en compte qu'une fois le clavier refermé : on retente.
  let dernierResetZoom = 0;
  // Sur iPhone en partie, `fitPhone` élargit la vue à ~1390 px (le navigateur réduit la page à l'écran) :
  // c'est ce qui donne la bonne échelle. Réécrire la balise viewport en `device-width` ici cassait
  // cette mise à l'échelle : la page restait agrandie et coupée à droite après la liste du deck, et
  // seul un changement d'étape (qui repasse par `show` → `fitPhone`) la remettait d'aplomb.
  // On se contente donc de redemander la vue prévue par `fitPhone`.
  function resetPageZoom() {
    dernierResetZoom = Date.now();
    try { fitPhone(); } catch (e) { /* ignore */ }
  }
  // iOS referme le clavier en différé : remettre l'échelle juste après la fermeture de la fenêtre était
  // trop tôt (la même remise à 1 par le bouton des options, plus tard, fonctionne). On surveille donc
  // l'échelle quelques secondes et on remet à 1 dès qu'elle est agrandie.
  let veilleZoom = null;
  function veillerZoom(ms) {
    clearInterval(veilleZoom);
    const fin = Date.now() + (ms || 4000);
    veilleZoom = setInterval(() => {
      const vv = window.visualViewport;
      if (Date.now() > fin) { clearInterval(veilleZoom); veilleZoom = null; return; }
      if (vv && vv.scale > 1.01 && Date.now() - dernierResetZoom > 900) resetPageZoom();
    }, 250);
  }
  function openModal(m) {
    modal = m; $('#modalWrap').hidden = false;
    // iPhone/iPad (petit écran physique) : pas de zoom de page qui traîne d'un champ à l'autre.
    if (Math.min(screen.width, screen.height) <= 640) resetPageZoom();
    renderModal(true);
  }
  // Fermeture sans action (fin de recherche, carte choisie, etc.) : même nettoyage que closeModal
  // pour qu'iOS rende le focus, referme le clavier et remette l'échelle de la page.
  function fermerModalSansAction() {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    modal = null; $('#modalWrap').hidden = true; $('#modal').innerHTML = '';
    requestAnimationFrame(() => {
      if (modal) return; // une autre fenêtre s'est rouverte entre-temps : ne pas lui couper l'herbe sous le pied
      resetPageZoom(); veillerZoom(4000); window.scrollTo(0, 0);
      fitZones(); fitBoards(); drawArrows();
    });
  }
  function closeModal() {
    // Un rapport ouvert depuis la consultation d'un deck : on revient au deck en fermant
    if (modal && modal.from) { const back = modal.from; modal = null; $('#modal').innerHTML = ''; openModal(back); return; }
    if (modal && modal.type === 'library') {
      const shuffle = $('#shuffleOnClose') && $('#shuffleOnClose').checked;
      act({ type: 'endLook', shuffle });
    }
    // Le champ de recherche gardait le focus après la fermeture : iOS restait zoomé sur lui.
    fermerModalSansAction();
  }
  $('#modalWrap').addEventListener('pointerdown', (e) => { if (e.target.id === 'modalWrap') { if (modal && modal.type === 'cardsChoice') return; closeModal(); } });
  $('#modal').addEventListener('click', (e) => {
    const cc = e.target.closest('[data-cmdcast]');
    if (cc) { const id = cc.dataset.cmdcast; closeModal(); if (V && V.cards[id]) { clearTimeout(cmdT); cmdT = null; tryCast(id); } return; }
    if (e.target.closest('[data-close]')) {
      if (e.target.closest('[data-reduce]') && targeting) targeting.reduced = true; // « Réduire » : on garde le ciblage en cours
      const back = modal && modal.back; closeModal(); if (back) openModal(back); return;
    }
    if (modal && modal.type === 'library') {
      const pg = e.target.closest('[data-peek-gy]');
      if (pg) { e.stopPropagation(); act({ type: 'move', id: pg.dataset.peekGy, to: { zone: 'graveyard' } }); return; }
      const pb = e.target.closest('[data-peek-bottom]');
      if (pb) { e.stopPropagation(); act({ type: 'move', id: pb.dataset.peekBottom, to: { zone: 'library', pos: 'bottom' } }); return; }
      const pn = e.target.closest('[data-peek-up], [data-peek-down]');
      if (pn && !pn.disabled) {
        const up = pn.dataset.peekUp != null, id = up ? pn.dataset.peekUp : pn.dataset.peekDown;
        const pl = me(); const lib = (pl && pl.zones && pl.zones.library) || [];
        const peeks = lib.filter((x) => ((pl.peek) || []).includes(x));
        const j = peeks.indexOf(id), other = up ? peeks[j - 1] : peeks[j + 1];
        if (j >= 0 && other) { e.stopPropagation(); act({ type: 'move', id, to: { zone: 'library', pos: lib.indexOf(other) } }); }
        return;
      }
    }
    if (modal && modal.type === 'targets') {
      e.stopPropagation();
      if (e.target.closest('[data-tgok]')) { finishTargets(true); return; }
      if (e.target.closest('[data-tgnone]')) { finishTargets(false); return; }
      const t = e.target.closest('[data-tgc]'); if (t && targeting) { toggleTarget(JSON.parse(t.dataset.tgc)); if (modal && modal.type === 'targets') renderModal(); }
      return;
    }
    if (modal && modal.type === 'cmdPick') {
      const pk = e.target.closest('[data-pk]');
      if (pk) { const k = pk.dataset.pk; if (modal.sel.has(k)) modal.sel.delete(k); else if (modal.sel.size < 2) modal.sel.add(k); else toast('2 commandants maximum.'); renderModal(); return; }
      if (e.target.closest('[data-allcards]')) { modal.all = true; renderModal(); return; }
      if (e.target.closest('[data-cmdok]')) {
        const dk = MT.Lib.get(modal.deckId); if (!dk) return;
        if (!modal.sel.size) { toast('Choisis au moins un commandant.'); return; }
        const out = [];
        const addE = (key, n, cmd) => { if (n <= 0) return; const ex = out.find((x) => x.key === key && x.cmd === cmd); if (ex) ex.n += n; else out.push({ key, n, cmd }); };
        const total = {}; dk.cards.forEach((x) => { total[x.key] = (total[x.key] || 0) + x.n; });
        for (const key of Object.keys(total)) { if (modal.sel.has(key)) { addE(key, 1, true); addE(key, total[key] - 1, false); } else addE(key, total[key], false); }
        // Nom du deck resté au nom par défaut (« Mon deck », import d'une liste de 100 cartes sans
        // commandant surligné) : on le nomme d'après le nom français du commandant choisi.
        const patch = { cards: out };
        const nmDeck = String(dk.name || '').trim();
        if (!nmDeck || /^(mon\s+)?deck$/i.test(nmDeck)) {
          const nn = nomDeckDepuisCmds(out, dk.db);
          if (nn) patch.name = nn;
        }
        const nd = MT.Lib.update(dk.id, patch);
        if (net && net.shareDecks) net.shareDecks([nd]);
        if (LS.get('mt.selDeck', null) === nd.id) pickDeck(nd);
        toast('Commandant enregistré.'); closeModal(); renderDeckList();
      }
      return;
    }
    if (modal && modal.type === 'arts') {
      const a = e.target.closest('[data-art]'); if (!a || !modal.list) return;
      const i = +a.dataset.art; const arts = LS.get('mt.arts', {});
      const p = i < 0 ? null : modal.list[i];
      const img = p ? p.img : '', imgBack = p ? (p.imgBack || '') : '';
      const deckId = modal.deckId || '';
      if (i < 0) { delete arts[modal.key]; if (net) act({ type: 'setArt', key: modal.key, img: null }); }
      else { arts[modal.key] = { img, imgBack }; if (net) act({ type: 'setArt', key: modal.key, img, imgBack }); }
      LS.set('mt.arts', arts); pushArt(modal.key, img, imgBack, deckId);
      const back = modal.back; closeModal(); if (back) openModal(back); return;
    }
    if (modal && modal.type === 'gaps') {
      const a = e.target.closest('.gap-art[data-key]');
      if (a) { openArts(a.dataset.key, { type: 'gaps', from: modal.from }, (gapReport && gapReport.deckId) || ''); return; }
      return;
    }
    if (modal && modal.type === 'myDeck') {
      const r = e.target.closest('.dv-r[data-key]');
      if (r) {
        const pk = me(); const db = (pk && pk.deck && pk.deck.db) || {};
        const back = { type: 'myDeck', q: modal.q, left: modal.left, db, static: true };
        openArts(r.dataset.key, back);
        return;
      }
      return;
    }
    if (modal && modal.type === 'deckView') {
      if (e.target.closest('details.dv-sec > summary button, details.dv-sec > summary a')) e.preventDefault();
      const fBtn = e.target.closest('[data-dvfmt]');
      if (fBtn) {
        if (Date.now() - fmtHoldAt < 900) return;
        const w = fBtn.closest('.dv-fmt-wrap');
        if (w) {
          const was = w.classList.contains('open');
          e.currentTarget.querySelectorAll('.dv-fmt-wrap.open').forEach((x) => x.classList.remove('open'));
          if (!was) w.classList.add('open');
        }
        return;
      }
      e.currentTarget.querySelectorAll('.dv-fmt-wrap.open').forEach((w) => { if (!w.contains(e.target)) w.classList.remove('open'); });
      const viewBtn = e.target.closest('[data-dvview]');
      if (viewBtn) { try { LS.set('mt.dvf', viewBtn.dataset.dvview); } catch (err) { /* ignore */ } renderModal(); return; }
      const cmBtn = e.target.closest('[data-dvcm]');
      if (cmBtn) { modal.curveMode = cmBtn.dataset.dvcm; modal.curveSel = null; renderModal(); return; }
      const barBtn = e.target.closest('[data-dvb]');
      if (barBtn) { const idx = +barBtn.dataset.dvb; modal.curveSel = modal.curveSel === idx ? null : idx; renderModal(); return; }
      const favBtn = e.target.closest('[data-dvfav]');
      if (favBtn) {
        const on = toggleFav(modal.deck.id);
        favBtn.classList.toggle('on', on);
        favBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
        favBtn.title = on ? 'Retirer des favoris' : 'Ajouter aux favoris';
        favBtn.dataset.tip = on ? 'Retirer des favoris' : 'Épingler en favori';
        try { renderDeckList(); } catch (err) { /* bibliothèque pas affichée */ }
        toast(on ? 'Deck épinglé en favori.' : 'Deck retiré des favoris.');
        return;
      }
      if (e.target.closest('[data-dvedit]')) { modal.edit = !modal.edit; if (modal.edit) { modal.dvOpen = modal.dvOpen || {}; modal.dvOpen.list = true; } renderModal(); return; }
      if (e.target.closest('[data-dvren]')) {
        const h3 = e.currentTarget.querySelector('.mh h3');
        if (!h3) return;
        const deja = h3.querySelector('.dv-ren-in');
        if (deja) { try { deja.focus(); deja.select(); } catch (err) { /* ignore */ } return; }
        const dk0 = modal.deck;
        const by = h3.querySelector('.by');
        const byHtml = by ? by.outerHTML : '';
        h3.innerHTML = `<span class="dv-ren"><input id="dvRenIn" class="dv-ren-in" type="text" maxlength="80" value="${esc(dk0.name || '')}" aria-label="Nouveau nom du deck" autocomplete="off"><button type="button" class="small primary dv-ren-ok" title="Valider le nouveau nom" aria-label="Valider le nouveau nom">✓</button></span>${byHtml ? ' ' + byHtml : ''}`;
        const inp = h3.querySelector('#dvRenIn'), okB = h3.querySelector('.dv-ren-ok');
        const valider = () => {
          if (!modal || modal.type !== 'deckView' || !modal.deck || modal.deck.id !== dk0.id) return;
          const v = String(inp.value || '').trim();
          if (v.length < 1) { toast('Le nom doit contenir au moins 1 caractère.'); try { inp.focus(); } catch (err) { /* ignore */ } return; }
          if (v === dk0.name) { renderModal(); return; }
          deckEditSave({ name: v.slice(0, 80) });
          renderDeckList();
          toast('Deck renommé.');
        };
        inp.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); valider(); }
          else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); renderModal(); }
        });
        okB.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); valider(); });
        try { inp.focus(); inp.select(); } catch (err) { /* ignore */ }
        return;
      }
      const dvDel = e.target.closest('[data-dvdel]');
      if (dvDel) {
        const d = modal.deck;
        // Deux appuis, comme partout ailleurs : l'état « armé » vit dans deckArm, pas sur le bouton.
        if (deckArm.id === d.id && Date.now() - deckArm.t < 6000) {
          deckArm = { id: '', t: 0 };
          const t = MT.Lib.remove(d.id, LS.get('mt.name', '') || (me() && me().name) || '');
          if (!t) {
            toast('Seul l’auteur de ce deck peut le supprimer.');
            dvDel.classList.remove('armed'); dvDel.textContent = '🗑'; dvDel.title = 'Supprimer ce deck (pour tout le monde)';
            return;
          }
          if (net && net.shareDecks) net.shareDecks([t]);
          if (LS.get('mt.selDeck', null) === d.id) LS.set('mt.selDeck', null);
          closeModal(); renderDeckList();
        } else {
          deckArm = { id: d.id, t: Date.now() };
          toast(`Supprimer « ${d.name} » ? Appuie encore sur ✓ (6 s).`);
          // Mise à jour sur place : pas de renderModal(), qui remettrait le défilement du deck en haut.
          dvDel.classList.add('armed'); dvDel.textContent = '✓'; dvDel.title = 'Appuie encore pour supprimer';
          setTimeout(() => {
            if (deckArm.id !== d.id) return;
            deckArm = { id: '', t: 0 };
            if (modal && modal.type === 'deckView' && modal.deck && modal.deck.id === d.id) {
              const b2 = $('#modal [data-dvdel]');
              if (b2) { b2.classList.remove('armed'); b2.textContent = '🗑'; b2.title = 'Supprimer ce deck (pour tout le monde)'; }
            }
          }, 6000);
        }
        return;
      }
      if (e.target.closest('[data-dvadd]')) { deckEditAdd(); return; }
      const bm = e.target.closest('[data-dvm]'), bp = e.target.closest('[data-dvp]'), bc = e.target.closest('[data-dvc]');
      if (bm || bp || bc) {
        const cards = modal.deck.cards.map((x) => Object.assign({}, x));
        const i = +(bm || bp || bc).dataset[bm ? 'dvm' : bp ? 'dvp' : 'dvc'];
        if (bm) { cards[i].n--; if (cards[i].n <= 0) cards.splice(i, 1); }
        else if (bp) cards[i].n++;
        else cards[i].cmd = !cards[i].cmd;
        deckEditSave({ cards });
        return;
      }
      const r = e.target.closest('.dv-r[data-key], .dv-th-item[data-key], .dv-card[data-key]');
      if (r) { const back = { type: 'deckView', deck: modal.deck, static: true, edit: modal.edit, dvOpen: modal.dvOpen }; openArts(r.dataset.key, back); return; }
      return;
    }
    const card = e.target.closest('.grid .card[data-id]');
    if (card && card.closest('.grid.search')) {
      if (card.classList.contains('match')) {
        const sc = searchCtx(); const spNow = sc && sc.p && sc.p.search;
        if (spNow && (spNow.n || 1) > 1) {
          // Recherche multiple (ex. Culture) : on encadre les cartes choisies dans la fenêtre,
          // puis « Valider » envoie toute la sélection d'un coup.
          if (!Array.isArray(modal.sel) || modal.sKey !== [spNow.key || '', spNow.src || '', spNow.zone || '', spNow.n || 1, spNow.picked || 0].join('|')) {
            modal.sKey = [spNow.key || '', spNow.src || '', spNow.zone || '', spNow.n || 1, spNow.picked || 0].join('|');
            modal.sel = [];
          }
          const id = card.dataset.id, k = modal.sel.indexOf(id);
          if (k >= 0) modal.sel.splice(k, 1);
          else if (modal.sel.length >= spNow.n) { toast(`Tu ne peux choisir que ${spNow.n} cartes.`); return; }
          else modal.sel.push(id);
          renderModal();
        } else {
          act({ type: 'searchPick', id: card.dataset.id });
          // Ferme la fenêtre tout de suite : si la recherche continue, autoUI la rouvrira au rendu suivant.
          fermerModalSansAction();
          renderGame();
        }
      }
      else toast('Cette carte ne correspond pas à la recherche.');
      return;
    }
    if (card) {
      // Dans le regard / la bibliothèque, le clic ouvre directement les actions utiles (dessus/dessous, illustration…).
      const direct = !!(modal && modal.type === 'library' && card.closest('#libGrid'));
      const items = cardMenu(card.dataset.id, direct); if (items) { e.stopPropagation(); showMenu(e.clientX, e.clientY, items, true, 900); }
    }
  });

  // Filtres de la fenêtre de bibliothèque (type + nom, en français ou en anglais)
  const LIB_TY = [['', 'Tout'], ['Creature', 'Créatures'], ['Artifact', 'Artefacts'], ['Enchantment', 'Enchantements'], ['Instant', 'Éphémères'], ['Sorcery', 'Rituels'], ['Planeswalker', 'Planeswalkers'], ['Land', 'Terrains'], ['Battle', 'Batailles']];
  const hasTy = (id, ty) => { const c = V.cards[id]; const d = c && DB[c.key]; return !!d && new RegExp('\\b' + ty + '\\b').test(d.type || ''); };
  function libFilter(ids, tyOverride) {
    const q = norm(modal.q || '').trim(); const ty = tyOverride != null ? tyOverride : (modal.ty || '');
    return ids.filter((id) => {
      const c = V.cards[id]; if (!c || c.hidden) return !q && !ty;
      if (ty && !hasTy(id, ty)) return false;
      return !q || cardMatch(c.key, q);
    });
  }
  // Recherche : nom, type ou texte de la carte, en français ou en anglais, même partiel (« drag », « the ur », « vol », « si ce dragon »…)
  const TY_FR = { creature: 'créature', artifact: 'artefact', enchantment: 'enchantement', instant: 'éphémère', sorcery: 'rituel', land: 'terrain', legendary: 'légendaire', planeswalker: 'planeswalker', battle: 'bataille', token: 'jeton', basic: 'base' };
  function cardMatch(key, q) {
    q = norm(q || '').trim(); if (!q) return true;
    const d = DB[key] || {};
    const tyFr = (d.type || '').replace(/[A-Za-z]+/g, (w) => TY_FR[w.toLowerCase()] || w);
    // mots-clés anglais du texte → leur nom français du lexique (« Flying » → « vol »), pour les cartes restées en anglais
    const kwFr = (MT.LEXICON || []).filter(([, en]) => en && d.text && new RegExp('\\b' + en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(d.text)).map(([fr]) => fr);
    const hay = norm([cname(key), d.name, d.nameFr, d.type, d.typeFr, tyFr, d.text, d.textFr, ...kwFr].filter(Boolean).join(' \n '));
    return hay.replace(/\s+/g, ' ').includes(q.replace(/\s+/g, ' '));
  }
  // valid (facultatif) : cartes que la recherche permet de prendre → bouton « Valides » et compteurs « valides / total ».
  function libBar(ids, valid) {
    // Si la recherche impose déjà un type (ex. « terrain de base »), ne proposer que les filtres
    // de type qui peuvent contenir une carte valide : pas de Créatures / Artefacts / Éphémères
    // quand on ne cherche qu'un terrain.
    const base = valid && valid.length ? valid : ids;
    const types = LIB_TY.filter(([t]) => !t || base.some((id) => hasTy(id, t)));
    if (modal.ty && modal.ty !== 'valid' && !types.some(([t]) => t === modal.ty)) modal.ty = '';
    const cnt = (t) => { const all = ids.filter((id) => !t || hasTy(id, t)); const v = valid ? all.filter((id) => valid.includes(id)).length : 0; return valid ? `${v ? v + ' valide' + (v > 1 ? 's' : '') + ' / ' : ''}${all.length}` : String(all.length); };
    const btns = (valid ? [['valid', `✓ Valides (${valid.length})`]] : []).concat(types.map(([t, l]) => [t, `${l} (${cnt(t)})`]));
    return `<div class="lib-bar"><input id="libQ" type="search" placeholder="🔍 Nom, type ou texte (dragon, art, vol…)" value="${esc(modal.q || '')}" autocomplete="off">
      <span class="muted tgn" id="libN"></span><button class="small ghost tgreset" data-lreset hidden>↺ Réinitialiser</button>
      ${btns.map(([t, l]) => `<button class="small ${(modal.ty || '') === t ? 'primary' : 'ghost'}" data-lty="${t}">${l}</button>`).join('')}</div>`;
  }
  // Compteur de cartes affichées à droite de la recherche + bouton « Réinitialiser » quand un filtre est actif
  function libNSet(n, tot, filt) {
    const el = $('#libN'); if (!el) return;
    el.textContent = `${n} carte${n > 1 ? 's' : ''}${tot != null && tot !== n ? ' / ' + tot : ''}`;
    const rs = document.querySelector('.lib-bar [data-lreset]'); if (rs) rs.hidden = !filt;
  }
  // Bulle de rappel de la carte source (même présentation que la fenêtre de cibles) : vignette + nom + texte
  function tgreCard(key, who) {
    const d = key ? (DB[key] || null) : null; if (!d) return '';
    const col = pcolOf(who) || '#888';
    let im = d.img || '';
    try {
      const wpid = (who && V && V.players) ? Object.keys(V.players).find((q) => V.players[q] === who) : null;
      const a = artOf(wpid != null ? wpid : (who ? null : PID), key) || {};
      if (a.img) im = a.img;
    } catch (e) { /* illustration de base */ }
    const txt = String(d.textFr || d.text || '').replace(/\s*\n+\s*/g, ' · ').trim();
    return `<div class="tgre"><div class="sitem" data-key="${esc(key)}"${im ? ` data-zimg="${esc(im)}"` : ''} style="--pc:${esc(col)}">${im ? `<img src="${esc(im)}" alt="">` : '<div class="noimg"></div>'}<div class="sinfo"><b>${esc(cname(key))}</b>${who ? ` <span class="sowner" style="color:${esc(col)}">· ${esc(who.name || '')}</span>` : ''}<div class="stext">${manaTxt(txt.slice(0, 300))}</div></div></div></div>`;
  }

  function renderModal(first) {
    const box = $('#modal');
    if (modal.type === 'cardsChoice') {
      const ch = (V.choices || []).find((x) => x.cid === modal.cid && x.pid === PID);
      if (!ch || !(ch.kind === 'multi' || sacChoiceModal(ch))) { fermerModalSansAction(); return; }
      const sacMode = sacChoiceModal(ch);
      let rawIds = [];
      if (sacMode) {
        if (Array.isArray(ch.pickIds) && ch.pickIds.length) rawIds = ch.pickIds.slice();
        else rawIds = ((V.players[ch.pid] || {}).zones.battlefield || []).slice();
        rawIds = rawIds.filter((id) => {
          const cc = V.cards && V.cards[id]; if (!cc || cc.ctrl !== ch.pid || !cc.key) return false;
          if ((ch.exclId && ch.exclId === id) || (ch.then && ch.then.self === id)) return false;
          const fl = String(ch.filter || 'permanent').toLowerCase();
          if (!Array.isArray(ch.pickIds) && /^permanent$/.test(fl)) {
            const m = /^effet de (.+)$/.exec(ch.why || '');
            if (m) { const self = ((V.players[ch.pid] || {}).zones.battlefield || []).find((z) => V.cards[z] && cname(V.cards[z].key) === m[1]);
              if (self === id) { const d = DB[cc.key] || {}; if (/\bsacrifice another\b/i.test([d.text, d.x, d.xf].filter(Boolean).join(' '))) return false; } }
          }
          if (Array.isArray(ch.pickIds)) return true;
          const has = (t) => (MT.Rules.isType ? MT.Rules.isType(V, cc, t) : new RegExp('\\b' + t + '\\b', 'i').test(String((DB[cc.key] || {}).type || '')));
          return fl.split(/\s+or\s+/).some((w) => { w = w.trim(); if (w === 'permanent') return true; if (w === 'nonland permanent') return !has('Land'); return has(w.charAt(0).toUpperCase() + w.slice(1)); });
        });
        rawIds = [...new Set(rawIds)];
      }
      const items = sacMode ? rawIds.map((id) => ({ v: id, key: V.cards[id].key })) : (ch.items || []).filter((x) => V.cards && V.cards[x.v] && x.key);
      const need = Math.min(items.length, Math.max(1, sacMode ? (ch.n || 1) : ((ch.op && ch.op.n) || 1)));
      const qtitle = sacMode ? sacChoiceText(ch) : ch.q;
      if (!cardPickSel || cardPickSel.cid !== ch.cid) cardPickSel = { cid: ch.cid, set: new Set() };
      const sel = cardPickSel.set;
      const tyOf = (id) => (MT.Rules.cardTypes ? MT.Rules.cardTypes(V, V.cards[id]) : '');
      const hasTy = (id, t) => new RegExp('\\b' + t + '\\b', 'i').test(tyOf(id));
      const TYL = [['Creature', 'Créatures'], ['Artifact', 'Artefacts'], ['Enchantment', 'Enchantements'], ['Land', 'Terrains'],
        ['Planeswalker', 'Planeswalkers'], ['Battle', 'Batailles'], ['Instant', 'Éphémères'], ['Sorcery', 'Rituels']];
      const qq = String(modal.tq || '').toLowerCase().trim();
      const ctrls = [...new Set(items.map((x) => V.cards[x.v].ctrl))];
      const hay = (id) => { const c = V.cards[id], d = DB[(c || {}).key] || {};
        return [cname(c && c.key), d.n, d.nf, d.t, d.tf, d.x, d.xf, tyOf(id)].filter(Boolean).join(' ').toLowerCase(); };
      const itemsQ = qq ? items.filter((x) => hay(x.v).includes(qq)) : items;
      const itemsF = itemsQ.filter((x) => (!modal.tTy || modal.tTy === 'valid' || hasTy(x.v, modal.tTy)) && (!modal.tCtrl || V.cards[x.v].ctrl === modal.tCtrl));
      let chips = '';
      try {
        const nTy = (t) => items.filter((x) => hasTy(x.v, t)).length;
        const nCt = (cp) => items.filter((x) => V.cards[x.v].ctrl === cp).length;
        const fbtn = (act, attrs, label) => `<button class="small fchip ${act ? 'primary' : 'ghost'}" ${attrs}>${label}</button>`;
        chips = `<div class="fbar">
          <div class="frow tgqrow">
            <input id="cpQ" type="search" placeholder="\ud83d\udd0d Nom, type ou texte" value="${esc(modal.tq || '')}" autocomplete="off">
            <span class="muted tgn">${itemsF.length} carte(s) affichée(s) · ${sel.size}/${need} choisie(s)</span>
            <button class="small ghost tgreset" data-cpreset>\u21ba Réinitialiser</button>
          </div>
          <div class="frow"><b>Type :</b>${fbtn(!modal.tTy || modal.tTy === 'valid', 'data-cpta="valid"', `Tous (${items.length})`)}${TYL.filter(([t]) => nTy(t)).map(([t, l]) => fbtn(modal.tTy === t, `data-cpta="${t}"`, `${l} (${nTy(t)})`)).join('')}</div>
          ${ctrls.length > 1 ? `<div class="frow"><b>Joueur :</b>${fbtn(!modal.tCtrl, 'data-cptc=""', `Tous (${items.length})`)}${ctrls.map((cp) => fbtn(modal.tCtrl === cp, `data-cptc="${cp}"`, `${esc((V.players[cp] || {}).name || '?')} (${nCt(cp)})`)).join('')}</div>` : ''}
        </div>`;
      } catch (e) { chips = `<span class="muted">Filtres indisponibles : ${esc(e.message)}</span>`; }
      const grid = itemsF.map((x) => {
        const cc = V.cards[x.v]; const on = sel.has(x.v);
        return `<div class="tgc ${on ? 'sel' : ''}" data-cpick="${esc(x.v)}" style="display:inline-flex;flex-direction:column;align-items:center;gap:2px;padding:3px;border-radius:8px;cursor:pointer;${on ? 'outline:3px solid var(--accent);' : ''}">${cardHTML(x.v, 'grid')}<span style="font-size:12px;text-align:center;max-width:140px">${esc(cname(cc.key))}</span></div>`;
      }).join('');
      box.innerHTML = `<div class="mh"><h3>💀 ${esc(qtitle)}</h3><span id="cpMsg" class="muted"></span><button class="primary" data-cpok="1">Valider (${sel.size}/${need})</button></div>
        <div class="mb">${chips}<div class="grid">${grid || '<span class="muted">Aucune carte ne correspond au filtre.</span>'}</div></div>`;
      const qi = box.querySelector('#cpQ');
      if (qi) { qi.oninput = () => { modal.tq = qi.value; renderModal(); }; if (document.activeElement && document.activeElement.id === 'cpQ') { qi.focus(); qi.setSelectionRange(qi.value.length, qi.value.length); } }
      box.querySelectorAll('[data-cpta]').forEach((b) => { b.onclick = () => { modal.tTy = b.dataset.cpta; renderModal(); }; });
      box.querySelectorAll('[data-cptc]').forEach((b) => { b.onclick = () => { const v = b.dataset.cptc || null; modal.tCtrl = (!v || modal.tCtrl === v) ? null : v; renderModal(); }; });
      const rst = box.querySelector('[data-cpreset]');
      if (rst) rst.onclick = () => { modal.tTy = null; modal.tCtrl = null; modal.tq = ''; renderModal(); };
      box.querySelectorAll('[data-cpick]').forEach((el) => { el.onclick = () => {
        const id = el.dataset.cpick, msg = box.querySelector('#cpMsg');
        if (sel.has(id)) sel.delete(id);
        else if (need === 1) { sel.clear(); sel.add(id); }
        else if (sel.size < need) sel.add(id);
        else { if (msg) msg.textContent = `Choisis au plus ${need} permanent(s).`; return; }
        renderModal();
      }; });
      const ok = box.querySelector('[data-cpok]');
      if (ok) ok.onclick = () => {
        const msg = box.querySelector('#cpMsg');
        if (sel.size !== need) { if (msg) msg.textContent = `Choisis ${need} permanent${need > 1 ? 's' : ''}.`; return; }
        const values = items.filter((x) => sel.has(x.v)).map((x) => x.v);
        cardPickSel = null; fermerModalSansAction();
        act({ type: 'choose', cid: ch.cid, values });
      };
      return;
    }
    if (modal.type === 'cmdPlay') {
      // Plusieurs commandants dans la zone (partenaires) : lequel lancer ?
      const ids = (modal.ids || []).filter((id) => V.cards[id]);
      box.innerHTML = `<div class="mh"><h3>👑 Quel commandant lancer ?</h3><button data-close>Annuler</button></div>
        <div class="mb"><div class="grid cmdplay">${ids.map((id) => `<button class="cmdcast" data-cmdcast="${esc(id)}"
          title="${esc(cname(V.cards[id].key))}">${cardHTML(id, 'grid')}</button>`).join('')}</div></div>`;
      return;
    }
    if (modal.type === 'targets') {
      if (!targeting) { closeModal(); return; }
      try {
      const cands = MT.Rules.tgtCands(V, PID, targeting.sid, targeting.list); const sel = (x) => targeting.list.some((y) => JSON.stringify(y) === JSON.stringify(x));
      const pn = (p, name) => `<b style="color:${esc(pcolOf(p) || 'inherit')}">${esc(name || '?')}</b>`;
      const who = (c) => { const ctl = V.players[c.ctrl], own = V.players[c.owner]; return `à ${pn(ctl, ctl ? ctl.name : '?')}${own && c.owner !== c.ctrl ? ` <span class="muted">(propriétaire : ${pn(own, own.name)})</span>` : ''}`; };
      const pl = cands.filter((x) => x.pid), cs = cands.filter((x) => x.id && V.cards[x.id]), st = cands.filter((x) => x.sid).map((x) => [x, V.stack.find((o) => o.sid === x.sid)]);
      // Filtres : « valides », par type, par joueur (comme la recherche dans la bibliothèque)
      const tyOf = (id) => (MT.Rules.cardTypes ? MT.Rules.cardTypes(V, V.cards[id]) : '');
      const hasTy = (id, t) => new RegExp('\\b' + t + '\\b', 'i').test(tyOf(id));
      const TYL = [['Creature', 'Créatures'], ['Artifact', 'Artefacts'], ['Enchantment', 'Enchantements'], ['Land', 'Terrains'],
        ['Planeswalker', 'Planeswalkers'], ['Battle', 'Batailles'], ['Instant', 'Éphémères'], ['Sorcery', 'Rituels']];
      const ctrls = [...new Set(cs.map((x) => V.cards[x.id].ctrl))];
      let chips = '', csF = cs; // si le calcul des filtres échoue, la fenêtre reste utilisable
      const qq = String(modal.tq || '').toLowerCase().trim();
      const hay = (id) => { const c = V.cards[id], d = V.db[(c || {}).key] || {};
        return [cname(c && c.key), d.name, d.type, d.typeFr, d.text, tyOf(id)].filter(Boolean).join(' ').toLowerCase(); };
      const csQ = qq ? cs.filter((x) => hay(x.id).includes(qq)) : cs;
      csF = csQ.filter((x) => (!modal.tTy || modal.tTy === 'valid' || hasTy(x.id, modal.tTy)) && (!modal.tCtrl || V.cards[x.id].ctrl === modal.tCtrl));
      try {
        const nTy = (t) => cs.filter((x) => hasTy(x.id, t)).length;
        const nCt = (cp) => cs.filter((x) => V.cards[x.id].ctrl === cp).length;
        const fbtn = (act, attrs, label) => `<button class="small fchip ${act ? 'primary' : 'ghost'}" ${attrs}>${label}</button>`;
        chips = `<div class="fbar">
          <div class="frow tgqrow">
            <input id="tgQ" type="search" placeholder="\ud83d\udd0d Nom, type ou texte" value="${esc(modal.tq || '')}" autocomplete="off">
            <span class="muted tgn">${csF.length + st.length} carte(s)/sort(s) affich\u00e9e(s)</span>
            <button class="small ghost tgreset" data-treset>\u21ba R\u00e9initialiser</button>
          </div>
          <div class="frow"><b>Type :</b>${fbtn(!modal.tTy || modal.tTy === 'valid', 'data-tta="valid"', `Tous (${cs.length + st.length})`)}${TYL.filter(([t]) => nTy(t)).map(([t, l]) => fbtn(modal.tTy === t, `data-tta="${t}"`, `${l} (${nTy(t)})`)).join('')}</div>
          <div class="frow"><b>Joueur :</b>${fbtn(!modal.tCtrl, 'data-ttc=""', `Tous (${cs.length + st.length})`)}${ctrls.map((cp) => fbtn(modal.tCtrl === cp, `data-ttc="${cp}"`, `${esc((V.players[cp] || {}).name || '?')} (${nCt(cp)})`)).join('')}</div>
        </div>`;
      } catch (e) { chips = `<span class="muted">Filtres indisponibles : ${esc(e.message)}</span>`; }
      // regroupées par contrôleur, moi d'abord
      cs.sort((a, b) => (V.cards[a.id].ctrl === PID ? 0 : 1) - (V.cards[b.id].ctrl === PID ? 0 : 1) || V.order.indexOf(V.cards[a.id].ctrl) - V.order.indexOf(V.cards[b.id].ctrl));
      // Rappel de la demande : la pile est assombrie par la fenêtre, on réaffiche donc le texte de l'effet ici
      const tgi = (V.stack || []).find((x) => x.sid === targeting.sid);
      const tgNeed = targeting.mandatory ? Math.max(1, targeting.n) : 1; // cibles strictement exigées avant de valider
      let tgre = '';
      if (tgi) {
        // Bulle de la capacité (même présentation que la pile) + vignette de la carte source :
        // survol (ou appui long sur iPhone) = illustration en grand.
        const tp = V.players[tgi.ctrl] || {}, tc = pcolOf(tp) || '#888';
        let ti = '';
        try { ti = (artOf(tgi.ctrl, tgi.key) || {}).img || (DB[tgi.key] || {}).img || ''; } catch (e) { ti = ''; }
        tgre = `<div class="tgre"><div class="sitem tgcarte" data-key="${esc(tgi.key)}"${ti ? ` data-zimg="${esc(ti)}"` : ''} style="--pc:${esc(tc)}">${ti ? `<img src="${esc(ti)}" alt="">` : '<div class="noimg"></div>'}<div class="sinfo"><b>${esc(cname(tgi.key))}</b> <span class="sowner" style="color:${esc(tc)}">· ${esc(tp.name || '')}</span><div class="stext">${manaTxt(String(spText(tgi)).slice(0, 300))}</div></div></div></div>`;
      }
      box.innerHTML = `<div class="mh"><h3>🎯 Cibles possibles pour ${esc(targeting.name)} (${targeting.list.length}/${targeting.n})</h3>${targeting.n > 1 ? `<button class="primary" data-tgok ${targeting.list.length >= tgNeed ? '' : 'disabled'}>Valider</button>` : ''}<button data-tgnone>Annuler</button><button data-close data-reduce>Réduire</button></div>${tgre}
        <div class="mb">${chips}${!cands.length ? `<span class="muted">Aucune cible légale.</span>` : ''}
        ${pl.length ? `<div class="row">${pl.map((x) => `<button class="${sel(x) ? 'primary' : 'ghost'}" data-tgc='${esc(JSON.stringify(x))}'>👤 ${esc(V.players[x.pid].name)} (${V.players[x.pid].life} PV)</button>`).join('')}</div>` : ''}

        <div class="grid">${csF.map((x) => `<div class="tgc ${sel(x) ? 'sel' : ''}" data-tgc='${esc(JSON.stringify(x))}' style="display:inline-flex;flex-direction:column;align-items:center;gap:2px;padding:3px;border-radius:8px;${sel(x) ? 'outline:3px solid var(--accent);' : ''}">${cardHTML(x.id, 'grid')}<span style="font-size:12px;text-align:center;max-width:140px">${who(V.cards[x.id])}</span></div>`).join('')}${st.map(([x, o]) => `<div class="tgc ${sel(x) ? 'sel' : ''}" data-tgc='${esc(JSON.stringify(x))}' style="display:inline-flex;flex-direction:column;align-items:center;gap:2px;padding:3px;border-radius:8px;${sel(x) ? 'outline:3px solid var(--accent);' : ''}">${o && o.cardId && V.cards[o.cardId] ? cardHTML(o.cardId, 'grid') : '<div class="back"></div>'}<span style="font-size:12px;text-align:center;max-width:140px">📜 sur la pile — à ${pn(V.players[(o || {}).ctrl], ((V.players[(o || {}).ctrl] || {}).name || '?'))}</span></div>`).join('')}${(csF.length + st.length) ? '' : '<span class="muted">Aucune carte ne correspond au filtre.</span>'}</div></div>`;
      // Recherche texte + puces de filtre (type, joueur)
      const qi = box.querySelector('#tgQ');
      if (qi) { qi.oninput = () => { modal.tq = qi.value; renderModal(); }; if (document.activeElement && document.activeElement.id === 'tgQ') { qi.focus(); qi.setSelectionRange(qi.value.length, qi.value.length); } }
      box.querySelectorAll('[data-tta]').forEach((b) => { b.onclick = () => { modal.tTy = b.dataset.tta === 'valid' ? 'valid' : b.dataset.tta; renderModal(); }; });
      box.querySelectorAll('[data-ttc]').forEach((b) => { b.onclick = () => { const v = b.dataset.ttc || null; modal.tCtrl = (!v || modal.tCtrl === v) ? null : v; renderModal(); }; });
      const rst = box.querySelector('[data-treset]');
      if (rst) rst.onclick = () => { modal.tTy = null; modal.tCtrl = null; modal.tq = ''; renderModal(); };
      } catch (e) { // repli minimal : la fenêtre doit toujours proposer les cibles
        const cands2 = MT.Rules.tgtCands(V, PID, targeting.sid, targeting.list) || [];
        const list2 = cands2.filter((x) => x.id && V.cards[x.id]);
        box.innerHTML = `<div class="mh"><h3>🎯 Cibles pour ${esc(targeting.name)} (${targeting.list.length}/${targeting.n})</h3><button data-close>Annuler</button></div>
          <div class="mb"><div class="muted" style="font-size:11px">Fenêtre simplifiée (${esc(e.message)})</div>
          <div class="row">${list2.map((x) => `<button class="${targeting.list.some((y) => y.id === x.id) ? 'primary' : 'ghost'}" data-tgc='${esc(JSON.stringify(x))}'>${esc(cname(V.cards[x.id].key))}</button>`).join('') || '<span class="muted">Aucune cible légale.</span>'}</div>
          <div class="row" style="margin-top:8px"><button class="primary" data-tgok>Valider</button><button data-tgnone>Sans cible</button></div></div>`;
      }
      return;
    }
    if (modal.type === 'zone') {
      const p = V.players[modal.pid]; const ids = p.zones[modal.zone].slice().reverse();
      const hadFocus = document.activeElement && document.activeElement.id === 'libQ';
      box.innerHTML = `<div class="mh"><h3>${ZT[modal.zone]} de ${esc(p.name)} (${ids.length})</h3><button data-close>Fermer</button></div>
        <div class="mb">${ids.length > 1 ? libBar(ids) : ''}<div class="grid" id="libGrid"></div></div>`;
      const fill = () => { const f = libFilter(ids); libNSet(f.length, ids.length, !!(modal.q || modal.ty)); $('#libGrid').innerHTML = f.map((id) => cardHTML(id, 'grid')).join('') || `<span class="muted">${ids.length ? 'Aucune carte ne correspond.' : 'Vide.'}</span>`; };
      fill();
      const q = $('#libQ');
      if (q) {
        q.oninput = () => { modal.q = q.value; fill(); };
        box.querySelector('.lib-bar').onclick = (e) => {
          const rs = e.target.closest('[data-lreset]');
          if (rs) {
            modal.q = ''; modal.ty = ''; q.value = '';
            box.querySelectorAll('[data-lty]').forEach((x) => { const on = (x.dataset.lty || '') === ''; x.classList.toggle('primary', on); x.classList.toggle('ghost', !on); });
            fill(); return;
          }
          const t = e.target.closest('[data-lty]'); if (!t) return; modal.ty = t.dataset.lty; box.querySelectorAll('[data-lty]').forEach((x) => { x.classList.toggle('primary', x === t); x.classList.toggle('ghost', x !== t); }); fill();
        };
        // Pas de focus d'office : en mode spectateur, ouvrir une main posait le curseur dans la
        // recherche (le clavier s'ouvrait et l'iPhone zoomait). On ne rend le focus qu'à qui l'avait.
        if (hadFocus) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
      }
    } else if (modal.type === 'myDeck') {
      const p = me(); const dk0 = p && p.deck; const libDk = dk0 && dk0.id && MT.Lib.get(dk0.id);
      const dk = dk0 && { name: dk0.name, cards: (libDk && libDk.cards) || dk0.cards };
      if (!dk || !dk.cards) { closeModal(); toast('Liste du deck introuvable sur cet appareil.'); return; }
      // Cartes déjà vues hors de la bibliothèque (main, champ de bataille, cimetière, exil, commandement) → restantes = liste − vues
      const out = {};
      for (const pl of Object.values(V.players)) for (const z of ['hand', 'battlefield', 'graveyard', 'exile', 'command']) for (const id of pl.zones[z] || []) {
        const c = V.cards[id]; if (c && c.owner === PID && c.key && !c.token && !c.hidden) out[c.key] = (out[c.key] || 0) + 1;
      }
      const rows = dk.cards.map((e) => ({ key: e.key, n: e.n, left: Math.max(0, e.n - (out[e.key] || 0)), cmd: e.cmd }));
      const onlyLeft = modal.left !== false;
      const hadFocus = document.activeElement && document.activeElement.id === 'deckQ';
      const total = rows.reduce((t, r) => t + r.n, 0), left = rows.filter((r) => !r.cmd).reduce((t, r) => t + r.left, 0);
      box.innerHTML = `<div class="mh"><h3>📋 ${esc(dk.name || 'Mon deck')} <span class="muted">${total} cartes · ${left} restantes</span></h3><button data-close>Fermer</button></div>
        <div class="mb"><div class="lib-bar"><input id="deckQ" type="search" placeholder="🔍 Nom, type ou texte (dragon, art, vol…)" value="${esc(modal.q || '')}" autocomplete="off">
          <button class="small ${onlyLeft ? 'primary' : 'ghost'}" data-dleft="1">Restantes dans la bibliothèque</button><button class="small ${onlyLeft ? 'ghost' : 'primary'}" data-dleft="0">Tout le deck</button></div>
          <p class="muted" style="margin:4px 0 8px">« Restantes » = cartes du deck pas encore vues ailleurs (main, champ de bataille, cimetière, exil). L’ordre de la bibliothèque reste secret.</p>
          <div class="dv" id="deckRows"></div></div>`;
      const groups = [['Commandant', null], ['Créatures', 'Creature'], ['Planeswalkers', 'Planeswalker'], ['Éphémères', 'Instant'], ['Rituels', 'Sorcery'], ['Artefacts', 'Artifact'], ['Enchantements', 'Enchantment'], ['Terrains', 'Land'], ['Autres', '']];
      const fill = () => {
        const seen = new Set(); const parts = []; const myArts = LS.get('mt.arts', {});
        const dkPartie = (me() && me().deck && me().deck.id) || '';
        const vis = rows.filter((r) => (!onlyLeft || (r.left > 0 && !r.cmd)) && cardMatch(r.key, modal.q));
        for (const [label, ty] of groups) {
          const g = vis.filter((r) => !seen.has(r) && (ty === null ? r.cmd : ty === '' ? true : !r.cmd && new RegExp('\\b' + ty + '\\b').test((DB[r.key] || {}).type || '')));
          g.forEach((r) => seen.add(r)); if (!g.length) continue;
          g.sort((a, b) => cname(a.key).localeCompare(cname(b.key)));
          parts.push(`<div class="dv-g"><h4>${label} (${g.reduce((t, r) => t + (onlyLeft ? r.left : r.n), 0)})</h4>${g.map((r) => { const a = artEffectif(dkPartie, r.key, myArts); return `<div class="dv-r cref ${r.left ? '' : 'out'}" data-key="${esc(r.key)}" role="button" title="Clic : changer l’illustration">${onlyLeft ? r.left : r.n} ${esc(cname(r.key))}${a && a.img ? ' <span class="muted">🎨</span>' : ''}${!onlyLeft && r.left < r.n ? ` <span class="muted">(${r.left} restante${r.left > 1 ? 's' : ''})</span>` : ''}</div>`; }).join('')}</div>`);
        }
        $('#deckRows').innerHTML = parts.join('') || '<span class="muted">Aucune carte ne correspond.</span>';
      };
      fill();
      const q = $('#deckQ'); q.oninput = () => { modal.q = q.value; fill(); };
      box.querySelectorAll('[data-dleft]').forEach((b) => { b.onclick = () => { modal.left = b.dataset.dleft === '1'; renderModal(); }; });
      // Sur iPhone, le focus met le clavier et iOS agrandit l'écran : on ne le donne que si l'on cherchait déjà.
      if (hadFocus || (first && !document.documentElement.classList.contains('touch'))) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
    } else if (modal.type === 'cmdPick') {
      const dk = MT.Lib.get(modal.deckId); if (!dk) { closeModal(); return; }
      const db = dk.db || {};
      if (!modal.sel) modal.sel = new Set(dk.cards.filter((e) => e.cmd).map((e) => e.key));
      const isCand = (k) => { const d = db[k] || {}; return (/\bLegendary\b/.test(d.type || '') && (/\b(Creature|Planeswalker)\b/.test(d.type || '') || (/\b(Vehicle|Spacecraft)\b/.test(d.type || '') && d.power != null))) || /can be your commander/i.test(d.text || '') || /\bBackground\b/.test(d.type || ''); };
      const keys = [...new Set(dk.cards.map((e) => e.key))].filter((k) => modal.all || isCand(k) || modal.sel.has(k));
      box.innerHTML = `<div class="mh"><h3>👑 Commandant de « ${esc(dk.name)} »</h3><button data-close>Annuler</button></div>
        <div class="mb"><p class="muted" style="margin-top:0">Clique sur ton commandant (2 maximum : partenaires, historique…). Il sera placé dans la zone de commandement au début de la partie.</p>
        <div class="pick-grid">${keys.map((k) => { const d = db[k] || {}; const im = ((artEffectif(modal.deckId || '', k, LS.get('mt.arts', {})) || {}).img) || d.img || ''; return `<div class="pk ${modal.sel.has(k) ? 'on' : ''}" data-pk="${esc(k)}"${im ? ` data-zimg="${esc(im)}" data-key="${esc(k)}"` : ''}>${im ? `<img src="${esc(im)}" alt="">` : ''}<span>${esc(d.nameFr || d.name || '?')}</span></div>`; }).join('') || '<span class="muted">Aucune créature légendaire dans ce deck.</span>'}</div>
        <p>${modal.all ? '' : '<button class="small ghost" data-allcards>Afficher toutes les cartes</button> '}<button class="primary" data-cmdok>Valider (${modal.sel.size})</button></p></div>`;
    } else if (modal.type === 'arts') {
      const d = DB[modal.key] || (modal.back && modal.back.db && modal.back.db[modal.key]) || (modal.back && modal.back.deck && modal.back.deck.db && modal.back.deck.db[modal.key]) || {};
      const cur = artPourDeck(modal.deckId || '', modal.key) || null;
      const dkNom = modal.deckId ? ((modal.back && modal.back.deck && modal.back.deck.name) || (MT.Lib && MT.Lib.get && (MT.Lib.get(modal.deckId) || {}).name) || '') : '';
      box.innerHTML = `<div class="mh"><h3>🎨 Illustration de ${esc(DB[modal.key] ? cname(modal.key) : (d.nameFr || d.name || '?'))}</h3><button data-close>${modal.back ? '← Retour au deck' : 'Fermer'}</button></div>
        <div class="mb"><p class="muted" style="margin-top:0">Ton choix est personnel : il est lié à ton pseudo et te suit sur tes appareils. Personne d'autre ne peut le modifier ; tes adversaires le voient sur tes cartes.</p>
        ${modal.deckId ? `<p class="muted" style="margin-top:0">${dkNom ? `Dans le deck « ${esc(dkNom)} », ` : ''}ce choix devient aussi ton illustration de référence : les autres decks sans choix propre suivent, et les decks où tu as déjà choisi une illustration pour cette carte la gardent.</p>` : ''}
        ${modal.list ? `<div class="pick-grid">
          <div class="pk ${!cur ? 'on' : ''}" data-art="-1" ${d.img ? `data-zimg="${esc(d.img)}"` : ''}>${d.img ? `<img src="${esc(d.img)}" alt="">` : ''}<span>Par défaut</span></div>
          ${modal.list.map((p, i) => `<div class="pk ${cur && cur.img === p.img ? 'on' : ''}" data-art="${i}" data-zimg="${esc(p.img)}"><img src="${esc(p.img)}" alt="" loading="lazy"><span>${esc(p.set)} ${p.year} ${p.lang === 'fr' ? '🇫🇷' : '🇬🇧'}</span></div>`).join('')}</div>`
          : '<p>Chargement des illustrations…</p>'}</div>`;
    } else if (modal.type === 'deckView') {
      const dk = modal.deck; const db = dk.db || {};
      const mine = MT.Lib.canEdit(dk, LS.get('mt.name', '') || (me() && me().name) || '');
      const edit = mine && modal.edit;
      const delArmed = mine && deckArm.id === dk.id && Date.now() - deckArm.t < 6000;
      const estFavDeck = estFav(dk.id);
      const groups = [['Commandant', null], ['Créatures', 'Creature'], ['Planeswalkers', 'Planeswalker'], ['Éphémères', 'Instant'], ['Rituels', 'Sorcery'], ['Artefacts', 'Artifact'], ['Enchantements', 'Enchantment'], ['Terrains', 'Land'], ['Autres', '']];
      const seen = new Set(); const grouped = [];
      for (const [label, ty] of groups) {
        const rows = dk.cards.filter((e) => !seen.has(e) && (ty === null ? e.cmd : ty === '' ? true : !e.cmd && new RegExp('\\b' + ty + '\\b').test((db[e.key] || {}).type || '')));
        rows.forEach((e) => seen.add(e));
        if (rows.length) grouped.push({ label, rows });
      }
      // Compagnon : il vit hors du deck, donc à part et sans compter dans les 100
      if (Array.isArray(dk.comp) && dk.comp.length) grouped.push({ label: 'Compagnon', rows: dk.comp, comp: true });
      const chk = MT.Deck.checkCommander(dk.cards, db, dk.comp);
      const errs = dk.cards.some((e) => e.cmd) || (dk.count || 0) >= 90 ? chk.errors : [];
      // Analyse : courbe de mana et coût pour tous ; bracket affiché pour tout le monde.
      const an = MT.Deck.deckStats ? MT.Deck.deckStats(dk.cards, db) : null;
      const cmode = (!modal.curveMode || modal.curveMode === 'creatures') ? 'spells' : modal.curveMode;
      const cdata = an ? (an.modes[cmode] || an.modes.spells) : [];
      const cmax = Math.max(1, ...cdata);
      const csel = modal.curveSel;
      const selCards = an && csel != null ? ((an.byMv[cmode] || [])[csel] || []) : null;
      const br = MT.Deck.deckBracket ? MT.Deck.deckBracket(dk.cards, db) : null;
      const mechs = MT.Deck.deckMechanics ? MT.Deck.deckMechanics(dk.cards, db) : [];
      const ms = MT.Deck.manaStats ? MT.Deck.manaStats(dk.cards, db) : null;
      const mvTxt = (x) => String(Math.round((Number(x) || 0) * 100) / 100).replace('.', ',');
      // Miniatures rondes : illustration de la carte (choix perso > cloud > base), comme les
      // vignettes de commandant/GC ailleurs dans l'appli.
      const artMap = LS.get('mt.arts', {}) || {};
      const dkIdView = dk.id || '';
      const keyByName = new Map();
      for (const e of (dk.cards || []).concat(dk.comp || [])) {
        const d = db[e.key] || {};
        if (d.name) keyByName.set(norm(d.name), e.key);
        if (d.nameFr) keyByName.set(norm(d.nameFr), e.key);
      }
      const cardArt = (key) => {
        const d = db[key] || {};
        const a = artEffectif(dkIdView, key, artMap);
        return a.img || d.img || '';
      };
      const cardBack = (key, img) => {
        const d = db[key] || {};
        const a = artEffectif(dkIdView, key, artMap);
        return backOf(d, { img: img || a.img || d.img || '', imgBack: a.imgBack || '' });
      };
      const roundThumb = (key, name, n, cls) => {
        const img = key ? cardArt(key) : '';
        const back = img ? cardBack(key, img) : '';
        const ttl = `${n > 1 ? n + '× ' : ''}${name || '?'}`;
        const attrs = `${key ? ` data-key="${esc(key)}"` : ''}${img ? ` data-zimg="${esc(img)}" data-img="${esc(img)}"` : ''}${back ? ` data-back="${esc(back)}"` : ''}`;
        return `<span class="dv-th-item"${attrs} title="${esc(ttl)}">${img
          ? `<span class="dv-th${cls ? ' ' + cls : ''}"><img src="${esc(img)}" alt="" loading="lazy" draggable="false"></span>`
          : `<span class="dv-th none${cls ? ' ' + cls : ''}">🃏</span>`}${n > 1 ? `<b class="dv-th-n">${n}</b>` : ''}</span>`;
      };
      const brThumbs = (arr) => (arr && arr.length)
        ? `<span class="dv-brd-cards">${arr.map((x) => roundThumb(keyByName.get(norm(x.key)) || keyByName.get(norm(x.name)), x.name, x.n)).join('')}</span>`
        : '<span class="muted">aucun</span>';
      // Légalités Duel et Multi : deux listes de bannissements distinctes.
      const fmtBadge = (fmt) => {
        const list = (MT.BANNED_CARDS && Array.isArray(MT.BANNED_CARDS[fmt])) ? MT.BANNED_CARDS[fmt] : [];
        const byKey = new Map(), byName = new Map();
        for (const b of list) {
          if (b && b.key) byKey.set(b.key, b);
          if (b) for (const nm of [b.n, b.nf]) if (nm) byName.set(norm(nm), b);
        }
        const illegal = [], seen = new Set();
        for (const e of (dk.cards || []).concat(Array.isArray(dk.comp) ? dk.comp : [])) {
          const d = db[e.key] || {};
          const face = (v) => norm(String(v || '').split(' // ')[0]);
          const b = byKey.get(e.key) || byName.get(norm(d.name)) || byName.get(norm(d.nameFr))
            || byName.get(face(d.name)) || byName.get(face(d.nameFr));
          if (!b) continue;
          const id = b.key || norm(b.n || b.nf || e.key);
          if (seen.has(id)) { const prev = illegal.find((x) => x.id === id); if (prev) prev.n += (e.n || 1); continue; }
          seen.add(id);
          illegal.push({ id, n: e.n || 1, name: b.nf || b.n || d.nameFr || d.name || '?', img: cardArt(e.key) || b.img || '' });
        }
        illegal.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
        const Fmt = fmt === 'duel' ? 'Duel' : 'Multi';
        const label = Fmt;
        const listLabel = fmt === 'duel' ? 'Duel (1 contre 1)' : 'Multi (ban list Commander)';
        return `<span class="dv-fmt-wrap"><button type="button" class="small ghost dv-fmt ${illegal.length ? 'illegal' : 'legal'}" data-dvfmt="${fmt}" aria-label="${Fmt} : ${illegal.length ? 'non légal, ' + illegal.length + ' carte(s) bannie(s)' : 'légal'}" title="${illegal.length ? 'Non légal en ' + Fmt + ' : cartes bannies' : 'Légal en ' + Fmt}">${label}</button><span class="dv-fmt-pop" role="tooltip"><span class="dv-fmt-box"><b class="dv-fmt-tit">${illegal.length ? `Non légal en ${Fmt} — ${illegal.length} carte${illegal.length > 1 ? 's' : ''} bannie${illegal.length > 1 ? 's' : ''}` : `Légal en ${Fmt}`}</b>${illegal.length ? illegal.map((x) => `<span class="dv-fmt-row">${x.img ? `<span class="dv-th" data-zimg="${esc(x.img)}" data-img="${esc(x.img)}"><img src="${esc(x.img)}" alt="" loading="lazy" draggable="false"></span>` : '<span class="dv-th none">🃏</span>'}<span class="grow">${esc(x.name)}${x.n > 1 ? ` <span class="muted">× ${x.n}</span>` : ''}</span></span>`).join('') : `<span class="muted dv-fmt-ok">Aucune carte de la liste des bannissements ${esc(listLabel)}.</span>`}</span></span></span>`;
      };
      const duelBadge = fmtBadge('duel');
      const multiBadge = fmtBadge('multi');
      const PIE_COL = { W: '#f1e6b8', U: '#5b9bd5', B: '#9a8fb5', R: '#e0665a', G: '#5DB36B', C: '#9aa4b2' };
      const PIE_LAB = { W: 'Blanc', U: 'Bleu', B: 'Noir', R: 'Rouge', G: 'Vert', C: 'Incolore' };
      const pieNum = (x) => String(Math.round((Number(x) || 0) * 10) / 10).replace('.', ',');
      const manaPie = (title, counts, tip) => {
        const vals = (ms ? ms.colors : []).map((c) => ({ c, v: Math.max(0, Number(counts && counts[c]) || 0) })).filter((x) => x.v > 0);
        const total = vals.reduce((t, x) => t + x.v, 0);
        let svg = '';
        if (total > 0) {
          if (vals.length === 1) svg = `<circle cx="50" cy="50" r="48" fill="${PIE_COL[vals[0].c]}"/>`;
          else {
            let a = -Math.PI / 2; const ps = [];
            for (const s of vals) {
              const a2 = a + s.v / total * Math.PI * 2;
              const x1 = 50 + 48 * Math.cos(a), y1 = 50 + 48 * Math.sin(a), x2 = 50 + 48 * Math.cos(a2), y2 = 50 + 48 * Math.sin(a2);
              const lg = a2 - a > Math.PI ? 1 : 0;
              ps.push(`<path d="M50 50 L${x1.toFixed(2)} ${y1.toFixed(2)} A48 48 0 ${lg} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z" fill="${PIE_COL[s.c]}" stroke="#151a20" stroke-width="1.2"><title>${PIE_LAB[s.c]} : ${pieNum(s.v)} (${Math.round(s.v / total * 100)} %)</title></path>`);
              a = a2;
            }
            svg = ps.join('');
          }
        }
        const leg = vals.map((x) => {
          const pc = Math.round(x.v / total * 100);
          return `<span class="dv-pie-li" title="${PIE_LAB[x.c]} : ${pieNum(x.v)} (${pc} %)"><b>${pieNum(x.v)}</b><span class="dv-pie-pc">${pc} %</span><span class="pip sym" style="background-image:url(img/mana/${x.c}.svg)"></span></span>`;
        }).join('');
        return `<div class="dv-pie-box"><div class="dv-pie-t" title="${esc(tip)}">${esc(title)}</div>
          <div class="dv-pie-row"><div class="dv-pie-c">${total ? `<svg class="dv-pie" viewBox="0 0 100 100" role="img" aria-label="${esc(title)}">${svg}</svg>` : '<span class="muted">—</span>'}</div>
          <div class="dv-pie-l">${leg || '<span class="muted">aucun</span>'}</div></div></div>`;
      };
      // Le badge « Combo » classe la stratégie ; les boucles sont visibles indépendamment du classement.
      const loops = an && !edit ? MT.Deck.infiniteCombos(dk.cards, db) : [];
      // État déplié/replié des sections (mémorisé le temps de la fenêtre ouverte)
      const dvOpen = modal.dvOpen || {};
      const secOpen = (k, dflt) => ((k in dvOpen ? dvOpen[k] : !!dflt) ? ' open' : '');
      // ---------- Upgrades EDHREC (js/edhrec-upgrades.js) ----------
      const euNorm = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
      const euOwn = new Set();
      for (const e of (dk.cards || [])) { const d = db[e.key] || {}; if (d.name) euOwn.add(euNorm(d.name)); if (d.nameFr) euOwn.add(euNorm(d.nameFr)); }
      const euKey = (dk.cards || []).filter((e) => e.cmd).map((e) => String((db[e.key] || {}).name || e.key).split(' // ')[0]).map(euNorm).sort().join('|');
      const eu = (MT.edhrecUpgrades && MT.edhrecUpgrades[euKey]) || null;
      const euName = (e) => { const d = db[e.key] || {}; return d.nameFr || d.name || '?'; };
      const euPct = (d) => String(Math.round((Number(d) || 0) * 10) / 10).replace('.', ',') + ' %';
      const euSyn = (s) => { const v = Math.round((Number(s) || 0) * 100); return (v > 0 ? '+' : '') + v + ' %'; };
      const euThumb = (img, nom) => `<span class="dv-th-item"${img ? ` data-zimg="${esc(img)}" data-img="${esc(img)}"` : ''} title="${esc(nom)}">${img ? `<span class="dv-th"><img src="${esc(img)}" alt="" loading="lazy" draggable="false"></span>` : '<span class="dv-th none">🃏</span>'}</span>`;
      const euRow = (img, nom, s, d) => `<div class="dv-up-row">${euThumb(img, nom)}<span class="dv-up-n"><b>${esc(nom)}</b></span><span class="dv-up-s" title="Écart de synergie EDHREC avec ce commandant">Synergie <b>${euSyn(s)}</b></span><span class="dv-up-s" title="Part des decks de ce commandant qui jouent la carte">Inclus <b>${euPct(d)}</b></span></div>`;
      let upBody = '';
      if (!eu) upBody = `<div class="muted">${MT.edhrecUpgrades ? 'Pas encore de données EDHREC pour ce commandant.' : 'Suggestions EDHREC indisponibles.'}</div>`;
      else {
        const euSy = eu.sy.filter((x) => !euOwn.has(euNorm(x[0])));
        const euPop = eu.pop.filter((x) => !euOwn.has(euNorm(x[0])) && !euSy.some((y) => euNorm(y[0]) === euNorm(x[0])));
        const euSt = new Map(); for (const row of eu.st) euSt.set(euNorm(row[0]), [row[1], row[2]]);
        const cuts = [];
        for (const e of (dk.cards || [])) {
          if (e.cmd) continue;
          const d = db[e.key] || {};
          if (/\bBasic\b/.test(d.type || '')) continue;
          const r = euSt.get(euNorm(d.name)) || euSt.get(euNorm(d.nameFr));
          if (!r) continue;
          cuts.push({ key: e.key, nom: euName(e), s: r[0], d: r[1], score: r[1] - 100 * r[0] });
        }
        cuts.sort((x, y) => x.score - y.score);
        const cutList = cuts.slice(0, 8);
        upBody = '<div class="muted">D’après les decks EDHREC de ce commandant. Suggestions indicatives, à adapter à ta table.</div>';
        if (euSy.length) upBody += `<div class="dv-up-g"><h4>🔥 Meilleures synergies avec le commandant</h4><div class="dv-up-list">${euSy.map((x) => euRow(x[2], x[1] || x[0], x[3], x[4])).join('')}</div></div>`;
        if (euPop.length) upBody += `<div class="dv-up-g"><h4>📈 Les plus jouées avec ce commandant</h4><div class="dv-up-list">${euPop.map((x) => euRow(x[2], x[1] || x[0], x[3], x[4])).join('')}</div></div>`;
        if (!euSy.length && !euPop.length) upBody += '<div class="muted">Ton deck joue déjà toutes les cartes recommandées par EDHREC pour ce commandant.</div>';
        upBody += `<div class="dv-up-g"><h4>✂️ Cartes à retirer <span class="muted">(les moins jouées avec ce commandant)</span></h4>${cutList.length ? `<div class="dv-up-list">${cutList.map((c) => `<div class="dv-up-row">${roundThumb(c.key, c.nom, 1)}<span class="dv-up-n"><b>${esc(c.nom)}</b></span><span class="dv-up-s" title="Part des decks de ce commandant qui jouent la carte">Inclus <b>${euPct(c.d)}</b></span><span class="dv-up-s" title="Écart de synergie EDHREC avec ce commandant">Synergie <b>${euSyn(c.s)}</b></span></div>`).join('')}</div>` : '<div class="muted">Aucune carte du deck n’est assez peu jouée pour être proposée.</div>'}</div>`;
        upBody += `<a class="dv-up-link" href="${esc(eu.u)}" target="_blank" rel="noopener noreferrer">Page EDHREC de ${esc(eu.n)} (anglais) ↗</a>`;
      }
      const upSec = `<details class="dv-sec dv-sec-up" data-dvsec="up"${secOpen('up', 1)}>
        <summary><span class="dv-sec-h"><span class="blk-title">⬆️ Upgrade</span><span class="dv-sec-r muted">selon EDHREC</span></span></summary>
        <div class="dv-sec-c dv-up">${upBody}</div>
      </details>`;
      const loopSec = `<details class="dv-sec dv-sec-combo" data-dvsec="combo"${secOpen('combo', 1)}>
        <summary><span class="dv-sec-h"><span class="blk-title">♾️ Combos (${loops.length})</span></span></summary>
        <div class="dv-sec-c">${loops.length ? `<div class="muted">Cartes présentes dans le deck. Vérifie les conditions avant de lancer une boucle. Le Bracket reste inchangé.</div>
        ${loops.map(r => {
          const pieces = r.keys.map((key, i) => ({ key, name: db[key].nameFr || db[key].name || r.cards[i] }));
          return `<details class="dv-loop"><summary><span class="dv-loop-head"><span class="dv-loop-cards">${pieces.map(x => roundThumb(x.key, x.name, 1)).join('')}</span></span><span class="dv-loop-res">${esc(r.result)}</span></summary>
            <div class="dv-steps">
              <p><b>Conditions :</b> ${esc(r.setup)}</p>
              <p><b>${r.once ? 'Déroulé' : 'Boucle'} :</b> ${esc(r.loop)}</p>
              ${r.id ? `<a href="https://commanderspellbook.com/combo/${encodeURIComponent(r.id)}/" target="_blank" rel="noopener noreferrer">Fiche Commander Spellbook (anglais) ↗</a>` : ''}
            </div></details>`;
        }).join('')}` : '<div class="muted">Aucun combo reconnu dans le catalogue.</div>'}</div>
      </details>`;
      const anaSec = an && !edit ? `<details class="dv-sec dv-sec-ana" data-dvsec="ana"${secOpen('ana', 1)}>
        <summary><span class="dv-sec-h"><span class="blk-title">📊 Analyse</span>${mechs.length ? `<span class="dv-ana-mechs">${mechs.map((m) => `<span class="dv-mech" data-tip="${esc(m.label + ' — ' + m.count + ' carte' + (m.count > 1 ? 's' : '') + ' : ' + m.note)}">${esc(m.label)}</span>`).join('')}</span>` : ''}</span></summary>
        <div class="dv-sec-c">
          <div class="dv-ana-c">
            <span>Moyenne <b>${mvTxt(an.avgWithoutLands)}</b> sans terrains <span class="muted">(avec : ${mvTxt(an.avgWithLands)})</span></span>
            <span>Médiane <b>${mvTxt(an.medianWithoutLands)}</b> sans terrains <span class="muted">(avec : ${mvTxt(an.medianWithLands)})</span></span>
            <span>Total <b>${mvTxt(an.totalMv)}</b></span>
            <span class="muted">${an.spellCount} sorts · ${an.landCount} terrains</span>
          </div>
          <div class="dv-charts">
            <div class="dv-curve">
              <div class="dv-ctabs"><b class="dv-ctit">Courbe de mana</b>${[['spells', 'Tous les sorts'], ['permanents', 'Permanents']].map(([k, l]) => `<button class="small ${cmode === k ? 'primary' : 'ghost'}" data-dvcm="${k}">${l}</button>`).join('')}</div>
              <div class="dv-bars">${cdata.map((v, i) => {
                const h = v ? Math.max(5, Math.round(v / cmax * 64)) : 0;
                return `<button class="dv-bar ${csel === i ? 'on' : ''}" data-dvb="${i}" title="${v} carte(s) à coût ${i === 7 ? '7+' : i}"><span class="dv-bn">${v || '0'}</span><span class="dv-bf" style="height:${h}px"></span><span class="dv-bx">${i === 7 ? '7+' : i}</span></button>`;
              }).join('')}</div>
            </div>
            ${ms ? `<div class="dv-pies">${manaPie('Production de mana', ms.production, 'Sources (terrains, rituels, artefacts, créatures) pouvant produire chaque couleur')}${manaPie('Manas sur les cartes', ms.pips, 'Nombre total de symboles de mana colorés dans les coûts des cartes (hybrides comptés pour moitié)')}</div>` : ''}
          </div>
          ${selCards ? `<div class="dv-sel"><b>Coût ${csel === 7 ? '7+' : csel}</b>${selCards.length ? ` <span class="muted">· ${selCards.reduce((t, x) => t + (Number(x.n) || 0), 0)} carte(s)</span><div class="dv-sel-cards">${selCards.map((x) => roundThumb(x.key, x.name, x.n)).join('')}</div>` : ' <span class="muted">· aucune carte</span>'}</div>` : '<div class="dv-sel muted">Touche une barre pour voir les cartes de ce coût.</div>'}
        </div>
      </details>` : '';
      const brkSec = br && !edit ? `<details class="dv-sec dv-sec-brk" data-dvsec="brk"${secOpen('brk', 1)}>
        <summary><span class="dv-sec-h"><span class="blk-title dv-brkt" title="Bracket estimé automatiquement (règles officielles du 14 décembre 2026)">Bracket ${br.bracket} · ${esc(br.label)}</span></span></summary>
        <div class="dv-sec-c"><div class="dv-brd">
          <div class="muted">Estimation indicative · règles du 14 décembre 2026</div>
          <ul>
            <li><div class="dv-brd-li"><span>Game Changers (${br.gcCount}) :</span>${brThumbs(br.gameChangers)}</div></li>
            <li><div class="dv-brd-li"><span>Permanent Fast Mana (${br.fastCount}) :</span>${brThumbs(br.fastMana)}</div></li>
            <li><div class="dv-brd-li"><span>Tours supplémentaires (${br.extraTurnCount}) :</span>${brThumbs(br.extraTurns)}</div></li>
            <li><div class="dv-brd-li"><span>Terrain denial massive (${br.massLandCount}) :</span>${brThumbs(br.massLandDenial)}</div></li>
          </ul>
          ${br.bracket <= 2 ? '<div class="muted">Les brackets 1 et 2 ont les mêmes restrictions : seul le thème ou l’intention les distingue.</div>' : ''}
        </div></div>
      </details>` : '';
      // Liste du deck : trois formats d'affichage (texte, miniatures rondes, cartes avec nom)
      let dvf = 'text';
      try { dvf = LS.get('mt.dvf', 'text') || 'text'; } catch (err) { dvf = 'text'; }
      if (edit || !['text', 'round', 'card'].includes(dvf)) dvf = 'text';
      const myArtsV = LS.get('mt.arts', {});
      const dkIdV = dk.id || '';
      const gCount = (rows) => rows.reduce((t, e) => t + (Number(e.n) || 0), 0);
      const gName = (e) => { const d = db[e.key] || {}; return d.nameFr || d.name || '?'; };
      const textGroups = grouped.map((grp) => `<div class="dv-g"><h4>${grp.label} (${gCount(grp.rows)})</h4>${grp.rows.map((e) => {
        const d = db[e.key] || {}; const a = artEffectif(dkIdV, e.key, myArtsV); const i = dk.cards.indexOf(e);
        const tools = edit && !grp.comp ? `<span class="dv-t"><button class="small ghost" data-dvm="${i}" title="Enlever un exemplaire">−</button>${/\bBasic\b/.test(d.type || '') || /any number of cards named/i.test(d.text || '') ? `<button class="small ghost" data-dvp="${i}" title="Ajouter un exemplaire">+</button>` : ''}</span>` : '';
        const img = (a && a.img) || d.img || '';
        const back = backOf(d, { img, imgBack: (a && a.imgBack) || '' });
        return `<div class="dv-r" data-key="${esc(e.key)}" title="Clic : changer l’illustration"><span class="grow"><span class="dv-nm" data-key="${esc(e.key)}" data-img="${esc(img)}" data-zimg="${esc(img)}"${back ? ` data-back="${esc(back)}"` : ''}>${e.n} ${esc(gName(e))}${a ? ' <span class="muted">🎨</span>' : ''}</span></span>${tools}</div>`;
      }).join('')}</div>`).join('');
      const roundGroups = grouped.map((grp) => `<div class="dv-g"><h4>${grp.label} (${gCount(grp.rows)})</h4><div class="dv-thumbs">${grp.rows.map((e) => roundThumb(e.key, gName(e), e.n)).join('')}</div></div>`).join('');
      const cardGroups = grouped.map((grp) => `<div class="dv-g"><h4>${grp.label} (${gCount(grp.rows)})</h4><div class="dv-cards">${grp.rows.map((e) => {
        const d = db[e.key] || {}; const nm = gName(e); const img = cardArt(e.key) || d.img || ''; const back = cardBack(e.key, img);
        return `<div class="dv-card" data-key="${esc(e.key)}"${img ? ` data-zimg="${esc(img)}" data-img="${esc(img)}"` : ''}${back ? ` data-back="${esc(back)}"` : ''} title="Clic : changer l’illustration"><span class="dv-card-im">${img ? `<img src="${esc(img)}" alt="" loading="lazy" draggable="false">` : '🃏'}${e.n > 1 ? `<b class="dv-th-n">${e.n}</b>` : ''}</span><span class="dv-card-n">${esc(nm)}</span></div>`;
      }).join('')}</div></div>`).join('');
      const listViews = `${edit ? '' : `<span class="dv-views" role="group" aria-label="Format d’affichage de la liste du deck">${[['text', 'Texte', 'Voir le deck en format texte'], ['round', 'Miniatures', 'Voir le deck en format miniature (rond)'], ['card', 'Cartes', 'Voir le deck en format carte normal, avec le nom de la carte en dessous']].map(([k, l, t]) => `<button type="button" class="small ${dvf === k ? 'primary' : 'ghost'}" data-dvview="${k}" data-tip="${esc(t)}" title="${esc(t)}" aria-pressed="${dvf === k ? 'true' : 'false'}">${l}</button>`).join('')}</span>`}`;
      const listHtml = dvf === 'round' ? `<div class="dv-groups">${roundGroups}</div>` : dvf === 'card' ? `<div class="dv-groups">${cardGroups}</div>` : `<div class="dv">${textGroups}</div>`;
      const listSec = `<details class="dv-sec dv-sec-list" data-dvsec="list"${edit ? ' open' : secOpen('list', 1)}>\n        <summary><span class="dv-sec-h"><span class="blk-title">🃏 Liste du deck</span>${listViews}</span></summary>\n        <div class="dv-sec-c">${listHtml}</div>\n      </details>`;
      const gapInfo = (MT.Rules && MT.Rules.coverage) ? auditDeck(dk.db || {}, dk.cards || []) : null;
      const gapCards = gapInfo ? (gapInfo.gaps || []) : [];
      let gapPopHtml = '';
      if (!gapInfo) gapPopHtml = '<span class="muted">Le moteur n’est pas encore chargé.</span>';
      else {
        gapPopHtml = `<b class="dv-fmt-tit">🔍 Automatisation — ${esc(dk.name)}</b><span class="dv-gap-msg"><b>${gapInfo.ok}/${gapInfo.total} cartes jouées entièrement.</b>${gapCards.length === 1 ? ' Cette carte demandera ton arbitrage à la main (clic droit → « ✨ Autre effet de carte… »).' : gapCards.length ? ` Les ${gapCards.length} autres demanderont ton arbitrage à la main (clic droit → « ✨ Autre effet de carte… »).` : ' Rien à faire à la main.'}</span>`;
        if (gapCards.length) gapPopHtml += gapCards.map((x) => {
          const def = x.img || ((dk.db || {})[x.k] || {}).img || '';
          const saved = x.k ? ((artEffectif(dk.id, x.k, LS.get('mt.arts', {})) || {}).img) : '';
          const img = saved || def;
          return `<span class="dv-fmt-row">${img ? `<span class="dv-th" data-zimg="${esc(img)}" data-img="${esc(img)}"><img src="${esc(img)}" alt="" loading="lazy" draggable="false"></span>` : '<span class="dv-th none">🃏</span>'}<span class="grow"><b>${esc(x.n)}</b> — <i>${esc(x.w)}</i></span></span>`;
        }).join('');
      }
      const gapWrap = `<span class="dv-fmt-wrap"><button type="button" class="small ghost" data-dvgaps="${esc(dk.id)}" title="Quelles cartes ne sont pas jouées automatiquement ?">🔍</button><span class="dv-fmt-pop dv-gap-pop" role="tooltip"><span class="dv-fmt-box">${gapPopHtml}</span></span></span>`;
      box.innerHTML = `<div class="mh dv-mh"><h3>${esc(dk.name)} <span class="by">par <b${(() => { const c = nameColor(pubN(dk.author)); return c ? ` style="color:${esc(c)}"` : ''; })()}>${esc(pubN(dk.author) || '?')}</b></span></h3>
        <span class="dv-acts">${duelBadge}${multiBadge}${gapWrap}<button type="button" class="small ghost dv-fav${estFavDeck ? ' on' : ''}" data-dvfav data-tip="${estFavDeck ? 'Retirer des favoris' : 'Épingler en favori'}" title="${estFavDeck ? 'Retirer des favoris' : 'Ajouter aux favoris'}" aria-pressed="${estFavDeck ? 'true' : 'false'}">⭐</button>${mine ? `<button class="small ghost" data-dvren data-tip="Renommer le deck" title="Renommer ce deck" aria-label="Renommer ce deck">📝</button><button class="small ${edit ? 'primary' : 'ghost'}" data-dvedit data-tip="${edit ? 'Terminer la modification' : 'Modifier le deck'}" title="${edit ? 'Terminer la modification' : 'Modifier ce deck'}" aria-label="${edit ? 'Terminer la modification' : 'Modifier ce deck'}">${edit ? '✓' : '🛠️'}</button><button class="small ghost dv-ico${delArmed ? ' armed' : ''}" data-dvdel data-tip="${delArmed ? 'Confirmer la suppression' : 'Supprimer le deck'}" title="${delArmed ? 'Appuie encore pour supprimer' : 'Supprimer ce deck (pour tout le monde)'}">${delArmed ? '✓' : '🗑'}</button>` : ''}<button class="small ghost" data-close>Fermer</button></span><span class="dv-mh-brk" aria-hidden="true"></span></div>
        <div class="mb">${edit ? `<div class="lib-bar"><input id="dvAdd" type="search" placeholder="Ajouter une carte : nom en français ou en anglais" autocomplete="off"><button class="small primary" data-dvadd>Ajouter</button><select id="dvAddMode" title="Ajouter la carte au deck principal ou l'ajouter comme commandant"><option value="main" selected>Au deck principal</option><option value="cmd">Comme commandant</option></select><span class="muted" id="dvAddSt"></span></div>` : ''}
        ${errs.length ? `<div class="status err">⚠ Deck non valide :<br>• ${errs.map(esc).join('<br>• ')}</div>` : ''}
        ${listSec}
        ${anaSec}
        ${brkSec}
        ${loopSec}
        ${upSec}</div>`;
      box.querySelectorAll('details.dv-sec').forEach((d) => {
        d.addEventListener('toggle', () => { modal.dvOpen = modal.dvOpen || {}; modal.dvOpen[d.dataset.dvsec] = d.open; });
      });
      box.onmouseover = null;
      const inp = $('#dvAdd'); if (inp) { inp.onkeydown = (e) => { if (e.key === 'Enter') deckEditAdd(); }; if (first || modal.focusAdd) { inp.focus(); modal.focusAdd = false; } }
      const placeFmt = (w) => {
        const pop = w.querySelector('.dv-fmt-pop'), b = w.querySelector('.dv-fmt') || w.querySelector('button'); if (!pop || !b) return;
        const br = b.getBoundingClientRect(), wr = w.getBoundingClientRect();
        const modalRect = (document.getElementById('modal') || document.documentElement).getBoundingClientRect();
        const pw = pop.offsetWidth || Math.min(320, innerWidth * 0.8);
        const minL = Math.max(8, modalRect.left + 8), maxR = Math.min(innerWidth - 8, modalRect.right - 8);
        let left = br.left + br.width / 2 - pw / 2;
        if (left + pw > maxR) left = maxR - pw;
        if (left < minL) left = minL;
        pop.style.left = (left - wr.left) + 'px'; pop.style.transform = 'none';
      };
      box.querySelectorAll('.dv-fmt-wrap').forEach((w) => {
        const b = w.querySelector('.dv-fmt') || w.querySelector('button');
        const open = () => {
          box.querySelectorAll('.dv-fmt-wrap.open').forEach((x) => { if (x !== w) x.classList.remove('open'); });
          w.classList.add('open'); placeFmt(w);
        };
        w.addEventListener('mouseenter', () => placeFmt(w));
        let holdT = 0, sx = 0, sy = 0;
        const cancel = () => { clearTimeout(holdT); holdT = 0; };
        const start = (ev) => {
          if (ev.pointerType && ev.pointerType !== 'touch' && ev.type !== 'touchstart') return;
          const t = (ev.touches && ev.touches[0]) || ev;
          if (!t || t.clientX == null) return;
          sx = t.clientX; sy = t.clientY; cancel();
          holdT = setTimeout(() => { holdT = 0; fmtHoldAt = Date.now(); open(); }, 450);
        };
        const move = (ev) => {
          const t = (ev.touches && ev.touches[0]) || ev;
          if (t && t.clientX != null && (Math.abs(t.clientX - sx) > 10 || Math.abs(t.clientY - sy) > 10)) cancel();
        };
        b.addEventListener('pointerdown', start);
        b.addEventListener('pointermove', move, { passive: true });
        b.addEventListener('pointerup', cancel);
        b.addEventListener('pointercancel', cancel);
        b.addEventListener('pointerleave', cancel);
        b.addEventListener('touchstart', start, { passive: true });
        b.addEventListener('touchmove', move, { passive: true });
        b.addEventListener('touchend', cancel, { passive: true });
        b.addEventListener('touchcancel', cancel, { passive: true });
        b.addEventListener('contextmenu', (ev) => { ev.preventDefault(); fmtHoldAt = Date.now(); open(); });
      });
    } else if (modal.type === 'library') {
      const sc0 = searchCtx() || { p: me(), other: false };
      const p = sc0.p; const sp = p && p.search;
      const inGy = !!(sp && (sp.zone === 'graveyard' || sp.zone === 'hand'));
      const inHand = !!(sp && sp.zone === 'hand');
      const lib = inGy ? p.zones[sp.zone] : sp && sp.top ? p.zones.library.filter((id) => sp.top.includes(id)) : p.zones.library;
      const hadFocus = document.activeElement && document.activeElement.id === 'libQ';
      const bindBar = (fill, dflt) => {
        const q = $('#libQ'); if (!q) return;
        q.oninput = () => { modal.q = q.value; fill(); };
        box.querySelector('.lib-bar').onclick = (e) => {
          const rs = e.target.closest('[data-lreset]');
          if (rs) {
            modal.q = ''; modal.ty = dflt || ''; q.value = '';
            box.querySelectorAll('[data-lty]').forEach((x) => { const on = (x.dataset.lty || '') === (modal.ty || ''); x.classList.toggle('primary', on); x.classList.toggle('ghost', !on); });
            fill(); return;
          }
          const t = e.target.closest('[data-lty]'); if (!t) return; modal.ty = t.dataset.lty; box.querySelectorAll('[data-lty]').forEach((x) => { x.classList.toggle('primary', x === t); x.classList.toggle('ghost', x !== t); }); fill();
        };
        // Sur un téléphone, ne pas ouvrir le clavier tout seul : iOS agrandit la page pour le champ et la laisse zoomée.
        const petitEcran = Math.min(screen.width || 9999, screen.height || 9999) <= 640;
        if (hadFocus || (first && !petitEcran)) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
      };
      if (sp) {
        // Filtres : « Valides » (par défaut), « Tout » (toute la bibliothèque, pour la consulter), puis chaque type présent.
        const valid = lib.filter((id) => R().matchSearch(shim(), V.cards[id], sp));
        const multi = (sp.n || 1) > 1;
        const sKey = [sp.key || '', sp.src || '', sp.zone || '', sp.n || 1, sp.picked || 0].join('|');
        if (!Array.isArray(modal.sel) || modal.sKey !== sKey) { modal.sKey = sKey; modal.sel = []; }
        const destFr = (d) => ({ bft: 'engagé', bf: 'champ de bataille', hand: 'main', gy: 'cimetière', ex: 'exil', exile: 'exil', top: 'dessus', bottom: 'dessous', mark: 'retenue' }[d] || d || '');
        // Reconstruire la fenêtre (synchro d'état, sélection d'une carte…) ne doit pas faire remonter
        // la grille en haut : on garde le défilement tant que c'est la même recherche.
        const mKey = [sp.key || '', sp.src || '', sp.zone || '', sp.n || 1, sp.picked || 0].join('|');
        const mbOld = box.querySelector('.mb');
        const keepMb = !first && modal._mbKey === mKey && mbOld ? { t: mbOld.scrollTop, l: mbOld.scrollLeft } : null;
        modal._mbKey = mKey;
        if (modal.ty == null) modal.ty = 'valid';
        const fill = () => {
          const base = modal.ty === 'valid' ? valid : lib;
          const ids = libFilter(base, modal.ty === 'valid' ? '' : modal.ty).sort((a, b) => (valid.includes(b) - valid.includes(a)) || cname(V.cards[a].key).localeCompare(cname(V.cards[b].key)));
          libNSet(ids.length, lib.length, !!modal.q || modal.ty !== 'valid');
          $('#libGrid').innerHTML = ids.map((id) => {
            const k = multi ? modal.sel.indexOf(id) : -1;
            const cls = (valid.includes(id) ? 'match' : 'nomatch') + (k >= 0 ? ' picked' : '');
            let inner = valid.includes(id) ? '<span class="okbadge">✓ valide</span>' : '';
            if (k >= 0) {
              const ord = k === 0 ? '1er' : k === 1 ? '2e' : (k + 1) + 'e';
              const dest = sp.dests ? sp.dests[Math.min((sp.picked || 0) + k, sp.dests.length - 1)] : '';
              inner = `<span class="okbadge sel">✓ ${ord}${dest ? ' · ' + esc(destFr(dest)) : ''}</span>`;
            }
            return cardHTML(id, 'grid', { cls, inner });
          }).join('')
            || `<span class="muted">${modal.q || modal.ty !== 'valid' ? 'Aucune carte ne correspond à ce filtre.' : inGy ? (inHand ? 'Aucune carte valide dans ta main.' : 'Aucune carte valide dans ton cimetière.') : 'Aucune carte valide dans ta bibliothèque.'}</span>`;
        };
        const left = Math.max(0, sp.n - sp.picked - modal.sel.length);
        const valider = multi ? `<button data-searchok class="primary" ${modal.sel.length ? '' : 'disabled'}>Valider (${modal.sel.length}/${sp.n})</button>` : '';
        const fermer = multi && modal.sel.length && !sp.picked ? 'Annuler' : sp.picked ? 'Terminer' : 'Ne rien prendre';
        box.innerHTML = `<div class="mh"><h3>${inHand ? '✋ Main' : inGy ? '🪦 Cimetière' : sp.top ? '👁 Dessus de la bibliothèque' : '🔎 Recherche'}${sc0.other ? ' (Opposition Agent : bibliothèque adverse)' : ''} : ${esc(sp.label)}</h3>
          ${sc0.other ? `<button data-searchdone class="${multi ? 'ghost' : 'primary'}">Ne rien trouver</button>${valider}` : `<button data-close class="${multi ? 'ghost' : 'primary'}">${fermer}</button>${valider}`}</div>
          ${tgreCard(sp.key, p)}
          <div class="mb"><p class="muted" style="margin-top:0">${multi ? `Choisis jusqu’à ${sp.n - sp.picked} carte${sp.n - sp.picked > 1 ? 's' : ''} (encadrées en vert avec leur numéro), puis appuie sur « Valider ».` : (left > 1 ? `Encore ${left} cartes à prendre.` : 'Clique sur la carte à prendre.')} Les cartes valides sont marquées « ✓ valide ».${inGy ? (inHand ? ' « Tout » affiche toute ta main.' : ' « Tout » affiche tout ton cimetière.') : sp.top ? (sp.rest === 'gy' ? ' Les autres iront au cimetière.' : sp.rest ? ' Les autres iront au-dessous de la bibliothèque, dans un ordre aléatoire.' : '') : ' La bibliothèque sera mélangée automatiquement.'}</p>
          ${libBar(lib, valid)}
          <div class="grid search" id="libGrid"></div></div>`;
        fill(); bindBar(fill, 'valid');
        { const ok = box.querySelector('[data-searchok]'); if (ok) ok.onclick = () => {
          if (!modal.sel || !modal.sel.length) return;
          act({ type: 'searchPicks', ids: modal.sel.slice(), done: true });
          fermerModalSansAction(); renderGame();
        }; }
        if (keepMb) { const mb = box.querySelector('.mb'); if (mb) { mb.scrollTop = keepMb.t; mb.scrollLeft = keepMb.l; } }
        { const nd = box.querySelector('[data-searchdone]'); if (nd) nd.onclick = () => { act({ type: 'searchDone' }); fermerModalSansAction(); renderGame(); }; }
        if (sc0.other) { const h = box.querySelector('.mb p.muted'); if (h) h.textContent = h.textContent.replace('La bibliothèque sera mélangée automatiquement.', 'Tu contrôles cette recherche (Opposition Agent) : tu choisis à la place de l’adversaire, ou « Ne rien trouver ».'); }
        else { const oaNow = (MT.Rules && MT.Rules._fg && MT.Rules._fg.oaCtrl && V) ? MT.Rules._fg.oaCtrl(V) : null;
          if (oaNow && oaNow !== PID) { const h = box.querySelector('.mb p.muted'); if (h) h.textContent = `⚠ ${(V.players[oaNow] || {}).name || 'Un adversaire'} contrôle ta recherche (Opposition Agent) : les cartes sont choisies par ${(V.players[oaNow] || {}).name || 'cet adversaire'}. ` + h.textContent; } }
        return;
      }
      const ids0 = p.searching ? lib : lib.filter((id) => p.peek.includes(id));
      const surv = !p.searching && Array.isArray(p.survIds); // surveillance en cours (surveil) : cimetière au lieu du dessous
      const keepShuffle = $('#shuffleOnClose') ? $('#shuffleOnClose').checked : p.searching;
      const fill = () => {
        const ids = p.searching ? libFilter(ids0) : ids0;
        libNSet(ids.length, ids0.length, !!(p.searching && (modal.q || modal.ty)));
        if (p.searching) {
          $('#libGrid').innerHTML = ids.map((id) => cardHTML(id, 'grid', { inner: `<span class="idx">${lib.indexOf(id) + 1}</span>` })).join('')
            || `<span class="muted">${modal.q || modal.ty ? 'Aucune carte ne correspond à ce filtre.' : 'Plus rien à regarder.'}</span>`;
          return;
        }
        $('#libGrid').innerHTML = ids.map((id, k) => `<div class="peek-cell">
          ${cardHTML(id, 'grid', { inner: `<span class="idx">${lib.indexOf(id) + 1}</span>` })}
          ${surv ? `<button class="small peek-bottom" data-peek-gy="${esc(id)}" title="Mettre cette carte au cimetière (surveillance)">🪦 Cimetière</button>`
            : `${ids.length > 1 ? `<div class="peek-acts"><button class="small ghost" data-peek-up="${esc(id)}" title="Monter dans l’ordre du dessus" ${k === 0 ? 'disabled' : ''}>↑</button><button class="small ghost" data-peek-down="${esc(id)}" title="Descendre dans l’ordre du dessus" ${k === ids.length - 1 ? 'disabled' : ''}>↓</button></div>` : ''}
          <button class="small peek-bottom" data-peek-bottom="${esc(id)}" title="Mettre cette carte sous la bibliothèque">↧ Sous la bibliothèque</button>`}
        </div>`).join('')
          || `<span class="muted">Plus rien à regarder.</span>`;
      };
      const regardN = ids0.length;
      box.innerHTML = `<div class="mh"><h3>${p.searching ? 'Ma bibliothèque (' + lib.length + ')' : surv ? '👁 Surveillance' : 'Dessus de ma bibliothèque'}</h3>
        ${p.searching ? `<label><input type="checkbox" id="shuffleOnClose" ${keepShuffle ? 'checked' : ''}> mélanger en fermant</label>` : ''}<button data-close class="primary">${p.searching ? 'Terminer' : surv ? '✓ Terminer' : '✓ Garder dessus'}</button></div>
        <div class="mb"><p class="muted" style="margin-top:0">${p.searching ? 'La carte n°1 est celle du dessus. Clic sur une carte pour la déplacer ou changer son illustration.' : surv ? 'Surveillance : clique sur « 🪦 Cimetière » pour la carte que tu veux mettre au cimetière ; les autres restent au-dessus de ta bibliothèque, dans le même ordre.' : regardN > 1 ? 'Les cartes sont numérotées dans l’ordre du dessus. ↑ ↓ changent l’ordre ; « Sous la bibliothèque » l’y place ; « Garder dessus » laisse les autres au-dessus.' : 'La carte n°1 est celle du dessus. « Sous la bibliothèque » l’y place ; « Garder dessus » la laisse au-dessus.'}</p>
        ${p.searching ? libBar(ids0) : ''}
        <div class="grid" id="libGrid"></div></div>`;
      fill(); bindBar(fill, '');
    } else if (modal.type === 'tokens' && first) {
      box.innerHTML = `<div class="mh"><h3>Créer un jeton</h3><button data-close>Fermer</button></div>
        <div class="mb">
          <div class="form-row"><input id="tokQ" placeholder="Nom du jeton en français ou en anglais (Trésor, Soldat, Zombie…)" style="flex:1"><button id="tokSearch" class="primary">Chercher</button>
          <label>Nombre <input id="tokN" type="number" min="1" max="20" value="1" style="width:64px"></label></div>
          <div class="form-row tok-quick">${['Trésor', 'Nourriture', 'Indice', 'Sang', 'Soldat', 'Zombie', 'Esprit', 'Gobelin', 'Saprobionte', 'Bête', 'Thoptère', 'Copie'].map((n) => `<button class="small ghost" data-tq="${n}">${n}</button>`).join('')}</div>
          <div id="tokRes" class="grid"></div>
          <h4>Ou un jeton personnalisé</h4>
          <div class="form-row"><input id="ctName" placeholder="Nom (ex. : Esprit volant)"><input id="ctPT" placeholder="Force/End. (ex. : 1/1)" style="width:140px"><input id="ctText" placeholder="Capacités (facultatif)" style="flex:1"><button id="ctBtn">Créer</button></div>
        </div>`;
      let results = [];
      const search = async () => {
        const q = $('#tokQ').value.trim(); if (!q) return;
        $('#tokRes').innerHTML = '<span class="muted">Recherche…</span>';
        try { results = await MT.Deck.searchTokens(q); } catch (err) { results = []; }
        $('#tokRes').innerHTML = results.length ? results.map((d, i) => `<div class="card" data-tok="${i}" data-key="${esc(d.key)}">${d.img ? `<img src="${esc(d.img)}" alt="">` : `<div class="tcard"><b>${esc(d.name)}</b></div>`}</div>`).join('') : '<span class="muted">Aucun jeton trouvé.</span>';
        for (const d of results) DB[d.key] = DB[d.key] || d;
      };
      $('#tokSearch').onclick = search;
      box.querySelector('.tok-quick').onclick = (e) => { const b = e.target.closest('[data-tq]'); if (b) { $('#tokQ').value = b.dataset.tq; search(); } };
      $('#tokQ').onkeydown = (e) => { if (e.key === 'Enter') search(); };
      $('#tokRes').onclick = (e) => {
        const el = e.target.closest('[data-tok]'); if (!el) return;
        actM({ type: 'token', pid: modal.pid, data: results[+el.dataset.tok], n: +$('#tokN').value || 1, x: modal.x, y: modal.y }); closeModal();
      };
      $('#ctBtn').onclick = () => {
        const name = $('#ctName').value.trim(); if (!name) return;
        const [pw, tg] = ($('#ctPT').value.trim() || '').split('/');
        actM({ type: 'token', pid: modal.pid, n: +$('#tokN').value || 1, x: modal.x, y: modal.y, data: { key: 'tok:custom:' + Date.now(), name, nameFr: name, type: 'Token Creature', typeFr: 'Jeton', text: $('#ctText').value.trim(), power: pw || null, toughness: tg || null, img: null } });
        closeModal();
      };
      setTimeout(() => $('#tokQ').focus(), 30);
    } else if (modal.type === 'gaps') {
      const g = gapReport || { gaps: [], total: 0, ok: 0 };
      box.innerHTML = `<div class="mh"><h3>🔍 Automatisation — ${esc(g.name || 'deck')}</h3><button data-close>Fermer</button></div><div class="mb">
        <p><b>${g.ok}/${g.total} cartes jouées entièrement.</b>${g.gaps.length === 1 ? ' Cette carte demandera ton arbitrage à la main (clic droit → « ✨ Autre effet de carte… »).' : g.gaps.length ? ` Les ${g.gaps.length} autres demanderont ton arbitrage à la main (clic droit → « ✨ Autre effet de carte… »).` : ' Rien à faire à la main.'}</p>
        ${g.gaps.length ? `<ul class="gaplist">${g.gaps.map((x) => {
          const def = x.img || (DB[x.k] || {}).img || '';
          const saved = x.k ? ((artEffectif((g && g.deckId) || '', x.k, LS.get('mt.arts', {})) || {}).img) : '';
          const img = saved || def;
          return `<li>${img ? `<span class="gap-art" data-zimg="${esc(img)}"${x.k ? ` data-key="${esc(x.k)}"` : ''} data-defimg="${esc(def)}" title="Survoler pour l’aperçu · clic : changer l’illustration"><img src="${esc(img)}" alt="" loading="lazy" draggable="false"></span>` : ''}<span class="grow"><b>${esc(x.n)}</b> — <i>${esc(x.w)}</i></span></li>`; }).join('')}</ul>` : ''}</div>`;
    } else if (modal.type === 'reveal') {
      const ks = (modal.keys || []).filter((k) => DB[k]);
      if (!ks.length) { closeModal(); return; }
      const rp = modal.by != null ? V.players[modal.by] : null;
      const rby = rp ? `<div class="revby">Révélée par <b style="color:${esc(pcolOf(rp) || 'inherit')}">${esc(rp.name || '?')}</b></div>` : '';
      const revImg = (k) => { const a = artOf(modal.by != null ? modal.by : PID, k) || {}; return a.img || (DB[k] || {}).img || ''; };
      box.innerHTML = `<div class="mh"><h3>👁 Carte révélée</h3><button data-close class="primary">Fermer</button></div>
        <div class="mb">${rby}<div class="revrow">${ks.map((k) => { const im = revImg(k); return `<figure class="revc" data-key="${esc(k)}"${im ? ` data-zimg="${esc(im)}"` : ''}><img src="${esc(im)}" alt=""><figcaption>${esc(cname(k))}</figcaption></figure>`; }).join('')}</div></div>`;
      return;
    } else if (modal.type === 'art') {
      box.innerHTML = `<div class="mh"><h3>${esc(modal.name || 'Commandant')}</h3><button data-close class="primary">Fermer</button></div>
        <div class="mb"><figure class="revc artbig"><img src="${esc(modal.src)}" alt=""></figure></div>`;
      return;
    } else if (modal.type === 'pay') {
      const c = V.cards[modal.id]; const d = c && DB[c.key];
      const srcs = (R().paySources && R().paySources(shim(), PID)) || [];
      if (!c || !d || !srcs.length) { closeModal(); return; }
      if (!modal.sel) modal.sel = new Set(); // rien de coché au départ : on choisit soi-même
      const mo = modal.opts || {};
      const msP = mo.modeSel && R().modeSpec ? R().modeSpec(d.text || '') : null;
      const extraP = msP && R().modeCost ? R().modeCost(msP, Array.isArray(mo.modeSel) ? mo.modeSel : String(mo.modeSel).split(',').map(Number)) : '';
      const costTxt = String(d.cost || '') + extraP;
      const chip = (x) => {
        const on = modal.sel.has(x.id); const cc = V.cards[x.id]; const nm = (DB[x.key] || {}).nameFr || (DB[x.key] || {}).name || '?';
        const img = ((artOf((cc && (cc.owner || cc.ctrl)) || PID, x.key) || {}).img) || ((DB[x.key] || {}).img || '');
        return `<button class="paysrc ${on ? 'on' : ''}" data-pay="${x.id}" data-key="${esc(x.key)}"${img ? ` data-zimg="${esc(img)}"` : ''} title="${esc(nm)}">
          ${img ? `<img src="${esc(img)}" alt="">` : ''}
          <span class="pnm">${esc(nm)}</span>
          <span class="psym">${manaTxt(x.syms.map((y) => y.split('').map((ch) => '{' + ch + '}').join('')).join(''))}</span></button>`;
      };
      const miss = missingFor(modal.sel, srcs, costTxt);
      const allOn = srcs.length > 0 && modal.sel.size === srcs.length;
      box.innerHTML = `<div class="mh"><h3>💧 Payer : ${esc(cname(c.key))} <span class="muted">${manaTxt(costTxt || '')}</span></h3><button data-close class="primary">Annuler</button></div>
        ${tgreCard(c.key)}
        <div class="mb paymb"><p class="muted paynote" style="margin-top:0">Choisis les sources à engager. Le coût final (réductions comprises) est calculé par le jeu : tout ce qui est coché peut être utilisé, rien d’autre ne le sera. Décoche un terrain pour le garder dégagé.</p>
        <div class="paygrid">${srcs.map(chip).join('')}</div>
        <div class="paymiss ${miss ? 'warn' : 'ok'}" id="payMiss">${miss ? `Il manque ${manaTxt(miss)}` : 'Assez de mana coché ✓'}</div>
        <div class="row paybar">
          <button class="small ghost" data-payall>${allOn ? 'Tout décocher' : 'Tout cocher'}</button>
          <span><button class="small ghost" data-payauto title="Laisser le jeu choisir (comme avant)">Automatique</button>
          <button class="primary" data-paygo>Payer et lancer</button></span></div></div>`;
      box.querySelectorAll('[data-pay]').forEach((el) => { el.onclick = () => {
        const id2 = el.dataset.pay; if (modal.sel.has(id2)) modal.sel.delete(id2); else modal.sel.add(id2);
        renderModal();
      }; });
      { const all = box.querySelector('[data-payall]'); if (all) all.onclick = () => { if (modal.sel.size === srcs.length) modal.sel.clear(); else srcs.forEach((x) => modal.sel.add(x.id)); renderModal(); }; }
      { const au = box.querySelector('[data-payauto]'); if (au) au.onclick = () => { const idc = modal.id; const o = modal.opts || {}; closeModal(); act(Object.assign({ type: 'cast', id: idc }, o)); }; }
      { const go = box.querySelector('[data-paygo]'); if (go) go.onclick = () => { const o = Object.assign({}, modal.opts || {}, { paySrc: [...modal.sel] }); const idc = modal.id; closeModal(); act(Object.assign({ type: 'cast', id: idc }, o)); }; }
      return;
    } else if (modal.type === 'pstats') {
      box.innerHTML = `<div class="mh"><h3>📊 Statistiques des joueurs</h3><button data-close class="primary">Fermer</button></div>` + pstatsHTML();
      const rst = box.querySelector('[data-pstats-reset]');
      if (rst) rst.onclick = () => {
        if (!confirm('Effacer toutes les statistiques enregistrées sur cet appareil ?')) return;
        LS.set('mt.pstats', {}); LS.set('mt.stats', {}); LS.set('mt.statLast', '');
        renderModal();
      };
      return;
    } else if (modal.type === 'help') {
      box.innerHTML = `<div class="mh"><h3>Commandes</h3><button data-close>Fermer</button></div><div class="mb">
        <h4>Déroulement automatique</h4>
        <ul>
        <li>Le tour avance tout seul : dégagement, entretien, pioche, phases, combat, fin de tour. Le bouton « ▶ Suivant » (ou <b>Espace</b>) passe la priorité et fait avancer l’étape.</li>
        <li><b>⏭ Finir le tour</b> (en bas de ton plateau) joue ton tour jusqu’au bout : il passe les phases, valide les déclarations d’attaquants et de bloqueurs vides, et ne s’arrête que si un effet demande une décision (choix ou cible à faire). Une bulle au centre de l’écran dit alors pourquoi il s’est arrêté.</li>
        <li><b>Double-clic</b> sur une carte en main : la lancer (elle va sur la pile) ou jouer le terrain. Tu peux aussi la glisser sur la pile. Les cartes jouables maintenant sont entourées de vert.</li>
        <li><b>Mana</b> : le coût est payé automatiquement avec tes terrains et sources de mana. Tu peux aussi cliquer sur un terrain pour mettre son mana dans ta réserve (pastilles à côté de ton nom) ; la réserve se vide à chaque étape.</li>
        <li>Les règles sont vérifiées : un terrain par tour, rituels et créatures seulement dans ta phase principale pile vide, pioche uniquement à l’étape de pioche, défausse jusqu’à 7 cartes en fin de tour, règle des légendaires, perte si tu pioches dans une bibliothèque vide…</li>
        <li>Les cartes qui changent les règles sont reconnues toutes seules : terrains supplémentaires (Exploration, Explorer, créatures « vous pouvez jouer un terrain supplémentaire »), flash pour tous tes sorts, pas de taille maximale de main, jouer le dessus de la bibliothèque ou des terrains depuis le cimetière, flashback, réductions et taxes de coût, pioche supplémentaire…</li>
        <li>Pour un effet que le moteur ne connaît pas : <b>clic droit</b> sur la carte → « ✨ Autre effet de carte… ».</li>
        <li>💡 La bulle <b>Rappels</b> (à droite) te dit ce que tu peux encore faire ce tour-ci : terrain pas joué, créatures prêtes à attaquer, sorts et capacités disponibles, mana qui va se perdre, cartes à défausser, effets à faire à la main…</li>
        <li>Quand quelqu’un lance un sort, les autres peuvent répondre avant qu’il se résolve. Les capacités déclenchées sont mises sur la pile automatiquement (✖ pour retirer une capacité facultative).</li>
        <li>Sorts à cibles : clique sur le nom d’un joueur, une carte ou un sort de la pile, puis valide.</li>
        <li>Combat : clique sur tes créatures pour attaquer, puis valide. Le défenseur clique sur sa créature puis sur l’attaquant. Les blessures, points de vie, vol, piétinement, contact mortel, lien de vie, initiative… sont calculés automatiquement.</li>
        <li>Clic droit sur un permanent : ses capacités activées (⚡), blessures, bonus jusqu’à la fin du tour.</li>
        <li><b>Arrêts</b> : « auto » s’arrête à tes phases principales et quand un adversaire joue quelque chose ; « partout » s’arrête à chaque étape (pour jouer des éphémères n’importe quand) ; « rapide » ne s’arrête presque jamais.</li>
        <li>Ce que le moteur ne sait pas faire est signalé par ✋ dans le journal : il suffit de le faire à la main.</li>
        </ul>
        <h4>Règles strictes et annulation</h4>
        <ul>
        <li>Par défaut (option de l’hôte « Règles strictes »), on ne peut pas engager/dégager une carte pour rien, ni reprendre en main une carte du champ de bataille : tout passe par le moteur.</li>
        <li>Si une carte n’est pas gérée : clic droit → <b>✋ Correction manuelle…</b> (l’action est signalée à tout le monde dans le journal).</li>
        <li><b>↶ Annuler</b> (ou Ctrl+Z) : annule ta dernière action, après accord des autres joueurs.</li>
        <li>« Chercher dans votre bibliothèque » (Avant-coureur, Croissance luxuriante…) : les cartes valides sont surlignées, case pour n’afficher qu’elles, filtres par type et recherche par nom (français ou anglais).</li>
        <li>Début de partie : 🎲 chacun clique sur son dé, le plus petit résultat choisit s’il commence. Le premier mulligan est gratuit.</li>
        <li>PV : 20 à 2 joueurs (le premier ne pioche pas), 40 à 3 ou plus (le premier pioche) ; l’hôte peut choisir 40 à 2 (règles multijoueur).</li>
        <li>💡 Rappels : ils disparaissent quand c’est fait ; le bouton ✓ masque un rappel jusqu’au tour suivant.</li>
        <li>Survole une carte : elle s’affiche en grand à côté de la souris (désactivable dans ⚙).</li>
        <li>Attaque : clique sur une créature, puis choisis sa cible dans le bandeau (ou clique sur le planeswalker / le nom du joueur). Les attaquants passent en première ligne, les bloqueurs se placent en face. Flèches rouges = attaques, bleues = blocages.</li>
        <li>Les plateaux adverses sont affichés en miroir : leurs créatures face aux tiennes, leurs terrains au fond.</li>
        <li>Gérés automatiquement : 👑 monarque, ⚔ initiative (Souterrain), 🗺 donjons (choix des salles), 🏙 bénédiction de la cité (ascend).</li>
        <li>« Peut payer {X}, sinon… » (Dîme étouffante, Étude rhystique…) : le joueur concerné reçoit la question ; s’il ne peut pas payer, l’effet a lieu directement.</li>
        </ul>
        <h4>Manipulation</h4>
        <ul>
        <li><b>Glisser</b> une carte pour la déplacer (main, champ de bataille, cimetière, exil, bibliothèque, commandement). Maj en lâchant sur la bibliothèque = dessous.</li>
        <li><b>Clic</b> sur une carte en jeu : engager / dégager (un terrain donne son mana).</li>
        <li><b>Clic droit</b> sur une carte : toutes les actions (marqueurs, face cachée, transformer, copier, contrôle…), dont <b>🎨 Changer l’illustration</b> (gardée pour tes prochaines parties).</li>
        <li>Terrains « arrive engagé sauf si… » gérés : chocs (payer 2 PV ou non), terrains à vérification, rapides, lents, révélation…</li>
        <li><b>Clic droit</b> sur ton plateau (zone vide) → <b>🧹 Réorganiser mon plateau</b> : créatures en haut, artefacts / enchantements / autres au milieu, terrains alignés en bas.</li>
        <li><b>Clic droit</b> sur la bibliothèque : piocher (effet de carte), mélanger, regarder le dessus, chercher, meuler…</li>
        <li><b>Clic</b> sur le cimetière / l’exil : voir son contenu (aussi chez les adversaires).</li>
        <li>Marqueurs sur une carte : clic = +1, clic droit = −1. Points de vie et marqueurs d’un joueur : clic droit (ou appui long) sur son bandeau.</li>
        <li>⚔ Blessures de commandant : clic droit (ou appui long) sur le bandeau du joueur pour les modifier.</li>
        <li>Raccourcis : <b>Espace</b> passer / valider, <b>U</b> dégager tout, <b>T</b> engager la carte survolée, <b>Entrée</b> écrire dans le chat.</li>
        </ul></div>`;
    }
  }

  // ---------- Chat et clavier ----------
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { hideMenu(); if (modal) closeModal(); return; }
    // Fenêtre de paiement : Espace = Automatique s'il manque du mana, sinon Payer et lancer.
    if (modal && modal.type === 'pay' && (e.key === ' ' || e.code === 'Space') && !e.repeat) {
      e.preventDefault();
      const c = V && V.cards[modal.id]; const d = c && DB[c.key];
      const srcs = (R().paySources && R().paySources(shim(), PID)) || [];
      const ok = !!(c && d && enoughFor(modal.sel || new Set(), srcs, d.cost || ''));
      const btn = document.querySelector(ok ? '#modal [data-paygo]' : '#modal [data-payauto]');
      if (btn) btn.click();
      return;
    }
    if (V && V.phase === 'game' && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.target.closest('input, textarea')) { e.preventDefault(); act({ type: 'undo' }); return; }
    if (!V || V.phase !== 'game' || e.target.closest('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (strict() && (k === 'u' || k === 't')) return;
    if (k === 'u') act({ type: 'untapAll' });
    else if (k === 't' && hoverId) act({ type: 'tap', id: hoverId });
    else if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); if (!spaceValidate()) primaryAction(); }
  });
  window.addEventListener('pagehide', () => { try { keepPlace(); } catch (e) { /* ignore */ } });
  window.addEventListener('beforeunload', (e) => {
    if (reloadOk) return;
    try { keepPlace(); } catch (err) { /* ignore */ } // mémorise salon/table pour un simple F5 aussi
    // Fermeture de l'onglet alors que j'héberge un salon : on annonce la salle fermée tout de suite
    // (sinon elle restait listée « salle ouverte » jusqu'à l'expiration de l'annonce).
    try { if (net && net.isHost && net.code && (!V || V.phase !== 'game')) MT.Net.closeRoom(net.code); } catch (err) { /* ignore */ }
    if (net && V && V.phase === 'game') { e.preventDefault(); e.returnValue = ''; }
  });
})();
