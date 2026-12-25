import { Link } from 'react-router';
import { useBranding } from '../layout/branding';
import { PortalChrome } from './PortalChrome';

export function PortalLegalPage({ kind }: { kind: 'impressum' | 'datenschutz' }) {
  const branding = useBranding();
  const name = branding.practiceName.trim() || branding.appTitle;
  const place = [branding.practicePostalCode, branding.practiceCity].filter(Boolean).join(' ');
  return (
    <PortalChrome>
      <section className="page">
        <p className="crumb">
          <Link to="/portal">Patientenportal</Link>
        </p>
        <h1>{kind === 'impressum' ? 'Impressum' : 'Datenschutz'}</h1>
        {kind === 'impressum' ? (
          <>
            <p>Angaben zur Praxis, soweit sie hinterlegt sind.</p>
            <p>{name}</p>
            {branding.practiceStreet.trim() ? <p>{branding.practiceStreet}</p> : null}
            {place ? <p>{place}</p> : null}
            {branding.practicePhone.trim() ? <p>Telefon {branding.practicePhone}</p> : null}
            {branding.practiceEmail.trim() ? <p>{branding.practiceEmail}</p> : null}
          </>
        ) : (
          <>
            <p>
              Das Patientenportal zeigt Ihnen eigene Termine, Rechnungen, freigegebene Dokumente und
              zugewiesene Anamnesen. Die Anmeldung erfolgt mit einem Einmalcode an Ihre
              E-Mail-Adresse.
            </p>
            <p>
              Verantwortliche Stelle ist {name}
              {branding.practiceEmail.trim() ? `, erreichbar unter ${branding.practiceEmail}` : ''}.
              Bei Fragen zu Ihren Daten wenden Sie sich an die Praxis.
            </p>
          </>
        )}
      </section>
    </PortalChrome>
  );
}
