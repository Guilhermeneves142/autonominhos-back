import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  childBody,
  createTestApp,
  deleteFamilies,
  signUpFamily,
  type TestFamily,
} from './helpers.js';

describe('Famílias e crianças (e2e)', () => {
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
      .post('/criancas')
      .set(as(a))
      .send(childBody)
      .expect(201);
    childId = res.body.id;
  });
  afterAll(async () => {
    await deleteFamilies(app, [a.familyId, b.familyId]);
    await app.close();
  });

  it('cria a criança na família de quem está logado', async () => {
    const res = await http().get(`/criancas/${childId}`).set(as(a)).expect(200);
    expect(res.body).toMatchObject({
      name: 'Lia',
      grade: '3º ano',
      color: '#ffc93c',
    });
  });

  it('GET /familia traz responsáveis e crianças', async () => {
    const res = await http().get('/familia').set(as(a)).expect(200);
    expect(res.body.id).toBe(a.familyId);
    expect(res.body.guardians).toHaveLength(1);
    expect(res.body.children).toHaveLength(1);
    expect(res.body.guardians[0].passwordHash).toBeUndefined();
  });

  it('valida o corpo (cor inválida = 400)', async () => {
    await http()
      .post('/criancas')
      .set(as(a))
      .send({ ...childBody, color: 'amarelo' })
      .expect(400);
    await http().patch(`/criancas/${childId}`).set(as(a)).send({}).expect(400);
    await http().get('/criancas/nao-e-uuid').set(as(a)).expect(400);
  });

  it('atualiza só os campos enviados', async () => {
    const res = await http()
      .patch(`/criancas/${childId}`)
      .set(as(a))
      .send({ grade: '4º ano' })
      .expect(200);
    expect(res.body).toMatchObject({ name: 'Lia', grade: '4º ano' });
  });

  describe('isolamento entre famílias', () => {
    it('a lista de outra família não mostra a criança', async () => {
      const res = await http().get('/criancas').set(as(b)).expect(200);
      expect(res.body).toEqual({ items: [] });
    });

    it('ler criança de outra família é 404', async () => {
      await http().get(`/criancas/${childId}`).set(as(b)).expect(404);
    });

    it('alterar criança de outra família é 404 e não muda nada', async () => {
      await http()
        .patch(`/criancas/${childId}`)
        .set(as(b))
        .send({ name: 'Invasor' })
        .expect(404);
      const res = await http()
        .get(`/criancas/${childId}`)
        .set(as(a))
        .expect(200);
      expect(res.body.name).toBe('Lia');
    });

    it('apagar criança de outra família é 404 e ela continua lá', async () => {
      await http().delete(`/criancas/${childId}`).set(as(b)).expect(404);
      await http().get(`/criancas/${childId}`).set(as(a)).expect(200);
    });
  });

  it('apaga a própria criança', async () => {
    await http().delete(`/criancas/${childId}`).set(as(a)).expect(204);
    await http().get(`/criancas/${childId}`).set(as(a)).expect(404);
  });
});
