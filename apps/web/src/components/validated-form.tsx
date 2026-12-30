import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { fieldMessage } from './validation';

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

type Problem = { id: string; control: Control; host: HTMLElement; message: string };

let nextId = 0;
const ids = new WeakMap<Control, string>();

function idOf(control: Control): string {
  let id = ids.get(control);
  if (!id) {
    nextId += 1;
    id = `field-error-${nextId}`;
    ids.set(control, id);
  }
  return id;
}

function isControl(element: Element): element is Control {
  return (
    element instanceof HTMLInputElement ||
    element instanceof HTMLSelectElement ||
    element instanceof HTMLTextAreaElement
  );
}

function messageOf(control: Control): string | null {
  const custom = control.getAttribute('data-error');
  // Versteckte Stellvertreter tragen ihre Meldung selbst.
  if (control.hasAttribute('data-proxy')) return custom || null;
  if (control.disabled || control.closest('[hidden]')) return null;
  if (!control.willValidate) return custom || null;
  const input = control instanceof HTMLInputElement ? control : null;
  return fieldMessage({
    type: control.type,
    value: control.value,
    required: control.required,
    validity: control.validity,
    min: input?.min,
    max: input?.max,
    step: input?.step || undefined,
    minLength: 'minLength' in control ? control.minLength : undefined,
    maxLength: 'maxLength' in control ? control.maxLength : undefined,
    custom,
    patternMessage: control.getAttribute('data-pattern-message'),
  });
}

/** Zusammengesetzte Felder tragen `data-field` und melden Fehler an ihrem Stellvertreter. */
function groupOf(control: Control): HTMLElement | null {
  return control.closest<HTMLElement>('[data-field]');
}

function targetOf(control: Control): HTMLElement {
  const group = groupOf(control);
  if (!group || !control.hasAttribute('data-proxy')) return control;
  return (
    group.querySelector<HTMLElement>(
      '[contenteditable="true"], textarea:not([hidden]), input:not([type="hidden"])',
    ) ?? group
  );
}

function problemsOf(form: HTMLFormElement): Problem[] {
  const problems: Problem[] = [];
  for (const control of Array.from(form.elements)) {
    if (!isControl(control)) continue;
    if (control.type === 'hidden' && !control.hasAttribute('data-proxy')) continue;
    const message = messageOf(control);
    if (!message) continue;
    const anchor = control.closest<HTMLElement>('.unit-input') ?? control;
    const host = groupOf(control) ?? control.closest('label') ?? anchor.parentElement;
    if (host) problems.push({ id: idOf(control), control, host, message });
  }
  return problems;
}

function describedBy(target: HTMLElement, id: string, on: boolean) {
  const rest = (target.getAttribute('aria-describedby') ?? '')
    .split(/\s+/)
    .filter((entry) => entry && entry !== id);
  if (on) rest.push(id);
  if (rest.length > 0) target.setAttribute('aria-describedby', rest.join(' '));
  else target.removeAttribute('aria-describedby');
}

function mark(target: HTMLElement, id: string, on: boolean) {
  if (on) target.setAttribute('aria-invalid', 'true');
  else target.removeAttribute('aria-invalid');
  describedBy(target, id, on);
}

const ROWS = '.form-grid.sized, .timing-fields, .form-row';

/** Platz unter dem Eingabefeld, den Hinweise und Meldungen einnehmen. */
function spaceBelow(item: HTMLElement): number {
  const notes = Array.from(
    item.querySelectorAll<HTMLElement>(
      ':scope > :is(.field-error, .field-help), :scope > label > .field-error',
    ),
  );
  const first = notes[0];
  if (!first || !(item instanceof HTMLLabelElement || item.hasAttribute('data-field'))) return 0;
  const gap = parseFloat(getComputedStyle(first.parentElement ?? item).rowGap) || 0;
  const margin = parseFloat(getComputedStyle(first).marginTop) || 0;
  return item.getBoundingClientRect().bottom - first.getBoundingClientRect().top + gap + margin;
}

/**
 * Hält die Eingabefelder einer unten bündigen Zeile auf gleicher Höhe,
 * wenn unter einzelnen Feldern ein Hinweis oder eine Meldung steht.
 */
function alignRows(form: HTMLFormElement) {
  const containers = Array.from(form.querySelectorAll<HTMLElement>(ROWS));
  if (form.matches(ROWS)) containers.push(form);
  for (const container of containers) {
    const items = Array.from(container.children).filter(
      (child): child is HTMLElement => child instanceof HTMLElement && child.offsetParent !== null,
    );
    for (const item of items) item.removeAttribute('data-below');
    if (getComputedStyle(container).flexDirection !== 'row') continue;
    const below = items.map(spaceBelow);
    if (below.every((value) => value === 0)) continue;
    const rows = new Map<number, number[]>();
    items.forEach((item, index) => {
      const bottom = Math.round(item.getBoundingClientRect().bottom);
      rows.set(bottom, [...(rows.get(bottom) ?? []), index]);
    });
    for (const row of rows.values()) {
      const most = Math.max(...row.map((index) => below[index] ?? 0));
      for (const index of row) {
        const rest = most - (below[index] ?? 0);
        const item = items[index];
        if (item && rest > 0) {
          item.style.setProperty('--field-below', `${rest}px`);
          item.setAttribute('data-below', '');
        }
      }
    }
  }
}

