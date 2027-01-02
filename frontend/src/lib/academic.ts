export const ACADEMIC_TERMS = ["Term 1", "Term 2", "Term 3"] as const;

export type AcademicTerm = (typeof ACADEMIC_TERMS)[number];

const ACADEMIC_TERM_QUERY_VALUES: Record<AcademicTerm, readonly string[]> = {
  "Term 1": ["Term 1", "Term1", "term 1", "term1", "1st Term", "1stTerm", "First Term", "first term", "firstterm"],
  "Term 2": ["Term 2", "Term2", "term 2", "term2", "2nd Term", "2ndTerm", "Second Term", "second term", "secondterm"],
  "Term 3": ["Term 3", "Term3", "term 3", "term3", "3rd Term", "3rdTerm", "Third Term", "third term", "thirdterm"],
};

export function academicTermQueryValues(value: string): readonly string[] {
  const term = normalizeAcademicTerm(value);
  return term ? ACADEMIC_TERM_QUERY_VALUES[term] : [];
}

export function normalizeAcademicYear(value: string): string | null {
  const normalized = value.trim();
  const match = /^(\d{4})\/(\d{4})$/.exec(normalized);
  if (!match || Number(match[2]) !== Number(match[1]) + 1) return null;
  return `${match[1]}/${match[2]}`;
}

export function isAcademicYear(value: string): boolean {
  return normalizeAcademicYear(value) !== null;
}

export function normalizeAcademicTerm(value: string): AcademicTerm | null {
  const normalized = value.trim().toLowerCase().replace(/[\s_-]+/g, "");
  const terms: Record<string, AcademicTerm> = {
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

export function isAcademicTerm(value: string): value is AcademicTerm {
  return normalizeAcademicTerm(value) !== null;
}
