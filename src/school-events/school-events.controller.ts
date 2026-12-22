import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthUser, GuardianUser } from '../auth/auth.types.js';
import { Roles } from '../auth/roles.js';
import { ApiRoute } from '../common/http/api-route.decorator.js';
import { idParam } from '../common/http/schemas.js';
import {
  schoolEventListSchema,
  schoolEventResponseSchema,
  syncResultSchema,
} from './school-events.responses.js';
import {
  createSchoolEventSchema,
  listSchoolEventsQuerySchema,
  syncSchoolEventsQuerySchema,
  updateSchoolEventSchema,
  type CreateSchoolEventInput,
  type ListSchoolEventsQuery,
  type SyncSchoolEventsQuery,
  type UpdateSchoolEventInput,
} from './school-events.schemas.js';
import { SchoolEventsService } from './school-events.service.js';

@ApiTags('school-events')
@ApiBearerAuth()
@Controller('school-events')
export class SchoolEventsController {
  constructor(private readonly service: SchoolEventsService) {}

  @Get()
  @Roles('guardian', 'child')
  @ApiRoute({
    summary: 'School agenda (default: 31 days from today; up to 62)',
    response: schoolEventListSchema,
    errors: [400, 403, 404],
  })
  list(
    @CurrentUser() user: AuthUser,
    @Query({ schema: listSchoolEventsQuerySchema })
    query: ListSchoolEventsQuery,
  ) {
    return this.service.list(user, query);
  }

  @Post()
  @ApiRoute({
    summary: 'Adds an exam, assignment or event by hand',
    status: 201,
    response: schoolEventResponseSchema,
    errors: [400, 403, 422],
  })
  create(
    @CurrentUser() user: GuardianUser,
    @Body({ schema: createSchoolEventSchema }) body: CreateSchoolEventInput,
  ) {
    return this.service.create(user, body);
  }

  @Post('sync')
  @ApiRoute({
    summary:
      'Syncs the FIAP School calendar (simulated): adds, reschedules and cancels',
    status: 200,
    response: syncResultSchema,
    errors: [400, 403, 404],
  })
  sync(
    @CurrentUser() user: GuardianUser,
    @Query({ schema: syncSchoolEventsQuerySchema })
    query: SyncSchoolEventsQuery,
  ) {
    return this.service.sync(user, query);
  }

  @Get(':id')
  @Roles('guardian', 'child')
  @ApiRoute({
    summary: 'One school event',
    response: schoolEventResponseSchema,
    errors: [400, 404],
  })
  get(@CurrentUser() user: AuthUser, @Param('id', idParam) id: string) {
    return this.service.get(user, id);
  }

  @Post(':id/study-plan')
  @ApiRoute({
    summary:
      'Creates the study plan of an exam: a daily task until the day before',
    status: 200,
    response: schoolEventResponseSchema,
    errors: [400, 403, 404, 422],
  })
  createStudyPlan(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
  ) {
    return this.service.createStudyPlan(user, id);
  }

  @Patch(':id')
  @ApiRoute({
    summary: 'Changes a manual event',
    response: schoolEventResponseSchema,
    errors: [400, 403, 404, 422],
  })
  update(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
    @Body({ schema: updateSchoolEventSchema }) body: UpdateSchoolEventInput,
  ) {
    return this.service.update(user, id, body);
  }

  @Delete(':id')
  @ApiRoute({
    summary: 'Removes a manual event',
    status: 204,
    errors: [400, 403, 404, 422],
  })
  remove(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
  ): Promise<void> {
    return this.service.remove(user, id);
  }
}
