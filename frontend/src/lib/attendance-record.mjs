/**
 * @param {string} schoolId
 * @param {string} studentId
 * @param {string} date
 */
export function attendanceDocumentId(schoolId, studentId, date) {
  if (!schoolId || schoolId.includes("/") || !studentId || studentId.includes("/")) {
    throw new Error("School and student IDs must be valid document ID segments");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("Attendance date must use YYYY-MM-DD");
  }
  const parsedDate = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
    throw new Error("Attendance date must be a real calendar date");
  }
  return `attendance_${schoolId}_${studentId}_${date}`;
}
