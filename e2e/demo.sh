#!/usr/bin/env bash
# Human-paced product walkthrough on a CI emulator, recorded as four short clips for the demo video.
# Run by ci/demo-capture.sh after it installs the release APK and fakewallet; reuses the e2e/lib.sh helpers.
#
#   bash e2e/demo.sh <out-dir>
#
# Writes clips/<clip>.mp4, keyframes/<clip>_<beat>.png, timestamps.jsonl + timestamps.json (milliseconds from the
# start of each clip's recording) and SHOT_LOG.md. Every clip stands alone: a failed step ends that clip, keeps its
# video and moves on to the next one, so a flake late in the walkthrough never costs the clips before it.
set -uo pipefail
cd "$(dirname "$0")/.."
source e2e/lib.sh

OUT="${1:-out}"
mkdir -p "$OUT/clips" "$OUT/keyframes"
OUT=$(cd "$OUT" && pwd)
: > "$OUT/timestamps.jsonl"
BITRATE="${BITRATE:-10000000}"
SIZE="${SIZE:-1080x2400}"
TAP_MS="${TAP_MS:-110}"   # a press long enough for the touch dot to show, far below the long-press delay

# App strings, as in e2e/pay.sh. test/e2e-copy.test.ts checks each one against constants/copy.ts.
TEXT_PAY_TAB='Pay'
TEXT_DEMO='Try a demo bill'
TEXT_LOOKALIKE='Try a lookalike request'
TEXT_STOP='Check the token before paying'
TEXT_LOOKALIKE_MESSAGE='This token calls itself USDC'
TEXT_EXAMPLE='Example holdings, not yours. Connect a wallet to see yours.'
TEXT_HOLDINGS='Your devnet test tokens'
TEXT_CONNECT='Connect wallet'
TEXT_FAUCET='Get test tokens'
TEXT_BEST='Best'
TEXT_TOKEN='tSKR'
TEXT_PAY='Pay 4.20 USDC with tSKR'
TEXT_PAY_PREFIX='Pay '
TEXT_PAID='Paid · verified on chain'
TEXT_PROOF='Proof'
TEXT_HOME='Back to Pay'
TEXT_RECEIPT='4.20 USDC · Devnet test'
TEXT_DEVNET='Devnet test'
TEXT_CHARGE='Charge'
TEXT_ONE_PHONE='Pay this on this phone'
TEXT_NEW_BILL='New bill'
TEXT_CURRENCY_PREFIX='Currency: '
TEXT_USD='USD'
TEXT_MORE_PEOPLE='More people'
TEXT_SPLIT_TWO='Split into 2 shares'
TEXT_SHARE_ONE='Share 1 of 2'
TEXT_SHARE_TWO='Share 2 of 2'
TEXT_ALL_SHARES='All shares'
TEXT_ALL_PAID='All 2 shares paid'
TEXT_BONK='tBONK'
TEXT_DELETE='Delete'
TEXT_SAMPLE_RECEIPT='Try a sample receipt'
TEXT_SAMPLE_TOTAL_LINE='TOTAL EUR 17.40'
TEXT_SAMPLE_TOTAL='17.40 EUR'
TEXT_SAMPLE_SHARE='8.70 EUR = '

SCHEME="${SCHEME:-$(node -p "require('./app.json').expo.scheme" 2>/dev/null)}"
HOME_TAB="content-desc=\"$TEXT_PAY_TAB\"[^>]*selected=\"true\""
TABS="content-desc=\"$TEXT_CHARGE\""   # the tab bar is on screen: Pay or Charge
open_path() { $ADB shell am start -W -a android.intent.action.VIEW -d "$SCHEME://$1" "$APP" >/dev/null 2>&1; sleep 2; }

