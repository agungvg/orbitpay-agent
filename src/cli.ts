#!/usr/bin/env node
/**
 * OrbitPay CLI.
 *
 *   orbitpay keygen                 create testnet keypair into .secrets/ (mode 600)
 *   orbitpay fund                   friendbot-fund the agent account (testnet)
 *   orbitpay balance [G...]         show balances
 *   orbitpay policy                 show current policy + today's spend
 *   orbitpay allow <G...>           add destination to allowlist
 *   orbitpay kill on|off            flip the kill switch
 *   orbitpay evaluate --to G.. --amount 5 --purpose "..." --invoice inv-1
 *   orbitpay pay      --to G.. --amount 5 --purpose "..." --invoice inv-1
 *   orbitpay disclose --receipt evidence/receipt-private.json --fields amountXlm,purpose,txHash
 *   orbitpay verify   --disclosure disclosure.json
 *
 * State lives in .orbitpay-state.json (policy + spend log, gitignored).
 * The secret key lives only in .secrets/agent.json (mode 600, gitignored)
 * and is never printed.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
import { DEFAULT_POLICY, stroopsToXlm, type PaymentIntent } from "./policy.js";
import { OrbitPayAgent, type AgentState } from "./agent.js";
import { fundWithFriendbot, getBalances, TESTNET } from "./stellar.js";
import { disclose, verifyDisclosure, type Disclosure, type PrivateReceipt } from "./receipt.js";

const STATE_FILE = ".orbitpay-state.json";
const SECRET_FILE = ".secrets/agent.json";

function loadState(): AgentState {
  if (existsSync(STATE_FILE)) return JSON.parse(readFileSync(STATE_FILE, "utf8")) as AgentState;
  return { policy: { ...DEFAULT_POLICY }, spend: [] };
}
function saveState(state: AgentState): void {
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}
function loadSecret(): string {
  if (!existsSync(SECRET_FILE)) throw new Error("no key yet — run: orbitpay keygen");
  return (JSON.parse(readFileSync(SECRET_FILE, "utf8")) as { secret: string }).secret;
}
function agent(): OrbitPayAgent {
  return new OrbitPayAgent(loadSecret(), loadState(), TESTNET);
}
function flag(args: string[], name: string): string {
  const i = args.indexOf(`--${name}`);
  if (i < 0 || !args[i + 1]) throw new Error(`missing --${name}`);
  return args[i + 1];
}
function intentFrom(args: string[]): PaymentIntent {
  return {
    to: flag(args, "to"),
    amountXlm: flag(args, "amount"),
    asset: args.includes("--asset") ? flag(args, "asset") : "XLM",
    purpose: flag(args, "purpose"),
    invoiceId: flag(args, "invoice"),
  };
}

async function main(): Promise<void> {
  const [cmd, ...args] = process.argv.slice(2);
  switch (cmd) {
    case "keygen": {
      mkdirSync(".secrets", { recursive: true, mode: 0o700 });
      const kp = Keypair.random();
      writeFileSync(SECRET_FILE, JSON.stringify({ publicKey: kp.publicKey(), secret: kp.secret() }), {
        mode: 0o600,
      });
      chmodSync(SECRET_FILE, 0o600);
      console.log(JSON.stringify({ publicKey: kp.publicKey(), secretStoredAt: SECRET_FILE }, null, 2));
      break;
    }
    case "fund": {
      const a = agent();
      await fundWithFriendbot(TESTNET, a.publicKey);
      console.log(JSON.stringify({ funded: a.publicKey, balances: await getBalances(TESTNET, a.publicKey) }, null, 2));
      break;
    }
    case "balance": {
      const who = args[0] ?? agent().publicKey;
      console.log(JSON.stringify({ account: who, balances: await getBalances(TESTNET, who) }, null, 2));
      break;
    }
    case "policy": {
      const a = agent();
      console.log(
        JSON.stringify(
          { account: a.publicKey, policy: a.state.policy, spentTodayXlm: stroopsToXlm(a.spentTodayStroops()) },
          null,
          2,
        ),
      );
      break;
    }
    case "allow": {
      const state = loadState();
      if (!args[0]) throw new Error("usage: orbitpay allow <G...>");
      if (!state.policy.allowlist.includes(args[0])) state.policy.allowlist.push(args[0]);
      saveState(state);
      console.log(JSON.stringify({ allowlist: state.policy.allowlist }, null, 2));
      break;
    }
    case "kill": {
      const state = loadState();
      state.policy.killSwitch = args[0] === "on";
      saveState(state);
      console.log(JSON.stringify({ killSwitch: state.policy.killSwitch }, null, 2));
      break;
    }
    case "evaluate": {
      console.log(JSON.stringify(agent().evaluate(intentFrom(args)), null, 2));
      break;
    }
    case "pay": {
      const a = agent();
      const outcome = await a.pay(intentFrom(args));
      saveState(a.state);
      if (outcome.receipt) {
        mkdirSync("evidence", { recursive: true });
        writeFileSync("evidence/receipt-private.json", JSON.stringify(outcome.receipt, null, 2), { mode: 0o600 });
      }
      console.log(
        JSON.stringify(
          {
            decision: outcome.decision,
            intentHash: outcome.intentHash,
            payment: outcome.payment ?? null,
            receiptRoot: outcome.receipt?.receiptRoot ?? null,
          },
          null,
          2,
        ),
      );
      if (!outcome.decision.allowed) process.exitCode = 2;
      break;
    }
    case "disclose": {
      const receipt = JSON.parse(readFileSync(flag(args, "receipt"), "utf8")) as PrivateReceipt;
      console.log(JSON.stringify(disclose(receipt, flag(args, "fields").split(",")), null, 2));
      break;
    }
    case "verify": {
      const d = JSON.parse(readFileSync(flag(args, "disclosure"), "utf8")) as Disclosure;
      console.log(JSON.stringify(verifyDisclosure(d), null, 2));
      break;
    }
    default:
      console.error("commands: keygen | fund | balance | policy | allow | kill | evaluate | pay | disclose | verify");
      process.exitCode = 1;
  }
}

main().catch((e: Error) => {
  console.error(`error: ${e.message}`);
  process.exitCode = 1;
});
