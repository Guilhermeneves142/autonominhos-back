import { Controller, Get, Param } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { Roles } from '../auth/roles.js';
import { ApiRoute } from '../common/http/api-route.decorator.js';
import { idParam } from '../common/http/schemas.js';
import {
  progressResponseSchema,
  weekResponseSchema,
} from './progress.responses.js';
import { ProgressService } from './progress.service.js';

@ApiTags('progress')
@ApiBearerAuth()
@Roles('guardian', 'child')
@Controller('children/:childId')
export class ProgressController {
  constructor(private readonly service: ProgressService) {}

  @Get('progress')
  @ApiRoute({
    summary: 'Skills (XP and level) and achievements',
    response: progressResponseSchema,
    errors: [400, 404],
  })
  progress(
    @CurrentUser() user: AuthUser,
    @Param('childId', idParam) childId: string,
  ) {
    return this.service.progress(user, childId);
  }

  @Get('week')
  @ApiRoute({
    summary:
      'This week, Monday to Sunday: tasks per day, skills practiced and where support is needed',
    response: weekResponseSchema,
    errors: [400, 404],
  })
  week(
    @CurrentUser() user: AuthUser,
    @Param('childId', idParam) childId: string,
  ) {
    return this.service.week(user, childId);
  }
}
