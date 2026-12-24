#!/bin/bash
# ./run.sh build                 makes ./habits
# ./run.sh check                 does the tool measure what it says? Only in its own windows, no real click, no right needed
# ./run.sh measure [minutes]     measures into results/. Only for a machine that is there for tests
# ./run.sh report                the table, and results/table.md, rights.txt, notes.txt
set -uo pipefail; cd "$(dirname "$0")" || exit 1
case "${1:-}" in
build) swiftc -O -swift-version 5 Sources/*.swift -o habits ;;
check) mkdir -p results; BAD=0; node --test test/*.test.js || BAD=1; ./habits check 2>&1 | tee results/check.txt || BAD=1; exit $BAD ;;
measure)
  # On a machine of GitHub, which is thrown away: no app brings back its windows of last time.
  if [ "${RUNNER_ENVIRONMENT:-}" = github-hosted ]; then defaults write -g ApplePersistenceIgnoreState -bool YES; fi
  exec node measure.js "${@:2}" ;;
report) node report.js results --write ;;
*) sed -n 2,5p "$0"; exit 64 ;;
esac
