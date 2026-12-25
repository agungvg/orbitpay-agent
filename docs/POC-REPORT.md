# OrbitPay — proof-of-concept report

Network: **Stellar testnet** (Horizon `https://horizon-testnet.stellar.org`).
Accounts generated locally, funded via friendbot. Secrets in `.secrets/`
(mode 600, gitignored), never printed or committed.
Machine-readable record: `evidence/testnet-evidence.json`.
Reproduce: `npm run build && npm run evidence` (fresh accounts + txs).

Policy under test: per-tx cap 25 XLM · daily cap 30 XLM · allowlist = vendor
only · assets = XLM · purpose required · kill switch owner-controlled.

| # | Scenario | Expected | Observed | Evidence |
|---|---|---|---|---|
| 1 | Pay vendor 5 XLM, "API credits for research agent", inv-2026-001 | Settles; memo = sha256(intent) | ✅ settled, ledger 6432239; memo read back from Horizon and binding re-verified `true` | tx `738aa699e4259bdebd16026f51b40559d8b230c4575e603f6abd4c3434918110` |
| 2 | Pay vendor 40 XLM | Denied `PER_TX_CAP`, unsigned | ✅ denied, no tx built | evidence JSON step `blocked-per-tx-cap` |
| 3 | Pay non-allowlisted account 5 XLM | Denied `NOT_ALLOWLISTED`, unsigned | ✅ denied, no tx built | step `blocked-not-allowlisted` |
| 4 | Kill switch on → pay vendor 5 XLM | Denied `KILL_SWITCH`, unsigned | ✅ denied, no tx built | step `blocked-kill-switch` |
| 5 | Kill switch off → pay vendor 12.5 XLM, "Dataset license" | Settles | ✅ settled, ledger 6432240, memo binding `true` | tx `7ec8854cbd2365ac02e92f0b4f242e6c926b8966a39d24afbe83e003b363d68c` |
| 6 | Pay vendor 20 XLM with 17.5 spent today | Denied `DAILY_CAP` (37.5 > 30), unsigned | ✅ denied, no tx built | step `blocked-daily-cap` |
| 7 | Selective disclosure of receipt #1 | Reveal amount/asset/purpose/tx/ledger/network; hide payer/payee/invoice/intentHash/timestamp; verifier accepts | ✅ `valid: true`, root matches, hidden values absent from disclosure JSON | `evidence/receipt-disclosure.json`, root `c7cd50c3…01f28` |
| 8 | Unit tests (policy boundaries, stroop exactness, tamper detection, intent binding) | All pass | ✅ 12/12 pass, `tsc` clean | `npm test` |
| 9 | MCP server smoke (initialize, tools/list, tools/call stellar_policy) | 6 tools, policy returned, no secret in output | ✅ verified over stdio JSON-RPC | `npm run mcp` |
| 10 | Independent Horizon read-back of both txs (curl, outside the SDK) | `successful: true`, `memo_type: hash`, payment ops 5 / 12.5 XLM native | ✅ confirmed | Horizon `/transactions/<hash>` |

Final balances: agent 9982.49998 XLM (10000 − 17.5 − fees), vendor
10017.5 XLM (10000 + 17.5). Fees: 100 stroops per transaction.

## Judge map (Full Orbit criteria)

| Criterion | Points | Where the proof is |
|---|---|---|
| Working product | 30 | Live demo + 2 settled testnet txs + reproducible `npm run evidence` + CLI/MCP actually exercised |
| Innovation | 25 | Policy-before-signing for agents + hash-bound intent memos + selectively-disclosable receipts in one small tool |
| Market fit | 25 | Agent payments are a named 2026 Stellar track; owners need caps/allowlist/kill switch before trusting agents with money |
| Code quality | 20 | Strict TypeScript, exact stroop arithmetic, 12 tests, honest limits section, no secrets in repo (grep-verified) |

## Honest limits
Local-file policy state (single host), salted commitments not ZK, host/key
compromise out of scope, testnet XLM evidence (asset spec supports
`CODE:ISSUER`). Next step: enforce the same policy in a Soroban smart
account so the chain — not just the client — says no.
