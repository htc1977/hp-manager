import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CALDAV_SYNC_JOB,
  CALDAV_SYNC_LABEL,
  CALDAV_SYNC_SCHEDULE_LABEL,
  addCalendarDays,
  todayInBerlin,
  zonedInstant,
  type CaldavJobOverview,
  type CaldavJobView,
  type SyncRunStatus,
  type SyncRunView,
  type SyncTrigger,
} from '@hp/shared';
import { Prisma, type Appointment, type SyncRun } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CaldavAccess, CaldavNotConfigured } from './caldav-access';
import {
  CaldavClient,
  CaldavConflictError,
  calendarHrefKey,
  eventHref,
  type RemoteObject,
} from './caldav-client';
import { Exclusive } from './exclusive';
import { buildEvent, parseCalendar, parseEventResult, type ParsedEvent } from './ics';
import { expandOccurrences } from './recurrence';
import {
  emptySummary,
  failureText,
  summaryStatus,
  summaryText,
  type JobSummary,
} from './job-summary';
import { revisionDiffers, type Revision } from './revision';

const ACTOR = 'CalDAV-Abgleich';
const MOVED = 'Der Termin wurde im Kalender verschoben.';
const DELETED = 'Der Termin wurde im Kalender gelöscht und erzeugt keine Erinnerung.';
const OWN_UID = /^hp-.+@praxis$/i;

type Stamp = {
  href: string;
  etag: string | null;
  sequence: number;
  lastModified: Date | null;
};

