import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  PATIENT_OPEN_ANAMNESES_SHOWN,
  PATIENT_PAGE_SIZE,
  type PatientAppointmentRef,
  PATIENT_SORT,
  type ListSort,
  type PatientSortKey,
  type PatientAuditChange,
  type PatientAuditKind,
  type PatientDeletion,
  type PatientDetail,
  type PatientGender,
  type PatientListItem,
  type PatientListResponse,
  type PatientOption,
  type PatientRecord,
} from '@hp/shared';
import { Prisma } from '@prisma/client';
import { emailKeyOf } from '../auth/user-rules';
import { PORTAL_EMAIL_TAKEN } from '../portal/portal-mail';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import type { PatientActiveDto } from './dto/patient-active.dto';
import type { PatientWriteDto } from './dto/patient-write.dto';
import { PENDING_DELETION } from '../privacy/privacy-rules';
import { newestFirst } from '../sessions/session-rules';
import {
  escapeLike,
  formatDateOnly,
  parseDateOnly,
  patientFieldError,
  todayInBerlin,
  type PatientDraft,
} from './patient-rules';

const PATIENT_ENTITY = 'patient';

const profileKeys = [
  'name',
  'salutation',
  'street',
  'houseNumber',
  'postalCode',
  'city',
  'email',
  'phone',
  'birthDate',
  'gender',
  'notes',
  'active',
] as const;

type ProfileKey = (typeof profileKeys)[number];
type ProfileValue = string | boolean | null;
type Profile = Record<ProfileKey, ProfileValue>;

type PatientRow = Prisma.PatientGetPayload<Record<string, never>>;

export type PatientListQuery = {
  q: string;
  activeOnly: boolean;
  page: number;
  sort?: ListSort<PatientSortKey>;
};

function listOrder({
  key,
  direction,
}: ListSort<PatientSortKey>): Prisma.PatientOrderByWithRelationInput[] {
  if (key === 'name') return [{ name: direction }, { id: direction }];
  return [{ [key]: direction }, { name: 'asc' }, { id: 'asc' }];
}

