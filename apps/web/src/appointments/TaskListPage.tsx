import { TaskList } from './TaskList';

export function TaskListPage() {
  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>Aufgaben</h1>
          <p className="muted">Externe Änderungen am Kalender warten hier auf eine Entscheidung.</p>
        </div>
      </header>
      <TaskList />
    </section>
  );
}
