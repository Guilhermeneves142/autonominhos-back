import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { GuardianUser } from '../auth/auth.types.js';
import { ApiRoute } from '../common/http/api-route.decorator.js';
import { idParam } from '../common/http/schemas.js';
import { __recurso__ListSchema, __recurso__ResponseSchema } from './__nome__.responses.js';
import {
  create__Recurso__Schema,
  update__Recurso__Schema,
  type Create__Recurso__Input,
  type Update__Recurso__Input,
} from './__nome__.schemas.js';
import { __Nome__Service } from './__nome__.service.js';

/**
 * Controller fino: valida (Zod), chama o service, devolve. Toda rota leva @ApiRoute.
 * Sem @Roles: só responsável. Rota da criança: @Roles('responsavel', 'crianca') ou @Roles('crianca').
 */
@ApiTags('__nome__')
@ApiBearerAuth()
@Controller('__nome__')
export class __Nome__Controller {
  constructor(private readonly service: __Nome__Service) {}

  @Get()
  @ApiRoute({ summary: 'TODO(modulo): Lista ...', response: __recurso__ListSchema })
  list(@CurrentUser() user: GuardianUser) {
    return this.service.list(user);
  }

  @Post()
  @ApiRoute({ summary: 'TODO(modulo): Cria ...', status: 201, response: __recurso__ResponseSchema, errors: [400, 422] })
  create(@CurrentUser() user: GuardianUser, @Body({ schema: create__Recurso__Schema }) body: Create__Recurso__Input) {
    return this.service.create(user, body);
  }

  @Get(':id')
  @ApiRoute({ summary: 'TODO(modulo): Um ...', response: __recurso__ResponseSchema, errors: [400, 404] })
  get(@CurrentUser() user: GuardianUser, @Param('id', idParam) id: string) {
    return this.service.get(user, id);
  }

  @Patch(':id')
  @ApiRoute({ summary: 'TODO(modulo): Altera ...', response: __recurso__ResponseSchema, errors: [400, 404] })
  update(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
    @Body({ schema: update__Recurso__Schema }) body: Update__Recurso__Input,
  ) {
    return this.service.update(user, id, body);
  }

  @Delete(':id')
  @ApiRoute({ summary: 'TODO(modulo): Remove ...', status: 204, errors: [400, 404] })
  remove(@CurrentUser() user: GuardianUser, @Param('id', idParam) id: string): Promise<void> {
    return this.service.remove(user, id);
  }
}
