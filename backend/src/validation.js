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

