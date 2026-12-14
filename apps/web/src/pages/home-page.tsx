import { Link } from 'react-router';
import { useAuth } from '../auth/auth-context';

export function HomePage() {
  const { user } = useAuth();
  return (
    <section className="page">
      <h1>Übersicht</h1>
      <p className="lead">Guten Tag{user ? `, ${user.displayName}` : ''}.</p>
      <p>
        <Link className="text-link" to="/sitzungen">
          Nicht abgerechnete Sitzungen
        </Link>
      </p>
      <p className="muted">Termine und Belege folgen in den nächsten Ausbaustufen.</p>
    </section>
  );
}
