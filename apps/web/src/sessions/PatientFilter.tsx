import { useEffect, useState } from 'react';
import type { PatientListResponse } from '@hp/shared';
import { api } from '../api';

export type PatientChoice = { id: number; name: string };

export function PatientFilter({
  selected,
  onSelect,
}: {
  selected: PatientChoice | null;
  onSelect: (patient: PatientChoice | null) => void;
}) {
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<PatientChoice[]>([]);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(searchInput), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const term = query.trim();
    if (term.length === 0) {
      setMatches([]);
      return;
    }
    const controller = new AbortController();
    const params = new URLSearchParams({ activeOnly: 'false', q: term, page: '1' });
    api<PatientListResponse>(`/api/patients?${params}`, { signal: controller.signal })
      .then((result) => setMatches(result.items.map((item) => ({ id: item.id, name: item.name }))))
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setMatches([]);
      });
    return () => controller.abort();
  }, [query]);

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
      Patient
      <input
        type="search"
        name="patient"
        aria-label="Patienten suchen"
        placeholder="Patienten suchen"
        value={searchInput}
        onChange={(event) => setSearchInput(event.target.value)}
      />
      {matches.length > 0 ? (
        <ul className="picker-list">
          {matches.map((patient) => (
            <li key={patient.id}>
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onSelect(patient);
                  setSearchInput('');
                  setQuery('');
                  setMatches([]);
                }}
              >
                {patient.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </label>
  );
}
