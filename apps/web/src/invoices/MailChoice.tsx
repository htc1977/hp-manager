import { useId } from 'react';

/** Kontrollkästchen für den Mailversand mit der Empfängeradresse. */
export function MailChoice({
  label,
  recipient,
  checked,
  disabled,
  offHint,
  onChange,
}: {
  label: string;
  recipient: string | null;
  checked: boolean;
  disabled: boolean;
  offHint?: string;
  onChange: (checked: boolean) => void;
}) {
  const hintId = useId();
  return (
    <div className="field-full">
      <label className="checkline">
        <input
          type="checkbox"
          checked={checked && recipient !== null}
          disabled={disabled || recipient === null}
          aria-describedby={hintId}
          onChange={(event) => onChange(event.target.checked)}
        />
        {label}
      </label>
      <div id={hintId} className="field-help">
        {recipient ? (
          <>
            <span className="mail-recipient">
              Empfänger: <strong>{recipient}</strong>
            </span>
            {!checked && offHint ? <span className="mail-recipient">{offHint}</span> : null}
          </>
        ) : (
          'Für diesen Patienten ist keine gültige E-Mail-Adresse hinterlegt. Ein Versand ist nicht möglich.'
        )}
      </div>
    </div>
  );
}
