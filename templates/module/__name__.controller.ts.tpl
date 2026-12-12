import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { GuardianUser } from '../auth/auth.types.js';
import { ApiRoute } from '../common/http/api-route.decorator.js';
import { idParam } from '../common/http/schemas.js';
import { __resource__ListSchema, __resource__ResponseSchema } from './__name__.responses.js';
import {
  create__Resource__Schema,
  update__Resource__Schema,
  type Create__Resource__Input,
  type Update__Resource__Input,
} from './__name__.schemas.js';
import { __Name__Service } from './__name__.service.js';

/**
 * Thin controller: validates (Zod), calls the service, returns. Every route carries @ApiRoute.
 * No @Roles: guardians only. A child's route: @Roles('guardian', 'child') or @Roles('child').
 */
@ApiTags('__name__')
@ApiBearerAuth()
@Controller('__name__')
export class __Name__Controller {
  constructor(private readonly service: __Name__Service) {}

  @Get()
  @ApiRoute({ summary: 'TODO(module): Lists ...', response: __resource__ListSchema })
  list(@CurrentUser() user: GuardianUser) {
    return this.service.list(user);
  }

  @Post()
  @ApiRoute({ summary: 'TODO(module): Creates ...', status: 201, response: __resource__ResponseSchema, errors: [400, 422] })
  create(@CurrentUser() user: GuardianUser, @Body({ schema: create__Resource__Schema }) body: Create__Resource__Input) {
    return this.service.create(user, body);
  }

  @Get(':id')
  @ApiRoute({ summary: 'TODO(module): One ...', response: __resource__ResponseSchema, errors: [400, 404] })
  get(@CurrentUser() user: GuardianUser, @Param('id', idParam) id: string) {
    return this.service.get(user, id);
  }

  @Patch(':id')
  @ApiRoute({ summary: 'TODO(module): Changes ...', response: __resource__ResponseSchema, errors: [400, 404] })
  update(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
    @Body({ schema: update__Resource__Schema }) body: Update__Resource__Input,
  ) {
    return this.service.update(user, id, body);
  }

  @Delete(':id')
  @ApiRoute({ summary: 'TODO(module): Removes ...', status: 204, errors: [400, 404] })
  remove(@CurrentUser() user: GuardianUser, @Param('id', idParam) id: string): Promise<void> {
    return this.service.remove(user, id);
  }
}
