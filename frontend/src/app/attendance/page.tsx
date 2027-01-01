"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuthGuard } from "@/lib/useAuthGuard";
import { db } from "@/lib/firebase";
import { collection, doc, getDocs, query, where, writeBatch } from "firebase/firestore";
import Link from "next/link";
import { CLASSES, SCHOOL } from "@/lib/school";

type Student = { id: string; name: string; admissionNumber?: string; status?: string };

const todayStr = () => new Date().toISOString().slice(0, 10);
const longDate = (d: string) =>
  d
    ? new Date(d + "T00:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
    : "";

export default function AttendancePage() {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedClass, setSelectedClass] = useState(CLASSES[0] || "Basic 1");
  const [academicYear, setAcademicYear] = useState(SCHOOL.academicYear);
  const [term, setTerm] = useState("Term 1");
  const [date, setDate] = useState("");
  const [today, setToday] = useState("");
  const [attendance, setAttendance] = useState<Record<string, string>>({});
  const [alreadySaved, setAlreadySaved] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const { ready } = useAuthGuard({ requireAcademics: true });

  useEffect(() => {
    const t = todayStr();
    setToday(t);
    setDate(t);
  }, []);

  useEffect(() => {
    if (!ready || !date) return;
    let active = true;
    setBusy(true);
    (async () => {
      try {
        const [studentSnap, attendanceSnap] = await Promise.all([
          getDocs(query(collection(db, "students"), where("class", "==", selectedClass))),
          getDocs(query(collection(db, "attendance"), where("class", "==", selectedClass), where("date", "==", date))),
        ]);
        if (!active) return;
        const list = studentSnap.docs
          .map(d => ({ id: d.id, ...(d.data() as Omit<Student, "id">) }))
          .filter(s => (s.status || "Active") === "Active")
          .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
        const saved: Record<string, string> = {};
        attendanceSnap.docs.forEach(d => {
          const x = d.data() as { studentId?: string; status?: string };
          if (x.studentId && x.status) saved[x.studentId] = x.status;
        });
        setStudents(list);
        setAttendance(saved);
        setAlreadySaved(attendanceSnap.size > 0);
        setMessage(null);
      } catch (error) {
        if (active) setMessage({ type: "error", text: error instanceof Error ? error.message : "Could not load students." });
      } finally {
        if (active) {
          setBusy(false);
          setLoading(false);
        }
      }
    })();
    return () => { active = false; };
  }, [ready, selectedClass, date]);

  const statusOf = (id: string) => attendance[id] || "Present";

  const counts = useMemo(() => {
    let absent = 0;
    students.forEach(s => { if ((attendance[s.id] || "Present") === "Absent") absent += 1; });
    return { total: students.length, absent, present: students.length - absent };
  }, [students, attendance]);

  const mark = (id: string, status: string) => setAttendance(prev => ({ ...prev, [id]: status }));
  const markAll = (status: string) => {
    const next: Record<string, string> = {};
    students.forEach(s => { next[s.id] = status; });
    setAttendance(next);
  };

  const saveAttendance = async () => {
    if (!academicYear.trim()) {
      setMessage({ type: "error", text: "Enter an academic year before saving attendance." });
      return;
    }
    if (!date) {
      setMessage({ type: "error", text: "Choose the date for this attendance." });
      return;
    }
    if (students.length === 0) return;
    setSaving(true);
    setMessage(null);
    try {
      const batch = writeBatch(db);
      const stamp = new Date().toISOString();
      for (const s of students) {
        batch.set(doc(db, "attendance", `${date}_${s.id}`), {
          studentId: s.id,
          studentName: s.name,
          admissionNumber: s.admissionNumber || "",
          class: selectedClass,
          academicYear,
          term,
          date,
          status: statusOf(s.id),
          updatedAt: stamp,
        });
      }
      await batch.commit();
      setAlreadySaved(true);
      setMessage({ type: "ok", text: `Attendance for ${selectedClass} on ${longDate(date)} saved.` });
    } catch (error) {
      const detail = error as { code?: string; message?: string };
      setMessage({ type: "error", text: "Could not save attendance: " + (detail.code || detail.message || "unknown error") });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="p-8 text-center">Loading...</div>;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-indigo-900 text-white p-4 flex justify-between items-center">
        <h1 className="text-xl font-bold">Attendance</h1>
        <Link href="/dashboard" className="text-sm">&larr; Back</Link>
      </div>

      <div className="p-4 max-w-2xl mx-auto">
        <div className="bg-white p-4 rounded-xl shadow mb-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block text-sm font-medium text-gray-800">
            Date
            <input
              type="date"
              value={date}
              max={today}
              onChange={(e) => setDate(e.target.value)}
              className="border rounded-lg px-3 py-2 w-full"
              required
            />
          </label>
          <label className="block text-sm font-medium text-gray-800">
            Class
            <select value={selectedClass} onChange={(e) => setSelectedClass(e.target.value)} className="border rounded-lg px-3 py-2 w-full">
              {CLASSES.map(c => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium text-gray-800">
            Academic year
            <input value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} className="border rounded-lg px-3 py-2 w-full" required />
          </label>
          <label className="block text-sm font-medium text-gray-800">
            Term
            <select value={term} onChange={(e) => setTerm(e.target.value)} className="border rounded-lg px-3 py-2 w-full">
              <option>Term 1</option><option>Term 2</option><option>Term 3</option>
            </select>
          </label>
        </div>

        <div className="mb-3 rounded-xl bg-indigo-50 border border-indigo-100 p-3 text-center">
          <p className="font-semibold text-indigo-950">{selectedClass} &bull; {longDate(date)}</p>
          <p className="text-sm text-indigo-900 mt-1">
            Present: <b>{counts.present}</b> &nbsp;|&nbsp; Absent: <b>{counts.absent}</b> &nbsp;|&nbsp; Total: <b>{counts.total}</b>
          </p>
        </div>

        {alreadySaved && (
          <div className="mb-3 rounded-lg border border-orange-200 bg-orange-50 p-2 text-sm text-orange-900">
            Attendance for this date was already saved. Saving again will update it.
          </div>
        )}
        {message && (
          <div
            role={message.type === "error" ? "alert" : "status"}
            className={`mb-3 rounded-lg border p-2 text-sm ${message.type === "error" ? "border-red-200 bg-red-50 text-red-800" : "border-green-200 bg-green-50 text-green-900"}`}
          >
            {message.text}
          </div>
        )}

        {students.length > 0 && (
          <div className="mb-3 flex gap-2 text-sm">
            <button onClick={() => markAll("Present")} className="flex-1 border rounded-lg py-2 bg-white">Mark all present</button>
            <button onClick={() => markAll("Absent")} className="flex-1 border rounded-lg py-2 bg-white">Mark all absent</button>
          </div>
        )}

        {busy ? (
          <p className="text-center text-gray-500">Loading...</p>
        ) : students.length === 0 ? (
          <p className="text-center text-gray-500">No active students in this class.</p>
        ) : (
          students.map((s, i) => (
            <div key={s.id} className="bg-white p-4 rounded-xl shadow mb-3 flex justify-between items-center gap-3">
              <div className="min-w-0">
                <p className="font-medium truncate">{i + 1}. {s.name}</p>
                {s.admissionNumber && <p className="text-xs text-gray-500">{s.admissionNumber}</p>}
              </div>
              <div className="space-x-2 shrink-0">
                <button
                  onClick={() => mark(s.id, "Present")}
                  className={`px-3 py-1 rounded text-sm ${statusOf(s.id) === "Present" ? "bg-green-600 text-white" : "bg-gray-200"}`}
                >
                  Present
                </button>
                <button
                  onClick={() => mark(s.id, "Absent")}
                  className={`px-3 py-1 rounded text-sm ${statusOf(s.id) === "Absent" ? "bg-red-600 text-white" : "bg-gray-200"}`}
                >
                  Absent
                </button>
              </div>
            </div>
          ))
        )}

        <button
          onClick={saveAttendance}
          disabled={saving || busy || students.length === 0}
          className="mt-4 w-full bg-indigo-800 text-white py-3 rounded-lg font-semibold disabled:opacity-60"
        >
          {saving ? "Saving..." : "Save Attendance"}
        </button>
      </div>
    </div>
  );
}