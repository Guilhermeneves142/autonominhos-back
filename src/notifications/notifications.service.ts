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
  hourIn,
  timeIn,
  toDbDate,
  type CivilDate,
} from '../common/time/civil-date.js';
import { Clock } from '../common/time/clock.js';
import { familyToday } from '../common/time/family-today.js';
import type { NotificationKind } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StudyPlansService } from '../school-events/study-plans.service.js';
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
/** O resumo do dia nasce a partir desta hora, no fuso da família. */
export const SUMMARY_HOUR = 20;
const WHEN = ['é hoje', 'é amanhã', 'em 2 dias'];
/** O resumo cita os compromissos da escola das próximas 48 h (ADR-0012). */
const SUMMARY_SCHOOL_DAYS = 2;
const SUMMARY_WHEN = ['hoje', 'amanhã', 'em 2 dias'];
/** Acima disso, o aviso ficaria comprido demais: o resto vira "e mais N". */
const SUMMARY_MAX_EVENTS = 3;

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
    private readonly studyPlans: StudyPlansService,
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
    await this.refresh(user.familyId);
    const rows = await this.prisma.notification.findMany({
      where: { ...own(user), ...cursorWhere(page) },
      select: notificationSelect,
      orderBy: { id: 'desc' },
      take: page.limit + 1,
    });
    return toPage(rows, page.limit, toNotificationResponse);
  }

  async unreadCount(user: GuardianUser): Promise<{ count: number }> {
    await this.refresh(user.familyId);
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

  /** Não há agendador: os avisos automáticos nascem quando alguém olha (ADR-0020). */
  private async refresh(familyId: string): Promise<void> {
    const { today, timezone, now } = await familyToday(
      this.prisma,
      this.clock,
      familyId,
    );
    await this.studyPlans.endFinished(familyId, today);
    await this.remindUpcoming(familyId, today);
    if (hourIn(timezone, now) >= SUMMARY_HOUR) {
      await this.summarizeDay(familyId, today, timeIn(timezone, now));
    }
  }

  /**
   * Lembretes de prova e entrega. A chave inclui a data: remarcou, avisa de novo.
   */
  private async remindUpcoming(
    familyId: string,
    today: CivilDate,
  ): Promise<void> {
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

  /**
   * Resumo do dia, a partir das 20h: um aviso por dia para a família, sem cobrança
   * (ADR-0010). Sem tarefa no dia e sem compromisso da escola por perto, não há resumo.
   */
  private async summarizeDay(
    familyId: string,
    today: CivilDate,
    time: string,
  ): Promise<void> {
    const parts = [
      await this.summarizeTasks(familyId, today),
      await this.summarizeSchool(familyId, today, time),
    ].filter((part) => part !== null);
    if (parts.length === 0) return;
    await this.notify(this.prisma, {
      familyId,
      kind: 'summary',
      title: 'Resumo do dia',
      body: parts.join(' · '),
      dedupeKey: `summary:${today}`,
    });
  }

  private async summarizeTasks(
    familyId: string,
    today: CivilDate,
  ): Promise<string | null> {
    const rows = await this.prisma.taskOccurrence.groupBy({
      by: ['childId', 'status'],
      where: { familyId, date: toDbDate(today) },
      _count: { _all: true },
    });
    if (rows.length === 0) return null;
    const children = await this.prisma.child.findMany({
      where: { familyId, id: { in: [...new Set(rows.map((r) => r.childId))] } },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
    let waiting = 0;
    const parts = children.map((child) => {
      const own = rows.filter((r) => r.childId === child.id);
      const total = own.reduce((sum, r) => sum + r._count._all, 0);
      const done = count(own, 'completed');
      waiting += count(own, 'submitted');
      return `${child.name} fez ${done} de ${total}`;
    });
    const tail =
      waiting > 0
        ? ` · ${waiting} ${waiting === 1 ? 'aguarda' : 'aguardam'} sua aprovação`
        : '';
    return parts.join(' · ') + tail;
  }

  /** "Na escola: Prova de Inglês (Theo) amanhã às 08:00, …" */
  private async summarizeSchool(
    familyId: string,
    today: CivilDate,
    time: string,
  ): Promise<string | null> {
    const lastDay = addDays(today, SUMMARY_SCHOOL_DAYS);
    const rows = await this.prisma.schoolEvent.findMany({
      where: {
        familyId,
        date: { gte: toDbDate(today), lte: toDbDate(lastDay) },
      },
      select: {
        title: true,
        date: true,
        time: true,
        child: { select: { name: true } },
      },
      orderBy: [
        { date: 'asc' },
        { time: { sort: 'asc', nulls: 'last' } },
        { id: 'asc' },
      ],
    });
    // Exatas 48 h: sai o que já passou hoje e o que é mais tarde no último dia.
    // Sem horário, vale o dia: hoje já está acabando, o último dia ainda conta.
    const events = rows
      .map((e) => ({ ...e, day: fromDbDate(e.date) }))
      .filter((e) =>
        e.day === today ? e.time !== null && e.time >= time : true,
      )
      .filter((e) => (e.day === lastDay ? (e.time ?? '') <= time : true));
    if (events.length === 0) return null;
    const names = events
      .slice(0, SUMMARY_MAX_EVENTS)
      .map(
        (e) =>
          `${e.title} (${e.child.name}) ${SUMMARY_WHEN[daysBetween(today, e.day)]}` +
          (e.time ? ` às ${e.time}` : ''),
      );
    const rest = events.length - names.length;
    return `Na escola: ${names.join(', ')}${rest > 0 ? ` e mais ${rest}` : ''}`;
  }
}

/** Cada responsável só vê os próprios avisos. */
function own(user: GuardianUser) {
  return { familyId: user.familyId, recipientGuardianId: user.id };
}

function count(
  rows: { status: string; _count: { _all: number } }[],
  status: string,
): number {
  return rows
    .filter((r) => r.status === status)
    .reduce((sum, r) => sum + r._count._all, 0);
}
