import { z } from 'zod';

/** Modelo que o agente usa (fixo por enquanto). */
export const AGENT_MODEL = 'claude-sonnet-5-5';

export const agentSettingsResponseSchema = z
  .object({
    /** Há uma chave salva para a família? */
    configured: z.boolean(),
    /** Últimos 4 caracteres da chave salva (a chave inteira nunca volta nesta rota). */
    last4: z.string().nullable(),
    model: z.string(),
  })
  .meta({ id: 'AgentSettings' });
export type AgentSettingsResponse = z.infer<typeof agentSettingsResponseSchema>;

export const setAgentApiKeySchema = z
  .object({
    apiKey: z
      .string()
      .trim()
      .min(20, 'A chave parece curta demais')
      .max(300, 'A chave parece longa demais')
      .startsWith('sk-ant-', 'A chave da Anthropic começa com "sk-ant-"'),
  })
  .meta({ id: 'SetAgentApiKey' });
export type SetAgentApiKeyInput = z.infer<typeof setAgentApiKeySchema>;

export const agentCredentialsResponseSchema = z
  .object({ apiKey: z.string(), model: z.string() })
  .meta({ id: 'AgentCredentials' });
