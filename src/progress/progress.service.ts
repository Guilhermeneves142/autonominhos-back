import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { requireChild } from '../common/db/require-child.js';
import { addDays, fromDbDate, toDbDate } from '../common/time/civil-date.js';
import { Clock } from '../common/time/clock.js';
import { familyToday } from '../common/time/family-today.js';
import { masteryLevel } from '../points/mastery.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OccurrencesService } from '../tasks/occurrences.service.js';
import type { ProgressResponse, WeekResponse } from './progress.responses.js';
import { achievements, mondayOf, weekStats } from './progress.rules.js';

/** Quantas atividades o painel aponta como "precisa de apoio". */
const MAX_NEEDS_SUPPORT = 3;

/** Leituras da jornada da criança. Nada aqui é gravado: tudo sai do histórico. */
@Injectable()
export class ProgressService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly occurrences: OccurrencesService,
  ) {}

  async progress(user: AuthUser, childId: string): Promise<ProgressResponse> {
    await requireChild(this.prisma, user, childId);
    const own = { familyId: user.familyId, childId };
    const [skills, completed, byDay, helpRequests, redemptions] =
      await Promise.all([
        this.prisma.skill.findMany({
          where: { OR: [{ familyId: null }, { familyId: user.familyId }] },
          select: { id: true, name: true, icon: true, description: true },
          orderBy: { id: 'asc' },
        }),
        this.prisma.taskOccurrence.groupBy({
          by: ['templateId'],
          where: { ...own, status: 'completed' },
          _count: { _all: true },
        }),
        this.prisma.taskOccurrence.groupBy({
          by: ['date'],
          where: { ...own, status: 'completed' },
          _count: { _all: true },
        }),
        this.prisma.helpRequest.count({ where: own }),
        this.prisma.redemption.count({ where: own }),
      ]);
    const templates = await this.prisma.taskTemplate.findMany({
      where: {
        familyId: user.familyId,
        id: { in: completed.map((c) => c.templateId) },
      },
      select: { id: true, skillId: true },
    });
    const skillOf = new Map(templates.map((t) => [t.id, t.skillId]));
    const xp = new Map<string, number>();
    for (const { templateId, _count } of completed) {
      const skillId = skillOf.get(templateId);
      if (skillId) xp.set(skillId, (xp.get(skillId) ?? 0) + _count._all);
    }
    return {
      childId,
      skills: skills.map((skill) => {
        const value = xp.get(skill.id) ?? 0;
        return { skill, xp: value, level: masteryLevel(value) };
      }),
      achievements: achievements({
        completedByDay: byDay.map((d) => ({
          date: fromDbDate(d.date),
          count: d._count._all,
        })),
        xp: [...xp.values()],
        helpRequests,
        redemptions,
      }),
    };
  }

  async week(user: AuthUser, childId: string): Promise<WeekResponse> {
    await requireChild(this.prisma, user, childId);
    const { today, timezone } = await familyToday(
      this.prisma,
      this.clock,
      user.familyId,
    );
    const from = mondayOf(today);
    const to = addDays(from, 6);
    await this.occurrences.sync(
      user.familyId,
      timezone,
      [childId],
      from,
      to,
      today,
    );
    const rows = await this.prisma.taskOccurrence.findMany({
      where: {
        familyId: user.familyId,
        childId,
        date: { gte: toDbDate(from), lte: toDbDate(to) },
      },
      select: {
        date: true,
        status: true,
        templateId: true,
        template: {
          select: {
            title: true,
            icon: true,
            choiceGroupId: true,
            skill: { select: { id: true, name: true, icon: true } },
          },
        },
        _count: {
          select: {
            helpRequests: true,
            approvals: { where: { decision: 'try_again' } },
          },
        },
      },
    });

    const byDay = weekStats(
      rows.map((r) => ({
        date: fromDbDate(r.date),
        status: r.status,
        choiceGroupId: r.template.choiceGroupId,
      })),
      from,
      today,
    );
    const sum = (key: 'done' | 'waiting' | 'pending' | 'total') =>
      byDay.reduce((total, day) => total + day[key], 0);

    const skills = new Map<string, WeekResponse['skills'][number]>();
    const support = new Map<string, WeekResponse['needsSupport'][number]>();
    for (const row of rows) {
      const { skill, title, icon } = row.template;
      if (row.status === 'completed') {
        const entry = skills.get(skill.id) ?? { skill, done: 0 };
        entry.done += 1;
        skills.set(skill.id, entry);
      }
      const { helpRequests, approvals: retries } = row._count;
      if (user.role === 'guardian' && helpRequests + retries > 0) {
        const entry = support.get(row.templateId) ?? {
          templateId: row.templateId,
          title,
          icon,
          helpRequests: 0,
          retries: 0,
        };
        entry.helpRequests += helpRequests;
        entry.retries += retries;
        support.set(row.templateId, entry);
      }
    }

    return {
      childId,
      from,
      to,
      today,
      done: sum('done'),
      waiting: sum('waiting'),
      pending: sum('pending'),
      total: sum('total'),
      byDay,
      skills: [...skills.values()].sort(
        (a, b) => b.done - a.done || a.skill.name.localeCompare(b.skill.name),
      ),
      needsSupport: [...support.values()]
        .sort(
          (a, b) =>
            b.helpRequests + b.retries - (a.helpRequests + a.retries) ||
            a.title.localeCompare(b.title),
        )
        .slice(0, MAX_NEEDS_SUPPORT),
    };
  }
}
