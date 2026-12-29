"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, getToken, getSessionUser } from "@/lib/api";

type Student = { id: number; name: string; admissionNo: string; class: string; gender?: string; photo?: string };

export default function StudentsPage() {
  const [students, setStudents] = useState<Student[]>([]);
  const [search, setSearch] = useState("");
  const [selectedClass, setSelectedClass] = useState("All");
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [form, setForm] = useState({ name:"", admissionNo:"", class:"Basic 1", gender:"Male", dateOfBirth:"", guardianName:"", guardianPhone:"" });
  const router = useRouter();

  useEffect(() => {
    if (!getToken()) router.replace("/login");
  }, [router]);
  async function load() {
    setLoading(true);
    try { setStudents(await api<Student[]>("/api/students")); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not load students"); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    void (async () => {
      try { setStudents(await api<Student[]>("/api/students")); }
      catch (error) { setMessage(error instanceof Error ? error.message : "Could not load students"); }
      finally { setLoading(false); }
    })();
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    try {
      await api("/api/students", { method:"POST", body:JSON.stringify(form) });
      setForm({ name:"", admissionNo:"", class:"Basic 1", gender:"Male", dateOfBirth:"", guardianName:"", guardianPhone:"" });
      setShowForm(false);
      await load();
      setMessage("Student record saved.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save student"); }
  }

  async function remove(id: number) {
    if (!confirm("Delete this student record?")) return;
    try { await api(`/api/students/${id}`, { method:"DELETE" }); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Could not delete student"); }
  }

  const visible = students.filter((student) =>
    (selectedClass === "All" || student.class === selectedClass) &&
    (!search.trim() || `${student.name} ${student.admissionNo}`.toLowerCase().includes(search.toLowerCase()))
  );
  const role=getSessionUser()?.role;
  const isAdmin = role === "Admin" || role === "School Admin" || role === "Head/Proprietor";

  return (
    <main className="app-shell">
      <aside className="sidebar"><div className="school-brand"><div className="brand-mark">GB</div><div><strong>Ghana Basic</strong><span>School System</span></div></div><nav><Link className="nav-link" href="/dashboard">Overview</Link><Link className="nav-link active" href="/students">Students</Link><Link className="nav-link" href="/attendance">Attendance</Link><Link className="nav-link" href="/scores">Scores</Link><Link className="nav-link" href="/reports">Terminal Reports</Link></nav></aside>
      <section className="workspace">
        <header className="workspace-header"><div><p className="eyebrow">School register</p><h1>Students</h1></div><Link className="button button-quiet" href="/dashboard">← Dashboard</Link></header>
        {message && <div className="alert" role="status">{message}</div>}
        <div className="toolbar">
          <label className="search-field">Search<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or admission number" /></label>
          <label>Class<select value={selectedClass} onChange={(event) => setSelectedClass(event.target.value)}><option>All</option>{["Basic 1","Basic 2","Basic 3","Basic 4","Basic 5","Basic 6","JHS 1","JHS 2","JHS 3"].map((item)=><option key={item}>{item}</option>)}</select></label>
          <button className="button button-primary" onClick={() => setShowForm(!showForm)}>{showForm ? "Close form" : "+ Add student"}</button>
        </div>
        {showForm && <form className="panel form-grid" onSubmit={submit}>
          <label>Full name<input required value={form.name} onChange={(event)=>setForm({...form,name:event.target.value})} /></label>
          <label>Admission number<input required value={form.admissionNo} onChange={(event)=>setForm({...form,admissionNo:event.target.value})} /></label>
          <label>Class<select value={form.class} onChange={(event)=>setForm({...form,class:event.target.value})}>{["Basic 1","Basic 2","Basic 3","Basic 4","Basic 5","Basic 6","JHS 1","JHS 2","JHS 3"].map((item)=><option key={item}>{item}</option>)}</select></label>
          <label>Gender<select value={form.gender} onChange={(event)=>setForm({...form,gender:event.target.value})}><option>Male</option><option>Female</option></select></label>
          <label>Date of birth<input type="date" value={form.dateOfBirth} onChange={(event)=>setForm({...form,dateOfBirth:event.target.value})} /></label>
          <label>Guardian name<input value={form.guardianName} onChange={(event)=>setForm({...form,guardianName:event.target.value})} /></label>
          <label>Guardian phone<input value={form.guardianPhone} onChange={(event)=>setForm({...form,guardianPhone:event.target.value})} /></label>
          <button className="button button-primary form-span" type="submit">Save student</button>
        </form>}
        <div className="table-card"><div className="table-scroll"><table><thead><tr><th>Student</th><th>Admission No.</th><th>Class</th><th>Gender</th>{isAdmin && <th>Actions</th>}</tr></thead><tbody>{loading?<tr><td colSpan={isAdmin?5:4} className="empty-cell">Loading...</td></tr>:visible.length===0?<tr><td colSpan={isAdmin?5:4} className="empty-cell">No students found</td></tr>:visible.map((student)=><tr key={student.id}><td><strong>{student.name}</strong></td><td>{student.admissionNo}</td><td>{student.class}</td><td>{student.gender || "—"}</td>{isAdmin&&<td><button className="text-button danger" onClick={()=>remove(student.id)}>Delete</button></td>}</tr>)}</tbody></table></div></div>
      </section>
    </main>
  );
}
