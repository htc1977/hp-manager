import { useEffect, useState } from 'react';
import type { AnamnesisTemplateRecord } from '@hp/shared';
import { ApiError, api } from '../api';
import { Switch } from '../components/switch';

export function TemplateActiveSwitch({
  id,
  name,
  active,
  onChanged,
  onError,
}: {
  id: number;
  name: string;
  active: boolean;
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
      const saved = await api<AnamnesisTemplateRecord>(
        `/api/admin/anamnesis-templates/${id}/active`,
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
      <span aria-hidden="true">Aktiv</span>
    </div>
  );
}
