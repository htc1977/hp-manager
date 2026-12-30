import { useEffect, useState } from 'react';
import type { UserListItem } from '@hp/shared';
import { Pencil, Trash2 } from 'lucide-react';
import { ApiError, api } from '../api';
import { useAuth } from '../auth/auth-context';
import { IconAction } from '../components/icon-action';
import { useConfirm } from '../components/confirm-dialog';
import { useModal } from '../layout/Modal';
import { UserForm } from './UserForm';

export function UserAdminPage() {
  const { user: sessionUser } = useAuth();
  const { openModal } = useModal();
  const confirm = useConfirm();
  const [users, setUsers] = useState<UserListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api<UserListItem[]>('/api/users', { signal: controller.signal })
      .then(setUsers)
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(
          caught instanceof ApiError ? caught.message : 'Die Benutzerliste ist nicht erreichbar.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  function reload() {
    setReloadKey((value) => value + 1);
  }

  function openCreate() {
    openModal({
      title: 'Benutzer anlegen',
      render: (close) => (
        <UserForm
          onCancel={close}
          onSaved={() => {
            close();
            reload();
          }}
        />
      ),
    });
  }

  function openEdit(user: UserListItem) {
    openModal({
      title: 'Benutzer ändern',
      render: (close) => (
        <UserForm
          user={user}
          onCancel={close}
          onSaved={() => {
            close();
            reload();
          }}
        />
      ),
    });
  }

  async function remove(user: UserListItem) {
    const confirmed = await confirm({
      title: 'Benutzer löschen?',
      description: `${user.displayName} (${user.username}) wird gelöscht. Das Konto kann sich danach nicht mehr anmelden.`,
      confirmLabel: 'Löschen',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await api<void>(`/api/users/${user.id}`, { method: 'DELETE' });
      reload();
    } catch (caught: unknown) {
      setError(
        caught instanceof ApiError ? caught.message : 'Der Benutzer konnte nicht gelöscht werden.',
      );
    }
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>Benutzer</h1>
          {error && !users ? null : (
            <p className="muted">
              {loading && !users ? 'Liste wird geladen …' : `${users?.length ?? 0} Benutzer`}
            </p>
          )}
        </div>
        <button type="button" className="button" onClick={openCreate}>
          Benutzer anlegen
        </button>
      </header>
      {error ? <p className="banner error">{error}</p> : null}
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Benutzername</th>
              <th>Anzeigename</th>
              <th>E-Mail</th>
              <th>Rolle</th>
              <th className="actions">Aktionen</th>
            </tr>
          </thead>
          <tbody>
            {(users ?? []).map((user) => (
              <tr key={user.id}>
                <td>{user.username}</td>
                <td>{user.displayName}</td>
                <td>{user.email ?? '—'}</td>
                <td>{user.role.label}</td>
                <td className="actions">
                  <div className="row-actions">
                    <IconAction label="Ändern" onClick={() => openEdit(user)}>
                      <Pencil aria-hidden className="size-4" />
                    </IconAction>
                    {user.id === sessionUser?.id ? (
                      <span className="row-actions-spacer" aria-hidden />
                    ) : (
                      <IconAction danger label="Löschen" onClick={() => remove(user)}>
                        <Trash2 aria-hidden className="size-4" />
                      </IconAction>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
