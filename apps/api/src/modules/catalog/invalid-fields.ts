import type { ZodError } from 'zod';

/** The names of the fields a validation rejected, so staff can be told what to correct. Names only, never the values. */
export function invalidFields(error: ZodError, derived: Record<string, string> = {}): string[] {
  const names = new Set<string>();
  for (const issue of error.issues) {
    if (issue.code === 'unrecognized_keys') { for (const key of issue.keys) names.add(key); continue; }
    const first = issue.path[0];
    names.add(typeof first === 'string' ? first : derived.root ?? '');
  }
  return [...names].filter(name => /^[A-Za-z]{1,40}$/.test(name)).slice(0, 6);
}
