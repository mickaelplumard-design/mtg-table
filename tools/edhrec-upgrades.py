#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Génère js/edhrec-upgrades.js : suggestions d'amélioration EDHREC par commandant.

Pour chaque commandant des decks actifs (lus depuis l'API locale ou un JSON), télécharge la page
JSON publique d'EDHREC (json.edhrec.com/pages/commanders/<slug>.json), puis extrait :
  - sy  : cartes de la liste « High Lift Cards » (plus fort écart de synergie avec ce commandant) ;
  - pop : cartes de la liste « Top Cards » (les plus incluses dans les decks de ce commandant) ;
  - st  : pour chaque carte des listes, [synergie, % des decks] (sert à proposer des cartes à retirer).

Usage :
  python3 tools/edhrec-upgrades.py [--decks fichier.json] [--cache dossier] [--out js/edhrec-upgrades.js]

Sans --decks, interroge http://127.0.0.1:8787/api/decks (l'API du site, qui tourne sur le VPS).
Les pages EDHREC sont mises en cache (défaut : /root/edhrec/edhrec-upgrades) ; une page qui
redirige (partenaires dans l'autre ordre) est suivie. Le cache et la base des cartes
(/var/lib/mtg/base/cartes.db) ne sont pas versionnés.
"""
import argparse, json, os, re, sqlite3, sys, unicodedata, urllib.request

DEFAUT_CACHE = '/root/edhrec/edhrec-upgrades'
BASE_DB = '/var/lib/mtg/base/cartes.db'
API_DECKS = 'http://127.0.0.1:8787/api/decks'
UA = {'User-Agent': 'Mozilla/5.0 (mtg-table edhrec-upgrades)'}


def kn(s):
    """Clé de comparaison : minuscules, sans accents, sans ponctuation (identique côté JS)."""
    s = unicodedata.normalize('NFD', str(s or '')).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-z0-9]', '', s.lower())


def slug(nom):
    s = unicodedata.normalize('NFD', str(nom or '')).encode('ascii', 'ignore').decode().lower()
    s = s.split(' // ')[0].replace("'", '')
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')


def lire_json(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        return json.loads(r.read().decode('utf-8'))


def page_edhrec(sl, cache):
    os.makedirs(cache, exist_ok=True)
    for essai in range(3):
        p = os.path.join(cache, sl + '.json')
        if not os.path.exists(p):
            try:
                open(p, 'wb').write(urllib.request.urlopen(
                    urllib.request.Request(f'https://json.edhrec.com/pages/commanders/{sl}.json', headers=UA), timeout=30).read())
            except Exception as e:
                if essai == 2:
                    raise
                continue
        j = json.load(open(p, encoding='utf-8'))
        cible = j.get('redirect')
        if cible:
            sl = str(cible).rstrip('/').split('/commanders/')[-1]
            continue
        if j.get('container', {}).get('json_dict', {}).get('cardlists') is not None:
            return sl, j
        # page vide / erreur : on retente (le cache est peut-être un HTML d'erreur)
        if essai == 2:
            raise RuntimeError('réponse EDHREC inutilisable pour ' + sl)
        os.remove(p)
    raise RuntimeError('réponse EDHREC inutilisable pour ' + sl)


def commandants(dk):
    db = dk.get('db') or {}
    noms = []
    for e in dk.get('cards') or []:
        if e.get('cmd'):
            d = db.get(e['key']) or {}
            noms.append(str(d.get('name') or e['key']).split(' // ')[0])
    return noms


def cle_commandants(noms):
    return '|'.join(sorted(kn(n) for n in noms))


def charger_decks(fichier):
    if fichier:
        j = json.load(open(fichier, encoding='utf-8'))
    else:
        j = lire_json(API_DECKS)
    ds = j.get('decks', j) if isinstance(j, dict) else j
    return [d for d in ds if 'name' in d and 'cards' in d]


def base_cartes(chemin):
    """nom normalisé -> fiche {n, nf, img, t} depuis la base Scryfall locale du site."""
    db = sqlite3.connect(chemin)
    par_nom = {}
    for nom, key in db.execute('SELECT nom, key FROM cartebase_nom'):
        par_nom[kn(nom)] = key
    fiches = {}
    cle_cache = {}
    def fiche(nom):
        k = par_nom.get(kn(nom))
        if not k:
            return None
        if k not in cle_cache:
            r = db.execute('SELECT json FROM cartebase WHERE key = ?', (k,)).fetchone()
            cle_cache[k] = json.loads(r[0]) if r else None
        return cle_cache[k]
    fiches['_fiche'] = fiche
    return fiches


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--decks', help='JSON des decks (défaut : API locale)')
    ap.add_argument('--cache', default=DEFAUT_CACHE)
    ap.add_argument('--base', default=BASE_DB)
    ap.add_argument('--out', default=os.path.join(os.path.dirname(__file__), '..', 'js', 'edhrec-upgrades.js'))
    a = ap.parse_args()
    decks = charger_decks(a.decks)
    base = base_cartes(a.base)
    fiche = base['_fiche']

    # Un groupe de commandants = une clé ; on garde le premier deck comme représentant.
    par_cle, cartes_decks = {}, {}
    for dk in decks:
        cmds = commandants(dk)
        if not cmds:
            continue
        k = cle_commandants(cmds)
        if k not in par_cle:
            par_cle[k] = cmds
        ens = cartes_decks.setdefault(k, set())
        for e in dk.get('cards') or []:
            d = (dk.get('db') or {}).get(e['key']) or {}
            for nm in (d.get('name'), d.get('nameFr')):
                if nm:
                    ens.add(kn(str(nm).split(' // ')[0]))
                    ens.add(kn(nm))
    print(f'{len(decks)} decks actifs, {len(par_cle)} commandants', file=sys.stderr)

    out = {}
    for cle, cmds in sorted(par_cle.items()):
        sl = '-'.join(slug(c) for c in cmds) if len(cmds) > 1 else slug(cmds[0])
        sl, j = page_edhrec(sl, a.cache)
        jd = j['container']['json_dict']
        listes = jd.get('cardlists') or []
        toutes = {}
        for ls in listes:
            for c in ls.get('cardviews') or []:
                if not c.get('name'):
                    continue
                pot = c.get('potential_decks') or 0
                inc = round(100.0 * (c.get('num_decks') or 0) / pot, 1) if pot else 0.0
                syn = round(float(c.get('synergy') or 0), 3)
                if c['name'] not in toutes:
                    toutes[c['name']] = {'n': c['name'], 's': syn, 'd': inc, 'num': c.get('num_decks') or 0, 'hd': ls.get('header')}
        def est_basique(n):
            f = fiche(n) or {}
            return bool(re.search(r'\bBasic\b', f.get('t') or '')) or kn(n) in {
                'plains', 'island', 'swamp', 'mountain', 'forest', 'wastes', 'snowcoveredplains',
                'snowcoveredisland', 'snowcoveredswamp', 'snowcoveredmountain', 'snowcoveredforest'}
        def entree(n):
            f = fiche(n) or {}
            c = toutes[n]
            return [c['n'], f.get('nf') or '', f.get('img') or '', c['s'], c['d']]
        def liste_entetes(nom):
            for ls in listes:
                if ls.get('header') == nom:
                    return [c['name'] for c in (ls.get('cardviews') or []) if c.get('name')]
            return []
        # Synergie : les plus gros écarts de synergie avec ce commandant (cartes réellement
        # jouées : au moins 100 decks et 2 % d'inclusion), les listes « High Lift Cards » d'EDHREC
        # servant de socle quand la page est trop petite.
        sy = [c['n'] for c in toutes.values()
              if not est_basique(c['n']) and c['num'] >= 100 and c['d'] >= 2]
        sy.sort(key=lambda n: (-toutes[n]['s'], -toutes[n]['d']))
        sy = list(dict.fromkeys(liste_entetes('High Lift Cards') + sy))[:15]
        # Inclusion : les cartes les plus présentes dans les decks de ce commandant, parmi celles
        # que le deck actuel ne joue pas encore (sinon la liste serait déjà toute possédée).
        possede = cartes_decks.get(cle, set())
        pop = sorted((c['n'] for c in toutes.values() if not est_basique(c['n']) and kn(c['n']) not in possede),
                     key=lambda n: (-toutes[n]['d'], -toutes[n]['num']))
        pop = list(dict.fromkeys(pop))[:12]
        # Statistiques gardées uniquement pour les cartes du/des deck(s) de ce commandant et les
        # suggestions : le reste n'est jamais lu par l'interface (fichier plus léger).
        gardees = cartes_decks.get(cle, set()) | {kn(n) for n in sy + pop}
        st = [[c['n'], c['s'], c['d']] for c in toutes.values() if kn(c['n']) in gardees]
        out[cle] = {'n': ' + '.join(cmds), 'u': 'https://edhrec.com/commanders/' + sl,
                    'sy': [entree(n) for n in sy], 'pop': [entree(n) for n in pop], 'st': st}
        print(f'  {cle}: {sl} — {len(sy)} synergies, {len(pop)} populaires, {len(st)} stats', file=sys.stderr)

    js = ('// Généré par tools/edhrec-upgrades.py — données publiques EDHREC (json.edhrec.com), '
          'ne pas modifier à la main.\n'
          '// Clé : noms des commandants triés, en minuscules sans accents ni ponctuation, séparés par « | ».\n'
          '(function () {\n'
          '  var MT = (window.MT = window.MT || {});\n'
          '  MT.edhrecUpgrades = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n'
          '})();\n')
    with open(a.out, 'w', encoding='utf-8') as f:
        f.write(js)
    print(f'{len(out)} commandants → {a.out} ({len(js) // 1024} Ko)', file=sys.stderr)


if __name__ == '__main__':
    main()
