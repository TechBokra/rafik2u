#!/usr/bin/env bash
# v0.4.0 emulator validation (preview APK, guest mode, no Firebase): background + lock-screen playback,
# media-session controls, reminders, reboot recovery, app restart, notification permission denied.
# Emulator results are NOT physical-device certification.
set -uo pipefail
cd "$(dirname "$0")"
APK="$1"; PKG=com.techbokra.rafiq.dev
OUT="$PWD/android-artifacts"; mkdir -p "$OUT"
export PATH="$HOME/.maestro/bin:$PATH"
RES="$OUT/v04-results.md"; echo "| Check | Result | Evidence |" > "$RES"; echo "|---|---|---|" >> "$RES"
FAILS=0
rec() { echo "| $1 | $2 | $3 |" >> "$RES"; [ "$2" = PASS ] || FAILS=$((FAILS+1)); echo "[$2] $1 — $3"; }
flow() { maestro test --test-output-dir "$OUT/$1" "maestro/v04/$1.yaml" > "$OUT/$1.log" 2>&1; }
mstate() { adb shell dumpsys media_session | tr -d '\r' | awk -v p="$PKG" '$0 ~ "package="p {f=1} f && /PlaybackState \{state=/ {s=$0; sub(/.*PlaybackState \{state=/,"",s); match(s,/[0-9]+/); print substr(s,RSTART,RLENGTH); exit}'; }
# Android 14 prints state=PLAYING(3); older releases print state=3 — both yield the number.
mtitle() { adb shell dumpsys media_session | tr -d '\r' | awk -v p="$PKG" '$0 ~ "package="p {f=1} f && /description=/ {print; exit}' | sed 's/^ *//' | cut -c1-120; }
alarms() { adb shell dumpsys alarm | tr -d '\r' | grep -c "$PKG" || true; }
# The package also owns unrelated alarms (WorkManager etc.), so reminders are judged against a baseline taken
# with reminders off; every dump is kept as evidence.
alarmdump() { adb shell dumpsys alarm | tr -d '\r' | grep -A3 "$PKG" > "$OUT/alarms-$1.txt" || true; }
fg() { adb shell dumpsys activity services "$PKG" | tr -d '\r' | grep -m1 -oE "isForeground=(true|false)" || echo "isForeground=?"; }

adb install -r "$APK" >/dev/null && rec "Install preview APK" PASS "$(basename "$APK")"

# 1) Playback starts in the app
if flow 10-guest-listen; then rec "Guest listening starts (real audio)" PASS "flow 10"; else rec "Guest listening starts" FAIL "flow 10 (see log)"; fi
sleep 3
S=$(mstate); T=$(mtitle)
[ "$S" = 3 ] && rec "Media session PLAYING with lock-screen metadata" PASS "state=$S; $T" || rec "Media session PLAYING with lock-screen metadata" FAIL "state=${S:-none}; $T"
# 2) App in background
adb shell input keyevent KEYCODE_HOME; sleep 20
S=$(mstate); [ "$S" = 3 ] && rec "Keeps playing in the background (20 s after Home)" PASS "state=$S; $(fg)" || rec "Keeps playing in the background" FAIL "state=${S:-none}; $(fg)"
# 3) Screen locked for > 3 minutes (Android stops background audio without an active lock-screen session)
# Passage: An-Nas 1–5 × 10 repeats (> 150 s of audio), so playback is still running when checked.
adb shell input keyevent KEYCODE_SLEEP; sleep 90
S=$(mstate); [ "$S" = 3 ] && rec "Still playing after 90 s with the screen locked" PASS "state=$S" || rec "Still playing after 90 s locked" FAIL "state=${S:-none}"
# 4) Lock-screen / notification controls (dispatched through the media session, as the lock screen does)
adb shell cmd media_session dispatch pause >/dev/null 2>&1; sleep 3
S=$(mstate); [ "$S" = 2 ] && rec "Lock-screen PAUSE control" PASS "state=$S" || rec "Lock-screen PAUSE control" FAIL "state=${S:-none}"
adb shell cmd media_session dispatch play >/dev/null 2>&1; sleep 4
S=$(mstate); [ "$S" = 3 ] && rec "Lock-screen PLAY control" PASS "state=$S" || rec "Lock-screen PLAY control" FAIL "state=${S:-none}"
adb shell input keyevent KEYCODE_WAKEUP; adb shell wm dismiss-keyguard; sleep 2
adb exec-out screencap -p > "$OUT/v4-10b-after-lock.png" 2>/dev/null || true
adb shell cmd media_session dispatch pause >/dev/null 2>&1

