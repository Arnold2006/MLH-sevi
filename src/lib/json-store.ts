import { writeFileAtomic } from "./atomic-write";
import { withDataLock } from "./data-lock";

export interface StateUpdate<T> {
  result: T;
  changed: boolean;
}

/**
 * Læser, ændrer og skriver en JSON-fil under samme lås.
 * Indlæsning og fejlhåndtering ligger hos kalderen.
 */
export function updateJsonFileState<T, R>(
  file: string,
  load: () => Promise<T>,
  prune: (data: T, now: number) => boolean,
  update: (data: T, now: number) => StateUpdate<R>
): Promise<R> {
  return withDataLock(file, async () => {
    const data = await load();
    const now = Date.now();
    let changed = prune(data, now);
    const outcome = update(data, now);
    if (outcome.changed) changed = true;
    if (changed) {
      await writeFileAtomic(file, JSON.stringify(data, null, 2), {
        mode: 0o600,
      });
    }
    return outcome.result;
  });
}
