const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

export function MonthChart({
  title,
  values,
  color,
  format,
  formatShort,
}: {
  title: string;
  values: number[];
  color: string;
  format: (value: number) => string;
  formatShort: (value: number) => string;
}) {
  const max = Math.max(1, ...values);
  return (
    <figure className="chart" data-chart={title}>
      <figcaption>{title}</figcaption>
      <div className="month-chart" aria-hidden>
        {values.map((value, index) => {
          const label = MONTHS[index] ?? String(index + 1);
          return (
            <div key={label} title={`${label}: ${format(value)}`}>
              <div className="month-chart-track">
                {value > 0 ? (
                  <div
                    className="month-chart-bar"
                    style={{ height: `max(3px, ${(value / max) * 100}%)`, background: color }}
                  />
                ) : null}
              </div>
              <div className="month-chart-label">{label}</div>
              <div className="month-chart-value">{value > 0 ? formatShort(value) : ''}</div>
            </div>
          );
        })}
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
