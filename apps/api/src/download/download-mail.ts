import { withTemplate, type TemplatedMail } from '../mail/mail-template';
import { escapeHtml, mailCode } from '../mail/mail-layout';

export function downloadCodeMail(input: {
  code: string;
  minutes: number;
  debug: boolean;
}): TemplatedMail {
  const note = input.debug
    ? 'Dies ist eine Debug-Ablage. Es wurde keine Mail an die Patientenadresse versendet.'
    : null;
  const text = [
    note,
    `Ihr Code für den Rechnungsdownload lautet ${input.code}.`,
    `Er ist ${input.minutes} Minuten gültig.`,
  ]
    .filter((line): line is string => line !== null)
    .join('\n\n');
  const html = `${note ? `<p>${escapeHtml(note)}</p>` : ''}<p>Ihr Code für den Rechnungsdownload:</p>${mailCode(input.code, `Er ist ${input.minutes} Minuten gültig.`)}`;
  return withTemplate(
    {
      subject: input.debug
        ? '[DEBUG] Ihr Code für den Rechnungsdownload'
        : 'Ihr Code für den Rechnungsdownload',
      text,
      html,
    },
    {
      kind: 'download_code',
      code: { value: input.code, validity: `Er ist ${input.minutes} Minuten gültig.` },
      debugNote: note,
    },
  );
}
