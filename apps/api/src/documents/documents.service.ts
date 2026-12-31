import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import {
  Inject,
  Injectable,
  NotFoundException,
  StreamableFile,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  documentPageSizeMm,
  isDocumentTemplateKind,
  todayInBerlin,
  type AppConfig,
  type DocumentTemplateKind,
  type DocumentTextPreview,
  type PatientDocumentItem,
  type PatientDocumentListItem,
} from '@hp/shared';
import { Prisma } from '@prisma/client';
import { DocumentLetterheadService } from '../admin/document-letterhead.service';
import { FontsService } from '../admin/fonts.service';
import { APP_CONFIG } from '../config/app-config';
import { assertPatientOpen, requireOpenPatient } from '../privacy/open-patient';
import { formatDateOnly } from '../patients/patient-rules';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import { renderDocumentPdf } from './document-pdf';
import {
  attachmentDisposition,
  detectDocument,
  documentBytesError,
  documentTitleError,
  inlineDisposition,
  inlinePdfName,
  pathInside,
} from './document-rules';
import { fillDocument, hasVisibleText } from './document-markdown';
import { extraTextError, generatedFileName } from './document-template-rules';
import { previewFile } from './pdf-preview';
import type { DocumentFromTemplateDto, PrescriptionCreateDto } from './dto/document-template.dto';

const ENTITY = 'patient_document';

export type UploadedBytes = {
  buffer: Buffer;
  size: number;
  originalname: string;
};

