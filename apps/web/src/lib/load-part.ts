import { reportCrash } from './analytics/client';

/** Heard by a page that holds typed details, which saves them before the page is refreshed. */
export const beforeRefreshEvent = 'almina-before-refresh';
export function refreshPage() { window.dispatchEvent(new Event(beforeRefreshEvent)); window.location.reload(); }

/** Loads a part of the page that is fetched on demand. A tab left open across an update asks for a file that no longer exists, and a
 *  weak connection can drop one. Either way only that part may fail: an error thrown here would replace the whole page. */
export function loadPart<T>(load: () => Promise<T>, fallback: T, waitMs = 800): () => Promise<T> {
  return async () => {
    try { return await load(); } catch { /* Once more: most often the connection dropped for a moment. */ }
    await new Promise(resolve => setTimeout(resolve, waitMs));
    try { return await load(); } catch (error) { reportCrash(error); return fallback; }
  };
}
