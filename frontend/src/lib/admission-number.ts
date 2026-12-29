export function formatAdmissionNumber(schoolCode: string, year: number, sequence: number) {
  if (!/^[A-Z0-9]{2,8}$/.test(schoolCode)) {
    throw new Error("School code must be 2–8 letters or numbers.");
  }
  if (!Number.isInteger(year) || year < 2000 || year > 9999) {
    throw new Error("Admission year must be a four-digit year.");
  }
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new Error("Admission sequence must be a positive whole number.");
  }
  return `${schoolCode}/${year}/${String(sequence).padStart(4, "0")}`;
}
