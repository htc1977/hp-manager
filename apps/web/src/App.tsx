import { useEffect, useState } from 'react';
import type { HealthResponse } from '@onex/shared';
import { ApiError, api } from './api';

export function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<HealthResponse>('/api/health')
      .then((response) => {
        setHealth(response);
      })
      .catch((caught: unknown) => {
        setError(caught instanceof ApiError ? caught.message : 'Die API ist nicht erreichbar.');
      });
  }, []);

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 px-6">
      <p className="text-sm tracking-wide text-stone-500">onex</p>
      <h1 className="text-3xl font-semibold">Heilpraktiker Praxisverwaltung</h1>
      <p className="text-stone-700">Grundgerüst. Fachmodule folgen.</p>
      <p className="rounded-md border border-stone-200 bg-white px-4 py-3" role="status">
        {health
          ? `API ${health.status}, Zeitzone ${health.timezone}`
          : (error ?? 'API wird abgefragt …')}
      </p>
    </main>
  );
}
