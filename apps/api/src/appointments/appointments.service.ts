import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  APPOINTMENT_PAGE_SIZE,
  CALDAV_SYNC_JOB,
  type AppointmentAuditChange,
  type AppointmentCalendarItem,
  type AppointmentCalendarResponse,
  type AppointmentDetail,
  type AppointmentListItem,
  type AppointmentListResponse,
  type AppointmentRecord,
  type AppointmentStatus,
  type AppointmentTaskCount,
  type AppointmentTaskItem,
  type AppointmentTaskKind,
  type AppointmentTaskListResponse,
} from '@hp/shared';
import { Prisma, type Appointment } from '@prisma/client';
import { CaldavConflictError } from '../caldav/caldav-client';
import { failureText } from '../caldav/job-summary';
import { snapshot, AppointmentSyncService } from '../caldav/sync.service';
import { PENDING_DELETION } from '../privacy/privacy-rules';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import type { AppointmentCancelDto } from './dto/appointment-cancel.dto';
import type { AppointmentDecisionDto } from './dto/appointment-decision.dto';
import type { AppointmentWriteDto } from './dto/appointment-write.dto';
import {
  appointmentDraft,
  appointmentFieldError,
  type AppointmentInput,
} from './appointment-rules';

const ENTITY = 'appointment';

const appointmentInclude = {
  patient: { select: { id: true, name: true } },
} satisfies Prisma.AppointmentInclude;

type AppointmentRow = Prisma.AppointmentGetPayload<{ include: typeof appointmentInclude }>;

const taskInclude = {
  appointment: { include: appointmentInclude },
} satisfies Prisma.AppointmentTaskInclude;

type TaskRow = Prisma.AppointmentTaskGetPayload<{ include: typeof taskInclude }>;

export type AppointmentListQuery = {
  from: Date | null;
  to: Date | null;
  patientId: number | null;
  status: AppointmentStatus | 'all';
  page: number;
  direction?: 'asc' | 'desc';
};

export type TaskListQuery = {
  status: 'open' | 'done' | 'all';
  page: number;
};

export type AppointmentCalendarQuery = {
  from: Date;
  to: Date;
};

