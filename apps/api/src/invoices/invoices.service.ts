import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  StreamableFile,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  INVOICE_PAGE_SIZE,
  INVOICE_SORT,
  compareInvoiceNumbers,
  type InvoiceSortKey,
  type ListSort,
  formatInvoiceNumber,
  invoiceNumberUsesYear,
  invoiceRecipient,
  type AppConfig,
  type BillableSession,
  type CancellationStatus,
  type InvoiceDetail,
  type InvoiceLineRecord,
  type InvoiceListResponse,
  type InvoiceParties,
  type InvoicePractice,
  type InvoiceSettings,
  type InvoiceStatusFilter,
  type PaymentStatus,
  type ReminderStatus,
} from '@hp/shared';
import { Prisma } from '@prisma/client';
import { diffRecords } from '../audit/record';
import { BrandingService } from '../admin/branding.service';
import { FontsService } from '../admin/fonts.service';
import { InvoiceLayoutService } from '../admin/invoice-layout.service';
import { APP_CONFIG } from '../config/app-config';
import { PREVIEW_MARK, previewFile } from '../documents/pdf-preview';
import { SmtpMailer } from '../mail/smtp-mailer';
import { smtpFailureText } from '../mail/smtp-errors';
import { usablePatientEmail } from '../portal/portal-mail';
import { formatDateOnly, parseDateOnly } from '../patients/patient-rules';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import { embedFacturXXml } from './embed-factur-x';
import { buildFacturX } from './factur-x';
import { invoiceArchivePath, removeArchiveFiles, writeArchiveFile } from './invoice-archive';
import { cancellationMail, invoiceMail, reminderMail } from './invoice-mail';
import { renderInvoicePdf } from './invoice-pdf';
import {
  addCalendarDays,
  formatQuantity,
  giroCodeText,
  LINE_TEXT_MAX,
  lastSentAt,
  negateInvoice,
  practiceError,
  priceInvoice,
  billableExcerpt,
  sessionLineDraft,
  sessionPositionText,
  taxNote,
  type DraftLine,
  type InvoiceCancellation,
  type PricedInvoice,
} from './invoice-rules';
import { InvoiceSettingsService } from './invoice-settings.service';
import { invoiceYaml } from './invoice-yaml';
import type { InvoiceCancelDto, InvoiceCreateDto } from './dto/invoice.dto';

const INVOICE_ENTITY = 'invoice';
const SESSION_ENTITY = 'session_note';
const PRACTICE_ENTITY = 'practice';
/** Die Stornierung schreibt Dateien und versendet in derselben Transaktion. */
const CANCEL_TIMEOUT_MS = 60_000;

/** Weder storniert noch selbst eine Stornorechnung. */
export const ACTIVE_INVOICE: Prisma.InvoiceWhereInput = {
  cancelsInvoiceId: null,
  cancelledBy: { is: null },
};

export function cancellationStatusOf(row: {
  cancelsInvoiceId: number | null;
  cancelledBy: { id: number } | null;
}): CancellationStatus | null {
  if (row.cancelsInvoiceId !== null) return 'cancellation';
  return row.cancelledBy ? 'cancelled' : null;
}

type IssuedRow = {
  id: number;
  number: string;
  token: string;
  sessionIds: number[];
  pdfPath: string;
  yamlPath: string;
};

