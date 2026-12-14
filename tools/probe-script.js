const { DatabaseSync } = require('node:sqlite');
const forge = new DatabaseSync('/var/lib/mtg/base/forge.db', { readOnly: true });
for (const n of process.argv.slice(2)) {
  const r = forge.prepare('SELECT script FROM forge WHERE carte = ?').get(n);
  console.log('=== ' + n);
  console.log(r ? r.script : 'absent');
}
