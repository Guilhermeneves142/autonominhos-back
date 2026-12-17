import { Body, Controller, Delete, Get, Put } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { GuardianUser } from '../auth/auth.types.js';
import { ApiRoute } from '../common/http/api-route.decorator.js';
import {
  agentCredentialsResponseSchema,
  agentSettingsResponseSchema,
  setAgentApiKeySchema,
  type SetAgentApiKeyInput,
} from './agent-settings.schemas.js';
import { AgentSettingsService } from './agent-settings.service.js';

@ApiTags('agent')
@ApiBearerAuth()
@Controller('agent')
export class AgentSettingsController {
  constructor(private readonly service: AgentSettingsService) {}

  @Get('settings')
  @ApiRoute({
    summary: 'Whether the family has an AI key saved (never returns the key)',
    response: agentSettingsResponseSchema,
    errors: [403],
  })
  get(@CurrentUser() user: GuardianUser) {
    return this.service.get(user);
  }

  @Put('settings/api-key')
  @ApiRoute({
    summary: "Saves (or replaces) the family's Anthropic API key, encrypted",
    status: 200,
    response: agentSettingsResponseSchema,
    errors: [400, 403],
  })
  setApiKey(
    @CurrentUser() user: GuardianUser,
    @Body({ schema: setAgentApiKeySchema }) body: SetAgentApiKeyInput,
  ) {
    return this.service.setApiKey(user, body);
  }

  @Delete('settings/api-key')
  @ApiRoute({
    summary: "Removes the family's saved Anthropic API key",
    status: 204,
    errors: [403],
  })
  removeApiKey(@CurrentUser() user: GuardianUser): Promise<void> {
    return this.service.removeApiKey(user);
  }

  @Get('credentials')
  @ApiRoute({
    summary:
      'Decrypted key for the agent server, called with the guardian token',
    response: agentCredentialsResponseSchema,
    errors: [403, 404],
  })
  credentials(@CurrentUser() user: GuardianUser) {
    return this.service.credentials(user);
  }
}
