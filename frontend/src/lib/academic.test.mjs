import test from "node:test";
import assert from "node:assert/strict";
import { academicTermQueryValues, isAcademicYear, normalizeAcademicTerm, normalizeAcademicYear } from "./academic.ts";

test("accepts consecutive Ghana academic year labels", () => {
  assert.equal(isAcademicYear("2026/2027"), true);
  assert.equal(isAcademicYear("2025/2026"), true);
});

test("rejects malformed or non-consecutive academic years", () => {
  assert.equal(isAcademicYear("2026"), false);
  assert.equal(isAcademicYear("2026-2027"), false);
  assert.equal(isAcademicYear("2026/2028"), false);
});

test("normalizes valid academic years and terms", () => {
  assert.equal(normalizeAcademicYear(" 2026/2027 "), "2026/2027");
  assert.equal(normalizeAcademicYear("2026/2028"), null);
  assert.equal(normalizeAcademicTerm("term1"), "Term 1");
  assert.equal(normalizeAcademicTerm("2nd Term"), "Term 2");
  assert.equal(normalizeAcademicTerm("Term 4"), null);
  assert.ok(academicTermQueryValues("Term 1").includes("first term"));
  assert.deepEqual(academicTermQueryValues("Term 4"), []);
});
