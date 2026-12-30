import type { StatusBadge } from './invoice-status';

export function InvoiceBadge({ badge }: { badge: StatusBadge }) {
  return (
    <span
      className={badge.tone === 'neutral' ? 'pill nowrap' : `pill ${badge.tone} nowrap`}
      title={badge.title}
    >
      {badge.title ? (
        <>
          <span aria-hidden="true">{badge.label}</span>
          <span className="sr-only">{badge.title}</span>
        </>
      ) : (
        badge.label
      )}
    </span>
  );
}
