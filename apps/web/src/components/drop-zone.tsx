import { useId, useRef, useState, type DragEvent } from 'react';

/** Ablagefläche statt eines Datei-Textfelds. Ablegen und Klick wählen die Datei. */
export function DropZone({
  label,
  hint,
  accept,
  disabled,
  multiple = false,
  compact = false,
  onFile,
  onFiles,
}: {
  label: string;
  hint: string;
  accept: string;
  disabled?: boolean;
  multiple?: boolean;
  /** Einzeilige Variante ohne Anzeige des Dateinamens. */
  compact?: boolean;
  onFile?: (file: File) => void;
  onFiles?: (files: File[]) => void;
}) {
  const inputId = useId();
  const [hot, setHot] = useState(false);
  const [chosen, setChosen] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  function take(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (files.length === 0 || disabled) return;
    setChosen(files.map((file) => file.name).join(', '));
    if (multiple) onFiles?.(files);
    else if (files[0]) onFile?.(files[0]);
  }

  function openPicker() {
    if (!disabled) inputRef.current?.click();
  }

  return (
    <div
      className={['drop-zone', hot && 'is-hot', compact && 'compact'].filter(Boolean).join(' ')}
      role="group"
      aria-labelledby={`${inputId}-label`}
      data-disabled={disabled ? 'true' : undefined}
      onClick={openPicker}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setHot(true);
      }}
      onDragLeave={() => setHot(false)}
      onDrop={(event: DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.stopPropagation();
        setHot(false);
        take(event.dataTransfer.files);
      }}
    >
      <span className="drop-zone-label" id={`${inputId}-label`}>
        {label}
      </span>
      <span className="muted" id={`${inputId}-hint`}>
        {hint}
      </span>
      <button
        type="button"
        className="button ghost"
        disabled={disabled}
        aria-labelledby={`${inputId}-button ${inputId}-label`}
        aria-describedby={`${inputId}-hint`}
        id={`${inputId}-button`}
        onClick={(event) => {
          event.stopPropagation();
          openPicker();
        }}
      >
        {multiple ? 'Dateien auswählen' : 'Datei auswählen'}
      </button>
      {chosen && !compact ? <span className="drop-zone-file">{chosen}</span> : null}
      <input
        ref={inputRef}
        id={inputId}
        hidden
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => {
          take(event.target.files);
          event.target.value = '';
        }}
      />
    </div>
  );
}
