import { useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { ApiError, apiBlob } from '../api';
import { DocumentViewer } from './DocumentViewer';
import { formError } from './pdf-embed';

/** Button „Vorschau“ mit PDF-Dialog. Steht in den Aktionen eines Formulars. */
export function PdfPreview({
  path,
  title,
  body,
  validate,
  disabled = false,
}: {
  path: string;
  title: string;
  /** Liefert die Eingabe wie beim Erstellen oder eine Fehlermeldung. */
  body: () => object | string;
  /** Eigene Prüfung des Formulars. Bei false bleibt die Vorschau zu. */
  validate?: () => boolean;
  disabled?: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pdf, setPdf] = useState<Blob | null>(null);
  const [checkedForm, setCheckedForm] = useState<HTMLFormElement | null>(null);

  // Die Meldung folgt den Eingaben und verschwindet, sobald die Felder gültig sind.
  useEffect(() => {
    if (!checkedForm) return;
    let timer = 0;
    // Erst nach dem Rendern prüfen, weil eine Auswahl weitere Pflichtfelder umschalten kann.
    const update = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const next = formError(checkedForm);
        setError(next);
        if (!next) setCheckedForm(null);
      });
    };
    checkedForm.addEventListener('input', update);
    checkedForm.addEventListener('change', update);
    return () => {
      window.clearTimeout(timer);
      checkedForm.removeEventListener('input', update);
      checkedForm.removeEventListener('change', update);
    };
  }, [checkedForm]);

  async function open(event: MouseEvent<HTMLButtonElement>) {
    const form = event.currentTarget.form;
    const invalid = form ? formError(form) : null;
    setCheckedForm(invalid ? form : null);
    if (invalid) {
      setError(invalid);
      return;
    }
    if (validate && !validate()) {
      setError(null);
      return;
    }
    const input = body();
    if (typeof input === 'string') {
      setError(input);
      return;
    }
    setPending(true);
    setError(null);
    try {
      setPdf(await apiBlob(path, { method: 'POST', body: JSON.stringify(input) }));
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Die Vorschau ist nicht erreichbar.');
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      {error ? (
        <p className="banner error preview-error" role="alert">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        className="button ghost"
        disabled={disabled || pending}
        onClick={(event) => void open(event)}
      >
        {pending ? 'Vorschau wird geladen …' : 'Vorschau'}
      </button>
      {pdf ? <PreviewDialog title={title} pdf={pdf} onClose={() => setPdf(null)} /> : null}
    </>
  );
}

function PreviewDialog({ title, pdf, onClose }: { title: string; pdf: Blob; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => {
    const created = URL.createObjectURL(pdf);
    setUrl(created);
    return () => URL.revokeObjectURL(created);
  }, [pdf]);

  const close = () => dialogRef.current?.close();

  return createPortal(
    <dialog
      ref={dialogRef}
      className="modal modal-preview"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <header className="modal-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-button" aria-label="Schließen" onClick={close}>
          ×
        </button>
      </header>
      <div className="modal-preview-body">
        {url ? <DocumentViewer fileUrl={url} mimeType="application/pdf" title={title} /> : null}
      </div>
      <div className="form-actions">
        <button type="button" className="button ghost" onClick={close}>
          Zurück zum Formular
        </button>
      </div>
    </dialog>,
    document.body,
  );
}
