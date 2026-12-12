import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './helpers.js';

// The e2e tests need a running Postgres (DATABASE_URL in .env): pnpm db:up
describe('API health (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('GET /health answers without login, with the database up', () => {
    return request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect({ status: 'ok', database: 'up' });
  });

  it('closed routes answer 401 without a token', () => {
    return request(app.getHttpServer()).get('/family').expect(401);
  });
});
