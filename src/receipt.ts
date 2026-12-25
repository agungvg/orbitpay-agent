/**
 * Selectively-disclosable receipts.
 *
 * Honest scope: this is NOT zero-knowledge. It is a salted-commitment scheme:
 * every receipt field is committed as sha256(salt || field || value) with an
 * independent random salt per field. The owner can later reveal any subset of
 * fields (value + that field's salt) to a verifier — an auditor, a tax tool,
 * a counterparty — who can check the revealed fields against the commitments
 * and against the on-chain memo hash, while unrevealed fields stay hidden
 * behind their salts. Commitments alone reveal nothing about low-entropy
 * values because the salt is 128-bit random.
 */
import { createHash, randomBytes } from "node:crypto";
import { canonicalJson } from "./intent.js";

export type ReceiptFields = Record<string, string>;

export interface PrivateReceipt {
  version: 1;
  fields: ReceiptFields;
  salts: Record<string, string>;
  commitments: Record<string, string>;
  /** sha256 over the sorted commitment map — one fingerprint for the whole receipt. */
  receiptRoot: string;
}

export interface Disclosure {
  version: 1;
  commitments: Record<string, string>;
  receiptRoot: string;
  disclosed: Record<string, { value: string; salt: string }>;
}

function commit(field: string, value: string, salt: string): string {
  return createHash("sha256").update(`${salt}|${field}|${value}`, "utf8").digest("hex");
}

function rootOf(commitments: Record<string, string>): string {
  return createHash("sha256").update(canonicalJson(commitments), "utf8").digest("hex");
}

export function createReceipt(fields: ReceiptFields): PrivateReceipt {
  const salts: Record<string, string> = {};
  const commitments: Record<string, string> = {};
  for (const [field, value] of Object.entries(fields)) {
    const salt = randomBytes(16).toString("hex");
    salts[field] = salt;
    commitments[field] = commit(field, value, salt);
  }
  return { version: 1, fields, salts, commitments, receiptRoot: rootOf(commitments) };
}

/** Reveal only `fieldsToReveal`; everything else stays commitment-only. */
export function disclose(receipt: PrivateReceipt, fieldsToReveal: string[]): Disclosure {
  const disclosed: Disclosure["disclosed"] = {};
  for (const field of fieldsToReveal) {
    if (!(field in receipt.fields)) throw new Error(`unknown receipt field: ${field}`);
    disclosed[field] = { value: receipt.fields[field], salt: receipt.salts[field] };
  }
  return {
    version: 1,
    commitments: receipt.commitments,
    receiptRoot: receipt.receiptRoot,
    disclosed,
  };
}

export interface DisclosureVerdict {
  valid: boolean;
  rootMatches: boolean;
  fields: Record<string, boolean>;
  hiddenFields: string[];
}

export function verifyDisclosure(disclosure: Disclosure): DisclosureVerdict {
  const fields: Record<string, boolean> = {};
  for (const [field, { value, salt }] of Object.entries(disclosure.disclosed)) {
    fields[field] = disclosure.commitments[field] === commit(field, value, salt);
  }
  const rootMatches = rootOf(disclosure.commitments) === disclosure.receiptRoot;
  const hiddenFields = Object.keys(disclosure.commitments).filter((f) => !(f in disclosure.disclosed));
  return {
    valid: rootMatches && Object.values(fields).every(Boolean),
    rootMatches,
    fields,
    hiddenFields,
  };
}
