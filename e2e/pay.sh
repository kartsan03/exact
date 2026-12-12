#!/usr/bin/env bash
# Product payment flow on a CI emulator with the official fakewallet.
# Requires a fresh app install (or cleared data), the live API, and a working devnet desk.
set -uo pipefail
cd "$(dirname "$0")/.."
source e2e/lib.sh

# App strings are mirrored in constants/copy.ts and checked by the unit suite.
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
TEXT_DECLINED='You declined in the wallet. Nothing was sent.'
TEXT_RECEIPT='4.20 USDC · Devnet test'
TEXT_CHARGE='Charge'
TEXT_SHOW_QR='Show QR'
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
open_path() { $ADB shell am start -W -a android.intent.action.VIEW -d "$SCHEME://$1" "$APP" >/dev/null 2>&1; sleep 2; }
scroll_find() { # pattern [up|down]
  local n size w h x y1 y2
  size=$($ADB shell wm size | tail -1 | grep -oE '[0-9]+x[0-9]+')
  w=${size%x*}; h=${size#*x}; x=$((w/2)); y1=$((h*78/100)); y2=$((h*30/100))
  if [ "${2:-down}" = up ]; then local swap=$y1; y1=$y2; y2=$swap; fi
  for n in 1 2 3 4 5 6 7 8; do
    snap; hasg "$1" && return 0
    $ADB shell input swipe "$x" "$y1" "$x" "$y2" 350
    sleep 1
  done
  snap; hasg "$1"
}
back_home() {
  if scroll_find "text=\"$TEXT_HOME\""; then tap "text=\"$TEXT_HOME\""; else open_path ''; fi
  wait_for "text=\"$TEXT_DEMO\"" 20
}

[ -x "$ADB" ] || { echo "adb not found -- set ADB or ANDROID_HOME"; exit 1; }
echo '=== payment flow ==='
open_path ''
if wait_for "text=\"$TEXT_DEMO\"" 25; then ok '1. home shows the demo bill'; else bad '1. home' 'demo entry missing'; fi

if tap "text=\"$TEXT_LOOKALIKE\"" && wait_for "$TEXT_STOP" 25; then
  snap
  if hasg "$TEXT_LOOKALIKE_MESSAGE" && ! hasg "text=\"$TEXT_PAY_PREFIX"; then ok '2. lookalike stops before payment'; else bad '2. lookalike' 'stop message missing or pay button present'; fi
else bad '2. lookalike' 'request did not load'; fi
back_home >/dev/null || true

if tap "text=\"$TEXT_DEMO\"" && wait_for "$TEXT_EXAMPLE" 25 && scroll_find "text=\"$TEXT_BEST\"" && scroll_find "text=\"$TEXT_CONNECT\""; then
  ok '3. demo shows ranked examples and connect'
else bad '3. demo' 'examples, Best or Connect wallet missing'; fi

if drive "$TEXT_CONNECT" authorize btn_authorize && scroll_find "text=\"$TEXT_FAUCET\""; then
  ok '4. connect in fakewallet'
else bad '4. connect' 'authorization failed or empty devnet holdings missing'; fi

if tap "text=\"$TEXT_FAUCET\""; then
  # Re-analysis can take longer than a quote; no wallet interaction is needed for the faucet.
  TOKENS_READY=0
  for _ in 1 2 3; do
    if scroll_find "$TEXT_TOKEN" up || scroll_find "$TEXT_TOKEN"; then TOKENS_READY=1; break; fi
    sleep 2
  done
  if [ "$TOKENS_READY" -eq 1 ]; then ok '5. test tokens show tSKR'; else bad '5. faucet' 'tSKR did not appear'; fi
else bad '5. faucet' 'Get test tokens missing'; fi

if scroll_find "content-desc=\"$TEXT_TOKEN" up && tap "content-desc=\"$TEXT_TOKEN" && drive "$TEXT_PAY" sign_payloads btn_authorize && wait_for "text=\"$TEXT_PAID\"" 90; then
  ok '6. approved payment is verified on chain'
else bad '6. payment' 'signature or confirmation did not complete'; fi

if scroll_find "text=\"$TEXT_PROOF\"" && tap "text=\"$TEXT_PROOF\"" && wait_for "$TEXT_RECEIPT" 20; then
  ok '7. receipt appears in Proof'
else bad '7. Proof' 'receipt missing'; fi

if $ADB shell am force-stop "$APP" && open_path 'proof' && wait_for "$TEXT_RECEIPT" 25; then
  ok '7b. receipt survives an app restart'
else bad '7b. restart' 'saved receipt missing after reopening Proof'; fi
back_home >/dev/null || true

if tap "text=\"$TEXT_DEMO\"" && wait_for "$TEXT_HOLDINGS" 25 && scroll_find "content-desc=\"$TEXT_TOKEN" && tap "content-desc=\"$TEXT_TOKEN"; then
  snap; DECLINE_BASE=$(rn_err_id)
  if drive "$TEXT_PAY" sign_payloads btn_decline; then
    snap
    if sc_card; then sc_close; fi
    if wait_for "$TEXT_DECLINED" 15 && ! hasg "$TEXT_PAID" && [ -z "$(rn_err_new "$DECLINE_BASE")" ]; then
      ok '8. declined payment is handled'
    else bad '8. decline' 'missing decline message, false success, or unhandled error'; fi
  else bad '8. decline' 'wallet flow did not run'; fi
else bad '8. decline' 'second demo did not load'; fi

back_home >/dev/null || true
# Keep the notification permission prompt from covering the first Charge QR on Android 13+.
$ADB shell pm grant "$APP" android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true
CHARGE_PAID=0
if tap "content-desc=\"$TEXT_CHARGE\"" &&
  wait_for "content-desc=\"$TEXT_CURRENCY_PREFIX" 20 &&
  tap "content-desc=\"$TEXT_CURRENCY_PREFIX" &&
  scroll_find "text=\"$TEXT_USD\"" && tap "text=\"$TEXT_USD\"" &&
  scroll_find 'content-desc="1"' && tap 'content-desc="1"' &&
  scroll_find 'content-desc="\."' && tap 'content-desc="\."' &&
  tap 'content-desc="0"' && tap 'content-desc="0"' &&
  scroll_find "content-desc=\"$TEXT_SHOW_QR\"" && tap "content-desc=\"$TEXT_SHOW_QR\"" &&
  scroll_find "content-desc=\"$TEXT_ONE_PHONE\"" && tap "content-desc=\"$TEXT_ONE_PHONE\"" &&
  wait_for "$TEXT_HOLDINGS" 25 &&
  scroll_find "content-desc=\"$TEXT_TOKEN" && tap "content-desc=\"$TEXT_TOKEN"; then
  # Charge uses a live quote, so read the pay button's full label instead of fixing a USDC amount.
  snap
  CHARGE_PAY=$(grep -oE "content-desc=\"${TEXT_PAY_PREFIX}[0-9]+([.][0-9]+)? USDC with ${TEXT_TOKEN}\"" "$SNAP" | head -1 | sed 's/^content-desc="//; s/"$//')
  if [ -n "$CHARGE_PAY" ] && drive "$CHARGE_PAY" sign_payloads btn_authorize && wait_for "text=\"$TEXT_PAID\"" 90; then
    CHARGE_PAID=1
    ok '9. one-phone Charge payment has a verified receipt'
  else bad '9. one-phone payment' 'signature or receipt confirmation did not complete'; fi
else bad '9. one-phone payment' 'Charge keypad, QR or tSKR option missing'; fi

if [ "$CHARGE_PAID" -eq 1 ] && $ADB shell input keyevent 4 && wait_for "content-desc=\"$TEXT_NEW_BILL\"" 20 && wait_for "text=\"$TEXT_PAID\"" 90; then
  ok '10. Charge finds the payment and shows its paid state'
else bad '10. Charge confirmation' 'Charge did not show a confirmed payment'; fi

pay_share() { # row label, token symbol
  local row=$1 symbol=$2 pay_label
  scroll_find "content-desc=\"$row" && tap "content-desc=\"$row" &&
    scroll_find "content-desc=\"$TEXT_ONE_PHONE\"" && tap "content-desc=\"$TEXT_ONE_PHONE\"" &&
    wait_for "$TEXT_HOLDINGS" 25 &&
    scroll_find "content-desc=\"$symbol" && tap "content-desc=\"$symbol" || return 1
  snap
  pay_label=$(grep -oE "content-desc=\"${TEXT_PAY_PREFIX}[0-9]+([.][0-9]+)? USDC with ${symbol}\"" "$SNAP" | head -1 | sed 's/^content-desc="//; s/"$//')
  SHARE_USDC=$(printf '%s' "$pay_label" | grep -oE '[0-9]+([.][0-9]+)? USDC' | head -1 | cut -d' ' -f1)
  [ -n "$pay_label" ] && drive "$pay_label" sign_payloads btn_authorize &&
    wait_for "text=\"$TEXT_PAID\"" 90 && $ADB shell input keyevent 4 &&
    scroll_find "content-desc=\"$TEXT_ALL_SHARES\"" && tap "content-desc=\"$TEXT_ALL_SHARES\""
}

SPLIT_READY=0
SHARE_USDC=''
if scroll_find "content-desc=\"$TEXT_NEW_BILL\"" && tap "content-desc=\"$TEXT_NEW_BILL\"" &&
  scroll_find "content-desc=\"$TEXT_DELETE\""; then
  # New bill retains the 1.00 entered in step 9; clear all four characters first. The split total is 3.00 so each
  # share (1.50) differs from step 9's 1.00 bill and its receipts can be told apart after the restart in 11d.
  CLEARED=1
  for _ in 1 2 3 4; do tap "content-desc=\"$TEXT_DELETE\"" || CLEARED=0; done
  if [ "$CLEARED" -eq 1 ] &&
    scroll_find 'content-desc="3"' up && tap 'content-desc="3"' &&
    scroll_find 'content-desc="\."' && tap 'content-desc="\."' &&
    tap 'content-desc="0"' && tap 'content-desc="0"' &&
    scroll_find "content-desc=\"$TEXT_MORE_PEOPLE\"" up && tap "content-desc=\"$TEXT_MORE_PEOPLE\"" &&
    scroll_find "content-desc=\"$TEXT_SPLIT_TWO\"" && tap "content-desc=\"$TEXT_SPLIT_TWO\"" &&
    wait_for "content-desc=\"$TEXT_SHARE_ONE" 25; then SPLIT_READY=1; fi
fi

if [ "$SPLIT_READY" -eq 1 ] && pay_share "$TEXT_SHARE_ONE" "$TEXT_TOKEN"; then
  ok '11a. first share paid with tSKR has a verified receipt'
else bad '11a. first share' 'split creation, tSKR payment or receipt confirmation failed'; fi

if [ "$SPLIT_READY" -eq 1 ] && pay_share "$TEXT_SHARE_TWO" "$TEXT_BONK"; then
  ok '11b. second share paid with tBONK has a verified receipt'
else bad '11b. second share' 'tBONK payment or receipt confirmation failed'; fi

# Scroll to the summary even if the organizer's check has not confirmed the last share yet.
if [ "$SPLIT_READY" -eq 1 ]; then scroll_find "$TEXT_ALL_PAID" up || true; fi
if [ "$SPLIT_READY" -eq 1 ] && wait_for "$TEXT_ALL_PAID" 90; then
  ok '11c. Charge shows all 2 shares paid'
else bad '11c. split confirmation' 'Charge did not verify both shares'; fi

# Both share receipts (one per wallet signature) are still in Proof after the app is killed and reopened.
SHARE_RECEIPT="${SHARE_USDC} USDC · Devnet test"
if [ "$SPLIT_READY" -eq 1 ] && [ -n "$SHARE_USDC" ] && $ADB shell am force-stop "$APP" && open_path 'proof' &&
  scroll_find "content-desc=\"${SHARE_RECEIPT//./[.]}" && snap &&
  [ "$(grep -oE "content-desc=\"${SHARE_RECEIPT//./[.]} · " "$SNAP" | wc -l)" -ge 2 ]; then
  ok '11d. both share receipts survive an app restart'
else bad '11d. split restart' "two receipts of ${SHARE_USDC:-?} USDC not found in Proof after reopening"; fi

back_home >/dev/null || true
BILL_READ=0
if scroll_find "text=\"$TEXT_SAMPLE_RECEIPT\"" && tap "text=\"$TEXT_SAMPLE_RECEIPT\"" &&
  wait_for "text=\"${TEXT_SAMPLE_TOTAL_LINE//./[.]}\"" 40 &&
  hasg "content-desc=\"${TEXT_SAMPLE_TOTAL//./[.]}\""; then
  BILL_READ=1
  ok '12a. sample bill is read as 17.40 EUR'
else bad '12a. bill read' 'sample entry, total line or amount missing'; fi

if [ "$BILL_READ" -eq 1 ] &&
  scroll_find "content-desc=\"$TEXT_MORE_PEOPLE\"" && tap "content-desc=\"$TEXT_MORE_PEOPLE\"" &&
  scroll_find "content-desc=\"$TEXT_SPLIT_TWO\"" && tap "content-desc=\"$TEXT_SPLIT_TWO\"" &&
  wait_for "content-desc=\"$TEXT_SHARE_ONE" 25 && hasg "${TEXT_SAMPLE_SHARE//./[.]}"; then
  ok '12b. sample bill is split into two shares of 8.70 EUR'
else bad '12b. split created' 'two shares of 8.70 EUR were not shown'; fi

echo "=== $PASS passed, $FAIL failed ==="
exit "$FAIL"
