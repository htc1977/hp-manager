import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Clock } from 'lucide-react';

const CHOICES = Array.from(
  { length: 96 },
  (_, index) =>
    `${String(Math.floor(index / 4)).padStart(2, '0')}:${String((index % 4) * 15).padStart(2, '0')}`,
);

/** Uhrzeit im 24-Stunden-Format. Nimmt `HH:MM` und `HHMM` entgegen und bietet eine Auswahlliste. */
export function TimeField({
  label,
  value,
  disabled,
  error,
  onCommit,
}: {
  label: string;
  value: string;
  disabled?: boolean;
  error?: string | null;
  onCommit: (next: string) => string | null;
}) {
  const [text, setText] = useState(value);
  const [localError, setLocalError] = useState<string | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const open = active !== null && !disabled;

  useEffect(() => {
    setText(value);
    setLocalError(null);
  }, [value]);

  useEffect(() => {
    const box = list.current;
    const option = active === null ? null : box?.children[active];
    if (!box || !(option instanceof HTMLElement)) return;
    const top = option.offsetTop;
    if (top < box.scrollTop || top + option.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = top - box.clientHeight / 2;
    }
  }, [active]);

  function commit(raw = text) {
    setActive(null);
    const parsed = parseClock(raw);
    if (!parsed) {
      setLocalError('Bitte eine Uhrzeit als HH:MM eintragen, zum Beispiel 08:30.');
      return;
    }
    setText(parsed);
    if (parsed === value && !error) {
      setLocalError(null);
      return;
    }
    const problem = onCommit(parsed);
    setLocalError(problem);
  }

  function openList() {
    const current = parseClock(text) ?? value;
    const index = CHOICES.findIndex((choice) => choice >= current);
    setActive(index < 0 ? CHOICES.length - 1 : index);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (active === null) openList();
      else {
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setActive(Math.min(CHOICES.length - 1, Math.max(0, active + step)));
      }
    } else if (event.key === 'Escape' && active !== null) {
      event.preventDefault();
      setActive(null);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      commit(active === null ? text : CHOICES[active]);
    }
  }

  return (
    <div className="time-field">
      <div className="time-field-control">
        <input
          ref={input}
          type="text"
          role="combobox"
          inputMode="numeric"
          autoComplete="off"
          spellCheck={false}
          placeholder="HH:MM"
          value={text}
          disabled={disabled}
          aria-label={label}
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          aria-activedescendant={open ? `${id}-${active}` : undefined}
          aria-invalid={localError || error ? true : undefined}
          onChange={(event) => {
            setText(event.target.value);
            setLocalError(null);
            setActive(null);
          }}
          onBlur={() => commit()}
          onKeyDown={onKeyDown}
        />
        <button
          type="button"
          className="icon-button"
          tabIndex={-1}
          disabled={disabled}
          aria-label={`${label}: Uhrzeit wählen`}
          title="Uhrzeit wählen"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            input.current?.focus();
            if (open) setActive(null);
            else openList();
          }}
        >
          <Clock size={16} aria-hidden />
        </button>
        {open ? (
          <ul
            ref={list}
            id={id}
            role="listbox"
            aria-label={label}
            className="time-field-list"
            onMouseDown={(event) => event.preventDefault()}
          >
            {CHOICES.map((choice, index) => (
              <li
                key={choice}
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === active}
                onClick={() => commit(choice)}
              >
                {choice}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {localError || error ? <span className="field-error">{localError ?? error}</span> : null}
    </div>
  );
}

export function parseClock(value: string): string | null {
  const compact = value.trim().replace(/\s+/g, '');
  const colon = /^(\d{1,2}):(\d{2})$/.exec(compact);
  const digits = /^(\d{3,4})$/.exec(compact);
  let hour: number;
  let minute: number;
  if (colon) {
    hour = Number(colon[1]);
    minute = Number(colon[2]);
  } else if (digits) {
    const raw = digits[1] ?? '';
    hour = Number(raw.length === 3 ? raw.slice(0, 1) : raw.slice(0, 2));
    minute = Number(raw.slice(-2));
  } else {
    return null;
  }
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}
