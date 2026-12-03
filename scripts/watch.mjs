// One watch cycle for the OpenClaw agent: screen the watchlist again through Paysheet's
// live API (which buys every check from Telegraph) and report what changed since the last cycle.
//   node scripts/watch.mjs                  screen every payee on watch/watchlist.json
//   node scripts/watch.mjs --only "<name>"  screen one payee again, to confirm a change
// The output carries decisions, verdicts and provider ids only, never a provider's own text,
// so nothing a provider writes can steer the agent that reads it.
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync } from "node:fs";

const SITE = process.env.PAYSHEET_URL || "https://paysheet.timidan.xyz";
const DAILY_CHECKS = Number(process.env.WATCH_DAILY_CHECKS || 100); // $1.00 a day at $0.01 a check
const DIR = new URL("../data/watch/", import.meta.url);
mkdirSync(DIR, { recursive: true });
const STATE = new URL("state.json", DIR);
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : { last: {}, spent: {} };
const save = () => writeFileSync(STATE, JSON.stringify(state, null, 1));
const list = JSON.parse(readFileSync(new URL("../watch/watchlist.json", import.meta.url), "utf8"));

const i = process.argv.indexOf("--only");
const only = i > 0 ? process.argv[i + 1] : null;
const rows = only ? list.filter((r) => r.name === only && !r.control) : list;
const kind = only ? "confirm" : "cycle";
const at = new Date().toISOString();
const today = at.slice(0, 10);
const report = (o) => {
  const line = { at, kind, ...o };
  appendFileSync(new URL("log.jsonl", DIR), JSON.stringify(line) + "\n");
  console.log(JSON.stringify(line, null, 1));
};

if (!rows.length) {
  console.log(JSON.stringify({ error: `No payee named ${JSON.stringify(only)} on the watchlist.` }));
  process.exit(1);
}
const need = rows.length * 3; // two name checks and one wallet check per payee
const spent = state.spent[today] ?? 0;
if (spent + need > DAILY_CHECKS) {
  report({ events: [{ type: "budget_reached", spentToday: spent, dailyChecks: DAILY_CHECKS }] });
  process.exit(0);
}

async function api(path, body) {
  const res = await fetch(SITE + path, body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) }
    : { signal: AbortSignal.timeout(30_000) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}

let run;
try {
  const { id } = await api("/api/runs", { rows: rows.map(({ name, wallet, amount }) => ({ name, wallet, amount })) });
  state.spent = { [today]: spent + need }; // ordered checks count against the budget, answered or not
  save();
  for (let n = 0; n < 60; n++) { // up to three minutes
    run = await api(`/api/runs/${id}`);
    if (run.rows.every((r) => r.state === "done")) break;
    await new Promise((r) => setTimeout(r, 3000));
  }
} catch (e) {
  report({ events: [{ type: "paysheet_refused", reason: String(e.message).slice(0, 200) }] });
  process.exit(0);
}

const SAYS_NOTHING = ["held_unresolved", "not_finished"]; // a provider failed: nothing learned about the payee
const payees = run.rows.map((r, n) => ({
  name: r.name,
  control: !!rows[n].control,
  decision: r.state === "done" ? r.decision : "not_finished",
  was: state.last[r.name]?.decision ?? null,
  checks: (r.checks ?? []).map((c) => ({ provider: c.miner, kind: c.kind, verdict: c.verdict, receipt: !!c.receipt?.receipt_hash })),
}));

const events = [];
for (const p of payees) {
  const failed = p.checks.filter((c) => c.verdict === "unresolved").map((c) => c.provider);
  if (p.control) {
    // A listed name that does not come back as a match means this cycle's screening can't be trusted.
    if (p.decision !== "held_match") events.push({ type: "control_failed", name: p.name, decision: p.decision, failedProviders: failed });
  } else if (SAYS_NOTHING.includes(p.decision)) {
    events.push({ type: "unresolved", name: p.name, failedProviders: failed });
  } else if (only) {
    events.push({ type: p.decision === p.was ? "confirmed" : "not_confirmed", name: p.name, decision: p.decision, lastCycle: p.was });
  } else if (p.was === null) {
    if (p.decision === "held_match") events.push({ type: "new_payee_flagged", name: p.name });
  } else if (p.was !== p.decision) {
    events.push({ type: "changed", name: p.name, from: p.was, to: p.decision });
  }
  if (!SAYS_NOTHING.includes(p.decision)) state.last[p.name] = { decision: p.decision, run: run.id, at };
}
save();

report({ run: `${SITE}/run/${run.id}`, checksBought: need, spentToday: spent + need, dailyChecks: DAILY_CHECKS, events, payees });
