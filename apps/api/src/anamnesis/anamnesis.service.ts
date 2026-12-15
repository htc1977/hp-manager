import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  todayInBerlin,
  type AnamnesisAnswers,
  type AnamnesisAuditValue,
  type AnamnesisDetail,
  type AnamnesisField,
  type AnamnesisListItem,
  type AnamnesisRecord,
  type AnamnesisTemplateDetail,
  type AnamnesisTemplateListItem,
  type AnamnesisTemplateOption,
  type AnamnesisTemplateRecord,
} from '@hp/shared';
import { Prisma } from '@prisma/client';
import { diffRecords, toAuditChange } from '../audit/record';
import { formatDateOnly, parseDateOnly } from '../patients/patient-rules';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import type {
  AnamnesisCreateDto,
  AnamnesisTemplateWriteDto,
  AnamnesisUpdateDto,
} from './dto/anamnesis.dto';
import {
  anamnesisDraft,
  anamnesisExcerpt,
  answerText,
  answersError,
  fieldsSummary,
  parseStoredAnswers,
  parseStoredFields,
  templateDraft,
  templateError,
} from './anamnesis-rules';

const TEMPLATE_ENTITY = 'anamnesis_template';
const ANAMNESIS_ENTITY = 'anamnesis';

type TemplateProfile = {
  name: string;
  active: boolean;
  fields: string;
};

