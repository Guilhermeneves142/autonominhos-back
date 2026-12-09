import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import {
  createChildSchema,
  idSchema,
  updateChildSchema,
  type CreateChildInput,
  type UpdateChildInput,
} from './familias.schemas.js';
import { FamiliasService } from './familias.service.js';

@ApiTags('familias')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Sem token ou token inválido' })
@Controller()
export class FamiliasController {
  constructor(private readonly familias: FamiliasService) {}

  @Get('familia')
  @ApiOkResponse({ description: 'A família do responsável logado, com responsáveis e crianças' })
  getFamily(@CurrentUser('familyId') familyId: AuthUser['familyId']) {
    return this.familias.getFamily(familyId);
  }

  @Get('criancas')
  @ApiOkResponse({ description: 'Crianças da família' })
  list(@CurrentUser('familyId') familyId: AuthUser['familyId']) {
    return this.familias.listChildren(familyId);
  }

  @Post('criancas')
  @ApiCreatedResponse({ description: 'Criança criada (com preferências padrão)' })
  create(
    @CurrentUser('familyId') familyId: AuthUser['familyId'],
    @Body({ schema: createChildSchema }) body: CreateChildInput,
  ) {
    return this.familias.createChild(familyId, body);
  }

  @Get('criancas/:id')
  @ApiOkResponse({ description: 'Criança' })
  @ApiNotFoundResponse({ description: 'Não existe, ou é de outra família' })
  get(
    @CurrentUser('familyId') familyId: AuthUser['familyId'],
    @Param('id', { schema: idSchema }) id: string,
  ) {
    return this.familias.getChild(familyId, id);
  }

  @Patch('criancas/:id')
  @ApiOkResponse({ description: 'Criança atualizada' })
  @ApiNotFoundResponse({ description: 'Não existe, ou é de outra família' })
  update(
    @CurrentUser('familyId') familyId: AuthUser['familyId'],
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: updateChildSchema }) body: UpdateChildInput,
  ) {
    return this.familias.updateChild(familyId, id, body);
  }

  @Delete('criancas/:id')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Criança removida' })
  @ApiNotFoundResponse({ description: 'Não existe, ou é de outra família' })
  remove(
    @CurrentUser('familyId') familyId: AuthUser['familyId'],
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<void> {
    return this.familias.deleteChild(familyId, id);
  }
}
