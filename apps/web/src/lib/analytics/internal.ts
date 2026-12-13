/** Staff, owner and test devices are never measured. A device marks itself by opening any storefront address with `?internal=1`
 *  (`?internal=0` undoes it). The mark lives only in that browser; nothing is sent anywhere. */
export const internalKey = 'almina.internal-device';

export const internalChoice = (search: string): boolean | undefined => {
  const value = new URLSearchParams(search).get('internal');
  return value === '1' ? true : value === '0' ? false : undefined;
};

/** Reads the address and the stored mark; an address instruction updates the mark. Fails open to "not internal" only when storage is unreadable. */
export function internalDevice(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const asked = internalChoice(window.location.search);
    if (asked === true) localStorage.setItem(internalKey, '1');
    else if (asked === false) localStorage.removeItem(internalKey);
    return localStorage.getItem(internalKey) === '1';
  } catch { return false; }
}
