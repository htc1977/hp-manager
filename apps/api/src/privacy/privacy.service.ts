import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  type ConsentRecord,
  type DeletionProtocolItem,
  type PrivacySettings,
  type ProcessorRecord,
} from '@hp/shared';
import { Prisma } from '@prisma/client';
import { diffRecords } from '../audit/record';
import { formatDateOnly, parseDateOnly } from '../patients/patient-rules';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import type { ConsentWriteDto, PrivacySettingsDto, ProcessorWriteDto } from './dto/privacy.dto';
import { requireOpenPatient } from './open-patient';
import {
  consentError,
  defaultPrivacySettings,
  isConsentDecision,
  privacySettingsError,
  processorError,
} from './privacy-rules';

const CONSENT_ENTITY = 'patient_consent';
const SETTINGS_ENTITY = 'privacy_settings';
const PROCESSOR_ENTITY = 'processor';

@Injectable()
export class PrivacyService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  listConsents(patientId: number): Promise<ConsentRecord[]> {
    return withDatabase(async () => {
      const patient = await this.prisma.patient.findUnique({
        where: { id: patientId },
        select: { id: true },
      });
      if (!patient) throw new NotFoundException('Patient nicht gefunden.');
      const rows = await this.prisma.patientConsent.findMany({
        where: { patientId },
        orderBy: [{ recordedAt: 'desc' }, { id: 'desc' }],
      });
      return rows.map(toConsent);
    });
  }

  removeConsent(patientId: number, id: number, actor: string): Promise<void> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        await requireOpenPatient(tx, patientId);
        const current = await tx.patientConsent.findFirst({ where: { id, patientId } });
        if (!current) throw new NotFoundException('Einwilligung nicht gefunden.');
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: CONSENT_ENTITY,
            entityId: String(id),
            before: {
              patientId,
              subject: current.subject,
              version: current.version,
              decision: current.decision,
            },
            after: Prisma.JsonNull,
          },
        });
        await tx.patientConsent.delete({ where: { id } });
      }),
    );
  }

  recordConsent(patientId: number, input: ConsentWriteDto, actor: string): Promise<ConsentRecord> {
    const error = consentError(input);
    if (error) throw new UnprocessableEntityException(error);
    if (!isConsentDecision(input.decision)) {
      throw new UnprocessableEntityException('Die Entscheidung ist ungültig.');
    }
    const decision = input.decision;
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        await requireOpenPatient(tx, patientId);
        const now = new Date();
        const row = await tx.patientConsent.create({
          data: {
            patientId,
            subject: input.subject.trim(),
            version: input.version.trim(),
            decision,
            recordedAt: now,
            actor,
          },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: now,
            entityType: CONSENT_ENTITY,
            entityId: String(row.id),
            before: Prisma.JsonNull,
            after: {
              patientId,
              subject: row.subject,
              version: row.version,
              decision: row.decision,
            },
          },
        });
        return toConsent(row);
      }),
    );
  }

  readSettings(): Promise<PrivacySettings> {
    return withDatabase(async () => {
      const row = await this.prisma.privacySettings.findUnique({ where: { singleton: 1 } });
      return row ? toSettings(row) : defaultPrivacySettings();
    });
  }

  saveSettings(input: PrivacySettingsDto, actor: string): Promise<PrivacySettings> {
    const next: PrivacySettings = {
      retentionDays: input.retentionDays,
      weeklyCapacityMinutes: input.weeklyCapacityMinutes,
    };
    const error = privacySettingsError(next);
    if (error) throw new UnprocessableEntityException(error);
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await tx.privacySettings.findUnique({ where: { singleton: 1 } });
        const before = current ? toSettings(current) : null;
        if (before && sameSettings(before, next)) return before;
        await tx.privacySettings.upsert({
          where: { singleton: 1 },
          create: { singleton: 1, ...next },
          update: next,
        });
        const changed = diffRecords(
          flatSettings(before ?? defaultPrivacySettings()),
          flatSettings(next),
        );
        if (changed) {
          await tx.auditEvent.create({
            data: {
              actor,
              at: new Date(),
              entityType: SETTINGS_ENTITY,
              entityId: '1',
              before: before ? changed.before : Prisma.JsonNull,
              after: changed.after,
            },
          });
        }
        return next;
      }),
    );
  }

  listProtocols(): Promise<DeletionProtocolItem[]> {
    return withDatabase(async () => {
      const rows = await this.prisma.deletionProtocol.findMany({
        orderBy: [{ purgedAt: 'desc' }, { id: 'desc' }],
      });
      return rows.map((row) => ({
        id: row.id,
        patientId: row.patientId,
        requestedAt: row.requestedAt.toISOString(),
        purgeAfter: formatDateOnly(row.purgeAfter),
        purgedAt: row.purgedAt.toISOString(),
        actor: row.actor,
        requestedBy: row.requestedBy,
        sessions: row.sessions,
        appointments: row.appointments,
        anamneses: row.anamneses,
        therapyPlans: row.therapyPlans,
        documents: row.documents,
        invoices: row.invoices,
        consents: row.consents,
      }));
    });
  }

  listProcessors(): Promise<ProcessorRecord[]> {
    return withDatabase(async () => {
      const rows = await this.prisma.processorRecord.findMany({
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      return rows.map(toProcessor);
    });
  }

  createProcessor(input: ProcessorWriteDto, actor: string): Promise<ProcessorRecord> {
    const draft = processorDraft(input);
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const now = new Date();
        const row = await tx.processorRecord.create({
          data: {
            name: draft.name,
            purpose: draft.purpose,
            contractedOn: parseDateOnly(draft.contractedOn),
            notes: draft.notes,
            createdAt: now,
            updatedAt: now,
          },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: now,
            entityType: PROCESSOR_ENTITY,
            entityId: String(row.id),
            before: Prisma.JsonNull,
            after: flatProcessor(toProcessor(row)),
          },
        });
        return toProcessor(row);
      }),
    );
  }

  updateProcessor(id: number, input: ProcessorWriteDto, actor: string): Promise<ProcessorRecord> {
    const draft = processorDraft(input);
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await tx.processorRecord.findUnique({ where: { id } });
        if (!current) throw new NotFoundException('Verarbeiter nicht gefunden.');
        const before = toProcessor(current);
        const next = { ...draft };
        if (
          before.name === next.name &&
          before.purpose === next.purpose &&
          before.contractedOn === next.contractedOn &&
          before.notes === next.notes
        ) {
          return before;
        }
        const row = await tx.processorRecord.update({
          where: { id },
          data: {
            name: next.name,
            purpose: next.purpose,
            contractedOn: parseDateOnly(next.contractedOn),
            notes: next.notes,
            updatedAt: new Date(),
          },
        });
        const changed = diffRecords(flatProcessor(before), flatProcessor(toProcessor(row)));
        if (changed) {
          await tx.auditEvent.create({
            data: {
              actor,
              at: new Date(),
              entityType: PROCESSOR_ENTITY,
              entityId: String(id),
              before: changed.before,
              after: changed.after,
            },
          });
        }
        return toProcessor(row);
      }),
    );
  }

  removeProcessor(id: number, actor: string): Promise<void> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await tx.processorRecord.findUnique({ where: { id } });
        if (!current) throw new NotFoundException('Verarbeiter nicht gefunden.');
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: PROCESSOR_ENTITY,
            entityId: String(id),
            before: flatProcessor(toProcessor(current)),
            after: Prisma.JsonNull,
          },
        });
        await tx.processorRecord.delete({ where: { id } });
      }),
    );
  }
}