@Injectable()
export class DocumentsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(FontsService) private readonly fonts: FontsService,
    @Inject(DocumentLetterheadService) private readonly letterheads: DocumentLetterheadService,
  ) {}

  list(patientId: number): Promise<PatientDocumentListItem[]> {
    return withDatabase(async () => {
      const patient = await this.requirePatient(patientId);
      const rows = await this.prisma.patientDocument.findMany({
        where: { patientId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      return rows.map((row) => ({ ...toItem(row), patientName: patient.name }));
    });
  }

  async create(
    patientId: number,
    title: unknown,
    file: UploadedBytes | undefined,
    actor: string,
    released: unknown = false,
  ): Promise<PatientDocumentItem> {
    if (!file || !Buffer.isBuffer(file.buffer)) {
      throw new UnprocessableEntityException('Die Datei fehlt.');
    }
    const given = typeof title === 'string' ? title.trim() : '';
    const label = given || titleFromFileName(file.originalname);
    const titleError = documentTitleError(label);
    if (titleError) throw new UnprocessableEntityException(titleError);
    const bytesError = documentBytesError(file.buffer, file.originalname);
    if (bytesError) throw new UnprocessableEntityException(bytesError);
    const kind = detectDocument(file.buffer, file.originalname);
    if (!kind) throw new UnprocessableEntityException(bytesError ?? 'Die Datei ist ungültig.');
    const share = releasedFlag(released);
    await withDatabase(() => requireOpenPatient(this.prisma, patientId));
    const stored = await this.writeFile(patientId, kind.extension, file.buffer);
    try {
      return await withDatabase(() =>
        this.prisma.$transaction(async (tx) => {
          const now = new Date();
          const row = await tx.patientDocument.create({
            data: {
              patientId,
              title: label.trim(),
              fileName: safeOriginalName(file.originalname, kind.extension),
              mimeType: kind.mime,
              storagePath: stored,
              released: share,
              origin: 'upload',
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
              after: profileOf(row),
            },
          });
          return toItem(row);
        }),
      );
    } catch (error) {
      await rm(stored, { force: true });
      throw error;
    }
  }

  setTitle(
    patientId: number,
    id: number,
    title: string,
    actor: string,
  ): Promise<PatientDocumentItem> {
    const label = title.trim();
    const titleError = documentTitleError(label);
    if (titleError) throw new UnprocessableEntityException(titleError);
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await tx.patientDocument.findFirst({ where: { id, patientId } });
        if (!current) throw new NotFoundException('Dokument nicht gefunden.');
        if (current.title === label) return toItem(current);
        const row = await tx.patientDocument.update({
          where: { id },
          data: { title: label, updatedAt: new Date() },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: row.updatedAt,
            entityType: ENTITY,
            entityId: String(id),
            before: { title: current.title },
            after: { title: row.title },
          },
        });
        return toItem(row);
      }),
    );
  }

  setReleased(
    patientId: number,
    id: number,
    released: boolean,
    actor: string,
  ): Promise<PatientDocumentItem> {
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await tx.patientDocument.findFirst({ where: { id, patientId } });
        if (!current) throw new NotFoundException('Dokument nicht gefunden.');
        if (current.released === released) return toItem(current);
        const row = await tx.patientDocument.update({
          where: { id },
          data: { released, updatedAt: new Date() },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: row.updatedAt,
            entityType: ENTITY,
            entityId: String(id),
            before: { released: current.released },
            after: { released: row.released },
          },
        });
        return toItem(row);
      }),
    );
  }

  async file(patientId: number, id: number, inline = false): Promise<StreamableFile> {
    const row = await withDatabase(() =>
      this.prisma.patientDocument.findFirst({
        where: { id, patientId },
        select: { storagePath: true, mimeType: true, fileName: true, title: true },
      }),
    );
    if (!row) throw new NotFoundException('Dokument nicht gefunden.');
    return readStoredDocument(
      this.config.paths.documents,
      row.storagePath,
      row.mimeType,
      inline && row.mimeType === 'application/pdf' ? inlinePdfName(row.title) : row.fileName,
      inline,
    );
  }

  async createFromTemplate(
    patientId: number,
    input: DocumentFromTemplateDto,
    actor: string,
  ): Promise<PatientDocumentItem> {
    return this.storeGenerated({
      ...(await this.prepareFromTemplate(patientId, input)),
      actor,
      released: input.released === true,
    });
  }

  async previewFromTemplate(
    patientId: number,
    input: DocumentFromTemplateDto,
  ): Promise<StreamableFile> {
    return previewFile(
      await this.renderGenerated(await this.prepareFromTemplate(patientId, input), true),
    );
  }

  async textPreview(
    patientId: number,
    input: DocumentFromTemplateDto,
  ): Promise<DocumentTextPreview> {
    const prepared = await this.prepareFromTemplate(patientId, input);
    return { body: prepared.renderedBody, markdown: prepared.renderedBodyMarkdown };
  }

  private async prepareFromTemplate(
    patientId: number,
    input: DocumentFromTemplateDto,
  ): Promise<GeneratedDocument> {
    const text = input.text ?? '';
    const textError = extraTextError(text, false);
    if (textError) throw new UnprocessableEntityException(textError);
    const prepared = await withDatabase(() => this.prepareTemplate(patientId, input.templateId));
    const title = (input.title ?? '').trim() || prepared.template.name;
    const titleError = documentTitleError(title);
    if (titleError) throw new UnprocessableEntityException(titleError);
    const today = todayInBerlin();
    const rendered = fillDocument(prepared.template, {
      patient: prepared.patient,
      practice: prepared.practice,
      today,
      text,
    });
    return {
      patientId,
      title,
      kind: prepared.kind,
      templateId: prepared.template.id,
      templateName: prepared.template.name,
      renderedBody: rendered.body,
      renderedBodyMarkdown: rendered.markdown,
      today,
      patient: prepared.patient,
      practice: prepared.practice,
    };
  }

  async createPrescription(
    patientId: number,
    input: PrescriptionCreateDto,
    actor: string,
  ): Promise<PatientDocumentItem> {
    return this.storeGenerated({
      ...(await this.preparePrescription(patientId, input)),
      actor,
      released: input.released === true,
    });
  }

  async previewPrescription(
    patientId: number,
    input: PrescriptionCreateDto,
  ): Promise<StreamableFile> {
    return previewFile(
      await this.renderGenerated(await this.preparePrescription(patientId, input), true),
    );
  }

  private async preparePrescription(
    patientId: number,
    input: PrescriptionCreateDto,
  ): Promise<GeneratedDocument> {
    const titleError = documentTitleError(input.title);
    if (titleError) throw new UnprocessableEntityException(titleError);
    const text = input.text ?? '';
    const templateId = input.templateId ?? null;
    if (templateId === null) {
      const textError =
        extraTextError(text, true) ?? (hasVisibleText(text) ? null : 'Der Text fehlt.');
      if (textError) throw new UnprocessableEntityException(textError);
      const prepared = await withDatabase(() => this.prepareParties(patientId));
      const today = todayInBerlin();
      const rendered = fillDocument(
        { body: text, bodyMarkdown: true },
        {
          patient: prepared.patient,
          practice: prepared.practice,
          today,
          text: '',
        },
      );
      return {
        patientId,
        title: input.title.trim(),
        kind: 'prescription',
        templateId: null,
        templateName: null,
        renderedBody: rendered.body,
        renderedBodyMarkdown: rendered.markdown,
        today,
        patient: prepared.patient,
        practice: prepared.practice,
      };
    }
    const textError = extraTextError(text, false);
    if (textError) throw new UnprocessableEntityException(textError);
    const prepared = await withDatabase(() => this.prepareTemplate(patientId, templateId));
    if (prepared.kind !== 'prescription') {
      throw new UnprocessableEntityException('Die Vorlage ist kein Rezept.');
    }
    const today = todayInBerlin();
    const rendered = fillDocument(prepared.template, {
      patient: prepared.patient,
      practice: prepared.practice,
      today,
      text,
    });
    return {
      patientId,
      title: input.title.trim(),
      kind: 'prescription',
      templateId: prepared.template.id,
      templateName: prepared.template.name,
      renderedBody: rendered.body,
      renderedBodyMarkdown: rendered.markdown,
      today,
      patient: prepared.patient,
      practice: prepared.practice,
    };
  }

  async remove(patientId: number, id: number, actor: string): Promise<void> {
    const stored = await withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await tx.patientDocument.findFirst({ where: { id, patientId } });
        if (!current) throw new NotFoundException('Dokument nicht gefunden.');
        await tx.patientDocument.delete({ where: { id } });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: ENTITY,
            entityId: String(id),
            before: profileOf(current),
            after: Prisma.JsonNull,
          },
        });
        return current.storagePath;
      }),
    );
    await rm(stored, { force: true });
  }

  private async prepareTemplate(patientId: number, templateId: number): Promise<PreparedDocument> {
    const parties = await this.prepareParties(patientId);
    const template = await this.prisma.documentTemplate.findUnique({ where: { id: templateId } });
    if (!template) throw new NotFoundException('Vorlage nicht gefunden.');
    if (!template.active) throw new UnprocessableEntityException('Die Vorlage ist nicht aktiv.');
    if (!isDocumentTemplateKind(template.kind)) {
      throw new UnprocessableEntityException('Die Art ist ungültig.');
    }
    return { ...parties, template, kind: template.kind };
  }

  private async prepareParties(patientId: number): Promise<PreparedParties> {
    const patient = await this.prisma.patient.findUnique({ where: { id: patientId } });
    if (!patient) throw new NotFoundException('Patient nicht gefunden.');
    assertPatientOpen(patient);
    const practice = await this.prisma.practice.findFirst({ orderBy: { id: 'asc' } });
    if (!practice) throw new UnprocessableEntityException('Die Praxis fehlt.');
    const birthDate = formatDateOnly(patient.birthDate);
    return {
      patient: {
        name: patient.name,
        salutation: patient.salutation ?? '',
        street: patient.street,
        houseNumber: patient.houseNumber,
        postalCode: patient.postalCode,
        city: patient.city,
        email: patient.email,
        phone: patient.phone ?? '',
        birthDate,
      },
      practice: {
        name: practice.name,
        street: practice.street,
        postalCode: practice.postalCode,
        city: practice.city,
        email: practice.email,
        phone: practice.phone,
      },
    };
  }

  private async renderGenerated(input: GeneratedDocument, preview = false): Promise<Buffer> {
    const layout = await this.letterheads.layout(input.kind, preview);
    const paper = await this.letterheads.letterheads(input.kind);
    return renderDocumentPdf(
      {
        practice: input.practice,
        patient: { ...input.patient, birthDate: dotted(input.patient.birthDate) },
        kind: input.kind,
        title: input.title,
        date: dotted(input.today),
        body: input.renderedBody,
        bodyMarkdown: input.renderedBodyMarkdown,
        pageSize: documentPageSizeMm(layout),
        letterheadFirst: paper.first,
        letterheadFollow: paper.follow,
        spacing: layout,
        preview,
      },
      await this.fonts.selectedFiles(),
    );
  }

  private async storeGenerated(
    input: GeneratedDocument & { actor: string; released: boolean },
  ): Promise<PatientDocumentItem> {
    const pdf = await this.renderGenerated(input);
    const stored = await this.writeFile(input.patientId, '.pdf', pdf);
    try {
      return await withDatabase(() =>
        this.prisma.$transaction(async (tx) => {
          const now = new Date();
          const row = await tx.patientDocument.create({
            data: {
              patientId: input.patientId,
              title: input.title,
              fileName: generatedFileName(input.title),
              mimeType: 'application/pdf',
              storagePath: stored,
              released: input.released,
              origin: 'generated',
              kind: input.kind,
              templateId: input.templateId,
              templateName: input.templateName,
              renderedBody: input.renderedBody,
              renderedBodyMarkdown: input.renderedBodyMarkdown,
              createdAt: now,
              updatedAt: now,
            },
          });
          await tx.auditEvent.create({
            data: {
              actor: input.actor,
              at: now,
              entityType: ENTITY,
              entityId: String(row.id),
              before: Prisma.JsonNull,
              after: profileOf(row),
            },
          });
          return toItem(row);
        }),
      );
    } catch (error) {
      await rm(stored, { force: true });
      throw error;
    }
  }

  private async requirePatient(patientId: number): Promise<{ id: number; name: string }> {
    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
      select: { id: true, name: true },
    });
    if (!patient) throw new NotFoundException('Patient nicht gefunden.');
    return patient;
  }

  private async writeFile(patientId: number, extension: string, bytes: Buffer): Promise<string> {
    const directory = join(this.config.paths.documents, String(patientId));
    await mkdir(directory, { recursive: true });
    const stored = join(directory, `${randomBytes(16).toString('hex')}${extension}`);
    await writeFile(stored, bytes);
    return stored;
  }
}

