#!/bin/sh
# tools/verif-lot.sh — contrôle d'un lot d'automatisation, dans l'ordre où ça compte.
#
#   tools/verif-lot.sh                          # syntaxe + tests, rien d'autre
#   tools/verif-lot.sh "Isochron Scepter" …     # + état de couverture des cartes du lot
#   tools/verif-lot.sh --oracle "Lightning Bolt"  # + comparaison différentielle avec Forge
#
# Trois barrières, dans cet ordre :
#   1. node --check js/rules.js          → le fichier est syntaxiquement valide ;
#   2. tests/fix-tests.js                → TOUS les tests passent (un test d'effet observable
#                                          est la seule preuve qu'une carte est automatisée) ;
#   3. état de couverture + oracle Forge → la carte sort du blocage, et le moteur dit la même
#                                          chose que Forge sur le même scénario.
# L'oracle est FACULTATIF : Forge reste hors du dépôt (GPL-3.0), il n'est jamais distribué.
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd)
NODE=${MTG_NODE:-/usr/local/lib/mtg/node}
ORACLE=0
CARTES=""
for a in "$@"; do
  case "$a" in
    --oracle) ORACLE=1 ;;
    *) CARTES="$CARTES|$a" ;;
  esac
done

cd "$ROOT" || exit 1
echo "== 1/3 syntaxe"
"$NODE" --check js/rules.js || { echo "→ syntaxe invalide, on s'arrête"; exit 1; }

echo "== 2/3 tests"
RES=$("$NODE" tests/fix-tests.js 2>&1)
if echo "$RES" | grep -q '^ÉCHEC'; then
  echo "$RES" | grep '^ÉCHEC'
  echo "→ test(s) rouge(s), on s'arrête"
  exit 1
fi
echo "$RES" | grep -E 'OK, [0-9]+ échec'

echo "== 3/3 couverture"
if [ -z "$CARTES" ]; then
  echo "(aucune carte nommée : passe des noms entre guillemets pour vérifier leur état)"
else
  OLDIFS=$IFS; IFS='|'
  for c in $CARTES; do [ -n "$c" ] || continue; "$NODE" tools/etat-carte.js "$c"; done
  IFS=$OLDIFS
fi

if [ "$ORACLE" = "1" ]; then
  echo "== oracle Forge (scénario identique des deux côtés)"
  sh tools/forge-oracle.sh || { echo "→ DIVERGENCE avec Forge : ne pas publier ce lot"; exit 2; }
else
  echo "(oracle non lancé — ajouter --oracle pour comparer avec Forge headless)"
fi
