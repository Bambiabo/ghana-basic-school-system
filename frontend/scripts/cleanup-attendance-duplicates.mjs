import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { attendanceDocumentId } from "../src/lib/attendance-record.mjs";

const execute = process.argv.includes("--execute");

initializeApp({
  credential: applicationDefault(),
  projectId: process.env.FIREBASE_PROJECT_ID,
});

const db = getFirestore();
const snapshot = await db.collection("attendance").get();
const groups = new Map();
let skippedRecords = 0;

for (const record of snapshot.docs) {
  const data = record.data();
  if (typeof data.schoolId !== "string" || !data.schoolId
    || typeof data.studentId !== "string" || !data.studentId
    || typeof data.date !== "string"
    || typeof data.class !== "string" || !data.class
    || typeof data.academicYear !== "string" || !/^\d{4}\/\d{4}$/.test(data.academicYear)
    || !["Term 1", "Term 2", "Term 3"].includes(data.term)
    || !["Present", "Absent", "Late", "Excused"].includes(data.status)) {
    skippedRecords += 1;
    continue;
  }
  let canonicalId;
  try {
    canonicalId = attendanceDocumentId(data.schoolId, data.studentId, data.date);
  } catch {
    skippedRecords += 1;
    continue;
  }
  const key = [data.schoolId, data.studentId, data.date].join("|");
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push({ id: record.id, canonicalId, data });
}

function recordTime(record) {
  const timestamp = record.data.updatedAt || record.data.createdAt;
  if (timestamp && typeof timestamp.toMillis === "function") return timestamp.toMillis();
  if (timestamp instanceof Date) return timestamp.getTime();
  return typeof timestamp === "string" ? Date.parse(timestamp) || 0 : 0;
}

const migrations = [...groups.entries()]
  .map(([key, records]) => {
    const canonicalId = records[0].canonicalId;
    const winner = records.slice().sort((a, b) =>
      recordTime(b) - recordTime(a)
      || Number(b.id === canonicalId) - Number(a.id === canonicalId)
      || a.id.localeCompare(b.id),
    )[0];
    return {
      key,
      records,
      canonicalId,
      winner,
      deletions: records.filter((record) => record.id !== canonicalId),
      needsWrite: winner.id !== canonicalId,
    };
  })
  .filter(({ records, needsWrite }) => records.length > 1 || needsWrite);
const deletions = migrations.flatMap(({ deletions: toDelete }) => toDelete);
const writes = migrations.filter(({ needsWrite }) => needsWrite);

console.log(JSON.stringify({
  mode: execute ? "execute" : "dry-run",
  attendanceRecords: snapshot.size,
  duplicateGroups: migrations.filter(({ records }) => records.length > 1).length,
  legacyRecordsToMove: writes.length,
  recordsToDelete: deletions.length,
  skippedInvalidRecords: skippedRecords,
  examples: migrations.slice(0, 20).map(({ key, records, canonicalId }) => ({
    key,
    documentIds: records.map((record) => record.id),
    canonicalId,
  })),
}, null, 2));

if (!execute) {
  console.log("No records were deleted. Re-run with --execute only after review.");
  process.exit(0);
}

const operations = [
  ...writes.map(({ canonicalId, winner }) => ({
    type: "set",
    id: canonicalId,
    data: {
      schoolId: winner.data.schoolId,
      studentId: winner.data.studentId,
      ...(typeof winner.data.studentName === "string" ? { studentName: winner.data.studentName } : {}),
      class: winner.data.class,
      academicYear: winner.data.academicYear,
      term: winner.data.term,
      date: winner.data.date,
      status: winner.data.status,
      ...(winner.data.createdAt ? { createdAt: winner.data.createdAt } : {}),
      updatedAt: winner.data.updatedAt || winner.data.createdAt || new Date().toISOString(),
    },
  })),
  ...deletions.map((record) => ({ type: "delete", id: record.id })),
];
for (let offset = 0; offset < operations.length; offset += 450) {
  const batch = db.batch();
  for (const operation of operations.slice(offset, offset + 450)) {
    const reference = db.collection("attendance").doc(operation.id);
    if (operation.type === "set") batch.set(reference, operation.data);
    else batch.delete(reference);
  }
  await batch.commit();
}
console.log(`Moved ${writes.length} legacy records and deleted ${deletions.length} duplicate records.`);