function processorDraft(input: ProcessorWriteDto): {
  name: string;
  purpose: string;
  contractedOn: string;
  notes: string;
} {
  const draft = {
    name: input.name.trim(),
    purpose: input.purpose.trim(),
    contractedOn: input.contractedOn.trim(),
    notes: (input.notes ?? '').trim(),
  };
  const error = processorError(draft);
  if (error) throw new UnprocessableEntityException(error);
  return draft;
}

function toConsent(row: {
  id: number;
  patientId: number;
  subject: string;
  version: string;
  decision: string;
  recordedAt: Date;
  actor: string;
}): ConsentRecord {
  if (!isConsentDecision(row.decision)) {
    throw new UnprocessableEntityException('Die Entscheidung ist ungültig.');
  }
  return {
    id: row.id,
    patientId: row.patientId,
    subject: row.subject,
    version: row.version,
    decision: row.decision,
    recordedAt: row.recordedAt.toISOString(),
    actor: row.actor,
  };
}

function toSettings(row: {
  retentionDays: number;
  weeklyCapacityMinutes: number;
}): PrivacySettings {
  return {
    retentionDays: row.retentionDays,
    weeklyCapacityMinutes: row.weeklyCapacityMinutes,
  };
}

function sameSettings(left: PrivacySettings, right: PrivacySettings): boolean {
  return (
    left.retentionDays === right.retentionDays &&
    left.weeklyCapacityMinutes === right.weeklyCapacityMinutes
  );
}

function flatSettings(value: PrivacySettings): Record<string, string> {
  return {
    retentionDays: String(value.retentionDays),
    weeklyCapacityMinutes: String(value.weeklyCapacityMinutes),
  };
}

function toProcessor(row: {
  id: number;
  name: string;
  purpose: string;
  contractedOn: Date;
  notes: string;
}): ProcessorRecord {
  return {
    id: row.id,
    name: row.name,
    purpose: row.purpose,
    contractedOn: formatDateOnly(row.contractedOn),
    notes: row.notes,
  };
}

function flatProcessor(row: ProcessorRecord): Record<string, string> {
  return {
    name: row.name,
    purpose: row.purpose,
    contractedOn: row.contractedOn,
    notes: row.notes,
  };
}
