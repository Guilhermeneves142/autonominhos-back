import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AuthenticationModule } from '@nestjs/authentication';
import type { Env } from '../config/env.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuth } from './jwt-auth.provider.js';
import { PrismaRefreshTokenStore } from './prisma-refresh-token.store.js';
import { RolesInterceptor } from './roles.js';

/**
 * Login por e-mail e senha com JWT de acesso (curto) + refresh token com rotação.
 * O AuthenticationModule registra um guard global: toda rota exige login, salvo @Public().
 * O RolesInterceptor confere o papel: sem @Roles(), só responsável.
 */
@Module({
  imports: [
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        accessToken: {
          key: config.get('JWT_SECRET', { infer: true }),
          ttl: '15m',
        },
        refreshToken: { ttl: '30d', absoluteTtl: '90d' },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtAuth,
    PrismaRefreshTokenStore,
    { provide: APP_INTERCEPTOR, useClass: RolesInterceptor },
  ],
  exports: [AuthService],
})
export class AuthModule {}
