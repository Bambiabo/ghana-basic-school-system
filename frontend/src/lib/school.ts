// School details shown across the app and on printed report cards.
export const SCHOOL = {
  id: "vibrant-educational-complex",
  name: "Vibrant Educational Complex",
  shortName: "V.E.C",
  motto: "Vision, Integrity & Excellence",
  location: "Tromeso - Wenchi",
  phones: ["0241724140", "0546596893"],
  email: "vibcokids@gmail.com",
  logo: "/logo.png",
  academicYear: "2026/2027",
  headmaster: "NIMOH EMMANUEL",
};

// Designated administrator emails
export const ADMIN_EMAILS: string[] = [
  "vibcokids@gmail.com",
  "Bambiabo.tech@gmail.com",
];

// Classes available in the management list
export const CLASSES: string[] = [
  "Nursery",
  "KG 1",
  "KG 2",
  "Basic 1",
  "Basic 2",
  "Basic 3",
  "Basic 4",
  "Basic 5",
  "Basic 6",
  "JHS 1",
  "JHS 2",
  "JHS 3",
];

// Subjects for Basic 1 to 6
export const BASIC_SUBJECTS: string[] = [
  "English Language",
  "Mathematics",
  "Science",
  "History",
  "Religious & Moral Education",
  "Asante Twi",
  "Computing",
  "Creative Arts",
];

// Subjects for Nursery & KG
export const NURSERY_KG_SUBJECTS: string[] = [
  "Numeracy",
  "Literacy",
  "Creative Arts",
  "Our World Our People",
];

export function isNurseryOrKG(className: string): boolean {
  if (!className) return false;
  const c = className.trim().toLowerCase();
  return c.startsWith("nursery") || c.startsWith("kg") || c.includes("kindergarten");
}

export type EducationLevel = "Early Years" | "Primary" | "JHS";

export function getEducationLevel(className: string): EducationLevel | null {
  if (!className) return null;
  const c = className.trim().toLowerCase();
  if (c.startsWith("nursery") || c.startsWith("kg") || c.includes("kindergarten")) {
    return "Early Years";
  }
  if (c.startsWith("basic ")) {
    return "Primary";
  }
  if (c.startsWith("jhs ")) {
    return "JHS";
  }
  return null;
}

export function getSubjectsForClass(className: string): string[] {
  if (isNurseryOrKG(className)) {
    return NURSERY_KG_SUBJECTS;
  }
  return BASIC_SUBJECTS;
}

export type GradeEntry = {
  grade: "A" | "B" | "C" | "D" | "E" | "F";
  remark: "Excellent" | "Very Good" | "Good" | "Credit" | "Pass" | "Fail";
  min: number;
  max: number;
};

// Class Score: 30% | Examination Score: 70%
export const GRADING_SCALE: GradeEntry[] = [
  { grade: "A", remark: "Excellent", min: 90, max: 100 },
  { grade: "B", remark: "Very Good", min: 80, max: 89 },
  { grade: "C", remark: "Good", min: 70, max: 79 },
  { grade: "D", remark: "Credit", min: 60, max: 69 },
  { grade: "E", remark: "Pass", min: 50, max: 59 },
  { grade: "F", remark: "Fail", min: 0, max: 49 },
];

export function getGrade(total: number): string {
  if (total >= 90) return "A";
  if (total >= 80) return "B";
  if (total >= 70) return "C";
  if (total >= 60) return "D";
  if (total >= 50) return "E";
  return "F";
}

export function getRemark(total: number): string {
  if (total >= 90) return "Excellent";
  if (total >= 80) return "Very Good";
  if (total >= 70) return "Good";
  if (total >= 60) return "Credit";
  if (total >= 50) return "Pass";
  return "Fail";
}
