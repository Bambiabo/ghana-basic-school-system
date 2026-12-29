import test from "node:test";
import assert from "node:assert/strict";
import {
  getFinalScore,
  getLegacyAssessmentMigration,
  normalizeAssessment,
  validateAssessmentPair,
} from "./assessment.ts";

test("validates the 30/70 assessment limits and total", () => {
  assert.equal(validateAssessmentPair("25", "60"), null);
  assert.equal(validateAssessmentPair("30", "70"), null);
  assert.match(validateAssessmentPair("31", "60"), /Class Score/);
  assert.match(validateAssessmentPair("25", "71"), /Examination Score/);
  assert.match(validateAssessmentPair("25", ""), /both assessment scores/);
});

test("calculates totals only when both scores are present", () => {
  assert.equal(getFinalScore({ classScore: 25, examScore: 60 }), 85);
  assert.equal(getFinalScore({ classScore: 25, examScore: null }), null);
  assert.equal(getFinalScore({ classScore: 31, examScore: 60 }), null);
  assert.equal(getFinalScore({ classScore: 25, examScore: Number.NaN }), null);
});

test("migrates a complete legacy record without changing its original values", () => {
  const legacy = { cat1: 8, cat2: 9, project: 8, exam: 60 };
  const converted = getLegacyAssessmentMigration(legacy);
  assert.deepEqual(converted, { classScore: 25, examScore: 60 });
  assert.deepEqual(legacy, { cat1: 8, cat2: 9, project: 8, exam: 60 });
  assert.deepEqual(normalizeAssessment(legacy), converted);
});

test("does not invent missing legacy scores", () => {
  const incomplete = { cat1: 8, cat2: 9, exam: 60 };
  assert.equal(getLegacyAssessmentMigration(incomplete), null);
  assert.deepEqual(normalizeAssessment(incomplete), { classScore: null, examScore: 60 });
});

test("does not replace invalid new scores with legacy component values", () => {
  assert.deepEqual(
    normalizeAssessment({ classScore: 31, examScore: 60, cat1: 8, cat2: 9, project: 8, exam: 60 }),
    { classScore: null, examScore: 60 },
  );
});