@Injectable()
export class AppointmentsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AppointmentSyncService) private readonly sync: AppointmentSyncService,
  ) {}

  calendar(query: AppointmentCalendarQuery): Promise<AppointmentCalendarResponse> {
    return withDatabase(async () => {
      const rows = await this.prisma.appointment.findMany({
        where: calendarWhere(query),
        include: appointmentInclude,
        orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      });
      const external = await this.prisma.caldavExternalEvent.findMany({
        where: {
          transp: { not: 'TRANSPARENT' },
          startsAt: { lt: query.to },
          endsAt: { gt: query.from },
        },
        orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      });
      const own = await this.prisma.appointment.findMany({
        select: {
          uid: true,
          title: true,
          startsAt: true,
          endsAt: true,
          proposedStartsAt: true,
          proposedEndsAt: true,
        },
      });
      const ownUids = new Set(own.map((row) => row.uid));
      return {
        items: rows.map(toCalendarItem).filter((item) => item !== null),
        external: external
          .filter((row) => !isOwnExternal(row, own, ownUids))
          .map((row) => ({
            id: row.id,
            title: row.title,
            startsAt: row.startsAt.toISOString(),
            endsAt: row.endsAt.toISOString(),
            allDay: row.allDay,
          })),
      };
    });
  }

  list(query: AppointmentListQuery): Promise<AppointmentListResponse> {
    return withDatabase(async () => {
      const where = listWhere(query);
      const total = await this.prisma.appointment.count({ where });
      const rows = await this.prisma.appointment.findMany({
        where,
        include: {
          ...appointmentInclude,
          tasks: { where: { status: 'open' }, select: { id: true }, take: 1 },
        },
        orderBy: [{ startsAt: query.direction ?? 'asc' }, { id: query.direction ?? 'asc' }],
        skip: (query.page - 1) * APPOINTMENT_PAGE_SIZE,
        take: APPOINTMENT_PAGE_SIZE,
      });
      return {
        items: rows.map(toListItem),
        total,
        page: query.page,
        pageSize: APPOINTMENT_PAGE_SIZE,
      };
    });
  }

  tasks(query: TaskListQuery): Promise<AppointmentTaskListResponse> {
    return withDatabase(async () => {
      const where = query.status === 'all' ? {} : { status: query.status };
      const total = await this.prisma.appointmentTask.count({ where });
      const rows = await this.prisma.appointmentTask.findMany({
        where,
        include: taskInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * APPOINTMENT_PAGE_SIZE,
        take: APPOINTMENT_PAGE_SIZE,
      });
      return {
        items: rows.map(toTask),
        total,
        page: query.page,
        pageSize: APPOINTMENT_PAGE_SIZE,
      };
    });
  }

  openTaskCount(): Promise<AppointmentTaskCount> {
    return withDatabase(async () => ({
      count: await this.prisma.appointmentTask.count({ where: { status: 'open' } }),
    }));
  }

  detail(id: number): Promise<AppointmentDetail> {
    return withDatabase(() => this.loadDetail(id, null));
  }

  create(input: AppointmentWriteDto, actor: string): Promise<AppointmentRecord> {
    const draft = draftFrom(input);
    return this.sync.exclusive(() =>
      withDatabase(async () => {
        await this.requireActivePatient(draft.patientId);
        const now = new Date();
        const created = await this.prisma.$transaction(async (tx) => {
          const row = await tx.appointment.create({
            data: {
              ...draft,
              uid: `hp-${randomUUID()}@praxis`,
              status: 'confirmed',
              needsPush: true,
              caldavSequence: 0,
              createdAt: now,
              updatedAt: now,
            },
          });
          await tx.auditEvent.create({
            data: {
              actor,
              at: now,
              entityType: ENTITY,
              entityId: String(row.id),
              before: Prisma.DbNull,
              after: snapshot(row),
            },
          });
          return row;
        });
        const syncWarning = await this.sync.pushIfConfirmed(created.id);
        return this.record(created.id, syncWarning);
      }),
    );
  }

  update(id: number, input: AppointmentWriteDto, actor: string): Promise<AppointmentRecord> {
    const draft = draftFrom(input);
    return this.sync.exclusive(() =>
      withDatabase(async () => {
        const current = await this.requireRow(id);
        assertEditable(current);
        if (draft.patientId !== current.patientId) await this.requireActivePatient(draft.patientId);
        const now = new Date();
        await this.prisma.$transaction(async (tx) => {
          const saved = await tx.appointment.update({
            where: { id },
            data: {
              ...draft,
              needsPush: true,
              updatedAt: now,
              reminderSentAt:
                draft.startsAt.getTime() === current.startsAt.getTime()
                  ? current.reminderSentAt
                  : null,
            },
          });
          const before = snapshot(current);
          const after = snapshot(saved);
          if (Object.keys(after).every((key) => (before[key] ?? '') === (after[key] ?? ''))) {
            return;
          }
          await tx.auditEvent.create({
            data: {
              actor,
              at: now,
              entityType: ENTITY,
              entityId: String(id),
              before,
              after,
            },
          });
        });
        const syncWarning = await this.sync.pushIfConfirmed(id);
        return this.record(id, syncWarning);
      }),
    );
  }

  cancel(id: number, input: AppointmentCancelDto, actor: string): Promise<AppointmentRecord> {
    const reason = (input.cancelReason ?? '').trim();
    if (reason.length > 500) {
      throw new UnprocessableEntityException('Der Grund ist zu lang.');
    }
    return this.sync.exclusive(() =>
      withDatabase(async () => {
        const current = await this.requireRow(id);
        if (current.status !== 'confirmed') {
          throw new UnprocessableEntityException('Nur ein bestätigter Termin lässt sich absagen.');
        }
        const now = new Date();
        await this.prisma.$transaction(async (tx) => {
          const saved = await tx.appointment.update({
            where: { id },
            data: {
              status: 'cancelled',
              cancelledBy: input.cancelledBy,
              cancelReason: reason,
              needsPush: false,
              updatedAt: now,
            },
          });
          await closeTasks(tx, id, 'cancelled', now);
          await writeAudit(tx, actor, now, current, saved);
        });
        const latest = await this.requireRow(id);
        const syncWarning = await this.sync.removeRemote(latest);
        return this.record(id, syncWarning);
      }),
    );
  }

  decide(id: number, input: AppointmentDecisionDto, actor: string): Promise<AppointmentRecord> {
    return this.sync.exclusive(() =>
      withDatabase(async () => {
        const current = await this.requireRow(id);
        if (input.action === 'accept') return this.accept(current, actor);
        if (input.action === 'reject')
          return this.restore(current, currentFields(current), 'rejected', actor);
        if (input.action === 'adjust')
          return this.restore(current, adjustedFields(current, input), 'adjusted', actor);
        if (input.action === 'reactivate')
          return this.restore(current, currentFields(current), 'reactivated', actor);
        return this.acknowledge(current, actor);
      }),
    );
  }

  private async accept(current: Appointment, actor: string): Promise<AppointmentRecord> {
    if (
      current.status !== 'externally_changed' ||
      !current.proposedStartsAt ||
      !current.proposedEndsAt
    ) {
      throw new UnprocessableEntityException(
        'Diese Entscheidung passt nicht zum Status des Termins.',
      );
    }
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const saved = await tx.appointment.update({
        where: { id: current.id },
        data: {
          startsAt: current.proposedStartsAt ?? current.startsAt,
          endsAt: current.proposedEndsAt ?? current.endsAt,
          status: 'confirmed',
          proposedStartsAt: null,
          proposedEndsAt: null,
          needsPush: false,
          updatedAt: now,
          reminderSentAt:
            (current.proposedStartsAt ?? current.startsAt).getTime() === current.startsAt.getTime()
              ? current.reminderSentAt
              : null,
        },
      });
      await closeTasks(tx, current.id, 'accepted', now);
      await writeAudit(tx, actor, now, current, saved);
    });
    return this.record(current.id, null);
  }

  private async restore(
    current: Appointment,
    fields: { title: string; startsAt: Date; endsAt: Date; location: string; notes: string },
    resolution: 'rejected' | 'adjusted' | 'reactivated',
    actor: string,
  ): Promise<AppointmentRecord> {
    if (resolution === 'reactivated') {
      if (current.status !== 'externally_deleted') {
        throw new UnprocessableEntityException(
          'Diese Entscheidung passt nicht zum Status des Termins.',
        );
      }
    } else if (current.status !== 'externally_changed') {
      throw new UnprocessableEntityException(
        'Diese Entscheidung passt nicht zum Status des Termins.',
      );
    }
    try {
      const saved = await this.sync.pushConfirmed(current, fields);
      const now = new Date();
      if (saved.startsAt.getTime() !== current.startsAt.getTime() && saved.reminderSentAt) {
        await this.prisma.appointment.update({
          where: { id: saved.id },
          data: { reminderSentAt: null },
        });
      }
      await this.prisma.$transaction(async (tx) => {
        await closeTasks(tx, current.id, resolution, now);
        await writeAudit(tx, actor, now, current, saved);
      });
      return this.record(saved.id, null);
    } catch (error) {
      if (error instanceof CaldavConflictError) {
        await this.sync.recordConflict(current, error.remote);
      }
      throw new UnprocessableEntityException(failureText(error));
    }
  }

  private async acknowledge(current: Appointment, actor: string): Promise<AppointmentRecord> {
    if (current.status !== 'externally_deleted') {
      throw new UnprocessableEntityException(
        'Diese Entscheidung passt nicht zum Status des Termins.',
      );
    }
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await closeTasks(tx, current.id, 'acknowledged', now);
      await writeAudit(tx, actor, now, current, current);
    });
    return this.record(current.id, null);
  }

  private async record(id: number, syncWarning: string | null): Promise<AppointmentRecord> {
    const row = await this.prisma.appointment.findUnique({
      where: { id },
      include: appointmentInclude,
    });
    if (!row) throw new NotFoundException('Termin nicht gefunden.');
    return toRecord(row, syncWarning);
  }

  private async loadDetail(id: number, syncWarning: string | null): Promise<AppointmentDetail> {
    const row = await this.prisma.appointment.findUnique({
      where: { id },
      include: appointmentInclude,
    });
    if (!row) throw new NotFoundException('Termin nicht gefunden.');
    const [openTask, audit] = await Promise.all([
      this.prisma.appointmentTask.findFirst({
        where: { appointmentId: id, status: 'open' },
        include: taskInclude,
        orderBy: { id: 'asc' },
      }),
      this.prisma.auditEvent.findMany({
        where: { entityType: ENTITY, entityId: String(id) },
        orderBy: [{ at: 'desc' }, { id: 'desc' }],
      }),
    ]);
    const caldav = await this.caldavState();
    return {
      ...toRecord(row, syncWarning),
      openTask: openTask ? toTask(openTask) : null,
      audit: audit.map(toAudit),
      caldavConfigured: caldav.configured,
      lastCaldavSyncAt: caldav.lastSyncAt,
    };
  }

  private async caldavState(): Promise<{ configured: boolean; lastSyncAt: string | null }> {
    const settings = await this.prisma.caldavSettings.findUnique({ where: { singleton: 1 } });
    const configured = Boolean(
      settings && settings.calendarUrl.trim().length > 0 && settings.username.trim().length > 0,
    );
    if (!configured) return { configured: false, lastSyncAt: null };
    const last = await this.prisma.syncRun.findFirst({
      where: {
        job: CALDAV_SYNC_JOB,
        status: { in: ['succeeded', 'succeeded_with_warnings'] },
      },
      orderBy: [{ finishedAt: 'desc' }, { id: 'desc' }],
    });
    return { configured: true, lastSyncAt: last?.finishedAt?.toISOString() ?? null };
  }

  private async requireRow(id: number): Promise<Appointment> {
    const row = await this.prisma.appointment.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Termin nicht gefunden.');
    return row;
  }

  private async requireActivePatient(patientId: number): Promise<void> {
    const patient = await this.prisma.patient.findUnique({ where: { id: patientId } });
    if (!patient) throw new NotFoundException('Patient nicht gefunden.');
    if (patient.deletionRequestedAt) throw new UnprocessableEntityException(PENDING_DELETION);
    if (!patient.active) throw new UnprocessableEntityException('Der Patient ist nicht aktiv.');
  }
}

