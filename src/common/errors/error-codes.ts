/**
 * Códigos de erro da API: lista FECHADA, publicada como enum no OpenAPI (o front faz `switch` tipado).
 * Precisa de um código novo? Acrescente aqui (com comentário) no mesmo PR do módulo.
 */
export const ERROR_CODES = [
  // ----- genéricos (o filtro usa quando ninguém escolheu outro) -----
  /** 400: corpo, query ou parâmetro fora do schema. `details` lista os campos. */
  'VALIDATION',
  /** 401: sem token, token vencido ou inválido. */
  'UNAUTHENTICATED',
  /** 403: logado, mas o papel não permite (ex.: token de criança em rota de responsável). */
  'FORBIDDEN',
  /** 404: não existe, ou é de outra família (a API não diferencia). */
  'NOT_FOUND',
  /** 409: conflito com o estado atual. */
  'CONFLICT',
  /** 409: violação de unicidade (P2002). */
  'ALREADY_EXISTS',
  /** 422: um id do corpo não existe nesta família (P2003 ou checagem do service). */
  'INVALID_REFERENCE',
  /** 422: regra de negócio com entrada válida. Prefira um código específico abaixo. */
  'BUSINESS_RULE',
  /** 413 */
  'PAYLOAD_TOO_LARGE',
  /** 429 */
  'TOO_MANY_REQUESTS',
  /** 500 */
  'INTERNAL_ERROR',
  /** 503 */
  'SERVICE_UNAVAILABLE',

  // ----- auth -----
  /** 401: e-mail ou senha errados (resposta igual para os dois casos). */
  'INVALID_CREDENTIALS',

  // ----- tarefas -----
  /** 409: a ocorrência não aceita essa ação no estado atual (máquina de estados). */
  'INVALID_TRANSITION',
  /** 422: já existe outra opção escolhida no bloco "Eu escolho" neste dia (R6). */
  'CHOICE_ALREADY_MADE',
  /** 422: ação de criança fora do dia (ocorrência de outro dia que não hoje). */
  'NOT_TODAY',

  // ----- pontos (o dev do módulo 3 completa) -----
  /** 422: saldo menor que o custo (R2). */
  'INSUFFICIENT_BALANCE',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];
