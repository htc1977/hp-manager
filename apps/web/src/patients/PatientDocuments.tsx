import { useEffect, useState, type FormEvent } from 'react';
import type { PatientDocumentItem } from '@hp/shared';
import { ApiError, api } from '../api';
import { useConfirm } from '../components/confirm-dialog';
import { Switch } from '../components/switch';
import { formatGermanTimestamp } from './format';

export function PatientDocuments({ patientId }: { patientId: number }) {
  const confirm = useConfirm();
  const [items, setItems] = useState<PatientDocumentItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api<PatientDocumentItem[]>(`/api/patients/${patientId}/documents`, {
      signal: controller.signal,
    })
      .then(setItems)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Die Dokumente sind nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, [patientId, reloadKey]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setError('Die Datei fehlt.');
      return;
    }
    setPending(true);
    setError(null);
    const form = new FormData();
    form.set('title', title);
    form.set('file', file);
    try {
      await api(`/api/patients/${patientId}/documents`, { method: 'POST', body: form });
      setTitle('');
      setFile(null);
      setFormKey((current) => current + 1);
      setReloadKey((current) => current + 1);
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Das Dokument wurde nicht gespeichert.',
      );
    } finally {
      setPending(false);
    }
  }

  async function setReleased(item: PatientDocumentItem, released: boolean) {
    setError(null);
    try {
      const saved = await api<PatientDocumentItem>(
        `/api/patients/${patientId}/documents/${item.id}`,
        { method: 'PATCH', body: JSON.stringify({ released }) },
      );
      setItems((current) => current?.map((row) => (row.id === saved.id ? saved : row)) ?? null);
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Die Freigabe wurde nicht gespeichert.',
      );
    }
  }

  async function remove(item: PatientDocumentItem) {
    const accepted = await confirm({
      title: 'Dokument entfernen',
      description: `„${item.title}“ wird gelöscht.`,
      confirmLabel: 'Entfernen',
    });
    if (!accepted) return;
    setError(null);
    try {
      await api(`/api/patients/${patientId}/documents/${item.id}`, { method: 'DELETE' });
      setItems((current) => current?.filter((row) => row.id !== item.id) ?? null);
    } catch (caught: unknown) {
      setError(caught instanceof ApiError ? caught.message : 'Das Dokument wurde nicht entfernt.');
    }
  }

  return (
    <section>
      <h2>Dokumente</h2>
      {error ? <p className="banner error">{error}</p> : null}
      <form key={formKey} className="form-grid flat" onSubmit={onSubmit}>
        <label className="span-2">
          Titel
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
            maxLength={200}
          />
        </label>
        <label className="span-2">
          Datei
          <input
            type="file"
            accept="application/pdf,image/png,image/jpeg,.pdf,.png,.jpg,.jpeg"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            required
          />
        </label>
        <div className="span-2 form-actions">
          <button className="button" type="submit" disabled={pending}>
            {pending ? 'Wird gespeichert …' : 'Dokument hinzufügen'}
          </button>
        </div>
      </form>
      <p className="muted">PDF, PNG oder JPEG, höchstens 15 MiB. Die Freigabe speichert sofort.</p>
      {!items ? <p className="muted">Dokumente werden geladen …</p> : null}
      <ul className="portal-list">
        {(items ?? []).map((item) => (
          <li key={item.id} className="portal-card">
            <div>
              <strong>{item.title}</strong>
              <span className="muted">{formatGermanTimestamp(item.createdAt)}</span>
            </div>
            <div className="switch-field">
              <Switch
                checked={item.released}
                label={`${item.title} im Portal freigeben`}
                onChange={(next) => void setReleased(item, next)}
              />
              <span>Im Portal</span>
            </div>
            <button type="button" className="button ghost" onClick={() => void remove(item)}>
              Entfernen
            </button>
          </li>
        ))}
      </ul>
      {items && items.length === 0 ? <p className="muted">Noch keine Dokumente.</p> : null}
    </section>
  );
}
