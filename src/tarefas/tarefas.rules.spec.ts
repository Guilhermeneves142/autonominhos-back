import {
  decideTransition,
  nextStatus,
  planOccurrences,
  TRANSITIONS,
} from './tarefas.rules.js';

describe('máquina de estados da ocorrência', () => {
  it('é a mesma tabela do @app/domain (docs/05-dominio.md)', () => {
    expect(TRANSITIONS).toEqual({
      agendada: { iniciar: 'em_andamento', encerrar_dia: 'nao_realizada' },
      em_andamento: { pausar: 'pausada', terminar: 'enviada' },
      pausada: { retomar: 'em_andamento' },
      enviada: { aprovar: 'concluida', devolver: 'tentar_de_novo' },
      tentar_de_novo: { tentar_novamente: 'em_andamento' },
      concluida: {},
      nao_realizada: {},
    });
  });

  it('terminar depende do nível de confirmação', () => {
    expect(nextStatus('em_andamento', 'terminar', 'auto')).toBe('concluida');
    expect(nextStatus('em_andamento', 'terminar', 'foto')).toBe('enviada');
    expect(nextStatus('em_andamento', 'terminar', 'responsavel')).toBe(
      'enviada',
    );
  });

  it('aplica a transição válida', () => {
    expect(decideTransition('agendada', 'iniciar', 'auto')).toEqual({
      kind: 'apply',
      from: 'agendada',
      to: 'em_andamento',
    });
  });

  it('repetir a ação é idempotente (duplo toque)', () => {
    expect(decideTransition('em_andamento', 'iniciar', 'auto')).toEqual({
      kind: 'noop',
    });
    expect(decideTransition('enviada', 'terminar', 'foto')).toEqual({
      kind: 'noop',
    });
    expect(decideTransition('concluida', 'terminar', 'auto')).toEqual({
      kind: 'noop',
    });
    expect(decideTransition('pausada', 'pausar', 'auto')).toEqual({
      kind: 'noop',
    });
  });

  it('o resto é inválido', () => {
    expect(decideTransition('agendada', 'terminar', 'auto')).toEqual({
      kind: 'invalid',
    });
    expect(decideTransition('concluida', 'iniciar', 'auto')).toEqual({
      kind: 'invalid',
    });
    expect(decideTransition('nao_realizada', 'iniciar', 'auto')).toEqual({
      kind: 'invalid',
    });
  });
});

describe('ocorrências sob demanda', () => {
  const template = {
    id: 't1',
    weekdays: [1, 3],
    firstDay: '2026-12-08',
    childIds: ['c1', 'c2'],
  };

  it('gera só nos dias da semana do modelo, para cada criança', () => {
    // 07/12/2026 é segunda; 09/12 é quarta.
    const planned = planOccurrences([template], '2026-12-07', '2026-12-13');
    expect(planned).toEqual([
      { templateId: 't1', childId: 'c1', date: '2026-12-09' },
      { templateId: 't1', childId: 'c2', date: '2026-12-09' },
    ]);
  });

  it('não gera antes do dia em que o modelo foi criado', () => {
    expect(planOccurrences([template], '2026-12-07', '2026-12-07')).toEqual([]);
  });
});
