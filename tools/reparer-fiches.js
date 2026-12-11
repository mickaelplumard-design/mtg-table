// tools/reparer-fiches.js — remplace les fiches « art series » (impressions de collection sans texte,
// ni type utile, ni force/endurance) par la vraie carte, prise dans la base locale.
//
// Pourquoi : les imports ont parfois retenu l'impression « art_series » de Scryfall. Une carte ainsi
// stockée s'affiche avec sa belle illustration mais le moteur ne sait rien d'elle : pas de force ni
// d'endurance, aucun mot-clé, aucune règle — elle paraît jouable et rien ne se passe.
//
// Les clés ne changent pas : decks, sauvegardes de partie et illustrations choisies continuent de
// pointer sur la même entrée, dont le contenu est simplement remplacé par celui de la vraie carte.
//
// Usage : node tools/reparer-fiches.js [--essai]
const { DatabaseSync } = require('node:sqlite');

const MTG = process.env.MTG_DB || '/var/lib/mtg/mtg.db';
const BASE = process.env.MTG_BASE || '/var/lib/mtg/base/cartes.db';
const ESSAI = process.argv.includes('--essai');
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const jeu = new DatabaseSync(MTG);
const base = new DatabaseSync(BASE);
const parNom = base.prepare('SELECT nom, key FROM cartebase_nom WHERE nom = ?');
const parCle = base.prepare('SELECT json FROM cartebase WHERE key = ?');
const majBase = base.prepare('UPDATE cartebase SET json = ? WHERE key = ?');
const majNom = base.prepare('UPDATE cartebase_nom SET key = ? WHERE nom = ?');
const insChang = base.prepare('INSERT OR REPLACE INTO cartebase_changement (build, key, json) VALUES (?, ?, ?)');
const majBuild = base.prepare('UPDATE cartebase_build SET t = ?, cartes = (SELECT COUNT(*) FROM cartebase) WHERE id = 1');
const getBuild = base.prepare('SELECT t FROM cartebase_build WHERE id = 1');
const majDeck = jeu.prepare('UPDATE decks SET json = ?, updated_at = ? WHERE id = ?');

const estArt = (f) => f && (f.lay === 'art_series' || (f.t === 'Card // Card' && !String(f.x || '').replace(/\//g, '').trim()));
// Une vraie carte : un type lisible et, si c'est une créature, sa force et son endurance
const vraie = (f) => f && f.lay !== 'art_series' && !/^Card( \/\/ Card)?$/.test(String(f.t || '')) && String(f.t || '').trim().length > 2;
const nomSimple = (n) => String(n || '').split(' // ')[0].trim();

// Index nom simple -> vraie carte, construit une fois (39 000 fiches) : une impression de collection
// ne doit jamais gagner contre la carte réelle du même nom.
const vraies = new Map();
function ficheVraie(nom) {
  const n = norm(nomSimple(nom));
  return n ? (vraies.get(n) || null) : null;
}

const MAJ = Date.now();
let artVus = 0, artRepares = 0, artSansVraie = 0, decksTouches = 0, fichesTouches = 0;

// ---- 1) la base : l'index des noms ne doit pas désigner une impression de collection ----
const tous = base.prepare('SELECT key, json FROM cartebase').all();
const parCleJson = new Map();
for (const r of tous) {
  let f; try { f = JSON.parse(r.json); } catch (e) { continue; }
  parCleJson.set(r.key, f);
  if (!vraie(f)) continue;
  const n = norm(nomSimple(f.n));
  if (n && !vraies.has(n)) vraies.set(n, { f, key: r.key }); // la première vraie carte rencontrée fait foi
}
console.log(`index : ${vraies.size} noms de cartes réelles`);
for (const [key, f] of parCleJson) {
  if (!estArt(f)) continue;
  artVus++;
  const v = ficheVraie(f.n);
  if (!v) { artSansVraie++; continue; }
  artRepares++;
  if (!ESSAI) {
    const j = JSON.stringify(v.f);
    majBase.run(j, key); majNom.run(v.key, norm(nomSimple(f.n)));
    insChang.run(MAJ, key, j); // les clients qui n'ont qu'un delta reçoivent la correction
  }
}
if (!ESSAI && artRepares) majBuild.run(MAJ); // nouvelle version de la base : le delta porte les corrections
console.log(`base : ${artVus} fiches « art series » | ${artRepares} remplacées par la vraie carte | ${artSansVraie} sans équivalent`);

// ---- 2) les decks : remplacer la fiche fautive, sans changer la clé ni l'illustration choisie ----
const lignes = jeu.prepare('SELECT id, json FROM decks WHERE deleted = 0').all();
for (const l of lignes) {
  let d; try { d = JSON.parse(l.json); } catch (e) { continue; }
  let touche = false;
  for (const k of Object.keys(d.db || {})) {
    const e = d.db[k];
    if (!e || !(e.layout === 'art_series' || /^Card( \/\/ Card)?$/.test(String(e.type || '')))) continue;
    const v = ficheVraie(e.name || k);
    if (!v) continue;
    const f = v.f;
    d.db[k] = Object.assign({}, e, {
      name: f.n, nameFr: f.nf || null,
      // l'illustration déjà retenue par le joueur est conservée ; sinon celle de la vraie carte
      img: (e.img && !/\/art_crop\//.test(e.img)) ? e.img : f.img,
      imgBack: e.imgBack || f.imgb || null,
      type: f.t, typeFr: f.tf || null, text: f.x, textFr: f.xf || null,
      cost: f.c || '', cmc: f.m || 0, power: f.pi, toughness: f.et, loyalty: f.l,
      layout: f.lay || null, faces: f.faces || null,
    });
    fichesTouches++; touche = true;
  }
  if (!touche) continue;
  decksTouches++;
  const neuf = Object.assign({}, d, { v: Math.max(Number(d.v) || 0, Date.now()) });
  if (!ESSAI) majDeck.run(JSON.stringify(neuf), MAJ, d.id);
  console.log(`deck « ${d.name || d.id} » : fiches réparées`);
}
console.log(`decks : ${decksTouches} modifiés, ${fichesTouches} fiches${ESSAI ? ' (essai, rien écrit)' : ''}`);
jeu.close(); base.close();
