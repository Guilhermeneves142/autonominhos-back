import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { bearer, createTestApp, deleteFamilies, signUpFamily, type TestFamily } from './helpers.js';

// e2e: o que o cliente vê (status, corpo). Isolamento entre famílias é OBRIGATÓRIO.
describe('__Nome__ (e2e)', () => {
  let app: INestApplication;
  let a: TestFamily;
  let b: TestFamily;
  let id: string;

  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    a = await signUpFamily(app);
    b = await signUpFamily(app);
    // TODO(modulo): corpo válido.
    const res = await http().post('/__name__').set(bearer(a.accessToken)).send({ title: 'Example' }).expect(201);
    id = res.body.id;
  });
  afterAll(async () => {
    await deleteFamilies(app, [a.familyId, b.familyId]);
    await app.close();
  });

  it('creates and reads', async () => {
    const res = await http().get(`/__name__/${id}`).set(bearer(a.accessToken)).expect(200);
    expect(res.body).toMatchObject({ id });
  });

  it('validates the body (400 VALIDATION)', async () => {
    const res = await http().post('/__name__').set(bearer(a.accessToken)).send({}).expect(400);
    expect(res.body.code).toBe('VALIDATION');
  });

  describe('isolation between families', () => {
    it('the other family\'s list shows nothing', async () => {
      const res = await http().get('/__name__').set(bearer(b.accessToken)).expect(200);
      expect(res.body.items).toEqual([]);
    });

    it('reading, changing and deleting from another family = 404 and nothing changes', async () => {
      await http().get(`/__name__/${id}`).set(bearer(b.accessToken)).expect(404);
      await http().patch(`/__name__/${id}`).set(bearer(b.accessToken)).send({ title: 'Intruder' }).expect(404);
      await http().delete(`/__name__/${id}`).set(bearer(b.accessToken)).expect(404);
      await http().get(`/__name__/${id}`).set(bearer(a.accessToken)).expect(200);
    });
  });
});
