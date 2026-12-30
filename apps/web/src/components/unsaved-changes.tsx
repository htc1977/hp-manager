import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useBeforeUnload, useBlocker, type BlockerFunction } from 'react-router';
import { useConfirm, type ConfirmOptions } from './confirm-dialog';

const DISCARD: ConfirmOptions = {
  title: 'Ungespeicherte Änderungen verwerfen?',
  description: 'Die Änderungen auf dieser Seite sind noch nicht gespeichert.',
  confirmLabel: 'Verwerfen',
  cancelLabel: 'Hier bleiben',
};

type Guard = {
  mark: (id: string, dirty: boolean) => void;
  confirmLeave: () => Promise<boolean>;
};

const GuardContext = createContext<Guard | null>(null);

/** Fragt vor dem Verlassen einer Seite nach, solange ein Abschnitt ungespeicherte Änderungen meldet. */
export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const confirm = useConfirm();
  const dirty = useRef(new Set<string>());
  const asking = useRef(false);
  const [guard] = useState<Guard>(() => ({
    mark: (id, value) => {
      if (value) dirty.current.add(id);
      else dirty.current.delete(id);
    },
    confirmLeave: async () => (dirty.current.size === 0 ? true : confirm(DISCARD)),
  }));

  const shouldBlock = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) =>
      dirty.current.size > 0 &&
      nextLocation.pathname !== '/login' &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search),
    [],
  );
  const blocker = useBlocker(shouldBlock);

  useEffect(() => {
    if (blocker.state !== 'blocked' || asking.current) return;
    asking.current = true;
    void confirm(DISCARD).then((accepted) => {
      asking.current = false;
      if (accepted) blocker.proceed();
      else blocker.reset();
    });
  }, [blocker, confirm]);

  useBeforeUnload(
    useCallback((event: BeforeUnloadEvent) => {
      if (dirty.current.size > 0) event.preventDefault();
    }, []),
  );

  return <GuardContext.Provider value={guard}>{children}</GuardContext.Provider>;
}

function useGuard(): Guard {
  const guard = useContext(GuardContext);
  if (!guard) throw new Error('UnsavedChangesProvider fehlt.');
  return guard;
}

/** Meldet, ob ein Abschnitt ungespeicherte Änderungen hat. */
export function useUnsavedChanges(dirty: boolean) {
  const guard = useGuard();
  const id = useId();
  useEffect(() => {
    guard.mark(id, dirty);
    return () => guard.mark(id, false);
  }, [guard, id, dirty]);
}

/** Vergleicht einen Entwurf mit dem zuletzt geladenen oder gespeicherten Stand. */
export function useSavedBaseline<T>(current: T): (saved: T) => void {
  const [baseline, setBaseline] = useState(() => JSON.stringify(current));
  useUnsavedChanges(JSON.stringify(current) !== baseline);
  return (saved) => setBaseline(JSON.stringify(saved));
}

/** Rückfrage vor einem Wechsel innerhalb der Seite, etwa zwischen Tabs. */
export function useConfirmLeave(): () => Promise<boolean> {
  return useGuard().confirmLeave;
}
