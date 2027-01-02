import test from "node:test";
import assert from "node:assert/strict";
import { normalizeStudentDetails } from "./student-validation.mjs";

const classes = ["Basic 1", "Basic 2"];
const student = {
  name: "  Ama Mensah ",
  class: "Basic 1",
  gender: "Female",
  dateOfBirth: "2015-04-12",
  guardianName: "  Kofi Mensah ",
  guardianPhone: "024 123 4567",
};

test("normalizes student identity and guardian contact fields", () => {
  assert.deepEqual(normalizeStudentDetails(student, classes, "2026-01-01"), {
    name: "Ama Mensah",
    class: "Basic 1",
    gender: "Female",
    dateOfBirth: "2015-04-12",
    guardianName: "Kofi Mensah",
    guardianPhone: "233241234567",
  });
});

test("rejects invalid student identity, class, date, and contact data", () => {
  assert.throws(() => normalizeStudentDetails({ ...student, name: "  " }, classes), /Student name/);
  assert.throws(() => normalizeStudentDetails({ ...student, class: "Unknown" }, classes), /valid class/);
  assert.throws(() => normalizeStudentDetails({ ...student, dateOfBirth: "2026-12-01" }, classes, "2026-01-01"), /not in the future/);
  assert.throws(() => normalizeStudentDetails({ ...student, guardianPhone: "123" }, classes), /valid Ghana guardian phone/);
});
