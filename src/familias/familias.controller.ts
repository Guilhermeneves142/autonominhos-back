import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { GuardianUser } from '../auth/auth.types.js';
import { ApiRoute } from '../common/http/api-route.decorator.js';
import { idParam } from '../common/http/schemas.js';
import {
  createChildSchema,
  updateChildSchema,
  updateFamilySchema,
  type CreateChildInput,
  type UpdateChildInput,
  type UpdateFamilyInput,
} from './familias.schemas.js';
import {
  childListSchema,
  childResponseSchema,
  familyResponseSchema,
} from './familias.responses.js';
import { FamiliasService } from './familias.service.js';

/** Sem @Roles: só responsável (a criança não vê CRUD, ADR-0005). */
@ApiTags('familias')
@ApiBearerAuth()
@Controller()
export class FamiliasController {
  constructor(private readonly familias: FamiliasService) {}

  @Get('familia')
  @ApiRoute({
    summary: 'A família de quem está logado, com responsáveis e crianças',
    response: familyResponseSchema,
  })
  getFamily(@CurrentUser() user: GuardianUser) {
    return this.familias.getFamily(user.familyId);
  }

  @Patch('familia')
  @ApiRoute({
    summary: 'Altera nome ou fuso da família',
    response: familyResponseSchema,
    errors: [400],
  })
  updateFamily(
    @CurrentUser() user: GuardianUser,
    @Body({ schema: updateFamilySchema }) body: UpdateFamilyInput,
  ) {
    return this.familias.updateFamily(user.familyId, user.id, body);
  }

  @Get('criancas')
  @ApiRoute({ summary: 'Crianças da família', response: childListSchema })
  list(@CurrentUser() user: GuardianUser) {
    return this.familias.listChildren(user.familyId);
  }

  @Post('criancas')
  @ApiRoute({
    summary: 'Cadastra uma criança (com preferências padrão)',
    status: 201,
    response: childResponseSchema,
    errors: [400],
  })
  create(
    @CurrentUser() user: GuardianUser,
    @Body({ schema: createChildSchema }) body: CreateChildInput,
  ) {
    return this.familias.createChild(user.familyId, user.id, body);
  }

  @Get('criancas/:id')
  @ApiRoute({
    summary: 'Uma criança',
    response: childResponseSchema,
    errors: [400, 404],
  })
  get(@CurrentUser() user: GuardianUser, @Param('id', idParam) id: string) {
    return this.familias.getChild(user.familyId, id);
  }

  @Patch('criancas/:id')
  @ApiRoute({
    summary: 'Altera os dados de uma criança',
    response: childResponseSchema,
    errors: [400, 404],
  })
  update(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
    @Body({ schema: updateChildSchema }) body: UpdateChildInput,
  ) {
    return this.familias.updateChild(user.familyId, id, body);
  }

  @Delete('criancas/:id')
  @ApiRoute({
    summary: 'Remove a criança e tudo dela (tarefas, pontos, agenda)',
    status: 204,
    errors: [400, 404],
  })
  remove(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
  ): Promise<void> {
    return this.familias.deleteChild(user.familyId, user.id, id);
  }
}
