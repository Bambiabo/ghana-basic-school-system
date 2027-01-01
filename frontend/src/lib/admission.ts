import {
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  where,
  query,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { SCHOOL } from "@/lib/school";
import { formatAdmissionNumber } from "@/lib/admission-number";

type NewStudent = {
  name: string;
  class: string;
  gender: string;
  dateOfBirth: string;
  guardianName: string;
  guardianPhone: string;
  admissionDate?: string;
  nhisNumber?: string;
  hasCondition?: string;
  conditionDetails?: string;
  allergies?: string;
};

function getSchoolCode() {
  const code = SCHOOL.shortName.replace(/[^a-z0-9]/gi, "").toUpperCase();
  if (!/^[A-Z0-9]{2,8}$/.test(code)) {
    throw new Error("Configure a 2–8 character school code before enrolling students.");
  }
  return code;
}

export async function registerStudent(student: NewStudent) {
  const schoolCode = getSchoolCode();
  const admissionYear = new Date().getFullYear();
  const admissionYearLabel = String(admissionYear);
  const counterId = `${schoolCode}-${admissionYearLabel}`;
  const counterRef = doc(db, "admissionCounters", counterId);
  const studentRef = doc(collection(db, "students"));
  const existingCounter = await getDoc(counterRef);
  let existingLastIssued = 0;

  if (!existingCounter.exists()) {
    const existingStudents = await getDocs(
      query(
        collection(db, "students"),
        where("admissionNumber", ">=", `${schoolCode}/${admissionYearLabel}/`),
        where("admissionNumber", "<", `${schoolCode}/${admissionYearLabel}0`),
      ),
    );
    for (const existingStudent of existingStudents.docs) {
      const match = new RegExp(`^${schoolCode}/${admissionYearLabel}/(\\d+)$`).exec(
        String(existingStudent.data().admissionNumber ?? ""),
      );
      if (match) existingLastIssued = Math.max(existingLastIssued, Number(match[1]));
    }
  }

  return runTransaction(db, async (transaction) => {
    const counterSnapshot = await transaction.get(counterRef);
    const lastIssued = counterSnapshot.exists()
      ? Number(counterSnapshot.data().lastIssued)
      : existingLastIssued;

    if (!Number.isSafeInteger(lastIssued) || lastIssued < 0) {
      throw new Error("The admission number counter is invalid. Contact your administrator.");
    }

    const sequence = lastIssued + 1;
    const admissionNumber = formatAdmissionNumber(schoolCode, admissionYear, sequence);
    const sequenceLabel = String(sequence).padStart(4, "0");
    const admissionNumberKey = `${schoolCode}-${admissionYear}-${sequenceLabel}`;
    const allocationRef = doc(db, "admissionNumbers", admissionNumberKey);
    const allocationSnapshot = await transaction.get(allocationRef);
    if (allocationSnapshot.exists()) {
      throw new Error("That admission number was already issued. Please try again.");
    }

    transaction.set(counterRef, {
      schoolCode,
      admissionYear: admissionYearLabel,
      lastIssued: sequence,
      updatedAt: serverTimestamp(),
    });
    transaction.set(allocationRef, {
      schoolCode,
      admissionYear: admissionYearLabel,
      sequence,
      admissionNumber,
      studentId: studentRef.id,
      issuedAt: serverTimestamp(),
    });
    transaction.set(studentRef, {
      ...student,
      status: "Active",
      admissionNumber,
      admissionYear: admissionYearLabel,
      admissionSequence: sequence,
      admissionNumberKey,
      createdAt: new Date().toISOString(),
    });

    return admissionNumber;
  });
}
