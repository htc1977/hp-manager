import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AdminModule } from './admin/admin.module';
import { AnamnesisModule } from './anamnesis/anamnesis.module';
import { SessionAuthGuard } from './auth/session-auth.guard';
import { CaldavModule } from './caldav/caldav.module';
import { CoreModule } from './core.module';
import { HealthController } from './health/health.controller';
import { DocumentsModule } from './documents/documents.module';
import { InvoicesModule } from './invoices/invoices.module';
import { PatientsModule } from './patients/patients.module';
import { PortalModule } from './portal/portal.module';
import { SessionsModule } from './sessions/sessions.module';
import { TherapyModule } from './therapy/therapy.module';
import { UsersModule } from './users/users.module';

/**
 * Eine Composition Root. CoreModule stellt Konfiguration und Prisma einmal bereit.
 * Die Session schützt die API. Patienten, Sitzungen, Anamnesen, Therapiepläne, Rechnungen, Vorlagen und Dokumente sind für jeden angemeldeten Mitarbeiter erreichbar. Vorlagen pflegt nur die Administration. Das Portal hat eine eigene Sitzung. Der Download-Link ist öffentlich.
 */
@Module({
  imports: [
    CoreModule,
    AdminModule,
    UsersModule,
    PatientsModule,
    SessionsModule,
    InvoicesModule,
    DocumentsModule,
    AnamnesisModule,
    PortalModule,
    TherapyModule,
    CaldavModule,
  ],
  controllers: [HealthController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: SessionAuthGuard,
    },
  ],
})
export class AppModule {}
