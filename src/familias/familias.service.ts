import { Injectable } from '@nestjs/common';
import { recordAudit } from '../common/audit/audit.js';
import { AppError } from '../common/errors/app-error.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CreateChildInput,
  UpdateChildInput,
  UpdateFamilyInput,
} from './familias.schemas.js';
import {
  childSelect,
  toChildResponse,
  toFamilyResponse,
  type ChildResponse,
  type FamilyResponse,
} from './familias.responses.js';

/**
 * Regra de ouro (CLAUDE.md): todo acesso filtra por `familyId` dentro do `where`.
 * Registro de outra família responde 404, como se não existisse.
 */
@Injectable()
export class FamiliasService {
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
        action: 'familia.alterada',
        summary: 'Alterou os dados da família',
      });
    });
    return this.getFamily(familyId);
  }

  async listChildren(familyId: string): Promise<{ items: ChildResponse[] }> {
    const rows = await this.prisma.child.findMany({
      where: { familyId },
      select: childSelect,
      orderBy: { createdAt: 'asc' },
    });
    return { items: rows.map(toChildResponse) };
  }

  async getChild(familyId: string, id: string): Promise<ChildResponse> {
    const child = await this.prisma.child.findFirst({
      where: { id, familyId },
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
        action: 'crianca.criada',
        summary: `Cadastrou ${child.name}`,
      });
      return toChildResponse(child);
    });
  }

  async updateChild(
    familyId: string,
    id: string,
    input: UpdateChildInput,
  ): Promise<ChildResponse> {
    const { grade, ...rest } = input;
    const result = await this.prisma.child.updateMany({
      where: { id, familyId },
      data: { ...rest, ...(grade !== undefined ? { schoolGrade: grade } : {}) },
    });
    if (result.count === 0) throw AppError.notFound('Criança não encontrada.');
    return this.getChild(familyId, id);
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
        action: 'crianca.removida',
        summary: `Removeu ${child.name}`,
      });
    });
  }
}
