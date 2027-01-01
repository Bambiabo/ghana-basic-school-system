import test from "node:test";
import assert from "node:assert/strict";

function normalizeGhanaPhone(value) {
  const digits = value.trim().replace(/[^\d+]/g, "").replace(/^\+/, "");
  if (/^233\d{9}$/.test(digits)) return digits;
  if (/^0\d{9}$/.test(digits)) return `233${digits.slice(1)}`;
  return null;
}

test("normalizes Ghana local and international phone numbers", () => {
  assert.equal(normalizeGhanaPhone("024 123 4567"), "233241234567");
  assert.equal(normalizeGhanaPhone("+233 24 123 4567"), "233241234567");
});

test("rejects malformed Ghana phone numbers", () => {
  assert.equal(normalizeGhanaPhone("12345"), null);
  assert.equal(normalizeGhanaPhone("+441234567890"), null);
});
