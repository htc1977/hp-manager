import type { CSSProperties } from 'react';
import {
  documentAddressLineMm,
  documentAddressLines,
  documentAddressPt,
  documentBlocks,
  documentDateLines,
  documentPageNumberText,
  documentPageSizeMm,
  documentPatientLines,
  documentShowsPageNumber,
  documentTemplateKindLabel,
  documentTypography,
  type DocumentBox,
  type DocumentLetterheadKindView,
  type DocumentLetterheadLayout,
  type InvoiceLayoutView,
} from '@hp/shared';
import type { Sheet } from './letterhead-form';
import { LetterheadBackground } from './LetterheadParts';

const PATIENT = {
  salutation: 'Frau',
  name: 'Mara Feld',
  street: 'Lindenweg',
  houseNumber: '4',
  postalCode: '10115',
  city: 'Berlin',
  birthDate: '12.04.1990',
};

const pt = (value: number) => `calc(${value} * var(--pt))`;
const mm = (value: number) => pt((value * 72) / 25.4);

function place(box: DocumentBox): CSSProperties {
  return { left: mm(box.xMm), top: mm(box.yMm), width: mm(box.widthMm), height: mm(box.heightMm) };
}

function Lines({
  name,
  box,
  lines,
  size,
  lineMm,
  right = false,
}: {
  name: string;
  box: DocumentBox;
  lines: string[];
  size: number;
  lineMm: number;
  right?: boolean;
}) {
  return (
    <div
      className={right ? 'sheet-block is-right' : 'sheet-block'}
      data-block={name}
      style={{ ...place(box), fontSize: pt(size), lineHeight: mm(lineMm) }}
    >
      {lines.map((line, index) => (
        <p key={index}>{line}</p>
      ))}
    </div>
  );
}

export function DocumentLetterheadPreview({
  current,
  layout,
  practice,
  sheet,
}: {
  current: DocumentLetterheadKindView;
  layout: DocumentLetterheadLayout;
  practice: InvoiceLayoutView['practice'];
  sheet: Sheet;
}) {
  const first = sheet === 'first';
  const own = !first && current.letterheadFollow !== null;
  const kind = own ? current.letterheadFollow : current.letterheadFirst;
  const version = own ? current.letterheadFollowVersion : current.letterheadFirstVersion;
  const size = documentPageSizeMm(layout);
  const type = documentTypography(size);
  const blocks = documentBlocks(layout, size);
  const top = first ? layout.contentTopFirstMm : layout.contentTopFollowMm;
  const bottom = first ? layout.bottomGapFirstMm : layout.bottomGapFollowMm;
  const content = {
    xMm: layout.marginLeftMm,
    yMm: top,
    widthMm: size.widthMm - layout.marginLeftMm - layout.marginRightMm,
    heightMm: size.heightMm - top - bottom,
  };
  // Die Vorschau zeigt ein zweiseitiges Dokument, damit „Nur bei mehreren Seiten“ sichtbar ist.
  const numbered = documentShowsPageNumber(layout.pageNumberMode, 2);
  const contact = [
    practice.street,
    `${practice.postalCode} ${practice.city}`.trim(),
    [practice.phone, practice.email].filter((part) => part.trim().length > 0).join(' · '),
  ].filter((line) => line.trim().length > 0);

  return (
    <article
      className="sheet"
      aria-label={first ? 'Vorschau erste Seite' : 'Vorschau Folgeseite'}
      style={{ aspectRatio: `${size.widthMm} / ${size.heightMm}` }}
    >
      <div
        className="sheet-scale sheet-document"
        style={{ ['--pt' as string]: `calc(100cqw / ${(size.widthMm * 72) / 25.4})` }}
      >
        {kind && version ? (
          <LetterheadBackground
            kind={kind}
            url={`/api/admin/document-letterheads/${current.kind}/${own ? 'follow' : 'first'}?v=${encodeURIComponent(version)}`}
          />
        ) : first ? (
          <div
            className="sheet-head"
            style={{
              left: mm(content.xMm),
              top: mm(layout.marginLeftMm),
              width: mm(content.widthMm),
              paddingBottom: pt(8),
              fontSize: pt(9),
            }}
          >
            <strong style={{ fontSize: pt(16) }}>{practice.name}</strong>
            {contact.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        ) : null}
        {first && blocks.address ? (
          <Lines
            name="address"
            box={blocks.address}
            lines={documentAddressLines(PATIENT)}
            size={documentAddressPt(layout, size)}
            lineMm={documentAddressLineMm(layout, size)}
          />
        ) : null}
        {first && blocks.patient ? (
          <Lines
            name="patient"
            box={blocks.patient}
            lines={documentPatientLines(PATIENT)}
            size={type.bodyPt}
            lineMm={type.bodyLineMm}
          />
        ) : null}
        {first && blocks.date ? (
          <Lines
            name="date"
            box={blocks.date}
            lines={documentDateLines(layout, current.kind, '30.12.2026')}
            size={type.datePt}
            lineMm={type.dateLineMm}
            right
          />
        ) : null}
        {numbered && blocks.pageNumber ? (
          <Lines
            name="page-number"
            box={blocks.pageNumber}
            lines={[documentPageNumberText(first ? 1 : 2, 2)]}
            size={type.pageNumberPt}
            lineMm={type.pageNumberLineMm}
          />
        ) : null}
        <div
          className="sheet-content-area"
          data-block="content-area"
          style={place(content)}
          aria-hidden="true"
        />
        <div
          className="sheet-body sheet-content"
          data-block="content"
          style={{ ...place(content), fontSize: pt(type.bodyPt) }}
        >
          {first ? (
            <strong style={{ fontSize: pt(type.titlePt), marginBottom: pt(type.titlePt * 0.8) }}>
              Beispiel: {documentTemplateKindLabel(current.kind)}
            </strong>
          ) : null}
          <p>
            {first
              ? 'Hier beginnt der Text des Dokuments. Er läuft innerhalb der eingestellten Ränder und endet am Abstand zum Seitenende.'
              : 'Hier wird der Text des Dokuments fortgesetzt.'}
          </p>
        </div>
      </div>
    </article>
  );
}
