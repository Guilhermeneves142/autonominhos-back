import { z } from 'zod';
import { pageSchema } from '../common/http/pagination.js';
import { instantSchema, uuidSchema } from '../common/http/schemas.js';
import type { Prisma } from '../generated/prisma/client.js';

export const notificationKindSchema = z.enum([
  'help',
  'submitted',
  'redemption',
  'school',
  'achievement',
  'summary',
  'invite',
]);

/** Espelha `AppNotification` do @app/domain. */
export const notificationResponseSchema = z
  .object({
    id: uuidSchema,
    kind: notificationKindSchema,
    title: z.string(),
    body: z.string(),
    at: instantSchema,
    read: z.boolean(),
    childId: uuidSchema.nullable(),
    /** Ocorrência, troca ou compromisso ligado ao aviso. */
    refId: uuidSchema.nullable(),
  })
  .meta({ id: 'Notification' });
export type NotificationResponse = z.infer<typeof notificationResponseSchema>;

export const notificationPageSchema = pageSchema(
  notificationResponseSchema,
  'NotificationPage',
);

export const unreadCountSchema = z
  .object({ count: z.number().int() })
  .meta({ id: 'UnreadCount' });

export const notificationSelect = {
  id: true,
  kind: true,
  title: true,
  body: true,
  childId: true,
  refId: true,
  readAt: true,
  createdAt: true,
} as const satisfies Prisma.NotificationSelect;
type Row = Prisma.NotificationGetPayload<{ select: typeof notificationSelect }>;

export function toNotificationResponse(row: Row): NotificationResponse {
  const { createdAt, readAt, ...fields } = row;
  return { ...fields, at: createdAt.toISOString(), read: readAt !== null };
}
