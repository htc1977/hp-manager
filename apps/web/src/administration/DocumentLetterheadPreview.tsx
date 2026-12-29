import {
  documentPageSizeMm,
  type DocumentLetterheadKindView,
  type DocumentSpacing,
  type InvoiceLayoutView,
} from '@hp/shared';

export function DocumentLetterheadPreview({
  current,
  spacing,
  practice,
  sheet,
}: {
  current: DocumentLetterheadKindView;
  spacing: DocumentSpacing;
  practice: InvoiceLayoutView['practice'];
  sheet: 'first' | 'follow';
}) {
  const first = sheet === 'first';
  const kind = first
    ? current.letterheadFirst
    : (current.letterheadFollow ?? current.letterheadFirst);
  const version = first
    ? current.letterheadFirstVersion
    : (current.letterheadFollowVersion ?? current.letterheadFirstVersion);
  const slot = first || current.letterheadFollow === null ? 'first' : 'follow';
  const size = documentPageSizeMm(current);
  const top = first ? spacing.contentTopFirstMm : spacing.contentTopFollowMm;
  const bottom = first ? spacing.bottomGapFirstMm : spacing.bottomGapFollowMm;

  return (
    <article
      className="sheet"
      aria-label={first ? 'Vorschau erste Seite' : 'Vorschau Folgeseite'}
      style={{ aspectRatio: `${size.widthMm} / ${size.heightMm}` }}
    >
      <div
        className="sheet-scale"
        style={{ ['--pt' as string]: `calc(100cqw / ${(size.widthMm * 72) / 25.4})` }}
      >
        {kind && version ? (
          kind === 'pdf' ? (
            <object
              className="sheet-bg"
              data={`/api/admin/document-letterheads/${current.kind}/${slot}?v=${encodeURIComponent(version)}`}
              type="application/pdf"
              aria-hidden="true"
            />
          ) : (
            <img
              className="sheet-bg"
              src={`/api/admin/document-letterheads/${current.kind}/${slot}?v=${encodeURIComponent(version)}`}
              alt=""
            />
          )
        ) : (
          <div className="sheet-letterhead" style={{ padding: first ? '4% 8% 0' : '4% 8% 0' }}>
            <strong>{practice.name}</strong>
            {first ? (
              <>
                <span>{practice.street}</span>
                <span>
                  {practice.postalCode} {practice.city}
                </span>
              </>
            ) : null}
          </div>
        )}
        <div
          className="sheet-body"
          style={{
            top: `${(top / size.heightMm) * 100}%`,
            bottom: `${(bottom / size.heightMm) * 100}%`,
            left: `${(spacing.marginLeftMm / size.widthMm) * 100}%`,
            right: `${(spacing.marginRightMm / size.widthMm) * 100}%`,
          }}
        >
          <p>Frau</p>
          <p>Mara Feld</p>
          <p>Lindenweg 4</p>
          <p>10115 Berlin</p>
          <h3 className="sheet-title">{first ? 'Befund' : 'Fortsetzung'}</h3>
          <p>Beispieltext auf dem Briefpapier dieser Art.</p>
        </div>
        <div className="layout-line" style={{ top: `${(top / size.heightMm) * 100}%` }} />
      </div>
    </article>
  );
}
