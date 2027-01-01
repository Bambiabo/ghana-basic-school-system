import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const execute = process.argv.includes("--execute");

initializeApp({
  credential: applicationDefault(),
  projectId: process.env.FIREBASE_PROJECT_ID,
});

const db = getFirestore();
const snapshot = await db.collection("attendance").get();
const groups = new Map();

for (const record of snapshot.docs) {
  const data = record.data();
  const key = [data.schoolId || "unknown-school", data.studentId || "unknown-student", data.date || "unknown-date"].join("|");
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push({ id: record.id, data });
}

const duplicateGroups = [...groups.entries()]
  .map(([key, records]) => ({ key, records }))
  .filter(({ records }) => records.length > 1);

const deletions = duplicateGroups.flatMap(({ records }) => {
  const kept = records
    .slice()
    .sort((a, b) => String(b.data.updatedAt || b.data.createdAt || "").localeCompare(
      String(a.data.updatedAt || a.data.createdAt || ""),
    ))[0];
  return records.filter((record) => record.id !== kept.id);
});

console.log(JSON.stringify({
  mode: execute ? "execute" : "dry-run",
  attendanceRecords: snapshot.size,
  duplicateGroups: duplicateGroups.length,
  recordsToDelete: deletions.length,
  examples: duplicateGroups.slice(0, 20).map(({ key, records }) => ({
    key,
    documentIds: records.map((record) => record.id),
  })),
}, null, 2));

if (!execute) {
  console.log("No records were deleted. Re-run with --execute only after review.");
  process.exit(0);
}

const batch = db.batch();
for (const record of deletions) {
  batch.delete(db.collection("attendance").doc(record.id));
}
await batch.commit();
console.log(`Deleted ${deletions.length} duplicate attendance records.`);
