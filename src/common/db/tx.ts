import type { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';

/**
 * Padrão de transação (regra 3 do CLAUDE.md, ADR-0019):
 *
 *   return this.prisma.$transaction(async (tx) => {
 *     await lockChild(tx, user.familyId, childId);      // se for ler e gravar saldo
 *     await this.ledger.credit(tx, {...});              // outros services recebem o `tx`
 *     await recordAudit(tx, {...});
 *   });
 *
 * - Dentro do callback use só `tx` (nunca `this.prisma`: seria outra conexão, fora da transação).
 * - Método que participa de transação de outro módulo recebe `tx: Tx` como 1º parâmetro.
 * - Nada de HTTP, fila ou espera longa lá dentro. Aviso (Notification) é linha no banco: pode.
 */
export type Tx = Prisma.TransactionClient;

/** Cliente que serve fora ou dentro de transação. */
export type Db = Tx | PrismaService;

/**
 * Trava a linha da criança até o fim da transação (SELECT … FOR UPDATE).
 * Serializa operações de pontos da mesma criança: dois pedidos de troca ao mesmo
 * tempo não passam os dois na checagem de saldo (R2).
 * Devolve false se a criança não existe nesta família.
 */
export async function lockChild(
  tx: Tx,
  familyId: string,
  childId: string,
): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM children WHERE id = ${childId}::uuid AND family_id = ${familyId}::uuid FOR UPDATE`;
  return rows.length > 0;
}
