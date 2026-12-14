/** Derselbe Schieberegler wie im Referenzprojekt. Ein Klick meldet den neuen Zustand. */
export function Switch({
  checked,
  label,
  disabled,
  onChange,
}: {
  checked: boolean;
  label: string;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      className={checked ? 'switch on' : 'switch'}
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        onChange(!checked);
      }}
    >
      <span />
    </button>
  );
}

/** Schieberegler mit sichtbarer Beschriftung. Der Aufrufer speichert sofort. */
export function SwitchField({
  checked,
  label,
  disabled,
  className,
  onChange,
}: {
  checked: boolean;
  label: string;
  disabled?: boolean;
  className?: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className={className ? `switch-field ${className}` : 'switch-field'}>
      <Switch checked={checked} label={label} disabled={disabled} onChange={onChange} />
      <span aria-hidden="true">{label}</span>
    </div>
  );
}
