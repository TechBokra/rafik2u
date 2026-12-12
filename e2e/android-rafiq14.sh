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
if [ "${R14_EXPECT_FIX:-0}" = 1 ]; then
  grep -q "حُفظ: الناس ١–٣" "$OUT/after-partial.md" && grep -q "المتبقي من ورد اليوم: الناس ٤–٥" "$OUT/after-partial.md" \
    && rec "Saved range and remaining range are both stated" PASS "«حُفظ: الناس ١–٣» + «المتبقي من ورد اليوم: الناس ٤–٥»" \
    || rec "Saved range and remaining range are both stated" FAIL "see after-partial.md"
  grep -c "الناس ١–٣" "$OUT/after-partial.md" | grep -q . ; grep -q "^الجديد: الناس ١" "$OUT/after-partial.md" \
    && rec "1–3 is not offered again" FAIL "1–3 shown as new" || rec "1–3 is not offered again" PASS "no new 1–3 card"
fi
if flow 21-home-after-partial; then rec "Home and progress after partial save" PASS "flow 21"; else rec "Home and progress after partial save" FAIL "flow 21"; fi
{ echo "### Progress tab after partial save"; echo '```'; screen_text; echo '```'; } > "$OUT/progress.md"; cat "$OUT/progress.md"
if [ "${R14_EXPECT_FIX:-0}" = 1 ]; then
  grep -q "التقدّم والمراجعة" "$OUT/progress.md" && grep -q "آية محفوظة" "$OUT/progress.md" \
    && rec "Progress screen titled and counts ayahs" PASS "«التقدّم والمراجعة», «آية محفوظة»" || rec "Progress screen titled and counts ayahs" FAIL "see progress.md"
  grep -q "^٣$" "$OUT/progress.md" && rec "Ayahs memorized shown as ٣" PASS "٣" || rec "Ayahs memorized shown as ٣" FAIL "see progress.md"
fi
if flow 22-restart-progress; then rec "Progress after app restart" PASS "flow 22"; else rec "Progress after app restart" FAIL "flow 22"; fi
{ echo "### Progress tab after restart"; echo '```'; screen_text; echo '```'; } > "$OUT/progress-restart.md"; cat "$OUT/progress-restart.md"
# Progress survives a restart: the 3 memorized ayahs are still counted (0.3.4 headline), or An-Nas ٣/٦ in the list (0.3.3).
if grep -q "آية محفوظة" "$OUT/progress-restart.md"; then grep -q "^٣$" "$OUT/progress-restart.md" && rec "3 memorized ayahs still shown after restart" PASS "«٣ آية محفوظة»" || rec "3 memorized ayahs still shown after restart" FAIL "see progress-restart.md"
else grep -q "٣/٦" "$OUT/progress-restart.md" && rec "An-Nas 3/6 still shown after restart" PASS "٣/٦" || rec "An-Nas 3/6 still shown after restart" FAIL "see progress-restart.md"; fi
adb logcat -c
flow 23-nav-perf; NAV=$(adb logcat -d -s ReactNativeJS:V | tr -d '\r' | grep -o '\[nav\] [a-z-]* [0-9]* ms')
echo "$NAV" > "$OUT/nav.txt"
{ echo "### Navigation timings (ms, tab press → 2nd frame after commit), $(echo "$NAV" | grep -c nav) switches"; echo '| Tab | n | first visit | median of later visits | max |'; echo '|---|---|---|---|---|'
  for t in mushaf progress more today; do all=$(echo "$NAV" | awk -v t="$t" '$2==t{print $3}'); n=$(echo "$all" | grep -c .); [ "$n" -gt 1 ] || continue
    first=$(echo "$all" | head -1); v=$(echo "$all" | tail -n +2 | sort -n); m=$(echo "$v" | grep -c .)
    med=$(echo "$v" | awk -v n="$m" 'NR==int((n+1)/2)'); mx=$(echo "$all" | sort -n | tail -1); echo "| $t | $n | $first | $med | $mx |"; done; } > "$OUT/nav.md"; cat "$OUT/nav.md"
[ -s "$OUT/nav.txt" ] && rec "Navigation timings collected" PASS "$(grep -c nav "$OUT/nav.txt") switches" || rec "Navigation timings collected" FAIL "no [nav] lines"
cat "$RES"; ! grep -q "| FAIL |" "$RES"
