import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  childBody,
  createTestApp,
  deleteFamilies,
  signUpFamily,
  type TestFamily,
} from './helpers.js';

describe('Families and children (e2e)', () => {
  let app: INestApplication;
  let a: TestFamily;
  let b: TestFamily;
  let childId: string;

  const http = () => request(app.getHttpServer());
  const as = (family: TestFamily) => ({
    Authorization: `Bearer ${family.accessToken}`,
  });

  beforeAll(async () => {
    app = await createTestApp();
    a = await signUpFamily(app);
    b = await signUpFamily(app);
    const res = await http()
      .post('/children')
      .set(as(a))
      .send(childBody)
      .expect(201);
    childId = res.body.id;
  });
  afterAll(async () => {
    await deleteFamilies(app, [a.familyId, b.familyId]);
    await app.close();
  });

  it("creates the child in the signed-in user's family", async () => {
    const res = await http().get(`/children/${childId}`).set(as(a)).expect(200);
    expect(res.body).toMatchObject({
      name: 'Lia',
      grade: '3º ano',
      color: '#ffc93c',
    });
  });

  it('GET /family brings guardians and children', async () => {
    const res = await http().get('/family').set(as(a)).expect(200);
    expect(res.body.id).toBe(a.familyId);
    expect(res.body.guardians).toHaveLength(1);
    expect(res.body.children).toHaveLength(1);
    expect(res.body.guardians[0].passwordHash).toBeUndefined();
  });

  it('validates the body (invalid color = 400)', async () => {
    await http()
      .post('/children')
      .set(as(a))
      .send({ ...childBody, color: 'amarelo' })
      .expect(400);
    await http().patch(`/children/${childId}`).set(as(a)).send({}).expect(400);
    await http().get('/children/not-a-uuid').set(as(a)).expect(400);
  });

  it('updates only the fields sent', async () => {
    const res = await http()
      .patch(`/children/${childId}`)
      .set(as(a))
      .send({ grade: '4º ano' })
      .expect(200);
    expect(res.body).toMatchObject({ name: 'Lia', grade: '4º ano' });
  });

  describe('isolation between families', () => {
    it("the other family's list does not show the child", async () => {
      const res = await http().get('/children').set(as(b)).expect(200);
      expect(res.body).toEqual({ items: [] });
    });

    it('reading a child from another family is 404', async () => {
      await http().get(`/children/${childId}`).set(as(b)).expect(404);
    });

    it('changing a child from another family is 404 and changes nothing', async () => {
      await http()
        .patch(`/children/${childId}`)
        .set(as(b))
        .send({ name: 'Intruder' })
        .expect(404);
      const res = await http()
        .get(`/children/${childId}`)
        .set(as(a))
        .expect(200);
      expect(res.body.name).toBe('Lia');
    });

    it('deleting a child from another family is 404 and they are still there', async () => {
      await http().delete(`/children/${childId}`).set(as(b)).expect(404);
      await http().get(`/children/${childId}`).set(as(a)).expect(200);
    });
  });

  it("deletes one's own child", async () => {
    await http().delete(`/children/${childId}`).set(as(a)).expect(204);
    await http().get(`/children/${childId}`).set(as(a)).expect(404);
  });
});
