export function appointmentReminderMail(input: {
  patientName: string;
  title: string;
  startsAt: Date;
  location: string;
}): { subject: string; text: string; html: string } {
  const greeting = greet(input.patientName);
  const when = berlinStamp(input.startsAt);
  const place = input.location.trim();
  const lines = [greeting, '', `wir erinnern an Ihren Termin „${input.title}“ am ${when}.`];
  if (place.length > 0) lines.push(`Ort: ${place}`);
  const text = lines.join('\n');
  const placeHtml = place.length > 0 ? `<p>Ort: ${escapeHtml(place)}</p>` : '';
  const html = `<p>${escapeHtml(greeting)}</p><p>wir erinnern an Ihren Termin „${escapeHtml(input.title)}“ am ${escapeHtml(when)}.</p>${placeHtml}`;
  return { subject: `Terminerinnerung: ${input.title}`, text, html };
}

function greet(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 0 ? `Guten Tag ${trimmed},` : 'Guten Tag,';
}

function berlinStamp(date: Date): string {
  return new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
