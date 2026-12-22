import { Module } from '@nestjs/common';
import { StudyPlansModule } from '../school-events/study-plans.module.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

/** Avisos (P08, ADR-0012). Exporta o service para os módulos que geram avisos. */
@Module({
  imports: [StudyPlansModule],
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
