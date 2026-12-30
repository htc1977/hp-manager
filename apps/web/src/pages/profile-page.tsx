import {
  STAFF_OTP_EMAIL,
  STAFF_OTP_TOTP,
  type StaffOtpSetup,
  type StaffOtpStatus,
} from '@hp/shared';
import { useEffect, useState, type FormEvent } from 'react';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { PasswordForm } from '../users/PasswordForm';
import { FieldLabel, ValidatedForm } from '../components/validated-form';

export function ProfilePage() {
  const [status, setStatus] = useState<StaffOtpStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [setup, setSetup] = useState<StaffOtpSetup | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);

  async function reload() {
    const next = await api<StaffOtpStatus>('/api/auth/otp');
    setStatus(next);
  }

  useEffect(() => {
    reload().catch((caught: unknown) => {
      setError(
        caught instanceof ApiError ? caught.message : 'Das Profil konnte nicht geladen werden.',
      );
    });
  }, []);

  useEffect(() => {
    if (!setup?.otpauthUrl) {
      setQr(null);
      return;
    }
    let alive = true;
    QRCode.toDataURL(setup.otpauthUrl, { errorCorrectionLevel: 'M', margin: 1, width: 220 })
      .then((url) => {
        if (alive) setQr(url);
      })
      .catch(() => {
        if (alive) setQr(null);
      });
    return () => {
      alive = false;
    };
  }, [setup]);

  async function start(method: typeof STAFF_OTP_TOTP | typeof STAFF_OTP_EMAIL) {
    setPending(true);
    setError(null);
    try {
      const next = await api<StaffOtpSetup>('/api/auth/otp/setup', {
        method: 'POST',
        body: JSON.stringify({
          method,
          ...(status?.enabled ? { currentCode: code } : {}),
        }),
      });
      setSetup(next);
      setCode('');
      toast.success(
        method === STAFF_OTP_TOTP
          ? 'QR-Code erzeugt. Bitte den Code aus der App bestätigen.'
          : 'Ein Code wurde an die hinterlegte E-Mail gesendet.',
      );
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Das Einmalpasswort konnte nicht vorbereitet werden.',
      );
    } finally {
      setPending(false);
    }
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const next = await api<StaffOtpStatus>('/api/auth/otp/confirm', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      setStatus(next);
      setSetup(null);
      setCode('');
      toast.success('Das Einmalpasswort ist aktiv.');
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Die Bestätigung ist fehlgeschlagen.');
    } finally {
      setPending(false);
    }
  }

  async function disable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const next = await api<StaffOtpStatus>('/api/auth/otp/disable', {
        method: 'POST',
        body: JSON.stringify({ password, code }),
      });
      setStatus(next);
      setPassword('');
      setCode('');
      toast.success('Das Einmalpasswort ist ausgeschaltet.');
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Das Einmalpasswort konnte nicht abgeschaltet werden.',
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="page">
      <h1>Profil</h1>
      <p className="lead">Passwort und Einmalpasswort (OTP) für das eigene Konto.</p>
      {error ? <p className="banner error">{error}</p> : null}
      {status?.globallyDisabled ? (
        <p className="banner note">
          Das Einmalpasswort (OTP) ist global abgeschaltet. Die Anmeldung verlangt derzeit keinen
          Code.
        </p>
      ) : null}

      <div className="sections">
        <section className="panel stack">
          {changingPassword ? (
            <>
              <h2>Passwort</h2>
              <PasswordForm
                onCancel={() => setChangingPassword(false)}
                onSaved={() => {
                  setChangingPassword(false);
                  toast.success('Passwort geändert.');
                }}
              />
            </>
          ) : (
            <div className="panel-head">
              <h2>Passwort</h2>
              <button type="button" className="button" onClick={() => setChangingPassword(true)}>
                Passwort ändern
              </button>
            </div>
          )}
        </section>
        <section className="panel stack">
          <h2>Zwei-Faktor-Anmeldung mit Einmalpasswort (OTP)</h2>
          <p className="muted">
            Mit einem Einmalpasswort (OTP, engl. „One-Time Password“) wird die Anmeldung zusätzlich
            zum Passwort durch einen sechsstelligen Code geschützt. Der Code ist nur kurze Zeit
            gültig und kann mit einer Authenticator-App auf dem Smartphone erzeugt oder per E-Mail
            zugeschickt werden. Zur Einrichtung „Authenticator-App“ wählen, den QR-Code mit der App
            scannen und den angezeigten Code zur Bestätigung eingeben – oder „E-Mail“ wählen und den
            zugesandten Code eingeben. Bei der nächsten Anmeldung wird dann zusätzlich dieser Code
            abgefragt.
          </p>
          {!status ? (
            <p>Einmalpasswort-Stand wird geladen …</p>
          ) : (
            <>
              <p>
                {status.enabled
                  ? `Das Einmalpasswort ist aktiv (${status.method === STAFF_OTP_TOTP ? 'Authenticator-App' : 'E-Mail'}).`
                  : 'Das Einmalpasswort ist aus.'}
              </p>
              {status.enabled && !setup ? (
                <div className="form-grid flat">
                  {status.method === STAFF_OTP_EMAIL ? (
                    <p className="span-2">
                      <button
                        type="button"
                        className="button ghost"
                        disabled={pending}
                        onClick={() => {
                          setPending(true);
                          setError(null);
                          api<void>('/api/auth/otp/challenge', { method: 'POST' })
                            .then(() =>
                              toast.success('Ein Code wurde an die hinterlegte E-Mail gesendet.'),
                            )
                            .catch((caught: unknown) => {
                              setError(
                                caught instanceof ApiError
                                  ? caught.message
                                  : 'Der Code konnte nicht gesendet werden.',
                              );
                            })
                            .finally(() => setPending(false));
                        }}
                      >
                        Code senden
                      </button>
                    </p>
                  ) : null}
                  <label className="span-2">
                    Aktueller Einmalpasswort-Code
                    <input
                      className="otp-input"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      size={6}
                      value={code}
                      onChange={(event) => setCode(event.target.value)}
                    />
                  </label>
                </div>
              ) : null}
              {!setup ? (
                <div className="form-actions">
                  <button
                    type="button"
                    className="button"
                    disabled={pending}
                    onClick={() => void start(STAFF_OTP_TOTP)}
                  >
                    Authenticator-App
                  </button>
                  <button
                    type="button"
                    className="button"
                    disabled={pending || !status.emailAvailable}
                    onClick={() => void start(STAFF_OTP_EMAIL)}
                  >
                    E-Mail
                  </button>
                </div>
              ) : (
                <ValidatedForm className="stack" onSubmit={confirm}>
                  {setup.method === STAFF_OTP_TOTP ? (
                    <>
                      <p>
                        Scannen Sie den QR-Code mit der Authenticator-App (zeitbasiertes
                        Einmalpasswort, TOTP) oder geben Sie das Geheimnis ein.
                      </p>
                      {qr ? (
                        <img className="otp-qr" src={qr} alt="QR-Code für die Authenticator-App" />
                      ) : null}
                      {setup.secret ? (
                        <p>
                          Geheimnis: <code>{setup.secret}</code>
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <p>
                      Geben Sie den Code aus der E-Mail ein. Das Einmalpasswort wird erst danach
                      aktiv.
                    </p>
                  )}
                  <div className="form-grid flat">
                    <label className="span-2">
                      <FieldLabel>Bestätigungscode</FieldLabel>
                      <input
                        className="otp-input"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        size={6}
                        required
                        value={code}
                        onChange={(event) => setCode(event.target.value)}
                      />
                    </label>
                  </div>
                  <div className="form-actions">
                    <button
                      type="button"
                      className="button ghost"
                      onClick={() => {
                        setSetup(null);
                        setCode('');
                      }}
                    >
                      Abbrechen
                    </button>
                    <button type="submit" className="button" disabled={pending}>
                      Einmalpasswort aktivieren
                    </button>
                  </div>
                </ValidatedForm>
              )}
              {status.enabled && !setup ? (
                <ValidatedForm className="stack" onSubmit={disable}>
                  <div className="form-grid flat">
                    <label className="span-2">
                      <FieldLabel>Passwort</FieldLabel>
                      <input
                        type="password"
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                      />
                    </label>
                    <label className="span-2">
                      <FieldLabel>Einmalpasswort-Code zum Abschalten</FieldLabel>
                      <input
                        className="otp-input"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        size={6}
                        required
                        value={code}
                        onChange={(event) => setCode(event.target.value)}
                      />
                    </label>
                  </div>
                  <div className="form-actions">
                    <button type="submit" className="button ghost" disabled={pending}>
                      Einmalpasswort abschalten
                    </button>
                  </div>
                </ValidatedForm>
              ) : null}
            </>
          )}
        </section>
      </div>
    </section>
  );
}
