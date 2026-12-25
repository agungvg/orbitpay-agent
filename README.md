# OrbitPay — guardrailed agent payments on Stellar

![OrbitPay logo](assets/logo-512.png)

**Your agent can pay. Inside limits you set.**

OrbitPay gives an AI agent a Stellar wallet with owner-written guardrails:
per-transaction and daily caps, a destination allowlist, an asset list and a
kill switch. Every payment intent is SHA-256 hashed into the on-chain memo,
and every settled payment issues a receipt the owner can disclose
field-by-field. A denied intent is never signed — no transaction is built.

Built for **Stellar Hacks: Full Orbit** (agent payments were one of 2026's
Stellar tracks: "Agents got wallets"). Live demo:
**https://orbitpay-agent.vercel.app** · Evidence below is real Stellar
**testnet**, verifiable on any explorer.

![Mobile demo](assets/screenshot-mobile.png)

## Why

Agents that can spend are useful — API credits, datasets, compute, payouts.
Agents that can spend *without limits* are a liability: a prompt-injected or
buggy agent with a hot key can drain a wallet in one transaction. OrbitPay
moves the spending decision out of the agent and into a declarative owner
policy that is evaluated **before signing**, with exact integer-stroop cap
arithmetic (no float drift on money).

## How it works

```mermaid
flowchart LR
    A[AI agent<br/>MCP / CLI] -->|payment intent<br/>to, amount, purpose, invoice| P{Owner policy<br/>caps · allowlist<br/>kill switch}
    P -->|denied: machine-readable code| A
    P -->|allowed| H[sha256 of canonical intent<br/>= memo hash]
    H --> S[Sign + submit<br/>Stellar Horizon]
    S --> R[Receipt<br/>salted commitments<br/>per field]
    R -->|disclose chosen fields| V[Auditor / counterparty<br/>verifies vs commitments<br/>+ on-chain memo]
```

