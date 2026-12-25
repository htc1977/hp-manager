import { Inject, Injectable, UnprocessableEntityException } from '@nestjs/common';
import type { InvoicePractice, PracticeRecord } from '@hp/shared';
import { Prisma } from '@prisma/client';
import { diffRecords } from '../audit/record';
import { practiceError } from '../invoices/invoice-rules';
import { usablePatientEmail } from '../portal/portal-mail';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PracticeService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  read(): Promise<PracticeRecord> {
    return withDatabase(async () => {
      const row = await this.prisma.practice.findFirst({ orderBy: { id: 'asc' } });
      return row ? toRecord(row) : empty();
    });
  }

  save(input: InvoicePractice, actor: string): Promise<PracticeRecord> {
    const next = normalize(input);
    return withDatabase(async () => {
      const current = await this.prisma.practice.findFirst({ orderBy: { id: 'asc' } });
      if (!current) throw new UnprocessableEntityException('Die Praxis fehlt.');
      const before = toRecord(current);
      if (JSON.stringify(before) === JSON.stringify(next)) return before;
      const saved = await this.prisma.$transaction(async (tx) => {
        const row = await tx.practice.update({
          where: { id: current.id },
          data: next,
        });
        const changed = diffRecords(flat(before), flat(next));
        if (changed) {
          await tx.auditEvent.create({
            data: {
              actor,
              at: new Date(),
              entityType: 'practice',
              entityId: String(current.id),
              before: changed.before,
              after: changed.after,
            },
          });
        }
        return row;
      });
      return toRecord(saved);
    });
  }
}

function normalize(input: InvoicePractice): PracticeRecord {
  const next = {
    name: input.name.trim(),
    street: input.street.trim(),
    postalCode: input.postalCode.trim(),
    city: input.city.trim(),
    email: input.email.trim(),
    phone: input.phone.trim(),
  };
  const problem = practiceError(next);
  if (problem) throw new UnprocessableEntityException(problem);
  if (next.email.length > 0 && !usablePatientEmail(next.email)) {
    throw new UnprocessableEntityException('Die E-Mail der Praxis ist ungültig.');
  }
  if (next.phone.length > 60) {
    throw new UnprocessableEntityException('Die Telefonnummer der Praxis ist zu lang.');
  }
  return next;
}

function toRecord(row: PracticeRecord): PracticeRecord {
  return {
    name: row.name,
    street: row.street,
    postalCode: row.postalCode,
    city: row.city,
    email: row.email,
    phone: row.phone,
  };
}

function empty(): PracticeRecord {
  return { name: '', street: '', postalCode: '', city: '', email: '', phone: '' };
}

function flat(practice: PracticeRecord): Record<string, string | boolean | null> {
  return { ...practice };
}

void Prisma;
