import { useState } from 'react';
import { compareAnamnesisAnswers, type AnamnesisDetail } from '@hp/shared';
import { formatGermanTimestamp } from '../patients/format';

export function AnamnesisVersions({ anamnesis }: { anamnesis: AnamnesisDetail }) {
  const versions = anamnesis.versions;
  const [fromId, setFromId] = useState(versions[1]?.id ?? versions[0]?.id ?? 0);
  const [toId, setToId] = useState(versions[0]?.id ?? 0);
  const from = versions.find((version) => version.id === fromId) ?? null;
  const to = versions.find((version) => version.id === toId) ?? null;
  const changes =
    from && to ? compareAnamnesisAnswers(anamnesis.fields, from.answers, to.answers) : [];
  const latest = versions[0];
  const drifting =
    latest !== undefined &&
    compareAnamnesisAnswers(anamnesis.fields, latest.answers, anamnesis.answers).some(
      (change) => change.changed,
    );

  return (
    <section className="panel stack">
      <h2>Versionen</h2>
      {versions.length === 0 ? (
        <p className="muted">
          Noch keine abgeschlossene Version. Der Bogen wird vom Patienten ausgefüllt.
        </p>
      ) : (
        <ul className="audit">
          {versions.map((version, index) => (
            <li key={version.id}>
              <p>
                <strong>Version {versions.length - index}</strong>
                <span className="muted"> · {formatGermanTimestamp(version.at)}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
      {drifting ? (
        <p className="muted">
          Der aktuelle Stand weicht von der letzten Version ab. Der Patient hat die Angaben geändert
          und noch nicht erneut abgeschlossen.
        </p>
      ) : null}
      {versions.length < 2 ? (
        <p className="muted">Zum Vergleich braucht es zwei Versionen.</p>
      ) : (
        <>
          <div className="toolbar">
            <label className="field">
              Von
              <select
                aria-label="Ältere Version"
                value={fromId}
                onChange={(event) => setFromId(Number(event.target.value))}
              >
                {versions.map((version, index) => (
                  <option key={version.id} value={version.id}>
                    Version {versions.length - index} · {formatGermanTimestamp(version.at)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Nach
              <select
                aria-label="Neuere Version"
                value={toId}
                onChange={(event) => setToId(Number(event.target.value))}
              >
                {versions.map((version, index) => (
                  <option key={version.id} value={version.id}>
                    Version {versions.length - index} · {formatGermanTimestamp(version.at)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="table-wrap">
            <table className="data version-diff">
              <thead>
                <tr>
                  <th>Feld</th>
                  <th>Vorher</th>
                  <th>Nachher</th>
                </tr>
              </thead>
              <tbody>
                {changes.map((change) => (
                  <tr key={change.key} className={change.changed ? 'diff-changed' : undefined}>
                    <th scope="row">{change.label}</th>
                    <td>{change.before || '—'}</td>
                    <td>{change.after || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
