# OrbitPay — demo script (2–3 min, English)

Video: `docs/demo.mp4` (local file, not in git). Narration below is the exact
TTS script; captions are burned in.

1. **Hook (0:00)** — "AI agents got wallets in 2026. But would you hand your
   agent a hot key with no limits? OrbitPay is the brake pedal: agent
   payments on Stellar, inside limits the owner sets."
   *Screen: logo + headline.*
2. **Policy (0:20)** — "The owner writes a policy: twenty-five XLM per
   transaction, thirty per day, one allowlisted vendor, and a kill switch.
   The agent only proposes. The policy decides, before anything is signed."
   *Screen: policy table.*
3. **Settled payment (0:45)** — "This payment settled on Stellar testnet:
   five XLM for API credits, ledger six four three two two three nine. The
   memo is the SHA-256 hash of the full intent, so the chain proves what the
   payment was for."
   *Screen: evidence table, tx hash.*
4. **Denials (1:10)** — "Four payments never existed. Forty XLM broke the
   per-transaction cap. A stranger was not allowlisted. The kill switch
   halted everything. And a daily cap stopped the last one. Denied intents
   are never signed."
   *Screen: denial rows / playground verdict.*
5. **Receipt (1:40)** — "Every settled payment issues a receipt with salted
   commitments per field. Show an auditor the amount and purpose. Keep the
   counterparty and invoice hidden. Commitments, honestly labelled, not
   zero-knowledge."
   *Screen: receipt table.*
6. **Agent interface + close (2:05)** — "Agents call it over MCP: evaluate,
   pay, disclose, verify. Owners use the CLI. Clone it, run the tests, and
   reproduce the whole testnet run with one command. OrbitPay: your agent
   can pay, inside limits you set."
   *Screen: MCP tools + run commands + logo.*
