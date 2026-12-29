import { Body, Controller, Delete, Get, Ip, Param, Post } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { tokenPairSchema } from '../auth/auth.responses.js';
import type { GuardianUser } from '../auth/auth.types.js';
import { ApiRoute } from '../common/http/api-route.decorator.js';
import { idParam } from '../common/http/schemas.js';
import {
  pairedDeviceListSchema,
  pairingCodeSchema,
} from './pairings.responses.js';
import {
  claimPairingSchema,
  createPairingSchema,
  type ClaimPairingInput,
  type CreatePairingInput,
} from './pairings.schemas.js';
import { PairingsService } from './pairings.service.js';

@ApiTags('device-pairings')
@Controller('device-pairings')
export class PairingsController {
  constructor(private readonly pairings: PairingsService) {}

  @Get()
  @ApiBearerAuth()
  @ApiRoute({
    summary: "The devices paired with the family's children",
    response: pairedDeviceListSchema,
  })
  list(@CurrentUser() user: GuardianUser) {
    return this.pairings.list(user);
  }

  @Post()
  @ApiBearerAuth()
  @ApiRoute({
    summary: "Generates the 6-digit code that pairs a child's device",
    description:
      'Single use, valid for 10 minutes. A new code for the same child replaces the previous one.',
    status: 201,
    response: pairingCodeSchema,
    errors: [400, 404],
  })
  create(
    @CurrentUser() user: GuardianUser,
    @Body({ schema: createPairingSchema }) body: CreatePairingInput,
  ) {
    return this.pairings.create(user, body.childId);
  }

  @Public()
  @Post('claim')
  @ApiRoute({
    summary: "The child's device exchanges the code for its own session",
    description:
      'Returns only the tokens; call GET /auth/me next. Too many wrong codes from the same address = 429.',
    status: 200,
    response: tokenPairSchema,
    errors: [400, 404, 429],
    public: true,
  })
  claim(
    @Body({ schema: claimPairingSchema }) body: ClaimPairingInput,
    @Ip() address: string,
  ) {
    return this.pairings.claim(body, address);
  }

  @Delete(':id')
  @ApiBearerAuth()
  @ApiRoute({
    summary: "Disconnects a paired device; the child's session ends right away",
    status: 204,
    errors: [400, 404],
  })
  revoke(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
  ): Promise<void> {
    return this.pairings.revoke(user, id);
  }
}
