# Répare les fiches enregistrées dans les decks (et les parties) : une entrée dont le nom ne
# correspond pas à sa clé venait de l'index de noms pollué par les faces arrière. On remet la fiche
# de la base pour la clé, avec la règle « prepare » (recto = créature).
# Usage : python3 tools/reparer-fiches-decks.py [--ecrire]
import sqlite3, json, sys, time

ECRIRE = '--ecrire' in sys.argv
BASE = '/var/lib/mtg/base/cartes.db'
JEU = '/var/lib/mtg/mtg.db'

base = sqlite3.connect(BASE)
jeu = sqlite3.connect(JEU)

def fiche_base(k):
    r = base.execute("select json from cartebase where key=?", (k,)).fetchone()
    if not r:
        return None
    f = json.loads(r[0])
    F0 = (f.get('faces') or [None])[0]
    prep = f.get('lay') == 'prepare' and F0
    return {
        'key': k, 'name': (F0.get('name') if prep else f.get('n')), 'nameFr': f.get('nf') or None,
        'img': f.get('img'), 'imgBack': f.get('imgb') or None,
        'type': (F0.get('type') if prep else f.get('t')), 'typeFr': f.get('tf') or None,
        'text': (F0.get('text') if prep else f.get('x')), 'textFr': f.get('xf') or None,
        'cost': ((F0.get('cost') if prep else f.get('c')) or ''), 'cmc': f.get('m') or 0,
        'power': f.get('pi'), 'toughness': f.get('et'), 'loyalty': f.get('l'),
        'layout': f.get('lay'), 'faces': f.get('faces') or None,
    }

def reparer(d):
    """Remplace dans d['db'] les fiches dont le nom ne correspond pas à la clé."""
    db = d.get('db') or {}
    noms = d.get('names') or {}
    n = 0
    for k, v in list(db.items()):
        b = fiche_base(k)
        if not b:
            continue
        if (v.get('name') or '') != (b['name'] or ''):
            # Carte « prepare » : la base n'a pas le nom français du recto ; on garde celui du deck s'il
            # était déjà là (ancienne fiche « Recto // Verso », même carte).
            if b.get('layout') == 'prepare' and not b.get('nameFr') and v.get('nameFr') and str(v.get('name') or '').startswith(str(b.get('name') or '') + ' //'):
                b['nameFr'] = v['nameFr']
            db[k] = b
            noms[k] = b['name']
            n += 1
    d['db'] = db
    if noms:
        d['names'] = noms
    return n

total = 0
for tid, j, v in jeu.execute("select id, json, v from decks where deleted=0").fetchall():
    d = json.loads(j)
    n = reparer(d)
    if n:
        total += n
        print(f'  deck {str(d.get("name"))[:34]:34s} {d.get("author") or "":10s} {n:4d} fiche(s)')
        if ECRIRE:
            jeu.execute("update decks set json=?, v=v+1, updated_at=? where id=?", (json.dumps(d, ensure_ascii=False), int(time.time() * 1000), tid))

print('decks :', total, 'fiche(s) à corriger')
if ECRIRE:
    jeu.commit()
    print('decks écrits')
else:
    print('(relancer avec --ecrire)')
jeu.close(); base.close()