export async function readStoredDocument(
  root: string,
  storagePath: string,
  mimeType: string,
  fileName: string,
  inline = false,
): Promise<StreamableFile> {
  const target = resolve(storagePath);
  const base = resolve(root);
  if (!pathInside(base, target)) throw new NotFoundException('Dokument nicht gefunden.');
  let bytes: Buffer;
  try {
    bytes = await readFile(target);
  } catch {
    throw new NotFoundException('Dokument nicht gefunden.');
  }
  return new StreamableFile(bytes, {
    type: mimeType,
    disposition: inline ? inlineDisposition(fileName) : attachmentDisposition(fileName),
  });
}

type GeneratedDocument = {
  patientId: number;
  title: string;
  kind: DocumentTemplateKind;
  templateId: number | null;
  templateName: string | null;
  renderedBody: string;
  renderedBodyMarkdown: boolean;
  today: string;
  patient: PreparedParties['patient'];
  practice: PreparedParties['practice'];
};

type PreparedParties = {
  patient: {
    name: string;
    salutation: string;
    street: string;
    houseNumber: string;
    postalCode: string;
    city: string;
    email: string;
    phone: string;
    birthDate: string;
  };
  practice: {
    name: string;
    street: string;
    postalCode: string;
    city: string;
    email: string;
    phone: string;
  };
};

