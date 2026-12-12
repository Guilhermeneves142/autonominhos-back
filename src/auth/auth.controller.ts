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
  @Post('cadastro')
  @ApiRoute({
    summary: 'Cria a família e o primeiro responsável; já devolve os tokens',
    description:
      'Os dados do usuário não vêm aqui: chame GET /auth/eu com o token de acesso.',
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

  /** Entrar não cria nada: 200, não 201. */
  @Public()
  @Post('entrar')
  @ApiRoute({
    summary: 'Login do responsável por e-mail e senha',
    description:
      'Devolve só os tokens. O JWT de acesso carrega o id do usuário (`sub`) e o papel (`role`); ' +
      'nome, e-mail e família vêm de GET /auth/eu.',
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
  @Post('renovar')
  @ApiRoute({
    summary: 'Troca o refresh token por um par novo (o antigo deixa de valer)',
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
  @Post('sair')
  @ApiRoute({
    summary: 'Encerra a sessão deste aparelho',
    status: 204,
    errors: [400],
    public: true,
  })
  signOut(@Body({ schema: refreshSchema }) body: RefreshInput): Promise<void> {
    return this.auth.signOut(body.refreshToken);
  }

  @Get('eu')
  @Roles('responsavel', 'crianca')
  @ApiBearerAuth()
  @ApiRoute({
    summary: 'Dados de quem está logado (responsável ou criança)',
    description:
      'O "user info": chame logo depois de entrar, cadastrar ou parear o aparelho.',
    response: authUserSchema,
  })
  me(@CurrentUser() user: AuthUser) {
    return toAuthUserResponse(user);
  }
}
