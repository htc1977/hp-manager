import { withTemplate, type TemplatedMail } from '../mail/mail-template';
import { escapeHtml, mailButton, mailFacts } from '../mail/mail-layout';
import {
  cancellationNote,
  formatEuro,
  germanDate,
  signedCents,
  type InvoiceCancellation,
} from './invoice-rules';

export function invoiceMail(input: {
  patientName: string;
  number: string;
  issuedOn: string;
  dueOn: string;
  title: string;
  grossAmount: string;
  url: string;
}): TemplatedMail {
  const greeting = greet(input.patientName);
  const amount = euro(input.grossAmount);
  const text = [
    greeting,
    '',
    `Ihre Rechnung ${input.number} vom ${germanDate(input.issuedOn)} über ${amount} stellen wir über den sicheren Download bereit.`,
    `Titel: ${input.title}`,
    '',
    'Für den Download senden wir einen Code an diese E-Mail-Adresse.',
    input.url,
    '',
    `Zahlbar bis zum ${germanDate(input.dueOn)}.`,
  ].join('\n');
  const html = `<p>${escapeHtml(greeting)}</p><p>Ihre Rechnung ${escapeHtml(input.number)} vom ${escapeHtml(germanDate(input.issuedOn))} über ${escapeHtml(amount)} stellen wir über den sicheren Download bereit.</p>${mailFacts(
    [
      ['Nummer', input.number],
      ['Datum', germanDate(input.issuedOn)],
      ['Betrag', amount],
      ['Fällig', germanDate(input.dueOn)],
      ['Titel', input.title],
    ],
  )}<p>Für den Download senden wir einen Code an diese E-Mail-Adresse.</p>${mailButton(input.url, 'Rechnung herunterladen')}`;
  return withTemplate(
    { subject: `Rechnung ${input.number}`, text, html },
    {
      kind: 'invoice',
      values: {
        'patient.name': input.patientName.trim(),
        'rechnung.nummer': input.number,
        'rechnung.datum': germanDate(input.issuedOn),
        'rechnung.betrag': amount,
        'rechnung.faellig': germanDate(input.dueOn),
        'rechnung.titel': input.title,
      },
      facts: [
        ['Nummer', input.number],
        ['Datum', germanDate(input.issuedOn)],
        ['Betrag', amount],
        ['Fällig', germanDate(input.dueOn)],
        ['Titel', input.title],
      ],
      action: { url: input.url, label: 'Rechnung herunterladen' },
    },
  );
}

export function cancellationMail(input: {
  patientName: string;
  number: string;
  issuedOn: string;
  title: string;
  grossAmount: string;
  url: string;
  cancellation: InvoiceCancellation;
}): TemplatedMail {
  const greeting = greet(input.patientName);
  const amount = euro(input.grossAmount);
  const note = cancellationNote(input.cancellation);
  const intro = `Ihre Stornorechnung ${input.number} vom ${germanDate(input.issuedOn)} über ${amount} stellen wir über den sicheren Download bereit.`;
  const text = [
    greeting,
    '',
    intro,
    note,
    `Titel: ${input.title}`,
    '',
    'Für den Download senden wir einen Code an diese E-Mail-Adresse.',
    input.url,
  ].join('\n');
  const html = `<p>${escapeHtml(greeting)}</p><p>${escapeHtml(intro)}</p><p>${escapeHtml(note)}</p>${mailFacts(
    [
      ['Nummer', input.number],
      ['Datum', germanDate(input.issuedOn)],
      ['Betrag', amount],
      ['Titel', input.title],
    ],
  )}<p>Für den Download senden wir einen Code an diese E-Mail-Adresse.</p>${mailButton(input.url, 'Stornorechnung herunterladen')}`;
  return withTemplate(
    { subject: `Stornorechnung ${input.number}`, text, html },
    {
      kind: 'invoice_cancellation',
      values: {
        'patient.name': input.patientName.trim(),
        'rechnung.nummer': input.number,
        'rechnung.datum': germanDate(input.issuedOn),
        'rechnung.betrag': amount,
        'rechnung.titel': input.title,
        'storno.ursprungsnummer': input.cancellation.originalNumber,
        'storno.ursprungsdatum': germanDate(input.cancellation.originalIssuedOn),
      },
      facts: [
        ['Nummer', input.number],
        ['Datum', germanDate(input.issuedOn)],
        ['Betrag', amount],
        ['Titel', input.title],
      ],
      action: { url: input.url, label: 'Stornorechnung herunterladen' },
    },
  );
}

export function reminderMail(input: {
  patientName: string;
  number: string;
  issuedOn: string;
  dueOn: string;
  grossAmount: string;
  url: string;
}): TemplatedMail {
  const greeting = greet(input.patientName);
  const amount = euro(input.grossAmount);
  const text = [
    greeting,
    '',
    `zu unserer Rechnung ${input.number} vom ${germanDate(input.issuedOn)} über ${amount} ist der Betrag noch offen.`,
    `Fällig war der ${germanDate(input.dueOn)}.`,
    '',
    'Die Rechnung laden Sie hier herunter:',
    input.url,
  ].join('\n');
  const html = `<p>${escapeHtml(greeting)}</p><p>zu unserer Rechnung ${escapeHtml(input.number)} vom ${escapeHtml(germanDate(input.issuedOn))} über ${escapeHtml(amount)} ist der Betrag noch offen.</p>${mailFacts(
    [
      ['Nummer', input.number],
      ['Datum', germanDate(input.issuedOn)],
      ['Betrag', amount],
      ['Fällig', germanDate(input.dueOn)],
    ],
  )}<p>Die Rechnung laden Sie hier herunter:</p>${mailButton(input.url, 'Rechnung herunterladen')}`;
  return withTemplate(
    { subject: `Zahlungserinnerung zu Rechnung ${input.number}`, text, html },
    {
      kind: 'payment_reminder',
      values: {
        'patient.name': input.patientName.trim(),
        'rechnung.nummer': input.number,
        'rechnung.datum': germanDate(input.issuedOn),
        'rechnung.betrag': amount,
        'rechnung.faellig': germanDate(input.dueOn),
      },
      facts: [
        ['Nummer', input.number],
        ['Datum', germanDate(input.issuedOn)],
        ['Betrag', amount],
        ['Fällig', germanDate(input.dueOn)],
      ],
      action: { url: input.url, label: 'Rechnung herunterladen' },
    },
  );
}

function greet(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 0 ? `Guten Tag ${trimmed},` : 'Guten Tag,';
}

function euro(amount: string): string {
  return formatEuro(signedCents(amount));
}
