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
} from './families.schemas.js';
import {
  childListSchema,
  childResponseSchema,
  familyResponseSchema,
} from './families.responses.js';
import { FamiliesService } from './families.service.js';

/** No @Roles: guardians only (a child does not see the CRUD, ADR-0005). */
@ApiTags('families')
@ApiBearerAuth()
@Controller()
export class FamiliesController {
  constructor(private readonly families: FamiliesService) {}

  @Get('family')
  @ApiRoute({
    summary: "The signed-in user's family, with guardians and children",
    response: familyResponseSchema,
  })
  getFamily(@CurrentUser() user: GuardianUser) {
    return this.families.getFamily(user.familyId);
  }

  @Patch('family')
  @ApiRoute({
    summary: "Changes the family's name or time zone",
    response: familyResponseSchema,
    errors: [400],
  })
  updateFamily(
    @CurrentUser() user: GuardianUser,
    @Body({ schema: updateFamilySchema }) body: UpdateFamilyInput,
  ) {
    return this.families.updateFamily(user.familyId, user.id, body);
  }

  @Get('children')
  @ApiRoute({ summary: "The family's children", response: childListSchema })
  list(@CurrentUser() user: GuardianUser) {
    return this.families.listChildren(user.familyId);
  }

  @Post('children')
  @ApiRoute({
    summary: 'Registers a child (with default preferences)',
    status: 201,
    response: childResponseSchema,
    errors: [400],
  })
  create(
    @CurrentUser() user: GuardianUser,
    @Body({ schema: createChildSchema }) body: CreateChildInput,
  ) {
    return this.families.createChild(user.familyId, user.id, body);
  }

  @Get('children/:id')
  @ApiRoute({
    summary: 'One child',
    response: childResponseSchema,
    errors: [400, 404],
  })
  get(@CurrentUser() user: GuardianUser, @Param('id', idParam) id: string) {
    return this.families.getChild(user.familyId, id);
  }

  @Patch('children/:id')
  @ApiRoute({
    summary: "Changes a child's data",
    response: childResponseSchema,
    errors: [400, 404],
  })
  update(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
    @Body({ schema: updateChildSchema }) body: UpdateChildInput,
  ) {
    return this.families.updateChild(user.familyId, id, body);
  }

  @Delete('children/:id')
  @ApiRoute({
    summary:
      'Removes the child and everything of theirs (tasks, points, agenda)',
    status: 204,
    errors: [400, 404],
  })
  remove(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
  ): Promise<void> {
    return this.families.deleteChild(user.familyId, user.id, id);
  }
}