[ -x "$ADB" ] || { echo "adb not found -- set ADB or ANDROID_HOME"; exit 1; }
SCREEN=$($ADB shell wm size | tail -1 | grep -oE '[0-9]+x[0-9]+')
W=${SCREEN%x*}; H=${SCREEN#*x}

now_ms() { date +%s%3N; }
fmt_ms() { printf '%02d:%02d.%03d' $(($1 / 60000)) $(($1 / 1000 % 60)) $(($1 % 1000)); }
lacks() { ! hasg "$1"; }
json_esc() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'; }

# ---- human-paced motion ----------------------------------------------------------------------------------------

hold() { sleep "$1"; }   # a deliberate pause for the narration to land on a result

# One unhurried drag from 72% to 34% of the screen height (or back), then a moment for the list to settle.
# The direction is the finger's: up brings in what is further down.
human_swipe() { # up|down
  local ms=$((750 + RANDOM % 101)) x=$((W * 52 / 100)) a=$((H * 72 / 100)) b=$((H * 34 / 100))
  if [ "${1:-up}" = up ]; then $ADB shell input swipe "$x" "$a" "$x" "$b" "$ms"
  else $ADB shell input swipe "$x" "$b" "$x" "$a" "$ms"; fi
  sleep 0.8
}

# Drag smoothly until the pattern is on screen. down = look further down the page.
human_scroll_find() { # pattern [down|up] [max_drags=8]
  local i finger=up
  [ "${2:-down}" = up ] && finger=down
  for ((i = 0; i < ${3:-8}; i++)); do
    snap; hasg "$1" && return 0
    human_swipe "$finger"
  done
  snap; hasg "$1"
}

# A short look at the target, one clean press at its centre, then the full 1.0x transition.
human_tap() { # pattern [pre_pause=0.6] [post_hold=1.2]
  local pat=$1 pre=${2:-0.6} post=${3:-1.2} n b x1 y1 x2 y2 x y
  for n in 1 2 3; do
    snap
    b=$(grep -- "$pat" "$SNAP" | head -1 \
      | sed -n 's/.*bounds="\[\([0-9]*\),\([0-9]*\)\]\[\([0-9]*\),\([0-9]*\)\].*/\1 \2 \3 \4/p')
    [ -n "$b" ] || return 1
    read -r x1 y1 x2 y2 <<< "$b"
    [ $((y2 - y1)) -ge 40 ] && break
    # Only a sliver shows at the edge of a scroll view: bring the row in with a short, slow drag first.
    if [ $(((y1 + y2) / 2)) -gt $((H / 2)) ]; then
      $ADB shell input swipe $((W / 2)) $((H * 60 / 100)) $((W / 2)) $((H * 42 / 100)) 600
    else
      $ADB shell input swipe $((W / 2)) $((H * 42 / 100)) $((W / 2)) $((H * 60 / 100)) 600
    fi
    sleep 0.8
  done
  x=$(((x1 + x2) / 2)); y=$(((y1 + y2) / 2))
  sleep "$pre"
  $ADB shell input swipe "$x" "$y" "$x" "$y" "$TAP_MS"
  sleep "$post"
}

find_tap() { # pattern [down|up] [pre] [post]: scroll to it (the other way as a fallback), then tap
  local other=up
  [ "${2:-down}" = up ] && other=down
  { human_scroll_find "$1" "${2:-down}" 4 || human_scroll_find "$1" "$other" 4; } && human_tap "$1" "${3:-0.6}" "${4:-1.2}"
}

# The wallet hands back to the app on its own; bring the app forward only if it did not.
back_to_app() {
  local n
  for n in 1 2 3 4 5 6; do sleep 1; in_wallet || return 0; done
  app_front
}

wallet_approve() { # fragment-id hold_s beat_clip beat_id description
  wait_for "id/$1\"" 25 || return 1
  [ -n "${3:-}" ] && beat "$3" "$4" "$5"
  hold "$2"
  human_tap 'id/btn_authorize"' 0.5 0.4 || return 1
  back_to_app
}

# What the app says when it stops waiting for the chain (copy.timeout in constants/copy.ts). Not a TEXT_ line: those
# are counted by test/e2e-copy.test.ts.
GAVE_UP='Not seen on chain yet'

# After the wallet signs: succeeds once the payment is verified on chain, fails when the app gave up on it or its own
# window (two 15 s sends, then 90 s of checks) has passed. A give-up so far always meant the signed payment never left
# the phone (ci/demo-capture.sh), so one more payment is safe; at worst it is a second devnet test payment.
paid() { wait_for "text=\"$TEXT_PAID\"\|$GAVE_UP" 130 && hasg "text=\"$TEXT_PAID\""; }

# Back to the Pay tab: its link when the screen has one, the system back key otherwise (never on a tab, where back
# would leave the app), and the deep link as a last resort.
go_home() {
  local n
  for n in 1 2 3 4; do
    snap
    if hasg "$TABS"; then
      hasg "text=\"$TEXT_DEMO\"" || hasg "$HOME_TAB" || human_tap "content-desc=\"$TEXT_PAY_TAB\"" 0.4 1.0
      return 0
    fi
    if hasg "text=\"$TEXT_HOME\""; then human_tap "text=\"$TEXT_HOME\"" 0.4 1.0; continue; fi
    $ADB shell input keyevent 4
    sleep 1.2
  done
  open_path ''
  wait_for "$TABS" 20
}

# Off camera, between clips: Home, scrolled to the top.
reset_home() {
  go_home || return 1
  $ADB shell input swipe $((W / 2)) $((H * 30 / 100)) $((W / 2)) $((H * 80 / 100)) 200
  $ADB shell input swipe $((W / 2)) $((H * 30 / 100)) $((W / 2)) $((H * 80 / 100)) 200
  sleep 1.5
}

# ---- recording ----------------------------------------------------------------------------------------------------

# Software encoders on emulators cap the frame size: keep the requested size when the encoder takes it, otherwise
# the same 9:20 shape at 720 wide, otherwise the device's own choice.
probe_recorder() {
  local s bytes
  for s in "$SIZE" 720x1600 ''; do
    $ADB shell rm -f /sdcard/demo-probe.mp4 >/dev/null 2>&1
    $ADB shell screenrecord ${s:+--size "$s"} --bit-rate "$BITRATE" --time-limit 2 /sdcard/demo-probe.mp4 \
      > "$OUT/clips/probe.log" 2>&1
    bytes=$($ADB shell stat -c %s /sdcard/demo-probe.mp4 2>/dev/null | tr -d '\r')
    if [ "${bytes:-0}" -gt 0 ] 2>/dev/null; then
      SIZE=$s
      $ADB shell rm -f /sdcard/demo-probe.mp4 >/dev/null 2>&1
      return 0
    fi
  done
  return 1
}
# Older screenrecord builds stop at 180 s. When the device refuses a longer limit, a clip is recorded in parts and
# joined afterwards.
# (Output captured first: the refusal exits non-zero, which pipefail would read as no match.)
LIMIT_CHECK=$($ADB shell screenrecord --time-limit 1800 --help 2>&1)
if grep -q 'outside acceptable range' <<< "$LIMIT_CHECK"; then SEG=178; else SEG=1800; fi

# System UI demo mode, when the device allows it (ci/demo-capture.sh does): sent again before every clip, off camera,
# so the real time or a notification icon never shows. SystemUI ignores commands until it has seen the allow flag, so
# enter until demo mode reports on, then set the bar.
sysui() { $ADB shell am broadcast -a com.android.systemui.demo -e command "$@" >/dev/null 2>&1; }
status_bar() {
  local n on=''
  [ "$($ADB shell settings get global sysui_demo_allowed 2>/dev/null | tr -d '\r')" = 1 ] || return 0
  for n in 1 2 3 4 5; do
    sysui enter
    sleep 1
    on=$($ADB shell settings get global sysui_tuner_demo_on 2>/dev/null | tr -d '\r')
    [ "$on" = 1 ] && break
  done
  sysui clock -e hhmm 0941
  sysui battery -e level 100 -e plugged false
  sysui network -e wifi show -e level 4 -e fully true
  sysui network -e mobile show -e datatype 5g -e level 4 -e fully true
  sysui notifications -e visible false
  sleep 0.5
  [ "$on" = 1 ] || echo "         (status bar: demo mode not confirmed, sysui_tuner_demo_on=${on:-unset})"
}

CLIP=''; CLIP_T0=0; REC=''
start_clip() { # name
  CLIP=$1
  : > "$OUT/.rec"
  (
    i=0
    while [ -f "$OUT/.rec" ]; do
      part="/sdcard/${CLIP}.mp4"
      [ "$i" -gt 0 ] && part="/sdcard/${CLIP}_part$i.mp4"
      $ADB shell screenrecord ${SIZE:+--size "$SIZE"} --bit-rate "$BITRATE" --time-limit "$SEG" "$part" \
        >> "$OUT/clips/${CLIP}.log" 2>&1
      i=$((i + 1))
    done
  ) &
  REC=$!
  CLIP_T0=$(now_ms)
  sleep 1.2   # the encoder's first frames
}

stop_clip() { # status
  local f parts=() duration=$(($(now_ms) - CLIP_T0)) file="clips/${CLIP}.mp4"
  rm -f "$OUT/.rec"
  $ADB shell pkill -INT screenrecord >/dev/null 2>&1
  for _ in $(seq 1 20); do kill -0 "$REC" 2>/dev/null || break; sleep 0.5; done
  kill "$REC" 2>/dev/null; wait "$REC" 2>/dev/null
  sleep 3   # the device finishes writing the moov atom after SIGINT
  for f in $($ADB shell ls /sdcard/ 2>/dev/null | tr -d '\r' | grep -E "^${CLIP}(_part[0-9]+)?\.mp4$" | sort -V); do
    $ADB pull "/sdcard/$f" "$OUT/clips/$f" >/dev/null 2>&1 && parts+=("$OUT/clips/$f")
    $ADB shell rm -f "/sdcard/$f" >/dev/null 2>&1
  done
  if [ "${#parts[@]}" -gt 1 ]; then
    if command -v ffmpeg >/dev/null 2>&1; then
      for f in "${parts[@]}"; do printf "file '%s'\n" "$f"; done > "$OUT/clips/${CLIP}.parts.txt"
      if ffmpeg -loglevel error -y -f concat -safe 0 -i "$OUT/clips/${CLIP}.parts.txt" -c copy "$OUT/clips/${CLIP}.joined.mp4"; then
        mv "$OUT/clips/${CLIP}.joined.mp4" "$OUT/clips/${CLIP}.mp4"
        rm -f "${parts[@]:1}" "$OUT/clips/${CLIP}.parts.txt"
      else file="clips/${CLIP}.mp4 + ${CLIP}_part*.mp4 (not joined)"; fi
    else file="clips/${CLIP}.mp4 + ${CLIP}_part*.mp4 (no ffmpeg to join)"; fi
  fi
  [ "${#parts[@]}" -eq 0 ] && file='(no video pulled)'
  printf '{"type":"clip","clip":"%s","status":"%s","duration_ms":%d,"file":"%s"}\n' \
    "$CLIP" "$(json_esc "$1")" "$duration" "$(json_esc "$file")" >> "$OUT/timestamps.jsonl"
}

# A story beat: its time from the clip's start, and a full-resolution keyframe of the screen at that moment.
beat() { # clip beat_id description
  local t=$(($(now_ms) - CLIP_T0))
  $ADB exec-out screencap -p > "$OUT/keyframes/${1}_${2}.png" 2>/dev/null
  printf '{"type":"beat","clip":"%s","beat":"%s","t_ms":%d,"keyframe":"keyframes/%s_%s.png","desc":"%s"}\n' \
    "$1" "$2" "$t" "$1" "$2" "$(json_esc "$3")" >> "$OUT/timestamps.jsonl"
  echo "  BEAT   $(fmt_ms "$t")  $2 -- $3"
}

STEP=''
step() { # label command...: remembers which step a clip stopped at
  STEP=$1; shift
  "$@" || { echo "         (step failed: $STEP)"; return 1; }
}

run_clip() { # name function [setup]
  local name=$1 fn=$2 setup=${3:-reset_home}
  echo "=== $name ==="
  [ "$setup" = none ] || "$setup" || echo "         (setup did not reach Home; recording anyway)"
  status_bar
  STEP=''
  start_clip "$name"
  if "$fn" "$name"; then
    ok "$name"
    stop_clip ok
  else
    beat "$name" failed "Stopped at: $STEP"
    hold 1.5
    bad "$name" "stopped at: $STEP"
    stop_clip "failed at: $STEP"
  fi
}

# ---- storyboard ---------------------------------------------------------------------------------------------------

clip_01() { # Home, read a paper receipt, split it in two
  local c=$1
  beat "$c" home "Home: what you can pay with, and three ways to try it without a wallet"
  hold 3.5
  step 'sample receipt entry' human_scroll_find "text=\"$TEXT_SAMPLE_RECEIPT\"" || return 1
  step 'open the sample receipt' human_tap "text=\"$TEXT_SAMPLE_RECEIPT\"" || return 1
  step 'total line read' wait_for "text=\"${TEXT_SAMPLE_TOTAL_LINE//./[.]}\"" 40 || return 1
  step 'amount 17.40 EUR' hasg "content-desc=\"${TEXT_SAMPLE_TOTAL//./[.]}\"" || return 1
  beat "$c" ocr_result "The receipt is read: the line TOTAL EUR 17.40 becomes the bill amount"
  hold 4.5
  step 'More people' find_tap "content-desc=\"$TEXT_MORE_PEOPLE\"" down || return 1
  step 'Split into 2 shares' find_tap "content-desc=\"$TEXT_SPLIT_TWO\"" down || return 1
  step 'shares created' wait_for "content-desc=\"$TEXT_SHARE_ONE" 25 || return 1
  step 'shares of 8.70 EUR' hasg "${TEXT_SAMPLE_SHARE//./[.]}" || return 1
  beat "$c" split_shares "Two shares of 8.70 EUR, each with its own Solana Pay request"
  hold 4.0
  step 'back to Home' go_home || return 1
  hold 1.0
}

clip_02() { # A lookalike USDC request is stopped before any payment
  local c=$1
  hold 1.2
  step 'lookalike entry' human_scroll_find "text=\"$TEXT_LOOKALIKE\"" || return 1
  step 'open the lookalike request' human_tap "text=\"$TEXT_LOOKALIKE\"" || return 1
  step 'stop message' wait_for "$TEXT_STOP" 25 || return 1
  step 'lookalike reason' hasg "$TEXT_LOOKALIKE_MESSAGE" || return 1
  step 'no pay button' lacks "text=\"$TEXT_PAY_PREFIX" || return 1
  beat "$c" lookalike_blocked "Stopped before paying: this token calls itself USDC"
  hold 3.5
  human_swipe up
  beat "$c" lookalike_detail "Further down: the check's details, and still no pay button"
  hold 3.5
  step 'back to Home' go_home || return 1
  hold 1.0
}

clip_03() { # Demo bill: ranked tokens, wallet connect, test tokens, pay exactly 4.20 USDC with tSKR
  local c=$1 n found=0
  hold 1.2
  step 'demo bill entry' human_scroll_find "text=\"$TEXT_DEMO\"" || return 1
  step 'open the demo bill' human_tap "text=\"$TEXT_DEMO\"" || return 1
  step 'example holdings' wait_for "$TEXT_EXAMPLE" 25 || return 1
  step 'ranked examples' human_scroll_find "text=\"$TEXT_BEST\"" down 4 || return 1
  beat "$c" ranked_examples "Example holdings ranked for this bill, Best first"
  hold 3.5
  step 'Connect wallet' find_tap "text=\"$TEXT_CONNECT\"" down 0.6 0.5 || return 1
  step 'authorize in the wallet' wallet_approve authorize 2.2 "$c" mwa_authorize "The wallet asks to connect" || return 1
  step 'Get test tokens' find_tap "text=\"$TEXT_FAUCET\"" down || return 1
  # The faucet and the re-ranking take a few seconds: wait in place first, then look up and down calmly.
  wait_for "content-desc=\"$TEXT_TOKEN" 10 && found=1
  for n in 1 2 3 4 5; do
    [ "$found" -eq 1 ] && break
    if human_scroll_find "content-desc=\"$TEXT_TOKEN" up 3 || human_scroll_find "content-desc=\"$TEXT_TOKEN" down 3; then
      found=1; break
    fi
    wait_for "content-desc=\"$TEXT_TOKEN" 6 && found=1
  done
  step 'tSKR in the wallet tokens' [ "$found" -eq 1 ] || return 1
  beat "$c" ranked_wallet_tokens "The wallet's own tokens, ranked: Best first, tSKR among them"
  hold 4.0
  step 'choose tSKR' human_tap "content-desc=\"$TEXT_TOKEN" 0.6 1.5 || return 1
  step 'pay button' find_tap "text=\"$TEXT_PAY\"" down 0.6 0.4 || return 1
  step 'sign in the wallet' wallet_approve sign_payloads 2.2 "$c" mwa_sign "The wallet asks to sign the payment" || return 1
  if ! paid; then
    # Once only: open the bill again (a fresh reference) and pay it with tSKR.
    step 'verified on chain' hasg "$GAVE_UP" || return 1
    echo '         (payment never sent: paying again)'
    beat "$c" pay_again "Not sent the first time: the same bill again, paid with tSKR"
    step 'back to Home' go_home || return 1
    step 'demo bill again' find_tap "text=\"$TEXT_DEMO\"" down || return 1
    step 'wallet tokens again' wait_for "$TEXT_HOLDINGS" 25 || return 1
    step 'choose tSKR again' find_tap "content-desc=\"$TEXT_TOKEN" down 0.6 1.5 || return 1
    step 'pay button again' find_tap "text=\"$TEXT_PAY\"" down 0.6 0.4 || return 1
    step 'sign again' wallet_approve sign_payloads 1.2 || return 1
    step 'verified on chain' paid || return 1
  fi
  PAID_DEMO=1
  beat "$c" paid_verified "Paid · verified on chain: 4.20 USDC reached the payee"
  hold 5.5
}

pay_share() { # row label, token symbol
  local row=$1 symbol=$2 label try
  find_tap "content-desc=\"$row" down || return 1
  for try in 1 2; do
    find_tap "content-desc=\"$TEXT_ONE_PHONE\"" down || return 1
    wait_for "$TEXT_HOLDINGS" 25 || return 1
    find_tap "content-desc=\"$symbol" down 0.6 1.0 || return 1
    snap
    label=$(grep -oE "content-desc=\"${TEXT_PAY_PREFIX}[0-9]+([.][0-9]+)? USDC with ${symbol}\"" "$SNAP" | head -1 \
      | sed 's/^content-desc="//; s/"$//')
    [ -n "$label" ] || return 1
    find_tap "text=\"${label//./[.]}\"" down 0.5 0.4 || return 1
    wallet_approve sign_payloads 1.8 || return 1
    paid && break
    # Never sent, as in clip 03: back to this share and pay it once more.
    [ "$try" = 1 ] && hasg "$GAVE_UP" || return 1
    echo "         ($symbol share never sent: paying again)"
    $ADB shell input keyevent 4
    sleep 1.2
  done
  hold 1.5
  $ADB shell input keyevent 4
  sleep 1.2
  find_tap "content-desc=\"$TEXT_ALL_SHARES\"" down 0.4 1.0
}

clip_04() { # Proof (when clip 03 paid), then a 3.00 bill split in two and paid with two tokens, then a restart
  local c=$1 key
  if [ "$PAID_DEMO" -eq 1 ]; then
    snap
    if hasg "text=\"$TEXT_PROOF\"" || human_scroll_find "text=\"$TEXT_PROOF\"" down 3; then
      step 'open Proof' human_tap "text=\"$TEXT_PROOF\"" || return 1
    else
      # The walkthrough did not end on the receipt: reach Proof from the tab bar instead.
      step 'Home' go_home || return 1
      step 'Proof tab' human_tap "content-desc=\"$TEXT_PROOF\"" || return 1
    fi
    step 'receipt in Proof' wait_for "$TEXT_RECEIPT" 20 || return 1
    beat "$c" proof_receipt "Proof: the verified 4.20 USDC receipt, kept on the phone"
    hold 4.0
  fi
  step 'Home' go_home || return 1
  step 'Charge tab' human_tap "content-desc=\"$TEXT_CHARGE\"" || return 1
  step 'Charge keypad' wait_for "content-desc=\"$TEXT_CURRENCY_PREFIX" 20 || return 1
  if hasg "content-desc=\"$TEXT_NEW_BILL\""; then
    step 'New bill' human_tap "content-desc=\"$TEXT_NEW_BILL\"" || return 1
    for key in 1 2 3 4; do human_tap "content-desc=\"$TEXT_DELETE\"" 0.2 0.3 || break; done
  fi
  snap
  if ! hasg "content-desc=\"${TEXT_CURRENCY_PREFIX}${TEXT_USD}\""; then
    step 'currency picker' human_tap "content-desc=\"$TEXT_CURRENCY_PREFIX" || return 1
    step 'USD' find_tap "text=\"$TEXT_USD\"" down || return 1
  fi
  step 'key 3' find_tap 'content-desc="3"' down 0.4 0.5 || return 1
  for key in '\.' 0 0; do
    step "key $key" find_tap "content-desc=\"$key\"" down 0.3 0.5 || return 1
  done
  beat "$c" bill_amount "A 3.00 USD bill typed on the Charge keypad"
  hold 1.5
  step 'More people' find_tap "content-desc=\"$TEXT_MORE_PEOPLE\"" up || return 1
  step 'Split into 2 shares' find_tap "content-desc=\"$TEXT_SPLIT_TWO\"" down || return 1
  step 'shares created' wait_for "content-desc=\"$TEXT_SHARE_ONE" 25 || return 1
  beat "$c" split_created "Two shares of 1.50 USD, each its own Solana Pay request"
  hold 2.5
  step 'share 1 with tSKR' pay_share "$TEXT_SHARE_ONE" "$TEXT_TOKEN" || return 1
  step 'share 2 with tBONK' pay_share "$TEXT_SHARE_TWO" "$TEXT_BONK" || return 1
  human_scroll_find "$TEXT_ALL_PAID" up 4 || true
  step 'all shares paid' wait_for "$TEXT_ALL_PAID" 90 || return 1
  beat "$c" all_shares_paid "All 2 shares paid, each one verified on chain"
  hold 4.5
  $ADB shell am force-stop "$APP"
  sleep 1.5
  open_path 'proof'
  step 'receipts after restart' wait_for " USDC · $TEXT_DEVNET" 25 || return 1
  beat "$c" proof_after_restart "After a full restart, Proof still lists every receipt"
  hold 4.5
}

# ---- run ----------------------------------------------------------------------------------------------------------

echo '=== demo walkthrough ==='
if probe_recorder; then echo "  recording at ${SIZE:-device default}, $BITRATE bps, parts of ${SEG}s at most"
else echo '  screenrecord did not start on this device'; exit 1; fi
STARTED=$(date -u +%Y-%m-%dT%H:%M:%SZ)

run_clip clip_01_home_ocr_split clip_01
run_clip clip_02_lookalike_stop clip_02
PAID_DEMO=0   # set by clip_03 once its payment is verified
run_clip clip_03_exactout_mwa_pay clip_03
# Clip 04 opens on clip 03's receipt; without one it still records the split, from Home, set up off camera.
if [ "$PAID_DEMO" -eq 1 ]; then run_clip clip_04_split_proof_restart clip_04 none
else run_clip clip_04_split_proof_restart clip_04; fi

DEVICE=$($ADB shell getprop ro.product.model 2>/dev/null | tr -d '\r')
SDK=$($ADB shell getprop ro.build.version.sdk 2>/dev/null | tr -d '\r')
node - "$OUT" "$STARTED" "${DEVICE:-emulator} (API ${SDK:-?})" "${SIZE:-device default}" "$BITRATE" <<'JS'
const fs = require('fs')
const path = require('path')
const [out, started, device, size, bitrate] = process.argv.slice(2)
const rows = fs.readFileSync(path.join(out, 'timestamps.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
fs.writeFileSync(path.join(out, 'timestamps.json'), JSON.stringify(rows, null, 2) + '\n')
const time = (ms) => `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`
const clips = rows.filter((r) => r.type === 'clip')
const lines = [
  '# Demo capture: shot log',
  '',
  `Recorded ${started} on ${device}: ${size} at ${bitrate} bps, animations at 1.0x.`,
  'Times run from the start of each clip\'s recording (within about half a second of the first frame).',
  '',
  '| Clip | Status | Length | File |',
  '| ---- | ------ | ------ | ---- |',
  ...clips.map((c) => `| ${c.clip} | ${c.status} | ${time(c.duration_ms)} | ${c.file} |`),
]
for (const c of clips) {
  lines.push('', `## ${c.clip}`, '', '| Time | Beat | Keyframe | On screen |', '| ---- | ---- | -------- | --------- |')
  for (const b of rows.filter((r) => r.type === 'beat' && r.clip === c.clip))
    lines.push(`| ${time(b.t_ms)} | ${b.beat} | ${b.keyframe} | ${b.desc.replace(/\|/g, '\\|')} |`)
}
fs.writeFileSync(path.join(out, 'SHOT_LOG.md'), lines.join('\n') + '\n')
JS

echo "=== $PASS clips complete, $FAIL stopped early ==="
exit "$FAIL"
