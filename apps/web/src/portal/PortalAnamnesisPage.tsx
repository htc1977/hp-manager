import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { AnamnesisAnswers, AnamnesisField, PortalAnamnesis } from '@hp/shared';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError, api } from '../api';
import { AnamnesisAnswersView } from '../anamnesis/AnamnesisAnswers';
import { AnamnesisFieldInputs } from '../anamnesis/AnamnesisForm';
import { useConfirm } from '../components/confirm-dialog';
import { ValidatedForm } from '../components/validated-form';

export function PortalAnamnesisPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const [sheet, setSheet] = useState<PortalAnamnesis | null>(null);
  const [answers, setAnswers] = useState<AnamnesisAnswers>({});
  const [error, setError] = useState<string | null>(null);
  const [thanks, setThanks] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [finishing, setFinishing] = useState(false);
  const [reopening, setReopening] = useState(false);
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
        setThanks(false);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(caught instanceof ApiError ? caught.message : 'Der Bogen ist nicht erreichbar.');
      });
    return () => controller.abort();
  }, [id]);

  useEffect(() => {
    if (!sheet || sheet.submitted) return;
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

  async function finish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sheet || finishing || sheet.submitted) return;
    const empty = emptyOptionalLabels(sheet.fields, answersRef.current);
    const accepted = await confirm({
      title: 'Bogen abschließen?',
      description:
        empty.length > 0
          ? `Noch leer: ${empty.join(', ')}. Ihre Angaben im Bogen „${sheet.templateName}“ gehen an die Praxis.`
          : `Ihre Angaben im Bogen „${sheet.templateName}“ gehen an die Praxis.`,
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
      skipSave.current = true;
      setSheet((current) => (current ? { ...current, submitted: true } : current));
      setThanks(true);
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Die Anamnese konnte nicht abgeschlossen werden.',
      );
      setFinishing(false);
    }
  }

  async function reopen() {
    if (!sheet || reopening) return;
    setReopening(true);
    setError(null);
    try {
      const next = await api<PortalAnamnesis>(`/api/portal/anamneses/${sheet.id}/reopen`, {
        method: 'POST',
      });
      skipSave.current = true;
      setSheet(next);
      setAnswers(next.answers);
      setThanks(false);
      setFinishing(false);
      setSaveState('idle');
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Der Bogen konnte nicht geöffnet werden.',
      );
    } finally {
      setReopening(false);
    }
  }

  if (!sheet && !error) return <p>Bogen wird geladen …</p>;

  if (sheet?.submitted) {
    return (
      <section className="portal-fill">
        <p className="crumb">
          <Link to="/portal">Anamnesen</Link>
        </p>
        <h2>
          {thanks
            ? 'Vielen Dank. Ihre Angaben sind bei der Praxis angekommen.'
            : sheet.templateName}
        </h2>
        {thanks ? (
          <p>Ihre Angaben sind bei der Praxis. Der Bogen ist jetzt schreibgeschützt.</p>
        ) : null}
        {!thanks ? (
          <p className="muted">
            Ihre Angaben sind bei der Praxis. Sie können den Bogen bei Bedarf ändern.
          </p>
        ) : null}
        {error ? <p className="banner error">{error}</p> : null}
        <AnamnesisAnswersView fields={sheet.fields} answers={answers} />
        <p className="portal-links">
          <button type="button" className="button" onClick={() => navigate('/portal#anamnesen')}>
            Zur Übersicht
          </button>
          <button
            type="button"
            className="button ghost"
            disabled={reopening}
            onClick={() => void reopen()}
          >
            {reopening ? 'Wird geöffnet …' : 'Angaben ändern'}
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
        <ValidatedForm className="stack" onSubmit={finish}>
          <div className="form-grid flat">
            <AnamnesisFieldInputs
              fields={sheet.fields}
              answers={answers}
              onChange={onChange}
              enforceRequired
            />
          </div>
          <p className="save-state muted" aria-live="polite">
            {saveState === 'saving' ? 'Wird gespeichert …' : null}
            {saveState === 'saved' ? 'Gespeichert' : null}
            {saveState === 'error' ? 'Speichern fehlgeschlagen' : null}
          </p>
          <div className="form-actions">
            <button type="submit" className="button finish" disabled={finishing}>
              {finishing ? 'Wird abgeschlossen …' : 'Bogen abschließen und an die Praxis senden'}
            </button>
          </div>
        </ValidatedForm>
      ) : null}
    </section>
  );
}

function emptyOptionalLabels(fields: AnamnesisField[], answers: AnamnesisAnswers): string[] {
  return fields
    .filter((field) => {
      if (field.required) return false;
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
