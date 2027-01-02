"use client";

import { useCallback, useEffect, useState } from "react";
import { canManageAcademicClass, useAuthGuard } from "@/lib/useAuthGuard";
import { db } from "@/lib/firebase";
import { addDoc, collection, doc, getDocs, query, updateDoc, where } from "firebase/firestore";
import Link from "next/link";
import { CLASSES, getSubjectsForClass, SCHOOL } from "@/lib/school";
import {
  getLegacyAssessmentMigration,
  getFinalScore,
  normalizeAssessment,
  validateAssessmentPair,
} from "@/lib/assessment";
import { writeAuditLog } from "@/lib/audit";
import { ACADEMIC_TERMS, academicTermQueryValues, normalizeAcademicTerm, normalizeAcademicYear } from "@/lib/academic";

type Student = { id: string; name: string };
type ScoreRow = {
  id?: string;
  academicYear?: string;
  classScore: string;
  examScore: string;
};

const EMPTY_SCORE: ScoreRow = { classScore: "", examScore: "" };

export default function ScoresPage() {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedClass, setSelectedClass] = useState(CLASSES[0] || "Basic 1");
  const [subject, setSubject] = useState(getSubjectsForClass(CLASSES[0] || "Basic 1")[0] || "English Language");
  const [term, setTerm] = useState("Term 1");
  const [academicYear, setAcademicYear] = useState(SCHOOL.academicYear);
  const [includeLegacyScores, setIncludeLegacyScores] = useState(false);
  const [scores, setScores] = useState<Record<string, ScoreRow>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const availableSubjects = getSubjectsForClass(selectedClass);
  const { ready, profile } = useAuthGuard({ requireAcademics: true });

  const loadStudents = useCallback(async () => {
    if (!canManageAcademicClass(profile, selectedClass)) {
      return { students: [] as Student[], scores: {} as Record<string, ScoreRow> };
    }
    const studentQuery = query(
      collection(db, "students"),
      where("schoolId", "==", SCHOOL.id),
      where("class", "==", selectedClass),
    );
    const studentSnapshot = await getDocs(studentQuery);
    const classStudents = studentSnapshot.docs
      .filter((studentDoc) => studentDoc.data().status !== "former")
      .map((studentDoc) => ({
      id: studentDoc.id,
      ...(studentDoc.data() as Omit<Student, "id">),
      }));
    const nextScores: Record<string, ScoreRow> = {};
    for (const student of classStudents) {
      const scoreQuery = query(
        collection(db, "scores"),
        where("schoolId", "==", SCHOOL.id),
        where("studentId", "==", student.id),
        where("subject", "==", subject),
        where("term", "in", academicTermQueryValues(term)),
      );
      const scoreSnapshot = await getDocs(scoreQuery);
      const matchingScores = scoreSnapshot.docs.filter((candidate) => {
        const data = candidate.data();
        const year = normalizeAcademicYear(String(data.academicYear || ""));
        return normalizeAcademicTerm(String(data.term || "")) === term
          && (year === academicYear || (includeLegacyScores && !data.academicYear));
      });
      if (matchingScores.length === 0) {
        nextScores[student.id] = { ...EMPTY_SCORE };
        continue;
      }

      const scoreDoc = matchingScores.find((candidate) =>
        normalizeAcademicYear(String(candidate.data().academicYear || "")) === academicYear
      )
        || matchingScores[0];
      const stored = scoreDoc.data();
      const migration = getLegacyAssessmentMigration(stored);
      if (migration) {
        await updateDoc(doc(db, "scores", scoreDoc.id), migration);
      }
      const values = normalizeAssessment(stored);
      nextScores[student.id] = {
        id: scoreDoc.id,
        academicYear: typeof stored.academicYear === "string" ? stored.academicYear : undefined,
        classScore: values.classScore === null ? "" : String(values.classScore),
        examScore: values.examScore === null ? "" : String(values.examScore),
      };
    }
    return { students: classStudents, scores: nextScores };
  }, [selectedClass, subject, term, academicYear, includeLegacyScores, profile]);

  useEffect(() => {
    if (!ready || !profile?.assignedClass) return;
    if (profile.role === "teacher") setSelectedClass(profile.assignedClass);
  }, [ready, profile]);

  useEffect(() => {
    if (!ready) return;
    void loadStudents()
      .then(({ students: nextStudents, scores: nextScores }) => {
        setStudents(nextStudents);
        setScores(nextScores);
      })
      .catch((error: unknown) => {
        setMessage(error instanceof Error ? error.message : "Could not load scores.");
      })
      .finally(() => setLoading(false));
  }, [ready, loadStudents]);

  function updateScore(studentId: string, field: keyof Pick<ScoreRow, "classScore" | "examScore">, value: string) {
    setScores((current) => ({
      ...current,
      [studentId]: { ...(current[studentId] || EMPTY_SCORE), [field]: value },
    }));
  }

  async function saveScores() {
    setMessage("");
    const canonicalYear = normalizeAcademicYear(academicYear);
    const canonicalTerm = normalizeAcademicTerm(term);
    if (!canonicalYear) {
      setMessage("Use a valid academic year in the format YYYY/YYYY.");
      return;
    }
    if (!canonicalTerm) {
      setMessage("Select a valid academic term.");
      return;
    }
    if (!canManageAcademicClass(profile, selectedClass)) {
      setMessage("You can only enter scores for your assigned class.");
      return;
    }
    const pending: Array<{ student: Student; score: ScoreRow }> = [];
    for (const student of students) {
      const score = scores[student.id] || EMPTY_SCORE;
      if (score.classScore.trim() === "" && score.examScore.trim() === "") continue;
      const validationError = validateAssessmentPair(score.classScore, score.examScore);
      if (validationError) {
        setMessage(`${student.name}: ${validationError}`);
        return;
      }
      pending.push({ student, score });
    }

    setSaving(true);
    try {
      for (const { student, score } of pending) {
        const scoreData = {
          schoolId: SCHOOL.id,
          studentId: student.id,
          studentName: student.name,
          class: selectedClass,
          subject,
          term: canonicalTerm,
          academicYear: canonicalYear,
          classScore: Number(score.classScore),
          examScore: Number(score.examScore),
          updatedAt: new Date().toISOString(),
        };
        if (score.id) {
          await updateDoc(doc(db, "scores", score.id), scoreData);
        } else {
          await addDoc(collection(db, "scores"), scoreData);
        }
        await writeAuditLog({
          actorUid: profile!.uid,
          actorName: profile?.name || profile?.email,
          action: "score.saved",
          entity: "score",
          entityId: score.id || `${student.id}-${subject}-${canonicalTerm}-${canonicalYear}`,
          changes: {
            studentId: student.id,
            studentName: student.name,
            class: selectedClass,
            subject,
            term: canonicalTerm,
            academicYear: canonicalYear,
            classScore: Number(score.classScore),
            examScore: Number(score.examScore),
          },
        });
      }
      setMessage("Scores saved successfully.");
      const refreshed = await loadStudents();
      setStudents(refreshed.students);
      setScores(refreshed.scores);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save scores.");
    } finally {
      setSaving(false);
    }
  }

  if (!ready || loading) return <div className="p-8 text-center">Loading scores...</div>;

  return (
    <main className="min-h-screen bg-gray-50">
      <header className="bg-indigo-900 text-white p-4 flex justify-between items-center">
        <h1 className="text-xl font-bold">Scores &amp; Assessments</h1>
        <Link href="/dashboard" className="text-sm">← Back to dashboard</Link>
      </header>

      <section className="p-4 max-w-5xl mx-auto">
        <div className="bg-white p-4 rounded-xl shadow mb-4 grid grid-cols-1 md:grid-cols-4 gap-3">
          <label className="text-sm font-semibold text-gray-800">
            Class
            <select
              value={selectedClass}
              onChange={(event) => {
                if (!canManageAcademicClass(profile, event.target.value)) return;
                const nextClass = event.target.value;
                setSelectedClass(nextClass);
                setSubject(getSubjectsForClass(nextClass)[0] || "");
              }}
              disabled={profile?.role === "teacher"}
              className="w-full border rounded-lg px-3 py-2 mt-1"
            >
              {CLASSES.map((className) => <option key={className}>{className}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold text-gray-800">
            Subject
            <select value={subject} onChange={(event) => setSubject(event.target.value)} className="w-full border rounded-lg px-3 py-2 mt-1">
              {availableSubjects.map((subjectName) => <option key={subjectName}>{subjectName}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold text-gray-800">
            Term
            <select value={term} onChange={(event) => setTerm(event.target.value)} className="w-full border rounded-lg px-3 py-2 mt-1">
              {ACADEMIC_TERMS.map((academicTerm) => <option key={academicTerm}>{academicTerm}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold text-gray-800">
            Academic year
            <input value={academicYear} onChange={(event) => setAcademicYear(normalizeAcademicYear(event.target.value) || event.target.value)} className="w-full border rounded-lg px-3 py-2 mt-1" />
          </label>
        </div>
        <label className="mb-4 flex items-center gap-2 text-sm font-medium text-gray-800">
          <input type="checkbox" checked={includeLegacyScores} onChange={(event) => setIncludeLegacyScores(event.target.checked)} />
          Include scores with no recorded academic year
        </label>

        {message && <p className="mb-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-900" role="status">{message}</p>}

        <div className="overflow-x-auto rounded-xl bg-white shadow">
          <table className="w-full min-w-[620px] text-sm">
            <thead className="bg-indigo-900 text-white">
              <tr>
                <th className="p-3 text-left">Student Name</th>
                <th className="p-3 text-center">Class Score (30)</th>
                <th className="p-3 text-center">Examination Score (70)</th>
                <th className="p-3 text-center">Total Score (100)</th>
              </tr>
            </thead>
            <tbody>
              {students.length === 0 ? (
                <tr><td colSpan={4} className="p-6 text-center text-gray-700">No students found in {selectedClass}.</td></tr>
              ) : students.map((student) => {
                const score = scores[student.id] || EMPTY_SCORE;
                const total = getFinalScore({
                  classScore: score.classScore.trim() === "" ? null : Number(score.classScore),
                  examScore: score.examScore.trim() === "" ? null : Number(score.examScore),
                });
                return (
                  <tr key={student.id} className="border-t hover:bg-gray-50">
                    <td className="p-3 font-medium text-gray-900">{student.name}</td>
                    <td className="p-3 text-center">
                      <input
                        aria-label={`${student.name} Class Score out of 30`}
                        type="number" min="0" max="30" step="0.01"
                        value={score.classScore}
                        onChange={(event) => updateScore(student.id, "classScore", event.target.value)}
                        className="w-24 rounded border px-2 py-1 text-center"
                      />
                    </td>
                    <td className="p-3 text-center">
                      <input
                        aria-label={`${student.name} Examination Score out of 70`}
                        type="number" min="0" max="70" step="0.01"
                        value={score.examScore}
                        onChange={(event) => updateScore(student.id, "examScore", event.target.value)}
                        className="w-24 rounded border px-2 py-1 text-center"
                      />
                    </td>
                    <td className="p-3 text-center font-semibold text-indigo-950">
                      {total === null ? "—" : total}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-gray-700">Enter both scores for a student. Leave both blank to skip that student.</p>
        <button
          onClick={saveScores}
          disabled={saving || students.length === 0}
          className="mt-4 w-full rounded-lg bg-indigo-900 py-3 font-semibold text-white disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save Scores"}
        </button>
      </section>
    </main>
  );
}
