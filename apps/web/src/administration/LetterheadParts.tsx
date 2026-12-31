import { ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { LetterheadKind, LetterheadPageChoice, MeasureRange } from '@hp/shared';
import { toast } from 'sonner';
import type { ConfirmDetail } from '../components/confirm-dialog';
import { DangerAction } from '../components/danger-action';
import { DropZone } from '../components/drop-zone';
import {
  copyAllDescription,
  defaultPageChoice,
  deleteSheetDescription,
  followSheetHint,
  ignoredPagesHint,
  measureError,
  measureRangeText,
  replaceHint,
  resetDescription,
  sheetStatus,
  uploadLabel,
  type KindTab,
  type Sheet,
  type StoredSheets,
} from './letterhead-form';
import { letterheadImage, type PdfInspection } from './pdf-image';
import { ChoiceGroup, FormActions, Panel } from '../components/page-layout';

export function LetterheadBackground({ kind, url }: { kind: LetterheadKind; url: string }) {
  if (kind === 'svg') return <img className="sheet-bg" src={url} alt="" />;
  return <PdfBackground key={url} url={url} />;
}

function PdfBackground({ url }: { url: string }) {
  const [image, setImage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    letterheadImage(url).then(
      (created) => alive && setImage(created),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [url]);
  if (image) return <img className="sheet-bg is-pdf" src={image} alt="" />;
  return (
    <p className="sheet-status" role="status">
      {failed ? 'Das Briefpapier konnte nicht angezeigt werden.' : 'Briefpapier wird geladen …'}
    </p>
  );
}

export function Modal({
  title,
  className,
  onClose,
  children,
}: {
  title: string;
  className?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      className={className ? `modal ${className}` : 'modal'}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <header className="modal-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-button" aria-label="Schließen" onClick={onClose}>
          ×
        </button>
      </header>
      <div className="modal-body stack">{children}</div>
    </dialog>,
    document.body,
  );
}

export function PdfPagesDialog({
  inspection,
  sheet,
  stored,
  onChoose,
  onCancel,
}: {
  inspection: PdfInspection;
  sheet: Sheet;
  stored: StoredSheets;
  onChoose: (choice: LetterheadPageChoice) => void;
  onCancel: () => void;
}) {
  const [choice, setChoice] = useState(() => defaultPageChoice(sheet));
  const name = useId();
  const ignored = ignoredPagesHint(inspection.pages);
  const replaced = replaceHint(stored, sheet, choice);
  const target = sheet === 'first' ? 'Erste Seite' : 'Folgeseiten';
  const captions =
    choice === 'both' ? ['Erste Seite', 'Folgeseiten'] : [target, 'Wird nicht verwendet'];
  const options: Array<[LetterheadPageChoice, string, string]> = [
    ['both', 'Beide Seiten übernehmen', 'Seite 1 für die erste Seite, Seite 2 für Folgeseiten.'],
    [
      'first',
      'Nur die erste Seite verwenden',
      sheet === 'first' ? 'Seite 1 für die erste Seite.' : 'Seite 1 des PDFs für die Folgeseiten.',
    ],
  ];
  return (
    <Modal title="Mehrseitiges PDF" onClose={onCancel}>
      <div className="pdf-pages">
        {inspection.thumbs.map((thumb, index) => (
          <figure key={thumb} className={choice === 'first' && index === 1 ? 'is-off' : undefined}>
            <img src={thumb} alt={`Seite ${index + 1} des PDFs`} />
            <figcaption>
              <strong>Seite {index + 1}</strong>
              <span className="muted">{captions[index]}</span>
            </figcaption>
          </figure>
        ))}
      </div>
      {ignored ? <p className="banner note">{ignored}</p> : null}
      <fieldset className="choice-list">
        <legend className="sr-only">Übernahme der Seiten</legend>
        {options.map(([value, label, help]) => (
          <label key={value} className="checkline">
            <input
              type="radio"
              name={name}
              checked={choice === value}
              onChange={() => setChoice(value)}
            />
            <span>
              {label}
              <small className="muted">{help}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {replaced ? <p className="banner note">{replaced}</p> : null}
      <div className="form-actions">
        <button type="button" className="button ghost" onClick={onCancel}>
          Abbrechen
        </button>
        <button type="button" className="button" onClick={() => onChoose(choice)}>
          Übernehmen
        </button>
      </div>
    </Modal>
  );
}

export function MeasureField({
  label,
  value,
  range,
  describedBy,
  onChange,
}: {
  label: string;
  value: string;
  range: MeasureRange;
  describedBy?: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const error = measureError(value, range);
  return (
    <div className="measure-field">
      <label htmlFor={id}>{label}</label>
      <span className="unit-input">
        <input
          id={id}
          inputMode="decimal"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy ? `${id}-range ${describedBy}` : `${id}-range`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <span aria-hidden="true">mm</span>
      </span>
      <span className={error ? 'field-error' : 'field-help'} id={`${id}-range`}>
        {error ?? measureRangeText(range)}
      </span>
    </div>
  );
}

export function MeasureGroup({
  title,
  status,
  open = false,
  children,
}: {
  title: string;
  status?: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details className="measure-group" open={open}>
      <summary>
        <ChevronRight aria-hidden className="size-4" />
        <span>{title}</span>
        {status ? <span className="muted measure-status">{status}</span> : null}
      </summary>
      <div className="stack">{children}</div>
    </details>
  );
}

export type SheetActions = {
  kind: KindTab;
  stored: StoredSheets;
  sheet: Sheet;
  busy: boolean;
  onSheet: (sheet: Sheet) => void;
  onFile: (file: File) => void;
  onRemove: () => void;
  onCopyAll: () => void;
};

export type MeasureReset = {
  format: string;
  changes: ConfirmDetail[];
  onReset: () => void;
};

/** Gemeinsamer Aufbau für alle Dokumentarten. */
export function LetterheadFrame({
  actions,
  format,
  tools,
  preview,
  ratio,
  dirty,
  saving,
  problem,
  error,
  onSave,
  warning,
  reset,
  children,
}: {
  actions: SheetActions;
  warning?: string | null;
  reset: MeasureReset;
  format: ReactNode;
  tools?: ReactNode;
  preview: ReactNode;
  ratio: number;
  dirty: boolean;
  saving: boolean;
  problem: string | null;
  error: string | null;
  onSave: () => void;
  children: ReactNode;
}) {
  const [zoomed, setZoomed] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const { stored, sheet, busy } = actions;
  const hint = followSheetHint(stored, sheet);
  const present = (sheet === 'first' ? stored.letterheadFirst : stored.letterheadFollow) !== null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (dirty && !saving && !problem) onSave();
  };
  return (
    <div className="sections">
      <Panel title="Format und Bogen">
        <div className="toolbar letterhead-bar">
          {format}
          <ChoiceGroup
            label="Seite"
            options={[
              { key: 'first', label: 'Erste Seite' },
              { key: 'follow', label: 'Folgeseite' },
            ]}
            value={sheet}
            onChange={(entry) => actions.onSheet(entry)}
          />
          <div className="letterhead-state">
            <span className="pill">{sheetStatus(stored, sheet)}</span>
            {present ? (
              <DangerAction
                kind="delete"
                disabled={busy}
                confirm={{
                  title: 'Briefpapier löschen?',
                  description: deleteSheetDescription(actions.kind, stored, sheet),
                }}
                onConfirm={actions.onRemove}
              />
            ) : null}
          </div>
          <DangerAction
            label="Für alle Dokumentarten übernehmen"
            className="push-end"
            disabled={busy}
            confirm={{
              title: 'Für alle Dokumentarten übernehmen?',
              description: copyAllDescription(actions.kind, stored),
              confirmLabel: 'Übernehmen',
            }}
            onConfirm={actions.onCopyAll}
          />
        </div>
        <DropZone
          compact
          label={uploadLabel(sheet)}
          hint="PDF oder SVG, höchstens 8 MB"
          accept=".pdf,.svg,application/pdf,image/svg+xml"
          disabled={busy}
          onFile={actions.onFile}
        />
        {hint ? <p className="banner note">{hint}</p> : null}
        {warning ? (
          <p className="banner note" role="status">
            {warning}
          </p>
        ) : null}
      </Panel>
      <div className="layout-admin">
        <form ref={formRef} className="panel stack" noValidate onSubmit={submit}>
          <div className="panel-head">
            <h2>Maße</h2>
            <div className="head-actions">
              {tools}
              <DangerAction
                label="Maße auf Standard zurücksetzen"
                disabled={saving || busy || reset.changes.length === 0}
                confirm={{
                  title: 'Maße auf Standard zurücksetzen?',
                  description: resetDescription(actions.kind, reset.format),
                  details: reset.changes,
                  confirmLabel: 'Zurücksetzen',
                }}
                onConfirm={() => {
                  flushSync(reset.onReset);
                  // Der Auslöser ist jetzt gesperrt. Der Fokus geht zum nächsten Schritt.
                  const form = formRef.current;
                  const save = form?.querySelector<HTMLElement>('button[type="submit"]:enabled');
                  (save ?? form?.querySelector<HTMLElement>('summary'))?.focus({
                    preventScroll: true,
                  });
                  toast.info('Maße auf Standard zurückgesetzt. Bitte speichern.');
                }}
              />
            </div>
          </div>
          <div className="measure-groups">{children}</div>
          <div className="sticky-actions stack">
            {(problem ?? error) ? (
              <p className="banner error" role="alert">
                {problem ?? error}
              </p>
            ) : null}
            <FormActions mode="edit" saving={saving} dirty={dirty} disabled={!!problem} />
          </div>
        </form>
        <aside className="layout-preview" style={{ ['--ratio' as string]: ratio }}>
          <div className="layout-zoom">
            {preview}
            <button
              type="button"
              aria-label="Vorschau vergrößern"
              title="Vorschau vergrößern"
              onClick={() => setZoomed(true)}
            />
          </div>
          <p className="field-help">
            Der halbtransparente Bereich ist der Inhaltsbereich mit den eingestellten Rändern.
          </p>
        </aside>
      </div>
      {zoomed ? (
        <Modal title="Vorschau" className="modal-preview" onClose={() => setZoomed(false)}>
          <div className="layout-zoomed" style={{ ['--ratio' as string]: ratio }}>
            {preview}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

export function MeasureHelp({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p className="field-help" id={id}>
      {children}
    </p>
  );
}
