import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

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

  const closeModal = useCallback(() => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    else setModal(null);
  }, []);

  const openModal = useCallback((request: ModalRequest) => {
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
          onClose={() => setModal(null)}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeModal();
          }}
        >
          <header className="modal-head">
            <h2 id="modal-title">{modal.title}</h2>
            <button
              type="button"
              className="icon-button"
              onClick={closeModal}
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