function draftFrom(input: AppointmentWriteDto) {
  const normalized = normalize(input);
  const error = appointmentFieldError(normalized);
  if (error) throw new UnprocessableEntityException(error);
  return appointmentDraft(normalized);
}

function normalize(input: AppointmentWriteDto): AppointmentInput {
  return {
    patientId: input.patientId,
    title: input.title,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    location: input.location ?? '',
    notes: input.notes ?? '',
  };
}

function currentFields(row: Appointment) {
  return {
    title: row.title,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    location: row.location,
    notes: row.notes,
  };
}

function adjustedFields(row: Appointment, input: AppointmentDecisionDto) {
  const normalized: AppointmentInput = {
    patientId: row.patientId,
    title: input.title?.trim() || row.title,
    startsAt:
      input.startsAt?.trim() || row.proposedStartsAt?.toISOString() || row.startsAt.toISOString(),
    endsAt: input.endsAt?.trim() || row.proposedEndsAt?.toISOString() || row.endsAt.toISOString(),
    location: input.location?.trim() ?? row.location,
    notes: input.notes?.trim() ?? row.notes,
  };
  const error = appointmentFieldError(normalized);
  if (error) throw new UnprocessableEntityException(error);
  const draft = appointmentDraft(normalized);
  return {
    title: draft.title,
    startsAt: draft.startsAt,
    endsAt: draft.endsAt,
    location: draft.location,
    notes: draft.notes,
  };
}

