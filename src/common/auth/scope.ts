import type { AuthUser } from '../../auth/auth.types.js';
import { AppError } from '../errors/app-error.js';

/**
 * Escopo de família (regra 1 do CLAUDE.md). Sempre DENTRO do `where`:
 *
 *   prisma.taskTemplate.findFirst({ where: { id, ...familyScope(user) } })
 *
 * Tabelas da criança (ocorrências, extrato, trocas, escola…) usam `childScope`:
 * para um responsável é a família inteira; para a criança, só as linhas dela.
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
  return user.role === 'crianca'
    ? { familyId: user.familyId, childId: user.childId }
    : { familyId: user.familyId };
}

/**
 * Para rotas com `:childId` (ex.: /criancas/:childId/agenda): a criança só vê a si mesma.
 * Outra criança = 404, como se não existisse. Para responsável, confira a família no
 * próprio `where` da consulta (ex.: `requireChild` do service).
 */
export function assertSameChild(user: AuthUser, childId: string): void {
  if (user.role === 'crianca' && user.childId !== childId) {
    throw AppError.notFound('Criança não encontrada.');
  }
}

/** Para gravar em `actorKind`/`actorId` (extrato, auditoria). */
export function actorOf(user: AuthUser): {
  actorKind: 'responsavel' | 'crianca';
  actorId: string;
} {
  return { actorKind: user.role, actorId: user.id };
}
