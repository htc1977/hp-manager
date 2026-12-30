import { useEffect, useState } from 'react';
import type { AnamnesisDetail } from '@hp/shared';
import { Link, Navigate, useParams } from 'react-router';
import { ApiError, api } from '../api';
import { BackButton } from '../components/back-button';
import { patientTabPath } from '../patients/tabs';
import { formatGermanDate, formatGermanTimestamp } from '../patients/format';
import { AnamnesisAnswersView } from './AnamnesisAnswers';
import { AnamnesisForm } from './AnamnesisForm';
import { AnamnesisStatus } from './AnamnesisStatus';
import { AnamnesisVersions } from './AnamnesisVersions';
import { anamnesisAuditLines } from './format';

export function AnamnesisDetailPage() {
  const { id, anamnesisId } = useParams();
  const [anamnesis, setAnamnesis] = useState<AnamnesisDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api<AnamnesisDetail>(`/api/anamneses/${anamnesisId}`, { signal: controller.signal })
      .then(setAnamnesis)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setAnamnesis(null);
        setError(
          caught instanceof ApiError ? caught.message : 'Die Anamnese ist nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [anamnesisId, reloadKey]);

  async function onSubmit(value: { date: string; answers: AnamnesisDetail['answers'] }) {
    await api(`/api/anamneses/${anamnesisId}`, {
      method: 'PATCH',
      body: JSON.stringify({ date: value.date, answers: value.answers }),
    });
    setEditing(false);
    setReloadKey((current) => current + 1);
  }

  if (anamnesis && id && anamnesis.patientId !== Number(id)) {
    return <Navigate to={`/patienten/${anamnesis.patientId}/anamnesen/${anamnesis.id}`} replace />;
  }

  return (
    <section className="page">
      <header className="page-head">
        <div className="page-title">
          <BackButton
            fallback={anamnesis ? patientTabPath(anamnesis.patientId, 'anamnesen') : '/patienten'}
          />
          <div>
            <p className="crumb">
              <Link to="/patienten">Patienten</Link>
              {anamnesis ? (
                <>
                  {' / '}
                  <Link to={patientTabPath(anamnesis.patientId, 'anamnesen')}>
                    {anamnesis.patientName}
                  </Link>
                </>
              ) : null}
            </p>
            <h1>{anamnesis?.templateName ?? 'Anamnese'}</h1>
            {anamnesis ? <p className="muted">{formatGermanDate(anamnesis.date)}</p> : null}
          </div>
        </div>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      {loading && !anamnesis ? <p>Anamnese wird geladen …</p> : null}
      {anamnesis && editing ? (
        <div className="panel">
          <AnamnesisForm
            locked={{ templateName: anamnesis.templateName, fields: anamnesis.fields }}
            initial={{
              date: anamnesis.date,
              templateId: anamnesis.templateId,
              answers: anamnesis.answers,
            }}
            submitLabel="Speichern"
            onSubmit={onSubmit}
            onCancel={() => setEditing(false)}
          />
        </div>
      ) : null}
      {anamnesis && !editing ? (
        <div className="sections">
          <AnamnesisStatus key={anamnesis.id} anamnesis={anamnesis} onChanged={setAnamnesis} />
          <section className="panel stack">
            <div className="panel-head">
              <h2>Antworten</h2>
              {anamnesis.portal ? null : (
                <button type="button" className="button" onClick={() => setEditing(true)}>
                  Bearbeiten
                </button>
              )}
            </div>
            <AnamnesisAnswersView fields={anamnesis.fields} answers={anamnesis.answers} />
          </section>
          {anamnesis.portal ? (
            <AnamnesisVersions key={anamnesis.versions.length} anamnesis={anamnesis} />
          ) : null}
          <section className="panel stack">
            <h2>Änderungen</h2>
            {anamnesis.audit.length === 0 ? (
              <p className="muted">Noch keine Änderungen.</p>
            ) : (
              <ul className="audit">
                {anamnesis.audit.map((event) => (
                  <li key={event.id}>
                    <p>
                      <strong>{event.actor}</strong>
                      <span className="muted"> · {formatGermanTimestamp(event.at)}</span>
                    </p>
                    {anamnesisAuditLines(event, anamnesis.fields).map((line, index) => (
                      <p key={`${event.id}-${index}`}>{line}</p>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </section>
  );
}