function assertEditable(row: Appointment): void {
  if (row.status === 'confirmed') return;
  if (row.status === 'cancelled') {
    throw new ConflictException('Der Termin ist abgesagt und lässt sich nicht ändern.');
  }
  if (row.status === 'externally_deleted') {
    throw new ConflictException('Der Termin ist extern gelöscht. Er kann reaktiviert werden.');
  }
  throw new ConflictException(
    'Der Termin ist extern geändert. Bitte die Änderung übernehmen, ablehnen oder anpassen.',
  );
}

function calendarWhere(query: AppointmentCalendarQuery): Prisma.AppointmentWhereInput {
  return {
    status: { not: 'externally_deleted' },
    OR: [
      {
        startsAt: { lt: query.to },
        endsAt: { gt: query.from },
      },
      {
        status: 'externally_changed',
        proposedStartsAt: { not: null, lt: query.to },
        proposedEndsAt: { not: null, gt: query.from },
      },
    ],
  };
}

function toCalendarItem(row: AppointmentRow): AppointmentCalendarItem | null {
  if (row.status === 'cancelled') {
    return {
      id: row.id,
      patientId: row.patientId,
      patientName: row.patient.name,
      title: row.title,
      startsAt: row.startsAt.toISOString(),
      endsAt: row.endsAt.toISOString(),
      status: 'cancelled',
      proposedStartsAt: null,
      proposedEndsAt: null,
    };
  }
  if (row.startsAt.getTime() >= row.endsAt.getTime()) return null;
  return {
    id: row.id,
    patientId: row.patientId,
    patientName: row.patient.name,
    title: row.title,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    status: row.status as AppointmentStatus,
    proposedStartsAt: row.proposedStartsAt?.toISOString() ?? null,
    proposedEndsAt: row.proposedEndsAt?.toISOString() ?? null,
  };
}

