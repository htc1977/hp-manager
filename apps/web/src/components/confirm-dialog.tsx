import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Bestätigen in der Farbe für Löschaktionen. */
  danger?: boolean;
};

const ConfirmContext = createContext<((options: ConfirmOptions) => Promise<boolean>) | null>(null);

/** Bestätigung als eigener modaler Dialog. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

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
    if (!pending) return;
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, [pending]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending ? (
        <dialog
          ref={dialogRef}
          className="modal modal-confirm"
          aria-labelledby="confirm-title"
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
          <p className="muted">{pending.description ?? 'Bitte bestätigen oder abbrechen.'}</p>
          <div className="form-actions">
            <button type="button" className="button ghost" onClick={() => settle(false)}>
              {pending.cancelLabel ?? 'Abbrechen'}
            </button>
            <button
              type="button"
              className={pending.danger ? 'button danger' : 'button'}
              onClick={() => settle(true)}
            >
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
