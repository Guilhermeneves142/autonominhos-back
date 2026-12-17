import { Injectable } from '@nestjs/common';
import type { GuardianUser } from '../auth/auth.types.js';
import type { Db } from '../common/db/tx.js';
import { AppError } from '../common/errors/app-error.js';
import {
  cursorWhere,
  toPage,
  type Page,
  type PageQuery,
} from '../common/http/pagination.js';
import {
  addDays,
  daysBetween,
  fromDbDate,
  toDbDate,
} from '../common/time/civil-date.js';
import { Clock } from '../common/time/clock.js';
import { familyToday } from '../common/time/family-today.js';
import type { NotificationKind } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  defaultNotificationPreferences,
  notificationPreferencesSelect,
  type NotificationPreferencesResponse,
  type UpdateNotificationPreferencesInput,
} from './notification-preferences.schemas.js';
import {
  notificationSelect,
  toNotificationResponse,
  type NotificationResponse,
} from './notifications.responses.js';

export interface NotifyInput {
  familyId: string;
  kind: NotificationKind;
  title: string;
  body: string;
  childId?: string;
  /** Registro ligado ao aviso, para o app navegar. */
  refId?: string;
  /** Com a mesma chave, cada responsável recebe o aviso uma vez só. */
  dedupeKey?: string;
}

/** Provas e entregas viram lembrete a partir de 2 dias antes. */
export const REMINDER_DAYS = 2;
const WHEN = ['é hoje', 'é amanhã', 'em 2 dias'];

/** Tipos de aviso que o responsável pode desligar; os outros sempre chegam. */
const SWITCHABLE: Partial<
  Record<NotificationKind, keyof NotificationPreferencesResponse>
> = {
  summary: 'summary',
  help: 'help',
  school: 'school',
  submitted: 'submitted',
};

/** Avisos dos responsáveis (P08, ADR-0012). A criança não recebe. */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  /**
   * Avisa todos os responsáveis da família. É o ponto de entrada dos outros módulos:
   * passe o `tx` da ação, para o aviso só existir se ela der certo.
   */
  async notify(db: Db, input: NotifyInput): Promise<void> {
    const guardians = await db.guardian.findMany({
      where: { familyId: input.familyId },
      select: {
        id: true,
        notificationPreferences: { select: notificationPreferencesSelect },
      },
    });
    const switchable = SWITCHABLE[input.kind];
    const recipients = guardians.filter(
      (g) =>
        !switchable ||
        (g.notificationPreferences ?? defaultNotificationPreferences)[
          switchable
        ],
    );
    if (recipients.length === 0) return;
    const createdAt = this.clock.now();
    await db.notification.createMany({
      data: recipients.map((g) => ({
        ...input,
        recipientGuardianId: g.id,
        createdAt,
      })),
      skipDuplicates: true,
    });
  }

  async getPreferences(
    user: GuardianUser,
  ): Promise<NotificationPreferencesResponse> {
    const row = await this.prisma.notificationPreferences.findUnique({
      where: { guardianId: user.id },
      select: notificationPreferencesSelect,
    });
    return row ?? defaultNotificationPreferences;
  }

  async updatePreferences(
    user: GuardianUser,
    input: UpdateNotificationPreferencesInput,
  ): Promise<NotificationPreferencesResponse> {
    return this.prisma.notificationPreferences.upsert({
      where: { guardianId: user.id },
      create: { guardianId: user.id, ...input },
      update: input,
      select: notificationPreferencesSelect,
    });
  }

  async list(
    user: GuardianUser,
    page: PageQuery,
  ): Promise<Page<NotificationResponse>> {
    await this.remindUpcoming(user.familyId);
    const rows = await this.prisma.notification.findMany({
      where: { ...own(user), ...cursorWhere(page) },
      select: notificationSelect,
      orderBy: { id: 'desc' },
      take: page.limit + 1,
    });
    return toPage(rows, page.limit, toNotificationResponse);
  }

  async unreadCount(user: GuardianUser): Promise<{ count: number }> {
    await this.remindUpcoming(user.familyId);
    const count = await this.prisma.notification.count({
      where: { ...own(user), readAt: null },
    });
    return { count };
  }

  /** Repetir não muda o horário da primeira leitura. */
  async markRead(
    user: GuardianUser,
    id: string,
  ): Promise<NotificationResponse> {
    await this.prisma.notification.updateMany({
      where: { id, ...own(user), readAt: null },
      data: { readAt: this.clock.now() },
    });
    const row = await this.prisma.notification.findFirst({
      where: { id, ...own(user) },
      select: notificationSelect,
    });
    if (!row) throw AppError.notFound('Aviso não encontrado.');
    return toNotificationResponse(row);
  }

  async markAllRead(user: GuardianUser): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { ...own(user), readAt: null },
      data: { readAt: this.clock.now() },
    });
  }

  /**
   * Não há agendador: os lembretes nascem quando alguém olha os avisos
   * (como as ocorrências, ADR-0020). A chave inclui a data: remarcou, avisa de novo.
   */
  private async remindUpcoming(familyId: string): Promise<void> {
    const { today } = await familyToday(this.prisma, this.clock, familyId);
    const events = await this.prisma.schoolEvent.findMany({
      where: {
        familyId,
        kind: { in: ['exam', 'assignment'] },
        date: {
          gte: toDbDate(today),
          lte: toDbDate(addDays(today, REMINDER_DAYS)),
        },
      },
      select: {
        id: true,
        childId: true,
        kind: true,
        title: true,
        date: true,
        child: { select: { name: true } },
      },
    });
    for (const event of events) {
      const date = fromDbDate(event.date);
      await this.notify(this.prisma, {
        familyId,
        childId: event.childId,
        kind: 'school',
        title: `${event.kind === 'exam' ? 'Prova' : 'Entrega'} ${WHEN[daysBetween(today, date)]}`,
        body: `${event.child.name} · ${event.title}`,
        refId: event.id,
        dedupeKey: `upcoming:${event.id}:${date}`,
      });
    }
  }
}

/** Cada responsável só vê os próprios avisos. */
function own(user: GuardianUser) {
  return { familyId: user.familyId, recipientGuardianId: user.id };
}
