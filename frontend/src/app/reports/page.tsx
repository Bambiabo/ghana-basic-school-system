"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, getToken } from "@/lib/api";

type Student={id:number;name:string;admissionNo:string;class:string;photo?:string};
type Score={studentId:number;subject:string;term:string;classScore:number;examScore:number;totalScore:number};
type Comment={teacher_comment?:string;head_comment?:string;attendance?:string;conduct?:string;attitude?:string;reopening_date?:string};

const grade=(total:number)=>total>=80?"A1":total>=75?"B2":total>=70?"B3":total>=65?"C4":total>=60?"C5":total>=55?"C6":total>=50?"D7":total>=45?"E8":"F9";
const remark=(total:number)=>total>=80?"Excellent":total>=75?"Very Good":total>=70?"Good":total>=60?"Credit":total>=50?"Satisfactory":total>=45?"Pass":"Needs Improvement";

export default function ReportsPage(){
 const [students,setStudents]=useState<Student[]>([]);
 const [selectedClass,setSelectedClass]=useState("Basic 1");
 const [term,setTerm]=useState("Term 1");
 const [student,setStudent]=useState<Student|null>(null);
 const [scores,setScores]=useState<Score[]>([]);
 const [comment,setComment]=useState<Comment>({});
 const [loading,setLoading]=useState(true);
 const [message,setMessage]=useState("");
 const [academicYear,setAcademicYear]=useState("2026/2027");
 const router=useRouter();
 useEffect(()=>{if(!getToken())router.replace("/login");},[router]);
 useEffect(()=>{void (async()=>{setLoading(true);try{const all=await api<Student[]>("/api/students");setStudents(all.filter((item)=>item.class===selectedClass));}catch(error){setMessage(error instanceof Error?error.message:"Could not load students");}finally{setLoading(false);}})();},[selectedClass]);
 async function openReport(item:Student){
  setStudent(item);setMessage("");
  try{
   const [allScores,allComment]=await Promise.all([
    api<Score[]>("/api/scores"),
    api<Comment|null>(`/api/comments?studentId=${item.id}&term=${encodeURIComponent(term)}`)
   ]);
   setScores(allScores.filter((score)=>score.studentId===item.id&&score.term===term));
   setComment(allComment||{});
  }catch(error){setMessage(error instanceof Error?error.message:"Could not load report");}
 }
 async function saveComment(){
  if(!student)return;
  try{await api("/api/comments",{method:"POST",body:JSON.stringify({studentId:student.id,term,teacherComment:comment.teacher_comment||"",headComment:comment.head_comment||"",attendance:comment.attendance||"",conduct:comment.conduct||"",attitude:comment.attitude||"",reopeningDate:comment.reopening_date||""})});setMessage("Report details saved.");}catch(error){setMessage(error instanceof Error?error.message:"Could not save report details");}
 }

 return (
 <main className="app-shell report-app">
  <aside className="sidebar report-sidebar"><div className="school-brand"><div className="brand-mark">GB</div><div><strong>Ghana Basic</strong><span>School System</span></div></div><nav><Link className="nav-link" href="/dashboard">Overview</Link><Link className="nav-link" href="/scores">Scores</Link><Link className="nav-link active" href="/reports">Terminal Reports</Link></nav></aside>
  <section className="workspace report-workspace">
   <header className="workspace-header report-toolbar"><div><p className="eyebrow">Academic record</p><h1>Terminal Reports</h1></div><div className="toolbar-actions"><Link className="button button-quiet" href="/dashboard">← Dashboard</Link>{student&&<button className="button button-primary" onClick={()=>window.print()}>Download / Print PDF</button>}</div></header>
   {message&&<div className="alert" role="status">{message}</div>}
   {!student?<>
    <div className="filter-grid"><label>Class<select value={selectedClass} onChange={(event)=>setSelectedClass(event.target.value)}>{["Basic 1","Basic 2","Basic 3","Basic 4","Basic 5","Basic 6","JHS 1","JHS 2","JHS 3"].map((item)=><option key={item}>{item}</option>)}</select></label><label>Term<select value={term} onChange={(event)=>setTerm(event.target.value)}><option>Term 1</option><option>Term 2</option><option>Term 3</option></select></label></div>
    <div className="student-report-list">{loading?<div className="empty-panel">Loading students...</div>:students.length===0?<div className="empty-panel">No students found</div>:students.map((item)=><article className="student-report-row" key={item.id}><div><strong>{item.name}</strong><span className="table-meta">{item.admissionNo} · {item.class}</span></div><button className="button button-primary" onClick={()=>openReport(item)}>Open report</button></article>)}</div>
   </>:<>
    <div className="report-controls report-toolbar"><label>Academic year<input value={academicYear} onChange={(event)=>setAcademicYear(event.target.value)} /></label><label>Term<select value={term} onChange={(event)=>setTerm(event.target.value)}><option>Term 1</option><option>Term 2</option><option>Term 3</option></select></label><button className="button button-quiet" onClick={()=>setStudent(null)}>← Choose student</button></div>
    <article className="report-card">
     <header className="report-header"><div className="report-logo">GB</div><div className="report-school"><h2>GHANA BASIC SCHOOL</h2><p>Knowledge • Discipline • Excellence</p><p>Accra, Ghana · +233 (0) 000 000 000 · info@ghanabasicschool.edu.gh</p></div></header>
     <div className="report-title"><h3>TERMINAL REPORT</h3><span>{academicYear} · {term}</span></div>
     <div className="student-summary"><div className="report-photo">{student.photo?<Image src={student.photo} alt={student.name} width={78} height={88} unoptimized/>:<span>{student.name.charAt(0)}</span>}</div><dl><div><dt>Student name</dt><dd>{student.name}</dd></div><div><dt>Admission number</dt><dd>{student.admissionNo}</dd></div><div><dt>Class</dt><dd>{student.class}</dd></div></dl></div>
     <div className="table-scroll report-table"><table><thead><tr><th>Subject</th><th>Class Score (30)</th><th>Examination Score (70)</th><th>Total (100)</th><th>Grade</th><th>Remarks</th></tr></thead><tbody>{scores.length===0?<tr><td colSpan={6} className="empty-cell">No assessment scores recorded</td></tr>:scores.map((score)=>{const total=Number(score.classScore||0)+Number(score.examScore||0);return <tr key={score.subject}><td><strong>{score.subject}</strong></td><td>{score.classScore}</td><td>{score.examScore}</td><td><strong>{total}</strong></td><td>{grade(total)}</td><td>{remark(total)}</td></tr>;})}</tbody></table></div>
     <div className="report-notes"><label><span>Class teacher&apos;s remarks</span><textarea value={comment.teacher_comment||""} onChange={(event)=>setComment({...comment,teacher_comment:event.target.value})}/></label><label><span>Headteacher&apos;s remarks</span><textarea value={comment.head_comment||""} onChange={(event)=>setComment({...comment,head_comment:event.target.value})}/></label></div>
     <div className="report-info-grid"><label>Attendance<input value={comment.attendance||""} onChange={(event)=>setComment({...comment,attendance:event.target.value})}/></label><label>Conduct<input value={comment.conduct||""} onChange={(event)=>setComment({...comment,conduct:event.target.value})}/></label><label>Attitude<input value={comment.attitude||""} onChange={(event)=>setComment({...comment,attitude:event.target.value})}/></label><label>Next term reopening date<input type="date" value={comment.reopening_date||""} onChange={(event)=>setComment({...comment,reopening_date:event.target.value})}/></label></div>
     <div className="signature-grid"><div><span></span><p>Class Teacher&apos;s Signature</p></div><div><span></span><p>Headteacher&apos;s Signature</p></div><div><span></span><p>Parent / Guardian&apos;s Signature</p></div></div>
     <button className="button button-primary report-save" onClick={saveComment}>Save report details</button>
    </article>
   </>}
  </section>
 </main>
 );
}
