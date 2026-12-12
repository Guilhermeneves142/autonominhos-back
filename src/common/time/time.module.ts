import { Global, Module } from '@nestjs/common';
import { Clock } from './clock.js';

/** Infraestrutura (como o PrismaModule): global, um relógio só. */
@Global()
@Module({ providers: [Clock], exports: [Clock] })
export class TimeModule {}
