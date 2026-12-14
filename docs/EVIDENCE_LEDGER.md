# Evidence ledger

[Exact v1.0.1, build 2](https://github.com/kartsan03/exact/releases/download/v1.0.1/exact-v1.0.1-vc2-universal.apk)
was built from `ae50ee7934e50e4dc97751487923466499e390ae` by
private run Android gate 48654207975.

## 1. Mainnet payment proof

| Claim                                                                      | Evidence                                                                                                                                                                                                                                                               |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One real exact-out payment: 122.05 SKR in, exactly 1.00 USDC to the payee  | [Solana Explorer](https://explorer.solana.com/tx/4HbXxqTvpSBDsoJCvDdeA8vMEpJRzaKQWyeaoUhXjbrMriq6wf1R3j54vju3UnjRmdE7qqdu5xdxHDREFuwojkSY) · [Solscan](https://solscan.io/tx/4HbXxqTvpSBDsoJCvDdeA8vMEpJRzaKQWyeaoUhXjbrMriq6wf1R3j54vju3UnjRmdE7qqdu5xdxHDREFuwojkSY) |
| Settled as one signature, found by its Solana Pay reference                | Same transaction; verified by the payee's USDC balance change, not by a "sent" message                                                                                                                                                                                 |
| Anyone can repeat it from a funded wallet; dry run unless `--go` is passed | `server/scripts/mainnet-proof.ts`                                                                                                                                                                                                                                      |

### Build 2 on Android 15

On Dec 12, both lanes of run `48970601361` and the outage test in run `48979666321` installed the
[same signed APK](#2-release-apk-signing-and-app-identity). All three logs record the release SHA-256.
The split used devnet tokens. The mainnet transaction above documents a separate, single payment.

**Two-token split · run `48970601361`**. The overall run failed. The payment and template wallet suites scored separately.

| Lane | Payment checks | Template wallet checks         | Split result                                                                                                   | Log excerpt                                        |
| ---- | -------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| A    | 17/17          | 10/11 (invalid payload failed) | [Both shares verified](screenshots/split-verified.png). The tSKR and tBONK receipts survived a restart.        | [Lane A summary](evidence/build2-split-lane-a.txt) |
| B    | 14/17          | 11/11                          | The tBONK share remained unconfirmed after 90 seconds. The two checks that required both receipts also failed. | [Lane B summary](evidence/build2-split-lane-b.txt) |

Lane A also produced the [bill scan](screenshots/bill-ocr.png) and the lookalike example, which reads a mainnet mint
without signing.

**12-second outage · run `48979666321` · 4/4 checks passed** ([summary log](evidence/build2-outage-48979666321.txt))

1. The wallet connected with devnet test tokens.
2. The first payment confirmed on chain after a two-second approval.
3. The network went offline during the next send and retry. Exact left that payment pending.
4. [Proof after restart](screenshots/proof-after-restart.png) showed one 4.20 USDC receipt and one pending entry.

The devnet check found only the first payment to the recipient. On devnet, Charge and Split requests pay a shared demo wallet (`n8wPMpfctWnfpXNBwiZBuoiny9Gjs8L5MpDX6HHRaGh`) so anyone can test end-to-end on one phone (`features/charge/use-bill-creation.ts`, `server/lib/bills.ts`); in Mainnet mode, Charge and Split pay the connected wallet directly. This outage result covers one interruption.
Check **Proof** before paying again if an entry stays pending.

In the earlier delayed-approval test (`48974995409`), the devnet blockhash expired before broadcast.
That test required a fresh request and never reached the network interruption.

## 2. Release APK, signing and app identity

| Claim                                                   | Evidence                                                                                                                                  |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Android package `xyz.cryptobebra.exact`                 | `app.json` (`android.package`)                                                                                                            |
| Release APK SHA-256 (`ae50ee7` build `48654207975`)     | `6856940ebf48e6aad373fb246fcd50b2089b716bbc3a50d0c305e741c57ed4aa`                                                                        |
| Native ABIs: one universal APK                          | `arm64-v8a` (Solana Seeker and other Android phones) + `x86_64` (emulators): `lib/arm64-v8a/` and `lib/x86_64/`, 34 native libraries each |
| APK size                                                | 100,208,053 bytes (95.57 MiB)                                                                                                             |
| Signed with the release key                             | `META-INF/EXACT.RSA` (v1) plus APK Signature Scheme v3, signer `CN=Exact app, O=Exact`                                                    |
| Release certificate SHA-256 (pinned in CI)              | `F3:58:93:A5:08:C6:30:6A:BF:61:E3:6E:D6:FD:DF:3F:56:03:F9:E6:D0:AA:7E:C8:3A:D4:FB:B4:20:40:DF:74`                                         |
| CI refuses an APK signed by any other key               | `docs/workflows/gate.yml`, step "Sign with the release key" (`apksigner verify --print-certs` + grep)                                     |
| No CoinGecko key or direct API host in APK              | `docs/workflows/gate.yml`, step "No API key in the APK"                                                                                   |
| Every default gate (nightly and manual) ships both ABIs | `docs/workflows/gate.yml`, input `abis` (default `arm64-v8a,x86_64`)                                                                      |

The release build passed signing, key scanning and unit tests. That run used `build_only` and skipped emulator tests.
The separate private demo capture run 48665797004
used v1.0.0 from build `48603936737` (`9546d5e`). The only changes between that source and v1.0.1 were
the version fields in `app.json` and the recording workflow. The recorder put Exact on the Android idle allowlist
to keep the connection open during wallet approval. On a restricted device, a slow approval can be followed by
a pending payment. Check the transaction status before trying again.

To check the downloaded file with Android SDK Build Tools and a shell, run

```bash
apk=exact-v1.0.1-vc2-universal.apk
echo "6856940ebf48e6aad373fb246fcd50b2089b716bbc3a50d0c305e741c57ed4aa  $apk" | sha256sum -c -
apksigner verify --print-certs "$apk"
unzip -l "$apk" | grep -oE 'lib/[^/]+/' | sort -u
```

## 3. Hard stops before the wallet is asked to sign

The server answers these before the app builds a transaction, so Mobile Wallet Adapter is never invoked for them.

| Check                                                                                             | Result                       | Evidence                                    |
| ------------------------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------- |
| Requested mint is not the contract CoinGecko lists for the coin it names (e.g. a fake "USD Coin") | Stopped, real contract shown | `server/lib/guard.ts`, `server/lib/pay.ts`  |
| Requested token charges a Token-2022 transfer fee (payee would not get the exact amount)          | Stopped                      | `server/lib/mint-risks.ts` (`transfer_fee`) |
| Token is non-transferable, or the issuer has paused transfers                                     | Stopped                      | `server/lib/mint-risks.ts`                  |
| Paying token charges a transfer fee                                                               | Warned (fee shown)           | `server/lib/mint-risks.ts`                  |
| Permanent delegate, transfer hook, accounts frozen by default                                     | Warned                       | `server/lib/mint-risks.ts`                  |

Issuer settings are read from the mint account itself (`server/lib/rpc.ts`), and tested against saved mainnet mint
accounts in `server/test/`.

## 4. Home-screen widget and test suites

| Suite                                  | Command                           | Result                                                        |
| -------------------------------------- | --------------------------------- | ------------------------------------------------------------- |
| TypeScript                             | `npx tsc --noEmit`                | exit 0                                                        |
| Lint                                   | `npm run lint:check`              | exit 0                                                        |
| Formatting                             | `npm run format:check`            | exit 0                                                        |
| App unit and UI tests                  | `npm test`                        | 208 passed (26 files)                                         |
| "Spendable now" widget (part of above) | `features/widget/widget.test.tsx` | included in the app total                                     |
| Server engine tests                    | `cd server && npm test`           | 70 passed (9 files)                                           |
| Android 15 demo (v1.0.0)               | `docs/workflows/demo-capture.yml` | 4 clips completed, including payment, split bills and restart |

The widget lives in `features/widget/` (`spendable.ts` computes the amount, `spendable-widget.tsx` renders it).

## 5. CoinGecko and GeckoTerminal

All calls go through `server/`; no API key ships in the app (enforced by the CI scan in section 2).

| Endpoint                                              | Used for                                                      |
| ----------------------------------------------------- | ------------------------------------------------------------- |
| `/coins/solana/contract/{mint}`                       | Is the requested token a listed coin, and which one           |
| `/search` + `/coins/{id}`                             | The contract a listed coin really uses on Solana (lookalikes) |
| `/onchain/networks/solana/tokens/{mint}`              | Name, symbol and decimals of unlisted tokens                  |
| `/simple/price`                                       | Bill in local currency, USDC peg check, listed token prices   |
| `/onchain/simple/networks/solana/token_price/{mints}` | Pool prices and reserves for long-tail tokens                 |
| `/onchain/wallets/{address}/balances`                 | Tokens a connected wallet holds (mainnet mode)                |

Price data by [CoinGecko](https://www.coingecko.com). On-chain data provided by
[GeckoTerminal](https://www.geckoterminal.com).

The credit sits wherever CoinGecko prices are shown: review, charge, split and receipt screens
(`components/attribution.tsx`), and "Price data by CoinGecko" beside the figure on the "Spendable now" home-screen
widget (`features/widget/spendable-widget.tsx`).
