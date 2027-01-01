export function normalizeGhanaPhone(value: string): string | null {
  const digits = value.trim().replace(/[^\d+]/g, "").replace(/^\+/, "");
  if (/^233\d{9}$/.test(digits)) return digits;
  if (/^0\d{9}$/.test(digits)) return `233${digits.slice(1)}`;
  return null;
}

export function getValidGhanaPhones(values: Array<string | undefined | null>): string[] {
  const normalized = values
    .map((value) => value ? normalizeGhanaPhone(value) : null)
    .filter((value): value is string => Boolean(value));
  return [...new Set(normalized)];
}
