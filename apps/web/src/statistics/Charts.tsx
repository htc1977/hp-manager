import { chartScale } from './dashboard-state';

const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

export function MonthChart({
  title,
  values,
  color,
  format,
  formatShort,
  formatTick,
}: {
  title: string;
  values: number[];
  color: string;
  format: (value: number) => string;
  formatShort: (value: number) => string;
  formatTick: (value: number) => string;
}) {
  const { max, ticks } = chartScale(values);
  const offset = (tick: number) => `${(tick / max) * 100}%`;
  // Auf schmalen Ansichten stehen die Halbjahre untereinander, jedes mit eigener Skala.
  const halves = [values.slice(0, 6), values.slice(6)];
  return (
    <figure className="chart" data-chart={title}>
      <figcaption>{title}</figcaption>
      <div className={ticks.length > 0 ? 'month-chart scaled' : 'month-chart'} aria-hidden>
        {halves.map((half, part) => (
          <div key={part} className="month-chart-half">
            {ticks.length > 0 ? (
              <div className="month-chart-axis">
                {ticks.map((tick) => (
                  <span key={tick} className="month-chart-tick" data-tick={formatTick(tick)}>
                    <span style={{ bottom: offset(tick) }}>{formatTick(tick)}</span>
                  </span>
                ))}
              </div>
            ) : null}
            <div className="month-chart-plot">
              <div className="month-chart-grid">
                {ticks.slice(1).map((tick) => (
                  <span key={tick} style={{ bottom: offset(tick) }} />
                ))}
              </div>
              {half.map((value, index) => {
                const month = part * 6 + index;
                const label = MONTHS[month] ?? String(month + 1);
                return (
                  <div key={label} title={`${label}: ${format(value)}`}>
                    <div className="month-chart-track">
                      {value > 0 ? (
                        <div
                          className="month-chart-bar"
                          style={{
                            height: `max(3px, ${(value / max) * 100}%)`,
                            background: color,
                          }}
                        />
                      ) : null}
                    </div>
                    <div className="month-chart-label">{label}</div>
                    <div className="month-chart-value">{value > 0 ? formatShort(value) : ''}</div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="sr-only">
        <table>
          <caption>{title}</caption>
          <tbody>
            {values.map((value, index) => (
              <tr key={MONTHS[index]}>
                <th scope="row">{MONTHS[index]}</th>
                <td>{format(value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}

export function TreatmentChart({
  title,
  items,
}: {
  title: string;
  items: { title: string; count: number }[];
}) {
  if (items.length === 0) {
    return (
      <figure className="chart" data-chart={title}>
        <figcaption>{title}</figcaption>
        <p className="muted">Keine Behandlungen im gewählten Jahr.</p>
      </figure>
    );
  }
  const max = Math.max(1, ...items.map((item) => item.count));
  return (
    <figure className="chart treatment-chart" data-chart={title}>
      <figcaption>{title}</figcaption>
      <ul className="treatment-bars">
        {items.map((item) => (
          <li key={item.title}>
            <span className="treatment-name">{item.title}</span>
            <span className="treatment-track">
              <span
                className="treatment-bar"
                style={{ width: `${Math.max(6, (item.count / max) * 100)}%` }}
              />
            </span>
            <span className="treatment-count">{item.count}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
