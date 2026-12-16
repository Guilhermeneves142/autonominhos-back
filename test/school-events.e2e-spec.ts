import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addDays, todayIn } from '../src/common/time/civil-date.js';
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
    expect(first.body).toEqual({ created: 4 });
    const second = await http()
      .post('/school-events/sync')
      .set(bearer(a.accessToken))
      .expect(200);
    expect(second.body).toEqual({ created: 0 });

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
      await http().get(url).set(bearer(a.accessToken)).expect(200);
    });
  });
});
