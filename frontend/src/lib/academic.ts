export const ACADEMIC_TERMS = ["Term 1", "Term 2", "Term 3"] as const;

export type AcademicTerm = (typeof ACADEMIC_TERMS)[number];

export function isAcademicYear(value: string): boolean {
  const match = /^(\d{4})\/(\d{4})$/.exec(value.trim());
  if (!match) return false;
  return Number(match[2]) === Number(match[1]) + 1;
}

export function isAcademicTerm(value: string): value is AcademicTerm {
  return (ACADEMIC_TERMS as readonly string[]).includes(value);
}

export function normalizeAcademicYear(value: string): string | null {
  const normalized = value.trim();
  return isAcademicYear(normalized) ? normalized : null;
}
