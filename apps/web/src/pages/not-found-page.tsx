import { Link } from 'react-router';
import { NOT_FOUND_TITLE } from '../layout/navigation';

export function NotFoundPage() {
  return (
    <section className="page">
      <header className="page-head">
        <h1>{NOT_FOUND_TITLE}</h1>
      </header>
      <div className="panel stack">
        <h2>Diese Adresse gibt es nicht</h2>
        <p>Die Adresse ist falsch geschrieben oder die Seite wurde verschoben.</p>
        <div className="form-actions">
          <Link className="button" to="/">
            Zurück zur Übersicht
          </Link>
        </div>
      </div>
    </section>
  );
}
