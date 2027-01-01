"use client";

import { useCallback, useEffect, useState } from "react";
import { canManageAcademicClass, useAuthGuard } from "@/lib/useAuthGuard";
import { db } from "@/lib/firebase";
import { addDoc, collection, doc, getDocs, query, updateDoc, where } from "firebase/firestore";
import Link from "next/link";
import { SCHOOL, CLASSES } from "@/lib/school";
import { TerminalReportCard } from "@/components/TerminalReportCard";
import {
  getLegacyAssessmentMigration,
  normalizeAssessment,
  type AssessmentValues,
} from "@/lib/assessment";
import { ACADEMIC_TERMS, isAcademicYear } from "@/lib/academic";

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
  status?: "active" | "former";
};

type ReportScore = AssessmentValues & { id: string; subject: string };
type CommentRecord = {
  teacherName?: string;
  teacherComment?: string;
  headComment?: string;
  position?: string;
  conduct?: string;
  attitude?: string;
  reopeningDate?: string;
};
type AttendanceRecord = {
  academicYear?: string;
  term?: string;
  status?: string;
};
type ReportCardData = {
  student: Student;
  scores: ReportScore[];
  comments: CommentRecord;
  photoUrl: string;
  attendanceSummary: string;
  commentId: string | null;
  commentAcademicYear: string | null;
};

const EMPTY_COMMENTS: CommentRecord = {
  position: "",
  teacherName: "",
  teacherComment: "",
  headComment: "",
  conduct: "",
  attitude: "",
  reopeningDate: "",
};

