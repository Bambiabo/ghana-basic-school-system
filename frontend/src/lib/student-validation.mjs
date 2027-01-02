import { isValidCalendarDate } from "./attendance-record.mjs";
import { normalizeGhanaPhone } from "./phone.ts";

export function normalizeStudentDetails(student, allowedClasses, today = new Date().toISOString().slice(0, 10)) {
  if (!student || typeof student !== "object" || Array.isArray(student)) {
    throw new Error("Student details are required.");
  }
  const name = typeof student.name === "string" ? student.name.trim() : "";
  const className = typeof student.class === "string" ? student.class.trim() : "";
  const gender = typeof student.gender === "string" ? student.gender.trim() : "";
  const dateOfBirth = typeof student.dateOfBirth === "string" ? student.dateOfBirth.trim() : "";
  const guardianName = typeof student.guardianName === "string" ? student.guardianName.trim() : "";
  const guardianPhone = typeof student.guardianPhone === "string" ? student.guardianPhone.trim() : "";

  if (!name || name.length > 100) throw new Error("Student name must be between 1 and 100 characters.");
  if (!allowedClasses.includes(className)) throw new Error("Select a valid class.");
  if (!["Male", "Female"].includes(gender)) throw new Error("Select a valid gender.");
  if (dateOfBirth && (!isValidCalendarDate(dateOfBirth) || dateOfBirth > today)) {
    throw new Error("Date of birth must be a real date that is not in the future.");
  }
  if (guardianName.length > 100) throw new Error("Guardian name must be 100 characters or fewer.");
  const normalizedPhone = guardianPhone ? normalizeGhanaPhone(guardianPhone) : null;
  if (guardianPhone && !normalizedPhone) throw new Error("Enter a valid Ghana guardian phone number.");

  return {
    name,
    class: className,
    gender,
    dateOfBirth,
    guardianName,
    guardianPhone: normalizedPhone || "",
  };
}
