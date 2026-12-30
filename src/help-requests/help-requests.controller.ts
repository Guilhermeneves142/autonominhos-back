import { Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthUser, GuardianUser } from '../auth/auth.types.js';
import { Roles } from '../auth/roles.js';
import { ApiRoute } from '../common/http/api-route.decorator.js';
import { idParam } from '../common/http/schemas.js';
import {
  helpRequestPageSchema,
  helpRequestResponseSchema,
} from './help-requests.responses.js';
import {
  listHelpRequestsQuerySchema,
  type ListHelpRequestsQuery,
} from './help-requests.schemas.js';
import { HelpRequestsService } from './help-requests.service.js';

@ApiTags('help-requests')
@ApiBearerAuth()
@Controller()
export class HelpRequestsController {
  constructor(private readonly help: HelpRequestsService) {}

  @Post('occurrences/:id/help')
  @Roles('guardian', 'child')
  @ApiRoute({
    summary: 'The child asks for help (no effect on the task or the points)',
    status: 200,
    response: helpRequestResponseSchema,
    errors: [400, 404, 409],
  })
  ask(@CurrentUser() user: AuthUser, @Param('id', idParam) id: string) {
    return this.help.ask(user, id);
  }

  @Get('help-requests')
  @Roles('guardian', 'child')
  @ApiRoute({
    summary: 'Help requests, newest first (`open=true`: not answered yet)',
    response: helpRequestPageSchema,
    errors: [400],
  })
  list(
    @CurrentUser() user: AuthUser,
    @Query({ schema: listHelpRequestsQuerySchema })
    query: ListHelpRequestsQuery,
  ) {
    return this.help.list(user, query);
  }

  @Post('help-requests/:id/acknowledge')
  @ApiRoute({
    summary: 'A guardian says they are on their way',
    status: 200,
    response: helpRequestResponseSchema,
    errors: [400, 403, 404],
  })
  acknowledge(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
  ) {
    return this.help.acknowledge(user, id);
  }
}
