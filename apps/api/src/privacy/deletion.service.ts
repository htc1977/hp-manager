import { unlink, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AppConfig, PatientDeletion, PurgeResult } from '@hp/shared';
import { Prisma } from '@prisma/client';
import { APP_CONFIG } from '../config/app-config';
import { pathInside } from '../documents/document-rules';
import { formatDateOnly, parseDateOnly, todayInBerlin } from '../patients/patient-rules';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import { addCalendarDays } from './privacy-rules';

const PATIENT_ENTITY = 'patient';

@Injectable()
export class DeletionService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  request(patientId: number, actor: string): Promise<PatientDeletion> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await tx.patient.findUnique({ where: { id: patientId } });
        if (!current) throw new NotFoundException('Patient nicht gefunden.');
        if (current.deletionRequestedAt) {
          throw new UnprocessableEntityException('Die Löschung ist schon vorgemerkt.');
        }
        const settings = await tx.privacySettings.findUnique({ where: { singleton: 1 } });
        const retentionDays = settings?.retentionDays ?? 3650;
        const today = todayInBerlin();
        const purgeAfter = addCalendarDays(today, retentionDays);
        const requestedAt = new Date();
        await tx.patient.update({
          where: { id: patientId },
          data: {
            active: false,
            deletionRequestedAt: requestedAt,
            deletionRequestedBy: actor,
            purgeAfter: parseDateOnly(purgeAfter),
            updatedAt: requestedAt,
          },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: requestedAt,
            kind: 'deletion_requested',
            entityType: PATIENT_ENTITY,
            entityId: String(patientId),
            before: { active: current.active },
            after: { active: false, purgeAfter },
          },
        });
        return {
          requestedAt: requestedAt.toISOString(),
          purgeAfter,
          requestedBy: actor,
        };
      }),
    );
  }

  revoke(patientId: number, actor: string): Promise<void> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await tx.patient.findUnique({ where: { id: patientId } });
        if (!current) throw new NotFoundException('Patient nicht gefunden.');
        if (!current.deletionRequestedAt || !current.purgeAfter) {
          throw new UnprocessableEntityException('Es ist keine Löschung vorgemerkt.');
        }
        const now = new Date();
        await tx.patient.update({
          where: { id: patientId },
          data: {
            deletionRequestedAt: null,
            deletionRequestedBy: null,
            purgeAfter: null,
            updatedAt: now,
          },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: now,
            kind: 'deletion_revoked',
            entityType: PATIENT_ENTITY,
            entityId: String(patientId),
            before: { purgeAfter: formatDateOnly(current.purgeAfter) },
            after: { purgeAfter: null },
          },
        });
      }),
    );
  }

  dueCount(): Promise<{ count: number }> {
    const today = parseDateOnly(todayInBerlin());
    return withDatabase(async () => {
      const count = await this.prisma.patient.count({
        where: { deletionRequestedAt: { not: null }, purgeAfter: { lte: today } },
      });
      return { count };
    });
  }

  /** Entfernt jeden vorgemerkten Patienten, dessen Fristende heute oder früher liegt. */
  async purge(actor: string): Promise<PurgeResult> {
    const today = parseDateOnly(todayInBerlin());
    const due = await withDatabase(() =>
      this.prisma.patient.findMany({
        where: { deletionRequestedAt: { not: null }, purgeAfter: { lte: today } },
        select: { id: true },
        orderBy: { id: 'asc' },
      }),
    );
    let purged = 0;
    for (const row of due) {
      const removed = await this.purgeOne(row.id, actor);
      if (removed) purged += 1;
    }
    return { purged };
  }

  private async purgeOne(patientId: number, actor: string): Promise<boolean> {
    const files = await withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const patient = await tx.patient.findUnique({ where: { id: patientId } });
        if (!patient?.deletionRequestedAt || !patient.purgeAfter) return null;
        const today = todayInBerlin();
        if (formatDateOnly(patient.purgeAfter) > today) return null;

        const [sessions, appointments, anamneses, plans, documents, invoices, consents, account] =
          await Promise.all([
            tx.sessionNote.findMany({ where: { patientId }, select: { id: true } }),
            tx.appointment.findMany({ where: { patientId }, select: { id: true } }),
            tx.anamnesis.findMany({ where: { patientId }, select: { id: true } }),
            tx.therapyPlan.findMany({ where: { patientId }, select: { id: true } }),
            tx.patientDocument.findMany({
              where: { patientId },
              select: { id: true, storagePath: true },
            }),
            tx.invoice.findMany({
              where: { patientId },
              select: { id: true, pdfPath: true, yamlPath: true },
            }),
            tx.patientConsent.findMany({ where: { patientId }, select: { id: true } }),
            tx.portalAccount.findUnique({ where: { patientId }, select: { id: true } }),
          ]);

        await tx.invoiceLine.deleteMany({ where: { invoice: { patientId } } });
        await tx.invoice.deleteMany({ where: { patientId, cancelsInvoiceId: { not: null } } });
        await tx.invoice.deleteMany({ where: { patientId } });
        await tx.appointmentTask.deleteMany({ where: { appointment: { patientId } } });
        await tx.appointment.deleteMany({ where: { patientId } });
        await tx.anamnesisVersion.deleteMany({ where: { anamnesis: { patientId } } });
        await tx.anamnesis.deleteMany({ where: { patientId } });
        await tx.sessionNote.deleteMany({ where: { patientId } });
        await tx.therapyPlan.deleteMany({ where: { patientId } });
        await tx.portalLoginToken.deleteMany({ where: { patientId } });
        if (account) await tx.portalAccount.delete({ where: { id: account.id } });
        await tx.patientDocument.deleteMany({ where: { patientId } });
        await tx.patientConsent.deleteMany({ where: { patientId } });
        await tx.auditEvent.deleteMany({
          where: {
            OR: auditTargets({
              patientId,
              sessions: sessions.map((row) => row.id),
              appointments: appointments.map((row) => row.id),
              anamneses: anamneses.map((row) => row.id),
              plans: plans.map((row) => row.id),
              documents: documents.map((row) => row.id),
              invoices: invoices.map((row) => row.id),
              consents: consents.map((row) => row.id),
              accountId: account?.id ?? null,
            }),
          },
        });
        await tx.patient.delete({ where: { id: patientId } });
        const purgedAt = new Date();
        await tx.deletionProtocol.create({
          data: {
            patientId,
            requestedAt: patient.deletionRequestedAt,
            purgeAfter: patient.purgeAfter,
            purgedAt,
            actor,
            requestedBy: patient.deletionRequestedBy ?? '',
            sessions: sessions.length,
            appointments: appointments.length,
            anamneses: anamneses.length,
            therapyPlans: plans.length,
            documents: documents.length,
            invoices: invoices.length,
            consents: consents.length,
          },
        });
        return {
          documents: documents.map((row) => row.storagePath),
          invoices: invoices.flatMap((row) => [row.pdfPath, row.yamlPath]),
        };
      }),
    );
    if (!files) return false;
    await removeStored(this.config.paths.documents, files.documents, patientId);
    await removeStored(this.config.paths.invoices, files.invoices, null);
    return true;
  }
}

