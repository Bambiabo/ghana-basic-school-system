"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuthGuard, isAdmin } from "@/lib/useAuthGuard";
import { db } from "@/lib/firebase";
import { collection, getDocs, updateDoc, doc } from "firebase/firestore";
import Link from "next/link";
import StudentRecord from "@/components/StudentRecord";
import ClassHistory from "@/components/ClassHistory";
import { CLASSES } from "@/lib/school";
import { registerStudent } from "@/lib/admission";

const EXIT_STATUSES = ["Withdrawn", "Transferred", "Graduated", "Deceased"];
const todayStr = () => new Date().toISOString().slice(0, 10);
const statusOf = (s: { status?: string }) => s.status || "Active";
const fmtDate = (d?: string) => {
  if (!d) return "-";
  const dt = new Date(d + "T00:00:00");
  return isNaN(dt.getTime()) ? d : dt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
};

type Student = {
  id: string;
  name?: string;
  admissionNumber?: string;
  class?: string;
  photo?: string;
  gender?: string;
  dateOfBirth?: string;
  admissionDate?: string;
  guardianName?: string;
  guardianPhone?: string;
  nhisNumber?: string;
  hasCondition?: string;
  conditionDetails?: string;
  allergies?: string;
  status?: string;
  statusDate?: string;
  statusReason?: string;
};

type StudentForm = {
  name: string;
  class: string;
  gender: string;
  dateOfBirth: string;
  admissionDate: string;
  guardianName: string;
  guardianPhone: string;
  nhisNumber: string;
  hasCondition: string;
  conditionDetails: string;
  allergies: string;
};

const emptyForm = (): StudentForm => ({
  name: "",
  class: CLASSES[0] || "Basic 1",
  gender: "Male",
  dateOfBirth: "",
  admissionDate: "",
  guardianName: "",
  guardianPhone: "",
  nhisNumber: "",
  hasCondition: "No",
  conditionDetails: "",
  allergies: ""
});

const toForm = (s: Student): StudentForm => ({
  name: s.name || "",
  class: s.class || CLASSES[0] || "",
  gender: s.gender || "Male",
  dateOfBirth: s.dateOfBirth || "",
  admissionDate: s.admissionDate || "",
  guardianName: s.guardianName || "",
  guardianPhone: s.guardianPhone || "",
  nhisNumber: s.nhisNumber || "",
  hasCondition: s.hasCondition || "No",
  conditionDetails: s.conditionDetails || "",
  allergies: s.allergies || ""
});

const cleanForm = (f: StudentForm): StudentForm => ({
  ...f,
  name: f.name.trim(),
  guardianName: f.guardianName.trim(),
  guardianPhone: f.guardianPhone.trim(),
  nhisNumber: f.nhisNumber.trim(),
  conditionDetails: f.hasCondition === "Yes" ? f.conditionDetails.trim() : "",
  allergies: f.allergies.trim()
});

const formProblem = (f: StudentForm) => {
  if (!f.name.trim()) return "Student name cannot be empty.";
  if (f.hasCondition === "Yes" && !f.conditionDetails.trim()) return "Please explain the type of illness or medical condition.";
  return "";
};

const inputCls = "w-full border rounded-lg px-3 py-2";
const labelCls = "block text-sm text-gray-600 mb-1";
const headCls = "md:col-span-2 font-semibold text-indigo-900 border-b pb-1 mt-2";

