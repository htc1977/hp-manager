import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  SESSION_PAGE_SIZE,
  SESSION_SORT,
  type ListSort,
  type SessionInvoiceLink,
  type SessionSortKey,
  type SessionAuditChange,
  type SessionAuditValue,
  type SessionBillingStatus,
  type SessionDetail,
  type SessionListItem,
  type SessionListResponse,
  type SessionRecord,
} from '@hp/shared';
import { Prisma } from '@prisma/client';
import { requireOpenPatient } from '../privacy/open-patient';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import type { SessionBillingDto } from './dto/session-billing.dto';
import type { SessionWriteDto } from './dto/session-write.dto';
import { formatDateOnly, parseDateOnly, todayInBerlin } from '../patients/patient-rules';
import {
  newestFirst,
  sessionDraft,
  sessionExcerpt,
  sessionFieldError,
  storedDuration,
  type SessionDraft,
  type SessionInput,
} from './session-rules';

const SESSION_ENTITY = 'session_note';

const profileKeys = [
  'patientId',
  'date',
  'durationMinutes',
  'startsAt',
  'endsAt',
  'content',
  'billingStatus',
] as const;

type ProfileKey = (typeof profileKeys)[number];
type Profile = Record<ProfileKey, SessionAuditValue>;

const sessionInclude = {
  patient: { select: { name: true } },
  invoiceLine: { select: { invoice: { select: { id: true, number: true } } } },
} satisfies Prisma.SessionNoteInclude;

type SessionRow = Prisma.SessionNoteGetPayload<{ include: typeof sessionInclude }>;

export type SessionListQuery = {
  from: string | null;
  to: string | null;
  patientId: number | null;
  billing: 'unbilled' | 'billed' | 'all';
  page: number;
  sort?: ListSort<SessionSortKey>;
};

function listOrder({
  key,
  direction,
}: ListSort<SessionSortKey>): Prisma.SessionNoteOrderByWithRelationInput[] {
  if (key === 'patient') {
    return [{ patient: { name: direction } }, { occurredOn: 'desc' }, { id: 'desc' }];
  }
  return [{ occurredOn: direction }, { patient: { name: 'asc' } }, { id: direction }];
}