@Injectable()
export class InvoicesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(InvoiceSettingsService) private readonly settings: InvoiceSettingsService,
    @Inject(SmtpMailer) private readonly mailer: SmtpMailer,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(BrandingService) private readonly branding: BrandingService,
    @Inject(InvoiceLayoutService) private readonly layouts: InvoiceLayoutService,
    @Inject(FontsService) private readonly fonts: FontsService,
  ) {}

  setup(): Promise<{ practice: InvoicePractice; settings: InvoiceSettings }> {
    return withDatabase(async () => {
      const practice = await this.prisma.practice.findFirst({ orderBy: { id: 'asc' } });
      const settings = await this.settings.read();
      return {
        practice: practice ? practiceOf(practice) : emptyPractice(),
        settings,
      };
    });
  }

  billableSessions(patientId: number): Promise<BillableSession[]> {
    return withDatabase(async () => {
      const rows = await this.prisma.sessionNote.findMany({
        where: { patientId, billingStatus: 'unbilled', invoiceLine: { is: null } },
        orderBy: [{ occurredOn: 'desc' }, { id: 'desc' }],
      });
      return rows.map((row) => {
        const date = formatDateOnly(row.occurredOn);
        return {
          id: row.id,
          date,
          durationMinutes: row.durationMinutes,
          excerpt: billableExcerpt(row.content),
          text: sessionPositionText(
            { date, durationMinutes: row.durationMinutes, content: row.content },
            this.config.editor.rechnungen,
          ),
          quantity: '1',
          unit: 'Sitzung',
        };
      });
    });
  }

  list(query: {
    patientId: number | null;
    reminder: ReminderStatus | 'all';
    payment: InvoiceStatusFilter | 'all';
    q: string;
    from: string | null;
    to: string | null;
    page: number;
    sort?: ListSort<InvoiceSortKey>;
  }): Promise<InvoiceListResponse> {
    return withDatabase(async () => {
      const where: Prisma.InvoiceWhereInput = {};
      if (query.patientId !== null) where.patientId = query.patientId;
      if (query.reminder !== 'all') {
        // Wie `shownReminderStatus`: Bei bezahlten Rechnungen gilt die Erinnerung als erledigt.
        const shown: Prisma.InvoiceWhereInput =
          query.reminder === 'done'
            ? { OR: [{ reminderStatus: 'done' }, { paymentStatus: 'paid' }] }
            : { reminderStatus: query.reminder, paymentStatus: { not: 'paid' } };
        where.AND = [ACTIVE_INVOICE, shown];
      }
      if (query.payment === 'cancelled') where.cancelledBy = { isNot: null };
      else if (query.payment === 'cancellation') where.cancelsInvoiceId = { not: null };
      else if (query.payment !== 'all') {
        where.paymentStatus = query.payment;
        where.AND = [...(Array.isArray(where.AND) ? where.AND : []), ACTIVE_INVOICE];
      }
      if (query.q.trim().length > 0) {
        const term = query.q.trim();
        where.OR = [
          { number: { contains: term } },
          { patient: { name: { contains: term } } },
          { title: { contains: term } },
        ];
      }
      if (query.from || query.to) {
        where.issuedOn = {};
        if (query.from) where.issuedOn.gte = parseDateOnly(query.from);
        if (query.to) where.issuedOn.lte = parseDateOnly(query.to);
      }
      const [total, counted, rows] = await Promise.all([
        this.prisma.invoice.count({ where }),
        this.prisma.invoice.aggregate({
          where: { AND: [where, ACTIVE_INVOICE] },
          _sum: { grossAmount: true },
          _count: { _all: true },
        }),
        this.listPage(where, query.page, query.sort ?? INVOICE_SORT.fallback),
      ]);
      return {
        items: rows.map((row) => ({
          id: row.id,
          number: row.number,
          patientId: row.patientId,
          patientName: row.patient.name,
          title: row.title,
          issuedOn: formatDateOnly(row.issuedOn),
          dueOn: formatDateOnly(row.dueOn),
          grossAmount: row.grossAmount.toFixed(2),
          reminderStatus: row.reminderStatus as ReminderStatus,
          paymentStatus: row.paymentStatus as PaymentStatus,
          paidOn: row.paidOn ? formatDateOnly(row.paidOn) : null,
          cancellationStatus: cancellationStatusOf(row),
        })),
        total,
        sumAmount: (counted._sum.grossAmount ?? new Prisma.Decimal(0)).toFixed(2),
        excludedCount: total - counted._count._all,
        page: query.page,
        pageSize: INVOICE_PAGE_SIZE,
      };
    });
  }

  private async listPage(
    where: Prisma.InvoiceWhereInput,
    page: number,
    { key, direction }: ListSort<InvoiceSortKey>,
  ) {
    const include = {
      patient: { select: { name: true } },
      cancelledBy: { select: { id: true } },
    };
    const skip = (page - 1) * INVOICE_PAGE_SIZE;
    if (key === 'number') {
      // Die Datenbank ordnet Ziffernfolgen nicht natürlich, deshalb wird hier über alle Treffer sortiert.
      const all = await this.prisma.invoice.findMany({ where, select: { id: true, number: true } });
      const sign = direction === 'asc' ? 1 : -1;
      all.sort((a, b) => sign * (compareInvoiceNumbers(a.number, b.number) || a.id - b.id));
      const ids = all.slice(skip, skip + INVOICE_PAGE_SIZE).map((row) => row.id);
      const rows = await this.prisma.invoice.findMany({ where: { id: { in: ids } }, include });
      return rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    }
    return this.prisma.invoice.findMany({
      where,
      include,
      orderBy:
        key === 'amount'
          ? [{ grossAmount: direction }, { issuedOn: 'desc' }, { id: 'desc' }]
          : [{ issuedOn: direction }, { id: direction }],
      skip,
      take: INVOICE_PAGE_SIZE,
    });
  }

  detail(id: number): Promise<InvoiceDetail> {
    return withDatabase(() => this.loadDetail(this.prisma, id));
  }

  async pdf(id: number): Promise<StreamableFile> {
    const row = await withDatabase(() =>
      this.prisma.invoice.findUnique({
        where: { id },
        select: { number: true, pdfPath: true },
      }),
    );
    if (!row) throw new NotFoundException('Rechnung nicht gefunden.');
    return fileOf(row.pdfPath, row.number);
  }

  private async resolvePractice(input: InvoicePractice | undefined): Promise<InvoicePractice> {
    if (input) return normalizePractice(input);
    const row = await withDatabase(() =>
      this.prisma.practice.findFirst({ orderBy: { id: 'asc' } }),
    );
    if (!row) {
      throw new UnprocessableEntityException(
        'Die Praxisdaten fehlen. Bitte unter Administration pflegen.',
      );
    }
    const practice = practiceOf(row);
    const problem = practiceError(practice);
    if (problem) {
      throw new UnprocessableEntityException(
        'Die Praxisdaten sind unvollständig. Bitte unter Administration pflegen.',
      );
    }
    return normalizePractice(practice);
  }

  async create(input: InvoiceCreateDto, actor: string, pageBase: string): Promise<InvoiceDetail> {
    const send = input.send !== false;
    const { practice, settings, title, debug, issuedOn, dueOn, prepared } = await this.prepareIssue(
      input,
      pageBase,
      send,
    );
    const issued = await this.persist({
      actor,
      patientId: input.patientId,
      title,
      issuedOn,
      dueOn,
      practice,
      parties: prepared.parties,
      priced: prepared.priced,
      settings,
      debug,
      sessionIds: prepared.sessionIds,
    });
    const url = `${pageBase}/rechnung/${issued.token}`;
    try {
      await this.writeFiles({
        issued,
        title,
        issuedOn,
        dueOn,
        parties: prepared.parties,
        priced: prepared.priced,
        settings,
        debug,
      });
      if (send) {
        const message = invoiceMail({
          patientName: prepared.parties.patient.name,
          number: issued.number,
          issuedOn,
          dueOn,
          title,
          grossAmount: prepared.priced.grossAmount,
          url,
        });
        await this.mailer.sendOutgoing(
          { to: prepared.parties.patient.email, ...message },
          'rechnung',
        );
      }
    } catch (error) {
      await this.revert(issued, prepared.previousPractice);
      throw new UnprocessableEntityException(
        `${smtpFailureText(error)} Die Rechnung wurde nicht ausgestellt.`,
      );
    }
    await this.auditIssue({
      actor,
      invoiceId: issued.id,
      number: issued.number,
      patientId: input.patientId,
      title,
      gross: prepared.priced.grossAmount,
      sent: send,
      sessionIds: prepared.sessionIds,
      practiceId: prepared.practiceId,
      beforePractice: prepared.previousPractice,
      practice,
    });
    return this.detail(issued.id);
  }

  /** Erzeugt die PDF nur zur Anzeige. Verbraucht keine Nummer, speichert und versendet nichts. */
  async preview(input: InvoiceCreateDto, pageBase: string): Promise<StreamableFile> {
    // Der Versand wird erst nach der Vorschau gewählt, deshalb prüft sie SMTP nicht.
    const { settings, title, issuedOn, dueOn, prepared } = await this.prepareIssue(
      input,
      pageBase,
      false,
    );
    const sequenceYear = invoiceNumberUsesYear(settings.numberPattern) ? todayYear(issuedOn) : 0;
    const current = await withDatabase(() =>
      this.prisma.invoiceYearSequence.findUnique({ where: { year: sequenceYear } }),
    );
    const sequence = current
      ? Math.max(current.lastValue + 1, settings.numberStart)
      : settings.numberStart;
    if (!formatInvoiceNumber(settings.numberPattern, issuedOn, sequence)) {
      throw new UnprocessableEntityException('Die Rechnungsnummer ist ungültig.');
    }
    return previewFile(
      await this.renderPdf({
        number: PREVIEW_MARK,
        title,
        issuedOn,
        dueOn,
        parties: prepared.parties,
        priced: prepared.priced,
        settings,
        preview: true,
      }),
    );
  }

  /** Gemeinsame Prüfungen und Aufbereitung für Ausstellung und Vorschau. */
  private async prepareIssue(input: InvoiceCreateDto, pageBase: string, send: boolean) {
    if (!/^https?:\/\/[^/\s]+(?::\d+)?$/i.test(pageBase)) {
      throw new UnprocessableEntityException('Die Adresse für den Download-Link fehlt.');
    }
    const practice = await this.resolvePractice(input.practice);
    const settings = await this.settings.read();
    const title = input.title.trim();
    if (title.length === 0) {
      throw new UnprocessableEntityException('Der Titel fehlt.');
    }
    const draft: DraftLine[] = input.lines.map((line) => ({
      text: line.text,
      quantity: line.quantity,
      unit: line.unit.trim().length === 0 ? 'Stück' : line.unit.trim(),
      unitPrice: line.unitPrice,
      vat: line.vat,
      sessionNoteId: line.sessionNoteId ?? null,
      billingMode:
        line.billingMode === 'flat' || line.billingMode === 'time' ? line.billingMode : null,
      durationMinutes: line.durationMinutes ?? null,
    }));
    for (const line of draft) {
      if (line.sessionNoteId === null) continue;
      const session = await this.prisma.sessionNote.findUnique({
        where: { id: line.sessionNoteId },
      });
      if (!session) {
        throw new UnprocessableEntityException('Die Sitzung gehört nicht zu diesem Patienten.');
      }
      const mode = line.billingMode === 'time' ? 'time' : 'flat';
      const expected = sessionLineDraft(mode, session.durationMinutes);
      line.quantity = expected.quantity;
      line.unit = expected.unit;
      line.billingMode = mode;
      line.durationMinutes = session.durationMinutes;
      if (line.text.length > LINE_TEXT_MAX) {
        const proposal = sessionPositionText(
          {
            date: formatDateOnly(session.occurredOn),
            durationMinutes: session.durationMinutes,
            content: session.content,
          },
          this.config.editor.rechnungen,
        );
        line.unchangedProposal = line.text.trim() === proposal;
      }
    }
    const priced = priceInvoice(draft, settings);
    if (typeof priced === 'string') throw new UnprocessableEntityException(priced);
    const debug = await this.mailer.debugEnabled();
    if (send && !debug) {
      try {
        await this.mailer.assertConfigured();
      } catch (error) {
        throw new UnprocessableEntityException(smtpFailureText(error));
      }
    }
    const issuedOn = berlinToday();
    const dueOn = addCalendarDays(issuedOn, settings.paymentTermDays);
    const prepared = await this.prepareLines(input.patientId, priced);
    prepared.parties = { ...prepared.parties, practice };
    if (settings.zugferdEnabled) {
      const probe = buildFacturX({
        number: 'RE-0000-0000',
        issuedOn,
        dueOn,
        parties: prepared.parties,
        lines: prepared.priced.lines,
        exemptNet: prepared.priced.exemptNet,
        taxableNet: prepared.priced.taxableNet,
        vatAmount: prepared.priced.vatAmount,
        grossAmount: prepared.priced.grossAmount,
        smallBusiness: settings.smallBusiness,
        iban: settings.iban || null,
        bic: settings.bic || null,
        accountHolder: settings.accountHolder || null,
        vatId: settings.vatId || null,
      });
      if (probe.problems.length > 0) {
        throw new UnprocessableEntityException(probe.problems[0] ?? 'ZUGFeRD ist unvollständig.');
      }
    }
    return { practice, settings, title, debug, issuedOn, dueOn, prepared };
  }

  /** Storniert eine Rechnung vollständig und liefert die neue Stornorechnung. */
  async cancel(
    id: number,
    input: InvoiceCancelDto,
    actor: string,
    pageBase: string,
  ): Promise<InvoiceDetail> {
    const send = input.send === true;
    const reason = input.reason?.trim() || null;
    const load = (db: PrismaService | Prisma.TransactionClient) =>
      db.invoice.findUnique({
        where: { id },
        include: {
          patient: { select: { name: true, email: true } },
          lines: { orderBy: { position: 'asc' } },
          cancelledBy: { select: { id: true } },
        },
      });
    const original = await withDatabase(() => load(this.prisma));
    if (!original) throw new NotFoundException('Rechnung nicht gefunden.');
    assertCancellable(cancellationStatusOf(original));
    const debug = await this.mailer.debugEnabled();
    const recipient = original.patient.email.trim();
    if (send) {
      if (!/^https?:\/\/[^/\s]+(?::\d+)?$/i.test(pageBase)) {
        throw new UnprocessableEntityException('Die Adresse für den Download-Link fehlt.');
      }
      if (!usablePatientEmail(recipient)) {
        throw new UnprocessableEntityException(
          'Der Patient hat keine gültige E-Mail-Adresse. Die Rechnung wurde nicht storniert.',
        );
      }
      if (!debug) {
        try {
          await this.mailer.assertConfigured();
        } catch (error) {
          throw new UnprocessableEntityException(smtpFailureText(error));
        }
      }
    }
    const settings: InvoiceSettings = {
      ...(await this.settings.read()),
      smallBusiness: original.smallBusiness,
    };
    const parties = readParties(original.parties);
    const exemptNet = original.exemptNet.toFixed(2);
    const taxableNet = original.taxableNet.toFixed(2);
    const priced = negateInvoice({
      lines: original.lines.map((line) => ({
        text: line.text,
        textMarkdown: line.textMarkdown,
        quantity: formatQuantity(line.quantity.toFixed(6)),
        unit: line.unit,
        unitPrice: line.unitPrice.toFixed(2),
        vat: line.vat,
        lineNet: line.lineNet.toFixed(2),
        sessionNoteId: line.sessionNoteId,
        billingMode:
          line.billingMode === 'flat' || line.billingMode === 'time' ? line.billingMode : null,
        durationMinutes: line.durationMinutes,
      })),
      exemptNet,
      taxableNet,
      vatAmount: original.vatAmount.toFixed(2),
      grossAmount: original.grossAmount.toFixed(2),
      taxNote: taxNote(original.smallBusiness, exemptNet !== '0.00', taxableNet !== '0.00'),
    });
    const cancellation: InvoiceCancellation = {
      originalNumber: original.number,
      originalIssuedOn: formatDateOnly(original.issuedOn),
      reason,
    };
    const issuedOn = berlinToday();
    if (settings.zugferdEnabled) {
      const probe = buildFacturX({
        number: 'RE-0000-0000',
        issuedOn,
        dueOn: issuedOn,
        parties,
        ...priced,
        smallBusiness: settings.smallBusiness,
        iban: settings.iban || null,
        bic: settings.bic || null,
        accountHolder: settings.accountHolder || null,
        vatId: settings.vatId || null,
        cancellation,
      });
      if (probe.problems.length > 0) {
        throw new UnprocessableEntityException(probe.problems[0] ?? 'ZUGFeRD ist unvollständig.');
      }
    }

    const files: string[] = [];
    let createdId: number;
    try {
      createdId = await withDatabase(() =>
        this.prisma.$transaction(
          async (tx) => {
            // Sperrt das Original, damit eine gleichzeitige Stornierung wartet.
            await tx.$queryRaw`SELECT id FROM invoice WHERE id = ${id} FOR UPDATE`;
            const current = await load(tx);
            if (!current) throw new NotFoundException('Rechnung nicht gefunden.');
            assertCancellable(cancellationStatusOf(current));
            const year = todayYear(issuedOn);
            const sequenceYear = invoiceNumberUsesYear(settings.numberPattern) ? year : 0;
            const sequence = await nextSequence(tx, sequenceYear, settings.numberStart);
            const number = formatInvoiceNumber(settings.numberPattern, issuedOn, sequence);
            if (!number) {
              throw new UnprocessableEntityException('Die Rechnungsnummer ist ungültig.');
            }
            const archive = { root: this.config.paths.invoices, debug, year, number };
            const pdfPath = invoiceArchivePath({ ...archive, extension: 'pdf' });
            const yamlPath = invoiceArchivePath({ ...archive, extension: 'yaml' });
            const token = randomUUID();
            const created = await tx.invoice.create({
              data: {
                patientId: current.patientId,
                number,
                sequence,
                issuedOn: parseDateOnly(issuedOn),
                dueOn: parseDateOnly(issuedOn),
                title: current.title,
                reminderStatus: 'open',
                paymentStatus: 'open',
                exemptNet: priced.exemptNet,
                taxableNet: priced.taxableNet,
                vatAmount: priced.vatAmount,
                grossAmount: priced.grossAmount,
                smallBusiness: current.smallBusiness,
                parties: parties as unknown as Prisma.InputJsonValue,
                pdfPath,
                yamlPath,
                downloadToken: token,
                createdAt: new Date(),
                cancelsInvoiceId: id,
                cancellationReason: reason,
                lines: {
                  create: priced.lines.map((line, index) => ({
                    position: index + 1,
                    text: line.text,
                    textMarkdown: line.textMarkdown === true,
                    quantity: line.quantity,
                    unit: line.unit,
                    unitPrice: line.unitPrice,
                    vat: line.vat,
                    lineNet: line.lineNet,
                    sessionNoteId: null,
                    cancelledSessionNoteId: line.sessionNoteId,
                    billingMode: line.billingMode,
                    durationMinutes: line.durationMinutes,
                  })),
                },
              },
            });
            const sessionIds: number[] = [];
            for (const line of current.lines) {
              if (line.sessionNoteId === null) continue;
              const sessionId = line.sessionNoteId;
              sessionIds.push(sessionId);
              await tx.invoiceLine.update({
                where: { id: line.id },
                data: { sessionNoteId: null, cancelledSessionNoteId: sessionId },
              });
              const session = await tx.sessionNote.findUniqueOrThrow({
                where: { id: sessionId },
                select: { billingStatus: true },
              });
              await tx.sessionNote.update({
                where: { id: sessionId },
                data: { billingStatus: 'unbilled', updatedAt: new Date() },
              });
              await tx.auditEvent.create({
                data: {
                  actor,
                  at: new Date(),
                  entityType: SESSION_ENTITY,
                  entityId: String(sessionId),
                  before: { billingStatus: session.billingStatus, invoiceNumber: current.number },
                  after: { billingStatus: 'unbilled', invoiceNumber: null },
                },
              });
            }
            await tx.auditEvent.create({
              data: {
                actor,
                at: new Date(),
                entityType: INVOICE_ENTITY,
                entityId: String(id),
                before: { cancellationStatus: null },
                after: {
                  cancellationStatus: 'cancelled',
                  cancellationNumber: number,
                  cancellationReason: reason,
                  sessionIds: sessionIds.join(','),
                },
              },
            });
            await tx.auditEvent.create({
              data: {
                actor,
                at: new Date(),
                entityType: INVOICE_ENTITY,
                entityId: String(created.id),
                before: Prisma.JsonNull,
                after: {
                  number,
                  patientId: String(current.patientId),
                  title: current.title,
                  grossAmount: priced.grossAmount,
                  cancelsNumber: current.number,
                  cancellationReason: reason,
                  sent: send,
                },
              },
            });
            files.push(pdfPath, yamlPath);
            try {
              await this.writeFiles({
                issued: { id: created.id, number, token, sessionIds, pdfPath, yamlPath },
                title: current.title,
                issuedOn,
                dueOn: issuedOn,
                parties,
                priced,
                settings,
                debug,
                cancellation,
              });
              if (send) {
                const message = cancellationMail({
                  patientName: parties.patient.name || current.patient.name,
                  number,
                  issuedOn,
                  title: current.title,
                  grossAmount: priced.grossAmount,
                  url: `${pageBase}/rechnung/${token}`,
                  cancellation,
                });
                await this.mailer.sendOutgoing({ to: recipient, ...message }, 'rechnung');
              }
            } catch (error) {
              throw new UnprocessableEntityException(
                `${smtpFailureText(error)} Die Rechnung wurde nicht storniert.`,
              );
            }
            return created.id;
          },
          { timeout: CANCEL_TIMEOUT_MS },
        ),
      );
    } catch (error) {
      if (files.length > 0) await removeArchiveFiles(files);
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const again = await withDatabase(() => load(this.prisma));
        if (again) assertCancellable(cancellationStatusOf(again));
      }
      throw error;
    }
    return this.detail(createdId);
  }

  async remind(id: number, actor: string, pageBase: string): Promise<InvoiceDetail> {
    if (!/^https?:\/\/[^/\s]+(?::\d+)?$/i.test(pageBase)) {
      throw new UnprocessableEntityException('Die Adresse für den Download-Link fehlt.');
    }
    const row = await withDatabase(() =>
      this.prisma.invoice.findUnique({
        where: { id },
        include: {
          patient: { select: { name: true, email: true } },
          cancelledBy: { select: { id: true } },
        },
      }),
    );
    if (!row) throw new NotFoundException('Rechnung nicht gefunden.');
    assertActive(cancellationStatusOf(row));
    if (row.paymentStatus === 'paid') {
      throw new UnprocessableEntityException('Die Rechnung ist bereits bezahlt.');
    }
    if (row.reminderStatus === 'done') {
      throw new UnprocessableEntityException('Die Zahlungserinnerung ist bereits erledigt.');
    }
    const parties = readParties(row.parties);
    const message = reminderMail({
      patientName: parties.patient.name || row.patient.name,
      number: row.number,
      issuedOn: formatDateOnly(row.issuedOn),
      dueOn: formatDateOnly(row.dueOn),
      grossAmount: row.grossAmount.toFixed(2),
      url: `${pageBase}/rechnung/${row.downloadToken}`,
    });
    try {
      await this.mailer.sendOutgoing({ to: row.patient.email, ...message }, 'erinnerung');
    } catch (error) {
      throw new UnprocessableEntityException(smtpFailureText(error));
    }
    if (row.reminderStatus !== 'sent') {
      await withDatabase(() =>
        this.prisma.$transaction(async (tx) => {
          await tx.invoice.update({
            where: { id },
            data: { reminderStatus: 'sent' },
          });
          await tx.auditEvent.create({
            data: {
              actor,
              at: new Date(),
              entityType: INVOICE_ENTITY,
              entityId: String(id),
              before: { reminderStatus: row.reminderStatus },
              after: { reminderStatus: 'sent' },
            },
          });
        }),
      );
    }
    return this.detail(id);
  }

  async resend(id: number, actor: string, pageBase: string): Promise<InvoiceDetail> {
    if (!/^https?:\/\/[^/\s]+(?::\d+)?$/i.test(pageBase)) {
      throw new UnprocessableEntityException('Die Adresse für den Download-Link fehlt.');
    }
    const row = await withDatabase(() =>
      this.prisma.invoice.findUnique({
        where: { id },
        include: {
          patient: { select: { name: true, email: true } },
          cancelledBy: { select: { id: true } },
          cancelsInvoice: { select: { number: true, issuedOn: true } },
        },
      }),
    );
    if (!row) throw new NotFoundException('Rechnung nicht gefunden.');
    if (row.cancelledBy) assertActive('cancelled');
    const parties = readParties(row.parties);
    const content = {
      patientName: parties.patient.name || row.patient.name,
      number: row.number,
      issuedOn: formatDateOnly(row.issuedOn),
      dueOn: formatDateOnly(row.dueOn),
      title: row.title,
      grossAmount: row.grossAmount.toFixed(2),
      url: `${pageBase}/rechnung/${row.downloadToken}`,
    };
    const message = row.cancelsInvoice
      ? cancellationMail({
          ...content,
          cancellation: {
            originalNumber: row.cancelsInvoice.number,
            originalIssuedOn: formatDateOnly(row.cancelsInvoice.issuedOn),
            reason: row.cancellationReason,
          },
        })
      : invoiceMail(content);
    try {
      await this.mailer.sendOutgoing({ to: row.patient.email, ...message }, 'rechnung');
    } catch (error) {
      throw new UnprocessableEntityException(smtpFailureText(error));
    }
    await withDatabase(() =>
      this.prisma.auditEvent.create({
        data: {
          actor,
          at: new Date(),
          entityType: INVOICE_ENTITY,
          entityId: String(id),
          before: Prisma.DbNull,
          after: { resent: true },
        },
      }),
    );
    return this.detail(id);
  }

  async setPayment(id: number, status: PaymentStatus, actor: string): Promise<InvoiceDetail> {
    await withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const row = await tx.invoice.findUnique({
          where: { id },
          select: {
            paymentStatus: true,
            paidOn: true,
            cancelsInvoiceId: true,
            cancelledBy: { select: { id: true } },
          },
        });
        if (!row) throw new NotFoundException('Rechnung nicht gefunden.');
        assertActive(cancellationStatusOf(row));
        if (row.paymentStatus === status) return;
        const paidOn = status === 'paid' ? parseDateOnly(berlinToday()) : null;
        await tx.invoice.update({
          where: { id },
          data: { paymentStatus: status, paidOn },
        });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: INVOICE_ENTITY,
            entityId: String(id),
            before: {
              paymentStatus: row.paymentStatus,
              paidOn: row.paidOn ? formatDateOnly(row.paidOn) : null,
            },
            after: { paymentStatus: status, paidOn: paidOn ? berlinToday() : null },
          },
        });
      }),
    );
    return this.detail(id);
  }

  async markDone(id: number, actor: string): Promise<InvoiceDetail> {
    await withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const row = await tx.invoice.findUnique({
          where: { id },
          select: {
            reminderStatus: true,
            cancelsInvoiceId: true,
            cancelledBy: { select: { id: true } },
          },
        });
        if (!row) throw new NotFoundException('Rechnung nicht gefunden.');
        assertActive(cancellationStatusOf(row));
        if (row.reminderStatus === 'done') return;
        await tx.invoice.update({ where: { id }, data: { reminderStatus: 'done' } });
        await tx.auditEvent.create({
          data: {
            actor,
            at: new Date(),
            entityType: INVOICE_ENTITY,
            entityId: String(id),
            before: { reminderStatus: row.reminderStatus },
            after: { reminderStatus: 'done' },
          },
        });
      }),
    );
    return this.detail(id);
  }

  private async prepareLines(patientId: number, priced: PricedInvoice) {
    return withDatabase(async () => {
      const patient = await this.prisma.patient.findUnique({ where: { id: patientId } });
      if (!patient) throw new NotFoundException('Patient nicht gefunden.');
      if (patient.deletionRequestedAt) {
        throw new UnprocessableEntityException(
          'Für diesen Patienten ist eine Löschung vorgemerkt.',
        );
      }
      if (!patient.active) {
        throw new UnprocessableEntityException('Für eine Rechnung muss der Patient aktiv sein.');
      }
      if (!usablePatientEmail(patient.email)) {
        throw new UnprocessableEntityException(
          'Der Patient hat keine gültige E-Mail-Adresse. Es wurde keine Rechnung ausgestellt.',
        );
      }
      const practiceRow = await this.prisma.practice.findFirst({ orderBy: { id: 'asc' } });
      if (!practiceRow) throw new UnprocessableEntityException('Die Praxis fehlt.');
      const lines = priced.lines.map((line) => ({ ...line }));
      for (const line of lines) {
        if (line.sessionNoteId === null) continue;
        const session = await this.prisma.sessionNote.findUnique({
          where: { id: line.sessionNoteId },
        });
        if (!session || session.patientId !== patient.id) {
          throw new UnprocessableEntityException('Die Sitzung gehört nicht zu diesem Patienten.');
        }
        if (session.billingStatus !== 'unbilled') {
          throw new ConflictException('Diese Sitzung ist bereits abgerechnet.');
        }
        const linked = await this.prisma.invoiceLine.findUnique({
          where: { sessionNoteId: session.id },
          select: { id: true },
        });
        if (linked) {
          throw new ConflictException('Diese Sitzung ist bereits einer Rechnung zugeordnet.');
        }
        const mode = line.billingMode === 'time' ? 'time' : 'flat';
        const expected = sessionLineDraft(mode, session.durationMinutes);
        if (formatQuantity(line.quantity) !== expected.quantity || line.unit !== expected.unit) {
          throw new UnprocessableEntityException(
            'Menge und Einheit entsprechen nicht der Abrechnungsart der Sitzung.',
          );
        }
        line.unit = expected.unit;
        line.billingMode = mode;
        line.durationMinutes = session.durationMinutes;
      }
      const parties: InvoiceParties = {
        practice: practiceOf(practiceRow),
        patient: {
          name: patient.name,
          salutation: patient.salutation ?? '',
          street: patient.street,
          houseNumber: patient.houseNumber,
          postalCode: patient.postalCode,
          city: patient.city,
          email: patient.email.trim(),
        },
      };
      return {
        parties,
        priced: { ...priced, lines },
        sessionIds: lines.flatMap((line) =>
          line.sessionNoteId === null ? [] : [line.sessionNoteId],
        ),
        practiceId: practiceRow.id,
        previousPractice: practiceOf(practiceRow),
      };
    });
  }

  private persist(input: {
    actor: string;
    patientId: number;
    title: string;
    issuedOn: string;
    dueOn: string;
    practice: InvoicePractice;
    parties: InvoiceParties;
    priced: PricedInvoice;
    settings: InvoiceSettings;
    debug: boolean;
    sessionIds: number[];
  }): Promise<IssuedRow> {
    const parties: InvoiceParties = {
      practice: input.practice,
      patient: input.parties.patient,
    };
    return withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        const year = todayYear(input.issuedOn);
        const sequenceYear = invoiceNumberUsesYear(input.settings.numberPattern) ? year : 0;
        const sequence = await nextSequence(tx, sequenceYear, input.settings.numberStart);
        const number = formatInvoiceNumber(input.settings.numberPattern, input.issuedOn, sequence);
        if (!number) {
          throw new UnprocessableEntityException('Die Rechnungsnummer ist ungültig.');
        }
        const token = randomUUID();
        const root = this.config.paths.invoices;
        const pdfPath = invoiceArchivePath({
          root,
          debug: input.debug,
          year,
          number,
          extension: 'pdf',
        });
        const yamlPath = invoiceArchivePath({
          root,
          debug: input.debug,
          year,
          number,
          extension: 'yaml',
        });
        for (const sessionId of input.sessionIds) {
          const updated = await tx.sessionNote.updateMany({
            where: { id: sessionId, patientId: input.patientId, billingStatus: 'unbilled' },
            data: { billingStatus: 'billed', updatedAt: new Date() },
          });
          if (updated.count !== 1) {
            throw new ConflictException('Diese Sitzung ist bereits abgerechnet.');
          }
        }
        const invoice = await tx.invoice.create({
          data: {
            patientId: input.patientId,
            number,
            sequence,
            issuedOn: parseDateOnly(input.issuedOn),
            dueOn: parseDateOnly(input.dueOn),
            title: input.title,
            reminderStatus: 'open',
            paymentStatus: 'open',
            exemptNet: input.priced.exemptNet,
            taxableNet: input.priced.taxableNet,
            vatAmount: input.priced.vatAmount,
            grossAmount: input.priced.grossAmount,
            smallBusiness: input.settings.smallBusiness,
            parties: parties as unknown as Prisma.InputJsonValue,
            pdfPath,
            yamlPath,
            downloadToken: token,
            createdAt: new Date(),
            lines: {
              create: input.priced.lines.map((line, index) => ({
                position: index + 1,
                text: line.text,
                textMarkdown: line.textMarkdown === true,
                quantity: line.quantity,
                unit: line.unit,
                unitPrice: line.unitPrice,
                vat: line.vat,
                lineNet: line.lineNet,
                sessionNoteId: line.sessionNoteId,
                billingMode: line.billingMode,
                durationMinutes: line.durationMinutes,
              })),
            },
          },
        });
        await tx.practice.update({
          where: { id: (await tx.practice.findFirstOrThrow({ orderBy: { id: 'asc' } })).id },
          data: {
            name: input.practice.name,
            street: input.practice.street,
            postalCode: input.practice.postalCode,
            city: input.practice.city,
            email: input.practice.email,
            phone: input.practice.phone,
          },
        });
        return {
          id: invoice.id,
          number,
          token,
          sessionIds: input.sessionIds,
          pdfPath,
          yamlPath,
        };
      }),
    );
  }

  private async writeFiles(input: {
    issued: IssuedRow;
    title: string;
    issuedOn: string;
    dueOn: string;
    parties: InvoiceParties;
    priced: PricedInvoice;
    settings: InvoiceSettings;
    debug: boolean;
    cancellation?: InvoiceCancellation;
  }): Promise<void> {
    const parties: InvoiceParties = {
      practice: input.parties.practice,
      patient: input.parties.patient,
    };
    // Die Stornorechnung liegt noch in der offenen Transaktion.
    const stored = input.cancellation
      ? null
      : await this.prisma.invoice.findUnique({
          where: { id: input.issued.id },
          select: { parties: true },
        });
    const issuedParties = stored ? readParties(stored.parties) : parties;
    let pdf = await this.renderPdf({
      ...input,
      number: input.issued.number,
      parties: issuedParties,
    });
    if (input.settings.zugferdEnabled) {
      const factur = buildFacturX({
        number: input.issued.number,
        issuedOn: input.issuedOn,
        dueOn: input.dueOn,
        parties: issuedParties,
        lines: input.priced.lines,
        exemptNet: input.priced.exemptNet,
        taxableNet: input.priced.taxableNet,
        vatAmount: input.priced.vatAmount,
        grossAmount: input.priced.grossAmount,
        smallBusiness: input.settings.smallBusiness,
        iban: input.settings.iban || null,
        bic: input.settings.bic || null,
        accountHolder: input.settings.accountHolder || null,
        vatId: input.settings.vatId || null,
        cancellation: input.cancellation,
      });
      if (factur.problems.length > 0) {
        throw new Error(factur.problems[0] ?? 'ZUGFeRD ist unvollständig.');
      }
      pdf = await embedFacturXXml(
        pdf,
        factur.xml,
        `${input.cancellation ? 'Stornorechnung' : 'Rechnung'} ${input.issued.number}`,
      );
    }
    const yaml = invoiceYaml({
      number: input.issued.number,
      sequence: Number(input.issued.number.slice(-4)),
      issuedOn: input.issuedOn,
      dueOn: input.dueOn,
      title: input.title,
      smallBusiness: input.settings.smallBusiness,
      taxNote: input.priced.taxNote,
      parties: issuedParties,
      lines: input.priced.lines,
      exemptNet: input.priced.exemptNet,
      taxableNet: input.priced.taxableNet,
      vatAmount: input.priced.vatAmount,
      grossAmount: input.priced.grossAmount,
      iban: input.settings.iban,
      bic: input.settings.bic,
      accountHolder: input.settings.accountHolder,
      cancellation: input.cancellation,
    });
    await writeArchiveFile(input.issued.pdfPath, pdf);
    await writeArchiveFile(input.issued.yamlPath, yaml);
  }

  /** Gemeinsame PDF-Erzeugung für Ausstellung, Stornierung und Vorschau. */
  private async renderPdf(input: {
    number: string;
    title: string;
    issuedOn: string;
    dueOn: string;
    parties: InvoiceParties;
    priced: PricedInvoice;
    settings: InvoiceSettings;
    cancellation?: InvoiceCancellation;
    preview?: boolean;
  }): Promise<Buffer> {
    const giro = input.cancellation
      ? null
      : giroCodeText({
          bic: input.settings.bic,
          accountHolder: input.settings.accountHolder || input.parties.practice.name,
          iban: input.settings.iban,
          grossAmount: input.priced.grossAmount,
          reference: input.number,
        });
    const [layout, letterheads, fontFiles] = await Promise.all([
      this.layouts.layout(input.preview === true),
      this.layouts.letterheads(),
      this.fonts.selectedFiles(),
    ]);
    return renderInvoicePdf({
      number: input.number,
      title: input.title,
      issuedOn: input.issuedOn,
      dueOn: input.dueOn,
      parties: input.parties,
      lines: input.priced.lines,
      exemptNet: input.priced.exemptNet,
      taxableNet: input.priced.taxableNet,
      vatAmount: input.priced.vatAmount,
      grossAmount: input.priced.grossAmount,
      taxNote: input.priced.taxNote,
      giroText: giro,
      vatId: input.settings.vatId,
      logoPng: await this.branding.invoiceLogoPng(),
      layout,
      letterheadFirst: letterheads.first,
      letterheadFollow: letterheads.follow,
      fontFiles,
      cancellation: input.cancellation,
      preview: input.preview,
    });
  }

  private async revert(issued: IssuedRow, practice: InvoicePractice): Promise<void> {
    await removeArchiveFiles([issued.pdfPath, issued.yamlPath]);
    await this.prisma.invoice.delete({ where: { id: issued.id } }).catch(() => undefined);
    if (issued.sessionIds.length > 0) {
      await this.prisma.sessionNote.updateMany({
        where: { id: { in: issued.sessionIds } },
        data: { billingStatus: 'unbilled', updatedAt: new Date() },
      });
    }
    const row = await this.prisma.practice.findFirst({ orderBy: { id: 'asc' } });
    if (!row) return;
    await this.prisma.practice.update({
      where: { id: row.id },
      data: {
        name: practice.name,
        street: practice.street,
        postalCode: practice.postalCode,
        city: practice.city,
        email: practice.email,
        phone: practice.phone,
      },
    });
  }

  private async auditIssue(input: {
    actor: string;
    invoiceId: number;
    number: string;
    patientId: number;
    title: string;
    gross: string;
    sent: boolean;
    sessionIds: number[];
    practiceId: number;
    beforePractice: InvoicePractice;
    practice: InvoicePractice;
  }): Promise<void> {
    await withDatabase(() =>
      this.prisma.$transaction(async (tx) => {
        await tx.auditEvent.create({
          data: {
            actor: input.actor,
            at: new Date(),
            entityType: INVOICE_ENTITY,
            entityId: String(input.invoiceId),
            before: Prisma.JsonNull,
            after: {
              number: input.number,
              patientId: String(input.patientId),
              title: input.title,
              grossAmount: input.gross,
              sent: input.sent,
            },
          },
        });
        for (const sessionId of input.sessionIds) {
          await tx.auditEvent.create({
            data: {
              actor: input.actor,
              at: new Date(),
              entityType: SESSION_ENTITY,
              entityId: String(sessionId),
              before: { billingStatus: 'unbilled', invoiceNumber: null },
              after: { billingStatus: 'billed', invoiceNumber: input.number },
            },
          });
        }
        const changed = diffRecords(
          practiceFlat(input.beforePractice),
          practiceFlat(input.practice),
        );
        if (changed) {
          await tx.auditEvent.create({
            data: {
              actor: input.actor,
              at: new Date(),
              entityType: PRACTICE_ENTITY,
              entityId: String(input.practiceId),
              before: changed.before,
              after: changed.after,
            },
          });
        }
      }),
    );
  }

  private async loadDetail(
    db: PrismaService | Prisma.TransactionClient,
    id: number,
  ): Promise<InvoiceDetail> {
    const row = await db.invoice.findUnique({
      where: { id },
      include: {
        patient: { select: { name: true, email: true } },
        lines: { orderBy: { position: 'asc' } },
        cancelsInvoice: { select: { id: true, number: true, issuedOn: true } },
        cancelledBy: {
          select: { id: true, number: true, issuedOn: true, cancellationReason: true },
        },
      },
    });
    if (!row) throw new NotFoundException('Rechnung nicht gefunden.');
    const events = await db.auditEvent.findMany({
      where: { entityType: INVOICE_ENTITY, entityId: String(id) },
      select: { at: true, after: true },
      orderBy: [{ at: 'desc' }, { id: 'desc' }],
    });
    const parties = readParties(row.parties);
    const linked = row.cancelsInvoice ?? row.cancelledBy;
    const lines: InvoiceLineRecord[] = row.lines.map((line) => ({
      id: line.id,
      position: line.position,
      text: line.text,
      textMarkdown: line.textMarkdown,
      quantity: formatQuantity(line.quantity.toFixed(6)),
      unit: line.unit,
      unitPrice: line.unitPrice.toFixed(2),
      vat: line.vat,
      lineNet: line.lineNet.toFixed(2),
      sessionNoteId: line.sessionNoteId,
      cancelledSessionNoteId: line.cancelledSessionNoteId,
      billingMode:
        line.billingMode === 'flat' || line.billingMode === 'time' ? line.billingMode : null,
      durationMinutes: line.durationMinutes,
    }));
    const exemptNet = row.exemptNet.toFixed(2);
    const taxableNet = row.taxableNet.toFixed(2);
    return {
      id: row.id,
      number: row.number,
      patientId: row.patientId,
      patientName: row.patient.name,
      title: row.title,
      issuedOn: formatDateOnly(row.issuedOn),
      dueOn: formatDateOnly(row.dueOn),
      reminderStatus: row.reminderStatus as ReminderStatus,
      paymentStatus: row.paymentStatus as PaymentStatus,
      paidOn: row.paidOn ? formatDateOnly(row.paidOn) : null,
      cancellationStatus: cancellationStatusOf(row),
      cancellationLink: linked
        ? { id: linked.id, number: linked.number, issuedOn: formatDateOnly(linked.issuedOn) }
        : null,
      cancellationReason: row.cancellationReason ?? row.cancelledBy?.cancellationReason ?? null,
      parties,
      lines,
      totals: {
        exemptNet,
        taxableNet,
        vatAmount: row.vatAmount.toFixed(2),
        grossAmount: row.grossAmount.toFixed(2),
      },
      smallBusiness: row.smallBusiness,
      taxNote: taxNote(row.smallBusiness, exemptNet !== '0.00', taxableNet !== '0.00'),
      recipientEmail: invoiceRecipient(row.patient.email),
      lastSentAt: lastSentAt(events)?.toISOString() ?? null,
      downloadPath: `/rechnung/${row.downloadToken}`,
      downloadUrl: this.downloadUrl(row.downloadToken),
    };
  }

  private downloadUrl(token: string): string {
    const path = `/rechnung/${token}`;
    return this.config.app.publicUrl ? `${this.config.app.publicUrl}${path}` : path;
  }
}