function auditTargets(ids: {
  patientId: number;
  sessions: number[];
  appointments: number[];
  anamneses: number[];
  plans: number[];
  documents: number[];
  invoices: number[];
  consents: number[];
  accountId: number | null;
}): Prisma.AuditEventWhereInput[] {
  const targets: Prisma.AuditEventWhereInput[] = [
    { entityType: 'patient', entityId: String(ids.patientId) },
  ];
  const groups: Array<[string, number[]]> = [
    ['session_note', ids.sessions],
    ['appointment', ids.appointments],
    ['anamnesis', ids.anamneses],
    ['therapy_plan', ids.plans],
    ['patient_document', ids.documents],
    ['invoice', ids.invoices],
    ['patient_consent', ids.consents],
  ];
  for (const [entityType, entityIds] of groups) {
    if (entityIds.length === 0) continue;
    targets.push({ entityType, entityId: { in: entityIds.map(String) } });
  }
  if (ids.accountId !== null) {
    targets.push({ entityType: 'portal_account', entityId: String(ids.accountId) });
  }
  return targets;
}

async function removeStored(
  root: string,
  paths: string[],
  patientId: number | null,
): Promise<void> {
  const base = resolve(root);
  for (const stored of paths) {
    const target = resolve(stored);
    if (!pathInside(base, target)) continue;
    await unlink(target).catch(() => undefined);
  }
  if (patientId === null) return;
  const directory = resolve(base, String(patientId));
  if (!pathInside(base, directory)) return;
  await rm(directory, { recursive: true, force: true }).catch(() => undefined);
}
