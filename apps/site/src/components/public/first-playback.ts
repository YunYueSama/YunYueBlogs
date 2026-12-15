import { clearTimeout, setTimeout } from 'node:timers';

// Start backup metadata only when the preferred address is slow or unavailable.
// The browser receives one address even when the two lookups overlap.
export async function firstPlayback<T>(
  direct: Promise<T>, backup: () => Promise<T>, delayMs = 850, directGraceMs = 250,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const delay = (ms: number) => new Promise<undefined>(done => { timer = setTimeout(() => done(undefined), ms); });
  // Direct errors are private provider details. Surface the backup error if both fail.
  const primary = direct.then(value => ({ value }), () => undefined);
  try {
    const fast = await Promise.race([primary, delay(delayMs)]);
    if (fast) return fast.value;
    clearTimeout(timer);
    const secondary = backup().then(value => ({ value }), error => ({ error }));
    const pick = await Promise.race([primary, secondary]);
    if (!pick) {
      const result = await secondary;
      if ('error' in result) throw result.error;
      return result.value;
    }
    if ('error' in pick) {
      const result = await primary;
      if (result) return result.value;
      throw pick.error;
    }
    // Account media can cost an extra relay connection. Prefer direct if nearly ready.
    const near = await Promise.race([primary, delay(directGraceMs)]);
    return near ? near.value : pick.value;
  } finally { clearTimeout(timer); }
}