export async function fileOf(path: string, number: string): Promise<StreamableFile> {
  if (!existsSync(path)) {
    throw new NotFoundException('Die Rechnung liegt nicht als Datei vor.');
  }
  const bytes = await readFile(path);
  return new StreamableFile(bytes, {
    type: 'application/pdf',
    disposition: `attachment; filename="${number}.pdf"`,
  });
}

function assertCancellable(status: CancellationStatus | null): void {
  if (status === 'cancellation') {
    throw new UnprocessableEntityException('Eine Stornorechnung lässt sich nicht stornieren.');
  }
  if (status === 'cancelled') throw new ConflictException('Die Rechnung ist bereits storniert.');
}

function assertActive(status: CancellationStatus | null): void {
  if (status === 'cancellation') {
    throw new UnprocessableEntityException('Für eine Stornorechnung ist das nicht möglich.');
  }
  if (status === 'cancelled') {
    throw new UnprocessableEntityException('Die Rechnung ist storniert.');
  }
}

function normalizePractice(input: InvoicePractice): InvoicePractice {
  const practice = {
    name: input.name.trim(),
    street: input.street.trim(),
    postalCode: input.postalCode.trim(),
    city: input.city.trim(),
    email: input.email.trim(),
    phone: input.phone.trim(),
  };
  const problem = practiceError(practice);
  if (problem) throw new UnprocessableEntityException(problem);
  if (practice.email.length > 0 && !usablePatientEmail(practice.email)) {
    throw new UnprocessableEntityException('Die E-Mail der Praxis ist ungültig.');
  }
  if (practice.phone.length > 60) {
    throw new UnprocessableEntityException('Die Telefonnummer der Praxis ist zu lang.');
  }
  return practice;
}

