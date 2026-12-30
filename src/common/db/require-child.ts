import type { AuthUser } from '../../auth/auth.types.js';
import { assertSameChild } from '../auth/scope.js';
import { AppError } from '../errors/app-error.js';
import type { Db } from './tx.js';

/**
 * Para rotas com `:childId`: a criança existe nesta família e, no aparelho dela, é ela mesma.
 * Qualquer outro caso = 404.
 */
export async function requireChild(
  db: Db,
  user: AuthUser,
  childId: string,
): Promise<{ id: string; name: string }> {
  assertSameChild(user, childId);
  const child = await db.child.findFirst({
    where: { id: childId, familyId: user.familyId },
    select: { id: true, name: true },
  });
  if (!child) throw AppError.notFound('Criança não encontrada.');
  return child;
}
