import type { INestApplication } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { AuthService } from '../src/auth/auth.service.js';
import { Clock } from '../src/common/time/clock.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

export interface TestAppOptions {
  /** Fixed clock (FixedClock) for rules that depend on "today". */
  clock?: Clock;
}

export async function createTestApp(
  options: TestAppOptions = {},
): Promise<INestApplication> {
  let builder = Test.createTestingModule({ imports: [AppModule] })
    // Low hash cost: the default takes ~0.3 s and 128 MiB per password.
    .overrideProvider(PasswordHasher)
    .useValue(new PasswordHasher({ logN: 10 }));
  if (options.clock)
    builder = builder.overrideProvider(Clock).useValue(options.clock);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  return app;
}

export interface TestFamily {
  email: string;
  accessToken: string;
  refreshToken: string;
  familyId: string;
  guardianId: string;
}

let counter = 0;

/** Signs up a new family (unique e-mail) and returns tokens and ids. */
export async function signUpFamily(
  app: INestApplication,
  extra: { timezone?: string } = {},
): Promise<TestFamily> {
  const email = `teste-${Date.now()}-${counter++}@exemplo.com`;
  const res = await request(app.getHttpServer())
    .post('/auth/sign-up')
    .send({
      familyName: 'Família Teste',
      displayName: 'Responsável',
      email,
      password: 'strong-password-123',
      ...extra,
    })
    .expect(201);
  // Sign-up returns only the tokens; who the user is comes from GET /auth/me (as in the app).
  const me = await request(app.getHttpServer())
    .get('/auth/me')
    .set('Authorization', `Bearer ${res.body.accessToken}`)
    .expect(200);
  return {
    email,
    accessToken: res.body.accessToken,
    refreshToken: res.body.refreshToken,
    familyId: me.body.familyId,
    guardianId: me.body.id,
  };
}

/** Creates a child in the family and returns the id. */
export async function createChild(
  app: INestApplication,
  family: TestFamily,
  body: Partial<typeof childBody> = {},
): Promise<string> {
  const res = await request(app.getHttpServer())
    .post('/children')
    .set(bearer(family.accessToken))
    .send({ ...childBody, ...body })
    .expect(201);
  return res.body.id;
}

/**
 * The child device's token, as pairing (module 1) will issue it:
 * writes an already confirmed pairing and calls AuthService.issueChildTokens.
 */
export async function childSession(
  app: INestApplication,
  familyId: string,
  childId: string,
) {
  const pairing = await app.get(PrismaService).devicePairing.create({
    data: {
      familyId,
      childId,
      codeHash: `teste-${Date.now()}-${counter++}`,
      deviceName: 'Tablet de teste',
      expiresAt: new Date(Date.now() + 60_000),
      pairedAt: new Date(),
    },
  });
  const tokens = await app
    .get(AuthService)
    .issueChildTokens(childId, pairing.id);
  return { pairingId: pairing.id, accessToken: tokens.accessToken };
}

export function bearer(accessToken: string) {
  return { Authorization: `Bearer ${accessToken}` };
}

/** Deletes the test families (the linked tables go away in cascade). */
export async function deleteFamilies(
  app: INestApplication,
  familyIds: string[],
): Promise<void> {
  await app
    .get(PrismaService)
    .family.deleteMany({ where: { id: { in: familyIds } } });
}

export const childBody = {
  name: 'Lia',
  birthYear: new Date().getFullYear() - 8,
  grade: '3º ano',
  avatar: 'rocket',
  color: '#ffc93c',
};
