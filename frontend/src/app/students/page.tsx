"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuthGuard, isAdmin } from "@/lib/useAuthGuard";
import { db } from "@/lib/firebase";
import { collection, getDocs, deleteDoc, updateDoc, doc } from "firebase/firestore";
import Link from "next/link";
import { CLASSES } from "@/lib/school";
import { registerStudent } from "@/lib/admission";

type Student = {
  id: string;
  name?: string;
  admissionNumber?: string;
  class?: string;
  photo?: string;
  gender?: string;
  dateOfBirth?: string;
  guardianName?: string;
  guardianPhone?: string;
};

type EditForm = {
  name: string;
  class: string;
  gender: string;
  dateOfBirth: string;
  guardianName: string;
  guardianPhone: string;
};

const toEditForm = (s: Student): EditForm => ({
  name: s.name || "",
  class: s.class || CLASSES[0] || "",
  gender: s.gender || "Male",
  dateOfBirth: s.dateOfBirth || "",
  guardianName: s.guardianName || "",
  guardianPhone: s.guardianPhone || ""
});

export default function StudentsPage() {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedClass, setSelectedClass] = useState("All");
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [form, setForm] = useState({
    name: "",
    class: CLASSES[0] || "Basic 1",
    gender: "Male",
    dateOfBirth: "",
    guardianName: "",
    guardianPhone: ""
  });

  const [viewing, setViewing] = useState<Student | null>(null);
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState<EditForm>(toEditForm({ id: "" }));
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");

  const { ready, profile } = useAuthGuard();

  const loadStudents = useCallback(async () => {
    const snapshot = await getDocs(collection(db, "students"));
    const data = snapshot.docs.map(d => ({ id: d.id, ...d.data() })) as Student[];
    setStudents(data);
  }, []);

  useEffect(() => {
    if (!ready) return;
    getDocs(collection(db, "students"))
      .then((snapshot) => {
        setStudents(snapshot.docs.map((studentDoc) => ({ id: studentDoc.id, ...studentDoc.data() })) as Student[]);
      })
      .catch((loadError) => setError(loadError instanceof Error ? loadError.message : "Could not load students."))
      .finally(() => setLoading(false));
  }, [ready]);

  const filteredStudents = useMemo(() => {
    const term = search.trim().toLowerCase();
    return students.filter((student) =>
      (selectedClass === "All" || student.class === selectedClass) &&
      (!term || student.name?.toLowerCase().includes(term) || student.admissionNumber?.toLowerCase().includes(term))
    );
  }, [search, selectedClass, students]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
    if (!confirm("Are you sure you want to delete this student?")) return;
    try {
      await deleteDoc(doc(db, "students", id));
      setViewing(null);
      await loadStudents();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Could not delete student.");
    }
  };

  const openStudent = (s: Student) => {
    setViewing(s);
    setEditForm(toEditForm(s));
    setEditing(false);
    setEditError("");
  };

  const closeStudent = () => {
    setViewing(null);
    setEditing(false);
    setEditError("");
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewing) return;
    const name = editForm.name.trim();
    if (!name) {
      setEditError("Student name cannot be empty.");
      return;
    }
    setEditSaving(true);
    setEditError("");
    const changes = {
      name,
      class: editForm.class,
      gender: editForm.gender,
      dateOfBirth: editForm.dateOfBirth,
      guardianName: editForm.guardianName.trim(),
      guardianPhone: editForm.guardianPhone.trim()
    };
    try {
      await updateDoc(doc(db, "students", viewing.id), changes);
      const updated = { ...viewing, ...changes };
      setStudents(prev => prev.map(s => (s.id === viewing.id ? updated : s)));
      setViewing(updated);
      setEditing(false);
      setSuccess(`${name} updated.`);
    } catch (saveError) {
      const detail = saveError as { code?: string; message?: string };
      setEditError("Could not save changes: " + (detail.code || detail.message || "unknown error"));
    } finally {
      setEditSaving(false);
    }
  };

  if (loading) return <div className="p-8 text-center">Loading...</div>;

  const classOptions = viewing?.class && !CLASSES.includes(viewing.class) ? [viewing.class, ...CLASSES] : CLASSES;

  const detailRows: [string, string | undefined][] = viewing
    ? [
        ["Admission number", viewing.admissionNumber],
        ["Class", viewing.class],
        ["Gender", viewing.gender],
        ["Date of birth", viewing.dateOfBirth],
        ["Guardian name", viewing.guardianName],
        ["Guardian phone", viewing.guardianPhone]
      ]
    : [];

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-indigo-900 text-white p-4 flex justify-between items-center">
        <h1 className="text-xl font-bold">Students</h1>
        <Link href="/dashboard" className="text-sm">&larr; Back</Link>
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
          <button
            onClick={() => setShowForm(!showForm)}
            className="bg-indigo-800 text-white px-4 py-2 rounded-lg"
          >
            {showForm ? "Cancel" : "+ Add Student"}
          </button>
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
              <div key={s.id} className="bg-white p-4 rounded-xl shadow flex justify-between items-center gap-3">
                <button onClick={() => openStudent(s)} className="flex items-center gap-3 text-left min-w-0 flex-1">
                  <div className="w-12 h-12 shrink-0 bg-gray-200 rounded-full overflow-hidden flex items-center justify-center">
                    {s.photo ? <img src={s.photo} alt="" className="w-full h-full object-cover" /> : "\u{1F464}"}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{s.name}</p>
                    <p className="text-sm text-gray-500">{s.class} &bull; {s.admissionNumber}</p>
                  </div>
                </button>
                <div className="flex items-center gap-3 shrink-0">
                  <button onClick={() => openStudent(s)} className="text-indigo-700 text-sm font-medium">View</button>
                  {isAdmin(profile) && (<button onClick={() => deleteStudent(s.id)} className="text-red-600 text-sm">Delete</button>)}
                </div>
              </div>
            ))
          )}
        </div>

        <p className="text-center text-sm text-gray-500 mt-4">
          Showing {filteredStudents.length} of {students.length} students
        </p>
      </div>

      {/* Student details / edit panel */}
      {viewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={closeStudent}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-start mb-4">
              <div>
                <h2 className="text-lg font-bold">{viewing.name}</h2>
                <p className="text-sm text-gray-500">{editing ? "Editing details" : "Student details"}</p>
              </div>
              <button onClick={closeStudent} className="text-gray-500 text-xl leading-none" aria-label="Close">&times;</button>
            </div>

            {editError && <div role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 p-2 text-sm text-red-800">{editError}</div>}

            {!editing ? (
              <>
                <dl className="space-y-2 text-sm">
                  {detailRows.map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-4 border-b pb-2">
                      <dt className="text-gray-500">{label}</dt>
                      <dd className="font-medium text-right">{value || "-"}</dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-4 flex gap-2">
                  <button onClick={() => { setEditForm(toEditForm(viewing)); setEditing(true); }} className="flex-1 bg-indigo-800 text-white py-2 rounded-lg">Edit</button>
                  <button onClick={closeStudent} className="flex-1 border py-2 rounded-lg">Close</button>
                </div>
              </>
            ) : (
              <form onSubmit={saveEdit} className="space-y-3 text-sm">
                <div>
                  <label className="block text-gray-500 mb-1">Admission number (cannot be changed)</label>
                  <input type="text" value={viewing.admissionNumber || ""} disabled className="w-full border rounded-lg px-3 py-2 bg-gray-100" />
                </div>
                <div>
                  <label className="block text-gray-500 mb-1">Full name</label>
                  <input type="text" required value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} className="w-full border rounded-lg px-3 py-2" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-gray-500 mb-1">Class</label>
                    <select value={editForm.class} onChange={(e) => setEditForm({ ...editForm, class: e.target.value })} className="w-full border rounded-lg px-3 py-2">
                      {classOptions.map(c => <option key={c}>{c}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-gray-500 mb-1">Gender</label>
                    <select value={editForm.gender} onChange={(e) => setEditForm({ ...editForm, gender: e.target.value })} className="w-full border rounded-lg px-3 py-2">
                      <option>Male</option><option>Female</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-gray-500 mb-1">Date of birth</label>
                  <input type="date" value={editForm.dateOfBirth} onChange={(e) => setEditForm({ ...editForm, dateOfBirth: e.target.value })} className="w-full border rounded-lg px-3 py-2" />
                </div>
                <div>
                  <label className="block text-gray-500 mb-1">Guardian name</label>
                  <input type="text" value={editForm.guardianName} onChange={(e) => setEditForm({ ...editForm, guardianName: e.target.value })} className="w-full border rounded-lg px-3 py-2" />
                </div>
                <div>
                  <label className="block text-gray-500 mb-1">Guardian phone</label>
                  <input type="tel" value={editForm.guardianPhone} onChange={(e) => setEditForm({ ...editForm, guardianPhone: e.target.value })} className="w-full border rounded-lg px-3 py-2" />
                </div>
                <div className="flex gap-2 pt-1">
                  <button type="submit" disabled={editSaving} className="flex-1 bg-indigo-800 text-white py-2 rounded-lg disabled:opacity-60">{editSaving ? "Saving..." : "Save changes"}</button>
                  <button type="button" onClick={() => { setEditing(false); setEditError(""); }} className="flex-1 border py-2 rounded-lg">Cancel</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}