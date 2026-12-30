import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { CompletionService } from './completion.service.js';
import { LedgerService } from './ledger.service.js';
import { PointsController } from './points.controller.js';
import { PointsService } from './points.service.js';

/**
 * Pontos: saldo, extrato e bônus. Exporta o LedgerService (trocas) e o
 * CompletionService (o que acontece quando uma tarefa é concluída).
 */
@Module({
  imports: [NotificationsModule],
  controllers: [PointsController],
  providers: [LedgerService, CompletionService, PointsService],
  exports: [LedgerService, CompletionService],
})
export class PointsModule {}
