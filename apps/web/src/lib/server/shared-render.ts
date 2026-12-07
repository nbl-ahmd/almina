import 'server-only';
import { cache } from 'react';
import { locale as pathLocale } from 'next/root-params';

/** True while rendering a cacheable twin (its language is in the path). A shared page is stored and served to everyone, so a read that
 *  failed must fail the render (Next then keeps the last good copy) instead of being replaced by an empty shelf. */
export const isSharedRender = cache(async (): Promise<boolean> => {
  // Outside a page render (a route handler, a server action) there is no path language and the call may throw instead of rejecting.
  try { return Boolean(await pathLocale()); } catch { return false; }
});
/** A read whose failure a per-request page may hide behind `fallback`; on a shared page the failure propagates. */
export async function tolerant<T, F>(read: Promise<T>, fallback: F): Promise<T | F> {
  try { return await read; } catch (error) { if (await isSharedRender()) throw error; return fallback; }
}
/** `Promise.allSettled` for per-request pages; on a shared page any rejection propagates. */
export async function settled<const T extends readonly unknown[]>(reads: T): Promise<{ -readonly [K in keyof T]: PromiseSettledResult<Awaited<T[K]>> }> {
  const results = await Promise.allSettled(reads);
  if (await isSharedRender()) for (const result of results) if (result.status === 'rejected') throw result.reason;
  return results as never;
}
