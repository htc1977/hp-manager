import { STATISTICS_TREATMENT_LIMIT, type TreatmentCount } from '@hp/shared';

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function daysInYear(year: number): number {
  let days = 0;
  for (let month = 1; month <= 12; month += 1) days += daysInMonth(year, month);
  return days;
}

/** Minuten der Wochenkapazität, anteilig auf die Tage des Zeitraums. */
export function capacityMinutes(weeklyCapacityMinutes: number, days: number): number {
  if (weeklyCapacityMinutes <= 0 || days <= 0) return 0;
  return (weeklyCapacityMinutes * days) / 7;
}

/** Prozent mit einer Nachkommastelle. Ohne Minuten ist der Wert 0. */
export function utilizationPercent(bookedMinutes: number, capacity: number): number {
  if (bookedMinutes <= 0 || capacity <= 0) return 0;
  return Math.round((bookedMinutes / capacity) * 1000) / 10;
}

/** Titel ohne Groß- und Kleinschreibung. Die häufigsten zuerst, bei Gleichstand der Titel. */
export function groupTreatments(
  titles: string[],
  limit = STATISTICS_TREATMENT_LIMIT,
): TreatmentCount[] {
  const groups = new Map<string, TreatmentCount>();
  for (const raw of titles) {
    const title = raw.trim();
    if (title.length === 0) continue;
    const key = title.toLocaleLowerCase('de-DE');
    const current = groups.get(key);
    if (current) current.count += 1;
    else groups.set(key, { title, count: 1 });
  }
  return [...groups.values()]
    .sort((left, right) => right.count - left.count || left.title.localeCompare(right.title, 'de'))
    .slice(0, limit);
}
