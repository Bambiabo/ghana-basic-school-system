"use client";

import NextImage from "next/image";
import { SCHOOL, getGrade, getRemark } from "@/lib/school";
import { getFinalScore, type AssessmentValues } from "@/lib/assessment";

type ReportStudent = {
  name: string;
  admissionNumber?: string;
  class: string;
  gender?: string;
};

type ReportScore = AssessmentValues & {
  id: string;
  subject: string;
};

type ReportComments = {
  teacherName?: string;
  teacherComment?: string;
  headComment?: string;
  conduct?: string;
  attitude?: string;
  position?: string;
  reopeningDate?: string;
  promotionStatus?: "promote" | "repeat" | "graduate";
};

export type TerminalReportData = {
  student: ReportStudent;
  scores: ReportScore[];
  comments: ReportComments;
  photoUrl: string;
  attendanceSummary: string;
};

export function TerminalReportCard({
  report,
  academicYear,
  term,
}: {
  report: TerminalReportData;
  academicYear: string;
  term: string;
}) {
  const { student, scores, comments } = report;

  return (
    <article className="terminal-report">
      <header className="terminal-report-header">
        <NextImage
          src={SCHOOL.logo}
          alt={`${SCHOOL.name} logo`}
          width={88}
          height={88}
          className="terminal-school-logo"
          unoptimized
        />
        <div className="terminal-school-details">
          <h1>{SCHOOL.name}</h1>
          <p className="terminal-school-address">{SCHOOL.location}</p>
          <p>{SCHOOL.phones.join(" / ")} · {SCHOOL.email}</p>
          <p className="terminal-school-motto">{SCHOOL.motto}</p>
        </div>
      </header>

      <div className="terminal-title">
        <div>
          <p className="terminal-kicker">Academic record</p>
          <h2>STUDENT TERMINAL REPORT</h2>
        </div>
        <div className="terminal-period">
          <span>{term}</span>
          <strong>{academicYear}</strong>
        </div>
      </div>

      <section className="terminal-student-summary" aria-label="Student information">
        <dl>
          <div><dt>Student name</dt><dd>{student.name}</dd></div>
          <div><dt>Admission number</dt><dd>{student.admissionNumber || "—"}</dd></div>
          <div><dt>Class</dt><dd>{student.class}</dd></div>
          <div><dt>Gender</dt><dd>{student.gender || "—"}</dd></div>
        </dl>
        <div className="terminal-photo" aria-label={report.photoUrl ? "Student passport photograph" : "Passport photograph not provided"}>
          {report.photoUrl
            ? <NextImage
                src={report.photoUrl}
                alt={`${student.name} passport photograph`}
                width={400}
                height={500}
                className="terminal-student-photo"
                unoptimized
              />
            : <span>Passport<br />Photograph</span>}
        </div>
      </section>

      <section className="terminal-assessment" aria-label="Subject assessment results">
        <div className="terminal-section-heading">
          <h3>Subject Assessment</h3>
          <p>Class score 30% + examination score 70% = 100%</p>
        </div>
        <div className="terminal-table-scroll">
          <table>
            <thead>
              <tr>
                <th>Subject</th>
                <th>Class Score (30%)</th>
                <th>Examination (70%)</th>
                <th>Total (100%)</th>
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
                    <td data-label="Subject">{score.subject}</td>
                    <td data-label="Class score (30%)">{score.classScore === null ? "—" : score.classScore}</td>
                    <td data-label="Examination (70%)">{score.examScore === null ? "—" : score.examScore}</td>
                    <td data-label="Total (100%)" className="terminal-total">{total === null ? "Incomplete" : total}</td>
                    <td data-label="Grade">{total === null ? "—" : getGrade(total)}</td>
                    <td data-label="Remarks">{total === null ? "Assessment incomplete" : getRemark(total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="terminal-report-details" aria-label="Student term details">
        <div className="terminal-detail-field">
          <span>Attendance</span>
          <strong>{report.attendanceSummary}</strong>
        </div>
        <div className="terminal-detail-field">
          <span>Class position</span>
          <strong>{comments.position || "Not recorded"}</strong>
        </div>
        <div className="terminal-detail-field">
          <span>Conduct</span>
          <strong>{comments.conduct || "—"}</strong>
        </div>
        <div className="terminal-detail-field">
          <span>Attitude</span>
          <strong>{comments.attitude || "—"}</strong>
        </div>
        <div className="terminal-detail-field terminal-reopening">
          <span>Next term reopening date</span>
          <strong>{comments.reopeningDate || "—"}</strong>
        </div>
        <div className="terminal-detail-field">
          <span>{term === "Term 3" ? "Promotion status" : "Year-end status"}</span>
          <strong>
            {term !== "Term 3"
              ? "Determined after Term 3"
              : comments.promotionStatus === "graduate"
                ? "Graduated"
                : comments.promotionStatus === "repeat"
                  ? "Repeat / Not Promoted"
                  : comments.promotionStatus === "promote"
                    ? "Promoted"
                    : "Not recorded"}
          </strong>
        </div>
      </section>

      <section className="terminal-remarks">
        <div className="terminal-remark">
          <h3>Class Teacher&apos;s Remarks</h3>
          <p>{comments.teacherComment || "—"}</p>
        </div>
        <div className="terminal-remark">
          <h3>Headteacher&apos;s Remarks</h3>
          <p>{comments.headComment || "—"}</p>
        </div>
      </section>

      <footer className="terminal-signatures">
        <div>
          <p>{comments.teacherName || "Class Teacher"}</p>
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
