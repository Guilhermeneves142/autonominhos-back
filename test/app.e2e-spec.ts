import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './helpers.js';

// Os testes e2e precisam de um Postgres de pé (DATABASE_URL no .env): pnpm db:up
describe('Saúde da API (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('GET /health responde sem login, com o banco no ar', () => {
    return request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect({ status: 'ok', database: 'up' });
  });

  it('rotas fechadas respondem 401 sem token', () => {
    return request(app.getHttpServer()).get('/familia').expect(401);
  });
});