@Injectable()
export class AppointmentSyncService {
  private readonly lock = new Exclusive();
  private readonly logger = new Logger(AppointmentSyncService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CaldavAccess) private readonly access: CaldavAccess,
    @Inject(CaldavClient) private readonly client: CaldavClient,
  ) {}

  exclusive<T>(fn: () => Promise<T>): Promise<T> {
    return this.lock.run(fn);
  }

  async overview(): Promise<CaldavJobOverview> {
    await this.ensureJob();
    const [job, runs, running] = await Promise.all([
      this.prisma.cronJob.findUniqueOrThrow({ where: { job: CALDAV_SYNC_JOB } }),
      this.prisma.syncRun.findMany({
        where: { job: CALDAV_SYNC_JOB },
        orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
        take: 20,
      }),
      this.prisma.syncRun.findFirst({
        where: { job: CALDAV_SYNC_JOB, status: 'running' },
        select: { id: true },
      }),
    ]);
    const views = runs.map(toRun);
    return {
      job: {
        job: CALDAV_SYNC_JOB,
        label: CALDAV_SYNC_LABEL,
        scheduleLabel: CALDAV_SYNC_SCHEDULE_LABEL,
        enabled: job.enabled,
        running: running !== null,
        lastRun: views[0] ?? null,
      },
      runs: views,
    };
  }

  async setEnabled(enabled: boolean): Promise<CaldavJobView> {
    await this.prisma.cronJob.upsert({
      where: { job: CALDAV_SYNC_JOB },
      update: { enabled },
      create: { job: CALDAV_SYNC_JOB, enabled },
    });
    const overview = await this.overview();
    return overview.job;
  }

  run(trigger: SyncTrigger): Promise<SyncRunView> {
    return this.exclusive(() => this.execute(trigger));
  }

  /** Versand eines bestätigten Termins. Läuft ohne eigenen Schluss, der Aufrufer hält ihn. */
  /** Hält eine zwischenzeitliche Kalenderänderung fest. Der Aufrufer hält den Schluss. */
  async recordConflict(row: Appointment, remote: RemoteObject | null): Promise<void> {
    await this.absorb(row, remote);
  }

  async removeRemote(row: Appointment): Promise<string | null> {
    try {
      const connection = await this.access.requireConnection();
      const href = row.remoteHref ?? eventHref(connection.calendarUrl, row.uid);
      await this.client.remove(connection, href, row.caldavEtag);
      await this.prisma.appointment.update({
        where: { id: row.id },
        data: {
          remoteHref: null,
          caldavEtag: null,
          remoteModifiedAt: null,
          needsPush: false,
        },
      });
      return null;
    } catch (error) {
      if (error instanceof CaldavNotConfigured) return null;
      return failureText(error);
    }
  }

  async pushIfConfirmed(id: number): Promise<string | null> {
    const row = await this.prisma.appointment.findUnique({ where: { id } });
    if (!row || row.status !== 'confirmed') return null;
    try {
      const connection = await this.access.requireConnection();
      await this.putRow(connection, row);
      return null;
    } catch (error) {
      if (error instanceof CaldavNotConfigured) return null;
      if (error instanceof CaldavConflictError) {
        await this.absorb(row, error.remote);
        return 'Der Termin wurde im Kalender geändert.';
      }
      return failureText(error);
    }
  }

  /**
   * Schreibt die übergebenen Felder in den Kalender und bestätigt den Termin erst danach.
   * Wirft, wenn der Kalender den Stand nicht annimmt.
   */
  async pushConfirmed(
    row: Appointment,
    fields: {
      title: string;
      startsAt: Date;
      endsAt: Date;
      location: string;
      notes: string;
    },
  ): Promise<Appointment> {
    const connection = await this.access.requireConnection();
    const href = row.remoteHref ?? eventHref(connection.calendarUrl, row.uid);
    const sequence = row.remoteHref ? row.caldavSequence + 1 : row.caldavSequence;
    const written = await this.client.put(
      connection,
      href,
      buildEvent({
        uid: row.uid,
        sequence,
        now: new Date(),
        ...fields,
      }),
      row.caldavEtag,
    );
    return this.prisma.appointment.update({
      where: { id: row.id },
      data: {
        ...fields,
        status: 'confirmed',
        proposedStartsAt: null,
        proposedEndsAt: null,
        remoteHref: href,
        caldavEtag: written.etag,
        caldavSequence: sequence,
        remoteModifiedAt: written.lastModified,
        needsPush: false,
        updatedAt: new Date(),
      },
    });
  }

  private async execute(trigger: SyncTrigger): Promise<SyncRunView> {
    const begun = await this.prisma.syncRun.create({
      data: {
        job: CALDAV_SYNC_JOB,
        trigger,
        status: 'running',
        startedAt: new Date(),
      },
    });
    const summary = emptySummary();
    try {
      await this.reconcile(summary);
    } catch (error) {
      summary.failed = true;
      summary.failure = failureText(error);
    }
    return toRun(await this.finish(begun.id, summary));
  }

  private async reconcile(summary: JobSummary): Promise<void> {
    let connection;
    try {
      connection = await this.access.requireConnection();
    } catch (error) {
      if (error instanceof CaldavNotConfigured) {
        summary.warnings.push('CalDAV ist nicht eingerichtet.');
        return;
      }
      throw error;
    }
    const lookbackDays = await this.access.lookbackDays();
    const cutoff = lookbackStart(lookbackDays);
    const rows = await this.prisma.appointment.findMany({ orderBy: { id: 'asc' } });
    for (const row of rows) {
      if (row.status === 'externally_deleted' || row.status === 'cancelled') continue;
      if (row.endsAt.getTime() < cutoff.getTime()) continue;
      try {
        await this.reconcileOne(connection, row, summary);
      } catch (error) {
        summary.warnings.push(`${row.title}: ${failureText(error)}`);
      }
    }
    await this.importExternal(connection, cutoff, summary);
  }

  private async reconcileOne(
    connection: Awaited<ReturnType<CaldavAccess['requireConnection']>>,
    row: Appointment,
    summary: JobSummary,
  ): Promise<void> {
    if (row.status === 'confirmed' && (row.needsPush || !row.remoteHref)) {
      const created = !row.remoteHref;
      try {
        await this.putRow(connection, row);
      } catch (error) {
        if (error instanceof CaldavConflictError) {
          const outcome = await this.absorb(row, error.remote);
          if (outcome !== 'unchanged') {
            summary.external += 1;
            summary.notes.push(note(row.title, outcome));
          }
          return;
        }
        throw error;
      }
      if (created) summary.created += 1;
      else summary.updated += 1;
      summary.notes.push(`${row.title}: in den Kalender geschrieben.`);
      return;
    }

    const href = row.remoteHref ?? eventHref(connection.calendarUrl, row.uid);
    let remote = await this.client.get(connection, href);
    if (!remote) {
      remote = await this.client.findByUid(connection, row.uid);
    }
    if (!remote) {
      await this.markDeleted(row);
      summary.external += 1;
      summary.notes.push(note(row.title, 'deleted'));
      return;
    }
    const parsed = parseEventResult(remote.body);
    if (!parsed.ok) {
      this.logger.warn(`Kalendereintrag unlesbar: ${parsed.reason}`);
      summary.warnings.push(
        `${row.title}: der Kalendereintrag lässt sich nicht lesen (${parsed.reason}).`,
      );
      return;
    }
    if (
      parsed.event.uid !== row.uid &&
      calendarHrefKey(remote.href) !== calendarHrefKey(href)
    ) {
      this.logger.warn('Kalendereintrag mit abweichender UID');
      summary.warnings.push(
        `${row.title}: der Kalendereintrag lässt sich nicht lesen (UID weicht ab).`,
      );
      return;
    }
    const event = parsed.event;
    if (!revisionDiffers(localRevision(row), remoteRevision(remote, event))) return;
    const outcome = await this.absorb(row, remote);
    if (outcome !== 'unchanged') {
      summary.external += 1;
      summary.notes.push(note(row.title, outcome));
    }
  }

  private async putRow(
    connection: Awaited<ReturnType<CaldavAccess['requireConnection']>>,
    row: Appointment,
  ): Promise<Stamp> {
    const href = row.remoteHref ?? eventHref(connection.calendarUrl, row.uid);
    const sequence = row.remoteHref ? row.caldavSequence + 1 : row.caldavSequence;
    const written = await this.client.put(
      connection,
      href,
      buildEvent({
        uid: row.uid,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        title: row.title,
        location: row.location,
        notes: row.notes,
        sequence,
        now: new Date(),
      }),
      row.caldavEtag,
    );
    await this.prisma.appointment.update({
      where: { id: row.id },
      data: {
        remoteHref: href,
        caldavEtag: written.etag,
        caldavSequence: sequence,
        remoteModifiedAt: written.lastModified,
        needsPush: false,
        updatedAt: new Date(),
      },
    });
    return { href, etag: written.etag, sequence, lastModified: written.lastModified };
  }

  private async absorb(
    row: Appointment,
    remote: RemoteObject | null,
  ): Promise<'moved' | 'deleted' | 'unchanged'> {
    if (!remote) {
      await this.markDeleted(row);
      return 'deleted';
    }
    const parsedResult = parseEventResult(remote.body);
    if (!parsedResult.ok) {
      throw new Error(`Der Kalendereintrag lässt sich nicht lesen (${parsedResult.reason}).`);
    }
    if (
      parsedResult.event.uid !== row.uid &&
      row.remoteHref !== null &&
      calendarHrefKey(remote.href) !== calendarHrefKey(row.remoteHref)
    ) {
      throw new Error('Der Kalendereintrag lässt sich nicht lesen (UID weicht ab).');
    }
    const parsed = parsedResult.event;
    const proposedStart = row.proposedStartsAt ?? row.startsAt;
    const proposedEnd = row.proposedEndsAt ?? row.endsAt;
    const comparedTo =
      row.status === 'externally_changed'
        ? { startsAt: proposedStart, endsAt: proposedEnd }
        : { startsAt: row.startsAt, endsAt: row.endsAt };
    if (sameRange(parsed.startsAt, parsed.endsAt, comparedTo.startsAt, comparedTo.endsAt)) {
      await this.prisma.appointment.update({
        where: { id: row.id },
        data: {
          caldavEtag: remote.etag,
          caldavSequence: parsed.sequence,
          remoteModifiedAt: remote.lastModified ?? parsed.lastModified,
          remoteHref: remote.href,
          updatedAt: new Date(),
        },
      });
      return 'unchanged';
    }
    await this.markMoved(row, parsed, remote);
    return 'moved';
  }

  private async markMoved(
    row: Appointment,
    parsed: ParsedEvent,
    remote: RemoteObject,
  ): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const saved = await tx.appointment.update({
        where: { id: row.id },
        data: {
          status: 'externally_changed',
          proposedStartsAt: parsed.startsAt,
          proposedEndsAt: parsed.endsAt,
          caldavEtag: remote.etag,
          caldavSequence: parsed.sequence,
          remoteModifiedAt: remote.lastModified ?? parsed.lastModified,
          remoteHref: remote.href,
          needsPush: false,
          updatedAt: now,
        },
      });
      await upsertOpenTask(tx, row.id, 'moved', MOVED, now);
      await tx.auditEvent.create({
        data: {
          actor: ACTOR,
          at: now,
          entityType: 'appointment',
          entityId: String(row.id),
          before: snapshot(row),
          after: snapshot(saved),
        },
      });
    });
  }

  private async markDeleted(row: Appointment): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const saved = await tx.appointment.update({
        where: { id: row.id },
        data: {
          status: 'externally_deleted',
          proposedStartsAt: null,
          proposedEndsAt: null,
          caldavEtag: null,
          needsPush: false,
          updatedAt: now,
        },
      });
      await upsertOpenTask(tx, row.id, 'deleted', DELETED, now);
      await tx.auditEvent.create({
        data: {
          actor: ACTOR,
          at: now,
          entityType: 'appointment',
          entityId: String(row.id),
          before: snapshot(row),
          after: snapshot(saved),
        },
      });
    });
  }

  private async importExternal(
    connection: Awaited<ReturnType<CaldavAccess['requireConnection']>>,
    cutoff: Date,
    summary: JobSummary,
  ): Promise<void> {
    try {
      const remote = await this.client.query(connection, cutoff);
      const own = await this.prisma.appointment.findMany({
        select: {
          uid: true,
          remoteHref: true,
          title: true,
          startsAt: true,
          endsAt: true,
          proposedStartsAt: true,
          proposedEndsAt: true,
        },
      });
      const ownUids = new Set(own.map((row) => row.uid));
      const ownHrefs = new Set(
        own.flatMap((row) => {
          const keys = [calendarHrefKey(eventHref(connection.calendarUrl, row.uid))];
          if (row.remoteHref) keys.push(calendarHrefKey(row.remoteHref));
          return keys;
        }),
      );
      const horizon = new Date(cutoff.getTime() + 18 * 30 * 24 * 60 * 60 * 1000);
      const keep = new Set<string>();
      for (const item of remote) {
        if (ownHrefs.has(calendarHrefKey(item.href))) continue;
        const parsed = parseCalendar(item.body);
        if (!parsed.ok) {
          this.logger.warn(`Import unlesbar: ${parsed.reason}`);
          continue;
        }
        const occurrences = expandOccurrences(parsed.events, cutoff, horizon);
        for (const occurrence of occurrences) {
          if (OWN_UID.test(occurrence.uid) || ownUids.has(occurrence.uid)) continue;
          if (ownAppointmentMatch(own, occurrence)) continue;
          if (occurrence.status === 'CANCELLED') continue;
          if (occurrence.transp === 'TRANSPARENT') continue;
          const recurrenceId = occurrence.recurrenceId;
          keep.add(`${occurrence.uid}\n${recurrenceId}`);
          await this.prisma.caldavExternalEvent.upsert({
            where: { uid_recurrenceId: { uid: occurrence.uid, recurrenceId } },
            create: {
              href: item.href.slice(0, 500),
              uid: occurrence.uid.slice(0, 255),
              recurrenceId: recurrenceId.slice(0, 40),
              startsAt: occurrence.startsAt,
              endsAt: occurrence.endsAt,
              allDay: occurrence.allDay,
              title: (occurrence.title || 'Externer Termin').slice(0, 200),
              transp: occurrence.transp.slice(0, 16),
              etag: item.etag,
            },
            update: {
              href: item.href.slice(0, 500),
              startsAt: occurrence.startsAt,
              endsAt: occurrence.endsAt,
              allDay: occurrence.allDay,
              title: (occurrence.title || 'Externer Termin').slice(0, 200),
              transp: occurrence.transp.slice(0, 16),
              etag: item.etag,
            },
          });
        }
      }
      const stored = await this.prisma.caldavExternalEvent.findMany({
        select: { id: true, uid: true, recurrenceId: true, endsAt: true },
      });
      const stale = stored.filter(
        (row) =>
          row.endsAt.getTime() < cutoff.getTime() || !keep.has(`${row.uid}\n${row.recurrenceId}`),
      );
      if (stale.length > 0) {
        await this.prisma.caldavExternalEvent.deleteMany({
          where: { id: { in: stale.map((row) => row.id) } },
        });
      }
      await this.prisma.caldavSettings.update({
        where: { singleton: 1 },
        data: { lastImportAt: new Date() },
      });
    } catch (error) {
      this.logger.warn(`Import fehlgeschlagen: ${failureText(error)}`);
      summary.warnings.push(`Externe Termine: ${failureText(error)}`);
    }
  }

  private async finish(id: number, summary: JobSummary): Promise<SyncRun> {
    return this.prisma.syncRun.update({
      where: { id },
      data: {
        status: summaryStatus(summary),
        finishedAt: new Date(),
        createdCount: summary.created,
        updatedCount: summary.updated,
        externalCount: summary.external,
        protocol: summaryText(summary),
      },
    });
  }

  private async ensureJob(): Promise<void> {
    await this.prisma.cronJob.upsert({
      where: { job: CALDAV_SYNC_JOB },
      update: {},
      create: { job: CALDAV_SYNC_JOB, enabled: false },
    });
  }
}

