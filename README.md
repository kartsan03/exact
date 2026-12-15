# Exact

Photograph a bill on Android. Friends pay in different tokens, and Exact checks how much USDC reached the recipient.

![Exact on Android. Two friends paid a $3 bill in separate shares.](docs/header.png)

[Watch 44s demo](https://youtu.be/a3xK8qPd0VQ) · [Download the Android APK · v1.0.1](https://github.com/kartsan03/exact/releases/download/v1.0.1/exact-v1.0.1-vc2-universal.apk) · [Direct mirror](https://exact.cryptobebra.xyz/download) · [Install and try it](#try-it-devnet-no-funds-needed) · [60-second tour](https://exact.cryptobebra.xyz/#proof) · [Verify the payment](#mainnet-proof)

**First payment** · In Devnet test, open **Try a demo bill**, connect a test wallet and choose **tSKR**.
Approve the 4.20 USDC bill once. Check the receipt in **Proof**. [Full walkthrough](#try-it-devnet-no-funds-needed).

The film shows a $3 devnet split. Your first try is the 4.20 USDC café bill, then the €17.40 sample receipt. The one real-money payment is 122.05 SKR → 1.00 USDC on mainnet.

Split a bill among up to six friends using SKR, BONK, JUP, SOL or USDC.
Before the wallet opens, Exact compares routes and calls [seven CoinGecko endpoints](#how-coingecko-api-is-used) to
check the requested mint, price each token and convert the bill. A token posing as USDC is a hard stop: Exact shows no
pay button, and the server refuses to build the payment.

**What counts as paid?** In [one mainnet payment](#mainnet-proof), the sender spent **122.05 SKR**.
Exact verified that the recipient's balance rose by **exactly 1.00 USDC**
([Solscan](https://solscan.io/tx/4HbXxqTvpSBDsoJCvDdeA8vMEpJRzaKQWyeaoUhXjbrMriq6wf1R3j54vju3UnjRmdE7qqdu5xdxHDREFuwojkSY)).

**Signed APK · v1.0.1 build 2** · built from `ae50ee7` by run `48654207975` ·
[Android 15 emulator results](docs/EVIDENCE_LEDGER.md#build-2-on-android-15). All three test logs record this APK's SHA-256.

- **Devnet split.** Lane A passed **17/17** payment checks. Both tSKR and tBONK receipts survived a restart.
  Lane B passed **14/17**: the tBONK share was still unconfirmed after 90 seconds, so Exact kept it pending
  instead of marking it paid. All 3 failed checks come from that one share.
- **12-second outage.** A separate test passed **4/4** checks. The network dropped right after approval. Exact kept
  the payment pending and did not reopen the wallet. [Proof after restart](docs/screenshots/proof-after-restart.png)
  showed one earlier receipt and one pending payment. The devnet check found no second payment.

## Try three things without spending money

|                    Rank payment options                     |                          Catch a fake USDC request                          |                         Check both shares                          |
| :---------------------------------------------------------: | :-------------------------------------------------------------------------: | :----------------------------------------------------------------: |
| ![Ranked demo holdings](docs/screenshots/ranked-tokens.png) | ![A different mint blocks the request](docs/screenshots/lookalike-stop.png) | ![Two verified devnet shares](docs/screenshots/split-verified.png) |
|                       Try a demo bill                       |                           Try a lookalike request                           |                   Pay on devnet with test tokens                   |

Android 15 emulator, **v1.0.1 build 2**. The first screen uses sample holdings. The second blocks a mainnet
lookalike before signing. The third shows two devnet payments. The web tour shows build 2. The café split animation is illustrative.

**When a send gets no answer**, build 2 sends the same signed transaction once more (Solana never runs one signature
twice), then looks the payment up by its Solana Pay reference. A payment it cannot confirm stays pending in **Proof**.
Check **Proof** before paying again.

**What the newer source adds.** The [Dec 13 source](PROVENANCE.md) refuses to sign a second payment for a bill that
already has a receipt or a pending entry. The signed build 2 APK predates that guard. The server also keeps a payment
pending while the RPC has not yet indexed its balance changes; the live API runs that fix since Dec 15. Fixture tests
cover both.

## Verify the build and payment

![Exact architecture, CoinGecko proxy, and mainnet balance-delta proof](docs/proof-summary.png)

| Check              | How                                                                                                             | Expected               |
| ------------------ | --------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Clean build        | `npm ci && npm run typecheck && npm run lint:check && npm run format:check` (CI runs typecheck, lint and tests) | exit 0                 |
| App + widget tests | `npm test`                                                                                                      | 208 passed             |
| Engine tests       | `cd server && npm ci && npm test`                                                                               | 70 passed              |
| Mainnet payment    | [transaction](#mainnet-proof)                                                                                   | 122.05 SKR → 1.00 USDC |
| Signed APK         | SHA-256 in [Try it](#try-it-devnet-no-funds-needed)                                                             | `6856940e…7ed4aa`      |

Every claim (mainnet proof, signing, hard stops) is indexed with its file in
[docs/EVIDENCE_LEDGER.md](docs/EVIDENCE_LEDGER.md).

## Try it (devnet, no funds needed)

[Download Exact v1.0.1 (build 2)](https://github.com/kartsan03/exact/releases/download/v1.0.1/exact-v1.0.1-vc2-universal.apk)
or use the [direct APK mirror](https://exact.cryptobebra.xyz/download). Both deliver `exact-v1.0.1-vc2-universal.apk`
(100,208,053 bytes, 95.57 MiB) for arm64-v8a phones and x86_64 emulators. You can install it without the dApp Store.

Choose the downloaded file in the [local browser verifier](https://exact.cryptobebra.xyz/#verify). Install only if it
matches the release. You can also [check the signing certificate](docs/EVIDENCE_LEDGER.md#2-release-apk-signing-and-app-identity)
and compare the SHA-256 below.

```text
6856940ebf48e6aad373fb246fcd50b2089b716bbc3a50d0c305e741c57ed4aa
```

1. Open the APK from **Downloads** and tap **Install**. If Android prompts you, allow installs for the app opening
   this file only if you trust the source. Turn that permission off again afterward.
2. Stay in **Devnet test**. Tap **Try a demo bill**. The first screen ranks example holdings for a 4.20 USDC
   café bill. You can also try **Try a lookalike request** without a wallet to see a blocked USDC imitation.
3. On the demo bill, tap **Connect wallet** and authorize a Mobile Wallet Adapter wallet on devnet. Both emulator
   runs used Solana Mobile’s [Fake Wallet](https://github.com/solana-mobile/mobile-wallet-adapter/releases/tag/v2.1.1)
   (`fakewallet-v1-debug.apk`, testing only). Tap **Get test tokens** if your test balance is empty.
4. Choose **tSKR** and tap **Pay 4.20 USDC with tSKR**. Check the recipient, amount and network before approving
   once. Aim for 20 seconds once the wallet opens. Look for **Paid · verified on chain**, then open **Proof**.
   The 4.20 USDC test receipt should still be there after restarting Exact.

**If approval takes too long.** In testing, the devnet payment expired about 36 seconds after preparation.
If Exact explicitly says nothing was sent, reopen the bill for a fresh request. If the result is pending, check
**Proof** and avoid retrying while the outcome is uncertain.

**Then try a split.** Tap **Try a sample receipt**, check the €17.40 total, choose **More people** and
**Split into 2 shares**. Open a share and tap **Pay this on this phone**. Try a different token for the second
share. Open **Proof** after restarting Exact and check for a receipt for each share. If a share still says pending after
about a minute, open **Proof** first. Pay that share again only if Proof has no receipt for it.

Devnet test payments use the live mainnet exact-out quote; a test desk settles the same amounts with test tokens in
one atomic devnet transaction and pays the fee. On devnet, charges and splits pay a shared demo wallet
(`n8wPMpfctWnfpXNBwiZBuoiny9Gjs8L5MpDX6HHRaGh`) so you can test with one phone. The receipt still proves the exact
amount arrived. In **Mainnet** mode a charge pays the wallet you connect, in real USDC.

**Use it for real.** Switch to **Mainnet**, photograph your own paper bill (or enter an amount) on **Charge** or
**Split**, and show or share the Solana Pay QR. The other phone scans it and pays with any supported token; Exact
verifies that exact USDC landed in your connected wallet. The 122.05 SKR → 1.00 USDC mainnet transaction below is that
path.

### Mainnet proof

One real payment through the deployed server, signed by a small throwaway wallet: 122.05 SKR in,
exactly 1.00 USDC out to the payee, one signature, found by its Solana Pay reference
([Solana Explorer](https://explorer.solana.com/tx/4HbXxqTvpSBDsoJCvDdeA8vMEpJRzaKQWyeaoUhXjbrMriq6wf1R3j54vju3UnjRmdE7qqdu5xdxHDREFuwojkSY) · [Solscan](https://solscan.io/tx/4HbXxqTvpSBDsoJCvDdeA8vMEpJRzaKQWyeaoUhXjbrMriq6wf1R3j54vju3UnjRmdE7qqdu5xdxHDREFuwojkSY)).
`server/scripts/mainnet-proof.ts` repeats it from any funded wallet: from `server/` after `npm ci`, run `npx tsx scripts/mainnet-proof.ts <api base> <signer dir> <evidence dir>` (dry run unless `--go`).

## How CoinGecko API is used

All CoinGecko calls go through our own small server (`server/`), so no API key ships in the app. The server caches
every response and caps its own usage. CoinGecko data decides three things: whether a requested token is the real
one, what each held token is worth right now, and what the bill is in the user's money.

| Endpoint                                              | What it decides                                                                                                 |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `/coins/solana/contract/{mint}`                       | Is the requested token a listed coin, and which one                                                             |
| `/search` + `/coins/{id}`                             | For a token that calls itself e.g. "USDC": the contract the listed coin really uses on Solana (lookalike check) |
| `/onchain/networks/solana/tokens/{mint}`              | Name, symbol and decimals of tokens that are not listed                                                         |
| `/simple/price`                                       | The bill in the user's currency, the USDC peg check, and the market price of each listed token                  |
| `/onchain/simple/networks/solana/token_price/{mints}` | Pool prices and pool reserves for long-tail tokens; thin pools are marked "costs more" or "too small"           |
| `/onchain/wallets/{address}/balances`                 | The tokens a connected wallet holds on Solana (mainnet mode)                                                    |

For every token you hold, the server compares the live exact-out route cost (Jupiter) with CoinGecko's market price,
and ranks the options by the extra you would pay over the bill. A snapped bill or a Charge amount in local money is
turned into USDC with `/simple/price`. The "Math & route details" drawer on Review lists each source with its time.

> [!NOTE]
> **CoinGecko API edge cases we solved**
>
> - **Unlisted is not an error:** a 404 from `/coins/solana/contract/{mint}` falls through to the GeckoTerminal
>   record and the lookalike check.
> - **Right price per token:** listed coins use aggregated `/simple/price`; pool prices only for the long tail;
>   devnet test tokens are priced as their mainnet twins.
> - **Inside the rate limit:** allow-listed paths, batched price calls, a shared cache (contracts 24 h, prices
>   30 s) and per-minute/per-day caps.

Price data by [CoinGecko](https://www.coingecko.com). On-chain data provided by
[GeckoTerminal](https://www.geckoterminal.com).

The same credit appears wherever a price is shown: under the Spendable Now figure on Home, on the review, charge, split
and receipt screens, and beside the figure on the "Spendable now" home-screen widget.

## What Exact checks before you pay

- **Is it the real token?** The requested mint is compared with the contract CoinGecko lists. A token that calls
  itself "USDC" (or any listed coin) but is a different contract is stopped before anything can be signed.
- **What can its issuer do?** The server reads the token's own mint account and names, in plain words, the settings
  that change a payment: a fee on every transfer (the payee would not get the exact amount, so the payment is
  refused), paused or blocked transfers (refused), an issuer who can move the token out of any account, a program
  that runs on every transfer, accounts that start frozen, and amounts that wallets show scaled.
- **What will it really cost?** Each held token's exact-out route is priced against CoinGecko's market price; thin
  pools and missing routes are shown as such, never hidden.

## Reading a paper bill

The photo is shrunk on the phone and sent to the Exact server, which reads the text with tesseract.js and an English
model that ships with the server (no outside service, no key). Plain rules pick the line that says total (not the
subtotal, tax, cash or card lines) and the currency from its symbol or code. You always see the line it read and can
change the amount before charging or splitting. The photo is not stored.

## How Solana Mobile is used

- Started from the official Solana Mobile template (`expo-kit-minimal`); wallet connection through Seeker Connect and
  Mobile Wallet Adapter, as wired by the template.
- Every payment is one Mobile Wallet Adapter `signTransactions` request: the wallet signs a single versioned
  transaction (swap + transfer to the payee + the Solana Pay reference key).
- Solana Pay transfer requests in and out: `solana:` links open the app directly; the Charge screen makes a Solana Pay
  QR with a fresh reference key; payments are found by that reference and verified by the payee's token balance
  change, not by a "sent" message.
- Seeker Genesis Token: Proof shows whether the connected wallet holds one (read from mainnet with Solana Mobile's
  own `@solana-mobile/skr-genesis-token` package, nothing signed), and receipts paid from such a wallet say so. It
  never gates a feature.
- Phone features: camera for QR codes and bills, photos from the gallery, `solana:` links, local notifications and
  haptics when a payment lands.
- SKR is a first-class payment token (the demo uses it); the release APK is signed. Compare its certificate with the [pinned fingerprint](docs/EVIDENCE_LEDGER.md#2-release-apk-signing-and-app-identity).

## Built during the hackathon

Everything in this repository was built from 5 December 2026, starting from the official template's scaffold (first private
commit). Dated commit list: [docs/HISTORY.md](docs/HISTORY.md). The payment engine (`server/`), the bill reader, the devnet test desk, all app screens and the CI end-to-end
tests are new.

## Setup

Use Node 22. For the Expo app, React Native 0.88 also needs the Android SDK and a JDK to compile a native build.

```bash
npm ci
cp .env.example .env            # optional: point EXPO_PUBLIC_API_URL at your own server
npm run android:build
cd android && ./gradlew assembleRelease
```

Server (Vercel functions, Node 22):

```bash
cd server
npm ci
cp .env.example .env            # add your CoinGecko API key and a devnet desk key
npm test                        # unit tests
node --env-file=.env --import tsx scripts/dev-server.ts  # local API on :8787, reads .env
node scripts/build-vercel.mjs   # self-contained bundles in .vercel-out/ for deployment
```

Devnet test desk (one time): create keys with `scripts/devnet-keys.ts`, fund the desk with devnet SOL, then run
`scripts/devnet-setup.ts` to create the test tokens. `scripts/live-check.ts <url>` runs a full payment against a
deployment: answer, lookalike stop, test tokens, build, sign, send, verify.

## Tests

- `npm test` (app) and `cd server && npm test` (engine: link parsing, exact amounts, caps, ranking, lookalike check,
  issuer settings read from saved mainnet mint accounts, bill reading including a real OCR run on the sample receipt).
- The original build job skipped emulator tests. On Dec 12, [separate runs](docs/EVIDENCE_LEDGER.md#build-2-on-android-15)
  installed the same signed APK. Run `48970601361` tested payments and the template wallet in two lanes.
  Run `48979666321` tested a network outage during payment.

## License

Apache 2.0 (from the template). See LICENSE. Third-party notices: the bill reader uses tesseract.js and the tessdata
English model (both Apache 2.0); see `server/ocr/SOURCE.txt`.

[Source history and evidence](PROVENANCE.md)
