export function validateAssessment(classScore, examScore) {
  const classValue = Number(classScore);
  const examValue = Number(examScore);
  if (!Number.isInteger(classValue) || !Number.isInteger(examValue)) return false;
  return classValue >= 0 && classValue <= 30 &&
    examValue >= 0 && examValue <= 70 &&
    classValue + examValue >= 0 &&
    classValue + examValue <= 100;
}

export function validatePassword(password) {
  return typeof password === "string" &&
    password.length >= 10 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[^A-Za-z0-9]/.test(password);
}

export function isValidCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function hasExactAttendanceRoster(records, rosterIds) {
  if (!records || typeof records !== "object" || Array.isArray(records)) return false;
  const recordIds = Object.keys(records);
  if (!recordIds.length || recordIds.length !== rosterIds.length) return false;
  if (recordIds.some((id) => !Number.isInteger(Number(id)) || String(Number(id)) !== id)) return false;
  if (Object.values(records).some((status) => !["Present", "Absent", "Late", "Excused"].includes(status))) return false;
  const recordIdSet = new Set(recordIds);
  return rosterIds.every((id) => recordIdSet.has(String(id)));
}

export function normalizeAcademicYear(value) {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  const match = /^(\d{4})\/(\d{4})$/.exec(normalized);
  if (!match || Number(match[2]) !== Number(match[1]) + 1) return null;
  return `${match[1]}/${match[2]}`;
}

export function normalizeAcademicTerm(value) {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase().replace(/[\s_-]+/g, "");
  const terms = {
    term1: "Term 1",
    "1stterm": "Term 1",
    firstterm: "Term 1",
    term2: "Term 2",
    "2ndterm": "Term 2",
    secondterm: "Term 2",
    term3: "Term 3",
    "3rdterm": "Term 3",
    thirdterm: "Term 3",
  };
  return terms[normalized] || null;
}

