import { useEffect, useState } from 'react';

/** Uhrzeit im 24-Stunden-Format. Nimmt `HH:MM` und `HHMM` entgegen. */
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

  useEffect(() => {
    setText(value);
    setLocalError(null);
  }, [value]);

  function commit() {
    const parsed = parseClock(text);
    if (!parsed) {
      setLocalError('Bitte eine Uhrzeit als HH:MM eintragen, zum Beispiel 08:30.');
      return;
    }
    setText(parsed);
    const problem = onCommit(parsed);
    setLocalError(problem);
  }

  return (
    <label>
      {label}
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        placeholder="HH:MM"
        value={text}
        disabled={disabled}
        aria-invalid={localError || error ? true : undefined}
        onChange={(event) => {
          setText(event.target.value);
          setLocalError(null);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          }
        }}
      />
      {localError || error ? <span className="field-error">{localError ?? error}</span> : null}
    </label>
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
