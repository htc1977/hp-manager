import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import type { PatientListResponse } from '@hp/shared';
import { api } from '../api';
import { FieldLabel } from '../components/validated-form';

export type PatientChoice = { id: number; name: string };

export function PatientFilter({
  selected,
  onSelect,
  activeOnly = false,
  changeLabel,
  required = false,
}: {
  selected: PatientChoice | null;
  onSelect: (patient: PatientChoice | null) => void;
  activeOnly?: boolean;
  /** Stellt den Button zum Wechseln neben die Anzeige. */
  changeLabel?: string;
  /** Kennzeichnet die Auswahl als Pflicht. Die Meldung trägt das Formular. */
  required?: boolean;
}) {
  const listId = useId();
  const caption = required ? <FieldLabel required>Patient</FieldLabel> : 'Patient';
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<PatientChoice[]>([]);
  const [searched, setSearched] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(searchInput), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const term = query.trim();
    if (term.length === 0) {
      setMatches([]);
      setSearched(false);
      return;
    }
    const controller = new AbortController();
    const params = new URLSearchParams({
      activeOnly: activeOnly ? 'true' : 'false',
      q: term,
      page: '1',
    });
    api<PatientListResponse>(`/api/patients?${params}`, { signal: controller.signal })
      .then((result) => {
        setMatches(result.items.map((item) => ({ id: item.id, name: item.name })));
        setSearched(true);
        setActiveIndex(0);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setMatches([]);
        setSearched(true);
      });
    return () => controller.abort();
  }, [query, activeOnly]);

  function choose(patient: PatientChoice) {
    onSelect(patient);
    setSearchInput('');
    setQuery('');
    setMatches([]);
    setSearched(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setSearchInput('');
      setQuery('');
      setMatches([]);
      setSearched(false);
      return;
    }
    if (matches.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((current) => (current + 1) % matches.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((current) => (current - 1 + matches.length) % matches.length);
    } else if (event.key === 'Enter') {
      const match = matches[activeIndex];
      if (match) {
        event.preventDefault();
        choose(match);
      }
    }
  }

  if (selected && changeLabel) {
    return (
      <div className="picker-row" role="group" aria-labelledby={listId}>
        <span id={listId} className="editor-label">
          {caption}
        </span>
        <div className="picker-row-control">
          <span className="picker-chosen">
            <span title={selected.name}>{selected.name}</span>
          </span>
          <button type="button" className="button ghost" onClick={() => onSelect(null)}>
            {changeLabel}
          </button>
        </div>
      </div>
    );
  }

  if (selected) {
    return (
      <label className="field picker">
        Patient
        <span className="picker-chosen">
          <span>{selected.name}</span>
          <button type="button" className="button ghost" onClick={() => onSelect(null)}>
            Zurücksetzen
          </button>
        </span>
      </label>
    );
  }

  return (
    <label className="field picker">
      {caption}
      <input
        type="search"
        name="patient"
        aria-label="Patienten suchen"
        aria-controls={listId}
        aria-autocomplete="list"
        placeholder="Patienten suchen"
        value={searchInput}
        onChange={(event) => setSearchInput(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {matches.length > 0 ? (
        <ul className="picker-list" id={listId} role="listbox">
          {matches.map((patient, index) => (
            <li key={patient.id} role="option" aria-selected={index === activeIndex}>
              <button
                type="button"
                className={index === activeIndex ? 'is-active' : undefined}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(patient)}
              >
                {patient.name}
              </button>
            </li>
          ))}
        </ul>
      ) : searched && query.trim().length > 0 ? (
        <p className="muted">Kein Patient gefunden</p>
      ) : null}
    </label>
  );
}
