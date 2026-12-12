import type { Db } from '../db/tx.js';

export interface AuditInput {
  familyId: string;
  /** Guardian who acted (null for system actions). */
  guardianId: string | null;
  /** Stable code: "<module>.<action>" ("task.created", "approval.batch"). */
  action: string;
  /** Sentence in pt-BR for the history screen ("Criou a tarefa \"Arrumar a cama\""). */
  summary: string;
}

/**
 * Guardians' action history (P05). Write it in the SAME transaction as the action.
 * Children's actions do not go here (the ledger and the occurrences already tell that story).
 */
export async function recordAudit(db: Db, input: AuditInput): Promise<void> {
  await db.auditEntry.create({ data: input });
}
