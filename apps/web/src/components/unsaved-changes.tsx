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
import { dangerConfirmOptions } from './danger-action';
import { useConfirm } from './confirm-dialog';
import { UnsavedGuard, hasChanged, snapshot, withDefaults } from './unsaved-guard';

export const DISCARD_CONFIRM = {
  ...dangerConfirmOptions('other', {
    title: 'Ungespeicherte Änderungen verwerfen?',
    description: 'Die ungespeicherten Änderungen auf dieser Seite gehen verloren.',
    confirmLabel: 'Verwerfen',
  }),
  cancelLabel: 'Hier bleiben',
};

type Guard = {
  state: UnsavedGuard;
  confirmLeave: () => Promise<boolean>;
  confirmDiscard: (id: string) => Promise<boolean>;
};

const GuardContext = createContext<Guard | null>(null);

/** Fragt vor dem Verlassen einer Seite nach, solange ein Abschnitt ungespeicherte Änderungen meldet. */
export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const confirm = useConfirm();
  const asking = useRef(false);
  const [state] = useState(() => new UnsavedGuard());
  const [guard] = useState<Guard>(() => {
    const ask = () => confirm(DISCARD_CONFIRM);
    return {
      state,
      confirmLeave: () => state.leave(ask),
      confirmDiscard: (id) => state.leave(ask, id),
    };
  });

  const shouldBlock = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) => state.shouldBlock(currentLocation, nextLocation),
    [state],
  );
  const blocker = useBlocker(shouldBlock);

  useEffect(() => {
    if (blocker.state !== 'blocked' || asking.current) return;
    asking.current = true;
    void confirm(DISCARD_CONFIRM).then((accepted) => {
      asking.current = false;
      if (accepted) {
        state.discard();
        blocker.proceed();
      } else blocker.reset();
    });
  }, [blocker, confirm, state]);

  useBeforeUnload(
    useCallback(
      (event: BeforeUnloadEvent) => {
        if (state.hasChanges) event.preventDefault();
      },
      [state],
    ),
  );

  return <GuardContext.Provider value={guard}>{children}</GuardContext.Provider>;
}

function useGuard(): Guard {
  const guard = useContext(GuardContext);
  if (!guard) throw new Error('UnsavedChangesProvider fehlt.');
  return guard;
}

/** Meldet, ob ein Abschnitt ungespeicherte Änderungen hat. `discard` setzt sie beim Verwerfen zurück. */
export function useUnsavedChanges(dirty: boolean, discard?: () => void): string {
  const { state } = useGuard();
  const id = useId();
  const latest = useRef(discard);
  useEffect(() => {
    latest.current = discard;
  });
  useEffect(() => {
    state.mark(id, dirty, () => latest.current?.());
    return () => state.mark(id, false);
  }, [state, id, dirty]);
  return id;
}

/** Vergleicht einen Entwurf mit dem zuletzt geladenen oder gespeicherten Stand. */
export function useSavedBaseline<T>(current: T): {
  dirty: boolean;
  markSaved: (saved: T) => void;
} {
  const [baseline, setBaseline] = useState(() => snapshot(current));
  const dirty = hasChanged(current, baseline);
  useUnsavedChanges(dirty);
  return { dirty, markSaved: (saved) => setBaseline(snapshot(saved)) };
}

/** Schutz für ein Kernformular. `reset` stellt beim Verwerfen den Ausgangsstand wieder her. */
export function useFormGuard<T extends object>(current: T, reset: (saved: T) => void) {
  const [baseline, setBaseline] = useState(() => snapshot(current));
  const dirty = hasChanged(current, baseline);
  const id = useUnsavedChanges(dirty, () => reset(JSON.parse(baseline) as T));
  const { confirmDiscard } = useGuard();

  return {
    dirty,
    markSaved: (saved: T = current) => setBaseline(snapshot(saved)),
    adoptDefaults: (defaults: Partial<T>) =>
      setBaseline((saved) => withDefaults<T>(saved, defaults)),
    /** Verwirft nach Rückfrage nur die Änderungen dieses Formulars. */
    cancel: async (leave: () => void) => {
      if (await confirmDiscard(id)) leave();
    },
  };
}

/** Gibt die Navigation frei, bevor eine Seite nach dem Speichern weiterleitet. */
export function useReleaseUnsaved(): () => void {
  const { state } = useGuard();
  return useCallback(() => state.release(), [state]);
}

/** Rückfrage vor einem Wechsel innerhalb der Seite, etwa zwischen Tabs. */
export function useConfirmLeave(): () => Promise<boolean> {
  return useGuard().confirmLeave;
}
