import type { Db } from 'mongodb';

type Entry<T> = { kept?: { value: T; readAt: number }; retryAt: number; pending?: Promise<T> | undefined };
/** One small shared read, held in memory per database. A slow or failed read must not take the page with it, so:
 *  - under `freshMs` old, the copy is used as it is;
 *  - under `staleMs` old, the copy is used and one refresh runs behind it (only when somebody asks: there is no timer);
 *  - older, or with no copy, the caller waits for the read, and an old copy is still used if that read fails.
 *  `forget` drops the copy, and a read already on its way can no longer put the old answer back. Never use it for prices or stock. */
export function keptRead<T>(load: (db: Db) => Promise<T>, { freshMs, staleMs, retryMs = 5000 }: { freshMs: number; staleMs: number; retryMs?: number }, now: () => number = Date.now) {
  const entries = new WeakMap<Db, Entry<T>>();
  return {
    forget(db: Db) { entries.delete(db); },
    async read(db: Db): Promise<T> {
      const entry: Entry<T> = entries.get(db) ?? { retryAt: 0 };
      entries.set(db, entry);
      const age = entry.kept ? now() - entry.kept.readAt : Infinity;
      if (entry.kept && age < freshMs) return entry.kept.value;
      if (!entry.pending && (!entry.kept || now() >= entry.retryAt)) {
        entry.pending = load(db).then(value => { entry.kept = { value, readAt: now() }; return value; },
          error => { entry.retryAt = now() + retryMs; throw error; }).finally(() => { entry.pending = undefined; });
        entry.pending.catch(() => undefined); // Callers using the kept copy do not wait for it.
      }
      if (entry.kept && (age < staleMs || !entry.pending)) return entry.kept.value;
      try { return await entry.pending!; }
      catch (error) { if (entry.kept) return entry.kept.value; throw error; }
    },
  };
}
