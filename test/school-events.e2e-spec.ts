import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  SchoolCalendarProvider,
  type SchoolCalendarEntry,
} from '../src/school-events/school-calendar.provider.js';
import { addDays, todayIn } from '../src/common/time/civil-date.js';
import { FixedClock } from '../src/common/time/clock.js';
import {
  bearer,
  childSession,
  createChild,
  createTestApp,
  deleteFamilies,
  signUpFamily,
  type TestFamily,
} from './helpers.js';

describe('School events (e2e)', () => {
  let app: INestApplication;
  let a: TestFamily;
  let b: TestFamily;
  let childId: string;
  let siblingId: string;
  let childToken: string;
  let id: string;

  const http = () => request(app.getHttpServer());
  const today = todayIn('America/Sao_Paulo', new Date());
  const body = () => ({
    childId,
    kind: 'exam',
    title: 'Prova de Inglês',
    date: addDays(today, 2),
    time: '08:00',
  });

  beforeAll(async () => {
    app = await createTestApp();
    a = await signUpFamily(app);
    b = await signUpFamily(app);
    childId = await createChild(app, a);
    siblingId = await createChild(app, a, { name: 'Theo' });
    childToken = (await childSession(app, a.familyId, childId)).accessToken;
    const res = await http()
      .post('/school-events')
      .set(bearer(a.accessToken))
      .send(body())
      .expect(201);
    id = res.body.id;
  });
  afterAll(async () => {
    await deleteFamilies(app, [a.familyId, b.familyId]);
    await app.close();
  });

  it('creates, lists, changes and removes a manual event', async () => {
    const created = await http()
      .post('/school-events')
      .set(bearer(a.accessToken))
      .send({ ...body(), title: 'Feira', kind: 'event', time: null })
      .expect(201);
    expect(created.body).toMatchObject({ source: 'manual', time: null });

    const list = await http()
      .get('/school-events')
      .set(bearer(a.accessToken))
      .expect(200);
    expect(list.body.items.map((e: { title: string }) => e.title)).toEqual([
      'Prova de Inglês',
      'Feira',
    ]);

    const changed = await http()
      .patch(`/school-events/${created.body.id}`)
      .set(bearer(a.accessToken))
      .send({ title: 'Feira de Ciências' })
      .expect(200);
    expect(changed.body.title).toBe('Feira de Ciências');

    await http()
      .delete(`/school-events/${created.body.id}`)
      .set(bearer(a.accessToken))
      .expect(204);
  });

  it('validates the body (400 VALIDATION)', async () => {
    const res = await http()
      .post('/school-events')
      .set(bearer(a.accessToken))
      .send({})
      .expect(400);
    expect(res.body.code).toBe('VALIDATION');
  });

  it('syncs once and the imported events are read-only', async () => {
    const first = await http()
      .post('/school-events/sync')
      .set(bearer(a.accessToken))
      .expect(200);
    expect(first.body).toEqual({ created: 4, updated: 0, cancelled: 0 });
    const second = await http()
      .post('/school-events/sync')
      .set(bearer(a.accessToken))
      .expect(200);
    expect(second.body).toEqual({ created: 0, updated: 0, cancelled: 0 });

    const list = await http()
      .get(`/school-events?childId=${childId}`)
      .set(bearer(a.accessToken))
      .expect(200);
    const imported = list.body.items.find(
      (e: { source: string }) => e.source === 'fiap',
    );
    const res = await http()
      .delete(`/school-events/${imported.id}`)
      .set(bearer(a.accessToken))
      .expect(422);
    expect(res.body.code).toBe('BUSINESS_RULE');
  });

  it('the child reads only their own events and cannot write', async () => {
    const list = await http()
      .get('/school-events')
      .set(bearer(childToken))
      .expect(200);
    expect(list.body.items.length).toBeGreaterThan(0);
    expect(
      list.body.items.every((e: { childId: string }) => e.childId === childId),
    ).toBe(true);
    await http()
      .get(`/school-events?childId=${siblingId}`)
      .set(bearer(childToken))
      .expect(404);
    await http()
      .post('/school-events')
      .set(bearer(childToken))
      .send(body())
      .expect(403);
    await http()
      .post('/school-events/sync')
      .set(bearer(childToken))
      .expect(403);
  });

  describe('isolation between families', () => {
    it("the other family's list shows nothing", async () => {
      const res = await http()
        .get('/school-events')
        .set(bearer(b.accessToken))
        .expect(200);
      expect(res.body.items).toEqual([]);
    });

    it('using another family child = 422 or 404', async () => {
      await http()
        .post('/school-events')
        .set(bearer(b.accessToken))
        .send(body())
        .expect(422);
      await http()
        .post(`/school-events/sync?childId=${childId}`)
        .set(bearer(b.accessToken))
        .expect(404);
      await http()
        .get(`/school-events?childId=${childId}`)
        .set(bearer(b.accessToken))
        .expect(404);
    });

    it('reading, changing and deleting from another family = 404', async () => {
      const url = `/school-events/${id}`;
      await http().get(url).set(bearer(b.accessToken)).expect(404);
      await http()
        .patch(url)
        .set(bearer(b.accessToken))
        .send({ title: 'Intruder' })
        .expect(404);
      await http().delete(url).set(bearer(b.accessToken)).expect(404);
      await http()
        .post(`${url}/study-plan`)
        .set(bearer(b.accessToken))
        .expect(404);
      await http().get(url).set(bearer(a.accessToken)).expect(200);
    });
  });

  describe('plano de estudo', () => {
    let c: TestFamily;
    let kid: string;
    beforeEach(async () => {
      c = await signUpFamily(app);
      kid = await createChild(app, c);
    });
    afterEach(() => deleteFamilies(app, [c.familyId]));

    const createEvent = async (fields: object = {}) =>
      (
        await http()
          .post('/school-events')
          .set(bearer(c.accessToken))
          .send({
            ...body(),
            childId: kid,
            date: addDays(today, 10),
            ...fields,
          })
          .expect(201)
      ).body as { id: string; date: string };
    const plan = (eventId: string) =>
      http()
        .post(`/school-events/${eventId}/study-plan`)
        .set(bearer(c.accessToken));
    const activeTasks = async () =>
      (await http().get('/tasks').set(bearer(c.accessToken)).expect(200)).body
        .items as { id: string; title: string }[];
    const studyDays = async () =>
      (
        await http()
          .get(`/children/${kid}/agenda?from=${today}&to=${addDays(today, 12)}`)
          .set(bearer(c.accessToken))
          .expect(200)
      ).body.items.map((o: { date: string }) => o.date) as string[];

    it('cria uma vez só e guarda o vínculo com a prova', async () => {
      const exam = await createEvent();
      const first = await plan(exam.id).expect(200);
      const second = await plan(exam.id).expect(200);
      expect(second.body.studyTaskId).toBe(first.body.studyTaskId);
      expect(await activeTasks()).toEqual([
        expect.objectContaining({
          id: first.body.studyTaskId,
          title: 'Estudar: Prova de Inglês',
        }),
      ]);
    });

    it('prova perto: a tarefa só aparece até a véspera', async () => {
      const exam = await createEvent({ date: addDays(today, 3) });
      await plan(exam.id).expect(200);
      const days = await studyDays();
      expect(days.slice(0, 3)).toEqual([0, 1, 2].map((n) => addDays(today, n)));
      expect(days).not.toContain(exam.date);
    });

    it('só para prova que ainda não chegou', async () => {
      const event = await createEvent({ kind: 'event' });
      expect((await plan(event.id).expect(422)).body.code).toBe(
        'BUSINESS_RULE',
      );
      const now = await createEvent({ date: today });
      expect((await plan(now.id).expect(422)).body.code).toBe('BUSINESS_RULE');
    });

    it('mudar a data encerra; dá para criar outro para o novo dia', async () => {
      const exam = await createEvent();
      await plan(exam.id).expect(200);
      expect((await studyDays()).length).toBeGreaterThan(0);
      const patch = (fields: object) =>
        http()
          .patch(`/school-events/${exam.id}`)
          .set(bearer(c.accessToken))
          .send(fields)
          .expect(200);
      expect((await patch({ time: '10:00' })).body.studyTaskId).not.toBeNull();
      expect(
        (await patch({ date: addDays(today, 11) })).body.studyTaskId,
      ).toBeNull();
      expect(await activeTasks()).toEqual([]);
      expect(await studyDays()).toEqual([]);
      expect((await plan(exam.id).expect(200)).body.studyTaskId).not.toBeNull();
    });

    it('apagar a prova encerra', async () => {
      const exam = await createEvent();
      await plan(exam.id).expect(200);
      await http()
        .delete(`/school-events/${exam.id}`)
        .set(bearer(c.accessToken))
        .expect(204);
      expect(await activeTasks()).toEqual([]);
    });

    it('chegou o dia da prova: encerra na primeira leitura da agenda', async () => {
      const exam = await createEvent();
      await plan(exam.id).expect(200);
      expect((await studyDays()).length).toBeGreaterThan(0);
      const later = await createTestApp({
        clock: new FixedClock(`${exam.date}T15:00:00Z`),
      });
      try {
        await request(later.getHttpServer())
          .get('/notifications/unread-count')
          .set(bearer(c.accessToken))
          .expect(200);
      } finally {
        await later.close();
      }
      expect(await activeTasks()).toEqual([]);
    });
  });

  describe('mudanças vindas da escola', () => {
    it('remarca, cancela com aviso e não toca no que a escola não citou', async () => {
      let entries: SchoolCalendarEntry[] = [];
      const c = await signUpFamily(app);
      const kid = await createChild(app, c, { name: 'Theo' });
      const spy = vi
        .spyOn(app.get(SchoolCalendarProvider), 'fetchEvents')
        .mockImplementation(async () => entries);
      const sync = async () =>
        (
          await http()
            .post('/school-events/sync')
            .set(bearer(c.accessToken))
            .expect(200)
        ).body;
      const get = async (path: string) =>
        (await http().get(path).set(bearer(c.accessToken)).expect(200)).body
          .items as Record<string, string | null>[];
      const make = (
        externalId: string,
        title: string,
      ): SchoolCalendarEntry => ({
        childId: kid,
        externalId,
        kind: 'exam',
        title,
        subject: 'Unidade 1',
        date: addDays(today, 1),
        time: '08:00',
      });
      const [a1, b1, c1] = [
        make('a', 'Prova A'),
        make('b', 'Prova B'),
        make('c', 'Prova C'),
      ];
      try {
        entries = [a1, b1, c1];
        expect(await sync()).toEqual({ created: 3, updated: 0, cancelled: 0 });
        // Ler os avisos cria os lembretes "Prova é amanhã".
        await get('/notifications');
        const [examA] = (await get('/school-events')).filter(
          (e) => e.title === 'Prova A',
        );
        const moved = addDays(today, 9);
        entries = [
          { ...a1, date: moved },
          { ...b1, cancelled: true },
        ];
        expect(await sync()).toEqual({ created: 0, updated: 1, cancelled: 1 });
        expect(await sync()).toEqual({ created: 0, updated: 0, cancelled: 0 });

        const events = await get('/school-events');
        expect(events.map((e) => [e.title, e.date])).toEqual([
          ['Prova C', c1.date],
          ['Prova A', moved],
        ]);
        const notices = await get('/notifications');
        expect(notices.filter((n) => n.title === 'Prova remarcada')).toEqual([
          expect.objectContaining({ refId: examA.id }),
        ]);
        expect(notices.filter((n) => n.title === 'Prova cancelada')).toEqual([
          expect.objectContaining({ refId: null }),
        ]);
        // O lembrete do dia antigo não vale mais; o da prova C continua.
        expect(
          notices.filter((n) => n.title === 'Prova é amanhã'),
        ).toHaveLength(1);
      } finally {
        spy.mockRestore();
        await deleteFamilies(app, [c.familyId]);
      }
    });
  });
});
