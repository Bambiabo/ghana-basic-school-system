import test from "node:test";
import assert from "node:assert/strict";

function isAcademicYear(value) {
  const match = /^(\d{4})\/(\d{4})$/.exec(value.trim());
  return Boolean(match && Number(match[2]) === Number(match[1]) + 1);
}

test("accepts consecutive Ghana academic year labels", () => {
  assert.equal(isAcademicYear("2026/2027"), true);
  assert.equal(isAcademicYear("2025/2026"), true);
});

test("rejects malformed or non-consecutive academic years", () => {
  assert.equal(isAcademicYear("2026"), false);
  assert.equal(isAcademicYear("2026-2027"), false);
  assert.equal(isAcademicYear("2026/2028"), false);
});
