# Paysheet

Pay your contractors in USDC; every payment carries the sanctions screen that was run before it.

Paysheet takes a sheet of payees (name, wallet, amount). Before any money moves it buys three sanctions checks per row from named providers on [Telegraph](https://telegraphprotocol.com/), paying for each one itself from a prepaid Telegraph balance. A row is paid only if all three checks answer "no match" in so many words and none of them scores the name as close to a listed one. Anything else is held, with the reason shown.

**Why three checks.** Two of them ask different providers about the name, and the third asks about the wallet address. Together they cost 0.03 test USDC a row. Paysheet names its providers because the routed endpoint failed our paid test on 13 Nov 2026: it sent every request to one general provider, which answered "no match" for all ten listed names we tried. It asks two providers about the name because one can miss. In the recorded run under Evidence, one provider answered "no match" for Gazprombank and the other matched it.

Live: https://paysheet.timidan.xyz

Demo (3 min 15 s, no sound): https://youtu.be/dkuxu2lfxhk

Testnet only. Payments are test USDC on Base Sepolia; the checks are charged to a prepaid Telegraph balance on Ethereum Sepolia. Built for Telegraph Hackathon Season II, Mission 02 (Stablecoin).

## Who pays for it

A business that pays contractors or suppliers in stablecoins, and has to show afterwards that each payment was screened before it left.

- **What it gets:** a payout run in which every transfer points to its own screen. The run's public page is the audit record.
- **What it costs to provide:** three Telegraph checks per row, 0.03 test USDC at the providers' current price of 0.01 a request, plus the gas for each transfer.
- **Why it recurs:** a screen is good for 24 hours, so every payout run screens every row again. A company paying 40 contractors twice a month buys 80 screened rows a month, which is 2.40 USDC of checks.
- **Price:** not set. The unit to charge for is the screened row. Nothing is charged on testnet.

## What happens to a row

1. **Screen.** The payee's name goes to two providers and the wallet address goes to one. Each request costs 0.01 test USDC, charged to the app's prepaid Telegraph escrow balance against a signed request. No person approves it.
2. **Decide.** All three say "no match": the row can be paid. A match, or a "no match" with a similarity score of 0.7 or more: held. A provider that errors, answers for a different name, leaves the match field empty, or answers "no match" with no Telegraph receipt: held as unresolved. A missing answer never counts as a pass.
3. **Pay.** Each payment is a plain USDC `transfer` with a 32-byte fingerprint of the screen appended to the call data. The fingerprint is the hash of the name, wallet, amount, the three Telegraph receipts and the time of the screen, so the transfer on the explorer points back to the checks that allowed it.
4. **Record.** Every run has a public page with each row's checks, the Telegraph receipt hashes, and the transfer.

If a provider is down or answers with empty fields, the row is held as unresolved. The app's own daily run screens again within the hour, and the home page keeps showing the last sample that every provider answered. This happened on 14 Nov 2026: both providers returned empty answers for one run, six rows were held, and the next run, about two and a half hours later, paid the three clean ones.

A longer outage ran from 17 Nov 23:54 to 18 Nov 12:54 UTC. Telegraph's x402 payment on Base Sepolia refused every paid request (status 402) for 14 hourly runs in a row, 252 requests in all. Every run held all six rows and paid nothing. We reported it as [bounties issue 214](https://github.com/telegraphprotocol/bounties/issues/214) and moved the checks to Telegraph's escrow payment. The first run on escrow, at 13:45 UTC on 18 Nov, paid the three clean rows.

From 25 Nov 14:45 UTC, provider 64175 answered HTTP 500 to every request, with no receipt. Paysheet held every row for 23 hourly runs and paid nothing. On 26 Nov it moved its second name check to miner 731002 and its wallet check to miner 4433. We tried both with paid requests first: 731002 matched all 5 listed names and passed all 5 invented ones, and 4433 matched all 8 listed wallets and passed all 6 unlisted ones.

A held name can be released by the person who made the sheet, with a written reason that stays on the record. A row held because of its wallet address cannot be released. Released rows are paid from the payer's own wallet, never the app's.

## The Telegraph requests

| | |
|---|---|
| Intent | `SANCTIONS_SCREENING_MATCH_GENERAL` |
| Node | `https://devnode.telegraphprotocol.com/engine/v1/ask/{minerId}` |
| Name checks | miner 5298 (Counterproof Sanctions Screener) and miner 4860 (Sanctions Name Evidence) |
| Wallet check | miner 6126 (LiveCert) |
| Price | 0.01 test USDC per request, three requests per row |
| Payment | Telegraph escrow on Ethereum Sepolia (`scheme: escrow`): one deposit, then a signed message per request; receipt in the `x-payment-response` header |

Requests go to named providers, never to the routed endpoint. The reason is at the top of this page.

On 2 Dec 2026 the node retired its old provider ids for on-chain registration ids: 731002 became 5298, 710637 became 4860 and 4433 became 6126. The old ids now answer HTTP 400 (`retired_miner_id`), so Paysheet held every row it screened between that change and the update.

A sample request:

```
POST https://devnode.telegraphprotocol.com/engine/v1/ask/5298
{"intent": "SANCTIONS_SCREENING_MATCH_GENERAL", "params": {"name": "Mahan Air"}}
```

The node first answers 402 with an escrow challenge. Paysheet checks that the challenge carries its own price, contract and provider, signs it, and sends the request again. The answer recorded on 26 Nov 2026, under the provider's old id, cut down to the fields Paysheet reads:

```json
{
  "miner_id": "731002",
  "input": { "name": "Mahan Air" },
  "result": { "matched": true, "match_score": 1 },
  "field_status": { "matched": "ok" }
}
```

The receipt arrives in the `x-payment-response` header:

```json
{ "receipt_hash": "0xaf7f97e6915b6968bcc59b6445dd2f5da2f4f3224ab9eed3ff391b732389cd4b", "rail": "escrow", "amount_uusdc": "10000" }
```

Expected result: this answer is a match, so the row is held. A clean name comes back with `"matched": false` and a score under 0.7, and the row can be paid once all three checks say so.

The app also runs on its own once a day: it screens the sample sheet and pays the rows that pass, with nobody present.

## The same screen, settled on Solana

`scripts/solana-settle.mjs` runs the same three checks on five payees and settles the rows that pass on Solana devnet. Each payment carries its screen's fingerprint in a memo, and it counts as paid only once the script has read the transfer and the memo back from the chain. The live app still pays on Base Sepolia.

The run on 2 Dec 2026 (`test/fixtures/solana-devnet-run.json`), checks in the order name, name, wallet:

| Payee | Checks | Result |
|---|---|---|
| Adaeze Okonkwo Farms | clean, clean, clean | paid 0.03 SOL ([transaction](https://explorer.solana.com/tx/4gJ4WQjRhyLMPA3bDd7r7xHZPTxkTKyZt58g1yVBspaMkspenQwxCRUzYM5Su8yqYB8v5GLPamxkJ6tLL2ciZ65z?cluster=devnet)) |
| Kestrel Pixel Labs | clean, clean, clean | paid 0.05 SOL ([transaction](https://explorer.solana.com/tx/21LasZ8UjouaLDut1KgsCXBtnFk8zzkjQjwiqF65iYoz6t3wrM3x6NQ16rKBukh9RXBrWmb4bFUk2Sexi4U1sR4B?cluster=devnet)) |
| Mohammed Ali | match, match, clean | held, nothing sent |
| Mahan Air | match, match, clean | held, nothing sent |
| Blue Heron Translations | clean, clean, clean | paid 0.02 SOL ([transaction](https://explorer.solana.com/tx/46pf71hY4GwQms42dvDBYKiNe7Qmq2YTeeKAoHAym6dgaiPM7AgHwtgtjP8jz5YebtSGjG9KNF8kB56zw3nkjofH?cluster=devnet)) |

All 15 checks carry a Telegraph receipt. Payments are in devnet SOL, not USDC.

On Solana the wallet check proves nothing yet. The wallet provider answered "no match" for a Solana address and also for a string that is not an address, and we have no listed Solana address to test it with. So on Solana the two name checks decide.

Run it: `PAYSHEET_KEY_FILE=<key file> SOLANA_KEY_FILE=<devnet keypair> node scripts/solana-settle.mjs` (0.15 test USDC of checks from the key's Telegraph balance, 0.10 devnet SOL plus fees).

## Watching payees between payouts

An [OpenClaw](https://openclaw.ai) agent screens the payees again every four hours, so a payee who turns up on a list is known before payday, not at it.

Every four hours (UTC) OpenClaw's scheduler starts the agent in a fresh session. The agent runs on NVIDIA Nemotron through OpenRouter and follows `skills/paysheet-watch/SKILL.md`:

1. It runs `skills/paysheet-watch/run`. That sends `watch/watchlist.json` to Paysheet's live site as a sheet, so each payee gets the same three checks bought from Telegraph, with receipts. The script compares each decision with the last cycle's and prints decisions only, never a provider's own text.
2. One row is a control: Mahan Air, a listed airline. If it does not come back held, the agent reports that this cycle's screening can't be trusted.
3. When a payee's decision changes, or a new payee comes back flagged, the agent screens that payee a second time and reports the change only if the second screen agrees.
4. It ends with `ALERT` or `NO CHANGE`, one line per finding, and the run's public page.

The script stops at 100 checks a day ($1.00); the site's own limit of 300 a day also applies. A flagged payee would be held at the next payout anyway, because every payout screens again; the watch says so before payday.

The agent can run that one command and nothing else: OpenClaw's command allowlist has one entry, its only tools are running commands and reading files, and it can read only its own workspace. In a test, also run on the scheduler, it was refused `uname -a` ("exec denied: allowlist miss") and reading `~/.bashrc` ("Path escapes sandbox root").

The scheduled cycles so far, each started by OpenClaw with nobody at the keyboard. Every cycle bought 15 checks, and the control was held every time.

| Cycle (UTC) | Agent's report | Run |
|---|---|---|
| 2 Dec 12:00 | `ALERT`: Sberbank, added that morning, flagged and confirmed by a second screen ([47b2e852c2a3](https://paysheet.timidan.xyz/run/47b2e852c2a3)). The other three payees came back unresolved, which the agent reported as unresolved, not safe: the node had stopped returning the `matched` field ([bounties issue 251](https://github.com/telegraphprotocol/bounties/issues/251)). | [26d834bbb42f](https://paysheet.timidan.xyz/run/26d834bbb42f) |
| 2 Dec 16:00 | `NO CHANGE`: the node's answers were back to normal | [b81c3b3c7ebf](https://paysheet.timidan.xyz/run/b81c3b3c7ebf) |
| 2 Dec 20:00 | `NO CHANGE` | [544965a4de34](https://paysheet.timidan.xyz/run/544965a4de34) |
| 3 Dec 00:00 | `NO CHANGE` | [1cc6015fe5c2](https://paysheet.timidan.xyz/run/1cc6015fe5c2) |
| 3 Dec 04:00 | `NO CHANGE` | [af4c27e46335](https://paysheet.timidan.xyz/run/af4c27e46335) |
| 3 Dec 08:00 | `NO CHANGE` | [f8776d39df47](https://paysheet.timidan.xyz/run/f8776d39df47) |
| 3 Dec 12:00 | `NO CHANGE` | [302183e415e1](https://paysheet.timidan.xyz/run/302183e415e1) |
| 3 Dec 16:00 | `NO CHANGE` | [291761ea060c](https://paysheet.timidan.xyz/run/291761ea060c) |

Limits: alerts go to the agent's run history (`openclaw cron runs`) and `data/watch/log.jsonl`; no chat channel is connected, so nobody is messaged yet. It runs as a service on the maintainer's laptop, so cycles are missed while the laptop is off. Providers are named, not discovered, for the reason given at the top. Sberbank is on the watchlist on purpose, to show an alert.

Set it up (OpenClaw needs Node 24.16 or newer):

```bash
openclaw --profile paysheet onboard --non-interactive --accept-risk --auth-choice openrouter-api-key --openrouter-api-key "$OPENROUTER_API_KEY" --skip-channels --skip-skills --skip-search --gateway-bind loopback --install-daemon
```

```bash
echo '{ tools: { allow: ["exec", "read"], exec: { mode: "allowlist", strictInlineEval: true }, fs: { workspaceOnly: true } }, skills: { load: { extraDirs: ["'"$PWD"'/skills"] } }, agents: { defaults: { skills: ["paysheet-watch"] } } }' | openclaw --profile paysheet config patch --stdin
```

```bash
openclaw --profile paysheet approvals allowlist add --agent main "$PWD/skills/paysheet-watch/run"
```

```bash
openclaw --profile paysheet cron add --name paysheet-watch --cron "0 */4 * * *" --tz UTC --exact --session isolated --tools "exec,read" --no-deliver --model "openrouter/nvidia/nemotron-3-ultra-550b-a55b:free" --message "Run the paysheet watch and report."
```

## Evidence

- `test/fixtures/live-names.json` holds the recorded answers from a paid run through this code on 18 Nov 2026, with the providers of that time (64175 for one name check and the wallet, 710637 for the other name check): 10 listed names, 10 invented names, 5 common names and 4 wallet addresses, with their receipts. All 10 listed names and both listed wallets were held; all 10 invented names and both unlisted wallets passed.
- What that run also showed: one provider answered "no match" for Gazprombank with a similarity score of 0.73. The other provider matched it, so the row is held either way; the 0.7 rule is what stops that first answer from counting as a pass. The same rule holds four of the five common names (for example Maria Garcia), where the second provider found nothing. A person can release those with a reason. The fifth, Mohammed Ali, is an outright match at both providers. Two listed wallets is a small sample, and one provider screens wallets.
- `npm test` replays those answers through the pay-or-hold rule.
- `PAYSHEET_KEY_FILE=<key file> node scripts/live-check.mjs` repeats the paid run (0.54 test USDC from the key's Telegraph balance).

## Run it

You need Node 22 or newer, and a wallet key file that holds test USDC on Base Sepolia ([Circle's faucet](https://faucet.circle.com/)). The same wallet needs a little Base Sepolia ETH if you want the app to send small payments itself.

The checks are paid from a Telegraph escrow balance on Ethereum Sepolia, which the same wallet funds once. The test USDC there can be minted by anyone; the wallet needs a little Sepolia ETH for the three transactions. `$ME` is the wallet's address and `$KEY_FILE` its key file:

```bash
export RPC=https://ethereum-sepolia-rpc.publicnode.com USDC=0xcc194e1a843B658526D0D5C431f670028582Ae17 DIAMOND=0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b
```

```bash
cast send $USDC "mint(address,uint256)" $ME 5000000 --rpc-url $RPC --private-key "$(cat $KEY_FILE)"
```

```bash
cast send $USDC "approve(address,uint256)" $DIAMOND 5000000 --rpc-url $RPC --private-key "$(cat $KEY_FILE)"
```

```bash
cast send $DIAMOND "depositUSDC(uint256)" 5000000 --rpc-url $RPC --private-key "$(cat $KEY_FILE)"
```

The node counts the deposit about ten minutes later. Until then every check is refused and every row is held.

```bash
npm install
```

```bash
npm run build
```

```bash
PAYSHEET_KEY_FILE=/path/to/key npm start
```

The second command builds the pages in `web/` (React, Tailwind, Motion). Open http://localhost:4410. The key file is one line: a 0x private key. Use a wallet made for this, with faucet funds only.

Try it:

1. The home page shows the latest scheduled run of the sample sheet: three rows pass, three are held (a common name that matches a listed one, a listed wallet, a listed name).
2. Choose "Change the sheet and run it yourself", add a row with a well-known listed name such as Rosneft, and press "Screen this sheet". That row is held; the others pass and can be paid.
3. Open a held row to see which provider said what, and the receipt hash for each request.

Settings:

| Variable | Meaning |
|---|---|
| `PAYSHEET_KEY_FILE` | Path to the app wallet's key file. Required. |
| `PORT` | Default 4410. |
| `BASE_SEPOLIA_RPC` | Default `https://sepolia.base.org`. |
| `PAYSHEET_NO_DAILY=1` | Turns off the daily run. |

## Spending limits

- 10 rows per sheet, 300 screening requests a day (3 test USDC), 6 runs an hour per visitor.
- The app's wallet pays only sheets of 0.25 test USDC or less, and at most 2 test USDC a day. Larger sheets are paid from the visitor's own wallet; the app never holds anyone's funds.
- A screen is good for 24 hours. After that the row must be screened again before it can be paid.
- During an outage the app re-screens its sample sheet every hour, but stops once half of the day's 300 requests are used, so visitors keep the rest.

## Limits

- Names and wallet addresses are screened against the lists the providers hold. Those lists are dated snapshots.
- "No match" is not legal clearance. Paysheet calls a row screened, never cleared.
- No checks by date of birth or country, no fiat, no approvals by several people. The app pays on Base Sepolia; Solana is a script, not a button.
- Runs are stored in one JSON file. That suits a demo, not production.

## Licence

MIT, see `LICENSE`. The logos in `web/public/logos/` belong to their owners and are not covered by it.
