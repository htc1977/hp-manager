import { useEffect, useState } from 'react';
import type { PatientRecord } from '@hp/shared';
import { ApiError, api } from '../api';
import { useConfirm } from '../components/confirm-dialog';
import { offerUndo } from '../components/list-controls';
import { Switch } from '../components/switch';

export function PatientActiveSwitch({
  id,
  name,
  active,
  onChanged,
  onError,
  caption,
  disabled = false,
  undoable = false,
}: {
  id: number;
  name: string;
  active: boolean;
  onChanged: (active: boolean) => void;
  onError: (message: string) => void;
  caption?: string;
  disabled?: boolean;
  /** In Listen: ohne Rückfrage, dafür mit „Rückgängig“. */
  undoable?: boolean;
}) {
  const confirm = useConfirm();
  const [checked, setChecked] = useState(active);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setChecked(active);
  }, [active]);

  function save(next: boolean) {
    return api<PatientRecord>(`/api/patients/${id}/active`, {
      method: 'PATCH',
      body: JSON.stringify({ active: next }),
    });
  }

  async function onChange(next: boolean) {
    if (!next && !undoable) {
      const accepted = await confirm({
        title: 'Patient deaktivieren?',
        description: `${name} erscheint danach nicht mehr in der Liste der aktiven Patienten.`,
        confirmLabel: 'Deaktivieren',
      });
      if (!accepted) return;
    }
    const previous = checked;
    setChecked(next);
    setSaving(true);
    try {
      const saved = await save(next);
      setChecked(saved.active);
      onChanged(saved.active);
      if (undoable) {
        offerUndo(
          `patient-${id}`,
          `${name} ${saved.active ? 'aktiviert' : 'deaktiviert'}.`,
          async () => {
            const restored = await save(previous);
            setChecked(restored.active);
            onChanged(restored.active);
          },
        );
      }
    } catch (caught: unknown) {
      setChecked(previous);
      onError(
        caught instanceof ApiError ? caught.message : 'Der Aktiv-Status wurde nicht gespeichert.',
      );
    } finally {
      setSaving(false);
    }
  }

  const control = (
    <Switch
      checked={checked}
      disabled={saving || disabled}
      label={checked ? `${name} deaktivieren` : `${name} aktivieren`}
      onChange={onChange}
    />
  );

  if (!caption) return control;

  return (
    <div className="switch-field">
      {control}
      <span aria-hidden="true">{caption}</span>
    </div>
  );
}