@Injectable()
export class PatientsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  list(query: PatientListQuery): Promise<PatientListResponse> {
    return withDatabase(async () => {
      const where = listWhere(query.q, query.activeOnly);
      const total = await this.prisma.patient.count({ where });
      const rows = await this.prisma.patient.findMany({
        where,
        orderBy: listOrder(query.sort ?? PATIENT_SORT.fallback),
        skip: (query.page - 1) * PATIENT_PAGE_SIZE,
        take: PATIENT_PAGE_SIZE,
      });
      return {
        items: rows.map(toListItem),
        total,
        page: query.page,
        pageSize: PATIENT_PAGE_SIZE,
      };
    });
  }

  /** Nur aktive Patienten. Das ist die Quelle der Auswahl für Termine und Rechnungen. */
  listOptions(): Promise<PatientOption[]> {
    return withDatabase(async () => {
      const rows = await this.prisma.patient.findMany({
        where: { active: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, email: true },
      });
      return rows;
    });
  }

  detail(id: number, actor: string): Promise<PatientDetail> {
    return withDatabase(async () => {
      const row = await this.prisma.patient.findUnique({ where: { id } });
      if (!row) throw new NotFoundException('Patient nicht gefunden.');
      await this.prisma.auditEvent.create({
        data: {
          actor,
          at: new Date(),
          kind: 'access',
          entityType: PATIENT_ENTITY,
          entityId: String(id),
          before: Prisma.JsonNull,
          after: Prisma.JsonNull,
        },
      });
      const audit = await this.prisma.auditEvent.findMany({
        where: { entityType: PATIENT_ENTITY, entityId: String(id) },
        orderBy: [{ at: 'desc' }, { id: 'desc' }],
      });
      const sessions = await this.prisma.sessionNote.findMany({
        where: { patientId: id },
        select: { id: true, occurredOn: true, startsAt: true },
      });
      const latest = sessions
        .map((session) => ({
          id: session.id,
          date: formatDateOnly(session.occurredOn),
          startsAt: session.startsAt,
        }))
        .sort(newestFirst)[0];
      const appointments = await this.prisma.appointment.findMany({
        where: { patientId: id, status: { notIn: ['externally_deleted', 'cancelled'] } },
        select: { id: true, title: true, startsAt: true, proposedStartsAt: true, status: true },
      });
      const { next, previous } = neighbouringAppointments(appointments);
      const open = await this.prisma.invoice.aggregate({
        where: {
          patientId: id,
          paymentStatus: 'open',
          cancelsInvoiceId: null,
          cancelledBy: { is: null },
        },
        _sum: { grossAmount: true },
        _count: { _all: true },
      });
      const openForms: Prisma.AnamnesisWhereInput = {
        patientId: id,
        portal: true,
        versions: { none: {} },
      };
      const [openAnamneses, openAnamnesisItems] = await Promise.all([
        this.prisma.anamnesis.count({ where: openForms }),
        this.prisma.anamnesis.findMany({
          where: openForms,
          select: { id: true, templateName: true },
          orderBy: [{ recordedOn: 'desc' }, { id: 'desc' }],
          take: PATIENT_OPEN_ANAMNESES_SHOWN,
        }),
      ]);
      return {
        ...toRecord(row),
        audit: audit.map(toAudit),
        deletion: toDeletion(row),
        indicators: {
          openInvoices: open._count._all,
          openInvoiceAmount: (open._sum.grossAmount ?? new Prisma.Decimal(0)).toFixed(2),
          lastSession: latest?.date ?? null,
          nextAppointment: next?.startsAt ?? null,
          upcomingAppointment: next,
          previousAppointment: previous,
          openAnamneses,
          openAnamnesisItems,
        },
      };
    });
  }

  create(input: PatientWriteDto, actor: string): Promise<PatientRecord> {
    const draft = draftFrom(input);
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const row = await tx.patient.create({
          data: {
            ...dataFrom(draft),
            active: true,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: PATIENT_ENTITY,
            entityId: String(row.id),
            before: Prisma.JsonNull,
            after: profileOf(row),
          },
        });
        return toRecord(row);
      }),
    );
  }

  update(id: number, input: PatientWriteDto, actor: string): Promise<PatientRecord> {
    const draft = draftFrom(input);
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.requirePatient(tx, id);
        if (current.deletionRequestedAt) throw new UnprocessableEntityException(PENDING_DELETION);
        const next = profileOf({
          ...current,
          ...dataFrom(draft),
          birthDate: parseDateOnly(draft.birthDate),
        });
        const changed = profileDiff(profileOf(current), next);
        if (!changed) return toRecord(current);
        await keepPortalEmail(tx, id, current.email, draft.email);
        const row = await tx.patient.update({
          where: { id },
          data: { ...dataFrom(draft), updatedAt: new Date() },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: PATIENT_ENTITY,
            entityId: String(id),
            before: changed.before,
            after: changed.after,
          },
        });
        return toRecord(row);
      }),
    );
  }

  setActive(id: number, input: PatientActiveDto, actor: string): Promise<PatientRecord> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.requirePatient(tx, id);
        if (current.deletionRequestedAt) throw new UnprocessableEntityException(PENDING_DELETION);
        if (current.active === input.active) return toRecord(current);
        const row = await tx.patient.update({
          where: { id },
          data: { active: input.active, updatedAt: new Date() },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: PATIENT_ENTITY,
            entityId: String(id),
            before: { active: current.active },
            after: { active: row.active },
          },
        });
        return toRecord(row);
      }),
    );
  }

  private async requirePatient(tx: Prisma.TransactionClient, id: number): Promise<PatientRow> {
    const current = await tx.patient.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Patient nicht gefunden.');
    return current;
  }
}

async function keepPortalEmail(
  tx: Prisma.TransactionClient,
  patientId: number,
  currentEmail: string,
  nextEmail: string,
): Promise<void> {
  const nextKey = emailKeyOf(nextEmail);
  if (emailKeyOf(currentEmail) === nextKey) return;
  const account = await tx.portalAccount.findUnique({ where: { patientId } });
  if (!account) return;
  const taken = await tx.portalAccount.findUnique({ where: { emailKey: nextKey } });
  if (taken && taken.id !== account.id) {
    throw new UnprocessableEntityException(PORTAL_EMAIL_TAKEN);
  }
  await tx.portalAccount.update({ where: { id: account.id }, data: { emailKey: nextKey } });
}

function draftFrom(input: PatientWriteDto): PatientDraft {
  const draft: PatientDraft = {
    name: input.name,
    salutation: input.salutation ?? '',
    street: input.street,
    houseNumber: input.houseNumber,
    postalCode: input.postalCode,
    city: input.city,
    email: input.email,
    phone: input.phone ?? '',
    birthDate: input.birthDate,
    gender: input.gender,
    notes: input.notes ?? '',
  };
  const error = patientFieldError(draft, todayInBerlin());
  if (error) throw new UnprocessableEntityException(error);
  return draft;
}

