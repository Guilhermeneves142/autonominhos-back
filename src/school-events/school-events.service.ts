import { Injectable } from '@nestjs/common';
import type { AuthUser, GuardianUser } from '../auth/auth.types.js';
import { recordAudit } from '../common/audit/audit.js';
import {
  assertSameChild,
  childScope,
  familyScope,
} from '../common/auth/scope.js';
import type { Db, Tx } from '../common/db/tx.js';
import { AppError } from '../common/errors/app-error.js';
import {
  addDays,
  daysBetween,
  fromDbDate,
  toDbDate,
  type CivilDate,
} from '../common/time/civil-date.js';
import { Clock } from '../common/time/clock.js';
import { familyToday } from '../common/time/family-today.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  SchoolCalendarProvider,
  type SchoolCalendarEntry,
} from './school-calendar.provider.js';
import {
  schoolEventSelect,
  toSchoolEventResponse,
  type SchoolEventResponse,
  type SyncResult,
} from './school-events.responses.js';
import type {
  CreateSchoolEventInput,
  ListSchoolEventsQuery,
  SyncSchoolEventsQuery,
  UpdateSchoolEventInput,
} from './school-events.schemas.js';
import { StudyPlansService } from './study-plans.service.js';

export const MAX_RANGE_DAYS = 62;
const DEFAULT_RANGE_DAYS = 31;
const NOT_FOUND = 'Compromisso não encontrado.';
const NEW_EVENT_TITLE = {
  exam: 'Nova prova na agenda',
  assignment: 'Nova entrega na agenda',
  event: 'Novo evento na agenda',
};
const RESCHEDULED_TITLE = {
  exam: 'Prova remarcada',
  assignment: 'Entrega remarcada',
  event: 'Evento remarcado',
};
const CANCELLED_TITLE = {
  exam: 'Prova cancelada',
  assignment: 'Entrega cancelada',
  event: 'Evento cancelado',
};

const importedSelect = {
  id: true,
  childId: true,
  externalId: true,
  kind: true,
  title: true,
  subject: true,
  date: true,
  time: true,
  studyTaskId: true,
} as const satisfies Prisma.SchoolEventSelect;
type ImportedEvent = Prisma.SchoolEventGetPayload<{
  select: typeof importedSelect;
}>;

/**
 * Agenda escolar (P07). Responsáveis cadastram e sincronizam; a criança só lê a própria.
 * O que vem da FIAP School é somente leitura: a origem é que manda.
 */
