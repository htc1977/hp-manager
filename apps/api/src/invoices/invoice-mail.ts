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
}): { subject: string; text: string; html: string } {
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
  return { subject: `Rechnung ${input.number}`, text, html };
}

export function cancellationMail(input: {
  patientName: string;
  number: string;
  issuedOn: string;
  title: string;
  grossAmount: string;
  url: string;
  cancellation: InvoiceCancellation;
}): { subject: string; text: string; html: string } {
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
  return { subject: `Stornorechnung ${input.number}`, text, html };
}

export function reminderMail(input: {
  patientName: string;
  number: string;
  issuedOn: string;
  dueOn: string;
  grossAmount: string;
  url: string;
}): { subject: string; text: string; html: string } {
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
  return { subject: `Zahlungserinnerung zu Rechnung ${input.number}`, text, html };
}

function greet(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 0 ? `Guten Tag ${trimmed},` : 'Guten Tag,';
}

function euro(amount: string): string {
  return formatEuro(signedCents(amount));
}
