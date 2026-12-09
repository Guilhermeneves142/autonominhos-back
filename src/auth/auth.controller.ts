import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AuthService, type Session } from './auth.service.js';
import {
  refreshSchema,
  signInSchema,
  signUpSchema,
  type RefreshInput,
  type SignInInput,
  type SignUpInput,
} from './auth.schemas.js';
import type { AuthUser } from './auth.types.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('cadastro')
  @ApiCreatedResponse({ description: 'Família e responsável criados; já devolve a sessão' })
  @ApiConflictResponse({ description: 'Já existe uma conta com esse e-mail' })
  signUp(@Body({ schema: signUpSchema }) body: SignUpInput): Promise<Session> {
    return this.auth.signUp(body);
  }

  /** Entrar não cria nada: 200, não 201. */
  @Public()
  @Post('entrar')
  @HttpCode(200)
  @ApiOkResponse({ description: 'Sessão: usuário, token de acesso e refresh token' })
  @ApiUnauthorizedResponse({ description: 'E-mail ou senha incorretos' })
  signIn(@Body({ schema: signInSchema }) body: SignInInput): Promise<Session> {
    return this.auth.signIn(body);
  }

  @Public()
  @Post('renovar')
  @HttpCode(200)
  @ApiOkResponse({ description: 'Novo par de tokens (o refresh token antigo deixa de valer)' })
  @ApiUnauthorizedResponse({ description: 'Refresh token inválido, vencido ou já usado' })
  refresh(@Body({ schema: refreshSchema }) body: RefreshInput) {
    return this.auth.refresh(body.refreshToken);
  }

  @Public()
  @Post('sair')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Sessão deste aparelho encerrada' })
  signOut(@Body({ schema: refreshSchema }) body: RefreshInput): Promise<void> {
    return this.auth.signOut(body.refreshToken);
  }

  @Get('eu')
  @ApiBearerAuth()
  @ApiOkResponse({ description: 'Responsável logado' })
  @ApiUnauthorizedResponse({ description: 'Sem token ou token inválido' })
  me(@CurrentUser() user: AuthUser): AuthUser {
    return user;
  }
}
