import type { ReactNode } from 'react';
import { Inbox } from 'lucide-react';

/** Einheitlicher Leerzustand anstelle einer leeren Liste. */
export function EmptyState({
  title,
  children,
  actions,
}: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <Inbox className="empty-state-icon" aria-hidden />
      <p className="empty-state-title">{title}</p>
      {children ? <p className="muted empty-state-text">{children}</p> : null}
      {actions ? <div className="empty-state-actions">{actions}</div> : null}
    </div>
  );
}
