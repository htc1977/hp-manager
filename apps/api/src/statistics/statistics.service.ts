import { Inject, Injectable } from '@nestjs/common';
import {
  berlinParts,
  nextBerlinDay,
  startOfBerlinDay,
  todayInBerlin,
  type TodayOverview,
  type StatisticsMonth,
  type StatisticsReport,
} from '@hp/shared';
import { Prisma } from '@prisma/client';
import { ACTIVE_INVOICE } from '../invoices/invoices.service';
import { formatDateOnly } from '../patients/patient-rules';
import { withDatabase } from '../prisma/database';
import { PrismaService } from '../prisma/prisma.service';
import { defaultPrivacySettings } from '../privacy/privacy-rules';
import {
  capacityMinutes,
  daysInMonth,
  daysInYear,
  groupTreatments,
  utilizationPercent,
} from './statistics-rules';

type InvoiceRow = {
  issuedOn: Date;
  grossAmount: Prisma.Decimal;
  reminderStatus: string;
  paymentStatus: string;
};

type AppointmentRow = {
  title: string;
  status: string;
  startsAt: Date;
  endsAt: Date;
  proposedStartsAt: Date | null;
  proposedEndsAt: Date | null;
};

@Injectable()
export class StatisticsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  today(): Promise<TodayOverview> {
    return withDatabase(async () => {
      const date = todayInBerlin();
      const [rows, unbilledSessions, openTasks, openInvoices] = await Promise.all([
        this.prisma.appointment.findMany({
          where: {
            status: { in: ['confirmed', 'externally_changed'] },
            startsAt: { gte: startOfBerlinDay(date)!, lt: nextBerlinDay(date)! },
          },
          include: { patient: { select: { name: true } } },
          orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
        }),
        this.prisma.sessionNote.count({ where: { billingStatus: 'unbilled' } }),
        this.prisma.appointmentTask.count({ where: { status: 'open' } }),
        this.prisma.invoice.count({ where: { AND: [ACTIVE_INVOICE, { paymentStatus: 'open' }] } }),
      ]);
      return {
        date,
        appointments: rows.map((row) => ({
          id: row.id,
          patientId: row.patientId,
          patientName: row.patient.name,
          title: row.title,
          startsAt: row.startsAt.toISOString(),
          endsAt: row.endsAt.toISOString(),
          changed: row.status === 'externally_changed',
        })),
        unbilledSessions,
        openTasks,
        openInvoices,
      };
    });
  }

  report(year: number | null): Promise<StatisticsReport> {
    return withDatabase(async () => {
      const selected = year ?? Number(todayInBerlin().slice(0, 4));
      const [invoices, appointments, settings] = await Promise.all([
        this.prisma.invoice.findMany({
          where: ACTIVE_INVOICE,
          select: { issuedOn: true, grossAmount: true, reminderStatus: true, paymentStatus: true },
        }),
        this.prisma.appointment.findMany({
          select: {
            title: true,
            status: true,
            startsAt: true,
            endsAt: true,
            proposedStartsAt: true,
            proposedEndsAt: true,
          },
        }),
        this.prisma.privacySettings.findUnique({ where: { singleton: 1 } }),
      ]);
      const weekly =
        settings?.weeklyCapacityMinutes ?? defaultPrivacySettings().weeklyCapacityMinutes;
      return buildReport(selected, weekly, invoices, appointments);
    });
  }
}

export function buildReport(
  year: number,
  weeklyCapacityMinutes: number,
  invoices: InvoiceRow[],
  appointments: AppointmentRow[],
): StatisticsReport {
  let revenueYear = new Prisma.Decimal(0);
  let revenueTotal = new Prisma.Decimal(0);
  let openAmount = new Prisma.Decimal(0);
  let openInvoices = 0;
  const monthlyRevenue = Array.from({ length: 12 }, () => new Prisma.Decimal(0));
  const years = new Set<number>([year, Number(todayInBerlin().slice(0, 4))]);

  for (const invoice of invoices) {
    const issued = formatDateOnly(invoice.issuedOn);
    const issuedYear = Number(issued.slice(0, 4));
    const issuedMonth = Number(issued.slice(5, 7));
    years.add(issuedYear);
    revenueTotal = revenueTotal.plus(invoice.grossAmount);
    if (invoice.paymentStatus !== 'paid') {
      openInvoices += 1;
      openAmount = openAmount.plus(invoice.grossAmount);
    }
    if (issuedYear === year && issuedMonth >= 1 && issuedMonth <= 12) {
      revenueYear = revenueYear.plus(invoice.grossAmount);
      const bucket = monthlyRevenue[issuedMonth - 1];
      if (bucket) monthlyRevenue[issuedMonth - 1] = bucket.plus(invoice.grossAmount);
    }
  }

  const monthlyBooked = Array.from({ length: 12 }, () => 0);
  const titles: string[] = [];
  for (const appointment of appointments) {
    const span = effectiveSpan(appointment);
    if (!span) continue;
    const parts = berlinParts(span.start);
    years.add(parts.year);
    if (parts.year !== year) continue;
    const minutes = durationMinutes(span.start, span.end);
    const bucket = monthlyBooked[parts.month - 1];
    if (bucket !== undefined) monthlyBooked[parts.month - 1] = bucket + minutes;
    titles.push(appointment.title);
  }

  const bookedYear = monthlyBooked.reduce((sum, value) => sum + value, 0);
  const months: StatisticsMonth[] = monthlyRevenue.map((revenue, index) => {
    const month = index + 1;
    return {
      month,
      revenue: money(revenue),
      utilizationPercent: utilizationPercent(
        monthlyBooked[index] ?? 0,
        capacityMinutes(weeklyCapacityMinutes, daysInMonth(year, month)),
      ),
    };
  });

  return {
    year,
    years: [...years].sort((left, right) => right - left),
    revenueYear: money(revenueYear),
    revenueTotal: money(revenueTotal),
    openInvoices,
    openAmount: money(openAmount),
    utilizationPercent: utilizationPercent(
      bookedYear,
      capacityMinutes(weeklyCapacityMinutes, daysInYear(year)),
    ),
    weeklyCapacityMinutes,
    months,
    treatments: groupTreatments(titles),
  };
}

function effectiveSpan(row: AppointmentRow): { start: Date; end: Date } | null {
  if (row.status === 'externally_deleted' || row.status === 'cancelled') return null;
  if (row.status === 'externally_changed' && row.proposedStartsAt && row.proposedEndsAt) {
    return { start: row.proposedStartsAt, end: row.proposedEndsAt };
  }
  return { start: row.startsAt, end: row.endsAt };
}

function durationMinutes(start: Date, end: Date): number {
  const minutes = Math.round((end.getTime() - start.getTime()) / 60000);
  return minutes > 0 ? minutes : 0;
}

function money(value: Prisma.Decimal): string {
  return value.toFixed(2);
}
