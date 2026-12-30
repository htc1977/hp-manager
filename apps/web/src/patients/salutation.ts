export const SALUTATIONS: readonly string[] = ['Frau', 'Herr'];

/** Wert der Auswahl für eine freie Eingabe. */
export const CUSTOM_SALUTATION = '__custom';

/** Jede gespeicherte Anrede außerhalb der festen Auswahl bleibt als freie Eingabe erhalten. */
export function salutationChoice(value: string, custom = false): string {
  if (custom) return CUSTOM_SALUTATION;
  return value === '' || SALUTATIONS.includes(value) ? value : CUSTOM_SALUTATION;
}
