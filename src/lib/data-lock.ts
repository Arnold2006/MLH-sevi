const dataLocks = new Map<string, Promise<void>>();

/**
 * Serialiserer læs-ændr-skriv for én datafil i denne proces, så samtidige
 * handlinger ikke overskriver hinandens ændringer.
 */
export function withDataLock<T>(
  name: string,
  fn: () => Promise<T>
): Promise<T> {
  const previous = dataLocks.get(name) ?? Promise.resolve();
  const run = previous.then(fn, fn);
  const tail = run.then(
    () => undefined,
    () => undefined
  );
  dataLocks.set(name, tail);
  tail.finally(() => {
    if (dataLocks.get(name) === tail) dataLocks.delete(name);
  });
  return run;
}
