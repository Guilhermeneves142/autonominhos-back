import { Injectable } from '@nestjs/common';
import type { AuthUser, GuardianUser } from '../auth/auth.types.js';
import { recordAudit } from '../common/audit/audit.js';
import { assertSameChild } from '../common/auth/scope.js';
import { AppError } from '../common/errors/app-error.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  preferencesSelect,
  toPreferencesResponse,
  type PreferencesResponse,
} from './preferences.responses.js';
import {
  defaultPreferences,
  type UpdatePreferencesInput,
} from './preferences.schemas.js';

/**
 * Preferências de acessibilidade (A01–A05): a família define por criança e cada responsável define as suas.
 * A criança só lê as próprias; registro de outra família responde 404.
 */
@Injectable()
export class PreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  async getForChild(
    user: AuthUser,
    childId: string,
  ): Promise<PreferencesResponse> {
    assertSameChild(user, childId);
    await this.requireChild(user.familyId, childId);
    const row = await this.prisma.childPreferences.findUnique({
      where: { childId },
      select: preferencesSelect,
    });
    return toPreferencesResponse(row ?? defaultPreferences);
  }

  async updateForChild(
    user: GuardianUser,
    childId: string,
    input: UpdatePreferencesInput,
  ): Promise<PreferencesResponse> {
    return this.prisma.$transaction(async (tx) => {
      const child = await tx.child.findFirst({
        where: { id: childId, familyId: user.familyId },
        select: { name: true },
      });
      if (!child) throw AppError.notFound('Criança não encontrada.');
      const row = await tx.childPreferences.upsert({
        where: { childId },
        create: { childId, ...input },
        update: input,
        select: preferencesSelect,
      });
      await recordAudit(tx, {
        familyId: user.familyId,
        guardianId: user.id,
        action: 'preferences.updated',
        summary: `Alterou as preferências de ${child.name}`,
      });
      return toPreferencesResponse(row);
    });
  }

  async getForGuardian(user: GuardianUser): Promise<PreferencesResponse> {
    const row = await this.prisma.guardianPreferences.findUnique({
      where: { guardianId: user.id },
      select: preferencesSelect,
    });
    return toPreferencesResponse(row ?? defaultPreferences);
  }

  async updateForGuardian(
    user: GuardianUser,
    input: UpdatePreferencesInput,
  ): Promise<PreferencesResponse> {
    const row = await this.prisma.guardianPreferences.upsert({
      where: { guardianId: user.id },
      create: { guardianId: user.id, ...input },
      update: input,
      select: preferencesSelect,
    });
    return toPreferencesResponse(row);
  }

  private async requireChild(familyId: string, childId: string): Promise<void> {
    const child = await this.prisma.child.findFirst({
      where: { id: childId, familyId },
      select: { id: true },
    });
    if (!child) throw AppError.notFound('Criança não encontrada.');
  }
}