function dataFrom(draft: PatientDraft): {
  name: string;
  salutation: string | null;
  street: string;
  houseNumber: string;
  postalCode: string;
  city: string;
  email: string;
  phone: string | null;
  birthDate: Date;
  gender: string;
  notes: string | null;
} {
  return {
    name: draft.name,
    salutation: emptyToNull(draft.salutation),
    street: draft.street,
    houseNumber: draft.houseNumber,
    postalCode: draft.postalCode,
    city: draft.city,
    email: draft.email,
    phone: emptyToNull(draft.phone),
    birthDate: parseDateOnly(draft.birthDate),
    gender: draft.gender,
    notes: emptyToNull(draft.notes),
  };
}

function listWhere(q: string, activeOnly: boolean): Prisma.PatientWhereInput {
  const where: Prisma.PatientWhereInput = {};
  if (activeOnly) where.active = true;
  const term = q.trim();
  if (term.length > 0) {
    const contains = escapeLike(term);
    where.OR = [{ name: { contains } }, { email: { contains } }];
  }
  return where;
}

function toListItem(row: PatientRow): PatientListItem {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    city: row.city,
    birthDate: formatDateOnly(row.birthDate),
    active: row.active,
    pendingDeletion: row.deletionRequestedAt !== null,
  };
}

function toRecord(row: PatientRow): PatientRecord {
  return {
    id: row.id,
    name: row.name,
    salutation: row.salutation ?? '',
    street: row.street,
    houseNumber: row.houseNumber,
    postalCode: row.postalCode,
    city: row.city,
    email: row.email,
    phone: row.phone ?? '',
    birthDate: formatDateOnly(row.birthDate),
    gender: row.gender as PatientGender,
    notes: row.notes ?? '',
    active: row.active,
  };
}

function profileOf(row: {
  name: string;
  salutation: string | null;
  street: string;
  houseNumber: string;
  postalCode: string;
  city: string;
  email: string;
  phone: string | null;
  birthDate: Date;
  gender: string;
  notes: string | null;
  active: boolean;
}): Profile {
  return {
    name: row.name,
    salutation: row.salutation,
    street: row.street,
    houseNumber: row.houseNumber,
    postalCode: row.postalCode,
    city: row.city,
    email: row.email,
    phone: row.phone,
    birthDate: formatDateOnly(row.birthDate),
    gender: row.gender,
    notes: row.notes,
    active: row.active,
  };
}

function profileDiff(
  before: Profile,
  after: Profile,
): { before: Prisma.InputJsonObject; after: Prisma.InputJsonObject } | null {
  const left: Record<string, ProfileValue> = {};
  const right: Record<string, ProfileValue> = {};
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

function toDeletion(row: PatientRow): PatientDeletion | null {
  if (!row.deletionRequestedAt || !row.purgeAfter) return null;
  return {
    requestedAt: row.deletionRequestedAt.toISOString(),
    purgeAfter: formatDateOnly(row.purgeAfter),
    requestedBy: row.deletionRequestedBy ?? '',
  };
}

function toAudit(row: {
  id: number;
  actor: string;
  at: Date;
  kind: string;
  before: Prisma.JsonValue;
  after: Prisma.JsonValue;
}): PatientAuditChange {
  return {
    id: row.id,
    actor: row.actor,
    at: row.at.toISOString(),
    kind: auditKind(row.kind),
    before: jsonRecord(row.before),
    after: jsonRecord(row.after),
  };
}

function auditKind(value: string): PatientAuditKind {
  if (value === 'access' || value === 'deletion_requested' || value === 'deletion_revoked') {
    return value;
  }
  return 'change';
}

function jsonRecord(value: Prisma.JsonValue): Record<string, ProfileValue> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const record: Record<string, ProfileValue> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string' || typeof entry === 'boolean' || entry === null) {
      record[key] = entry;
    }
  }
  return record;
}

function emptyToNull(value: string): string | null {
  return value.length === 0 ? null : value;
}

function neighbouringAppointments(
  rows: {
    id: number;
    title: string;
    startsAt: Date;
    proposedStartsAt: Date | null;
    status: string;
  }[],
): { next: PatientAppointmentRef | null; previous: PatientAppointmentRef | null } {
  const now = Date.now();
  let next: { at: number; ref: PatientAppointmentRef } | null = null;
  let previous: { at: number; ref: PatientAppointmentRef } | null = null;
  for (const row of rows) {
    const when =
      row.status === 'externally_changed' && row.proposedStartsAt
        ? row.proposedStartsAt
        : row.startsAt;
    const at = when.getTime();
    const entry = { at, ref: { id: row.id, title: row.title, startsAt: when.toISOString() } };
    if (at >= now) {
      if (!next || at < next.at) next = entry;
    } else if (!previous || at > previous.at) previous = entry;
  }
  return { next: next?.ref ?? null, previous: previous?.ref ?? null };
}
