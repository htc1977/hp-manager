/** Serialisiert Kalenderläufe im Prozess. Ein zweiter Aufruf wartet. */
export class Exclusive {
  private tail: Promise<void> = Promise.resolve();

  run<T>(fn: () => Promise<T>): Promise<T> {
    const previous = this.tail;
    let release: () => void = () => undefined;
    this.tail = new Promise<void>((resolve) => {
      release = resolve;
    });
    return previous.then(fn, fn).finally(release);
  }
}
