import { useEffect, useState } from 'react';
import {
  CONTENT_LEFT_MM,
  META_LINE_MM,
  metaRightEdgeMm,
  pageSizeMm,
  type InvoiceLayout,
  type InvoiceLayoutView,
  type LetterheadKind,
} from '@hp/shared';
import QRCode from 'qrcode';
import { LetterheadBackground } from './LetterheadParts';

const SAMPLE_GIRO =
  'BCD\n002\n1\nSCT\nCOBADEFFXXX\nPraxis\nDE89370400440532013000\nEUR80.00\n\nRE-2026-0001\n\nRechnung';

export function InvoiceLayoutPreview({
  view,
  layout,
  sheet,
}: {
  view: InvoiceLayoutView;
  layout: InvoiceLayout;
  sheet: 'first' | 'follow';
}) {
  const first = sheet === 'first';
  const kind = first ? view.letterheadFirst : (view.letterheadFollow ?? view.letterheadFirst);
  const version = first
    ? view.letterheadFirstVersion
    : (view.letterheadFollowVersion ?? view.letterheadFirstVersion);
  const slot = first || view.letterheadFollow === null ? 'first' : 'follow';
  const page = first ? 1 : 2;
  const size = pageSizeMm(layout.pageSize);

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
        <Letterhead
          kind={kind}
          slot={slot}
          version={version}
          practice={view.practice}
          compact={!first}
        />
        {!first ? (
          <p
            className="sheet-page-no"
            style={box(layout.pageNumberXMm, layout.pageNumberYMm, 40, 6, size)}
          >
            Seite {page}
          </p>
        ) : null}
        {first ? <Head layout={layout} size={size} /> : null}
        <div
          className="sheet-content-area"
          data-block="content-area"
          aria-hidden="true"
          style={{
            top: y(first ? layout.contentTopFirstMm : layout.contentTopFollowMm, size.heightMm),
            bottom: y(first ? layout.bottomGapFirstMm : layout.bottomGapFollowMm, size.heightMm),
            left: x(CONTENT_LEFT_MM, size.widthMm),
            right: x(size.widthMm - layout.contentRightMm, size.widthMm),
          }}
        />
        <div
          className="sheet-body"
          style={{
            top: y(first ? layout.contentTopFirstMm : layout.contentTopFollowMm, size.heightMm),
            bottom: y(first ? layout.bottomGapFirstMm : layout.bottomGapFollowMm, size.heightMm),
            left: x(CONTENT_LEFT_MM, size.widthMm),
            right: x(size.widthMm - layout.contentRightMm, size.widthMm),
          }}
        >
          {first ? <h3 className="sheet-title">Behandlung Dezember</h3> : null}
          <table className="sheet-lines">
            <thead>
              <tr>
                <th>Beschreibung</th>
                <th>Menge</th>
                <th>Netto</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Behandlung</td>
                <td>1</td>
                <td>80,00 €</td>
              </tr>
            </tbody>
          </table>
          {first ? (
            <>
              <div className="sheet-sums">
                <div>
                  <span>Gesamtbetrag</span>
                  <span>80,00 €</span>
                </div>
              </div>
              <div className="sheet-pay">
                <p className="sheet-pay-text">
                  Bitte überweisen Sie 80,00 € unter Angabe der Rechnungsnummer RE-2026-0001.
                </p>
                <div
                  className="sheet-qr-wrap"
                  style={{ width: `${(layout.qrSizeMm / size.widthMm) * 100}cqi` }}
                >
                  <div className="sheet-qr" aria-label="GiroCode">
                    <GiroMark text={SAMPLE_GIRO} />
                  </div>
                </div>
              </div>
            </>
          ) : (
            <p className="muted">Weitere Positionen der Folgeseite.</p>
          )}
        </div>
        <div
          className="layout-line"
          style={{
            top: y(first ? layout.contentTopFirstMm : layout.contentTopFollowMm, size.heightMm),
          }}
        />
      </div>
    </article>
  );
}

function Head({
  layout,
  size,
}: {
  layout: InvoiceLayout;
  size: { widthMm: number; heightMm: number };
}) {
  const address = ['Frau', 'Mara Feld', 'Lindenweg 4', '10115 Berlin'];
  const meta: Array<[string, string]> = [
    ['Rechnung', 'RE-2026-0001'],
    ['Datum', '24.12.2026'],
    ['Fällig', '07.01.2027'],
  ];
  const metaRight = metaRightEdgeMm(layout);
  const metaLeft = Math.max(8, layout.addressXMm);
  return (
    <>
      <div
        className="sheet-address"
        style={box(
          layout.addressXMm,
          layout.addressYMm,
          layout.addressWidthMm,
          layout.addressHeightMm,
          size,
        )}
      >
        {address.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      <dl
        className="sheet-meta"
        style={{
          left: x(metaLeft, size.widthMm),
          top: y(layout.metaYMm, size.heightMm),
          width: x(Math.max(36, metaRight - metaLeft), size.widthMm),
        }}
      >
        {meta.map(([label, value]) => (
          <div key={label} style={{ height: `${(META_LINE_MM / size.heightMm) * 100}%` }}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function Letterhead({
  kind,
  slot,
  version,
  practice,
  compact,
}: {
  kind: LetterheadKind | null;
  slot: 'first' | 'follow';
  version: string | null;
  practice: InvoiceLayoutView['practice'];
  compact: boolean;
}) {
  if (kind && version) {
    const src = `/api/admin/invoice-layout/letterhead/${slot}?v=${encodeURIComponent(version)}`;
    return <LetterheadBackground kind={kind} url={src} />;
  }
  return (
    <div className="sheet-letterhead" style={{ padding: compact ? '4% 8% 0' : '4% 8% 0' }}>
      <strong>{practice.name}</strong>
      {compact ? null : (
        <>
          <span>{practice.street}</span>
          <span>
            {practice.postalCode} {practice.city}
          </span>
        </>
      )}
    </div>
  );
}

function GiroMark({ text }: { text: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(text, {
      errorCorrectionLevel: 'M',
      margin: 0,
      width: 280,
      color: { dark: '#000000', light: '#ffffff' },
    })
      .then((url) => {
        if (alive) setSrc(url);
      })
      .catch(() => {
        if (alive) setSrc(null);
      });
    return () => {
      alive = false;
    };
  }, [text]);
  return src ? <img src={src} alt="" /> : <span>GiroCode</span>;
}

function x(mm: number, widthMm: number): string {
  return `${(mm / widthMm) * 100}%`;
}

function y(mm: number, heightMm: number): string {
  return `${(mm / heightMm) * 100}%`;
}

function box(
  left: number,
  top: number,
  width: number,
  height: number,
  size: { widthMm: number; heightMm: number },
) {
  return {
    left: x(left, size.widthMm),
    top: y(top, size.heightMm),
    width: x(width, size.widthMm),
    height: y(height, size.heightMm),
  };
}
