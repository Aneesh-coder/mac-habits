#!/bin/bash
# ./run.sh build [atlas]         makes ./habits, or atlas/driver
# ./run.sh check                 does the tool measure what it says? Only in its own windows, no real click, no right needed
# ./run.sh measure [minutes]     measures into results/. Only for a machine that is there for tests
# ./run.sh report                the table, and results/table.md, rights.txt, notes.txt
# ./run.sh atlas [part or names] visits the apps of macOS and writes into atlas-results/. Only for a machine that is there for tests
# ./run.sh index                 the index of the atlas, and atlas-results/index.md
# ./run.sh pages [own|public]    how late is a page in Safari? Writes into pages-results/. Only for a machine that is there for tests
# ./run.sh tries [part or names] harmless steps in the apps of macOS, at three speeds, into tries-results/. Only for a machine that is there for tests
# ./run.sh told                  tables of what pages and tries wrote, and index.md beside it
# ./run.sh test                  all tests that need no screen
set -uo pipefail; cd "$(dirname "$0")" || exit 1
# On a machine of GitHub, which is thrown away: no app brings back its windows of last time.
fresh() { if [ "${RUNNER_ENVIRONMENT:-}" = github-hosted ]; then defaults write -g ApplePersistenceIgnoreState -bool YES; fi; }
case "${1:-}" in
build)
  if [ "${2:-}" = atlas ]; then exec swiftc -O -swift-version 5 Sources/{Base,Hand,Hands,Windows,OwnScenes}.swift atlas/*.swift -o atlas/driver; fi
  exec swiftc -O -swift-version 5 Sources/*.swift -o habits ;;
check) mkdir -p results; BAD=0; node --test test/*.test.js || BAD=1; ./habits check 2>&1 | tee results/check.txt || BAD=1; exit $BAD ;;
measure) fresh; exec node measure.js "${@:2}" ;;
report) node report.js results --write ;;
atlas) fresh; exec node atlas/walk.js "${@:2}" ;;
index) node atlas/index.js atlas-results --write ;;
pages) fresh; exec node explore/pages.js "${@:2}" ;;
tries) fresh; exec node explore/explore.js "${@:2}" ;;
told) for d in pages-results tries-results; do [ ! -d "$d" ] || node explore/report.js "$d" --write; done ;;
test) exec node --test test/*.test.js test/atlas/*.test.js test/explore/*.test.js ;;
*) sed -n 2,11p "$0"; exit 64 ;;
esac
