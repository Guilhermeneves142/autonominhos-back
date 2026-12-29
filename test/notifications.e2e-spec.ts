import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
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

/** Meio-dia em São Paulo: antes das 20h, quando o resumo do dia entra na lista. */
const NOON = '2026-12-09T15:00:00Z';

describe('Notifications (e2e)', () => {
  let app: INestApplication;
  let a: TestFamily;
  let b: TestFamily;
  let childId: string;
  let eventId: string;

  const http = () => request(app.getHttpServer());
  const clock = new FixedClock(NOON);
  const today = todayIn('America/Sao_Paulo', clock.now());
  const list = async (family: TestFamily) =>
    (
      await http()
        .get('/notifications')
        .set(bearer(family.accessToken))
        .expect(200)
    ).body.items as {
      id: string;
      title: string;
      body: string;
      read: boolean;
    }[];

  beforeAll(async () => {
    app = await createTestApp({ clock });
    a = await signUpFamily(app);
    b = await signUpFamily(app);
    childId = await createChild(app, a);
    const res = await http()
      .post('/school-events')
      .set(bearer(a.accessToken))
      .send({
        childId,
        kind: 'exam',
        title: 'Prova de Inglês',
        date: addDays(today, 1),
      })
      .expect(201);
    eventId = res.body.id;
  });
  afterAll(async () => {
    await deleteFamilies(app, [a.familyId, b.familyId]);
    await app.close();
  });

  it('reminds about an upcoming exam only once', async () => {
    expect((await list(a)).map((n) => n.title)).toEqual(['Prova é amanhã']);
    expect(await list(a)).toHaveLength(1);
  });

  it('marks as read (one and all) and counts the unread', async () => {
    const [item] = await list(a);
    const count = async () =>
      (
        await http()
          .get('/notifications/unread-count')
          .set(bearer(a.accessToken))
          .expect(200)
      ).body.count;
    expect(await count()).toBe(1);
    const read = await http()
      .post(`/notifications/${item.id}/read`)
      .set(bearer(a.accessToken))
      .expect(200);
    expect(read.body.read).toBe(true);
    expect(await count()).toBe(0);
    await http()
      .post('/notifications/read-all')
      .set(bearer(a.accessToken))
      .expect(204);
  });

  it('warns about new events from the FIAP School sync', async () => {
    await http()
      .post('/school-events/sync')
      .set(bearer(a.accessToken))
      .expect(200);
    expect((await list(a)).map((n) => n.title)).toContain(
      'Nova prova na agenda',
    );
  });

  it('removing the event removes its notifications', async () => {
    await http()
      .delete(`/school-events/${eventId}`)
      .set(bearer(a.accessToken))
      .expect(204);
    // Pelo texto: a prova importada na sincronização também pode ser amanhã.
    expect((await list(a)).map((n) => n.body)).not.toContain(
      'Lia · Prova de Inglês',
    );
  });

  it('saves which notifications the guardian wants and respects them', async () => {
    const c = await signUpFamily(app);
    try {
      const kid = await createChild(app, c);
      const prefs = (body?: object) =>
        body
          ? http()
              .patch('/notifications/preferences')
              .set(bearer(c.accessToken))
              .send(body)
          : http().get('/notifications/preferences').set(bearer(c.accessToken));
      expect((await prefs().expect(200)).body).toEqual({
        summary: true,
        help: true,
        school: true,
        submitted: true,
      });
      await prefs({}).expect(400);
      expect((await prefs({ school: false }).expect(200)).body).toMatchObject({
        school: false,
        summary: true,
      });
      await http()
        .post('/school-events')
        .set(bearer(c.accessToken))
        .send({
          childId: kid,
          kind: 'exam',
          title: 'Prova de Ciências',
          date: addDays(today, 1),
        })
        .expect(201);
      expect(await list(c)).toEqual([]);
      await prefs({ school: true }).expect(200);
      expect((await list(c)).map((n) => n.title)).toEqual(['Prova é amanhã']);
      const child = await childSession(app, c.familyId, kid);
      await http()
        .get('/notifications/preferences')
        .set(bearer(child.accessToken))
        .expect(403);
    } finally {
      await deleteFamilies(app, [c.familyId]);
    }
  });

  it('is for guardians only and isolated between families', async () => {
    const [item] = await list(a);
    expect(await list(b)).toEqual([]);
    await http()
      .post(`/notifications/${item.id}/read`)
      .set(bearer(b.accessToken))
      .expect(404);
    const child = await childSession(app, a.familyId, childId);
    await http()
      .get('/notifications')
      .set(bearer(child.accessToken))
      .expect(403);
  });
});
