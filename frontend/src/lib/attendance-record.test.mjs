import test from "node:test";
import assert from "node:assert/strict";
import { attendanceDocumentId } from "./attendance-record.mjs";

test("uses one stable document ID for each student and school day", () => {
  assert.equal(
    attendanceDocumentId("vibrant-educational-complex", "student-1", "2026-12-29"),
    "attendance_vibrant-educational-complex_student-1_2026-12-29",
  );
});

test("rejects invalid attendance document ID parts and dates", () => {
  assert.throws(() => attendanceDocumentId("school/id", "student-1", "2026-12-29"));
  assert.throws(() => attendanceDocumentId("school", "student/1", "2026-12-29"));
  assert.throws(() => attendanceDocumentId("school", "student-1", "2026-02-30"));
});
