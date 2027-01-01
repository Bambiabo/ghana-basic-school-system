"use client";

import { useCallback, useEffect, useState } from "react";
import { canManageAcademicClass, useAuthGuard } from "@/lib/useAuthGuard";
import { db } from "@/lib/firebase";
import { collection, doc, getDocs, query, setDoc, where } from "firebase/firestore";
import Link from "next/link";
import { CLASSES, SCHOOL } from "@/lib/school";
import { ACADEMIC_TERMS, isAcademicYear, isAcademicTerm } from "@/lib/academic";
import { writeAuditLog } from "@/lib/audit";

type Student = { id: string; name: string; status?: "active" | "former" };

export default function AttendancePage() {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedClass, setSelectedClass] = useState(CLASSES[0] || "Basic 1");
  const [academicYear, setAcademicYear] = useState(SCHOOL.academicYear);
  const [term, setTerm] = useState("Term 1");
  const [attendance, setAttendance] = useState<{ [key: string]: string }>({});

  const { ready, profile } = useAuthGuard({ requireAcademics: true });

  const loadStudents = useCallback(async () => {
    if (!canManageAcademicClass(profile, selectedClass)) {
      return [];
    }
    const q = query(
      collection(db, "students"),
      where("schoolId", "==", SCHOOL.id),
      where("class", "==", selectedClass),
    );
    const snapshot = await getDocs(q);
    return snapshot.docs
      .filter(d => d.data().status !== "former")
      .map(d => ({
      id: d.id,
      ...(d.data() as Omit<Student, "id">),
      }));
  }, [selectedClass, profile]);

  useEffect(() => {
    if (!ready || !profile?.assignedClass) return;
    if (profile.role === "teacher") setSelectedClass(profile.assignedClass);
  }, [ready, profile]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    void loadStudents()
      .then((nextStudents) => {
        if (active) setStudents(nextStudents);
      })
      .catch((error: unknown) => {
        if (active) alert(error instanceof Error ? error.message : "Could not load students.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [ready, loadStudents]);

  const markAttendance = (studentId: string, status: string) => {
    setAttendance(prev => ({ ...prev, [studentId]: status }));
  };

  const saveAttendance = async () => {
    if (!canManageAcademicClass(profile, selectedClass)) {
      alert("You can only mark attendance for your assigned class.");
      return;
    }
    if (!isAcademicYear(academicYear)) {
      alert("Enter a valid academic year in the format YYYY/YYYY.");
      return;
    }
    if (!isAcademicTerm(term)) {
      alert("Select Term 1, Term 2 or Term 3.");
      return;
    }
    const today = new Date().toISOString().split("T")[0];
    for (const student of students) {
      const attendanceId = [
        SCHOOL.id,
        student.id,
        academicYear.replace("/", "-"),
        term.replace(" ", "-").toLowerCase(),
        today,
      ].join("_");
      await setDoc(doc(db, "attendance", attendanceId), {
        schoolId: SCHOOL.id,
        studentId: student.id,
        studentName: student.name,
        class: selectedClass,
        academicYear,
        term,
        date: today,
        status: attendance[student.id] || "Present",
        createdAt: new Date().toISOString()
      });
      await writeAuditLog({
        actorUid: profile!.uid,
        actorName: profile?.name || profile?.email,
        action: "attendance.saved",
        entity: "attendance",
        entityId: attendanceId,
        changes: { studentId: student.id, class: selectedClass, academicYear, term, date: today, status: attendance[student.id] || "Present" },
      });
    }
    alert("Attendance saved successfully!");
  };

  if (loading) return <div className="p-8 text-center">Loading...</div>;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-indigo-900 text-white p-4 flex justify-between items-center">
        <h1 className="text-xl font-bold">Attendance</h1>
        <Link href="/dashboard" className="text-sm">← Back</Link>
      </div>

      <div className="p-4 max-w-2xl mx-auto">
        <div className="bg-white p-4 rounded-xl shadow mb-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block text-sm font-medium text-gray-800">
            Class
            <select
              value={selectedClass}
              onChange={(e) => {
                if (canManageAcademicClass(profile, e.target.value)) setSelectedClass(e.target.value);
              }}
              disabled={profile?.role === "teacher"}
              className="border rounded-lg px-3 py-2 w-full"
            >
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
              {ACADEMIC_TERMS.map((academicTerm) => <option key={academicTerm}>{academicTerm}</option>)}
            </select>
          </label>
        </div>

        {students.length === 0 ? (
          <p className="text-center text-gray-500">No students in this class.</p>
        ) : (
          students.map(s => (
            <div key={s.id} className="bg-white p-4 rounded-xl shadow mb-3 flex justify-between items-center">
              <p className="font-medium">{s.name}</p>
              <div className="space-x-2">
                <button
                  onClick={() => markAttendance(s.id, "Present")}
                  className={`px-3 py-1 rounded text-sm ${
                    attendance[s.id] === "Present" || !attendance[s.id]
                      ? "bg-green-600 text-white"
                      : "bg-gray-200"
                  }`}
                >
                  Present
                </button>
                <button
                  onClick={() => markAttendance(s.id, "Absent")}
                  className={`px-3 py-1 rounded text-sm ${
                    attendance[s.id] === "Absent" ? "bg-red-600 text-white" : "bg-gray-200"
                  }`}
                >
                  Absent
                </button>
                <button
                  onClick={() => markAttendance(s.id, "Late")}
                  className={`px-3 py-1 rounded text-sm ${
                    attendance[s.id] === "Late" ? "bg-amber-600 text-white" : "bg-gray-200"
                  }`}
                >
                  Late
                </button>
                <button
                  onClick={() => markAttendance(s.id, "Excused")}
                  className={`px-3 py-1 rounded text-sm ${
                    attendance[s.id] === "Excused" ? "bg-blue-600 text-white" : "bg-gray-200"
                  }`}
                >
                  Excused
                </button>
              </div>
            </div>
          ))
        )}

        <button
          onClick={saveAttendance}
          className="mt-4 w-full bg-indigo-800 text-white py-3 rounded-lg font-semibold"
        >
          Save Attendance
        </button>
      </div>
    </div>
  );
}