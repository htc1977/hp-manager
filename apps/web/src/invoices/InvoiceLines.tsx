import type { InvoiceLineRecord } from '@hp/shared';
import { ListTable } from '../components/page-layout';
import { formatMoney, formatQuantity } from './format';
import { InvoiceLineText } from './InvoiceLineText';

const AMOUNTS = ['Menge', 'Einzelpreis', 'USt.', 'Netto'] as const;
const COLUMNS = [
  'Text',
  ...AMOUNTS.map((label) => (
    <th key={label} className="num">
      {label}
    </th>
  )),
];

/** Positionen einer Rechnung. Auf schmalen Displays wird jede Position zu einer Karte. */
export function InvoiceLines({ lines }: { lines: InvoiceLineRecord[] }) {
  return (
    <ListTable className="invoice-lines" columns={COLUMNS} actions={false}>
      {lines.map((line) => (
        <tr key={line.id}>
          <InvoiceLineText text={line.text} markdown={line.textMarkdown} />
          <td className="num" data-label="Menge">
            {`${formatQuantity(line.quantity, line.unit)} ${line.unit}`}
          </td>
          <td className="num" data-label="Einzelpreis">
            {formatMoney(line.unitPrice)}
          </td>
          <td className="num" data-label="USt.">
            {line.vat ? '19 %' : '0 %'}
          </td>
          <td className="num" data-label="Netto">
            {formatMoney(line.lineNet)}
          </td>
        </tr>
      ))}
    </ListTable>
  );
}
