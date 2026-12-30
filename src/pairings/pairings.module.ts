import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AttemptLimiter } from './attempt-limiter.js';
import { PairingsController } from './pairings.controller.js';
import { PairingsService } from './pairings.service.js';

/** Pareamento do aparelho da criança (ADR-0005). */
@Module({
  imports: [AuthModule],
  controllers: [PairingsController],
  providers: [PairingsService, AttemptLimiter],
})
export class PairingsModule {}
