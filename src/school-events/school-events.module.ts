import { Module } from '@nestjs/common';
import {
  FiapSchoolMockAdapter,
  SchoolCalendarProvider,
} from './school-calendar.provider.js';
import { SchoolEventsController } from './school-events.controller.js';
import { SchoolEventsService } from './school-events.service.js';

/** Agenda escolar (P07, ADR-0011): cadastro manual e sincronização FIAP School simulada. */
@Module({
  controllers: [SchoolEventsController],
  providers: [
    SchoolEventsService,
    { provide: SchoolCalendarProvider, useClass: FiapSchoolMockAdapter },
  ],
})
export class SchoolEventsModule {}