function practiceOf(row: {
  name: string;
  street: string;
  postalCode: string;
  city: string;
  email: string;
  phone: string;
}): InvoicePractice {
  return {
    name: row.name,
    street: row.street,
    postalCode: row.postalCode,
    city: row.city,
    email: row.email,
    phone: row.phone,
  };
}

function emptyPractice(): InvoicePractice {
  return { name: '', street: '', postalCode: '', city: '', email: '', phone: '' };
}

function practiceFlat(practice: InvoicePractice): Record<string, string | boolean | null> {
  return { ...practice };
}

function readParties(value: Prisma.JsonValue): InvoiceParties {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new UnprocessableEntityException('Die Rechnungsparteien fehlen.');
  }
  const record = value as { practice?: InvoicePractice; patient?: InvoiceParties['patient'] };
  if (!record.practice || !record.patient) {
    throw new UnprocessableEntityException('Die Rechnungsparteien fehlen.');
  }
  return { practice: record.practice, patient: record.patient };
}

async function nextSequence(
  tx: Prisma.TransactionClient,
  year: number,
  start: number,
): Promise<number> {
  const existing = await tx.invoiceYearSequence.findUnique({ where: { year } });
  if (!existing) {
    try {
      await tx.invoiceYearSequence.create({ data: { year, lastValue: start } });
      return start;
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
        throw error;
      }
    }
  }
  const updated = await tx.invoiceYearSequence.update({
    where: { year },
    data: { lastValue: { increment: 1 } },
  });
  if (updated.lastValue >= start) return updated.lastValue;
  const raised = await tx.invoiceYearSequence.update({
    where: { year },
    data: { lastValue: start },
  });
  return raised.lastValue;
}

function berlinToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function todayYear(issuedOn: string): number {
  return Number(issuedOn.slice(0, 4));
}
