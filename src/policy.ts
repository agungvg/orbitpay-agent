/**
 * OrbitPay policy engine.
 *
 * The agent never decides how much it may spend — the owner does, in a
 * declarative policy. Every payment intent is evaluated against the policy
 * BEFORE anything is signed. A denied intent produces a machine-readable
 * decision and no transaction is ever built.
 *
 * Amounts are handled as integer stroops (1 XLM = 10^7 stroops) via bigint,
 * so caps compare exactly — no floating-point drift on money.
 */

export const STROOPS_PER_XLM = 10_000_000n;

/** Parse a decimal XLM string ("12", "12.5", "0.0000001") into stroops. */
export function xlmToStroops(value: string): bigint {
  if (!/^\d+(\.\d{1,7})?$/.test(value.trim())) {
    throw new Error(`invalid XLM amount: ${JSON.stringify(value)} (max 7 decimals)`);
  }
  const [whole, frac = ""] = value.trim().split(".");
  return BigInt(whole) * STROOPS_PER_XLM + BigInt(frac.padEnd(7, "0") || "0");
}

/** Format stroops back to a minimal decimal XLM string. */
export function stroopsToXlm(stroops: bigint): string {
  const whole = stroops / STROOPS_PER_XLM;
  const frac = (stroops % STROOPS_PER_XLM).toString().padStart(7, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}

export interface Policy {
  /** Master stop. When true, every payment is denied. Owner-controlled. */
  killSwitch: boolean;
  /** Maximum single payment, decimal XLM string. */
  perTxCapXlm: string;
  /** Maximum total per UTC day, decimal XLM string. */
  dailyCapXlm: string;
  /** Destination account IDs the agent may pay. Empty = pay nobody. */
  allowlist: string[];
  /** Assets the agent may send. "XLM" is native; others are "CODE:ISSUER". */
  allowedAssets: string[];
  /** Require a non-empty purpose string on every intent (audit trail). */
  requirePurpose: boolean;
}

export const DEFAULT_POLICY: Policy = {
  killSwitch: false,
  perTxCapXlm: "25",
  dailyCapXlm: "100",
  allowlist: [],
  allowedAssets: ["XLM"],
  requirePurpose: true,
};

export interface PaymentIntent {
  /** Destination Stellar account ID (G...). */
  to: string;
  /** Decimal XLM amount string. */
  amountXlm: string;
  /** "XLM" or "CODE:ISSUER". */
  asset: string;
  /** Human/agent-readable reason, bound into the memo hash. */
  purpose: string;
  /** Caller-supplied idempotency / invoice reference. */
  invoiceId: string;
  /** ISO timestamp after which the intent must not execute. */
  expiresAt?: string;
}

export type DenyCode =
  | "KILL_SWITCH"
  | "NOT_ALLOWLISTED"
  | "ASSET_NOT_ALLOWED"
  | "PER_TX_CAP"
  | "DAILY_CAP"
  | "PURPOSE_REQUIRED"
  | "EXPIRED"
  | "INVALID_AMOUNT"
  | "INVALID_DESTINATION";

export interface Decision {
  allowed: boolean;
  code: DenyCode | "OK";
  reason: string;
  amountStroops: string;
  /** Daily spend after this payment if allowed (stroops, string). */
  projectedDailyStroops: string;
}

const ACCOUNT_ID = /^G[A-Z2-7]{55}$/;

export function evaluateIntent(
  intent: PaymentIntent,
  policy: Policy,
  spentTodayStroops: bigint,
  now: Date = new Date(),
): Decision {
  let amount: bigint;
  try {
    amount = xlmToStroops(intent.amountXlm);
    if (amount <= 0n) throw new Error("amount must be positive");
  } catch (e) {
    return deny("INVALID_AMOUNT", (e as Error).message, 0n, spentTodayStroops);
  }
  const projected = spentTodayStroops + amount;

  if (policy.killSwitch) {
    return deny("KILL_SWITCH", "kill switch is on — all agent payments are halted", amount, projected);
  }
  if (!ACCOUNT_ID.test(intent.to)) {
    return deny("INVALID_DESTINATION", "destination is not a valid Stellar account ID", amount, projected);
  }
  if (!policy.allowlist.includes(intent.to)) {
    return deny("NOT_ALLOWLISTED", "destination is not on the owner allowlist", amount, projected);
  }
  if (!policy.allowedAssets.includes(intent.asset)) {
    return deny("ASSET_NOT_ALLOWED", `asset ${intent.asset} is not in allowedAssets`, amount, projected);
  }
  if (policy.requirePurpose && !intent.purpose.trim()) {
    return deny("PURPOSE_REQUIRED", "policy requires a purpose on every payment", amount, projected);
  }
  if (intent.expiresAt && now.getTime() > Date.parse(intent.expiresAt)) {
    return deny("EXPIRED", `intent expired at ${intent.expiresAt}`, amount, projected);
  }
  if (amount > xlmToStroops(policy.perTxCapXlm)) {
    return deny(
      "PER_TX_CAP",
      `${intent.amountXlm} XLM exceeds per-transaction cap of ${policy.perTxCapXlm} XLM`,
      amount,
      projected,
    );
  }
  if (projected > xlmToStroops(policy.dailyCapXlm)) {
    return deny(
      "DAILY_CAP",
      `daily spend would reach ${stroopsToXlm(projected)} XLM, over the ${policy.dailyCapXlm} XLM daily cap`,
      amount,
      projected,
    );
  }
  return {
    allowed: true,
    code: "OK",
    reason: "within policy",
    amountStroops: amount.toString(),
    projectedDailyStroops: projected.toString(),
  };
}

function deny(code: DenyCode, reason: string, amount: bigint, projected: bigint): Decision {
  return {
    allowed: false,
    code,
    reason,
    amountStroops: amount.toString(),
    projectedDailyStroops: projected.toString(),
  };
}
