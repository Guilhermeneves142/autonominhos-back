import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthUser, GuardianUser } from '../auth/auth.types.js';
import { Roles } from '../auth/roles.js';
import { ApiRoute } from '../common/http/api-route.decorator.js';
import { idParam } from '../common/http/schemas.js';
import { preferencesResponseSchema } from './preferences.responses.js';
import {
  updatePreferencesSchema,
  type UpdatePreferencesInput,
} from './preferences.schemas.js';
import { PreferencesService } from './preferences.service.js';

@ApiTags('preferences')
@ApiBearerAuth()
@Controller()
export class PreferencesController {
  constructor(private readonly preferences: PreferencesService) {}

  @Get('children/:childId/preferences')
  @Roles('guardian', 'child')
  @ApiRoute({
    summary: "A child's accessibility preferences (the child reads their own)",
    response: preferencesResponseSchema,
    errors: [400, 404],
  })
  getForChild(
    @CurrentUser() user: AuthUser,
    @Param('childId', idParam) childId: string,
  ) {
    return this.preferences.getForChild(user, childId);
  }

  /** Sem @Roles: só responsável; a criança não muda as próprias configurações. */
  @Patch('children/:childId/preferences')
  @ApiRoute({
    summary: "Changes a child's accessibility preferences",
    response: preferencesResponseSchema,
    errors: [400, 404],
  })
  updateForChild(
    @CurrentUser() user: GuardianUser,
    @Param('childId', idParam) childId: string,
    @Body({ schema: updatePreferencesSchema }) body: UpdatePreferencesInput,
  ) {
    return this.preferences.updateForChild(user, childId, body);
  }

  @Get('me/preferences')
  @ApiRoute({
    summary: "The signed-in guardian's own accessibility preferences",
    response: preferencesResponseSchema,
  })
  getForGuardian(@CurrentUser() user: GuardianUser) {
    return this.preferences.getForGuardian(user);
  }

  @Patch('me/preferences')
  @ApiRoute({
    summary: "Changes the signed-in guardian's own preferences",
    response: preferencesResponseSchema,
    errors: [400],
  })
  updateForGuardian(
    @CurrentUser() user: GuardianUser,
    @Body({ schema: updatePreferencesSchema }) body: UpdatePreferencesInput,
  ) {
    return this.preferences.updateForGuardian(user, body);
  }
}
