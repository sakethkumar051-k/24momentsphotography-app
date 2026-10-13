#!/usr/bin/env bash
# Pre-flight check — run before every release build.
# Verifies all three apps compile, type-check, and the unit tests pass.
#
# Usage:
#   ./scripts/preflight.sh            # full preflight
#   ./scripts/preflight.sh --fast     # skip production build (typecheck + tests only)
#
# Exits non-zero on any failure so CI can gate on this.

set -e
cd "$(dirname "$0")/.."

FAST=0
if [[ "${1:-}" == "--fast" ]]; then FAST=1; fi

# ─── Pretty output ────────────────────────────────────────
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[0;33m'
BOLD='\033[1m'
NC='\033[0m'

step() {
  echo -e "\n${BOLD}━━━ $1 ━━━${NC}"
}
ok() {
  echo -e "${GREEN}✔${NC} $1"
}
fail() {
  echo -e "${RED}✘${NC} $1"
  exit 1
}
warn() {
  echo -e "${YELLOW}!${NC} $1"
}

# ─── 1. Verify dependencies ──────────────────────────────
step "1/6  Verify dependencies"

[[ -d admin/node_modules ]] || fail "admin/node_modules missing — run 'npm ci' in admin/"
[[ -d mobile/node_modules ]] || fail "mobile/node_modules missing — run 'npm ci' in mobile/"
[[ -d functions/node_modules ]] || fail "functions/node_modules missing — run 'npm ci' in functions/"
ok "node_modules present in admin, mobile, and functions"

# ─── 2. Type-check both apps ─────────────────────────────
step "2/6  Type-check"

if admin/node_modules/.bin/tsc --noEmit -p admin > /tmp/admin-tsc.log 2>&1; then
  ok "admin type-check"
else
  cat /tmp/admin-tsc.log
  fail "admin type-check failed"
fi

if mobile/node_modules/.bin/tsc --noEmit -p mobile > /tmp/mobile-tsc.log 2>&1; then
  ok "mobile type-check"
else
  cat /tmp/mobile-tsc.log
  fail "mobile type-check failed"
fi

if functions/node_modules/.bin/tsc --noEmit -p functions > /tmp/functions-tsc.log 2>&1; then
  ok "functions type-check"
else
  cat /tmp/functions-tsc.log
  fail "functions type-check failed"
fi

# ─── 3. Unit tests ───────────────────────────────────────
step "3/6  Unit tests"

if node --experimental-strip-types --test admin/tests/*.test.mjs admin/tests/*.test.cjs > /tmp/admin-tests.log 2>&1; then
  PASSED=$(grep -E '^ℹ pass' /tmp/admin-tests.log | tail -1 | awk '{print $3}')
  ok "admin unit tests · ${PASSED:-?} pass"
else
  cat /tmp/admin-tests.log
  fail "admin unit tests failed"
fi

if node --test mobile/tests/*.test.cjs > /tmp/mobile-tests.log 2>&1; then
  PASSED=$(grep -E '^ℹ pass' /tmp/mobile-tests.log | tail -1 | awk '{print $3}')
  ok "mobile unit tests · ${PASSED:-?} pass"
else
  cat /tmp/mobile-tests.log
  fail "mobile unit tests failed"
fi

# ─── 4. Forbidden patterns ───────────────────────────────
step "4/6  Forbidden-pattern audit"

# No bare console.* in mobile production code
LOG_VIOLATIONS=$(
  grep -rnE 'console\.(log|warn|error)\(' mobile/app mobile/hooks mobile/components 2>/dev/null \
    | grep -v node_modules \
    | grep -v 'lib/log.ts' \
    | wc -l | tr -d ' '
)
if [[ "$LOG_VIOLATIONS" == "0" ]]; then
  ok "no stray console.* in mobile"
else
  warn "$LOG_VIOLATIONS bare console.* calls in mobile — should use lib/log.ts"
fi

# No TODO/FIXME with HIGH/CRITICAL
CRITICAL_TODOS=$(
  grep -rnE '(TODO|FIXME).*(CRITICAL|HIGH)' admin/app admin/lib mobile/app mobile/hooks 2>/dev/null \
    | grep -v node_modules \
    | wc -l | tr -d ' '
)
[[ "$CRITICAL_TODOS" == "0" ]] && ok "no critical TODOs" || warn "$CRITICAL_TODOS critical TODO/FIXME"

# No leaked Firebase config in committed files
LEAKED_KEYS=$(
  grep -rnE 'AIzaSy[A-Za-z0-9_-]{30,}' admin/lib admin/app mobile/lib mobile/app 2>/dev/null \
    | grep -v node_modules \
    | grep -v '\.env' \
    | wc -l | tr -d ' '
)
[[ "$LEAKED_KEYS" == "0" ]] && ok "no Firebase API keys in source" \
  || fail "$LEAKED_KEYS leaked Firebase API keys — move to env vars"

# Maps API key placeholder
if grep -q 'YOUR_IOS_GOOGLE_MAPS_API_KEY' mobile/app.json mobile/app.config.js 2>/dev/null; then
  fail "Maps API key placeholder still in app config"
else
  ok "Maps API key comes from EXPO_PUBLIC_GOOGLE_MAPS_API_KEY (app.config.js)"
fi

# Android signing: EAS remote credentials (android/ is gitignored / prebuild)
if [[ -f mobile/eas.json ]] && grep -q 'credentialsSource.: .remote' mobile/eas.json; then
  ok "EAS production uses remote Android/iOS credentials"
else
  warn "mobile/eas.json missing remote credentials — Play may reject a debug-signed APK"
fi

# ─── 5. Production build (skipped in --fast) ─────────────
if [[ $FAST -eq 0 ]]; then
  step "5/6  Production build"

  if (cd admin && node_modules/.bin/next build) > /tmp/admin-build.log 2>&1; then
    ok "admin builds clean"
  else
    tail -50 /tmp/admin-build.log
    fail "admin build failed"
  fi
  ok "mobile production build runs via EAS — not exercised here"
else
  step "5/6  Production build  (skipped — --fast)"
fi

# ─── 6. Summary ──────────────────────────────────────────
step "6/6  Summary"
echo -e "${GREEN}${BOLD}All preflight checks passed.${NC}"
echo
echo "Next steps:"
echo "  • Bump mobile/app.json version + build numbers"
echo "  • eas build --platform ios --profile production"
echo "  • eas build --platform android --profile production"
