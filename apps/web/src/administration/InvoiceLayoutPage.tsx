import { useId, useState } from 'react';
import {
  INVOICE_PAGE_SIZES,
  defaultLayoutFor,
  invoicePageSizeLabel,
  isInvoicePageSize,
  layoutError,
  layoutRanges,
  pageSizeMm,
  reusesFirstLetterhead,
  type InvoiceLayout,
  type InvoiceLayoutView,
  type InvoicePageSize,
} from '@hp/shared';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { useUnsavedChanges } from '../components/unsaved-changes';
import { InvoiceLayoutPreview } from './InvoiceLayoutPreview';
import {
  followTopWarning,
  fromDraft,
  pageNumberHint,
  resetChanges,
  sameDraft,
  toDraft,
} from './letterhead-form';
import {
  LetterheadFrame,
  MeasureField,
  MeasureGroup,
  MeasureHelp,
  type SheetActions,
} from './LetterheadParts';

type Key = Exclude<keyof InvoiceLayout, 'pageSize'>;

export const CONTENT_FIELDS = [
  ['contentTopFirstMm', 'Inhaltsbeginn, erste Seite'],
  ['contentTopFollowMm', 'Inhaltsbeginn, Folgeseiten'],
  ['bottomGapFirstMm', 'Abstand zum Seitenende, erste Seite'],
  ['bottomGapFollowMm', 'Abstand zum Seitenende, Folgeseiten'],
] as const;

export const ADDRESS_FIELDS = [
  ['addressXMm', 'Adressfeld: Abstand links'],
  ['addressYMm', 'Adressfeld: Abstand oben'],
  ['addressWidthMm', 'Adressfeld: Breite'],
  ['addressHeightMm', 'Adressfeld: Höhe'],
] as const;

export const PAGE_NUMBER_FIELDS = [
  ['pageNumberXMm', 'Seitenzahl: Abstand links'],
  ['pageNumberYMm', 'Seitenzahl: Abstand oben'],
] as const;

const GROUPS: Array<{ title: string; fields: ReadonlyArray<readonly [Key, string]> }> = [
  { title: 'Adressfeld', fields: ADDRESS_FIELDS },
  {
    title: 'Datenblock',
    fields: [
      ['metaRightMm', 'Datenblock: Abstand rechts'],
      ['metaYMm', 'Datenblock: Abstand oben'],
    ],
  },
  { title: 'Inhalt und Ränder', fields: CONTENT_FIELDS },
  { title: 'Seitenzahl', fields: PAGE_NUMBER_FIELDS },
  { title: 'GiroCode', fields: [['qrSizeMm', 'GiroCode: Kantenlänge']] },
  {
    title: 'Tabelle',
    fields: [
      ['contentRightMm', 'Tabelle und GiroCode: rechte Kante ab linkem Rand'],
      ['rowPaddingMm', 'Tabelle: Innenabstand je Zeile'],
    ],
  },
];

const FIELDS = GROUPS.flatMap((group) => group.fields);
const KEYS = FIELDS.map(([key]) => key);

/** Benennt die Maße in Meldungen so wie im Formular. */
function readable(message: string | null): string | null {
  if (!message) return null;
  return message
    .replace(/^Seite x, links/, 'Seitenzahl: Abstand links')
    .replace(/^Seite x, oben/, 'Seitenzahl: Abstand oben')
    .replace(/^Rechte Kante/, 'Tabelle und GiroCode: rechte Kante')
    .replace(/^Innenabstand der Zeilen/, 'Tabelle: Innenabstand je Zeile')
    .replace(/^GiroCode liegt/, 'GiroCode: Kantenlänge liegt')
    .replace(/^(Adressfeld|Datenblock), (links|oben)/, '$1: Abstand $2')
    .replace(/^(Adressfeld|Datenblock), /, '$1: ');
}

