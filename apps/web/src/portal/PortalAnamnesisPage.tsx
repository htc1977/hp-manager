import { useEffect, useRef, useState } from 'react';
import type { AnamnesisAnswers, AnamnesisField, PortalAnamnesis } from '@hp/shared';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError, api } from '../api';
import { AnamnesisFieldInputs } from '../anamnesis/AnamnesisForm';
import { useConfirm } from '../components/confirm-dialog';
import { RequiredHint } from '../components/validated-form';

export function PortalAnamnesisPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const [sheet, setSheet] = useState<PortalAnamnesis | null>(null);
  const [answers, setAnswers] = useState<AnamnesisAnswers>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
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
    const empty = emptyLabels(sheet.fields, answersRef.current);
    const accepted = await confirm({
      title: 'Bogen abschließen?',
      description:
        empty.length > 0
          ? `Noch leer: ${empty.join(', ')}. Ihre Angaben im Bogen „${sheet.templateName}“ gehen an die Praxis. Sie können den Bogen danach weiter ändern.`
          : `Ihre Angaben im Bogen „${sheet.templateName}“ gehen an die Praxis. Sie können den Bogen danach weiter ändern.`,
      confirmLabel: 'Abschließen und senden',
    });
    if (!accepted) return;
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    setFinishing(true);
    setError(null);
    const snapshot = answersRef.current;
    const pending = queue.current
      .catch(() => undefined)
      .then(() =>
        api(`/api/portal/anamneses/${sheet.id}/finish`, {
          method: 'POST',
          body: JSON.stringify({ answers: snapshot }),
        }),
      );
    queue.current = pending.then(
      () => undefined,
      () => undefined,
    );
    try {
      await pending;
      setDone(true);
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

  if (done) {
    return (
      <section className="portal-fill">
        <h2>Vielen Dank. Ihre Angaben sind bei der Praxis angekommen.</h2>
        <p>Sie können den Bogen später weiter ändern.</p>
        <p className="portal-links">
          <button type="button" className="button" onClick={() => navigate('/portal#anamnesen')}>
            Zur Übersicht
          </button>
        </p>
      </section>
    );
  }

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
      {sheet ? (
        <div className="form-actions">
          {sheet.fields.some((field) => field.required) ? <RequiredHint /> : null}
          <button
            type="button"
            className="button finish"
            disabled={finishing}
            onClick={() => void finish()}
          >
            {finishing ? 'Wird abgeschlossen …' : 'Bogen abschließen und an die Praxis senden'}
          </button>
        </div>
      ) : null}
    </section>
  );
}

function emptyLabels(fields: AnamnesisField[], answers: AnamnesisAnswers): string[] {
  return fields
    .filter((field) => {
      const value = answers[field.key];
      if (Array.isArray(value)) return value.length === 0;
      return !value || value.trim().length === 0;
    })
    .map((field) => field.label);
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
