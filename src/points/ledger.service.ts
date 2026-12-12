import { Injectable } from '@nestjs/common';
import { AppError } from '../common/errors/app-error.js';
import { lockChild, type Db, type Tx } from '../common/db/tx.js';
import type { ActorKind, PointReason } from '../generated/prisma/client.js';

export interface LedgerEntryInput {
  familyId: string;
  childId: string;
  reason: PointReason;
  /** Ocorrência, troca ou chave de idempotência: no máximo um lançamento por refId (R4). */
  refId: string;
  actorKind: ActorKind;
  actorId: string | null;
  note?: string;
}

/**
 * Extrato de pontos (ADR-0006): o ÚNICO lugar que grava em `point_entries`.
 * Só inserção; o saldo é sempre a soma (R1). Todos os métodos de escrita recebem
 * o `tx` de quem chama: o lançamento entra na mesma transação da ação que o gerou.
 *
 * Usado por: tarefas (concluir com confirmação `auto`), aprovações (aprovar),
 * pontos (trocas e bônus, módulo 3).
 */
@Injectable()
export class LedgerService {
  /**
   * Credita pontos. Idempotente: se já existe lançamento com esse `refId`, não faz nada
   * e devolve `created: false` (ON CONFLICT DO NOTHING: não aborta a transação).
   * Crédito de 0 ponto não gera linha (o CHECK do banco proíbe amount = 0).
   */
  async credit(
    tx: Tx,
    input: LedgerEntryInput & { amount: number },
  ): Promise<{ created: boolean }> {
    if (input.amount < 0)
      throw new Error(
        'credit() takes a positive amount; use debit() for redemptions.',
      );
    if (input.amount === 0) return { created: false };
    const result = await tx.pointEntry.createMany({
      data: [input],
      skipDuplicates: true,
    });
    return { created: result.count === 1 };
  }

  /**
   * Debita pontos (troca, R2). Trava a criança, confere o saldo e grava, tudo no `tx`.
   * Idempotente pelo `refId` como o crédito. Saldo menor que o valor = 422 INSUFFICIENT_BALANCE.
   */
  async debit(
    tx: Tx,
    input: LedgerEntryInput & { amount: number },
  ): Promise<{ created: boolean }> {
    if (input.amount <= 0)
      throw new Error(
        'debit() takes the amount to remove, as a positive number.',
      );
    if (!(await lockChild(tx, input.familyId, input.childId))) {
      throw AppError.notFound('Criança não encontrada.');
    }
    const already = await tx.pointEntry.findUnique({
      where: { refId: input.refId },
      select: { id: true },
    });
    if (already) return { created: false };
    const current = await this.balance(tx, input.familyId, input.childId);
    if (current < input.amount) {
      throw AppError.unprocessable(
        'INSUFFICIENT_BALANCE',
        'Ainda faltam alguns pontos para essa troca.',
      );
    }
    await tx.pointEntry.create({ data: { ...input, amount: -input.amount } });
    return { created: true };
  }

  /** Saldo = soma do extrato (R1). */
  async balance(db: Db, familyId: string, childId: string): Promise<number> {
    const result = await db.pointEntry.aggregate({
      where: { familyId, childId },
      _sum: { amount: true },
    });
    return result._sum.amount ?? 0;
  }
}
