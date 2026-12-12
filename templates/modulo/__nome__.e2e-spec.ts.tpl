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
    const res = await http().post('/__nome__').set(bearer(a.accessToken)).send({ title: 'Exemplo' }).expect(201);
    id = res.body.id;
  });
  afterAll(async () => {
    await deleteFamilies(app, [a.familyId, b.familyId]);
    await app.close();
  });

  it('cria e lê', async () => {
    const res = await http().get(`/__nome__/${id}`).set(bearer(a.accessToken)).expect(200);
    expect(res.body).toMatchObject({ id });
  });

  it('valida o corpo (400 VALIDACAO)', async () => {
    const res = await http().post('/__nome__').set(bearer(a.accessToken)).send({}).expect(400);
    expect(res.body.code).toBe('VALIDACAO');
  });

  describe('isolamento entre famílias', () => {
    it('a lista da outra família não mostra nada', async () => {
      const res = await http().get('/__nome__').set(bearer(b.accessToken)).expect(200);
      expect(res.body.items).toEqual([]);
    });

    it('ler, alterar e apagar de outra família = 404 e nada muda', async () => {
      await http().get(`/__nome__/${id}`).set(bearer(b.accessToken)).expect(404);
      await http().patch(`/__nome__/${id}`).set(bearer(b.accessToken)).send({ title: 'Invasor' }).expect(404);
      await http().delete(`/__nome__/${id}`).set(bearer(b.accessToken)).expect(404);
      await http().get(`/__nome__/${id}`).set(bearer(a.accessToken)).expect(200);
    });
  });
});
