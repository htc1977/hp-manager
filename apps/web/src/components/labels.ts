/** Einheitliche Beschriftungen für das Anlegen: „<Objekt> anlegen“ und die festen Ausnahmen. */
export const CREATE_LABELS = {
  patient: 'Patient anlegen',
  appointment: 'Termin anlegen',
  session: 'Sitzung anlegen',
  anamnesis: 'Anamnese anlegen',
  therapy: 'Therapieplan anlegen',
  invoice: 'Rechnung erstellen',
  document: 'Dokument erstellen',
  prescription: 'Rezept erstellen',
  consent: 'Einwilligung erfassen',
  template: 'Vorlage anlegen',
  user: 'Benutzer anlegen',
  processor: 'Verarbeiter anlegen',
} as const;

export type CreateKind = keyof typeof CREATE_LABELS;

export const ACTION_LABELS = {
  back: 'Zurück',
  cancel: 'Abbrechen',
  create: 'Anlegen',
  issue: 'Ausstellen',
  save: 'Speichern',
  saving: 'Speichert …',
  edit: 'Bearbeiten',
  actions: 'Aktionen',
} as const;
