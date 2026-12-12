#!/usr/bin/env bash
# CI wrapper: install wallet + release APK on a clean emulator, record the screen, run the
# template's fakewallet E2E (connect, sign message, sign in, failures), collect evidence.
set -uo pipefail
APK="$1"; WALLET="$2"; OUT="$3"
mkdir -p "$OUT/shots" "$OUT/named"
export SHOTS_DIR="$OUT/named"   # e2e/lib.sh saves the screen at every PASS/FAIL
export ADB="$(command -v adb)"
APP=$(node -p "require('./app.json').expo.android.package")
export APP
T0=$(date +%s)

adb wait-for-device
until [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; do sleep 2; done
adb shell settings put global hide_error_dialogs 1 || true
# Swiftshader emulators often raise a launcher ANR dialog right after boot; it covers the app and
# blocks uiautomator. Let the system settle, then keep closing system dialogs for the whole run.
close_dialogs() {
  if adb shell dumpsys window 2>/dev/null | grep -qiE "Application Not Responding|isn.t responding"; then
    adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS >/dev/null 2>&1
    echo "closed a system dialog at $(date -u +%T)" >> "$OUT/dialogs.txt"
  fi
}
sleep 25; close_dialogs
( while [ ! -f "$OUT/.done" ]; do close_dialogs; sleep 3; done ) &
WATCH=$!
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
adb install -r "$WALLET" | tee "$OUT/install_wallet.txt"
adb install -r "$APK"    | tee "$OUT/install_app.txt"
T_INSTALL=$(date +%s)

# screen recording in <=170 s segments, in the background
touch "$OUT/.rec"
( i=0; while [ -f "$OUT/.rec" ]; do
    adb shell screenrecord --time-limit 170 --bit-rate 4000000 /sdcard/rec_$i.mp4
    i=$((i+1)); done ) &
REC=$!
# periodic screenshots
( n=0; while [ -f "$OUT/.rec" ] && [ $n -lt 240 ]; do
    adb exec-out screencap -p > "$OUT/shots/$(printf %03d $n).png" 2>/dev/null
    n=$((n+1)); sleep 3; done ) &
SHOTS=$!

adb logcat -c
adb shell am start -n "$APP/.MainActivity"
sleep 8; close_dialogs; sleep 2
adb exec-out screencap -p > "$OUT/first_screen.png"
T_FIRST=$(date +%s)

RC=0
# Product flow first (fresh app, no wallet yet), when the app has it.
if [ -f e2e/pay.sh ]; then
  bash e2e/pay.sh 2>&1 | tee "$OUT/pay.txt"
  RC=$((RC + PIPESTATUS[0]))
  T_PAY=$(date +%s)
fi
# Template wallet flows: on the template home screen, or on /wallet once Pay is the home screen.
if [ -f app/wallet.tsx ]; then
  SCHEME=$(node -p "require('./app.json').expo.scheme")
  adb shell am start -a android.intent.action.VIEW -d "$SCHEME://wallet" "$APP" >/dev/null
  sleep 4; close_dialogs
fi
bash e2e/fakewallet.sh 2>&1 | tee "$OUT/e2e.txt"
RC=$((RC + PIPESTATUS[0]))
T_END=$(date +%s)

rm -f "$OUT/.rec"; touch "$OUT/.done"
sleep 2
adb shell pkill -INT screenrecord || true
sleep 4
kill $SHOTS $WATCH 2>/dev/null || true
wait $REC 2>/dev/null || true
for f in $(adb shell ls /sdcard/ 2>/dev/null | tr -d '\r' | grep '^rec_.*mp4$'); do adb pull "/sdcard/$f" "$OUT/$f" >/dev/null; done
adb logcat -d > "$OUT/logcat.txt" 2>/dev/null || true
adb shell uiautomator dump /sdcard/final.xml >/dev/null 2>&1; adb pull /sdcard/final.xml "$OUT/final.xml" >/dev/null 2>&1 || true
cat > "$OUT/timing.txt" <<T
install_s=$((T_INSTALL-T0))
launch_to_screen_s=$((T_FIRST-T_INSTALL))
pay_s=$(( ${T_PAY:-$T_FIRST} - T_FIRST ))
e2e_s=$((T_END-T_FIRST))
total_s=$((T_END-T0))
rc=$RC
T
cat "$OUT/timing.txt"
cat "$OUT"/pay.txt "$OUT"/e2e.txt 2>/dev/null | grep -E "PASS|FAIL" | tail -30
exit $RC