function lookbackStart(days: number, now = new Date()): Date {
  const today = todayInBerlin(now);
  const start = addCalendarDays(today, -days) ?? today;
  const [year, month, day] = start.split('-').map(Number);
  return (
    zonedInstant(
      { year: year ?? 1970, month: month ?? 1, day: day ?? 1, hour: 0, minute: 0, second: 0 },
      'Europe/Berlin',
    ) ?? new Date(`${start}T00:00:00.000Z`)
  );
}

function note(title: string, outcome: 'moved' | 'deleted'): string {
  return outcome === 'deleted'
    ? `${title}: im Kalender gelöscht.`
    : `${title}: im Kalender verschoben.`;
}

function sameRange(start: Date, end: Date, otherStart: Date, otherEnd: Date): boolean {
  return start.getTime() === otherStart.getTime() && end.getTime() === otherEnd.getTime();
}

function ownAppointmentMatch(
  own: Array<{
    title: string;
    startsAt: Date;
    endsAt: Date;
    proposedStartsAt: Date | null;
    proposedEndsAt: Date | null;
  }>,
  occurrence: { title: string; startsAt: Date; endsAt: Date },
): boolean {
  const title = occurrence.title.trim();
  if (title.length === 0) return false;
  return own.some((row) => {
    if (row.title.trim() !== title) return false;
    if (sameRange(row.startsAt, row.endsAt, occurrence.startsAt, occurrence.endsAt)) return true;
    return (
      row.proposedStartsAt !== null &&
      row.proposedEndsAt !== null &&
      sameRange(row.proposedStartsAt, row.proposedEndsAt, occurrence.startsAt, occurrence.endsAt)
    );
  });
}

