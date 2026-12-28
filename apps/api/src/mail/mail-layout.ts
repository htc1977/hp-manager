export const MAIL_LOGO_CID = 'praxis-logo';

export type MailPractice = {
  name: string;
  street: string;
  postalCode: string;
  city: string;
  email: string;
  phone: string;
};

export type MailLayout = {
  practice: MailPractice;
  logoCid: string | null;
};

const INK = '#1c1915';
const ACCENT = '#8a5a2a';
const PAPER = '#f6f3ee';
const CARD = '#fffcf8';
const LINE = '#e4dcd0';
const MUTED = '#5c564e';

export function wrapMailHtml(innerHtml: string, layout: MailLayout): string {
  const practiceName = layout.practice.name.trim() || 'Praxis';
  const header = layout.logoCid
    ? `<img src="cid:${escapeHtml(layout.logoCid)}" alt="${escapeHtml(practiceName)}" width="180" style="display:block;max-width:180px;height:auto;border:0;">`
    : `<p style="margin:0;font-size:20px;line-height:1.3;font-weight:700;color:${INK};">${escapeHtml(practiceName)}</p>`;
  const footer = footerLines(layout.practice)
    .map(
      (line) =>
        `<p style="margin:0 0 4px;font-size:13px;line-height:1.45;color:${MUTED};">${escapeHtml(line)}</p>`,
    )
    .join('');
  return `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(practiceName)}</title>
</head>
<body style="margin:0;padding:0;background:${PAPER};color:${INK};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPER};">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${CARD};border:1px solid ${LINE};">
<tr><td style="padding:24px 28px 12px;border-bottom:1px solid ${LINE};">${header}</td></tr>
<tr><td style="padding:24px 28px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.55;color:${INK};">${innerHtml}</td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid ${LINE};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<p style="margin:0 0 10px;font-size:15px;line-height:1.45;color:${INK};">Mit freundlichen Grüßen</p>
${footer}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

export function mailButton(url: string, label: string): string {
  const href = escapeHtml(url);
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:18px 0 8px;"><tr><td style="background:${ACCENT};border-radius:4px;"><a href="${href}" style="display:inline-block;padding:12px 18px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.2;color:#ffffff;text-decoration:none;">${escapeHtml(label)}</a></td></tr></table><p style="margin:0 0 12px;font-size:13px;line-height:1.45;color:${MUTED};word-break:break-all;"><a href="${href}" style="color:${ACCENT};">${href}</a></p>`;
}

export function mailCode(code: string, validity: string): string {
  return `<p style="margin:18px 0 6px;font-size:28px;line-height:1.2;letter-spacing:0.18em;font-weight:700;color:${INK};">${escapeHtml(code)}</p><p style="margin:0 0 12px;font-size:14px;line-height:1.45;color:${MUTED};">${escapeHtml(validity)}</p>`;
}

export function mailFacts(rows: Array<[string, string]>): string {
  const body = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:4px 12px 4px 0;font-size:14px;color:${MUTED};vertical-align:top;">${escapeHtml(label)}</td><td style="padding:4px 0;font-size:14px;color:${INK};">${escapeHtml(value)}</td></tr>`,
    )
    .join('');
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:12px 0 16px;border-top:1px solid ${LINE};border-bottom:1px solid ${LINE};">${body}</table>`;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function footerLines(practice: MailPractice): string[] {
  const lines: string[] = [];
  const name = practice.name.trim();
  if (name) lines.push(name);
  const street = practice.street.trim();
  if (street) lines.push(street);
  const place = [practice.postalCode.trim(), practice.city.trim()].filter(Boolean).join(' ');
  if (place) lines.push(place);
  const phone = practice.phone.trim();
  if (phone) lines.push(`Telefon ${phone}`);
  const email = practice.email.trim();
  if (email) lines.push(email);
  return lines;
}
