import { Inject, Injectable, UnprocessableEntityException } from '@nestjs/common';
import {
  DEFAULT_INVOICE_NUMBER_PATTERN,
  DEFAULT_INVOICE_NUMBER_START,
  invoiceNumberPatternError,
  invoiceNumberStartError,
  type InvoiceSettings,
} from '@hp/shared';
import { Prisma } from '@prisma/client';
import { FontsService } from '../admin/fonts.service';
import { diffRecords } from '../audit/record';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import { bicError, ibanError } from './invoice-rules';

const DEFAULTS: InvoiceSettings = {
  smallBusiness: false,
  allowPositionVat: true,
  zugferdEnabled: false,
  paymentTermDays: 14,
  accountHolder: '',
  iban: '',
  bic: '',
  vatId: '',
  numberPattern: DEFAULT_INVOICE_NUMBER_PATTERN,
  numberStart: DEFAULT_INVOICE_NUMBER_START,
  fontId: null,
};

export type InvoiceSettingsWrite = Omit<
  InvoiceSettings,
  'numberPattern' | 'numberStart' | 'fontId'
> &
  Partial<Pick<InvoiceSettings, 'numberPattern' | 'numberStart' | 'fontId'>>;

@Injectable()
export class InvoiceSettingsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(FontsService) private readonly fonts: FontsService,
  ) {}

  read(): Promise<InvoiceSettings> {
    return withDatabase(async () => {
      const row = await this.prisma.invoiceSettings.findUnique({ where: { singleton: 1 } });
      return row ? toSettings(row) : DEFAULTS;
    });
  }

  save(input: InvoiceSettingsWrite, actor: string): Promise<InvoiceSettings> {
    return withDatabase(async () => {
      const current = await this.prisma.invoiceSettings.findUnique({ where: { singleton: 1 } });
      const before = current ? toSettings(current) : null;
      const next = normalize({
        ...input,
        numberPattern: input.numberPattern ?? before?.numberPattern ?? DEFAULTS.numberPattern,
        numberStart: input.numberStart ?? before?.numberStart ?? DEFAULTS.numberStart,
        fontId: input.fontId !== undefined ? input.fontId : (before?.fontId ?? null),
      });
      await this.fonts.requireFont(next.fontId);
      if (before && same(before, next)) return before;
      await this.prisma.$transaction(async (tx) => {
        await tx.invoiceSettings.upsert({
          where: { singleton: 1 },
          create: { singleton: 1, ...dataOf(next) },
          update: dataOf(next),
        });
        const changed = diffRecords(flat(before ?? DEFAULTS), flat(next));
        if (changed) {
          await tx.auditEvent.create({
            data: {
              actor,
              at: new Date(),
              entityType: 'invoice_settings',
              entityId: '1',
              before: before ? changed.before : Prisma.JsonNull,
              after: changed.after,
            },
          });
        }
      });
      return next;
    });
  }
}

export function normalize(input: InvoiceSettings): InvoiceSettings {
  if (
    !Number.isInteger(input.paymentTermDays) ||
    input.paymentTermDays < 0 ||
    input.paymentTermDays > 365
  ) {
    throw new UnprocessableEntityException('Das Zahlungsziel liegt zwischen 0 und 365 Tagen.');
  }
  const iban = input.iban.replace(/\s+/g, '').toUpperCase();
  const ibanProblem = ibanError(iban);
  if (ibanProblem) throw new UnprocessableEntityException(ibanProblem);
  const bic = input.bic.replace(/\s+/g, '').toUpperCase();
  const bicProblem = bicError(bic);
  if (bicProblem) throw new UnprocessableEntityException(bicProblem);
  const accountHolder = input.accountHolder.trim();
  if (accountHolder.length > 200) {
    throw new UnprocessableEntityException('Der Kontoinhaber ist zu lang.');
  }
  const vatId = input.vatId.replace(/\s+/g, '').toUpperCase();
  if (vatId.length > 20 || (vatId.length > 0 && !/^[A-Z]{2}[A-Z0-9+*]{2,18}$/.test(vatId))) {
    throw new UnprocessableEntityException('Die USt-IdNr. ist ungültig.');
  }
  const numberPattern = input.numberPattern.trim();
  const patternProblem = invoiceNumberPatternError(numberPattern);
  if (patternProblem) throw new UnprocessableEntityException(patternProblem);
  const startProblem = invoiceNumberStartError(input.numberStart);
  if (startProblem) throw new UnprocessableEntityException(startProblem);
  const fontId = input.fontId;
  if (fontId !== null && (!Number.isInteger(fontId) || fontId < 1)) {
    throw new UnprocessableEntityException('Die Schriftart ist ungültig.');
  }
  return {
    smallBusiness: input.smallBusiness,
    allowPositionVat: input.smallBusiness ? false : input.allowPositionVat,
    zugferdEnabled: input.zugferdEnabled,
    paymentTermDays: input.paymentTermDays,
    accountHolder,
    iban,
    bic,
    vatId,
    numberPattern,
    numberStart: input.numberStart,
    fontId,
  };
}

function toSettings(row: {
  smallBusiness: boolean;
  allowPositionVat: boolean;
  zugferdEnabled: boolean;
  paymentTermDays: number;
  accountHolder: string;
  iban: string;
  bic: string;
  vatId: string;
  numberPattern: string;
  numberStart: number;
  fontId: number | null;
}): InvoiceSettings {
  return {
    smallBusiness: row.smallBusiness,
    allowPositionVat: row.smallBusiness ? false : row.allowPositionVat,
    zugferdEnabled: row.zugferdEnabled,
    paymentTermDays: row.paymentTermDays,
    accountHolder: row.accountHolder,
    iban: row.iban,
    bic: row.bic,
    vatId: row.vatId,
    numberPattern: row.numberPattern || DEFAULT_INVOICE_NUMBER_PATTERN,
    numberStart: row.numberStart || DEFAULT_INVOICE_NUMBER_START,
    fontId: row.fontId,
  };
}

function dataOf(settings: InvoiceSettings) {
  return {
    smallBusiness: settings.smallBusiness,
    allowPositionVat: settings.allowPositionVat,
    zugferdEnabled: settings.zugferdEnabled,
    paymentTermDays: settings.paymentTermDays,
    accountHolder: settings.accountHolder,
    iban: settings.iban,
    bic: settings.bic,
    vatId: settings.vatId,
    numberPattern: settings.numberPattern,
    numberStart: settings.numberStart,
    fontId: settings.fontId,
  };
}

function flat(settings: InvoiceSettings): Record<string, string | boolean | null> {
  return {
    smallBusiness: settings.smallBusiness,
    allowPositionVat: settings.allowPositionVat,
    zugferdEnabled: settings.zugferdEnabled,
    paymentTermDays: String(settings.paymentTermDays),
    accountHolder: settings.accountHolder,
    iban: settings.iban,
    bic: settings.bic,
    vatId: settings.vatId,
    numberPattern: settings.numberPattern,
    numberStart: String(settings.numberStart),
    fontId: settings.fontId === null ? null : String(settings.fontId),
  };
}

function same(left: InvoiceSettings, right: InvoiceSettings): boolean {
  return JSON.stringify(flat(left)) === JSON.stringify(flat(right));
}
