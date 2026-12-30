import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { PATIENT_TABS, tabFades, tabScrollEdges, tabScrollLeft, type PatientTab } from './tabs';

/** Einzeilige Tab-Leiste. Auswahl und Tastaturbedienung bleiben bei der Seite. */
export function PatientTabBar({
  active,
  onSelect,
  onKeyDown,
}: {
  active: PatientTab;
  onSelect: (tab: PatientTab) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);
  const [edges, setEdges] = useState({ before: false, after: false });

  const measure = useCallback(() => {
    const outer = frame.current;
    const bar = list.current;
    if (!outer || !bar) return;
    const content = Array.from(bar.children).reduce(
      (sum, child) => sum + (child as HTMLElement).offsetWidth,
      0,
    );
    setOverflow(content > outer.clientWidth + 1);
    const tab = bar.querySelector<HTMLElement>('[aria-selected="true"]');
    if (tab) {
      const fades = tabFades(bar, { left: tab.offsetLeft, width: tab.offsetWidth });
      bar.style.setProperty('--fade-before-max', `${fades.before}px`);
      bar.style.setProperty('--fade-after-max', `${fades.after}px`);
    }
    const next = tabScrollEdges(bar);
    setEdges((old) => (old.before === next.before && old.after === next.after ? old : next));
  }, []);

  const reveal = useCallback(() => {
    const bar = list.current;
    const tab = bar?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!bar || !tab) return;
    bar.scrollLeft = tabScrollLeft(bar, { left: tab.offsetLeft, width: tab.offsetWidth });
    measure();
  }, [measure]);

  useLayoutEffect(() => {
    const bar = list.current;
    // Der Fokus folgt der Auswahl, damit er nicht auf einem weggescrollten Tab bleibt.
    if (bar?.contains(document.activeElement)) {
      bar.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
    }
    reveal();
  }, [active, reveal]);

  useLayoutEffect(() => reveal(), [overflow, reveal]);

  useEffect(() => {
    if (!frame.current) return;
    const observer = new ResizeObserver(reveal);
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, [reveal]);

  function scroll(direction: -1 | 1) {
    const bar = list.current;
    bar?.scrollBy({ left: direction * bar.clientWidth * 0.7, behavior: 'smooth' });
  }

  const arrow = (direction: -1 | 1) => (
    <button
      type="button"
      className="icon-button"
      tabIndex={-1}
      aria-hidden="true"
      title={direction < 0 ? 'Vorherige Tabs' : 'Weitere Tabs'}
      disabled={direction < 0 ? !edges.before : !edges.after}
      onClick={() => scroll(direction)}
    >
      {direction < 0 ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />}
    </button>
  );

  return (
    <div className="tab-bar" ref={frame}>
      {overflow ? arrow(-1) : null}
      <div
        ref={list}
        className={['patient-tabs', edges.before && 'has-before', edges.after && 'has-after']
          .filter(Boolean)
          .join(' ')}
        role="tablist"
        aria-label="Patientenakte"
        onKeyDown={onKeyDown}
        onScroll={measure}
      >
        {PATIENT_TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            id={`tab-${item.key}`}
            aria-selected={active === item.key}
            aria-controls={`panel-${item.key}`}
            onClick={() => onSelect(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {overflow ? arrow(1) : null}
    </div>
  );
}
