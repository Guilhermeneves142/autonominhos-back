import { Global, Module } from '@nestjs/common';
import { Clock } from './clock.js';

/** Infrastructure (like PrismaModule): global, a single clock. */
@Global()
@Module({ providers: [Clock], exports: [Clock] })
export class TimeModule {}
