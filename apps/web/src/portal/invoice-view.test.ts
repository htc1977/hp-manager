import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PortalInvoice } from '@hp/shared';
import {
  portalInvoiceBadge,
  portalInvoiceDownloadHint,
  portalInvoiceDownloadLabel,
  portalInvoiceHint,
} from './invoice-view';

const invoice = (patch: Partial<PortalInvoice> = {}): PortalInvoice => ({
  id: 1,
  number: 'RE-2026-0015',
  issuedOn: '2026-12-01',
  title: 'Behandlung',
  grossAmount: '80.00',
  cancellationStatus: null,
  cancelledBy: null,
  cancels: null,
  ...patch,
});

describe('Portal-Rechnungen', () => {
  it('kennzeichnet Storno und Original einheitlich', () => {
    const cancelled = invoice({
      cancellationStatus: 'cancelled',
      cancelledBy: { id: 2, number: 'RE-2026-0016' },
    });
    assert.deepEqual(portalInvoiceBadge(cancelled), { label: 'Storniert', className: 'pill bad' });
    assert.equal(
      portalInvoiceHint(cancelled),
      'Diese Rechnung wurde durch RE-2026-0016 storniert. Es ist keine Zahlung nötig.',
    );
    const cancellation = invoice({
      id: 2,
      number: 'RE-2026-0016',
      cancellationStatus: 'cancellation',
      cancels: { id: 1, number: 'RE-2026-0015' },
    });
    assert.deepEqual(portalInvoiceBadge(cancellation), {
      label: 'Stornorechnung',
      className: 'pill info',
    });
    assert.equal(portalInvoiceHint(cancellation), 'Storno zu RE-2026-0015.');
    assert.equal(
      portalInvoiceDownloadHint(cancelled),
      'storniert durch RE-2026-0016, keine Zahlung nötig',
    );
    assert.equal(portalInvoiceDownloadLabel('RE-2026-0015'), 'PDF RE-2026-0015 herunterladen');
  });
});
