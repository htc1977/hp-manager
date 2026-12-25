import { Inject, Injectable } from '@nestjs/common';
import {
  CALDAV_SYNC_JOB,
  CALDAV_SYNC_LABEL,
  CALDAV_SYNC_SCHEDULE_LABEL,
  type CaldavJobOverview,
  type CaldavJobView,
  type SyncRunStatus,
  type SyncRunView,
  type SyncTrigger,
} from '@hp/shared';
import { Prisma, type Appointment, type SyncRun } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CaldavAccess, CaldavNotConfigured } from './caldav-access';
import { CaldavClient, CaldavConflictError, eventHref, type RemoteObject } from './caldav-client';
import { Exclusive } from './exclusive';
import { buildEvent, parseEvent, type ParsedEvent } from './ics';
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

type Stamp = {
  href: string;
  etag: string | null;
  sequence: number;
  lastModified: Date | null;
};

@Injectable()
export class AppointmentSyncService {
  private readonly lock = new Exclusive();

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
    const rows = await this.prisma.appointment.findMany({ orderBy: { id: 'asc' } });
    for (const row of rows) {
      if (row.status === 'externally_deleted' || row.status === 'cancelled') continue;
      try {
        await this.reconcileOne(connection, row, summary);
      } catch (error) {
        summary.warnings.push(`${row.title}: ${failureText(error)}`);
      }
    }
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
    const remote = await this.client.get(connection, href);
    if (!remote) {
      await this.markDeleted(row);
      summary.external += 1;
      summary.notes.push(note(row.title, 'deleted'));
      return;
    }
    const parsed = parseEvent(remote.body);
    if (!parsed || parsed.uid !== row.uid) {
      summary.warnings.push(`${row.title}: der Kalendereintrag lässt sich nicht lesen.`);
      return;
    }
    if (!revisionDiffers(localRevision(row), remoteRevision(remote, parsed))) return;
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
    const parsed = parseEvent(remote.body);
    if (!parsed || parsed.uid !== row.uid) {
      throw new Error('Der Kalendereintrag lässt sich nicht lesen.');
    }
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
          remoteHref: row.remoteHref ?? remote.href,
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
          remoteHref: row.remoteHref ?? remote.href,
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

function note(title: string, outcome: 'moved' | 'deleted'): string {
  return outcome === 'deleted'
    ? `${title}: im Kalender gelöscht.`
    : `${title}: im Kalender verschoben.`;
}

function sameRange(start: Date, end: Date, otherStart: Date, otherEnd: Date): boolean {
  return start.getTime() === otherStart.getTime() && end.getTime() === otherEnd.getTime();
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
