// tools/forge-tokens.js — fabrique js/forge-tokens.js à partir des scripts de jetons de Forge.
//
// Les cartes Forge créent leurs jetons par nom (« TokenScript$ c_a_lander_sac_search »). Le moteur
// devinait ces jetons à partir de la convention couleur_puissance_endurance_type, ce qui échouait dès
// qu'un jeton avait une capacité propre (Lander, Junk, Vibranium…). Ici on reprend les 864 définitions
// officielles (forge-gui/res/tokenscripts) et on les embarque, script compris, pour que le moteur lise
// leurs capacités comme celles d'une carte.
//
//   node tools/forge-tokens.js --src /var/lib/mtg/forge-src/forge-gui/res/tokenscripts --out js/forge-tokens.js

const fs = require('fs');
const path = require('path');

const arg = (nom, def) => { const i = process.argv.indexOf('--' + nom); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : def; };
const SRC = arg('src', '/var/lib/mtg/forge-src/forge-gui/res/tokenscripts');
const OUT = arg('out', path.join(__dirname, '..', 'js', 'forge-tokens.js'));

const COUL = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G', colorless: 'C', colorIdentity: '' };
const couleurs = (v) => String(v || '').toLowerCase().split(/[,\s]+/).filter(Boolean)
  .map((c) => COUL[c] === undefined ? c.charAt(0).toUpperCase() : COUL[c]).filter(Boolean).join('') || 'C';

const LIGNES = (t) => t.split(/\r?\n/).filter((l) => l && !/^(Oracle|AI|Deck\w*|Picture|ManaCost|Types|PT|Loyalty|Colors|Text|FlavorName):/.test(l)
  && !/^SVar:(AI\w*|Play\w*|Picture|Has\w*|Must\w*|NonStacking|SacMe|EndOfTurnLeavePlay|DiscardMe|BuffedBy|AIPreference|Targeting)\b/.test(l)).join('\n');

const out = {};
let n = 0;
for (const f of fs.readdirSync(SRC)) {
  if (!f.endsWith('.txt')) continue;
  const cle = f.slice(0, -4);
  const t = fs.readFileSync(path.join(SRC, f), 'utf8');
  const g = (re) => { const m = re.exec(t); return m ? m[1].trim() : ''; };
  const nom = g(/^Name:(.+)$/m).replace(/\s+Token$/, '');
  if (!nom) continue;
  const types = g(/^Types:(.+)$/m);
  const pt = g(/^PT:(.+)$/m);
  const [force, endur] = pt.includes('/') ? pt.split('/') : ['', ''];
  const oracle = g(/^Oracle:(.*)$/m).replace(/\\n/g, '\n');
  // « Token Creature — Soldier » : la ligne de type du site sépare les sous-types par un tiret cadratin
  const type = 'Token ' + types.replace(/^Creature\b/, 'Creature —').replace(/^Artifact Creature\b/, 'Artifact Creature —')
    .replace(/^Enchantment Creature\b/, 'Enchantment Creature —');
  out[cle] = {
    name: nom, nameFr: nom, colors: couleurs(g(/^Colors:(.+)$/m) || g(/^ColorIdentity:(.+)$/m)),
    type, typeFr: type, power: force || null, toughness: endur || null,
    text: oracle, forge: LIGNES(t),
  };
  n++;
}

const entete = '// Généré par tools/forge-tokens.js depuis le projet Forge (GPLv3) — ne pas éditer à la main.\n'
  + `// ${n} jetons nommés (forge-gui/res/tokenscripts).\n`;
fs.writeFileSync(OUT, entete + "(function () {\n  const MT = (window.MT = window.MT || {});\n  MT.FG_TOKENS = "
  + JSON.stringify(out) + ";\n})();\n");
console.log(JSON.stringify({ ok: true, jetons: n, out: OUT, octets: fs.statSync(OUT).size }));
