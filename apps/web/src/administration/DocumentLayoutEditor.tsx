import { useId, useState } from 'react';
import {
  DOCUMENT_BLOCK_KEYS,
  DOCUMENT_CUSTOM_SIZE_MAX_MM,
  DOCUMENT_CUSTOM_SIZE_MIN_MM,
  DOCUMENT_PAGE_NUMBER_MODES,
  DOCUMENT_PAGE_SIZES,
  DOCUMENT_RECIPIENT_BLOCKS,
  DOCUMENT_SPACING_KEYS,
  allowedDocumentPageSizes,
  copyDocumentMeasures,
  documentLetterheadError,
  documentMeasureRanges,
  documentPageSizeLabel,
  documentPageSizeMm,
  documentTypography,
  reusesFirstLetterhead,
  isDocumentPageNumberMode,
  isDocumentPageSize,
  isDocumentRecipientBlock,
  pickSwitches,
  resetDocumentMeasures,
  resizeDocumentLayout,
  roundDocumentLetterhead,
  sanitizeHiddenBlocks,
  type DocumentBlockSwitches,
  type DocumentLetterheadKindView,
  type DocumentLetterheadLayout,
  type DocumentLetterheadView,
  type DocumentPageSize,
  type InvoiceLayoutView,
} from '@hp/shared';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { useUnsavedChanges } from '../components/unsaved-changes';
import { DocumentLetterheadPreview } from './DocumentLetterheadPreview';
import { ADDRESS_FIELDS, CONTENT_FIELDS, PAGE_NUMBER_FIELDS } from './InvoiceLayoutPage';
import {
  followTopWarning,
  formatMm,
  pageNumberHint,
  fromDraft,
  measureSources,
  parseMm,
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

const KEYS = [...DOCUMENT_SPACING_KEYS, ...DOCUMENT_BLOCK_KEYS];
type Key = (typeof KEYS)[number];
type Fields = ReadonlyArray<readonly [Key, string]>;

type Draft = {
  pageSize: DocumentPageSize;
  width: string;
  height: string;
  switches: DocumentBlockSwitches;
  measures: Record<Key, string>;
};

function draftOf(layout: DocumentLetterheadLayout): Draft {
  return {
    pageSize: layout.pageSize,
    width: formatMm(layout.customWidthMm),
    height: formatMm(layout.customHeightMm),
    switches: pickSwitches(layout),
    measures: toDraft(layout, KEYS),
  };
}

function sameLayoutDraft(left: Draft, right: Draft): boolean {
  return (
    left.pageSize === right.pageSize &&
    sameDraft(left, right, ['width', 'height']) &&
    JSON.stringify(left.switches) === JSON.stringify(right.switches) &&
    sameDraft(left.measures, right.measures, KEYS)
  );
}

const EDGE_RANGE = { min: DOCUMENT_CUSTOM_SIZE_MIN_MM, max: DOCUMENT_CUSTOM_SIZE_MAX_MM };

const validEdge = (value: number) =>
  value >= DOCUMENT_CUSTOM_SIZE_MIN_MM && value <= DOCUMENT_CUSTOM_SIZE_MAX_MM;

export function DocumentLayoutEditor({
  current,
  kinds,
  invoice,
  actions,
  onSaved,
}: {
  current: DocumentLetterheadKindView;
  kinds: DocumentLetterheadKindView[];
  invoice: InvoiceLayoutView;
  actions: SheetActions;
  onSaved: (view: DocumentLetterheadView) => void;
}) {
  const [draft, setDraft] = useState(() => draftOf(current));
  const [base, setBase] = useState(() => draftOf(current));
  const helpId = useId();
  const reused = reusesFirstLetterhead(current.letterheadFirst, current.letterheadFollow);
  // Ein Upload kann die noch nicht gespeicherte Voreinstellung ändern.
  const incoming = draftOf(current);
  if (!sameLayoutDraft(base, incoming)) {
    setBase(incoming);
    if (sameLayoutDraft(draft, base)) setDraft(incoming);
  }
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = !sameLayoutDraft(draft, draftOf(current));
  useUnsavedChanges(dirty, () => setDraft(draftOf(current)));

  const custom = draft.pageSize === 'custom';
  const entered: DocumentLetterheadLayout = {
    kind: current.kind,
    pageSize: draft.pageSize,
    customWidthMm: custom ? parseMm(draft.width) : null,
    customHeightMm: custom ? parseMm(draft.height) : null,
    ...draft.switches,
    ...fromDraft(draft.measures, KEYS),
  };
  const page = documentPageSizeMm(entered);
  const pageValid = validEdge(page.widthMm) && validEdge(page.heightMm);
  const layout = pageValid ? sanitizeHiddenBlocks(entered, page) : entered;
  const problem = documentLetterheadError(layout);
  const shown = pageValid && KEYS.every((key) => Number.isFinite(layout[key])) ? layout : current;
  const size = documentPageSizeMm(shown);
  const ranges = documentMeasureRanges(layout, size);
  const sources = pageValid ? measureSources(current.kind, page, kinds, invoice.layout) : [];
  const { switches } = draft;
  const dateActive = switches.dateEnabled || switches.kindEnabled;
  const dateName = switches.dateEnabled ? 'Datum' : 'Dokumentart';
  const patientFields: Fields = [
    ['patientXMm', 'Patientenblock: Abstand links'],
    ['patientYMm', 'Patientenblock: Abstand oben'],
  ];
  const dateFields: Fields = [
    ['dateRightMm', `${dateName}: Abstand rechts`],
    ['dateYMm', `${dateName}: Abstand oben`],
  ];
  const contentFields: Fields = [
    ...CONTENT_FIELDS,
    ['marginLeftMm', 'Inhalt: Rand links'],
    ['marginRightMm', 'Inhalt: Rand rechts'],
  ];
  const visibleFields: Fields = [
    ...(switches.recipientBlock === 'address' ? ADDRESS_FIELDS : []),
    ...(switches.recipientBlock === 'patient' ? patientFields : []),
    ...(dateActive ? dateFields : []),
    ...contentFields,
    ...(switches.pageNumberMode !== 'off' ? PAGE_NUMBER_FIELDS : []),
  ];
  const defaults = pageValid ? resetDocumentMeasures(entered, reused) : null;

  function change(next: Draft) {
    setError(null);
    setDraft(next);
  }
  const toggle = (next: Partial<DocumentBlockSwitches>) =>
    change({ ...draft, switches: { ...switches, ...next } });

  function changeFormat(next: DocumentPageSize) {
    const base = pageValid ? layout : { ...current, ...switches };
    const baseSize = documentPageSizeMm(base);
    change(
      draftOf(
        resizeDocumentLayout(
          base,
          {
            pageSize: next,
            customWidthMm: next === 'custom' ? baseSize.widthMm : null,
            customHeightMm: next === 'custom' ? baseSize.heightMm : null,
          },
          reused,
        ),
      ),
    );
  }

  function changeEdge(edge: 'width' | 'height', value: string) {
    const next = { ...draft, [edge]: value };
    const width = parseMm(next.width);
    const height = parseMm(next.height);
    if (!validEdge(width) || !validEdge(height)) return change(next);
    const resized = resizeDocumentLayout(
      { ...layout, customWidthMm: width, customHeightMm: height },
      { pageSize: 'custom', customWidthMm: width, customHeightMm: height },
      reused,
    );
    change({ ...next, measures: draftOf(resized).measures });
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const { kind, ...body } = roundDocumentLetterhead(layout);
      const result = await api<DocumentLetterheadView>(`/api/admin/document-letterheads/${kind}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      });
      const stored = result.kinds.find((entry) => entry.kind === kind);
      if (stored) setDraft(draftOf(stored));
      onSaved(result);
      toast.success('Format und Maße gespeichert.');
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'Die Maße konnten nicht gespeichert werden.',
      );
    } finally {
      setSaving(false);
    }
  }

  const fields = (list: Fields) => (
    <div className="form-grid flat measure-grid">
      {list.map(([key, label]) => (
        <MeasureField
          key={key}
          label={label}
          value={draft.measures[key]}
          range={ranges[key]}
          describedBy={key === 'pageNumberYMm' ? helpId : undefined}
          onChange={(value) => change({ ...draft, measures: { ...draft.measures, [key]: value } })}
        />
      ))}
    </div>
  );
  const check = (key: 'dateEnabled' | 'kindEnabled', label: string) => (
    <label className="checkline">
      <input
        type="checkbox"
        checked={switches[key]}
        onChange={(event) => toggle({ [key]: event.target.checked })}
      />
      {label}
    </label>
  );
  const numbering = DOCUMENT_PAGE_NUMBER_MODES.find(
    (entry) => entry.key === switches.pageNumberMode,
  );

  return (
    <LetterheadFrame
      actions={actions}
      warning={followTopWarning(current, shown, size)}
      reset={{
        format: custom
          ? `${formatMm(page.widthMm)} × ${formatMm(page.heightMm)} mm`
          : documentPageSizeLabel(draft.pageSize),
        changes: defaults ? resetChanges(visibleFields, draft.measures, defaults) : [],
        onReset: () => {
          if (defaults) change({ ...draft, measures: toDraft(defaults, KEYS) });
        },
      }}
      dirty={dirty}
      saving={saving}
      problem={problem}
      error={error}
      onSave={() => void save()}
      ratio={size.widthMm / size.heightMm}
      preview={
        <DocumentLetterheadPreview
          current={current}
          layout={shown}
          practice={invoice.practice}
          sheet={actions.sheet}
        />
      }
      format={
        <>
          <label className="inline-field">
            Format
            <select
              value={draft.pageSize}
              onChange={(event) => {
                const next = event.target.value;
                if (isDocumentPageSize(next)) changeFormat(next);
              }}
            >
              {DOCUMENT_PAGE_SIZES.filter((entry) =>
                allowedDocumentPageSizes(current.kind).includes(entry.key),
              ).map((entry) => (
                <option key={entry.key} value={entry.key}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
          {custom ? (
            <div className="form-grid flat inline-measures">
              <MeasureField
                label="Breite"
                value={draft.width}
                range={EDGE_RANGE}
                onChange={(value) => changeEdge('width', value)}
              />
              <MeasureField
                label="Höhe"
                value={draft.height}
                range={EDGE_RANGE}
                onChange={(value) => changeEdge('height', value)}
              />
            </div>
          ) : null}
        </>
      }
      tools={
        <select
          aria-label="Maße übernehmen von"
          value=""
          disabled={sources.length === 0}
          title={sources.length === 0 ? 'Keine andere Art nutzt dieses Format.' : undefined}
          onChange={(event) => {
            const chosen = sources.find((entry) => entry.key === event.target.value);
            if (!chosen) return;
            change(draftOf(copyDocumentMeasures(layout, chosen.source)));
            toast.info(`Maße von ${chosen.label} übernommen. Bitte speichern.`);
          }}
        >
          <option value="">
            {sources.length === 0 ? 'Keine andere Art in diesem Format' : 'Maße übernehmen von …'}
          </option>
          {sources.map((entry) => (
            <option key={entry.key} value={entry.key}>
              {entry.label}
            </option>
          ))}
        </select>
      }
    >
      <MeasureGroup
        title={
          switches.recipientBlock === 'patient'
            ? 'Patientenblock'
            : switches.recipientBlock === 'none'
              ? 'Adressfeld / Patientenblock'
              : 'Adressfeld'
        }
        status={switches.recipientBlock === 'none' ? 'Aus' : 'An'}
        open
      >
        <div className="form-grid flat inline-select">
          <label>
            Angaben zum Patienten
            <select
              value={switches.recipientBlock}
              onChange={(event) => {
                const next = event.target.value;
                if (isDocumentRecipientBlock(next)) toggle({ recipientBlock: next });
              }}
            >
              {DOCUMENT_RECIPIENT_BLOCKS.map((entry) => (
                <option key={entry.key} value={entry.key}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {switches.recipientBlock === 'address' ? fields(ADDRESS_FIELDS) : null}
        {switches.recipientBlock === 'patient' ? fields(patientFields) : null}
      </MeasureGroup>
      <MeasureGroup
        title="Datum"
        status={
          [switches.dateEnabled && 'An', switches.kindEnabled && 'mit Dokumentart']
            .filter(Boolean)
            .join(', ') || 'Aus'
        }
      >
        <div className="check-row">
          {check('dateEnabled', 'Datum anzeigen')}
          {check('kindEnabled', 'Dokumentart unter dem Datum anzeigen')}
        </div>
        {dateActive ? fields(dateFields) : null}
      </MeasureGroup>
      <MeasureGroup title="Inhalt und Ränder">{fields(contentFields)}</MeasureGroup>
      <MeasureGroup title="Seitenzahl" status={numbering?.label}>
        <div className="form-grid flat inline-select">
          <label>
            Seitenzahl anzeigen
            <select
              value={switches.pageNumberMode}
              onChange={(event) => {
                const next = event.target.value;
                if (isDocumentPageNumberMode(next)) toggle({ pageNumberMode: next });
              }}
            >
              {DOCUMENT_PAGE_NUMBER_MODES.map((entry) => (
                <option key={entry.key} value={entry.key}>
                  {entry.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {switches.pageNumberMode !== 'off' ? (
          <>
            {fields(PAGE_NUMBER_FIELDS)}
            <MeasureHelp id={helpId}>
              {pageNumberHint(shown, size.heightMm, documentTypography(size).pageNumberLineMm)}
            </MeasureHelp>
          </>
        ) : null}
      </MeasureGroup>
    </LetterheadFrame>
  );
}
