/** Eingebettete PDF ohne Seitenleiste und auf die Breite skaliert. */
export function pdfEmbedUrl(url: string): string {
  return `${url.split('#', 1)[0]}#navpanes=0&view=FitH`;
}

export type CheckedField = {
  label: string;
  select: boolean;
  validity: Pick<ValidityState, 'valid' | 'valueMissing'>;
};

/** Deutsche Meldung zum ersten ungültigen Feld oder null. */
export function fieldsError(fields: Iterable<CheckedField>): string | null {
  for (const field of fields) {
    if (field.validity.valid) continue;
    const name = field.label.trim();
    if (!field.validity.valueMissing) {
      return name ? `Die Angabe im Feld „${name}“ ist ungültig.` : 'Eine Angabe ist ungültig.';
    }
    if (!name) return 'Bitte alle Pflichtfelder ausfüllen.';
    return field.select
      ? `Bitte im Feld „${name}“ einen Eintrag auswählen.`
      : `Bitte das Feld „${name}“ ausfüllen.`;
  }
  return null;
}

/** Prüft die Felder eines Formulars, ohne die Meldung des Browsers zu öffnen. */
export function formError(form: HTMLFormElement): string | null {
  const fields: CheckedField[] = [];
  for (const element of Array.from(form.elements)) {
    if (
      !(element instanceof HTMLInputElement) &&
      !(element instanceof HTMLSelectElement) &&
      !(element instanceof HTMLTextAreaElement)
    ) {
      continue;
    }
    if (!element.willValidate) continue;
    fields.push({
      label: labelOf(element),
      select: element instanceof HTMLSelectElement,
      validity: element.validity,
    });
  }
  return fieldsError(fields);
}

/** Nur der Text der Beschriftung, ohne Auswahlwerte, Einheiten und Meldungen. */
function labelOf(element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): string {
  const named = element.labels?.[0]?.querySelector(':scope > .field-label')?.textContent?.trim();
  if (named) return named;
  const nodes = Array.from(element.labels?.[0]?.childNodes ?? []);
  const text = nodes
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent ?? '')
    .join(' ')
    .trim();
  return text || element.getAttribute('aria-label') || '';
}
