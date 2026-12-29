"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, getToken } from "@/lib/api";
import { useRouter } from "next/navigation";

const SUBJECTS = ["English Language","Mathematics","Integrated Science","Social Studies","Religious and Moral Education","Ghanaian Language","Creative Arts","Our World Our People","Computing","French","Physical Education","Career Technology"];
const CLASSES = ["Basic 1","Basic 2","Basic 3","Basic 4","Basic 5","Basic 6","JHS 1","JHS 2","JHS 3"];

type Student = { id: number; name: string; admissionNo: string; class: string };
type Score = { studentId: number; class: string; term: string; subject: string; classScore: string; examScore: string };

export default function ScoresPage() {
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedClass, setSelectedClass] = useState("Basic 1");
  const [subject, setSubject] = useState(SUBJECTS[0]);
  const [term, setTerm] = useState("Term 1");
  const [scores, setScores] = useState<Record<number, { classScore: string; examScore: string }>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();

  useEffect(() => {
    if (!getToken()) { router.replace("/login"); return; }
  }, [router]);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        const [allStudents, allScores] = await Promise.all([
          api<Student[]>("/api/students"),
          api<(Score & { classScore: number; examScore: number })[]>("/api/scores")
        ]);
        const classStudents = allStudents.filter((student) => student.class === selectedClass);
        setStudents(classStudents);
        const existing: Record<number, { classScore: string; examScore: string }> = {};
        for (const student of classStudents) {
          const record = allScores.find((score) => score.studentId === student.id && score.subject === subject && score.term === term);
          existing[student.id] = {
            classScore: record ? String(record.classScore ?? "") : "",
            examScore: record ? String(record.examScore ?? "") : ""
          };
        }
        setScores(existing);
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Could not load scores");
      } finally {
        setLoading(false);
      }
    })();
  }, [selectedClass, subject, term]);

  function update(studentId: number, field: "classScore" | "examScore", value: string) {
    const max = field === "classScore" ? 30 : 70;
    const parsed = value === "" ? "" : String(Math.min(max, Math.max(0, Number(value))));
    setScores((current) => ({
      ...current,
      [studentId]: { ...current[studentId], [field]: parsed }
    }));
  }

  async function save() {
    setSaving(true);
    setMessage("");
    try {
      const payload = students.map((student) => ({
        studentId: student.id,
        class: selectedClass,
        term,
        subject,
        classScore: scores[student.id]?.classScore === "" ? 0 : Number(scores[student.id]?.classScore || 0),
        examScore: scores[student.id]?.examScore === "" ? 0 : Number(scores[student.id]?.examScore || 0)
      }));
      await api("/api/scores", { method: "POST", body: JSON.stringify({ scores: payload }) });
      setMessage("Scores saved successfully.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save scores");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="app-shell">
      <aside className="sidebar"><div className="school-brand"><div className="brand-mark">GB</div><div><strong>Ghana Basic</strong><span>School System</span></div></div><nav><Link className="nav-link" href="/dashboard">Overview</Link><Link className="nav-link" href="/students">Students</Link><Link className="nav-link" href="/attendance">Attendance</Link><Link className="nav-link active" href="/scores">Scores</Link><Link className="nav-link" href="/reports">Terminal Reports</Link></nav></aside>
      <section className="workspace">
        <header className="workspace-header"><div><p className="eyebrow">Academic assessment</p><h1>Scores & Assessments</h1></div><Link className="button button-quiet" href="/dashboard">← Dashboard</Link></header>
        {message && <div className="alert" role="status">{message}</div>}
        <div className="filter-grid">
          <label>Class<select value={selectedClass} onChange={(event) => setSelectedClass(event.target.value)}>{CLASSES.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label>Subject<select value={subject} onChange={(event) => setSubject(event.target.value)}>{SUBJECTS.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label>Term<select value={term} onChange={(event) => setTerm(event.target.value)}><option>Term 1</option><option>Term 2</option><option>Term 3</option></select></label>
        </div>
        <div className="table-card">
          <div className="table-scroll">
            <table>
              <thead><tr><th>Student</th><th>Class Score (30)</th><th>Examination Score (70)</th><th>Total (100)</th></tr></thead>
              <tbody>
                {loading ? <tr><td colSpan={4} className="empty-cell">Loading students...</td></tr> :
                  students.length === 0 ? <tr><td colSpan={4} className="empty-cell">No students in this class</td></tr> :
                  students.map((student) => {
                    const classScore = Number(scores[student.id]?.classScore || 0);
                    const examScore = Number(scores[student.id]?.examScore || 0);
                    return <tr key={student.id}><td><strong>{student.name}</strong><span className="table-meta">{student.admissionNo}</span></td><td><input className="score-input" type="number" min="0" max="30" value={scores[student.id]?.classScore || ""} onChange={(event) => update(student.id, "classScore", event.target.value)} /></td><td><input className="score-input" type="number" min="0" max="70" value={scores[student.id]?.examScore || ""} onChange={(event) => update(student.id, "examScore", event.target.value)} /></td><td><strong>{classScore + examScore}</strong></td></tr>;
                  })}
              </tbody>
            </table>
          </div>
        </div>
        <button className="button button-primary save-button" onClick={save} disabled={saving || loading || students.length === 0}>{saving ? "Saving..." : "Save assessments"}</button>
      </section>
    </main>
  );
}
