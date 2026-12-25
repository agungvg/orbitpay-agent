# OrbitPay — pitch

**One line:** an AI agent can pay on Stellar, but only inside limits its owner
wrote down — caps, allowlist, kill switch — with every payment hash-bound to
its purpose and every receipt disclosable field-by-field.

## Problem
2026 put wallets in agents' hands (x402/MPP on Stellar mainnet). The missing
piece is the owner's brake pedal. Today the choice is binary: give the agent
a hot key and hope prompt injection, a buggy loop or a hallucinated invoice
doesn't drain it — or approve every payment by hand and lose the automation.

## Solution
OrbitPay inserts a policy engine between the agent and the signer:

- **Owner policy, agent proposals.** Per-transaction cap, daily cap,
  destination allowlist, asset list, purpose requirement, kill switch.
  Evaluated before signing, with exact integer-stroop arithmetic. Denied
  intents return a machine-readable code and are never signed.
- **Hash-bound memos.** The canonical intent (payer, payee, amount, purpose,
  invoice, network) is SHA-256 hashed into the transaction memo. The chain
  itself proves what the payment was for; the story can't be rewritten later.
- **Selectively-disclosable receipts.** Per-field salted commitments let the
  owner show an auditor the amount and purpose while keeping counterparties
  and invoice IDs hidden. Labelled honestly: commitments, not ZK.
- **Agent-native interface.** MCP server (6 tools) + CLI + web demo with a
  policy playground and live Horizon re-verification.

## Proof (testnet, verifiable)
2 payments settled (ledgers 6432239, 6432240), memo bindings re-verified
against Horizon read-back; 4 payments denied by policy (per-tx cap, daily
cap, allowlist, kill switch) with zero transactions built. 12 unit tests.
Whole run reproducible: `npm run evidence`.

## Who it's for
Anyone running an agent that spends: research agents buying API credits and
data, ops agents paying vendors, creator agents tipping/payouts. Stellar fits
because payments are fast, fees are fractions of a cent, and memo hashes are
native.

## Roadmap
Soroban smart-account enforcement of the same policy on-chain (delegated
signer with spending limits), USDC/stablecoin evidence runs, multi-agent
shared daily budgets, receipt anchoring, x402 client integration so agents
pay for HTTP resources inside policy automatically.
