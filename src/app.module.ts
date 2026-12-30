import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AgentSettingsModule } from './agent-settings/agent-settings.module.js';
import { ApprovalsModule } from './approvals/approvals.module.js';
import { AuthModule } from './auth/auth.module.js';
import { TimeModule } from './common/time/time.module.js';
import { envSchema } from './config/env.js';
import { ExperiencesModule } from './experiences/experiences.module.js';
import { FamiliesModule } from './families/families.module.js';
import { HealthModule } from './health/health.module.js';
import { HelpRequestsModule } from './help-requests/help-requests.module.js';
import { SchoolEventsModule } from './school-events/school-events.module.js';
import { InvitesModule } from './invites/invites.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PairingsModule } from './pairings/pairings.module.js';
import { PreferencesModule } from './preferences/preferences.module.js';
import { PointsModule } from './points/points.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ProgressModule } from './progress/progress.module.js';
import { TasksModule } from './tasks/tasks.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    PrismaModule,
    TimeModule,
    AuthModule,
    FamiliesModule,
    InvitesModule,
    PairingsModule,
    PointsModule,
    TasksModule,
    ApprovalsModule,
    HelpRequestsModule,
    ExperiencesModule,
    ProgressModule,
    PreferencesModule,
    SchoolEventsModule,
    NotificationsModule,
    AgentSettingsModule,
    HealthModule,
    // módulos de feature entram aqui (pnpm novo:modulo <nome> lembra de registrar)
  ],
})
export class AppModule {}
