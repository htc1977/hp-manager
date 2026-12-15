import { useEffect, useRef, useState } from 'react';
import type { AnamnesisAnswers, PortalAnamnesis } from '@hp/shared';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError, api } from '../api';
import { AnamnesisFieldInputs } from '../anamnesis/AnamnesisForm';

export function PortalAnamnesisPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [sheet, setSheet] = useState<PortalAnamnesis | null>(null);
  const [answers, setAnswers] = useState<AnamnesisAnswers>({});
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [finishing, setFinishing] = useState(false);
  const skipSave = useRef(true);
  const timer = useRef<number | null>(null);
  const queue = useRef(Promise.resolve());
  const answersRef = useRef(answers);
  answersRef.current = answers;

  useEffect(() => {
    const controller = new AbortController();
    api<PortalAnamnesis>(`/api/portal/anamneses/${id}`, { signal: controller.signal })
      .then((row) => {
        skipSave.current = true;
        setSheet(row);
        setAnswers(row.answers);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(caught instanceof ApiError ? caught.message : 'Der Bogen ist nicht erreichbar.');
      });
    return () => controller.abort();
  }, [id]);

  useEffect(() => {
    if (!sheet) return;
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    setSaveState('saving');
    if (timer.current !== null) window.clearTimeout(timer.current);
    const pending = answers;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      enqueue(sheet.id, pending, queue, setSaveState, setError);
    }, 300);
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, [answers, sheet]);

  function onChange(key: string, value: string | string[]) {
    setAnswers((current) => ({ ...current, [key]: value }));
  }

  async function finish() {
    if (!sheet || finishing) return;
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    setFinishing(true);
    setError(null);
    const snapshot = answersRef.current;
    const done = queue.current
      .catch(() => undefined)
      .then(() =>
        api(`/api/portal/anamneses/${sheet.id}/finish`, {
          method: 'POST',
          body: JSON.stringify({ answers: snapshot }),
        }),
      );
    queue.current = done.then(
      () => undefined,
      () => undefined,
    );
    try {
      await done;
      navigate('/portal', { replace: true });
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Die Anamnese konnte nicht abgeschlossen werden.',
      );
      setFinishing(false);
    }
  }

  if (!sheet && !error) return <p>Bogen wird geladen …</p>;

  return (
    <section className="portal-fill">
      <p className="crumb">
        <Link to="/portal">Anamnesen</Link>
      </p>
      <h2>{sheet?.templateName ?? 'Anamnese'}</h2>
      {error ? <p className="banner error">{error}</p> : null}
      {sheet ? (
        <div className="form-grid flat">
          <AnamnesisFieldInputs fields={sheet.fields} answers={answers} onChange={onChange} />
        </div>
      ) : null}
      <p className="save-state muted" aria-live="polite">
        {saveState === 'saving' ? 'Wird gespeichert …' : null}
        {saveState === 'saved' ? 'Gespeichert' : null}
        {saveState === 'error' ? 'Speichern fehlgeschlagen' : null}
      </p>
      <div className="form-actions">
        <button
          type="button"
          className="button finish"
          disabled={!sheet || finishing}
          onClick={() => void finish()}
        >
          {finishing ? 'Wird abgeschlossen …' : 'Anamnese beendet'}
        </button>
      </div>
    </section>
  );
}

function enqueue(
  id: number,
  answers: AnamnesisAnswers,
  queue: { current: Promise<void> },
  setSaveState: (state: 'idle' | 'saving' | 'saved' | 'error') => void,
  setError: (message: string | null) => void,
): void {
  queue.current = queue.current
    .catch(() => undefined)
    .then(async () => {
      await api(`/api/portal/anamneses/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ answers }),
      });
      setSaveState('saved');
      setError(null);
    })
    .catch((caught: unknown) => {
      setSaveState('error');
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Die Antwort konnte nicht gespeichert werden.',
      );
    });
}
