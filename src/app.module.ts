import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module.js';
import { TimeModule } from './common/time/time.module.js';
import { envSchema } from './config/env.js';
import { FamiliasModule } from './familias/familias.module.js';
import { HealthModule } from './health/health.module.js';
import { PontosModule } from './pontos/pontos.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    PrismaModule,
    TimeModule,
    AuthModule,
    FamiliasModule,
    PontosModule,
    HealthModule,
    // módulos de feature (auth, familias, tarefas, pontos...) entram aqui
  ],
})
export class AppModule {}
