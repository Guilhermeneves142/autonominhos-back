// Seed de desenvolvimento: a "Família Andrade", igual aos dados de exemplo do front
// (packages/domain/src/mocks.ts no autonominhos-front), com a semana atual já "vivida".
//
//   pnpm db:seed        (ou: npx prisma db seed)
//
// Idempotente: apaga a família do seed (pelos e-mails abaixo) e cria de novo.
// Logins: marina@exemplo.com e rafael@exemplo.com, senha "autonominhos123". PIN do adulto: 1234.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { PasswordHasher } from '@nestjs/authentication';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  PrismaClient,
  type Prisma,
  type Category,
  type ConfirmationLevel,
  type Period,
  type TaskStatus,
} from '../src/generated/prisma/client.js';

if (existsSync('.env')) process.loadEnvFile('.env');
if (!process.env.DATABASE_URL)
  throw new Error('Defina DATABASE_URL (veja .env.example).');

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const hasher = new PasswordHasher();

export const SEED_PASSWORD = 'autonominhos123';
const TIMEZONE = 'America/Sao_Paulo';
const EMAILS = ['marina@exemplo.com', 'rafael@exemplo.com'];

/** Habilidades padrão criadas pela migration 20261211120000_modelo_final. */
const SKILL = {
  auto: '00000000-0000-7000-8000-000000000001',
  org: '00000000-0000-7000-8000-000000000002',
  study: '00000000-0000-7000-8000-000000000003',
  home: '00000000-0000-7000-8000-000000000004',
  leitura: '00000000-0000-7000-8000-000000000005',
} as const;

// ---------- utilitários ----------

/**
 * uuid v7 com o instante do registro (como os ids do banco): a paginação por cursor
 * ordena por id, então um lançamento da semana passada precisa de id "da semana passada".
 */
