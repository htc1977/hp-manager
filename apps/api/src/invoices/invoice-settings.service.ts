import { Inject, Injectable, UnprocessableEntityException } from '@nestjs/common';
import type { InvoiceSettings } from '@hp/shared';
import { Prisma } from '@prisma/client';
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
};

@Injectable()
export class InvoiceSettingsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  read(): Promise<InvoiceSettings> {
    return withDatabase(async () => {
      const row = await this.prisma.invoiceSettings.findUnique({ where: { singleton: 1 } });
      return row ? toSettings(row) : DEFAULTS;
    });
  }

  save(input: InvoiceSettings, actor: string): Promise<InvoiceSettings> {
    const next = normalize(input);
    return withDatabase(async () => {
      const current = await this.prisma.invoiceSettings.findUnique({ where: { singleton: 1 } });
      const before = current ? toSettings(current) : null;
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
  return {
    smallBusiness: input.smallBusiness,
    allowPositionVat: input.smallBusiness ? false : input.allowPositionVat,
    zugferdEnabled: input.zugferdEnabled,
    paymentTermDays: input.paymentTermDays,
    accountHolder,
    iban,
    bic,
    vatId,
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
  };
}

function same(left: InvoiceSettings, right: InvoiceSettings): boolean {
  return JSON.stringify(flat(left)) === JSON.stringify(flat(right));
}
