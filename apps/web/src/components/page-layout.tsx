import { Children, type ReactNode } from 'react';
import { Eye } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { BackButton } from './back-button';
import { IconAction, IconLink } from './icon-action';
import { ACTION_LABELS, CREATE_LABELS, type CreateKind } from './labels';
import { OriginLink } from './origin';

export type Crumb = { label: string; to: string };

export function Crumbs({ items }: { items: readonly Crumb[] }) {
  return (
    <p className="crumb">
      {items.map((item, index) => (
        <span key={item.to}>
          {index > 0 ? ' / ' : null}
          <Link to={item.to}>{item.label}</Link>
        </span>
      ))}
    </p>
  );
}

/** Kopf jeder Seite. Der Zurück-Pfeil erscheint mit `back`. */
export function PageHead({
  title,
  back,
  crumbs,
  subtitle,
  children,
  actions,
}: {
  title: ReactNode;
  back?: string;
  crumbs?: readonly Crumb[];
  subtitle?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  const text = (
    <div>
      {crumbs && crumbs.length > 0 ? <Crumbs items={crumbs} /> : null}
      <h1>{title}</h1>
      {subtitle ? <p className="muted">{subtitle}</p> : null}
      {children}
    </div>
  );
  return (
    <header className="page-head">
      {back ? (
        <div className="page-title">
          <BackButton fallback={back} />
          {text}
        </div>
      ) : (
        text
      )}
      {actions}
    </header>
  );
}

function filled(node: ReactNode): boolean {
  return Children.toArray(node).length > 0;
}

/** Abschnitt einer Seite mit Überschrift und Aktionen oben rechts. */
export function Panel({
  title,
  id,
  actions,
  className,
  children,
}: {
  title: ReactNode;
  id?: string;
  actions?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <section id={id} className={className ? `panel stack ${className}` : 'panel stack'}>
      {filled(actions) ? (
        <div className="panel-head">
          <h2>{title}</h2>
          <div className="head-actions">{actions}</div>
        </div>
      ) : (
        <h2>{title}</h2>
      )}
      {children}
    </section>
  );
}

/** Springt zum ersten Feld des Bereichs mit dieser `id`. */
export function jumpToPanel(id: string) {
  const panel = document.getElementById(id);
  if (!panel) return;
  panel.scrollIntoView({ block: 'start' });
  const field = panel.querySelector<HTMLElement>(
    'select:not(:disabled), input:not([type="hidden"]):not(:disabled), textarea:not(:disabled)',
  );
  field?.focus({ preventScroll: true });
}

/** Primärer Button zum Anlegen. `jumpTo` springt zum Formular auf derselben Seite. */
export function CreateAction({
  kind,
  ...target
}: { kind: CreateKind } & ({ to: string } | { onClick: () => void } | { jumpTo: string })) {
  const label = CREATE_LABELS[kind];
  if ('to' in target) {
    return (
      <OriginLink className="button" to={target.to}>
        {label}
      </OriginLink>
    );
  }
  return (
    <button
      type="button"
      className="button"
      onClick={'jumpTo' in target ? () => jumpToPanel(target.jumpTo) : target.onClick}
    >
      {label}
    </button>
  );
}

/** Aktionen unten rechts. `children` stehen links vor „Abbrechen“. */
export function FormActions({
  mode,
  saving = false,
  dirty = true,
  disabled = false,
  savingLabel = ACTION_LABELS.saving,
  onCancel,
  onSave,
  className,
  children,
}: {
  /** Speichert ohne umgebendes Formular. */
  onSave?: () => void;
  mode: 'create' | 'edit' | 'issue';
  saving?: boolean;
  /** Beim Bearbeiten ist „Speichern“ ohne Änderungen gesperrt. */
  dirty?: boolean;
  disabled?: boolean;
  savingLabel?: string;
  onCancel?: () => void;
  className?: string;
  children?: ReactNode;
}) {
  const label =
    mode === 'create'
      ? ACTION_LABELS.create
      : mode === 'issue'
        ? ACTION_LABELS.issue
        : ACTION_LABELS.save;
  return (
    <div className={className ? `form-actions ${className}` : 'form-actions'}>
      {children}
      {onCancel ? (
        <button type="button" className="button ghost" onClick={onCancel} disabled={saving}>
          {ACTION_LABELS.cancel}
        </button>
      ) : null}
      <button
        type={onSave ? 'button' : 'submit'}
        onClick={onSave}
        className="button"
        disabled={saving || disabled || (mode === 'edit' && !dirty)}
      >
        {saving ? savingLabel : label}
      </button>
    </div>
  );
}

/** „Abbrechen“ einer Anlegeseite. Die Navigation löst die Rückfrage bei Änderungen aus. */
export function useCancelTo(to: string): () => void {
  const navigate = useNavigate();
  return () => void navigate(to);
}

/** Detailbereich: Leseansicht mit „Bearbeiten“ oben rechts oder das Formular. */
export function RecordPanel({
  title,
  editing = false,
  onEdit,
  form,
  actions,
  children,
}: {
  title: ReactNode;
  editing?: boolean;
  /** Fehlt, wenn der Eintrag nur lesbar ist. */
  onEdit?: (() => void) | null;
  form?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  if (editing) return <Panel title={title}>{form}</Panel>;
  return (
    <Panel
      title={title}
      actions={
        onEdit ? (
          <button type="button" className="button ghost" onClick={onEdit}>
            {ACTION_LABELS.edit}
          </button>
        ) : null
      }
    >
      {children}
      {filled(actions) ? <div className="form-actions">{actions}</div> : null}
    </Panel>
  );
}

export function Fact({
  label,
  wide,
  pre,
  children,
}: {
  label: string;
  wide?: boolean;
  pre?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={wide ? 'fact-wide' : undefined}>
      <dt>{label}</dt>
      <dd className={pre ? 'pre' : undefined}>{children}</dd>
    </div>
  );
}

export function AuditPanel({
  empty,
  emptyText = 'Noch keine Änderungen.',
  children,
}: {
  empty: boolean;
  emptyText?: string;
  children: ReactNode;
}) {
  return (
    <Panel title="Änderungen">
      {empty ? <p className="muted">{emptyText}</p> : <ul className="audit">{children}</ul>}
    </Panel>
  );
}

/** Liste mit der Spalte „Aktionen“ rechts. Auf schmalen Displays wird sie zu Karten. */
export function ListTable({
  columns,
  className,
  actions = true,
  children,
}: {
  columns: readonly ReactNode[];
  /** Aus, wenn die Rolle in dieser Liste keine Aktion hat. */
  actions?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className="table-wrap cards">
      <table className={className ? `data cards list ${className}` : 'data cards list'}>
        <thead>
          <tr>
            {columns.map((column, index) =>
              typeof column === 'string' ? <th key={column || index}>{column}</th> : column,
            )}
            {actions ? <th className="actions">{ACTION_LABELS.actions}</th> : null}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function RowActions({ children }: { children?: ReactNode }) {
  if (!filled(children)) return <td className="actions row-control" />;
  return (
    <td className="actions row-control" data-label={ACTION_LABELS.actions}>
      <div className="row-actions">{children}</div>
    </td>
  );
}

/** Öffnet den Eintrag einer Zeile. */
export function OpenAction({
  name,
  ...target
}: { name: string } & ({ to: string } | { onClick: () => void })) {
  const label = `${name} öffnen`;
  const icon = <Eye aria-hidden className="size-4" />;
  return 'to' in target ? (
    <IconLink label={label} to={target.to}>
      {icon}
    </IconLink>
  ) : (
    <IconAction label={label} onClick={target.onClick}>
      {icon}
    </IconAction>
  );
}

/** Auswahlgruppe im Stil der Tabs. */
export function ChoiceGroup<K extends string>({
  label,
  options,
  value,
  onChange,
  tabs = false,
  className,
}: {
  label: string;
  /** Als Tab-Leiste auszeichnen. */
  tabs?: boolean;
  className?: string;
  options: readonly { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
}) {
  return (
    <div
      className={className ? `choice-group ${className}` : 'choice-group'}
      role={tabs ? 'tablist' : 'group'}
      aria-label={label}
    >
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          {...(tabs
            ? { role: 'tab', 'aria-selected': value === option.key }
            : { 'aria-pressed': value === option.key })}
          onClick={() => onChange(option.key)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
