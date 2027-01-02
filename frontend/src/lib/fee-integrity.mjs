export function normalizeGhsAmount(value) {
  if ((typeof value !== "number" && typeof value !== "string") || String(value).trim() === "") return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) return null;
  const pesewas = Math.round(amount * 100);
  if (!Number.isSafeInteger(pesewas)) return null;
  return pesewas / 100;
}

export function normalizePositiveGhsAmount(value) {
  const amount = normalizeGhsAmount(value);
  return amount !== null && amount > 0 ? amount : null;
}

export function isValidPaymentDate(value, latestDate = new Date().toISOString().slice(0, 10)) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value > latestDate) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
