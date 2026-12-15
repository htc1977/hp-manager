const FONT = 'Source Sans 3, Segoe UI, sans-serif';
const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

export function MonthChart({
  title,
  values,
  color,
  format,
}: {
  title: string;
  values: number[];
  color: string;
  format: (value: number) => string;
}) {
  const width = 360;
  const height = 176;
  const padTop = 14;
  const padBottom = 24;
  const inner = height - padTop - padBottom;
  const max = Math.max(1, ...values);
  const slot = width / 12;
  const barWidth = slot * 0.62;
  return (
    <figure className="chart" data-chart={title}>
      <figcaption>{title}</figcaption>
      <svg role="img" aria-label={title} viewBox={`0 0 ${width} ${height}`}>
        <line
          x1="0"
          x2={width}
          y1={padTop + inner}
          y2={padTop + inner}
          stroke="#e4dcd0"
          strokeWidth="1"
        />
        {values.map((value, index) => {
          const heightOf = value <= 0 ? 0 : Math.max(3, (value / max) * inner);
          const x = index * slot + (slot - barWidth) / 2;
          const y = padTop + inner - heightOf;
          const label = MONTHS[index] ?? String(index + 1);
          return (
            <g key={label}>
              <title>{`${label}: ${format(value)}`}</title>
              <rect x={x} y={y} width={barWidth} height={heightOf} rx="3" fill={color} />
              <text
                x={index * slot + slot / 2}
                y={height - 6}
                textAnchor="middle"
                fill="#6f655b"
                fontSize="9"
                fontFamily={FONT}
              >
                {label}
              </text>
            </g>
          );
        })}
      </svg>
      <table className="chart-data">
        <tbody>
          {values.map((value, index) => (
            <tr key={MONTHS[index]}>
              <th scope="row">{MONTHS[index]}</th>
              <td>{format(value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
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
  const width = 360;
  const row = 28;
  const height = items.length * row + 8;
  const max = Math.max(1, ...items.map((item) => item.count));
  const labelWidth = 118;
  const countWidth = 28;
  const barMax = width - labelWidth - countWidth - 12;
  return (
    <figure className="chart" data-chart={title}>
      <figcaption>{title}</figcaption>
      <svg role="img" aria-label={title} viewBox={`0 0 ${width} ${height}`}>
        {items.map((item, index) => {
          const bar = Math.max(4, (item.count / max) * barMax);
          const y = index * row + 6;
          return (
            <g key={`${item.title}-${index}`}>
              <title>{`${item.title}: ${item.count}`}</title>
              <text x="0" y={y + 14} fill="#1c1915" fontSize="12" fontFamily={FONT}>
                {shorten(item.title)}
              </text>
              <rect x={labelWidth} y={y + 2} width={bar} height="16" rx="3" fill="#8a5a2a" />
              <text
                x={labelWidth + bar + 6}
                y={y + 15}
                fill="#6f655b"
                fontSize="12"
                fontFamily={FONT}
              >
                {item.count}
              </text>
            </g>
          );
        })}
      </svg>
      <table className="chart-data">
        <tbody>
          {items.map((item) => (
            <tr key={item.title}>
              <th scope="row">{item.title}</th>
              <td>{item.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function shorten(value: string): string {
  return value.length > 16 ? `${value.slice(0, 15)}…` : value;
}