@Injectable()
export class SchoolEventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly calendar: SchoolCalendarProvider,
    private readonly notifications: NotificationsService,
    private readonly studyPlans: StudyPlansService,
  ) {}

  async list(
    user: AuthUser,
    query: ListSchoolEventsQuery,
  ): Promise<{ items: SchoolEventResponse[] }> {
    if (query.childId) {
      assertSameChild(user, query.childId);
      await this.assertChild(user.familyId, query.childId);
    }
    const { today } = await familyToday(this.prisma, this.clock, user.familyId);
    // Só com `to` no passado, o intervalo é aquele dia.
    const from =
      query.from ?? (query.to && query.to < today ? query.to : today);
    const to = query.to ?? addDays(from, DEFAULT_RANGE_DAYS - 1);
    if (daysBetween(from, to) >= MAX_RANGE_DAYS) {
      throw AppError.badRequest(
        `Peça no máximo ${MAX_RANGE_DAYS} dias de cada vez.`,
        [
          {
            path: 'to',
            message: `Intervalo maior que ${MAX_RANGE_DAYS} dias`,
          },
        ],
      );
    }
    await this.studyPlans.endFinished(user.familyId, today);
    const rows = await this.prisma.schoolEvent.findMany({
      where: {
        ...(query.childId ? { childId: query.childId } : {}),
        // Depois do filtro: a criança sempre fica presa às próprias linhas.
        ...childScope(user),
        date: { gte: toDbDate(from), lte: toDbDate(to) },
      },
      select: schoolEventSelect,
      orderBy: [
        { date: 'asc' },
        { time: { sort: 'asc', nulls: 'last' } },
        { id: 'asc' },
      ],
    });
    return { items: rows.map(toSchoolEventResponse) };
  }

  async get(user: AuthUser, id: string): Promise<SchoolEventResponse> {
    const row = await this.prisma.schoolEvent.findFirst({
      where: { id, ...childScope(user) },
      select: schoolEventSelect,
    });
    if (!row) throw AppError.notFound(NOT_FOUND);
    return toSchoolEventResponse(row);
  }

  async create(
    user: GuardianUser,
    input: CreateSchoolEventInput,
  ): Promise<SchoolEventResponse> {
    return this.prisma.$transaction(async (tx) => {
      // FK composta (child_id, family_id): criança de outra família vira P2003 → 422.
      const row = await tx.schoolEvent.create({
        data: {
          ...input,
          date: toDbDate(input.date),
          source: 'manual',
          familyId: user.familyId,
        },
        select: schoolEventSelect,
      });
      await this.audit(
        tx,
        user,
        'created',
        `Adicionou "${row.title}" à agenda`,
      );
      return toSchoolEventResponse(row);
    });
  }

  async update(
    user: GuardianUser,
    id: string,
    input: UpdateSchoolEventInput,
  ): Promise<SchoolEventResponse> {
    await this.prisma.$transaction(async (tx) => {
      const current = await this.requireManual(tx, user.familyId, id);
      const { date, ...fields } = input;
      const row = await tx.schoolEvent.update({
        where: { id },
        data: { ...fields, ...(date ? { date: toDbDate(date) } : {}) },
        select: { id: true, title: true, kind: true },
      });
      const moved = !!date && date !== fromDbDate(current.date);
      if (moved) await this.dropReminders(tx, user.familyId, id);
      if (moved || row.kind !== 'exam')
        await this.endPlan(tx, user.familyId, current.studyTaskId);
      await this.audit(tx, user, 'updated', `Alterou "${row.title}" na agenda`);
    });
    return this.get(user, id);
  }

  async remove(user: GuardianUser, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await this.requireManual(tx, user.familyId, id);
      await this.endPlan(tx, user.familyId, current.studyTaskId);
      await tx.schoolEvent.delete({ where: { id } });
      // Avisos sobre um compromisso que não existe mais só confundem.
      await tx.notification.deleteMany({
        where: { familyId: user.familyId, refId: id },
      });
      await this.audit(
        tx,
        user,
        'deleted',
        `Apagou "${current.title}" da agenda`,
      );
    });
  }

  async createStudyPlan(
    user: GuardianUser,
    id: string,
  ): Promise<SchoolEventResponse> {
    await this.studyPlans.create(user, id);
    return this.get(user, id);
  }

  /**
   * Traz o que é novo, remarca o que mudou e tira o que a escola cancelou.
   * Repetir não duplica: a chave é (criança, origem, id externo).
   */
  async sync(
    user: GuardianUser,
    query: SyncSchoolEventsQuery,
  ): Promise<SyncResult> {
    if (query.childId) await this.assertChild(user.familyId, query.childId);
    const children = await this.prisma.child.findMany({
      where: {
        ...familyScope(user),
        ...(query.childId ? { id: query.childId } : {}),
      },
      select: { id: true, name: true },
    });
    const { today } = await familyToday(this.prisma, this.clock, user.familyId);
    // Fora da transação: no futuro é uma chamada HTTP à FIAP School.
    const entries = await this.calendar.fetchEvents(
      children.map((c) => c.id),
      today,
    );
    const childName = (id: string) =>
      children.find((c) => c.id === id)?.name ?? '';
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.schoolEvent.findMany({
        where: {
          familyId: user.familyId,
          source: 'fiap',
          childId: { in: children.map((c) => c.id) },
          externalId: { in: entries.map((e) => e.externalId) },
        },
        select: importedSelect,
      });
      const created = await tx.schoolEvent.createManyAndReturn({
        data: entries
          .filter((entry) => !entry.cancelled)
          .map((entry) => ({
            ...schoolFields(entry),
            childId: entry.childId,
            externalId: entry.externalId,
            source: 'fiap' as const,
            familyId: user.familyId,
          })),
        skipDuplicates: true,
        select: { id: true, childId: true, kind: true, title: true },
      });
      for (const event of created) {
        await this.notifications.notify(tx, {
          familyId: user.familyId,
          childId: event.childId,
          kind: 'school',
          title: NEW_EVENT_TITLE[event.kind],
          body: `${childName(event.childId)} · ${event.title}`,
          refId: event.id,
        });
      }

      const result: SyncResult = {
        created: created.length,
        updated: 0,
        cancelled: 0,
      };
      for (const event of existing) {
        const entry = entries.find(
          (e) =>
            e.childId === event.childId && e.externalId === event.externalId,
        );
        if (!entry) continue;
        const name = childName(event.childId);
        if (entry.cancelled) {
          if (await this.cancelImported(tx, user.familyId, event, name, today))
            result.cancelled++;
        } else if (
          await this.updateImported(tx, user.familyId, event, entry, name)
        ) {
          result.updated++;
        }
      }
      if (result.created + result.updated + result.cancelled > 0) {
        await this.audit(
          tx,
          user,
          'synced',
          `Sincronizou a FIAP School (novos: ${result.created}, atualizados: ${result.updated}, cancelados: ${result.cancelled})`,
        );
      }
      return result;
    });
  }

  /** Avisa só quando muda o dia ou a hora: correção de título não precisa de alerta. */
  private async updateImported(
    tx: Tx,
    familyId: string,
    event: ImportedEvent,
    entry: SchoolCalendarEntry,
    childName: string,
  ): Promise<boolean> {
    const moved = entry.date !== fromDbDate(event.date);
    const rescheduled = moved || entry.time !== event.time;
    if (
      !rescheduled &&
      entry.kind === event.kind &&
      entry.title === event.title &&
      entry.subject === event.subject
    )
      return false;
    const { count } = await tx.schoolEvent.updateMany({
      // Duas sincronizações ao mesmo tempo: só a primeira muda e avisa.
      where: {
        id: event.id,
        familyId,
        kind: event.kind,
        title: event.title,
        subject: event.subject,
        date: event.date,
        time: event.time,
      },
      data: schoolFields(entry),
    });
    if (count === 0) return false;

    if (moved) await this.dropReminders(tx, familyId, event.id);
    const planEnded =
      (moved || entry.kind !== 'exam') &&
      (await this.endPlan(tx, familyId, event.studyTaskId));
    if (rescheduled) {
      await this.notifications.notify(tx, {
        familyId,
        childId: event.childId,
        kind: 'school',
        title: RESCHEDULED_TITLE[entry.kind],
        body:
          `${childName} · ${entry.title}: agora em ${dayMonth(entry.date)} às ${entry.time}.` +
          (planEnded
            ? ' O plano de estudo terminou; dá para criar outro na agenda.'
            : ''),
        refId: event.id,
      });
    }
    return true;
  }

  /** O que já passou é história: fica na agenda mesmo que a escola cancele depois. */
  private async cancelImported(
    tx: Tx,
    familyId: string,
    event: ImportedEvent,
    childName: string,
    today: CivilDate,
  ): Promise<boolean> {
    if (fromDbDate(event.date) < today) return false;
    const { count } = await tx.schoolEvent.deleteMany({
      where: { id: event.id, familyId },
    });
    if (count === 0) return false;
    await this.endPlan(tx, familyId, event.studyTaskId);
    await tx.notification.deleteMany({ where: { familyId, refId: event.id } });
    await this.notifications.notify(tx, {
      familyId,
      childId: event.childId,
      kind: 'school',
      title: CANCELLED_TITLE[event.kind],
      body: `${childName} · ${event.title}, que seria em ${dayMonth(fromDbDate(event.date))}, saiu da agenda.`,
    });
    return true;
  }

  /** "Prova é amanhã" deixa de valer quando ela muda de dia; o lembrete novo nasce na hora certa. */
  private async dropReminders(tx: Tx, familyId: string, eventId: string) {
    await tx.notification.deleteMany({
      where: {
        familyId,
        refId: eventId,
        dedupeKey: { startsWith: `upcoming:${eventId}:` },
      },
    });
  }

  private async endPlan(tx: Tx, familyId: string, taskId: string | null) {
    if (!taskId) return false;
    const { today } = await familyToday(tx, this.clock, familyId);
    return this.studyPlans.end(tx, familyId, taskId, today);
  }

  private async assertChild(familyId: string, childId: string): Promise<void> {
    const child = await this.prisma.child.findFirst({
      where: { id: childId, familyId },
      select: { id: true },
    });
    if (!child) throw AppError.notFound('Criança não encontrada.');
  }

  private async requireManual(tx: Db, familyId: string, id: string) {
    const current = await tx.schoolEvent.findFirst({
      where: { id, familyId },
      select: { title: true, source: true, date: true, studyTaskId: true },
    });
    if (!current) throw AppError.notFound(NOT_FOUND);
    if (current.source !== 'manual') {
      throw AppError.unprocessable(
        'BUSINESS_RULE',
        'Esse compromisso vem da FIAP School e não pode ser alterado aqui.',
      );
    }
    return current;
  }

  private audit(tx: Db, user: GuardianUser, verb: string, summary: string) {
    return recordAudit(tx, {
      familyId: user.familyId,
      guardianId: user.id,
      action: `school-event.${verb}`,
      summary,
    });
  }
}

/** "2026-12-30" → "30/12". */
function dayMonth(date: CivilDate): string {
  const [, month, day] = date.split('-');
  return `${day}/${month}`;
}

/** O que a escola manda e pode mudar depois. */
function schoolFields(entry: SchoolCalendarEntry) {
  return {
    kind: entry.kind,
    title: entry.title,
    subject: entry.subject,
    date: toDbDate(entry.date),
    time: entry.time,
  };
}
