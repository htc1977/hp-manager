export const MAIL_DEBUG_CHANGED = 'hp-mail-debug';

/** Meldet den gespeicherten Versand-Debugmodus an die Hülle, ohne die Seite neu zu laden. */
export function publishMailDebug(enabled: boolean): void {
  window.dispatchEvent(new CustomEvent<boolean>(MAIL_DEBUG_CHANGED, { detail: enabled }));
}
