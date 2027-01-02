import test from "node:test";
import assert from "node:assert/strict";
import {
  hasExactAttendanceRoster,
  isValidCalendarDate,
  normalizeAcademicTerm,
  normalizeAcademicYear,
  validateAssessment,
  validatePassword,
} from "../src/validation.js";

test("accepts valid 30/70 assessment scores", () => {
  assert.equal(validateAssessment(30, 70), true);
  assert.equal(validateAssessment(25, 60), true);
  assert.equal(validateAssessment(0, 0), true);
});

test("rejects out-of-range assessment scores", () => {
  assert.equal(validateAssessment(31, 70), false);
  assert.equal(validateAssessment(30, 71), false);
  assert.equal(validateAssessment(-1, 50), false);
  assert.equal(validateAssessment(25.5, 60), false);
});

test("requires a strong password", () => {
  assert.equal(validatePassword("Secure123!"), true);
  assert.equal(validatePassword("password"), false);
  assert.equal(validatePassword("Password1"), false);
});

test("accepts only real ISO attendance dates", () => {
  assert.equal(isValidCalendarDate("2026-12-29"), true);
  assert.equal(isValidCalendarDate("2026-02-30"), false);
  assert.equal(isValidCalendarDate("2026-2-09"), false);
});

test("requires one valid attendance status for every roster student", () => {
  assert.equal(hasExactAttendanceRoster({ "1": "Present", "2": "Late" }, [1, 2]), true);
  assert.equal(hasExactAttendanceRoster({ "1": "Present" }, [1, 2]), false);
  assert.equal(hasExactAttendanceRoster({ "1": "Present", "3": "Absent" }, [1, 2]), false);
  assert.equal(hasExactAttendanceRoster({ "1": "Present", "2": "Unknown" }, [1, 2]), false);
  assert.equal(hasExactAttendanceRoster([], []), false);
});

test("normalizes valid academic years and terms to canonical labels", () => {
  assert.equal(normalizeAcademicYear(" 2026/2027 "), "2026/2027");
  assert.equal(normalizeAcademicYear("2026/2028"), null);
  assert.equal(normalizeAcademicTerm("term1"), "Term 1");
  assert.equal(normalizeAcademicTerm("2nd Term"), "Term 2");
  assert.equal(normalizeAcademicTerm("Term 4"), null);
});
