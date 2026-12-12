import { Module } from '@nestjs/common';
import { PontosModule } from '../pontos/pontos.module.js';
import { OcorrenciasController } from './ocorrencias.controller.js';
import { OcorrenciasService } from './ocorrencias.service.js';
import {
  BlocosDeEscolhaController,
  TarefasController,
} from './tarefas.controller.js';
import { TarefasService } from './tarefas.service.js';

/**
 * Tarefas: modelos (P03), blocos "Eu escolho" (R6), ocorrências e máquina de estados.
 * MÓDULO DE REFERÊNCIA: copie a estrutura daqui (CLAUDE.md, "Como criar um módulo").
 * Exporta OcorrenciasService para aprovações (aprovar/devolver) e o resumo diário (sync).
 */
@Module({
  imports: [PontosModule],
  controllers: [
    TarefasController,
    BlocosDeEscolhaController,
    OcorrenciasController,
  ],
  providers: [TarefasService, OcorrenciasService],
  exports: [OcorrenciasService],
})
export class TarefasModule {}
