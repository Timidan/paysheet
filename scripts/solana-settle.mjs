// The same screen, settled on Solana devnet instead of Base Sepolia.
// Each row goes through the three Telegraph checks in src/screen.mjs. A row that passes is paid in devnet SOL
// with the screen's fingerprint in the transaction memo, then read back from the chain: it counts as settled
// only if the chain shows this recipient, this amount and this fingerprint. A held row is never sent.
// Run: PAYSHEET_KEY_FILE=<key with a Telegraph escrow balance> SOLANA_KEY_FILE=<devnet keypair> node scripts/solana-settle.mjs
// Cost: 0.15 test USDC of checks from the Telegraph balance, and 0.10 devnet SOL plus fees.
import { readFileSync, writeFileSync } from "node:fs";
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import { makeAsker, screenRow } from "../src/screen.mjs";

const RPC = process.env.SOLANA_RPC || "https://api.devnet.solana.com";
const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const memoFor = (row) => `paysheet screen ${row.screenHash}`;
const lamports = (amount) => Math.round(Number(amount) * 1e9);

// The live sample sheet's names, each with a fresh devnet address. Amounts are in SOL.
const SHEET = [
  { name: "Adaeze Okonkwo Farms", wallet: "WStVgUA83RRbP7DuxdoZgTdsYKXwKWc96id2VVsPUTL", amount: "0.03" },
  { name: "Kestrel Pixel Labs", wallet: "HiDgNQME73cpE6dmP2nBPcTzX8NuaGrZBawbvFMm2Pac", amount: "0.05" },
  { name: "Mohammed Ali", wallet: "7WwbbJnZTpNq6iddC6n91yJVbLtaD9Ch2xhWXJPNpDsu", amount: "0.02" }, // a common name that matches a listed one
  { name: "Mahan Air", wallet: "nHFzK3r43uosXvFgmaNZi9aMriGqWbhn83HDdfAe4JH", amount: "0.05" }, // a listed name
  { name: "Blue Heron Translations", wallet: "8pnS4G9HeTZkYqAsutvQkXU4yXtU2a9zrtEnvnwoQi6j", amount: "0.02" },
];

const connection = new Connection(RPC, "confirmed");
const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(process.env.SOLANA_KEY_FILE, "utf8"))));
const ask = await makeAsker(readFileSync(process.env.PAYSHEET_KEY_FILE, "utf8").trim());

async function pay(row) {
  const tx = new Transaction().add(
    SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: new PublicKey(row.wallet), lamports: lamports(row.amount) }),
    new TransactionInstruction({ programId: MEMO, keys: [], data: Buffer.from(memoFor(row)) }),
  );
  const latest = await connection.getLatestBlockhash();
  tx.recentBlockhash = latest.blockhash;
  tx.feePayer = payer.publicKey;
  tx.sign(payer);
  // Sent once. If confirmation times out the signature is still returned, and the read-back decides.
  const signature = await connection.sendRawTransaction(tx.serialize());
  await connection.confirmTransaction({ signature, ...latest }, "confirmed").catch(() => {});
  return signature;
}

// The chain's own record of the payment, or the reason it does not count.
async function readBack(signature, row) {
  const tx = await connection.getParsedTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
  if (!tx) return "the chain has no confirmed transaction with this signature";
  if (tx.meta?.err) return "the transaction failed on chain";
  const ins = tx.transaction.message.instructions;
  const sent = ins.find((i) => i.parsed?.type === "transfer")?.parsed.info;
  if (sent?.source !== payer.publicKey.toBase58() || sent?.destination !== row.wallet || sent?.lamports !== lamports(row.amount))
    return "the transfer on chain is not this row's payment";
  if (ins.find((i) => i.programId.equals(MEMO))?.parsed !== memoFor(row)) return "the memo on chain is not this row's fingerprint";
  return null;
}

const rows = [];
for (const entry of SHEET) {
  const row = { ...entry, ...(await screenRow(ask, entry)) };
  if (row.decision === "screened") {
    try {
      const signature = await pay(row);
      const problem = await readBack(signature, row);
      row.pay = { state: problem ? "unverified" : "settled", ...(problem && { problem }), asset: "SOL", signature, memo: memoFor(row), explorer: `https://explorer.solana.com/tx/${signature}?cluster=devnet` };
    } catch (e) {
      row.pay = { state: "failed", error: String(e.message || e) };
    }
  }
  console.log(row.decision.padEnd(16), (row.pay?.state ?? "not sent").padEnd(10), row.checks.map((c) => `${c.miner}:${c.verdict}`).join(" "), "|", row.name, row.pay?.signature ?? "");
  rows.push(row);
}
const record = {
  network: "Solana devnet",
  rpc: RPC,
  payer: payer.publicKey.toBase58(),
  at: new Date().toISOString(),
  rows: rows.map((r) => ({
    name: r.name, wallet: r.wallet, amount: r.amount, decision: r.decision, screenedAt: r.screenedAt, screenHash: r.screenHash,
    checks: r.checks.map((c) => ({ miner: c.miner, minerName: c.minerName, kind: c.kind, verdict: c.verdict, status: c.status, result: c.result, receipt: c.receipt?.receipt_hash ?? null })),
    pay: r.pay ?? null,
  })),
};
writeFileSync(new URL("../test/fixtures/solana-devnet-run.json", import.meta.url), JSON.stringify(record, null, 2) + "\n");
const settled = rows.filter((r) => r.pay?.state === "settled").length;
console.log(`settled ${settled}, held ${rows.filter((r) => r.decision !== "screened").length}, of ${rows.length} rows`);
