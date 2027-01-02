"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, getToken } from "@/lib/api";
import { normalizeAcademicYear } from "@/lib/academic";

export default function SetupPage() {
  const router=useRouter();
  const [progress,setProgress]=useState(20);
  const [message,setMessage]=useState("");
  const [form,setForm]=useState({
    name:"",region:"",district:"",contactEmail:"",contactPhone:"",address:"",
    academicYear:"2026/2027",admissionPrefix:"VEC"
  });

  useEffect(()=>{if(!getToken())router.replace("/login");},[router]);

  async function save(){
    setMessage("");
    const academicYear = normalizeAcademicYear(form.academicYear);
    if (!academicYear) {
      setMessage("Use a valid academic year in the format YYYY/YYYY.");
      return;
    }
    try{
      await api("/api/school/setup",{method:"POST",body:JSON.stringify({...form,academicYear,progress})});
      setMessage("School setup saved.");
    }catch(error){setMessage(error instanceof Error?error.message:"Could not save setup");}
  }

  return (
    <main className="app-shell">
      <aside className="sidebar"><div className="school-brand"><div className="brand-mark">GB</div><div><strong>School setup</strong><span>Resumable setup</span></div></div><nav><Link className="nav-link" href="/dashboard">Dashboard</Link><Link className="nav-link active" href="/setup">Setup wizard</Link></nav></aside>
      <section className="workspace">
        <header className="workspace-header"><div><p className="eyebrow">Initial configuration</p><h1>Set up your school</h1></div><Link className="button button-quiet" href="/dashboard">Save and continue later</Link></header>
        <div className="panel">
          <div className="section-heading"><h2>School profile</h2><strong>{progress}%</strong></div>
          <div style={{height:8,background:"#dfe8e2",borderRadius:999,overflow:"hidden",marginBottom:18}}><div style={{height:"100%",width:`${progress}%`,background:"#166534",transition:"width .2s"}} /></div>
          {message&&<div className="alert" role="status">{message}</div>}
          <div className="form-grid">
            <label>School name<input value={form.name} onChange={(event)=>setForm({...form,name:event.target.value})} /></label>
            <label>Region<input value={form.region} onChange={(event)=>setForm({...form,region:event.target.value})} /></label>
            <label>District<input value={form.district} onChange={(event)=>setForm({...form,district:event.target.value})} /></label>
            <label>Contact email<input type="email" value={form.contactEmail} onChange={(event)=>setForm({...form,contactEmail:event.target.value})} /></label>
            <label>Mobile / WhatsApp<input value={form.contactPhone} onChange={(event)=>setForm({...form,contactPhone:event.target.value})} placeholder="+233..." /></label>
            <label>Academic year<input value={form.academicYear} onChange={(event)=>setForm({...form,academicYear:normalizeAcademicYear(event.target.value)||event.target.value})} /></label>
            <label>Admission prefix<input value={form.admissionPrefix} onChange={(event)=>setForm({...form,admissionPrefix:event.target.value.toUpperCase()})} /></label>
            <label className="form-span">School address<textarea value={form.address} onChange={(event)=>setForm({...form,address:event.target.value})} /></label>
          </div>
          <div className="toolbar" style={{marginTop:16}}>
            <button className="button button-quiet" type="button" onClick={()=>setProgress(Math.max(20,progress-20))}>Previous</button>
            <button className="button button-primary" type="button" onClick={()=>{setProgress(Math.min(100,progress+20));void save();}}>Save and continue</button>
          </div>
        </div>
      </section>
    </main>
  );
}
