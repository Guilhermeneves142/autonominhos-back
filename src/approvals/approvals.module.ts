import { Module } from '@nestjs/common';
import { PointsModule } from '../points/points.module.js';
import { ApprovalsController } from './approvals.controller.js';
import { ApprovalsService } from './approvals.service.js';

/** Fila de confirmação: aprovar em 1 toque ou em lote, devolver com recado, histórico. */
@Module({
  imports: [PointsModule],
  controllers: [ApprovalsController],
  providers: [ApprovalsService],
})
export class ApprovalsModule {}
