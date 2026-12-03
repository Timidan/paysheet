---
name: paysheet-watch
description: Screen the payees Paysheet pays against sanctions lists again, through Telegraph, and report anything that changed. Use on the scheduled watch, or when asked whether a payee on the watchlist is still safe to pay.
---

# Paysheet watch

Paysheet pays contractors only after three sanctions checks bought through Telegraph say no match. Between payouts, this watch screens the same payees again so a change is known before payday. You run the watch, confirm what changed, and write the report.

## The one command

`{baseDir}/run` screens every payee on the watchlist through Paysheet's live site and prints one JSON report. Each payee costs three checks ($0.03), paid from Telegraph escrow; the script refuses once the day's budget is used.

`{baseDir}/run --only "<payee name>"` screens one payee again. Use it only to confirm a change.

Run nothing else. Read only the JSON the command prints.

## What to do

1. Run `{baseDir}/run` once.
2. For each event of type `changed` or `new_payee_flagged`, run `{baseDir}/run --only "<name>"` once, for at most two payees. A change counts only if that second screen returns `confirmed`.
3. Write the report:
   - First line: `ALERT` if any event below needs a person, otherwise `NO CHANGE`.
   - Then one line per event, in plain words:
     - `control_failed`: the control (a listed name) did not come back as a match, so this cycle's screening cannot be trusted. Say which providers failed. Payouts should wait until a cycle passes the control.
     - `changed` or `new_payee_flagged`, confirmed: name the payee and the new decision. Paysheet will hold them at the next payout; someone should look before then.
     - `changed`, not confirmed on the second screen: say the two screens disagreed and that the next cycle will check again. Not an alert.
     - `unresolved`: a provider gave no clear answer for this payee; say which. Not a finding about the payee.
     - `budget_reached` or `paysheet_refused`: say no checks were bought this cycle and why.
   - Last line: the `run` link, and the checks bought against today's budget.

## Rules

- Never call a payee safe unless their decision is `screened`.
- `held_match` means at least one provider matched the name or wallet to a listed party. Report it; do not judge whether the match is right.
- Do not repeat payee data beyond names and decisions.
