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
import { OcorrenciasService } from './ocorrencias.service.js';
import {
  agendaResponseSchema,
  occurrenceResponseSchema,
} from './tarefas.responses.js';
import {
  agendaQuerySchema,
  finishOccurrenceSchema,
  updateOccurrenceSchema,
  type AgendaQuery,
  type FinishOccurrenceInput,
  type UpdateOccurrenceInput,
} from './tarefas.schemas.js';

const ACTION_ERRORS = [400, 404, 409, 422] as const;

/**
 * Ocorrências e agenda. Abertas aos dois papéis: a criança no aparelho dela, ou o
 * responsável no aparelho compartilhado (ADR-0005). O service restringe a criança às linhas dela.
 */
@ApiTags('ocorrencias')
@ApiBearerAuth()
@Roles('responsavel', 'crianca')
@Controller()
export class OcorrenciasController {
  constructor(private readonly ocorrencias: OcorrenciasService) {}

  @Get('criancas/:childId/agenda')
  @ApiRoute({
    summary: 'Linha do tempo da criança (padrão: hoje; até 31 dias)',
    description:
      'Cria as ocorrências que faltam e marca como `nao_realizada` as de dias que já passaram.',
    response: agendaResponseSchema,
    errors: [400, 403, 404],
  })
  agenda(
    @CurrentUser() user: AuthUser,
    @Param('childId', idParam) childId: string,
    @Query({ schema: agendaQuerySchema }) query: AgendaQuery,
  ) {
    return this.ocorrencias.agenda(user, childId, query);
  }

  @Get('ocorrencias/:id')
  @ApiRoute({
    summary: 'Uma ocorrência',
    response: occurrenceResponseSchema,
    errors: [400, 404],
  })
  get(@CurrentUser() user: AuthUser, @Param('id', idParam) id: string) {
    return this.ocorrencias.get(user, id);
  }

  @Patch('ocorrencias/:id')
  @ApiRoute({
    summary: 'Marca etapas feitas ou a ordem escolhida (não muda o estado)',
    response: occurrenceResponseSchema,
    errors: [400, 404, 409, 422],
  })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', idParam) id: string,
    @Body({ schema: updateOccurrenceSchema }) body: UpdateOccurrenceInput,
  ) {
    return this.ocorrencias.update(user, id, body);
  }

  @Post('ocorrencias/:id/iniciar')
  @ApiRoute({
    summary: 'Começa a tarefa (só no dia dela)',
    status: 200,
    response: occurrenceResponseSchema,
    errors: [...ACTION_ERRORS],
  })
  start(@CurrentUser() user: AuthUser, @Param('id', idParam) id: string) {
    return this.ocorrencias.act(user, id, 'iniciar');
  }

  @Post('ocorrencias/:id/pausar')
  @ApiRoute({
    summary: 'Pausa a tarefa',
    status: 200,
    response: occurrenceResponseSchema,
    errors: [...ACTION_ERRORS],
  })
  pause(@CurrentUser() user: AuthUser, @Param('id', idParam) id: string) {
    return this.ocorrencias.act(user, id, 'pausar');
  }

  @Post('ocorrencias/:id/retomar')
  @ApiRoute({
    summary: 'Retoma a tarefa pausada',
    status: 200,
    response: occurrenceResponseSchema,
    errors: [...ACTION_ERRORS],
  })
  resume(@CurrentUser() user: AuthUser, @Param('id', idParam) id: string) {
    return this.ocorrencias.act(user, id, 'retomar');
  }

  @Post('ocorrencias/:id/terminar')
  @ApiRoute({
    summary:
      'Termina a tarefa: `auto` conclui e credita os pontos; `foto` e `responsavel` vão para a fila',
    status: 200,
    response: occurrenceResponseSchema,
    errors: [...ACTION_ERRORS],
  })
  finish(
    @CurrentUser() user: AuthUser,
    @Param('id', idParam) id: string,
    @Body({ schema: finishOccurrenceSchema }) body: FinishOccurrenceInput,
  ) {
    return this.ocorrencias.act(user, id, 'terminar', body);
  }

  @Post('ocorrencias/:id/tentar-novamente')
  @ApiRoute({
    summary: 'Recomeça uma tarefa devolvida com recado',
    status: 200,
    response: occurrenceResponseSchema,
    errors: [...ACTION_ERRORS],
  })
  retry(@CurrentUser() user: AuthUser, @Param('id', idParam) id: string) {
    return this.ocorrencias.act(user, id, 'tentar_novamente');
  }
}
