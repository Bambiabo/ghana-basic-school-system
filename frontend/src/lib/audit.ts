import { addDoc, collection, serverTimestamp } from "firebase/firestore";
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

export async function writeAuditLog(input: {
  actorUid: string;
  actorName?: string;
  action: string;
  entity: AuditEntity;
  entityId: string;
  changes?: Record<string, unknown>;
}) {
  await addDoc(collection(db, "auditLogs"), {
    schoolId: SCHOOL.id,
    actorUid: input.actorUid,
    ...(input.actorName ? { actorName: input.actorName } : {}),
    action: input.action,
    entity: input.entity,
    entityId: input.entityId,
    ...(input.changes ? { changes: input.changes } : {}),
    createdAt: serverTimestamp(),
  });
}
