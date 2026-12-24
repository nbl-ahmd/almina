/** Staff type and read schedule times in UAE time (UTC+4, no daylight saving); records keep UTC. */
const offset = 4 * 3600000;

/** A stored time as a `datetime-local` value. */
export function uaeInput(value: string | null | undefined): string {
  const time = value ? Date.parse(value) : NaN;
  return Number.isNaN(time) ? '' : new Date(time + offset).toISOString().slice(0, 16);
}

/** What was typed, as a stored time. An empty or unfinished date is no date. */
export function uaeValue(value: string): string | null {
  const time = value ? Date.parse(`${value}+04:00`) : NaN;
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}
