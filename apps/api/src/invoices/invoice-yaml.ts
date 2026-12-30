import type { InvoiceParties } from '@hp/shared';
import { dump } from 'js-yaml';
import {
  cancellationNote,
  plainLineText,
  type InvoiceCancellation,
  type PricedLine,
} from './invoice-rules';

/**
 * YAML Version 1. Beträge bleiben Zeichenketten, damit die Nachkommastellen erhalten bleiben.
 */
export function invoiceYaml(input: {
  number: string;
  sequence: number;
  issuedOn: string;
  dueOn: string;
  title: string;
  smallBusiness: boolean;
  taxNote: string;
  parties: InvoiceParties;
  lines: PricedLine[];
  exemptNet: string;
  taxableNet: string;
  vatAmount: string;
  grossAmount: string;
  iban: string;
  bic: string;
  accountHolder: string;
  cancellation?: InvoiceCancellation;
}): string {
  const document = {
    version: 1,
    setup: {
      type: input.cancellation ? 'cancellation' : 'invoice',
      number: input.number,
      sequence: input.sequence,
      date: input.issuedOn,
      due: input.dueOn,
      title: input.title,
      small_business: input.smallBusiness,
      tax_note: input.taxNote,
      currency: 'EUR',
    },
    ...(input.cancellation
      ? {
          cancellation: {
            original_number: input.cancellation.originalNumber,
            original_date: input.cancellation.originalIssuedOn,
            note: cancellationNote(input.cancellation),
            reason: input.cancellation.reason,
          },
        }
      : {}),
    practice: {
      name: input.parties.practice.name,
      street: input.parties.practice.street,
      postal_code: input.parties.practice.postalCode,
      city: input.parties.practice.city,
      email: input.parties.practice.email,
      phone: input.parties.practice.phone,
      account_holder: input.accountHolder,
      iban: input.iban,
      bic: input.bic,
    },
    patient: {
      name: input.parties.patient.name,
      salutation: input.parties.patient.salutation,
      street: input.parties.patient.street,
      house_number: input.parties.patient.houseNumber,
      postal_code: input.parties.patient.postalCode,
      city: input.parties.patient.city,
      billing_email: input.parties.patient.email,
    },
    items: input.lines.map((line) => ({
      label: plainLineText(line),
      amount: line.quantity,
      unit: line.unit,
      price: line.unitPrice,
      vat: line.vat,
      tax_rate: line.vat ? 19 : 0,
      net: line.lineNet,
      session_id: line.sessionNoteId,
    })),
    totals: {
      exempt_net: input.exemptNet,
      taxable_net: input.taxableNet,
      vat: input.vatAmount,
      gross: input.grossAmount,
    },
  };
  return dump(document, { lineWidth: 120, noRefs: true, quotingType: '"' });
}
