import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

/** Infraestrutura compartilhada: global, como o ConfigModule. */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
