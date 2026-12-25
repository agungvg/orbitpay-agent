// Real Stellar TESTNET evidence run.
// Generates fresh accounts locally, funds them via friendbot, then exercises
// the guardrails: two payments that settle on-chain and four that policy
// denies before signing. Secrets go to .secrets/accounts.json (mode 600,
// gitignored) and are never printed. Public evidence lands in
// evidence/testnet-evidence.json.
import { mkdirSync, writeFileSync, chmodSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
import { OrbitPayAgent } from "../dist/src/agent.js";
import { TESTNET, fundWithFriendbot, getBalances, fetchTxMemo } from "../dist/src/stellar.js";
import { verifyMemoBinding } from "../dist/src/intent.js";
import { disclose, verifyDisclosure } from "../dist/src/receipt.js";

const agentKp = Keypair.random();
const vendorKp = Keypair.random();
const strangerKp = Keypair.random();

mkdirSync(".secrets", { recursive: true, mode: 0o700 });
writeFileSync(
  ".secrets/accounts.json",
  JSON.stringify(
    {
      agent: { publicKey: agentKp.publicKey(), secret: agentKp.secret() },
      vendor: { publicKey: vendorKp.publicKey(), secret: vendorKp.secret() },
      stranger: { publicKey: strangerKp.publicKey(), secret: strangerKp.secret() },
    },
    null,
    2,
  ),
  { mode: 0o600 },
);
chmodSync(".secrets/accounts.json", 0o600);
// CLI/MCP default key location
writeFileSync(
  ".secrets/agent.json",
  JSON.stringify({ publicKey: agentKp.publicKey(), secret: agentKp.secret() }),
  { mode: 0o600 },
);
chmodSync(".secrets/agent.json", 0o600);

console.log("funding via friendbot (testnet)…");
for (const kp of [agentKp, vendorKp, strangerKp]) await fundWithFriendbot(TESTNET, kp.publicKey());

const policy = {
  killSwitch: false,
  perTxCapXlm: "25",
  dailyCapXlm: "30",
  allowlist: [vendorKp.publicKey()],
  allowedAssets: ["XLM"],
  requirePurpose: true,
};
const agent = new OrbitPayAgent(agentKp.secret(), { policy, spend: [] }, TESTNET);
const steps = [];

async function step(name, intent) {
  const outcome = await agent.pay(intent);
  const entry = {
    name,
    intent,
    decision: outcome.decision,
    intentHash: outcome.intentHash,
    payment: outcome.payment ?? null,
  };
  if (outcome.payment) {
    const onChain = await fetchTxMemo(TESTNET, outcome.payment.hash);
    entry.onChainMemo = onChain;
    entry.memoBindingVerified = verifyMemoBinding(
      { ...intent, from: agentKp.publicKey(), network: "testnet" },
      onChain.memoHashHex ?? "",
    );
  }
  steps.push(entry);
  console.log(
    `${name}: ${outcome.decision.code}${outcome.payment ? ` tx=${outcome.payment.hash} ledger=${outcome.payment.ledger} memoVerified=${entry.memoBindingVerified}` : ""}`,
  );
  return outcome;
}

const first = await step("pay-vendor-api-credits", {
  to: vendorKp.publicKey(), amountXlm: "5", asset: "XLM",
  purpose: "API credits for research agent", invoiceId: "inv-2026-001",
});
await step("blocked-per-tx-cap", {
  to: vendorKp.publicKey(), amountXlm: "40", asset: "XLM",
  purpose: "bulk compute prepay", invoiceId: "inv-2026-002",
});
await step("blocked-not-allowlisted", {
  to: strangerKp.publicKey(), amountXlm: "5", asset: "XLM",
  purpose: "unsolicited payout", invoiceId: "inv-2026-003",
});
agent.state.policy.killSwitch = true;
await step("blocked-kill-switch", {
  to: vendorKp.publicKey(), amountXlm: "5", asset: "XLM",
  purpose: "API credits top-up", invoiceId: "inv-2026-004",
});
agent.state.policy.killSwitch = false;
await step("pay-vendor-dataset-license", {
  to: vendorKp.publicKey(), amountXlm: "12.5", asset: "XLM",
  purpose: "Dataset license (one month)", invoiceId: "inv-2026-005",
});
await step("blocked-daily-cap", {
  to: vendorKp.publicKey(), amountXlm: "20", asset: "XLM",
  purpose: "second dataset license", invoiceId: "inv-2026-006",
});

// Selective disclosure on the first receipt: reveal amount/purpose/tx, hide parties+invoice.
mkdirSync("evidence", { recursive: true });
writeFileSync("evidence/receipt-private.json", JSON.stringify(first.receipt, null, 2), { mode: 0o600 });
chmodSync("evidence/receipt-private.json", 0o600);
const disclosure = disclose(first.receipt, ["amountXlm", "asset", "purpose", "txHash", "ledger", "network"]);
const verdict = verifyDisclosure(disclosure);
writeFileSync("evidence/receipt-disclosure.json", JSON.stringify({ disclosure, verdict }, null, 2));
console.log(`disclosure valid=${verdict.valid} hidden=${verdict.hiddenFields.join(",")}`);

const evidence = {
  network: "stellar-testnet",
  horizon: TESTNET.horizonUrl,
  generatedAtUtc: new Date().toISOString(),
  accounts: { agent: agentKp.publicKey(), vendor: vendorKp.publicKey(), stranger: strangerKp.publicKey() },
  policy,
  steps,
  receiptRoot: first.receipt.receiptRoot,
  disclosureVerdict: verdict,
  finalBalances: {
    agent: await getBalances(TESTNET, agentKp.publicKey()),
    vendor: await getBalances(TESTNET, vendorKp.publicKey()),
  },
};
writeFileSync("evidence/testnet-evidence.json", JSON.stringify(evidence, null, 2));
writeFileSync(".orbitpay-state.json", JSON.stringify(agent.state, null, 2));
console.log("evidence written to evidence/testnet-evidence.json");
