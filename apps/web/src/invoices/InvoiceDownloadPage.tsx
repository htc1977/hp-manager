import { useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router';
import { ApiError, api } from '../api';
import { formatMoney } from './format';

type CodeResult = { sent: boolean; message: string };
type SessionView = {
  ready: boolean;
  number?: string;
  title?: string;
  grossAmount?: string;
};

export function InvoiceDownloadPage() {
  const { token } = useParams();
  const [session, setSession] = useState<SessionView | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api<SessionView>(`/api/download/${token}/session`, { signal: controller.signal })
      .then(setSession)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setSession({ ready: false });
        setError(caught instanceof ApiError ? caught.message : 'Der Download-Link ist ungültig.');
      });
    return () => controller.abort();
  }, [token]);

  async function requestCode() {
    setPending(true);
    setError(null);
    try {
      const result = await api<CodeResult>(`/api/download/${token}/code`, { method: 'POST' });
      setMessage(result.message);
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

  return (
    <main className="flex min-h-screen items-center justify-center bg-paper px-4 py-10">
      <section className="w-full max-w-md rounded-lg border border-line bg-card p-8 shadow-sm">
        <h1 className="text-2xl font-semibold">Rechnung herunterladen</h1>
        {error ? <p className="banner error">{error}</p> : null}
        {message ? <p className="banner note">{message}</p> : null}
        {!session ? <p>Link wird geprüft …</p> : null}
        {session?.ready ? (
          <>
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
        {session && !session.ready ? (
          <>
            <p>Wir senden einen Code an die E-Mail-Adresse der Rechnung.</p>
            <button type="button" className="button" disabled={pending} onClick={requestCode}>
              Code anfordern
            </button>
            <form onSubmit={onVerify} className="form-grid flat">
              <label>
                Code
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
            </form>
          </>
        ) : null}
      </section>
    </main>
  );
}
