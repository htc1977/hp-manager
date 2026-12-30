import type { MouseEvent, ReactNode } from 'react';

/** Kompakte Listenaktion. Der Name steht als Tooltip und für die Barrierefreiheit. */
export function IconAction({
  label,
  children,
  disabled,
  danger,
  onClick,
}: {
  label: string;
  children: ReactNode;
  disabled?: boolean;
  danger?: boolean;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      className={danger ? 'icon-action danger' : 'icon-action'}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
