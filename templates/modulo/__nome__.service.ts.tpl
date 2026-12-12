import { Injectable } from '@nestjs/common';
import type { GuardianUser } from '../auth/auth.types.js';
import { recordAudit } from '../common/audit/audit.js';
import { familyScope } from '../common/auth/scope.js';
import { AppError } from '../common/errors/app-error.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  __recurso__Select,
  to__Recurso__Response,
  type __Recurso__Response,
} from './__nome__.responses.js';
import type { Create__Recurso__Input, Update__Recurso__Input } from './__nome__.schemas.js';

/**
 * Regras do módulo. Padrão (ADR-0019, gabarito: src/tarefas):
 * - escopo `...familyScope(user)` (ou `childScope`) DENTRO do where; outra família = 404;
 * - escrita + auditoria na mesma transação; erros só com AppError (mensagem gentil, pt-BR);
 * - resposta sempre pelo mapper `to__Recurso__Response`.
 */
@Injectable()
export class __Nome__Service {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: GuardianUser): Promise<{ items: __Recurso__Response[] }> {
    const rows = await this.prisma.__modelo__.findMany({
      where: familyScope(user),
      select: __recurso__Select,
      orderBy: { id: 'desc' },
    });
    return { items: rows.map(to__Recurso__Response) };
  }

  async get(user: GuardianUser, id: string): Promise<__Recurso__Response> {
    const row = await this.prisma.__modelo__.findFirst({ where: { id, ...familyScope(user) }, select: __recurso__Select });
    if (!row) throw AppError.notFound('TODO(modulo): "Experiência não encontrada."');
    return to__Recurso__Response(row);
  }

  async create(user: GuardianUser, input: Create__Recurso__Input): Promise<__Recurso__Response> {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.__modelo__.create({
        data: { ...input, familyId: user.familyId },
        select: __recurso__Select,
      });
      await recordAudit(tx, {
        familyId: user.familyId,
        guardianId: user.id,
        action: '__nome__.criado',
        summary: `TODO(modulo): "Criou a experiência ${input.title}"`,
      });
      return to__Recurso__Response(row);
    });
  }

  async update(user: GuardianUser, id: string, input: Update__Recurso__Input): Promise<__Recurso__Response> {
    // updateMany com familyId no where: atualiza só se for da família (count 0 = 404).
    const result = await this.prisma.__modelo__.updateMany({ where: { id, ...familyScope(user) }, data: input });
    if (result.count === 0) throw AppError.notFound('TODO(modulo): "Experiência não encontrada."');
    return this.get(user, id);
  }

  async remove(user: GuardianUser, id: string): Promise<void> {
    const result = await this.prisma.__modelo__.deleteMany({ where: { id, ...familyScope(user) } });
    if (result.count === 0) throw AppError.notFound('TODO(modulo): "Experiência não encontrada."');
  }
}
