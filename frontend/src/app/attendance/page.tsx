"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { canManageAcademicClass, normalizedRole, useAuthGuard } from "@/lib/useAuthGuard";
import { db } from "@/lib/firebase";
import { collection, doc, getDoc, getDocs, query, setDoc, where } from "firebase/firestore";
import Link from "next/link";
import { CLASSES, SCHOOL } from "@/lib/school";
import { ACADEMIC_TERMS, isAcademicTerm, isAcademicYear, normalizeAcademicTerm, normalizeAcademicYear } from "@/lib/academic";
import { attendanceDocumentId } from "@/lib/attendance-record.mjs";
import { writeAuditLog } from "@/lib/audit";

type AttendanceStatus = "Present" | "Absent" | "Late" | "Excused";
type Student = { id: string; name: string; status?: "active" | "former" };

const ATTENDANCE_STATUSES: AttendanceStatus[] = ["Present", "Absent", "Late", "Excused"];

function localDateString(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function attendanceRecordTime(data: Record<string, unknown>) {
  const timestamp = data.updatedAt || data.createdAt;
  if (typeof timestamp === "string") return Date.parse(timestamp) || 0;
  if (timestamp && typeof timestamp === "object" && "toMillis" in timestamp
    && typeof timestamp.toMillis === "function") {
    return timestamp.toMillis();
  }
  return 0;
}

export default function AttendancePage() {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedClass, setSelectedClass] = useState(CLASSES[0] || "Basic 1");
  const [academicYear, setAcademicYear] = useState(SCHOOL.academicYear);
  const [term, setTerm] = useState("Term 1");
  const [today, setToday] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [attendance, setAttendance] = useState<Record<string, AttendanceStatus>>({});
  const [message, setMessage] = useState("");

  const { ready, profile } = useAuthGuard({ requireAcademics: true });
  const effectiveClass = normalizedRole(profile) === "teacher" && profile?.assignedClass
    ? profile.assignedClass
    : selectedClass;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const currentDate = localDateString(new Date());
      setToday(currentDate);
      setSelectedDate(currentDate);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const loadStudents = useCallback(async () => {
    if (!canManageAcademicClass(profile, effectiveClass)) return [];
    const snapshot = await getDocs(query(
      collection(db, "students"),
      where("schoolId", "==", SCHOOL.id),
      where("class", "==", effectiveClass),
    ));
    return snapshot.docs
      .filter((studentDoc) => studentDoc.data().status !== "former")
      .map((studentDoc) => ({
        id: studentDoc.id,
        ...(studentDoc.data() as Omit<Student, "id">),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [effectiveClass, profile]);

  const loadDay = useCallback(async (classStudents: Student[]) => {
    if (!canManageAcademicClass(profile, effectiveClass) || !isAcademicYear(academicYear) || !isAcademicTerm(term)) {
      return {};
    }
    const snapshot = await getDocs(query(
      collection(db, "attendance"),
      where("schoolId", "==", SCHOOL.id),
      where("class", "==", effectiveClass),
      where("date", "==", selectedDate),
    ));
    const classStudentIds = new Set(classStudents.map((student) => student.id));
    const latestRecords = new Map<string, { id: string; data: Record<string, unknown> }>();
    for (const attendanceDoc of snapshot.docs) {
      const data = attendanceDoc.data();
      const studentId = String(data.studentId || "");
      if (!classStudentIds.has(studentId)) continue;
      const existing = latestRecords.get(studentId);
      const isCanonical = attendanceDoc.id === attendanceDocumentId(SCHOOL.id, studentId, selectedDate);
      const existingIsCanonical = existing?.id === attendanceDocumentId(SCHOOL.id, studentId, selectedDate);
      if (!existing || (isCanonical && !existingIsCanonical)
        || (isCanonical === existingIsCanonical && attendanceRecordTime(data) > attendanceRecordTime(existing.data))) {
        latestRecords.set(studentId, { id: attendanceDoc.id, data });
      }
    }
    const records: Record<string, AttendanceStatus> = {};
    for (const [studentId, { data }] of latestRecords) {
      if (normalizeAcademicYear(String(data.academicYear || "")) === academicYear
        && normalizeAcademicTerm(String(data.term || "")) === term
        && typeof data.status === "string" && ATTENDANCE_STATUSES.includes(data.status as AttendanceStatus)) {
        records[studentId] = data.status as AttendanceStatus;
      }
    }
    return records;
  }, [academicYear, effectiveClass, profile, selectedDate, term]);

  useEffect(() => {
    if (!ready || !selectedDate) return;
    let active = true;
    void loadStudents()
      .then(async (nextStudents) => {
        const existingDay = await loadDay(nextStudents);
        if (active) {
          setStudents(nextStudents);
          setAttendance(existingDay);
        }
      })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : "Could not load attendance.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [ready, loadStudents, loadDay, selectedDate]);

  const counts = useMemo(() => {
    const result = { Present: 0, Absent: 0, Late: 0, Excused: 0, unmarked: 0 };
    for (const student of students) {
      const status = attendance[student.id];
      if (status) result[status] += 1;
      else result.unmarked += 1;
    }
    return result;
  }, [attendance, students]);

  function changeDay(update: () => void) {
    setLoading(true);
    setAttendance({});
    setMessage("");
    update();
  }

  function markAttendance(studentId: string, status: AttendanceStatus) {
    setAttendance((current) => ({ ...current, [studentId]: status }));
  }

  function markAllPresent() {
    setAttendance(Object.fromEntries(students.map((student) => [student.id, "Present"])));
  }

  async function saveAttendance() {
    const canonicalYear = normalizeAcademicYear(academicYear);
    const canonicalTerm = normalizeAcademicTerm(term);
    if (!canManageAcademicClass(profile, effectiveClass)) {
      setMessage("You can only mark attendance for your assigned class.");
      return;
    }
    if (!canonicalYear) {
      setMessage("Enter a valid academic year in the format YYYY/YYYY.");
      return;
    }
    if (!canonicalTerm) {
      setMessage("Select a valid academic term.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(selectedDate) || selectedDate > today) {
      setMessage("Choose a valid attendance date that is not in the future.");
      return;
    }
    if (students.length === 0 || counts.unmarked > 0) {
      setMessage("Choose an attendance status for every student before saving.");
      return;
    }

    setSaving(true);
    setMessage("");
    try {
      for (const student of students) {
        const attendanceId = attendanceDocumentId(SCHOOL.id, student.id, selectedDate);
        const status = attendance[student.id];
        const attendanceRef = doc(db, "attendance", attendanceId);
        const existing = await getDoc(attendanceRef);
        const savedAt = new Date().toISOString();
        const createdAt = existing.exists() && typeof existing.data().createdAt === "string"
          ? existing.data().createdAt
          : savedAt;
        await setDoc(attendanceRef, {
          schoolId: SCHOOL.id,
          studentId: student.id,
          studentName: student.name,
          class: effectiveClass,
          academicYear: canonicalYear,
          term: canonicalTerm,
          date: selectedDate,
          status,
          createdAt,
          updatedAt: savedAt,
        });
        await writeAuditLog({
          actorUid: profile!.uid,
          actorName: profile?.name || profile?.email,
          action: "attendance.saved",
          entity: "attendance",
          entityId: attendanceId,
          changes: { studentId: student.id, class: effectiveClass, academicYear: canonicalYear, term: canonicalTerm, date: selectedDate, status },
        });
      }
      setMessage(`Attendance for ${selectedDate} saved successfully.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Attendance could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  if (!ready || loading) {
    return <main className="min-h-screen bg-slate-50 p-8 text-center text-slate-600">Loading attendance…</main>;
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-indigo-950 text-white shadow-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-200">School management</p>
            <h1 className="mt-1 text-2xl font-bold">Daily attendance</h1>
            <p className="mt-1 text-sm text-indigo-100">Record and review attendance by class and school day.</p>
          </div>
          <Link href="/dashboard" className="shrink-0 rounded-lg border border-indigo-300/50 px-3 py-2 text-sm font-medium hover:bg-white/10">
            ← Dashboard
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-5xl space-y-5 px-4 py-6">
        <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-semibold text-slate-700">
            Class
            <select
              value={effectiveClass}
              onChange={(event) => {
                if (canManageAcademicClass(profile, event.target.value)) {
                  changeDay(() => setSelectedClass(event.target.value));
                }
              }}
              disabled={normalizedRole(profile) === "teacher"}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal"
            >
              {CLASSES.map((className) => <option key={className}>{className}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Academic year
            <input
              value={academicYear}
              onChange={(event) => changeDay(() => setAcademicYear(normalizeAcademicYear(event.target.value) || event.target.value))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal"
              placeholder="2026/2027"
            />
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Term
            <select
              value={term}
              onChange={(event) => changeDay(() => setTerm(event.target.value))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal"
            >
              {ACADEMIC_TERMS.map((academicTerm) => <option key={academicTerm}>{academicTerm}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Attendance date
            <input
              type="date"
              value={selectedDate}
              max={today || undefined}
              onChange={(event) => changeDay(() => setSelectedDate(event.target.value))}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {([
            ["Present", counts.Present, "text-emerald-700"],
            ["Absent", counts.Absent, "text-rose-700"],
            ["Late", counts.Late, "text-amber-700"],
            ["Excused", counts.Excused, "text-blue-700"],
            ["Not marked", counts.unmarked, "text-slate-600"],
          ] as const).map(([label, count, color]) => (
            <div key={label} className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
              <p className="text-xs font-medium text-slate-500">{label}</p>
              <p className={`mt-1 text-2xl font-bold ${color}`}>{count}</p>
            </div>
          ))}
        </div>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-4">
            <div>
              <h2 className="font-bold text-slate-900">{effectiveClass} register</h2>
              <p className="mt-1 text-sm text-slate-500">
                {selectedDate} · {term} · {students.length} student{students.length === 1 ? "" : "s"}
              </p>
            </div>
            <button
              type="button"
              onClick={markAllPresent}
              disabled={students.length === 0}
              className="rounded-lg border border-emerald-700 px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
            >
              Mark all present
            </button>
          </div>

          {message && (
            <p className="mx-4 mt-4 rounded-lg bg-indigo-50 p-3 text-sm text-indigo-900" role="status">
              {message}
            </p>
          )}

          {students.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No active students are enrolled in this class.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {students.map((student) => (
                <div key={student.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{student.name}</p>
                    <p className="text-xs text-slate-500">Attendance status</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:flex">
                    {ATTENDANCE_STATUSES.map((status) => {
                      const selected = attendance[student.id] === status;
                      const selectedStyle: Record<AttendanceStatus, string> = {
                        Present: "border-emerald-700 bg-emerald-700 text-white",
                        Absent: "border-rose-700 bg-rose-700 text-white",
                        Late: "border-amber-600 bg-amber-500 text-white",
                        Excused: "border-blue-700 bg-blue-700 text-white",
                      };
                      return (
                        <button
                          key={status}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => markAttendance(student.id, status)}
                          className={`min-w-24 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors ${
                            selected ? selectedStyle[status] : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          {status}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col-reverse gap-3 border-t border-slate-200 bg-slate-50 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-600">
              {counts.unmarked > 0 ? `${counts.unmarked} student(s) still need a status.` : "All students have an attendance status."}
            </p>
            <button
              type="button"
              onClick={() => void saveAttendance()}
              disabled={saving || students.length === 0 || counts.unmarked > 0}
              className="rounded-lg bg-indigo-900 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? "Saving attendance…" : `Save attendance for ${selectedDate}`}
            </button>
          </div>
        </section>
      </section>
    </main>
  );
}
