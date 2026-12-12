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
} from './tarefas.responses.js';
import {
  choiceGroupInputSchema,
  createTemplateSchema,
  listTemplatesQuerySchema,
  updateTemplateSchema,
  type ChoiceGroupInput,
  type CreateTemplateInput,
  type ListTemplatesQuery,
  type UpdateTemplateInput,
} from './tarefas.schemas.js';
import { TarefasService } from './tarefas.service.js';

/** Modelos de tarefa (o CRUD dos pais, P03). Sem @Roles: só responsável. */
@ApiTags('tarefas')
@ApiBearerAuth()
@Controller('tarefas')
export class TarefasController {
  constructor(private readonly tarefas: TarefasService) {}

  @Get()
  @ApiRoute({
    summary: 'Tarefas da família (ativas; `archived=true` para as arquivadas)',
    response: templateListSchema,
    errors: [400],
  })
  list(
    @CurrentUser() user: GuardianUser,
    @Query({ schema: listTemplatesQuerySchema }) query: ListTemplatesQuery,
  ) {
    return this.tarefas.list(user, query);
  }

  @Post()
  @ApiRoute({
    summary: 'Cria uma tarefa',
    status: 201,
    response: templateResponseSchema,
    errors: [400, 422],
  })
  create(
    @CurrentUser() user: GuardianUser,
    @Body({ schema: createTemplateSchema }) body: CreateTemplateInput,
  ) {
    return this.tarefas.create(user, body);
  }

  @Get(':id')
  @ApiRoute({
    summary: 'Uma tarefa',
    response: templateResponseSchema,
    errors: [400, 404],
  })
  get(@CurrentUser() user: GuardianUser, @Param('id', idParam) id: string) {
    return this.tarefas.get(user, id);
  }

  @Patch(':id')
  @ApiRoute({
    summary: 'Altera uma tarefa',
    description:
      'As ocorrências ainda não começadas, de hoje em diante, passam a seguir o modelo novo.',
    response: templateResponseSchema,
    errors: [400, 404, 409, 422],
  })
  update(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
    @Body({ schema: updateTemplateSchema }) body: UpdateTemplateInput,
  ) {
    return this.tarefas.update(user, id, body);
  }

  @Delete(':id')
  @ApiRoute({
    summary: 'Arquiva a tarefa (o histórico e os pontos continuam)',
    status: 204,
    errors: [400, 404],
  })
  archive(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
  ): Promise<void> {
    return this.tarefas.archive(user, id);
  }
}

/** Blocos "Eu escolho" (R6): a criança faz 1 entre 2 ou 3 tarefas. */
@ApiTags('tarefas')
@ApiBearerAuth()
@Controller('blocos-de-escolha')
export class BlocosDeEscolhaController {
  constructor(private readonly tarefas: TarefasService) {}

  @Get()
  @ApiRoute({
    summary: 'Blocos "Eu escolho" da família',
    response: choiceGroupListSchema,
  })
  list(@CurrentUser() user: GuardianUser) {
    return this.tarefas.listChoiceGroups(user);
  }

  @Post()
  @ApiRoute({
    summary: 'Cria um bloco (depois ligue as tarefas pelo `choiceGroupId`)',
    status: 201,
    response: choiceGroupResponseSchema,
    errors: [400],
  })
  create(
    @CurrentUser() user: GuardianUser,
    @Body({ schema: choiceGroupInputSchema }) body: ChoiceGroupInput,
  ) {
    return this.tarefas.createChoiceGroup(user, body);
  }

  @Patch(':id')
  @ApiRoute({
    summary: 'Renomeia o bloco',
    response: choiceGroupResponseSchema,
    errors: [400, 404],
  })
  update(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
    @Body({ schema: choiceGroupInputSchema }) body: ChoiceGroupInput,
  ) {
    return this.tarefas.updateChoiceGroup(user, id, body);
  }

  @Delete(':id')
  @ApiRoute({
    summary: 'Remove o bloco (as tarefas continuam, fora do bloco)',
    status: 204,
    errors: [400, 404],
  })
  remove(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
  ): Promise<void> {
    return this.tarefas.deleteChoiceGroup(user, id);
  }
}
