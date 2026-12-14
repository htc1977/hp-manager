/**
 * Der Akteur ist der Anzeigename aus der Sitzung. Fehlt er, gilt „mitarbeiter“.
 */
export function actorFrom(request: object): string {
  const candidate = request as {
    actor?: unknown;
    user?: SessionUser | null;
    session?: { user?: SessionUser | null } | null;
  };
  const named =
    text(candidate.session?.user?.displayName) ??
    text(candidate.user?.displayName) ??
    text(candidate.actor);
  return named ?? 'mitarbeiter';
}

type SessionUser = {
  displayName?: unknown;
};

function text(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed.slice(0, 200);
}
