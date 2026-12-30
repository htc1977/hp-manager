type Target = { pathname: string; search: string };

/** Hält fest, welche Abschnitte ungespeicherte Änderungen haben. */
export class UnsavedGuard {
  private readonly dirty = new Map<string, (() => void) | undefined>();

  mark(id: string, dirty: boolean, discard?: () => void): void {
    if (dirty) this.dirty.set(id, discard);
    else this.dirty.delete(id);
  }

  get hasChanges(): boolean {
    return this.dirty.size > 0;
  }

  /**
   * Fragt nur bei Änderungen nach. Mit `id` betrifft das Verwerfen nur diesen Abschnitt,
   * etwa beim Abbrechen eines von mehreren Formularen auf derselben Seite.
   */
  async leave(ask: () => Promise<boolean>, id?: string): Promise<boolean> {
    if (!(id === undefined ? this.hasChanges : this.dirty.has(id))) return true;
    if (!(await ask())) return false;
    if (id === undefined) this.discard();
    else {
      const callback = this.dirty.get(id);
      this.dirty.delete(id);
      callback?.();
    }
    return true;
  }

  /** Die Anmeldeseite bleibt frei erreichbar, etwa nach Ablauf der Anmeldung. */
  shouldBlock(current: Target, next: Target): boolean {
    return (
      this.hasChanges &&
      next.pathname !== '/login' &&
      (current.pathname !== next.pathname || current.search !== next.search)
    );
  }

  /** Gibt die Navigation nach erfolgreichem Speichern sofort frei. */
  release(): void {
    this.dirty.clear();
  }

  /** Setzt die Eingaben aller betroffenen Abschnitte zurück. */
  discard(): void {
    const callbacks = [...this.dirty.values()];
    this.dirty.clear();
    for (const callback of callbacks) callback?.();
  }
}

export function snapshot(value: unknown): string {
  return JSON.stringify(value);
}

export function hasChanged(current: unknown, saved: string): boolean {
  return snapshot(current) !== saved;
}

/** Übernimmt nachgeladene Vorgaben in den Ausgangsstand, ohne Eingaben zu überschreiben. */
export function withDefaults<T extends object>(saved: string, defaults: Partial<T>): string {
  return snapshot({ ...(JSON.parse(saved) as T), ...defaults });
}
