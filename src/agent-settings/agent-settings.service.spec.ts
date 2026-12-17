import { Test } from '@nestjs/testing';
import { SecretBox, SecretCipher } from '../common/crypto/secret-box.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AgentSettingsService } from './agent-settings.service.js';

const user = { id: 'g1', familyId: 'f1', role: 'guardian' } as never;
const KEY = 'sk-ant-api03-abcdefghijklmnop1234';

describe('AgentSettingsService', () => {
  let service: AgentSettingsService;
  let tx: Record<string, any>;
  let prisma: Record<string, any>;
  const cipher = new SecretCipher('z'.repeat(32));

  beforeEach(async () => {
    tx = {
      agentSettings: {
        upsert: vi.fn(),
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      auditEntry: { create: vi.fn() },
    };
    prisma = {
      agentSettings: { findUnique: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn((fn: (t: unknown) => unknown) => fn(tx)),
    };
    const ref = await Test.createTestingModule({
      providers: [
        AgentSettingsService,
        { provide: PrismaService, useValue: prisma },
        { provide: SecretBox, useValue: cipher },
      ],
    }).compile();
    service = ref.get(AgentSettingsService);
  });

  it('sem chave salva, diz que não está configurado', async () => {
    await expect(service.get(user)).resolves.toMatchObject({
      configured: false,
      last4: null,
    });
  });

  it('salva cifrada, guarda só os 4 últimos e audita', async () => {
    prisma.agentSettings.findUnique.mockResolvedValue({ apiKeyLast4: '1234' });
    const res = await service.setApiKey(user, { apiKey: KEY });
    expect(res).toMatchObject({ configured: true, last4: '1234' });
    const { create } = tx.agentSettings.upsert.mock.calls[0][0];
    expect(create.apiKeyCiphertext).not.toContain('abcdefgh');
    expect(cipher.decrypt(create.apiKeyCiphertext)).toBe(KEY);
    expect(tx.auditEntry.create.mock.calls[0][0].data.action).toBe(
      'agent.key_saved',
    );
  });

  it('entrega a chave decifrada ao agente; sem chave = 404', async () => {
    await expect(service.credentials(user)).rejects.toMatchObject({
      status: 404,
    });
    prisma.agentSettings.findUnique.mockResolvedValue({
      apiKeyCiphertext: cipher.encrypt(KEY),
    });
    await expect(service.credentials(user)).resolves.toMatchObject({
      apiKey: KEY,
    });
  });

  it('remover sem nada salvo não audita', async () => {
    tx.agentSettings.deleteMany.mockResolvedValue({ count: 0 });
    await service.removeApiKey(user);
    expect(tx.auditEntry.create).not.toHaveBeenCalled();
  });
});
