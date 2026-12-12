import { Injectable } from '@nestjs/common';
import type { GuardianUser } from '../auth/auth.types.js';
import { recordAudit } from '../common/audit/audit.js';
import { familyScope } from '../common/auth/scope.js';
import { AppError } from '../common/errors/app-error.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  __resource__Select,
  to__Resource__Response,
  type __Resource__Response,
} from './__name__.responses.js';
import type { Create__Resource__Input, Update__Resource__Input } from './__name__.schemas.js';

/**
 * Regras do módulo. Padrão (ADR-0019, gabarito: src/tasks):
 * - escopo `...familyScope(user)` (ou `childScope`) DENTRO do where; outra família = 404;
 * - escrita + auditoria na mesma transação; erros só com AppError (mensagem gentil, pt-BR);
 * - resposta sempre pelo mapper `to__Resource__Response`.
 */
@Injectable()
export class __Name__Service {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: GuardianUser): Promise<{ items: __Resource__Response[] }> {
    const rows = await this.prisma.__model__.findMany({
      where: familyScope(user),
      select: __resource__Select,
      orderBy: { id: 'desc' },
    });
    return { items: rows.map(to__Resource__Response) };
  }

  async get(user: GuardianUser, id: string): Promise<__Resource__Response> {
    const row = await this.prisma.__model__.findFirst({ where: { id, ...familyScope(user) }, select: __resource__Select });
    if (!row) throw AppError.notFound('TODO(module): "Experiência não encontrada."');
    return to__Resource__Response(row);
  }

  async create(user: GuardianUser, input: Create__Resource__Input): Promise<__Resource__Response> {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.__model__.create({
        data: { ...input, familyId: user.familyId },
        select: __resource__Select,
      });
      await recordAudit(tx, {
        familyId: user.familyId,
        guardianId: user.id,
        action: '__name__.created',
        summary: `TODO(module): "Criou a experiência ${input.title}"`,
      });
      return to__Resource__Response(row);
    });
  }

  async update(user: GuardianUser, id: string, input: Update__Resource__Input): Promise<__Resource__Response> {
    // updateMany com familyId no where: atualiza só se for da família (count 0 = 404).
    const result = await this.prisma.__model__.updateMany({ where: { id, ...familyScope(user) }, data: input });
    if (result.count === 0) throw AppError.notFound('TODO(module): "Experiência não encontrada."');
    return this.get(user, id);
  }

  async remove(user: GuardianUser, id: string): Promise<void> {
    const result = await this.prisma.__model__.deleteMany({ where: { id, ...familyScope(user) } });
    if (result.count === 0) throw AppError.notFound('TODO(module): "Experiência não encontrada."');
  }
}
