import { Module } from '@nestjs/common';
import { TasksModule } from '../tasks/tasks.module.js';
import { ProgressController } from './progress.controller.js';
import { ProgressService } from './progress.service.js';

/** Painel da semana (P01) e "Meu progresso" (C05): só leitura, calculada do histórico. */
@Module({
  imports: [TasksModule],
  controllers: [ProgressController],
  providers: [ProgressService],
})
export class ProgressModule {}
