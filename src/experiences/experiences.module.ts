import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PointsModule } from '../points/points.module.js';
import {
  ExperiencesController,
  RedemptionsController,
} from './experiences.controller.js';
import { ExperiencesService } from './experiences.service.js';
import { RedemptionsService } from './redemptions.service.js';

/** Loja de experiências (P04, C06): catálogo, ideias da criança e trocas de pontos. */
@Module({
  imports: [NotificationsModule, PointsModule],
  controllers: [ExperiencesController, RedemptionsController],
  providers: [ExperiencesService, RedemptionsService],
})
export class ExperiencesModule {}
