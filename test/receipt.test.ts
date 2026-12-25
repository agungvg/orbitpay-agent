import { test } from "node:test";
import assert from "node:assert/strict";
import { createReceipt, disclose, verifyDisclosure } from "../src/receipt.js";
import { intentHashHex, verifyMemoBinding, type BoundIntent } from "../src/intent.js";

const fields = {
  payer: "G" + "A".repeat(55),
  payee: "G" + "B".repeat(55),
  amountXlm: "5",
  purpose: "api credits",
  invoiceId: "inv-1",
  txHash: "abc123",
};

test("selective disclosure verifies revealed fields, hides the rest", () => {
  const receipt = createReceipt(fields);
  const d = disclose(receipt, ["amountXlm", "purpose", "txHash"]);
  const verdict = verifyDisclosure(d);
  assert.equal(verdict.valid, true);
  assert.deepEqual(verdict.hiddenFields.sort(), ["invoiceId", "payee", "payer"]);
  // Hidden values do not appear anywhere in the disclosure.
  const serialized = JSON.stringify(d);
  assert.ok(!serialized.includes(fields.payee));
  assert.ok(!serialized.includes(fields.invoiceId));
});

test("tampered disclosed value fails verification", () => {
  const receipt = createReceipt(fields);
  const d = disclose(receipt, ["amountXlm"]);
  d.disclosed.amountXlm.value = "5000";
  assert.equal(verifyDisclosure(d).valid, false);
});

test("tampered commitment set fails root check", () => {
  const receipt = createReceipt(fields);
  const d = disclose(receipt, ["amountXlm"]);
  d.commitments.purpose = "0".repeat(64);
  const verdict = verifyDisclosure(d);
  assert.equal(verdict.rootMatches, false);
  assert.equal(verdict.valid, false);
});

test("same fields produce different commitments (random salts)", () => {
  assert.notEqual(createReceipt(fields).receiptRoot, createReceipt(fields).receiptRoot);
});

test("intent hash binds every field and verifies against memo hex", () => {
  const intent: BoundIntent = {
    from: fields.payer,
    to: fields.payee,
    amountXlm: "5",
    asset: "XLM",
    purpose: "api credits",
    invoiceId: "inv-1",
    network: "testnet",
  };
  const hash = intentHashHex(intent);
  assert.equal(hash.length, 64);
  assert.ok(verifyMemoBinding(intent, hash));
  assert.ok(!verifyMemoBinding({ ...intent, purpose: "something else" }, hash));
  assert.ok(!verifyMemoBinding({ ...intent, amountXlm: "6" }, hash));
  assert.ok(!verifyMemoBinding({ ...intent, network: "mainnet" }, hash));
});
