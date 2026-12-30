import { useState } from 'react';
import { TaskList } from './TaskList';
import { TASKS_TITLE, openTasksText } from './task-count';

export function TaskListPage() {
  const [count, setCount] = useState<number | null>(null);
  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>{TASKS_TITLE}</h1>
          <p className="muted">
            {count ? `${openTasksText(count)}. ` : ''}Externe Änderungen am Kalender warten hier auf
            eine Entscheidung.
          </p>
        </div>
      </header>
      <TaskList onCount={setCount} />
    </section>
  );
}
