"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuthGuard, isAdmin, isHeadTeacher, normalizedRole } from "@/lib/useAuthGuard";
import { db } from "@/lib/firebase";
import { collection, getDocs, doc, query, where, writeBatch } from "firebase/firestore";
import Link from "next/link";
import { CLASSES, SCHOOL } from "@/lib/school";
import { registerStudent, type NewStudent } from "@/lib/admission";
import { addAuditLogToBatch } from "@/lib/audit";
import { ACADEMIC_TERMS, normalizeAcademicTerm, normalizeAcademicYear } from "@/lib/academic";
import { normalizeStudentDetails } from "@/lib/student-validation.mjs";

type Student = {
  id: string;
  name?: string;
  admissionNumber?: string;
  class?: string;
  photo?: string;
  status?: "active" | "former";
  gender?: string;
  dateOfBirth?: string;
  guardianName?: string;
  guardianPhone?: string;
};

export default function StudentsPage() {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedClass, setSelectedClass] = useState("All");
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [includeFormer, setIncludeFormer] = useState(false);
  const [viewStudent, setViewStudent] = useState<Student | null>(null);
  const [viewYear, setViewYear] = useState(SCHOOL.academicYear);
  const [viewTerm, setViewTerm] = useState("Term 1");
  const [viewHistory, setViewHistory] = useState<Array<Record<string, unknown>>>([]);
  const [viewAttendance, setViewAttendance] = useState<Array<Record<string, unknown>>>([]);
  const [form, setForm] = useState({
    name: "",
    class: CLASSES[0] || "Basic 1",
    gender: "Male",
    dateOfBirth: "",
    guardianName: "",
    guardianPhone: ""
  });

  const { ready, profile } = useAuthGuard();

  const loadStudents = useCallback(async () => {
    const teacher = normalizedRole(profile) === "teacher";
    if (teacher && !profile?.assignedClass) {
      setStudents([]);
      return;
    }
    const studentConstraints = [where("schoolId", "==", SCHOOL.id)];
    if (teacher) studentConstraints.push(where("class", "==", profile!.assignedClass));
    const snapshot = await getDocs(query(collection(db, "students"), ...studentConstraints));
    const data = snapshot.docs
      .map(d => ({ id: d.id, ...d.data() })) as Student[];
    setStudents(data);
  }, [profile]);

  useEffect(() => {
    if (!ready) return;
    void loadStudents()
      .catch((loadError) => setError(loadError instanceof Error ? loadError.message : "Could not load students."))
      .finally(() => setLoading(false));
  }, [ready, loadStudents]);

  const filteredStudents = useMemo(() => {
    const term = search.trim().toLowerCase();
    return students.filter((student) =>
      (includeFormer || student.status !== "former") &&
      (selectedClass === "All" || student.class === selectedClass) &&
      (!term || student.name?.toLowerCase().includes(term) || student.admissionNumber?.toLowerCase().includes(term))
    );
  }, [search, selectedClass, includeFormer, students]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin(profile) && !isHeadTeacher(profile)) {
      setError("Only an admin or head teacher can add students.");
      return;
    }
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const admissionNumber = await registerStudent(form, {
        uid: profile!.uid,
        name: profile?.name || profile?.email,
      });
      setForm({
        name: "",
        class: CLASSES[0] || "Basic 1",
        gender: "Male",
        dateOfBirth: "",
        guardianName: "",
        guardianPhone: ""
      });
      setShowForm(false);
      setSuccess(`Student registered. Admission number: ${admissionNumber}`);
      await loadStudents();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not register student.");
    } finally {
      setSaving(false);
    }
  };

  const importCsv = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!isAdmin(profile) && !isHeadTeacher(profile)) {
      setError("Only an admin or head teacher can import students.");
      event.target.value = "";
      return;
    }
    setSaving(true);
    setError("");
    setSuccess("");
    let imported = 0;
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      if (lines.length < 2) throw new Error("The CSV file has no student rows.");
      if (lines.length > 501) throw new Error("Import up to 500 students per CSV file.");
      const headers = lines[0].split(",").map((header) => header.trim().toLowerCase());
      const rows = lines.slice(1);
      let skipped = 0;
      const toImport: NewStudent[] = [];
      for (const line of rows) {
        const values = line.match(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)?.map((value) =>
          value.replace(/,$/, "").replace(/^"|"$/g, "").replace(/""/g, '"').trim()
        ) || [];
        const row = Object.fromEntries(headers.map((header, index) => [header, values[index] || ""]));
        const name = row.name;
        const className = row.class;
        if (!name || !CLASSES.includes(className)) {
          skipped += 1;
          continue;
        }
        const candidate = {
          name,
          class: className,
          gender: row.gender || "Male",
          dateOfBirth: row.dateofbirth || row.date_of_birth || "",
          guardianName: row.guardianname || row.guardian_name || "",
          guardianPhone: row.guardianphone || row.guardian_phone || "",
        };
        try {
          toImport.push(normalizeStudentDetails(candidate, CLASSES));
        } catch {
          skipped += 1;
        }
      }
      for (const student of toImport) {
        await registerStudent(student, {
          uid: profile!.uid,
          name: profile?.name || profile?.email,
        });
        imported += 1;
      }
      setSuccess(`${imported} student(s) imported.${skipped ? ` ${skipped} row(s) skipped because required fields were invalid.` : ""}`);
      await loadStudents();
    } catch (importError) {
      const reason = importError instanceof Error ? importError.message : "Could not import students.";
      setError(imported > 0 ? `Import stopped after ${imported} student(s) were saved. ${reason}` : reason);
    } finally {
      setSaving(false);
      event.target.value = "";
    }
  };

  const setFormerStatus = async (student: Student, status: "active" | "former") => {
    if (!isAdmin(profile) && !isHeadTeacher(profile)) return;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, "students", student.id), {
        status,
        ...(status === "former" ? { formerAt: new Date().toISOString() } : { formerAt: null }),
      });
      addAuditLogToBatch(batch, {
        actorUid: profile!.uid,
        actorName: profile?.name || profile?.email,
        action: status === "former" ? "student.marked_former" : "student.reactivated",
        entity: "student",
        entityId: student.id,
        changes: { name: student.name, status },
      });
      await batch.commit();
      await loadStudents();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update student status.");
    }
  };

  const openView = async (student: Student) => {
    setViewStudent(student);
    try {
      const historyConstraints = [
        where("schoolId", "==", SCHOOL.id),
        where("studentId", "==", student.id),
      ];
      const attendanceConstraints = [
        where("schoolId", "==", SCHOOL.id),
        where("studentId", "==", student.id),
      ];
      if (normalizedRole(profile) === "teacher" && profile?.assignedClass) {
        historyConstraints.push(where("class", "==", profile.assignedClass));
        attendanceConstraints.push(where("class", "==", profile.assignedClass));
      }
      const [historySnapshot, attendanceSnapshot] = await Promise.all([
        getDocs(query(collection(db, "classHistory"), ...historyConstraints)),
        getDocs(query(collection(db, "attendance"), ...attendanceConstraints)),
      ]);
      setViewHistory(historySnapshot.docs.map((historyDoc) => ({ id: historyDoc.id, ...historyDoc.data() })));
      setViewAttendance(attendanceSnapshot.docs.map((attendanceDoc) => ({ id: attendanceDoc.id, ...attendanceDoc.data() })));
    } catch (viewError) {
      setError(viewError instanceof Error ? viewError.message : "Could not load student history.");
    }
  };

  if (loading) return <div className="p-8 text-center">Loading...</div>;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-indigo-900 text-white p-4 flex justify-between items-center">
        <h1 className="text-xl font-bold">Students</h1>
        <Link href="/dashboard" className="text-sm">← Back</Link>
      </div>

      <div className="p-4 max-w-4xl mx-auto">
        {error && <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">{error}</div>}
        {success && <div role="status" className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-green-900">{success}</div>}
        {/* Search and Filter */}
        <div className="bg-white p-4 rounded-xl shadow mb-4 flex flex-col md:flex-row gap-3">
          <input
            type="text"
            placeholder="Search by name or admission number..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 border rounded-lg px-4 py-2"
          />
          <select
            value={selectedClass}
            onChange={(e) => setSelectedClass(e.target.value)}
            className="border rounded-lg px-3 py-2"
          >
            <option>All</option>
            {CLASSES.map(c => <option key={c}>{c}</option>)}
          </select>
          <label className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm text-gray-700">
            <input type="checkbox" checked={includeFormer} onChange={(event) => setIncludeFormer(event.target.checked)} />
            Include former students
          </label>
          {(isAdmin(profile) || isHeadTeacher(profile)) && (
            <div className="flex gap-2">
              <button
                onClick={() => setShowForm(!showForm)}
                className="bg-indigo-800 text-white px-4 py-2 rounded-lg"
              >
                {showForm ? "Cancel" : "+ Add Student"}
              </button>
              <label className="cursor-pointer rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700">
                Import CSV
                <input type="file" accept=".csv,text/csv" onChange={(event) => void importCsv(event)} className="hidden" />
              </label>
            </div>
          )}
        </div>

        {/* Add Student Form */}
        {showForm && (
          <form onSubmit={handleSubmit} className="bg-white p-4 rounded-xl shadow mb-4 grid grid-cols-1 md:grid-cols-2 gap-3">
            <input type="text" required placeholder="Full Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="border rounded-lg px-3 py-2" />
            <div className="rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2 text-sm text-indigo-950 md:col-span-2">
              <span className="font-semibold">Admission number</span>
              <p className="mt-1">Generated automatically when you save, using the school code, admission year, and next unique sequence.</p>
            </div>
            <select value={form.class} onChange={(e) => setForm({ ...form, class: e.target.value })} className="border rounded-lg px-3 py-2">
              {CLASSES.map(c => <option key={c}>{c}</option>)}
            </select>
            <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="border rounded-lg px-3 py-2">
              <option>Male</option><option>Female</option>
            </select>
            <input type="date" value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} className="border rounded-lg px-3 py-2" />
            <input type="text" placeholder="Guardian Name" value={form.guardianName} onChange={(e) => setForm({ ...form, guardianName: e.target.value })} className="border rounded-lg px-3 py-2" />
            <input type="tel" placeholder="Guardian Phone" value={form.guardianPhone} onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })} className="border rounded-lg px-3 py-2" />
            <button type="submit" disabled={saving} className="bg-indigo-800 text-white py-2 rounded-lg disabled:cursor-not-allowed disabled:opacity-60 md:col-span-2">
              {saving ? "Generating admission number..." : "Save Student"}
            </button>
          </form>
        )}

        {/* Student List */}
        <div className="space-y-3">
          {filteredStudents.length === 0 ? (
            <div className="bg-white p-8 rounded-xl text-center text-gray-500">
              No students found
            </div>
          ) : (
            filteredStudents.map(s => (
              <div key={s.id} className="bg-white p-4 rounded-xl shadow flex justify-between items-center">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 bg-gray-200 rounded-full overflow-hidden flex items-center justify-center">
                    {s.photo ? <img src={s.photo} alt="" className="w-full h-full object-cover" /> : "👤"}
                  </div>
                  <div>
                    <p className="font-semibold">{s.name}</p>
                    <p className="text-sm text-gray-500">{s.class} • {s.admissionNumber}</p>
                    {s.status === "former" && <p className="mt-1 text-xs font-semibold uppercase text-amber-700">Former student</p>}
                  </div>
                </div>
                <button onClick={() => void openView(s)} className="ml-2 text-indigo-800 text-sm">View</button>
                {(isAdmin(profile) || isHeadTeacher(profile)) && (
                  <div className="flex gap-3">
                    <button
                      onClick={() => void setFormerStatus(s, s.status === "former" ? "active" : "former")}
                      className={s.status === "former" ? "text-green-700 text-sm" : "text-amber-700 text-sm"}
                    >
                      {s.status === "former" ? "Reactivate" : "Mark former"}
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
        {viewStudent && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
            <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white shadow-xl">
              <div className="flex items-center justify-between border-b p-4">
                <h2 className="font-semibold text-gray-900">Student profile</h2>
                <button onClick={() => setViewStudent(null)} className="text-xl text-gray-500" aria-label="Close">×</button>
              </div>
              <div className="space-y-4 p-4">
                <div>
                  <p className="text-lg font-bold">{viewStudent.name}</p>
                  <p className="text-sm text-gray-600">{viewStudent.admissionNumber || "No admission number"} · {viewStudent.class}</p>
                </div>
                <dl className="grid grid-cols-2 gap-3 rounded-lg bg-gray-50 p-3 text-sm">
                  <div><dt className="text-gray-500">Gender</dt><dd>{viewStudent.gender || "—"}</dd></div>
                  <div><dt className="text-gray-500">Date of birth</dt><dd>{viewStudent.dateOfBirth || "—"}</dd></div>
                  <div><dt className="text-gray-500">Guardian</dt><dd>{viewStudent.guardianName || "—"}</dd></div>
                  <div><dt className="text-gray-500">Guardian phone</dt><dd>{viewStudent.guardianPhone || "—"}</dd></div>
                </dl>
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-sm">Academic year
                    <input value={viewYear} onChange={(event) => setViewYear(normalizeAcademicYear(event.target.value) || event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2" />
                  </label>
                  <label className="text-sm">Term
                    <select value={viewTerm} onChange={(event) => setViewTerm(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2">
                      {ACADEMIC_TERMS.map((academicTerm) => <option key={academicTerm}>{academicTerm}</option>)}
                    </select>
                  </label>
                </div>
                <div>
                  <h3 className="mb-2 font-semibold">Attendance</h3>
                  {viewAttendance.filter((record) =>
                    normalizeAcademicYear(String(record.academicYear || "")) === normalizeAcademicYear(viewYear)
                    && normalizeAcademicTerm(String(record.term || "")) === normalizeAcademicTerm(viewTerm)
                  ).length === 0 ? (
                    <p className="text-sm text-gray-500">No attendance records for this period.</p>
                  ) : (
                    <div className="space-y-1 text-sm">
                      {viewAttendance
                        .filter((record) =>
                          normalizeAcademicYear(String(record.academicYear || "")) === normalizeAcademicYear(viewYear)
                          && normalizeAcademicTerm(String(record.term || "")) === normalizeAcademicTerm(viewTerm)
                        )
                        .map((record) => (
                          <div key={String(record.id)} className="flex justify-between border-b py-1">
                            <span>{String(record.date || "—")}</span>
                            <strong>{String(record.status || "—")}</strong>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
                <div>
                  <h3 className="mb-2 font-semibold">Class history</h3>
                  {viewHistory.length === 0 ? (
                    <p className="text-sm text-gray-500">No promotion history recorded.</p>
                  ) : (
                    <div className="space-y-2 text-sm">
                      {viewHistory.map((history) => (
                        <div key={String(history.id)} className="rounded-lg bg-gray-50 p-2">
                          <strong>{String(history.academicYear || "—")}</strong>
                          <span className="ml-2">{String(history.fromClass || "—")} → {String(history.toClass || "—")}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        <p className="text-center text-sm text-gray-500 mt-4">
          Showing {filteredStudents.length} of {students.length} students
        </p>
      </div>
    </div>
  );
}