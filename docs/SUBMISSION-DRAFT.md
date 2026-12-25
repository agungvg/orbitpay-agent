# DoraHacks submission draft — Stellar Hacks: Full Orbit

> For Lyso to paste/submit himself before **29 Dec 2026 20:00 UTC**.
> Not submitted by the agent. Fields per the hackathon page: public repo,
> something running on Stellar (tx hashes), run instructions / live link,
> demo video optional.

## Project name
OrbitPay — guardrailed agent payments on Stellar

## Tagline (one line)
Your agent can pay. Inside limits you set.

## Description
AI agents got wallets in 2026 — but a hot key with no limits is a liability:
one prompt injection or buggy loop can drain it. OrbitPay puts an
owner-written policy between the agent and the signer on Stellar.

- **Guardrails before signing:** per-transaction cap, daily cap, destination
  allowlist, asset list, purpose requirement and a kill switch, evaluated
  with exact integer-stroop arithmetic. Denied intents return a
  machine-readable code (`PER_TX_CAP`, `DAILY_CAP`, `NOT_ALLOWLISTED`,
  `KILL_SWITCH`) and are never signed.
- **Hash-bound memos:** the canonical payment intent (payer, payee, amount,
  purpose, invoice, network) is SHA-256 hashed into the transaction memo, so
  the chain proves what each payment was for.
- **Selectively-disclosable receipts:** per-field salted commitments let the
  owner reveal amount/purpose/tx to an auditor while keeping counterparty and
  invoice hidden. Honestly labelled commitments, not ZK.
- **Agent-native:** MCP server with 6 tools (`stellar_evaluate`,
  `stellar_pay`, `stellar_disclose`, …), owner CLI, and a web demo with a
  policy playground and live Horizon re-verification.

**Proof on Stellar testnet:** 2 payments settled — 5 XLM
(`738aa699e4259bdebd16026f51b40559d8b230c4575e603f6abd4c3434918110`, ledger
6432239) and 12.5 XLM
(`7ec8854cbd2365ac02e92f0b4f242e6c926b8966a39d24afbe83e003b363d68c`, ledger
6432240), memo bindings re-verified against Horizon — and 4 payments denied
by policy with no transaction built. 12 unit tests passing. Reproduce the
entire run with `npm run evidence`.

## Links
- Repo: https://github.com/agungvg/orbitpay-agent
- Live demo: https://orbitpay-agent.vercel.app
- Demo video: upload `docs/demo.mp4` (2:03, English narration + captions)
- Logo: `assets/logo-512.png`

## How to run (for judges)
```bash
git clone https://github.com/agungvg/orbitpay-agent
cd orbitpay-agent && npm install && npm test
npm run build && npm run evidence   # fresh testnet accounts + transactions
npm run demo                        # web demo on localhost:4173
```

## X thread draft (Lyso posts himself)
1/ AI agents got wallets in 2026. But would you hand yours a hot key with no
limits? I built OrbitPay for Stellar Hacks: Full Orbit — agent payments on
@StellarOrg inside limits the owner sets. 🧵

2/ The owner writes a policy: per-tx cap, daily cap, allowlist, kill switch.
The agent only proposes. Denied intents are never signed — on testnet, 4
payments were stopped by policy and simply never existed.

3/ The 2 that settled are hash-bound: the memo is sha256 of the full intent
(who, how much, why, which invoice). The chain proves what the payment was
for. Receipts disclose field-by-field via salted commitments.

4/ Agents call it over MCP (evaluate / pay / disclose / verify), owners use
the CLI. Repo + live demo + reproducible testnet evidence:
https://github.com/agungvg/orbitpay-agent · https://orbitpay-agent.vercel.app
