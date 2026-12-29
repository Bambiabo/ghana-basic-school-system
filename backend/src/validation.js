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

