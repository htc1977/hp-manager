import { Inject, Injectable, NotFoundException, StreamableFile } from '@nestjs/common';
import {
  isDocumentTemplateKind,
  type AppConfig,
  type DocumentTemplateKind,
  type PortalAppointment,
  type PortalDocument,
  type PortalInvoice,
} from '@hp/shared';
import { APP_CONFIG } from '../config/app-config';
import { inlinePdfName } from '../documents/document-rules';
import { readStoredDocument } from '../documents/documents.service';
import { cancellationStatusOf, fileOf } from '../invoices/invoices.service';
import { formatDateOnly } from '../patients/patient-rules';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PortalContentService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  appointments(patientId: number): Promise<PortalAppointment[]> {
    return withDatabase(async () => {
      const rows = await this.prisma.appointment.findMany({
        where: { patientId, status: { notIn: ['externally_deleted', 'cancelled'] } },
        orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
        select: { id: true, title: true, startsAt: true, endsAt: true, location: true },
      });
      return rows.map((row) => ({
        id: row.id,
        title: row.title,
        startsAt: row.startsAt.toISOString(),
        endsAt: row.endsAt.toISOString(),
        location: row.location,
      }));
    });
  }

  invoices(patientId: number): Promise<PortalInvoice[]> {
    return withDatabase(async () => {
      const rows = await this.prisma.invoice.findMany({
        where: { patientId },
        orderBy: [{ issuedOn: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          number: true,
          issuedOn: true,
          title: true,
          grossAmount: true,
          cancelsInvoiceId: true,
          cancelledBy: { select: { id: true, number: true } },
          cancelsInvoice: { select: { id: true, number: true } },
        },
      });
      return rows.map((row) => ({
        id: row.id,
        number: row.number,
        issuedOn: formatDateOnly(row.issuedOn),
        title: row.title,
        grossAmount: row.grossAmount.toFixed(2),
        cancellationStatus: cancellationStatusOf(row),
        cancelledBy: row.cancelledBy
          ? { id: row.cancelledBy.id, number: row.cancelledBy.number }
          : null,
        cancels: row.cancelsInvoice
          ? { id: row.cancelsInvoice.id, number: row.cancelsInvoice.number }
          : null,
      }));
    });
  }

  async invoicePdf(patientId: number, id: number): Promise<StreamableFile> {
    const row = await withDatabase(() =>
      this.prisma.invoice.findFirst({
        where: { id, patientId },
        select: { number: true, pdfPath: true },
      }),
    );
    if (!row) throw new NotFoundException('Rechnung nicht gefunden.');
    return fileOf(row.pdfPath, row.number);
  }

  documents(patientId: number): Promise<PortalDocument[]> {
    return withDatabase(async () => {
      const rows = await this.prisma.patientDocument.findMany({
        where: { patientId, released: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          title: true,
          fileName: true,
          mimeType: true,
          createdAt: true,
          kind: true,
        },
      });
      return rows.map((row) => ({
        id: row.id,
        title: row.title,
        fileName: row.fileName,
        mimeType: row.mimeType,
        createdAt: row.createdAt.toISOString(),
        kind: portalKind(row.kind),
      }));
    });
  }

  async documentFile(patientId: number, id: number, inline = false): Promise<StreamableFile> {
    const row = await withDatabase(() =>
      this.prisma.patientDocument.findFirst({
        where: { id, patientId, released: true },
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
}

function portalKind(kind: string | null): DocumentTemplateKind | null {
  return kind && isDocumentTemplateKind(kind) ? kind : null;
}
