import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateChildInput, UpdateChildInput } from './familias.schemas.js';

const childSelect = {
  id: true,
  name: true,
  birthYear: true,
  schoolGrade: true,
  avatar: true,
  color: true,
  createdAt: true,
} as const;

/**
 * Regra de ouro (CLAUDE.md): todo acesso filtra por `familyId` dentro do `where`.
 * Registro de outra família responde 404, como se não existisse.
 */
@Injectable()
export class FamiliasService {
  constructor(private readonly prisma: PrismaService) {}

  async getFamily(familyId: string) {
    const family = await this.prisma.family.findUnique({
      where: { id: familyId },
      select: {
        id: true,
        name: true,
        guardians: {
          select: { id: true, displayName: true, email: true },
          orderBy: { createdAt: 'asc' },
        },
        children: { select: childSelect, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!family) throw new NotFoundException('Família não encontrada.');
    return family;
  }

  listChildren(familyId: string) {
    return this.prisma.child.findMany({
      where: { familyId },
      select: childSelect,
      orderBy: { createdAt: 'asc' },
    });
  }

  async getChild(familyId: string, id: string) {
    const child = await this.prisma.child.findFirst({
      where: { id, familyId },
      select: childSelect,
    });
    if (!child) throw new NotFoundException('Criança não encontrada.');
    return child;
  }

  createChild(familyId: string, input: CreateChildInput) {
    return this.prisma.child.create({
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
  }

  async updateChild(familyId: string, id: string, input: UpdateChildInput) {
    const { grade, ...rest } = input;
    const result = await this.prisma.child.updateMany({
      where: { id, familyId },
      data: { ...rest, ...(grade !== undefined ? { schoolGrade: grade } : {}) },
    });
    if (result.count === 0) throw new NotFoundException('Criança não encontrada.');
    return this.getChild(familyId, id);
  }

  async deleteChild(familyId: string, id: string): Promise<void> {
    const result = await this.prisma.child.deleteMany({ where: { id, familyId } });
    if (result.count === 0) throw new NotFoundException('Criança não encontrada.');
  }
}
