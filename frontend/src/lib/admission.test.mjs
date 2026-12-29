import test from "node:test";
import assert from "node:assert/strict";
import { formatAdmissionNumber } from "./admission-number.ts";

test("formats a school-coded admission number with a padded sequence", () => {
  assert.equal(formatAdmissionNumber("VEC", 2026, 1), "VEC/2026/0001");
  assert.equal(formatAdmissionNumber("VEC", 2026, 12345), "VEC/2026/12345");
});

test("rejects invalid school codes, years, and sequences", () => {
  assert.throws(() => formatAdmissionNumber("V.E.C", 2026, 1));
  assert.throws(() => formatAdmissionNumber("VEC", 999, 1));
  assert.throws(() => formatAdmissionNumber("VEC", 2026, 0));
  assert.throws(() => formatAdmissionNumber("VEC", 2026, 1.5));
});