export default function ReportsPage() {
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedClass, setSelectedClass] = useState(CLASSES[0] || "Basic 1");
  const [academicYear, setAcademicYear] = useState(SCHOOL.academicYear);
  const [includeLegacyRecords, setIncludeLegacyRecords] = useState(false);
  const [includeFormerStudents, setIncludeFormerStudents] = useState(false);
  const [term, setTerm] = useState("Term 1");
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [scores, setScores] = useState<ReportScore[]>([]);
  const [comments, setComments] = useState<CommentRecord>(EMPTY_COMMENTS);
  const [commentId, setCommentId] = useState<string | null>(null);
  const [commentAcademicYear, setCommentAcademicYear] = useState<string | null>(null);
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
    if (!canManageAcademicClass(profile, selectedClass)) {
      return [];
    }
    const snapshot = await getDocs(
      query(
        collection(db, "students"),
        where("schoolId", "==", SCHOOL.id),
        where("class", "==", selectedClass),
      )
    );
    return snapshot.docs
      .filter((studentDoc) => includeFormerStudents || studentDoc.data().status !== "former")
      .map((studentDoc) => ({
      id: studentDoc.id,
      ...(studentDoc.data() as Omit<Student, "id">),
      }));
  }, [selectedClass, includeFormerStudents, profile]);

  useEffect(() => {
    if (!ready || !profile?.assignedClass) return;
    if (profile.role === "teacher") setSelectedClass(profile.assignedClass);
  }, [ready, profile]);

  useEffect(() => {
    if (!ready) return;
    void loadStudents()
      .then(setStudents)
      .catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Could not load students."))
      .finally(() => setLoading(false));
  }, [ready, loadStudents]);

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
    if (!isAcademicYear(academicYear)) {
      throw new Error("Use a valid academic year in the format YYYY/YYYY.");
    }
    const [scoreSnapshot, commentSnapshot, attendanceSnapshot] = await Promise.all([
        getDocs(query(
          collection(db, "scores"),
          where("schoolId", "==", SCHOOL.id),
          where("studentId", "==", student.id),
          where("term", "==", term)
        )),
        getDocs(query(
          collection(db, "comments"),
          where("schoolId", "==", SCHOOL.id),
          where("studentId", "==", student.id),
          where("term", "==", term)
        )),
        getDocs(query(
          collection(db, "attendance"),
          where("schoolId", "==", SCHOOL.id),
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

    const periodAttendance = attendanceSnapshot.docs
      .map((attendanceDoc) => attendanceDoc.data() as AttendanceRecord)
      .filter((record) => record.term === term &&
        (record.academicYear === academicYear ||
          (includeLegacyRecords && !record.academicYear)));
    let reportAttendance = "Not recorded for this term";
    if (periodAttendance.length > 0) {
      const present = periodAttendance.filter((record) => record.status === "Present").length;
      const percentage = Math.round((present / periodAttendance.length) * 100);
      reportAttendance = `${present} of ${periodAttendance.length} days present (${percentage}%)`;
    }

    return {
      student,
      scores: reportScores,
      comments: reportComments,
      photoUrl: student.photo || "",
      attendanceSummary: reportAttendance,
      commentId: matchingComment?.id ?? null,
      commentAcademicYear: typeof matchingComment?.data().academicYear === "string"
        ? matchingComment.data().academicYear
        : null,
    };
  }

  async function viewReport(student: Student) {
    if (!canManageAcademicClass(profile, student.class)) {
      setMessage("You can only view reports for your assigned class.");
      return;
    }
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
      const permittedStudents = selectedStudents.filter((student) =>
        canManageAcademicClass(profile, student.class)
      );
      if (permittedStudents.length !== selectedStudents.length) {
        setMessage("One or more selected reports are outside your assigned class.");
        return;
      }
      const reports = await Promise.all(permittedStudents.map(loadReportData));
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
        const maxSize = 400;
        const scale = Math.min(1, maxSize / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        const context = canvas.getContext("2d");
        if (!context) {
          setMessage("Photo processing is unavailable in this browser.");
          return;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        setPhotoUrl(canvas.toDataURL("image/jpeg", 0.78));
        setMessage("");
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function savePhoto() {
    if (!selectedStudent || !photoUrl) return;
    if (!canManageAcademicClass(profile, selectedStudent.class)) {
      setMessage("You can only update photos for your assigned class.");
      return;
    }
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
    if (!isAcademicYear(academicYear)) {
      setMessage("Use a valid academic year in the format YYYY/YYYY.");
      return;
    }
    if (!canManageAcademicClass(profile, selectedStudent.class)) {
      setMessage("You can only update reports for your assigned class.");
      return;
    }
    setSavingComments(true);
    const data = {
      schoolId: SCHOOL.id,
      studentId: selectedStudent.id,
      studentName: selectedStudent.name,
      class: selectedStudent.class,
      term,
      ...(commentId && !commentAcademicYear ? {} : { academicYear }),
      teacherName: comments.teacherName || "",
      position: comments.position || "",
      teacherComment: comments.teacherComment || "",
      headComment: comments.headComment || "",
      conduct: comments.conduct || "",
      attitude: comments.attitude || "",
      reopeningDate: comments.reopeningDate || "",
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
                    if (!canManageAcademicClass(profile, event.target.value)) return;
                    setSelectedClass(event.target.value);
                    setSelectedStudentIds(new Set());
                  }}
                  disabled={profile?.role === "teacher"}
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
                  {ACADEMIC_TERMS.map((academicTerm) => <option key={academicTerm}>{academicTerm}</option>)}
                </select>
              </label>
            </div>
            <label className="mb-4 flex items-center gap-2 rounded-xl bg-white p-4 text-sm font-medium text-gray-800 shadow">
              <input type="checkbox" checked={includeLegacyRecords} onChange={(event) => setIncludeLegacyRecords(event.target.checked)} />
              Include records with no recorded academic year
            </label>
            <label className="mb-4 flex items-center gap-2 rounded-xl bg-white p-4 text-sm font-medium text-gray-800 shadow">
              <input type="checkbox" checked={includeFormerStudents} onChange={(event) => setIncludeFormerStudents(event.target.checked)} />
              Include former students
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
            {message && <p className="mb-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-900 print:hidden" role="status">{message}</p>}

            <section className="report-editor print:hidden" aria-label="Report editor">
              <div className="report-editor-heading">
                <h2>Edit report details</h2>
                <p>Changes are included in the report after they are saved.</p>
              </div>

              <div className="report-editor-grid">
                <div className="report-editor-card">
                  <h3>Student photograph</h3>
                  <label htmlFor="student-photo">Upload a passport-style photo</label>
                  <input id="student-photo" type="file" accept="image/*" onChange={handlePhotoUpload} />
                  <button onClick={() => void savePhoto()} disabled={savingPhoto || !photoUrl} className="rounded-lg bg-indigo-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
                    {savingPhoto ? "Saving photo..." : "Save photo"}
                  </button>
                </div>

                <div className="report-editor-card report-detail-editor">
                  <h3>Term details</h3>
                  <label>
                    Class position
                    <input value={comments.position || ""} onChange={(event) => updateComment("position", event.target.value)} placeholder="e.g. 3rd out of 32" />
                  </label>
                  <label>
                    Conduct
                    <input value={comments.conduct || ""} onChange={(event) => updateComment("conduct", event.target.value)} placeholder="Enter conduct" />
                  </label>
                  <label>
                    Attitude
                    <input value={comments.attitude || ""} onChange={(event) => updateComment("attitude", event.target.value)} placeholder="Enter attitude" />
                  </label>
                  <label>
                    Next term reopening date
                    <input type="date" value={comments.reopeningDate || ""} onChange={(event) => updateComment("reopeningDate", event.target.value)} />
                  </label>
                  <label>
                    Class teacher&apos;s name
                    <input value={comments.teacherName || ""} onChange={(event) => updateComment("teacherName", event.target.value)} placeholder="Teacher's full name" />
                  </label>
                </div>

                <div className="report-editor-card report-comment-editor">
                  <h3>Comments</h3>
                  <label>
                    Class Teacher&apos;s Remarks
                    <select value={comments.teacherComment || ""} onChange={(event) => updateComment("teacherComment", event.target.value)}>
                      <option value="">Select a standard remark (optional)</option>
                      {TEACHER_REMARKS.map((remark) => <option key={remark}>{remark}</option>)}
                    </select>
                    <textarea value={comments.teacherComment || ""} onChange={(event) => updateComment("teacherComment", event.target.value)} placeholder="Add the class teacher's remarks" />
                  </label>
                  <label>
                    Headteacher&apos;s Remarks
                    <select value={comments.headComment || ""} onChange={(event) => updateComment("headComment", event.target.value)}>
                      <option value="">Select a standard remark (optional)</option>
                      {HEAD_REMARKS.map((remark) => <option key={remark}>{remark}</option>)}
                    </select>
                    <textarea value={comments.headComment || ""} onChange={(event) => updateComment("headComment", event.target.value)} placeholder="Add the headteacher's remarks" />
                  </label>
                </div>
              </div>
              <div className="report-editor-actions">
                <button onClick={() => void saveComments()} disabled={savingComments} className="rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white disabled:opacity-50">
                  {savingComments ? "Saving..." : "Save report details"}
                </button>
              </div>
            </section>

            <TerminalReportCard
              report={{
                student: selectedStudent,
                scores,
                comments,
                photoUrl,
                attendanceSummary,
              }}
              academicYear={academicYear}
              term={term}
            />
          </>
        )}
      </section>
      {bulkReports.length > 0 && (
        <section className="terminal-bulk-print" aria-label="Bulk terminal reports">
          {bulkReports.map((report) => (
            <TerminalReportCard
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
