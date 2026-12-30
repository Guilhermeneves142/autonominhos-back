import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { GuardianUser } from '../auth/auth.types.js';
import { ApiRoute } from '../common/http/api-route.decorator.js';
import { pageQuerySchema, type PageQuery } from '../common/http/pagination.js';
import { idParam } from '../common/http/schemas.js';
import { occurrenceResponseSchema } from '../tasks/tasks.responses.js';
import {
  approvalPageSchema,
  occurrenceListSchema,
} from './approvals.responses.js';
import {
  approveSchema,
  sendBackSchema,
  type ApproveInput,
  type SendBackInput,
} from './approvals.schemas.js';
import { ApprovalsService } from './approvals.service.js';

/** Sem @Roles: só responsável aprova (R3). */
@ApiTags('approvals')
@ApiBearerAuth()
@Controller()
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Get('approvals/pending')
  @ApiRoute({
    summary: 'Tasks waiting for confirmation, oldest first',
    response: occurrenceListSchema,
    errors: [403],
  })
  pending(@CurrentUser() user: GuardianUser) {
    return this.approvals.pending(user);
  }

  @Get('approvals')
  @ApiRoute({
    summary: 'Who approved or sent back each task, newest first',
    response: approvalPageSchema,
    errors: [400, 403],
  })
  history(
    @CurrentUser() user: GuardianUser,
    @Query({ schema: pageQuerySchema }) page: PageQuery,
  ) {
    return this.approvals.history(user, page);
  }

  @Post('approvals')
  @ApiRoute({
    summary: 'Approves one or many tasks and credits the points (all or none)',
    status: 200,
    response: occurrenceListSchema,
    errors: [400, 403, 404, 409],
  })
  approve(
    @CurrentUser() user: GuardianUser,
    @Body({ schema: approveSchema }) body: ApproveInput,
  ) {
    return this.approvals.approve(user, body);
  }

  @Post('occurrences/:id/send-back')
  @ApiRoute({
    summary: 'Sends the task back with a note (never takes points away)',
    status: 200,
    response: occurrenceResponseSchema,
    errors: [400, 403, 404, 409],
  })
  sendBack(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
    @Body({ schema: sendBackSchema }) body: SendBackInput,
  ) {
    return this.approvals.sendBack(user, id, body);
  }
}
