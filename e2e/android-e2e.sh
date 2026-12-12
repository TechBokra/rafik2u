#!/usr/bin/env bash
# Runs inside the Android emulator job. Synthetic account; credentials generated per run.
set -euo pipefail
cd "$(dirname "$0")"
APK="$1"
OUT="$PWD/android-artifacts"; mkdir -p "$OUT"
# Screenshots are written to the working directory; collect them even when a flow fails.
dump_screen() { echo '--- visible texts on failure ---'; maestro hierarchy 2>/dev/null | grep -oE '"(text|accessibilityText|resource-id)" *: *"[^"]+"' | sed 's/^"//' | head -120 || true; }
collect() { [ "${FLOW_OK:-0}" = 1 ] || dump_screen; cp -f ./maestro/*.png "$OUT/" 2>/dev/null || true; cp -f ./*.png "$OUT/" 2>/dev/null || true; find "$OUT" -mindepth 2 -name '*.png' -exec cp -f {} "$OUT/" \; 2>/dev/null || true; adb exec-out screencap -p > "$OUT/zz-last-screen.png" 2>/dev/null || true; }
trap collect EXIT
adb install -r "$APK"
export PATH="$HOME/.maestro/bin:$PATH"
maestro test --env E2E_EMAIL="$E2E_EMAIL" --env E2E_PASSWORD="$E2E_PASSWORD" --test-output-dir "$OUT/flow1" maestro/01-signup-plan-session.yaml
E2E_PHASE=android-check npx vitest run --reporter=verbose && cp results.json "$OUT/results-android-check.json"
maestro test --env E2E_EMAIL="$E2E_EMAIL" --env E2E_PASSWORD="$E2E_PASSWORD" --test-output-dir "$OUT/flow2" maestro/02-after-web-change.yaml
E2E_PHASE=android-check-2 npx vitest run --reporter=verbose && cp results.json "$OUT/results-android-check-2.json"
maestro test --test-output-dir "$OUT/flow3" maestro/03-partial-extra.yaml
maestro test --test-output-dir "$OUT/flow4-exact" maestro/04-exact-ward.yaml
FLOW_OK=1
