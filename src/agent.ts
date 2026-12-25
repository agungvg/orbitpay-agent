/**
 * OrbitPayAgent — the guarded payment flow an AI agent actually calls.
 *
 * Order of operations is the safety story:
 *   1. evaluate intent against owner policy (caps / allowlist / kill switch)
 *   2. only if allowed: bind intent hash into the memo, sign, submit
 *   3. record spend + issue a selectively-disclosable receipt
 * A denied intent never reaches step 2 — no transaction is built or signed.
 */
import { evaluateIntent, type Decision, type PaymentIntent, type Policy } from "./policy.js";
import { intentHashBytes, intentHashHex, type BoundIntent } from "./intent.js";
import { createReceipt, type PrivateReceipt } from "./receipt.js";
import { submitPayment, type PaymentResult, type StellarConfig, TESTNET } from "./stellar.js";
import { Keypair } from "@stellar/stellar-sdk";

export interface SpendRecord {
  dateUtc: string;
  amountStroops: string;
  txHash: string;
  invoiceId: string;
}

export interface AgentState {
  policy: Policy;
  spend: SpendRecord[];
}

export interface PayOutcome {
  decision: Decision;
  intentHash: string;
  payment?: PaymentResult;
  receipt?: PrivateReceipt;
}

export class OrbitPayAgent {
  readonly publicKey: string;

  constructor(
    private readonly secretKey: string,
    readonly state: AgentState,
    private readonly cfg: StellarConfig = TESTNET,
  ) {
    this.publicKey = Keypair.fromSecret(secretKey).publicKey();
  }

  spentTodayStroops(now: Date = new Date()): bigint {
    const today = now.toISOString().slice(0, 10);
    return this.state.spend
      .filter((s) => s.dateUtc === today)
      .reduce((sum, s) => sum + BigInt(s.amountStroops), 0n);
  }

  /** Dry-run policy check. Safe for an agent to call before proposing a payment. */
  evaluate(intent: PaymentIntent, now: Date = new Date()): Decision {
    return evaluateIntent(intent, this.state.policy, this.spentTodayStroops(now), now);
  }

  async pay(intent: PaymentIntent, now: Date = new Date()): Promise<PayOutcome> {
    const bound: BoundIntent = { ...intent, from: this.publicKey, network: this.cfg.network };
    const hash = intentHashHex(bound);
    const decision = this.evaluate(intent, now);
    if (!decision.allowed) {
      return { decision, intentHash: hash };
    }
    const payment = await submitPayment(
      this.cfg,
      this.secretKey,
      intent.to,
      intent.amountXlm,
      intent.asset,
      intentHashBytes(bound),
    );
    this.state.spend.push({
      dateUtc: now.toISOString().slice(0, 10),
      amountStroops: decision.amountStroops,
      txHash: payment.hash,
      invoiceId: intent.invoiceId,
    });
    const receipt = createReceipt({
      payer: this.publicKey,
      payee: intent.to,
      amountXlm: intent.amountXlm,
      asset: intent.asset,
      purpose: intent.purpose,
      invoiceId: intent.invoiceId,
      txHash: payment.hash,
      ledger: String(payment.ledger),
      network: this.cfg.network,
      intentHash: hash,
      timestampUtc: now.toISOString(),
    });
    return { decision, intentHash: hash, payment, receipt };
  }
}
