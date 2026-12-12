import { Body, Controller, Get, Post } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ApiRoute } from '../common/http/api-route.decorator.js';
import {
  authUserSchema,
  toAuthUserResponse,
  tokenPairSchema,
  type TokenPairResponse,
} from './auth.responses.js';
import {
  refreshSchema,
  signInSchema,
  signUpSchema,
  type RefreshInput,
  type SignInInput,
  type SignUpInput,
} from './auth.schemas.js';
import { AuthService } from './auth.service.js';
import type { AuthUser } from './auth.types.js';
import { Roles } from './roles.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('sign-up')
  @ApiRoute({
    summary:
      'Creates the family and the first guardian; returns the tokens right away',
    description:
      'User data does not come back here: call GET /auth/me with the access token.',
    status: 201,
    response: tokenPairSchema,
    errors: [400, 409],
    public: true,
  })
  signUp(
    @Body({ schema: signUpSchema }) body: SignUpInput,
  ): Promise<TokenPairResponse> {
    return this.auth.signUp(body);
  }

  /** Signing in creates nothing: 200, not 201. */
  @Public()
  @Post('sign-in')
  @ApiRoute({
    summary: 'Guardian sign-in with e-mail and password',
    description:
      'Returns only the tokens. The access JWT carries the user id (`sub`) and the role (`role`); ' +
      'name, e-mail and family come from GET /auth/me.',
    status: 200,
    response: tokenPairSchema,
    errors: [400, 401],
    public: true,
  })
  signIn(
    @Body({ schema: signInSchema }) body: SignInInput,
  ): Promise<TokenPairResponse> {
    return this.auth.signIn(body);
  }

  @Public()
  @Post('refresh')
  @ApiRoute({
    summary:
      'Exchanges the refresh token for a new pair (the old one stops working)',
    status: 200,
    response: tokenPairSchema,
    errors: [400, 401],
    public: true,
  })
  refresh(
    @Body({ schema: refreshSchema }) body: RefreshInput,
  ): Promise<TokenPairResponse> {
    return this.auth.refresh(body.refreshToken);
  }

  @Public()
  @Post('sign-out')
  @ApiRoute({
    summary: "Ends this device's session",
    status: 204,
    errors: [400],
    public: true,
  })
  signOut(@Body({ schema: refreshSchema }) body: RefreshInput): Promise<void> {
    return this.auth.signOut(body.refreshToken);
  }

  @Get('me')
  @Roles('guardian', 'child')
  @ApiBearerAuth()
  @ApiRoute({
    summary: 'Data of whoever is signed in (guardian or child)',
    description:
      'The "user info": call it right after signing in, signing up or pairing the device.',
    response: authUserSchema,
  })
  me(@CurrentUser() user: AuthUser) {
    return toAuthUserResponse(user);
  }
}
