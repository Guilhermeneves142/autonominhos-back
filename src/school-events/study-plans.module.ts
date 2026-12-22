import { Module } from '@nestjs/common';
import { StudyPlansService } from './study-plans.service.js';

/** Separado da agenda para os avisos também poderem encerrar planos, sem import circular. */
@Module({ providers: [StudyPlansService], exports: [StudyPlansService] })
export class StudyPlansModule {}
