"""Usage: python3 tools/combo-index.py variants.json.gz > js/combo-index.js
Entrée : https://json.commanderspellbook.com/variants.json.gz (Commander Spellbook).
Lecture par blocs ; aucune transmission de listes de joueurs.
"""
import gzip
import json
import re
import sys


def variants(stream):
    decoder = json.JSONDecoder()
    buf = stream.read(65536).split('"variants": [', 1)[1]
    while True:
        if len(buf) < 1024:
            buf += stream.read(65536)
        buf = buf.lstrip(' ,\r\n\t')
        if buf.startswith(']'):
            return
        try:
            item, end = decoder.raw_decode(buf)
        except ValueError:
            more = stream.read(65536)
            if not more:
                raise
            buf += more
            continue
        yield item
        buf = buf[end:]


pairs = set()
with gzip.open(sys.argv[1], 'rt', encoding='utf8') as stream:
    for v in variants(stream):
        if v['status'] != 'OK' or v['requires'] or len(v['uses']) not in (2, 3):
            continue
        if (v['popularity'] or 0) < 1000 or any(x.get('quantity', 1) != 1 for x in v['uses']):
            continue
        if not any(re.search('infinite|win the game|lose the game', x['feature']['name'], re.I) for x in v['produces']):
            continue
        cards = tuple(sorted({x['card']['name'].split(' // ')[0] for x in v['uses']}))
        if len(cards) == len(v['uses']):
            pairs.add(cards)
print('// Commander Spellbook — https://commanderspellbook.com/ — généré par tools/combo-index.py')
print('window.MT = window.MT || {};')
print('window.MT.comboIndex = [')
for cards in sorted(pairs):
    print('  ' + json.dumps(cards, ensure_ascii=False) + ',')
print('];')
