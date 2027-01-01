"use client";

import { useCallback, useEffect, useState } from "react";
import NextImage from "next/image";
import { useAuthGuard, isAdmin } from "@/lib/useAuthGuard";
import { db } from "@/lib/firebase";
import { addDoc, collection, doc, getDocs, query, updateDoc, where } from "firebase/firestore";
import Link from "next/link";
import { SCHOOL, CLASSES, getGrade, getRemark } from "@/lib/school";
import {
  getFinalScore,
  getLegacyAssessmentMigration,
  normalizeAssessment,
  type AssessmentValues,
} from "@/lib/assessment";

const TEACHER_REMARKS = [
  "Excellent performance. Keep it up.",
  "Very good work. Continue working hard.",
  "Good effort. Can do better with more practice.",
  "Average performance. Needs more attention.",
  "Weak in most subjects. Needs serious improvement.",
  "Shows great interest in learning.",
  "Needs to improve on class participation.",
  "A hardworking and disciplined student.",
  "Should pay more attention in class.",
  "Promising student with room for improvement.",
];

const HEAD_REMARKS = [
  "Promoted to the next class.",
  "Encouraged to work harder next term.",
  "Good conduct and academic performance.",
  "Needs improvement in academic work.",
  "Has the potential to do better.",
  "Satisfactory performance.",
  "Must put in more effort next term.",
  "Well done. Keep it up.",
  "Advised to take studies more seriously.",
  "Recommended for promotion.",
];

type Student = {
  id: string;
  name: string;
  admissionNumber?: string;
  class: string;
  gender?: string;
  photo?: string;
};

type ReportScore = AssessmentValues & { id: string; subject: string };
type CommentRecord = {
  teacherName?: string;
  teacherComment?: string;
  headComment?: string;
  conduct?: string;
  attitude?: string;
  reopeningDate?: string;
  daysPresent?: string;
  daysOpened?: string;
};
type AttendanceRecord = {
  academicYear?: string;
  term?: string;
  status?: string;
  date?: string;
  updatedAt?: string;
  createdAt?: string;
};
type ReportCardData = {
  student: Student;
  scores: ReportScore[];
  comments: CommentRecord;
  photoUrl: string;
  attendanceSummary: string;
  commentId: string | null;
  commentAcademicYear: string | null;
  promotion?: string;
};

const EMPTY_COMMENTS: CommentRecord = {
  teacherName: "",
  teacherComment: "",
  headComment: "",
  conduct: "",
  attitude: "",
  reopeningDate: "",
  daysPresent: "",
  daysOpened: "",
};

function formatAttendance(present?: string, opened?: string, fallback = "") {
  const p = Number(present);
  const o = Number(opened);
  if (present && opened && o > 0 && p >= 0 && p <= o) {
    return `${p} out of ${o} days`;
  }
  return fallback;
}

