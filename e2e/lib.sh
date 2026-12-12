#!/usr/bin/env bash
# Shared emulator helpers. Source after changing to the repository root.
ADB="${ADB:-${ANDROID_HOME:-$HOME/Library/Android/sdk}/platform-tools/adb}"
# Read from app.json so a renamed project keeps working. Override with APP=... to point elsewhere.
APP="${APP:-$(node -p "require('./app.json').expo.android.package" 2>/dev/null)}"
FW=com.solana.mobilewalletadapter.fakewallet
SNAP="${TMPDIR:-/tmp}/e2e-uisnap.xml"
PASS=0; FAIL=0; FAILED=()

snap() {
  $ADB shell uiautomator dump /sdcard/e2e-ui.xml >/dev/null 2>&1
  $ADB shell cat /sdcard/e2e-ui.xml 2>/dev/null | tr '<' '\n<' > "$SNAP"
}
hasg()      { grep -q -- "$1" "$SNAP"; }
in_wallet() { $ADB shell dumpsys activity activities 2>/dev/null \
                | grep -oE 'topResumedActivity=[^}]*' | grep -q "$FW/"; }
app_front() { $ADB shell am start -n "$APP/.MainActivity" >/dev/null 2>&1; sleep 2; }

rn_err()    { grep -oE 'text="[^"]*(Uncaught|Unhandled)[^"]*"' "$SNAP" | head -1; }
rn_err_id() { grep -oE 'Uncaught \(in promise, id: [0-9]+' "$SNAP" | grep -oE '[0-9]+$' | tail -1; }
rn_err_new() { local now; now=$(rn_err_id); [ -n "$now" ] && [ "$now" != "${1:-}" ] && rn_err; }

wait_for() {  # pattern [timeout_s]
  local end=$(( SECONDS + ${2:-20} ))
  while [ "$SECONDS" -lt "$end" ]; do
    snap; hasg "$1" && return 0
    sleep 1
  done
  return 1
}

tap() {  # pattern
  local c x y top bottom size w h n
  for n in 1 2 3; do
    snap
    c=$(grep -- "$1" "$SNAP" | head -1 \
        | sed -n 's/.*bounds="\[\([0-9]*\),\([0-9]*\)\]\[\([0-9]*\),\([0-9]*\)\].*/\1 \2 \3 \4/p')
    [ -z "$c" ] && return 1
    x=$(echo "$c" | awk '{print int(($1+$3)/2)}')
    y=$(echo "$c" | awk '{print int(($2+$4)/2)}')
    top=$(echo "$c" | awk '{print $2}'); bottom=$(echo "$c" | awk '{print $4}')
    # A row at the edge of a scroll view is in the dump with only a few visible pixels (e.g. just above a
    # footer), and a tap on that sliver lands on the footer. Scroll it on screen first.
    [ $((bottom - top)) -ge 40 ] && break
    size=$($ADB shell wm size | tail -1 | grep -oE '[0-9]+x[0-9]+')
    w=${size%x*}; h=${size#*x}
    if [ "$y" -gt $((h/2)) ]; then $ADB shell input swipe $((w/2)) $((h*60/100)) $((w/2)) $((h*35/100)) 400
    else $ADB shell input swipe $((w/2)) $((h*35/100)) $((w/2)) $((h*60/100)) 400; fi
    sleep 1
  done
  $ADB shell input tap "$x" "$y"
}

# With SHOTS_DIR set (CI), every step result also saves the screen at that moment: for the README, the store
# listing and for reading a failure.
shot() { [ -n "${SHOTS_DIR:-}" ] && mkdir -p "$SHOTS_DIR" && $ADB exec-out screencap -p > "$SHOTS_DIR/$(printf '%s' "$1" | tr -c 'A-Za-z0-9.' '_' | cut -c1-48).png" 2>/dev/null; return 0; }
ok()  { echo "  PASS   $1"; PASS=$((PASS+1)); shot "pass_$1"; }
bad() { echo "  FAIL   $1 -- $2"; FAIL=$((FAIL+1)); FAILED+=("$1"); shot "fail_$1"; }

CONNECTED='text="Connected to fakewallet account 0"'
DISCONNECTED='text="SIGN IN AND CONNECT"'

# Seeker Connect draws its own error card over the app after a failed wallet flow. It is the
# failure the user sees, and it has to be closed before the screen underneath can be read. The
# card's title is the one node that carries the same string as both text and content-desc, which
# keeps the message apart from the app's own text in the same dump.
sc_card()  { hasg 'content-desc="Solana Mobile"' && hasg 'text="Close"'; }
sc_card_text() {
  local t
  grep -oE 'content-desc="[^"]+"' "$SNAP" | sed 's/content-desc=//' | grep -v '"Close"\|"Solana Mobile"' \
    | while read -r t; do if hasg "text=$t"; then echo "text=$t"; break; fi; done
}
sc_close() { tap 'text="Close"' >/dev/null 2>&1; sleep 2; }

ensure_disconnected() {
  app_front
  for _ in 1 2 3 4; do
    snap
    if sc_card;                  then sc_close; continue; fi
    if hasg "$DISCONNECTED" && ! hasg "$CONNECTED"; then return 0; fi
    if in_wallet;                then tap 'id/btn_decline"'   >/dev/null 2>&1; sleep 2; app_front; continue; fi
    if hasg 'text="DISCONNECT"'; then tap 'text="DISCONNECT"' >/dev/null 2>&1; sleep 3; app_front; continue; fi
    sleep 2
  done
  snap; hasg "$DISCONNECTED" && ! hasg "$CONNECTED"
}

# Trigger an app action and answer the wallet. Fails when the wallet never appears, so a handoff
# that silently did not happen cannot pass.
drive() {  # <app-button-text> <wallet-fragment-id> <wallet-button-id>
  tap "text=\"$1\"" || { echo "         (app button not found: $1)"; return 1; }
  wait_for "id/$2\"" 25 || { echo "         (wallet never reached fragment: $2)"; return 2; }
  tap "id/$3\"" || { echo "         (wallet button not found: $3)"; return 3; }
  sleep 3; app_front
}

