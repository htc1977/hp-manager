import { CREATE_LABELS } from '../components/labels';
import { canIssueInvoices, type TodayOverview } from '@hp/shared';
import { TASKS_PATH } from '../appointments/task-count';

export function homeActions(role: string | undefined): { label: string; to: string }[] {
  const actions: { label: string; to: string }[] = [
    { label: CREATE_LABELS.appointment, to: '/termine/neu' },
    { label: CREATE_LABELS.patient, to: '/patienten/neu' },
  ];
  if (role && canIssueInvoices(role)) {
    actions.push({ label: CREATE_LABELS.invoice, to: '/rechnungen/neu' });
  }
  return actions;
}

export function openPoints(
  day: Pick<TodayOverview, 'unbilledSessions' | 'openTasks' | 'openInvoices'>,
): { label: string; count: number; to: string }[] {
  return [
    {
      label: 'Nicht abgerechnete Sitzungen',
      count: day.unbilledSessions,
      to: '/sitzungen?billing=unbilled',
    },
    { label: 'Offene Kalenderkonflikte', count: day.openTasks, to: TASKS_PATH },
    { label: 'Offene Rechnungen', count: day.openInvoices, to: '/rechnungen?payment=open' },
  ];
}

/** Runde Skala mit zwei bis vier Schritten. Ohne Werte gibt es keine Skala. */
export function chartScale(values: readonly number[]): { max: number; ticks: number[] } {
  const highest = Math.max(0, ...values);
  if (!(highest > 0)) return { max: 1, ticks: [] };
  const raw = highest / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5].find((factor) => factor * magnitude >= raw) ?? 10) * magnitude;
  const steps = Math.max(1, Math.ceil(highest / step - 1e-9));
  const ticks = Array.from({ length: steps + 1 }, (_, index) =>
    Number((index * step).toPrecision(12)),
  );
  return { max: ticks[steps] ?? highest, ticks };
}
