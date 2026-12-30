import type { Translation } from '@mdxeditor/editor';

const GERMAN: Record<string, string> = {
  'contentArea.editableMarkdown': 'Inhalt',
  'toolbar.undo': 'Rückgängig {{shortcut}}',
  'toolbar.redo': 'Wiederholen {{shortcut}}',
  'toolbar.bold': 'Fett',
  'toolbar.removeBold': 'Fett entfernen',
  'toolbar.italic': 'Kursiv',
  'toolbar.removeItalic': 'Kursiv entfernen',
  'toolbar.bulletedList': 'Aufzählung',
  'toolbar.numberedList': 'Nummerierte Liste',
  'toolbar.checkList': 'Checkliste',
  'toolbar.link': 'Link einfügen',
  'toolbar.toggleGroup': 'Formatierung',
  'toolbar.blockTypes.paragraph': 'Absatz',
  'toolbar.blockTypes.quote': 'Zitat',
  'toolbar.blockTypes.heading': 'Überschrift {{level}}',
  'toolbar.blockTypeSelect.selectBlockTypeTooltip': 'Absatzformat wählen',
  'toolbar.blockTypeSelect.placeholder': 'Absatzformat',
  'lists.task': 'Aufgabe',
  'createLink.url': 'Adresse',
  'createLink.urlPlaceholder': 'https://…',
  'createLink.text': 'Angezeigter Text',
  'createLink.textTooltip': 'Text, der als Link angezeigt wird',
  'createLink.title': 'Titel des Links',
  'createLink.titleTooltip': 'Hinweis beim Zeigen auf den Link',
  'createLink.saveTooltip': 'Link übernehmen',
  'createLink.cancelTooltip': 'Änderung verwerfen',
  'dialogControls.save': 'Übernehmen',
  'dialogControls.cancel': 'Abbrechen',
  'dialog.close': 'Dialog schließen',
  'linkPreview.open': '{{url}} in neuem Fenster öffnen',
  'linkPreview.edit': 'Link bearbeiten',
  'linkPreview.copyToClipboard': 'In die Zwischenablage kopieren',
  'linkPreview.copied': 'Kopiert',
  'linkPreview.remove': 'Link entfernen',
};

export const germanTranslation: Translation = (key, fallback, values = {}) => {
  let text = GERMAN[key] ?? fallback;
  for (const [name, value] of Object.entries(values)) {
    const shown = name === 'shortcut' ? String(value).replace('Ctrl', 'Strg') : String(value);
    text = text.replaceAll(`{{${name}}}`, shown);
  }
  return text;
};
