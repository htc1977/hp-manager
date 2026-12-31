import { useEffect, useState } from 'react';
import type { UserListItem } from '@hp/shared';
import { toast } from 'sonner';
import { ApiError, api } from '../api';
import { useAuth } from '../auth/auth-context';
import { LinkRow } from '../components/list-controls';
import { CREATE_LABELS } from '../components/labels';
import { DangerAction } from '../components/danger-action';
import { useModal } from '../layout/Modal';
import { UserForm } from './UserForm';
import {
  CreateAction,
  ListTable,
  OpenAction,
  PageHead,
  Panel,
  RowActions,
} from '../components/page-layout';

export function UserAdminPage() {
  const { user: sessionUser } = useAuth();
  const { openModal } = useModal();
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
      title: CREATE_LABELS.user,
      render: (close) => (
        <UserForm
          onCancel={close}
          onSaved={() => {
            close();
            toast.success('Benutzer angelegt.');
            reload();
          }}
        />
      ),
    });
  }

  function openEdit(user: UserListItem) {
    openModal({
      title: 'Benutzer bearbeiten',
      render: (close) => (
        <UserForm
          user={user}
          onCancel={close}
          onSaved={() => {
            close();
            toast.success('Benutzer gespeichert.');
            reload();
          }}
        />
      ),
    });
  }

  async function remove(user: UserListItem) {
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
      <PageHead
        title="Benutzer"
        subtitle={
          error && !users
            ? null
            : loading && !users
              ? 'Liste wird geladen …'
              : `${users?.length ?? 0} Benutzer`
        }
        actions={<CreateAction kind="user" onClick={openCreate} />}
      />
      {error ? <p className="banner error">{error}</p> : null}
      <Panel title="Benutzerkonten">
        <ListTable columns={['Benutzername', 'Anzeigename', 'E-Mail', 'Rolle']}>
          {(users ?? []).map((user) => (
            <LinkRow key={user.id} onOpen={() => openEdit(user)}>
              <td className="card-title">
                <button type="button" className="row-link" onClick={() => openEdit(user)}>
                  {user.username}
                </button>
              </td>
              <td data-label="Anzeigename">{user.displayName}</td>
              <td data-label="E-Mail">{user.email ?? '—'}</td>
              <td data-label="Rolle">{user.role.label}</td>
              <RowActions>
                <OpenAction name={user.displayName} onClick={() => openEdit(user)} />
                {user.id === sessionUser?.id ? (
                  <span className="row-actions-spacer" aria-hidden />
                ) : (
                  <DangerAction
                    kind="delete"
                    iconFor={user.displayName}
                    confirm={{
                      title: 'Benutzer löschen?',
                      description: `${user.displayName} (${user.username}) wird gelöscht. Das Konto kann sich danach nicht mehr anmelden.`,
                    }}
                    onConfirm={() => remove(user)}
                  />
                )}
              </RowActions>
            </LinkRow>
          ))}
        </ListTable>
      </Panel>
    </section>
  );
}
