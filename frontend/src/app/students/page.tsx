"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { collection, addDoc, getDocs, deleteDoc, doc, query, where } from "firebase/firestore";
import Link from "next/link";

export default function StudentsPage() {
  const [students, setStudents] = useState<any[]>([]);
  const [filteredStudents, setFilteredStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedClass, setSelectedClass] = useState("All");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    name: "",
    admissionNumber: "",
    class: "Basic 1",
    gender: "Male",
    dateOfBirth: "",
    guardianName: "",
    guardianPhone: ""
  });
  const router = useRouter();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.push("/login");
        return;
      }
      await loadStudents();
      setLoading(false);
    });
    return () => unsubscribe();
  }, [router]);

  const loadStudents = async () => {
    const snapshot = await getDocs(collection(db, "students"));
    const data = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    setStudents(data);
    setFilteredStudents(data);
  };

  useEffect(() => {
    let result = students;

    if (selectedClass !== "All") {
      result = result.filter(s => s.class === selectedClass);
    }

    if (search.trim()) {
      const term = search.toLowerCase();
      result = result.filter(s =>
        s.name?.toLowerCase().includes(term) ||
        s.admissionNumber?.toLowerCase().includes(term)
      );
    }

    setFilteredStudents(result);
  }, [search, selectedClass, students]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await addDoc(collection(db, "students"), {
      ...form,
      createdAt: new Date().toISOString()
    });
    setForm({
      name: "",
      admissionNumber: "",
      class: "Basic 1",
      gender: "Male",
      dateOfBirth: "",
      guardianName: "",
      guardianPhone: ""
    });
    setShowForm(false);
    await loadStudents();
  };

  const deleteStudent = async (id: string) => {
    if (!confirm("Are you sure you want to delete this student?")) return;
    await deleteDoc(doc(db, "students", id));
    await loadStudents();
  };

  if (loading) return <div className="p-8 text-center">Loading...</div>;

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-green-800 text-white p-4 flex justify-between items-center">
        <h1 className="text-xl font-bold">Students</h1>
        <Link href="/dashboard" className="text-sm">← Back</Link>
      </div>

      <div className="p-4 max-w-4xl mx-auto">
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
            <option>Basic 1</option><option>Basic 2</option><option>Basic 3</option>
            <option>Basic 4</option><option>Basic 5</option><option>Basic 6</option>
            <option>JHS 1</option><option>JHS 2</option><option>JHS 3</option>
          </select>
          <button
            onClick={() => setShowForm(!showForm)}
            className="bg-green-700 text-white px-4 py-2 rounded-lg"
          >
            {showForm ? "Cancel" : "+ Add Student"}
          </button>
        </div>

        {/* Add Student Form */}
        {showForm && (
          <form onSubmit={handleSubmit} className="bg-white p-4 rounded-xl shadow mb-4 grid grid-cols-1 md:grid-cols-2 gap-3">
            <input type="text" required placeholder="Full Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="border rounded-lg px-3 py-2" />
            <input type="text" required placeholder="Admission Number" value={form.admissionNumber} onChange={(e) => setForm({ ...form, admissionNumber: e.target.value })} className="border rounded-lg px-3 py-2" />
            <select value={form.class} onChange={(e) => setForm({ ...form, class: e.target.value })} className="border rounded-lg px-3 py-2">
              <option>Basic 1</option><option>Basic 2</option><option>Basic 3</option>
              <option>Basic 4</option><option>Basic 5</option><option>Basic 6</option>
              <option>JHS 1</option><option>JHS 2</option><option>JHS 3</option>
            </select>
            <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="border rounded-lg px-3 py-2">
              <option>Male</option><option>Female</option>
            </select>
            <input type="date" value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} className="border rounded-lg px-3 py-2" />
            <input type="text" placeholder="Guardian Name" value={form.guardianName} onChange={(e) => setForm({ ...form, guardianName: e.target.value })} className="border rounded-lg px-3 py-2" />
            <input type="tel" placeholder="Guardian Phone" value={form.guardianPhone} onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })} className="border rounded-lg px-3 py-2" />
            <button type="submit" className="bg-green-700 text-white py-2 rounded-lg md:col-span-2">Save Student</button>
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
                  </div>
                </div>
                <button onClick={() => deleteStudent(s.id)} className="text-red-600 text-sm">Delete</button>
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