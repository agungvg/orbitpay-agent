import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluateIntent, xlmToStroops, stroopsToXlm, type Policy } from "../src/policy.js";

const DEST = "G" + "A".repeat(55);
const OTHER = "G" + "B".repeat(55);
const policy: Policy = {
  killSwitch: false,
  perTxCapXlm: "25",
  dailyCapXlm: "100",
  allowlist: [DEST],
  allowedAssets: ["XLM"],
  requirePurpose: true,
};
const intent = { to: DEST, amountXlm: "5", asset: "XLM", purpose: "api credits", invoiceId: "inv-1" };

test("stroop conversion is exact", () => {
  assert.equal(xlmToStroops("1"), 10_000_000n);
  assert.equal(xlmToStroops("0.0000001"), 1n);
  assert.equal(xlmToStroops("12.5"), 125_000_000n);
  assert.equal(stroopsToXlm(125_000_000n), "12.5");
  assert.throws(() => xlmToStroops("1.00000001"));
  assert.throws(() => xlmToStroops("-5"));
});

test("allows a payment within policy", () => {
  const d = evaluateIntent(intent, policy, 0n);
  assert.equal(d.allowed, true);
  assert.equal(d.code, "OK");
});

test("kill switch denies everything", () => {
  const d = evaluateIntent(intent, { ...policy, killSwitch: true }, 0n);
  assert.equal(d.allowed, false);
  assert.equal(d.code, "KILL_SWITCH");
});

test("non-allowlisted destination denied", () => {
  assert.equal(evaluateIntent({ ...intent, to: OTHER }, policy, 0n).code, "NOT_ALLOWLISTED");
});

test("per-tx cap denied, boundary allowed", () => {
  assert.equal(evaluateIntent({ ...intent, amountXlm: "25.0000001" }, policy, 0n).code, "PER_TX_CAP");
  assert.equal(evaluateIntent({ ...intent, amountXlm: "25" }, policy, 0n).allowed, true);
});

test("daily cap counts prior spend", () => {
  const spent = xlmToStroops("96");
  assert.equal(evaluateIntent(intent, policy, spent).code, "DAILY_CAP");
  assert.equal(evaluateIntent({ ...intent, amountXlm: "4" }, policy, spent).allowed, true);
});

test("asset, purpose, expiry, destination guards", () => {
  assert.equal(evaluateIntent({ ...intent, asset: "USDC:GISSUER" }, policy, 0n).code, "ASSET_NOT_ALLOWED");
  assert.equal(evaluateIntent({ ...intent, purpose: " " }, policy, 0n).code, "PURPOSE_REQUIRED");
  assert.equal(
    evaluateIntent({ ...intent, expiresAt: "2020-01-01T00:00:00Z" }, policy, 0n).code,
    "EXPIRED",
  );
  assert.equal(evaluateIntent({ ...intent, to: "not-an-account" }, policy, 0n).code, "INVALID_DESTINATION");
  assert.equal(evaluateIntent({ ...intent, amountXlm: "0" }, policy, 0n).code, "INVALID_AMOUNT");
});
