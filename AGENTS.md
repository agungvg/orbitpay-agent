# AGENTS.md — OrbitPay

Guardrailed agent payments on Stellar (testnet default). For judges/agents
cloning this repo:

## One command demo
```bash
npm install && npm test        # build + 12 unit tests
npm run demo                   # web demo → http://localhost:4173
```

## Real testnet run (fresh accounts + transactions, ~1 min)
```bash
npm run build && npm run evidence
```
Generates keypairs into `.secrets/` (mode 600, gitignored — never print or
commit them), friendbot-funds them, settles 2 payments and shows 4 policy
denials. Writes public evidence to `evidence/testnet-evidence.json`.
Note: on hosts behind an HTTP proxy, Node needs `NODE_USE_ENV_PROXY=1`.

## Verify existing evidence without running anything
- Tx `738aa699e4259bdebd16026f51b40559d8b230c4575e603f6abd4c3434918110` (ledger 6432239)
- Tx `7ec8854cbd2365ac02e92f0b4f242e6c926b8966a39d24afbe83e003b363d68c` (ledger 6432240)
- Explorer: https://stellar.expert/explorer/testnet/tx/<hash>
- `evidence/receipt-disclosure.json` — selective disclosure, verdict valid.

## Rules for agents working in this repo
- Never log, print or commit secret keys (`.secrets/`, `evidence/receipt-private.json`).
- Testnet is the default everywhere; mainnet only via explicit config.
- A policy-denied intent must never be signed — keep evaluate-before-sign order.
