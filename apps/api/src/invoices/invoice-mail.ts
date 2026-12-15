import { formatEuro, germanDate } from './invoice-rules';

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
  const html = `<p>${escapeHtml(greeting)}</p><p>Ihre Rechnung ${escapeHtml(input.number)} vom ${escapeHtml(germanDate(input.issuedOn))} über ${escapeHtml(amount)} stellen wir über den sicheren Download bereit.</p><p>Titel: ${escapeHtml(input.title)}</p><p>Für den Download senden wir einen Code an diese E-Mail-Adresse.<br><a href="${escapeHtml(input.url)}">${escapeHtml(input.url)}</a></p><p>Zahlbar bis zum ${escapeHtml(germanDate(input.dueOn))}.</p>`;
  return { subject: `Rechnung ${input.number}`, text, html };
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
  const html = `<p>${escapeHtml(greeting)}</p><p>zu unserer Rechnung ${escapeHtml(input.number)} vom ${escapeHtml(germanDate(input.issuedOn))} über ${escapeHtml(amount)} ist der Betrag noch offen. Fällig war der ${escapeHtml(germanDate(input.dueOn))}.</p><p>Die Rechnung laden Sie hier herunter:<br><a href="${escapeHtml(input.url)}">${escapeHtml(input.url)}</a></p>`;
  return { subject: `Zahlungserinnerung zu Rechnung ${input.number}`, text, html };
}

function greet(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 0 ? `Guten Tag ${trimmed},` : 'Guten Tag,';
}

function euro(amount: string): string {
  const [whole, fraction = '00'] = amount.split('.');
  const cents = BigInt(whole || '0') * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2));
  return formatEuro(cents);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