function StudentFields({ value, onChange, classOptions }: { value: StudentForm; onChange: (v: StudentForm) => void; classOptions: string[] }) {
  const set = (patch: Partial<StudentForm>) => onChange({ ...value, ...patch });
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <h3 className={headCls}>Student details</h3>
      <div className="md:col-span-2">
        <label className={labelCls}>Full name</label>
        <input type="text" required value={value.name} onChange={(e) => set({ name: e.target.value })} className={inputCls} />
      </div>
      <div>
        <label className={labelCls}>Class</label>
        <select value={value.class} onChange={(e) => set({ class: e.target.value })} className={inputCls}>
          {classOptions.map(c => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div>
        <label className={labelCls}>Gender</label>
        <select value={value.gender} onChange={(e) => set({ gender: e.target.value })} className={inputCls}>
          <option>Male</option><option>Female</option>
        </select>
      </div>
      <div>
        <label className={labelCls}>Date of birth</label>
        <input type="date" value={value.dateOfBirth} onChange={(e) => set({ dateOfBirth: e.target.value })} className={inputCls} />
      </div>
      <div>
        <label className={labelCls}>Date of admission</label>
        <input type="date" required value={value.admissionDate} onChange={(e) => set({ admissionDate: e.target.value })} className={inputCls} />
      </div>

      <h3 className={headCls}>Parent / guardian</h3>
      <div>
        <label className={labelCls}>Guardian name</label>
        <input type="text" value={value.guardianName} onChange={(e) => set({ guardianName: e.target.value })} className={inputCls} />
      </div>
      <div>
        <label className={labelCls}>Guardian phone</label>
        <input type="tel" value={value.guardianPhone} onChange={(e) => set({ guardianPhone: e.target.value })} className={inputCls} />
      </div>

      <h3 className={headCls}>Health information</h3>
      <div>
        <label className={labelCls}>Health insurance (NHIS) number</label>
        <input type="text" value={value.nhisNumber} onChange={(e) => set({ nhisNumber: e.target.value })} placeholder="Leave empty if none" className={inputCls} />
      </div>
      <div>
        <label className={labelCls}>Any illness or medical condition?</label>
        <select value={value.hasCondition} onChange={(e) => set({ hasCondition: e.target.value })} className={inputCls}>
          <option>No</option><option>Yes</option>
        </select>
      </div>
      {value.hasCondition === "Yes" && (
        <div className="md:col-span-2">
          <label className={labelCls}>Type of illness or condition (please explain)</label>
          <textarea rows={3} required value={value.conditionDetails} onChange={(e) => set({ conditionDetails: e.target.value })} placeholder="e.g. Asthma - uses an inhaler; Sickle cell - avoid strenuous activity" className={inputCls} />
        </div>
      )}
      <div className="md:col-span-2">
        <label className={labelCls}>Allergies (optional)</label>
        <input type="text" value={value.allergies} onChange={(e) => set({ allergies: e.target.value })} placeholder="e.g. Peanuts, penicillin" className={inputCls} />
      </div>
    </div>
  );
}

export default function StudentsPage() {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedClass, setSelectedClass] = useState("All");
  const [statusView, setStatusView] = useState("Active");
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [form, setForm] = useState<StudentForm>(emptyForm());

  const [viewing, setViewing] = useState<Student | null>(null);
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState<StudentForm>(emptyForm());
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState("");

  const [exitOpen, setExitOpen] = useState(false);
  const [exitStatus, setExitStatus] = useState(EXIT_STATUSES[0]);
  const [exitDate, setExitDate] = useState("");
  const [exitReason, setExitReason] = useState("");
  const [exitSaving, setExitSaving] = useState(false);
  const [exitError, setExitError] = useState("");

  const { ready, profile } = useAuthGuard({ requireAcademics: true });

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
    return students
      .filter((student) => {
        const active = statusOf(student) === "Active";
        if (statusView === "Active" && !active) return false;
        if (statusView === "Former" && active) return false;
        if (selectedClass !== "All" && student.class !== selectedClass) return false;
        return !term || student.name?.toLowerCase().includes(term) || student.admissionNumber?.toLowerCase().includes(term);
      })
      .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  }, [search, selectedClass, statusView, students]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = formProblem(form);
    if (problem) { setError(problem); return; }
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const admissionNumber = await registerStudent(cleanForm(form));
      setForm(emptyForm());
      setShowForm(false);
      setSuccess(`Student registered. Admission number: ${admissionNumber}`);
      await loadStudents();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not register student.");
    } finally {
      setSaving(false);
    }
  };

  const openStudent = (s: Student) => {
    setViewing(s);
    setEditForm(toForm(s));
    setEditing(false);
    setEditError("");
    setExitOpen(false);
    setExitError("");
    setExitReason("");
    setExitDate(todayStr());
  };

  const closeStudent = () => {
    setViewing(null);
    setEditing(false);
    setEditError("");
    setExitOpen(false);
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewing) return;
    const problem = formProblem(editForm);
    if (problem) { setEditError(problem); return; }
    setEditSaving(true);
    setEditError("");
    const changes = cleanForm(editForm);
    try {
      await updateDoc(doc(db, "students", viewing.id), { ...changes });
      const updated = { ...viewing, ...changes };
      setStudents(prev => prev.map(s => (s.id === viewing.id ? updated : s)));
      setViewing(updated);
      setEditing(false);
      setSuccess(`${changes.name} updated.`);
    } catch (saveError) {
      const detail = saveError as { code?: string; message?: string };
      setEditError("Could not save changes: " + (detail.code || detail.message || "unknown error"));
    } finally {
      setEditSaving(false);
    }
  };

  const applyStatus = async (changes: { status: string; statusDate: string; statusReason: string }, message: string) => {
    if (!viewing) return;
    setExitSaving(true);
    setExitError("");
    const full = { ...changes, statusUpdatedBy: profile?.name || profile?.email || "" };
    try {
      await updateDoc(doc(db, "students", viewing.id), full);
      const updated = { ...viewing, ...full };
      setStudents(prev => prev.map(s => (s.id === viewing.id ? updated : s)));
      setViewing(updated);
      setExitOpen(false);
      setExitReason("");
      setSuccess(message);
    } catch (err) {
      const detail = err as { code?: string; message?: string };
      setExitError("Could not update status: " + (detail.code || detail.message || "unknown error"));
    } finally {
      setExitSaving(false);
    }
  };

  const saveExit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewing) return;
    if (!exitReason.trim()) { setExitError("Please give a reason."); return; }
    await applyStatus(
      { status: exitStatus, statusDate: exitDate, statusReason: exitReason.trim() },
      `${viewing.name} marked as ${exitStatus}. All records are kept.`
    );
  };

  const reinstate = async () => {
    if (!viewing) return;
    if (!confirm(`Re-admit ${viewing.name} as an active student?`)) return;
    await applyStatus({ status: "Active", statusDate: todayStr(), statusReason: "Re-admitted" }, `${viewing.name} is active again.`);
  };

  if (loading) return <div className="p-8 text-center">Loading...</div>;

  const classOptions = viewing?.class && !CLASSES.includes(viewing.class) ? [viewing.class, ...CLASSES] : CLASSES;
  const viewingActive = viewing ? statusOf(viewing) === "Active" : true;

  const detailRows: [string, string | undefined][] = viewing
    ? [
        ["Status", statusOf(viewing)],
        ...(viewingActive ? [] : ([["Status date", fmtDate(viewing.statusDate)], ["Reason", viewing.statusReason]] as [string, string | undefined][])),
        ["Admission number", viewing.admissionNumber],
        ["Date of admission", fmtDate(viewing.admissionDate)],
        ["Class", viewing.class],
        ["Gender", viewing.gender],
        ["Date of birth", fmtDate(viewing.dateOfBirth)],
        ["Guardian name", viewing.guardianName],
        ["Guardian phone", viewing.guardianPhone],
        ["Health insurance (NHIS)", viewing.nhisNumber],
        ["Illness / condition", viewing.hasCondition === "Yes" ? "Yes - " + (viewing.conditionDetails || "") : "None reported"],
        ["Allergies", viewing.allergies]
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

        <div className="bg-white p-4 rounded-xl shadow mb-4 flex flex-col md:flex-row gap-3">
          <input
            type="text"
            placeholder="Search by name or admission number..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 border rounded-lg px-4 py-2"
          />
          <select value={selectedClass} onChange={(e) => setSelectedClass(e.target.value)} className="border rounded-lg px-3 py-2">
            <option>All</option>
            {CLASSES.map(c => <option key={c}>{c}</option>)}
          </select>
          <select value={statusView} onChange={(e) => setStatusView(e.target.value)} className="border rounded-lg px-3 py-2">
            <option value="Active">Active students</option>
            <option value="Former">Former students</option>
            <option value="All">All students</option>
          </select>
          <button onClick={() => { if (!showForm) setForm(f => ({ ...f, admissionDate: f.admissionDate || todayStr() })); setShowForm(!showForm); }} className="bg-indigo-800 text-white px-4 py-2 rounded-lg">
            {showForm ? "Cancel" : "+ Add Student"}
          </button>
        </div>

        {showForm && (
          <form onSubmit={handleSubmit} className="bg-white p-4 rounded-xl shadow mb-4 space-y-3">
            <div className="rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2 text-sm text-indigo-950">
              <span className="font-semibold">Admission number</span>
              <p className="mt-1">Generated automatically when you save, using the school code, admission year, and next unique sequence.</p>
            </div>
            <StudentFields value={form} onChange={setForm} classOptions={CLASSES} />
            <button type="submit" disabled={saving} className="w-full bg-indigo-800 text-white py-2 rounded-lg disabled:cursor-not-allowed disabled:opacity-60">
              {saving ? "Generating admission number..." : "Save Student"}
            </button>
          </form>
        )}

        <div className="space-y-3">
          {filteredStudents.length === 0 ? (
            <div className="bg-white p-8 rounded-xl text-center text-gray-500">No students found</div>
          ) : (
            filteredStudents.map(s => (
              <div key={s.id} className="bg-white p-4 rounded-xl shadow flex justify-between items-center gap-3">
                <button onClick={() => openStudent(s)} className="flex items-center gap-3 text-left min-w-0 flex-1">
                  <div className="w-12 h-12 shrink-0 bg-gray-200 rounded-full overflow-hidden flex items-center justify-center">
                    {s.photo ? <img src={s.photo} alt="" className="w-full h-full object-cover" /> : "\u{1F464}"}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold truncate">
                      {s.name}
                      {statusOf(s) !== "Active" && <span className="ml-2 rounded-full bg-gray-200 px-2 py-0.5 text-xs font-medium text-gray-700">{statusOf(s)}</span>}
                    </p>
                    <p className="text-sm text-gray-500">{s.class} &bull; {s.admissionNumber}</p>
                  </div>
                </button>
                <button onClick={() => openStudent(s)} className="text-indigo-700 text-sm font-medium shrink-0">View</button>
              </div>
            ))
          )}
        </div>

        <p className="text-center text-sm text-gray-500 mt-4">
          Showing {filteredStudents.length} of {students.length} students
        </p>
      </div>

      {viewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={closeStudent}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5" onClick={(e) => e.stopPropagation()}>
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
                <ClassHistory key={viewing.id} studentId={viewing.id} />
                <StudentRecord key={viewing.id} studentId={viewing.id} studentClass={viewing.class || ""} showFees={isAdmin(profile) || (profile as unknown as { role?: string } | null)?.role === "bursar"} />

                {exitOpen && (
                  <form onSubmit={saveExit} className="mt-4 space-y-3 rounded-lg border border-orange-200 bg-orange-50 p-3 text-sm">
                    <p className="font-semibold text-orange-900">Student leaves the school</p>
                    <p className="text-xs text-orange-900">All records stay saved. The student will no longer appear in class lists, attendance, fees or messages.</p>
                    {exitError && <p className="text-red-700">{exitError}</p>}
                    <div>
                      <label className={labelCls}>Reason for leaving</label>
                      <select value={exitStatus} onChange={(e) => setExitStatus(e.target.value)} className={inputCls}>
                        {EXIT_STATUSES.map(x => <option key={x}>{x}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className={labelCls}>Date</label>
                      <input type="date" required value={exitDate} onChange={(e) => setExitDate(e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <label className={labelCls}>Details (required)</label>
                      <textarea rows={2} value={exitReason} onChange={(e) => setExitReason(e.target.value)} placeholder="e.g. Relocated to Kumasi; transferred to another school" className={inputCls} />
                    </div>
                    <div className="flex gap-2">
                      <button type="submit" disabled={exitSaving} className="flex-1 bg-orange-600 text-white py-2 rounded-lg disabled:opacity-60">{exitSaving ? "Saving..." : "Confirm"}</button>
                      <button type="button" onClick={() => setExitOpen(false)} className="flex-1 border py-2 rounded-lg bg-white">Cancel</button>
                    </div>
                  </form>
                )}
                {!exitOpen && exitError && <p className="mt-3 text-sm text-red-700">{exitError}</p>}

                <div className="mt-4 flex flex-wrap gap-2">
                  <button onClick={() => { setEditForm(toForm(viewing)); setEditing(true); }} className="flex-1 bg-indigo-800 text-white py-2 rounded-lg">Edit</button>
                  {isAdmin(profile) && viewingActive && !exitOpen && (
                    <button onClick={() => { setExitOpen(true); setExitError(""); }} className="flex-1 border border-orange-400 text-orange-800 py-2 rounded-lg">Change status</button>
                  )}
                  {isAdmin(profile) && !viewingActive && (
                    <button onClick={reinstate} disabled={exitSaving} className="flex-1 border border-green-600 text-green-800 py-2 rounded-lg disabled:opacity-60">Re-admit</button>
                  )}
                  <button onClick={closeStudent} className="flex-1 border py-2 rounded-lg">Close</button>
                </div>
              </>
            ) : (
              <form onSubmit={saveEdit} className="space-y-3 text-sm">
                <div>
                  <label className={labelCls}>Admission number (cannot be changed)</label>
                  <input type="text" value={viewing.admissionNumber || ""} disabled className="w-full border rounded-lg px-3 py-2 bg-gray-100" />
                </div>
                <StudentFields value={editForm} onChange={setEditForm} classOptions={classOptions} />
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