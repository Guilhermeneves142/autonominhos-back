import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { InvitesController } from './invites.controller.js';
import { InvitesService } from './invites.service.js';

/** Convite de outro responsável (P05). */
@Module({
  imports: [AuthModule, NotificationsModule],
  controllers: [InvitesController],
  providers: [InvitesService],
})
export class InvitesModule {}
