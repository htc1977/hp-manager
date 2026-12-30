export const STATISTICS_TREATMENT_LIMIT = 8;

export interface StatisticsMonth {
  month: number;
  revenue: string;
  utilizationPercent: number;
}

export interface TreatmentCount {
  title: string;
  count: number;
}

export interface StatisticsReport {
  year: number;
  years: number[];
  revenueYear: string;
  revenueTotal: string;
  openInvoices: number;
  openAmount: string;
  utilizationPercent: number;
  weeklyCapacityMinutes: number;
  months: StatisticsMonth[];
  treatments: TreatmentCount[];
}

export interface TodayAppointment {
  id: number;
  patientId: number;
  patientName: string;
  title: string;
  startsAt: string;
  endsAt: string;
  /** Extern geändert, die Entscheidung steht aus. */
  changed: boolean;
}

/** Tagesbereich der Startseite. */
export interface TodayOverview {
  /** Heutiger Kalendertag in Europe/Berlin. */
  date: string;
  appointments: TodayAppointment[];
  unbilledSessions: number;
  openTasks: number;
  openInvoices: number;
}