/**
 * Formular mit deutscher Prüfung am Feld statt der Meldungen des Browsers.
 * Gelesen werden die üblichen Attribute und zusätzlich `data-error`.
 */
export function ValidatedForm({
  onSubmit,
  children,
  ...props
}: ComponentProps<'form'> & {
  onSubmit: (event: FormEvent<HTMLFormElement>) => unknown;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [hintHost, setHintHost] = useState<HTMLElement | null>(null);
  const [problems, setProblems] = useState<Problem[] | null>(null);
  const marked = useRef(new Map<HTMLElement, string>());
  const checking = problems !== null;

  function show(next: Problem[]) {
    setProblems(next.length > 0 ? next : null);
  }

  function refresh() {
    if (!form.current) return;
    const next = problemsOf(form.current);
    setProblems((current) => {
      if (current === null) return null;
      if (next.length === 0) return null;
      const same =
        next.length === current.length &&
        next.every(
          (item, index) =>
            item.control === current[index]?.control && item.message === current[index]?.message,
        );
      return same ? current : next;
    });
  }

  // Nach jedem Rendern folgen die Meldungen den Eingaben.
  useEffect(() => {
    const element = form.current;
    // Der Hinweis zum Sternchen steht neben den letzten Aktionen des Formulars.
    const actions = Array.from(element?.querySelectorAll<HTMLElement>('.form-actions') ?? []);
    const needed = element?.querySelector(':required:not(:disabled), [data-required]');
    setHintHost(needed ? (actions[actions.length - 1] ?? null) : null);
    const wanted = new Map<HTMLElement, string>();
    for (const problem of problems ?? []) {
      wanted.set(targetOf(problem.control), problem.id);
      const group = groupOf(problem.control);
      if (group && problem.control.hasAttribute('data-proxy')) wanted.set(group, problem.id);
    }
    for (const [target, id] of marked.current) if (!wanted.has(target)) mark(target, id, false);
    for (const [target, id] of wanted) mark(target, id, true);
    marked.current = wanted;
    if (checking) refresh();
  });

  useLayoutEffect(() => {
    if (form.current) alignRows(form.current);
  });

  useEffect(() => {
    const element = form.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === width) return;
      width = element.clientWidth;
      alignRows(element);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = form.current;
    if (!checking || !element) return;
    let timer = 0;
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh);
    };
    element.addEventListener('input', later);
    element.addEventListener('change', later);
    return () => {
      window.clearTimeout(timer);
      element.removeEventListener('input', later);
      element.removeEventListener('change', later);
    };
  }, [checking]);

  useEffect(
    () => () => {
      for (const [target, id] of marked.current) mark(target, id, false);
    },
    [],
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    if (event.target !== event.currentTarget) return;
    const found = problemsOf(event.currentTarget);
    show(found);
    const first = found[0];
    if (first) {
      event.preventDefault();
      targetOf(first.control).focus();
      return;
    }
    void onSubmit(event);
  }

  return (
    <form {...props} ref={form} noValidate onSubmit={submit}>
      {children}
      {hintHost ? createPortal(<RequiredHint />, hintHost) : null}
      {(problems ?? []).map((problem) =>
        createPortal(
          <span className="field-error" id={problem.id} role="alert">
            {problem.message}
          </span>,
          problem.host,
          problem.id,
        ),
      )}
    </form>
  );
}

/** Stellvertreter für zusammengesetzte Felder in einem Container mit `data-field`. */
export function FieldProxy({ error }: { error: string | null | undefined }) {
  return <input type="hidden" data-proxy="" data-error={error || undefined} />;
}

/**
 * Beschriftung eines Feldes. Das Sternchen setzt das Stylesheet, wenn das Feld Pflicht ist.
 * `required` zeigt es auch ohne zugehöriges Eingabefeld.
 */
export function FieldLabel({ children, required }: { children: ReactNode; required?: boolean }) {
  return (
    <span className="field-label" data-required={required ? '' : undefined}>
      {children}
      {required ? <span className="sr-only"> (Pflichtfeld)</span> : null}
    </span>
  );
}

export function RequiredHint() {
  return (
    <p className="required-hint">
      <span aria-hidden="true">* Pflichtfeld</span>
      <span className="sr-only">Mit Sternchen markierte Felder sind Pflicht.</span>
    </p>
  );
}

/** Eingabefeld mit sichtbarer Einheit am rechten Rand. */
export function UnitInput({ unit, children }: { unit: string; children: ReactNode }) {
  return (
    <span className={unit.length > 2 ? 'unit-input wide' : 'unit-input'}>
      {children}
      <span>{unit}</span>
    </span>
  );
}
