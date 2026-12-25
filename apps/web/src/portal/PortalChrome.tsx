import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { logoSrc, useBranding } from '../layout/branding';

export const PORTAL_LOGIN_EMAIL_KEY = 'hp.portal.loginEmail';

export function PortalChrome({ children, card = false }: { children: ReactNode; card?: boolean }) {
  const branding = useBranding();
  const logo = logoSrc(branding);
  const name = branding.practiceName.trim() || branding.appTitle;
  return (
    <main className="portal-shell">
      <header className="portal-brand">
        {logo ? <img src={logo} alt="" /> : null}
        <p>{name}</p>
      </header>
      <div className={card ? 'portal-card-wrap' : 'page'}>{children}</div>
      <PortalFooter />
    </main>
  );
}

export function PortalFooter() {
  const branding = useBranding();
  const name = branding.practiceName.trim() || branding.appTitle;
  const place = [branding.practicePostalCode, branding.practiceCity].filter(Boolean).join(' ');
  return (
    <footer className="portal-footer">
      <p>{name}</p>
      {branding.practiceStreet.trim() ? <p>{branding.practiceStreet}</p> : null}
      {place ? <p>{place}</p> : null}
      {branding.practicePhone.trim() ? <p>Telefon {branding.practicePhone}</p> : null}
      {branding.practiceEmail.trim() ? (
        <p>
          <a href={`mailto:${branding.practiceEmail}`}>{branding.practiceEmail}</a>
        </p>
      ) : null}
      <p className="portal-legal">
        <Link to="/portal/impressum">Impressum</Link>
        <Link to="/portal/datenschutz">Datenschutz</Link>
      </p>
    </footer>
  );
}

export function PortalUnknownPage() {
  return (
    <PortalChrome card>
      <section className="portal-auth-card">
        <h1>Patientenportal</h1>
        <PortalInvalidLink />
      </section>
    </PortalChrome>
  );
}

export function PortalInvalidLink() {
  return (
    <>
      <p className="banner error">Der Link ist ungültig oder abgelaufen.</p>
      <p>
        Links gelten nur einmal. Wenn Ihr Zugang schon eingerichtet ist, melden Sie sich mit Ihrer
        E-Mail-Adresse an. Sonst wenden Sie sich bitte an die Praxis.
      </p>
      <p className="portal-links">
        <Link className="button" to="/portal/anmelden">
          Mit E-Mail-Adresse anmelden
        </Link>
      </p>
    </>
  );
}
