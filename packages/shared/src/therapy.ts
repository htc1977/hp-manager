export const THERAPY_TITLE_MAX = 200;
export const THERAPY_CONTENT_MAX = 20_000;

export interface TherapyPlanWrite {
  title: string;
  /** ISO-Datum JJJJ-MM-TT. */
  date: string;
  content: string;
}

export interface TherapyPlanRecord {
  id: number;
  patientId: number;
  patientName: string;
  title: string;
  date: string;
  content: string;
}

export interface TherapyPlanListItem {
  id: number;
  patientId: number;
  patientName: string;
  title: string;
  date: string;
  excerpt: string;
}

export type TherapyAuditValue = string | boolean | null;

export interface TherapyAuditChange {
  id: number;
  actor: string;
  at: string;
  before: Record<string, TherapyAuditValue> | null;
  after: Record<string, TherapyAuditValue> | null;
}

export interface TherapyPlanDetail extends TherapyPlanRecord {
  audit: TherapyAuditChange[];
}
