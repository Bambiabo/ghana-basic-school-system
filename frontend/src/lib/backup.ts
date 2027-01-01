import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { CLASSES, SCHOOL } from "@/lib/school";

type Doc = Record<string, any>;

const COLLECTIONS = ["students", "attendance", "scores", "comments", "feeStructures", "studentFees", "payments", "users"];

async function readAll() {
  const data: Record<string, Doc[]> = {};
  const failed: string[] = [];
  for (const name of COLLECTIONS) {
    try {
      const snap = await getDocs(collection(db, name));
      data[name] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) {
      console.error(name, e);
      data[name] = [];
      failed.push(name);
    }
  }
  return { data, failed };
}

const fileStamp = () => new Date().toISOString().slice(0, 10);
const fileBase = () => SCHOOL.shortName.replace(/[^a-z0-9]+/gi, "-");

export async function downloadJsonBackup() {
  const { data } = await readAll();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${fileBase()}-technical-backup-${fileStamp()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

const stampText = (d: Date) =>
  d.toLocaleString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

const cv = (x: any): string | number | null => {
  if (x === undefined || x === null || x === "") return null;
  if (typeof x === "number") return Number.isFinite(x) ? x : null;
  if (typeof x === "boolean") return x ? "Yes" : "No";
  if (typeof x === "object") {
    if (typeof x.toDate === "function") return stampText(x.toDate());
    if (x instanceof Date) return stampText(x);
    if (Array.isArray(x)) {
      return x
        .map(i => (i && typeof i === "object" ? Object.values(i).map(v => String(cv(v) ?? "")).join(" ") : String(cv(i) ?? "")))
        .join("; ");
    }
    return JSON.stringify(x);
  }
  const s = String(x);
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) return stampText(d);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
  return s;
};

const pretty = (k: string) =>
  k.replace(/\./g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/^./, c => c.toUpperCase());

const head = (value: string) => ({ value, fontWeight: "bold", color: "#FFFFFF", backgroundColor: "#312E81" });

function table(sheet: string, headers: string[], rows: any[][]) {
  const columns = headers.map((h, i) => {
    let w = h.length + 4;
    for (const r of rows) if (r[i] !== null && r[i] !== undefined) w = Math.max(w, String(r[i]).length + 2);
    return { width: Math.min(45, Math.max(10, w)) };
  });
  return { sheet, data: [headers.map(head), ...rows], columns, stickyRowsCount: 1, orientation: "landscape" };
}

const flatten = (obj: Doc, prefix = "", out: Doc = {}) => {
  for (const [k, v] of Object.entries(obj)) {
    const plain = v && typeof v === "object" && !Array.isArray(v) && typeof (v as any).toDate !== "function" && !(v instanceof Date);
    if (plain) flatten(v as Doc, `${prefix}${k}.`, out);
    else out[`${prefix}${k}`] = v;
  }
  return out;
};

function generic(sheet: string, docs: Doc[], students: Record<string, Doc>) {
  const rows = docs.map(d => flatten(d));
  rows.forEach(r => {
    const s = students[r.studentId];
    if (s) {
      r.studentName = r.studentName || s.name;
      r.admissionNumber = r.admissionNumber || s.admissionNumber;
      r.class = r.class || s.class;
    }
  });
  const hidden = /^(id|uid|recordedBy)$|Id$|Uid$/;
  const seen: string[] = [];
  rows.forEach(r => Object.keys(r).forEach(k => { if (!hidden.test(k) && !seen.includes(k)) seen.push(k); }));
  const priority = ["studentName", "admissionNumber", "class", "academicYear", "year", "term", "date"];
  const keys = [...priority.filter(k => seen.includes(k)), ...seen.filter(k => !priority.includes(k))];
  if (rows.some(r => r.date)) rows.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  else rows.sort((a, b) => String(a.studentName || a.name || "").localeCompare(String(b.studentName || b.name || "")));
  return table(sheet, keys.map(pretty), rows.map(r => keys.map(k => cv(r[k]))));
}

const num = (x: any) => (typeof x === "number" && Number.isFinite(x) ? x : null);

function scoresSheet(docs: Doc[], students: Record<string, Doc>) {
  const rows = docs.map(d => {
    const s = students[d.studentId] || {};
    const parts = [d.cat1, d.cat2, d.project].map(num).filter(n => n !== null) as number[];
    const classScore = num(d.classScore) ?? (parts.length ? parts.reduce((a, b) => a + b, 0) : null);
    const exam = num(d.examScore) ?? num(d.exam);
    const total = classScore === null && exam === null ? null : (classScore ?? 0) + (exam ?? 0);
    return {
      name: String(d.studentName || s.name || ""),
      adm: d.admissionNumber || s.admissionNumber || "",
      cls: String(d.class || s.class || ""),
      year: d.academicYear || "",
      term: d.term || "",
      subject: d.subject || "",
      classScore, exam, total,
      updated: d.updatedAt || d.createdAt || "",
    };
  });
  const ci = (c: string) => { const i = CLASSES.indexOf(c); return i < 0 ? 99 : i; };
  rows.sort((a, b) => ci(a.cls) - ci(b.cls) || a.name.localeCompare(b.name) || String(a.year).localeCompare(String(b.year)) || String(a.term).localeCompare(String(b.term)) || String(a.subject).localeCompare(String(b.subject)));
  return table(
    "Scores",
    ["Student", "Admission No.", "Class", "Academic Year", "Term", "Subject", "Class Score", "Exam Score", "Total", "Last Updated"],
    rows.map(r => [cv(r.name), cv(r.adm), cv(r.cls), cv(r.year), cv(r.term), cv(r.subject), r.classScore, r.exam, r.total, cv(r.updated)])
  );
}

export async function downloadExcelBackup(preparedBy: string) {
  const { data, failed } = await readAll();

  const studentMap: Record<string, Doc> = {};
  data.students.forEach(s => { studentMap[s.id] = s; });
  const isActive = (s: Doc) => (s.status || "Active") === "Active";

  const classIndex = (c: string) => { const i = CLASSES.indexOf(c); return i < 0 ? 99 : i; };
  const students = [...data.students].sort(
    (a, b) =>
      Number(!isActive(a)) - Number(!isActive(b)) ||
      classIndex(a.class) - classIndex(b.class) ||
      String(a.name || "").localeCompare(String(b.name || ""))
  );
  const studentRows = students.map((s, i) => [
    i + 1, cv(s.admissionNumber), cv(s.name), cv(s.class), cv(s.gender), cv(s.dateOfBirth), cv(s.admissionDate),
    s.status || "Active", cv(s.statusDate), cv(s.statusReason), cv(s.guardianName || s.guardian), cv(s.guardianPhone || s.phone),
    cv(s.nhisNumber), s.hasCondition || "Not recorded", cv(s.conditionDetails), cv(s.allergies),
  ]);

  const latest = new Map<string, Doc>();
  data.attendance.forEach(a => {
    const key = `${a.studentId}_${a.date}`;
    const prev = latest.get(key);
    if (!prev || String(a.updatedAt || a.createdAt || "") >= String(prev.updatedAt || prev.createdAt || "")) latest.set(key, a);
  });
  const attendance = [...latest.values()].sort(
    (a, b) =>
      String(b.date || "").localeCompare(String(a.date || "")) ||
      classIndex(a.class) - classIndex(b.class) ||
      String(a.studentName || "").localeCompare(String(b.studentName || ""))
  );
  const attendanceRows = attendance.map(a => [
    cv(a.date), cv(a.class), cv(a.studentName || studentMap[a.studentId]?.name),
    cv(a.admissionNumber || studentMap[a.studentId]?.admissionNumber), cv(a.status), cv(a.term), cv(a.academicYear),
  ]);

  const staff = [...data.users].sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  const cap = (x: any) => (x ? String(x).charAt(0).toUpperCase() + String(x).slice(1) : null);
  const staffRows = staff.map(u => [cv(u.name), cv(u.email), cap(u.role), cap(u.status)]);

  const summary: any[][] = [
    ["School", SCHOOL.name],
    ["Backup date", stampText(new Date())],
    ["Prepared by", preparedBy || "-"],
    ["Active students", students.filter(isActive).length],
    ["Former students (records kept)", students.filter(s => !isActive(s)).length],
    ["Attendance records", attendance.length],
    ["Score records", data.scores.length],
    ["Comments", data.comments.length],
    ["Payments", data.payments.length],
    ["Staff accounts", staff.length],
  ];
  if (failed.length) summary.push(["Not included (no access)", failed.join(", ")]);

  const sheets: any[] = [
    table("Summary", ["Item", "Details"], summary),
    table(
      "Students",
      ["No.", "Admission No.", "Name", "Class", "Gender", "Date of Birth", "Date of Admission", "Status", "Status Date", "Reason for Leaving", "Guardian", "Guardian Phone", "NHIS Number", "Illness / Condition", "Condition Details", "Allergies"],
      studentRows
    ),
    table("Attendance", ["Date", "Class", "Student", "Admission No.", "Status", "Term", "Academic Year"], attendanceRows),
  ];
  if (data.scores.length) sheets.push(scoresSheet(data.scores, studentMap));
  const extras: [string, string][] = [
    ["comments", "Comments"], ["feeStructures", "Fee Structures"], ["studentFees", "Fee Adjustments"], ["payments", "Payments"],
  ];
  for (const [key, name] of extras) if (data[key].length) sheets.push(generic(name, data[key], studentMap));
  sheets.push(table("Staff", ["Name", "Email", "Role", "Status"], staffRows));

  // @ts-ignore
  const mod: any = await import("write-excel-file/browser");
  await mod.default(sheets).toFile(`${fileBase()}-backup-${fileStamp()}.xlsx`);
}