@Injectable()
export class SessionsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  list(query: SessionListQuery): Promise<SessionListResponse> {
    return withDatabase(async () => {
      const where = listWhere(query);
      const total = await this.prisma.sessionNote.count({ where });
      const rows = await this.prisma.sessionNote.findMany({
        where,
        include: sessionInclude,
        orderBy: listOrder(query.sort ?? SESSION_SORT.fallback),
        skip: (query.page - 1) * SESSION_PAGE_SIZE,
        take: SESSION_PAGE_SIZE,
      });
      const filtered =
        query.patientId === null
          ? null
          : await this.prisma.patient.findUnique({
              where: { id: query.patientId },
              select: { name: true },
            });
      return {
        items: rows.map(toListItem),
        ...(filtered ? { patientName: filtered.name } : {}),
        total,
        page: query.page,
        pageSize: SESSION_PAGE_SIZE,
      };
    });
  }

  listForPatient(patientId: number): Promise<SessionListItem[]> {
    return withDatabase(async () => {
      await this.requirePatient(this.prisma, patientId);
      const rows = await this.prisma.sessionNote.findMany({
        where: { patientId },
        include: sessionInclude,
      });
      return rows
        .map((row) => ({
          item: toListItem(row),
          date: formatDateOnly(row.occurredOn),
          startsAt: row.startsAt,
          id: row.id,
        }))
        .sort(newestFirst)
        .map((entry) => entry.item);
    });
  }

  detail(id: number): Promise<SessionDetail> {
    return withDatabase(async () => {
      const row = await this.prisma.sessionNote.findUnique({
        where: { id },
        include: sessionInclude,
      });
      if (!row) throw new NotFoundException('Sitzung nicht gefunden.');
      const audit = await this.prisma.auditEvent.findMany({
        where: { entityType: SESSION_ENTITY, entityId: String(id) },
        orderBy: [{ at: 'desc' }, { id: 'desc' }],
      });
      const changes = audit.map(toAudit);
      const numbers = changes.flatMap((change) => auditInvoiceNumber(change) ?? []);
      const invoices =
        numbers.length > 0
          ? await this.prisma.invoice.findMany({
              where: { number: { in: numbers } },
              select: { id: true, number: true },
            })
          : [];
      const ids = new Map(invoices.map((invoice) => [invoice.number, invoice.id]));
      return {
        ...toRecord(row),
        invoice: invoiceOf(row),
        audit: changes.map((change) => {
          const invoiceId = ids.get(auditInvoiceNumber(change) ?? '');
          return invoiceId === undefined ? change : { ...change, invoiceId };
        }),
      };
    });
  }

  create(patientId: number, input: SessionWriteDto, actor: string): Promise<SessionRecord> {
    const draft = draftFrom(input, 'unbilled');
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        await requireOpenPatient(tx, patientId);
        const row = await tx.sessionNote.create({
          data: {
            ...dataFrom(draft),
            patientId,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          include: sessionInclude,
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: SESSION_ENTITY,
            entityId: String(row.id),
            before: Prisma.JsonNull,
            after: profileOf(row),
          },
        });
        return toRecord(row);
      }),
    );
  }

  update(id: number, input: SessionWriteDto, actor: string): Promise<SessionRecord> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.requireSession(tx, id);
        const draft = draftFrom(input, current.billingStatus as SessionBillingStatus);
        const next = profileOf({ ...current, ...dataFrom(draft) });
        const changed = profileDiff(profileOf(current), next);
        if (!changed) return toRecord(current);
        const row = await tx.sessionNote.update({
          where: { id },
          data: { ...dataFrom(draft), updatedAt: new Date() },
          include: sessionInclude,
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: SESSION_ENTITY,
            entityId: String(id),
            before: changed.before,
            after: changed.after,
          },
        });
        return toRecord(row);
      }),
    );
  }

  setBilling(id: number, input: SessionBillingDto, actor: string): Promise<SessionRecord> {
    const billingStatus = billingOrThrow(input.billingStatus);
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.requireSession(tx, id);
        if (current.billingStatus === billingStatus) return toRecord(current);
        const row = await tx.sessionNote.update({
          where: { id },
          data: { billingStatus, updatedAt: new Date() },
          include: sessionInclude,
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: SESSION_ENTITY,
            entityId: String(id),
            before: { billingStatus: current.billingStatus },
            after: { billingStatus: row.billingStatus },
          },
        });
        return toRecord(row);
      }),
    );
  }

  remove(id: number, actor: string): Promise<void> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.requireSession(tx, id);
        const linked = await tx.invoiceLine.findFirst({
          where: { sessionNoteId: id },
          select: { id: true },
        });
        if (linked) {
          throw new ConflictException(
            'Die Sitzung hängt an einer Rechnung und kann nicht gelöscht werden.',
          );
        }
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: SESSION_ENTITY,
            entityId: String(id),
            before: profileOf(current),
            after: Prisma.JsonNull,
          },
        });
        await tx.sessionNote.delete({ where: { id } });
      }),
    );
  }

  private async requirePatient(
    tx: Prisma.TransactionClient | PrismaService,
    patientId: number,
  ): Promise<void> {
    const patient = await tx.patient.findUnique({
      where: { id: patientId },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient nicht gefunden.');
  }

  private async requireSession(tx: Prisma.TransactionClient, id: number): Promise<SessionRow> {
    const current = await tx.sessionNote.findUnique({
      where: { id },
      include: sessionInclude,
    });
    if (!current) throw new NotFoundException('Sitzung nicht gefunden.');
    return current;
  }
}

function draftFrom(input: SessionWriteDto, fallback: SessionBillingStatus): SessionDraft {
  const draft: SessionInput = {
    date: input.date,
    durationMinutes: input.durationMinutes ?? null,
    startsAt: input.startsAt ?? null,
    endsAt: input.endsAt ?? null,
    content: input.content,
    billingStatus: input.billingStatus,
  };
  const error = sessionFieldError(draft, todayInBerlin());
  if (error) throw new UnprocessableEntityException(error);
  return sessionDraft(draft, fallback);
}

function billingOrThrow(value: string): SessionBillingStatus {
  if (value !== 'unbilled' && value !== 'billed') {
    throw new UnprocessableEntityException('Der Abrechnungsstatus ist ungültig.');
  }
  return value;
}

function dataFrom(draft: SessionDraft): {
  occurredOn: Date;
  durationMinutes: number;
  startsAt: string | null;
  endsAt: string | null;
  content: string;
  billingStatus: string;
} {
  return {
    occurredOn: parseDateOnly(draft.date),
    durationMinutes: storedDuration(draft),
    startsAt: draft.startsAt,
    endsAt: draft.endsAt,
    content: draft.content,
    billingStatus: draft.billingStatus,
  };
}

function listWhere(query: SessionListQuery): Prisma.SessionNoteWhereInput {
  const where: Prisma.SessionNoteWhereInput = {};
  if (query.billing !== 'all') where.billingStatus = query.billing;
  if (query.patientId !== null) where.patientId = query.patientId;
  if (query.from !== null || query.to !== null) {
    where.occurredOn = {};
    if (query.from !== null) where.occurredOn.gte = parseDateOnly(query.from);
    if (query.to !== null) where.occurredOn.lte = parseDateOnly(query.to);
  }
  return where;
}

function invoiceOf(row: SessionRow): SessionInvoiceLink | null {
  return row.invoiceLine?.invoice ?? null;
}

function auditInvoiceNumber(change: SessionAuditChange): string | null {
  const value = change.after?.invoiceNumber ?? change.before?.invoiceNumber;
  return typeof value === 'string' && value ? value : null;
}

function toListItem(row: SessionRow): SessionListItem {
  return {
    id: row.id,
    patientId: row.patientId,
    patientName: row.patient.name,
    date: formatDateOnly(row.occurredOn),
    durationMinutes: row.durationMinutes,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    excerpt: sessionExcerpt(row.content),
    billingStatus: row.billingStatus as SessionBillingStatus,
    invoice: invoiceOf(row),
  };
}

function toRecord(row: SessionRow): SessionRecord {
  return {
    id: row.id,
    patientId: row.patientId,
    patientName: row.patient.name,
    date: formatDateOnly(row.occurredOn),
    durationMinutes: row.durationMinutes,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    content: row.content,
    billingStatus: row.billingStatus as SessionBillingStatus,
  };
}

function profileOf(row: {
  patientId: number;
  occurredOn: Date;
  durationMinutes: number;
  startsAt: string | null;
  endsAt: string | null;
  content: string;
  billingStatus: string;
}): Profile {
  return {
    patientId: row.patientId,
    date: formatDateOnly(row.occurredOn),
    durationMinutes: row.durationMinutes,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    content: row.content,
    billingStatus: row.billingStatus,
  };
}

function profileDiff(
  before: Profile,
  after: Profile,
): { before: Prisma.InputJsonObject; after: Prisma.InputJsonObject } | null {
  const left: Record<string, SessionAuditValue> = {};
  const right: Record<string, SessionAuditValue> = {};
  for (const key of profileKeys) {
    if (before[key] !== after[key]) {
      left[key] = before[key];
      right[key] = after[key];
    }
  }
  if (Object.keys(right).length === 0) return null;
  return {
    before: left as Prisma.InputJsonObject,
    after: right as Prisma.InputJsonObject,
  };
}

function toAudit(row: {
  id: number;
  actor: string;
  at: Date;
  before: Prisma.JsonValue;
  after: Prisma.JsonValue;
}): SessionAuditChange {
  return {
    id: row.id,
    actor: row.actor,
    at: row.at.toISOString(),
    before: jsonRecord(row.before),
    after: jsonRecord(row.after),
  };
}

function jsonRecord(value: Prisma.JsonValue): Record<string, SessionAuditValue> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const record: Record<string, SessionAuditValue> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (
      typeof entry === 'string' ||
      typeof entry === 'boolean' ||
      entry === null ||
      (typeof entry === 'number' && Number.isFinite(entry))
    ) {
      record[key] = entry;
    }
  }
  return record;
}
