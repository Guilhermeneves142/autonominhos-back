import { z } from 'zod';
import { atLeastOneField } from '../common/http/schemas.js';

/** Os avisos que o responsável escolhe receber. Os demais (loja, conquistas, família) sempre chegam. */
export const notificationPreferencesFields = z.object({
  /** Resumo diário às 20h. */
  summary: z.boolean(),
  /** Pedidos de ajuda, na hora. */
  help: z.boolean(),
  /** Provas, entregas e novidades da FIAP School. */
  school: z.boolean(),
  /** Cada tarefa enviada para confirmação. */
  submitted: z.boolean(),
});

export const notificationPreferencesResponseSchema =
  notificationPreferencesFields.meta({ id: 'NotificationPreferences' });
export type NotificationPreferencesResponse = z.infer<
  typeof notificationPreferencesResponseSchema
>;

export const updateNotificationPreferencesSchema = atLeastOneField(
  notificationPreferencesFields,
).meta({ id: 'UpdateNotificationPreferences' });
export type UpdateNotificationPreferencesInput = z.infer<
  typeof updateNotificationPreferencesSchema
>;

/** Valores de quem ainda não mexeu nas escolhas. */
export const defaultNotificationPreferences: NotificationPreferencesResponse = {
  summary: true,
  help: true,
  school: true,
  submitted: true,
};

export const notificationPreferencesSelect = {
  summary: true,
  help: true,
  school: true,
  submitted: true,
} as const;