export function InvoiceLayoutEditor({
  view,
  actions,
  onSaved,
}: {
  view: InvoiceLayoutView;
  actions: SheetActions;
  onSaved: (view: InvoiceLayoutView) => void;
}) {
  const [pageSize, setPageSize] = useState<InvoicePageSize>(view.layout.pageSize);
  const [draft, setDraft] = useState(() => toDraft(view.layout, KEYS));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saved = toDraft(view.layout, KEYS);
  const [base, setBase] = useState(saved);
  const helpId = useId();
  // Ein Upload kann die noch nicht gespeicherte Voreinstellung ändern.
  if (!sameDraft(base, saved, KEYS)) {
    setBase(saved);
    if (pageSize === view.layout.pageSize && sameDraft(draft, base, KEYS)) setDraft(saved);
  }
  const dirty = pageSize !== view.layout.pageSize || !sameDraft(draft, saved, KEYS);
  const layout: InvoiceLayout = { pageSize, ...fromDraft(draft, KEYS) };
  const problem = readable(layoutError(layout));
  const shown = KEYS.every((key) => Number.isFinite(layout[key])) ? layout : view.layout;
  const size = pageSizeMm(shown.pageSize);
  const ranges = layoutRanges(pageSize);
  const reused = reusesFirstLetterhead(view.letterheadFirst, view.letterheadFollow);
  const defaults = defaultLayoutFor(pageSize, reused);

  function apply(next: InvoiceLayout) {
    setPageSize(next.pageSize);
    setDraft(toDraft(next, KEYS));
    setError(null);
  }
  useUnsavedChanges(dirty, () => apply(view.layout));

  function changePageSize(next: InvoicePageSize) {
    setPageSize(next);
    setError(null);
    if (layoutError({ ...layout, pageSize: next }))
      setDraft(toDraft(defaultLayoutFor(next, reused), KEYS));
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const result = await api<InvoiceLayoutView>('/api/admin/invoice-layout', {
        method: 'PUT',
        body: JSON.stringify(layout),
      });
      apply(result.layout);
      onSaved(result);
      toast.success('Rechnungslayout gespeichert.');
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'Das Layout konnte nicht gespeichert werden.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <LetterheadFrame
      actions={actions}
      warning={followTopWarning(view, shown, size)}
      reset={{
        format: invoicePageSizeLabel(pageSize),
        changes: resetChanges(FIELDS, draft, defaults),
        onReset: () => apply(defaults),
      }}
      dirty={dirty}
      saving={saving}
      problem={problem}
      error={error}
      onSave={() => void save()}
      ratio={size.widthMm / size.heightMm}
      preview={<InvoiceLayoutPreview view={view} layout={shown} sheet={actions.sheet} />}
      format={
        <label className="inline-field">
          Format
          <select
            value={pageSize}
            onChange={(event) => {
              const next = event.target.value;
              if (isInvoicePageSize(next)) changePageSize(next);
            }}
          >
            {INVOICE_PAGE_SIZES.map((entry) => (
              <option key={entry.key} value={entry.key}>
                {entry.label}
              </option>
            ))}
          </select>
        </label>
      }
    >
      {GROUPS.map((group, index) => (
        <MeasureGroup key={group.title} title={group.title} open={index === 0}>
          <div className="form-grid flat measure-grid">
            {group.fields.map(([key, label]) => (
              <MeasureField
                key={key}
                label={label}
                value={draft[key]}
                range={ranges[key]}
                describedBy={key === 'pageNumberYMm' ? helpId : undefined}
                onChange={(value) => {
                  setError(null);
                  setDraft({ ...draft, [key]: value });
                }}
              />
            ))}
          </div>
          {group.fields === PAGE_NUMBER_FIELDS ? (
            <MeasureHelp id={helpId}>{pageNumberHint(shown, size.heightMm, 3.6, true)}</MeasureHelp>
          ) : null}
        </MeasureGroup>
      ))}
    </LetterheadFrame>
  );
}
