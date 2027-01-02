import test from "node:test";
import assert from "node:assert/strict";
import { isValidPaymentDate, normalizeGhsAmount, normalizePositiveGhsAmount } from "./fee-integrity.mjs";

test("normalizes finite non-negative GHS amounts to pesewas", () => {
  assert.equal(normalizeGhsAmount("12.345"), 12.35);
  assert.equal(normalizeGhsAmount(0), 0);
  assert.equal(normalizeGhsAmount(-1), null);
  assert.equal(normalizeGhsAmount("Infinity"), null);
  assert.equal(normalizeGhsAmount(""), null);
  assert.equal(normalizePositiveGhsAmount("0.004"), null);
  assert.equal(normalizePositiveGhsAmount("0.01"), 0.01);
});

test("accepts only real payment dates no later than today", () => {
  assert.equal(isValidPaymentDate("2026-02-28", "2026-02-28"), true);
  assert.equal(isValidPaymentDate("2026-02-29", "2026-03-01"), false);
  assert.equal(isValidPaymentDate("2026-03-02", "2026-03-01"), false);
  assert.equal(isValidPaymentDate("2026-2-1", "2026-03-01"), false);
});
