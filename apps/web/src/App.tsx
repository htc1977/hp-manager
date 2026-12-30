import { canAdminister, type AppIconInfo } from '@hp/shared';
import { useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router';
import { api } from './api';
import { useAuth } from './auth/auth-context';
import { loginPath } from './auth/return-path';
import { AppointmentSettingsPage } from './administration/AppointmentSettingsPage';
import { BrandingPage } from './administration/BrandingPage';
import { DocumentLetterheadPage } from './administration/DocumentLetterheadPage';
import { FontsPage } from './administration/FontsPage';
import { CaldavPage } from './administration/CaldavPage';
import { applyAppIcon } from './layout/app-icon';
import { MailTemplatePage } from './templates/MailTemplatePage';
import { MailDebugPage } from './administration/MailDebugPage';
import { PracticePage } from './administration/PracticePage';
import { SmtpPage } from './administration/SmtpPage';
import { AppointmentDetailPage } from './appointments/AppointmentDetailPage';
import { AppointmentFormPage } from './appointments/AppointmentFormPage';
import { AppointmentListPage } from './appointments/AppointmentListPage';
import { TaskListPage } from './appointments/TaskListPage';
import { ModalProvider } from './layout/Modal';
import { Shell } from './layout/shell';
import { ForgotPasswordPage } from './pages/forgot-password-page';
import { HomePage } from './pages/home-page';
import { LoginPage } from './pages/login-page';
import { documentTitle } from './layout/navigation';
import { useBranding } from './layout/branding';
import { NotFoundPage } from './pages/not-found-page';
import { ProfilePage } from './pages/profile-page';
import { ResetPasswordPage } from './pages/reset-password-page';
import { PatientDetailPage } from './patients/PatientDetailPage';
import { DocumentViewPage } from './patients/DocumentViewPage';
import { PatientFormPage } from './patients/PatientFormPage';
import { PatientListPage } from './patients/PatientListPage';
import { SessionDetailPage } from './sessions/SessionDetailPage';
import { SessionFormPage } from './sessions/SessionFormPage';
import { SessionListPage } from './sessions/SessionListPage';
import { AnamnesisDetailPage } from './anamnesis/AnamnesisDetailPage';
import { AnamnesisFormPage } from './anamnesis/AnamnesisFormPage';
import { TemplateFormPage } from './anamnesis/TemplateFormPage';
import { TemplateListPage } from './anamnesis/TemplateListPage';
import { DocumentTemplateFormPage } from './templates/TemplateFormPage';
import { TemplateListPage as DocumentTemplateListPage } from './templates/TemplateListPage';
import { TherapyDetailPage } from './therapy/TherapyDetailPage';
import { TherapyFormPage } from './therapy/TherapyFormPage';
import { PortalAnamnesisPage } from './portal/PortalAnamnesisPage';
import { PortalDocumentPage } from './portal/PortalDocumentPage';
import { PortalHomePage } from './portal/PortalHomePage';
import { PortalInvitePage } from './portal/PortalInvitePage';
import { PortalLegalPage } from './portal/PortalLegalPage';
import { PortalUnknownPage } from './portal/PortalChrome';
import { PortalLoginPage } from './portal/PortalLoginPage';
import { PortalShell } from './portal/PortalShell';
import { InvoiceDetailPage } from './invoices/InvoiceDetailPage';
import { InvoiceDownloadPage } from './invoices/InvoiceDownloadPage';
import { InvoiceFormPage } from './invoices/InvoiceFormPage';
import { InvoiceListPage } from './invoices/InvoiceListPage';
import { InvoiceSettingsPage } from './invoices/InvoiceSettingsPage';
import { PrivacyPage } from './privacy/PrivacyPage';
import { UserAdminPage } from './users/UserAdminPage';

export function App() {
  const { pathname } = useLocation();
  const { appTitle } = useBranding();
  useEffect(() => {
    document.title = documentTitle(pathname, appTitle);
  }, [pathname, appTitle]);

  useEffect(() => {
    api<AppIconInfo>('/api/branding/icon-info')
      .then((info) => applyAppIcon(info))
      .catch(() => undefined);
  }, []);

  return (
    <Routes>
      <Route path="/rechnung/:token" element={<InvoiceDownloadPage />} />
      <Route path="/portal/anmelden" element={<PortalLoginPage />} />
      <Route path="/portal/einladung" element={<PortalInvitePage />} />
      <Route path="/portal/impressum" element={<PortalLegalPage kind="impressum" />} />
      <Route path="/portal/datenschutz" element={<PortalLegalPage kind="datenschutz" />} />
      <Route path="/portal/einladung/*" element={<PortalInvitePage />} />
      <Route path="/portal" element={<PortalShell />}>
        <Route index element={<PortalHomePage />} />
        <Route path="dokumente/:id" element={<PortalDocumentPage />} />
        <Route path="anamnesen/:id" element={<PortalAnamnesisPage />} />
      </Route>
      <Route path="/portal/*" element={<PortalUnknownPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/passwort-vergessen" element={<ForgotPasswordPage />} />
      <Route path="/passwort-zuruecksetzen" element={<ResetPasswordPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<StaffShell />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/profil" element={<ProfilePage />} />
          <Route path="/patienten" element={<PatientListPage />} />
          <Route path="/patienten/neu" element={<PatientFormPage />} />
          <Route path="/patienten/:id/sitzungen/neu" element={<SessionFormPage />} />
          <Route path="/patienten/:id/sitzungen/:sessionId" element={<SessionDetailPage />} />
          <Route path="/patienten/:id/anamnesen/neu" element={<AnamnesisFormPage />} />
          <Route path="/patienten/:id/anamnesen/:anamnesisId" element={<AnamnesisDetailPage />} />
          <Route path="/patienten/:id/therapieplaene/neu" element={<TherapyFormPage />} />
          <Route path="/patienten/:id/therapieplaene/:planId" element={<TherapyDetailPage />} />
          <Route path="/patienten/:id/dokumente/:documentId" element={<DocumentViewPage />} />
          <Route path="/patienten/:id" element={<PatientDetailPage />} />
          <Route path="/sitzungen" element={<SessionListPage />} />
          <Route path="/termine" element={<AppointmentListPage />} />
          <Route path="/termine/neu" element={<AppointmentFormPage />} />
          <Route path="/termine/:id" element={<AppointmentDetailPage />} />
          <Route path="/aufgaben" element={<TaskListPage />} />
          <Route
            path="/datenschutz"
            element={<Navigate to="/administration/datenschutz" replace />}
          />
          <Route path="/administration/datenschutz" element={<PrivacyPage />} />
          <Route
            path="/administration/rechnungslayout"
            element={<Navigate to="/administration/briefpapier?art=rechnung" replace />}
          />
          <Route path="/rechnungen" element={<InvoiceListPage />} />
          <Route path="/rechnungen/neu" element={<InvoiceFormPage />} />
          <Route path="/rechnungen/:id" element={<InvoiceDetailPage />} />
          <Route element={<RequireAdmin />}>
            <Route path="/administration/erscheinungsbild" element={<BrandingPage />} />
            <Route path="/administration/benutzer" element={<UserAdminPage />} />
            <Route path="/administration/vorlagen" element={<DocumentTemplateListPage />} />
            <Route path="/administration/vorlagen/neu" element={<DocumentTemplateFormPage />} />
            <Route path="/administration/vorlagen/e-mail/:kind" element={<MailTemplatePage />} />
            <Route
              path="/administration/vorlagen/:templateId"
              element={<DocumentTemplateFormPage />}
            />
            <Route path="/administration/anamnese-vorlagen" element={<TemplateListPage />} />
            <Route path="/administration/anamnese-vorlagen/neu" element={<TemplateFormPage />} />
            <Route
              path="/administration/anamnese-vorlagen/:templateId"
              element={<TemplateFormPage />}
            />
            <Route path="/administration/praxis" element={<PracticePage />} />
            <Route path="/administration/smtp" element={<SmtpPage />} />
            <Route path="/administration/kalender" element={<CaldavPage />} />
            <Route path="/administration/termine" element={<AppointmentSettingsPage />} />
            <Route path="/administration/rechnung" element={<InvoiceSettingsPage />} />
            <Route path="/administration/briefpapier" element={<DocumentLetterheadPage />} />
            <Route path="/administration/briefpapier/schriften" element={<FontsPage />} />
            <Route path="/administration/versand-debug" element={<MailDebugPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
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
  const { status, user, signedOut } = useAuth();
  const location = useLocation();
  if (status === 'loading') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-paper px-4">
        <p>Anmeldung wird geprüft …</p>
      </main>
    );
  }
  if (!user) {
    return <Navigate to={signedOut ? '/login' : loginPath(location)} replace />;
  }
  return <Outlet />;
}

function RequireAdmin() {
  const { user } = useAuth();
  if (!user || !canAdminister(user.role)) {
    return <Navigate to="/" replace />;
  }
  return <Outlet />;
}
