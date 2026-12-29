import test from "node:test";
import assert from "node:assert/strict";
import { validateAssessment, validatePassword } from "../src/validation.js";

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