function localRevision(row: Appointment): Revision {
  return { etag: row.caldavEtag, sequence: row.caldavSequence, lastModified: row.remoteModifiedAt };
}

function remoteRevision(remote: RemoteObject, parsed: ParsedEvent): Revision {
  return {
    etag: remote.etag,
    sequence: parsed.sequence,
    lastModified: remote.lastModified ?? parsed.lastModified,
  };
}

async function upsertOpenTask(
  tx: Prisma.TransactionClient,
  appointmentId: number,
  kind: 'moved' | 'deleted',
  message: string,
  now: Date,
): Promise<void> {
  const existing = await tx.appointmentTask.findFirst({
    where: { appointmentId, status: 'open' },
    orderBy: { id: 'asc' },
  });
  if (existing) {
    if (existing.kind !== kind || existing.message !== message) {
      await tx.appointmentTask.update({ where: { id: existing.id }, data: { kind, message } });
    }
    return;
  }
  await tx.appointmentTask.create({
    data: { appointmentId, kind, status: 'open', message, createdAt: now },
  });
}

export function snapshot(row: Appointment): Record<string, string | null> {
  return {
    patientId: String(row.patientId),
    title: row.title,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    location: row.location,
    notes: row.notes,
    status: row.status,
    proposedStartsAt: row.proposedStartsAt?.toISOString() ?? null,
    proposedEndsAt: row.proposedEndsAt?.toISOString() ?? null,
    cancelledBy: row.cancelledBy,
    cancelReason: row.cancelReason,
  };
}

function toRun(row: SyncRun): SyncRunView {
  return {
    id: row.id,
    job: row.job,
    trigger: row.trigger === 'schedule' ? 'schedule' : 'manual',
    status: row.status as SyncRunStatus,
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
    createdCount: row.createdCount,
    updatedCount: row.updatedCount,
    externalCount: row.externalCount,
    protocol: row.protocol,
  };
}