@Injectable()
export class AnamnesisService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  listTemplates(): Promise<AnamnesisTemplateListItem[]> {
    return withDatabase(async () => {
      const rows = await this.prisma.anamnesisTemplate.findMany({
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        active: row.active,
        fieldCount: parseStoredFields(row.fields).length,
      }));
    });
  }

  templateOptions(): Promise<AnamnesisTemplateOption[]> {
    return withDatabase(async () => {
      const rows = await this.prisma.anamnesisTemplate.findMany({
        where: { active: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        fields: parseStoredFields(row.fields),
      }));
    });
  }

  templateDetail(id: number): Promise<AnamnesisTemplateDetail> {
    return withDatabase(async () => {
      const row = await this.prisma.anamnesisTemplate.findUnique({ where: { id } });
      if (!row) throw new NotFoundException('Vorlage nicht gefunden.');
      const audit = await this.prisma.auditEvent.findMany({
        where: { entityType: TEMPLATE_ENTITY, entityId: String(id) },
        orderBy: [{ at: 'desc' }, { id: 'desc' }],
      });
      return { ...toTemplateRecord(row), audit: audit.map(toAuditChange) };
    });
  }

  createTemplate(
    input: AnamnesisTemplateWriteDto,
    actor: string,
  ): Promise<AnamnesisTemplateRecord> {
    const error = templateError(input.name, input.fields);
    if (error) throw new UnprocessableEntityException(error);
    const draft = templateDraft(input.name, input.fields);
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        try {
          const row = await tx.anamnesisTemplate.create({
            data: {
              name: draft.name,
              active: true,
              fields: asJson(draft.fields),
              createdAt: new Date(),
              updatedAt: new Date(),
            },
          });
          await tx.auditEvent.create({
            data: {
              actor,
              at: new Date(),
              entityType: TEMPLATE_ENTITY,
              entityId: String(row.id),
              before: Prisma.JsonNull,
              after: templateProfile(row),
            },
          });
          return toTemplateRecord(row);
        } catch (caught) {
          throw nameConflict(caught);
        }
      }),
    );
  }

  updateTemplate(
    id: number,
    input: AnamnesisTemplateWriteDto,
    actor: string,
  ): Promise<AnamnesisTemplateRecord> {
    const error = templateError(input.name, input.fields);
    if (error) throw new UnprocessableEntityException(error);
    const draft = templateDraft(input.name, input.fields);
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.requireTemplate(tx, id);
        const next = {
          name: draft.name,
          active: current.active,
          fields: fieldsSummary(draft.fields),
        };
        const changed = diffRecords(templateProfile(current), next);
        if (!changed) return toTemplateRecord(current);
        try {
          const row = await tx.anamnesisTemplate.update({
            where: { id },
            data: {
              name: draft.name,
              fields: asJson(draft.fields),
              updatedAt: new Date(),
            },
          });
          await tx.auditEvent.create({
            data: {
              actor,
              at: new Date(),
              entityType: TEMPLATE_ENTITY,
              entityId: String(id),
              before: changed.before,
              after: changed.after,
            },
          });
          return toTemplateRecord(row);
        } catch (caught) {
          throw nameConflict(caught);
        }
      }),
    );
  }

  setTemplateActive(id: number, active: boolean, actor: string): Promise<AnamnesisTemplateRecord> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.requireTemplate(tx, id);
        if (current.active === active) return toTemplateRecord(current);
        const row = await tx.anamnesisTemplate.update({
          where: { id },
          data: { active, updatedAt: new Date() },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: TEMPLATE_ENTITY,
            entityId: String(id),
            before: { active: current.active },
            after: { active: row.active },
          },
        });
        return toTemplateRecord(row);
      }),
    );
  }

  listForPatient(patientId: number): Promise<AnamnesisListItem[]> {
    return withDatabase(async () => {
      await this.requirePatient(this.prisma, patientId);
      const rows = await this.prisma.anamnesis.findMany({
        where: { patientId },
        include: anamnesisInclude,
        orderBy: [{ recordedOn: 'desc' }, { id: 'desc' }],
      });
      return rows.map(toListItem);
    });
  }

  detail(id: number): Promise<AnamnesisDetail> {
    return withDatabase(async () => {
      const row = await this.prisma.anamnesis.findUnique({
        where: { id },
        include: anamnesisInclude,
      });
      if (!row) throw new NotFoundException('Anamnese nicht gefunden.');
      const audit = await this.prisma.auditEvent.findMany({
        where: { entityType: ANAMNESIS_ENTITY, entityId: String(id) },
        orderBy: [{ at: 'desc' }, { id: 'desc' }],
      });
      return { ...toRecord(row), audit: audit.map(toAuditChange) };
    });
  }

  create(patientId: number, input: AnamnesisCreateDto, actor: string): Promise<AnamnesisRecord> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        await this.requirePatient(tx, patientId);
        const template = await tx.anamnesisTemplate.findUnique({
          where: { id: input.templateId },
        });
        if (!template) throw new NotFoundException('Vorlage nicht gefunden.');
        if (!template.active) {
          throw new UnprocessableEntityException('Die Vorlage ist nicht mehr wählbar.');
        }
        const fields = parseStoredFields(template.fields);
        const draft = draftOrThrow(fields, input.date, input.answers);
        const row = await tx.anamnesis.create({
          data: {
            patientId,
            templateId: template.id,
            templateName: template.name,
            recordedOn: parseDateOnly(draft.date),
            fields: asJson(fields),
            answers: asJson(draft.answers),
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          include: anamnesisInclude,
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: ANAMNESIS_ENTITY,
            entityId: String(row.id),
            before: Prisma.JsonNull,
            after: anamnesisProfile(draft.date, template.name, fields, draft.answers),
          },
        });
        return toRecord(row);
      }),
    );
  }

  update(id: number, input: AnamnesisUpdateDto, actor: string): Promise<AnamnesisRecord> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.requireAnamnesis(tx, id);
        const fields = parseStoredFields(current.fields);
        const draft = draftOrThrow(fields, input.date, input.answers);
        const before = anamnesisProfile(
          formatDateOnly(current.recordedOn),
          current.templateName,
          fields,
          parseStoredAnswers(fields, current.answers),
        );
        const after = anamnesisProfile(draft.date, current.templateName, fields, draft.answers);
        const changed = diffRecords(before, after);
        if (!changed) return toRecord(current);
        const row = await tx.anamnesis.update({
          where: { id },
          data: {
            recordedOn: parseDateOnly(draft.date),
            answers: asJson(draft.answers),
            updatedAt: new Date(),
          },
          include: anamnesisInclude,
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: ANAMNESIS_ENTITY,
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

  private async requireTemplate(
    tx: Prisma.TransactionClient,
    id: number,
  ): Promise<Prisma.AnamnesisTemplateGetPayload<object>> {
    const current = await tx.anamnesisTemplate.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Vorlage nicht gefunden.');
    return current;
  }

  private async requireAnamnesis(tx: Prisma.TransactionClient, id: number): Promise<AnamnesisRow> {
    const current = await tx.anamnesis.findUnique({ where: { id }, include: anamnesisInclude });
    if (!current) throw new NotFoundException('Anamnese nicht gefunden.');
    return current;
  }
}

const anamnesisInclude = { patient: { select: { name: true } } } satisfies Prisma.AnamnesisInclude;

type AnamnesisRow = Prisma.AnamnesisGetPayload<{ include: typeof anamnesisInclude }>;

function draftOrThrow(fields: AnamnesisField[], date: string, answers: unknown) {
  const error = answersError(fields, date, answers, todayInBerlin());
  if (error) throw new UnprocessableEntityException(error);
  return anamnesisDraft(date, fields, answers);
}

function toTemplateRecord(
  row: Prisma.AnamnesisTemplateGetPayload<object>,
): AnamnesisTemplateRecord {
  return {
    id: row.id,
    name: row.name,
    active: row.active,
    fields: parseStoredFields(row.fields),
  };
}

function templateProfile(row: Prisma.AnamnesisTemplateGetPayload<object>): TemplateProfile {
  return {
    name: row.name,
    active: row.active,
    fields: fieldsSummary(parseStoredFields(row.fields)),
  };
}

function toListItem(row: AnamnesisRow): AnamnesisListItem {
  const fields = parseStoredFields(row.fields);
  const answers = parseStoredAnswers(fields, row.answers);
  return {
    id: row.id,
    patientId: row.patientId,
    patientName: row.patient.name,
    templateName: row.templateName,
    date: formatDateOnly(row.recordedOn),
    excerpt: anamnesisExcerpt(fields, answers),
  };
}

function toRecord(row: AnamnesisRow): AnamnesisRecord {
  const fields = parseStoredFields(row.fields);
  return {
    id: row.id,
    patientId: row.patientId,
    patientName: row.patient.name,
    templateId: row.templateId,
    templateName: row.templateName,
    date: formatDateOnly(row.recordedOn),
    fields,
    answers: parseStoredAnswers(fields, row.answers),
  };
}

function anamnesisProfile(
  date: string,
  templateName: string,
  fields: AnamnesisField[],
  answers: AnamnesisAnswers,
): Record<string, AnamnesisAuditValue> {
  const profile: Record<string, AnamnesisAuditValue> = { date, templateName };
  for (const field of fields) profile[field.key] = answerText(field, answers);
  return profile;
}

function asJson(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

function nameConflict(error: unknown): unknown {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return new UnprocessableEntityException('Eine Vorlage mit diesem Namen gibt es schon.');
  }
  return error;
}
