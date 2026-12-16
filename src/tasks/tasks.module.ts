import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PointsModule } from '../points/points.module.js';
import { OccurrencesController } from './occurrences.controller.js';
import { OccurrencesService } from './occurrences.service.js';
import { ChoiceGroupsController, TasksController } from './tasks.controller.js';
import { TasksService } from './tasks.service.js';

/**
 * Tasks: templates (P03), "Eu escolho" blocks (R6), occurrences and state machine.
 * REFERENCE MODULE: copy the structure from here (CLAUDE.md, "How to create a module").
 * Exports OccurrencesService for approvals (approve/send back) and the daily summary (sync).
 */
@Module({
  imports: [PointsModule, NotificationsModule],
  controllers: [TasksController, ChoiceGroupsController, OccurrencesController],
  providers: [TasksService, OccurrencesService],
  exports: [OccurrencesService],
})
export class TasksModule {}
