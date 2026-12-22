import { Injectable } from '@nestjs/common';
import type { GuardianUser } from '../auth/auth.types.js';
import { recordAudit } from '../common/audit/audit.js';
import { SecretBox } from '../common/crypto/secret-box.js';
import { AppError } from '../common/errors/app-error.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  AGENT_MODEL,
  type AgentSettingsResponse,
  type SetAgentApiKeyInput,
} from './agent-settings.schemas.js';

/** Chave da Anthropic da família, para o agente de IA. Qualquer responsável da família pode trocar. */
@Injectable()
export class AgentSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly box: SecretBox,
  ) {}

  async get(user: GuardianUser): Promise<AgentSettingsResponse> {
    const row = await this.prisma.agentSettings.findUnique({
      where: { familyId: user.familyId },
      select: { apiKeyLast4: true },
    });
    return {
      configured: row !== null,
      last4: row?.apiKeyLast4 ?? null,
      model: AGENT_MODEL,
    };
  }

  async setApiKey(
    user: GuardianUser,
    input: SetAgentApiKeyInput,
  ): Promise<AgentSettingsResponse> {
    const data = {
      apiKeyCiphertext: this.box.encrypt(input.apiKey),
      apiKeyLast4: input.apiKey.slice(-4),
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.agentSettings.upsert({
        where: { familyId: user.familyId },
        create: { familyId: user.familyId, ...data },
        update: data,
      });
      await recordAudit(tx, {
        familyId: user.familyId,
        guardianId: user.id,
        action: 'agent.key_saved',
        summary: 'Salvou a chave de IA do agente',
      });
    });
    return this.get(user);
  }

  /** Remover sem chave salva não é erro. */
  async removeApiKey(user: GuardianUser): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.agentSettings.deleteMany({
        where: { familyId: user.familyId },
      });
      if (count > 0) {
        await recordAudit(tx, {
          familyId: user.familyId,
          guardianId: user.id,
          action: 'agent.key_removed',
          summary: 'Removeu a chave de IA do agente',
        });
      }
    });
  }

  /** Só o servidor do agente chama, com o token do responsável: a chave sai decifrada. */
  async credentials(
    user: GuardianUser,
  ): Promise<{ apiKey: string; model: string }> {
    const row = await this.prisma.agentSettings.findUnique({
      where: { familyId: user.familyId },
      select: { apiKeyCiphertext: true },
    });
    if (!row) {
      throw AppError.notFound(
        'Ainda não há uma chave de IA salva para a família.',
      );
    }
    return {
      apiKey: this.box.decrypt(row.apiKeyCiphertext),
      model: AGENT_MODEL,
    };
  }
}
