import { TaskList } from '../appointments/TaskList';
import { useAuth } from '../auth/auth-context';
import { Dashboard } from '../statistics/Dashboard';

export function HomePage() {
  const { user } = useAuth();
  return (
    <section className="page">
      <h1>Übersicht</h1>
      <p className="lead">Guten Tag{user ? `, ${user.displayName}` : ''}.</p>
      <Dashboard />
      <h2>Offene Kalenderkonflikte</h2>
      <TaskList limit={5} />
    </section>
  );
}
