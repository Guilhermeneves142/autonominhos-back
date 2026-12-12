import { Module } from '@nestjs/common';
import { LedgerService } from './ledger.service.js';

/**
 * Pontos (módulo 3). Por enquanto só o extrato compartilhado (LedgerService);
 * extrato paginado, saldo, experiências, trocas e bônus entram aqui.
 */
@Module({
  providers: [LedgerService],
  exports: [LedgerService],
})
export class PointsModule {}
