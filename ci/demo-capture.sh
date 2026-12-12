#!/usr/bin/env bash
# CI wrapper for the demo walkthrough: a clean status bar, real 1.0x animations and visible touches, fakewallet and
# the release APK installed, Exact opened once off camera, then e2e/demo.sh records the clips.
#
#   bash ci/demo-capture.sh <app-release.apk> <fakewallet.apk> <out-dir>
#
# Environment: SHOW_TOUCHES (1 or 0, default 1), BITRATE (bps, default 10000000), SIZE (default 1080x2400).
set -uo pipefail
APK=$(realpath "$1"); WALLET=$(realpath "$2"); OUT="$3"
cd "$(dirname "$0")/.."
mkdir -p "$OUT"
OUT=$(cd "$OUT" && pwd)
export ADB="$(command -v adb)"
APP=$(node -p "require('./app.json').expo.android.package")
export APP

adb wait-for-device
until [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; do sleep 2; done
adb shell settings put global hide_error_dialogs 1 || true
# System UI demo mode (fixed clock, full battery and signal, no notification icons) is entered by e2e/demo.sh before
# every clip. SystemUI ignores demo commands until it has seen this flag, so it is set minutes ahead of the first one.
adb shell settings put global sysui_demo_allowed 1
# Swiftshader emulators often raise a launcher ANR dialog right after boot; let the system settle, then keep
# closing system dialogs for the whole run.
close_dialogs() {
  # grep reads to the end (no -q): an early exit would end adb with SIGPIPE, which pipefail reads as no match.
  if adb shell dumpsys window 2>/dev/null | grep -iE "Application Not Responding|isn.t responding" >/dev/null; then
    adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS >/dev/null 2>&1
    echo "closed a system dialog at $(date -u +%T)" >> "$OUT/dialogs.txt"
  fi
}
sleep 25; close_dialogs
( while [ ! -f "$OUT/.done" ]; do close_dialogs; sleep 3; done ) &
WATCH=$!

# Real motion: the e2e gate turns animations off, the demo keeps every scale at 1.0x.
adb shell settings put global window_animation_scale 1.0
adb shell settings put global transition_animation_scale 1.0
adb shell settings put global animator_duration_scale 1.0
adb shell settings put system show_touches "${SHOW_TOUCHES:-1}"
# Long holds on a result must not dim or lock the screen.
adb shell settings put system screen_off_timeout 1800000
adb shell svc power stayon true

adb install -r "$WALLET" | tee "$OUT/install_wallet.txt"
adb install -r "$APK" | tee "$OUT/install_app.txt"
# Android 15 cuts an app's network about ten seconds after it leaves the foreground, and fakewallet stays in front
# longer than that while a payment is signed. Back in front, Exact's send can fail before access returns: the signed
# payment never leaves the phone and the app ends on "Not seen on chain yet". Apps on the power-save allowlist keep
# their network in the background.
adb shell dumpsys deviceidle whitelist +"$APP" | tee "$OUT/network.txt"
# Creating a bill asks for notifications on Android 13+; grant it so the prompt never covers a clip.
adb shell pm grant "$APP" android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true
# A printed bill in the gallery, for the photo picker.
adb push assets/images/sample-receipt.png /sdcard/DCIM/Camera/cafe_bill.png >/dev/null
adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE \
  -d file:///sdcard/DCIM/Camera/cafe_bill.png >/dev/null 2>&1 || true

# Warm up once off camera (first start, font and bundle load), then reopen cleanly onto Home.
adb logcat -c
adb shell am start -W -n "$APP/.MainActivity" >/dev/null
sleep 10; close_dialogs
adb shell am force-stop "$APP"
sleep 1
adb shell am start -W -n "$APP/.MainActivity" >/dev/null
sleep 6; close_dialogs
adb exec-out screencap -p > "$OUT/first_screen.png"

bash e2e/demo.sh "$OUT" 2>&1 | tee "$OUT/demo.txt"
RC=${PIPESTATUS[0]}

touch "$OUT/.done"
kill "$WATCH" 2>/dev/null || true
rm -f "$OUT/.done" "$OUT/.rec"
adb logcat -d > "$OUT/logcat.txt" 2>/dev/null || true
# Evidence for the allowlist: how often the system tore down Exact's sockets during the run (0 expected).
APP_UID=$(adb shell dumpsys package "$APP" 2>/dev/null | grep -oE 'userId=[0-9]+' | head -1 | cut -d= -f2)
echo "socket teardowns for uid ${APP_UID:-?}: $(grep -c "Destroyed live tcp sockets for uids={${APP_UID:-none}}" "$OUT/logcat.txt")" \
  | tee -a "$OUT/network.txt"
ls -la "$OUT/clips" "$OUT/keyframes" 2>/dev/null
exit "$RC"
