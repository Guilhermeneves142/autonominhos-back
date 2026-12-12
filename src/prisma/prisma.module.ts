import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

/** Shared infrastructure: global, like the ConfigModule. */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
