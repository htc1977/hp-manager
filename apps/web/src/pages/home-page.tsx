import { Link } from 'react-router';
import { useAuth } from '../auth/auth-context';
import { Dashboard } from '../statistics/Dashboard';
import { homeActions } from '../statistics/dashboard-state';
import { TodayPanel } from '../statistics/TodayPanel';
import { PageHead } from '../components/page-layout';

export function HomePage() {
  const { user } = useAuth();
  return (
    <section className="page">
      <PageHead
        title="Übersicht"
        subtitle={`Guten Tag${user ? `, ${user.displayName}` : ''}.`}
        actions={
          <div className="head-actions" role="group" aria-label="Schnellaktionen">
            {homeActions(user?.role).map((action, index) => (
              <Link
                key={action.to}
                className={index === 0 ? 'button' : 'button ghost'}
                to={action.to}
              >
                {action.label}
              </Link>
            ))}
          </div>
        }
      />
      <div className="sections">
        <TodayPanel />
        <Dashboard />
      </div>
    </section>
  );
}