1. **Evaluate** — `evaluateIntent()` checks kill switch, destination
   allowlist, asset list, purpose requirement, expiry, per-tx cap and daily
   cap (counting today's settled spend). Denials return a code
   (`PER_TX_CAP`, `DAILY_CAP`, `NOT_ALLOWLISTED`, `KILL_SWITCH`, …).
2. **Bind** — the canonical intent (payer, payee, amount, asset, purpose,
   invoice, network) is hashed; the digest is the transaction's memo hash.
   Anyone holding the intent can prove the on-chain payment matches it
   exactly; swapping the purpose afterwards breaks the binding.
3. **Settle** — payment submitted via Horizon (testnet by default; mainnet
   is explicit config, never a default).
4. **Receipt** — each field committed as `sha256(salt | field | value)` with
   an independent 128-bit salt. Reveal any subset later; the rest stays
   hidden. Honestly labelled: salted commitments, **not** zero-knowledge.

## Testnet evidence (real transactions)

Policy: 25 XLM per transaction · 30 XLM per day · one allowlisted vendor.
Accounts generated locally, funded by friendbot. Full machine-readable
record: [`evidence/testnet-evidence.json`](evidence/testnet-evidence.json).

| Step | Result | Verify |
|---|---|---|
| Pay vendor 5 XLM — "API credits for research agent" | ✅ settled, ledger 6432239, memo binding verified against Horizon | [`738aa699…4918110`](https://stellar.expert/explorer/testnet/tx/738aa699e4259bdebd16026f51b40559d8b230c4575e603f6abd4c3434918110) |
| Pay vendor 40 XLM | ⛔ `PER_TX_CAP` — never signed | — |
| Pay non-allowlisted account 5 XLM | ⛔ `NOT_ALLOWLISTED` — never signed | — |
| Pay vendor 5 XLM, kill switch on | ⛔ `KILL_SWITCH` — never signed | — |
| Pay vendor 12.5 XLM — "Dataset license" | ✅ settled, ledger 6432240, memo binding verified | [`7ec8854c…63d68c`](https://stellar.expert/explorer/testnet/tx/7ec8854cbd2365ac02e92f0b4f242e6c926b8966a39d24afbe83e003b363d68c) |
| Pay vendor 20 XLM (17.5 spent today) | ⛔ `DAILY_CAP` — would reach 37.5/30 | — |

- Agent: `GA7HHCO7G3MUS5UWFCUVWDFFL6CWMBKPUO5GOVSITB4XZV6WE7K7YNFK`
- Vendor: `GA4MFURFAKW3MKTKHZVVAHJFXHFAAYPFVKXMFWIOMANLE76FCRAZUAYE`
- Receipt root (first payment): `c7cd50c3341492ff0fcbde247a61e9f13a2cc3e0fc20d238f63b3411d9201f28`
- Selective disclosure demo: [`evidence/receipt-disclosure.json`](evidence/receipt-disclosure.json)
  reveals amount/purpose/tx/ledger; payer, payee, invoice stay hidden; verdict `valid: true`.

Reproduce the whole run (fresh accounts, fresh transactions):

```bash
npm run build && npm run evidence
```

## How to run

Requirements: Node ≥ 20. No secrets in the repo; keys are generated locally
into `.secrets/` (mode 600, gitignored).

```bash
git clone https://github.com/agungvg/orbitpay-agent
cd orbitpay-agent
npm install
npm test            # 12 unit tests: policy, receipts, intent binding
npm run build

node dist/src/cli.js keygen        # testnet keypair → .secrets/agent.json
node dist/src/cli.js fund          # friendbot funding
node dist/src/cli.js allow G…      # allowlist a destination
node dist/src/cli.js policy        # caps, allowlist, kill switch, spend
node dist/src/cli.js evaluate --to G… --amount 5 --purpose "API credits" --invoice inv-1
node dist/src/cli.js pay      --to G… --amount 5 --purpose "API credits" --invoice inv-1
node dist/src/cli.js kill on       # halt all agent payments
npm run demo                       # web demo on http://localhost:4173
```

### MCP server (for AI agents)

```bash
npm run mcp   # stdio JSON-RPC, MCP protocol 2024-11-05
```

Tools: `stellar_policy`, `stellar_evaluate` (dry-run, signs nothing),
`stellar_pay`, `stellar_balance`, `stellar_disclose`,
`stellar_verify_receipt`. The secret key is read from
`ORBITPAY_SECRET_FILE` (default `.secrets/agent.json`) and never appears in
tool output. Example client config:

```json
{ "mcpServers": { "orbitpay": { "command": "node", "args": ["dist/src/mcp.js"] } } }
```

## Project layout

```
src/policy.ts    caps/allowlist/kill-switch engine, exact stroop arithmetic
src/intent.ts    canonical intent hashing + memo-binding verification
src/receipt.ts   salted-commitment receipts, selective disclosure
src/stellar.ts   Horizon layer (testnet default), friendbot, memo read-back
src/agent.ts     guarded pay flow: evaluate → bind → settle → receipt
src/cli.ts       owner CLI          src/mcp.ts   MCP server for agents
test/            node:test suites   web/         single-file demo site
scripts/evidence.mjs   the reproducible testnet evidence run
evidence/        public evidence JSON + disclosure (private receipt gitignored)
docs/            PITCH · POC-REPORT · DEMO-SCRIPT · SUBMISSION-DRAFT
```

## Honest limits

- Policy + spend state is a local JSON file — right for a single-host agent,
  not a multi-writer treasury. A production version would anchor policy in a
  Soroban smart account / delegated signer so the chain enforces it too.
- Receipts are salted commitments, not ZK proofs; hidden fields are protected
  by 128-bit salts, revealed fields are fully public to whoever receives them.
- Guardrails bound a *misbehaving agent* using a working key. A compromised
  host/key is out of scope — keep the key file mode 600, fund the agent
  account with a working balance only, and use the kill switch.
- Evidence is testnet XLM. Asset support covers native XLM plus
  `CODE:ISSUER` assets in policy/CLI; the evidence run exercises XLM.

## License

MIT — see [LICENSE](LICENSE).
