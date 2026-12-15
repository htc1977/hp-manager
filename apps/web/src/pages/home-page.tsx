import { Link } from 'react-router';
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
      <p>
        <Link className="text-link" to="/termine">
          Termine
        </Link>
        {' · '}
        <Link className="text-link" to="/sitzungen">
          Nicht abgerechnete Sitzungen
        </Link>
        {' · '}
        <Link className="text-link" to="/rechnungen">
          Rechnungen
        </Link>
      </p>
      <h2>Offene Aufgaben</h2>
      <TaskList limit={5} />
    </section>
  );
}
