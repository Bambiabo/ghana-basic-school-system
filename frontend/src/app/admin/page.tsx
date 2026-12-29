"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, getSessionUser, getToken } from "@/lib/api";

type UserRecord={id:number;name:string;email:string;role:"Admin"|"Teacher"|"School Admin"|"Head/Proprietor"|"Accountant"|"Parent";status:string;created_at:string};

export default function AdminPage(){
 const [users,setUsers]=useState<UserRecord[]>([]);
 const [message,setMessage]=useState("");
 const [loading,setLoading]=useState(true);
 const router=useRouter();
 async function load(){setLoading(true);try{setUsers(await api<UserRecord[]>("/api/all-users"));}catch(error){setMessage(error instanceof Error?error.message:"Could not load users");}finally{setLoading(false);} }
 useEffect(()=>{
  if(!getToken())router.replace("/login");
  const role=getSessionUser()?.role;
  if(role!=="Admin"&&role!=="School Admin"&&role!=="Head/Proprietor"){router.replace("/dashboard");return;}
  void (async()=>{try{setUsers(await api<UserRecord[]>("/api/all-users"));}catch(error){setMessage(error instanceof Error?error.message:"Could not load users");}finally{setLoading(false);}})();
 },[router]);
 async function action(path:string,userId:number){try{await api(path,{method:"POST",body:JSON.stringify({userId})});await load();}catch(error){setMessage(error instanceof Error?error.message:"Action failed");}}
 return (
  <main className="app-shell"><aside className="sidebar"><div className="school-brand"><div className="brand-mark">GB</div><div><strong>Ghana Basic</strong><span>School System</span></div></div><nav><Link className="nav-link" href="/dashboard">Overview</Link><Link className="nav-link" href="/fees">Fees Management</Link><Link className="nav-link active" href="/admin">Administration</Link></nav></aside>
  <section className="workspace"><header className="workspace-header"><div><p className="eyebrow">System access</p><h1>Administration</h1></div><Link className="button button-quiet" href="/dashboard">← Dashboard</Link></header>
  {message&&<div className="alert" role="status">{message}</div>}
  <div className="table-card"><div className="table-scroll"><table><thead><tr><th>User</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody>{loading?<tr><td colSpan={4} className="empty-cell">Loading users...</td></tr>:users.map((user)=><tr key={user.id}><td><strong>{user.name}</strong><span className="table-meta">{user.email}</span></td><td>{user.role}</td><td><span className={`status status-${user.status}`}>{user.status}</span></td><td><div className="row-actions">{user.status==="pending"&&<button className="text-button" onClick={()=>action("/api/approve-user",user.id)}>Approve</button>}<button className="text-button" onClick={()=>action("/api/revoke-user",user.id)}>Revoke</button><button className="text-button danger" onClick={()=>{if(confirm("Delete this user?"))void action("/api/delete-user",user.id)}}>Delete</button></div></td></tr>)}</tbody></table></div></div>
  </section></main>
 );
}
