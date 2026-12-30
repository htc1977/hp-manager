import { useEffect, useState } from 'react';
import type { DocumentTemplateRecord } from '@hp/shared';
import { ApiError, api } from '../api';
import { Switch } from '../components/switch';

export function TemplateActiveSwitch({
  id,
  name,
  active,
  hideText = false,
  onChanged,
  onError,
}: {
  id: number;
  name: string;
  active: boolean;
  /** In Listen genügt die Spaltenüberschrift. */
  hideText?: boolean;
  onChanged: (active: boolean) => void;
  onError: (message: string) => void;
}) {
  const [checked, setChecked] = useState(active);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setChecked(active);
  }, [active]);

  async function onChange(next: boolean) {
    const previous = checked;
    setChecked(next);
    setSaving(true);
    try {
      const saved = await api<DocumentTemplateRecord>(
        `/api/admin/document-templates/${id}/active`,
        {
          method: 'PATCH',
          body: JSON.stringify({ active: next }),
        },
      );
      setChecked(saved.active);
      onChanged(saved.active);
    } catch (caught: unknown) {
      setChecked(previous);
      onError(
        caught instanceof ApiError ? caught.message : 'Der Aktiv-Status wurde nicht gespeichert.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="switch-field">
      <Switch
        checked={checked}
        disabled={saving}
        label={checked ? `${name} deaktivieren` : `${name} aktivieren`}
        onChange={onChange}
      />
      {hideText ? null : <span aria-hidden="true">Aktiv</span>}
    </div>
  );
}
