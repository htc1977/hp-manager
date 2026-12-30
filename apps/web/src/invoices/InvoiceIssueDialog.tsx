import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { ApiError } from '../api';
import { openConfirmDialog } from '../components/confirm-dialog';
import { formatMoney } from './format';
import { MailChoice } from './MailChoice';

export function InvoiceIssueDialog({
  patientName,
  recipient,
  amount,
  onClose,
  onIssue,
}: {
  patientName: string;
  recipient: string | null;
  amount: string;
  onClose: () => void;
  onIssue: (send: boolean) => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [send, setSend] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    openConfirmDialog(dialogRef, cancelRef);
  }, []);

  function close() {
    if (!pending) onClose();
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    // React reicht das Ereignis auch aus dem Portal an das Rechnungsformular weiter.
    event.stopPropagation();
    if (pending || !recipient) return;
    setPending(true);
    setError(null);
    try {
      await onIssue(send);
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Die Rechnung wurde nicht ausgestellt.',
      );
      setPending(false);
    }
  }

  return createPortal(
    <dialog
      ref={dialogRef}
      className="modal modal-confirm"
      aria-labelledby="issue-invoice-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClose={onClose}
    >
      <header className="modal-head">
        <h2 id="issue-invoice-title">Rechnung ausstellen?</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Schließen"
          disabled={pending}
          onClick={close}
        >
          ×
        </button>
      </header>
      <form className="record-form" onSubmit={onSubmit}>
        <div className="form-grid flat sized">
          <p className="field-full">
            Die Rechnung für {patientName} wird mit {formatMoney(amount)} ausgestellt und erhält
            eine eigene Rechnungsnummer.
          </p>
          {error ? (
            <p className="banner error field-full" role="alert">
              {error}
            </p>
          ) : null}
          {recipient ? (
            <MailChoice
              label="Per E-Mail senden"
              recipient={recipient}
              checked={send}
              disabled={pending}
              offHint="Die Rechnung wird ohne E-Mail ausgestellt und lässt sich später versenden."
              onChange={setSend}
            />
          ) : (
            <p className="banner error field-full" role="alert">
              Für diesen Patienten ist keine gültige E-Mail-Adresse hinterlegt. Ohne gültige
              E-Mail-Adresse lässt sich keine Rechnung ausstellen.
            </p>
          )}
        </div>
        <div className="form-actions">
          <button
            ref={cancelRef}
            type="button"
            className="button ghost"
            disabled={pending}
            onClick={close}
          >
            Abbrechen
          </button>
          <button type="submit" className="button" disabled={pending || !recipient}>
            {pending ? 'Wird ausgestellt …' : 'Ausstellen'}
          </button>
        </div>
      </form>
    </dialog>,
    document.body,
  );
}
