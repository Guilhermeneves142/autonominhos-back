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
import type { GuardianUser } from '../auth/auth.types.js';
import { ApiRoute } from '../common/http/api-route.decorator.js';
import { idParam } from '../common/http/schemas.js';
import {
  choiceGroupListSchema,
  choiceGroupResponseSchema,
  templateListSchema,
  templateResponseSchema,
} from './tasks.responses.js';
import {
  choiceGroupInputSchema,
  createTemplateSchema,
  listTemplatesQuerySchema,
  updateTemplateSchema,
  type ChoiceGroupInput,
  type CreateTemplateInput,
  type ListTemplatesQuery,
  type UpdateTemplateInput,
} from './tasks.schemas.js';
import { TasksService } from './tasks.service.js';

/** Modelos de tarefa (o CRUD dos pais, P03). Sem @Roles: só responsável. */
@ApiTags('tasks')
@ApiBearerAuth()
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  @ApiRoute({
    summary: "The family's tasks (active; `archived=true` for archived ones)",
    response: templateListSchema,
    errors: [400],
  })
  list(
    @CurrentUser() user: GuardianUser,
    @Query({ schema: listTemplatesQuerySchema }) query: ListTemplatesQuery,
  ) {
    return this.tasks.list(user, query);
  }

  @Post()
  @ApiRoute({
    summary: 'Creates a task',
    status: 201,
    response: templateResponseSchema,
    errors: [400, 422],
  })
  create(
    @CurrentUser() user: GuardianUser,
    @Body({ schema: createTemplateSchema }) body: CreateTemplateInput,
  ) {
    return this.tasks.create(user, body);
  }

  @Get(':id')
  @ApiRoute({
    summary: 'One task',
    response: templateResponseSchema,
    errors: [400, 404],
  })
  get(@CurrentUser() user: GuardianUser, @Param('id', idParam) id: string) {
    return this.tasks.get(user, id);
  }

  @Patch(':id')
  @ApiRoute({
    summary: 'Changes a task',
    description:
      'Occurrences not yet started, from today on, follow the new template.',
    response: templateResponseSchema,
    errors: [400, 404, 409, 422],
  })
  update(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
    @Body({ schema: updateTemplateSchema }) body: UpdateTemplateInput,
  ) {
    return this.tasks.update(user, id, body);
  }

  @Delete(':id')
  @ApiRoute({
    summary: 'Archives the task (history and points remain)',
    status: 204,
    errors: [400, 404],
  })
  archive(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
  ): Promise<void> {
    return this.tasks.archive(user, id);
  }
}

/** Blocos "Eu escolho" (R6): a criança faz 1 entre 2 ou 3 tarefas. */
@ApiTags('tasks')
@ApiBearerAuth()
@Controller('choice-groups')
export class ChoiceGroupsController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  @ApiRoute({
    summary: 'The family\'s "Eu escolho" blocks',
    response: choiceGroupListSchema,
  })
  list(@CurrentUser() user: GuardianUser) {
    return this.tasks.listChoiceGroups(user);
  }

  @Post()
  @ApiRoute({
    summary: 'Creates a block (then link the tasks through `choiceGroupId`)',
    status: 201,
    response: choiceGroupResponseSchema,
    errors: [400],
  })
  create(
    @CurrentUser() user: GuardianUser,
    @Body({ schema: choiceGroupInputSchema }) body: ChoiceGroupInput,
  ) {
    return this.tasks.createChoiceGroup(user, body);
  }

  @Patch(':id')
  @ApiRoute({
    summary: 'Renames the block',
    response: choiceGroupResponseSchema,
    errors: [400, 404],
  })
  update(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
    @Body({ schema: choiceGroupInputSchema }) body: ChoiceGroupInput,
  ) {
    return this.tasks.updateChoiceGroup(user, id, body);
  }

  @Delete(':id')
  @ApiRoute({
    summary: 'Removes the block (the tasks remain, outside the block)',
    status: 204,
    errors: [400, 404],
  })
  remove(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
  ): Promise<void> {
    return this.tasks.deleteChoiceGroup(user, id);
  }
}
