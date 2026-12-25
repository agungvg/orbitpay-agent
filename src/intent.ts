/**
 * Hash-bound payment intents.
 *
 * The full intent (who, how much, why, which invoice) is canonicalised and
 * SHA-256 hashed. The 32-byte digest rides on-chain as the transaction's
 * memo hash, so anyone holding the intent can prove the on-chain payment
 * corresponds to exactly that intent — and nobody can swap the purpose or
 * invoice after the fact without breaking the binding.
 */
import { createHash } from "node:crypto";
import type { PaymentIntent } from "./policy.js";

/** Deterministic JSON: sorted keys, no whitespace. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

export interface BoundIntent extends PaymentIntent {
  /** Payer account ID, part of the binding. */
  from: string;
  /** Network passphrase label, e.g. "testnet" — prevents cross-network replay of the binding. */
  network: string;
}

export function intentHashHex(intent: BoundIntent): string {
  return createHash("sha256").update(canonicalJson(intent), "utf8").digest("hex");
}

/** 32-byte digest suitable for Stellar Memo.hash. */
export function intentHashBytes(intent: BoundIntent): Buffer {
  return Buffer.from(intentHashHex(intent), "hex");
}

/** Verify an on-chain memo hash (hex, as Horizon returns it) against an intent. */
export function verifyMemoBinding(intent: BoundIntent, memoHashHex: string): boolean {
  return intentHashHex(intent).toLowerCase() === memoHashHex.toLowerCase().replace(/^0x/, "");
}
