/* Vocal intégré (WebRTC) et radio web commune.
   La signalisation passe par la salle (POST /api/room/<code>/live + événements SSE radio/voice).
   Aucun son Discord/Spotify : le micro et les radios sont gérés dans la page. */
(function () {
  'use strict';
  const MT = window.MT = window.MT || {};

  // ---------- Réglages audio par pseudo (radio + sons) ----------
  // Chaque pseudo a ses réglages : stockés sur l'appareil (clé mt.audioPrefs, un objet par pseudo)
  // et synchronisés avec le serveur (/api/prefs) pour les retrouver depuis un autre appareil.
  const PREFS_AUDIO_KEY = 'mt.audioPrefs';
  const MOTIFS_AUDIO = ['deux', 'cloche', 'bulle', 'trille', 'bois', 'discret', 'aucun'];
  const AudioPrefs = (function () {
    let courant = '';
    let abonnes = [];
    let savT = null, savNom = '', savPatch = {};
    const enCours = {};
    const faits = {};
    function normNom(n) {
      return String(n || '').replace(/\s*\(admin\)\s*$/i, '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }
    function cle(nom) { return normNom(nom) || '_'; }
    function nomLocal() {
      try {
        const raw = localStorage.getItem('mt.name');
        if (!raw) return '';
        let v = raw; try { v = JSON.parse(raw); } catch (e) { /* valeur brute */ }
        return String(v || '').replace(/\s*\(admin\)\s*$/i, '').trim();
      } catch (e) { return ''; }
    }
    function toutes() {
      try {
        const j = JSON.parse(localStorage.getItem(PREFS_AUDIO_KEY) || '{}');
        return j && typeof j === 'object' && !Array.isArray(j) ? j : {};
      } catch (e) { return {}; }
    }
    function ecrireToutes(t) { try { localStorage.setItem(PREFS_AUDIO_KEY, JSON.stringify(t)); } catch (e) { /* stockage plein */ } }
    function prefsDe(nom) {
      const p = toutes()[cle(nom)];
      return p && typeof p === 'object' && !Array.isArray(p) ? p : {};
    }
    function valider(champ, valeur) {
      if (champ === 'radioVol' || champ === 'sonVol') {
        const n = Number(valeur);
        return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : null;
      }
      if (champ === 'sonTour' || champ === 'sonPrio') return MOTIFS_AUDIO.includes(String(valeur || '')) ? String(valeur) : null;
      if (champ === 'sonsActifs') return !!valeur;
      return valeur;
    }
    // Anciens réglages uniques (par appareil) : versés une seule fois au pseudo courant.
    function migrerVers(nom) {
      if (!nom) return;
      const p = prefsDe(nom);
      const mod = {};
      const lire = (k) => {
        try {
          const raw = localStorage.getItem(k);
          if (raw == null) return { ok: false };
          try { return { ok: true, v: JSON.parse(raw) }; } catch (e) { return { ok: true, v: raw }; }
        } catch (e) { return { ok: false }; }
      };
      const sVol = lire('mt.sonVol'), sAct = lire('mt.sonsActifs'), sTour = lire('mt.sonTour'), sPrio = lire('mt.sonPrio');
      const rVol = lire('mt.radioVol'), rMuet = lire('mt.radioMuet');
      let legacy = false;
      if (sVol.ok || sAct.ok || sTour.ok || sPrio.ok) {
        legacy = true;
        if (p.sonVol == null) {
          let v = sVol.ok ? Number(sVol.v) : (sAct.ok && sAct.v === false ? 0 : 100);
          if (!Number.isFinite(v)) v = 100;
          mod.sonVol = Math.max(0, Math.min(100, Math.round(v)));
        }
        if (p.sonTour == null && sTour.ok && MOTIFS_AUDIO.includes(String(sTour.v))) mod.sonTour = String(sTour.v);
        if (p.sonPrio == null && sPrio.ok && MOTIFS_AUDIO.includes(String(sPrio.v))) mod.sonPrio = String(sPrio.v);
      }
      if (rVol.ok || rMuet.ok) {
        legacy = true;
        if (p.radioVol == null) {
          let v = 100;
          if (rVol.ok) v = Number(String(rVol.v).replace(/,/g, '.'));
          else if (String(rMuet.v) === '1') v = 0;
          if (!Number.isFinite(v)) v = 100;
          mod.radioVol = Math.max(0, Math.min(100, Math.round(v)));
        }
      }
      if (!legacy) return;
      if (Object.keys(mod).length) {
        const t = toutes(); t[cle(nom)] = Object.assign({}, p, mod); ecrireToutes(t);
      }
      try { ['mt.sonVol', 'mt.sonsActifs', 'mt.sonTour', 'mt.sonPrio', 'mt.radioVol', 'mt.radioMuet'].forEach((k) => localStorage.removeItem(k)); } catch (e) { /* ignore */ }
    }
    function sauverServeur(nom, patch) {
      if (!nom) return;
      try {
        fetch('/api/prefs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: nom, patch }), keepalive: true }).catch(() => {});
      } catch (e) { /* hors ligne */ }
    }
    function planifierSauvegarde(nom, patch) {
      if (nom !== savNom) { savNom = nom; savPatch = {}; }
      Object.assign(savPatch, patch);
      clearTimeout(savT);
      savT = setTimeout(() => {
        savT = null;
        const n = savNom, p = savPatch; savPatch = {};
        if (Object.keys(p).length) sauverServeur(n, p);
      }, 200);
    }
    function flush() {
      if (!savT) return;
      clearTimeout(savT); savT = null;
      const n = savNom, p = savPatch; savPatch = {};
      if (Object.keys(p).length) sauverServeur(n, p);
    }
    function lire(champ, defaut) {
      const p = prefsDe(courant || nomLocal());
      return Object.prototype.hasOwnProperty.call(p, champ) ? p[champ] : defaut;
    }
    function ecrire(champ, valeur) {
      const nom = courant || nomLocal();
      const v = valider(champ, valeur);
      if (v == null) return null;
      const t = toutes();
      const k = cle(nom);
      t[k] = Object.assign({}, prefsDe(nom), { [champ]: v });
      ecrireToutes(t);
      if (nom) planifierSauvegarde(nom, { [champ]: v });
      return v;
    }
    function notifier(nom) {
      for (const fn of abonnes) { try { fn(nom); } catch (e) { /* ignore */ } }
    }
    function charger(nom) {
      const n = String(nom || '').trim();
      if (n.length < 2) return Promise.resolve();
      migrerVers(n);
      const k = cle(n);
      if (enCours[k] || faits[k]) return enCours[k] || Promise.resolve();
      enCours[k] = (async () => {
        try {
          const r = await fetch('/api/prefs?name=' + encodeURIComponent(n), { headers: { Accept: 'application/json' }, cache: 'no-store' });
          if (!r || !r.ok) return;
          const j = await r.json();
          if (!j || !j.ok) return;
          const cible = courant || nomLocal();
          if (cle(cible) !== k) return; // le pseudo a changé entre-temps
          if (j.prefs && typeof j.prefs === 'object' && !Array.isArray(j.prefs) && Object.keys(j.prefs).length) {
            const t = toutes();
            const ancien = prefsDe(cible);
            const p = {};
            for (const champ of ['radioVol', 'sonVol', 'sonTour', 'sonPrio', 'sonsActifs']) {
              if (Object.prototype.hasOwnProperty.call(j.prefs, champ)) {
                const v = valider(champ, j.prefs[champ]);
                if (v != null) p[champ] = v;
              }
            }
            t[k] = Object.assign({}, ancien, p);
            ecrireToutes(t);
            if (Object.keys(p).length) notifier(cible);
          } else {
            const local = prefsDe(cible);
            const patch = {};
            for (const champ of ['radioVol', 'sonVol', 'sonTour', 'sonPrio', 'sonsActifs']) {
              if (Object.prototype.hasOwnProperty.call(local, champ)) patch[champ] = local[champ];
            }
            if (Object.keys(patch).length) sauverServeur(cible, patch);
          }
        } catch (e) { /* hors ligne : les réglages locaux suffisent */ } finally { delete enCours[k]; faits[k] = true; }
      })();
      return enCours[k];
    }
    function utiliser(nom) {
      const n = String(nom || '').trim();
      if (n.length >= 2 && n !== courant) { flush(); courant = n; }
      const cible = courant || nomLocal();
      if (!cible) return;
      migrerVers(cible);
      notifier(cible);
      charger(cible);
    }
    function surChangement(fn) { if (typeof fn === 'function') abonnes.push(fn); }
    return {
      lire, ecrire, utiliser, charger, surChangement, flush,
      nomCourant: () => courant || nomLocal(),
      prefs: () => Object.assign({}, prefsDe(courant || nomLocal())),
      _norm: cle,
    };
  })();
  MT.AudioPrefs = AudioPrefs;
  try { window.addEventListener('pagehide', () => { try { AudioPrefs.flush(); } catch (e) { /* ignore */ } }); } catch (e) { /* ignore */ }

  // Même liste que serveur/server.js (RADIOS) : le serveur refuse toute clé inconnue.
  const STATIONS = [
    { key: 'fippop', name: 'FIP Pop', hint: 'Pop, indie rock, brit-pop, scène française · sans pub', url: 'https://icecast.radiofrance.fr/fippop-midfi.mp3' },
    { key: 'fiprock', name: 'FIP Rock', hint: 'Rock, indie, metal · sans pub', url: 'https://icecast.radiofrance.fr/fiprock-midfi.mp3' },
    { key: 'fiphiphop', name: 'FIP Hip-Hop', hint: 'Rap français et international · sans pub', url: 'https://icecast.radiofrance.fr/fiphiphop-midfi.mp3' },
    { key: 'fipelectro', name: 'FIP Electro', hint: 'Électro, dance, synthé · sans pub', url: 'https://icecast.radiofrance.fr/fipelectro-midfi.mp3' },
    { key: 'fipgroove', name: 'FIP Groove', hint: 'Funk, soul, disco · sans pub', url: 'https://icecast.radiofrance.fr/fipgroove-midfi.mp3' },
    { key: 'fipnouveautes', name: 'FIP Nouveautés', hint: 'Sorties et découvertes · sans pub', url: 'https://icecast.radiofrance.fr/fipnouveautes-midfi.mp3' },
    { key: 'fip', name: 'FIP', hint: 'Éclectique, français et international · sans pub', url: 'https://icecast.radiofrance.fr/fip-midfi.mp3' },
    { key: 'radioparadise', name: 'Radio Paradise', hint: 'Pop/rock/acoustique éclectique · sans pub', url: 'https://stream.radioparadise.com/mp3-128' },
    { key: 'rpmellow', name: 'Radio Paradise Mellow', hint: 'Ballades, acoustique, doux · sans pub', url: 'https://stream.radioparadise.com/mellow-192' },
    { key: 'rprock', name: 'Radio Paradise Rock', hint: 'Rock, classique et moderne · sans pub', url: 'https://stream.radioparadise.com/rock-192' },
    { key: 'swisspop', name: 'Radio Swiss Pop', hint: 'Pop/rock des années 80 à aujourd’hui · sans pub, sans animateur', url: 'https://stream.srg-ssr.ch/srgssr/rsp/mp3/128' },
    { key: 'fipmetal', name: 'FIP Metal', hint: 'Métal et hard rock · sans pub', url: 'https://icecast.radiofrance.fr/fipmetal-midfi.mp3' },
  ];
  const radioVide = () => ({ key: '', name: '', url: '', playing: false, by: '', at: 0 });
  const etat = {
    net: null,
    pseudo: '',
    onChange: null,
    notifier: null,
    radio: radioVide(),
    audio: null,
    audioPour: '',
    radioBloquee: false,
    muetRadio: false,
    volumeRadio: 100,
    radioSignalee: false,
    voice: {
      active: false,
      connecting: false,
      muted: false,
      localStream: null,
      peers: new Map(),
      members: [],
      error: '',
    },
  };

  function onChange() {
    if (!etat.onChange) return;
    try { etat.onChange(); } catch (e) { /* le menu n'est pas ouvert */ }
  }
  function notifier(msg) {
    if (!etat.notifier) return;
    try { etat.notifier(msg); } catch (e) { /* ignore */ }
  }
  function dispo(n) { return !!(n && typeof n.live === 'function'); }

  // ---------- Radio ----------
  // Direct commun à tout le site : un seul flux SSE (radio + vocal), ouvert dès le chargement de la
  // page et indépendant des salles de jeu. Le serveur relaie les messages à toutes les pages ouvertes.
  const SITE_CID = (function () {
    try {
      const a = new Uint8Array(9);
      (window.crypto || window.msCrypto).getRandomValues(a);
      return 's' + Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
    } catch (e) { return 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
  })();
  let sourceSite = null;
  function postLive(body) {
    try {
      return fetch('/api/live', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ cid: SITE_CID }, body)) })
        .then(async (r) => { let j = null; try { j = await r.json(); } catch (e) { /* ignore */ } return { ok: r.ok, status: r.status, j }; })
        .catch(() => ({ ok: false, status: 0, j: null }));
    } catch (e) { return Promise.resolve({ ok: false, status: 0, j: null }); }
  }
  const siteNet = { cid: SITE_CID, site: true, live: postLive };

  function creerAudio() {
    const a = new Audio();
    a.preload = 'none';
    a.autoplay = true;
    try { a.setAttribute('playsinline', ''); } catch (e) { /* ignore */ }
    a.style.display = 'none';
    try { document.body.appendChild(a); } catch (e) { /* ignore */ }
    a.addEventListener('error', () => { /* flux indisponible : on laisse l'interface le montrer */ });
    return a;
  }
  function assurerAudio() {
    if (!etat.audio) etat.audio = creerAudio();
    return etat.audio;
  }
  function normRadio(r) {
    const x = r && typeof r === 'object' ? r : {};
    const playing = !!x.playing && !!x.url;
    return { key: String(x.key || ''), name: String(x.name || ''), url: String(x.url || ''), playing, by: String(x.by || ''), at: Number(x.at) || 0 };
  }
  // Volume de la radio sur cet appareil (0 à 100) : au minimum le son est coupé.
  let dernierVolRadio = 70;
  function volumeRadioNumerique() { return Math.max(0, Math.min(100, Math.round(Number(etat.volumeRadio) || 0))); }
  function appliquerVolumeAudio() {
    if (!etat.audio) return;
    const v = volumeRadioNumerique();
    try { etat.audio.volume = v / 100; } catch (e) { /* ignore */ }
    etat.audio.muted = v <= 0;
  }
  function ecrireVolumeRadio() {
    try { AudioPrefs.ecrire('radioVol', volumeRadioNumerique()); } catch (e) { /* ignore */ }
  }
  function chargerPrefsRadio() {
    let v = null;
    try { v = AudioPrefs.lire('radioVol', null); } catch (e) { v = null; }
    if (v == null) etat.volumeRadio = 100;
    else { const n = Number(v); etat.volumeRadio = Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 100; }
    if (etat.volumeRadio > 0) dernierVolRadio = etat.volumeRadio;
    etat.muetRadio = etat.volumeRadio <= 0;
    appliquerVolumeAudio();
  }
  function reglerVolumeRadio(v, opts) {
    const o = opts || {};
    const n = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
    etat.volumeRadio = n;
    etat.muetRadio = n <= 0;
    if (n > 0) dernierVolRadio = n;
    ecrireVolumeRadio();
    appliquerVolumeAudio();
    if (o.relancer && n > 0 && etat.radio.playing) {
      if (!etat.audio) assurerAudio();
      appliquerVolumeAudio();
      if (etat.audio && (etat.audio.paused || etat.radioBloquee)) { etat.radioSignalee = false; lancerSon(true); }
    }
    if (!o.silencieux) onChange();
  }
  function memeRadio(a, b) {
    return a && b && a.key === b.key && a.url === b.url && a.playing === b.playing && a.by === b.by && a.at === b.at;
  }
  function setBloquee(v) {
    if (etat.radioBloquee === v) return;
    etat.radioBloquee = v;
    onChange();
  }
  function lancerSon(geste) {
    if (!etat.audio || !etat.radio.playing) return;
    appliquerVolumeAudio();
    let p;
    try { p = etat.audio.play(); } catch (e) { p = Promise.reject(e); }
    if (!p || typeof p.then !== 'function') return;
    p.then(() => { etat.radioSignalee = false; setBloquee(false); }).catch(() => {
      setBloquee(true);
      if (!etat.radioSignalee) {
        etat.radioSignalee = true;
        notifier('📻 Radio lancée : ouvre ⚙ → Radio pour activer le son.');
      }
      void geste;
    });
  }
  function arreterAudio() {
    if (!etat.audio) return;
    try { etat.audio.pause(); } catch (e) { /* ignore */ }
    try { etat.audio.removeAttribute('src'); etat.audio.load(); } catch (e) { /* ignore */ }
    etat.audioPour = '';
    etat.radioSignalee = false;
    setBloquee(false);
  }
  function appliquerRadio(r) {
    const n = normRadio(r);
    if (!n.playing || !n.url) {
      if (etat.radio.playing || etat.radio.key) { etat.radio = n; arreterAudio(); onChange(); }
      else if (!memeRadio(etat.radio, n)) { etat.radio = n; onChange(); }
      return;
    }
    const change = !memeRadio(etat.radio, n);
    const fluxChange = etat.audioPour !== n.url;
    etat.radio = n;
    const a = assurerAudio();
    if (fluxChange) {
      etat.audioPour = n.url;
      a.src = n.url;
      a.load();
    }
    appliquerVolumeAudio();
    if (fluxChange || a.paused) lancerSon(false);
    if (change) onChange();
  }
  function choisirRadio(key) {
    const st = STATIONS.find((x) => x.key === key);
    if (!st) return;
    // Radio commune à tout le site : le clic est un geste utilisateur, le son démarre tout de suite ici
    // et le serveur relaie la station à toutes les pages ouvertes.
    etat.radio = { key: st.key, name: st.name, url: st.url, playing: true, by: '', at: Date.now() };
    etat.radioSignalee = false;
    const a = assurerAudio();
    etat.audioPour = st.url;
    a.src = st.url;
    appliquerVolumeAudio();
    a.load();
    lancerSon(true);
    onChange();
    if (!dispo(etat.net)) return;
    const p = etat.net.live({ op: 'radio', station: key });
    if (p && p.then) p.then((rep) => { if (!rep || !rep.ok) notifier('Radio : le serveur est injoignable.'); }).catch(() => notifier('Radio : le serveur est injoignable.'));
  }
  function couperRadio() {
    etat.radio = radioVide();
    arreterAudio();
    onChange();
    if (!dispo(etat.net)) return;
    const p = etat.net.live({ op: 'radio', station: '' });
    if (p && p.then) p.then(() => {}).catch(() => {});
  }
  function ecouterRadio() {
    if (!etat.radio.playing) return;
    if (!(volumeRadioNumerique() > 0)) etat.volumeRadio = dernierVolRadio || 70;
    etat.muetRadio = false;
    ecrireVolumeRadio();
    const a = assurerAudio();
    if (etat.audioPour !== etat.radio.url) { etat.audioPour = etat.radio.url; a.src = etat.radio.url; a.load(); }
    appliquerVolumeAudio();
    etat.radioSignalee = false;
    lancerSon(true);
    onChange();
  }
  function basculerMuetRadio() {
    if (volumeRadioNumerique() > 0) { dernierVolRadio = volumeRadioNumerique(); reglerVolumeRadio(0); }
    else reglerVolumeRadio(dernierVolRadio || 70);
  }
  // Si le navigateur a bloqué le son à l'arrivée de la radio, le premier geste (toucher/clavier) le relance.
  function debloquerAuGeste() {
    if (!etat.radio.playing || !etat.radioBloquee) return;
    if (!(volumeRadioNumerique() > 0)) return; // coupé volontairement au minimum
    ecouterRadio();
  }
  window.addEventListener('pointerdown', debloquerAuGeste, { capture: true, passive: true });
  window.addEventListener('keydown', debloquerAuGeste, { capture: true });

  // ---------- Vocal (WebRTC mesh, signalisation via la salle) ----------
  function monId() {
    try { return (etat.net && etat.net.cid) || ''; } catch (e) { return ''; }
  }
  function creerAudioDistant() {
    const a = creerAudio();
    a.preload = 'auto';
    a.autoplay = true;
    return a;
  }
  function fermerPair(cid) {
    const pair = etat.voice.peers.get(cid);
    if (!pair) return;
    etat.voice.peers.delete(cid);
    try { pair.pc.onicecandidate = null; pair.pc.ontrack = null; pair.pc.onconnectionstatechange = null; pair.pc.close(); } catch (e) { /* ignore */ }
    if (pair.audio) {
      try { pair.audio.pause(); } catch (e) { /* ignore */ }
      try { pair.audio.srcObject = null; } catch (e) { /* ignore */ }
      try { if (pair.audio.parentNode) pair.audio.parentNode.removeChild(pair.audio); } catch (e) { /* ignore */ }
    }
  }
  function fermerPairs() {
    for (const cid of [...etat.voice.peers.keys()]) fermerPair(cid);
  }
  function creerPair(cid) {
    let pc;
    try {
      pc = new RTCPeerConnection({
        iceServers: [
          { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
        ],
      });
    } catch (e) {
      etat.voice.error = 'Le vocal n’est pas disponible dans ce navigateur.';
      return null;
    }
    const pair = { pc, audio: null, pending: [], offreEnvoyee: false };
    etat.voice.peers.set(cid, pair);
    const flux = etat.voice.localStream;
    if (flux) for (const tr of flux.getTracks()) { try { pc.addTrack(tr, flux); } catch (e) { /* ignore */ } }
    pc.onicecandidate = (ev) => {
      if (ev.candidate) envoyerSignal(cid, { type: 'ice', candidate: ev.candidate });
    };
    pc.ontrack = (ev) => {
      if (!pair.audio) pair.audio = creerAudioDistant();
      const src = ev.streams && ev.streams[0] ? ev.streams[0] : new MediaStream([ev.track]);
      pair.audio.srcObject = src;
      const p = pair.audio.play();
      if (p && p.catch) p.catch(() => { /* le prochain geste utilisateur débloquera */ });
    };
    pc.onconnectionstatechange = () => {
      onChange();
      if (pc.connectionState === 'failed') {
        // Coupure (veille iPhone, changement de réseau) : on refait la liaison une seule fois.
        setTimeout(() => {
          if (!etat.voice.active || etat.voice.peers.get(cid) !== pair) return;
          if (!etat.voice.members.some((m) => m && m.cid === cid)) return;
          fermerPair(cid);
          syntoniser();
        }, 1200);
      }
    };
    return pair;
  }
  function viderIce(pair) {
    if (!pair || !pair.pc.remoteDescription) return;
    while (pair.pending.length) {
      const c = pair.pending.shift();
      try { pair.pc.addIceCandidate(c).catch(() => {}); } catch (e) { /* ignore */ }
    }
  }
  function envoyerSignal(to, data) {
    if (!dispo(etat.net) || !to) return Promise.resolve();
    const p = etat.net.live({ op: 'voice', act: 'signal', to, data });
    return p && p.catch ? p.catch(() => {}) : Promise.resolve(p);
  }
  async function envoyerOffre(cid, pair) {
    try {
      const offer = await pair.pc.createOffer();
      await pair.pc.setLocalDescription(offer);
      await envoyerSignal(cid, { type: 'offer', sdp: offer });
    } catch (e) { /* pair fermé entre-temps */ }
  }
  async function recevoirSignal(from, data) {
    if (!etat.voice.active || !data || typeof data !== 'object' || !data.type) return;
    let pair = etat.voice.peers.get(from);
    if (pair) {
      const pc0 = pair.pc;
      if (pc0.connectionState === 'failed' || pc0.connectionState === 'closed' || pc0.signalingState === 'closed') {
        fermerPair(from);
        pair = null;
      }
    }
    if (!pair) { pair = creerPair(from); if (!pair) return; }
    const pc = pair.pc;
    try {
      if (data.type === 'offer') {
        if (!data.sdp) return;
        await pc.setRemoteDescription(data.sdp);
        viderIce(pair);
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        await envoyerSignal(from, { type: 'answer', sdp: ans });
      } else if (data.type === 'answer') {
        if (!data.sdp) return;
        if (pc.signalingState === 'have-local-offer') await pc.setRemoteDescription(data.sdp);
        viderIce(pair);
      } else if (data.type === 'ice') {
        if (!data.candidate) return;
        if (pc.remoteDescription && pc.remoteDescription.type) {
          try { await pc.addIceCandidate(data.candidate); } catch (e) { /* candidat obsolète */ }
        } else {
          pair.pending.push(data.candidate);
        }
      }
    } catch (e) { /* signalisation perdue : le pair suivant se reconnectera */ }
  }
  function syntoniser() {
    const my = monId();
    if (!my || !etat.voice.active) return;
    const presents = new Set(etat.voice.members.map((m) => m && m.cid).filter(Boolean));
    for (const cid of [...etat.voice.peers.keys()]) if (!presents.has(cid)) fermerPair(cid);
    for (const m of etat.voice.members) {
      if (!m || !m.cid || m.cid === my) continue;
      let pair = etat.voice.peers.get(m.cid);
      if (!pair) pair = creerPair(m.cid);
      if (!pair) continue;
      // Un seul côté propose : le plus petit identifiant. Évite les offres croisées.
      if (my < m.cid && !pair.offreEnvoyee && !pair.pc.remoteDescription) {
        pair.offreEnvoyee = true;
        envoyerOffre(m.cid, pair);
      }
    }
  }
  function recevoirVoix(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'members') {
      etat.voice.members = Array.isArray(msg.members) ? msg.members : [];
      if (etat.voice.active) syntoniser();
      onChange();
    } else if (msg.t === 'signal') {
      if (!etat.voice.active || !msg.from) return;
      recevoirSignal(String(msg.from), msg.data);
    }
  }
  function erreurMicro(e) {
    const n = e && e.name;
    if (n === 'NotAllowedError' || n === 'SecurityError') return 'Micro refusé : autorise le micro dans ton navigateur puis réessaie.';
    if (n === 'NotFoundError' || n === 'DevicesNotFoundError') return 'Aucun micro détecté sur cet appareil.';
    if (n === 'NotReadableError' || n === 'TrackStartError') return 'Micro indisponible : il est peut-être déjà utilisé par une autre application.';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return 'Le micro n’est pas disponible ici : ouvre le site en HTTPS dans un navigateur récent.';
    return 'Impossible d’activer le micro.';
  }
  async function rejoindreVocal() {
    if (!dispo(etat.net)) { notifier('Rejoins une salle pour utiliser le vocal.'); return; }
    if (etat.voice.active || etat.voice.connecting) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      etat.voice.error = erreurMicro({});
      notifier(etat.voice.error);
      onChange();
      return;
    }
    etat.voice.connecting = true;
    etat.voice.error = '';
    onChange();
    let flux;
    try {
      flux = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
    } catch (e) {
      etat.voice.connecting = false;
      etat.voice.error = erreurMicro(e);
      notifier(etat.voice.error);
      onChange();
      return;
    }
    if (!dispo(etat.net)) { try { flux.getTracks().forEach((t) => t.stop()); } catch (e) { /* ignore */ } etat.voice.connecting = false; onChange(); return; }
    etat.voice.localStream = flux;
    etat.voice.active = true;
    etat.voice.connecting = false;
    etat.voice.muted = false;
    etat.voice.error = '';
    for (const t of flux.getAudioTracks()) t.onended = () => { if (etat.voice.active) quitterVocal(); };
    const rep = await etat.net.live({ op: 'voice', act: 'join', name: etat.pseudo || 'Joueur' });
    const j = (rep && rep.j) || {};
    if (!rep || !rep.ok || j.ok === false) {
      try { flux.getTracks().forEach((t) => t.stop()); } catch (e) { /* ignore */ }
      etat.voice.localStream = null;
      etat.voice.active = false;
      etat.voice.members = [];
      etat.voice.error = j.err || 'Impossible de rejoindre le vocal.';
      notifier(etat.voice.error);
      onChange();
      return;
    }
    if (Array.isArray(j.members)) { etat.voice.members = j.members; syntoniser(); }
    onChange();
  }
  function quitterVocal(silencieux) {
    if (!etat.voice.active && !etat.voice.connecting) return;
    const n = etat.net;
    fermerPairs();
    if (etat.voice.localStream) {
      try { etat.voice.localStream.getTracks().forEach((t) => t.stop()); } catch (e) { /* ignore */ }
    }
    etat.voice.localStream = null;
    etat.voice.active = false;
    etat.voice.connecting = false;
    etat.voice.muted = false;
    etat.voice.members = [];
    etat.voice.error = '';
    if (dispo(n)) {
      const p = n.live({ op: 'voice', act: 'leave' });
      if (p && p.catch) p.catch(() => {});
    }
    if (!silencieux) onChange();
  }
  function basculerMute() {
    if (!etat.voice.active) return;
    etat.voice.muted = !etat.voice.muted;
    const tr = etat.voice.localStream && etat.voice.localStream.getAudioTracks()[0];
    if (tr) tr.enabled = !etat.voice.muted;
    if (dispo(etat.net)) {
      const p = etat.net.live({ op: 'voice', act: 'mute', muted: etat.voice.muted });
      if (p && p.catch) p.catch(() => {});
    }
    onChange();
  }

  // ---------- Cycle de vie du direct site ----------
  function connecterSite() {
    if (sourceSite || typeof EventSource === 'undefined') return;
    try {
      const es = new EventSource('/api/live/stream?cid=' + encodeURIComponent(SITE_CID));
      sourceSite = es;
      es.addEventListener('radio', (ev) => { try { appliquerRadio(JSON.parse(ev.data)); } catch (e) { /* ignore */ } });
      es.addEventListener('voice', (ev) => { try { recevoirVoix(JSON.parse(ev.data)); } catch (e) { /* ignore */ } });
      es.onopen = () => {
        if (!etat.voice.active) return;
        // Reconnexion après coupure/veille : on se remet dans le salon vocal commun.
        postLive({ op: 'voice', act: 'join', name: etat.pseudo || 'Joueur' }).then((rep) => {
          if (rep && rep.ok && rep.j && Array.isArray(rep.j.members)) { etat.voice.members = rep.j.members; syntoniser(); onChange(); }
        });
      };
      es.onerror = () => {
        if (sourceSite !== es || es.readyState !== 2) return;
        sourceSite = null;
        try { es.close(); } catch (e) { /* ignore */ }
        setTimeout(connecterSite, 2000);
      };
    } catch (e) { setTimeout(connecterSite, 2000); }
  }
  function onServeur(type, data) { // conservé pour compatibilité (les événements live arrivent par connecterSite)
    if (type === 'radio') appliquerRadio(data);
    else if (type === 'voice') recevoirVoix(data);
  }
  function detacher() {
    quitterVocal(true);
    etat.radio = radioVide();
    arreterAudio();
    if (sourceSite) { try { sourceSite.close(); } catch (e) { /* ignore */ } sourceSite = null; }
    etat.pseudo = '';
    etat.muetRadio = etat.volumeRadio <= 0;
    etat.radioBloquee = false;
    etat.voice.error = '';
    etat.voice.members = [];
    onChange();
  }
  function attacher(_n, pseudo) {
    if (pseudo) {
      etat.pseudo = String(pseudo);
      try { AudioPrefs.utiliser(etat.pseudo); } catch (e) { /* ignore */ }
    }
    if (!etat.net) etat.net = siteNet;
    connecterSite();
  }
  function etatVocal() {
    return {
      active: etat.voice.active,
      connecting: etat.voice.connecting,
      muted: etat.voice.muted,
      members: etat.voice.members.slice(),
      error: etat.voice.error,
      peers: etat.voice.peers.size,
    };
  }
  function etatRadio() {
    return {
      key: etat.radio.key,
      name: etat.radio.name,
      url: etat.radio.url,
      playing: etat.radio.playing,
      bloquee: etat.radioBloquee,
      muet: etat.muetRadio,
      volume: volumeRadioNumerique(),
    };
  }

  // Retour dans l'onglet (verrouillage iPhone, changement d'appli) : on relance les sons et les liaisons mortes.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (etat.radio.playing && etat.audio && etat.audio.paused) lancerSon(false);
    if (!etat.voice.active) return;
    let ouvert = false;
    for (const [cid, pair] of [...etat.voice.peers.entries()]) {
      if (pair.audio) {
        const p = pair.audio.play();
        if (p && p.catch) p.catch(() => {});
      }
      if (pair.pc.connectionState === 'failed' || pair.pc.connectionState === 'closed') {
        fermerPair(cid);
        ouvert = true;
      }
    }
    if (ouvert) setTimeout(() => { if (etat.voice.active) syntoniser(); }, 300);
  });

  MT.Live = {
    attacher, detacher, onServeur,
    etatVocal, etatRadio, monId: monId,
    stations: () => STATIONS.slice(),
    rejoindreVocal, quitterVocal, basculerMute,
    choisirRadio, couperRadio, ecouterRadio, basculerMuetRadio, reglerVolumeRadio,
    setChangeHandler(fn) { etat.onChange = typeof fn === 'function' ? fn : null; },
    setNotifier(fn) { etat.notifier = typeof fn === 'function' ? fn : null; },
    // Pour les tests / diagnostics uniquement
    _etat: etat,
  };
  // Le direct site est disponible tout de suite (même avant de créer/rejoindre une salle).
  etat.net = siteNet;
  try { etat.pseudo = AudioPrefs.nomCourant(); } catch (e) { etat.pseudo = ''; }
  AudioPrefs.surChangement((nom) => {
    try {
      if (!etat.pseudo || AudioPrefs._norm(nom) === AudioPrefs._norm(etat.pseudo)) { chargerPrefsRadio(); onChange(); }
    } catch (e) { /* ignore */ }
  });
  chargerPrefsRadio();
  if (etat.pseudo) { try { AudioPrefs.utiliser(etat.pseudo); } catch (e) { /* ignore */ } }
  connecterSite();
})();
