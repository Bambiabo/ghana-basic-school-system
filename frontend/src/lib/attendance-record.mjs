/**
 * @param {string} schoolId
 * @param {string} studentId
 * @param {string} date
 */
export function isValidCalendarDate(date) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsedDate = new Date(`${date}T00:00:00.000Z`);
  return !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === date;
}

export function attendanceDocumentId(schoolId, studentId, date) {
  if (!schoolId || schoolId.includes("/") || !studentId || studentId.includes("/")) {
    throw new Error("School and student IDs must be valid document ID segments");
  }
  if (!isValidCalendarDate(date)) throw new Error("Attendance date must be a real YYYY-MM-DD calendar date");
  return `attendance_${schoolId}_${studentId}_${date}`;
}
