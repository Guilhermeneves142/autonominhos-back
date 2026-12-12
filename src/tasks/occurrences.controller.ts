import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { Roles } from '../auth/roles.js';
import { ApiRoute } from '../common/http/api-route.decorator.js';
import { idParam } from '../common/http/schemas.js';
import { OccurrencesService } from './occurrences.service.js';
import {
  agendaResponseSchema,
  occurrenceResponseSchema,
} from './tasks.responses.js';
import {
  agendaQuerySchema,
  finishOccurrenceSchema,
  updateOccurrenceSchema,
  type AgendaQuery,
  type FinishOccurrenceInput,
  type UpdateOccurrenceInput,
} from './tasks.schemas.js';

const ACTION_ERRORS = [400, 404, 409, 422] as const;

/**
 * Ocorrências e agenda. Abertas aos dois papéis: a criança no aparelho dela, ou o
 * responsável no aparelho compartilhado (ADR-0005). O service restringe a criança às linhas dela.
 */
@ApiTags('occurrences')
@ApiBearerAuth()
@Roles('guardian', 'child')
@Controller()
export class OccurrencesController {
  constructor(private readonly occurrences: OccurrencesService) {}

  @Get('children/:childId/agenda')
  @ApiRoute({
    summary: "Child's timeline (default: today; up to 31 days)",
    description:
      'Creates the missing occurrences and marks those from days that already passed as `missed`.',
    response: agendaResponseSchema,
    errors: [400, 403, 404],
  })
  agenda(
    @CurrentUser() user: AuthUser,
    @Param('childId', idParam) childId: string,
    @Query({ schema: agendaQuerySchema }) query: AgendaQuery,
  ) {
    return this.occurrences.agenda(user, childId, query);
  }

  @Get('occurrences/:id')
  @ApiRoute({
    summary: 'One occurrence',
    response: occurrenceResponseSchema,
    errors: [400, 404],
  })
  get(@CurrentUser() user: AuthUser, @Param('id', idParam) id: string) {
    return this.occurrences.get(user, id);
  }

  @Patch('occurrences/:id')
  @ApiRoute({
    summary:
      'Marks completed steps or the chosen order (does not change the status)',
    response: occurrenceResponseSchema,
    errors: [400, 404, 409, 422],
  })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', idParam) id: string,
    @Body({ schema: updateOccurrenceSchema }) body: UpdateOccurrenceInput,
  ) {
    return this.occurrences.update(user, id, body);
  }

  @Post('occurrences/:id/start')
  @ApiRoute({
    summary: 'Starts the task (only on its day)',
    status: 200,
    response: occurrenceResponseSchema,
    errors: [...ACTION_ERRORS],
  })
  start(@CurrentUser() user: AuthUser, @Param('id', idParam) id: string) {
    return this.occurrences.act(user, id, 'start');
  }

  @Post('occurrences/:id/pause')
  @ApiRoute({
    summary: 'Pauses the task',
    status: 200,
    response: occurrenceResponseSchema,
    errors: [...ACTION_ERRORS],
  })
  pause(@CurrentUser() user: AuthUser, @Param('id', idParam) id: string) {
    return this.occurrences.act(user, id, 'pause');
  }

  @Post('occurrences/:id/resume')
  @ApiRoute({
    summary: 'Resumes the paused task',
    status: 200,
    response: occurrenceResponseSchema,
    errors: [...ACTION_ERRORS],
  })
  resume(@CurrentUser() user: AuthUser, @Param('id', idParam) id: string) {
    return this.occurrences.act(user, id, 'resume');
  }

  @Post('occurrences/:id/finish')
  @ApiRoute({
    summary:
      'Finishes the task: `auto` completes it and credits the points; `photo` and `guardian` go to the approval queue',
    status: 200,
    response: occurrenceResponseSchema,
    errors: [...ACTION_ERRORS],
  })
  finish(
    @CurrentUser() user: AuthUser,
    @Param('id', idParam) id: string,
    @Body({ schema: finishOccurrenceSchema }) body: FinishOccurrenceInput,
  ) {
    return this.occurrences.act(user, id, 'finish', body);
  }

  @Post('occurrences/:id/try-again')
  @ApiRoute({
    summary: 'Restarts a task that was sent back with a note',
    status: 200,
    response: occurrenceResponseSchema,
    errors: [...ACTION_ERRORS],
  })
  retry(@CurrentUser() user: AuthUser, @Param('id', idParam) id: string) {
    return this.occurrences.act(user, id, 'retry');
  }
}
