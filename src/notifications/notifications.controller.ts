import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { GuardianUser } from '../auth/auth.types.js';
import { ApiRoute } from '../common/http/api-route.decorator.js';
import { pageQuerySchema, type PageQuery } from '../common/http/pagination.js';
import { idParam } from '../common/http/schemas.js';
import {
  notificationPreferencesResponseSchema,
  updateNotificationPreferencesSchema,
  type UpdateNotificationPreferencesInput,
} from './notification-preferences.schemas.js';
import {
  notificationPageSchema,
  notificationResponseSchema,
  unreadCountSchema,
} from './notifications.responses.js';
import { NotificationsService } from './notifications.service.js';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  @ApiRoute({
    summary: "The signed-in guardian's notifications, newest first",
    response: notificationPageSchema,
    errors: [400, 403],
  })
  list(
    @CurrentUser() user: GuardianUser,
    @Query({ schema: pageQuerySchema }) page: PageQuery,
  ) {
    return this.service.list(user, page);
  }

  @Get('unread-count')
  @ApiRoute({
    summary: 'How many notifications are unread',
    response: unreadCountSchema,
    errors: [403],
  })
  unreadCount(@CurrentUser() user: GuardianUser) {
    return this.service.unreadCount(user);
  }

  @Get('preferences')
  @ApiRoute({
    summary: 'Which kinds of notification the signed-in guardian wants',
    response: notificationPreferencesResponseSchema,
    errors: [403],
  })
  getPreferences(@CurrentUser() user: GuardianUser) {
    return this.service.getPreferences(user);
  }

  @Patch('preferences')
  @ApiRoute({
    summary:
      'Turns notification kinds on or off (summary, help, school, submitted)',
    response: notificationPreferencesResponseSchema,
    errors: [400, 403],
  })
  updatePreferences(
    @CurrentUser() user: GuardianUser,
    @Body({ schema: updateNotificationPreferencesSchema })
    body: UpdateNotificationPreferencesInput,
  ) {
    return this.service.updatePreferences(user, body);
  }

  @Post('read-all')
  @ApiRoute({ summary: 'Marks all as read', status: 204, errors: [403] })
  markAllRead(@CurrentUser() user: GuardianUser): Promise<void> {
    return this.service.markAllRead(user);
  }

  @Post(':id/read')
  @ApiRoute({
    summary: 'Marks one as read',
    status: 200,
    response: notificationResponseSchema,
    errors: [400, 403, 404],
  })
  markRead(
    @CurrentUser() user: GuardianUser,
    @Param('id', idParam) id: string,
  ) {
    return this.service.markRead(user, id);
  }
}
