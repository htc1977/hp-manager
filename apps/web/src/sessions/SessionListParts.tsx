import { useId } from 'react';
import type { SessionListItem } from '@hp/shared';
import { OriginLink as Link } from '../components/origin';
import { formatGermanDate } from '../patients/format';
import { SessionBillingSwitch } from './SessionBillingSwitch';
import { SELECTION_HINT } from './format';
import { CREATE_LABELS } from '../components/labels';

/** „Rechnung erstellen“ über einer Liste. Ohne Auswahl erklärt ein Hinweis die Sperre. */
export function CreateInvoiceAction({
  href,
  hint = true,
}: {
  href: string | null;
  /** Aus, wenn ein anderer Hinweis die Sperre bereits erklärt. */
  hint?: boolean;
}) {
  const id = useId();
  const explained = href === null && hint;
  return (
    <div className="hinted-action">
      {explained ? (
        <span className="field-help" id={id}>
          {SELECTION_HINT}
        </span>
      ) : null}
      <Link
        className={href ? 'button' : 'button ghost'}
        to={href ?? '/rechnungen/neu'}
        aria-disabled={href === null}
        aria-describedby={explained ? id : undefined}
        title={explained ? SELECTION_HINT : undefined}
        onClick={(event) => {
          if (!href) event.preventDefault();
        }}
      >
        {CREATE_LABELS.invoice}
      </Link>
    </div>
  );
}

export function SessionExcerpt({ text }: { text: string }) {
  return (
    <td className="excerpt excerpt-lines">
      <span className="clamp-2" title={text}>
        {text}
      </span>
    </td>
  );
}

export function SessionBillingCell({
  session,
  onChanged,
  onError,
}: {
  session: SessionListItem;
  onChanged: () => void;
  onError: (message: string) => void;
}) {
  return (
    <div className="billing-cell">
      <SessionBillingSwitch
        id={session.id}
        billed={session.billingStatus === 'billed'}
        undoLabel={`Sitzung vom ${formatGermanDate(session.date)}`}
        onChanged={onChanged}
        onError={onError}
      />
      {session.invoice ? (
        <Link
          className="row-link nowrap"
          to={`/rechnungen/${session.invoice.id}`}
          aria-label={`Rechnung ${session.invoice.number}`}
        >
          {session.invoice.number}
        </Link>
      ) : null}
    </div>
  );
}
