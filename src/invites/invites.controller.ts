import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { tokenPairSchema } from '../auth/auth.responses.js';
import type { GuardianUser } from '../auth/auth.types.js';
import { ApiRoute } from '../common/http/api-route.decorator.js';
import { idParam } from '../common/http/schemas.js';
import {
  createdInviteSchema,
  inviteListSchema,
  invitePreviewSchema,
} from './invites.responses.js';
import {
  acceptInviteSchema,
  createInviteSchema,
  lookupInviteSchema,
  type AcceptInviteInput,
  type CreateInviteInput,
  type LookupInviteInput,
} from './invites.schemas.js';
import { InvitesService } from './invites.service.js';

@ApiTags('invites')
@Controller('invites')
export class InvitesController {
  constructor(private readonly invites: InvitesService) {}

  @Get()
  @ApiBearerAuth()
  @ApiRoute({
    summary: "The family's pending invites",
    response: inviteListSchema,
  })
  list(@CurrentUser() user: GuardianUser) {
    return this.invites.list(user);
  }

  @Post()
  @ApiBearerAuth()
  @ApiRoute({
    summary: 'Invites another guardian; the token comes back only here',
    description:
      'No e-mail is sent: share the link that carries the token. Inviting the same e-mail again replaces the previous invite.',
    status: 201,
    response: createdInviteSchema,
    errors: [400, 409],
  })
  create(
    @CurrentUser() user: GuardianUser,
    @Body({ schema: createInviteSchema }) body: CreateInviteInput,
  ) {
    return this.invites.create(user, body);
  }

  @Delete(':id')
  @ApiBearerAuth()
  @ApiRoute({
    summary: 'Cancels a pending invite',
    status: 204,
    errors: [400, 404],
  })
  revoke(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
  ): Promise<void> {
    return this.invites.revoke(user, id);
  }

  @Public()
  @Post('lookup')
  @ApiRoute({
    summary: 'What the invited person sees before accepting',
    status: 200,
    response: invitePreviewSchema,
    errors: [400, 404],
    public: true,
  })
  lookup(@Body({ schema: lookupInviteSchema }) body: LookupInviteInput) {
    return this.invites.lookup(body.token);
  }

  @Public()
  @Post('accept')
  @ApiRoute({
    summary: "Creates the guardian in the invite's family; returns the tokens",
    status: 201,
    response: tokenPairSchema,
    errors: [400, 404, 409],
    public: true,
  })
  accept(@Body({ schema: acceptInviteSchema }) body: AcceptInviteInput) {
    return this.invites.accept(body);
  }
}