type PreparedDocument = PreparedParties & {
  template: { id: number; name: string; body: string; bodyMarkdown: boolean };
  kind: DocumentTemplateKind;
};

function releasedFlag(value: unknown): boolean {
  if (
    value === undefined ||
    value === null ||
    value === '' ||
    value === false ||
    value === 'false'
  ) {
    return false;
  }
  if (value === true || value === 'true' || value === '1' || value === 1) return true;
  throw new UnprocessableEntityException('Die Freigabe ist ungültig.');
}

function toItem(row: {
  id: number;
  title: string;
  fileName: string;
  mimeType: string;
  released: boolean;
  createdAt: Date;
  origin: string;
  kind: string | null;
  templateName: string | null;
}): PatientDocumentItem {
  return {
    id: row.id,
    title: row.title,
    fileName: row.fileName,
    mimeType: row.mimeType,
    released: row.released,
    createdAt: row.createdAt.toISOString(),
    origin: row.origin === 'generated' ? 'generated' : 'upload',
    kind: row.kind && isDocumentTemplateKind(row.kind) ? row.kind : null,
    templateName: row.templateName,
  };
}

function profileOf(row: {
  title: string;
  fileName: string;
  released: boolean;
  origin: string;
  kind: string | null;
  templateName: string | null;
}): Prisma.InputJsonObject {
  return {
    title: row.title,
    fileName: row.fileName,
    released: row.released,
    origin: row.origin,
    kind: row.kind,
    templateName: row.templateName,
  };
}

function dotted(iso: string): string {
  const [year, month, day] = iso.split('-');
  if (!year || !month || !day) return iso;
  return `${day}.${month}.${year}`;
}

function titleFromFileName(name: string): string {
  const base = name
    .replace(/^.*[\\/]/, '')
    .replace(/\.[^.]+$/, '')
    .trim();
  return base.slice(0, 200);
}

function safeOriginalName(name: string, extension: string): string {
  const base = name
    .replace(/[\r\n"/\\]/g, '')
    .trim()
    .slice(0, 240);
  if (base.length === 0) return `dokument${extension}`;
  return base;
}