function uuidv7(at: Date = new Date()): string {
  const bytes = randomBytes(16);
  bytes.writeUIntBE(at.getTime(), 0, 6);
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Data civil e hora no fuso da família. */
function localNow(now: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return {
    today: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
  };
}

const dbDate = (civil: string) => new Date(`${civil}T00:00:00.000Z`);
function addDays(civil: string, days: number): string {
  const d = dbDate(civil);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const weekday = (civil: string) => dbDate(civil).getUTCDay();
/** Instante de um horário local (São Paulo é UTC-3, sem horário de verão). */
const at = (civil: string, time: string) =>
  new Date(`${civil}T${time}:00-03:00`);
const minutesAgo = (now: Date, min: number) =>
  new Date(now.getTime() - min * 60_000);

const WEEKDAYS = [1, 2, 3, 4, 5];
const EVERYDAY = [0, 1, 2, 3, 4, 5, 6];
const steps = (...labels: string[]) =>
  labels.map((label, i) => ({ id: `s${i + 1}`, label }));

interface TemplateSeed {
  title: string;
  icon: string;
  category: Category;
  steps: { id: string; label: string }[];
  weekdays: number[];
  period: Period;
  time: string;
  estimatedMinutes: number;
  confirmationLevel: ConfirmationLevel;
  points: number;
  skillId: string;
  children: ('L' | 'T' | 'B')[];
  choice?: true;
}

async function main(): Promise<void> {
  const now = new Date();
  const { today, hour: nowHour } = localNow(now);
  const monday = addDays(today, -((weekday(today) + 6) % 7));

  await prisma.family.deleteMany({
    where: { guardians: { some: { email: { in: EMAILS } } } },
  });
  const passwordHash = await hasher.hash(SEED_PASSWORD);
  const pinHash = await hasher.hash('1234');

  // ----- família, responsáveis, convite -----
  const family = await prisma.family.create({
    data: {
      name: 'Família Andrade',
      timezone: TIMEZONE,
      createdAt: at(addDays(monday, -14), '10:00'),
    },
  });
  const familyId = family.id;
  const guardian = async (name: string, email: string) =>
    prisma.guardian.create({
      data: {
        familyId,
        email,
        passwordHash,
        pinHash,
        displayName: name,
        preferences: { create: {} },
      },
    });
  const marina = await guardian('Marina', 'marina@exemplo.com');
  const rafael = await guardian('Rafael', 'rafael@exemplo.com');
  await prisma.familyInvite.create({
    data: {
      familyId,
      email: 'celia@exemplo.com',
      tokenHash: createHash('sha256').update(randomBytes(32)).digest('hex'),
      invitedById: marina.id,
      expiresAt: at(addDays(today, 6), '23:59'),
      createdAt: minutesAgo(now, 60 * 30),
    },
  });

  // ----- crianças, preferências, aparelhos -----
  const year = Number(today.slice(0, 4));
  const child = (
    name: string,
    age: number,
    grade: string,
    avatar: string,
    color: string,
    prefs: object,
  ) =>
    prisma.child.create({
      data: {
        familyId,
        name,
        birthYear: year - age,
        schoolGrade: grade,
        avatar,
        color,
        preferences: { create: prefs },
      },
    });
  const lia = await child('Lia', 7, '2º ano · Fund. I', 'Cat', '#ffc93c', {
    fontLevel: 3,
    complexity: 'simple',
  });
  const theo = await child(
    'Theo',
    11,
    '6º ano · Fund. II',
    'Turtle',
    '#1e9e5a',
    { reducedMotion: true, sounds: false },
  );
  const bia = await child(
    'Bia',
    15,
    '1º ano · Médio técnico',
    'Bird',
    '#8b7be0',
    { theme: 'dark' },
  );
  const kids = { L: lia.id, T: theo.id, B: bia.id };

  for (const [childId, deviceName, by] of [
    [lia.id, 'Tablet da sala', marina.id],
    [bia.id, 'Celular da Bia', rafael.id],
  ] as const) {
    await prisma.devicePairing.create({
      data: {
        familyId,
        childId,
        deviceName,
        createdById: by,
        codeHash: createHash('sha256').update(randomBytes(16)).digest('hex'),
        expiresAt: minutesAgo(now, 60 * 71),
        pairedAt: minutesAgo(now, 60 * 72),
      },
    });
  }

  // ----- modelos de tarefa (os 12 do mock) -----
  const group = await prisma.choiceGroup.create({
    data: { familyId, title: 'Escolha sua atividade da tarde' },
  });
  const templates: TemplateSeed[] = [
    {
      title: 'Escovar os dentes',
      icon: 'Sparkles',
      category: 'self_care',
      steps: steps(
        'Pegar a escova',
        'Colocar pasta (um grão de ervilha)',
        'Escovar em cima e embaixo',
        'Enxaguar e guardar',
      ),
      weekdays: EVERYDAY,
      period: 'morning',
      time: '07:00',
      estimatedMinutes: 3,
      confirmationLevel: 'auto',
      points: 5,
      skillId: SKILL.auto,
      children: ['L', 'T'],
    },
    {
      title: 'Arrumar a cama',
      icon: 'BedDouble',
      category: 'home',
      steps: steps(
        'Esticar o lençol',
        'Arrumar o travesseiro',
        'Dobrar a coberta',
      ),
      weekdays: WEEKDAYS,
      period: 'morning',
      time: '07:10',
      estimatedMinutes: 5,
      confirmationLevel: 'photo',
      points: 10,
      skillId: SKILL.home,
      children: ['L', 'T', 'B'],
    },
    {
      title: 'Tomar café da manhã',
      icon: 'Croissant',
      category: 'health',
      steps: [],
      weekdays: WEEKDAYS,
      period: 'morning',
      time: '07:20',
      estimatedMinutes: 15,
      confirmationLevel: 'auto',
      points: 5,
      skillId: SKILL.auto,
      children: ['L', 'T', 'B'],
    },
    {
      title: 'Lição de casa',
      icon: 'Pencil',
      category: 'study',
      steps: steps(
        'Abrir a agenda e ver a lição',
        'Separar o material',
        'Fazer os exercícios',
        'Guardar tudo na mochila',
      ),
      weekdays: WEEKDAYS,
      period: 'afternoon',
      time: '15:00',
      estimatedMinutes: 30,
      confirmationLevel: 'guardian',
      points: 20,
      skillId: SKILL.study,
      children: ['L', 'T'],
    },
    {
      title: 'Ler um livrinho',
      icon: 'BookOpen',
      category: 'study',
      steps: steps(
        'Escolher o livro',
        'Ler 10 páginas',
        'Contar para alguém o que leu',
      ),
      weekdays: WEEKDAYS,
      period: 'afternoon',
      time: '16:00',
      estimatedMinutes: 15,
      confirmationLevel: 'auto',
      points: 10,
      skillId: SKILL.leitura,
      children: ['L'],
      choice: true,
    },
    {
      title: 'Montar quebra-cabeça',
      icon: 'Puzzle',
      category: 'family',
      steps: steps('Separar as bordas', 'Montar a moldura', 'Completar o meio'),
      weekdays: WEEKDAYS,
      period: 'afternoon',
      time: '16:00',
      estimatedMinutes: 20,
      confirmationLevel: 'auto',
      points: 10,
      skillId: SKILL.org,
      children: ['L'],
      choice: true,
    },
    {
      title: 'Regar as plantas',
      icon: 'Sprout',
      category: 'home',
      steps: steps('Encher o regador', 'Regar cada vaso', 'Guardar o regador'),
      weekdays: WEEKDAYS,
      period: 'afternoon',
      time: '16:00',
      estimatedMinutes: 10,
      confirmationLevel: 'photo',
      points: 10,
      skillId: SKILL.home,
      children: ['L'],
      choice: true,
    },
    {
      title: 'Estudar para a prova',
      icon: 'Brain',
      category: 'study',
      steps: steps(
        'Revisar o caderno',
        'Fazer 5 exercícios',
        'Anotar dúvidas para o professor',
      ),
      weekdays: WEEKDAYS,
      period: 'afternoon',
      time: '17:00',
      estimatedMinutes: 40,
      confirmationLevel: 'guardian',
      points: 25,
      skillId: SKILL.study,
      children: ['T', 'B'],
    },
    {
      title: 'Projeto do curso técnico',
      icon: 'Laptop',
      category: 'study',
      steps: steps(
        'Abrir o repositório',
        'Avançar uma funcionalidade',
        'Fazer commit com mensagem clara',
      ),
      weekdays: [1, 3, 5],
      period: 'evening',
      time: '19:30',
      estimatedMinutes: 60,
      confirmationLevel: 'auto',
      points: 25,
      skillId: SKILL.study,
      children: ['B'],
    },
    {
      title: 'Lavar a louça do jantar',
      icon: 'Utensils',
      category: 'home',
      steps: steps('Tirar os restos', 'Lavar', 'Secar e guardar'),
      weekdays: [1, 3, 5],
      period: 'evening',
      time: '20:00',
      estimatedMinutes: 20,
      confirmationLevel: 'guardian',
      points: 20,
      skillId: SKILL.home,
      children: ['B', 'T'],
    },
    {
      title: 'Arrumar a mochila',
      icon: 'Backpack',
      category: 'organization',
      steps: steps(
        'Ver o horário de amanhã',
        'Colocar os cadernos certos',
        'Conferir estojo e garrafinha',
        'Deixar a mochila na porta',
      ),
      weekdays: [0, 1, 2, 3, 4],
      period: 'evening',
      time: '20:00',
      estimatedMinutes: 10,
      confirmationLevel: 'guardian',
      points: 15,
      skillId: SKILL.org,
      children: ['L', 'T'],
    },
    {
      title: 'Banho e pijama',
      icon: 'Bath',
      category: 'self_care',
      steps: steps('Separar o pijama', 'Tomar banho', 'Pendurar a toalha'),
      weekdays: EVERYDAY,
      period: 'evening',
      time: '20:30',
      estimatedMinutes: 20,
      confirmationLevel: 'auto',
      points: 10,
      skillId: SKILL.auto,
      children: ['L'],
    },
  ];

  const createdTemplates: (TemplateSeed & { id: string })[] = [];
  for (const t of templates) {
    const { children, choice, ...fields } = t;
    const row = await prisma.taskTemplate.create({
      data: {
        ...fields,
        familyId,
        choiceGroupId: choice ? group.id : null,
        createdAt: at(addDays(monday, -14), '10:00'),
      },
    });
    await prisma.taskAssignment.createMany({
      data: children.map((k) => ({
        templateId: row.id,
        childId: kids[k],
        familyId,
      })),
    });
    createdTemplates.push({ ...t, id: row.id });
  }

  // ----- ocorrências da semana (mesma lógica do mock) -----
  type Occ = {
    id: string;
    templateId: string;
    childId: string;
    date: string;
    status: TaskStatus;
    t: TemplateSeed & { id: string };
  };
  const occurrences: Occ[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(monday, i);
    const isPast = date < today;
    const isToday = date === today;
    for (const t of createdTemplates) {
      if (!t.weekdays.includes(weekday(date))) continue;
      for (const k of t.children) {
        let status: TaskStatus = 'scheduled';
        if (isPast) {
          const hash = (t.title.length + i + kids[k].length) % 7;
          status = hash === 0 ? 'missed' : 'completed';
          if (t.choice && t.title !== 'Ler um livrinho') status = 'missed';
        } else if (isToday) {
          const h = Number(t.time.slice(0, 2));
          if (t.choice) status = 'scheduled';
          else if (h < nowHour - 1)
            status = t.confirmationLevel === 'auto' ? 'completed' : 'submitted';
        }
        occurrences.push({
          id: uuidv7(at(date, t.time)),
          templateId: t.id,
          childId: kids[k],
          date,
          status,
          t,
        });
      }
    }
  }
  // Garante itens na fila de confirmação para a demo.
  const sent = (title: string, k: 'L' | 'T' | 'B') => {
    const o = occurrences.find(
      (x) => x.date === today && x.t.title === title && x.childId === kids[k],
    );
    if (o) o.status = 'submitted';
  };
  sent('Arrumar a cama', 'L');
  sent('Arrumar a cama', 'T');
  sent('Arrumar a cama', 'B');
  sent('Lição de casa', 'T');
  if (nowHour >= 8) {
    for (const o of occurrences)
      if (o.date === today && o.t.title === 'Escovar os dentes')
        o.status = 'completed';
  }

  await prisma.taskOccurrence.createMany({
    data: occurrences.map((o) => {
      const done = o.status === 'completed' || o.status === 'submitted';
      const finishedAt =
        o.date === today ? minutesAgo(now, 40) : at(o.date, o.t.time);
      return {
        id: o.id,
        familyId,
        templateId: o.templateId,
        childId: o.childId,
        date: dbDate(o.date),
        status: o.status,
        completedSteps: done ? o.t.steps.map((s) => s.id) : [],
        evidencePath:
          o.status === 'submitted' && o.t.confirmationLevel === 'photo'
            ? 'exemplos/foto-cama.jpg'
            : null,
        startedAt: done ? minutesAgo(finishedAt, o.t.estimatedMinutes) : null,
        submittedAt: done ? finishedAt : null,
        completedAt: o.status === 'completed' ? finishedAt : null,
      };
    }),
  });

  // ----- aprovações e extrato -----
  const concluded = occurrences.filter((o) => o.status === 'completed');
  const approvals = concluded.filter((o) => o.t.confirmationLevel !== 'auto');
  await prisma.approval.createMany({
    data: approvals.map((o, i) => ({
      familyId,
      occurrenceId: o.id,
      guardianId: i % 3 === 0 ? rafael.id : marina.id,
      decision: 'approved' as const,
      createdAt: at(o.date, `21:${String(10 + (i % 40)).padStart(2, '0')}`),
    })),
  });

  const lastWeek = at(addDays(monday, -7), '09:00');
  const points: Prisma.PointEntryCreateManyInput[] = [
    { childId: lia.id, amount: 35, by: marina.id },
    { childId: theo.id, amount: 60, by: marina.id },
    { childId: bia.id, amount: 90, by: rafael.id },
  ].map((p) => ({
    id: uuidv7(lastWeek),
    familyId,
    childId: p.childId,
    amount: p.amount,
    reason: 'bonus',
    refId: uuidv7(lastWeek),
    actorKind: 'guardian',
    actorId: p.by,
    note: 'Pontos de boas-vindas',
    createdAt: lastWeek,
  }));
  for (const o of concluded) {
    const when = at(o.date, '21:00');
    const approval = o.t.confirmationLevel !== 'auto';
    points.push({
      id: uuidv7(when),
      familyId,
      childId: o.childId,
      amount: o.t.points,
      reason: 'task',
      refId: o.id,
      actorKind: approval ? 'guardian' : 'child',
      actorId: approval ? marina.id : o.childId,
      createdAt: when,
    });
  }

  // ----- pedidos de ajuda. dois já respondidos na semana e um esperando resposta -----
  const theoOccurrences = occurrences.filter((o) => o.childId === theo.id);
  const answered = theoOccurrences
    .filter((o) => o.date < today && o.t.title === 'Estudar para a prova')
    .slice(0, 2);
  const waitingHelp = theoOccurrences.find(
    (o) => o.date === today && o.status === 'scheduled',
  );
  await prisma.helpRequest.createMany({
    data: [
      ...answered.map((o) => {
        const askedAt = at(o.date, o.t.time);
        return {
          id: uuidv7(askedAt),
          familyId,
          occurrenceId: o.id,
          childId: o.childId,
          createdAt: askedAt,
          acknowledgedAt: askedAt,
          acknowledgedById: marina.id,
        };
      }),
      ...(waitingHelp
        ? [
            {
              familyId,
              occurrenceId: waitingHelp.id,
              childId: waitingHelp.childId,
              createdAt: minutesAgo(now, 5),
            },
          ]
        : []),
    ],
  });

  // ----- experiências e troca -----
  const experience = (
    title: string,
    icon: string,
    cost: number,
    description?: string,
    suggestedBy?: string,
  ) =>
    prisma.experience.create({
      data: {
        familyId,
        title,
        icon,
        cost,
        description,
        suggestedByChildId: suggestedBy ?? null,
        status: suggestedBy ? 'suggested' : 'active',
      },
    });
  await experience(
    'Escolher o filme de sexta',
    'Clapperboard',
    120,
    'Você escolhe, a família assiste junto com pipoca.',
  );
  await experience(
    'Cozinhar juntos',
    'ChefHat',
    180,
    'Uma receita escolhida por você, feita a quatro mãos.',
  );
  const gameNight = await experience(
    'Noite de jogos',
    'Dices',
    150,
    'Jogos de tabuleiro com todo mundo.',
  );
  await experience(
    'Passeio no parque',
    'TreeDeciduous',
    250,
    'Uma manhã de sábado no parque.',
  );
  await experience('Dormir mais tarde no sábado', 'Moon', 200);
  await experience(
    'Acampamento na sala',
    'Tent',
    400,
    'Barraca, lanterna e histórias.',
  );
  await experience('Ir à pista de skate', 'Bike', 0, undefined, theo.id);

  const yesterday = minutesAgo(now, 60 * 24);
  const redemptionId = uuidv7(yesterday);
  await prisma.redemption.create({
    data: {
      id: redemptionId,
      familyId,
      experienceId: gameNight.id,
      childId: bia.id,
      cost: 150,
      createdAt: yesterday,
    },
  });
  points.push({
    id: uuidv7(yesterday),
    familyId,
    childId: bia.id,
    amount: -150,
    reason: 'redemption',
    refId: redemptionId,
    actorKind: 'child',
    actorId: bia.id,
    createdAt: yesterday,
  });
  await prisma.pointEntry.createMany({ data: points });

  // ----- agenda escolar -----
  const d = (n: number) => dbDate(addDays(today, n));
  const mathExamId = uuidv7(now);
  const schoolEvents: Omit<Prisma.SchoolEventCreateManyInput, 'familyId'>[] = [
    {
      id: mathExamId,
      childId: theo.id,
      kind: 'exam',
      title: 'Prova de Matemática',
      subject: 'Frações',
      date: d(2),
      time: '08:00',
      source: 'fiap',
      externalId: 'fiap-mat-001',
    },
    {
      childId: lia.id,
      kind: 'assignment',
      title: 'Maquete do Sistema Solar',
      subject: 'Ciências',
      date: d(1),
      time: '07:30',
      source: 'fiap',
      externalId: 'fiap-cie-002',
    },
    {
      childId: bia.id,
      kind: 'exam',
      title: 'Prova de Química',
      subject: 'Ligações químicas',
      date: d(3),
      time: '10:00',
      source: 'fiap',
      externalId: 'fiap-qui-003',
    },
    {
      childId: bia.id,
      kind: 'assignment',
      title: 'Projeto de Python',
      subject: 'Curso técnico',
      date: d(5),
      time: '19:00',
      source: 'fiap',
      externalId: 'fiap-py-004',
    },
    {
      childId: lia.id,
      kind: 'event',
      title: 'Festa da primavera',
      subject: 'Trazer prato doce',
      date: d(4),
      time: '14:00',
      source: 'manual',
    },
    {
      childId: theo.id,
      kind: 'event',
      title: 'Feira de Ciências',
      subject: 'Apresentação em grupo',
      date: d(6),
      time: '09:00',
      source: 'fiap',
      externalId: 'fiap-fei-005',
    },
    {
      childId: lia.id,
      kind: 'event',
      title: 'Aula de música',
      subject: 'Levar a flauta',
      date: d(0),
      time: '14:00',
      source: 'manual',
    },
  ];
  await prisma.schoolEvent.createMany({
    data: schoolEvents.map((e) => ({ ...e, familyId })),
  });

  // ----- avisos (um por responsável) e histórico -----
  const notifications = [
    {
      kind: 'submitted',
      title: '4 tarefas aguardando você',
      body: 'Lia, Theo e Bia enviaram tarefas para confirmar.',
      min: 20,
      read: false,
    },
    {
      kind: 'school',
      title: 'Prova de Matemática em 2 dias',
      body: 'Theo · Frações. Que tal um plano de estudo?',
      min: 90,
      read: false,
      childId: theo.id,
      refId: mathExamId,
    },
    {
      kind: 'redemption',
      title: 'Bia trocou pontos',
      body: 'Noite de jogos · combinar um dia com ela.',
      min: 60 * 20,
      read: true,
      childId: bia.id,
      refId: redemptionId,
    },
    {
      kind: 'achievement',
      title: 'Theo subiu de nível',
      body: 'Organização: agora é "Consigo sozinho". Que tal deixar a mochila no modo "Confio em você"?',
      min: 60 * 26,
      read: true,
      childId: theo.id,
    },
    {
      kind: 'summary',
      title: 'Resumo de ontem',
      body: '11 tarefas feitas, 1 pedido de ajuda, 2 eventos da escola nesta semana.',
      min: 60 * 14,
      read: true,
    },
  ] as const;
  const sortedNotifications = [...notifications].sort((x, y) => y.min - x.min);
  await prisma.notification.createMany({
    data: [marina.id, rafael.id].flatMap((recipientGuardianId) =>
      sortedNotifications.map((n) => {
        const createdAt = minutesAgo(now, n.min);
        return {
          id: uuidv7(createdAt),
          familyId,
          recipientGuardianId,
          kind: n.kind,
          title: n.title,
          body: n.body,
          childId: 'childId' in n ? n.childId : null,
          refId: 'refId' in n ? n.refId : null,
          readAt: n.read ? createdAt : null,
          createdAt,
        };
      }),
    ),
  });

  const audit = [
    {
      guardianId: rafael.id,
      action: 'pairing.created',
      summary: 'Pareou o aparelho "Celular da Bia"',
      min: 60 * 72,
    },
    {
      guardianId: marina.id,
      action: 'experience.created',
      summary: 'Criou a experiência "Acampamento na sala"',
      min: 60 * 48,
    },
    {
      guardianId: marina.id,
      action: 'invite.created',
      summary: 'Convidou Vó Célia como responsável',
      min: 60 * 30,
    },
    {
      guardianId: rafael.id,
      action: 'approval.batch',
      summary: 'Aprovou 3 tarefas em lote (Theo)',
      min: 60 * 22,
    },
  ];
  await prisma.auditEntry.createMany({
    data: audit.map(({ min, ...a }) => {
      const createdAt = minutesAgo(now, min);
      return { ...a, id: uuidv7(createdAt), familyId, createdAt };
    }),
  });

  const counts = {
    ocorrências: occurrences.length,
    enviadas: occurrences.filter((o) => o.status === 'submitted').length,
    lançamentos: points.length,
  };
  console.log(`✓ Família Andrade criada (hoje = ${today}).`, counts);
  console.log(
    `  Logins: ${EMAILS.join(', ')} · senha "${SEED_PASSWORD}" · PIN 1234`,
  );
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
