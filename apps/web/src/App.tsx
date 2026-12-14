import { ADMINISTRATOR_ROLE } from '@onex/shared';
import { Navigate, Outlet, Route, Routes } from 'react-router';
import { useAuth } from './auth/auth-context';
import { MailDebugPage } from './administration/MailDebugPage';
import { SmtpPage } from './administration/SmtpPage';
import { ModalProvider } from './layout/Modal';
import { Shell } from './layout/shell';
import { ForgotPasswordPage } from './pages/forgot-password-page';
import { HomePage } from './pages/home-page';
import { LoginPage } from './pages/login-page';
import { ResetPasswordPage } from './pages/reset-password-page';
import { UserAdminPage } from './users/UserAdminPage';

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/passwort-vergessen" element={<ForgotPasswordPage />} />
      <Route path="/passwort-zuruecksetzen" element={<ResetPasswordPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<StaffShell />}>
          <Route path="/" element={<HomePage />} />
          <Route element={<RequireAdmin />}>
            <Route path="/administration/benutzer" element={<UserAdminPage />} />
            <Route path="/administration/smtp" element={<SmtpPage />} />
            <Route path="/administration/versand-debug" element={<MailDebugPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Route>
    </Routes>
  );
}

function StaffShell() {
  return (
    <ModalProvider>
      <Shell />
    </ModalProvider>
  );
}

function RequireAuth() {
  const { status, user } = useAuth();
  if (status === 'loading') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-paper px-4">
        <p>Anmeldung wird geprüft …</p>
      </main>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <Outlet />;
}

function RequireAdmin() {
  const { user } = useAuth();
  if (user?.role !== ADMINISTRATOR_ROLE) {
    return <Navigate to="/" replace />;
  }
  return <Outlet />;
}
