#!/bin/sh
# Comparaison différentielle : le MÊME scénario est joué par notre moteur (tests/fix-tests.js)
# et par Forge en mode headless (forge.diffprobe.DifferentialProbeTest), puis les traces
# « PROBE … » sont comparées. C'est la seule mesure honnête de parité.
#
# Prérequis : JDK 21 + Maven, et un clone Forge compilable (FORGE_REPO, défaut /root/forge-repo).
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd)
FORGE=${FORGE_REPO:-/root/forge-repo}
NODE=${MTG_NODE:-/usr/local/lib/mtg/node}

nous=$(cd "$ROOT" && "$NODE" tests/fix-tests.js 2>/dev/null | grep '^PROBE' | sed 's/^PROBE //')
if [ -z "$nous" ]; then echo "aucune trace PROBE côté mtg-table"; exit 1; fi

forge=$(cd "$FORGE" && MAVEN_OPTS="-Xmx1400m" mvn -B -q -pl forge-gui-desktop -am test \
  -Dtest=DifferentialProbeTest -DfailIfNoTests=false -Dsurefire.failIfNoSpecifiedTests=false 2>/dev/null \
  | grep '^PROBE' | sed 's/^PROBE //')
if [ -z "$forge" ]; then echo "aucune trace PROBE côté Forge (build ou test en échec ?)"; exit 1; fi

echo "mtg-table : $nous"
echo "forge     : $forge"
if [ "$nous" = "$forge" ]; then echo "→ IDENTIQUE"; exit 0; fi
echo "→ DIVERGENCE"; exit 2
