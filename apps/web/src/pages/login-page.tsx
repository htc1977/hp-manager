import { STAFF_OTP_EMAIL, type StaffOtpMethod } from '@hp/shared';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { SESSION_EXPIRED_MESSAGE } from '../api';
import { toast } from 'sonner';
import { useAuth } from '../auth/auth-context';
import { safeReturnPath } from '../auth/return-path';
import { Button } from '../components/ui/button';
import { logoSrc, useBranding } from '../layout/branding';
import { FieldLabel, RequiredHint, ValidatedForm } from '../components/validated-form';

export function LoginPage() {
  const { status, user, expired, login, confirmOtp } = useAuth();
  const [params] = useSearchParams();
  const target = safeReturnPath(params.get('next')) ?? '/';
  const branding = useBranding();
  const navigate = useNavigate();
  const mark = logoSrc(branding);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpMethod, setOtpMethod] = useState<StaffOtpMethod | null>(null);
  const [pending, setPending] = useState(false);

  if (status === 'loading') {
    return <StatusLine>Anmeldung wird geprüft …</StatusLine>;
  }
  if (user) {
    return <Navigate to={target} replace />;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    try {
      if (otpMethod) {
        await confirmOtp(otpCode);
        toast.success('Angemeldet.');
        navigate(target, { replace: true });
        return;
      }
      const challenge = await login(username, password);
      if (challenge) {
        setOtpMethod(challenge);
        setOtpCode('');
        return;
      }
      toast.success('Angemeldet.');
      navigate(target, { replace: true });
    } catch (caught: unknown) {
      toast.error(caught instanceof Error ? caught.message : 'Anmeldung fehlgeschlagen.');
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-paper px-4 py-10">
      <ValidatedForm
        className="w-full max-w-xl rounded-lg border border-line bg-card p-8 shadow-sm"
        onSubmit={onSubmit}
      >
        {mark ? (
          <span className="brand-logo-frame is-login">
            <img className="brand-logo" src={mark} alt="" />
          </span>
        ) : (
          <p className="text-sm font-semibold uppercase tracking-[0.08em] text-accent-text">
            Praxis
          </p>
        )}
        <h1 className="mt-2 text-2xl font-semibold">{branding.appTitle}</h1>
        <p className="mt-2 text-sm leading-6 text-muted">Anmeldung für Mitarbeiter.</p>
        {expired ? (
          <p className="banner note login-notice" role="status">
            {SESSION_EXPIRED_MESSAGE}
          </p>
        ) : null}
        {otpMethod ? (
          <>
            <p className="mt-6 text-sm leading-6 text-muted">
              {otpMethod === STAFF_OTP_EMAIL
                ? 'Ein Code wurde an die hinterlegte E-Mail gesendet.'
                : 'Geben Sie den Code aus der Authenticator-App ein.'}
            </p>
            <div data-field="">
              <label className="mt-4 block text-sm font-semibold" htmlFor="otp">
                <FieldLabel>Einmalpasswort-Code</FieldLabel>
              </label>
              <input
                id="otp"
                name="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                maxLength={6}
                size={6}
                value={otpCode}
                onChange={(event) => setOtpCode(event.target.value)}
                className="otp-input mt-1 rounded-md border border-input-line bg-input text-on-input px-3 py-1"
              />
            </div>
          </>
        ) : (
          <>
            <div data-field="">
              <label className="mt-6 block text-sm font-semibold" htmlFor="username">
                <FieldLabel>Benutzername</FieldLabel>
              </label>
              <input
                id="username"
                name="username"
                autoComplete="username"
                required
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="mt-1 w-full rounded-md border border-input-line bg-input text-on-input px-3 py-1"
              />
            </div>
            <div data-field="">
              <label className="mt-4 block text-sm font-semibold" htmlFor="password">
                <FieldLabel>Passwort</FieldLabel>
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="mt-1 w-full rounded-md border border-input-line bg-input text-on-input px-3 py-1"
              />
            </div>
          </>
        )}
        <RequiredHint />
        <Button className="mt-6 w-full" type="submit" disabled={pending}>
          {pending ? 'Wird angemeldet …' : otpMethod ? 'Code bestätigen' : 'Anmelden'}
        </Button>
        <p className="mt-4 text-center text-sm">
          <Link className="font-semibold text-accent-text" to="/passwort-vergessen">
            Passwort vergessen
          </Link>
        </p>
      </ValidatedForm>
    </main>
  );
}

function StatusLine({ children }: { children: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-paper px-4">
      <p>{children}</p>
    </main>
  );
}
