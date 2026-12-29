export type AssessmentValues = {
  classScore: number | null;
  examScore: number | null;
};

type StoredAssessment = Record<string, unknown>;

function inRange(value: unknown, maximum: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= maximum;
}

export function normalizeAssessment(score: StoredAssessment): AssessmentValues {
  let classScore = inRange(score.classScore, 30) ? score.classScore : null;
  let examScore = inRange(score.examScore, 70) ? score.examScore : null;

  if (!("classScore" in score) &&
      inRange(score.cat1, 10) &&
      inRange(score.cat2, 10) &&
      inRange(score.project, 10)) {
    classScore = score.cat1 + score.cat2 + score.project;
  }
  if (!("examScore" in score) && inRange(score.exam, 70)) {
    examScore = score.exam;
  }

  return { classScore, examScore };
}

export function getLegacyAssessmentMigration(score: StoredAssessment): AssessmentValues | null {
  if ("classScore" in score || "examScore" in score) return null;
  if (!inRange(score.cat1, 10) ||
      !inRange(score.cat2, 10) ||
      !inRange(score.project, 10) ||
      !inRange(score.exam, 70)) {
    return null;
  }
  return {
    classScore: score.cat1 + score.cat2 + score.project,
    examScore: score.exam
  };
}

export function validateAssessmentPair(classScore: string, examScore: string): string | null {
  if (classScore.trim() === "" || examScore.trim() === "") {
    return "Enter both assessment scores, or leave both blank.";
  }

  const classValue = Number(classScore);
  const examValue = Number(examScore);
  if (!Number.isFinite(classValue) || classValue < 0 || classValue > 30) {
    return "Class Score must be between 0 and 30.";
  }
  if (!Number.isFinite(examValue) || examValue < 0 || examValue > 70) {
    return "Examination Score must be between 0 and 70.";
  }
  if (classValue + examValue > 100) {
    return "The Final Score cannot exceed 100.";
  }
  return null;
}

export function getFinalScore(values: AssessmentValues): number | null {
  if (!inRange(values.classScore, 30) || !inRange(values.examScore, 70)) return null;
  return values.classScore + values.examScore;
}
