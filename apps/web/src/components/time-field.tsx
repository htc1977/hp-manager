import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { CLOCK_FORMAT_ERROR, parseClock } from '@hp/shared';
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
  onChange,
}: {
  label: string;
  value: string;
  disabled?: boolean;
  error?: string | null;
  onChange: (next: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const open = active !== null && !disabled;
  const shown = disabled || editing ? null : parseClock(value) ? error : CLOCK_FORMAT_ERROR;

  useEffect(() => {
    const box = list.current;
    const option = active === null ? null : box?.children[active];
    if (!box || !(option instanceof HTMLElement)) return;
    const top = option.offsetTop;
    if (top < box.scrollTop || top + option.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = top - box.clientHeight / 2;
    }
  }, [active]);

  function commit(raw = value) {
    setActive(null);
    setEditing(false);
    const parsed = parseClock(raw);
    if (parsed && parsed !== value) onChange(parsed);
  }

  function openList() {
    const current = parseClock(value) ?? '08:00';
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
      commit(active === null ? value : CHOICES[active]);
    }
  }

  return (
    <div className="time-field field-short">
      <div className="time-field-control">
        <input
          ref={input}
          type="text"
          role="combobox"
          inputMode="numeric"
          autoComplete="off"
          spellCheck={false}
          placeholder="HH:MM"
          value={value}
          disabled={disabled}
          aria-label={label}
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          aria-activedescendant={open ? `${id}-${active}` : undefined}
          aria-invalid={shown ? true : undefined}
          aria-describedby={shown ? `${id}-error` : undefined}
          onChange={(event) => {
            onChange(event.target.value);
            setEditing(true);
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
      {shown ? (
        <span className="field-error" id={`${id}-error`} role="alert">
          {shown}
        </span>
      ) : null}
    </div>
  );
}
