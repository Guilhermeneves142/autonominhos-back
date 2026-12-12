import { Module } from '@nestjs/common';
import { LedgerService } from './ledger.service.js';

/**
 * Points (module 3). For now only the shared ledger (LedgerService);
 * the paginated ledger, balance, experiences, redemptions and bonuses go here.
 */
@Module({
  providers: [LedgerService],
  exports: [LedgerService],
})
export class PointsModule {}
