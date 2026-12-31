import type { PortalInvoice } from '@hp/shared';

export function portalInvoiceBadge(invoice: PortalInvoice): {
  label: string;
  className: string;
} | null {
  if (invoice.cancellationStatus === 'cancelled') {
    return { label: 'Storniert', className: 'pill bad' };
  }
  if (invoice.cancellationStatus === 'cancellation') {
    return { label: 'Stornorechnung', className: 'pill info' };
  }
  return null;
}

export function portalInvoiceHint(invoice: PortalInvoice): string | null {
  if (invoice.cancellationStatus === 'cancelled' && invoice.cancelledBy) {
    return `Diese Rechnung wurde durch ${invoice.cancelledBy.number} storniert. Es ist keine Zahlung nötig.`;
  }
  if (invoice.cancellationStatus === 'cancellation' && invoice.cancels) {
    return `Storno zu ${invoice.cancels.number}.`;
  }
  return null;
}

export function portalInvoiceDownloadHint(invoice: PortalInvoice): string | null {
  if (invoice.cancellationStatus === 'cancelled' && invoice.cancelledBy) {
    return `storniert durch ${invoice.cancelledBy.number}, keine Zahlung nötig`;
  }
  return null;
}

export function portalInvoiceDownloadLabel(number: string): string {
  return `PDF ${number} herunterladen`;
}
