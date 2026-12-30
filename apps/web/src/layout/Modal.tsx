import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useConfirmLeave } from '../components/unsaved-changes';

type ModalRequest = {
  title: string;
  render: (close: () => void) => ReactNode;
};

type ModalContextValue = {
  openModal: (request: ModalRequest) => void;
  closeModal: () => void;
};

const ModalContext = createContext<ModalContextValue | null>(null);

export function useModal(): ModalContextValue {
  const value = useContext(ModalContext);
  if (!value) {
    throw new Error('Dialog steht nur innerhalb der Anwendung bereit.');
  }
  return value;
}

export function ModalProvider({ children }: { children: ReactNode }) {
  const [modal, setModal] = useState<ModalRequest | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const confirmLeave = useConfirmLeave();
  const asking = useRef(false);
  const closing = useRef(false);

  const closeModal = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog?.open) {
      closing.current = true;
      dialog.close();
    } else setModal(null);
  }, []);

  /** Schließen durch den Benutzer fragt bei ungespeicherten Eingaben nach. */
  const requestClose = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    const accepted = await confirmLeave();
    asking.current = false;
    if (accepted) closeModal();
  }, [confirmLeave, closeModal]);

  const openModal = useCallback((request: ModalRequest) => {
    closing.current = false;
    setModal(request);
  }, []);

  useEffect(() => {
    if (!modal) return;
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, [modal]);

  return (
    <ModalContext.Provider value={{ openModal, closeModal }}>
      {children}
      {modal ? (
        <dialog
          ref={dialogRef}
          className="modal"
          aria-labelledby="modal-title"
          onKeyDown={(event) => {
            // Abgefangenes Escape löst kein natives Schließen aus, das der Browser
            // nach mehreren Versuchen erzwingen würde.
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            event.preventDefault();
            void requestClose();
          }}
          onCancel={(event) => {
            // Lässt sich das Schließen nicht aufhalten, übernimmt onClose.
            if (!event.cancelable) return;
            event.preventDefault();
            void requestClose();
          }}
          onClose={(event) => {
            if (closing.current) {
              closing.current = false;
              setModal(null);
              return;
            }
            // Hat der Browser trotzdem geschlossen, bleibt der Dialog bis zur Entscheidung offen.
            if (!event.currentTarget.open) event.currentTarget.showModal();
            void requestClose();
          }}
          onMouseDown={(event) => {
            if (event.target !== event.currentTarget) return;
            // Hält den Fokus im Feld, falls „Hier bleiben“ gewählt wird.
            event.preventDefault();
            void requestClose();
          }}
        >
          <header className="modal-head">
            <h2 id="modal-title">{modal.title}</h2>
            <button
              type="button"
              className="icon-button"
              onClick={() => void requestClose()}
              aria-label="Schließen"
            >
              ×
            </button>
          </header>
          <div className="modal-body">{modal.render(closeModal)}</div>
        </dialog>
      ) : null}
    </ModalContext.Provider>
  );
}
