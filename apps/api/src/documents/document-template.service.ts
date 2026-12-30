import {
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type {
  DocumentTemplateDetail,
  DocumentTemplateKind,
  DocumentTemplateListItem,
  DocumentTemplateOption,
  DocumentTemplateRecord,
} from '@hp/shared';
import { isDocumentTemplateKind } from '@hp/shared';
import { Prisma } from '@prisma/client';
import { diffRecords, toAuditChange, type AuditScalar } from '../audit/record';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import type {
  DocumentTemplateCreateDto,
  DocumentTemplateWriteDto,
} from './dto/document-template.dto';
import { editableTemplateBody, hasVisibleText, templateBodyToStore } from './document-markdown';
import { templateBodyError, templateKindError, templateNameError } from './document-template-rules';

const ENTITY = 'document_template';

const KIND_ORDER: DocumentTemplateKind[] = ['letter', 'certificate', 'consent', 'prescription'];

@Injectable()
export class DocumentTemplateService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  list(kind?: DocumentTemplateKind): Promise<DocumentTemplateListItem[]> {
    return withDatabase(async () => {
      const rows = await this.prisma.documentTemplate.findMany({
        where: kind ? { kind } : undefined,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      return rows.map(toListItem).sort(byKindThenName);
    });
  }

  options(kind?: DocumentTemplateKind): Promise<DocumentTemplateOption[]> {
    return withDatabase(async () => {
      const rows = await this.prisma.documentTemplate.findMany({
        where: { active: true, ...(kind ? { kind } : {}) },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      return rows.map(toOption).sort(byKindThenName);
    });
  }

  detail(id: number): Promise<DocumentTemplateDetail> {
    return withDatabase(async () => {
      const row = await this.prisma.documentTemplate.findUnique({ where: { id } });
      if (!row) throw new NotFoundException('Vorlage nicht gefunden.');
      const audit = await this.prisma.auditEvent.findMany({
        where: { entityType: ENTITY, entityId: String(id) },
        orderBy: [{ at: 'desc' }, { id: 'desc' }],
      });
      return { ...toRecord(row), audit: audit.map(toAuditChange) };
    });
  }

  create(input: DocumentTemplateCreateDto, actor: string): Promise<DocumentTemplateRecord> {
    const error =
      templateKindError(input.kind) ?? templateNameError(input.name) ?? bodyError(input.body);
    if (error) throw new UnprocessableEntityException(error);
    const name = input.name.trim();
    const { body, bodyMarkdown } = templateBodyToStore(null, input.body);
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        try {
          const now = new Date();
          const row = await tx.documentTemplate.create({
            data: {
              kind: input.kind,
              name,
              body,
              bodyMarkdown,
              active: true,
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
              before: Prisma.JsonNull,
              after: templateProfile(row),
            },
          });
          return toRecord(row);
        } catch (caught) {
          throw nameConflict(caught);
        }
      }),
    );
  }

  update(
    id: number,
    input: DocumentTemplateWriteDto,
    actor: string,
  ): Promise<DocumentTemplateRecord> {
    const error = templateNameError(input.name);
    if (error) throw new UnprocessableEntityException(error);
    const name = input.name.trim();
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await tx.documentTemplate.findUnique({ where: { id } });
        if (!current) throw new NotFoundException('Vorlage nicht gefunden.');
        const { body, bodyMarkdown } = templateBodyToStore(current, input.body);
        const invalid = bodyMarkdown ? bodyError(body) : null;
        if (invalid) throw new UnprocessableEntityException(invalid);
        const changed = diffRecords(templateProfile(current), {
          kind: current.kind,
          name,
          body,
          active: current.active,
        });
        // Nur die Kennzeichnung ändert sich, etwa wenn aus „*a*“ kursiver Text wird.
        const diff =
          bodyMarkdown !== current.bodyMarkdown
            ? {
                before: { ...changed?.before, body: current.body },
                after: { ...changed?.after, body },
              }
            : changed;
        if (!diff) return toRecord(current);
        try {
          const row = await tx.documentTemplate.update({
            where: { id },
            data: { name, body, bodyMarkdown, updatedAt: new Date() },
          });
          await tx.auditEvent.create({
            data: {
              actor,
              at: row.updatedAt,
              entityType: ENTITY,
              entityId: String(id),
              before: diff.before,
              after: diff.after,
            },
          });
          return toRecord(row);
        } catch (caught) {
          throw nameConflict(caught);
        }
      }),
    );
  }

  setActive(id: number, active: boolean, actor: string): Promise<DocumentTemplateRecord> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await tx.documentTemplate.findUnique({ where: { id } });
        if (!current) throw new NotFoundException('Vorlage nicht gefunden.');
        if (current.active === active) return toRecord(current);
        const row = await tx.documentTemplate.update({
          where: { id },
          data: { active, updatedAt: new Date() },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: row.updatedAt,
            entityType: ENTITY,
            entityId: String(id),
            before: { active: current.active },
            after: { active: row.active },
          },
        });
        return toRecord(row);
      }),
    );
  }
}

function bodyError(body: string): string | null {
  return templateBodyError(body) ?? (hasVisibleText(body) ? null : 'Der Text fehlt.');
}

function toListItem(row: {
  id: number;
  kind: string;
  name: string;
  active: boolean;
}): DocumentTemplateListItem {
  return { id: row.id, kind: storedKind(row.kind), name: row.name, active: row.active };
}

function toOption(row: {
  id: number;
  kind: string;
  name: string;
  body: string;
}): DocumentTemplateOption {
  return { id: row.id, kind: storedKind(row.kind), name: row.name, body: row.body };
}

function toRecord(row: {
  id: number;
  kind: string;
  name: string;
  body: string;
  bodyMarkdown: boolean;
  active: boolean;
}): DocumentTemplateRecord {
  return {
    id: row.id,
    kind: storedKind(row.kind),
    name: row.name,
    body: editableTemplateBody(row),
    bodyMarkdown: row.bodyMarkdown,
    active: row.active,
  };
}

function storedKind(kind: string): DocumentTemplateKind {
  if (!isDocumentTemplateKind(kind)) return 'letter';
  return kind;
}

function templateProfile(row: {
  kind: string;
  name: string;
  body: string;
  active: boolean;
}): Record<string, AuditScalar> {
  return { kind: row.kind, name: row.name, body: row.body, active: row.active };
}

function byKindThenName<T extends { kind: string; name: string }>(left: T, right: T): number {
  const kind =
    KIND_ORDER.indexOf(storedKind(left.kind)) - KIND_ORDER.indexOf(storedKind(right.kind));
  if (kind !== 0) return kind;
  return left.name.localeCompare(right.name, 'de');
}

function nameConflict(error: unknown): unknown {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return new UnprocessableEntityException(
      'Eine Vorlage dieser Art mit diesem Namen gibt es schon.',
    );
  }
  return error;
}
