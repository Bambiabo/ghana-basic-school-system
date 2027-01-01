"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuthGuard, isAdmin, isHeadTeacher } from "@/lib/useAuthGuard";
import { db } from "@/lib/firebase";
import { collection, getDocs, deleteDoc, doc, query, where, updateDoc } from "firebase/firestore";
import Link from "next/link";
import { CLASSES, SCHOOL } from "@/lib/school";
import { registerStudent } from "@/lib/admission";
import { writeAuditLog } from "@/lib/audit";

type Student = {
  id: string;
  name?: string;
  admissionNumber?: string;
  class?: string;
  photo?: string;
  status?: "active" | "former";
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
    const snapshot = await getDocs(query(collection(db, "students"), where("schoolId", "==", SCHOOL.id)));
    const data = snapshot.docs
      .map(d => ({ id: d.id, ...d.data() })) as Student[];
    if (profile?.role === "teacher") {
      setStudents(data.filter(student => student.class === profile.assignedClass));
      return;
    }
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
      const admissionNumber = await registerStudent(form);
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

  const deleteStudent = async (id: string) => {
    if (!isAdmin(profile) && !isHeadTeacher(profile)) return;
    if (!confirm("Are you sure you want to delete this student?")) return;
    await deleteDoc(doc(db, "students", id));
    await loadStudents();
  };

  const setFormerStatus = async (student: Student, status: "active" | "former") => {
    if (!isAdmin(profile) && !isHeadTeacher(profile)) return;
    try {
      await updateDoc(doc(db, "students", student.id), {
        status,
        ...(status === "former" ? { formerAt: new Date().toISOString() } : { formerAt: null }),
      });
      await writeAuditLog({
        actorUid: profile!.uid,
        actorName: profile?.name || profile?.email,
        action: status === "former" ? "student.marked_former" : "student.reactivated",
        entity: "student",
        entityId: student.id,
        changes: { name: student.name, status },
      });
      await loadStudents();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update student status.");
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
            <button
              onClick={() => setShowForm(!showForm)}
              className="bg-indigo-800 text-white px-4 py-2 rounded-lg"
            >
              {showForm ? "Cancel" : "+ Add Student"}
            </button>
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
                {(isAdmin(profile) || isHeadTeacher(profile)) && (
                  <div className="flex gap-3">
                    <button
                      onClick={() => void setFormerStatus(s, s.status === "former" ? "active" : "former")}
                      className={s.status === "former" ? "text-green-700 text-sm" : "text-amber-700 text-sm"}
                    >
                      {s.status === "former" ? "Reactivate" : "Mark former"}
                    </button>
                    <button onClick={() => void deleteStudent(s.id)} className="text-red-600 text-sm">Delete</button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        <p className="text-center text-sm text-gray-500 mt-4">
          Showing {filteredStudents.length} of {students.length} students
        </p>
      </div>
    </div>
  );
}