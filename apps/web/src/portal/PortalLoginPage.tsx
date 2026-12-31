import { useEffect, useState, type FormEvent } from 'react';
import type { PortalPrincipal } from '@hp/shared';
import { useNavigate, useSearchParams } from 'react-router';
import { ApiError, api } from '../api';
import { PORTAL_LOGIN_EMAIL_KEY, PortalChrome, PortalInvalidLink } from './PortalChrome';
import { FieldLabel, ValidatedForm, RequiredHint } from '../components/validated-form';

const pendingLogins = new Map<string, Promise<PortalPrincipal>>();

function loginOnce(token: string): Promise<PortalPrincipal> {
  const existing = pendingLogins.get(token);
  if (existing) return existing;
  const pending = api<PortalPrincipal>('/api/portal/login', {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
  pendingLogins.set(token, pending);
  return pending;
}

export function PortalLoginPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token')?.trim() ?? '';
  const [email, setEmail] = useState(() => sessionStorage.getItem(PORTAL_LOGIN_EMAIL_KEY) ?? '');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const coolingDown = cooldownUntil > now;

  useEffect(() => {
    if (cooldownUntil <= Date.now()) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  useEffect(() => {
    if (token.length === 0) return;
    let active = true;
    loginOnce(token)
      .then(() => {
        if (active) navigate('/portal', { replace: true });
      })
      .catch((caught: unknown) => {
        pendingLogins.delete(token);
        if (!active) return;
        setError(
          caught instanceof ApiError ? caught.message : 'Der Link ist ungültig oder abgelaufen.',
        );
      });
    return () => {
      active = false;
    };
  }, [token, navigate]);

  async function requestCode() {
    setPending(true);
    setError(null);
    try {
      const result = await api<{ message: string }>('/api/portal/login-code', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      sessionStorage.setItem(PORTAL_LOGIN_EMAIL_KEY, email);
      setNotice(result.message);
      setCode('');
      setStep('code');
      setCooldownUntil(Date.now() + 60_000);
      setNow(Date.now());
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Der Code konnte nicht angefordert werden.',
      );
    } finally {
      setPending(false);
    }
  }

  async function onRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await requestCode();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await api<PortalPrincipal>('/api/portal/login', {
        method: 'POST',
        body: JSON.stringify({ email, code }),
      });
      sessionStorage.removeItem(PORTAL_LOGIN_EMAIL_KEY);
      navigate('/portal', { replace: true });
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Anmeldung fehlgeschlagen.');
    } finally {
      setPending(false);
    }
  }

  return (
    <PortalChrome card>
      <section className="portal-auth-card">
        <h1>Patientenportal</h1>
        {token.length > 0 ? (
          error ? (
            <PortalInvalidLink />
          ) : (
            <p>Anmeldung läuft …</p>
          )
        ) : step === 'email' ? (
          <ValidatedForm className="portal-form" onSubmit={onRequest}>
            <p className="muted">
              Geben Sie die E-Mail-Adresse ein, an die die Einladung ging. Wir senden einen Code.
            </p>
            {error ? <p className="banner error">{error}</p> : null}
            <label htmlFor="email">
              <FieldLabel>E-Mail-Adresse</FieldLabel>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <RequiredHint />
            <button className="button" type="submit" disabled={pending || coolingDown}>
              {pending ? 'Wird gesendet …' : 'Code senden'}
            </button>
          </ValidatedForm>
        ) : (
          <ValidatedForm className="portal-form" onSubmit={onSubmit}>
            {notice ? <p className="banner note">{notice}</p> : null}
            <p>
              Code für {email}{' '}
              <button
                type="button"
                className="linkish"
                onClick={() => {
                  setStep('email');
                  setError(null);
                  setCode('');
                }}
              >
                Ändern
              </button>
            </p>
            <p className="muted">Sehen Sie auch im Spam-Ordner nach.</p>
            {error ? <p className="banner error">{error}</p> : null}
            <label htmlFor="code">
              <FieldLabel>Einmalcode</FieldLabel>
              <input
                id="code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                data-pattern-message="Bitte die sechs Ziffern des Codes eingeben."
                maxLength={6}
                required
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </label>
            <RequiredHint />
            <button className="button" type="submit" disabled={pending}>
              {pending ? 'Wird angemeldet …' : 'Anmelden'}
            </button>
            <p className="portal-links">
              <button
                type="button"
                disabled={pending || coolingDown}
                onClick={() => void requestCode()}
              >
                {coolingDown ? 'Neuer Code in einer Minute' : 'Code erneut senden'}
              </button>
            </p>
          </ValidatedForm>
        )}
      </section>
    </PortalChrome>
  );
}
