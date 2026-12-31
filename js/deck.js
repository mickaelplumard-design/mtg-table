// Lecture des listes de decks et récupération des cartes (en français si possible) via Scryfall.
(function () {
  const MT = (window.MT = window.MT || {});
  const API = 'https://api.scryfall.com';
  const CACHE_KEY = 'mt.cards.v1';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Toute requête réseau a une limite : un fetch bloqué sur un téléphone ne doit pas laisser
  // « Chargement du deck… » sans fin. Sur abandon, on retire la requête et on lève une erreur.
  async function fetchT(url, opts, ms) {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), ms || 12000);
    try { return await fetch(url, Object.assign({}, opts || {}, { signal: ctrl.signal })); }
    catch (e) { if (e && e.name === 'AbortError') throw new Error('délai réseau dépassé'); throw e; }
    finally { clearTimeout(tid); }
  }

  // Scryfall demande ~10 requêtes/s maximum.
  let nextSlot = 0;
  async function sf(url, opts, retried) {
    const now = Date.now();
    const wait = Math.max(0, nextSlot - now);
    // Recherches limitées par Scryfall à ~2/s (au-delà : 429 sans en-tête CORS, donc « Failed to fetch »), le reste à ~10/s
    nextSlot = Math.max(now, nextSlot) + (/\/cards\/(search|collection|named|random)/.test(url) ? 550 : 110);
    if (wait) await sleep(wait);
    let r;
    // Coupure réseau passagère (fréquent sur téléphone) : une seconde tentative avant d'abandonner
    try { r = await fetchT(url, opts, 9000); } catch (e) { if (retried) throw e; await sleep(1000); return sf(url, opts, true); }
    if (r.status === 429) { if (retried) throw new Error('Scryfall saturé, réessaie plus tard'); await sleep(1500); return sf(url, opts, true); }
    // 404 = réponse normale de Scryfall (carte introuvable, « object: error ») ; les autres erreurs sont retentées
    if (!r.ok && r.status !== 404) { if (retried) throw new Error('Scryfall : erreur ' + r.status); await sleep(800); return sf(url, opts, true); }
    return r.json();
  }

  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
  MT.norm = norm;
  // Noms/types imprimés des cartes à faces : Scryfall donne parfois à CHAQUE face le nom complet
  // (« Dusk // Dawn » sur les deux faces), et le join produisait « Dusk // Dawn // Dusk // Dawn ».
  // Réduit un motif de faces répété deux fois (ou plus) à une seule occurrence.
  const cleanDoubled = (s) => {
    let v = String(s || '');
    for (;;) {
      const p = v.split(' // ');
      if (p.length < 2 || p.length % 2) break;
      const h = p.length / 2;
      if (p.slice(0, h).join(' // ') !== p.slice(h).join(' // ')) break;
      v = p.slice(0, h).join(' // ');
    }
    return v;
  };
  MT.cleanDoubled = cleanDoubled;

  // ---------- Lecture de la liste ----------
  function parseList(text) {
    const out = [];
    let section = 'main';
    for (const raw of String(text).split(/\r?\n/)) {
      let line = raw.trim();
      if (!line) continue;
      const h = line.replace(/^\/\/\s*/, '').replace(/:$/, '').trim().toLowerCase();
      if (/^(commander|commanders|commandant|commandants)(\s*\(\d+\))?$/.test(h)) { section = 'cmd'; continue; }
      // « Compagnon » : carte qui attend HORS du deck (elle ne compte pas dans les 100)
      if (/^(companion|compagnon|compagnons|companions)(\s*\(\d+\))?$/.test(h)) { section = 'comp'; continue; }
      if (/^(deck|main|mainboard|maindeck|bibliotheque|bibliothèque|creatures?|créatures?|lands?|terrains?|spells?|sorts?)(\s*\(\d+\))?$/.test(h)) { section = 'main'; continue; }
      if (/^(sideboard|réserve|reserve|maybeboard|considering|tokens|jetons)(\s*\(\d+\))?$/.test(h)) { section = 'skip'; continue; }
      if (line.startsWith('//') || line.startsWith('#')) continue;
      if (section === 'skip') continue;
      if (/^SB:/i.test(line)) continue;
      let n = 1, rest = line;
      const m = line.match(/^(\d+)\s*x?\s+(.*)$/i);
      if (m) { n = parseInt(m[1], 10); rest = m[2]; }
      let cmd = section === 'cmd';
      let comp = section === 'comp';
      if (/\*CMDR\*/i.test(rest)) cmd = true;
      if (/\*COMPANION\*/i.test(rest)) comp = true;
      rest = rest.replace(/\^[^^]*\^/g, '').replace(/\s\*[^*]+\*/g, '').replace(/\s#\S+/g, '').trim();
      // Catégories Archidekt : [Commander{top}], [Ramp] ...
      const cat = rest.match(/\s\[([^\]]*)\]\s*$/);
      let set = null;
      if (cat && !/^[A-Za-z0-9]{2,6}$/.test(cat[1])) {
        if (/commander/i.test(cat[1])) cmd = true;
        if (/maybeboard|sideboard/i.test(cat[1])) continue;
        rest = rest.slice(0, cat.index).trim();
      }
      let sm = rest.match(/^(.*?)\s+\(([A-Za-z0-9]{2,6})\)(?:\s+\S+)?\s*$/) || rest.match(/^(.*?)\s+\[([A-Za-z0-9]{2,6})\](?:\s+\S+)?\s*$/);
      if (sm) { rest = sm[1]; set = sm[2].toLowerCase(); }
      // Cartes doubles : « Dusk / Dawn », « Dusk//Dawn » → « Dusk // Dawn » (nom Scryfall)
      rest = rest.trim().replace(/\s*\/{1,2}\s*/g, ' // ');
      if (!rest || n <= 0) continue;
      out.push({ n, name: rest, set, cmd, comp });
    }
    return out;
  }

  // ---------- Conversion Scryfall -> données de carte ----------
  // Vignette « Reverse face not yet available » de Scryfall : ce n'est pas une face
  const notAFace = (u) => (/(^|\/)(back|back-face)\.png(\?|#|$)/i.test(String(u || '')) ? null : u || null);
  function faceImgs(c) {
    if (c.image_uris) return [c.image_uris.normal, null];
    if (c.card_faces && c.card_faces[0] && c.card_faces[0].image_uris)
      return [c.card_faces[0].image_uris.normal, notAFace(c.card_faces[1] && c.card_faces[1].image_uris && c.card_faces[1].image_uris.normal)];
    return [null, null];
  }
  const faces = (c) => c.card_faces || [c];

  // Cartes dont Scryfall ne référence aucune impression française, mais dont le nom français officiel
  // existe quand même (« Hymne à Tourach » par exemple). Sans cette table, elles restaient en anglais.
  const FR_MANUEL = {
    'hymn to tourach': 'Hymne à Tourach',
    "marchesa's decree": 'Décret de Marchesa',
    'rammas echor, ancient shield': 'Rammas Echor, Bouclier antique',
    'fanatic of rhonas': 'Fanatique de Rhonas',
    'exchange of words': 'Échange de mots',
  };
  const frName = (nom) => FR_MANUEL[norm(nom)] || null;

  // ---------- Base locale des cartes, servie par le serveur ----------
  // Construite une à deux fois par jour sur le serveur depuis les fichiers Scryfall (nom, type, texte,
  // version française, illustration), elle évite de résoudre chaque carte une par une dans le navigateur.
  // Gardée dans IndexedDB ; le client ne retélécharge que les cartes modifiées depuis sa version.
  const B_IDB = 'mtg-base', B_CARTES = 'cartes', B_NOMS = 'noms', B_BUILD = 'mt.baseBuild';
  let bDb = null, bPret = null;
  function ouvrirBase() {
    if (bDb) return Promise.resolve(bDb);
    return new Promise((res) => {
      try {
        const r = indexedDB.open(B_IDB, 1);
        r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains(B_CARTES)) d.createObjectStore(B_CARTES); if (!d.objectStoreNames.contains(B_NOMS)) d.createObjectStore(B_NOMS); };
        r.onsuccess = () => { bDb = r.result; res(bDb); };
        r.onerror = () => res(null);
      } catch (e) { res(null); }
    });
  }
  const bLire = (magasin, k) => new Promise((res) => {
    if (!bDb) return res(null);
    try { const q = bDb.transaction(magasin, 'readonly').objectStore(magasin).get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch (e) { res(null); }
  });
  function synchroniserBase(progress) {
    return ouvrirBase().then(async (db) => {
      if (!db) return false;
      let info;
      try { const r = await fetchT('/api/base/info', { cache: 'no-store' }, 8000); if (!r.ok) return false; info = await r.json(); } catch (e) { return false; }
      if (!info || !info.build) return false;
      const local = Number((() => { try { return localStorage.getItem(B_BUILD); } catch (e) { return 0; } })()) || 0;
      if (local === info.build) return true;
      const r = await fetchT('/api/base' + (local && local < info.build ? '?depuis=' + local : ''), { cache: 'no-store' }, 60000);
      if (!r.ok) return false;
      const j = await r.json();
      if (!j || !Array.isArray(j.cartes)) return false;
      if (progress) progress(j.complet ? `Base des cartes : ${j.cartes.length} cartes…` : `Base des cartes : ${j.cartes.length} mise(s) à jour…`);
      await new Promise((res) => {
        const tx = bDb.transaction([B_CARTES, B_NOMS], 'readwrite');
        const sc = tx.objectStore(B_CARTES), sn = tx.objectStore(B_NOMS);
        for (const c of j.cartes) { sc.put(c, c.k); if (c.n) sn.put(c.k, norm(c.n)); if (c.nf) sn.put(c.k, norm(c.nf)); }
        tx.oncomplete = () => res(); tx.onerror = () => res(); tx.onabort = () => res();
      });
      try { localStorage.setItem(B_BUILD, String(info.build)); } catch (e) { /* stockage plein */ }
      return true;
    }).catch(() => false);
  }
  // Une fiche de la base, au format des decks
  async function carteBase(nom) {
    const key = await bLire(B_NOMS, norm(nom));
    if (!key) return null;
    const f = await bLire(B_CARTES, key);
    if (!f) return null;
    const F0 = (f.faces && f.faces[0]) || null;
    const prep = f.lay === 'prepare' && F0; // recto seul : la créature (cf. toData)
    const d = {
      key, name: (prep && F0.name) || f.n, nameFr: f.nf || null, img: f.img, imgBack: f.imgb || null,
      type: (prep && F0.type) || f.t, typeFr: f.tf || null,
      text: (prep && F0.text) || f.x, textFr: f.xf || null,
      cost: (prep ? F0.cost : f.c) || '', cmc: f.m || 0, power: f.pi, toughness: f.et, loyalty: f.l,
      layout: f.lay, faces: f.faces || null,
    };
    if (!d.nameFr) { const m = frName(d.name); if (m) { d.nameFr = m; d.frManuel = 1; } }
    return d;
  }

  function toData(en, fr) {
    const p = fr || en;
    const [img, imgBack] = faceImgs(p);
    const F = faces(en), FF = fr ? faces(fr) : null;
    const pick = (arr, k) => {
      const vals = arr.map((f) => f[k]).filter(Boolean);
      const uniq = [...new Set(vals)];
      return uniq.length === 1 ? uniq[0] : vals.join(' // ');
    };
    const frNameFaces = fr ? cleanDoubled(fr.printed_name || pick(FF, 'printed_name') || '') : '';
    const d = {
      key: en.oracle_id || en.id,
      name: en.name,
      nameFr: frNameFaces || null,
      img, imgBack,
      type: en.type_line || pick(F, 'type_line'),
      typeFr: fr ? cleanDoubled(fr.printed_type_line || pick(FF, 'printed_type_line') || '') || null : null,
      text: en.oracle_text != null ? en.oracle_text : F.map((f) => f.oracle_text || '').join('\n//\n'),
      textFr: fr ? (fr.printed_text != null ? fr.printed_text : (FF.some((f) => f.printed_text) ? FF.map((f) => f.printed_text || '').join('\n//\n') : null)) : null,
      cost: en.mana_cost != null && en.mana_cost !== '' ? en.mana_cost : (F[0].mana_cost || ''),
      cmc: en.cmc || 0,
      power: en.power != null ? en.power : F[0].power,
      toughness: en.toughness != null ? en.toughness : F[0].toughness,
      loyalty: en.loyalty != null ? en.loyalty : F[0].loyalty,
      layout: en.layout,
      faces: F.length > 1 ? F.map((f, i) => {
        const fn = FF && FF[i] ? FF[i].printed_name : null;
        // Nom localisé propre à la face ; s'il répète le nom complet de la carte, on garde
        // le nom anglais de la face (« Dusk », « Dawn ») plutôt qu'un doublon.
        return { name: f.name, nameFr: fn && fn !== frNameFaces ? fn : null, type: f.type_line, cost: f.mana_cost, text: f.oracle_text, power: f.power, toughness: f.toughness };
      }) : null,
    };
    // Carte « prepare » (créature au recto, sort au verso) : ce qui s'affiche, se lance et se compte,
    // c'est la CRÉATURE. Scryfall donne « Nom // Nom du sort » et deux types : on garde le recto seul.
    if (en.layout === 'prepare' && F.length > 1) {
      const f0 = F[0], ff0 = FF && FF[0];
      d.name = f0.name; d.type = f0.type_line || d.type; d.cost = f0.mana_cost || '';
      d.power = f0.power; d.toughness = f0.toughness; d.text = f0.oracle_text || d.text;
      if (fr) { d.nameFr = (ff0 && ff0.printed_name) || null; d.typeFr = (ff0 && ff0.printed_type_line) || null; d.textFr = (ff0 && ff0.printed_text) || null; }
    }
    if (!d.nameFr) { const m = frName(d.name); if (m) { d.nameFr = m; d.frManuel = 1; } }
    return d;
  }

  function goodImage(c) {
    const s = c.image_status;
    return s && s !== 'missing' && s !== 'placeholder';
  }

  // Renvoie l'impression française (ou undefined si la recherche a échoué, null s'il n'en existe pas)
  function pickFr(prints, set) {
    const ok = prints.filter(goodImage);
    const pickFrom = ok.length ? ok : prints;
    return (set && pickFrom.find((c) => c.set === set)) || pickFrom.find((c) => c.image_status === 'highres_scan') || pickFrom[0];
  }
  // Impressions françaises de plusieurs cartes, 12 par recherche (la recherche Scryfall est limitée à ~2 requêtes/s ; sf() espace
  // les départs, les réponses arrivent en parallèle). Terrains de base (~450 impressions) : seuls, et la 1re page suffit.
  // items : [{ oid, set, basic }] → Map oid → carte française | null (n'existe pas en français) | undefined (échec, à retenter).
  async function frenchPrints(items, progress) {
    const out = new Map();
    const list = items.filter((it) => it.oid), groups = list.filter((it) => it.basic).map((it) => [it]);
    const rest = list.filter((it) => !it.basic);
    for (let i = 0; i < rest.length; i += 12) groups.push(rest.slice(i, i + 12));
    let done = 0;
    await Promise.all(groups.map(async (grp) => {
      const q = 'lang:fr (' + grp.map((it) => 'oracleid:' + it.oid).join(' or ') + ')';
      let url = `${API}/cards/search?q=${encodeURIComponent(q)}&unique=prints&order=released&dir=desc&include_extras=true&include_variations=true`;
      const byO = new Map(); let ok = true;
      while (url) {
        let j; try { j = await sf(url); } catch (e) { j = null; }
        if (!j || (j.object === 'error' && j.code !== 'not_found')) { ok = false; break; }
        for (const c of j.data || []) { if (!byO.has(c.oracle_id)) byO.set(c.oracle_id, []); byO.get(c.oracle_id).push(c); }
        url = j.has_more && !grp[0].basic ? j.next_page : null;
      }
      for (const it of grp) { const p = byO.get(it.oid); out.set(it.oid, p ? pickFr(p, it.set) : ok ? null : undefined); }
      done += grp.length; if (progress) progress(done, list.length);
    }));
    return out;
  }
  // Données françaises : nom/texte de l'impression française, image française si elle existe, sinon anglaise.
  function withFr(en, fr) {
    if (!fr) { const d = toData(en, null); d.noFr = fr === null ? Date.now() : 0; return d; }
    const d = toData(en, fr);
    if (!goodImage(fr)) { const [img, imgBack] = faceImgs(en); d.img = img; d.imgBack = imgBack; }
    return d;
  }

  function loadCache() { try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || { names: {}, db: {} }; } catch (e) { return { names: {}, db: {} }; } }
  function saveCache(c) { try { localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch (e) { /* plein : tant pis */ } }

  // ---------- Vérification d'un deck Commander ----------
  // Renvoie { errors: [...], cmdN, count }. Règles : 1 ou 2 commandants valides, 100 cartes, singleton (hors terrains de base).
  function checkCommander(cards, db, comp) {
    const errors = [];
    const nm = (k) => { const d = db[k] || {}; return d.nameFr || d.name || '?'; };
    const cmds = cards.filter((c) => c.cmd);
    const cmdN = cmds.reduce((t, c) => t + c.n, 0);
    // Le compagnon vit HORS du deck : il ne compte pas dans les 100
    const count = cards.filter((c) => !c.comp).reduce((t, c) => t + c.n, 0);
    const D = cmds.map((c) => db[c.key] || {});
    const typeOf = (d) => d.type || '';
    const txtOf = (d) => d.text || '';
    const isBg = (d) => /Legendary/.test(typeOf(d)) && /\bBackground\b/.test(typeOf(d));
    // 903.3 : créature légendaire, ou Véhicule / Vaisseau légendaire avec force et endurance (Edge of Eternities)
    const canCmd = (d) => (/Legendary/.test(typeOf(d)) && (/Creature/.test(typeOf(d)) || (/\b(Vehicle|Spacecraft)\b/.test(typeOf(d)) && d.power != null))) || /can be your commander/i.test(txtOf(d));
    if (cmdN > 2) errors.push(`${cmdN} commandants : 2 au maximum.`);
    if (cmds.some((c) => c.n > 1)) errors.push('Un commandant ne peut être présent qu’en un seul exemplaire.');
    if (cmdN === 1) {
      if (!canCmd(D[0])) errors.push(`${nm(cmds[0].key)} ne peut pas être commandant (il faut une créature légendaire, ou un véhicule / vaisseau légendaire avec force et endurance).`);
    } else if (cmdN === 2 && cmds.length === 2) {
      const [a, b] = D;
      const pw = (d) => { const m = txtOf(d).match(/\bPartner with ([^\n(]+)/); return m ? m[1].trim() : null; };
      const partner = (d) => /^Partner(?:\s*[—-]\s*[^\n(]+)?(?:\s*\(|\s*$)/m.test(txtOf(d)) && !pw(d);
      const partnerKind = (d) => { const m = txtOf(d).match(/^Partner\s*[—-]\s*([^\n(]+)/m); return m ? m[1].trim() : ''; };
      const ff = (d) => /Friends forever/i.test(txtOf(d));
      const chooseBg = (d) => /Choose a Background/i.test(txtOf(d));
      const companion = (d) => /Doctor's companion/i.test(txtOf(d));
      const doctor = (d) => /Time Lord Doctor/.test(typeOf(d));
      let ok = false;
      if (partner(a) && partner(b) && partnerKind(a) === partnerKind(b)) ok = true;
      if (pw(a) && pw(a) === b.name && pw(b) === a.name) ok = true;
      if (ff(a) && ff(b)) ok = true;
      if ((chooseBg(a) && isBg(b) && canCmd(a)) || (chooseBg(b) && isBg(a) && canCmd(b))) ok = true;
      if ((companion(a) && doctor(b)) || (companion(b) && doctor(a))) ok = true;
      for (let i = 0; i < 2; i++) if (!canCmd(D[i]) && !isBg(D[i])) errors.push(`${nm(cmds[i].key)} ne peut pas être commandant (il faut une créature légendaire, ou un véhicule / vaisseau légendaire avec force et endurance).`);
      if (!ok) errors.push(`${nm(cmds[0].key)} et ${nm(cmds[1].key)} ne peuvent pas être commandants ensemble (il faut « partenaire », « amis pour toujours », « choisissez un passé » ou « compagnon du Docteur »).`);
    }
    // Identité de couleur : chaque carte ne doit utiliser que les couleurs du (des) commandant(s)
    if (cmds.length) {
      const ident = (d) => {
        const s = new Set();
        const t = [d.cost || '', (d.text || '').replace(/\([^)]*\)/g, '')].concat((d.faces || []).map((f) => (f.cost || '') + ' ' + (f.text || '').replace(/\([^)]*\)/g, ''))).join(' ');
        for (const m of t.matchAll(/\{([^}]+)\}/g)) for (const ch of m[1].split('/')) if ('WUBRG'.includes(ch)) s.add(ch);
        return s;
      };
      const ci = new Set(); D.forEach((d) => ident(d).forEach((c) => ci.add(c)));
      const out = cards.filter((c) => !c.cmd && !c.comp && [...ident(db[c.key] || {})].some((x) => !ci.has(x)))
        .concat((Array.isArray(comp) ? comp : []).filter((c) => [...ident(db[c.key] || {})].some((x) => !ci.has(x))))
        .map((c) => nm(c.key));
      if (out.length) errors.push(`Hors des couleurs du commandant : ${out.slice(0, 8).join(', ')}${out.length > 8 ? '…' : ''}.`);
    }
    // Taille du deck : 100 pile, sauf commandant/compagnon qui élargissent la fourchette
    const regle = sizeRule(cards, db, comp);
    if (regle.min === regle.max) {
      if (count !== regle.min) errors.push(`${count} cartes au lieu de ${regle.min} (commandant${cmdN > 1 ? 's' : ''} compris).`);
    } else if (count < regle.min) {
      errors.push(`${count} cartes : il en faut au moins ${regle.min} (commandant${cmdN > 1 ? 's' : ''} compris).`);
    } else if (count > regle.max) {
      errors.push(`${count} cartes : ${regle.max} maximum ${regle.why} (commandant compris).`);
    }
    const tot = {};
    for (const c of cards) tot[c.key] = (tot[c.key] || 0) + c.n;
    const dups = [];
    for (const k of Object.keys(tot)) {
      if (tot[k] < 2) continue;
      const d = db[k] || {};
      if (/\bBasic\b/.test(d.type || '') || /any number of cards named/i.test(d.text || '')) continue;
      const up = (d.text || '').match(/up to (\w+) cards named/i);
      const lim = up ? ({ two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }[up[1].toLowerCase()] || +up[1] || 1) : 1;
      if (tot[k] > lim) dups.push(`${nm(k)} ×${tot[k]}`);
    }
    if (dups.length) errors.push('Doublons (un seul exemplaire par carte hors terrains de base) : ' + dups.join(', ') + '.');
    // ---------- Compagnon (carte hors deck) : sa propre condition de construction ----------
    for (const e of checkCompagnon(comp, cards, db)) errors.push(e);
    return { errors, cmdN, count };
  }

  // Taille légale du deck. Whtz, the Bibliophile (« aucune taille maximale de deck ») autorise
  // jusqu'à 200 cartes ; Yorion, Sky Nomad en compagnon en ajoute 20 (donc 120 maximum).
  // Le commandant compte toujours dans le total : 200 = 199 + le commandant.
  function sizeRule(cards, db, comp) {
    const d = (k) => db[k] || {};
    const w = cards.some((c) => c.cmd && /no maximum deck size|aucune taille maximale/i.test(String(d(c.key).text || '')));
    const yo = (Array.isArray(comp) ? comp : []).some((c) => /^yorion/i.test(String(d(c.key).name || d(c.key).nameFr || '').trim()));
    if (w) return { min: 100, max: 200, why: 'pour un deck de Whtz' };
    if (yo) return { min: 100, max: 120, why: 'avec Yorion en compagnon' };
    return { min: 100, max: 100, why: '' };
  }

  // Conditions des compagnons connus (liste officielle des 10). Le compagnon ne fait pas partie
  // des 100 cartes : il attend à côté du deck et se lance une fois pour 3 manas.
  function checkCompagnon(comp, cards, db) {
    const errors = [];
    const list = (Array.isArray(comp) ? comp : []).filter((c) => c && c.key);
    if (!list.length) return errors;
    const nm = (k) => { const d = db[k] || {}; return d.nameFr || d.name || '?'; };
    if (list.length > 1 || list.reduce((t, c) => t + (c.n || 1), 0) > 1) errors.push('Un seul compagnon par deck.');
    const d0 = db[list[0].key] || {};
    if (!/compagnon\s*[—-]|companion\s*[—-]/i.test(String(d0.text || ''))) errors.push(`${nm(list[0].key)} n'a pas la capacité « Compagnon ».`);
    const tete = String(d0.name || d0.nameFr || '').trim().split(/[\s,]/)[0].toLowerCase();
    const autres = cards.filter((c) => !c.cmd && !c.comp);
    const info = (k) => db[k] || {};
    const ty = (d) => String(d.type || '');
    const terrain = (d) => /\bLand\b/.test(ty(d)) || /\bTerrain\b/.test(ty(d));
    const creature = (d) => /\bCreature\b/.test(ty(d)) || /\bCréature\b/.test(ty(d));
    const permanent = (d) => /Artifact|Creature|Enchantment|Land|Planeswalker|Battle|Artefact|Créature|Enchantement|Rituel|Terrain|Bataille/.test(ty(d));
    const vmc = (d) => { const v = Number(d.cmc); return isFinite(v) ? v : 0; };
    const fautifs = (pred) => autres.filter((c) => pred(info(c.key))).map((c) => nm(c.key));
    const liste = (b) => `${b.slice(0, 8).join(', ')}${b.length > 8 ? '…' : ''}`;
    let b = [];
    if (tete === 'gyruda') { b = fautifs((d) => creature(d) && vmc(d) % 2 === 1); if (b.length) errors.push(`Gyruda : chaque carte de créature doit avoir une valeur de mana paire — ${liste(b)}.`); }
    else if (tete === 'obosh') { b = fautifs((d) => permanent(d) && vmc(d) % 2 === 0); if (b.length) errors.push(`Obosh : chaque carte de permanent doit avoir une valeur de mana impaire — ${liste(b)}.`); }
    else if (tete === 'keruga') { b = fautifs((d) => !terrain(d) && vmc(d) < 3); if (b.length) errors.push(`Keruga : chaque carte non-terrain doit valoir 3 manas ou plus — ${liste(b)}.`); }
    else if (tete === 'lurrus') { b = fautifs((d) => permanent(d) && vmc(d) > 2); if (b.length) errors.push(`Lurrus : chaque carte de permanent doit valoir 2 manas ou moins — ${liste(b)}.`); }
    else if (tete === 'kaheera') {
      const okType = /\b(Cat|Elemental|Nightmare|Dinosaur|Beast|Chat|Élémentaire|Cauchemar|Dinosaure|Bête)\b/;
      b = fautifs((d) => creature(d) && !okType.test(ty(d)));
      if (b.length) errors.push(`Kaheera : chaque créature doit être un chat, élémentaire, cauchemar, dinosaure ou bête — ${liste(b)}.`);
    }
    else if (tete === 'jegantha') {
      b = fautifs((d) => { const cost = String(d.cost || ''); const sym = {}; for (const m of cost.matchAll(/\{([^}]+)\}/g)) for (const ch of m[1].split('/')) { sym[ch] = (sym[ch] || 0) + 1; if (sym[ch] > 1) return true; } return false; });
      if (b.length) errors.push(`Jegantha : aucune carte ne doit avoir deux fois le même symbole de mana — ${liste(b)}.`);
    }
    else if (tete === 'umori') {
      const nonTerrains = autres.filter((c) => !terrain(info(c.key)));
      if (nonTerrains.length > 1) {
        const communs = nonTerrains.map((c) => new Set((ty(info(c.key)).match(/\b(Artifact|Creature|Enchantment|Instant|Land|Planeswalker|Sorcery|Battle|Artefact|Créature|Enchantement|Éphémère|Rituel|Bataille)\b/g) || []).map((x) => x.toLowerCase())));
        const inter = communs.reduce((acc, s) => new Set([...acc].filter((x) => s.has(x))));
        if (!inter.size) errors.push('Umori : toutes les cartes non-terrain doivent partager un même type de carte.');
      }
    }
    else if (tete === 'zirda') {
      b = fautifs((d) => permanent(d) && !/\{[^}]*\}[^:.\n]{0,40}:|\b(Tap|Untap|Sacrifice|Exile|Discard|Pay|Remove|Return)\b[^:.\n]{0,40}:/i.test(String(d.text || '')));
      if (b.length) errors.push(`Zirda : chaque permanent doit avoir une capacité activée — ${liste(b)}.`);
    }
    else if (tete === 'yorion') {
      const n = cards.filter((c) => !c.comp).reduce((t, c) => t + c.n, 0);
      if (n < 80) errors.push(`Yorion : le deck doit contenir au moins 80 cartes (là : ${n}).`);
    }
    // Lutri : un seul exemplaire de chaque éphémère/rituel — déjà garanti par la règle du singleton.
    return errors;
  }

  // entries: [{n,name,set,cmd}] -> {cards:[{key,n,cmd}], db, missing:[noms]}
  async function resolve(entries, progress) {
    progress = progress || (() => {});
    const cache = loadCache();
    const byName = new Map(); // nom normalisé -> key
    const missing = [];
    const todo = [];
    for (const e of entries) {
      const k = norm(e.name);
      const cd = cache.names[k] && cache.db[cache.names[k]];
      // Une carte restée en anglais est retentée (sauf si Scryfall a confirmé qu'elle n'existe pas en français, il y a moins de 30 jours)
      if (cd && (cd.nameFr || (cd.noFr && Date.now() - cd.noFr < 30 * 864e5))) byName.set(k, cache.names[k]);
      else if (!todo.find((t) => norm(t.name) === k)) todo.push(e);
    }
    // 0) base locale des cartes : ce qu'elle connaît déjà ne repasse pas par Scryfall.
    // On ne l'attend pas plus de 4 s au clic : si le téléchargement de la base est lent, Scryfall
    // prend le relais tout de suite et la base finit de se remplir en arrière-plan.
    if (!bPret) bPret = synchroniserBase(progress);
    try { await Promise.race([bPret, sleep(4000)]); } catch (e) { /* sans base : on retombe sur Scryfall */ }
    for (let i = todo.length - 1; i >= 0; i--) {
      const k = norm(todo[i].name);
      const d = await carteBase(todo[i].name);
      if (!d) continue;
      cache.db[d.key] = d; cache.names[k] = d.key; byName.set(k, d.key);
      todo.splice(i, 1);
    }
    // 1) noms anglais en lot
    const enFound = new Map(); // nom normalisé -> carte anglaise
    // Passe 1 : nom complet (« Dusk // Dawn ») ; passe 2 : face avant seule (« Dusk ») pour les cartes doubles non trouvées.
    for (const front of [false, true]) {
      const list = front ? todo.filter((e) => !enFound.has(norm(e.name)) && e.name.includes('//')) : todo;
      for (let i = 0; i < list.length; i += 75) {
        const batch = list.slice(i, i + 75);
        progress(`Recherche des cartes… (${Math.min(i + 75, list.length)}/${list.length})`);
        const j = await sf(`${API}/cards/collection`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifiers: batch.map((e) => ({ name: front ? e.name.split('//')[0].trim() : e.name })) }),
        });
        const idx = new Map();
        for (const c of ((j && j.data) || [])) {
          idx.set(norm(c.name), c);
          for (const f of faces(c)) idx.set(norm(f.name), c);
        }
        for (const e of batch) {
          const k = norm(e.name);
          const c = idx.get(k) || idx.get(norm(e.name.split('//')[0]));
          if (c) enFound.set(k, c);
        }
      }
    }
    // 1 bis) noms alternatifs des réimpressions : /cards/collection ne connaît pas les noms
    // de saveur (ex. « Aggro Amalgam » pour Voracious Hydra, précon TMNT), /cards/named?exact oui.
    for (const e of todo) {
      const k = norm(e.name);
      if (enFound.has(k)) continue;
      const j = await sf(`${API}/cards/named?exact=${encodeURIComponent(e.name)}`);
      if (j && j.object === 'card' && j.name) enFound.set(k, j);
    }
    // 2) les autres : peut-être des noms français
    const frDirect = new Map();
    for (const e of todo) {
      const k = norm(e.name);
      if (enFound.has(k)) continue;
      progress(`Recherche de « ${e.name} »…`);
      const front = e.name.split('//')[0].trim();
      const j = await sf(`${API}/cards/search?q=${encodeURIComponent(`lang:fr "${front.replace(/"/g, '')}"`)}&unique=prints&include_extras=true`);
      const list = (j && j.data) || [];
      const kf = norm(front);
      const hit = list.find((c) => norm(c.printed_name) === k || faces(c).some((f) => norm(f.printed_name) === k)
        || norm(faces(c).map((f) => f.printed_name || '').join(' // ')) === k || (k !== kf && faces(c).some((f) => norm(f.printed_name) === kf))) || null;
      if (hit) { frDirect.set(k, hit); continue; }
      missing.push(e.name);
    }
    // 3) version française de chaque carte anglaise
    let done = 0;
    const total = enFound.size + frDirect.size;
    const frs = await frenchPrints([...enFound].map(([k, en]) => { const e = todo.find((t) => norm(t.name) === k); return { oid: en.oracle_id, set: e && e.set, basic: /\bBasic\b/.test(en.type_line || '') }; }),
      (n) => progress(`Cartes en français… (${n}/${total})`));
    for (const [k, en] of enFound) {
      done++;
      const d = withFr(en, en.oracle_id ? frs.get(en.oracle_id) : null);
      cache.db[d.key] = d; cache.names[k] = d.key; byName.set(k, d.key);
    }
    for (const [k, fr] of frDirect) {
      progress(`Cartes en français… (${++done}/${total})`);
      // Les cartes non anglaises de Scryfall contiennent aussi le texte Oracle anglais.
      let d;
      if (goodImage(fr)) d = toData(fr, fr);
      else {
        // Impression française sans scan : son image est « Localized image not available ».
        // On récupère la fiche anglaise de la même carte pour prendre une vraie illustration.
        let enJ = null;
        try { enJ = await sf(`${API}/cards/oracle/${fr.oracle_id}`); } catch (e) { enJ = null; }
        d = (enJ && enJ.object === 'card') ? withFr(enJ, fr) : toData(fr, null);
      }
      if (!d.nameFr) d.nameFr = fr.printed_name || null;
      cache.db[d.key] = d; cache.names[k] = d.key; byName.set(k, d.key);
    }
    // Alias des faces : une liste de deck qui écrit « Awoken Horror » (verso) doit trouver
    // « Thing in the Ice // Awoken Horror ». Idem pour chaque moitié d'une carte double.
    for (const d of Object.values(cache.db)) {
      if (!d) continue;
      const parts = d.faces ? d.faces.map((f) => f.name) : (/ \/\/ /.test(d.name || '') ? d.name.split(' // ') : []);
      for (const part of parts) { const np = norm(part); if (np && !byName.has(np)) byName.set(np, d.key); }
    }
    // Le cache est enregistre plus bas, après addForge : les scripts Forge doivent y entrer
    // Assemblage
    const cards = [];
    const db = {};
    for (const e of entries) {
      const key = byName.get(norm(e.name));
      if (!key) continue;
      db[key] = cache.db[key];
      const ex = cards.find((c) => c.key === key && c.cmd === e.cmd && !!c.comp === !!e.comp);
      if (ex) ex.n += e.n; else cards.push({ key, n: e.n, cmd: e.cmd, comp: !!e.comp });
    }
    try { await addForge(db, progress); } catch (e) { /* sans scripts Forge : le moteur lit le texte Oracle */ }
    saveCache(cache); // après addForge : les scripts récupérés sont dans cache.db, donc persistés
    return { cards, db, missing };
  }

  // ---------- Scripts Forge (projet Forge, GPLv3 : https://github.com/Card-Forge/forge) ----------
  // Chaque carte a un script qui décrit ses capacités (déclencheurs T:, capacités A:, statiques S:…), lu à la demande.
  const FORGE = 'https://raw.githubusercontent.com/Card-Forge/forge/master/forge-gui/res/cardsfolder/';
  const fslug = (n) => String(n).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['",!?.:;()]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  // Nom du fichier : toutes les faces (« Delver of Secrets // Insectile Aberration » → delver_of_secrets_insectile_aberration), sinon la 1re.
  function forgeFiles(d) {
    const all = (d.faces ? d.faces.map((f) => f.name) : String(d.name).split(' // ')).join(' ');
    const out = [];
    // 3e variante : les points séparent (« U.S.S. Defiant » → u_s_s_defiant)
    for (const n of [all, String(d.name).split(' // ')[0]]) for (const v of [n.replace(/&/g, 'and'), n, n.replace(/\./g, ' ')]) { const s = fslug(v); if (s && !out.includes(s)) out.push(s); }
    return out;
  }
  // Fichiers dont le nom ne suit pas la règle (fautes de frappe, noms à points, cartes « meld »…), tirés de Forge 2.0.13 : js/forge-names.json
  let forgeEx = null;
  async function fetchForge(d) {
    if (!forgeEx) forgeEx = fetchT('js/forge-names.json', null, 8000).then((r) => r.json()).catch(() => ({}));
    const nom = String(d.name).split(' // ')[0];
    // Garde-fou : le script doit bien être celui de cette carte (ligne « Name: » exacte)
    const garde = { test: (t) => String(t).split(String.fromCharCode(10)).some((l) => l.trim() === 'Name:' + nom) };
    // 1) le serveur, qui tient tout le corpus Forge (tools/forge-base.js) : un aller-retour local, hors ligne compris
    try {
      const srv = MT.Srv && MT.Srv.forge ? await MT.Srv.forge(nom) : null;
      if (srv && garde.test(srv)) return srv;
    } catch (e) { /* pas de serveur : on passe à GitHub */ }
    // 2) GitHub (Forge), pour une carte absente du corpus ou servi depuis GitHub Pages
    const ex = (await forgeEx)[String(d.name).split(' // ')[0]];
    const paths = (ex ? [ex] : []).concat(forgeFiles(d).map((s) => s[0] + '/' + s), forgeFiles(d).map((s) => 'upcoming/' + s));
    for (const s of paths) {
      let r; try { r = await fetchT(FORGE + s + '.txt', null, 9000); } catch (e) { return null; } // réseau : on retentera
      if (r.status === 404) continue;
      if (!r.ok) return null;
      const t = await r.text();
      if (!garde.test(t)) continue;
      // Lignes inutiles au moteur (texte Oracle déjà connu, conseils pour l'IA de Forge, images)
      return t.split(/\r?\n/).filter((l) => l && !/^(Oracle|AI|Deck\w*|Picture|ManaCost|Types|PT|Loyalty|Colors|Text|FlavorName):/.test(l) && !/^SVar:(AI\w*|Play\w*|Picture|Has\w*|Must\w*|NonStacking|SacMe|EndOfTurnLeavePlay|DiscardMe|BuffedBy|AIPreference|Targeting)\b/.test(l)).join('\n');
    }
    return '';
  }
  // Ajoute les scripts manquants aux cartes d'un deck (db modifiée sur place). Renvoie le nombre de scripts ajoutés.
  async function addForge(db, progress) {
    const keys = Object.keys(db).filter((k) => !/^tok:/.test(k) && db[k] && db[k].forge == null && !(db[k].forgeMiss && Date.now() - db[k].forgeMiss < 7 * 864e5));
    let added = 0, done = 0;
    const queue = keys.slice();
    await Promise.all(Array.from({ length: Math.min(6, queue.length) }, async () => {
      while (queue.length) {
        const k = queue.shift(); const t = await fetchForge(db[k]);
        if (t) { db[k].forge = t; delete db[k].forgeMiss; added++; } else if (t === '') db[k].forgeMiss = Date.now();
        if (progress) progress(`Scripts Forge… (${++done}/${keys.length})`);
      }
    }));
    for (const k of Object.keys(db).filter((x) => db[x] && db[x].layout === 'meld' && db[x].meld === undefined)) { // 712.4 : la carte fusionnée
      let j; try { j = await sf(`${API}/cards/named?exact=${encodeURIComponent(db[k].name)}`); } catch (e) { continue; }
      const part = ((j && j.all_parts) || []).find((x) => x.component === 'meld_result');
      if (!part) continue; if (part.name === db[k].name) { db[k].meld = null; continue; }
      let r; try { r = await sf(part.uri); } catch (e) { continue; } if (!r || r.object !== 'card') continue;
      db[k].meld = { name: r.name, data: toData(r, null) }; added++;
    }
    return added;
  }
  // Fiches sans type : deck construit quand Scryfall n'a pas répondu (ou carte ajoutée à la main).
  // Sans type, la carte n'est ni créature, ni terrain, ni cible légale : le jeu devient faux.
  const missingType = (db) => Object.keys(db || {}).filter((k) => !/^tok:/.test(k) && db[k] && !String(db[k].type || '').trim());
  async function repairTypes(db, progress) {
    const keys = missingType(db);
    if (!keys.length) return 0;
    const cache = loadCache(); let fixed = 0;
    for (let i = 0; i < keys.length; i += 75) {
      const batch = keys.slice(i, i + 75);
      if (progress) progress(`Réparation des fiches… (${Math.min(i + 75, keys.length)}/${keys.length})`);
      let j; try {
        j = await sf(`${API}/cards/collection`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifiers: batch.map((k) => ({ name: db[k].name })) }) });
      } catch (e) { continue; }
      const idx = new Map();
      for (const c of ((j && j.data) || [])) { idx.set(norm(c.name), c); for (const f of faces(c)) idx.set(norm(f.name), c); }
      for (const k of batch) {
        const nm = String(db[k].name || '');
        const c = idx.get(norm(nm)) || idx.get(norm(nm.split('//')[0].trim()));
        if (!c) continue;
        const d = toData(c, null);
        for (const f of ['type', 'text', 'cost', 'cmc', 'power', 'toughness', 'loyalty', 'layout', 'faces', 'img', 'imgBack', 'colors']) {
          if (d[f] != null && d[f] !== '' && (db[k][f] == null || db[k][f] === '')) db[k][f] = d[f];
        }
        if (String(db[k].type || '').trim()) { delete db[k].typeMiss; cache.db[k] = db[k]; fixed++; }
      }
    }
    saveCache(cache);
    return fixed;
  }

  const needsForge = (db) => Object.keys(db || {}).some((k) => !/^tok:/.test(k) && db[k] && ((db[k].forge == null && !(db[k].forgeMiss && Date.now() - db[k].forgeMiss < 7 * 864e5)) || (db[k].layout === 'meld' && db[k].meld === undefined)));

  // Re-traduit les cartes d'un deck restées en anglais. Renvoie le nombre de cartes corrigées.
  async function refreshFr(db, progress) {
    const keys = Object.keys(db).filter((k) => !/^tok:/.test(k) && db[k] && !db[k].nameFr && !(db[k].noFr && Date.now() - db[k].noFr < 30 * 864e5));
    let fixed = 0;
    const cache = loadCache();
    const frs = await frenchPrints(keys.map((k) => ({ oid: k, basic: /\bBasic\b/.test(db[k].type || '') })), progress);
    for (const k of keys) {
      const fr = frs.get(k);
      if (fr === undefined) continue;
      if (fr === null) { db[k].noFr = Date.now(); continue; }
      const old = db[k];
      const d = toData(fr, fr); // les objets non anglais de Scryfall contiennent aussi les champs Oracle
      // On garde les données anglaises (moteur) et on ajoute le français
      old.nameFr = d.nameFr; old.typeFr = d.typeFr; old.textFr = d.textFr;
      if (goodImage(fr)) { old.img = d.img; old.imgBack = d.imgBack || old.imgBack; }
      if (old.faces && d.faces) old.faces.forEach((f, j) => { if (d.faces[j]) f.nameFr = d.faces[j].nameFr; });
      delete old.noFr;
      cache.db[k] = old; fixed++;
    }
    saveCache(cache);
    return fixed;
  }

  // Illustrations ajoutées à la main (hors Scryfall), proposées avec les impressions de la carte.
  const PRINTS_PERSO = {
    '9b21e056-57e7-4e39-b2b4-2fdf8719d0d2': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-9b21e056-sefris-of-the-hidden-ways.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-9b21e056-sefris-of-the-hidden-ways.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-9b21e056-sefris-of-the-hidden-ways-alt.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '90d2e092-6eb8-4d13-bdad-19e7325a8b36': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-90d2e092-steel-of-the-godhead.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '4f5f2792-0cc4-4caa-b798-2ee9597f2524': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-4f5f2792-sigarda-s-aid.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '6ad8011d-3471-4369-9d68-b264cc027487': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-6ad8011d-sol-ring.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-6ad8011d-sol-ring.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '7c521612-21c6-4c4b-b10e-66e70928609b': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-7c521612-ardenn-intrepid-archaeologist.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'd0a1f39b-cda4-4925-83f8-2161f575edfb': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-d0a1f39b-argentum-armor.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '3952c288-5633-4e40-abe6-18940d079644': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-3952c288-thran-power-suit.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '20283c4a-f1f0-42f0-bc08-6da87474426b': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-20283c4a-breeding-pool.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'bf1341dd-41a3-49f6-87ec-63170dde4324': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-bf1341dd-boseiju-who-endures.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'a178a789-1f5f-46ca-a90b-574bd236a671': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-a178a789-winged-boots.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'c8b143ad-43ec-4e0d-a440-e348daa31391': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-c8b143ad-swiftfoot-boots.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '0bc7f093-bef0-4f1a-852c-4b75ebf54838': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-0bc7f093-arcane-signet.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-0bc7f093-arcane-signet.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'eb70939f-c4ce-4224-ab74-acc24771d7f0': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-eb70939f-belt-of-giant-strength.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'b4dbbf56-d7df-4183-bb48-cfc6b4d0468f': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-b4dbbf56-armored-skyhunter.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '35d458fb-dfdb-41e4-92e3-f0fd392e1c69': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-35d458fb-masterwork-of-ingenuity.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'd683d985-9888-4d21-8b5f-69e69ce4a03b': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-d683d985-path-to-exile.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-d683d985-path-to-exile.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '495e52e6-4c2b-4574-9474-eadbdcc8b4ac': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-495e52e6-farseek.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '2ae77795-6a80-498b-bf69-6fd612f601e4': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-2ae77795-seaside-citadel.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'f496ff42-3644-494a-9f21-27f781ee880b': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-f496ff42-codsworth-handy-helper.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'f5f4dd28-f4ae-4d39-b9b8-6ebfd63c93fe': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-f5f4dd28-basilisk-collar.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '3dc364f3-3094-4660-80ca-9418588c7fde': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-3dc364f3-mithril-coat.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '4b6377da-83e7-4519-9582-16a9c16b8faa': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-4b6377da-danitha-capashen-paragon.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '971b30a8-4ab4-4e96-9d50-597da4d52994': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-971b30a8-danitha-new-benalia-s-light.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'd9abda7e-6ca2-42ea-ab24-c542e57014f1': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-d9abda7e-steelshaper-s-gift.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '74d3277a-38e5-4732-afed-084a56148f20': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-74d3277a-mana-drain.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'd75b9c82-1b49-4c3e-a1b5-aeef57d6644b': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-d75b9c82-cyclonic-rift.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-d75b9c82-cyclonic-rift.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'f1750962-a87c-49f6-b731-02ae971ac6ea': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-f1750962-hallowed-fountain.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-f1750962-hallowed-fountain.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '3378fef3-4d8c-4d9e-a338-4abb6f70d410': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-3378fef3-aqueous-form.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'b34bb2dc-c1af-4d77-b0b3-a0fb342a5fc6': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-b34bb2dc-forest.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '09dd85aa-47bc-4713-a9b9-8b52ff2285ed': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-09dd85aa-misty-rainforest.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '30c0df75-9822-4016-a52b-d2e69dd58124': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-30c0df75-vaughnhalter.webp?v=2', imgBack: '', set: 'Zelda — Vaughnhalter', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-30c0df75-kimura.webp?v=2', imgBack: '', set: 'Zelda — Kimura', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-30c0df75-yagamifire.webp?v=2', imgBack: '', set: 'Zelda — Yagamifire', lang: 'fr', artist: '', year: '' },
    ],
    'f3c7af78-a77d-4134-82a2-a5ce84285a84': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-f3c7af78-flooded-strand.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-f3c7af78-flooded-strand.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'acfc3e07-757f-4ccf-a65e-bee07ce87f40': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-acfc3e07-halvar-god-of-battle.webp?v=2', imgBack: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-acfc3e07-sword-of-the-realms.webp?v=2', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '74b7fe23-5d3a-4092-8d78-7c0eba8f6f73': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-74b7fe23-tropical-island.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '24882fa2-3fe9-4c1b-aa3d-0e6488b9db27': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-24882fa2-heroic-intervention.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'f413a83d-a40d-434c-b20a-4c707c0527fa': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-f413a83d-temple-garden.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '3233af43-7826-4895-b67e-03c6102c2cd5': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-3233af43-kutzil-malamet-exemplar.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '751f22bc-bcea-4213-a37b-b5f72448a4c4': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-751f22bc-the-reality-chip.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'dca51281-fb21-45b6-beb4-1f13397caee2': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-dca51281-blackblade-reforged.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '29737a60-3ebd-40d9-b935-c4f54b90d45d': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-29737a60-windswept-heath.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '7424560f-557f-4bc9-a3e7-eb890c73aaa3': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-7424560f-mantle-of-the-ancients.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '8ec03b88-8d3a-4a32-8b7c-7da59b0c03d0': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-8ec03b88-colossus-hammer.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'e3955573-3db5-490e-903e-65e0172a9202': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-e3955573-hammer-of-nazahn.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '672e190d-8ea0-4a2e-b74f-5d35304631e4': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-672e190d-sea-of-clouds.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '358789f9-7d87-411d-919e-d597da665cbd': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-358789f9-stoneforge-mystic.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '2fc070dc-f2f7-4648-8069-31d74790a39c': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-2fc070dc-hall-of-heliod-s-generosity.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '98aa9424-5912-4bd6-9300-b3972a31d8af': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-98aa9424-noble-hierarch.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'd3a0b660-358c-41bd-9cd2-41fbf3491b1a': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-d3a0b660-birds-of-paradise.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '44661108-d72f-4d02-9303-7e4b0ecf7e9c': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-44661108-bear-umbra.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '8b27326f-e7b8-4a4d-b589-df459246d19a': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-8b27326f-shadowspear.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'e9b6a394-691c-425a-9307-76d8edc7375e': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-e9b6a394-otawara-soaring-city.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '2ecf7771-8061-4710-ad2e-80b092ae0b4b': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-2ecf7771-open-the-armory.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '74a62c7b-4753-4af2-b7a1-9a4ae8988801': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-74a62c7b-puresteel-paladin.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'f29dc596-2121-4421-8463-15f6c2e8b9b3': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-f29dc596-rogue-s-passage.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'bc71ebf6-2056-41f7-be35-b2e5c34afa99': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-bc71ebf6-plains.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '339a7418-9a29-4eae-a3c2-ea590d175936': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-339a7418-imprisoned-in-the-moon.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '761cb262-f83b-4a99-9345-b773182a7671': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-761cb262-bountiful-promenade.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '0d4ecdb1-ec90-497f-a7a4-1c68092b8757': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-0d4ecdb1-teferi-s-protection.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-0d4ecdb1-teferi-s-protection.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'c5229c17-b7be-4b05-b683-f2277edc4849': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-c5229c17-enlightened-tutor.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '3123ec89-8e95-4761-ba17-747ec667509f': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-3123ec89-spara-s-headquarters.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '9d2d6479-531c-4ce1-b52b-00e36fa63b64': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-9d2d6479-rancor.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '4df579df-fdbb-418a-af2d-709e140ee569': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-4df579df-forge-anew.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '097992a9-7b88-4c3f-8191-1ff10a4a735d': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-097992a9-strong-back.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '36cd2364-d113-47d1-b2c4-b088d9eb88dd': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-36cd2364-brainstorm.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'b1544f21-7e98-461b-aed5-e748b0168c52': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-b1544f21-swords-to-plowshares.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-b1544f21-swords-to-plowshares.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '416f49e2-feb1-43e7-befc-b0e02181b202': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-416f49e2-robe-of-stars.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'a3da7d5b-2c2b-45fe-b9c5-413b8c8fc0a2': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-a3da7d5b-academy-ruins.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '78826359-fe63-44ad-adc4-a17ffcd710e4': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-78826359-nature-s-lore.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '703243f0-8cb3-420f-958f-5fd4bde30293': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-703243f0-savannah.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '5def9f38-0a0b-4e8d-9f9d-29dcb46520b4': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-5def9f38-esper-sentinel.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'd1620449-930a-4895-a143-fd2a0a3c8b17': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-d1620449-rejuvenating-springs.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '7e00b0cd-d212-4604-ba07-da21f4fe00b0': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-7e00b0cd-sram-senior-edificer.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '0fc64fd6-f057-4056-9dca-47accb7ff036': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-0fc64fd6-sythis-harvest-s-hand.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'cf14d4e5-5965-45ad-97f7-26facf2884b5': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-cf14d4e5-fertile-ground.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '709d2f10-1585-48c3-9058-ddd5f62f0452': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-709d2f10-overgrown-farmland.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '02418479-9455-417f-a6a1-004356faff37': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-02418479-tundra.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-02418479-tundra.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '13575cf9-65c1-4861-b21e-eb2155e07766': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-13575cf9-sensei-s-divining-top.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '0895c9b7-ae7d-4bb3-af17-3b75deb50a25': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-0895c9b7-command-tower.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-0895c9b7-command-tower.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'a4d751e0-41c1-4e90-853d-512f385acd81': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-a4d751e0-all-that-glitters.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'a492a323-df8a-40fd-bff0-50091baa7700': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-a492a323-kenrith-s-transformation.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '1b882a0e-0ede-4d1a-bd1a-9b7cffbcde8e': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-1b882a0e-three-visits.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '86df1de7-967a-4420-847f-7a77d0217a15': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-86df1de7-holy-avenger.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '27b047e3-0d41-45e2-98e9-9391d7923a1e': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-27b047e3-exotic-orchard.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-27b047e3-exotic-orchard.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '706ae742-1807-44b7-a4fa-f2e26f61519a': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-706ae742-wild-growth.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '8dd5f5af-d2d8-4356-8617-8381081b930c': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-8dd5f5af-yavimaya-cradle-of-growth.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '50330e48-db74-4c5f-a0bc-f9a8607e8f31': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-50330e48-lion-sash.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '4c6a0c30-b547-4eff-8ff4-0ca25803c076': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-4c6a0c30-urza-s-saga.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '5e060d58-4d6e-425c-b7d4-727669fcce5b': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-5e060d58-buster-sword.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '2ccdc60a-49a9-44b9-a7af-0ebf18b26785': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-2ccdc60a-sword-of-fire-and-ice.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'd0901053-6de0-46d0-9ee3-8d40510236c1': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-d0901053-sword-of-feast-and-famine.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'd79cbc61-6c15-48ea-bbba-3cffb819ccba': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-d79cbc61-sword-of-the-animist.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '00d8efa6-a2d9-4249-8da7-b45173675329': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-00d8efa6-utopia-sprawl.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '53236dd7-845a-444c-96d5-f41ed7325d8f': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-53236dd7-rhystic-study.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    'b2c6aa39-2d2a-459c-a555-fb48ba993373': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/galea-zelda-b2c6aa39-island.webp?v=2', imgBack: '', set: 'Zelda', lang: 'fr', artist: '', year: '' },
    ],
    '31b4e85d-89fc-4712-8f05-7ec097b1d3b6': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-31b4e85d-acererak-the-archlich.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-31b4e85d-acererak-the-archlich.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'c0d8fef4-65f4-4769-982d-b397d2b7e977': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-c0d8fef4-animate-dead.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-c0d8fef4-animate-dead.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'aa1a6646-c1e6-4bff-9092-43ee3e137914': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-aa1a6646-archon-of-cruelty.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
    ],
    '455f66eb-3e33-4b51-9ec1-32288bdd3a68': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-455f66eb-ashen-rider.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-455f66eb-ashen-rider.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '37688720-03de-4eca-a82d-a0afe8d58adc': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-37688720-baleful-strix.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-37688720-baleful-strix.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '311a449d-dc74-46e6-9a47-6a597931f736': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-311a449d-consecrated-sphinx.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
    ],
    '0073d731-e60d-433a-ac35-a22af855da20': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-0073d731-dungeon-delver.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-0073d731-dungeon-delver.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '30d0398c-bf5a-4b30-936f-afdb5a109b4b': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-30d0398c-dungeon-of-the-mad-mage.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
    ],
    '16e015b2-f8a3-4b1a-80be-58a8f5fb5e8c': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-16e015b2-frantic-search.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-16e015b2-frantic-search.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'c7371040-160c-4502-b7f9-77b7f54cc020': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-c7371040-hama-pashar-ruin-seeker.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-c7371040-hama-pashar-ruin-seeker.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'e9117015-1050-44dd-a46b-e7ffe2085fae': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-e9117015-ledger-shredder.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-e9117015-ledger-shredder.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '5c446a7f-0301-4343-b0df-146cf2db605b': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-5c446a7f-lost-mine-of-phandelver.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
    ],
    '1d86ae29-4705-4bbc-8922-9b4e031df5b1': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-1d86ae29-magister-sphinx.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
    ],
    '93cf50cf-0ecc-4d3e-abea-778c1ebacec4': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-93cf50cf-massacre-wurm.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
    ],
    '67362406-b1ca-49e2-800d-9050bfe8742a': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-67362406-merfolk-looter.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-67362406-merfolk-looter.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'e8210145-a6ac-4f84-a74c-a5799c5e9434': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-e8210145-obsessive-stitcher.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-e8210145-obsessive-stitcher.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'ec6ccd8f-cc75-4a50-8639-f4ec31a280aa': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-ec6ccd8f-priest-of-fell-rites.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-ec6ccd8f-priest-of-fell-rites.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'e157ad1e-be35-47f3-92db-01799f8fb6a5': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-e157ad1e-psychic-frog.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-e157ad1e-psychic-frog.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '136c9ecb-59b4-4ef6-bcb2-7b8d3df3ee75': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-136c9ecb-razaketh-the-foulblooded.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
    ],
    '57f6a8c2-9d84-4640-9b92-8b8611e05773': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-57f6a8c2-rilsa-rael-kingpin.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-57f6a8c2-rilsa-rael-kingpin.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'cf5bd3a4-3899-4c25-ad1f-f1778c1d9c60': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-cf5bd3a4-rona-herald-of-invasion.webp?v=1', imgBack: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-cf5bd3a4-rona-herald-of-invasion-back.webp?v=1', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-cf5bd3a4-rona-herald-of-invasion.webp?v=1', imgBack: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-cf5bd3a4-rona-tolarian-obliterator.webp?v=1', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '7a56c6e1-0509-4783-9b29-cf3163977166': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-7a56c6e1-serras-emissary.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
    ],
    '9218b56d-aaec-482f-99e9-d95d227bfe25': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-9218b56d-sheoldred-whispering-one.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-9218b56d-sheoldred-whispering-one.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'b2e950fb-cb7e-40a0-a311-5bbdd0477b29': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-b2e950fb-sun-titan.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-b2e950fb-sun-titan.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '21a86dcd-03e3-409b-b214-5feed07db584': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-21a86dcd-radiant-solar.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-21a86dcd-radiant-solar.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'd2ea2605-0ca0-4782-851d-e706bd0114e4': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-d2ea2605-tomb-of-annihilation.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
    ],
    '36b61021-72f0-4c22-a41d-9b2f093d7ca8': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-36b61021-undercity-the-initiative.webp?v=1', imgBack: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-36b61021-undercity-the-initiative-back.webp?v=1', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-undercity-the-initiative.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '88c78601-87f0-45e7-b2e0-e7ffcfb1cb70': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-88c78601-copy.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-copy.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '3c549374-6c37-42e0-8d88-a8555d46732d': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-3c549374-treasure.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-treasure.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '713f16db-95ec-479e-a48c-7a69f7668d7f': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-713f16db-void-rend.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
    ],
    'f0e4dda1-2ffb-4353-a292-dcbc966967b4': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris-solo-f0e4dda1-yuan-ti-malison.webp?v=1', imgBack: '', set: 'Solo Leveling', lang: 'fr', artist: '', year: '' },
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-f0e4dda1-yuan-ti-malison.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'd209b948-9afb-4fd1-a961-72c87282878c': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/goku-dbz-d209b948-kenrith-the-returned-king.webp?v=1', imgBack: '', set: 'Dragon Ball', lang: 'fr', artist: '', year: '' },
    ],
    'ad09b3c3-c8e7-481c-8c45-e7f234935117': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-ad09b3c3-anguished-unmaking.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'ccfb8b4d-651c-418a-aa19-cb23105b3f2f': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-ccfb8b4d-meticulous-archive.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '7b9fafe7-d26a-4ed5-b4c4-ce13763770b5': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-7b9fafe7-geier-reach-sanitarium.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '6aac0ae4-d9a7-4c40-a39e-229186c84d74': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-6aac0ae4-triumphant-adventurer.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '1822f924-51ba-4f81-92cc-6c5d741a33f9': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-1822f924-ravenloft-adventurer.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '51f091a7-9b0b-4362-8e9c-c174752f369b': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-51f091a7-white-plume-adventurer.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '4f429b99-6aca-409f-9d2e-5743d81f1f22': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-4f429b99-tomb-of-horrors-adventurer.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'c16d5daf-4995-4342-815c-a6b29d594f26': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-c16d5daf-barrowin-of-clan-undurr.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '11f55ec5-b9a3-4670-8afb-31d29478fb59': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-11f55ec5-bar-the-gate.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '240e85d3-e495-4877-8609-4b4056c402f7': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-240e85d3-victimize.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'c8d95ca8-7d12-4072-aeaf-e20f248c7e39': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-c8d95ca8-scrubland.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '20f1bba5-d398-4d6e-a76a-75e29df42aec': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-20f1bba5-dungeon-map.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'ebc5ac83-08d4-4d6b-b840-0c4ba71a38ab': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-ebc5ac83-vault-of-champions.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '7e5d9efe-48a9-434b-bb09-056e0e09cc9a': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-7e5d9efe-isolated-chapel.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'c733873e-77db-471f-8061-139db24f7e7c': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-c733873e-cephalid-coliseum.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '774dce79-67e0-4820-8013-c7a7347993ce': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-774dce79-cathar-commando.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'cc187110-1148-4090-bbb8-e205694a39f5': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-cc187110-counterspell.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'b01d61cc-9844-4191-86a0-f2db6d42d6e5': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-b01d61cc-damn.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'cd2c90ac-2b04-461c-92f3-939871b6b6a3': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-cd2c90ac-sunken-hollow.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'e04560ea-f2bd-4cb7-8f65-3aa0dd58fbdf': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-e04560ea-likeness-looter.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '153376c9-dffd-458c-8ce3-a4c8269bc4e9': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-153376c9-smothering-tithe.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '299fc083-0834-4064-8344-f895aff68867': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-299fc083-entomb.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '8203c621-a1a0-4865-8c9a-0d4064c86107': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-8203c621-buried-alive.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'd473b507-8c33-4118-bc10-b0a268776074': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-d473b507-choked-estuary.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'ef86989d-ce80-4e55-aece-7d11710eeffa': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-ef86989d-polluted-delta.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'e7504407-bb72-4baf-be4a-8152e4198e2b': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-e7504407-thorough-investigation.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'fa9dfcf7-069c-4441-9ea0-133de47ecada': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-fa9dfcf7-tortured-existence.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '5ea675aa-88d6-4387-a14d-e606fa9c3aec': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-5ea675aa-seasoned-dungeoneer.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '2e3ee458-fa3f-4452-ab95-5a7fb5a0483b': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-2e3ee458-plaguecrafter.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '6ec54d84-7026-45a3-a7d7-37cd5c9a8463': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-6ec54d84-sarevok-s-tome.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '8c31fec9-e4b3-4761-990e-7be38eb05604': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-8c31fec9-karmic-guide.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '86fb3749-37d6-48a6-8524-71e996850307': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-86fb3749-high-market.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '0b23d9aa-d4ed-4ccf-8810-4a4d11d6fb9c': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-0b23d9aa-lively-dirge.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'ca204b66-8d0c-431a-8d34-282f7c2d17da': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-ca204b66-lightning-greaves.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '5d748bce-dff8-46fa-a3d1-633863b7bbff': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-5d748bce-kiora-the-rising-tide.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'cf631c93-b7fb-4e4f-b405-3778c15b1117': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-cf631c93-kokusho-the-evening-star.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'c9fc13d6-bd10-47bc-b2b6-7f67a1f3371e': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-c9fc13d6-shineshadow-snarl.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '4b22be3a-8ce1-47d1-b82e-6c3ccfb0548b': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-4b22be3a-underground-sea.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '0e3f9345-d986-4d60-a343-45598ab59aff': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-0e3f9345-nadaar-selfless-paladin.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '95560508-7ac9-4be9-8a3f-3c7d5b52807b': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-95560508-fellwar-stone.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '480454a0-fb10-432b-a963-8b0c0ffc6680': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-480454a0-sepulchral-primordial.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '73864fcc-1bde-4bc0-831e-2b93e546e417': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-73864fcc-godless-shrine.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'b997a982-09e1-4ae1-a972-3c2e5f101e8c': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-b997a982-faithful-mending.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '216a2a92-9ca3-4ca3-8af7-686c13b04290': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-216a2a92-shadowy-backstreet.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'a044474a-cd72-4e9d-bd8d-a08f2de9cdc0': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-a044474a-reanimate.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'c854ecb0-cc60-4c48-a9aa-7f2348a7a8c6': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-c854ecb0-shattered-sanctum.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '00c0543c-2a1f-4425-8283-4062d74a1637': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-00c0543c-solemn-simulacrum.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '1be13ede-98f8-497e-800c-03e5802932b3': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-1be13ede-reveillark.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '14c3ff84-1e82-4606-a433-869fc52cc382': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-14c3ff84-syr-konrad-the-grim.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'b693c3de-2eaf-4850-b405-e79d00adefda': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-b693c3de-talisman-of-hierarchy.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '00e35322-1a9a-41e3-9ce1-359c8eaa3bc7': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-00e35322-talisman-of-progress.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'fc9ec820-4245-4a96-b009-5308a818ca58': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-fc9ec820-watery-grave.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '6e9ef5ef-6aed-4d3e-a59b-9e3dc8740b1b': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-6e9ef5ef-raffine-s-tower.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'c23e5b80-08d2-4e24-9908-fe2aa4f30f6f': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-c23e5b80-reliquary-tower.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'c71b2325-bde6-4364-a93b-8477ffeb25d8': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-c71b2325-toxrill-the-corrosive.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'd09c9cba-fdd2-479b-ad5d-d05181c3e3f9': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-d09c9cba-fierce-guardianship.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '24d0f5e7-0d9e-4b76-900e-a7274e80312d': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-24d0f5e7-mulldrifter.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'e49228d6-6488-4cbc-aa53-303afd3a549b': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-e49228d6-midnight-pathlighter.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '08d80efc-9542-4ba2-824c-c8615d8d07f2': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-08d80efc-undercity-sewers.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '0fd57894-b917-41c8-a394-360d1d31b236': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-0fd57894-ephemerate.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'tok:fg:b_2_2_zombie': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-b_2_2_zombie.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'tok:fg:b_1_1_slug': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-b_1_1_slug.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'tok:fg:r_1_1_goblin': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-r_1_1_goblin.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'tok:fg:b_1_1_skeleton': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-b_1_1_skeleton.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'tok:fg:b_4_1_skeleton_menace': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-b_4_1_skeleton_menace.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'tok:fg:the_atropal': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-the_atropal.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'tok:fg:scion_of_the_deep': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-scion_of_the_deep.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'tok:treasure': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-treasure.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'tok:named:treasure': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-treasure.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'tok:named:clue': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-clue.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    'tok:clue': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-clue.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
    '496e1083-c792-40a4-adf4-fec1d559cd5e': [
      { img: 'https://magicentreamis.serveurs.xyz/img/arts/sefris2-solo-clue.webp?v=1', imgBack: '', set: 'Solo Leveling 2', lang: 'fr', artist: '', year: '' },
    ],
  };

  // Illustrations personnalisées des 13 decks « Decks fait » : variantes d'une même carte
  // (Nazgûl ×9 du Roi Lich, terrains de base, versions alternatives) proposées dans le sélecteur 🎨.
  const PRINTS_PERSO_DECKS = {
    "b2c6aa39-2d2a-459c-a555-fb48ba993373": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-heros-b2c6aa39-island-1.webp?v=1", imgBack: "", set: "Disney Héros — Île (1/3)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-heros-b2c6aa39-island-2.webp?v=1", imgBack: "", set: "Disney Héros — Île (2/3)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-heros-b2c6aa39-island-3.webp?v=1", imgBack: "", set: "Disney Héros — Île (3/3)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-villains-b2c6aa39-island-1.webp?v=1", imgBack: "", set: "Disney Villains — Île (1/3)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-villains-b2c6aa39-island-2.webp?v=1", imgBack: "", set: "Disney Villains — Île (2/3)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-villains-b2c6aa39-island-3.webp?v=1", imgBack: "", set: "Disney Villains — Île (3/3)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/lol-gangplank-b2c6aa39-island-1.webp?v=1", imgBack: "", set: "Lol Gangplank — Bilgewater (1/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/lol-gangplank-b2c6aa39-island-2.webp?v=1", imgBack: "", set: "Lol Gangplank — Bilgewater (2/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-b2c6aa39-island-1.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Île (1/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-b2c6aa39-island-2.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Île (2/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-b2c6aa39-island-3.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Île (3/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-b2c6aa39-island-4.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Île (4/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-b2c6aa39-island-5.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Île (5/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-b2c6aa39-island-6.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Île (6/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-b2c6aa39-island-7.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Île (7/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-b2c6aa39-island-8.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Île (8/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-b2c6aa39-island-9.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Île (9/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-b2c6aa39-island-10.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Île (10/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-b2c6aa39-island-1.webp?v=1", imgBack: "", set: "Wow Humain — Île (1/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-b2c6aa39-island-2.webp?v=1", imgBack: "", set: "Wow Humain — Île (2/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-naga-b2c6aa39-island-1.webp?v=1", imgBack: "", set: "Wow Naga — Île (1/9)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-naga-b2c6aa39-island-2.webp?v=1", imgBack: "", set: "Wow Naga — Île (2/9)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-naga-b2c6aa39-island-3.webp?v=1", imgBack: "", set: "Wow Naga — Île (3/9)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-naga-b2c6aa39-island-4.webp?v=1", imgBack: "", set: "Wow Naga — Île (4/9)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-naga-b2c6aa39-island-5.webp?v=1", imgBack: "", set: "Wow Naga — Île (5/9)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-naga-b2c6aa39-island-6.webp?v=1", imgBack: "", set: "Wow Naga — Île (6/9)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-naga-b2c6aa39-island-7.webp?v=1", imgBack: "", set: "Wow Naga — Île (7/9)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-naga-b2c6aa39-island-8.webp?v=1", imgBack: "", set: "Wow Naga — Île (8/9)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-naga-b2c6aa39-island-9.webp?v=1", imgBack: "", set: "Wow Naga — Île (9/9)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-roi-lich-b2c6aa39-island-1.webp?v=1", imgBack: "", set: "Wow Roi Lich — Île (1/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-roi-lich-b2c6aa39-island-2.webp?v=1", imgBack: "", set: "Wow Roi Lich — Île (2/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-shaman-b2c6aa39-island-1.webp?v=1", imgBack: "", set: "Wow Shaman — Île (1/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-shaman-b2c6aa39-island-2.webp?v=1", imgBack: "", set: "Wow Shaman — Île (2/2)", lang: 'fr', artist: '', year: '' },
    ],
    "a3fb7228-e76b-4e96-a40e-20b5fed75685": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-heros-a3fb7228-mountain-1.webp?v=1", imgBack: "", set: "Disney Héros — Montagne (1/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-heros-a3fb7228-mountain-2.webp?v=1", imgBack: "", set: "Disney Héros — Montagne (2/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-villains-a3fb7228-mountain-1.webp?v=1", imgBack: "", set: "Disney Villains — Montagne (1/3)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-villains-a3fb7228-mountain-2.webp?v=1", imgBack: "", set: "Disney Villains — Montagne (2/3)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-villains-a3fb7228-mountain-3.webp?v=1", imgBack: "", set: "Disney Villains — Montagne (3/3)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/lol-gangplank-a3fb7228-mountain-1.webp?v=1", imgBack: "", set: "Lol Gangplank — Noxus (1/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/lol-gangplank-a3fb7228-mountain-2.webp?v=1", imgBack: "", set: "Lol Gangplank — Noxus (2/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-a3fb7228-mountain-1.webp?v=1", imgBack: "", set: "Wow Humain — Montagne (1/3)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-a3fb7228-mountain-2.webp?v=1", imgBack: "", set: "Wow Humain — Montagne (2/3)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-a3fb7228-mountain-3.webp?v=1", imgBack: "", set: "Wow Humain — Montagne (3/3)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-legion-a3fb7228-mountain-1.webp?v=1", imgBack: "", set: "Wow Légion — Montagne (1/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-legion-a3fb7228-mountain-2.webp?v=1", imgBack: "", set: "Wow Légion — Montagne (2/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-legion-a3fb7228-mountain-3.webp?v=1", imgBack: "", set: "Wow Légion — Montagne (3/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-legion-a3fb7228-mountain-4.webp?v=1", imgBack: "", set: "Wow Légion — Montagne (4/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-legion-a3fb7228-mountain-5.webp?v=1", imgBack: "", set: "Wow Légion — Montagne (5/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-legion-a3fb7228-mountain-6.webp?v=1", imgBack: "", set: "Wow Légion — Montagne (6/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-legion-a3fb7228-mountain-7.webp?v=1", imgBack: "", set: "Wow Légion — Montagne (7/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-legion-a3fb7228-mountain-8.webp?v=1", imgBack: "", set: "Wow Légion — Montagne (8/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-legion-a3fb7228-mountain-9.webp?v=1", imgBack: "", set: "Wow Légion — Montagne (9/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-legion-a3fb7228-mountain-10.webp?v=1", imgBack: "", set: "Wow Légion — Montagne (10/10)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-a3fb7228-mountain-1.webp?v=1", imgBack: "", set: "Wow Orcs — Montagne (1/5)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-a3fb7228-mountain-2.webp?v=1", imgBack: "", set: "Wow Orcs — Montagne (2/5)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-a3fb7228-mountain-3.webp?v=1", imgBack: "", set: "Wow Orcs — Montagne (3/5)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-a3fb7228-mountain-4.webp?v=1", imgBack: "", set: "Wow Orcs — Montagne (4/5)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-a3fb7228-mountain-5.webp?v=1", imgBack: "", set: "Wow Orcs — Montagne (5/5)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-roi-lich-a3fb7228-mountain-1.webp?v=1", imgBack: "", set: "Wow Roi Lich — Montagne (1/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-roi-lich-a3fb7228-mountain-2.webp?v=1", imgBack: "", set: "Wow Roi Lich — Montagne (2/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-shaman-a3fb7228-mountain-1.webp?v=1", imgBack: "", set: "Wow Shaman — Montagne (1/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-shaman-a3fb7228-mountain-2.webp?v=1", imgBack: "", set: "Wow Shaman — Montagne (2/2)", lang: 'fr', artist: '', year: '' },
    ],
    "bc71ebf6-2056-41f7-be35-b2e5c34afa99": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-heros-bc71ebf6-plains-1.webp?v=1", imgBack: "", set: "Disney Héros — Plaine (1/4)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-heros-bc71ebf6-plains-2.webp?v=1", imgBack: "", set: "Disney Héros — Plaine (2/4)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-heros-bc71ebf6-plains-3.webp?v=1", imgBack: "", set: "Disney Héros — Plaine (3/4)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-heros-bc71ebf6-plains-4.webp?v=1", imgBack: "", set: "Disney Héros — Plaine (4/4)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/lol-gangplank-bc71ebf6-plains-1.webp?v=1", imgBack: "", set: "Lol Gangplank — Demacia (1/4)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/lol-gangplank-bc71ebf6-plains-2.webp?v=1", imgBack: "", set: "Lol Gangplank — Demacia (2/4)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/lol-gangplank-bc71ebf6-plains-3.webp?v=1", imgBack: "", set: "Lol Gangplank — Demacia (3/4)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/lol-gangplank-bc71ebf6-plains-4.webp?v=1", imgBack: "", set: "Lol Gangplank — Demacia (4/4)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-bc71ebf6-plains-1.webp?v=1", imgBack: "", set: "Wow Humain — Plaine (1/6)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-bc71ebf6-plains-2.webp?v=1", imgBack: "", set: "Wow Humain — Plaine (2/6)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-bc71ebf6-plains-3.webp?v=1", imgBack: "", set: "Wow Humain — Plaine (3/6)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-bc71ebf6-plains-4.webp?v=1", imgBack: "", set: "Wow Humain — Plaine (4/6)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-bc71ebf6-plains-5.webp?v=1", imgBack: "", set: "Wow Humain — Plaine (5/6)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-bc71ebf6-plains-6.webp?v=1", imgBack: "", set: "Wow Humain — Plaine (6/6)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-bc71ebf6-plains-1.webp?v=1", imgBack: "", set: "Wow Orcs — Plaine (1/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-bc71ebf6-plains-2.webp?v=1", imgBack: "", set: "Wow Orcs — Plaine (2/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-shaman-bc71ebf6-plains-1.webp?v=1", imgBack: "", set: "Wow Shaman — Plaine (1/4)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-shaman-bc71ebf6-plains-2.webp?v=1", imgBack: "", set: "Wow Shaman — Plaine (2/4)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-shaman-bc71ebf6-plains-3.webp?v=1", imgBack: "", set: "Wow Shaman — Plaine (3/4)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-shaman-bc71ebf6-plains-4.webp?v=1", imgBack: "", set: "Wow Shaman — Plaine (4/4)", lang: 'fr', artist: '', year: '' },
    ],
    "9c9cd0fd-bfe9-409c-a9a9-146f5f4a2ef4": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-villains-9c9cd0fd-doctor-doom-king-of-latveria-1.webp?v=1", imgBack: "", set: "Disney Villains — Hadès seigneur des Enfers v1", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-villains-9c9cd0fd-doctor-doom-king-of-latveria-2.webp?v=1", imgBack: "", set: "Disney Villains — Hadès seigneur des Enfers v2", lang: 'fr', artist: '', year: '' },
    ],
    "1ce239f2-79ad-4a30-8e8f-f985045f78dc": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-villains-1ce239f2-chameleon-master-of-disguise-1.webp?v=1", imgBack: "", set: "Disney Villains — Peine et Panique diablotins changeformes v1", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-villains-1ce239f2-chameleon-master-of-disguise-2.webp?v=1", imgBack: "", set: "Disney Villains — Peine et Panique diablotins changeformes v2", lang: 'fr', artist: '', year: '' },
    ],
    "56719f6a-1a6c-4c0a-8d21-18f7d7350b68": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-villains-56719f6a-swamp-1.webp?v=1", imgBack: "", set: "Disney Villains — Marais (1/6)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-villains-56719f6a-swamp-2.webp?v=1", imgBack: "", set: "Disney Villains — Marais (2/6)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-villains-56719f6a-swamp-3.webp?v=1", imgBack: "", set: "Disney Villains — Marais (3/6)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-villains-56719f6a-swamp-4.webp?v=1", imgBack: "", set: "Disney Villains — Marais (4/6)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-villains-56719f6a-swamp-5.webp?v=1", imgBack: "", set: "Disney Villains — Marais (5/6)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/disney-villains-56719f6a-swamp-6.webp?v=1", imgBack: "", set: "Disney Villains — Marais (6/6)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-56719f6a-swamp-1.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Marais (1/7)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-56719f6a-swamp-2.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Marais (2/7)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-56719f6a-swamp-3.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Marais (3/7)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-56719f6a-swamp-4.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Marais (4/7)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-56719f6a-swamp-5.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Marais (5/7)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-56719f6a-swamp-6.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Marais (6/7)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-56719f6a-swamp-7.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Marais (7/7)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-legion-56719f6a-swamp-1.webp?v=1", imgBack: "", set: "Wow Légion — Marais (1/8)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-legion-56719f6a-swamp-2.webp?v=1", imgBack: "", set: "Wow Légion — Marais (2/8)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-legion-56719f6a-swamp-3.webp?v=1", imgBack: "", set: "Wow Légion — Marais (3/8)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-legion-56719f6a-swamp-4.webp?v=1", imgBack: "", set: "Wow Légion — Marais (4/8)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-legion-56719f6a-swamp-5.webp?v=1", imgBack: "", set: "Wow Légion — Marais (5/8)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-legion-56719f6a-swamp-6.webp?v=1", imgBack: "", set: "Wow Légion — Marais (6/8)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-legion-56719f6a-swamp-7.webp?v=1", imgBack: "", set: "Wow Légion — Marais (7/8)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-legion-56719f6a-swamp-8.webp?v=1", imgBack: "", set: "Wow Légion — Marais (8/8)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-56719f6a-swamp-1.webp?v=1", imgBack: "", set: "Wow Orcs — Marais (1/5)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-56719f6a-swamp-2.webp?v=1", imgBack: "", set: "Wow Orcs — Marais (2/5)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-56719f6a-swamp-3.webp?v=1", imgBack: "", set: "Wow Orcs — Marais (3/5)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-56719f6a-swamp-4.webp?v=1", imgBack: "", set: "Wow Orcs — Marais (4/5)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-56719f6a-swamp-5.webp?v=1", imgBack: "", set: "Wow Orcs — Marais (5/5)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-roi-lich-56719f6a-swamp-1.webp?v=1", imgBack: "", set: "Wow Roi Lich — Marais (1/4)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-roi-lich-56719f6a-swamp-2.webp?v=1", imgBack: "", set: "Wow Roi Lich — Marais (2/4)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-roi-lich-56719f6a-swamp-3.webp?v=1", imgBack: "", set: "Wow Roi Lich — Marais (3/4)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-roi-lich-56719f6a-swamp-4.webp?v=1", imgBack: "", set: "Wow Roi Lich — Marais (4/4)", lang: 'fr', artist: '', year: '' },
    ],
    "104f65d3-bedb-4dc5-a5dd-8ab9fe796af4": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/lol-gangplank-104f65d3-immard-the-stormcleaver-1.webp?v=1", imgBack: "", set: "Lol Gangplank — Gangplank roi des pillards version 1", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/lol-gangplank-104f65d3-immard-the-stormcleaver-2.webp?v=1", imgBack: "", set: "Lol Gangplank — Gangplank roi des pillards version 2", lang: 'fr', artist: '', year: '' },
    ],
    "23695bc2-86d3-4d78-b374-9e83c4cc9cc4": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/pokemon-23695bc2-averna-the-chaos-bloom-1.webp?v=1", imgBack: "", set: "Pokémon — Team Aqua (1/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/pokemon-23695bc2-averna-the-chaos-bloom-2.webp?v=1", imgBack: "", set: "Pokémon — Team Magma (2/2)", lang: 'fr', artist: '', year: '' },
    ],
    "b34bb2dc-c1af-4d77-b0b3-a0fb342a5fc6": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/pokemon-b34bb2dc-forest-1.webp?v=1", imgBack: "", set: "Pokémon — Forêt (1/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/pokemon-b34bb2dc-forest-2.webp?v=1", imgBack: "", set: "Pokémon — Forêt (2/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-elfes-b34bb2dc-forest-1.webp?v=1", imgBack: "", set: "Wow Elfes — Forêt (1/6)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-elfes-b34bb2dc-forest-2.webp?v=1", imgBack: "", set: "Wow Elfes — Forêt (2/6)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-elfes-b34bb2dc-forest-3.webp?v=1", imgBack: "", set: "Wow Elfes — Forêt (3/6)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-elfes-b34bb2dc-forest-4.webp?v=1", imgBack: "", set: "Wow Elfes — Forêt (4/6)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-elfes-b34bb2dc-forest-5.webp?v=1", imgBack: "", set: "Wow Elfes — Forêt (5/6)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-elfes-b34bb2dc-forest-6.webp?v=1", imgBack: "", set: "Wow Elfes — Forêt (6/6)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-naga-b34bb2dc-forest-1.webp?v=1", imgBack: "", set: "Wow Naga — Forêt (1/7)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-naga-b34bb2dc-forest-2.webp?v=1", imgBack: "", set: "Wow Naga — Forêt (2/7)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-naga-b34bb2dc-forest-3.webp?v=1", imgBack: "", set: "Wow Naga — Forêt (3/7)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-naga-b34bb2dc-forest-4.webp?v=1", imgBack: "", set: "Wow Naga — Forêt (4/7)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-naga-b34bb2dc-forest-5.webp?v=1", imgBack: "", set: "Wow Naga — Forêt (5/7)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-naga-b34bb2dc-forest-6.webp?v=1", imgBack: "", set: "Wow Naga — Forêt (6/7)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-naga-b34bb2dc-forest-7.webp?v=1", imgBack: "", set: "Wow Naga — Forêt (7/7)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-shaman-b34bb2dc-forest-1.webp?v=1", imgBack: "", set: "Wow Shaman — Forêt (1/3)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-shaman-b34bb2dc-forest-2.webp?v=1", imgBack: "", set: "Wow Shaman — Forêt (2/3)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-shaman-b34bb2dc-forest-3.webp?v=1", imgBack: "", set: "Wow Shaman — Forêt (3/3)", lang: 'fr', artist: '', year: '' },
    ],
    "af31febb-af53-4b48-b930-9e1f9e5d8f26": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-af31febb-umbris-fear-manifest-1.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Yogg-Saron, le rêve lucide (1/4)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-af31febb-umbris-fear-manifest-2.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — C Thun, dieu de la folie et du chaos (2/4)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-af31febb-umbris-fear-manifest-3.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — N Zoth, le Profond (3/4)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-af31febb-umbris-fear-manifest-4.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Y Shaarj, dieu aux sept têtes (4/4)", lang: 'fr', artist: '', year: '' },
    ],
    "cfb23c6b-6e4a-4fc9-b3bb-a3ddc2ba06b8": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-cfb23c6b-captain-n-ghathrod-1.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Cho gall, chef du Crépuscule (1/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-cfb23c6b-captain-n-ghathrod-2.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Cho gall, chef du Crépuscule (2/2)", lang: 'fr', artist: '', year: '' },
    ],
    "689cd6a8-8be0-49a6-9758-a81cc9f55cc8": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-689cd6a8-haunted-one-1.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Le Pacte du corrupteur (1/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-689cd6a8-haunted-one-2.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Le Pacte du corrupteur (2/2)", lang: 'fr', artist: '', year: '' },
    ],
    "f4e32fc1-1b8d-441e-8e76-71f19f98e925": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-f4e32fc1-leyline-of-the-void-1.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — L Heure du Crépuscule (1/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-f4e32fc1-leyline-of-the-void-2.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — L Heure du Crépuscule (2/2)", lang: 'fr', artist: '', year: '' },
    ],
    "4869a530-757f-4364-8d8e-4dc8001f433c": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-4869a530-darkwater-catacombs-1.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Ulduar, prison de Yogg-Saron (1/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-4869a530-darkwater-catacombs-2.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Ulduar, prison de Yogg-Saron (2/2)", lang: 'fr', artist: '', year: '' },
    ],
    "bff416bb-d193-4c45-b2c1-7c297dbfad08": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-bff416bb-thriving-moor-1.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Orgrimmar assiégée (1/2)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-anciens-dieux-bff416bb-thriving-moor-2.webp?v=1", imgBack: "", set: "Wow Anciens Dieux — Orgrimmar assiégée (2/2)", lang: 'fr', artist: '', year: '' },
    ],
    "9b568c34-ba0a-44a7-a0ee-bee3a37b3396": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-elfes-9b568c34-lathril-blade-of-the-elves-1.webp?v=1", imgBack: "", set: "Wow Elfes — Tyrande Murmevent v1", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-elfes-9b568c34-lathril-blade-of-the-elves-2.webp?v=1", imgBack: "", set: "Wow Elfes — Tyrande Murmevent v2", lang: 'fr', artist: '', year: '' },
    ],
    "8ea50101-8392-471e-8523-b12045a7b95b": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-8ea50101-beregond-of-the-guard-1.webp?v=1", imgBack: "", set: "Wow Humain — Genn Grisetête roi de Gilnéas v1", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-8ea50101-beregond-of-the-guard-2.webp?v=1", imgBack: "", set: "Wow Humain — Genn Grisetête roi de Gilnéas v2", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-8ea50101-beregond-of-the-guard-3.webp?v=1", imgBack: "", set: "Wow Humain — Genn Grisetête roi de Gilnéas v3", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-8ea50101-beregond-of-the-guard-4.webp?v=1", imgBack: "", set: "Wow Humain — Genn Grisetête roi de Gilnéas v4", lang: 'fr', artist: '', year: '' },
    ],
    "5bb5e4e5-c3b4-4f67-83e1-bde9ce9f18c4": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-5bb5e4e5-boromir-gondor-s-hope-1.webp?v=1", imgBack: "", set: "Wow Humain — Mathias Shaw maître-espion du SI 7 v1", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-5bb5e4e5-boromir-gondor-s-hope-2.webp?v=1", imgBack: "", set: "Wow Humain — Mathias Shaw maître-espion du SI 7 v2", lang: 'fr', artist: '', year: '' },
    ],
    "faeaa3eb-6eb8-4621-98c7-0c6f58bbff85": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-faeaa3eb-champion-of-the-parish-1.webp?v=1", imgBack: "", set: "Wow Humain — Cariel Roame initiée de la Main d argent v1", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-faeaa3eb-champion-of-the-parish-2.webp?v=1", imgBack: "", set: "Wow Humain — Cariel Roame initiée de la Main d argent v2", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-faeaa3eb-champion-of-the-parish-3.webp?v=1", imgBack: "", set: "Wow Humain — Cariel Roame initiée de la Main d argent v3", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-humain-faeaa3eb-champion-of-the-parish-4.webp?v=1", imgBack: "", set: "Wow Humain — Cariel Roame initiée de la Main d argent v4", lang: 'fr', artist: '', year: '' },
    ],
    "06692cd9-ac2f-4a32-8fd1-043ba3c0fe71": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-naga-06692cd9-rapid-hybridization-1.webp?v=1", imgBack: "", set: "Wow Naga — Métamorphose méduse v1", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-naga-06692cd9-rapid-hybridization-2.webp?v=1", imgBack: "", set: "Wow Naga — Métamorphose méduse v2", lang: 'fr', artist: '', year: '' },
    ],
    "e70cac5e-674e-4df7-94c7-77f8801e3941": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-e70cac5e-brutal-hordechief-1.webp?v=1", imgBack: "", set: "Wow Orcs — Main-Noire, chef rochenoire v1", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-e70cac5e-brutal-hordechief-2.webp?v=1", imgBack: "", set: "Wow Orcs — Main-Noire, chef rochenoire v2", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-e70cac5e-brutal-hordechief-3.webp?v=1", imgBack: "", set: "Wow Orcs — Main-Noire, chef rochenoire v3", lang: 'fr', artist: '', year: '' },
    ],
    "f3817f63-7bde-46c5-93cb-b4756f5f821e": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-f3817f63-gothmog-morgul-lieutenant-1.webp?v=1", imgBack: "", set: "Wow Orcs — Lo Gosh, combattant du sang v1", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-f3817f63-gothmog-morgul-lieutenant-2.webp?v=1", imgBack: "", set: "Wow Orcs — Lo Gosh, combattant du sang v2", lang: 'fr', artist: '', year: '' },
    ],
    "36041cf2-159f-4809-9377-930ac4db545f": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-36041cf2-iroas-god-of-victory-1.webp?v=1", imgBack: "", set: "Wow Orcs — Goldrinn, le grand loup v1", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-36041cf2-iroas-god-of-victory-2.webp?v=1", imgBack: "", set: "Wow Orcs — Goldrinn, le grand loup v2", lang: 'fr', artist: '', year: '' },
    ],
    "6c48d888-9f5d-43f4-adbd-61dbdba09260": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-6c48d888-zurgo-helmsmasher-1.webp?v=1", imgBack: "", set: "Wow Orcs — Seigneur Varok Saurcroc v1", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-orcs-6c48d888-zurgo-helmsmasher-2.webp?v=1", imgBack: "", set: "Wow Orcs — Seigneur Varok Saurcroc v2", lang: 'fr', artist: '', year: '' },
    ],
    "48a62778-7c11-486f-a0e1-020c283a7ef9": [
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-roi-lich-48a62778-nazgul-1.webp?v=1", imgBack: "", set: "Wow Roi Lich — Chevalier de la mort (1/9)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-roi-lich-48a62778-nazgul-2.webp?v=1", imgBack: "", set: "Wow Roi Lich — Chevalier de la mort (2/9)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-roi-lich-48a62778-nazgul-3.webp?v=1", imgBack: "", set: "Wow Roi Lich — Chevalier de la mort (3/9)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-roi-lich-48a62778-nazgul-4.webp?v=1", imgBack: "", set: "Wow Roi Lich — Chevalier de la mort (4/9)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-roi-lich-48a62778-nazgul-5.webp?v=1", imgBack: "", set: "Wow Roi Lich — Chevalier de la mort (5/9)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-roi-lich-48a62778-nazgul-6.webp?v=1", imgBack: "", set: "Wow Roi Lich — Chevalier de la mort (6/9)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-roi-lich-48a62778-nazgul-7.webp?v=1", imgBack: "", set: "Wow Roi Lich — Chevalier de la mort (7/9)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-roi-lich-48a62778-nazgul-8.webp?v=1", imgBack: "", set: "Wow Roi Lich — Chevalier de la mort (8/9)", lang: 'fr', artist: '', year: '' },
      { img: "https://magicentreamis.serveurs.xyz/img/arts/wow-roi-lich-48a62778-nazgul-9.webp?v=1", imgBack: "", set: "Wow Roi Lich — Chevalier de la mort (9/9)", lang: 'fr', artist: '', year: '' },
    ],
  };

  // Autres impressions (illustrations) d'une carte, en français en priorité.
  async function prints(key) {
    const j = await sf(`${API}/cards/search?q=${encodeURIComponent(`oracleid:${key} (lang:fr or lang:en)`)}&unique=prints&include_multilingual=true&include_extras=true&order=released`);
    const list = ((j && j.data) || []).filter(goodImage);
    const byArt = new Map();
    for (const c of list) {
      const art = c.illustration_id || (c.card_faces && c.card_faces[0].illustration_id) || c.id;
      const prev = byArt.get(art);
      if (!prev || (prev.lang !== 'fr' && c.lang === 'fr')) byArt.set(art, c);
    }
    // Les illustrations françaises d'abord (l'utilisateur tourne avec ← → : la 1re doit être la version FR)
    return [...byArt.values()]
      .sort((a, b) => (b.lang === 'fr') - (a.lang === 'fr') || String(b.released_at || '').localeCompare(String(a.released_at || '')))
      .map((c) => { const [img, imgBack] = faceImgs(c); return { img, imgBack, set: c.set_name, lang: c.lang, artist: c.artist, year: (c.released_at || '').slice(0, 4) }; })
      .concat(PRINTS_PERSO[key] || [], PRINTS_PERSO_DECKS[key] || []);
  }

  // Noms français des jetons courants (Scryfall n'a presque pas de jetons en français)
  const TOKEN_FR = {
    'tresor': 'Treasure', 'nourriture': 'Food', 'indice': 'Clue', 'sang': 'Blood', 'carte': 'Map', 'carte au tresor': 'Map', 'pouvoir': 'Powerstone', 'pierre de pouvoir': 'Powerstone',
    'zombie': 'Zombie', 'soldat': 'Soldier', 'esprit': 'Spirit', 'gobelin': 'Goblin', 'elfe': 'Elf Warrior', 'elfe guerrier': 'Elf Warrior', 'saprobionte': 'Saproling', 'saproling': 'Saproling',
    'bete': 'Beast', 'ange': 'Angel', 'dragon': 'Dragon', 'chat': 'Cat', 'chien': 'Dog', 'loup': 'Wolf', 'oiseau': 'Bird', 'vampire': 'Vampire', 'humain': 'Human', 'insecte': 'Insect',
    'serpent': 'Snake', 'golem': 'Golem', 'thopter': 'Thopter', 'thoptere': 'Thopter', 'servo': 'Servo', 'chevalier': 'Knight', 'guerrier': 'Warrior', 'clerc': 'Cleric', 'pirate': 'Pirate',
    'dinosaure': 'Dinosaur', 'demon': 'Demon', 'elementaire': 'Elemental', 'hydre': 'Hydra', 'kraken': 'Kraken', 'ours': 'Bear', 'rat': 'Rat', 'squelette': 'Skeleton', 'chauve-souris': 'Bat',
    'ecureuil': 'Squirrel', 'lapin': 'Rabbit', 'faerie': 'Faerie', 'fee': 'Faerie', 'construction': 'Construct', 'germe': 'Germ', 'plante': 'Plant', 'spectre': 'Spirit', 'ogre': 'Ogre', 'gremlin': 'Gremlin',
    'homoncule': 'Homunculus', 'myr': 'Myr', 'citoyen': 'Citizen', 'drake': 'Drake', 'wurm': 'Wurm', 'guivre': 'Wurm', 'eldrazi': 'Eldrazi Spawn', 'rejeton': 'Eldrazi Spawn', 'scion': 'Eldrazi Scion',
    'copie': 'Copy', 'monarque': 'The Monarch', 'initiative': 'The Initiative', 'energie': 'Energy Reserve', 'emblème': 'Emblem', 'embleme': 'Emblem', 'role': 'Role', 'incubateur': 'Incubator',
  };
  const TOKEN_EN_FR = {}; for (const k in TOKEN_FR) if (!TOKEN_EN_FR[TOKEN_FR[k]]) TOKEN_EN_FR[TOKEN_FR[k]] = k.charAt(0).toUpperCase() + k.slice(1);
  Object.assign(TOKEN_EN_FR, { Treasure: 'Trésor', Clue: 'Indice', Beast: 'Bête', Angel: 'Ange', Demon: 'Démon', Elemental: 'Élémentaire', Squirrel: 'Écureuil', Faerie: 'Faerie', Construct: 'Construction', Dinosaur: 'Dinosaure', 'Elf Warrior': 'Elfe guerrier', Saproling: 'Saprobionte', Thopter: 'Thoptère', Skeleton: 'Squelette', 'Eldrazi Spawn': 'Rejeton eldrazi', Map: 'Carte', Powerstone: 'Pierre de pouvoir', Copy: 'Copie' });
  // Recherche de jetons pour la fenêtre « Créer un jeton » (en français ou en anglais)
  async function searchTokens(text) {
    const k0 = norm(text);
    const en = TOKEN_FR[k0] || TOKEN_FR[k0.replace(/s$/, '')] || TOKEN_FR[k0.replace(/x$/, '')];
    if (en) text = en;
    const q = `t:token ${/^[\w\s'-]+$/.test(text) ? `name:"${text}"` : `"${text}"`}`;
    const j = await sf(`${API}/cards/search?q=${encodeURIComponent(q)}&include_extras=true&unique=cards`);
    let list = (j && j.data) || [];
    if (!list.length) {
      const j2 = await sf(`${API}/cards/search?q=${encodeURIComponent(`t:token lang:fr "${text}"`)}&include_extras=true&unique=cards`);
      list = (j2 && j2.data) || [];
    }
    const k = norm(text);
    list.sort((a, b) => (norm(a.name) === k || norm(a.printed_name) === k ? 0 : a.card_faces ? 2 : 1) - (norm(b.name) === k || norm(b.printed_name) === k ? 0 : b.card_faces ? 2 : 1));
    return list.slice(0, 30).map((c) => {
      const d = toData(c, null); d.key = 'tok:' + c.id;
      const fr = TOKEN_EN_FR[c.name] || (c.card_faces ? null : null);
      if (fr) { d.nameFr = fr; d.typeFr = String(d.type || '').replace(/^Token\b/, 'Jeton').replace(/\bCreature\b/, 'créature').replace(/\bArtifact\b/, 'artefact').replace(/\bEnchantment\b/, 'enchantement').replace(new RegExp('\\b' + c.name + '\\b'), fr); }
      return d;
    });
  }

  // Illustration d'un jeton créé par le moteur (nom anglais, force / endurance, couleurs)
  const tokArtCache = {};
  // Illustrations disponibles pour un jeton (plusieurs impressions du même jeton) : sert aux flèches ← →
  const tokPrintsCache = {};
  // Deux jetons peuvent porter le même nom avec des capacités différentes (« Wizard » 0/1 qui blesse,
  // « Wizard » 1/1 qui produit du mana) : le choix d'illustration compare donc le TEXTE et la force/endurance.
  const tokSig = (t, pt) => (String(t || '').toLowerCase()
    .replace(/\bthis (?:token|creature|permanent)\b/g, '~')
    .replace(/[\u2019']/g, "'").replace(/[^a-z0-9{}:+/~ ]/g, ' ').replace(/\s+/g, ' ').trim())
    + '|' + String(pt || '').trim();
  async function tokenPrints(d) {
    const name = String((d && d.name) || '').trim(); if (!name || name === 'Jeton') return [];
    const sig = tokSig(d.text, d.power != null && d.power !== '' ? d.power + '/' + d.toughness : '');
    const ck = name + '#' + sig;
    if (tokPrintsCache[ck]) return tokPrintsCache[ck];
    let out = [], all = [];
    try {
      const j = await sf(`${API}/cards/search?q=${encodeURIComponent(`t:token !"${name}"`)}&unique=prints&include_extras=true&order=released&dir=desc`);
      all = ((j && j.data) || []).map((x) => ({ img: faceImgs(x)[0], imgBack: faceImgs(x)[1] || null, name: x.name,
        sig: tokSig(x.oracle_text, x.power != null ? x.power + '/' + x.toughness : '') })).filter((p) => p.img && p.name === name);
      // 1) mêmes capacités, 2) à défaut même force/endurance (le texte du jeton peut venir d'une autre
      // impression), 3) en dernier recours la liste entière — jamais tous les homonymes d'emblée.
      out = d.text ? all.filter((p) => p.sig === sig) : [];
      if (!out.length && d.power != null && d.power !== '') { const pt = d.power + '/' + d.toughness; out = all.filter((p) => p.sig.slice(-pt.length - 1) === '|' + pt); }
      if (!out.length) out = all;
    } catch (e) { out = []; }
    tokPrintsCache[ck] = out; return out;
  }
  async function findTokenArt(d) {
    const name = String(d.name || '').trim(); if (!name || name === 'Jeton') return null;
    const ck = d.key; if (ck in tokArtCache) return tokArtCache[ck];
    const pt = d.power != null && d.power !== '' ? ` pow=${d.power} tou=${d.toughness}` : '';
    const col = d.colors ? ` c=${d.colors || 'c'}` : '';
    const kw = /flying/i.test(d.text || '') ? ' o:flying' : '';
    const tries = [`t:token !"${name}"${pt}${col}${kw}`, `t:token !"${name}"${pt}${col}`, `t:token !"${name}"${pt}`, `t:token !"${name}"`, `t:token t:"${name}"${pt}${col}`];
    let img = null;
    for (const q of tries) {
      const j = await sf(`${API}/cards/search?q=${encodeURIComponent(q)}&include_extras=true&unique=cards&order=released&dir=desc`);
      const c = j && j.data && j.data.find((x) => faceImgs(x)[0]);
      if (c) { img = faceImgs(c)[0]; break; }
    }
    tokArtCache[ck] = img;
    return img;
  }

  // ---------- Analyse d'un deck : courbe de mana, coût et bracket ----------
  // Face avant d'une carte (les cartes modales sont comptées par leur recto, comme sur Moxfield).
  function frontType(d) {
    const f = d.faces && d.faces[0] && d.faces[0].type;
    return f || String(d.type || '').split(' // ')[0];
  }
  const estTerrain = (d) => /\bLand\b/.test(frontType(d));
  const mvCarte = (d) => { const x = Number(d.cmc); return Number.isFinite(x) && x > 0 ? x : 0; };
  const mediane = (arr) => {
    if (!arr.length) return 0;
    const s = arr.slice().sort((a, b) => a - b), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };

  // stats : cartes du deck principal SANS le compagnon (le commandant compte dans les 100).
  // Les terrains sont exclus de la courbe des sorts mais comptent (0) dans les moyennes « avec terrains ».
  function deckStats(cards, db) {
    const main = (cards || []).filter((c) => c && !c.comp && (Number(c.n) || 0) > 0);
    const modes = { spells: new Array(8).fill(0), creatures: new Array(8).fill(0), permanents: new Array(8).fill(0) };
    const byMv = {
      spells: Array.from({ length: 8 }, () => []),
      creatures: Array.from({ length: 8 }, () => []),
      permanents: Array.from({ length: 8 }, () => []),
    };
    const withLands = [], withoutLands = [];
    let total = 0, lands = 0, spells = 0, totalMv = 0;
    for (const e of main) {
      const d = (db || {})[e.key] || {};
      const n = Number(e.n) || 0;
      total += n;
      const terrain = estTerrain(d);
      if (terrain) {
        lands += n;
        for (let k = 0; k < n; k++) withLands.push(0);
        continue;
      }
      spells += n;
      const mv = mvCarte(d);
      totalMv += mv * n;
      const idx = Math.min(7, Math.max(0, Math.floor(mv)));
      const nom = d.nameFr || d.name || '?';
      const item = { key: e.key, name: nom, n, mv };
      for (let k = 0; k < n; k++) { withLands.push(mv); withoutLands.push(mv); }
      modes.spells[idx] += n; byMv.spells[idx].push(item);
      const ft = frontType(d);
      if (/\bCreature\b/.test(ft)) { modes.creatures[idx] += n; byMv.creatures[idx].push(item); }
      if (/\b(?:Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(ft)) {
        modes.permanents[idx] += n; byMv.permanents[idx].push(item);
      }
    }
    return {
      totalCards: total, landCount: lands, spellCount: spells, totalMv,
      avgWithLands: total ? totalMv / total : 0,
      avgWithoutLands: spells ? totalMv / spells : 0,
      medianWithLands: mediane(withLands),
      medianWithoutLands: mediane(withoutLands),
      modes, byMv,
    };
  }

  // Mana d'un deck : (1) production par couleur (sources : terrains de base, terrains doubles,
  // artefacts/créatures à capacité de mana, d'après le script Forge ou à défaut le texte) et
  // (2) symboles de mana colorés dans les coûts des cartes. Le compagnon est exclu, le commandant compte.
  const MANA_COLORS = ['W', 'U', 'B', 'R', 'G', 'C'];
  const BASIC_LAND_COLOR = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' };

  function manaStats(cards, db) {
    const main = (cards || []).filter((c) => c && !c.comp && (Number(c.n) || 0) > 0);
    const base = () => ({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 });
    const production = base(), pips = base();
    // Identité couleur du commandant (symboles colorés de son coût et de son texte + types de terrain de base)
    const ident = new Set();
    const cmds = main.filter((e) => e.cmd);
    for (const e of (cmds.length ? cmds : main)) {
      const d = (db || {})[e.key] || {};
      for (const m of String([d.cost || '', d.text || ''].join(' ')).matchAll(/\{([^{}]+)\}/g)) {
        for (const ch of m[1].toUpperCase()) if ('WUBRG'.includes(ch)) ident.add(ch);
      }
      for (const m of String(frontType(d)).matchAll(/\b(Plains|Island|Swamp|Mountain|Forest)\b/g)) ident.add(BASIC_LAND_COLOR[m[1]]);
    }
    const identity = [...ident];
    const addAny = (out) => { for (const c of (identity.length ? identity : MANA_COLORS.slice(0, 5))) out.add(c); };

    for (const e of main) {
      const d = (db || {})[e.key] || {};
      const n = Number(e.n) || 0;

      // --- Symboles de mana dans le coût (recto pour les cartes modales) ---
      const cost = String((d.faces && d.faces[0] && d.faces[0].cost) || d.cost || '');
      for (const m of cost.matchAll(/\{([^{}]+)\}/g)) {
        const parts = m[1].toUpperCase().trim().split('/').map((p) => p.trim()).filter(Boolean);
        if (!parts.length) continue;
        const cols = parts.filter((p) => MANA_COLORS.includes(p));
        if (!cols.length) continue;
        if (parts.length === 1) { pips[cols[0]] += n; continue; }
        if (parts.includes('P')) { for (const c of cols) pips[c] += n / cols.length; continue; }
        if (cols.length > 1) { for (const c of cols) pips[c] += n / cols.length; continue; }
        // hybride avec du mana générique ({2/W}) : demi-symbole pour la couleur
        pips[cols[0]] += n * 0.5;
      }

      // --- Couleurs que la carte peut produire ---
      const out = new Set();
      for (const m of String(frontType(d)).matchAll(/\b(Plains|Island|Swamp|Mountain|Forest)\b/g)) out.add(BASIC_LAND_COLOR[m[1]]);
      const forge = String(d.forge || '');
      for (const line of forge.split(/\r?\n/)) {
        if (/^A:(?:AB|SP)\$ ManaReflected\b/.test(line)) { addAny(out); continue; }
        if (!/^A:(?:AB|SP)\$ Mana\b/.test(line)) continue;
        const m = line.match(/(?:^|\|)\s*Produced\$\s*([^|]+)/);
        if (!m) continue;
        let any = false;
        for (const tk of m[1].trim().split(/\s+/)) {
          if (MANA_COLORS.includes(tk)) out.add(tk);
          else if (/^(?:Combo|Any|Chosen|ColorIdentity)$/i.test(tk)) any = true;
        }
        if (any) addAny(out);
      }
      // Repli texte : uniquement les capacités « {T}[: coût] : Add … » (pas les déclenchements « Whenever … add »)
      if (!out.size) {
        for (const line of String(d.text || '').split(/\r?\n/)) {
          if (!/^\s*\{T\}[^:\n]*:\s*Add\b/i.test(line)) continue;
          for (const b of line.matchAll(/\{([WUBRGC])\}/gi)) out.add(b[1].toUpperCase());
          if (/\bany (?:one )?color\b/i.test(line)) addAny(out);
        }
      }
      for (const c of out) production[c] += n;
    }
    return { colors: MANA_COLORS, production, pips, identity };
  }

  // Listes officielles du 14 décembre 2026 (Wizards conserve la liste complète des Game Changers ;
  // il ne publie pas de liste exhaustive pour le terrain denial massive).
  const GAME_CHANGERS = [
    'Ad Nauseam', 'Ancient Tomb', 'Aura Shards', "Bolas's Citadel", 'Braids, Cabal Minion', 'Chrome Mox',
    'Crop Rotation', 'Cyclonic Rift', 'Demonic Consultation', 'Demonic Tutor', 'Displacer Kitten',
    'Drannith Magistrate', 'Enlightened Tutor', 'Entomb', 'Farewell', 'Field of the Dead',
    'Fierce Guardianship', 'Force of Will', "Gaea's Cradle", 'Gamble', 'Gemstone Caverns',
    'Gifts Ungiven', 'Glacial Chasm', 'Grand Arbiter Augustin IV', 'Grim Monolith', 'Griselbrand',
    'Humility', 'Imperial Seal', 'Intuition', "Jeska's Will", "Lion's Eye Diamond", 'Mana Drain',
    'Mana Vault', "Mishra's Workshop", 'Mox Amber', 'Mox Diamond', 'Mox Opal', 'Mystical Tutor',
    'Narset, Parter of Veils', 'Natural Order', 'Necropotence', 'Notion Thief', 'Opposition Agent',
    'Orcish Bowmasters', 'Rhystic Study', 'Seedborn Muse', "Serra's Sanctum", 'Smothering Tithe',
    'Survival of the Fittest', 'Sylvan Primordial', 'Tainted Pact', "Teferi's Protection",
    'Tergrid, God of Fright', "Thassa's Oracle", 'The One Ring', 'The Tabernacle at Pendrell Vale',
    'Underworld Breach', 'Vampiric Tutor', 'Worldly Tutor',
  ];
  const PERMANENT_FAST_MANA = [
    "Serra's Sanctum", "Gaea's Cradle", 'Ancient Tomb', 'Chrome Mox', 'Gemstone Caverns',
    'Grim Monolith', "Lion's Eye Diamond", 'Mana Vault', "Mishra's Workshop", 'Mox Amber',
    'Mox Diamond', 'Mox Opal',
  ];
  // Terrain denial massive : les exemples nommés par Wizards + les cartes qui correspondent à la définition officielle.
  const MASS_LAND_DENIAL = [
    'Armageddon', 'Blood Moon', 'Ruination', 'Sunder', 'Winter Orb', 'Back to Basics', 'Catastrophe',
    'Decree of Annihilation', 'Fall of the Thran', 'Hokori, Dust Drinker', 'Impending Disaster',
    'Jokulhaups', 'Magus of the Moon', 'Obliterate', 'Ravages of War', 'Rising Waters', 'Stasis',
    'Static Orb', 'Wildfire', 'Harbinger of the Seas', 'Zhao, the Moon Slayer', 'Boom', 'Burning of Xinye',
    'Destructive Force', 'Devastating Dreams', 'Epicenter', 'From the Ashes', 'Tectonic Break',
    'Thoughts of Ruin', 'Wake of Destruction', 'Wave of Vitriol', 'Desolation', 'Global Ruin', 'Bend or Break',
  ];
  const GC_SET = new Set(GAME_CHANGERS.map(norm));
  const FAST_SET = new Set(PERMANENT_FAST_MANA.map(norm));
  const MLD_SET = new Set(MASS_LAND_DENIAL.map(norm));
  const nomCourt = (d) => norm(String(d.name || '').split(' // ')[0]);
  const estTourSupp = (d) => {
    const t = d.text || '';
    return /\b(?:take|takes|taking)\s+(?:(?:an?|one|two|three|four|five|\d+)\s+)?extra turns?\b/i.test(t)
      || /\bextra turn after this one\b/i.test(t);
  };
  const estDeniTerrain = (d) => {
    if (MLD_SET.has(nomCourt(d))) return true;
    const t = d.text || '';
    return /\bdestroy all (?:nonbasic )?lands\b/i.test(t)
      || /\bnonbasic lands (?:are|become) (?:Mountains|Islands|Swamps|Plains|Forests)\b/i.test(t)
      || /\bnonbasic lands don't untap\b/i.test(t)
      || /\bcan't untap more than one land\b/i.test(t);
  };
  const BRACKET_LABELS = ['', 'Exhibition', 'Battlecruiser', 'Clash', 'High-Power', 'Unlimited'];

  // Estimation plancher selon les règles officielles du 14 décembre 2026.
  // Les combos à deux cartes ne sont pas détectés (pas de base de combos locale) : c'est signalé à l'affichage.
  function deckBracket(cards, db) {
    const main = (cards || []).filter((c) => c && !c.comp && (Number(c.n) || 0) > 0);
    const gc = [], fast = [], mld = [], extra = [];
    const add = (arr, d, n) => {
      const key = d.name || '?';
      const ex = arr.find((x) => x.key === key);
      if (ex) ex.n += n; else arr.push({ key, name: d.nameFr || d.name || '?', n });
    };
    let gcCount = 0, fastCount = 0, extraCount = 0;
    for (const e of main) {
      const d = (db || {})[e.key] || {};
      const n = Number(e.n) || 0;
      const court = nomCourt(d);
      if (GC_SET.has(court)) {
        gcCount += n; add(gc, d, n);
        if (FAST_SET.has(court)) { fastCount += n; add(fast, d, n); }
      }
      if (estTourSupp(d)) { extraCount += n; add(extra, d, n); }
      if (estDeniTerrain(d)) { add(mld, d, n); }
    }
    let bracket = 1;
    const raisons = [];
    if (gc.length) { bracket = Math.max(bracket, 3); raisons.push(`${gcCount} Game Changer(s)`); }
    if (fastCount > 0) { bracket = Math.max(bracket, 4); raisons.push(`${fastCount} Permanent Fast Mana`); }
    if (gcCount > 3) { bracket = Math.max(bracket, 4); raisons.push('plus de 3 Game Changers'); }
    if (extraCount > 1) { bracket = Math.max(bracket, 4); raisons.push(`${extraCount} tours supplémentaires`); }
    if (gcCount > 6 || fastCount > 3) { bracket = 5; raisons.push('plafond de Game Changers / fast mana dépassé'); }
    if (mld.length) { bracket = 5; raisons.push('terrain denial massive (interdite en brackets 1–4)'); }
    return {
      bracket, label: BRACKET_LABELS[bracket], raisons,
      gcCount, fastCount, extraTurnCount: extraCount, massLandCount: mld.reduce((t, x) => t + x.n, 0),
      gameChangers: gc, fastMana: fast, extraTurns: extra, massLandDenial: mld,
    };
  }

  // ---------- Mécaniques clés du deck (attribution automatique) ----------
  // Les quantités restent réelles. Seul le classement pondère les commandants et les synergies.
  const MECH_SUBFR = {
    rat: 'rats', dragon: 'dragons', elf: 'elfes', bear: 'ours', angel: 'anges', zombie: 'zombies',
    wall: 'murs', ninja: 'ninjas', wizard: 'sorciers', human: 'humains', warrior: 'guerriers',
    rogue: 'gredins', pirate: 'pirates', cleric: 'clercs', ally: 'alliés', dwarf: 'nains', turtle: 'tortues',
    spider: 'araignées', dinosaur: 'dinosaures', god: 'dieux', mutant: 'mutants', halfling: 'halfelins',
    vampire: 'vampires', goblin: 'gobelins', merfolk: 'ondins', knight: 'chevaliers', beast: 'bêtes',
    cat: 'chats', wolf: 'loups', snake: 'serpents', horror: 'horreurs', giant: 'géants', soldier: 'soldats',
    elephant: 'éléphants', construct: 'constructions', spirit: 'esprits', djinn: 'djinns', elemental: 'élémentals',
  };
  function deckMechanics(cards, db) {
    const signals = new Map(), subs = new Map(), spells = [], names = new Set(), commanders = new Set();
    let creatures = 0;
    for (const e of cards || []) {
      const d = e && db && db[e.key];
      if (!d || !(e.n > 0) || /\bToken\b/.test(d.type || '')) continue;
      const n = Number(e.n), ty = d.type || '', t = (d.text || '').replace(/’/g, "'");
      const isCreature = /\bCreature\b/.test(ty);
      const name = (d.name || '').split(' // ')[0];
      names.add(name);
      if (e.cmd) commanders.add(name);
      const mark = (id, match) => {
        if (!match) return;
        if (!signals.has(id)) signals.set(id, new Map());
        signals.get(id).set(e.key, e);
      };
      mark('landSac', /\bsacrifice (?:a|another|two|three|any number of|one or more|x|\d+) lands?\b|whenever you sacrifice (?:a|one or more) lands?\b/i.test(t));
      if (/\bLand\b/.test(ty) && !isCreature) continue;
      spells.push({ t: t.replace(/create [^.\n]*?tokens?\b/gi, ''), cmd: e.cmd });
      if (isCreature) {
        creatures += n;
        for (const sub of (ty.split('—')[1] || '').toLowerCase().split(/\s+/)) {
          if (/^[a-z][a-z'-]*$/.test(sub)) subs.set(sub, (subs.get(sub) || 0) + n);
        }
      }
      mark('artifact', /\bArtifact\b/.test(ty));
      mark('enchantment', /\bEnchantment\b/.test(ty));
      mark('tutor', /search your library for (?:a card|an? (?:artifact|creature|enchantment|instant|sorcery))/i.test(t));
      mark('creatureToken', /create [^.\n]{0,100}creature tokens?/i.test(t));
      mark('cast', /\b(?:Instant|Sorcery)\b/.test(ty));
      mark('outlet', /\bsacrifice (?:an?|another|two|three|one or more|any number of|x|\d+) (?:other |nontoken )?(?:creature|permanent|artifact|enchantment|token)s?\b/i.test(t));
      mark('death', /whenever [^.\n]{0,65}\b(?:dies|die|sacrifices?)\b|when you sacrifice|whenever [^.\n]{0,30}lands? [^.\n]{0,35}put into [^.\n]{0,25}graveyard from the battlefield/i.test(t) && !/dealt damage[^.\n]{0,40}dies/i.test(t));
      mark('steal', /(?:^|[.:•\n,]\s*|\byou (?:may )?)(?:gain|take) control of (?:[^.\n]{0,60}\b(?:creatures?|permanents?)\b(?! you (?:own|control))|them|it|that card)/i.test(t));
      mark('poison', /\bpoison counters?\b|\btoxic \d+\b|\binfect\b|\bcorrupted\b/i.test(t));
      mark('prolif', /\bproliferate\b/i.test(t));
      // Distinguer les moteurs de ressources usuels des cartes qui en font un plan de jeu.
      mark('clue', /\binvestigate\b|\bclues?\b/i.test(t));
      mark('ramp', /search your library for [^.\n]{0,80}land[^.\n]{0,90}(?:onto|on) the battlefield|play [^.\n]{0,20}additional lands?|\{T\}[^.\n]{0,20}: add |add (?:\{[WUBRGC]\}){2,}/i.test(t));
      mark('manaPay', /whenever you tap [^.\n]{0,40}for mana|if you tap [^.\n]{0,40}for mana|mana of any type that [^.\n]{0,30}produced|mana value (?:[5-9]|10) or greater|unspent mana|for each land you control/i.test(t));
      mark('draw', /\bdraw (?:an?|one|two|three|four|five|six|seven|x|\d+|that many) cards?\b/i.test(t));
      mark('drawPay', /whenever [^.\n]{0,40}draws? (?:a|your|their|one or more)|second card (?:each|this)|cards? you(?:'ve| have)? drawn|would draw a card|for each card in your hand/i.test(t));
      mark('wheel', /(?:each|all|target) (?:player|opponent)s?[^.\n]{0,75}(?:discard|shuffle|exile|put)[^\n]{0,80}hands?[^\n]{0,100}draw/i.test(t));
      mark('madness', /\bmadness\b/i.test(t));
      mark('loot', /\bdiscard (?:a|two|three|your|one or more)|whenever you discard/i.test(t));
      mark('army', /(?:other )?creatures you control (?:get \+|have |gain )|whenever you attack with (?:three|four|five)|for each (?:attacking )?creature you control|\bconvoke\b|\bcombat celebrant\b/i.test(t));
      mark('clone', /(?:enter(?:s)?(?: the battlefield)?|become[s]?|create[^.\n]{0,50}token)[^.\n]{0,55}a copy of [^.\n]{0,45}(?:creature|permanent|artifact|it\b|them\b)|\bpopulate\b/i.test(t));
      mark('copy', /\bcopy (?:target|that|it\b|the next|each|an? |up to)[^.\n]{0,55}(?:spell|instant|sorcery|ability)|whenever you (?:cast or )?copy a spell/i.test(t));
      mark('storm', /\b(?:storm|magecraft)\b|(?:each|number of) (?:other )?spells? [^.\n]{0,40}(?:cast|played) [^.\n]{0,24}this turn/i.test(t));
      mark('stormKeyword', /\bstorm\b/i.test(t));
      mark('slug', /(?:whenever (?:an opponent|a player|each player)|at the beginning of each (?:player|opponent)'s)[^.\n]{0,100}(?:loses? [^.\n]{0,20}life|deals? [^.\n]{0,20}damage)|(?:deals? [^.\n]{0,25}damage to each (?:opponent|player)|each (?:opponent|player) loses [^.\n]{0,15}life)/i.test(t));
      mark('tax', /spells? (?:your opponents cast |your opponents would cast )?cost [^.\n]{0,20}more|can't cast more than|can't cast spells|can't activate|activated abilities [^.\n]{0,50}can't be activated|don't untap during|can't search (?:their|libraries)|can't draw more than/i.test(t));
      mark('prison', /can't attack (?:you|unless)|can't attack or block unless|no more than [^.\n]{0,20}creatures? can attack|(?:creatures|players) [^.\n]{0,40}can't attack you|whenever a creature attacks you/i.test(t));
      mark('chaos', /\bat random\b|\bflip (?:a|two|three|\d+) coins?\b|\broll (?:a|two|three) (?:d\d+|dice)/i.test(t) && !/discard[^.\n]{0,35}at random/i.test(t));
      mark('monarch', /\bmonarch\b/i.test(t));
      mark('vote', /\b(?:vote|votes|voting|will of the council|council's dilemma)\b/i.test(t));
      mark('goad', /\bgoad(?:ed|s)?\b|attacks? [^.\n]{0,30}player other than you/i.test(t));
      mark('politics', /\b(?:tempting offer|join forces|will of the council|council's dilemma|demonstrate|friend or foe|assist|secret council)\b|each player may|choose (?:a friend|an opponent).*both/i.test(t));
      mark('win', /\byou win the game\b|\btarget (?:player|opponent) loses the game\b|\beach opponent loses the game\b/i.test(t));
      mark('turns', estTourSupp(d));
      mark('combats', /(?:additional|extra) combat (?:phase|step)|another combat phase/i.test(t));
      mark('wipe', /(?:destroy|exile|return) all (?:nonland |other )?(?:creatures|permanents)|all creatures get -/i.test(t));
      mark('dt', /\bdeathtouch\b/i.test(t));
      mark('liPay', /whenever you gain life|if you(?:'ve| have)? gained life|life you gained|whenever (?:an opponent loses|one or more opponents lose) life,? you gain/i.test(t));
      mark('life', /\blifelink\b|\bgains? (?:X|\d+|that much|twice that much) life|\byou gain life/i.test(t));
      mark('rean', /\breturn [^.\n]{0,90}creature cards?[^.\n]{0,50}from (?:a|your|target player's|an opponent's|all)? ?graveyards?[^.\n]{0,50}to (?:the )?battlefield|\bput [^.\n]{0,70}creature card from (?:a|your|target player's|an opponent's)? ?graveyard onto the battlefield/i.test(t));
      mark('mill', /\bmill(?:s|ed|ing)?\b|\bputs? (?:the top )?(?:(?:\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|that many|X|half) )?cards?(?: from)?(?: the top)? of (?:their|your|his or her|a player's|target player's|each player's|that player's) library into (?:their|your|his or her|a|the|that player's)? ?graveyard/i.test(t));
      mark('disc', /(?:target|each|all|an?|that|defending) (?:opponent|player|opponents|players)[^.\n]{0,50}discards?|\b(?:when|whenever) (?:an? )?(?:opponent|player) discards|each player discards|defending player discards/i.test(t));
      mark('tok', /\bcreate (?:a|an|one|two|three|four|five|six|seven|eight|nine|ten|that many|X|\d+) [^.\n]*tokens?\b/i.test(t));
      mark('treas', /\btreasures?\b/i.test(t));
      mark('food', /\bfoods?\b/i.test(t));
      mark('landf', /\blandfall\b|whenever (?:a|an) land (?:you control )?enters|whenever one or more lands? (?:you control )?enter/i.test(t));
      mark('blink', /exile [^.\n]{0,90}(?:you (?:control|own)|target creature|target permanent)[^\n]{0,60}return (?:it|that card|those cards|them) to the battlefield|return (?:it|that card) to the battlefield under (?:your|its owner's) control at the beginning of the (?:next )?end step/i.test(t));
      mark('p1p1', /\+1\/\+1 counters?/i.test(t));
      mark('m1m1', /-1\/-1 counters?/i.test(t));
      mark('superf', /planeswalker/i.test(ty));
      mark('volt', /\b(?:equipment|aura)\b/i.test(ty) || /equipped creature|enchanted creature/i.test(t));
      mark('enchPay', /(?:whenever|when) (?:you cast an enchantment|an enchantment enters|an enchantment you control enters)|enchantment spells you cast|constellation|for each enchantment you control/i.test(t));
      mark('artSyn', /artifact (?:spells? you cast|you control|card|cards)|whenever you cast an artifact|affinity for artifacts/i.test(t));
      mark('def', /\b(?:defender|toughness rather than its power)\b/i.test(t + ' ' + ty));
      mark('face', /\b(?:morph|megamorph|manifest(?: dread)?|disguise|cloak|turn(?:ed)? face up|face-down|face down)\b/i.test(t));
      mark('nin', /\bninjutsu\b/i.test(t));
      mark('van', /\b(?:without abilities|with no abilities|no abilities)\b/i.test(t) || (isCreature && !t.trim()));
      mark('don', /(?:opponent|player) gains control of|exchange control of/i.test(t));
      mark('dmg', /\bdeals? (?:X|\d+) damage\b|\bdeals that much damage\b/i.test(t));
      mark('ctrl', /counter target (?:spell|noncreature spell|instant|sorcery|enchantment|artifact|creature spell)/i.test(t));
      mark('exilePay', /whenever [^.\n]{0,70}(?:exile|leave your graveyard)|from exile/i.test(t));
      mark('exil', /\bexile\b/i.test(t));
      mark('spellSyn', /instant (?:or|and) sorcery|instant or sorcery spell|copy target instant|magecraft|whenever you cast (?:an? )?(?:instant|noncreature spell)/i.test(t));
    }
    const out = [];
    // Une carte qui fournit deux indices du même plan ne compte qu’une fois.
    const evidence = ids => {
      const hits = new Map();
      for (const id of ids.split(' ')) for (const [k, e] of signals.get(id) || []) hits.set(k, e);
      return [...hits.values()];
    };
    const count = ids => evidence(ids).reduce((sum, e) => sum + Number(e.n), 0);
    const leads = ids => evidence(ids).some(e => e.cmd);
    const add = (key, label, note, count, score) => out.push({ key, label, note, count, score });
    function theme(key, label, note, ids, threshold, synergy = 0, leader = ids) {
      const total = count(ids), cmd = leads(leader);
      const required = cmd && key === 'spellslinger' ? 1 : Math.ceil(threshold * (cmd ? 0.6 : 1));
      if (total < required) return;
      add(key, label, note, total, Math.log2(1 + total / threshold) + (cmd ? 0.85 : 0) + synergy);
    }
    const sacrifice = count('outlet landSac'), death = count('death');
    if (sacrifice >= 4 && (death >= 2 || leads('death landSac') || sacrifice >= 12))
      theme('aristocrate', 'Aristocrate', 'Sacrifices de permanents, terrains compris, et effets déclenchés à la mort', 'outlet landSac death', 11, death >= 3 ? 0.35 : 0);
    theme('steal', 'Vol de créatures', 'Prise de contrôle de créatures ou de permanents adverses', 'steal', 6, sacrifice >= 5 ? 0.45 : 0);
    const poison = count('poison'), counters = count('p1p1 m1m1 superf');
    if (poison >= 3 || leads('poison'))
      theme('poison', 'Poison', 'Marqueurs poison, infection, toxique et prolifération', 'poison prolif', 6, leads('poison') && count('dt') >= 6 ? 0.6 : 0, 'poison');
    if (poison >= 3 || leads('poison') || counters >= 5 || count('prolif') >= 8)
      theme('prolif', 'Prolifération', 'Multiplication des marqueurs sur les permanents ou joueurs', 'prolif', 5);
    if (count('liPay') >= 2 || leads('liPay')) theme('lifegain', 'Lifegain', 'Gain de vie et effets qui en profitent', 'liPay life', 8, 0, 'liPay life');
    if (count('cast') >= 15) theme('spellslinger', 'Spellslinger', 'Synergies entre éphémères et rituels', 'spellSyn', count('cast') >= 20 ? 3 : 5, 0.3);
    theme('reanimation', 'Réanimation', 'Retour de créatures depuis les cimetières', 'rean', 6);
    theme('meule', 'Meule', 'Cartes envoyées de la bibliothèque au cimetière', 'mill', 5);
    theme('discard', 'Défausse', 'L’adversaire défausse des cartes', 'disc', 8);
    theme('tokens', 'Jetons', 'Création de jetons', 'tok', 10);
    theme('landfall', 'Landfall', 'Effets déclenchés par les terrains', 'landf', 6);
    theme('blink', 'Blink', 'Exil puis retour sur le champ de bataille', 'blink', 5);
    theme('p1p1', 'Marqueurs +1/+1', 'Marqueurs +1/+1', 'p1p1', 10);
    theme('m1m1', 'Marqueurs -1/-1', 'Marqueurs -1/-1', 'm1m1', 10);
    theme('superfriends', 'Superfriends', 'Planeswalkers', 'superf', 5);
    theme('voltron', 'Voltron', 'Équipements et auras pour renforcer le commandant', 'volt', 10);
    theme('enchantress', 'Enchantress', 'Enchantements et déclenchements liés', 'enchPay', count('enchantment') >= 20 ? 4 : 6);
    theme('artefacts', 'Artefacts', 'Synergies artefacts', 'artSyn', count('artifact') >= 20 ? 6 : 10);
    theme('defenders', 'Défenseurs', 'Créatures avec défenseur et endurance', 'def', 12);
    theme('facedown', 'Face cachée', 'Morph, manifestation et cartes face cachée', 'face', 8);
    theme('ninjutsu', 'Ninjutsu', 'Attaques via ninjutsu', 'nin', 5);
    theme('deathtouch', 'Contact mortel', 'Créatures et effets avec le contact mortel', 'dt', 10);
    theme('vanilla', 'Sans capacités', 'Créatures sans capacités', 'van', 15);
    theme('don', 'Don', 'Donner ou échanger des permanents', 'don', 6);
    theme('treasure', 'Trésors', 'Création et utilisation de trésors', 'treas', 8);
    theme('food', 'Nourriture', 'Création et utilisation de nourriture', 'food', 8);
    theme('damage', 'Dégâts directs', 'Effets de dégâts directs', 'dmg', 15);
    theme('exile', 'Exil', 'Effets d\u2019exil et gestion du cimetière', 'exil', 18, 0, 'exilePay');
    if (count('ctrl') >= 8 || (count('ctrl') >= 5 && count('wipe') >= 4) || count('wipe') >= 9)
      theme('controle', 'Contrôle', 'Contresorts et gestion de masse', 'ctrl wipe', 8);
    theme('clue', 'Indices', 'Enquêtes et synergies avec les indices', 'clue', 6);
    if (count('ramp') >= 10 && (leads('manaPay') || count('manaPay') >= 4 || count('ramp') >= 20))
      theme('ramp', 'Ramp', 'Accélération et exploitation du mana', 'ramp manaPay', 15, 0, 'manaPay');
    if (count('draw') >= 7 && (leads('drawPay') || count('drawPay') >= 4))
      theme('draw', 'Pioche', 'Pioche et capacités qui en tirent parti', 'draw drawPay', 12, 0, 'drawPay');
    theme('wheel', 'Wheels', 'Renouvellement collectif des mains', 'wheel', 4, leads('drawPay disc') ? 0.4 : 0);
    theme('madness', 'Folie', 'Lancer des cartes défaussées pour leur coût de folie', 'madness', 5, count('loot') >= 6 ? 0.45 : 0);
    if (creatures >= 24 || count('creatureToken') >= 8) theme('army', 'Go-wide', 'Bonus collectifs et attaques en nombre', 'army', 6, count('creatureToken') >= 8 ? 0.25 : 0, 'army');
    theme('clone', 'Clones', 'Copies de créatures et de permanents', 'clone', 6);
    theme('copy', 'Copies', 'Copies de sorts ou de capacités', 'copy', 5);
    if (count('stormKeyword') >= 2 || leads('storm') || count('storm') >= 5)
      theme('storm', 'Storm', 'Déluge et enchaînement de sorts dans un tour', 'storm', count('cast') >= 20 ? 2 : 4);
    theme('slug', 'Group Slug', 'Pertes de vie ou dégâts imposés à la table', 'slug', 8);
    theme('tax', 'Stax', 'Taxes et restrictions sur les ressources ou les sorts', 'tax', 6);
    theme('prison', 'Prison', 'Restrictions et taxes sur les attaques', 'prison', 5);
    theme('chaos', 'Chaos', 'Effets aléatoires, dés et pièces', 'chaos', 7);
    theme('monarch', 'Monarque', 'Conquête et conservation de la monarchie', 'monarch', 5);
    theme('vote', 'Vote', 'Votes et décisions collectives', 'vote', 4);
    theme('goad', 'Incitation', 'Forcer les créatures adverses à attaquer ailleurs', 'goad', 5);
    theme('politics', 'Politique', 'Choix et avantages négociés entre joueurs', 'politics monarch vote goad', 9, 0, 'politics');
    theme('win', 'Victoire alternative', 'Conditions explicites de victoire ou de défaite adverse', 'win', leads('win') ? 1 : 3);
    theme('turns', 'Tours supplémentaires', 'Enchaînement de tours', 'turns', 3);
    theme('combats', 'Combats supplémentaires', 'Phases de combat additionnelles', 'combats', 3);
    // Un type fréquent sans synergie explicite n’est pas nécessairement un plan tribal.
    const tribes = [];
    for (const [sub, total] of subs) {
      if (total < 8 || total < creatures * 0.25) continue;
      const plural = ({ elf: 'elves', wolf: 'wolves', dwarf: 'dwarves', mouse: 'mice', fungus: 'fungi' })[sub] || sub + 's';
      const typal = new RegExp(`\\b(?:${plural}|${sub} (?:creature|spell|card|permanent|you control|enters)|another ${sub}|each ${sub}|other ${sub}|a ${sub} you control)\\b`, 'i');
      const payoffs = spells.filter(x => typal.test(x.t));
      const leader = payoffs.some(x => x.cmd);
      if (!leader && payoffs.length < 2 && !(total >= 15 && total >= 0.65 * creatures)) continue;
      tribes.push({ sub, total, score: Math.log2(1 + total / 10) + (leader ? 0.85 : 0) + Math.min(0.5, payoffs.length / 10) });
    }
    const tribe = tribes.sort((a,b) => b.score - a.score)[0];
    if (tribe) add('tribal', 'Tribal ' + (MECH_SUBFR[tribe.sub] || tribe.sub), `${tribe.total} créatures de ce type sur ${creatures}`, tribe.total, tribe.score);
    // Une combinaison complète est un indice, pas une preuve que ses prérequis sont satisfaits.
    const combos = (MT.comboIndex || []).filter(group => group.every(name => names.has(name)));
    const commanderCombo = combos.some(group => group.some(name => commanders.has(name)));
    if (combos.length && (commanderCombo || combos.length >= 8 || (combos.length >= 2 && count('tutor') >= 3) || (!out.length && combos.some(group => group.length === 2)))) {
      const pieces = new Set(combos.flat());
      add('combo', 'Combo', `Potentiel (Commander Spellbook) : ${combos[0].join(' + ')}. Prérequis non vérifiés.`,
        pieces.size, 0.65 + Math.log2(combos.length) * 0.23 + (commanderCombo ? 0.35 : 0) + (count('tutor') >= 3 ? 0.25 : 0));
    }
    out.sort((a, b) => b.score - a.score || b.count - a.count || a.label.localeCompare(b.label));
    return out.slice(0, 3).map((x) => ({ key: x.key, label: x.label, note: x.note, count: x.count }));
  }

  MT.Deck = {
    sizeRule, parseList, resolve, checkCommander,searchTokens, refreshFr, prints, tokenPrints, findTokenArt, addForge, needsForge, missingType, repairTypes, frName, synchroniserBase, deckStats, manaStats, deckBracket, deckMechanics };
})();
