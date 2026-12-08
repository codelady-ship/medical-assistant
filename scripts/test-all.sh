#!/usr/bin/env bash
# Full check suite — run in a GitHub Codespace (owner rule) or CI. Prints a summary at the end.
set -uo pipefail
cd "$(dirname "$0")/.."
declare -A result
run() { local name=$1; shift; echo "== $name"; if "$@"; then result[$name]=PASS; else result[$name]=FAIL; fi; }

run lint      npm run lint
run synthetic npm run check:synthetic
run node-test npm test
run build     npm run build
run e2e       bash -c 'npx playwright install chromium >/dev/null && npm run test:e2e'
run backend   bash -c 'cd backend && ./mvnw -B -ntp verify'

echo
echo "== Summary ($(date -u +%FT%TZ), commit $(git rev-parse --short HEAD))"
fail=0
for k in lint synthetic node-test build e2e backend; do echo "$k: ${result[$k]}"; [ "${result[$k]}" = PASS ] || fail=1; done
if compgen -G "backend/target/surefire-reports/*.txt" > /dev/null; then grep -h "Tests run" backend/target/surefire-reports/*.txt; fi
exit $fail
