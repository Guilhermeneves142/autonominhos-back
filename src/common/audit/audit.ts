import type { Db } from '../db/tx.js';

export interface AuditInput {
  familyId: string;
  /** Responsável que agiu (nulo para ações do sistema). */
  guardianId: string | null;
  /** Código estável: "<module>.<action>" ("task.created", "approval.batch"). */
  action: string;
  /** Frase em pt-BR para a tela de histórico ("Criou a tarefa \"Arrumar a cama\""). */
  summary: string;
}

/**
 * Histórico de ações dos responsáveis (P05). Grave na MESMA transação da ação.
 * Ações da criança não entram aqui (o extrato e as ocorrências já contam a história).
 */
export async function recordAudit(db: Db, input: AuditInput): Promise<void> {
  await db.auditEntry.create({ data: input });
}
