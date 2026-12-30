import type { PracticeRecord } from '@hp/shared';

export function practiceUnkept(practice: PracticeRecord | null): boolean {
  if (!practice) return true;
  const name = practice.name.trim();
  return name.length === 0 || name === 'Praxis' || !practice.street.trim() || !practice.city.trim();
}
