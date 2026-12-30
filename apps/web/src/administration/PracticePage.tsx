import { useEffect, useState, type FormEvent } from 'react';
import type { PracticeRecord } from '@hp/shared';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { useSavedBaseline } from '../components/unsaved-changes';
import { FieldLabel, ValidatedForm } from '../components/validated-form';
import { FormActions, PageHead, Panel } from '../components/page-layout';

const empty: PracticeRecord = {
  name: '',
  street: '',
  postalCode: '',
  city: '',
  email: '',
  phone: '',
};

export function PracticePage() {
  const [practice, setPractice] = useState<PracticeRecord>(empty);
  const { dirty, markSaved } = useSavedBaseline(practice);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api<PracticeRecord>('/api/admin/practice', { signal: controller.signal })
      .then((stored) => {
        setPractice(stored);
        markSaved(stored);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Die Praxisdaten sind nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setReady(true);
      });
    return () => controller.abort();
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const saved = await api<PracticeRecord>('/api/admin/practice', {
        method: 'PUT',
        body: JSON.stringify(practice),
      });
      setPractice(saved);
      markSaved(saved);
      toast.success('Praxisdaten gespeichert.');
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Die Praxisdaten wurden nicht gespeichert.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="page">
      <PageHead
        title="Praxisdaten"
        subtitle="Name, Anschrift und Kontakt der Praxis für Rechnungen und Dokumente."
      />
      {error ? <p className="banner error">{error}</p> : null}
      <Panel title="Anschrift und Kontakt">
        <ValidatedForm className="stack" onSubmit={onSubmit}>
          <div className="form-grid flat even form-rows narrow">
            <label>
              <FieldLabel>Name</FieldLabel>
              <input
                required
                value={practice.name}
                onChange={(event) => setPractice({ ...practice, name: event.target.value })}
              />
            </label>
            <label>
              <FieldLabel>Straße</FieldLabel>
              <input
                required
                value={practice.street}
                onChange={(event) => setPractice({ ...practice, street: event.target.value })}
              />
            </label>
            <div className="form-row">
              <label>
                <FieldLabel>PLZ</FieldLabel>
                <input
                  required
                  value={practice.postalCode}
                  onChange={(event) => setPractice({ ...practice, postalCode: event.target.value })}
                />
              </label>
              <label>
                <FieldLabel>Ort</FieldLabel>
                <input
                  required
                  value={practice.city}
                  onChange={(event) => setPractice({ ...practice, city: event.target.value })}
                />
              </label>
            </div>
            <div className="form-row">
              <label>
                <FieldLabel>E-Mail</FieldLabel>
                <input
                  type="email"
                  value={practice.email}
                  onChange={(event) => setPractice({ ...practice, email: event.target.value })}
                />
              </label>
              <label>
                <FieldLabel>Telefon</FieldLabel>
                <input
                  value={practice.phone}
                  onChange={(event) => setPractice({ ...practice, phone: event.target.value })}
                />
              </label>
            </div>
          </div>
          <FormActions mode="edit" saving={saving} dirty={dirty} disabled={!ready} />
        </ValidatedForm>
      </Panel>
    </section>
  );
}
