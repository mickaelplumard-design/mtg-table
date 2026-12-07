#!/bin/sh
# Bump la version des scripts dans index.html : AAAA.MM.JJ-NNN (compteur quotidien, 999 max/jour)
cd /root/mtg-table || exit 1
D=$(date +%Y.%m.%d)
F=.buildcount
LAST=0
if [ -f "$F" ]; then
  read N0 D0 < "$F" || true
  [ "$D0" = "$D" ] && LAST=${N0:-0}
fi
N=$((LAST + 1))
[ "$N" -gt 999 ] && N=999
echo "$N $D" > "$F"
V="$D-$(printf '%03d' "$N")"
perl -pi -e "s/\?v=[^\"']*/?v=$V/g" index.html
echo "$V"
