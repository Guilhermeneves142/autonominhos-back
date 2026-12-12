import type { AuthUser } from '../../auth/auth.types.js';
import { AppError } from '../errors/app-error.js';

/**
 * Family scope (rule 1 of CLAUDE.md). Always INSIDE the `where`:
 *
 *   prisma.taskTemplate.findFirst({ where: { id, ...familyScope(user) } })
 *
 * The child's tables (occurrences, ledger, redemptions, school…) use `childScope`:
 * for a guardian it is the whole family; for the child, only their own rows.
 *
 *   prisma.taskOccurrence.findFirst({ where: { id, ...childScope(user) } })
 */
export function familyScope(user: Pick<AuthUser, 'familyId'>): {
  familyId: string;
} {
  return { familyId: user.familyId };
}

export function childScope(user: AuthUser): {
  familyId: string;
  childId?: string;
} {
  return user.role === 'child'
    ? { familyId: user.familyId, childId: user.childId }
    : { familyId: user.familyId };
}

/**
 * For routes with `:childId` (e.g. /children/:childId/agenda): a child only sees themselves.
 * Another child = 404, as if it did not exist. For a guardian, check the family in the
 * query's own `where` (e.g. the service's `requireChild`).
 */
export function assertSameChild(user: AuthUser, childId: string): void {
  if (user.role === 'child' && user.childId !== childId) {
    throw AppError.notFound('Criança não encontrada.');
  }
}

/** To write into `actorKind`/`actorId` (ledger, audit). */
export function actorOf(user: AuthUser): {
  actorKind: 'guardian' | 'child';
  actorId: string;
} {
  return { actorKind: user.role, actorId: user.id };
}