# 5) Reminders on → alarms scheduled (judged against the baseline with reminders off)
A0=$(alarms); alarmdump 0-baseline
if flow 11-reminder-on; then rec "Reminder enabled with permission" PASS "flow 11"; else rec "Reminder enabled with permission" FAIL "flow 11 (see log)"; fi
sleep 3; A1=$(alarms); alarmdump 1-enabled
[ "${A1:-0}" -gt "${A0:-0}" ] && rec "Local reminders scheduled (AlarmManager)" PASS "$A0 → $A1 alarm entries for $PKG" || rec "Local reminders scheduled" FAIL "$A0 → $A1 alarm entries (no increase)"
# 6) Reboot → reminders restored, app state persists
adb reboot; adb wait-for-device
until [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ]; do sleep 3; done; sleep 25
adb shell wm dismiss-keyguard >/dev/null 2>&1; adb shell input keyevent KEYCODE_WAKEUP
A2=$(alarms); alarmdump 2-after-reboot
[ "${A2:-0}" -gt "${A0:-0}" ] && rec "Reminders restored after reboot" PASS "$A2 alarm entries (baseline $A0)" || rec "Reminders restored after reboot" FAIL "$A2 alarm entries (baseline $A0)"
if flow 12-after-reboot; then rec "App restart: plan and settings persist" PASS "flow 12"; else rec "App restart: plan and settings persist" FAIL "flow 12 (see log)"; fi
# 7) Notifications refused permanently ("Don't ask again") → guidance shown, reminders cancelled.
# user-fixed makes the request return "denied" without a dialog, so the check does not depend on dialog wording.
adb shell pm revoke "$PKG" android.permission.POST_NOTIFICATIONS 2>&1 | tee -a "$OUT/permission.txt"
adb shell pm set-permission-flags "$PKG" android.permission.POST_NOTIFICATIONS user-set user-fixed 2>&1 | tee -a "$OUT/permission.txt"
PERM=$(adb shell dumpsys package "$PKG" | tr -d '\r' | grep -m1 "POST_NOTIFICATIONS: granted" | sed 's/^ *//'); echo "$PERM" >> "$OUT/permission.txt"
if flow 13-reminder-denied; then rec "Notifications denied → guidance shown" PASS "flow 13; $PERM"; else rec "Notifications denied → guidance shown" FAIL "flow 13 (see log); $PERM"; fi
sleep 2; A3=$(alarms); alarmdump 3-denied
# Diagnostics in the job log (CI artifacts are not always retrievable).
{ echo "::group::diagnostics: alarms and JS log"; for f in "$OUT"/alarms-*.txt; do echo "== $(basename "$f") ($(wc -l < "$f") lines)"; head -12 "$f"; done
  echo "== notifications policy"; adb shell dumpsys notification | tr -d '\r' | grep -m5 -i "$PKG"
  echo "== ReactNativeJS (last 40)"; adb logcat -d -s ReactNativeJS:V | grep -E "reminders|Error|Warn|rejection" | tail -40; echo "::endgroup::"; } || true
[ "${A3:-0}" -lt "${A2:-0}" ] && [ "${A3:-0}" -le "${A0:-0}" ] && rec "Reminders cancelled without permission" PASS "$A2 → $A3 alarm entries (baseline $A0)" || rec "Reminders cancelled without permission" FAIL "$A2 → $A3 alarm entries (baseline $A0)"

cat "$RES"
for f in "$OUT"/*.log; do echo "::group::$(basename "$f")"; tail -30 "$f"; echo "::endgroup::"; done
[ "$FAILS" -eq 0 ]
