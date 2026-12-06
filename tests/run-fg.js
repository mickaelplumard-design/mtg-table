// Lance les scénarios Forge (tests/fgtest.js) hors navigateur.
// Usage : node run-fg.js <dossier-du-site> [noms séparés par des virgules]
const fs = require('fs'), path = require('path');
const SITE = path.resolve(process.argv[2] || '.');
const ONLY = process.argv[3] ? process.argv[3].split(',') : null;

global.window = global; global.self = global;
global.document = { createElement: () => ({ style: {}, classList: { add() {}, remove() {} }, setAttribute() {}, appendChild() {} }), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: { appendChild() {}, classList: { add() {}, remove() {} } } };
global.location = { href: 'http://localhost/', search: '', hash: '', reload() {} };
global.navigator = { userAgent: 'node', language: 'fr' };
const store = {};
global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const realFetch = global.fetch;
global.fetch = async (url, opts) => {
  const u = String(url).split('?')[0];
  if (u.startsWith('http')) return realFetch(url, opts);
  const p = path.join(SITE, u);
  if (!fs.existsSync(p)) throw new Error('fichier local absent: ' + u);
  const txt = fs.readFileSync(p, 'utf8');
  return { ok: true, status: 200, json: async () => JSON.parse(txt), text: async () => txt };
};
for (const f of ['js/lib.js', 'js/state.js', 'js/rules.js', 'tests/harness.js', 'tests/fgtest.node.js']) {
  new Function(fs.readFileSync(path.join(SITE, f), 'utf8')).call(global);
}
(async () => {
  const t0 = Date.now();
  const out = await global.FGT(ONLY);
  const txt = Array.isArray(out) ? out.join('\n') : String(out);
  console.log(txt);
  const lignes = txt.split('\n').filter((l) => / → /.test(l));
  const err = lignes.filter((l) => /ERREUR/.test(l));
  console.log('\n===== ' + lignes.length + ' scénarios, ' + err.length + ' erreurs, ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s =====');
  if (err.length) console.log(err.join('\n'));
  fs.writeFileSync(path.join(SITE, 'tests/fg-resultat.txt'), txt);
})();
