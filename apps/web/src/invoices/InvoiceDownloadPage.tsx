import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { CancellationStatus } from '@hp/shared';
import { useParams } from 'react-router';
import { ApiError, api } from '../api';
import { formatMoney } from './format';
import { FieldLabel, ValidatedForm, RequiredHint } from '../components/validated-form';

type CodeResult = { sent: boolean; message: string };
type SessionView = {
  ready: boolean;
  number?: string;
  title?: string;
  grossAmount?: string;
  cancellationStatus?: CancellationStatus | null;
};

const COOLDOWN_MS = 60_000;

export function InvoiceDownloadPage() {
  const { token } = useParams();
  const [session, setSession] = useState<SessionView | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const requested = useRef(false);
  const [autoRequested, setAutoRequested] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api<SessionView>(`/api/download/${token}/session`, { signal: controller.signal })
      .then((loaded) => {
        setSession(loaded);
        if (!loaded.ready) void requestCode(true);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setSession({ ready: false });
        setError(caught instanceof ApiError ? caught.message : 'Der Download-Link ist ungültig.');
      });
    return () => controller.abort();
  }, [token]);

  useEffect(() => {
    if (cooldownUntil <= Date.now()) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  async function requestCode(automatic: boolean) {
    if (automatic) {
      if (requested.current) return;
      requested.current = true;
      setAutoRequested(true);
    }
    setPending(true);
    setError(null);
    try {
      const result = await api<CodeResult>(`/api/download/${token}/code`, { method: 'POST' });
      setMessage(result.message);
      setCooldownUntil(Date.now() + COOLDOWN_MS);
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Der Code wurde nicht gesendet.');
    } finally {
      setPending(false);
    }
  }

  async function onVerify(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const opened = await api<SessionView>(`/api/download/${token}/verify`, {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      setSession(opened);
      setMessage(null);
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Der Code wurde nicht akzeptiert.');
    } finally {
      setPending(false);
    }
  }

  const waitSeconds = Math.max(0, Math.ceil((cooldownUntil - now) / 1000));
  const canRequestAgain = waitSeconds === 0 && !pending;

  return (
    <main className="flex min-h-screen items-center justify-center bg-paper px-4 py-10">
      <section className="w-full max-w-md rounded-lg border border-line bg-card p-8 shadow-sm">
        <h1 className="text-2xl font-semibold">
          {session?.cancellationStatus === 'cancellation'
            ? 'Stornorechnung herunterladen'
            : 'Rechnung herunterladen'}
        </h1>
        {error ? <p className="banner error">{error}</p> : null}
        {message ? <p className="banner note">{message}</p> : null}
        {!session ? <p>Link wird geprüft …</p> : null}
        {session?.ready ? (
          <>
            {session.cancellationStatus === 'cancelled' ? (
              <p className="banner note">Diese Rechnung ist storniert.</p>
            ) : null}
            {session.cancellationStatus === 'cancellation' ? (
              <p className="banner note">Stornorechnung</p>
            ) : null}
            <p>
              {session.number}
              {session.title ? ` · ${session.title}` : ''}
            </p>
            {session.grossAmount ? <p>{formatMoney(session.grossAmount)}</p> : null}
            <a className="button" href={`/api/download/${token}/pdf`}>
              PDF herunterladen
            </a>
          </>
        ) : null}
        {session && !session.ready && (autoRequested || !error) ? (
          <>
            {message ? null : <p>Wir senden einen Code an die E-Mail-Adresse der Rechnung.</p>}
            <ValidatedForm onSubmit={onVerify} className="form-grid flat">
              <label>
                <FieldLabel>Code</FieldLabel>
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  required
                />
              </label>
              <button className="button" type="submit" disabled={pending}>
                Code prüfen
              </button>
              <RequiredHint />
            </ValidatedForm>
            <p className="download-resend">
              <button
                type="button"
                className="text-link"
                disabled={!canRequestAgain}
                onClick={() => void requestCode(false)}
              >
                Neuen Code anfordern
              </button>
              {waitSeconds > 0 ? (
                <span className="muted"> Erneut möglich in {waitSeconds} Sekunden.</span>
              ) : null}
            </p>
          </>
        ) : null}
      </section>
    </main>
  );
}