function listWhere(query: AppointmentListQuery): Prisma.AppointmentWhereInput {
  const where: Prisma.AppointmentWhereInput = {};
  if (query.patientId !== null) where.patientId = query.patientId;
  if (query.status !== 'all') where.status = query.status;
  const startsAt: Prisma.DateTimeFilter = {};
  if (query.from) startsAt.gte = query.from;
  if (query.to) startsAt.lt = query.to;
  if (query.from || query.to) where.startsAt = startsAt;
  return where;
}

async function closeTasks(
  tx: Prisma.TransactionClient,
  appointmentId: number,
  resolution: string,
  now: Date,
): Promise<void> {
  await tx.appointmentTask.updateMany({
    where: { appointmentId, status: 'open' },
    data: { status: 'done', resolution, resolvedAt: now },
  });
}

async function writeAudit(
  tx: Prisma.TransactionClient,
  actor: string,
  at: Date,
  before: Appointment,
  after: Appointment,
): Promise<void> {
  await tx.auditEvent.create({
    data: {
      actor,
      at,
      entityType: ENTITY,
      entityId: String(before.id),
      before: snapshot(before),
      after: snapshot(after),
    },
  });
}

function toRecord(row: AppointmentRow, syncWarning: string | null): AppointmentRecord {
  return {
    id: row.id,
    patientId: row.patientId,
    patientName: row.patient.name,
    title: row.title,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    location: row.location,
    notes: row.notes,
    status: row.status as AppointmentStatus,
    uid: row.uid,
    proposedStartsAt: row.proposedStartsAt?.toISOString() ?? null,
    proposedEndsAt: row.proposedEndsAt?.toISOString() ?? null,
    cancelledBy:
      row.cancelledBy === 'patient' || row.cancelledBy === 'practice' ? row.cancelledBy : null,
    cancelReason: row.cancelReason,
    pendingSync: row.needsPush,
    syncWarning,
  };
}

function toListItem(row: AppointmentRow & { tasks: { id: number }[] }): AppointmentListItem {
  return {
    id: row.id,
    patientId: row.patientId,
    patientName: row.patient.name,
    title: row.title,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    status: row.status as AppointmentStatus,
    openTask: row.tasks.length > 0,
  };
}

function toTask(row: TaskRow): AppointmentTaskItem {
  return {
    id: row.id,
    appointmentId: row.appointmentId,
    patientId: row.appointment.patientId,
    patientName: row.appointment.patient.name,
    title: row.appointment.title,
    kind: row.kind as AppointmentTaskKind,
    status: row.status === 'done' ? 'done' : 'open',
    message: row.message,
    startsAt: row.appointment.startsAt.toISOString(),
    endsAt: row.appointment.endsAt.toISOString(),
    proposedStartsAt: row.appointment.proposedStartsAt?.toISOString() ?? null,
    proposedEndsAt: row.appointment.proposedEndsAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function toAudit(row: {
  id: number;
  actor: string;
  at: Date;
  before: Prisma.JsonValue;
  after: Prisma.JsonValue;
}): AppointmentAuditChange {
  return {
    id: row.id,
    actor: row.actor,
    at: row.at.toISOString(),
    before: jsonRecord(row.before),
    after: jsonRecord(row.after),
  };
}

function jsonRecord(value: Prisma.JsonValue): Record<string, string | null> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record: Record<string, string | null> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry === null) record[key] = null;
    else if (typeof entry === 'string' || typeof entry === 'number' || typeof entry === 'boolean') {
      record[key] = String(entry);
    }
  }
  return record;
}

const OWN_UID = /^hp-.+@praxis$/i;

function isOwnExternal(
  row: { uid: string; title: string; startsAt: Date; endsAt: Date },
  own: Array<{
    uid: string;
    title: string;
    startsAt: Date;
    endsAt: Date;
    proposedStartsAt: Date | null;
    proposedEndsAt: Date | null;
  }>,
  ownUids: Set<string>,
): boolean {
  if (OWN_UID.test(row.uid) || ownUids.has(row.uid)) return true;
  const title = row.title.trim();
  return own.some((item) => {
    if (item.title.trim() !== title) return false;
    if (
      item.startsAt.getTime() === row.startsAt.getTime() &&
      item.endsAt.getTime() === row.endsAt.getTime()
    ) {
      return true;
    }
    return (
      item.proposedStartsAt !== null &&
      item.proposedEndsAt !== null &&
      item.proposedStartsAt.getTime() === row.startsAt.getTime() &&
      item.proposedEndsAt.getTime() === row.endsAt.getTime()
    );
  });
}
