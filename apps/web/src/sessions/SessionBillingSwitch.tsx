import { useEffect, useState } from 'react';
import type { SessionRecord } from '@hp/shared';
import { ApiError, api } from '../api';
import { Switch } from '../components/switch';

export function SessionBillingSwitch({
  id,
  billed,
  onChanged,
  onError,
}: {
  id: number;
  billed: boolean;
  onChanged: (billed: boolean) => void;
  onError: (message: string) => void;
}) {
  const [checked, setChecked] = useState(billed);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setChecked(billed);
  }, [billed]);

  async function onChange(next: boolean) {
    const previous = checked;
    setChecked(next);
    setSaving(true);
    try {
      const saved = await api<SessionRecord>(`/api/sessions/${id}/billing`, {
        method: 'PATCH',
        body: JSON.stringify({ billingStatus: next ? 'billed' : 'unbilled' }),
      });
      const isBilled = saved.billingStatus === 'billed';
      setChecked(isBilled);
      onChanged(isBilled);
    } catch (caught: unknown) {
      setChecked(previous);
      onError(
        caught instanceof ApiError
          ? caught.message
          : 'Der Abrechnungsstatus wurde nicht gespeichert.',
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
        label={
          checked
            ? `Sitzung ${id} als nicht abgerechnet markieren`
            : `Sitzung ${id} als abgerechnet markieren`
        }
        onChange={onChange}
      />
      <span aria-hidden="true">{checked ? 'abgerechnet' : 'nicht abgerechnet'}</span>
    </div>
  );
}
