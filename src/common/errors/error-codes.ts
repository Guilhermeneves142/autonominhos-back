/**
 * Códigos de erro da API: lista FECHADA, publicada como enum no OpenAPI (o front faz `switch` tipado).
 * Precisa de um código novo? Acrescente aqui (com comentário) no mesmo PR do módulo.
 */
export const ERROR_CODES = [
  // ----- genéricos (o filtro usa quando ninguém escolheu outro) -----
  /** 400: corpo, query ou parâmetro fora do schema. `details` lista os campos. */
  'VALIDACAO',
  /** 401: sem token, token vencido ou inválido. */
  'NAO_AUTENTICADO',
  /** 403: logado, mas o papel não permite (ex.: token de criança em rota de responsável). */
  'SEM_PERMISSAO',
  /** 404: não existe, ou é de outra família (a API não diferencia). */
  'NAO_ENCONTRADO',
  /** 409: conflito com o estado atual. */
  'CONFLITO',
  /** 409: violação de unicidade (P2002). */
  'JA_EXISTE',
  /** 422: um id do corpo não existe nesta família (P2003 ou checagem do service). */
  'REFERENCIA_INVALIDA',
  /** 422: regra de negócio com entrada válida. Prefira um código específico abaixo. */
  'REGRA_DE_NEGOCIO',
  /** 413 */
  'CORPO_GRANDE_DEMAIS',
  /** 429 */
  'MUITAS_REQUISICOES',
  /** 500 */
  'ERRO_INTERNO',
  /** 503 */
  'SERVICO_INDISPONIVEL',

  // ----- auth -----
  /** 401: e-mail ou senha errados (resposta igual para os dois casos). */
  'CREDENCIAIS_INVALIDAS',

  // ----- tarefas -----
  /** 409: a ocorrência não aceita essa ação no estado atual (máquina de estados). */
  'TRANSICAO_INVALIDA',
  /** 422: já existe outra opção escolhida no bloco "Eu escolho" neste dia (R6). */
  'ESCOLHA_JA_FEITA',
  /** 422: ação de criança fora do dia (ocorrência de outro dia que não hoje). */
  'FORA_DO_DIA',

  // ----- pontos (o dev do módulo 3 completa) -----
  /** 422: saldo menor que o custo (R2). */
  'SALDO_INSUFICIENTE',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];
