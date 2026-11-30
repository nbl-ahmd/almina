/** Answers with `late` when the work has not finished in time, so a route can reply before its function limit ends it.
 *  The work is not cancelled; its own timeouts end it, and a later failure is ignored. */
export async function withinDeadline<T>(work: Promise<T>, milliseconds: number, late: () => T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<T>(resolve => { timer = setTimeout(() => resolve(late()), milliseconds); })]);
  } finally { clearTimeout(timer); }
}
