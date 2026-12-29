import { Injectable } from '@nestjs/common';
import type { AuthUser, GuardianUser } from '../auth/auth.types.js';
import { recordAudit } from '../common/audit/audit.js';
import { assertSameChild } from '../common/auth/scope.js';
import { AppError } from '../common/errors/app-error.js';
import {
  cursorWhere,
  toPage,
  type Page,
  type PageQuery,
} from '../common/http/pagination.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreateChildInput,
  UpdateChildInput,
  UpdateFamilyInput,
} from './families.schemas.js';
import {
  childSelect,
  toChildResponse,
  toFamilyResponse,
  toHistoryEntryResponse,
  type ChildResponse,
  type FamilyResponse,
  type HistoryEntryResponse,
} from './families.responses.js';

/**
 * Regra de ouro (CLAUDE.md): todo acesso filtra por `familyId` dentro do `where`.
 * Registro de outra família responde 404, como se não existisse.
 */
@Injectable()
export class FamiliesService {
  constructor(private readonly prisma: PrismaService) {}

  async getFamily(familyId: string): Promise<FamilyResponse> {
    const family = await this.prisma.family.findUnique({
      where: { id: familyId },
      select: {
        id: true,
        name: true,
        timezone: true,
        guardians: {
          select: { id: true, displayName: true, email: true },
          orderBy: { createdAt: 'asc' },
        },
        children: { select: childSelect, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!family) throw AppError.notFound('Família não encontrada.');
    return toFamilyResponse(family);
  }

  async updateFamily(
    familyId: string,
    guardianId: string,
    input: UpdateFamilyInput,
  ): Promise<FamilyResponse> {
    await this.prisma.$transaction(async (tx) => {
      await tx.family.update({ where: { id: familyId }, data: input });
      await recordAudit(tx, {
        familyId,
        guardianId,
        action: 'family.updated',
        summary: 'Alterou os dados da família',
      });
    });
    return this.getFamily(familyId);
  }

  /** Quem fez o quê na família (P05), do mais novo para o mais antigo. */
  async getHistory(
    user: GuardianUser,
    page: PageQuery,
  ): Promise<Page<HistoryEntryResponse>> {
    const rows = await this.prisma.auditEntry.findMany({
      where: { familyId: user.familyId, ...cursorWhere(page) },
      select: {
        id: true,
        action: true,
        summary: true,
        createdAt: true,
        guardian: { select: { displayName: true } },
      },
      orderBy: { id: 'desc' },
      take: page.limit + 1,
    });
    return toPage(rows, page.limit, toHistoryEntryResponse);
  }

  async listChildren(familyId: string): Promise<{ items: ChildResponse[] }> {
    const rows = await this.prisma.child.findMany({
      where: { familyId },
      select: childSelect,
      orderBy: { createdAt: 'asc' },
    });
    return { items: rows.map(toChildResponse) };
  }

  /** O aparelho da criança também lê: é de onde vêm o avatar e a cor dela (nunca os do irmão). */
  async getChild(user: AuthUser, id: string): Promise<ChildResponse> {
    assertSameChild(user, id);
    const child = await this.prisma.child.findFirst({
      where: { id, familyId: user.familyId },
      select: childSelect,
    });
    if (!child) throw AppError.notFound('Criança não encontrada.');
    return toChildResponse(child);
  }

  async createChild(
    familyId: string,
    guardianId: string,
    input: CreateChildInput,
  ): Promise<ChildResponse> {
    return this.prisma.$transaction(async (tx) => {
      const child = await tx.child.create({
        data: {
          familyId,
          name: input.name,
          birthYear: input.birthYear,
          schoolGrade: input.grade,
          avatar: input.avatar,
          color: input.color,
          preferences: { create: {} },
        },
        select: childSelect,
      });
      await recordAudit(tx, {
        familyId,
        guardianId,
        action: 'child.created',
        summary: `Cadastrou ${child.name}`,
      });
      return toChildResponse(child);
    });
  }

  async updateChild(
    user: GuardianUser,
    id: string,
    input: UpdateChildInput,
  ): Promise<ChildResponse> {
    const { grade, ...rest } = input;
    await this.prisma.$transaction(async (tx) => {
      const result = await tx.child.updateMany({
        where: { id, familyId: user.familyId },
        data: {
          ...rest,
          ...(grade !== undefined ? { schoolGrade: grade } : {}),
        },
      });
      if (result.count === 0)
        throw AppError.notFound('Criança não encontrada.');
      const child = await tx.child.findUniqueOrThrow({
        where: { id },
        select: { name: true },
      });
      await recordAudit(tx, {
        familyId: user.familyId,
        guardianId: user.id,
        action: 'child.updated',
        summary: `Alterou os dados de ${child.name}`,
      });
    });
    return this.getChild(user, id);
  }

  async deleteChild(
    familyId: string,
    guardianId: string,
    id: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const child = await tx.child.findFirst({
        where: { id, familyId },
        select: { name: true },
      });
      if (!child) throw AppError.notFound('Criança não encontrada.');
      await tx.child.delete({ where: { id } });
      await recordAudit(tx, {
        familyId,
        guardianId,
        action: 'child.removed',
        summary: `Removeu ${child.name}`,
      });
    });
  }
}
