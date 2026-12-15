import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  todayInBerlin,
  type TherapyPlanDetail,
  type TherapyPlanListItem,
  type TherapyPlanRecord,
} from '@hp/shared';
import { Prisma } from '@prisma/client';
import { diffRecords, toAuditChange } from '../audit/record';
import { formatDateOnly, parseDateOnly } from '../patients/patient-rules';
import { requireOpenPatient } from '../privacy/open-patient';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import type { TherapyPlanWriteDto } from './dto/therapy-write.dto';
import { therapyDraft, therapyExcerpt, therapyFieldError } from './therapy-rules';

const THERAPY_ENTITY = 'therapy_plan';

type Profile = {
  title: string;
  date: string;
  content: string;
};

const planInclude = { patient: { select: { name: true } } } satisfies Prisma.TherapyPlanInclude;

type PlanRow = Prisma.TherapyPlanGetPayload<{ include: typeof planInclude }>;

@Injectable()
export class TherapyService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  listForPatient(patientId: number): Promise<TherapyPlanListItem[]> {
    return withDatabase(async () => {
      await this.requirePatient(this.prisma, patientId);
      const rows = await this.prisma.therapyPlan.findMany({
        where: { patientId },
        include: planInclude,
        orderBy: [{ recordedOn: 'desc' }, { id: 'desc' }],
      });
      return rows.map(toListItem);
    });
  }

  detail(id: number): Promise<TherapyPlanDetail> {
    return withDatabase(async () => {
      const row = await this.prisma.therapyPlan.findUnique({
        where: { id },
        include: planInclude,
      });
      if (!row) throw new NotFoundException('Therapieplan nicht gefunden.');
      const audit = await this.prisma.auditEvent.findMany({
        where: { entityType: THERAPY_ENTITY, entityId: String(id) },
        orderBy: [{ at: 'desc' }, { id: 'desc' }],
      });
      return { ...toRecord(row), audit: audit.map(toAuditChange) };
    });
  }

  create(patientId: number, input: TherapyPlanWriteDto, actor: string): Promise<TherapyPlanRecord> {
    const draft = draftOrThrow(input);
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        await requireOpenPatient(tx, patientId);
        const row = await tx.therapyPlan.create({
          data: {
            patientId,
            title: draft.title,
            recordedOn: parseDateOnly(draft.date),
            content: draft.content,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          include: planInclude,
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: THERAPY_ENTITY,
            entityId: String(row.id),
            before: Prisma.JsonNull,
            after: profileOf(row),
          },
        });
        return toRecord(row);
      }),
    );
  }

  update(id: number, input: TherapyPlanWriteDto, actor: string): Promise<TherapyPlanRecord> {
    const draft = draftOrThrow(input);
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.requirePlan(tx, id);
        const next: Profile = {
          title: draft.title,
          date: draft.date,
          content: draft.content,
        };
        const changed = diffRecords(profileOf(current), next);
        if (!changed) return toRecord(current);
        const row = await tx.therapyPlan.update({
          where: { id },
          data: {
            title: draft.title,
            recordedOn: parseDateOnly(draft.date),
            content: draft.content,
            updatedAt: new Date(),
          },
          include: planInclude,
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: THERAPY_ENTITY,
            entityId: String(id),
            before: changed.before,
            after: changed.after,
          },
        });
        return toRecord(row);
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

  private async requirePlan(tx: Prisma.TransactionClient, id: number): Promise<PlanRow> {
    const current = await tx.therapyPlan.findUnique({ where: { id }, include: planInclude });
    if (!current) throw new NotFoundException('Therapieplan nicht gefunden.');
    return current;
  }
}

function draftOrThrow(input: TherapyPlanWriteDto) {
  const error = therapyFieldError(input, todayInBerlin());
  if (error) throw new UnprocessableEntityException(error);
  return therapyDraft(input);
}

function toListItem(row: PlanRow): TherapyPlanListItem {
  return {
    id: row.id,
    patientId: row.patientId,
    patientName: row.patient.name,
    title: row.title,
    date: formatDateOnly(row.recordedOn),
    excerpt: therapyExcerpt(row.content),
  };
}

function toRecord(row: PlanRow): TherapyPlanRecord {
  return {
    id: row.id,
    patientId: row.patientId,
    patientName: row.patient.name,
    title: row.title,
    date: formatDateOnly(row.recordedOn),
    content: row.content,
  };
}

function profileOf(row: { title: string; recordedOn: Date; content: string }): Profile {
  return {
    title: row.title,
    date: formatDateOnly(row.recordedOn),
    content: row.content,
  };
}
