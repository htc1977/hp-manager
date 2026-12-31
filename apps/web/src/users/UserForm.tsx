import { useEffect, useState, type FormEvent } from 'react';
import type { RoleItem, UserListItem } from '@hp/shared';
import { ApiError, api } from '../api';
import { FieldLabel, ValidatedForm } from '../components/validated-form';
import { FormActions } from '../components/page-layout';
import { useFormGuard } from '../components/unsaved-changes';

export function UserForm({
  user,
  onSaved,
  onCancel,
}: {
  user?: UserListItem;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [username, setUsername] = useState(user?.username ?? '');
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [roleId, setRoleId] = useState(user ? String(user.role.id) : '');
  const [password, setPassword] = useState('');
  const [passwordRepeat, setPasswordRepeat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const guard = useFormGuard(
    { username, displayName, email, roleId, password, passwordRepeat },
    (saved) => {
      setUsername(saved.username);
      setDisplayName(saved.displayName);
      setEmail(saved.email);
      setRoleId(saved.roleId);
      setPassword(saved.password);
      setPasswordRepeat(saved.passwordRepeat);
    },
  );
  const { adoptDefaults } = guard;

  useEffect(() => {
    const controller = new AbortController();
    api<RoleItem[]>('/api/roles', { signal: controller.signal })
      .then((rows) => {
        setRoles(rows);
        if (!user && rows[0]) {
          const preset = String(rows[0].id);
          setRoleId(preset);
          // Die vorbelegte Rolle ist keine Eingabe.
          adoptDefaults({ roleId: preset });
        }
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(caught instanceof ApiError ? caught.message : 'Die Rollen sind nicht erreichbar.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [user]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (user) {
        await api<UserListItem>(`/api/users/${user.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ displayName, email, roleId: Number(roleId) }),
        });
      } else {
        await api<UserListItem>('/api/users', {
          method: 'POST',
          body: JSON.stringify({
            username,
            displayName,
            email,
            password,
            passwordRepeat,
            roleId: Number(roleId),
          }),
        });
      }
      guard.markSaved();
      onSaved();
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Der Benutzer konnte nicht gespeichert werden.',
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p>Formular wird geladen …</p>;

  return (
    <ValidatedForm className="record-form" onSubmit={onSubmit}>
      {error ? <p className="banner error">{error}</p> : null}
      <div className="form-grid flat even">
        <label>
          <FieldLabel>Benutzername</FieldLabel>
          <input
            name="username"
            autoComplete="off"
            required
            disabled={Boolean(user)}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
        </label>
        <label>
          <FieldLabel>Anzeigename</FieldLabel>
          <input
            name="displayName"
            required
            maxLength={200}
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
          />
        </label>
        <label>
          <FieldLabel>E-Mail-Adresse</FieldLabel>
          <input
            name="email"
            type="email"
            autoComplete="off"
            required
            maxLength={255}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label>
          <FieldLabel>Rolle</FieldLabel>
          <select
            name="roleId"
            required
            value={roleId}
            onChange={(event) => setRoleId(event.target.value)}
          >
            {roles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.label}
              </option>
            ))}
          </select>
        </label>
        {user ? (
          <p className="field-full muted">Das Passwort ändert der Benutzer selbst.</p>
        ) : (
          <>
            <label>
              <FieldLabel>Erstes Passwort</FieldLabel>
              <input
                name="password"
                type="password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <label>
              <FieldLabel>Passwort wiederholen</FieldLabel>
              <input
                name="passwordRepeat"
                type="password"
                autoComplete="new-password"
                required
                value={passwordRepeat}
                onChange={(event) => setPasswordRepeat(event.target.value)}
              />
            </label>
          </>
        )}
      </div>
      <FormActions
        mode={user ? 'edit' : 'create'}
        saving={saving}
        dirty={guard.dirty}
        disabled={roles.length === 0}
        onCancel={() => void guard.cancel(onCancel)}
      />
    </ValidatedForm>
  );
}
