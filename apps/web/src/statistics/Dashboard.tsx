import { useEffect, useState } from 'react';
import type { StatisticsReport } from '@hp/shared';
import { Link } from 'react-router';
import { ListLoading } from '../components/list-controls';
import { ApiError, api } from '../api';
import { formatMoney } from '../invoices/format';
import { MonthChart, TreatmentChart } from './Charts';

export function Dashboard() {
  const [year, setYear] = useState('');
  const [report, setReport] = useState<StatisticsReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const path = year ? `/api/statistics?year=${year}` : '/api/statistics';
    api<StatisticsReport>(path, { signal: controller.signal })
      .then((row) => {
        setReport(row);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Die Statistik ist nicht erreichbar.',
        );
      });
    return () => controller.abort();
  }, [year]);

  const selected = report?.year ?? '';
  return (
    <section className="stack" aria-labelledby="statistics-title">
      <div className="section-head">
        <h2 id="statistics-title">Statistik</h2>
        <div className="toolbar">
          <label className="checkline">
            Jahr
            <select
              aria-label="Jahr"
              value={year || String(selected)}
              disabled={!report}
              onChange={(event) => setYear(event.target.value)}
            >
              {(report?.years ?? []).map((entry) => (
                <option key={entry} value={entry}>
                  {entry}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      {error ? <p className="banner error">{error}</p> : null}
      {!report && !error ? <ListLoading>Kennzahlen werden geladen …</ListLoading> : null}
      {report ? (
        <>
          <div className="kpi-grid">
            <article className="kpi">
              <h3>Umsatz {report.year}</h3>
              <p>{formatMoney(report.revenueYear)}</p>
            </article>
            <article className="kpi">
              <h3>Umsatz gesamt</h3>
              <p>{formatMoney(report.revenueTotal)}</p>
            </article>
            <Link className="kpi kpi-link" to="/rechnungen?payment=open">
              <h3>Offene Rechnungen</h3>
              <p>
                {report.openInvoices} · {formatMoney(report.openAmount)}
              </p>
              <p className="muted">Aktueller Stand, unabhängig vom Jahr.</p>
            </Link>
            <article className="kpi">
              <h3>Auslastung {report.year}</h3>
              <p>{formatPercent(report.utilizationPercent)}</p>
              <p className="muted">{report.weeklyCapacityMinutes} Minuten je Woche.</p>
            </article>
          </div>
          <div className="chart-grid">
            <MonthChart
              title={`Umsatz ${report.year}`}
              values={report.months.map((month) => Number(month.revenue))}
              color="var(--color-chart-revenue)"
              format={(value) => formatMoney(value.toFixed(2))}
              formatShort={formatShortMoney}
              formatTick={formatTickMoney}
            />
            <MonthChart
              title={`Auslastung ${report.year}`}
              values={report.months.map((month) => month.utilizationPercent)}
              color="var(--color-chart-util)"
              format={formatPercent}
              formatShort={formatPercent}
              formatTick={(value) => `${formatTickNumber(value)}\u00a0%`}
            />
          </div>
          <TreatmentChart title={`Häufige Behandlungen ${report.year}`} items={report.treatments} />
        </>
      ) : null}
    </section>
  );
}

function formatPercent(value: number): string {
  return `${new Intl.NumberFormat('de-DE', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value)} %`;
}

function formatShortMoney(value: number): string {
  const short = (amount: number, digits: number) =>
    new Intl.NumberFormat('de-DE', { maximumFractionDigits: digits }).format(amount);
  if (value < 999.5) return `${short(value, 0)}\u00a0€`;
  if (value < 999_500) return `${short(value / 1000, value < 99_950 ? 1 : 0)}\u00a0T€`;
  return `${short(value / 1_000_000, 1)}\u00a0Mio€`;
}

function formatTickNumber(value: number): string {
  return new Intl.NumberFormat('de-DE', { maximumFractionDigits: 2 }).format(value);
}

function formatTickMoney(value: number): string {
  if (value < 10_000) return `${formatTickNumber(value)}\u00a0€`;
  if (value < 1_000_000) return `${formatTickNumber(value / 1000)}\u00a0T€`;
  return `${formatTickNumber(value / 1_000_000)}\u00a0Mio€`;
}
