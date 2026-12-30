import type { MouseEvent, ReactNode } from 'react';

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
