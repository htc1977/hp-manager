import { Trash2 } from 'lucide-react';
import { useCallback, type ButtonHTMLAttributes } from 'react';
import { useConfirm, type ConfirmOptions } from './confirm-dialog';

/**
 * `delete`: gespeicherte Daten. `remove`: Zeile in einem ungespeicherten Formular.
 * `other`: Aktion mit eigenem Text, etwa „Stornieren“ oder „Zurücksetzen“.
 */
export type DangerKind = 'delete' | 'remove' | 'other';

const LABELS = { delete: 'Löschen', remove: 'Entfernen' } as const;

export type DangerConfirm = Pick<
  ConfirmOptions,
  'title' | 'description' | 'details' | 'confirmLabel'
>;

export function dangerLabel(kind: DangerKind, label?: string): string {
  return label ?? (kind === 'other' ? '' : LABELS[kind]);
}

/** Zugänglicher Name eines Symbols, etwa „Max Muster löschen“. */
export function dangerIconLabel(kind: DangerKind, subject: string): string {
  return `${subject} ${dangerLabel(kind).toLowerCase()}`;
}

export function dangerConfirmOptions(
  kind: DangerKind,
  { title, description, details, confirmLabel }: DangerConfirm,
  label?: string,
): ConfirmOptions {
  return {
    title,
    description,
    ...(details ? { details } : {}),
    confirmLabel: confirmLabel ?? dangerLabel(kind, label),
    danger: true,
    trash: kind !== 'other',
  };
}

/** Rückfrage im Gefahrenstil, wenn ein Formular statt eines Klicks sie auslöst. */
export function useDangerConfirm() {
  const confirm = useConfirm();
  return useCallback(
    (kind: DangerKind, options: DangerConfirm, label?: string) =>
      confirm(dangerConfirmOptions(kind, options, label)),
    [confirm],
  );
}

/** Auslöser im Gefahrenstil. Öffnet selbst keine Rückfrage. */
export function DangerButton({
  kind = 'other',
  label,
  filled = false,
  className,
  type = 'button',
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  kind?: DangerKind;
  label?: string;
  /** Vollflächig, nur in abgesetzten Gefahrenbereichen. */
  filled?: boolean;
}) {
  const classes = ['button', filled ? 'danger' : 'danger-ghost', className];
  return (
    <button type={type} className={classes.filter(Boolean).join(' ')} {...props}>
      {kind === 'other' ? null : <Trash2 aria-hidden className="size-4" />}
      {dangerLabel(kind, label)}
    </button>
  );
}

type Appearance =
  | {
      kind: 'delete' | 'remove';
      /** Nur der Mülleimer, für Listen, Tabellenzeilen und Karten. Nennt das Objekt. */
      iconFor: string;
      label?: never;
      filled?: never;
    }
  | { kind: 'delete' | 'remove'; iconFor?: never; label?: string; filled?: boolean }
  | { kind?: 'other'; iconFor?: never; label: string; filled?: boolean };

/** Gemeinsamer Baustein für Lösch- und Zurücksetzen-Aktionen: Auslöser und Bestätigung. */
export function DangerAction({
  kind = 'other',
  iconFor,
  label,
  filled,
  className,
  accessibleLabel,
  disabled,
  confirm,
  skipConfirm = false,
  onConfirm,
}: Appearance & {
  className?: string;
  /** Genauerer Name für Hilfstechniken. Muss den sichtbaren Text enthalten. */
  accessibleLabel?: string;
  disabled?: boolean;
  confirm: DangerConfirm;
  /** Nur für leere, unberührte Zeilen eines ungespeicherten Formulars. */
  skipConfirm?: boolean;
  onConfirm: () => unknown;
}) {
  const ask = useDangerConfirm();
  const run = async () => {
    if ((kind === 'remove' && skipConfirm) || (await ask(kind, confirm, label))) {
      await onConfirm();
    }
  };
  if (iconFor !== undefined) {
    const name = dangerIconLabel(kind, iconFor);
    return (
      <button
        type="button"
        className="icon-action danger"
        aria-label={name}
        title={name}
        disabled={disabled}
        onClick={() => void run()}
      >
        <Trash2 aria-hidden className="size-4" />
      </button>
    );
  }
  return (
    <DangerButton
      kind={kind}
      label={label}
      filled={filled}
      className={className}
      aria-label={accessibleLabel}
      disabled={disabled}
      onClick={() => void run()}
    />
  );
}
