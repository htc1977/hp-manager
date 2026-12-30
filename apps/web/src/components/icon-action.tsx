import type { MouseEvent, ReactNode } from 'react';
import { OriginLink } from './origin';

/** Kompakte Listenaktion. Der Name steht als Tooltip und für die Barrierefreiheit. */
export function IconAction({
  label,
  children,
  disabled,
  onClick,
}: {
  label: string;
  children: ReactNode;
  disabled?: boolean;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      className="icon-action"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** Dieselbe Listenaktion als Link: `to` innerhalb der Anwendung, `href` für Dateien. */
export function IconLink({
  label,
  children,
  ...target
}: { label: string; children: ReactNode } & ({ to: string } | { href: string })) {
  const shared = { className: 'icon-action', 'aria-label': label, title: label };
  return 'to' in target ? (
    <OriginLink {...shared} to={target.to}>
      {children}
    </OriginLink>
  ) : (
    <a {...shared} href={target.href}>
      {children}
    </a>
  );
}
