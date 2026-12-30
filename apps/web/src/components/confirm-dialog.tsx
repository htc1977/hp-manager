import { Trash2 } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';

export type ConfirmDetail = { label: string; before: string; after: string };

export type ConfirmOptions = {
  /** Titel als Frage. */
  title: `${string}?`;
  /** Nennt das betroffene Objekt und die Folge. */
  description: string;
  /** Betroffene Werte, etwa bisheriger und neuer Stand. */
  details?: readonly ConfirmDetail[];
  confirmLabel?: string;
  cancelLabel?: string;
  /** Bestätigen in der Farbe für Löschaktionen. */
  danger?: boolean;
  /** Mülleimer vor der Bestätigung. */
  trash?: boolean;
};

/** Öffnet einen Bestätigungsdialog und setzt den ersten Fokus auf „Abbrechen“. */
export function openConfirmDialog(
  dialog: RefObject<HTMLDialogElement | null>,
  cancel: RefObject<HTMLButtonElement | null>,
) {
  if (!dialog.current || dialog.current.open) return;
  dialog.current.showModal();
  cancel.current?.focus();
}

const ConfirmContext = createContext<((options: ConfirmOptions) => Promise<boolean>) | null>(null);

/** Bestätigung als eigener modaler Dialog. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setPending(options);
    });
  }, []);

  const settle = (value: boolean) => {
    const resolve = resolver.current;
    resolver.current = null;
    resolve?.(value);
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    setPending(null);
  };

  useEffect(() => {
    if (pending) openConfirmDialog(dialogRef, cancelRef);
  }, [pending]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending ? (
        <dialog
          ref={dialogRef}
          className="modal modal-confirm"
          aria-labelledby="confirm-title"
          aria-describedby="confirm-description"
          onKeyDown={(event) => {
            // Ohne natives Schließen bleibt ein Dialog darunter bei wiederholtem Escape offen.
            if (event.key !== 'Escape') return;
            event.preventDefault();
            settle(false);
          }}
          onCancel={(event) => {
            event.preventDefault();
            settle(false);
          }}
          onClose={() => {
            if (resolver.current) settle(false);
          }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) settle(false);
          }}
        >
          <header className="modal-head">
            <h2 id="confirm-title">{pending.title}</h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Schließen"
              onClick={() => settle(false)}
            >
              ×
            </button>
          </header>
          <p className="muted" id="confirm-description">
            {pending.description}
          </p>
          {pending.details && pending.details.length > 0 ? (
            <dl className="confirm-details" tabIndex={0} aria-label="Betroffene Werte">
              {pending.details.map((detail) => (
                <div key={detail.label}>
                  <dt>{detail.label}</dt>
                  <dd>
                    {detail.before} <span aria-hidden="true">→</span>
                    <span className="sr-only">wird zu</span> <strong>{detail.after}</strong>
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          <div className="form-actions">
            <button
              ref={cancelRef}
              type="button"
              className="button ghost"
              onClick={() => settle(false)}
            >
              {pending.cancelLabel ?? 'Abbrechen'}
            </button>
            <button
              type="button"
              className={pending.danger ? 'button danger' : 'button'}
              onClick={() => settle(true)}
            >
              {pending.trash ? <Trash2 aria-hidden className="size-4" /> : null}
              {pending.confirmLabel ?? 'Bestätigen'}
            </button>
          </div>
        </dialog>
      ) : null}
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): (options: ConfirmOptions) => Promise<boolean> {
  const confirm = useContext(ConfirmContext);
  if (!confirm) {
    throw new Error('Bestätigungen stehen nur innerhalb von ConfirmProvider zur Verfügung.');
  }
  return confirm;
}
