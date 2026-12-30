export const TASKS_CHANGED = 'hp-tasks-changed';
export const TASKS_PATH = '/aufgaben';
export const TASKS_TITLE = 'Kalenderkonflikte';

/** Meldet der Hülle, dass sich die Zahl offener Kalenderkonflikte geändert haben kann. */
export function publishTasksChanged(count?: number): void {
  window.dispatchEvent(new CustomEvent<number | undefined>(TASKS_CHANGED, { detail: count }));
}

export function tasksLabel(count: number): string {
  return count > 0 ? `${TASKS_TITLE}, ${count} offen` : TASKS_TITLE;
}

export function openTasksText(count: number): string {
  return count === 1 ? '1 offener Kalenderkonflikt' : `${count} offene Kalenderkonflikte`;
}

export function badgeText(count: number): string {
  return count > 99 ? '99+' : String(count);
}
