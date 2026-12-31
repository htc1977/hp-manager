import { useState } from 'react';
import type { AnamnesisDetail, AnamnesisResend } from '@hp/shared';
import { ApiError, api } from '../api';
import { useConfirm } from '../components/confirm-dialog';
import { formatGermanDate, formatGermanTimestamp } from '../patients/format';
import { fillBadge, linkText } from './view';

export function AnamnesisStatus({
  anamnesis,
  onChanged,
}: {
  anamnesis: AnamnesisDetail;
  onChanged: (next: AnamnesisDetail) => void;
}) {
  const confirm = useConfirm();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const badge = fillBadge(anamnesis.fillStatus);
  const link = anamnesis.link;
  const completedAt = anamnesis.versions[0]?.at;

  async function resend(recipient: string) {
    const accepted = await confirm({
      title: 'Link erneut senden?',
      description: `Ein neuer Link zum Ausfüllen geht an ${recipient}. Er gilt sieben Tage und nur einmal. Bisherige Antworten bleiben erhalten.`,
      confirmLabel: 'Erneut senden',
    });
    if (!accepted) return;
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      const body: AnamnesisResend = { recipient };
      onChanged(
        await api<AnamnesisDetail>(`/api/anamneses/${anamnesis.id}/resend`, {
          method: 'POST',
          body: JSON.stringify(body),
        }),
      );
      setNotice(`Der neue Link an ${recipient} ist unterwegs.`);
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Der Link wurde nicht versendet.');
    } finally {
      setSending(false);
    }
  }

  const recipient = link?.recipient ?? null;

  return (
    <section className="panel stack">
      <h2>Stand</h2>
      {error ? (
        <p className="banner error" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="banner note" role="status">
          {notice}
        </p>
      ) : null}
      <dl className="facts columns two">
        <div>
          <dt>Status</dt>
          <dd>
            <span className={badge.className}>{badge.label}</span>
            {completedAt ? ` am ${formatGermanTimestamp(completedAt)}` : ''}
            {anamnesis.changedAt
              ? ` · geändert am ${formatGermanTimestamp(anamnesis.changedAt)}`
              : ''}
          </dd>
        </div>
        <div>
          <dt>{anamnesis.portal ? 'Zugewiesen am' : 'Erhoben am'}</dt>
          <dd>{formatGermanDate(anamnesis.date)}</dd>
        </div>
        {link ? (
          <>
            <div>
              <dt>Link zum Ausfüllen</dt>
              <dd>{linkText(link)}</dd>
            </div>
            <div>
              <dt>E-Mail-Adresse</dt>
              <dd>{recipient ?? 'Keine gültige Adresse'}</dd>
            </div>
          </>
        ) : null}
      </dl>
      {link ? (
        <>
          <p className="field-help">
            {!link.resendable
              ? 'Solange der Patient zur Löschung vorgemerkt ist, lässt sich kein Link senden.'
              : recipient
                ? 'Der Link gilt einmalig für alle zugewiesenen Bögen dieses Patienten. Aus Sicherheitsgründen geht er nur per E-Mail an den Patienten.'
                : 'Für einen neuen Link braucht der Patient eine gültige E-Mail-Adresse.'}
          </p>
          <div className="form-actions">
            <button
              type="button"
              className="button ghost"
              disabled={sending || !link.resendable || !recipient}
              onClick={() => recipient && void resend(recipient)}
            >
              {sending ? 'Wird gesendet …' : 'Link erneut senden'}
            </button>
          </div>
        </>
      ) : null}
    </section>
  );
}
