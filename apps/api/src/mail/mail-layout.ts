import {
  DEFAULT_BRANDING_COLORS,
  contrastRatio,
  type BrandingColors,
} from '@hp/shared';

export const MAIL_LOGO_CID = 'praxis-logo';

export type MailPractice = {
  name: string;
  street: string;
  postalCode: string;
  city: string;
  email: string;
  phone: string;
};

export type MailColors = Pick<BrandingColors, 'paper' | 'card' | 'ink' | 'accent' | 'line'>;

export type MailLayout = {
  practice: MailPractice;
  logoCid: string | null;
  colors?: MailColors;
};

const TOKEN = {
  ink: '__MAIL_INK__',
  accent: '__MAIL_ACCENT__',
  paper: '__MAIL_PAPER__',
  card: '__MAIL_CARD__',
  line: '__MAIL_LINE__',
  muted: '__MAIL_MUTED__',
  buttonInk: '__MAIL_BUTTON_INK__',
} as const;

export function wrapMailHtml(innerHtml: string, layout: MailLayout): string {
  const colors = mailColors(layout.colors);
  const practiceName = layout.practice.name.trim() || 'Praxis';
  const header = layout.logoCid
    ? `<img src="cid:${escapeHtml(layout.logoCid)}" alt="${escapeHtml(practiceName)}" width="180" style="display:block;max-width:180px;height:auto;border:0;">`
    : `<p style="margin:0;font-size:20px;line-height:1.3;font-weight:700;color:${TOKEN.ink};">${escapeHtml(practiceName)}</p>`;
  const footer = footerLines(layout.practice)
    .map(
      (line) =>
        `<p style="margin:0 0 4px;font-size:13px;line-height:1.45;color:${TOKEN.muted};">${escapeHtml(line)}</p>`,
    )
    .join('');
  const html = `<!DOCTYPE html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(practiceName)}</title>
</head>
<body style="margin:0;padding:0;background:${TOKEN.paper};color:${TOKEN.ink};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${TOKEN.paper};">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${TOKEN.card};border:1px solid ${TOKEN.line};">
<tr><td style="padding:24px 28px 12px;border-bottom:1px solid ${TOKEN.line};">${header}</td></tr>
<tr><td style="padding:24px 28px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.55;color:${TOKEN.ink};">${innerHtml}</td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid ${TOKEN.line};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<p style="margin:0 0 10px;font-size:15px;line-height:1.45;color:${TOKEN.ink};">Mit freundlichen Grüßen</p>
${footer}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  return applyMailColors(html, colors);
}

export function mailButton(url: string, label: string): string {
  const href = escapeHtml(url);
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:18px 0 8px;"><tr><td style="background:${TOKEN.accent};border-radius:4px;"><a href="${href}" style="display:inline-block;padding:12px 18px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.2;color:${TOKEN.buttonInk};text-decoration:none;">${escapeHtml(label)}</a></td></tr></table><p style="margin:0 0 12px;font-size:13px;line-height:1.45;color:${TOKEN.muted};word-break:break-all;"><a href="${href}" style="color:${TOKEN.accent};">${href}</a></p>`;
}

export function mailCode(code: string, validity: string): string {
  return `<p style="margin:18px 0 6px;font-size:28px;line-height:1.2;letter-spacing:0.18em;font-weight:700;color:${TOKEN.ink};">${escapeHtml(code)}</p><p style="margin:0 0 12px;font-size:14px;line-height:1.45;color:${TOKEN.muted};">${escapeHtml(validity)}</p>`;
}

export function mailFacts(rows: Array<[string, string]>): string {
  const body = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:4px 12px 4px 0;font-size:14px;color:${TOKEN.muted};vertical-align:top;">${escapeHtml(label)}</td><td style="padding:4px 0;font-size:14px;color:${TOKEN.ink};">${escapeHtml(value)}</td></tr>`,
    )
    .join('');
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:12px 0 16px;border-top:1px solid ${TOKEN.line};border-bottom:1px solid ${TOKEN.line};">${body}</table>`;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function mailColors(colors?: MailColors | null): Required<MailColors> & {
  muted: string;
  buttonInk: string;
} {
  const paper = colors?.paper ?? DEFAULT_BRANDING_COLORS.paper;
  const card = colors?.card ?? DEFAULT_BRANDING_COLORS.card;
  const ink = colors?.ink ?? DEFAULT_BRANDING_COLORS.ink;
  const accent = colors?.accent ?? DEFAULT_BRANDING_COLORS.accent;
  const line = colors?.line ?? DEFAULT_BRANDING_COLORS.line;
  return {
    paper,
    card,
    ink,
    accent,
    line,
    muted: mixHex(ink, paper, 0.62),
    buttonInk: contrastRatio('#ffffff', accent) >= 3 ? '#ffffff' : ink,
  };
}

function applyMailColors(
  html: string,
  colors: ReturnType<typeof mailColors>,
): string {
  return html
    .replaceAll(TOKEN.ink, colors.ink)
    .replaceAll(TOKEN.accent, colors.accent)
    .replaceAll(TOKEN.paper, colors.paper)
    .replaceAll(TOKEN.card, colors.card)
    .replaceAll(TOKEN.line, colors.line)
    .replaceAll(TOKEN.muted, colors.muted)
    .replaceAll(TOKEN.buttonInk, colors.buttonInk);
}

function mixHex(foreground: string, background: string, amount: number): string {
  const left = hexChannels(foreground);
  const right = hexChannels(background);
  const mixed = left.map((channel, index) =>
    Math.round(channel * amount + (right[index] ?? 0) * (1 - amount)),
  );
  return `#${mixed.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

function hexChannels(hex: string): number[] {
  const value = hex.replace('#', '');
  return [0, 2, 4].map((offset) => Number.parseInt(value.slice(offset, offset + 2), 16));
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
