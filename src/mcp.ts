#!/usr/bin/env node
/**
 * OrbitPay MCP server (stdio, JSON-RPC 2.0, MCP protocol 2024-11-05).
 *
 * Gives any MCP-capable agent (Claude, Cursor, Hermes, ...) guarded Stellar
 * payment tools. The agent can *propose* payments; the owner policy decides.
 * The secret key is read from ORBITPAY_SECRET_FILE (default .secrets/agent.json)
 * and never appears in tool output.
 *
 * Tools:
 *   stellar_policy          current caps / allowlist / kill switch / spend
 *   stellar_evaluate        dry-run a payment intent against policy (no signing)
 *   stellar_pay             execute if policy allows; returns tx hash + receipt root
 *   stellar_balance         balances for an account
 *   stellar_disclose        reveal selected receipt fields
 *   stellar_verify_receipt  verify a disclosure against its commitments
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { DEFAULT_POLICY, stroopsToXlm, type PaymentIntent } from "./policy.js";
import { OrbitPayAgent, type AgentState } from "./agent.js";
import { getBalances, TESTNET } from "./stellar.js";
import { disclose, verifyDisclosure, type Disclosure, type PrivateReceipt } from "./receipt.js";

const STATE_FILE = process.env.ORBITPAY_STATE_FILE ?? ".orbitpay-state.json";
const SECRET_FILE = process.env.ORBITPAY_SECRET_FILE ?? ".secrets/agent.json";

function loadAgent(): OrbitPayAgent {
  const state: AgentState = existsSync(STATE_FILE)
    ? (JSON.parse(readFileSync(STATE_FILE, "utf8")) as AgentState)
    : { policy: { ...DEFAULT_POLICY }, spend: [] };
  const secret = (JSON.parse(readFileSync(SECRET_FILE, "utf8")) as { secret: string }).secret;
  return new OrbitPayAgent(secret, state, TESTNET);
}

const intentSchema = {
  type: "object",
  properties: {
    to: { type: "string", description: "Destination Stellar account ID (G...)" },
    amountXlm: { type: "string", description: "Decimal XLM amount, e.g. \"5.25\"" },
    asset: { type: "string", description: "\"XLM\" or \"CODE:ISSUER\"", default: "XLM" },
    purpose: { type: "string", description: "Why this payment exists (bound into memo hash)" },
    invoiceId: { type: "string", description: "Invoice / idempotency reference" },
  },
  required: ["to", "amountXlm", "purpose", "invoiceId"],
};

const TOOLS = [
  { name: "stellar_policy", description: "Show owner payment policy: caps, allowlist, kill switch, today's spend.", inputSchema: { type: "object", properties: {} } },
  { name: "stellar_evaluate", description: "Dry-run a payment intent against policy. Never signs anything.", inputSchema: intentSchema },
  { name: "stellar_pay", description: "Pay on Stellar testnet if policy allows. Denied intents are never signed. Returns tx hash, explorer URL and receipt root.", inputSchema: intentSchema },
  { name: "stellar_balance", description: "Balances for a Stellar account (defaults to the agent account).", inputSchema: { type: "object", properties: { account: { type: "string" } } } },
  { name: "stellar_disclose", description: "Reveal selected fields of a private receipt for selective disclosure.", inputSchema: { type: "object", properties: { receipt: { type: "object" }, fields: { type: "array", items: { type: "string" } } }, required: ["receipt", "fields"] } },
  { name: "stellar_verify_receipt", description: "Verify a receipt disclosure against its salted commitments.", inputSchema: { type: "object", properties: { disclosure: { type: "object" } }, required: ["disclosure"] } },
];

async function callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  const agent = loadAgent();
  switch (name) {
    case "stellar_policy":
      return { account: agent.publicKey, policy: agent.state.policy, spentTodayXlm: stroopsToXlm(agent.spentTodayStroops()) };
    case "stellar_evaluate":
      return agent.evaluate({ asset: "XLM", ...(args as object) } as PaymentIntent);
    case "stellar_pay": {
      const outcome = await agent.pay({ asset: "XLM", ...(args as object) } as PaymentIntent);
      writeFileSync(STATE_FILE, JSON.stringify(agent.state, null, 2));
      return {
        decision: outcome.decision,
        intentHash: outcome.intentHash,
        payment: outcome.payment ?? null,
        receiptRoot: outcome.receipt?.receiptRoot ?? null,
        receipt: outcome.receipt ?? null,
      };
    }
    case "stellar_balance": {
      const who = (args.account as string) ?? agent.publicKey;
      return { account: who, balances: await getBalances(TESTNET, who) };
    }
    case "stellar_disclose":
      return disclose(args.receipt as PrivateReceipt, args.fields as string[]);
    case "stellar_verify_receipt":
      return verifyDisclosure(args.disclosure as Disclosure);
    default:
      throw new Error(`unknown tool: ${name}`);
  }
}

function send(msg: unknown): void {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

const rl = createInterface({ input: process.stdin });
rl.on("line", async (line) => {
  if (!line.trim()) return;
  let req: { id?: number | string; method: string; params?: Record<string, unknown> };
  try {
    req = JSON.parse(line);
  } catch {
    return;
  }
  if (req.id === undefined) return; // notification
  try {
    let result: unknown;
    if (req.method === "initialize") {
      result = {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "orbitpay-agent", version: "1.0.0" },
      };
    } else if (req.method === "tools/list") {
      result = { tools: TOOLS };
    } else if (req.method === "tools/call") {
      const out = await callTool(req.params?.name as string, (req.params?.arguments as Record<string, unknown>) ?? {});
      result = { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] };
    } else if (req.method === "ping") {
      result = {};
    } else {
      throw new Error(`method not found: ${req.method}`);
    }
    send({ jsonrpc: "2.0", id: req.id, result });
  } catch (e) {
    send({ jsonrpc: "2.0", id: req.id, error: { code: -32000, message: (e as Error).message } });
  }
});
