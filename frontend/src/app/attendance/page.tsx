"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, getToken } from "@/lib/api";

type Student = { id:number; name:string; admissionNo:string; class:string };

export default function AttendancePage() {
  const [students,setStudents]=useState<Student[]>([]);
  const [selectedClass,setSelectedClass]=useState("Basic 1");
  const [date,setDate]=useState("");
  const [records,setRecords]=useState<Record<number,"Present"|"Absent"|"Late"|"Excused">>({});
  const [message,setMessage]=useState("");
  const router=useRouter();

  useEffect(()=>{ if(!getToken()) router.replace("/login"); },[router]);
  useEffect(()=>{ void (async()=>{try{const all=await api<Student[]>("/api/students");setStudents(all.filter((student)=>student.class===selectedClass));}catch(error){setMessage(error instanceof Error?error.message:"Could not load students");}})(); },[selectedClass]);
  async function save() {
    setMessage("");
    if (!date) { setMessage("Select an attendance date."); return; }
    try {
      await api("/api/attendance",{method:"POST",body:JSON.stringify({date,class:selectedClass,records:Object.fromEntries(students.map((student)=>[student.id,records[student.id]||"Present"]))})});
      setMessage("Attendance saved successfully.");
    } catch(error){setMessage(error instanceof Error?error.message:"Could not save attendance");}
  }

  return (
    <main className="app-shell">
      <aside className="sidebar"><div className="school-brand"><div className="brand-mark">GB</div><div><strong>Ghana Basic</strong><span>School System</span></div></div><nav><Link className="nav-link" href="/dashboard">Overview</Link><Link className="nav-link" href="/students">Students</Link><Link className="nav-link active" href="/attendance">Attendance</Link><Link className="nav-link" href="/scores">Scores</Link><Link className="nav-link" href="/reports">Terminal Reports</Link></nav></aside>
      <section className="workspace">
        <header className="workspace-header"><div><p className="eyebrow">Daily register</p><h1>Attendance</h1></div><Link className="button button-quiet" href="/dashboard">← Dashboard</Link></header>
        {message&&<div className="alert" role="status">{message}</div>}
        <div className="filter-grid">
          <label>Class<select value={selectedClass} onChange={(event)=>setSelectedClass(event.target.value)}>{["Basic 1","Basic 2","Basic 3","Basic 4","Basic 5","Basic 6","JHS 1","JHS 2","JHS 3"].map((item)=><option key={item}>{item}</option>)}</select></label>
          <label>Date<input type="date" value={date} onChange={(event)=>setDate(event.target.value)} /></label>
        </div>
        {students.length>0&&<div className="toolbar"><button className="button button-primary" type="button" onClick={()=>setRecords(Object.fromEntries(students.map((student)=>[student.id,"Present"])))}>Mark all present</button></div>}
        <div className="attendance-list">{students.length===0?<div className="empty-panel">No students in this class</div>:students.map((student)=><article className="attendance-row" key={student.id}><div><strong>{student.name}</strong><span className="table-meta">{student.admissionNo}</span></div><div className="segmented"><button className={(records[student.id]||"Present")==="Present"?"selected present":""} onClick={()=>setRecords({...records,[student.id]:"Present"})}>Present</button><button className={records[student.id]==="Late"?"selected late":""} onClick={()=>setRecords({...records,[student.id]:"Late"})}>Late</button><button className={records[student.id]==="Absent"?"selected absent":""} onClick={()=>setRecords({...records,[student.id]:"Absent"})}>Absent</button><button className={records[student.id]==="Excused"?"selected late":""} onClick={()=>setRecords({...records,[student.id]:"Excused"})}>Excused</button></div></article>)}</div>
        <button className="button button-primary save-button" onClick={save} disabled={students.length===0}>Save attendance</button>
      </section>
    </main>
  );
}
