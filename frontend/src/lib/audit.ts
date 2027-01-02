import { addDoc, collection, doc, serverTimestamp, type Transaction, type WriteBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { SCHOOL } from "@/lib/school";

export type AuditEntity =
  | "fee_structure"
  | "student_fee"
  | "payment"
  | "score"
  | "attendance"
  | "student"
  | "promotion"
  | "classHistory";

type AuditLogInput = {
  actorUid: string;
  actorName?: string;
  action: string;
  entity: AuditEntity;
  entityId: string;
  changes?: Record<string, unknown>;
};

function auditLogData(input: AuditLogInput) {
  return {
    schoolId: SCHOOL.id,
    actorUid: input.actorUid,
    ...(input.actorName ? { actorName: input.actorName } : {}),
    action: input.action,
    entity: input.entity,
    entityId: input.entityId,
    ...(input.changes ? { changes: input.changes } : {}),
    createdAt: serverTimestamp(),
  };
}

export async function writeAuditLog(input: AuditLogInput) {
  await addDoc(collection(db, "auditLogs"), auditLogData(input));
}

export function addAuditLogToBatch(batch: WriteBatch, input: AuditLogInput) {
  batch.set(doc(collection(db, "auditLogs")), auditLogData(input));
}

export function addAuditLogToTransaction(transaction: Transaction, input: AuditLogInput) {
  transaction.set(doc(collection(db, "auditLogs")), auditLogData(input));
}
