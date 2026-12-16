import { Injectable } from '@nestjs/common';
import type { AuthUser, GuardianUser } from '../auth/auth.types.js';
import { recordAudit } from '../common/audit/audit.js';
import {
  assertSameChild,
  childScope,
  familyScope,
} from '../common/auth/scope.js';
import type { Db } from '../common/db/tx.js';
import { AppError } from '../common/errors/app-error.js';
import { addDays, daysBetween, toDbDate } from '../common/time/civil-date.js';
import { Clock } from '../common/time/clock.js';
import { familyToday } from '../common/time/family-today.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SchoolCalendarProvider } from './school-calendar.provider.js';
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

export const MAX_RANGE_DAYS = 62;
const DEFAULT_RANGE_DAYS = 31;
const NOT_FOUND = 'Compromisso não encontrado.';
const NEW_EVENT_TITLE = {
  exam: 'Nova prova na agenda',
  assignment: 'Nova entrega na agenda',
  event: 'Novo evento na agenda',
};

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
    return this.prisma.$transaction(async (tx) => {
      await this.requireManual(tx, user.familyId, id);
      const { date, ...fields } = input;
      const row = await tx.schoolEvent.update({
        where: { id },
        data: { ...fields, ...(date ? { date: toDbDate(date) } : {}) },
        select: schoolEventSelect,
      });
      await this.audit(tx, user, 'updated', `Alterou "${row.title}" na agenda`);
      return toSchoolEventResponse(row);
    });
  }

  async remove(user: GuardianUser, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await this.requireManual(tx, user.familyId, id);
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

  /** Repetir não duplica: a chave é (criança, origem, id externo). */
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
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.schoolEvent.createManyAndReturn({
        data: entries.map((entry) => ({
          ...entry,
          date: toDbDate(entry.date),
          source: 'fiap' as const,
          familyId: user.familyId,
        })),
        skipDuplicates: true,
        select: { id: true, childId: true, kind: true, title: true },
      });
      const count = created.length;
      for (const event of created) {
        const child = children.find((c) => c.id === event.childId);
        await this.notifications.notify(tx, {
          familyId: user.familyId,
          childId: event.childId,
          kind: 'school',
          title: NEW_EVENT_TITLE[event.kind],
          body: `${child?.name} · ${event.title}`,
          refId: event.id,
        });
      }
      if (count > 0) {
        await this.audit(
          tx,
          user,
          'synced',
          `Sincronizou a FIAP School (${count} novos na agenda)`,
        );
      }
      return { created: count };
    });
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
      select: { title: true, source: true },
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
