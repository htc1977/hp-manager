export function downloadCodeMail(input: { code: string; minutes: number; debug: boolean }): {
  subject: string;
  text: string;
  html: string;
} {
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
  const html = `${note ? `<p>${escapeHtml(note)}</p>` : ''}<p>Ihr Code für den Rechnungsdownload lautet <strong>${escapeHtml(input.code)}</strong>.</p><p>Er ist ${input.minutes} Minuten gültig.</p>`;
  return {
    subject: input.debug
      ? '[DEBUG] Ihr Code für den Rechnungsdownload'
      : 'Ihr Code für den Rechnungsdownload',
    text,
    html,
  };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