function PrintableReportCard({
  report,
  academicYear,
  term,
}: {
  report: ReportCardData;
  academicYear: string;
  term: string;
}) {
  const { student, scores: reportScores, comments: reportComments } = report;
  return (
    <article className="terminal-report bg-white border border-gray-300">
      <header className="terminal-report-header">
        <NextImage
          src={SCHOOL.logo}
          alt={`${SCHOOL.name} logo`}
          width={72}
          height={72}
          className="terminal-school-logo"
          unoptimized
        />
        <div className="terminal-school-details">
          <h1>{SCHOOL.name}</h1>
          <p>{SCHOOL.location} · {SCHOOL.motto}</p>
          <p>Tel: {SCHOOL.phones.join(" / ")} · {SCHOOL.email}</p>
        </div>
      </header>

      <div className="terminal-title">
        <div>
          <p className="terminal-kicker">Academic record</p>
          <h2>Terminal Report</h2>
        </div>
        <div className="terminal-period">
          <strong>{academicYear}</strong>
          <span>{term}</span>
        </div>
      </div>

      <section className="terminal-student-summary" aria-label="Student information">
        <div className="terminal-photo">
          {report.photoUrl
            ? <NextImage
                src={report.photoUrl}
                alt={`${student.name} photograph`}
                width={400}
                height={400}
                className="terminal-student-photo"
                unoptimized
              />
            : <span>Student<br />Photograph</span>}
        </div>
        <dl>
          <div><dt>Student name</dt><dd>{student.name}</dd></div>
          <div><dt>Admission number</dt><dd>{student.admissionNumber || "—"}</dd></div>
          <div><dt>Class</dt><dd>{student.class}</dd></div>
          <div><dt>Gender</dt><dd>{student.gender || "—"}</dd></div>
        </dl>
      </section>

      <section className="terminal-assessment" aria-label="Subject assessment results">
        <div className="terminal-section-heading">
          <h3>Subject Assessment</h3>
          <p>Class Score 30% + Examination Score 70% = 100%</p>
        </div>
        <div className="terminal-table-scroll">
          <table>
            <thead>
              <tr>
                <th>Subject</th>
                <th>Class Score (30)</th>
                <th>Examination Score (70)</th>
                <th>Total Score (100)</th>
                <th>Grade</th>
                <th>Remarks</th>
              </tr>
            </thead>
            <tbody>
              {reportScores.length === 0 ? (
                <tr><td colSpan={6} className="terminal-empty">No scores recorded for this term.</td></tr>
              ) : reportScores.map((score) => {
                const total = getFinalScore(score);
                return (
                  <tr key={score.id}>
                    <td>{score.subject}</td>
                    <td>{score.classScore === null ? "—" : score.classScore}</td>
                    <td>{score.examScore === null ? "—" : score.examScore}</td>
                    <td className="terminal-total">{total === null ? "Incomplete" : total}</td>
                    <td>{total === null ? "—" : getGrade(total)}</td>
                    <td>{total === null ? "Assessment incomplete" : getRemark(total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="terminal-report-details" aria-label="Student term details">
        <div className="terminal-detail-field">
          <span>Attendance for {term} (days present out of total days)</span>
          <strong>{report.attendanceSummary}</strong>
        </div>
        <div className="terminal-detail-field">
          <span>Conduct</span>
          <strong>{reportComments.conduct || "—"}</strong>
        </div>
        <div className="terminal-detail-field">
          <span>Attitude</span>
          <strong>{reportComments.attitude || "—"}</strong>
        </div>
        <div className="terminal-detail-field">
          <span>Next term reopening date</span>
          <strong>{reportComments.reopeningDate || "—"}</strong>
        </div>
      </section>

      {report.promotion && (
      <section className="terminal-report-details" aria-label="Promotion status">
        <div className="terminal-detail-field">
          <span>End-of-year status</span>
          <strong>{report.promotion}</strong>
        </div>
      </section>
      )}

      <section className="terminal-remarks">
        <div className="terminal-detail-field">
          <span>Class Teacher&apos;s Remarks</span>
          <strong>{reportComments.teacherComment || "—"}</strong>
        </div>
        <div className="terminal-detail-field">
          <span>Headteacher&apos;s Remarks</span>
          <strong>{reportComments.headComment || "—"}</strong>
        </div>
      </section>

      <footer className="terminal-signatures">
        <div>
          <p>{reportComments.teacherName || "Class Teacher"}</p>
          <span />
          <small>Class Teacher&apos;s Signature</small>
        </div>
        <div>
          <p>{SCHOOL.headmaster}</p>
          <span />
          <small>Headteacher&apos;s Signature</small>
        </div>
      </footer>
    </article>
  );
}

export default function ReportsPage() {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedClass, setSelectedClass] = useState(CLASSES[0] || "Basic 1");
  const [academicYear, setAcademicYear] = useState(SCHOOL.academicYear);
  const [includeLegacyRecords, setIncludeLegacyRecords] = useState(false);
  const [includeFormer, setIncludeFormer] = useState(false);
  const [term, setTerm] = useState("Term 1");
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [scores, setScores] = useState<ReportScore[]>([]);
  const [comments, setComments] = useState<CommentRecord>(EMPTY_COMMENTS);
  const [commentId, setCommentId] = useState<string | null>(null);
  const [commentAcademicYear, setCommentAcademicYear] = useState<string | null>(null);
  const [promotion, setPromotion] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [attendanceSummary, setAttendanceSummary] = useState("Not recorded for this term");
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [savingComments, setSavingComments] = useState(false);
  const [message, setMessage] = useState("");
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
  const [bulkTeacherName, setBulkTeacherName] = useState("");
  const [bulkReports, setBulkReports] = useState<ReportCardData[]>([]);
  const [printBulkAfterLoad, setPrintBulkAfterLoad] = useState(false);

  const { ready, profile } = useAuthGuard({ requireAcademics: true });

  const loadStudents = useCallback(async () => {
    const snapshot = await getDocs(
      query(collection(db, "students"), where("class", "==", selectedClass))
    );
    return snapshot.docs.filter((studentDoc) => includeFormer || (studentDoc.data().status || "Active") === "Active").map((studentDoc) => ({
      id: studentDoc.id,
      ...(studentDoc.data() as Omit<Student, "id">),
    }));
  }, [selectedClass, includeFormer]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    void (async () => {
      try {
        const list = await loadStudents();
        const snap = await getDocs(query(collection(db, "scores"), where("term", "==", term)));
        const withScores = new Set(
          snap.docs
            .filter((d) => {
              const y = d.data().academicYear;
              return y === academicYear || (includeLegacyRecords && !y);
            })
            .map((d) => String(d.data().studentId))
        );
        if (active) setStudents(list.filter((s) => withScores.has(s.id)));
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "Could not load students.");
      }
    })();
    return () => {
      active = false;
    };
  }, [ready, loadStudents, term, academicYear, includeLegacyRecords]);

  useEffect(() => {
    if (!printBulkAfterLoad || bulkReports.length === 0) return;
    const timer = window.setTimeout(() => window.print(), 100);
    return () => window.clearTimeout(timer);
  }, [bulkReports, printBulkAfterLoad]);

  useEffect(() => {
    const clearBulkPrint = () => {
      setPrintBulkAfterLoad(false);
      setBulkReports([]);
    };
    window.addEventListener("afterprint", clearBulkPrint);
    return () => window.removeEventListener("afterprint", clearBulkPrint);
  }, []);

  async function loadReportData(student: Student): Promise<ReportCardData> {
    const [scoreSnapshot, commentSnapshot, attendanceSnapshot] = await Promise.all([
        getDocs(query(
          collection(db, "scores"),
          where("studentId", "==", student.id),
          where("term", "==", term)
        )),
        getDocs(query(
          collection(db, "comments"),
          where("studentId", "==", student.id),
          where("term", "==", term)
        )),
        getDocs(query(
          collection(db, "attendance"),
          where("studentId", "==", student.id)
        )),
    ]);

    const reportScores: ReportScore[] = [];
    for (const scoreDoc of scoreSnapshot.docs) {
      const stored = scoreDoc.data();
      if (stored.academicYear !== academicYear &&
          !(includeLegacyRecords && !stored.academicYear)) continue;
      const migration = getLegacyAssessmentMigration(stored);
      if (migration) await updateDoc(doc(db, "scores", scoreDoc.id), migration);
      const assessment = normalizeAssessment(stored);
      reportScores.push({
        id: scoreDoc.id,
        subject: String(stored.subject || "Subject"),
        ...assessment,
      });
    }

    const matchingComment = commentSnapshot.docs.find((commentDoc) => {
      const year = commentDoc.data().academicYear;
      return year === academicYear || (includeLegacyRecords && !year);
    });
    const reportComments = matchingComment
      ? { ...EMPTY_COMMENTS, ...(matchingComment.data() as CommentRecord) }
      : { ...EMPTY_COMMENTS };

    const periodAttendanceRaw = attendanceSnapshot.docs
      .map((attendanceDoc) => attendanceDoc.data() as AttendanceRecord)
      .filter((record) => record.term === term &&
        (record.academicYear === academicYear ||
          (includeLegacyRecords && !record.academicYear)));
    const byDate = new Map<string, AttendanceRecord>();
    periodAttendanceRaw.forEach((record, index) => {
      const key = record.date || `no-date-${index}`;
      const prev = byDate.get(key);
      if (!prev || String(record.updatedAt || record.createdAt || "") >= String(prev.updatedAt || prev.createdAt || "")) byDate.set(key, record);
    });
    const periodAttendance = [...byDate.values()];
    let promotion = "";
    try {
      const historySnap = await getDocs(query(collection(db, "classHistory"), where("studentId", "==", student.id)));
      const entry = historySnap.docs
        .map((d) => d.data() as { year?: string; fromClass?: string; toClass?: string; outcome?: string })
        .find((x) => x.year === academicYear);
      if (entry) {
        promotion = entry.outcome === "Promoted" ? "Promoted to " + entry.toClass
          : entry.outcome === "Repeated" ? "Repeat " + entry.fromClass
          : "Graduated - completed basic education";
      }
    } catch {
      promotion = "";
    }
    let reportAttendance = "Not recorded for this term";
    if (periodAttendance.length > 0) {
      const present = periodAttendance.filter((record) => record.status === "Present").length;
      const percentage = Math.round((present / periodAttendance.length) * 100);
      reportAttendance = `${present} of ${periodAttendance.length} days`;
    }

    return {
      student,
      scores: reportScores,
      comments: reportComments,
      photoUrl: student.photo || "",
      promotion,
      attendanceSummary: formatAttendance(reportComments.daysPresent, reportComments.daysOpened, reportAttendance),
      commentId: matchingComment?.id ?? null,
      commentAcademicYear: typeof matchingComment?.data().academicYear === "string"
        ? matchingComment.data().academicYear
        : null,
    };
  }

  async function viewReport(student: Student) {
    setMessage("");
    setSelectedStudent(student);
    setPhotoUrl(student.photo || "");
    setComments({ ...EMPTY_COMMENTS });
    setCommentId(null);
    setCommentAcademicYear(null);
    setScores([]);
    setAttendanceSummary("Not recorded for this term");

    try {
      const report = await loadReportData(student);
      setScores(report.scores);
      setPhotoUrl(report.photoUrl);
      setComments(report.comments);
      setCommentId(report.commentId);
      setCommentAcademicYear(report.commentAcademicYear);
      setAttendanceSummary(report.attendanceSummary);
      setPromotion(report.promotion || "");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load this report.");
    }
  }

  async function printSelectedReports() {
    const selectedStudents = students.filter((student) => selectedStudentIds.has(student.id));
    if (selectedStudents.length === 0) {
      setMessage("Select at least one student to print reports.");
      return;
    }
    setMessage("");
    try {
      const reports = await Promise.all(selectedStudents.map(loadReportData));
      const reportsWithTeacher = reports.map((report) => ({
        ...report,
        comments: {
          ...report.comments,
          teacherName: bulkTeacherName.trim() || report.comments.teacherName || "",
        },
      }));
      setBulkReports(reportsWithTeacher);
      setPrintBulkAfterLoad(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not prepare the selected reports.");
    }
  }

  function handlePhotoUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) {
      setMessage("Choose an image smaller than 5 MB.");
      event.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => setMessage("The selected photo could not be read.");
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => setMessage("The selected photo could not be opened.");
      image.onload = () => {
        const maxSize = 700;
        const scale = Math.min(1, maxSize / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        const context = canvas.getContext("2d");
        if (!context) {
          setMessage("Photo processing is unavailable in this browser.");
          return;
        }
        context.imageSmoothingEnabled = true; context.imageSmoothingQuality = "high"; context.drawImage(image, 0, 0, canvas.width, canvas.height);
        setPhotoUrl(canvas.toDataURL("image/jpeg", 0.9));
        setMessage("");
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function savePhoto() {
    if (!selectedStudent || !photoUrl) return;
    setSavingPhoto(true);
    try {
      await updateDoc(doc(db, "students", selectedStudent.id), { photo: photoUrl });
      setSelectedStudent({ ...selectedStudent, photo: photoUrl });
      setMessage("Student photo saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Photo could not be saved.");
    } finally {
      setSavingPhoto(false);
    }
  }

  async function saveComments() {
    if (!selectedStudent) return;
    setSavingComments(true);
    const data = {
      studentId: selectedStudent.id,
      studentName: selectedStudent.name,
      term,
      ...(commentId && !commentAcademicYear ? {} : { academicYear }),
      teacherName: comments.teacherName || "",
      teacherComment: comments.teacherComment || "",
      headComment: comments.headComment || "",
      conduct: comments.conduct || "",
      attitude: comments.attitude || "",
      reopeningDate: comments.reopeningDate || "",
      daysPresent: comments.daysPresent || "",
      daysOpened: comments.daysOpened || "",
      updatedAt: new Date().toISOString(),
    };
    try {
      if (commentId) {
        await updateDoc(doc(db, "comments", commentId), data);
      } else {
        const newComment = await addDoc(collection(db, "comments"), data);
        setCommentId(newComment.id);
        setCommentAcademicYear(academicYear);
      }
      setMessage("Report remarks and details saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Report details could not be saved.");
    } finally {
      setSavingComments(false);
    }
  }

  function updateComment(field: keyof CommentRecord, value: string) {
    setComments((current) => ({ ...current, [field]: value }));
  }

  if (!ready || loading) return <div className="p-8 text-center">Loading reports...</div>;

  return (
    <main className="min-h-screen bg-gray-100 text-gray-900">
      <header className="bg-indigo-900 text-white p-4 flex justify-between items-center print:hidden">
        <h1 className="text-xl font-bold">Terminal Reports</h1>
        {isAdmin(profile) && (<Link href="/promotion" className="text-sm underline">Year-end promotion</Link>)}
        <Link href="/dashboard" className="text-sm">← Back to dashboard</Link>
      </header>

      <section className="report-page p-4 max-w-5xl mx-auto">
        {!selectedStudent ? (
          <>
            <div className="bg-white p-4 rounded-xl shadow mb-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="font-semibold text-sm text-gray-800">
                Class
                <select
                  value={selectedClass}
                  onChange={(event) => {
                    setSelectedClass(event.target.value);
                    setSelectedStudentIds(new Set());
                  }}
                  className="w-full border rounded-lg px-3 py-2 mt-1"
                >
                  {CLASSES.map((className) => <option key={className}>{className}</option>)}
                </select>
              </label>
              <label className="font-semibold text-sm text-gray-800">
                Academic year
                <input value={academicYear} onChange={(event) => setAcademicYear(event.target.value)} className="w-full border rounded-lg px-3 py-2 mt-1" />
              </label>
              <label className="font-semibold text-sm text-gray-800">
                Term
                <select value={term} onChange={(event) => setTerm(event.target.value)} className="w-full border rounded-lg px-3 py-2 mt-1">
                  <option>Term 1</option><option>Term 2</option><option>Term 3</option>
                </select>
              </label>
            </div>
            <label className="mb-4 flex items-center gap-2 rounded-xl bg-white p-4 text-sm font-medium text-gray-800 shadow">
              <input type="checkbox" checked={includeLegacyRecords} onChange={(event) => setIncludeLegacyRecords(event.target.checked)} />
              Include records with no recorded academic year
            </label>
            {message && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{message}</p>}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-4 shadow">
              <label className="flex items-center gap-2 text-sm font-semibold text-gray-800">
                <input
                  type="checkbox"
                  checked={students.length > 0 && students.every((student) => selectedStudentIds.has(student.id))}
                  onChange={(event) => setSelectedStudentIds(
                    event.target.checked
                      ? new Set(students.map((student) => student.id))
                      : new Set()
                  )}
                  aria-label="Select all students in this class"
                />
                Select all students
              </label>
              <label className="flex min-w-[220px] flex-1 items-center gap-2 text-sm font-semibold text-gray-800 sm:max-w-md">
                Class teacher
                <input
                  value={bulkTeacherName}
                  onChange={(event) => setBulkTeacherName(event.target.value)}
                  placeholder="Name for selected reports"
                  className="min-w-0 flex-1 rounded-lg border px-3 py-2 font-normal"
                />
              </label>
              <button
                onClick={() => void printSelectedReports()}
                disabled={selectedStudentIds.size === 0 || printBulkAfterLoad}
                className="rounded-lg bg-indigo-900 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {printBulkAfterLoad
                  ? "Preparing reports..."
                  : `Print selected reports (${selectedStudentIds.size})`}
              </button>
            </div>
            <div className="grid gap-3">
              {students.map((student) => (
                <article key={student.id} className="bg-white p-4 rounded-xl shadow flex flex-wrap justify-between items-center gap-3">
                  <label className="flex min-w-0 items-center gap-3">
                    <input
                      type="checkbox"
                      checked={selectedStudentIds.has(student.id)}
                      onChange={(event) => setSelectedStudentIds((current) => {
                        const next = new Set(current);
                        if (event.target.checked) next.add(student.id);
                        else next.delete(student.id);
                        return next;
                      })}
                      aria-label={`Select ${student.name} for bulk printing`}
                    />
                    <span className="min-w-0">
                      <span className="block font-semibold text-gray-900">{student.name}</span>
                      <span className="block text-sm text-gray-700">{student.class} · {student.admissionNumber || "No admission number"}</span>
                    </span>
                  </label>
                  <button onClick={() => void viewReport(student)} className="bg-indigo-800 text-white px-4 py-2 rounded-lg text-sm font-semibold">
                    View report
                  </button>
                </article>
              ))}
              {students.length === 0 && <p className="rounded-xl bg-white p-6 text-center text-gray-700">No students found for this class.</p>}
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap justify-between gap-3 mb-4 print:hidden">
              <button onClick={() => setSelectedStudent(null)} className="rounded-lg border border-gray-300 bg-white px-4 py-2 font-semibold text-gray-800">
                ← Back to students
              </button>
              <button onClick={() => window.print()} className="rounded-lg bg-indigo-900 px-4 py-2 font-semibold text-white">
                Print / Save as PDF
              </button>
            </div>
            <label className="mb-4 flex items-center gap-2 text-sm font-medium text-gray-800 print:hidden"><input type="checkbox" checked={includeFormer} onChange={(e) => setIncludeFormer(e.target.checked)} />Include former students (withdrawn, transferred, graduated)</label>
        {message && <p className="mb-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-900 print:hidden" role="status">{message}</p>}

            <article className="terminal-report bg-white border border-gray-300 shadow-lg">
              <header className="terminal-report-header">
                <NextImage
                  src={SCHOOL.logo}
                  alt={`${SCHOOL.name} logo`}
                  width={72}
                  height={72}
                  className="terminal-school-logo"
                  unoptimized
                />
                <div className="terminal-school-details">
                  <h1>{SCHOOL.name}</h1>
                  <p>{SCHOOL.location} · {SCHOOL.motto}</p>
                  <p>Tel: {SCHOOL.phones.join(" / ")} · {SCHOOL.email}</p>
                </div>
              </header>

              <div className="terminal-title">
                <div>
                  <p className="terminal-kicker">Academic record</p>
                  <h2>Terminal Report</h2>
                </div>
                <div className="terminal-period">
                  <strong>{academicYear}</strong>
                  <span>{term}</span>
                </div>
              </div>

              <section className="terminal-student-summary" aria-label="Student information">
                <div className="terminal-photo">
                  {photoUrl
                    ? <NextImage
                        src={photoUrl}
                        alt={`${selectedStudent.name} photograph`}
                        width={400}
                        height={400}
                        className="terminal-student-photo"
                        unoptimized
                      />
                    : <span>Student<br />Photograph</span>}
                </div>
                <dl>
                  <div><dt>Student name</dt><dd>{selectedStudent.name}</dd></div>
                  <div><dt>Admission number</dt><dd>{selectedStudent.admissionNumber || "—"}</dd></div>
                  <div><dt>Class</dt><dd>{selectedStudent.class}</dd></div>
                  <div><dt>Gender</dt><dd>{selectedStudent.gender || "—"}</dd></div>
                </dl>
              </section>

              <div className="photo-upload print:hidden">
                <label htmlFor="student-photo">Student photograph</label>
                <input id="student-photo" type="file" accept="image/*" onChange={handlePhotoUpload} />
                <button onClick={() => void savePhoto()} disabled={savingPhoto || !photoUrl} className="rounded-lg bg-indigo-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  {savingPhoto ? "Saving..." : "Save photo"}
                </button>
              </div>

              <section className="terminal-assessment" aria-label="Subject assessment results">
                <div className="terminal-section-heading">
                  <h3>Subject Assessment</h3>
                  <p>Class Score 30% + Examination Score 70% = 100%</p>
                </div>
                <div className="terminal-table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Subject</th>
                        <th>Class Score (30)</th>
                        <th>Examination Score (70)</th>
                        <th>Total Score (100)</th>
                        <th>Grade</th>
                        <th>Remarks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scores.length === 0 ? (
                        <tr><td colSpan={6} className="terminal-empty">No scores recorded for this term.</td></tr>
                      ) : scores.map((score) => {
                        const total = getFinalScore(score);
                        return (
                          <tr key={score.id}>
                            <td>{score.subject}</td>
                            <td>{score.classScore === null ? "—" : score.classScore}</td>
                            <td>{score.examScore === null ? "—" : score.examScore}</td>
                            <td className="terminal-total">{total === null ? "Incomplete" : total}</td>
                            <td>{total === null ? "—" : getGrade(total)}</td>
                            <td>{total === null ? "Assessment incomplete" : getRemark(total)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="terminal-report-details" aria-label="Student term details">
                <div className="terminal-detail-field">
                  <span>Attendance for {term} (days present out of total days)</span>
                  <div className="print:hidden" style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap", marginBottom: "0.25rem" }}>
                    <input type="number" min="0" aria-label="Days present" placeholder="Days present" value={comments.daysPresent || ""} onChange={(event) => updateComment("daysPresent", event.target.value)} style={{ width: "7rem" }} />
                    <span>out of</span>
                    <input type="number" min="1" aria-label="Total days in term" placeholder="Total days in term" value={comments.daysOpened || ""} onChange={(event) => updateComment("daysOpened", event.target.value)} style={{ width: "7rem" }} />
                  </div>
                  <strong>{formatAttendance(comments.daysPresent, comments.daysOpened, attendanceSummary)}</strong>
                </div>
                <label className="terminal-detail-field">
                  <span>Conduct</span>
                  <input value={comments.conduct || ""} onChange={(event) => updateComment("conduct", event.target.value)} placeholder="Enter conduct" />
                </label>
                <label className="terminal-detail-field">
                  <span>Attitude</span>
                  <input value={comments.attitude || ""} onChange={(event) => updateComment("attitude", event.target.value)} placeholder="Enter attitude" />
                </label>
                <label className="terminal-detail-field">
                  <span>Next term reopening date</span>
                  <input type="date" value={comments.reopeningDate || ""} onChange={(event) => updateComment("reopeningDate", event.target.value)} />
                </label>
              </section>

              {promotion && (
      <section className="terminal-report-details" aria-label="Promotion status">
        <div className="terminal-detail-field">
          <span>End-of-year status</span>
          <strong>{promotion}</strong>
        </div>
      </section>
      )}

      <section className="terminal-remarks">
                <label>
                  Class Teacher&apos;s Remarks
                  <select value={comments.teacherComment || ""} onChange={(event) => updateComment("teacherComment", event.target.value)} className="print:hidden">
                    <option value="">Select a standard remark (optional)</option>
                    {TEACHER_REMARKS.map((remark) => <option key={remark}>{remark}</option>)}
                  </select>
                  <textarea value={comments.teacherComment || ""} onChange={(event) => updateComment("teacherComment", event.target.value)} placeholder="Add the class teacher's remarks" />
                </label>
                <label>
                  Headteacher&apos;s Remarks
                  <select value={comments.headComment || ""} onChange={(event) => updateComment("headComment", event.target.value)} className="print:hidden">
                    <option value="">Select a standard remark (optional)</option>
                    {HEAD_REMARKS.map((remark) => <option key={remark}>{remark}</option>)}
                  </select>
                  <textarea value={comments.headComment || ""} onChange={(event) => updateComment("headComment", event.target.value)} placeholder="Add the headteacher's remarks" />
                </label>
              </section>

              <label className="terminal-teacher-name print:hidden">
                Class teacher&apos;s name
                <input
                  value={comments.teacherName || ""}
                  onChange={(event) => updateComment("teacherName", event.target.value)}
                  placeholder="Type the class teacher's full name"
                />
                <small className="text-gray-600">The printed report leaves space for the teacher&apos;s handwritten signature.</small>
              </label>

              <footer className="terminal-signatures">
                <div><p>{comments.teacherName || "Class Teacher"}</p><span /><small>Class Teacher&apos;s Signature</small></div>
                <div><p>{SCHOOL.headmaster}</p><span /><small>Headteacher&apos;s Signature</small></div>
              </footer>

              <div className="terminal-actions print:hidden">
                <button onClick={() => void saveComments()} disabled={savingComments} className="rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white disabled:opacity-50">
                  {savingComments ? "Saving..." : "Save report details"}
                </button>
                <button onClick={() => window.print()} className="rounded-lg bg-indigo-900 px-4 py-2 font-semibold text-white">
                  Print / Save as PDF
                </button>
              </div>
            </article>
          </>
        )}
      </section>
      {bulkReports.length > 0 && (
        <section className="terminal-bulk-print" aria-label="Bulk terminal reports">
          {bulkReports.map((report) => (
            <PrintableReportCard
              key={report.student.id}
              report={report}
              academicYear={academicYear}
              term={term}
            />
          ))}
        </section>
      )}
    </main>
  );
}
