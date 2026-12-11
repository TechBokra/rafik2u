#!/usr/bin/env bash
# RAFIQ-14 emulator evidence (guest-mode preview APK). Emulator results are NOT physical-device certification.
set -uo pipefail
APK="$1"; PKG=com.techbokra.rafiq.dev; cd "$(dirname "$0")"; OUT="$PWD/r14-artifacts"; mkdir -p "$OUT"; RES="$OUT/r14-results.md"
export PATH="$HOME/.maestro/bin:$PATH"
echo "| Check | Result | Evidence |" > "$RES"; echo "|---|---|---|" >> "$RES"
rec() { echo "| $1 | $2 | $3 |" >> "$RES"; echo "[$2] $1 — $3"; }
flow() { maestro test --test-output-dir "$OUT/$1" "maestro/r14/$1.yaml" > "$OUT/$1.log" 2>&1; }
# Visible text on screen, top to bottom (uiautomator), one line per element.
screen_text() { adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb exec-out cat /sdcard/ui.xml | tr -d '\r' | grep -o 'text="[^"]*"' | sed 's/^text="//; s/"$//' | grep -v '^$'; }
adb install -r "$APK" >/dev/null && rec "Install preview APK" PASS "$(basename "$APK")" || { rec "Install preview APK" FAIL "adb install"; exit 1; }
adb logcat -c
if flow 20-partial-save; then rec "Partial save 1–3 accepted" PASS "flow 20"; else rec "Partial save 1–3 accepted" FAIL "flow 20 (see log)"; fi
{ echo "### Screen text right after saving 1–3"; echo '```'; screen_text; echo '```'; } > "$OUT/after-partial.md"; cat "$OUT/after-partial.md"
if grep -q "٤–٥" "$OUT/after-partial.md"; then rec "After saving 1–3 the screen names 4–5" PASS "text contains ٤–٥"; else rec "After saving 1–3 the screen names 4–5" FAIL "no ٤–٥ on screen (see after-partial.md)"; fi
if flow 21-home-after-partial; then rec "Home and progress after partial save" PASS "flow 21"; else rec "Home and progress after partial save" FAIL "flow 21"; fi
{ echo "### Progress tab after partial save"; echo '```'; screen_text; echo '```'; } > "$OUT/progress.md"; cat "$OUT/progress.md"
if flow 22-restart-progress; then rec "Progress after app restart" PASS "flow 22"; else rec "Progress after app restart" FAIL "flow 22"; fi
{ echo "### Progress tab after restart"; echo '```'; screen_text; echo '```'; } > "$OUT/progress-restart.md"; cat "$OUT/progress-restart.md"
adb logcat -c
flow 23-nav-perf; NAV=$(adb logcat -d -s ReactNativeJS:V | tr -d '\r' | grep -o '\[nav\] [a-z-]* [0-9]* ms')
echo "$NAV" > "$OUT/nav.txt"
{ echo "### Navigation timings (ms, tab press → 2nd frame after commit), $(echo "$NAV" | grep -c nav) switches"; echo '| Tab | n | median | max |'; echo '|---|---|---|---|'
  for t in mushaf progress more today; do v=$(echo "$NAV" | awk -v t="$t" '$2==t{print $3}' | sort -n); n=$(echo "$v" | grep -c .); [ "$n" -gt 0 ] || continue
    med=$(echo "$v" | awk -v n="$n" 'NR==int((n+1)/2)'); mx=$(echo "$v" | tail -1); echo "| $t | $n | $med | $mx |"; done; } > "$OUT/nav.md"; cat "$OUT/nav.md"
[ -s "$OUT/nav.txt" ] && rec "Navigation timings collected" PASS "$(grep -c nav "$OUT/nav.txt") switches" || rec "Navigation timings collected" FAIL "no [nav] lines"
cat "$RES"; ! grep -q "| FAIL |" "$RES"
