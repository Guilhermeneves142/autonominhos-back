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
  /** Relógio fixo (FixedClock) para regras que dependem de "hoje". */
  clock?: Clock;
}

export async function createTestApp(
  options: TestAppOptions = {},
): Promise<INestApplication> {
  let builder = Test.createTestingModule({ imports: [AppModule] })
    // Custo baixo do hash: o padrão leva ~0,3 s e 128 MiB por senha.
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

/** Cadastra uma família nova (e-mail único) e devolve tokens e ids. */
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
  // Cadastro devolve só os tokens; quem é o usuário vem de GET /auth/me (como no app).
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

/** Cadastra uma criança na família e devolve o id. */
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
 * Token do aparelho da criança, como o pareamento (módulo 1) vai emitir:
 * grava um pareamento já confirmado e chama AuthService.issueChildTokens.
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

/** Apaga as famílias de teste (as tabelas ligadas caem em cascata). */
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
