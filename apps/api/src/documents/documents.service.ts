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
import type { AppConfig, PatientDocumentItem } from '@hp/shared';
import { Prisma } from '@prisma/client';
import { APP_CONFIG } from '../config/app-config';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import {
  attachmentDisposition,
  detectDocument,
  documentBytesError,
  documentTitleError,
  pathInside,
} from './document-rules';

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
  ) {}

  list(patientId: number): Promise<PatientDocumentItem[]> {
    return withDatabase(async () => {
      await this.requirePatient(patientId);
      const rows = await this.prisma.patientDocument.findMany({
        where: { patientId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      return rows.map(toItem);
    });
  }

  async create(
    patientId: number,
    title: unknown,
    file: UploadedBytes | undefined,
    actor: string,
  ): Promise<PatientDocumentItem> {
    const label = typeof title === 'string' ? title : '';
    const titleError = documentTitleError(label);
    if (titleError) throw new UnprocessableEntityException(titleError);
    if (!file || !Buffer.isBuffer(file.buffer)) {
      throw new UnprocessableEntityException('Die Datei fehlt.');
    }
    const bytesError = documentBytesError(file.buffer);
    if (bytesError) throw new UnprocessableEntityException(bytesError);
    const kind = detectDocument(file.buffer);
    if (!kind)
      throw new UnprocessableEntityException('Die Datei muss ein PDF, PNG oder JPEG sein.');
    await withDatabase(() => this.requirePatient(patientId));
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
              released: false,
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

  private async requirePatient(patientId: number): Promise<void> {
    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException('Patient nicht gefunden.');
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
    disposition: attachmentDisposition(fileName),
  });
}

function toItem(row: {
  id: number;
  title: string;
  fileName: string;
  released: boolean;
  createdAt: Date;
}): PatientDocumentItem {
  return {
    id: row.id,
    title: row.title,
    fileName: row.fileName,
    released: row.released,
    createdAt: row.createdAt.toISOString(),
  };
}

function profileOf(row: {
  title: string;
  fileName: string;
  released: boolean;
}): Prisma.InputJsonObject {
  return { title: row.title, fileName: row.fileName, released: row.released };
}

function safeOriginalName(name: string, extension: string): string {
  const base = name
    .replace(/[\r\n"/\\]/g, '')
    .trim()
    .slice(0, 240);
  if (base.length === 0) return `dokument${extension}`;
  return base;
}
