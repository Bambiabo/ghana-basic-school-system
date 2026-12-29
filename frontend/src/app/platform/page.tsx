"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, getSessionUser, getToken } from "@/lib/api";

type SchoolRecord = {
  id: string;
  name: string;
  status: "trial" | "active" | "suspended";
  plan_code: string;
  plan_name: string;
  created_at: string;
  student_count: number;
  staff_count: number;
};

export default function PlatformPage() {
  const [schools,setSchools]=useState<SchoolRecord[]>([]);
  const [message,setMessage]=useState("");
  const [loading,setLoading]=useState(true);
  const router=useRouter();

  async function load(){
    setLoading(true);
    try{setSchools(await api<SchoolRecord[]>("/api/platform/schools"));}
    catch(error){setMessage(error instanceof Error?error.message:"Could not load schools");}
    finally{setLoading(false);}
  }

  useEffect(()=>{
    if(!getToken()){router.replace("/login");return;}
    if(!getSessionUser()?.platformAdmin){router.replace("/dashboard");return;}
    void api<SchoolRecord[]>("/api/platform/schools")
      .then(setSchools)
      .catch((error)=>setMessage(error instanceof Error?error.message:"Could not load schools"))
      .finally(()=>setLoading(false));
  },[router]);

  async function action(id:string,path:string){
    try{await api(`/api/platform/schools/${id}/${path}`,{method:"POST",body:"{}"});await load();}
    catch(error){setMessage(error instanceof Error?error.message:"Action failed");}
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="school-brand"><div className="brand-mark">PA</div><div><strong>Platform</strong><span>Super administration</span></div></div>
        <nav><Link className="nav-link active" href="/platform">Schools</Link></nav>
      </aside>
      <section className="workspace">
        <header className="workspace-header"><div><p className="eyebrow">Platform owner</p><h1>Registered schools</h1></div></header>
        {message&&<div className="alert alert-error" role="alert">{message}</div>}
        <div className="metric-grid">
          <article className="metric-card"><span>Total schools</span><strong>{schools.length}</strong></article>
          <article className="metric-card"><span>Students</span><strong>{schools.reduce((sum,school)=>sum+Number(school.student_count||0),0)}</strong></article>
          <article className="metric-card"><span>Suspended</span><strong>{schools.filter((school)=>school.status==="suspended").length}</strong></article>
        </div>
        <div className="table-card"><div className="table-scroll"><table><thead><tr><th>School</th><th>Plan</th><th>Status</th><th>Students</th><th>Staff</th><th>Registered</th><th>Actions</th></tr></thead>
          <tbody>{loading?<tr><td colSpan={7} className="empty-cell">Loading schools...</td></tr>:schools.map((school)=><tr key={school.id}><td><strong>{school.name}</strong><span className="table-meta">{school.id}</span></td><td>{school.plan_name}</td><td><span className={`status status-${school.status}`}>{school.status}</span></td><td>{school.student_count}</td><td>{school.staff_count}</td><td>{new Date(school.created_at).toLocaleDateString("en-GH")}</td><td><div className="row-actions">{school.status==="suspended"?<button className="text-button" onClick={()=>void action(school.id,"reactivate")}>Reactivate</button>:<button className="text-button danger" onClick={()=>{if(confirm("Suspend this school?"))void action(school.id,"suspend")}}>Suspend</button>}</div></td></tr>)}</tbody>
        </table></div></div>
      </section>
    </main>
  );
}
