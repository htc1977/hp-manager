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

const DISCARD = {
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
};

const GuardContext = createContext<Guard | null>(null);

/** Fragt vor dem Verlassen einer Seite nach, solange ein Abschnitt ungespeicherte Änderungen meldet. */
export function UnsavedChangesProvider({ children }: { children: ReactNode }) {
  const confirm = useConfirm();
  const asking = useRef(false);
  const [state] = useState(() => new UnsavedGuard());
  const confirmLeave = useCallback(async () => {
    if (!state.hasChanges) return true;
    if (!(await confirm(DISCARD))) return false;
    state.discard();
    return true;
  }, [confirm, state]);
  const [guard] = useState<Guard>(() => ({ state, confirmLeave }));

  const shouldBlock = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) => state.shouldBlock(currentLocation, nextLocation),
    [state],
  );
  const blocker = useBlocker(shouldBlock);

  useEffect(() => {
    if (blocker.state !== 'blocked' || asking.current) return;
    asking.current = true;
    void confirm(DISCARD).then((accepted) => {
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
export function useUnsavedChanges(dirty: boolean, discard?: () => void) {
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

/** Ob sich ein Entwurf geändert hat, ohne ihn für die Rückfrage anzumelden. */
export function useHasChanges<T>(current: T): boolean {
  const [baseline] = useState(() => snapshot(current));
  return hasChanged(current, baseline);
}

/** Schutz für ein Kernformular. `reset` stellt beim Verwerfen den Ausgangsstand wieder her. */
export function useFormGuard<T extends object>(current: T, reset: (saved: T) => void) {
  const [baseline, setBaseline] = useState(() => snapshot(current));
  const dirty = hasChanged(current, baseline);
  useUnsavedChanges(dirty, () => reset(JSON.parse(baseline) as T));
  const confirmLeave = useConfirmLeave();

  return {
    dirty,
    markSaved: (saved: T = current) => setBaseline(snapshot(saved)),
    adoptDefaults: (defaults: Partial<T>) =>
      setBaseline((saved) => withDefaults<T>(saved, defaults)),
    cancel: async (leave: () => void) => {
      if (await confirmLeave()) leave();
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
