import { Module } from '@nestjs/common';
import { SecretBox } from '../common/crypto/secret-box.js';
import { AgentSettingsController } from './agent-settings.controller.js';
import { AgentSettingsService } from './agent-settings.service.js';

/** Chave da IA do agente, por família, cifrada no banco. */
@Module({
  controllers: [AgentSettingsController],
  providers: [AgentSettingsService, SecretBox],
})
export class AgentSettingsModule {}
